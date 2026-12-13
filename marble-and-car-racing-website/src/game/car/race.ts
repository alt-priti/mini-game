// Car race simulation. Cars follow the racing line along the circuit spline
// with a believable driver model: braking for corners, slipstreaming,
// overtaking, boost pads and the occasional mistake. The result is chaotic
// enough that any car can win.

import { Track, TrackPoint, curvatureAt, sampleTrack } from './track';
import { Rng, clamp, mulberry32 } from '../rng';

export const CARS = [
  { name: 'Comet', color: '#ff4d6d', number: 7 },
  { name: 'Phantom', color: '#3d9bff', number: 22 },
  { name: 'Viper', color: '#2fe0a0', number: 3 },
  { name: 'Blaze', color: '#ffc233', number: 11 },
];

export interface Car {
  id: number;
  name: string;
  color: string;
  number: number;
  s: number;
  lap: number;
  d: number;
  v: number;
  vd: number;
  heading: number;
  x: number;
  y: number;
  finished: boolean;
  finishTime: number;
  place: number;
  form: number;
  phase1: number;
  phase2: number;
  boost: number;
  mistake: number;
  push: number;
  braking: boolean;
  flash: number;
  reaction: number;
  padCooldown: number;
  trail: number[];
  trailHead: number;
}

export interface CarStanding {
  id: number;
  place: number;
  finished: boolean;
  time: number;
  progress: number;
  lap: number;
}

export interface CarEvents {
  onCountdown?: (n: number) => void;
  onGo?: () => void;
  onFinish?: (winnerId: number) => void;
  onPlace?: (id: number, place: number, time: number) => void;
  onComplete?: () => void;
  onLap?: (id: number, lap: number) => void;
  onBoost?: (car: Car) => void;
  onBump?: (a: Car, b: Car) => void;
}

const TOP = 650;
const ACCEL = 430;
const BRAKE = 950;
const ALAT = 2750;
const STEP = 1 / 120;

export class CarSim {
  track: Track;
  cars: Car[] = [];
  events: CarEvents = {};
  state: 'idle' | 'countdown' | 'racing' | 'done' = 'idle';
  time = 0;
  countdown = 0;
  laps: number;
  finishCount = 0;
  winner = -1;
  doneTimer = 0;

  private lastTick = 0;
  private rng: Rng;
  private p: TrackPoint = { x: 0, y: 0, tx: 1, ty: 0, k: 0 };

  constructor(track: Track, seed: number, laps = 3) {
    this.track = track;
    this.laps = laps;
    this.rng = mulberry32(seed);
    const slots = [
      { s: -46, d: -24 },
      { s: -46, d: 24 },
      { s: -104, d: -24 },
      { s: -104, d: 24 },
    ];
    for (let i = slots.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [slots[i], slots[j]] = [slots[j], slots[i]];
    }
    for (let i = 0; i < 4; i++) {
      const slot = slots[i];
      this.cars.push({
        id: i,
        name: CARS[i].name,
        color: CARS[i].color,
        number: CARS[i].number,
        s: slot.s,
        lap: 0,
        d: slot.d,
        v: 0,
        vd: 0,
        heading: 0,
        x: 0,
        y: 0,
        finished: false,
        finishTime: 0,
        place: 0,
        form: 0.972 + this.rng() * 0.043,
        phase1: this.rng() * Math.PI * 2,
        phase2: this.rng() * Math.PI * 2,
        boost: 0,
        mistake: 0,
        push: 0,
        braking: false,
        flash: 0,
        reaction: 0.06 + this.rng() * 0.2,
        padCooldown: 0,
        trail: [],
        trailHead: 0,
      });
    }
    for (const c of this.cars) this.place(c);
  }

  startCountdown(seconds = 3): void {
    this.state = 'countdown';
    this.countdown = seconds;
    this.lastTick = Math.ceil(seconds - 1e-6);
    this.events.onCountdown?.(this.lastTick);
  }

