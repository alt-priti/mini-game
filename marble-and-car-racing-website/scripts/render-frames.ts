// Renders real frames of both games to PNG files for visual inspection
// (needs the optional `canvas` package, which has no Path2D export, so a tiny
// recorder is polyfilled here for the script only):
//   npm install --no-save canvas
//   npx esbuild scripts/render-frames.ts --bundle --platform=node --format=cjs --external:canvas --outfile=scripts/.render.cjs && node scripts/.render.cjs
import { createCanvas } from 'canvas';
import { mkdirSync, writeFileSync } from 'fs';
import { MarbleEngine } from '../src/game/marble/engine';
import { CarEngine } from '../src/game/car/engine';
import { startStars } from '../src/components/stars-fx';

const OUT = 'scripts/.frames';
mkdirSync(OUT, { recursive: true });

type Ctx = Parameters<MarbleEngine['render']>[0];
type Real = ReturnType<ReturnType<typeof createCanvas>['getContext']>;

class JsPath2D {
  cmds: [string, ...number[]][] = [];
  moveTo(x: number, y: number) {
    this.cmds.push(['M', x, y]);
  }
  lineTo(x: number, y: number) {
    this.cmds.push(['L', x, y]);
  }
  arc(x: number, y: number, r: number, a0: number, a1: number) {
    this.cmds.push(['A', x, y, r, a0, a1]);
  }
  closePath() {
    this.cmds.push(['Z']);
  }
  replay(ctx: Real) {
    for (const c of this.cmds) {
      if (c[0] === 'M') ctx.moveTo(c[1], c[2]);
      else if (c[0] === 'L') ctx.lineTo(c[1], c[2]);
      else if (c[0] === 'A') ctx.arc(c[1], c[2], c[3], c[4], c[5]);
      else ctx.closePath();
    }
  }
}
(globalThis as Record<string, unknown>).Path2D = JsPath2D;

function wrap(real: Real): Ctx {
  return new Proxy(real, {
    get(t, prop) {
      const key = prop as string;
      if (key === 'stroke' || key === 'fill') {
        return (arg?: unknown) => {
          if (arg instanceof JsPath2D) {
            t.beginPath();
            arg.replay(t);
            (t as unknown as Record<string, (a?: unknown) => void>)[key]();
          } else {
            (t as unknown as Record<string, (a?: unknown) => void>)[key](arg);
          }
        };
      }
      const v = (t as unknown as Record<string, unknown>)[key];
      return typeof v === 'function' ? v.bind(t) : v;
    },
    set(t, prop, value) {
      (t as unknown as Record<string, unknown>)[prop as string] = value;
      return true;
    },
  }) as unknown as Ctx;
}

function save(name: string, w: number, h: number, draw: (ctx: Ctx) => void) {
  const cv = createCanvas(w, h);
  draw(wrap(cv.getContext('2d')));
  writeFileSync(`${OUT}/${name}.png`, cv.toBuffer('image/png'));
  console.log('wrote', `${OUT}/${name}.png`);
}

function run(name: string, engine: MarbleEngine | CarEngine, points: number[], w = 1280, h = 800) {
  const wanted = [...points].sort((a, b) => a - b);
  let guard = 0;
  while (wanted.length && guard++ < 20000) {
    engine.update(1 / 60);
    if (engine.time() >= wanted[0]) {
      const t = wanted.shift()!;
      save(`${name}-${t.toFixed(1).replace('.', '_')}s`, w, h, (ctx) => engine.render(ctx, w, h, 1));
    }
  }
}

const marble = new MarbleEngine();
marble.startRace(0);
run('marble', marble, [0.4, 2.6, 7.5, 13, 17, 21.5, 26, 30.5, 34.5, 37.6]);

const mobile = new MarbleEngine();
mobile.startRace(1);
run('mobile-marble', mobile, [9, 15], 390, 844);

const car = new CarEngine();
car.startRace(1);
run('car', car, [0.3, 4, 10, 19, 30]);

// star celebration composited over the final marble frame
const W = 1280;
const H = 800;
let rafs: ((t: number) => void)[] = [];
let clock = 0;
(globalThis as Record<string, unknown>).requestAnimationFrame = (fn: (t: number) => void) => {
  rafs.push(fn);
  return rafs.length;
};
(globalThis as Record<string, unknown>).cancelAnimationFrame = () => {};
(globalThis as Record<string, unknown>).window = {
  innerWidth: W,
  innerHeight: H,
  devicePixelRatio: 1,
  addEventListener() {},
  removeEventListener() {},
};
(globalThis as Record<string, unknown>).document = {
  createElement: () => createCanvas(128, 128),
};
Object.defineProperty(globalThis, 'performance', { value: { now: () => clock }, configurable: true, writable: true });

const starsCanvas = createCanvas(W, H);
startStars(starsCanvas as unknown as HTMLCanvasElement, '#ff4d6d');
for (const seconds of [0.35, 1.6, 5]) {
  while (clock < seconds * 1000) {
    clock += 1000 / 60;
    const batch = rafs;
    rafs = [];
    for (const fn of batch) fn(clock);
  }
  save(`stars-${seconds.toFixed(2).replace('.', '_')}s`, W, H, (ctx) => {
    marble.render(ctx, W, H, 1);
    (ctx as unknown as { drawImage: (c: unknown, x: number, y: number) => void }).drawImage(starsCanvas, 0, 0);
  });
}
