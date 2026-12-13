// Race rules on top of the physics: countdown, finish line, anti-stuck safety.

import { Course, MARBLE_R } from './course';
import { Body, Marble, createMarble } from './physics';
import { Rng, mulberry32 } from '../rng';

export const MARBLES = [
  { name: 'Ruby', color: '#ff4d6d' },
  { name: 'Sapphire', color: '#3d9bff' },
  { name: 'Emerald', color: '#2fe0a0' },
  { name: 'Amber', color: '#ffc233' },
];

export interface Standing {
  id: number;
  place: number;
  finished: boolean;
  time: number;
  progress: number; // 0..1 along the course
}

export interface SimEvents {
  onCountdown?: (n: number) => void;
  onGo?: () => void;
  onFinish?: (winnerId: number) => void;
  onPlace?: (id: number, place: number, time: number) => void;
  onComplete?: () => void;
  onBar?: (m: Marble, bar: Body, impact: number, x: number, y: number) => void;
  onBumper?: (m: Marble, bumper: Body, impact: number) => void;
  onImpact?: (m: Marble, b: Body, impact: number, x: number, y: number) => void;
  onMarbleHit?: (a: Marble, b: Marble, impact: number) => void;
  onRespawn?: (m: Marble) => void;
}

const SUBSTEP = 1 / 240;

export class MarbleSim {
  course: Course;
  marbles: Marble[] = [];
  events: SimEvents = {};
  state: 'idle' | 'countdown' | 'racing' | 'done' = 'idle';
  time = 0;
  countdown = 0;
  finishCount = 0;
  winner = -1;
  doneTimer = 0;

  private lastTick = 0;
  private rng: Rng;

  constructor(course: Course, seed: number) {
    this.course = course;
    this.rng = mulberry32(seed);
    const world = course.world;
    world.marbles = [];
    world.raceTime = -3;
    world.resetKinematics();

    // random lane assignment keeps the start fair
    const lanes = [0, 1, 2, 3];
    for (let i = lanes.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
    }
    for (let i = 0; i < 4; i++) {
      const s = course.starts[lanes[i]];
      const m = createMarble(
        i,
        MARBLES[i].color,
        MARBLES[i].name,
        s.x + (this.rng() - 0.5) * 14,
        s.y,
        MARBLE_R,
        course.bars.length,
      );
      m.w = (this.rng() - 0.5) * 8;
      m.angle = this.rng() * Math.PI * 2;
      world.marbles.push(m);
      this.marbles.push(m);
    }

    world.onImpact = (m, b, impact, x, y) => {
      if (b.kind === 'bar') {
        if (world.time - m.barHits[b.ref] > 0.16) {
          m.barHits[b.ref] = world.time;
          b.flash = 1;
          this.events.onBar?.(m, b, impact, x, y);
        }
      } else if (b.kind === 'bumper') {
        b.flash = 1;
        this.events.onBumper?.(m, b, impact);
      }
      this.events.onImpact?.(m, b, impact, x, y);
    };
    world.onMarbleHit = (a, b, impact) => this.events.onMarbleHit?.(a, b, impact);
  }

  startCountdown(seconds = 3): void {
    this.state = 'countdown';
    this.countdown = seconds;
    this.lastTick = Math.ceil(seconds - 1e-6);
    this.course.world.raceTime = -seconds;
    this.events.onCountdown?.(this.lastTick);
  }

  update(dt: number): void {
    const world = this.course.world;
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
        world.raceTime = 0;
        for (const m of this.marbles) m.frozen = false;
        this.events.onGo?.();
      }
    } else if (this.state === 'racing') {
      this.time += dt;
    }

    const steps = Math.max(1, Math.ceil(dt / SUBSTEP));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) world.step(h);

    if (this.state === 'racing') {
      this.checkFinish(dt);
      this.unstick(dt);
    }
  }

  private checkFinish(dt: number): void {
    const c = this.course;
    for (const m of this.marbles) {
      if (m.finished) continue;
      if (m.x > c.finishX && m.y > c.finishY - 160) {
        m.finished = true;
        m.finishTime = this.time;
        m.place = ++this.finishCount;
        this.events.onPlace?.(m.id, m.place, m.finishTime);
        if (m.place === 1) {
          this.winner = m.id;
          this.events.onFinish?.(m.id);
        }
      }
    }
    if (this.winner >= 0) {
      this.doneTimer += dt;
      if (this.finishCount === this.marbles.length || this.doneTimer > 14) {
        this.state = 'done';
        this.events.onComplete?.();
      }
    }
  }

  /** Nudge marbles that stop moving; respawn the truly wedged ones. */
  private unstick(dt: number): void {
    for (const m of this.marbles) {
      if (m.finished) continue;
      if (m.nudgeWindow > 0) {
        m.nudgeWindow -= dt;
        if (m.nudgeWindow <= 0) m.nudges = 0;
      }
      const sp = Math.hypot(m.vx, m.vy);
      if (sp < 18) m.stuckT += dt;
      else m.stuckT = Math.max(0, m.stuckT - dt * 3);
      if (m.stuckT > 0.9) {
        m.stuckT = 0;
        if (m.nudgeWindow <= 0) m.nudgeWindow = 4;
        m.nudges++;
        if (m.nudges >= 4) {
          m.nudges = 0;
          m.respawns++;
          const sec = this.sectionAt(m.y);
          m.x = sec.safe.x;
          m.y = sec.safe.y;
          m.vx = 0;
          m.vy = 0;
          this.events.onRespawn?.(m);
        } else {
          m.vx += (this.rng() * 2 - 1) * 260;
          m.vy -= 200 + this.rng() * 160;
          m.w += (this.rng() - 0.5) * 20;
        }
      }
    }
  }

  sectionAt(y: number) {
    const secs = this.course.sections;
    for (const s of secs) if (y < s.y1) return s;
    return secs[secs.length - 1];
  }

  standings(): Standing[] {
    const H = this.course.height;
    return this.marbles
      .map((m) => ({
        id: m.id,
        place: m.place,
        finished: m.finished,
        time: m.finishTime,
        progress: m.finished ? 1 : Math.min(1, Math.max(0, m.y / H)),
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
