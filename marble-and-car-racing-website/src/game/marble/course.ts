// The marble course: a tall glass shaft packed with contraptions.
//
//   THE GATE      four lanes, each marble waits on its own trapdoor
//   ZIGZAG        three long ramps
//   XYLOPHONE     two flights of tuned bars (they ring when struck)
//   GLASS SLIDE   an S-shaped tube with two banked U-turns
//   SLIDING DOORS three ramps, each held up by a timed sliding door
//   WINDMILLS     two counter-rotating rotors
//   PEG FIELD     pachinko pegs and three kickers
//   THE FUNNEL    collects everyone into one hole
//   FINAL STRETCH a sprint to the line
//
// Everything is plain data so the course can be simulated without a browser.

import { Body, Kinematic, Material, Pose, World, makeBody } from './physics';
import { smoothstep } from '../rng';

export const COURSE_W = 840;
export const MARBLE_R = 14;

export type RGB = [number, number, number];

export interface Section {
  name: string;
  index: number;
  y0: number;
  y1: number;
  accent: RGB;
  safe: { x: number; y: number };
  labelSide: 'left' | 'right' | 'none';
}

export interface Course {
  world: World;
  width: number;
  height: number;
  starts: { x: number; y: number }[];
  laneX: number[];
  trapY: number;
  finishX: number;
  finishY: number;
  sections: Section[];
  bars: Body[];
  tubeCenter: number[];
  tubeHalf: number;
  doors: Kinematic[];
  rotors: Kinematic[];
  finalRamp: { ax: number; ay: number; bx: number; by: number };
}

const MAT: Record<string, Material> = {
  wall: { r: 5, e: 0.45, mu: 0.25, roll: 0.15 },
  divider: { r: 4, e: 0.2, mu: 0.3, roll: 0.3 },
  trap: { r: 5, e: 0.1, mu: 0.6, roll: 1 },
  ramp: { r: 6, e: 0.3, mu: 0.5, roll: 0.3 },
  bar: { r: 6, e: 0.28, mu: 0.5, roll: 1.1 },
  tube: { r: 4, e: 0.2, mu: 0.3, roll: 0.55 },
  door: { r: 6, e: 0.15, mu: 0.3, roll: 0.3 },
  blade: { r: 6, e: 0.3, mu: 0.4, roll: 0.3 },
  hub: { r: 16, e: 0.3, mu: 0.4, roll: 0.3 },
  peg: { r: 7, e: 0.5, mu: 0.3, roll: 0.2 },
  bumper: { r: 26, e: 0.5, mu: 0.2, roll: 0.2, kick: 420 },
  final: { r: 7, e: 0.15, mu: 0.5, roll: 0.5 },
};

const DOOR_TRAVEL = 135;
const DOOR_PERIOD = 3.0;
const DOOR_CLOSED = 0.9;
const DOOR_RAMP = 0.22;
const DOOR_OPEN = 1.66;

function doorOpen(t: number): number {
  const tt = ((t % DOOR_PERIOD) + DOOR_PERIOD) % DOOR_PERIOD;
  if (tt < DOOR_CLOSED) return 0;
  if (tt < DOOR_CLOSED + DOOR_RAMP) return smoothstep((tt - DOOR_CLOSED) / DOOR_RAMP);
  if (tt < DOOR_CLOSED + DOOR_RAMP + DOOR_OPEN) return 1;
  return 1 - smoothstep((tt - DOOR_CLOSED - DOOR_RAMP - DOOR_OPEN) / DOOR_RAMP);
}

/** Uniform Catmull-Rom through the points, with straight-line end tangents. */
function catmull(pts: number[][], per: number): number[][] {
  const out: number[][] = [];
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = i > 0 ? pts[i - 1] : [2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = i + 2 < n ? pts[i + 2] : [2 * pts[n - 1][0] - pts[n - 2][0], 2 * pts[n - 1][1] - pts[n - 2][1]];
    for (let j = 0; j < per; j++) {
      const t = j / per;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, y]);
    }
  }
  out.push(pts[n - 1]);
  return out;
}

/** Offset a polyline to its right-hand side (clockwise normal) by d. */
function offset(pts: number[][], d: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    let tx = b[0] - a[0];
    let ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    out.push([pts[i][0] - ty * d, pts[i][1] + tx * d]);
  }
  return out;
}

