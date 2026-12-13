// Draws the night circuit: neon-lined asphalt, glowing cars, minimap.

import { Car } from './race';
import { Track, sampleTrack, TrackPoint } from './track';
import { RGB, darken, hexToRgb, lighten, rgba } from '../types';

const TAU = Math.PI * 2;
const CYAN: RGB = [94, 230, 255];
const PINK: RGB = [255, 111, 181];
const TRAIL = 26;

const LIGHTS = (() => {
  const out: { x: number; y: number; r: number; c: RGB }[] = [];
  const cols: RGB[] = [CYAN, PINK, [255, 200, 87], [167, 139, 250]];
  for (let i = 0; i < 14; i++) {
    out.push({
      x: 100 + ((i * 733) % 2500),
      y: 80 + ((i * 419) % 1500),
      r: 380 + ((i * 97) % 260),
      c: cols[i % cols.length],
    });
  }
  return out;
})();

export interface Camera {
  x: number;
  y: number;
  scale: number;
}

export class CarRenderer {
  private center = new Path2D();
  private left = new Path2D();
  private right = new Path2D();
  private kerbL = new Path2D();
  private kerbR = new Path2D();
  private runoff1 = new Path2D();
  private runoff2 = new Path2D();
  private colors = new Map<string, RGB>();
  private p: TrackPoint = { x: 0, y: 0, tx: 1, ty: 0, k: 0 };

