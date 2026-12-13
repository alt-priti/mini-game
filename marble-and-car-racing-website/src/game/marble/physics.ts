// A tiny purpose-built 2D physics engine for the marble run.
//
// Everything solid is a "capsule": a segment (a -> b) with a radius. A zero
// length segment is a circle (pegs, bumpers, hubs). Marbles are rigid spheres
// that roll: tangential friction at the contact point couples linear velocity
// and spin, so marbles genuinely roll down ramps and keep their rotation.
//
// Kinematic groups (trapdoors, sliding doors, rotors) are moved by a pose
// function; their surface velocity is derived by finite differences so moving
// parts hand real momentum to the marbles.

export interface Body {
  id: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  r: number; // capsule radius
  e: number; // restitution
  mu: number; // friction
  roll: number; // rolling resistance (1/s) while in contact
  kick: number; // minimum outgoing speed (bumpers)
  kind: string;
  ref: number;
  flash: number;
  kinematic: boolean;
  vx: number;
  vy: number;
  omega: number;
  cx: number;
  cy: number;
  // base pose (local coordinates for kinematic bodies)
  lax: number;
  lay: number;
  lbx: number;
  lby: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface Pose {
  angle: number;
  ox: number;
  oy: number;
  open: number;
}

export interface Kinematic {
  bodies: Body[];
  rotating: boolean;
  pivotX: number;
  pivotY: number;
  angle: number;
  ox: number;
  oy: number;
  omega: number;
  vx: number;
  vy: number;
  open: number;
  init: boolean;
  pose: (t: number, out: Pose) => void;
}

export interface Marble {
  id: number;
  color: string;
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number; // spin (rad/s, positive = clockwise on screen)
  angle: number;
  r: number;
  frozen: boolean;
  finished: boolean;
  finishTime: number;
  place: number;
  stuckT: number;
  nudges: number;
  nudgeWindow: number;
  respawns: number;
  barHits: Float32Array;
  trail: number[];
  trailHead: number;
}

export interface Material {
  r: number;
  e: number;
  mu: number;
  roll: number;
  kick?: number;
}

export function makeBody(
  kind: string,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  mat: Material,
  extra?: Partial<Body>,
): Body {
  return {
    id: 0,
    ax,
    ay,
    bx,
    by,
    r: mat.r,
    e: mat.e,
    mu: mat.mu,
    roll: mat.roll,
    kick: mat.kick ?? 0,
    kind,
    ref: -1,
    flash: 0,
    kinematic: false,
    vx: 0,
    vy: 0,
    omega: 0,
    cx: 0,
    cy: 0,
    lax: ax,
    lay: ay,
    lbx: bx,
    lby: by,
    minX: 0,
    maxX: 0,
    minY: 0,
    maxY: 0,
    ...extra,
  };
}

export function createMarble(
  id: number,
  color: string,
  name: string,
  x: number,
  y: number,
  r: number,
  barCount: number,
): Marble {
  return {
    id,
    color,
    name,
    x,
    y,
    vx: 0,
    vy: 0,
    w: 0,
    angle: 0,
    r,
    frozen: true,
    finished: false,
    finishTime: 0,
    place: 0,
    stuckT: 0,
    nudges: 0,
    nudgeWindow: 0,
    respawns: 0,
    barHits: new Float32Array(barCount),
    trail: [],
    trailHead: 0,
  };
}

const IMPACT_THRESHOLD = 55;
const CELL_H = 96;
const CELL_PAD = 3;

export class World {
  statics: Body[] = [];
  kinematics: Kinematic[] = [];
  marbles: Marble[] = [];
  time = 0;
  raceTime = -3;
  gravity = 1900;
  drag = 0.0011;
  maxSpeed = 1500;
  onImpact: ((m: Marble, b: Body, impact: number, x: number, y: number) => void) | null = null;
  onMarbleHit: ((a: Marble, b: Marble, impact: number) => void) | null = null;

  private cells: Body[][] = [];
  private nextId = 1;
  private dt = 1 / 240;
  private pose: Pose = { angle: 0, ox: 0, oy: 0, open: 0 };