export function buildCourse(): Course {
  const world = new World();
  const W = COURSE_W;
  const L = 16;
  const R = W - 16;
  const bars: Body[] = [];
  const sections: Section[] = [];
  const doors: Kinematic[] = [];
  const rotors: Kinematic[] = [];

  const add = (kind: string, ax: number, ay: number, bx: number, by: number, extra?: Partial<Body>) =>
    world.addStatic(makeBody(kind, ax, ay, bx, by, MAT[kind], extra));
  const dot = (kind: string, x: number, y: number, extra?: Partial<Body>) => add(kind, x, y, x, y, extra);
  const poly = (kind: string, pts: number[][]) => {
    for (let i = 0; i < pts.length - 1; i++) add(kind, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
  };
  const section = (
    name: string,
    y0: number,
    y1: number,
    accent: RGB,
    safe: { x: number; y: number },
    labelSide: Section['labelSide'],
  ) => {
    sections.push({ name, index: sections.length, y0, y1, accent, safe, labelSide });
  };

  // ── shaft ────────────────────────────────────────────────────────────────
  add('wall', L, -80, L, 7200);
  add('wall', R, -80, R, 7200);
  add('wall', L, 8, R, 8);

  // ── THE GATE ─────────────────────────────────────────────────────────────
  const laneX = [200, 310, 420, 530, 640];
  const trapY = 182;
  for (const x of laneX) add('divider', x, 8, x, 232);
  const starts: { x: number; y: number }[] = [];
  for (let i = 0; i < 4; i++) {
    const x0 = laneX[i] + 5;
    const len = 100;
    const body = makeBody('trap', 0, 0, len, 0, MAT.trap);
    world.addKinematic({
      bodies: [body],
      rotating: true,
      pivotX: x0,
      pivotY: trapY,
      angle: 0,
      ox: 0,
      oy: 0,
      omega: 0,
      vx: 0,
      vy: 0,
      open: 0,
      init: false,
      pose: (t: number, out: Pose) => {
        out.angle = t <= 0 ? 0 : Math.min(Math.PI / 2, t * 8);
        out.ox = 0;
        out.oy = 0;
        out.open = t > 0 ? 1 : 0;
      },
    });
    starts.push({ x: laneX[i] + 55, y: trapY - MAT.trap.r - MARBLE_R });
  }
  add('ramp', L, 300, 390, 480);
  add('ramp', R, 300, 450, 480);
  section('THE GATE', 0, 520, [159, 216, 255], { x: 365, y: 100 }, 'none');

  // ── ZIGZAG ───────────────────────────────────────────────────────────────
  add('ramp', R, 560, 110, 880);
  add('ramp', L, 980, 730, 1300);
  add('ramp', R, 1400, 110, 1720);
  section('ZIGZAG', 520, 1740, [94, 230, 255], { x: 420, y: 620 }, 'left');

  // ── XYLOPHONE ────────────────────────────────────────────────────────────
  // The first bar of each flight reaches the wall so nothing can wedge beside it.
  const TILT = 13 / 76;
  for (let i = 0; i < 9; i++) {
    const x = i === 0 ? 22 : 36 + i * 82;
    const w = i === 0 ? 86 : 72;
    const y = 1790 + i * 34;
    bars.push(add('bar', x, y - (w * TILT) / 2, x + w, y + (w * TILT) / 2, { ref: bars.length }));
  }
  for (let j = 0; j < 8; j++) {
    const xr = j === 0 ? 820 : 772 - j * 82;
    const w = j === 0 ? 104 : 72;
    const y = 2142 + j * 34;
    bars.push(add('bar', xr - w, y + (w * TILT) / 2, xr, y - (w * TILT) / 2, { ref: bars.length }));
  }
  section('XYLOPHONE', 1740, 2640, [255, 176, 120], { x: 150, y: 1755 }, 'right');

  // ── GLASS SLIDE ──────────────────────────────────────────────────────────
  const sy = 2640;
  const PER = 14;
  const center = catmull(
    [
      [41, sy + 60],
      [260, sy + 95],
      [480, sy + 160],
      [680, sy + 255],
      [779, sy + 380],
      [690, sy + 505],
      [480, sy + 560],
      [250, sy + 600],
      [100, sy + 685],
      [61, sy + 800],
      [110, sy + 910],
      [290, sy + 960],
      [540, sy + 1010],
      [760, sy + 1060],
    ],
    PER,
  );
  const HALF = 40;
  const wallA = offset(center, HALF);
  const wallB = offset(center, -HALF);
  poly('tube', [[21, sy + 99.5], ...wallA]);
  poly('tube', wallB.slice(3 * PER));
  // roof over the pocket between the first U-turn and the shaft wall
  add('wall', R, sy + 150, 706, sy + 221);
  // decorative back wall closing the tongue of the slide
  add('wall', wallA[0][0], wallA[0][1], wallA[9 * PER][0], wallA[9 * PER][1]);
  section('GLASS SLIDE', sy, sy + 1110, [167, 139, 250], { x: 150, y: sy + 50 }, 'right');

  // ── SLIDING DOORS ────────────────────────────────────────────────────────
  const dy = sy + 1110;
  const door = (x: number, yTop: number, yBot: number, phase: number) => {
    const body = makeBody('door', x, yTop, x, yBot, MAT.door);
    const k = world.addKinematic({
      bodies: [body],
      rotating: false,
      pivotX: 0,
      pivotY: 0,
      angle: 0,
      ox: 0,
      oy: 0,
      omega: 0,
      vx: 0,
      vy: 0,
      open: 0,
      init: false,
      pose: (t: number, out: Pose) => {
        const o = doorOpen(t + phase);
        out.angle = 0;
        out.ox = 0;
        out.oy = -DOOR_TRAVEL * o;
        out.open = o;
      },
    });
    doors.push(k);
  };
  add('ramp', R, dy + 40, 150, dy + 300);
  door(130, dy + 180, dy + 300, 0);
  add('ramp', L, dy + 400, 690, dy + 660);
  door(710, dy + 540, dy + 660, 1.0);
  add('ramp', R, dy + 760, 150, dy + 1020);
  door(130, dy + 900, dy + 1020, 2.0);
  section('SLIDING DOORS', dy, dy + 1040, [255, 200, 87], { x: 420, y: dy + 330 }, 'left');

  // ── WINDMILLS ────────────────────────────────────────────────────────────
  const wy = dy + 1040;
  const rotor = (cx: number, cy: number, radius: number, omega: number, phase: number) => {
    const bodies: Body[] = [];
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      bodies.push(makeBody('blade', 0, 0, Math.cos(a) * radius, Math.sin(a) * radius, MAT.blade));
    }
    bodies.push(makeBody('hub', 0, 0, 0, 0, MAT.hub));
    const k = world.addKinematic({
      bodies,
      rotating: true,
      pivotX: cx,
      pivotY: cy,
      angle: phase,
      ox: 0,
      oy: 0,
      omega: 0,
      vx: 0,
      vy: 0,
      open: 0,
      init: false,
      pose: (t: number, out: Pose) => {
        out.angle = phase + omega * t;
        out.ox = 0;
        out.oy = 0;
        out.open = 0;
      },
    });
    rotors.push(k);
  };
  add('ramp', L, wy, 190, wy + 70);
  rotor(310, wy + 280, 150, 1.5, 0.3);
  add('ramp', L, wy + 400, 330, wy + 530);
  rotor(580, wy + 520, 150, -1.8, 1.1);
  section('WINDMILLS', wy, wy + 680, [255, 111, 181], { x: 420, y: wy + 90 }, 'right');

  // ── PEG FIELD ────────────────────────────────────────────────────────────
  const py = wy + 680;
  const bumpers = [
    [260, py + 234],
    [580, py + 234],
    [420, py + 474],
  ];
  for (let j = 0; j < 9; j++) {
    const y = py + 70 + 78 * j;
    const even = j % 2 === 0;
    const count = even ? 9 : 8;
    for (let i = 0; i < count; i++) {
      const x = even ? 70 + 88 * i : 114 + 88 * i;
      let blocked = false;
      for (const b of bumpers) {
        if (Math.hypot(b[0] - x, b[1] - y) < 66) blocked = true;
      }
      if (!blocked) dot('peg', x, y);
    }
  }
  for (const b of bumpers) dot('bumper', b[0], b[1]);
  section('PEG FIELD', py, py + 700, [74, 222, 176], { x: 420, y: py + 25 }, 'left');

  // ── THE FUNNEL ───────────────────────────────────────────────────────────
  const fy = py + 700;
  add('ramp', L, fy + 60, 368, fy + 250);
  add('ramp', R, fy + 60, 472, fy + 250);
  section('THE FUNNEL', fy, fy + 260, [125, 211, 252], { x: 420, y: fy + 130 }, 'none');

  // ── FINAL STRETCH ────────────────────────────────────────────────────────
  const ny = fy + 260;
  const finalRamp = { ax: L, ay: ny + 300, bx: R, by: ny + 570 };
  add('final', finalRamp.ax, finalRamp.ay, finalRamp.bx, finalRamp.by);
  const finishX = 700;
  const finishY = finalRamp.ay + ((finishX - finalRamp.ax) / (finalRamp.bx - finalRamp.ax)) * (finalRamp.by - finalRamp.ay);
  section('FINAL STRETCH', ny, ny + 600, [255, 233, 168], { x: 420, y: ny + 275 }, 'right');

  const tubeCenter: number[] = [];
  for (const p of center) tubeCenter.push(p[0], p[1]);

  return {
    world,
    width: W,
    height: ny + 600,
    starts,
    laneX,
    trapY,
    finishX,
    finishY,
    sections,
    bars,
    tubeCenter,
    tubeHalf: HALF,
    doors,
    rotors,
    finalRamp,
  };
}
