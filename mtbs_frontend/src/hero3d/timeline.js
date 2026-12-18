// CINEMORA — 45 second cinematic hero timeline
// All positions are authored in Sculta space (x right, y toward screen, z up)
// and converted to Three.js (x, z, -y) in main.js.

export const DURATION = 45;

export const CHAPTERS = [
  { t0: 0.0,  t1: 8.0,  numeral: 'I',   title: 'The Premiere' },
  { t0: 8.0,  t1: 18.0, numeral: 'II',  title: 'The Auditorium' },
  { t0: 18.0, t1: 30.0, numeral: 'III', title: 'Down the Aisle' },
  { t0: 30.0, t1: 38.5, numeral: 'IV',  title: 'The Big Screen' },
  { t0: 38.5, t1: 45.0, numeral: 'V',   title: 'Take Your Seat' },
];

// pos / target: Sculta coordinates [x, y, z]
// fov: vertical FOV (deg); focus: metres; aperture/maxblur for BokehPass
export const CAMERA_KEYS = [
  { t: 0.0,  pos: [ 0.30, 6.30, 1.36], target: [-0.01, 8.16, 0.94], fov: 33, focus: 1.95, aperture: 0.0015,  maxblur: 0.011 },
  { t: 5.0,  pos: [ 0.20, 5.90, 1.46], target: [ 0.00, 8.45, 1.10], fov: 36, focus: 2.50, aperture: 0.0013,  maxblur: 0.010 },
  { t: 11.0, pos: [-0.05, 3.60, 2.25], target: [ 0.00, 10.25, 2.95], fov: 44, focus: 7.00, aperture: 0.0005,  maxblur: 0.008 },
  { t: 16.0, pos: [ 0.10, 2.20, 2.75], target: [ 0.00, 10.25, 3.15], fov: 46, focus: 8.60, aperture: 0.00042, maxblur: 0.007 },
  { t: 21.5, pos: [ 0.15, 4.10, 2.55], target: [ 0.00, 10.25, 3.25], fov: 47, focus: 6.60, aperture: 0.00045, maxblur: 0.007 },
  { t: 27.0, pos: [ 0.62, 5.20, 2.50], target: [ 0.00, 10.25, 3.46], fov: 46, focus: 5.40, aperture: 0.0005,  maxblur: 0.008 },
  { t: 33.0, pos: [ 1.30, 2.80, 3.30], target: [ 0.00, 10.25, 3.35], fov: 44, focus: 7.70, aperture: 0.0003,  maxblur: 0.006 },
  { t: 39.0, pos: [ 0.20, -0.20, 4.28], target: [ 0.00, 10.25, 3.15], fov: 43, focus: 10.4, aperture: 0.00022, maxblur: 0.005 },
  { t: 45.0, pos: [ 0.00, -2.55, 4.35], target: [ 0.00, 10.25, 3.05], fov: 43, focus: 13.0, aperture: 0.00018, maxblur: 0.004 },
];

export function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
export function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
export function lerp(a, b, t) { return a + (b - a) * t; }

// Non-uniform Catmull-Rom (cubic Hermite) over keyframes
function sampleScalar(keys, prop, t) {
  const n = keys.length;
  if (t <= keys[0].t) return keys[0][prop];
  if (t >= keys[n - 1].t) return keys[n - 1][prop];
  let i = 0;
  while (i < n - 2 && t > keys[i + 1].t) i++;
  const k0 = keys[i], k1 = keys[i + 1];
  const km = keys[Math.max(0, i - 1)], kn = keys[Math.min(n - 1, i + 2)];
  const dt = k1.t - k0.t;
  const u = (t - k0.t) / dt;
  const m0 = (i === 0) ? (k1[prop] - k0[prop]) / dt : (k1[prop] - km[prop]) / (k1.t - km.t);
  const m1 = (i + 1 === n - 1) ? (k1[prop] - k0[prop]) / dt : (kn[prop] - k1[prop]) / (kn.t - k1.t);
  const u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  return h00 * k0[prop] + h10 * dt * m0 + h01 * k1[prop] + h11 * dt * m1;
}

function comp(keys, t, prop, index) {
  const k2 = keys.map((k) => ({ t: k.t, v: k[prop][index] }));
  return sampleScalar(k2, 'v', t);
}

export function cameraStateAt(t) {
  const tt = clamp(t, 0, DURATION);
  return {
    pos: [
      comp(CAMERA_KEYS, tt, 'pos', 0),
      comp(CAMERA_KEYS, tt, 'pos', 1),
      comp(CAMERA_KEYS, tt, 'pos', 2),
    ],
    target: [
      comp(CAMERA_KEYS, tt, 'target', 0),
      comp(CAMERA_KEYS, tt, 'target', 1),
      comp(CAMERA_KEYS, tt, 'target', 2),
    ],
    fov: sampleScalar(CAMERA_KEYS, 'fov', tt),
    focus: sampleScalar(CAMERA_KEYS, 'focus', tt),
    aperture: sampleScalar(CAMERA_KEYS, 'aperture', tt),
    maxblur: sampleScalar(CAMERA_KEYS, 'maxblur', tt),
  };
}

// Screen film schedule (fraction 0..1 of the shared timeline)
export function screenScheduleAt(t) {
  // crossfade A->B between 12.5 and 17.5, B->title between 34.0 and 38.5
  const ab = smoothstep(12.5, 17.5, t);
  const bt = smoothstep(34.0, 38.5, t);
  return { a: 1 - ab, b: ab * (1 - bt), title: bt, phase: t };
}

export function chapterAt(t) {
  for (let i = CHAPTERS.length - 1; i >= 0; i--) {
    if (t >= CHAPTERS[i].t0) return { ...CHAPTERS[i], index: i };
  }
  return { ...CHAPTERS[0], index: 0 };
}

export function chapterOpacity(t, ch) {
  const fade = 0.7;
  const a = smoothstep(ch.t0, ch.t0 + fade, t);
  const b = 1 - smoothstep(ch.t1 - fade, ch.t1, t);
  return Math.min(a, b);
}