  addStatic(b: Body): Body {
    b.id = this.nextId++;
    this.updateBounds(b);
    this.statics.push(b);
    const c0 = Math.floor(b.minY / CELL_H) + CELL_PAD;
    const c1 = Math.floor(b.maxY / CELL_H) + CELL_PAD;
    for (let c = c0; c <= c1; c++) {
      (this.cells[c] ??= []).push(b);
    }
    return b;
  }

  addKinematic(k: Kinematic): Kinematic {
    for (const b of k.bodies) {
      b.id = this.nextId++;
      b.kinematic = true;
      this.updateBounds(b);
    }
    k.init = false;
    this.kinematics.push(k);
    return k;
  }

  /** Put every moving part back to its t = raceTime pose with zero velocity. */
  resetKinematics(): void {
    for (const k of this.kinematics) k.init = false;
    for (const b of this.statics) b.flash = 0;
  }

  step(dt: number): void {
    this.dt = dt;
    this.time += dt;
    this.raceTime += dt;
    this.updateKinematics();

    const ms = this.marbles;
    const g = this.gravity;
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i];
      if (m.frozen) continue;
      m.vy += g * dt;
      const sp2 = m.vx * m.vx + m.vy * m.vy;
      if (sp2 > 1) {
        const sp = Math.sqrt(sp2);
        let f = 1 - this.drag * sp * dt;
        if (f < 0) f = 0;
        m.vx *= f;
        m.vy *= f;
      }
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.angle += m.w * dt;
    }

    for (let it = 0; it < 2; it++) {
      for (let i = 0; i < ms.length; i++) {
        const m = ms[i];
        if (m.frozen) continue;
        this.collideStatic(m);
        this.collideDynamic(m);
      }
      for (let i = 0; i < ms.length; i++) {
        const a = ms[i];
        if (a.frozen) continue;
        for (let j = i + 1; j < ms.length; j++) {
          const b = ms[j];
          if (b.frozen) continue;
          this.collidePair(a, b);
        }
      }
    }