  update(dt: number): void {
    if (this.state === 'countdown') {
      this.countdown -= dt;
      const tick = Math.ceil(this.countdown - 1e-6);
      if (tick !== this.lastTick) {
        this.lastTick = tick;
        if (tick > 0) this.events.onCountdown?.(tick);
      }
      if (this.countdown <= 0) {
        this.state = 'racing';
        this.time = 0;
        this.events.onGo?.();
      }
    } else if (this.state === 'racing') {
      this.time += dt;
    }
    if (this.state === 'idle') return;

    const steps = Math.max(1, Math.round(dt / STEP));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) this.step(h);
  }

  private step(h: number): void {
    const track = this.track;
    const L = track.length;
    const limit = track.halfWidth - 16;
    const racing = this.state === 'racing';
    const t = this.time;

    for (const c of this.cars) {
      if (racing && c.reaction > 0) {
        c.reaction -= h;
        continue;
      }
      if (c.boost > 0) c.boost -= h;
      if (c.padCooldown > 0) c.padCooldown -= h;
      if (c.mistake > 0) c.mistake -= h;
      else if (this.rng() < 0.03 * h) c.mistake = 0.6 + this.rng() * 0.5;
      if (c.push > 0) c.push -= h;
      else if (this.rng() < 0.035 * h) c.push = 1 + this.rng();

      let top = TOP * c.form * (1 + 0.016 * Math.sin(t * 0.9 + c.phase1) + 0.011 * Math.sin(t * 2.3 + c.phase2));
      if (c.push > 0) top *= 1.04;
      if (c.boost > 0) top *= 1.2;

      // speed allowed by the corners ahead (proper braking profile)
      let allowed = top;
      for (let ds = 0; ds <= 340; ds += 17) {
        const k = Math.abs(curvatureAt(track, c.s + ds));
        if (k < 1e-4) continue;
        const vc = Math.sqrt(ALAT / k);
        const va = Math.sqrt(vc * vc + 2 * BRAKE * 0.7 * ds);
        if (va < allowed) allowed = va;
      }
      if (c.mistake > 0) allowed *= 0.9;
      if (c.finished) allowed *= 0.55;

      // traffic: slipstream, overtaking, getting stuck behind
      const kAhead = curvatureAt(track, c.s + 110);
      let targetD = clamp(kAhead * 6000, -1, 1) * limit * 0.8;
      for (const o of this.cars) {
        if (o === c) continue;
        let ds = o.s - c.s;
        if (ds > L / 2) ds -= L;
        else if (ds < -L / 2) ds += L;
        const dd = o.d - c.d;
        if (ds > 18 && ds < 190 && Math.abs(dd) < 16) top *= 1.035;
        if (ds > 0 && ds < 105 + (c.v - o.v) * 0.3 && Math.abs(dd) < 30) {
          let side = dd > 0 ? -1 : 1;
          let td = o.d + side * 34;
          if (Math.abs(td) > limit) {
            side = -side;
            td = o.d + side * 34;
          }
          if (Math.abs(td) > limit) {
            allowed = Math.min(allowed, o.v - 6);
          } else {
            targetD = td;
            if (ds < 58 && c.v > o.v + 30) allowed = Math.min(allowed, o.v + 20);
          }
        }
      }

      // longitudinal
      if (c.v < allowed) {
        const a = ACCEL * clamp(1 - c.v / (top * 1.1), 0.06, 1) * (c.boost > 0 ? 1.7 : 1);
        c.v = Math.min(allowed, c.v + a * h);
        c.braking = false;
      } else {
        c.v = Math.max(allowed, c.v - BRAKE * h);
        c.braking = c.v - allowed > 8;
      }

      // lateral
      const prevD = c.d;
      c.d += (targetD - c.d) * Math.min(1, 2.6 * h);
      c.vd = (c.d - prevD) / h;

      // advance along the racing line (inside line is shorter)
      const kNow = curvatureAt(track, c.s);
      c.s += (c.v * h) / clamp(1 - c.d * kNow, 0.72, 1.35);

      if (c.s >= L) {
        c.s -= L;
        c.lap++;
        if (c.lap > 1 && c.lap <= this.laps) this.events.onLap?.(c.id, c.lap);
        if (c.lap > this.laps && !c.finished) {
          c.finished = true;
          c.finishTime = this.time;
          c.place = ++this.finishCount;
          this.events.onPlace?.(c.id, c.place, c.finishTime);
          if (c.place === 1) {
            this.winner = c.id;
            this.events.onFinish?.(c.id);
          }
        }
      }

      // boost pads
      if (c.padCooldown <= 0 && !c.finished) {
        for (const pad of track.pads) {
          let ds = c.s - pad.s;
          if (ds > L / 2) ds -= L;
          else if (ds < -L / 2) ds += L;
          if (Math.abs(ds) < 16 && Math.abs(c.d - pad.d) < 24) {
            c.boost = 1.5;
            c.padCooldown = 2.5;
            this.events.onBoost?.(c);
            break;
          }
        }
      }
      if (c.flash > 0) c.flash = Math.max(0, c.flash - h * 4);
    }

    // contact between cars
    for (let i = 0; i < this.cars.length; i++) {
      for (let j = i + 1; j < this.cars.length; j++) {
        const a = this.cars[i];
        const b = this.cars[j];
        let ds = b.s - a.s;
        if (ds > L / 2) ds -= L;
        else if (ds < -L / 2) ds += L;
        const dd = b.d - a.d;
        if (Math.abs(ds) < 46 && Math.abs(dd) < 24) {
          const push = (24 - Math.abs(dd)) * 0.5 * (dd >= 0 ? 1 : -1);
          a.d -= push;
          b.d += push;
          const front = ds > 0 ? b : a;
          const rear = ds > 0 ? a : b;
          if (rear.v > front.v) {
            const dv = (rear.v - front.v) * 0.5;
            rear.v -= dv;
            front.v += dv * 0.6;
          }
          if (a.flash < 0.3 && b.flash < 0.3) this.events.onBump?.(a, b);
          a.flash = 1;
          b.flash = 1;
        }
      }
    }

    for (const c of this.cars) {
      c.d = clamp(c.d, -limit, limit);
      this.place(c);
    }

    if (racing && this.winner >= 0) {
      this.doneTimer += h;
      if (this.finishCount === this.cars.length || this.doneTimer > 16) {
        this.state = 'done';
        this.events.onComplete?.();
      }
    }
  }

  private place(c: Car): void {
    const p = sampleTrack(this.track, c.s, this.p);
    const nx = -p.ty;
    const ny = p.tx;
    c.x = p.x + nx * c.d;
    c.y = p.y + ny * c.d;
    const base = Math.atan2(p.ty, p.tx);
    c.heading = base + Math.atan2(c.vd, Math.max(c.v, 90)) * 0.85;
  }

  progressOf(c: Car): number {
    const L = this.track.length;
    return c.lap === 0 ? c.s / L : (c.lap - 1 + c.s / L) / this.laps;
  }

  standings(): CarStanding[] {
    return this.cars
      .map((c) => ({
        id: c.id,
        place: c.place,
        finished: c.finished,
        time: c.finishTime,
        progress: c.finished ? 1 : Math.max(0, this.progressOf(c)),
        lap: clamp(c.lap, 1, this.laps),
      }))
      .sort((a, b) => {
        if (a.finished && b.finished) return a.place - b.place;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.progress - a.progress;
      })
      .map((s, i) => ({ ...s, place: s.finished ? s.place : i + 1 }));
  }
}
