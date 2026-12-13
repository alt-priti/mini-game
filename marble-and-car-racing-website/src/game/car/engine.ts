// Glue between the car race simulation, the renderer, sound and the UI.

import { Track, buildTrack } from './track';
import { CarSim } from './race';
import { CAR_TRAIL, CarRenderer } from './renderer';
import { RaceEngine, RaceEngineEvents, RaceStanding, Sfx } from '../types';
import { clamp } from '../rng';

export class CarEngine implements RaceEngine {
  events: RaceEngineEvents = {};

  private track: Track;
  private sim: CarSim;
  private renderer: CarRenderer;
  private sfx: Sfx | null = null;
  private demo = true;
  private pick: number | null = null;
  private cam = { x: 420, y: 320, scale: 1 };
  private view = { w: 1280, h: 720 };
  private clock = 0;
  private demoWait = 0;
  private seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;

  constructor() {
    this.track = buildTrack();
    this.renderer = new CarRenderer(this.track);
    this.sim = this.newSim();
    this.sim.startCountdown(1.6);
    this.snap();
  }

  setSfx(sfx: Sfx | null): void {
    this.sfx = sfx;
  }

  startDemo(): void {
    this.demo = true;
    this.pick = null;
    this.demoWait = 0;
    this.sfx?.carEngine(null);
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
    this.sim.startCountdown(countdown);
    this.snap();
  }

  private newSim(): CarSim {
    const sim = new CarSim(this.track, this.seed++);
    if (this.demo) {
      sim.events.onComplete = () => {
        this.demoWait = 3;
      };
    } else {
      sim.events.onCountdown = (n) => this.events.onCountdown?.(n);
      sim.events.onGo = () => this.events.onGo?.();
      sim.events.onFinish = (id) => this.events.onFinish?.(id);
      sim.events.onPlace = (id, place, time) => this.events.onPlace?.(id, place, time);
      sim.events.onComplete = () => {
        this.sfx?.carEngine(null);
        this.events.onComplete?.();
      };
      sim.events.onLap = (id, lap) => {
        if (id !== this.pick) return;
        this.sfx?.lap(lap === sim.laps);
        this.events.onLap?.(id, lap);
      };
      sim.events.onBoost = (c) => {
        if (c.id === this.pick) this.sfx?.carBoost();
      };
      sim.events.onBump = (a, b) => {
        if (a.id === this.pick || b.id === this.pick) this.sfx?.carBump(1);
      };
    }
    return sim;
  }

  private target(): { x: number; y: number; span: number; zoom: number } {
    const sim = this.sim;
    const cars = sim.cars;
    const st = sim.standings();
    const lead = cars[st[0].id];
    let x = lead.x;
    let y = lead.y;
    let span = 0;
    const me = this.pick !== null ? cars[this.pick] : null;
    if (me && me !== lead) {
      x = lead.x + (me.x - lead.x) * 0.45;
      y = lead.y + (me.y - lead.y) * 0.45;
      span = Math.max(Math.abs(lead.x - me.x), Math.abs(lead.y - me.y));
    } else if (!me) {
      const a = cars[st[1].id];
      const b = cars[st[2].id];
      x = (lead.x + a.x + b.x) / 3;
      y = (lead.y + a.y + b.y) / 3;
      span = Math.max(Math.abs(lead.x - x), Math.abs(lead.y - y), Math.abs(a.x - x), Math.abs(a.y - y)) * 2;
    }
    const { w, h } = this.view;
    const base = clamp(Math.min(w / 1150, h / 720), 0.42, 1.8);
    let zoom = base * clamp(820 / Math.max(820, span + 520), 0.6, 1);
    if (sim.state === 'countdown') zoom *= 1.22;
    return { x, y, span, zoom };
  }

  private snap(): void {
    const t = this.target();
    this.cam.x = t.x;
    this.cam.y = t.y;
    this.cam.scale = t.zoom;
  }

  update(dt: number): void {
    this.clock += dt;

    if (this.demo && this.demoWait > 0) {
      this.demoWait -= dt;
      if (this.demoWait <= 0) this.reset(1.6);
    }

    this.sim.update(dt);

    for (const c of this.sim.cars) {
      const rx = c.x - Math.cos(c.heading) * 20;
      const ry = c.y - Math.sin(c.heading) * 20;
      if (c.trail.length < CAR_TRAIL * 2) {
        c.trail.push(rx, ry);
      } else {
        c.trail[c.trailHead * 2] = rx;
        c.trail[c.trailHead * 2 + 1] = ry;
        c.trailHead = (c.trailHead + 1) % CAR_TRAIL;
      }
    }

    if (!this.demo && this.sfx && this.pick !== null) {
      const c = this.sim.cars[this.pick];
      if (this.sim.state === 'racing') this.sfx.carEngine(c.v);
      else if (this.sim.state === 'countdown') this.sfx.carEngine(0);
      else this.sfx.carEngine(null);
    }

    const t = this.target();
    const k = 1 - Math.exp(-dt * 3.4);
    this.cam.x += (t.x - this.cam.x) * k;
    this.cam.y += (t.y - this.cam.y) * k;
    this.cam.scale += (t.zoom - this.cam.scale) * (1 - Math.exp(-dt * 2.4));
  }

  render(ctx: CanvasRenderingContext2D, w: number, h: number, dpr: number): void {
    this.view.w = w;
    this.view.h = h;
    this.renderer.render(ctx, w, h, dpr, this.sim.cars, this.cam, this.clock, this.pick);
  }

  standings(): RaceStanding[] {
    return this.sim.standings();
  }

  time(): number {
    return this.sim.time;
  }

  dispose(): void {
    this.sfx?.carEngine(null);
  }
}
