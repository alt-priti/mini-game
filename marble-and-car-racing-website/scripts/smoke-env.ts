// Test environment for the smoke test. This module must be imported BEFORE
// react, react-dom and the app, so every module sees the same fake clock,
// canvas and audio context from the start.
import { JSDOM } from 'jsdom';

// ── fake clock ──────────────────────────────────────────────────────────────
let now = 0;
let nextId = 1;
interface Timer {
  id: number;
  at: number;
  fn: () => void;
  every: number;
}
const timers: Timer[] = [];
let rafs: { id: number; fn: (t: number) => void }[] = [];

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: false,
});
export const window = dom.window;
const W = window as unknown as Record<string, unknown>;

W.requestAnimationFrame = (fn: (t: number) => void) => {
  const id = nextId++;
  rafs.push({ id, fn });
  return id;
};
W.cancelAnimationFrame = (id: number) => {
  rafs = rafs.filter((r) => r.id !== id);
};
W.setTimeout = (fn: () => void, ms = 0) => {
  const id = nextId++;
  timers.push({ id, at: now + ms, fn, every: 0 });
  return id;
};
W.setInterval = (fn: () => void, ms = 0) => {
  const id = nextId++;
  timers.push({ id, at: now + Math.max(1, ms), fn, every: Math.max(1, ms) });
  return id;
};
W.clearTimeout = W.clearInterval = (id: number) => {
  const i = timers.findIndex((t) => t.id === id);
  if (i >= 0) timers.splice(i, 1);
};
const fakePerformance = { now: () => now };

/** Advance the fake clock, running due timers and animation frames. */
export function pump(frames: number, dtMs = 50): void {
  for (let i = 0; i < frames; i++) {
    now += dtMs;
    for (;;) {
      const due = timers.filter((t) => t.at <= now).sort((a, b) => a.at - b.at || a.id - b.id);
      if (due.length === 0) break;
      const t = due[0];
      if (t.every > 0) t.at += t.every;
      else timers.splice(timers.indexOf(t), 1);
      t.fn();
    }
    const batch = rafs;
    rafs = [];
    for (const r of batch) r.fn(now);
  }
}

let failed = false;
export function check(cond: boolean, msg: string): void {
  if (cond) console.log('  ok   ' + msg);
  else {
    failed = true;
    console.error('  FAIL ' + msg);
  }
}
export const hasFailed = () => failed;

// ── canvas stub with a little validation ────────────────────────────────────
const COLOR_RE = /^(rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*(,\s*[\d.]+\s*)?\)|#[0-9a-fA-F]{3,8})$/;
function makeGradient() {
  return {
    addColorStop(offset: number, color: string) {
      if (!(offset >= 0 && offset <= 1)) throw new Error('bad gradient offset ' + offset);
      if (!COLOR_RE.test(color)) throw new Error('bad gradient color ' + color);
    },
  };
}
function fakeCtx() {
  const target: Record<string, unknown> = {};
  const special: Record<string, unknown> = {
    createLinearGradient: () => makeGradient(),
    createRadialGradient: (...a: number[]) => {
      if (a[2] < 0 || a[5] < 0) throw new Error('negative radial radius');
      return makeGradient();
    },
    arc: (_x: number, _y: number, r: number) => {
      if (r < 0) throw new Error('negative arc radius ' + r);
    },
    ellipse: (_x: number, _y: number, rx: number, ry: number) => {
      if (rx < 0 || ry < 0) throw new Error('negative ellipse radius');
    },
    roundRect: (_x: number, _y: number, _w: number, _h: number, radii: unknown) => {
      const list = Array.isArray(radii) ? radii : [radii ?? 0];
      for (const r of list as number[]) if (r < 0) throw new Error('negative corner radius');
    },
    measureText: () => ({ width: 10 }),
  };
  return new Proxy(target, {
    get(t, prop) {
      const key = prop as string;
      if (key in special) return special[key];
      if (key in t) return t[key];
      return () => undefined;
    },
    set(t, prop, value) {
      const key = prop as string;
      if ((key === 'fillStyle' || key === 'strokeStyle') && typeof value === 'string' && !COLOR_RE.test(value)) {
        throw new Error(`bad ${key} ${value}`);
      }
      t[key] = value;
      return true;
    },
  });
}
(W.HTMLCanvasElement as { prototype: { getContext: unknown } }).prototype.getContext = () => fakeCtx();
class FakePath2D {
  moveTo() {}
  lineTo() {}
  arc() {}
  closePath() {}
}
W.Path2D = FakePath2D;

// ── audio stub ──────────────────────────────────────────────────────────────
const PARAMS = new Set([
  'gain',
  'frequency',
  'detune',
  'pan',
  'Q',
  'delayTime',
  'offset',
  'threshold',
  'knee',
  'ratio',
  'attack',
  'release',
]);
function chk(v: number, t: number, what: string) {
  if (!Number.isFinite(v) || !Number.isFinite(t) || t < 0) throw new Error(`bad audio param ${what}: ${v} @ ${t}`);
}
function param() {
  return {
    value: 0,
    setValueAtTime: (v: number, t: number) => chk(v, t, 'setValueAtTime'),
    linearRampToValueAtTime: (v: number, t: number) => chk(v, t, 'linearRamp'),
    exponentialRampToValueAtTime: (v: number, t: number) => {
      if (v === 0) throw new Error('exponential ramp to zero');
      chk(v, t, 'expRamp');
    },
    setTargetAtTime: (v: number, t: number) => chk(v, t, 'setTarget'),
    cancelScheduledValues: () => {},
  };
}
function audioNode() {
  const target: Record<string, unknown> = {};
  return new Proxy(target, {
    get(t, prop) {
      const key = prop as string;
      if (key in t) return t[key];
      if (PARAMS.has(key)) {
        const p = param();
        t[key] = p;
        return p;
      }
      return () => undefined;
    },
    set(t, prop, value) {
      t[prop as string] = value;
      return true;
    },
  });
}
class FakeAudioContext {
  sampleRate = 44100;
  state = 'running';
  destination = audioNode();
  get currentTime() {
    return now / 1000;
  }
  createGain() {
    return audioNode();
  }
  createOscillator() {
    return audioNode();
  }
  createBiquadFilter() {
    return audioNode();
  }
  createStereoPanner() {
    return audioNode();
  }
  createDelay() {
    return audioNode();
  }
  createConvolver() {
    return audioNode();
  }
  createDynamicsCompressor() {
    return audioNode();
  }
  createConstantSource() {
    return audioNode();
  }
  createBufferSource() {
    return audioNode();
  }
  createBuffer(ch: number, len: number) {
    const data = Array.from({ length: ch }, () => new Float32Array(len));
    return { getChannelData: (i: number) => data[i], length: len };
  }
  resume() {
    return Promise.resolve();
  }
}
W.AudioContext = FakeAudioContext;

// ── globals (MessageChannel is left as Node's real one for React's scheduler)
for (const key of [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'Element',
  'Node',
  'Event',
  'MouseEvent',
  'KeyboardEvent',
  'getComputedStyle',
  'localStorage',
  'DocumentFragment',
  'Text',
  'SVGElement',
  'HTMLCanvasElement',
  'Path2D',
  'AudioContext',
  'requestAnimationFrame',
  'cancelAnimationFrame',
]) {
  Object.defineProperty(globalThis, key, { value: W[key], configurable: true, writable: true });
}
Object.defineProperty(globalThis, 'performance', { value: fakePerformance, configurable: true, writable: true });
(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