  constructor(private track: Track) {
    const n = track.n;
    const hw = track.halfWidth;
    for (let i = 0; i < n; i++) {
      const nx = -track.ty[i];
      const ny = track.tx[i];
      const lx = track.x[i] - nx * hw;
      const ly = track.y[i] - ny * hw;
      const rx = track.x[i] + nx * hw;
      const ry = track.y[i] + ny * hw;
      if (i === 0) {
        this.center.moveTo(track.x[i], track.y[i]);
        this.left.moveTo(lx, ly);
        this.right.moveTo(rx, ry);
      } else {
        this.center.lineTo(track.x[i], track.y[i]);
        this.left.lineTo(lx, ly);
        this.right.lineTo(rx, ry);
      }
    }
    this.center.closePath();
    this.left.closePath();
    this.right.closePath();

    // faint run-off lines hugging the circuit (kept inside the tightest radius)
    for (const [path, off] of [
      [this.runoff1, hw + 34],
      [this.runoff2, hw + 70],
    ] as [Path2D, number][]) {
      for (const side of [-1, 1]) {
        for (let i = 0; i < n; i++) {
          const x = track.x[i] - track.ty[i] * off * side;
          const y = track.y[i] + track.tx[i] * off * side;
          if (i === 0) path.moveTo(x, y);
          else path.lineTo(x, y);
        }
        path.closePath();
      }
    }

    // kerbs wherever the track bends
    const hot = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (Math.abs(track.k[i]) < 0.0034) continue;
      for (let o = -8; o <= 8; o++) hot[(i + o + n) % n] = 1;
    }
    for (const side of [-1, 1]) {
      const path = side < 0 ? this.kerbL : this.kerbR;
      let run = false;
      for (let i = 0; i <= n; i++) {
        const j = i % n;
        if (hot[j]) {
          const nx = -track.ty[j];
          const ny = track.tx[j];
          const x = track.x[j] + nx * hw * side;
          const y = track.y[j] + ny * hw * side;
          if (!run) {
            path.moveTo(x, y);
            run = true;
          } else path.lineTo(x, y);
        } else run = false;
      }
    }
  }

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
    cars: Car[],
    cam: Camera,
    time: number,
    pick: number | null,
  ): void {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#05060d';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w / 2 - cam.x * cam.scale, h / 2 - cam.y * cam.scale);
    ctx.scale(cam.scale, cam.scale);

    this.drawGround(ctx, w, h, cam, time);
    this.drawTrack(ctx, time);
    this.drawTrails(ctx, cars);
    for (const c of cars) this.drawCar(ctx, c, time);
    this.drawMarkers(ctx, cars, pick, time);
    ctx.restore();

    this.drawVignette(ctx, w, h);
    this.drawMinimap(ctx, w, h, cars, pick);
  }

  private drawGround(ctx: CanvasRenderingContext2D, w: number, h: number, cam: Camera, time: number): void {
    const x0 = cam.x - w / 2 / cam.scale;
    const x1 = cam.x + w / 2 / cam.scale;
    const y0 = cam.y - h / 2 / cam.scale;
    const y1 = cam.y + h / 2 / cam.scale;

    ctx.globalCompositeOperation = 'lighter';
    for (const l of LIGHTS) {
      if (l.x + l.r < x0 || l.x - l.r > x1 || l.y + l.r < y0 || l.y - l.r > y1) continue;
      const g = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
      g.addColorStop(0, rgba(l.c, 0.13));
      g.addColorStop(1, rgba(l.c, 0));
      ctx.fillStyle = g;
      ctx.fillRect(l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
    }
    ctx.globalCompositeOperation = 'source-over';

    const CELL = 120;
    ctx.strokeStyle = 'rgba(150, 170, 255, 0.055)';
    ctx.lineWidth = 1 / cam.scale;
    ctx.beginPath();
    for (let x = Math.floor(x0 / CELL) * CELL; x <= x1; x += CELL) {
      ctx.moveTo(x, y0);
      ctx.lineTo(x, y1);
    }
    for (let y = Math.floor(y0 / CELL) * CELL; y <= y1; y += CELL) {
      ctx.moveTo(x0, y);
      ctx.lineTo(x1, y);
    }
    ctx.stroke();

    // city lights on a coarser lattice
    ctx.globalCompositeOperation = 'lighter';
    const DOT = 240;
    for (let x = Math.floor(x0 / DOT) * DOT; x <= x1; x += DOT) {
      for (let y = Math.floor(y0 / DOT) * DOT; y <= y1; y += DOT) {
        const hash = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
        if (hash < 0.3) continue;
        const a = 0.25 + 0.25 * Math.sin(time * (0.6 + hash) + hash * 40);
        ctx.fillStyle = hash > 0.75 ? rgba(PINK, a) : rgba(CYAN, a);
        ctx.beginPath();
        ctx.arc(x + (hash - 0.5) * 120, y + ((hash * 7) % 1 - 0.5) * 120, 2.2 + hash * 2, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawTrack(ctx: CanvasRenderingContext2D, time: number): void {
    const t = this.track;
    const hw = t.halfWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'butt';

    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(96, 120, 255, 0.05)';
    ctx.lineWidth = hw * 2 + 230;
    ctx.stroke(this.center);
    ctx.strokeStyle = 'rgba(96, 120, 255, 0.09)';
    ctx.lineWidth = hw * 2 + 90;
    ctx.stroke(this.center);
    ctx.globalCompositeOperation = 'source-over';

    ctx.strokeStyle = 'rgba(150, 170, 255, 0.1)';
    ctx.lineWidth = 1.5;
    ctx.stroke(this.runoff1);
    ctx.setLineDash([10, 26]);
    ctx.strokeStyle = 'rgba(150, 170, 255, 0.07)';
    ctx.stroke(this.runoff2);
    ctx.setLineDash([]);

    ctx.strokeStyle = '#10142a';
    ctx.lineWidth = hw * 2 + 10;
    ctx.stroke(this.center);
    ctx.strokeStyle = '#1b2140';
    ctx.lineWidth = hw * 2 - 6;
    ctx.stroke(this.center);
    ctx.strokeStyle = '#222a50';
    ctx.lineWidth = hw * 2 - 44;
    ctx.stroke(this.center);

    ctx.setLineDash([30, 38]);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    ctx.stroke(this.center);
    ctx.setLineDash([]);

    // kerbs
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#e11d48';
    ctx.stroke(this.kerbL);
    ctx.stroke(this.kerbR);
    ctx.setLineDash([13, 13]);
    ctx.strokeStyle = 'rgba(248,250,252,0.92)';
    ctx.stroke(this.kerbL);
    ctx.stroke(this.kerbR);
    ctx.setLineDash([]);

    // neon edges
    ctx.lineCap = 'round';
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(CYAN, 0.1);
    ctx.lineWidth = 18;
    ctx.stroke(this.left);
    ctx.strokeStyle = rgba(PINK, 0.1);
    ctx.stroke(this.right);
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = rgba(CYAN, 0.95);
    ctx.lineWidth = 3;
    ctx.stroke(this.left);
    ctx.strokeStyle = rgba(PINK, 0.95);
    ctx.stroke(this.right);

    // start / finish
    const p = sampleTrack(t, 0, this.p);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(p.ty, p.tx));
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fillRect(-70, -hw, 140, hw * 2);
    ctx.globalCompositeOperation = 'source-over';
    const S = hw / 4;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 8; c++) {
        ctx.fillStyle = (r + c) % 2 ? '#f8fafc' : '#0b0f1c';
        ctx.fillRect(-S + r * S, -hw + c * S, S, S);
      }
    }
    ctx.restore();

    // grid slots
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 2;
    for (const s of [-46, -104]) {
      for (const d of [-24, 24]) {
        const q = sampleTrack(t, s, this.p);
        ctx.save();
        ctx.translate(q.x - q.ty * d, q.y + q.tx * d);
        ctx.rotate(Math.atan2(q.ty, q.tx));
        ctx.beginPath();
        ctx.moveTo(-18, -15);
        ctx.lineTo(26, -15);
        ctx.lineTo(26, 15);
        ctx.lineTo(-18, 15);
        ctx.stroke();
        ctx.restore();
      }
    }

    // boost pads
    t.pads.forEach((pad, i) => {
      const q = sampleTrack(t, pad.s, this.p);
      ctx.save();
      ctx.translate(q.x - q.ty * pad.d, q.y + q.tx * pad.d);
      ctx.rotate(Math.atan2(q.ty, q.tx));
      ctx.globalCompositeOperation = 'lighter';
      const pulse = 0.5 + 0.5 * Math.sin(time * 6 - i);
      const g = ctx.createLinearGradient(-34, 0, 34, 0);
      g.addColorStop(0, 'rgba(255,200,87,0)');
      g.addColorStop(0.5, `rgba(255,200,87,${0.16 + pulse * 0.1})`);
      g.addColorStop(1, 'rgba(255,200,87,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-34, -22, 68, 44);
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let k = 0; k < 3; k++) {
        const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(time * 7 - k * 1.1 - i));
        ctx.strokeStyle = `rgba(255,214,120,${a})`;
        ctx.beginPath();
        ctx.moveTo(-22 + k * 16, -13);
        ctx.lineTo(-10 + k * 16, 0);
        ctx.lineTo(-22 + k * 16, 13);
        ctx.stroke();
      }
      ctx.restore();
    });
  }

  private drawTrails(ctx: CanvasRenderingContext2D, cars: Car[]): void {
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const c of cars) {
      const col = this.color(c.color);
      const n = c.trail.length / 2;
      if (n < 2) continue;
      for (let i = 1; i < n; i++) {
        const a = i / n;
        const i0 = (c.trailHead + i - 1) % n;
        const i1 = (c.trailHead + i) % n;
        ctx.strokeStyle = rgba(col, a * a * 0.6);
        ctx.lineWidth = 1.5 + a * 5;
        ctx.beginPath();
        ctx.moveTo(c.trail[i0 * 2], c.trail[i0 * 2 + 1]);
        ctx.lineTo(c.trail[i1 * 2], c.trail[i1 * 2 + 1]);
        ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawCar(ctx: CanvasRenderingContext2D, c: Car, time: number): void {
    const col = this.color(c.color);
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.heading);
    ctx.scale(1.15, 1.15);

    ctx.globalCompositeOperation = 'lighter';
    const beam = ctx.createLinearGradient(20, 0, 170, 0);
    beam.addColorStop(0, 'rgba(255,244,214,0.2)');
    beam.addColorStop(1, 'rgba(255,244,214,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(20, -9);
    ctx.lineTo(170, -42);
    ctx.lineTo(170, 42);
    ctx.lineTo(20, 9);
    ctx.closePath();
    ctx.fill();

    const ug = ctx.createRadialGradient(0, 0, 6, 0, 0, 54);
    ug.addColorStop(0, rgba(col, 0.5 + c.flash * 0.3));
    ug.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = ug;
    ctx.beginPath();
    ctx.arc(0, 0, 54, 0, TAU);
    ctx.fill();

    if (c.boost > 0) {
      const len = 44 + 16 * Math.sin(time * 40);
      const fl = ctx.createLinearGradient(-22, 0, -22 - len, 0);
      fl.addColorStop(0, 'rgba(190,245,255,0.95)');
      fl.addColorStop(1, 'rgba(120,200,255,0)');
      ctx.fillStyle = fl;
      ctx.beginPath();
      ctx.moveTo(-22, -7);
      ctx.lineTo(-22 - len, 0);
      ctx.lineTo(-22, 7);
      ctx.closePath();
      ctx.fill();
    }
    if (c.braking) {
      const bl = ctx.createRadialGradient(-24, 0, 2, -24, 0, 26);
      bl.addColorStop(0, 'rgba(255,70,70,0.7)');
      bl.addColorStop(1, 'rgba(255,70,70,0)');
      ctx.fillStyle = bl;
      ctx.beginPath();
      ctx.arc(-24, 0, 26, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';

    // drop shadow
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.roundRect(-21, -8, 47, 25, 8);
    ctx.fill();

    // body
    const bg = ctx.createLinearGradient(-24, 0, 24, 0);
    bg.addColorStop(0, rgba(darken(col, 0.45), 1));
    bg.addColorStop(0.55, rgba(col, 1));
    bg.addColorStop(1, rgba(lighten(col, 0.4), 1));
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(-23, -11.5, 46, 23, 7.5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.roundRect(-19, -11.5, 38, 4.5, 2.5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fillRect(-17, -1.3, 39, 2.6);

    // cabin
    ctx.fillStyle = '#080c18';
    ctx.beginPath();
    ctx.roundRect(-9, -8.5, 19, 17, 5);
    ctx.fill();
    ctx.fillStyle = 'rgba(150,200,255,0.3)';
    ctx.beginPath();
    ctx.roundRect(1.5, -7, 7, 14, 3);
    ctx.fill();

    // spoiler
    ctx.fillStyle = rgba(darken(col, 0.7), 1);
    ctx.beginPath();
    ctx.roundRect(-24.5, -12.5, 5, 25, 2);
    ctx.fill();

    // lights
    ctx.fillStyle = '#fff7d6';
    ctx.fillRect(20.5, -9.5, 2.6, 5);
    ctx.fillRect(20.5, 4.5, 2.6, 5);
    ctx.fillStyle = c.braking ? '#ff8080' : '#b91c1c';
    ctx.fillRect(-23.6, -10, 2, 5);
    ctx.fillRect(-23.6, 5, 2, 5);
    ctx.restore();
  }

  private drawMarkers(ctx: CanvasRenderingContext2D, cars: Car[], pick: number | null, time: number): void {
    if (pick === null) return;
    const c = cars[pick];
    if (!c) return;
    const pulse = 0.5 + 0.5 * Math.sin(time * 5);
    ctx.strokeStyle = `rgba(255,255,255,${0.5 + 0.35 * pulse})`;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([9, 7]);
    ctx.lineDashOffset = -time * 34;
    ctx.beginPath();
    ctx.arc(c.x, c.y, 40 + pulse * 2, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '700 14px Sora, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(5,6,15,0.85)';
    ctx.strokeText('YOU', c.x, c.y - 52);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('YOU', c.x, c.y - 52);
  }

  private drawVignette(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.62);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.6)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  private drawMinimap(ctx: CanvasRenderingContext2D, w: number, h: number, cars: Car[], pick: number | null): void {
    const t = this.track;
    const mw = w < 640 ? 112 : 168;
    const mh = mw * 0.62;
    const mx = w - mw - 18;
    const my = h - mh - 18;
    ctx.fillStyle = 'rgba(8,10,24,0.6)';
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(mx - 12, my - 12, mw + 24, mh + 24, 14);
    ctx.fill();
    ctx.stroke();

    const pad = 160;
    const s = Math.min(mw / (t.maxX - t.minX + pad), mh / (t.maxY - t.minY + pad));
    const cx = (t.minX + t.maxX) / 2;
    const cy = (t.minY + t.maxY) / 2;
    const ox = mx + mw / 2;
    const oy = my + mh / 2;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(s, s);
    ctx.translate(-cx, -cy);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = t.halfWidth * 2;
    ctx.stroke(this.center);
    ctx.strokeStyle = 'rgba(94,230,255,0.75)';
    ctx.lineWidth = 22;
    ctx.stroke(this.center);
    ctx.restore();

    for (const c of cars) {
      const x = ox + (c.x - cx) * s;
      const y = oy + (c.y - cy) * s;
      const col = this.color(c.color);
      ctx.fillStyle = rgba(col, 1);
      ctx.beginPath();
      ctx.arc(x, y, c.id === pick ? 4.6 : 3.4, 0, TAU);
      ctx.fill();
      if (c.id === pick) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, 7.5, 0, TAU);
        ctx.stroke();
      }
    }
  }
}

export const CAR_TRAIL = TRAIL;