    const max = this.maxSpeed;
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i];
      if (m.frozen) continue;
      const sp2 = m.vx * m.vx + m.vy * m.vy;
      if (sp2 > max * max) {
        const k = max / Math.sqrt(sp2);
        m.vx *= k;
        m.vy *= k;
      }
      if (m.w > 90) m.w = 90;
      else if (m.w < -90) m.w = -90;
    }
  }

  private updateBounds(b: Body): void {
    const pad = b.r + 18;
    b.minX = Math.min(b.ax, b.bx) - pad;
    b.maxX = Math.max(b.ax, b.bx) + pad;
    b.minY = Math.min(b.ay, b.by) - pad;
    b.maxY = Math.max(b.ay, b.by) + pad;
  }

  private updateKinematics(): void {
    const p = this.pose;
    const dt = this.dt;
    for (const k of this.kinematics) {
      k.pose(this.raceTime, p);
      k.open = p.open;
      if (!k.init) {
        k.angle = p.angle;
        k.ox = p.ox;
        k.oy = p.oy;
        k.omega = 0;
        k.vx = 0;
        k.vy = 0;
        k.init = true;
      }
      if (k.rotating) {
        k.omega = (p.angle - k.angle) / dt;
        k.angle = p.angle;
        const c = Math.cos(k.angle);
        const s = Math.sin(k.angle);
        for (const b of k.bodies) {
          b.ax = k.pivotX + b.lax * c - b.lay * s;
          b.ay = k.pivotY + b.lax * s + b.lay * c;
          b.bx = k.pivotX + b.lbx * c - b.lby * s;
          b.by = k.pivotY + b.lbx * s + b.lby * c;
          b.cx = k.pivotX;
          b.cy = k.pivotY;
          b.omega = k.omega;
          b.vx = 0;
          b.vy = 0;
          this.updateBounds(b);
        }
      } else {
        k.vx = (p.ox - k.ox) / dt;
        k.vy = (p.oy - k.oy) / dt;
        k.ox = p.ox;
        k.oy = p.oy;
        for (const b of k.bodies) {
          b.ax = b.lax + k.ox;
          b.ay = b.lay + k.oy;
          b.bx = b.lbx + k.ox;
          b.by = b.lby + k.oy;
          b.vx = k.vx;
          b.vy = k.vy;
          b.omega = 0;
          this.updateBounds(b);
        }
      }
    }
  }

  private collideStatic(m: Marble): void {
    const c = Math.floor(m.y / CELL_H) + CELL_PAD;
    for (let i = c - 1; i <= c + 1; i++) {
      const cell = this.cells[i];
      if (!cell) continue;
      for (let j = 0; j < cell.length; j++) {
        const b = cell[j];
        if (m.y + m.r < b.minY || m.y - m.r > b.maxY || m.x + m.r < b.minX || m.x - m.r > b.maxX) continue;
        this.collide(m, b);
      }
    }
  }

  private collideDynamic(m: Marble): void {
    for (const k of this.kinematics) {
      for (const b of k.bodies) {
        if (m.y + m.r < b.minY || m.y - m.r > b.maxY || m.x + m.r < b.minX || m.x - m.r > b.maxX) continue;
        this.collide(m, b);
      }
    }
  }

  private collide(m: Marble, b: Body): void {
    const abx = b.bx - b.ax;
    const aby = b.by - b.ay;
    const apx = m.x - b.ax;
    const apy = m.y - b.ay;
    const len2 = abx * abx + aby * aby;
    let t = len2 > 1e-9 ? (apx * abx + apy * aby) / len2 : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const qx = b.ax + abx * t;
    const qy = b.ay + aby * t;
    const dx = m.x - qx;
    const dy = m.y - qy;
    const R = m.r + b.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= R * R) return;
    let d = Math.sqrt(d2);
    let nx: number;
    let ny: number;
    if (d > 1e-6) {
      nx = dx / d;
      ny = dy / d;
    } else {
      const len = Math.sqrt(len2) || 1;
      nx = -aby / len;
      ny = abx / len;
      d = 0;
    }
    const pen = R - d;
    m.x += nx * pen;
    m.y += ny * pen;

    // velocity of the surface at the contact point
    let svx = b.vx;
    let svy = b.vy;
    if (b.omega !== 0) {
      svx -= b.omega * (qy - b.cy);
      svy += b.omega * (qx - b.cx);
    }

    const vn = (m.vx - svx) * nx + (m.vy - svy) * ny;
    if (vn >= 0) return;
    const e = -vn > 55 ? b.e : 0;
    const jn = -(1 + e) * vn;
    m.vx += nx * jn;
    m.vy += ny * jn;

    if (b.kick > 0) {
      const out = (m.vx - svx) * nx + (m.vy - svy) * ny;
      if (out < b.kick) {
        m.vx += nx * (b.kick - out);
        m.vy += ny * (b.kick - out);
      }
    }

    // friction / rolling: contact slip speed along the tangent
    const tx = -ny;
    const ty = nx;
    const vt = (m.vx - svx) * tx + (m.vy - svy) * ty;
    const slip = vt - m.w * m.r;
    let jt = -(2 / 7) * slip;
    const maxJt = b.mu * jn;
    if (jt > maxJt) jt = maxJt;
    else if (jt < -maxJt) jt = -maxJt;
    m.vx += tx * jt;
    m.vy += ty * jt;
    m.w -= (2.5 * jt) / m.r;

    if (b.roll > 0) {
      const f = 1 - b.roll * this.dt;
      const vt2 = (m.vx - svx) * tx + (m.vy - svy) * ty;
      const dvt = vt2 * (f - 1);
      m.vx += tx * dvt;
      m.vy += ty * dvt;
      m.w *= f;
    }

    if (jn > IMPACT_THRESHOLD && this.onImpact) this.onImpact(m, b, jn, qx, qy);
  }

  private collidePair(a: Marble, b: Marble): void {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const R = a.r + b.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= R * R || d2 < 1e-9) return;
    const d = Math.sqrt(d2);
    const nx = dx / d;
    const ny = dy / d;
    const pen = (R - d) * 0.5;
    a.x -= nx * pen;
    a.y -= ny * pen;
    b.x += nx * pen;
    b.y += ny * pen;
    const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (rv >= 0) return;
    const e = -rv > 40 ? 0.82 : 0;
    const j = -(1 + e) * rv * 0.5;
    a.vx -= nx * j;
    a.vy -= ny * j;
    b.vx += nx * j;
    b.vy += ny * j;
    if (-rv > IMPACT_THRESHOLD && this.onMarbleHit) this.onMarbleHit(a, b, -rv);
  }
}
