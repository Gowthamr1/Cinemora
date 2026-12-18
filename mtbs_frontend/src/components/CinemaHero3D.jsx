import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FiPlay,
  FiPause,
  FiArrowRight,
  FiChevronDown,
  FiEyeOff,
  FiEye,
} from 'react-icons/fi';
import {
  DURATION,
  CHAPTERS,
  chapterAt,
  chapterOpacity,
  smoothstep,
  lerp,
  clamp,
} from '../hero3d/timeline.js';
import '../hero3d/hero3d.css';

const SCROLL_LEN = 4950; // px of scroll mapped to the 45 s film
const PUBLIC_BASE = `${process.env.PUBLIC_URL || ''}/hero3d/`;

function fmt(t) {
  const s = Math.max(0, t);
  const sec = Math.floor(s);
  const tenth = Math.floor((s - sec) * 10);
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}.${tenth}`;
}

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const FallbackHero = ({ reason }) => (
  <section className="h3d-fallback" aria-label="CINEMORA hero">
    <img
      className="h3d-fallback-bg"
      src={`${PUBLIC_BASE}poster.jpg`}
      alt="CINEMORA auditorium glowing screen with popcorn and a cinema ticket"
      fetchPriority="high"
    />
    <div className="h3d-fallback-shade" aria-hidden="true" />
    <div className="h3d-fallback-content">
      <div className="h3d-copy" style={{ opacity: 1, transform: 'none', pointerEvents: 'auto' }}>
        <div className="h3d-copy-kicker">CINEMORA — INDEPENDENT CINEMA BOOKING</div>
        <h1>Every seat.<br />Every screen.</h1>
        <p>
          {reason === 'reduced'
            ? 'Pick a showtime, choose your exact seat and walk in with a QR pass on your phone.'
            : 'Pick a showtime, choose your exact seat and walk in with a QR pass on your phone.'}
        </p>
        <div className="h3d-actions">
          <Link to="/movies" className="h3d-btn h3d-btn-primary">
            <FiArrowRight aria-hidden="true" />
            <span>Browse showtimes</span>
          </Link>
        </div>
      </div>
    </div>
  </section>
);

const CinemaHero3D = () => {
  const [phase, setPhase] = useState(() => (prefersReducedMotion() ? 'fallback' : 'loading')); // loading | ready | fallback
  const [fallbackReason, setFallbackReason] = useState(() => (prefersReducedMotion() ? 'reduced' : 'unsupported'));
  const [playing, setPlaying] = useState(false);
  const [clean, setClean] = useState(false);

  const trackRef = useRef(null);
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const sceneRef = useRef(null);

  const clockRef = useRef(null);
  const progressLabelRef = useRef(null);
  const scrubRef = useRef(null);
  const chapterRef = useRef(null);
  const chapterNumeralRef = useRef(null);
  const chapterTitleRef = useRef(null);
  const copyRef = useRef(null);
  const hintRef = useRef(null);
  const loaderFillRef = useRef(null);
  const tickRefs = useRef([]);

  const timeRef = useRef(0);
  const targetRef = useRef(0);
  const playingRef = useRef(false);
  const playStartTRef = useRef(0);
  const playStartPerfRef = useRef(0);
  const lastRenderedRef = useRef(-1);
  const lastPerfRef = useRef(0);
  const lastChapterRef = useRef(-1);
  const lastHintRef = useRef('');
  const activeRef = useRef(true);

  // start the homepage film at the top when arriving from another route
  useEffect(() => {
    if (window.scrollY > 0) window.scrollTo(0, 0);
  }, []);

  const timeForScroll = useCallback(() => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const pin = Math.max(1, rect.height - window.innerHeight);
    return clamp(-rect.top / pin, 0, 1) * DURATION;
  }, []);

  const scrollToTime = useCallback((t) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const docTop = rect.top + window.scrollY;
    const pin = Math.max(1, rect.height - window.innerHeight);
    const y = docTop + (clamp(t, 0, DURATION) / DURATION) * pin;
    window.scrollTo(0, y);
  }, []);

  const stopPlaying = useCallback(() => {
    if (!playingRef.current) return;
    playingRef.current = false;
    setPlaying(false);
  }, []);

  const startPlaying = useCallback(() => {
    if (timeRef.current >= DURATION - 0.05) {
      timeRef.current = 0;
      targetRef.current = 0;
      scrollToTime(0);
    }
    playingRef.current = true;
    setPlaying(true);
    playStartTRef.current = timeRef.current;
    playStartPerfRef.current = performance.now();
    lastPerfRef.current = performance.now();
  }, [scrollToTime]);

  const updateHud = useCallback((t) => {
    const pct = clamp(t / DURATION, 0, 1) * 100;
    const scrubEl = scrubRef.current;
    if (scrubEl) {
      if (Math.abs(parseFloat(scrubEl.value) - t) > 0.01) scrubEl.value = String(t);
      scrubEl.style.setProperty('--h3d-fill', `${pct}%`);
    }
    if (clockRef.current) clockRef.current.textContent = `${fmt(t)} / 00:45.0`;
    if (progressLabelRef.current) progressLabelRef.current.textContent = `${Math.round(pct)}%`;

    const ch = chapterAt(t);
    const op = (t > 8 && t < 42.5) ? chapterOpacity(t, ch) : 0;
    if (chapterRef.current) {
      chapterRef.current.style.opacity = op.toFixed(3);
      chapterRef.current.style.transform = `translateY(${(1 - op) * 8}px)`;
    }
    if (lastChapterRef.current !== ch.index) {
      lastChapterRef.current = ch.index;
      if (chapterNumeralRef.current) chapterNumeralRef.current.textContent = ch.numeral;
      if (chapterTitleRef.current) chapterTitleRef.current.textContent = ch.title;
      tickRefs.current.forEach((el, i) => {
        if (el) el.classList.toggle('h3d-tick-active', i === ch.index);
      });
    }

    if (copyRef.current) {
      const op2 = 1 - smoothstep(5.4, 7.6, t);
      copyRef.current.style.opacity = op2.toFixed(3);
      copyRef.current.style.transform = `translateY(${(1 - op2) * 12}px)`;
      copyRef.current.style.pointerEvents = op2 > 0.05 ? 'auto' : 'none';
    }

    const hint = playingRef.current
      ? 'Playing the film — scroll, drag or press Pause to stop'
      : (t >= DURATION - 0.2
        ? 'End of the film — scroll on for showtimes, or replay'
        : 'Scroll to scrub the film — play, drag or use the arrow keys');
    if (hintRef.current && lastHintRef.current !== hint) {
      lastHintRef.current = hint;
      hintRef.current.textContent = hint;
    }
  }, []);

  // -------------------------------------------------------------------------
  // lazy scene boot + scroll scrubbing
  // -------------------------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    let rafId = 0;
    let io = null;
    let idleId = null;
    let raf1 = 0;
    let raf2 = 0;
    let timer = null;

    const reduced = prefersReducedMotion();
    if (reduced) {
      setFallbackReason('reduced');
      setPhase('fallback');
      return undefined;
    }

    // respect reduced-motion changes while the page is open
    const mq = typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
    const onMq = (ev) => {
      if (ev.matches) {
        setFallbackReason('reduced');
        setPhase('fallback');
      }
    };
    if (mq && mq.addEventListener) mq.addEventListener('change', onMq);

    const stage = stageRef.current;
    const canvas = canvasRef.current;

    const startScene = async () => {
      if (cancelled || !canvas) return;
      try {
        const mod = await import('../hero3d/scene.js');
        if (cancelled) return;
        const isMobile = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
        const scene = mod.createCinemaScene({
          canvas,
          baseUrl: PUBLIC_BASE,
          onProgress: (p) => {
            const el = loaderFillRef.current;
            if (el) el.style.width = `${Math.round(Math.max(0.06, Math.min(1, p)) * 100)}%`;
          },
          config: {
            ao: !isMobile,
            maxDpr: isMobile ? 1.4 : 1.75,
            msaa: isMobile ? 2 : 4,
          },
        });
        sceneRef.current = scene;
        await scene.ready;
        if (cancelled) {
          scene.dispose();
          if (sceneRef.current === scene) sceneRef.current = null;
          return;
        }
        // file://style single-frame call in case scroll happened during loading
        const t0 = timeForScroll();
        timeRef.current = t0;
        targetRef.current = t0;
        lastRenderedRef.current = -1;
        lastPerfRef.current = performance.now();
        scene.applyTime(t0);
        scene.renderFrame();
        lastRenderedRef.current = t0;
        updateHud(t0);
        setPhase('ready');
      } catch (err) {
        if (cancelled) return;
        // eslint-disable-next-line no-console
        console.warn('[CINEMORA] 3D hero unavailable, showing poster fallback:', err);
        try { if (sceneRef.current) sceneRef.current.dispose(); } catch (e) { /* noop */ }
        sceneRef.current = null;
        setFallbackReason('unsupported');
        setPhase('fallback');
      }
    };

    // lazy-load after the first meaningful paint
    const scheduleStart = () => {
      if (cancelled) return;
      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(() => startScene(), { timeout: 1500 });
      } else {
        timer = setTimeout(() => startScene(), 140);
      }
    };
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(scheduleStart);
    });

    const onScroll = () => {
      if (!trackRef.current) return;
      const t = timeForScroll();
      if (playingRef.current) {
        if (Math.abs(t - targetRef.current) > 0.25) stopPlaying();
      } else {
        targetRef.current = t;
      }
    };
    const cancelPlayback = () => { if (playingRef.current) stopPlaying(); };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('wheel', cancelPlayback, { passive: true });
    window.addEventListener('touchstart', cancelPlayback, { passive: true });

    if (stage && 'IntersectionObserver' in window) {
      io = new IntersectionObserver((entries) => {
        const entry = entries[0];
        activeRef.current = entry.isIntersecting;
        if (entry.isIntersecting) lastPerfRef.current = performance.now();
      }, { threshold: 0 });
      io.observe(stage);
    }

    // main render / playback loop (only renders when the timeline changes)
    lastPerfRef.current = performance.now();
    const tick = (now) => {
      rafId = requestAnimationFrame(tick);
      const rawDt = (now - lastPerfRef.current) / 1000;
      const dt = Math.min(0.1, Math.max(0.0001, rawDt));
      lastPerfRef.current = now;

      const scene = sceneRef.current;
      if (!scene || !scene.isReady()) return;

      if (playingRef.current) {
        const t = playStartTRef.current + (now - playStartPerfRef.current) / 1000;
        if (t >= DURATION) {
          targetRef.current = DURATION;
          timeRef.current = DURATION;
          stopPlaying();
          scrollToTime(DURATION);
        } else {
          targetRef.current = t;
          scrollToTime(t);
        }
      }

      if (playingRef.current) timeRef.current = targetRef.current;
      else timeRef.current = lerp(timeRef.current, targetRef.current, 1 - Math.pow(0.001, dt));
      if (Math.abs(timeRef.current - targetRef.current) < 0.0015) timeRef.current = targetRef.current;

      const changed = Math.abs(timeRef.current - lastRenderedRef.current) > 0.0002;
      if (changed && activeRef.current) {
        scene.applyTime(timeRef.current);
        scene.renderFrame();
        lastRenderedRef.current = timeRef.current;
        if (playingRef.current) scene.govern(rawDt);
        updateHud(timeRef.current);
      }
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      cancelAnimationFrame(rafId);
      if (idleId !== null && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleId);
      if (timer) clearTimeout(timer);
      if (io) io.disconnect();
      if (mq && mq.removeEventListener) mq.removeEventListener('change', onMq);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('wheel', cancelPlayback);
      window.removeEventListener('touchstart', cancelPlayback);
      const scene = sceneRef.current;
      sceneRef.current = null;
      if (scene) {
        try { scene.dispose(); } catch (e) { /* noop */ }
      }
      playingRef.current = false;
    };
  }, [timeForScroll, scrollToTime, stopPlaying, updateHud]);

  const handleScrub = (e) => {
    stopPlaying();
    const t = clamp(parseFloat(e.target.value) || 0, 0, DURATION);
    targetRef.current = t;
    scrollToTime(t);
  };

  const jumpToChapter = (ch) => {
    stopPlaying();
    const t = clamp(ch.t0 + 0.75, 0, DURATION);
    targetRef.current = t;
    scrollToTime(t);
  };

  const skipToContent = () => {
    stopPlaying();
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const docTop = rect.top + window.scrollY;
    // land with the next section just below the 80px sticky navbar
    window.scrollTo(0, docTop + el.offsetHeight - 80);
    targetRef.current = DURATION;
  };

  const handlePlay = () => {
    if (playingRef.current) {
      stopPlaying();
      updateHud(timeRef.current);
    } else {
      startPlaying();
    }
  };

  const ticks = useMemo(() => CHAPTERS.map((ch) => ({ ...ch })), []);

  if (phase === 'fallback') {
    return <FallbackHero reason={fallbackReason} />;
  }

  const stageClass = [
    'h3d-stage',
    phase === 'ready' ? 'h3d-ready' : '',
    playing ? 'h3d-playing' : '',
    clean ? 'h3d-clean' : '',
  ].filter(Boolean).join(' ');

  return (
    <section
      ref={trackRef}
      id="cinema-hero"
      className="h3d-track"
      style={{ height: `calc(100vh + ${SCROLL_LEN}px)` }}
      aria-label="CINEMORA 3D cinema hero film — scroll to play"
    >
      <div ref={stageRef} className={stageClass}>
        <img
          className="h3d-poster"
          src={`${PUBLIC_BASE}poster.jpg`}
          alt=""
          aria-hidden="true"
          fetchPriority="high"
        />
        <canvas
          ref={canvasRef}
          className="h3d-canvas"
          aria-label="CINEMORA 3D cinema auditorium film"
        />
        <div className="h3d-vignette" aria-hidden="true" />

        <div className="h3d-hud">
          {/* top-right meta + skip */}
          <div className="h3d-meta">
            <span className="h3d-pill">3D HERO FILM</span>
            <span className="h3d-mono" ref={clockRef}>00:00.0 / 00:45.0</span>
            <button type="button" className="h3d-skip" onClick={skipToContent}>
              <span>Skip intro</span>
              <FiChevronDown aria-hidden="true" />
            </button>
          </div>

          {/* chapter marker */}
          <div className="h3d-chapter" ref={chapterRef}>
            <div className="h3d-chapter-numeral" ref={chapterNumeralRef}>I</div>
            <div className="h3d-chapter-text">
              <div className="h3d-chapter-kicker">CHAPTER</div>
              <div className="h3d-chapter-title" ref={chapterTitleRef}>The Premiere</div>
            </div>
          </div>

          {/* opening copy */}
          <div className="h3d-copy" ref={copyRef}>
            <div className="h3d-copy-kicker">CINEMORA — INDEPENDENT CINEMA BOOKING</div>
            <h1>Every seat.<br />Every screen.</h1>
            <p>Scroll to walk into the auditorium. The film runs 45 seconds.</p>
            <div className="h3d-actions">
              <Link to="/movies" className="h3d-btn h3d-btn-primary">
                <span>Browse showtimes</span>
                <FiArrowRight aria-hidden="true" />
              </Link>
              <button type="button" className="h3d-btn h3d-btn-ghost" onClick={handlePlay}>
                <span className="h3d-icon-play" style={{ display: 'inline-flex' }}><FiPlay aria-hidden="true" /></span>
                <span className="h3d-icon-pause"><FiPause aria-hidden="true" /></span>
                <span>{playing ? 'Pause the film' : 'Play the 45s film'}</span>
              </button>
              <button type="button" className="h3d-btn h3d-btn-ghost" onClick={() => setClean((c) => !c)}>
                <FiEyeOff aria-hidden="true" />
                <span>Hide interface</span>
              </button>
            </div>
          </div>

          {/* bottom scrubber */}
          <div className="h3d-bottom">
            <div className="h3d-scrub-wrap">
              <input
                ref={scrubRef}
                className="h3d-scrub"
                type="range"
                min="0"
                max={DURATION}
                step="0.01"
                defaultValue="0"
                aria-label="Film timeline — scroll or drag to scrub"
                onChange={handleScrub}
              />
              <div className="h3d-ticks">
                {ticks.map((ch, i) => (
                  <button
                    key={ch.numeral}
                    type="button"
                    className="h3d-tick"
                    ref={(el) => { tickRefs.current[i] = el; }}
                    onClick={() => jumpToChapter(ch)}
                  >
                    {ch.numeral} · {ch.title}
                  </button>
                ))}
              </div>
            </div>
            <div className="h3d-bottom-row">
              <span className="h3d-hint" ref={hintRef}>
                Scroll to scrub the film — play, drag or use the arrow keys
              </span>
              <span className="h3d-hint-right h3d-mono" ref={progressLabelRef}>0%</span>
            </div>
          </div>
        </div>

        {/* restore button for clean mode */}
        {clean && (
          <button type="button" className="h3d-restore" onClick={() => setClean(false)}>
            <FiEye aria-hidden="true" />
            <span>Show interface</span>
          </button>
        )}

        {/* loader */}
        <div className={`h3d-loader ${phase === 'ready' ? 'h3d-loader-done' : ''}`} aria-hidden={phase === 'ready'}>
          <div className="h3d-loader-inner">
            <div className="h3d-loader-mark">CINEMORA</div>
            <div className="h3d-loader-sub">Preparing the auditorium</div>
            <div className="h3d-loader-bar">
              <div className="h3d-loader-fill" ref={loaderFillRef} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default CinemaHero3D;
