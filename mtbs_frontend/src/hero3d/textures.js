import * as THREE from 'three';

// ---------- helpers ----------
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function canvasTex(canvas, srgb = true, anisotropy = 8) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = anisotropy;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function noiseOverlay(ctx, w, h, amount, seed = 1, scale = 1) {
  const r = mulberry32(seed);
  const n = Math.floor((w * h) / (18 * scale));
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h;
    const v = r() < 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${(r() * amount).toFixed(3)})`;
    ctx.fillRect(x, y, 1 + r() * 1.5, 1 + r() * 1.5);
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const CREAM = '#f2e5cc';
const GOLD = '#f0b54a';
const DEEP = '#6d0d1d';
const CRIMSON = '#8f1428';

// ---------- popcorn bucket wrap (cylindrical) ----------
// Note: cylUV maps local +Z (the front of the prop) to u = 0.5, and the camera
// only sees roughly the central third of the wrap, so the wordmark is kept
// inside a narrow medallion (|u - 0.5| < ~0.16) to stay fully readable.
export function makeBucketCanvas() {
  const W = 1024, H = 512;
  const c = makeCanvas(W, H), ctx = c.getContext('2d');
  // stripes
  const stripes = 26;
  const sw = W / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? CRIMSON : CREAM;
    ctx.fillRect(i * sw, 0, sw + 0.6, H);
  }
  // soft shading top/bottom + side falloff on the stripes
  let g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(0,0,0,0.34)');
  g.addColorStop(0.12, 'rgba(0,0,0,0.0)');
  g.addColorStop(0.86, 'rgba(0,0,0,0.0)');
  g.addColorStop(1, 'rgba(0,0,0,0.38)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // gold bands
  ctx.fillStyle = GOLD;
  ctx.fillRect(0, 44, W, 18);
  ctx.fillRect(0, 450, W, 18);
  ctx.fillStyle = 'rgba(110,65,10,0.45)';
  ctx.fillRect(0, 62, W, 2); ctx.fillRect(0, 450, W, 2);
  // center medallion — sized to fit the visible front arc
  const mx = W / 2;
  roundRect(ctx, mx - 186, 140, 372, 232, 26);
  ctx.fillStyle = DEEP; ctx.fill();
  ctx.lineWidth = 7; ctx.strokeStyle = GOLD; ctx.stroke();
  roundRect(ctx, mx - 174, 152, 348, 208, 18);
  ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(240,181,74,0.55)'; ctx.stroke();
  // tiny stars above / below the wordmark
  ctx.fillStyle = GOLD;
  drawStar(ctx, mx - 128, 196, 12, 5);
  drawStar(ctx, mx, 182, 15, 5);
  drawStar(ctx, mx + 128, 196, 12, 5);
  // wordmark
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fbf1de';
  ctx.font = '800 58px HeroOutfit, sans-serif';
  drawSpaced(ctx, 'CINEMORA', mx, 250, 2);
  ctx.fillStyle = GOLD;
  ctx.font = '600 25px "HeroJakarta", sans-serif';
  drawSpaced(ctx, 'POPCORN', mx, 316, 9);
  // subtle paper grain
  noiseOverlay(ctx, W, H, 0.05, 7, 1);
  return c;
}

// ---------- soda cup wrap (cylindrical) ----------
export function makeCupCanvas() {
  const W = 1024, H = 512;
  const c = makeCanvas(W, H), ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#6d0e1c');
  g.addColorStop(0.5, '#9c172e');
  g.addColorStop(1, '#6d0e1c');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // subtle diagonal pinstripes
  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  ctx.lineWidth = 10;
  for (let x = -H; x < W + H; x += 56) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + H, H); ctx.stroke();
  }
  // top/bottom bands
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(0, 0, W, 44); ctx.fillRect(0, H - 36, W, 36);
  ctx.fillStyle = GOLD;
  ctx.fillRect(0, 56, W, 8); ctx.fillRect(0, 450, W, 8);
  // wordmark — also kept inside the readable front arc
  const mx = W / 2;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fbf1de';
  ctx.font = '800 54px HeroOutfit, sans-serif';
  drawSpaced(ctx, 'CINEMORA', mx, 228, 2);
  ctx.fillStyle = GOLD;
  ctx.font = '600 26px "HeroJakarta", sans-serif';
  drawSpaced(ctx, 'CINEMA SODA', mx, 296, 5);
  // small gold ornament under the subtitle
  ctx.fillStyle = GOLD;
  ctx.fillRect(mx - 60, 330, 120, 2.5);
  drawStar(ctx, mx - 82, 332, 9, 5);
  drawStar(ctx, mx + 82, 332, 9, 5);
  noiseOverlay(ctx, W, H, 0.04, 11, 1);
  return c;
}

function drawStar(ctx, cx, cy, r, n = 5) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const rad = i % 2 === 0 ? r : r * 0.44;
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath(); ctx.fill();
}

function drawSpaced(ctx, text, cx, y, spacing) {
  // canvas letterSpacing is supported in modern Chrome; fall back to manual
  if ('letterSpacing' in ctx) {
    const prev = ctx.letterSpacing;
    ctx.letterSpacing = spacing + 'px';
    ctx.fillText(text, cx + spacing / 2, y);
    ctx.letterSpacing = prev;
    return;
  }
  let total = 0;
  for (const ch of text) total += ctx.measureText(ch).width + spacing;
  total -= spacing;
  let x = cx - total / 2;
  ctx.textAlign = 'left';
  for (const ch of text) {
    ctx.fillText(ch, x, y);
    x += ctx.measureText(ch).width + spacing;
  }
  ctx.textAlign = 'center';
}

// ---------- ticket ----------
function ticketPaper(ctx, W, H, seed) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#f4ead6');
  g.addColorStop(0.6, '#ebdfc6');
  g.addColorStop(1, '#e2d2b5');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const r = mulberry32(seed);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(${120 + r() * 60},${95 + r() * 50},${60 + r() * 40},${r() * 0.05})`;
    ctx.fillRect(r() * W, r() * H, 1 + r() * 3, 1);
  }
  // edge darkening
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.72);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(60,35,15,0.22)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
}

