// Draws the marble run: liminal backdrop, neon glass contraptions and glossy
// marbles. Everything is immediate-mode canvas; nothing here touches physics.

import { COURSE_W, Course, Section } from './course';
import { Body, Marble } from './physics';
import { RGB, darken, hexToRgb, lighten, rgba } from '../types';
import { mulberry32 } from '../rng';

export interface Fx {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: RGB;
  ring: boolean;
}

const TAU = Math.PI * 2;
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const BLOBS = (() => {
  const r = mulberry32(4242);
  return Array.from({ length: 16 }, (_, i) => ({
    x: -520 + r() * 1880,
    y: i * 280 + r() * 160,
    rad: 280 + r() * 300,
    a: 0.07 + r() * 0.07,
  }));
})();

const ARCHES = (() => {
  const r = mulberry32(99);
  return Array.from({ length: 11 }, (_, i) => ({
    x: -420 + r() * 1700,
    y: i * 300 + r() * 120,
    w: 80 + r() * 130,
    h: 190 + r() * 190,
  }));
})();

const MOTES = (() => {
  const r = mulberry32(7);
  return Array.from({ length: 70 }, () => ({
    x: r(),
    y: r(),
    par: 0.6 + r() * 0.9,
    size: 0.7 + r() * 1.6,
    phase: r() * TAU,
    speed: 0.2 + r() * 0.6,
  }));
})();

const BAR_HUES: number[] = Array.from({ length: 17 }, (_, i) => (i * 22) % 360);
export const barColor = (ref: number): RGB => {
  const h = BAR_HUES[ref % BAR_HUES.length] / 360;
  const f = (n: number) => {
    const k = (n + h * 6) % 6;
    return 255 * (1 - Math.max(0, Math.min(k, 4 - k, 1)));
  };
  return [f(5), f(3), f(1)];
};

function sectionAt(course: Course, y: number): Section {
  for (const s of course.sections) if (y < s.y1) return s;
  return course.sections[course.sections.length - 1];
}

export class MarbleRenderer {
  private tubePath: Path2D | null = null;
  private colors = new Map<string, RGB>();

  private color(hex: string): RGB {
    let c = this.colors.get(hex);
    if (!c) {
      c = hexToRgb(hex);
      this.colors.set(hex, c);
    }
    return c;
  }

  render(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    dpr: number,
    course: Course,
    marbles: Marble[],
    camY: number,
    time: number,
    pick: number | null,
    fx: Fx[],
  ): void {
    const scale = Math.min(w / 900, h / 1000);
    const viewH = h / scale;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    this.drawBackground(ctx, w, h, camY, scale, time, course);

    ctx.save();
    ctx.translate((w - COURSE_W * scale) / 2, h / 2 - camY * scale);
    ctx.scale(scale, scale);
    const y0 = camY - viewH / 2 - 90;
    const y1 = camY + viewH / 2 + 90;
    this.drawCourse(ctx, course, y0, y1, time);
    this.drawFx(ctx, fx);
    this.drawMarbles(ctx, marbles, pick, time);
    this.drawLabels(ctx, course, y0, y1);
    ctx.restore();
  }

  // ── backdrop ─────────────────────────────────────────────────────────────
  private drawBackground(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    camY: number,
    scale: number,
    time: number,
    course: Course,
  ): void {
    const accent = mix(sectionAt(course, camY - 320).accent, sectionAt(course, camY + 320).accent, 0.5);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, rgba(mix([4, 5, 13], accent, 0.1), 1));
    g.addColorStop(1, rgba(mix([6, 9, 22], accent, 0.035), 1));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2;

