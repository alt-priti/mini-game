// Glue between the marble simulation, the renderer, sound and the UI.

import { Course, buildCourse } from './course';
import { MarbleSim } from './sim';
import { Fx, MarbleRenderer, barColor } from './renderer';
import { RaceEngine, RaceEngineEvents, RaceStanding, Sfx, RGB } from '../types';
import { clamp } from '../rng';

const TRAIL = 14;
const MAX_FX = 260;

export class MarbleEngine implements RaceEngine {
  events: RaceEngineEvents = {};

  private course: Course;
  private sim: MarbleSim;
  private renderer = new MarbleRenderer();
  private sfx: Sfx | null = null;
  private demo = true;
  private pick: number | null = null;
  private camY = 380;
  private viewH = 1000;
  private clock = 0;
  private demoWait = 0;
  private fx: Fx[] = [];
  private seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;

  constructor() {
    this.course = buildCourse();
    this.sim = this.newSim();
    this.sim.startCountdown(1.6);
  }

  setSfx(sfx: Sfx | null): void {
    this.sfx = sfx;
  }

  startDemo(): void {
    this.demo = true;
    this.pick = null;
    this.demoWait = 0;
    this.reset(1.6);
  }

  startRace(pick: number): void {
    this.demo = false;
    this.pick = pick;
    this.demoWait = 0;
    this.reset(3);
  }

  private reset(countdown: number): void {
    this.sim = this.newSim();
    this.fx = [];
    this.camY = 380;
    this.sim.startCountdown(countdown);
  }

  private newSim(): MarbleSim {
    const sim = new MarbleSim(this.course, this.seed++);
    sim.events.onRespawn = (m) => {
      m.trail.length = 0;
      m.trailHead = 0;
    };
    if (this.demo) {
      sim.events.onBar = (_m, bar, _impact, x, y) => this.burst(x, y, barColor(bar.ref));
      sim.events.onBumper = (_m, b) => this.burst(b.ax, b.ay, this.accentAt(b.ay));
      sim.events.onComplete = () => {
        this.demoWait = 3;
      };
    } else {
      sim.events.onCountdown = (n) => this.events.onCountdown?.(n);
      sim.events.onGo = () => {
        this.sfx?.gate();
        this.events.onGo?.();
      };
      sim.events.onFinish = (id) => this.events.onFinish?.(id);
      sim.events.onPlace = (id, place, time) => this.events.onPlace?.(id, place, time);
      sim.events.onComplete = () => this.events.onComplete?.();
      sim.events.onBar = (_m, bar, impact, x, y) => {
        this.sfx?.marbleNote(bar.ref, impact);
        this.burst(x, y, barColor(bar.ref));
      };
      sim.events.onBumper = (_m, b) => {
        this.sfx?.bumper();
        this.burst(b.ax, b.ay, this.accentAt(b.ay));
      };
      sim.events.onImpact = (_m, b, impact) => {
        if (b.kind !== 'bar' && b.kind !== 'bumper') this.sfx?.marbleThud(impact);
      };
      sim.events.onMarbleHit = (_a, _b, impact) => this.sfx?.marbleClack(impact);
    }
    return sim;
  }

  private accentAt(y: number): RGB {
    return this.sim.sectionAt(y).accent;
  }

  private burst(x: number, y: number, color: RGB): void {
    if (this.fx.length > MAX_FX) return;
    this.fx.push({ x, y, vx: 0, vy: 0, life: 0.55, max: 0.55, color, ring: true });
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI * (0.15 + Math.random() * 0.7);
      const sp = 90 + Math.random() * 190;
      this.fx.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.5 + Math.random() * 0.3,
        max: 0.8,
        color,
        ring: false,
      });
    }
  }

  update(dt: number): void {
    this.clock += dt;

    if (this.demo && this.demoWait > 0) {
      this.demoWait -= dt;
      if (this.demoWait <= 0) this.reset(1.6);
    }

    this.sim.update(dt);

    for (const m of this.sim.marbles) {
      if (m.trail.length < TRAIL * 2) {
        m.trail.push(m.x, m.y);
      } else {
        m.trail[m.trailHead * 2] = m.x;
        m.trail[m.trailHead * 2 + 1] = m.y;
        m.trailHead = (m.trailHead + 1) % TRAIL;
      }
    }

    const statics = this.course.world.statics;
    for (let i = 0; i < statics.length; i++) {
      const b = statics[i];
      if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 3.2);
    }

    for (let i = this.fx.length - 1; i >= 0; i--) {
      const p = this.fx[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.fx.splice(i, 1);
        continue;
      }
      if (!p.ring) {
        p.vy += 620 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    }

    this.updateCamera(dt);
  }

  private updateCamera(dt: number): void {
    const sim = this.sim;
    const H = this.course.height;
    const viewH = this.viewH;
    let target: number;
    let rate = 3.2;
    if (sim.state === 'countdown' || sim.state === 'idle') {
      target = 330;
      rate = 7;
    } else if (sim.winner < 0) {
      let lead = -Infinity;
      let sum = 0;
      let n = 0;
      for (const m of sim.marbles) {
        if (m.finished) continue;
        if (m.y > lead) lead = m.y;
        sum += m.y;
        n++;
      }
      if (n === 0) target = this.course.finishY - 140;
      else {
        target = lead * 0.62 + (sum / n) * 0.38 + 90;
        target = Math.max(target, lead - viewH * 0.2);
      }
    } else {
      target = this.course.finishY - 140;
      rate = 2.2;
    }
    target = clamp(target, viewH / 2 - 120, H - viewH / 2 + 140);
    this.camY += (target - this.camY) * (1 - Math.exp(-dt * rate));
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number, dpr: number): void {
    this.viewH = h / Math.min(w / 900, h / 1000);
    this.renderer.render(ctx, w, h, dpr, this.course, this.sim.marbles, this.camY, this.clock, this.pick, this.fx);
  }

  standings(): RaceStanding[] {
    return this.sim.standings();
  }

  time(): number {
    return this.sim.time;
  }

  dispose(): void {
    this.fx = [];
  }
}