function drawQR(ctx, x, y, size, seed = 42) {
  const n = 21;
  const m = size / n;
  const r = mulberry32(seed);
  ctx.fillStyle = '#fbf7ee';
  ctx.fillRect(x - 8, y - 8, size + 16, size + 16);
  ctx.fillStyle = '#15130f';
  const finder = (fx, fy) => {
    ctx.fillRect(x + fx * m, y + fy * m, 7 * m, 7 * m);
    ctx.fillStyle = '#fbf7ee';
    ctx.fillRect(x + (fx + 1) * m, y + (fy + 1) * m, 5 * m, 5 * m);
    ctx.fillStyle = '#15130f';
    ctx.fillRect(x + (fx + 2) * m, y + (fy + 2) * m, 3 * m, 3 * m);
  };
  finder(0, 0); finder(n - 7, 0); finder(0, n - 7);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const inFinder = (i < 8 && j < 8) || (i >= n - 8 && j < 8) || (i < 8 && j >= n - 8);
      if (inFinder) continue;
      if (r() > 0.52) ctx.fillRect(x + i * m + 0.3, y + j * m + 0.3, m - 0.6, m - 0.6);
    }
  }
}

export function makeTicketMainCanvas() {
  const W = 1024, H = 658;
  const c = makeCanvas(W, H), ctx = c.getContext('2d');
  ticketPaper(ctx, W, H, 21);
  const ink = '#17151a';
  const sub = '#6c5a45';
  // header
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = ink;
  ctx.font = '800 46px HeroOutfit, sans-serif';
  drawSpacedLeft(ctx, 'CINEMORA', 56, 86, 3);
  ctx.fillStyle = sub;
  ctx.font = '600 22px "HeroJakarta", sans-serif';
  ctx.textAlign = 'right';
  drawSpacedRight(ctx, 'DIGITAL PASS  ·  No. 004512', W - 56, 84, 2);
  ctx.strokeStyle = 'rgba(30,25,20,0.55)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(56, 112); ctx.lineTo(W - 56, 112); ctx.stroke();
  // gold accent square
  ctx.fillStyle = '#b8891f';
  ctx.fillRect(56, 140, 16, 16);

  ctx.textAlign = 'left';
  ctx.fillStyle = ink;
  ctx.font = '800 112px HeroOutfit, sans-serif';
  drawSpacedLeft(ctx, 'ADMIT ONE', 54, 268, 3);
  ctx.fillStyle = '#8f1428';
  ctx.font = '700 58px HeroOutfit, sans-serif';
  ctx.fillText('ROW 07', 56, 372);
  ctx.fillStyle = ink;
  ctx.fillText('·', 300, 370);
  ctx.fillText('SEAT 12', 344, 372);
  ctx.fillStyle = sub;
  ctx.font = '600 30px "HeroJakarta", sans-serif';
  ctx.fillText('SCREEN 01  ·  IMAX 70MM  ·  FRI 19:45', 56, 432);
  ctx.fillText('CINEMORA CENTRAL  ·  AUDITORIUM 2', 56, 476);

  // dashed divider
  ctx.strokeStyle = 'rgba(30,25,20,0.4)'; ctx.lineWidth = 2;
  ctx.setLineDash([9, 8]);
  ctx.beginPath(); ctx.moveTo(56, 502); ctx.lineTo(W - 56, 502); ctx.stroke();
  ctx.setLineDash([]);

  // barcode
  const r = mulberry32(9);
  let bx = 56;
  while (bx < 560) {
    const w = 2 + Math.floor(r() * 5);
    const gap = 2 + Math.floor(r() * 4);
    ctx.fillStyle = ink;
    ctx.fillRect(bx, 532, w, 76);
    bx += w + gap;
  }
  // QR
  drawQR(ctx, 768, 168, 196, 42);
  ctx.fillStyle = sub; ctx.textAlign = 'center';
  ctx.font = '600 20px "HeroJakarta", sans-serif';
  drawSpaced(ctx, 'SCAN AT GATE', 866, 402, 3);
  ctx.textAlign = 'left';
  noiseOverlay(ctx, W, H, 0.04, 31, 1);
  return c;
}

export function makeTicketStubCanvas() {
  const W = 300, H = 560;
  const c = makeCanvas(W, H), ctx = c.getContext('2d');
  ticketPaper(ctx, W, H, 33);
  const ink = '#17151a', sub = '#6c5a45';
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = ink;
  ctx.font = '800 38px HeroOutfit, sans-serif';
  drawSpaced(ctx, 'CINEMORA', W / 2, 72, 2);
  ctx.strokeStyle = 'rgba(30,25,20,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(34, 98); ctx.lineTo(W - 34, 98); ctx.stroke();
  ctx.fillStyle = '#8f1428';
  ctx.font = '800 70px HeroOutfit, sans-serif';
  ctx.fillText('07', 96, 208);
  ctx.fillStyle = ink;
  ctx.fillText('12', 210, 208);
  ctx.fillStyle = sub;
  ctx.font = '600 19px "HeroJakarta", sans-serif';
  drawSpaced(ctx, 'ROW', 96, 240, 4);
  drawSpaced(ctx, 'SEAT', 210, 240, 4);
  // rotated brand
  ctx.save();
  ctx.translate(W / 2, 398); ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = ink; ctx.font = '800 34px HeroOutfit, sans-serif';
  drawSpaced(ctx, 'ADMIT ONE', 0, 0, 6);
  ctx.restore();
  ctx.fillStyle = '#b8891f';
  ctx.font = '700 22px "HeroJakarta", sans-serif';
  drawSpaced(ctx, 'STUB', W / 2, 528, 5);
  noiseOverlay(ctx, W, H, 0.04, 35, 1);
  return c;
}

function drawSpacedLeft(ctx, text, x, y, spacing) {
  if ('letterSpacing' in ctx) {
    const prev = ctx.letterSpacing; ctx.letterSpacing = spacing + 'px';
    ctx.fillText(text, x, y); ctx.letterSpacing = prev; return;
  }
  let cx = x;
  for (const ch of text) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + spacing; }
}
function drawSpacedRight(ctx, text, x, y, spacing) {
  ctx.textAlign = 'left';
  let w = 0;
  for (const ch of text) w += ctx.measureText(ch).width + spacing;
  w -= spacing;
  ctx.fillText(text, x - w, y);
  ctx.textAlign = 'right';
}