    // soft pools of light (slow parallax)
    ctx.globalCompositeOperation = 'lighter';
    const span = 16 * 280;
    for (const b of BLOBS) {
      let y = (b.y - camY * 0.32) % span;
      if (y < 0) y += span;
      y -= 900;
      const sy = (y * scale) / 0.8 + h / 2;
      if (sy < -b.rad * scale || sy > h + b.rad * scale) continue;
      const sx = (b.x - COURSE_W / 2) * scale + cx;
      const rad = b.rad * scale;
      const rg = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad);
      rg.addColorStop(0, rgba(accent, b.a));
      rg.addColorStop(1, rgba(accent, 0));
      ctx.fillStyle = rg;
      ctx.fillRect(sx - rad, sy - rad, rad * 2, rad * 2);
    }
    ctx.globalCompositeOperation = 'source-over';

    // liminal doorways
    const aspan = 11 * 300;
    ctx.lineWidth = 1.2;
    for (const a of ARCHES) {
      let y = (a.y - camY * 0.42) % aspan;
      if (y < 0) y += aspan;
      y -= 700;
      const sy = (y * scale) / 0.85 + h / 2;
      const sh = a.h * scale;
      if (sy > h + 20 || sy + sh < -20) continue;
      const sx = (a.x - COURSE_W / 2) * scale + cx;
      const sw = a.w * scale;
      ctx.fillStyle = rgba(accent, 0.022);
      ctx.strokeStyle = rgba(lighten(accent, 0.3), 0.075);
      ctx.beginPath();
      ctx.roundRect(sx, sy, sw, sh, [sw * 0.5, sw * 0.5, 0, 0]);
      ctx.fill();
      ctx.stroke();
    }

    // tiled grid
    const cell = 64 * scale;
    if (cell > 8) {
      ctx.strokeStyle = rgba(lighten(accent, 0.35), 0.04);
      ctx.lineWidth = 1;
      ctx.beginPath();
      const offX = cx - (COURSE_W / 2) * scale;
      for (let x = offX % cell; x < w; x += cell) {
        ctx.moveTo(Math.round(x) + 0.5, 0);
        ctx.lineTo(Math.round(x) + 0.5, h);
      }
      const offY = ((-camY * 0.5 * scale + h / 2) % cell + cell) % cell;
      for (let y = offY; y < h; y += cell) {
        ctx.moveTo(0, Math.round(y) + 0.5);
        ctx.lineTo(w, Math.round(y) + 0.5);
      }
      ctx.stroke();
    }

    // drifting dust
    ctx.globalCompositeOperation = 'lighter';
    for (const m of MOTES) {
      const y = (((m.y * h + camY * m.par * scale) % h) + h) % h;
      const x = m.x * w + Math.sin(time * m.speed + m.phase) * 18;
      const a = 0.12 + 0.16 * (0.5 + 0.5 * Math.sin(time * 1.3 * m.speed + m.phase * 2));
      ctx.fillStyle = rgba(lighten(accent, 0.5), a);
      ctx.beginPath();
      ctx.arc(x, y, m.size, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // ── course ───────────────────────────────────────────────────────────────
  private drawCourse(ctx: CanvasRenderingContext2D, course: Course, y0: number, y1: number, time: number): void {
    const world = course.world;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // faint shaft body
    ctx.fillStyle = 'rgba(8, 11, 26, 0.38)';
    ctx.fillRect(21, Math.max(y0, 8), COURSE_W - 42, y1 - Math.max(y0, 8));

    // glass tube interior
    const tube = course.sections[3];
    if (y1 > tube.y0 && y0 < tube.y1) {
      if (!this.tubePath) {
        this.tubePath = new Path2D();
        const c = course.tubeCenter;
        this.tubePath.moveTo(c[0], c[1]);
        for (let i = 2; i < c.length; i += 2) this.tubePath.lineTo(c[i], c[i + 1]);
      }
      ctx.strokeStyle = rgba(tube.accent, 0.05);
      ctx.lineWidth = course.tubeHalf * 2 - 8;
      ctx.lineCap = 'butt';
      ctx.stroke(this.tubePath);
      // light flowing down the slide
      ctx.setLineDash([16, 62]);
      ctx.lineDashOffset = -time * 110;
      ctx.strokeStyle = rgba(lighten(tube.accent, 0.3), 0.32);
      ctx.lineWidth = 2.5;
      ctx.stroke(this.tubePath);
      ctx.setLineDash([]);
      ctx.lineCap = 'round';
    }

    // batch static bodies by kind + section
    const groups = new Map<string, { path: Path2D; accent: RGB; kind: string }>();
    const pegGlow = new Path2D();
    let hasPegs = false;
    for (const b of world.statics) {
      if (b.maxY < y0 || b.minY > y1) continue;
      if (b.kind === 'bar' || b.kind === 'bumper') continue;
      const sec = sectionAt(course, (b.minY + b.maxY) / 2);
      const key = b.kind + sec.index;
      let grp = groups.get(key);
      if (!grp) {
        grp = { path: new Path2D(), accent: sec.accent, kind: b.kind };
        groups.set(key, grp);
      }
      const p = grp.path;
      if (b.ax === b.bx && b.ay === b.by) {
        p.moveTo(b.ax + b.r, b.ay);
        p.arc(b.ax, b.ay, b.r, 0, TAU);
        if (b.kind === 'peg') {
          pegGlow.moveTo(b.ax + b.r + 10, b.ay);
          pegGlow.arc(b.ax, b.ay, b.r + 10, 0, TAU);
          hasPegs = true;
        }
      } else {
        p.moveTo(b.ax, b.ay);
        p.lineTo(b.bx, b.by);
      }
    }

    for (const { path, accent, kind } of groups.values()) {
      if (kind === 'wall') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgba(accent, 0.06);
        ctx.lineWidth = 24;
        ctx.stroke(path);
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = '#18203a';
        ctx.lineWidth = 10;
        ctx.stroke(path);
        ctx.strokeStyle = rgba(accent, 0.5);
        ctx.lineWidth = 1.8;
        ctx.stroke(path);
      } else if (kind === 'tube') {
        ctx.strokeStyle = '#191d3c';
        ctx.lineWidth = 8;
        ctx.stroke(path);
        ctx.strokeStyle = rgba(lighten(accent, 0.15), 0.85);
        ctx.lineWidth = 2;
        ctx.stroke(path);
      } else if (kind === 'peg') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = rgba(accent, 0.09);
        ctx.fill(pegGlow);
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = '#152038';
        ctx.fill(path);
        ctx.strokeStyle = rgba(lighten(accent, 0.1), 0.95);
        ctx.lineWidth = 2;
        ctx.stroke(path);
      } else {
        // ramps, dividers, the final sprint
        const thick = kind === 'divider' ? 8 : kind === 'final' ? 14 : 12;
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgba(accent, 0.075);
        ctx.lineWidth = thick + 24;
        ctx.stroke(path);
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = '#151c35';
        ctx.lineWidth = thick;
        ctx.stroke(path);
        ctx.save();
        ctx.translate(0, -thick / 2 + 1.5);
        ctx.strokeStyle = rgba(lighten(accent, 0.1), 0.95);
        ctx.lineWidth = 2.2;
        ctx.stroke(path);
        ctx.restore();
      }
    }
    void hasPegs;

    this.drawFinish(ctx, course, time);
    this.drawBars(ctx, course, y0, y1);

    // bumpers
    for (const b of world.statics) {
      if (b.kind !== 'bumper' || b.maxY < y0 || b.minY > y1) continue;
      const sec = sectionAt(course, b.ay);
      const f = b.flash;
      const R = b.r * (1 + f * 0.12);
      ctx.globalCompositeOperation = 'lighter';
      const rg = ctx.createRadialGradient(b.ax, b.ay, R * 0.4, b.ax, b.ay, R * 2.3);
      rg.addColorStop(0, rgba(sec.accent, 0.16 + f * 0.5));
      rg.addColorStop(1, rgba(sec.accent, 0));
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(b.ax, b.ay, R * 2.3, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#10202a';
      ctx.beginPath();
      ctx.arc(b.ax, b.ay, R, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = rgba(lighten(sec.accent, 0.2 + f * 0.6), 1);
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = rgba(sec.accent, 0.55);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(b.ax, b.ay, R * 0.55, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = rgba(lighten(sec.accent, 0.4), 0.9);
      ctx.beginPath();
      ctx.arc(b.ax, b.ay, 4, 0, TAU);
      ctx.fill();
    }

    this.drawKinematics(ctx, course, y0, y1, time);
  }

  private drawBars(ctx: CanvasRenderingContext2D, course: Course, y0: number, y1: number): void {
    for (const b of course.bars) {
      if (b.maxY < y0 || b.minY > y1) continue;
      const c = barColor(b.ref);
      const f = b.flash;
      const cx = (b.ax + b.bx) / 2;
      const cy = (b.ay + b.by) / 2;
      // resonator tube
      const len = 98 - b.ref * 3.4;
      ctx.lineCap = 'butt';
      ctx.strokeStyle = rgba(c, 0.12 + f * 0.25);
      ctx.lineWidth = 17;
      ctx.beginPath();
      ctx.moveTo(cx, cy + 12);
      ctx.lineTo(cx, cy + 12 + len);
      ctx.stroke();
      ctx.lineCap = 'round';
      if (f > 0.01) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgba(c, f * 0.42);
        ctx.lineWidth = 42;
        ctx.beginPath();
        ctx.moveTo(b.ax, b.ay);
        ctx.lineTo(b.bx, b.by);
        ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.strokeStyle = rgba(darken(c, 0.8), 1);
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(b.ax, b.ay);
      ctx.lineTo(b.bx, b.by);
      ctx.stroke();
      ctx.strokeStyle = rgba(lighten(c, f * 0.55), 1);
      ctx.lineWidth = 7.5;
      ctx.stroke();
      ctx.save();
      ctx.translate(0, -2.6);
      ctx.strokeStyle = `rgba(255,255,255,${0.3 + f * 0.7})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawKinematics(ctx: CanvasRenderingContext2D, course: Course, y0: number, y1: number, time: number): void {
    const secs = course.sections;
    for (const k of course.world.kinematics) {
      for (const b of k.bodies) {
        if (b.maxY < y0 || b.minY > y1) continue;
        const sec = sectionAt(course, (b.minY + b.maxY) / 2);
        const acc = sec.accent;
        if (b.kind === 'trap') {
          ctx.strokeStyle = '#1b2744';
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.moveTo(b.ax, b.ay);
          ctx.lineTo(b.bx, b.by);
          ctx.stroke();
          ctx.strokeStyle = rgba(lighten(acc, 0.2), 0.95);
          ctx.lineWidth = 2;
          ctx.stroke();
        } else if (b.kind === 'door') {
          // rail the door slides along
          ctx.strokeStyle = rgba(acc, 0.14);
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(b.lax, b.lay);
          ctx.lineTo(b.lax, b.lay - 135);
          ctx.stroke();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = rgba(acc, 0.08);
          ctx.lineWidth = 36;
          ctx.beginPath();
          ctx.moveTo(b.ax, b.ay);
          ctx.lineTo(b.bx, b.by);
          ctx.stroke();
          ctx.globalCompositeOperation = 'source-over';
          ctx.strokeStyle = '#2a2314';
          ctx.lineWidth = 12;
          ctx.stroke();
          ctx.strokeStyle = rgba(lighten(acc, 0.1), 0.95);
          ctx.lineWidth = 2.4;
          ctx.stroke();
          // status lamp
          const open = k.open > 0.5;
          const lamp: RGB = open ? [74, 222, 128] : [255, 90, 110];
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = rgba(lamp, 0.3 + 0.12 * Math.sin(time * 6));
          ctx.beginPath();
          ctx.arc(b.ax, b.ay, 15, 0, TAU);
          ctx.fill();
          ctx.globalCompositeOperation = 'source-over';
          ctx.fillStyle = rgba(lighten(lamp, 0.3), 1);
          ctx.beginPath();
          ctx.arc(b.ax, b.ay, 4.2, 0, TAU);
          ctx.fill();
        } else if (b.kind === 'blade') {
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = rgba(acc, 0.08);
          ctx.lineWidth = 36;
          ctx.beginPath();
          ctx.moveTo(b.ax, b.ay);
          ctx.lineTo(b.bx, b.by);
          ctx.stroke();
          ctx.globalCompositeOperation = 'source-over';
          ctx.strokeStyle = '#29173a';
          ctx.lineWidth = 12;
          ctx.stroke();
          ctx.strokeStyle = rgba(lighten(acc, 0.15), 0.95);
          ctx.lineWidth = 2.4;
          ctx.stroke();
        } else if (b.kind === 'hub') {
          ctx.strokeStyle = rgba(acc, 0.07);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(b.ax, b.ay, Math.hypot(b.bx - b.ax, b.by - b.ay) + 150, 0, TAU);
          ctx.stroke();
          ctx.fillStyle = '#1b1230';
          ctx.beginPath();
          ctx.arc(b.ax, b.ay, b.r, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = rgba(lighten(acc, 0.2), 1);
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.fillStyle = rgba(lighten(acc, 0.5), 1);
          ctx.beginPath();
          ctx.arc(b.ax, b.ay, 4.5, 0, TAU);
          ctx.fill();
        }
      }
    }
    void secs;
  }

  private drawFinish(ctx: CanvasRenderingContext2D, course: Course, time: number): void {
    const fx = course.finishX;
    const fy = course.finishY;
    const r = course.finalRamp;
    // golden run-off after the line
    const grad = ctx.createLinearGradient(fx, 0, r.bx, 0);
    grad.addColorStop(0, 'rgba(255, 233, 168, 0.13)');
    grad.addColorStop(1, 'rgba(255, 233, 168, 0.02)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(fx, fy - 8);
    ctx.lineTo(r.bx - 5, r.by - 8);
    ctx.lineTo(r.bx - 5, r.by - 130);
    ctx.lineTo(fx, fy - 130);
    ctx.closePath();
    ctx.fill();

    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(255, 233, 168, ${0.2 + 0.08 * Math.sin(time * 3)})`;
    ctx.lineWidth = 34;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(fx, fy - 128);
    ctx.lineTo(fx, fy - 8);
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round';

    const S = 11;
    for (let row = 0; row < 11; row++) {
      for (let col = 0; col < 2; col++) {
        ctx.fillStyle = (row + col) % 2 ? '#f8fafc' : '#0b0f1c';
        ctx.fillRect(fx - S + col * S, fy - 8 - (row + 1) * S, S, S);
      }
    }
    ctx.save();
    ctx.translate(fx - 22, fy - 14);
    ctx.rotate(-Math.PI / 2);
    ctx.font = '700 15px Sora, system-ui, sans-serif';
    (ctx as unknown as { letterSpacing: string }).letterSpacing = '7px';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255, 233, 168, 0.85)';
    ctx.fillText('FINISH', 0, 0);
    (ctx as unknown as { letterSpacing: string }).letterSpacing = '0px';
    ctx.restore();
  }

  // ── effects ──────────────────────────────────────────────────────────────
  private drawFx(ctx: CanvasRenderingContext2D, fx: Fx[]): void {
    ctx.globalCompositeOperation = 'lighter';
    for (const p of fx) {
      const t = p.life / p.max;
      if (p.ring) {
        ctx.strokeStyle = rgba(p.color, t * 0.8);
        ctx.lineWidth = 2.5 * t + 0.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 10 + (1 - t) * 52, 0, TAU);
        ctx.stroke();
      } else {
        ctx.fillStyle = rgba(lighten(p.color, 0.4), t);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 1.2 + t * 2.2, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // ── marbles ──────────────────────────────────────────────────────────────
  private drawMarbles(ctx: CanvasRenderingContext2D, marbles: Marble[], pick: number | null, time: number): void {
    // trails
    ctx.globalCompositeOperation = 'lighter';
    for (const m of marbles) {
      const c = this.color(m.color);
      const n = m.trail.length / 2;
      for (let i = 0; i < n; i++) {
        const idx = (m.trailHead + i) % n;
        const a = (i + 1) / n;
        ctx.fillStyle = rgba(c, a * a * 0.26);
        ctx.beginPath();
        ctx.arc(m.trail[idx * 2], m.trail[idx * 2 + 1], m.r * (0.3 + 0.62 * a), 0, TAU);
        ctx.fill();
      }
    }

    for (const m of marbles) {
      const c = this.color(m.color);
      const r = m.r;
      // halo
      const hg = ctx.createRadialGradient(m.x, m.y, r * 0.6, m.x, m.y, r * 3.4);
      hg.addColorStop(0, rgba(c, 0.42));
      hg.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(m.x, m.y, r * 3.4, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';

    for (const m of marbles) {
      const c = this.color(m.color);
      const r = m.r;
      ctx.save();
      ctx.translate(m.x, m.y);
      const g = ctx.createRadialGradient(-r * 0.34, -r * 0.4, r * 0.05, 0, 0, r);
      g.addColorStop(0, rgba(lighten(c, 0.85), 1));
      g.addColorStop(0.28, rgba(lighten(c, 0.1), 1));
      g.addColorStop(0.82, rgba(darken(c, 0.42), 1));
      g.addColorStop(1, rgba(darken(c, 0.7), 1));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();

      // cat's-eye swirl turns with the marble
      ctx.save();
      ctx.rotate(m.angle);
      ctx.fillStyle = rgba(lighten(c, 0.75), 0.5);
      for (let i = 0; i < 3; i++) {
        ctx.rotate(TAU / 3);
        ctx.beginPath();
        ctx.ellipse(r * 0.4, 0, r * 0.36, r * 0.13, 0, 0, TAU);
        ctx.fill();
      }
      ctx.restore();

      // fixed specular highlights
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.36, -r * 0.44, r * 0.27, r * 0.15, -0.6, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.beginPath();
      ctx.ellipse(r * 0.4, r * 0.46, r * 0.3, r * 0.12, -0.6, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, r - 0.5, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    // marker on the player's marble
    if (pick !== null) {
      const m = marbles[pick];
      if (m) {
        const pulse = 0.5 + 0.5 * Math.sin(time * 5);
        ctx.strokeStyle = `rgba(255,255,255,${0.55 + 0.35 * pulse})`;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([7, 6]);
        ctx.lineDashOffset = -time * 30;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r + 8 + pulse * 2, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = '700 10px Sora, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(5,6,15,0.85)';
        ctx.strokeText('YOU', m.x, m.y - m.r - 15);
        ctx.fillStyle = '#ffffff';
        ctx.fillText('YOU', m.x, m.y - m.r - 15);
      }
    }
  }

  private drawLabels(ctx: CanvasRenderingContext2D, course: Course, y0: number, y1: number): void {
    ctx.textBaseline = 'alphabetic';
    for (const s of course.sections) {
      if (s.labelSide === 'none' || s.y1 < y0 || s.y0 > y1) continue;
      const left = s.labelSide === 'left';
      ctx.font = '600 14px Sora, system-ui, sans-serif';
      (ctx as unknown as { letterSpacing: string }).letterSpacing = '6px';
      ctx.textAlign = left ? 'left' : 'right';
      ctx.fillStyle = rgba(lighten(s.accent, 0.2), 0.34);
      const label = `${String(s.index).padStart(2, '0')}  ${s.name}`;
      ctx.fillText(label, left ? 46 : COURSE_W - 46, s.y0 + 38);
      ctx.fillStyle = rgba(s.accent, 0.4);
      ctx.fillRect(left ? 46 : COURSE_W - 46 - 60, s.y0 + 48, 60, 1.5);
    }
    (ctx as unknown as { letterSpacing: string }).letterSpacing = '0px';
  }
}

export function bodyAccent(course: Course, b: Body): RGB {
  return sectionAt(course, (b.minY + b.maxY) / 2).accent;
}
