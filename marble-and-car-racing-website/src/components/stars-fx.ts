// The star celebration animation, kept free of React so it can be driven by a
// plain canvas: a burst of stars from the centre, a shower of falling stars,
// twinkles and the odd shooting star. Returns a cleanup function.

import { audio } from '../audio/audio';
import { clamp } from '../game/rng';
import { RGB, hexToRgb } from '../game/types';

interface Star {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  size: number;
  life: number;
  max: number;
  sprite: number;
  tw: number;
  kind: number; // 0 burst, 1 rain, 2 shooting
}

/** Clamped, fixed-precision rgba() so the strings are always valid CSS. */
const css = (r: number, g: number, b: number, a: number) => `rgba(${r},${g},${b},${clamp(a, 0, 1).toFixed(3)})`;

function makeSprite([r, g, b]: RGB): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  glow.addColorStop(0, `rgba(${r},${g},${b},0.55)`);
  glow.addColorStop(0.32, `rgba(${r},${g},${b},0.16)`);
  glow.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 128, 128);
  ctx.translate(64, 64);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? 30 : 12.5;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
  const fill = ctx.createLinearGradient(-28, -28, 28, 28);
  fill.addColorStop(0, '#ffffff');
  fill.addColorStop(0.55, `rgb(${r},${g},${b})`);
  fill.addColorStop(1, `rgb(${r},${g},${b})`);
  ctx.fillStyle = fill;
  ctx.shadowColor = `rgb(${r},${g},${b})`;
  ctx.shadowBlur = 12;
  ctx.fill();
  return c;
}

export function startStars(canvas: HTMLCanvasElement, color: string): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  let w = 0;
  let h = 0;
  let dpr = 1;
  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  };
  resize();
  window.addEventListener('resize', resize);

  const sprites = [
    [255, 215, 106],
    [255, 255, 255],
    [255, 143, 199],
    [126, 231, 255],
    hexToRgb(color),
  ].map((c) => makeSprite(c as RGB));

  const stars: Star[] = [];
  const twinkles = Array.from({ length: 150 }, () => ({
    x: Math.random(),
    y: Math.random(),
    s: 2 + Math.random() * 5,
    p: Math.random() * 6.283,
    sp: 1.2 + Math.random() * 3,
    delay: Math.random() * 2.2,
  }));

  const burst = (x: number, y: number, n: number, power: number) => {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283;
      const sp = power * (0.3 + Math.random() * 0.9);
      const life = 1.5 + Math.random() * 1.4;
      stars.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - power * 0.4,
        rot: Math.random() * 6.283,
        vr: (Math.random() - 0.5) * 9,
        size: 18 + Math.random() * 30,
        life,
        max: life,
        sprite: Math.floor(Math.random() * sprites.length),
        tw: Math.random() * 6.283,
        kind: 0,
      });
    }
  };
  burst(w * 0.5, h * 0.56, 120, Math.min(w, h) * 1.15);
  audio.star();

  const LIFE = 11;
  let raf = 0;
  let last = performance.now();
  let t = 0;
  let rain = 0;
  let nextShot = 0.45;
  let second = false;
  let sparkle = 0;

  const frame = (now: number) => {
    // the first rAF timestamp can precede the performance.now() taken above
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    t += dt;
    const fade = clamp((LIFE - t) / 1.6, 0, 1);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';

    if (t < 0.8) {
      const fl = ctx.createRadialGradient(w / 2, h * 0.56, 0, w / 2, h * 0.56, Math.max(w, h) * 0.7);
      fl.addColorStop(0, css(255, 236, 170, 0.5 * (1 - t / 0.8)));
      fl.addColorStop(1, 'rgba(255,236,170,0)');
      ctx.fillStyle = fl;
      ctx.fillRect(0, 0, w, h);
    }

    if (!second && t > 0.55) {
      second = true;
      burst(w * (0.3 + Math.random() * 0.4), h * 0.45, 80, Math.min(w, h) * 0.85);
      audio.star();
    }

    for (const s of twinkles) {
      const a =
        clamp((t - s.delay) * 1.6, 0, 1) * (0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(t * s.sp + s.p), 2)) * fade;
      if (a <= 0.01) continue;
      const x = s.x * w;
      const y = s.y * h;
      const r = s.s * 2;
      ctx.fillStyle = css(255, 244, 214, a);
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.quadraticCurveTo(x, y, x, y + r);
      ctx.quadraticCurveTo(x, y, x - r, y);
      ctx.quadraticCurveTo(x, y, x, y - r);
      ctx.fill();
    }

    if (t < LIFE - 2) {
      rain += dt;
      while (rain > 0.035) {
        rain -= 0.035;
        stars.push({
          x: Math.random() * w,
          y: -40,
          vx: (Math.random() - 0.5) * 50,
          vy: 90 + Math.random() * 170,
          rot: Math.random() * 6.283,
          vr: (Math.random() - 0.5) * 4,
          size: 14 + Math.random() * 22,
          life: 99,
          max: 99,
          sprite: Math.floor(Math.random() * sprites.length),
          tw: Math.random() * 6.283,
          kind: 1,
        });
      }
      if (t > nextShot) {
        nextShot = t + 0.45 + Math.random() * 0.8;
        const dir = Math.random() < 0.5 ? -1 : 1;
        stars.push({
          x: Math.random() * w,
          y: Math.random() * h * 0.45,
          vx: dir * (700 + Math.random() * 500),
          vy: 320 + Math.random() * 300,
          rot: 0,
          vr: 0,
          size: 26,
          life: 0.55,
          max: 0.55,
          sprite: 0,
          tw: 0,
          kind: 2,
        });
      }
    }

    for (let i = stars.length - 1; i >= 0; i--) {
      const s = stars[i];
      s.life -= dt;
      if (s.kind === 0) {
        s.vy += 520 * dt;
        s.vx *= 1 - 0.6 * dt;
      } else if (s.kind === 1) {
        s.vx += Math.sin(t * 2 + s.tw) * 30 * dt;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.rot += s.vr * dt;
      if (s.life <= 0 || s.y > h + 80 || s.x < -300 || s.x > w + 300) {
        stars.splice(i, 1);
        continue;
      }
      let a = fade;
      if (s.kind === 0) a *= clamp(s.life / (s.max * 0.45), 0, 1);
      else if (s.kind === 2) a *= clamp((s.life / s.max) * 1.2, 0, 1);

      if (s.kind === 2) {
        const sp = Math.hypot(s.vx, s.vy) || 1;
        const tx = s.x - (s.vx / sp) * 220;
        const ty = s.y - (s.vy / sp) * 220;
        const lg = ctx.createLinearGradient(s.x, s.y, tx, ty);
        lg.addColorStop(0, css(255, 240, 200, 0.7 * a));
        lg.addColorStop(1, 'rgba(255,240,200,0)');
        ctx.strokeStyle = lg;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }

      const twinkle = 0.75 + 0.25 * Math.sin(t * 9 + s.tw);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.globalAlpha = clamp(a * twinkle, 0, 1);
      ctx.drawImage(sprites[s.sprite], -s.size, -s.size, s.size * 2, s.size * 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    sparkle += dt;
    if (t < 3.2 && sparkle > 0.12) {
      sparkle = 0;
      audio.star();
    }

    if (t < LIFE) raf = requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, w, h);
  };
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
  };
}