// ---------- procedural sci-fi vista ----------
// The vista is rendered once into separate parallax layers (sky, ringed planet,
// horizon haze, far / mid / near dunes), then composited on the screen canvas
// every frame with a slow push-in so the shot has real depth instead of being
// a flat card.
function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
function sstep(a, b, x) { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }
function ihash2(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise2(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = ihash2(xi, yi, seed), b = ihash2(xi + 1, yi, seed);
  const c = ihash2(xi, yi + 1, seed), d = ihash2(xi + 1, yi + 1, seed);
  const ab = a + (b - a) * u, cd = c + (d - c) * u;
  return ab + (cd - ab) * v;
}
function fbm2(x, y, seed, oct = 4) {
  let f = 0, amp = 0.5, sum = 0;
  for (let i = 0; i < oct; i++) {
    f += amp * vnoise2(x, y, seed + i * 17);
    sum += amp; x = x * 2.03 + 1.7; y = y * 2.03 - 0.9; amp *= 0.5;
  }
  return f / sum;
}
function ramp(stops, v) {
  if (v <= stops[0][0]) return stops[0];
  for (let i = 1; i < stops.length; i++) {
    if (v <= stops[i][0]) {
      const a = stops[i - 1], b = stops[i];
      const t = (v - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
    }
  }
  return stops[stops.length - 1];
}

function ringDensity(rr) {
  // radial density profile of the ring system (rr = radius / planet radius)
  const edge = sstep(1.25, 1.30, rr) * (1 - sstep(1.87, 1.95, rr));
  if (edge <= 0) return 0;
  let d = 0;
  d += 0.62 * sstep(1.25, 1.29, rr) * (1 - sstep(1.49, 1.55, rr));        // inner B ring
  d += 0.92 * sstep(1.55, 1.60, rr) * (1 - sstep(1.79, 1.85, rr));        // outer A ring
  d += 0.30 * sstep(1.86, 1.90, rr) * (1 - sstep(1.93, 1.96, rr));        // thin outer ring
  // gaps: Cassini division + Encke-style narrow gaps
  const gap = 1 - 0.94 * sstep(1.515, 1.545, rr) * (1 - sstep(1.575, 1.605, rr));
  const gap2 = 1 - 0.86 * Math.exp(-Math.pow((rr - 1.775) / 0.011, 2));
  const gap3 = 1 - 0.55 * Math.exp(-Math.pow((rr - 1.665) / 0.009, 2));
  // fine ringlet texture
  const tex = 0.64 + 0.20 * Math.sin(rr * 260.0) + 0.14 * Math.sin(rr * 97.0 + 1.3)
    + 0.10 * Math.sin(rr * 41.0 + 0.4) + 0.28 * (vnoise2(rr * 90.0, 3.7, 91) - 0.5);
  return clamp01(edge * d * gap * gap2 * gap3 * Math.max(0.18, tex));
}

export function makeSciFiLayers() {
  const W = 1280, H = 528, LS = 1.5, LW = Math.round(W * LS), LH = Math.round(H * LS);
  const k = LW / W;
  const rng = mulberry32(20260218);

  // ======================= sky (stars, nebula, sun, clouds) =======================
  const sky = makeCanvas(LW, LH);
  {
    const ctx = sky.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, LH);
    g.addColorStop(0.00, '#03040f');
    g.addColorStop(0.20, '#060f24');
    g.addColorStop(0.38, '#0d2942');
    g.addColorStop(0.52, '#1f4858');
    g.addColorStop(0.61, '#4f5a58');
    g.addColorStop(0.68, '#a5664a');
    g.addColorStop(0.725, '#e79b5c');
    g.addColorStop(0.76, '#ffd595');
    g.addColorStop(0.79, '#d98450');
    g.addColorStop(0.85, '#442a2c');
    g.addColorStop(1.00, '#130c14');
    ctx.fillStyle = g; ctx.fillRect(0, 0, LW, LH);

    // soft nebula clouds
    const nebula = (cx, cy, rx, ry, col, a) => {
      ctx.save(); ctx.translate(cx * LW, cy * LH); ctx.scale(1, ry / rx);
      const ng = ctx.createRadialGradient(0, 0, 0, 0, 0, rx * LW);
      ng.addColorStop(0, `rgba(${col},${a})`);
      ng.addColorStop(0.55, `rgba(${col},${a * 0.35})`);
      ng.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = ng; ctx.beginPath(); ctx.arc(0, 0, rx * LW, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    };
    nebula(0.18, 0.20, 0.34, 0.16, '46,96,140', 0.30);
    nebula(0.52, 0.10, 0.26, 0.12, '60,52,120', 0.22);
    nebula(0.85, 0.30, 0.30, 0.14, '140,70,70', 0.14);
    nebula(0.08, 0.50, 0.24, 0.08, '40,110,120', 0.18);

    // milky way band (rotated soft stripe + dense faint stars)
    ctx.save();
    ctx.translate(LW * 0.46, LH * 0.34);
    ctx.rotate(-0.42);
    const mw = ctx.createLinearGradient(0, -LH * 0.16, 0, LH * 0.16);
    mw.addColorStop(0, 'rgba(120,150,190,0)');
    mw.addColorStop(0.5, 'rgba(150,170,205,0.13)');
    mw.addColorStop(1, 'rgba(120,150,190,0)');
    ctx.fillStyle = mw; ctx.fillRect(-LW * 0.7, -LH * 0.16, LW * 1.4, LH * 0.32);
    for (let i = 0; i < 520; i++) {
      const x = (rng() - 0.5) * LW * 1.3;
      const y = (rng() - 0.5) * LH * 0.26 * Math.pow(rng(), 0.6);
      const a = 0.10 + rng() * 0.45, s = (0.6 + rng() * 1.1) * k;
      ctx.fillStyle = `rgba(${200 + rng() * 40},${210 + rng() * 35},255,${a})`;
      ctx.fillRect(x, y, s, s);
    }
    ctx.restore();

    // starfield: varied brightness, colour temperature, a few bright stars
    for (let i = 0; i < 780; i++) {
      const x = rng() * LW, y = Math.pow(rng(), 1.35) * LH * 0.66;
      const mag = Math.pow(rng(), 3.2);
      const s = (0.6 + mag * 2.2) * k;
      const a = 0.28 + rng() * 0.62;
      const warm = rng();
      const cr = Math.round(215 + warm * 40), cg = Math.round(222 + warm * 22), cb = Math.round(255 - warm * 30);
      ctx.fillStyle = `rgba(${cr},${cg},${cb},${a})`;
      ctx.beginPath(); ctx.arc(x, y, s * 0.55, 0, Math.PI * 2); ctx.fill();
      if (mag > 0.86) {
        const gl = ctx.createRadialGradient(x, y, 0, x, y, s * 3.6);
        gl.addColorStop(0, `rgba(${cr},${cg},${cb},0.38)`);
        gl.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
        ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(x, y, s * 3.6, 0, Math.PI * 2); ctx.fill();
      }
    }

    // sun glow near the horizon
    const sunX = W * 0.335 * k, sunY = H * 0.725 * k;
    let sg = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, 520 * k);
    sg.addColorStop(0.00, 'rgba(255,246,224,1)');
    sg.addColorStop(0.035, 'rgba(255,236,200,0.98)');
    sg.addColorStop(0.085, 'rgba(255,205,135,0.75)');
    sg.addColorStop(0.25, 'rgba(255,150,72,0.34)');
    sg.addColorStop(0.55, 'rgba(230,105,50,0.12)');
    sg.addColorStop(1.00, 'rgba(200,80,40,0)');
    ctx.fillStyle = sg; ctx.fillRect(0, 0, LW, LH);
    // anamorphic flare streak
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const fl = ctx.createLinearGradient(sunX - 420 * k, 0, sunX + 420 * k, 0);
    fl.addColorStop(0, 'rgba(255,160,90,0)');
    fl.addColorStop(0.5, 'rgba(255,210,150,0.35)');
    fl.addColorStop(1, 'rgba(255,160,90,0)');
    ctx.fillStyle = fl;
    ctx.beginPath(); ctx.ellipse(sunX, sunY, 420 * k, 7 * k, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // thin cloud streaks near the horizon
    for (let i = 0; i < 16; i++) {
      const cx = (0.02 + rng() * 0.96) * LW;
      const cy = (0.60 + rng() * 0.11) * LH;
      const rw = (0.08 + rng() * 0.18) * LW, rh = (2 + rng() * 5) * k;
      const dark = rng() < 0.45;
      ctx.save(); ctx.translate(cx, cy); ctx.scale(1, rh / rw);
      const cg = ctx.createRadialGradient(0, 0, 0, 0, 0, rw);
      if (dark) { cg.addColorStop(0, 'rgba(38,30,52,0.42)'); cg.addColorStop(1, 'rgba(38,30,52,0)'); }
      else { cg.addColorStop(0, 'rgba(255,189,120,0.34)'); cg.addColorStop(1, 'rgba(255,189,120,0)'); }
      ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(0, 0, rw, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    // dither against gradient banding
    const img = ctx.getImageData(0, 0, LW, LH);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (rng() - 0.5) * 4.2;
      d[i] = Math.max(0, Math.min(255, d[i] + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    }
    ctx.putImageData(img, 0, 0);
  }
  // ======================= planet + rings (per-pixel shaded) =======================
  const planet = makeCanvas(LW, LH);
  {
    const ctx = planet.getContext('2d');
    const pxc = W * 0.695 * k, pyc = H * 0.305 * k, pr = 166 * k;
    // unit vector toward the sun (view coords: x right, y up, z toward viewer)
    const L = [-0.78, -0.50, 0.36];
    { const ll = Math.hypot(L[0], L[1], L[2]); L[0] /= ll; L[1] /= ll; L[2] /= ll; }

    const bx0 = Math.max(0, Math.floor(pxc - pr * 2.0));
    const bx1 = Math.min(LW, Math.ceil(pxc + pr * 2.0));
    const by0 = Math.max(0, Math.floor(pyc - pr * 1.1));
    const by1 = Math.min(LH, Math.ceil(pyc + pr * 1.1));
    const bw = bx1 - bx0, bh = by1 - by0;
    const img = ctx.createImageData(bw, bh);
    const d = img.data;

    const stops = [
      [0.00, 16, 24, 44], [0.24, 38, 54, 84], [0.44, 96, 84, 98],
      [0.62, 176, 118, 86], [0.80, 234, 176, 120], [1.00, 255, 232, 192],
    ];
    const cR = Math.cos(-0.32), sR = Math.sin(-0.32);   // screen tilt of ring system
    const squash = 0.235;
    const ringCol = [1.00, 0.88, 0.70];

    for (let yy = 0; yy < bh; yy++) {
      const sy = by0 + yy + 0.5;
      const dy = sy - pyc;
      for (let xx = 0; xx < bw; xx++) {
        const sx = bx0 + xx + 0.5;
        const dx = sx - pxc;
        const r2 = dx * dx + dy * dy;
        const inside = r2 < pr * pr;
        let plR = 0, plG = 0, plB = 0, plA = 0;
        let zPlanet = -1e9;

        if (inside) {
          const nx = dx / pr, ny = -dy / pr;           // view space, y up
          const nz = Math.sqrt(Math.max(0, 1 - r2 / (pr * pr)));
          zPlanet = nz * pr;
          const ndl = nx * L[0] + ny * L[1] + nz * L[2];
          const diff = Math.pow(sstep(-0.02, 0.66, ndl), 1.35);

          // turbulent cloud bands (latitude bands warped by fbm)
          const warp = fbm2(nx * 1.45 + 11.3, ny * 1.45 + 4.7, 7, 3) - 0.5;
          const lat = ny * 3.6 + warp * 1.25 + nx * 0.35;
          const bandVal = 0.5 + 0.5 * Math.sin(lat * 5.0 + 0.85 * Math.sin(lat * 2.0 + 1.7));
          const turb = fbm2(nx * 2.6 + bandVal * 0.9, ny * 2.6 + 9.1 + warp * 1.4, 13, 4);
          const stormDx = nx - 0.22, stormDy = ny - 0.10;
          const storm = Math.exp(-(stormDx * stormDx * 15 + stormDy * stormDy * 46));
          const v = clamp01(bandVal * 0.52 + turb * 0.62 - 0.06 - storm * 0.16);
          const c = ramp(stops, v);
          let cr = c[1] / 255, cg = c[2] / 255, cb = c[3] / 255;
          // warm storm eye tint
          cr += storm * 0.16; cg += storm * 0.05; cb += storm * 0.02;

          // ring shadow cast onto the planet surface
          let ringSh = 0;
          const pY = -dy;                       // view-space y
          const tP = -pY / L[1];               // hit the ring plane y = 0
          if (tP > 0) {
            const hx = dx + tP * L[0], hz = zPlanet + tP * L[2];
            const rr = Math.hypot(hx, hz) / pr;
            ringSh = Math.min(1, ringDensity(rr) * 1.25);
          }
          const sun = diff * (1 - 0.96 * ringSh);

          // limb darkening + ambient night side
          const limb = 0.62 + 0.38 * Math.pow(nz, 0.45);
          const ambient = 0.010 + 0.020 * sstep(-0.9, 0.1, ndl);
          cr = cr * (sun * limb * 1.32 + ambient * 0.55);
          cg = cg * (sun * limb * 1.20 + ambient * 0.72);
          cb = cb * (sun * limb * 1.05 + ambient * 1.00);

          // atmospheric scattering on the limb
          const fres = Math.pow(1 - nz, 2.7);
          const sunSide = sstep(-0.55, 0.45, ndl);
          const rimR = 0.22 * (1 - sunSide) + 1.00 * sunSide;
          const rimG = 0.38 * (1 - sunSide) + 0.62 * sunSide;
          const rimB = 0.72 * (1 - sunSide) + 0.34 * sunSide;
          const rimAmt = fres * (0.30 + 0.85 * sunSide);
          cr += rimR * rimAmt; cg += rimG * rimAmt; cb += rimB * rimAmt;

          const edge = Math.min(1, (pr - Math.sqrt(r2)) / 1.4 + 0.25);
          plR = cr; plG = cg; plB = cb; plA = clamp01(edge);
        }

        // ring system for this pixel
        let rA = 0, rR = 0, rG = 0, rB = 0, ringFront = false;
        const lx = dx * cR + dy * sR;          // inverse of ctx.rotate(-0.32)
        const ly = -dx * sR + dy * cR;
        const ringZ = ly / squash;
        const ringR = Math.hypot(lx, ringZ);
        const rr = ringR / pr;
        if (rr > 1.24 && rr < 1.97) {
          const dens = ringDensity(rr);
          if (dens > 0.004) {
            // planet shadow on the rings
            const tS = -(lx * L[0] + ringZ * L[2]);
            let shadow = 0;
            if (tS > 0) {
              const q2 = ringR * ringR - tS * tS;
              if (q2 < pr * pr * 0.94) shadow = 1 - sstep(pr * pr * 0.55, pr * pr * 0.95, q2);
            }
            const light = 1 - 0.86 * shadow;
            const fine = 0.80 + 0.22 * Math.sin(rr * 210.0 + 1.0) + 0.14 * Math.sin(rr * 77.0 + 0.6);
            rR = ringCol[0] * light * fine;
            rG = ringCol[1] * light * fine;
            rB = ringCol[2] * light * fine;
            rA = clamp01(dens * (0.70 + 0.30 * light) * (0.72 + 0.28 * fine));
            ringFront = ringZ > zPlanet;
          }
        }

        // composite: back ring -> planet -> front ring
        let outR = 0, outG = 0, outB = 0, outA = 0;
        const over = (srcR, srcG, srcB, srcA) => {
          if (srcA <= 0) return;
          const ia = 1 - srcA;
          outR = srcR * srcA + outR * ia;
          outG = srcG * srcA + outG * ia;
          outB = srcB * srcA + outB * ia;
          outA = srcA + outA * ia;
        };
        if (rA > 0 && !ringFront) over(rR, rG, rB, rA);
        if (plA > 0) over(plR, plG, plB, plA);
        if (rA > 0 && ringFront) over(rR, rG, rB, rA);

        if (outA > 0.002) {
          const i = (yy * bw + xx) * 4;
          // un-premultiply for canvas ImageData
          d[i] = Math.min(255, Math.round((outR / outA) * 255));
          d[i + 1] = Math.min(255, Math.round((outG / outA) * 255));
          d[i + 2] = Math.min(255, Math.round((outB / outA) * 255));
          d[i + 3] = Math.round(Math.min(1, outA) * 255);
        }
      }
    }
    ctx.putImageData(img, bx0, by0);

    // soft atmospheric halo (additive)
    const halo = ctx.createRadialGradient(pxc, pyc, pr * 0.86, pxc, pyc, pr * 2.0);
    halo.addColorStop(0, 'rgba(140,185,220,0.30)');
    halo.addColorStop(0.35, 'rgba(150,120,150,0.12)');
    halo.addColorStop(1, 'rgba(120,90,140,0)');
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = halo; ctx.fillRect(pxc - pr * 2, pyc - pr * 2, pr * 4, pr * 4);
    ctx.restore();
  }

  // ======================= ridge helpers =======================
  const makeRidge = (opts) => {
    const c = makeCanvas(LW, LH), ctx = c.getContext('2d');
    const pts = [];
    for (let x = -30; x <= LW + 30; x += 10) {
      const u = x / LW;
      const y = opts.base * LH
        + Math.sin(u * 7.4 + opts.phase) * opts.amp * LH
        + Math.sin(u * 19.0 + opts.phase * 2.3) * opts.amp * LH * 0.34
        + Math.sin(u * 41.0 + opts.phase * 0.7) * opts.amp * LH * 0.13
        + (fbm2(u * 9.0, opts.phase * 3.1, opts.seed, 3) - 0.5) * opts.amp * LH * 0.50;
      pts.push([x, y]);
    }
    // body
    ctx.beginPath(); ctx.moveTo(-30, LH + 20);
    for (const [x, y] of pts) ctx.lineTo(x, y);
    ctx.lineTo(LW + 30, LH + 20); ctx.closePath();
    const bg = ctx.createLinearGradient(0, (opts.base - opts.amp * 1.6) * LH, 0, LH);
    bg.addColorStop(0, opts.top); bg.addColorStop(1, opts.bottom);
    ctx.fillStyle = bg; ctx.fill();
    // sunlit crest line, broken up so it reads as scattered light on the dune
    // rather than a clean vector stroke
    ctx.lineWidth = 2.2 * k; ctx.lineCap = 'round';
    ctx.strokeStyle = opts.rim;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      const facing = clamp01(0.5 + ((y1 - y0) / (opts.amp * LH * 0.30)) * 0.5);
      const flick = 0.22 + 0.78 * vnoise2(x0 * 0.018, opts.phase, opts.seed + 3);
      ctx.globalAlpha = (0.18 + 0.82 * facing) * flick;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    return { canvas: c, pts };
  };

  const far = makeRidge({
    base: 0.772, amp: 0.016, phase: 0.5, seed: 5,
    top: 'rgba(96,56,52,0.96)', bottom: 'rgba(64,36,38,0.96)', rim: 'rgba(255,164,102,0.55)',
  });
  const mid = makeRidge({
    base: 0.842, amp: 0.026, phase: 2.1, seed: 6,
    top: 'rgba(42,26,30,0.985)', bottom: 'rgba(22,14,19,0.995)', rim: 'rgba(255,144,84,0.5)',
  });

  // lone traveler silhouette standing on the middle ridge
  {
    const ctx = mid.canvas.getContext('2d');
    const fx = 0.432 * LW;
    let fy = 0.842 * LH;
    for (let i = 0; i < mid.pts.length - 1; i++) {
      if (mid.pts[i][0] <= fx && mid.pts[i + 1][0] >= fx) {
        const t = (fx - mid.pts[i][0]) / (mid.pts[i + 1][0] - mid.pts[i][0]);
        fy = mid.pts[i][1] + (mid.pts[i + 1][1] - mid.pts[i][1]) * t;
        break;
      }
    }
    ctx.save();
    ctx.translate(fx, fy);
    ctx.scale(k, k);
    const body = '#0d0a13';
    // staff
    ctx.strokeStyle = body; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-30, 4); ctx.lineTo(-24, -60); ctx.stroke();
    // legs with stride
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.moveTo(-5, -26); ctx.lineTo(5, -26); ctx.lineTo(7, -2); ctx.lineTo(0, -2); ctx.lineTo(1, -16); ctx.lineTo(-3, -15); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(2, -26); ctx.lineTo(11, -24); ctx.lineTo(20, -4); ctx.lineTo(14, -1); ctx.lineTo(8, -14); ctx.closePath(); ctx.fill();
    // long coat / cape
    ctx.beginPath();
    ctx.moveTo(-12, -58); ctx.lineTo(8, -59); ctx.lineTo(15, -44);
    ctx.quadraticCurveTo(22, -30, 13, -22); ctx.lineTo(-7, -24);
    ctx.quadraticCurveTo(-16, -34, -12, -58); ctx.closePath(); ctx.fill();
    // backpack
    ctx.beginPath(); ctx.moveTo(4, -56); ctx.lineTo(15, -53); ctx.lineTo(14, -34); ctx.lineTo(5, -36); ctx.closePath(); ctx.fill();
    // arm holding staff
    ctx.lineWidth = 5; ctx.strokeStyle = body;
    ctx.beginPath(); ctx.moveTo(-7, -50); ctx.lineTo(-18, -37); ctx.lineTo(-25, -36); ctx.stroke();
    // hood / helmet
    ctx.beginPath(); ctx.arc(-1, -66.5, 8.0, 0, Math.PI * 2); ctx.fill();
    // warm rim light on sun-facing (left) side
    ctx.strokeStyle = 'rgba(255,180,112,0.85)'; ctx.lineWidth = 1.9;
    ctx.beginPath(); ctx.arc(-1, -66.5, 8.0, Math.PI * 0.72, Math.PI * 1.34); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-12, -57); ctx.quadraticCurveTo(-17, -40, -12, -26); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-5, -26); ctx.lineTo(-7, -4); ctx.stroke();
    ctx.restore();
  }

  const near = makeRidge({
    base: 0.925, amp: 0.034, phase: 4.2, seed: 7,
    top: 'rgba(15,11,17,1)', bottom: 'rgba(6,5,10,1)', rim: 'rgba(238,132,76,0.34)',
  });
  // small foreground rocks / scrub so the near dune is not a clean vector curve
  {
    const ctx = near.canvas.getContext('2d');
    const r = mulberry32(77);
    ctx.fillStyle = 'rgba(8,7,12,1)';
    for (let i = 0; i < 26; i++) {
      const x = (0.04 + r() * 0.92) * LW;
      let y = 0.925 * LH;
      for (let j = 0; j < near.pts.length - 1; j++) {
        if (near.pts[j][0] <= x && near.pts[j + 1][0] >= x) {
          const t = (x - near.pts[j][0]) / (near.pts[j + 1][0] - near.pts[j][0]);
          y = near.pts[j][1] + (near.pts[j + 1][1] - near.pts[j][1]) * t; break;
        }
      }
      const w = (6 + r() * 26) * k, h = (2 + r() * 9) * k;
      ctx.beginPath();
      ctx.ellipse(x, y + 2 * k - h * 0.25, w * 0.5, h, (r() - 0.5) * 0.4, Math.PI, Math.PI * 2);
      ctx.fill();
      if (r() < 0.4) {
        ctx.strokeStyle = 'rgba(230,130,80,0.22)'; ctx.lineWidth = 1.4 * k;
        ctx.beginPath(); ctx.arc(x, y + 2 * k - h * 0.25, w * 0.49, Math.PI * 1.06, Math.PI * 1.5); ctx.stroke();
      }
    }
  }

  // ======================= horizon haze =======================
  const haze = makeCanvas(LW, LH);
  {
    const ctx = haze.getContext('2d');
    const hg = ctx.createLinearGradient(0, LH * 0.58, 0, LH * 0.94);
    hg.addColorStop(0.00, 'rgba(255,178,112,0)');
    hg.addColorStop(0.34, 'rgba(255,176,110,0.30)');
    hg.addColorStop(0.52, 'rgba(255,158,96,0.17)');
    hg.addColorStop(0.78, 'rgba(120,70,64,0.08)');
    hg.addColorStop(1.00, 'rgba(60,36,40,0)');
    ctx.fillStyle = hg; ctx.fillRect(0, 0, LW, LH);
    ctx.save(); ctx.translate(0.335 * LW, 0.80 * LH); ctx.scale(1, 0.22);
    const g2 = ctx.createRadialGradient(0, 0, 0, 0, 0, LW * 0.34);
    g2.addColorStop(0, 'rgba(255,196,128,0.34)');
    g2.addColorStop(1, 'rgba(255,180,110,0)');
    ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(0, 0, LW * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  return { sky, planet, haze, far: far.canvas, mid: mid.canvas, near: near.canvas, W, H, LW, LH };
}

// flat composite (used for quick previews / fallback)
export function makeSciFiCanvas() {
  const L = makeSciFiLayers();
  const c = makeCanvas(L.W, L.H), ctx = c.getContext('2d');
  for (const layer of [L.sky, L.planet, L.haze, L.far, L.mid, L.near]) ctx.drawImage(layer, 0, 0, L.W, L.H);
  return c;
}

// ---------- title card shown on the screen at the end ----------
export function makeTitleCanvas() {
  const W = 1280, H = 528;
  const c = makeCanvas(W, H), ctx = c.getContext('2d');
  // deep backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#04050c');
  bg.addColorStop(0.5, '#080611');
  bg.addColorStop(1, '#05040a');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // crimson radial glow behind the wordmark
  let g = ctx.createRadialGradient(W / 2, H * 0.54, 10, W / 2, H * 0.54, W * 0.56);
  g.addColorStop(0, 'rgba(232,34,78,0.58)');
  g.addColorStop(0.34, 'rgba(176,24,58,0.34)');
  g.addColorStop(0.70, 'rgba(110,12,40,0.13)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // faint anamorphic streak through the middle
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const st = ctx.createLinearGradient(W * 0.06, 0, W * 0.94, 0);
  st.addColorStop(0, 'rgba(255,70,100,0)');
  st.addColorStop(0.5, 'rgba(255,120,140,0.20)');
  st.addColorStop(1, 'rgba(255,70,100,0)');
  ctx.fillStyle = st;
  ctx.beginPath(); ctx.ellipse(W / 2, H * 0.50, W * 0.46, H * 0.10, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // subtle dust of stars in the top corners
  const r = mulberry32(99);
  for (let i = 0; i < 140; i++) {
    const x = r() * W, y = r() * H * 0.5;
    ctx.fillStyle = `rgba(220,228,255,${(0.04 + r() * 0.14).toFixed(3)})`;
    ctx.fillRect(x, y, 1.4, 1.4);
  }
  // fine gold frame lines
  ctx.strokeStyle = 'rgba(255,200,98,0.82)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(W / 2 - 400, 128); ctx.lineTo(W / 2 + 400, 128); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W / 2 - 400, 408); ctx.lineTo(W / 2 + 400, 408); ctx.stroke();
  // little diamonds marking the ends of the hairlines
  const diamond = (x, y, s) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#ffc862'; ctx.fillRect(-s, -s, s * 2, s * 2); ctx.restore();
  };
  diamond(W / 2 - 400, 128, 4); diamond(W / 2 + 400, 128, 4);
  diamond(W / 2 - 400, 408, 4); diamond(W / 2 + 400, 408, 4);

  // NOW SHOWING
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffcb6e';
  ctx.font = '700 30px "HeroJakarta", sans-serif';
  drawSpaced(ctx, 'NOW  SHOWING', W / 2, 96, 13);
  // wordmark — double pass with bright fill + crimson bloom
  ctx.save();
  ctx.shadowColor = 'rgba(255,70,100,0.9)';
  ctx.shadowBlur = 60;
  ctx.fillStyle = '#fff8ec';
  ctx.font = '800 166px HeroOutfit, sans-serif';
  drawSpaced(ctx, 'CINEMORA', W / 2, 252, 22);
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#fffdf7';
  drawSpaced(ctx, 'CINEMORA', W / 2, 252, 22);
  ctx.restore();
  // subtitle
  ctx.fillStyle = '#fff1dc';
  ctx.font = '600 32px "HeroJakarta", sans-serif';
  drawSpaced(ctx, 'BOOK YOUR SEAT', W / 2, 366, 11);
  ctx.fillStyle = '#ffcb6e';
  ctx.font = '600 22px "HeroJakarta", sans-serif';
  drawSpaced(ctx, 'IMAX 70MM  ·  4K LASER  ·  DOLBY ATMOS', W / 2, 448, 5);
  // corner viewfinder brackets
  ctx.strokeStyle = 'rgba(255,200,98,0.62)'; ctx.lineWidth = 2.5;
  for (const [x, y, sx, sy] of [[52, 52, 1, 1], [W - 52, 52, -1, 1], [52, H - 52, 1, -1], [W - 52, H - 52, -1, -1]]) {
    ctx.beginPath(); ctx.moveTo(x + 42 * sx, y); ctx.lineTo(x, y); ctx.lineTo(x, y + 42 * sy); ctx.stroke();
  }
  noiseOverlay(ctx, W, H, 0.045, 91, 1);
  return c;
}

// ---------- small helpers ----------
export function makeDustSprite() {
  const S = 64;
  const c = makeCanvas(S, S), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.65)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.14)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  const t = canvasTex(c, true);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

export function makeBrushedNoise() {
  const W = 512, H = 512;
  const c = makeCanvas(W, H), ctx = c.getContext('2d');
  ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, W, H);
  const r = mulberry32(1234);
  for (let i = 0; i < 2600; i++) {
    const y = r() * H, x = r() * W, len = 20 + r() * 180;
    const v = Math.floor(118 + r() * 24);
    ctx.strokeStyle = `rgba(${v},${v},${v},0.5)`;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y + (r() - 0.5) * 2); ctx.stroke();
  }
  const t = canvasTex(c, false);
  return t;
}

export function makeSoftRoundNoise(seed = 5) {
  const W = 256, H = 256;
  const c = makeCanvas(W, H), ctx = c.getContext('2d');
  const r = mulberry32(seed);
  const img = ctx.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    const v = 128 + (r() - 0.5) * 70;
    img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvasTex(c, false);
}

// ---------- live screen content controller ----------
export function createScreenController({ noirImage, screenScheduleAt }) {
  const W = 1280, H = 528;
  const canvas = makeCanvas(W, H), ctx = canvas.getContext('2d');
  const layers = makeSciFiLayers();
  const title = makeTitleCanvas();
  // pre-baked screen-edge vignette (multiplied each frame)
  const vig = makeCanvas(W, H), vctx = vig.getContext('2d');
  const g = vctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, W * 0.66);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(150,150,155,1)');
  vctx.fillStyle = g; vctx.fillRect(0, 0, W, H);
  // film grain tile for the animated vista
  const grain = makeCanvas(256, 256);
  {
    const gr = grain.getContext('2d');
    const gi = gr.createImageData(256, 256);
    const rd = mulberry32(555);
    for (let i = 0; i < 256 * 256; i++) {
      const v = rd() < 0.5 ? 0 : 255;
      gi.data[i * 4] = v; gi.data[i * 4 + 1] = v; gi.data[i * 4 + 2] = v;
      gi.data[i * 4 + 3] = Math.floor(rd() * 34);
    }
    gr.putImageData(gi, 0, 0);
  }
  const grainPattern = ctx.createPattern(grain, 'repeat');

  const texture = canvasTex(canvas, true, 8);
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;

  const drawCover = (img, alpha, zoom, ox, oy, filter) => {
    if (alpha <= 0.001) return;
    const iw = img.width || img.videoWidth, ih = img.height || img.videoHeight;
    const scale = Math.max(W / iw, H / ih) * zoom;
    const dw = iw * scale, dh = ih * scale;
    const dx = (W - dw) / 2 + ox * W;
    const dy = (H - dh) / 2 + oy * H;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (filter) ctx.filter = filter;
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
  };

  // draw one parallax layer: zoom centred on the frame, pan in base pixels
  const drawLayer = (layer, zoom, ox, oy, alpha) => {
    if (alpha <= 0.001) return;
    const dw = W * zoom, dh = H * zoom;
    ctx.globalAlpha = alpha;
    ctx.drawImage(layer, (W - dw) / 2 + ox, (H - dh) / 2 + oy, dw, dh);
  };

  // layered sci-fi vista with a slow push-in (camera keeps moving through chapter III)
  const drawScifi = (alpha, t) => {
    if (alpha <= 0.001) return;
    const p = clamp01((t - 12) / 26);
    const e = p * p * (3 - 2 * p);
    ctx.save();
    drawLayer(layers.sky, 1.05 + 0.05 * e, -2 * e, 0, alpha);
    drawLayer(layers.planet, 1.05 + 0.085 * e, 3.5 * e, -2.5 * e, alpha);
    drawLayer(layers.haze, 1.06 + 0.07 * e, 0, 2 * e, alpha);
    drawLayer(layers.far, 1.075 + 0.09 * e, -1.5 * e, 1 * e, alpha);
    drawLayer(layers.mid, 1.095 + 0.15 * e, 2.5 * e, -1.5 * e, alpha);
    drawLayer(layers.near, 1.12 + 0.26 * e, -4 * e, 4 * e, alpha);
    // moving film grain hides any 8-bit banding left in the sky gradients
    ctx.globalAlpha = 0.55 * alpha;
    const fr = Math.floor(t * 12);
    const gx = Math.floor(ihash2(fr, 3, 9) * 256), gy = Math.floor(ihash2(fr, 7, 9) * 256);
    ctx.translate(-gx, -gy);
    ctx.fillStyle = grainPattern;
    ctx.fillRect(0, 0, W + 256, H + 256);
    ctx.restore();
  };

  let lastT = -1;
  function update(t, schedule, force = false) {
    if (!force && Math.abs(t - lastT) < 0.0005) return;
    lastT = t;
    const { a, b, title: ti } = schedule || screenScheduleAt(t);
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    // A: noir still with slow push-in
    if (a > 0.001 && noirImage) {
      const za = 1.05 + t * 0.0016;
      drawCover(noirImage, a, za, (t * 0.0008) - 0.02, -0.01 + t * 0.0002, 'brightness(1.22) contrast(1.10) saturate(1.12)');
    }
    // B: layered sci-fi vista with slow push-in + parallax
    if (b > 0.001) drawScifi(b, t);
    // Title card: dark backing fades in first so the card never ghosts over the vista
    if (ti > 0.001) {
      ctx.globalAlpha = ti;
      ctx.fillStyle = '#02030a';
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
      drawCover(title, ti, 1.015, 0, 0, 'brightness(1.06) contrast(1.04)');
    }
    ctx.globalAlpha = 1;
    // projector screen vignette
    ctx.globalAlpha = 0.85;
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(vig, 0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    // projector flicker (very subtle) + soft scanline shimmer
    const flick = 0.018 * Math.sin(t * 29.0) * Math.sin(t * 7.3) + 0.012 * Math.sin(t * 53.0);
    ctx.fillStyle = `rgba(255,240,225,${Math.max(0, 0.03 + flick)})`;
    ctx.fillRect(0, 0, W, H);
    // faint horizontal letterbox bars (2.39:1 feel inside the 2.42:1 screen)
    ctx.fillStyle = 'rgba(0,0,0,0.92)';
    ctx.fillRect(0, 0, W, 10); ctx.fillRect(0, H - 10, W, 10);
    texture.needsUpdate = true;
  }

  return { texture, canvas, update, W, H };
}
