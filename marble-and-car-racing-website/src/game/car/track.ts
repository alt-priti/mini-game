// The circuit: a closed spline resampled at uniform arc length.

export interface Track {
  n: number;
  ds: number;
  length: number;
  halfWidth: number;
  x: Float32Array;
  y: Float32Array;
  tx: Float32Array;
  ty: Float32Array;
  k: Float32Array; // signed curvature, positive = turning toward +normal (right)
  pads: { s: number; d: number }[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface TrackPoint {
  x: number;
  y: number;
  tx: number;
  ty: number;
  k: number;
}

export const TRACK_HALF = 66;

const CONTROL: [number, number][] = [
  [500, 320],
  [1100, 300],
  [1700, 300],
  [2200, 380],
  [2500, 650],
  [2480, 1000],
  [2200, 1220],
  [1800, 1180],
  [1550, 950],
  [1250, 900],
  [1050, 1150],
  [800, 1400],
  [400, 1420],
  [150, 1200],
  [120, 800],
  [200, 450],
];

export function buildTrack(): Track {
  // dense Catmull-Rom
  const dense: [number, number][] = [];
  const n = CONTROL.length;
  const PER = 48;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < PER; j++) {
      const t = j / PER;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      dense.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }

  // cumulative length
  const m = dense.length;
  const cum = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    const a = dense[i];
    const b = dense[(i + 1) % m];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length = cum[m];
  const count = Math.round(length / 6);
  const ds = length / count;

  const x = new Float32Array(count);
  const y = new Float32Array(count);
  let seg = 0;
  for (let j = 0; j < count; j++) {
    const s = j * ds;
    while (seg < m - 1 && cum[seg + 1] < s) seg++;
    const a = dense[seg];
    const b = dense[(seg + 1) % m];
    const f = (s - cum[seg]) / Math.max(1e-9, cum[seg + 1] - cum[seg]);
    x[j] = a[0] + (b[0] - a[0]) * f;
    y[j] = a[1] + (b[1] - a[1]) * f;
  }

  const tx = new Float32Array(count);
  const ty = new Float32Array(count);
  for (let j = 0; j < count; j++) {
    const a = (j - 1 + count) % count;
    const b = (j + 1) % count;
    const dx = x[b] - x[a];
    const dy = y[b] - y[a];
    const l = Math.hypot(dx, dy) || 1;
    tx[j] = dx / l;
    ty[j] = dy / l;
  }

  const raw = new Float32Array(count);
  for (let j = 0; j < count; j++) {
    const a = (j - 1 + count) % count;
    const b = (j + 1) % count;
    raw[j] = (-(tx[b] - tx[a]) * ty[j] + (ty[b] - ty[a]) * tx[j]) / (2 * ds);
  }
  const k = new Float32Array(count);
  const WIN = 5;
  for (let j = 0; j < count; j++) {
    let sum = 0;
    for (let o = -WIN; o <= WIN; o++) sum += raw[(j + o + count) % count];
    k[j] = sum / (WIN * 2 + 1);
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let j = 0; j < count; j++) {
    minX = Math.min(minX, x[j]);
    maxX = Math.max(maxX, x[j]);
    minY = Math.min(minY, y[j]);
    maxY = Math.max(maxY, y[j]);
  }

  const pads = [
    { s: length * 0.1, d: 22 },
    { s: length * 0.37, d: -20 },
    { s: length * 0.63, d: 0 },
    { s: length * 0.87, d: 20 },
  ];

  return { n: count, ds, length, halfWidth: TRACK_HALF, x, y, tx, ty, k, pads, minX, maxX, minY, maxY };
}

/** Position, tangent and curvature at arc length s (wraps around the lap). */
export function sampleTrack(t: Track, s: number, out: TrackPoint): TrackPoint {
  let u = s / t.ds;
  u = ((u % t.n) + t.n) % t.n;
  const i = Math.floor(u);
  const f = u - i;
  const j = i + 1 >= t.n ? 0 : i + 1;
  out.x = t.x[i] + (t.x[j] - t.x[i]) * f;
  out.y = t.y[i] + (t.y[j] - t.y[i]) * f;
  let ax = t.tx[i] + (t.tx[j] - t.tx[i]) * f;
  let ay = t.ty[i] + (t.ty[j] - t.ty[i]) * f;
  const l = Math.hypot(ax, ay) || 1;
  ax /= l;
  ay /= l;
  out.tx = ax;
  out.ty = ay;
  out.k = t.k[i] + (t.k[j] - t.k[i]) * f;
  return out;
}

export function curvatureAt(t: Track, s: number): number {
  let u = s / t.ds;
  u = ((u % t.n) + t.n) % t.n;
  const i = Math.floor(u);
  const f = u - i;
  const j = i + 1 >= t.n ? 0 : i + 1;
  return t.k[i] + (t.k[j] - t.k[i]) * f;
}
