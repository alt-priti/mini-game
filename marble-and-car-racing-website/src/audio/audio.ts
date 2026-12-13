// All sound is synthesized with WebAudio — no samples.
//
//   marble mode  "liminal" ambient: slow detuned pads, glass bells, room tone
//   car mode     electro-pop at 126 BPM: four-on-the-floor, sidechained
//                supersaws, rolling bass, arps and a lead hook
//
// The marble xylophone is tuned to the same key as the ambient music, so
// marbles ringing the bars play along with it.

import type { Mode, Sfx } from '../game/types';
import { mulberry32 } from '../game/rng';

type Ctx = AudioContext;

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

type MusicState = 'idle' | 'countdown' | 'race';

interface Program {
  start(): void;
  stop(): void;
  setState(s: MusicState): void;
}

function noiseBuffer(ctx: Ctx, seconds: number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

/** Exponentially decaying stereo noise; `dark` low-passes progressively. */
function impulse(ctx: Ctx, seconds: number, decay: number, dark: boolean): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const env = Math.pow(1 - t, decay);
      const white = Math.random() * 2 - 1;
      if (dark) {
        const a = 0.07 + 0.5 * (1 - t);
        lp += (white - lp) * a;
        d[i] = lp * Math.sqrt((2 - a) / a) * env * 0.5;
      } else {
        d[i] = white * env;
      }
    }
  }
  return buf;
}

// ── liminal ambient ─────────────────────────────────────────────────────────

const CHORDS = [
  { root: 36, pad: [48, 55, 64, 71, 74], glide: 67 }, // Cmaj9
  { root: 33, pad: [45, 52, 60, 67, 71], glide: 69 }, // Am9
  { root: 41, pad: [41, 48, 57, 64, 67], glide: 72 }, // Fmaj9
  { root: 43, pad: [43, 50, 59, 62, 69], glide: 74 }, // G6/9
];
const SCALE = [72, 74, 76, 79, 81, 84, 86, 88, 91]; // C major pentatonic
const MOTIFS = [
  [4, -1, 5, 3, -1, 2, 4, -1],
  [5, 4, -1, 2, 3, -1, 1, -1],
  [2, -1, 3, 5, -1, 6, 5, -1],
  [7, -1, 6, 4, -1, 5, 3, -1],
];
const BAR = 4; // seconds (60 BPM, 4/4)

class LiminalProgram implements Program {
  private ctx: Ctx;
  private out: GainNode;
  private timer = 0;
  private nextBar = 0;
  private bar = 0;
  private rng = mulberry32(20261);
  private wobble!: ConstantSourceNode;
  private bellBus!: GainNode;
  private padBus!: GainNode;
  private sources: AudioScheduledSourceNode[] = [];
  private lastGlide = 67;

  constructor(
    private a: AudioEngine,
    private noise: AudioBuffer,
  ) {
    this.ctx = a.ctx!;
    this.out = this.ctx.createGain();
  }

  start(): void {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.out.gain.setValueAtTime(0, now);
    this.out.gain.linearRampToValueAtTime(1, now + 4);
    this.out.connect(this.a.musicBus);

    const send = ctx.createGain();
    send.gain.value = 0.5;
    this.out.connect(send);
    send.connect(this.a.reverbLong);

    // slow tape wobble shared by every pad oscillator
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.11;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 6;
    lfo.connect(lfoGain);
    this.wobble = ctx.createConstantSource();
    this.wobble.offset.value = 0;
    lfoGain.connect(this.wobble.offset);
    lfo.start();
    this.wobble.start();
    this.sources.push(lfo, this.wobble);

    this.padBus = ctx.createGain();
    this.padBus.gain.value = 0.55;
    const trem = ctx.createGain();
    trem.gain.value = 0.85;
    const tl = ctx.createOscillator();
    tl.frequency.value = 0.17;
    const tg = ctx.createGain();
    tg.gain.value = 0.15;
    tl.connect(tg);
    tg.connect(trem.gain);
    tl.start();
    this.sources.push(tl);
    this.padBus.connect(trem);
    trem.connect(this.out);

    this.bellBus = ctx.createGain();
    this.bellBus.gain.value = 0.9;
    const delay = ctx.createDelay(2);
    delay.delayTime.value = 0.75;
    const fb = ctx.createGain();
    fb.gain.value = 0.42;
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    this.bellBus.connect(this.out);
    this.bellBus.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(this.out);

    // room tone: the hum of an empty space
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 700;
    bp.Q.value = 0.4;
    const ng = ctx.createGain();
    ng.gain.value = 0.02;
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.out);
    src.start();
    this.sources.push(src);

    this.nextBar = now + 0.3;
    this.timer = window.setInterval(() => this.tick(), 250);
  }

  private tick(): void {
    const now = this.ctx.currentTime;
    if (this.nextBar < now - 1) this.nextBar = now + 0.1;
    while (this.nextBar < now + 1) {
      this.scheduleBar(this.bar, this.nextBar);
      this.bar++;
      this.nextBar += BAR;
    }
  }

  private scheduleBar(bar: number, t: number): void {
    const ch = CHORDS[Math.floor(bar / 2) % CHORDS.length];
    if (bar % 2 === 0) {
      this.pad(ch.pad, t);
      this.drone(ch.root, t);
      this.glide(ch.glide, t);
    }
    const motif = MOTIFS[bar % MOTIFS.length];
    for (let s = 0; s < 8; s++) {
      let deg = motif[s];
      if (deg < 0 || this.rng() > 0.74) continue;
      if (this.rng() < 0.18) deg = clamp(deg + (this.rng() < 0.5 ? -1 : 1), 0, SCALE.length - 1);
      const tt = t + s * 0.5 + (this.rng() - 0.5) * 0.012;
      this.bell(tt, SCALE[deg], 0.1 + this.rng() * 0.08);
      if (this.rng() < 0.14) this.bell(tt + 0.25, SCALE[Math.min(SCALE.length - 1, deg + 2)], 0.05);
    }
  }

  private pad(notes: number[], t: number): void {
    const ctx = this.ctx;
    const dur = BAR * 2;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.6;
    lp.frequency.setValueAtTime(420, t);
    lp.frequency.linearRampToValueAtTime(1500, t + dur * 0.55);
    lp.frequency.linearRampToValueAtTime(500, t + dur + 3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1, t + 2.6);
    g.gain.setValueAtTime(1, t + dur - 0.6);
    g.gain.linearRampToValueAtTime(0, t + dur + 3.2);
    lp.connect(g);
    g.connect(this.padBus);
    notes.forEach((m, i) => {
      const voices: [OscillatorType, number, number][] = [
        ['sawtooth', -7, -0.6],
        ['sawtooth', 6, 0.6],
        ['triangle', 0, 0],
      ];
      for (const [type, det, pan] of voices) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = mtof(m);
        o.detune.value = det + (i % 2 ? 3 : -3);
        this.wobble.connect(o.detune);
        const og = ctx.createGain();
        og.gain.value = 0.05;
        const p = ctx.createStereoPanner();
        p.pan.value = pan * (i % 2 ? 1 : -1);
        o.connect(og);
        og.connect(p);
        p.connect(lp);
        o.start(t);
        o.stop(t + dur + 3.4);
      }
    });
  }

  private drone(root: number, t: number): void {
    const ctx = this.ctx;
    const dur = BAR * 2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16, t + 2.5);
    g.gain.setValueAtTime(0.16, t + dur - 0.5);
    g.gain.linearRampToValueAtTime(0, t + dur + 3);
    g.connect(this.padBus);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = mtof(root);
    o.connect(g);
    o.start(t);
    o.stop(t + dur + 3.2);
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.value = mtof(root + 12);
    const g2 = ctx.createGain();
    g2.gain.value = 0.25;
    o2.connect(g2);
    g2.connect(g);
    o2.start(t);
    o2.stop(t + dur + 3.2);
  }

  /** A lone voice that slides between chord tones — the eerie bit. */
  private glide(note: number, t: number): void {
    const ctx = this.ctx;
    const dur = BAR * 2;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(mtof(this.lastGlide), t);
    o.frequency.setTargetAtTime(mtof(note), t + 0.2, 1.3);
    this.lastGlide = note;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1400;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05, t + 3);
    g.gain.setValueAtTime(0.05, t + dur - 1);
    g.gain.linearRampToValueAtTime(0, t + dur + 3);
    o.connect(lp);
    lp.connect(g);
    g.connect(this.padBus);
    o.start(t);
    o.stop(t + dur + 3.2);
  }

  private bell(t: number, midi: number, vel: number): void {
    const ctx = this.ctx;
    const f = mtof(midi);
    const car = ctx.createOscillator();
    car.type = 'sine';
    car.frequency.value = f;
    const mod = ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.value = f * 3.5;
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(f * 1.1, t);
    mg.gain.exponentialRampToValueAtTime(0.01, t + 0.5);
    mod.connect(mg);
    mg.connect(car.frequency);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * 2;
    const g2 = ctx.createGain();
    g2.gain.value = 0.22;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3.4);
    car.connect(g);
    o2.connect(g2);
    g2.connect(g);
    g.connect(this.bellBus);
    car.start(t);
    mod.start(t);
    o2.start(t);
    car.stop(t + 3.5);
    mod.stop(t + 3.5);
    o2.stop(t + 3.5);
  }

  setState(): void {
    /* the ambient bed has no sections */
  }

  stop(): void {
    window.clearInterval(this.timer);
    const now = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setValueAtTime(this.out.gain.value, now);
    this.out.gain.linearRampToValueAtTime(0, now + 1.5);
    const sources = this.sources;
    window.setTimeout(() => {
      for (const s of sources) {
        try {
          s.stop();
        } catch {
          /* already stopped */
        }
      }
      this.out.disconnect();
    }, 1800);
  }
}

// ── electro-pop ─────────────────────────────────────────────────────────────

const BPM = 126;
const STEP = 60 / BPM / 4;

const CH_A = [
  { root: 41, notes: [53, 57, 60, 65] }, // F
  { root: 43, notes: [55, 59, 62, 67] }, // G
  { root: 45, notes: [57, 60, 64, 69] }, // Am
  { root: 36, notes: [55, 60, 64, 67] }, // C
];
const CH_B = [
  { root: 45, notes: [57, 60, 64, 69] }, // Am
  { root: 41, notes: [53, 57, 60, 65] }, // F
  { root: 36, notes: [55, 60, 64, 67] }, // C
  { root: 43, notes: [55, 59, 62, 67] }, // G
];
type Note = [step: number, midi: number];
const LEAD_A: Note[][] = [
  [[0, 76], [1, 76], [3, 79], [5, 81], [6, 79]],
  [[0, 74], [1, 74], [3, 79], [5, 83], [6, 81]],
  [[0, 72], [1, 72], [3, 76], [5, 81], [6, 79]],
  [[0, 76], [2, 79], [4, 84], [6, 79], [7, 76]],
  [[0, 76], [1, 76], [3, 79], [5, 81], [6, 84]],
  [[0, 86], [3, 83], [5, 79], [6, 81]],
  [[0, 84], [2, 81], [4, 76], [6, 81], [7, 84]],
  [[0, 88], [2, 86], [4, 84], [6, 79]],
];
const LEAD_B: Note[][] = [
  [[0, 76], [3, 81], [6, 79]],
  [[0, 81], [4, 84], [6, 81]],
  [[0, 79], [3, 76], [6, 79]],
  [[0, 74], [3, 79], [6, 83]],
  [[0, 84], [3, 81], [6, 76]],
  [[0, 77], [3, 81], [6, 84]],
  [[0, 88], [2, 86], [4, 84], [6, 79]],
  [[0, 86], [2, 83], [4, 79], [6, 86], [7, 91]],
];
const ARP = [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 2, 3, 1, 2];
const FORM: ('A' | 'B')[] = ['A', 'A', 'B', 'A'];

class ElectroProgram implements Program {
  private ctx: Ctx;
  private out: GainNode;
  private lp!: BiquadFilterNode;
  private duck!: GainNode;
  private drumBus!: GainNode;
  private leadBus!: GainNode;
  private arpBus!: GainNode;
  private toneBus!: GainNode;
  private timer = 0;
  private nextTime = 0;
  private step = 0;
  private state: MusicState = 'idle';

  constructor(
    private a: AudioEngine,
    private noise: AudioBuffer,
  ) {
    this.ctx = a.ctx!;
    this.out = this.ctx.createGain();
  }

  start(): void {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.out.gain.setValueAtTime(0, now);
    this.out.gain.linearRampToValueAtTime(1, now + 0.8);
    this.out.connect(this.a.musicBus);
    const send = ctx.createGain();
    send.gain.value = 0.16;
    this.out.connect(send);
    send.connect(this.a.reverbShort);

    this.lp = ctx.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.frequency.value = 2600;
    this.lp.Q.value = 0.8;
    this.lp.connect(this.out);

    this.duck = ctx.createGain();
    this.duck.connect(this.lp);
    this.toneBus = ctx.createGain();
    this.toneBus.gain.value = 0.9;
    this.toneBus.connect(this.duck);
    this.drumBus = ctx.createGain();
    this.drumBus.connect(this.lp);
    this.leadBus = ctx.createGain();
    this.leadBus.gain.value = 0.55;
    this.leadBus.connect(this.lp);
    this.arpBus = ctx.createGain();
    this.arpBus.gain.value = 0.9;
    this.arpBus.connect(this.lp);

    const delay = ctx.createDelay(1);
    delay.delayTime.value = STEP * 3;
    const fb = ctx.createGain();
    fb.gain.value = 0.34;
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(this.lp);
    this.leadBus.connect(delay);
    this.arpBus.connect(delay);

    this.nextTime = now + 0.1;
    this.timer = window.setInterval(() => this.tick(), 25);
  }

  private tick(): void {
    const now = this.ctx.currentTime;
    if (this.nextTime < now - 0.25) this.nextTime = now + 0.05;
    while (this.nextTime < now + 0.12) {
      this.onStep(this.step, this.nextTime);
      this.nextTime += STEP;
      this.step++;
    }
  }

  private onStep(step: number, t: number): void {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const racing = this.state === 'race';
    const drums = this.state !== 'countdown';
    const form = racing ? FORM[Math.floor(bar / 8) % FORM.length] : 'B';
    const bi = bar % 8;
    const ch = (form === 'A' ? CH_A : CH_B)[bi % 4];

    if (drums) {
      if (s % 4 === 0) {
        this.kick(t, 0.95);
        this.duck.gain.cancelScheduledValues(t);
        this.duck.gain.setValueAtTime(0.3, t);
        this.duck.gain.linearRampToValueAtTime(1, t + 0.24);
      }
      if (racing && (s === 4 || s === 12)) this.clap(t, 0.4);
      if (s % 4 === 2) this.hat(t, 0.2, true);
      else if (s % 2 === 1) this.hat(t, 0.07, false);
      else if (s % 4 === 0) this.hat(t, 0.1, false);
      if (racing && bi === 7 && s >= 8) this.snare(t, 0.1 + (s - 8) * 0.03);
      if (racing && bi === 0 && s === 0 && bar > 0) this.crash(t, 0.3);
    }

    if (drums) {
      if (form === 'A') {
        if (s === 2 || s === 6 || s === 10 || s === 14) this.bass(t, ch.root, 2, 1);
        if (s === 3 || s === 11) this.bass(t, ch.root + 12, 1, 0.7);
        if (s === 7) this.bass(t, ch.root, 1, 0.8);
      } else {
        if (s % 4 === 2) this.bass(t, ch.root, 2, 1);
        if (s % 4 === 3) this.bass(t, ch.root + 12, 1, 0.6);
      }
      if (form === 'A') {
        if (s === 0) this.chord(t, ch.notes, 15, 0.9);
      } else if (s % 4 === 2) {
        this.chord(t, ch.notes, 1.6, 0.8);
      }
      if (form === 'B' || s % 2 === 0) this.arp(t, ch.notes[ARP[s]] + 12, form === 'B' ? 0.16 : 0.09);
    }

    if (racing) {
      const notes = (form === 'A' ? LEAD_A : LEAD_B)[bi];
      for (let i = 0; i < notes.length; i++) {
        if (notes[i][0] !== s) continue;
        const next = i + 1 < notes.length ? notes[i + 1][0] : Math.min(16, s + 3);
        this.lead(t, notes[i][1], (next - s) * STEP * 0.92);
      }
    }
  }

  private kick(t: number, vel: number): void {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(165, t);
    o.frequency.exponentialRampToValueAtTime(47, t + 0.11);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    o.connect(g);
    g.connect(this.drumBus);
    o.start(t);
    o.stop(t + 0.34);
  }

  private noiseHit(
    t: number,
    type: BiquadFilterType,
    freq: number,
    q: number,
    vel: number,
    decay: number,
    dest: AudioNode,
  ): void {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vel, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    src.connect(f);
    f.connect(g);
    g.connect(dest);
    src.start(t, Math.random() * 1.5);
    src.stop(t + decay + 0.02);
  }

  private clap(t: number, vel: number): void {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1700;
    f.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (const o of [0, 0.011, 0.022]) {
      g.gain.setValueAtTime(vel, t + o);
      g.gain.exponentialRampToValueAtTime(vel * 0.05, t + o + 0.009);
    }
    g.gain.setValueAtTime(vel * 0.9, t + 0.033);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    src.connect(f);
    f.connect(g);
    g.connect(this.drumBus);
    src.start(t, Math.random());
    src.stop(t + 0.27);
  }

  private hat(t: number, vel: number, open: boolean): void {
    this.noiseHit(t, 'highpass', 7500, 0.7, vel, open ? 0.22 : 0.045, this.drumBus);
  }

  private snare(t: number, vel: number): void {
    this.noiseHit(t, 'bandpass', 2200, 0.8, vel, 0.13, this.drumBus);
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(210, t);
    o.frequency.exponentialRampToValueAtTime(150, t + 0.08);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vel, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(g);
    g.connect(this.drumBus);
    o.start(t);
    o.stop(t + 0.12);
  }

  private crash(t: number, vel: number): void {
    this.noiseHit(t, 'highpass', 5000, 0.5, vel, 1.7, this.drumBus);
  }

  private riser(t: number, dur: number): void {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.4;
    f.frequency.setValueAtTime(350, t);
    f.frequency.exponentialRampToValueAtTime(7000, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.08);
    src.connect(f);
    f.connect(g);
    g.connect(this.out);
    src.start(t);
    src.stop(t + dur + 0.1);
  }

  private bass(t: number, midi: number, steps: number, vel: number): void {
    const ctx = this.ctx;
    const dur = steps * STEP;
    const f = mtof(midi);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 5;
    lp.frequency.setValueAtTime(200, t);
    lp.frequency.exponentialRampToValueAtTime(1500, t + 0.012);
    lp.frequency.exponentialRampToValueAtTime(380, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel * 0.5, t + 0.006);
    g.gain.exponentialRampToValueAtTime(vel * 0.36, t + 0.07);
    g.gain.setValueAtTime(vel * 0.36, t + dur - 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.03);
    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.value = f;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f;
    const g2 = ctx.createGain();
    g2.gain.value = 0.8;
    o1.connect(lp);
    o2.connect(g2);
    g2.connect(lp);
    lp.connect(g);
    g.connect(this.toneBus);
    o1.start(t);
    o2.start(t);
    o1.stop(t + dur + 0.05);
    o2.stop(t + dur + 0.05);
  }

  private chord(t: number, notes: number[], steps: number, vel: number): void {
    const ctx = this.ctx;
    const dur = steps * STEP;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 5200;
    lp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel * 0.085, t + 0.012);
    g.gain.exponentialRampToValueAtTime(vel * 0.06, t + 0.12);
    g.gain.setValueAtTime(vel * 0.06, t + dur);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.09);
    lp.connect(g);
    g.connect(this.toneBus);
    for (const m of notes) {
      for (const det of [-12, 0, 12]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = mtof(m);
        o.detune.value = det;
        o.connect(lp);
        o.start(t);
        o.stop(t + dur + 0.1);
      }
    }
  }

  private lead(t: number, midi: number, dur: number): void {
    const ctx = this.ctx;
    const f = mtof(midi);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 2;
    lp.frequency.setValueAtTime(6500, t);
    lp.frequency.exponentialRampToValueAtTime(2600, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.2, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.14, t + 0.08);
    g.gain.setValueAtTime(0.14, t + dur);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.06);
    const voices: [OscillatorType, number, number][] = [
      ['sawtooth', -9, 0.5],
      ['sawtooth', 9, 0.5],
      ['square', 0, 0.35],
    ];
    for (const [type, det, lvl] of voices) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.detune.value = det;
      const og = ctx.createGain();
      og.gain.value = lvl;
      o.connect(og);
      og.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.08);
    }
    lp.connect(g);
    g.connect(this.leadBus);
  }

  private arp(t: number, midi: number, vel: number): void {
    const ctx = this.ctx;
    const f = mtof(midi);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    const o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.value = f;
    const o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.value = f;
    const g2 = ctx.createGain();
    g2.gain.value = 0.3;
    o1.connect(lp);
    o2.connect(g2);
    g2.connect(lp);
    lp.connect(g);
    g.connect(this.arpBus);
    o1.start(t);
    o2.start(t);
    o1.stop(t + 0.17);
    o2.stop(t + 0.17);
  }

  setState(s: MusicState): void {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const ramp = (param: AudioParam, value: number, time: number) => {
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      param.linearRampToValueAtTime(value, now + time);
    };
    this.state = s;
    if (s === 'idle') {
      ramp(this.lp.frequency, 2600, 0.5);
      ramp(this.drumBus.gain, 1, 0.2);
      ramp(this.leadBus.gain, 0.55, 0.3);
    } else if (s === 'countdown') {
      ramp(this.lp.frequency, 500, 0.4);
      ramp(this.drumBus.gain, 0, 0.15);
      this.riser(now + 0.05, 2.95);
    } else {
      ramp(this.lp.frequency, 19000, 0.12);
      ramp(this.drumBus.gain, 1, 0.02);
      ramp(this.leadBus.gain, 1, 0.02);
      this.crash(now + 0.06, 0.45);
      this.step = 0;
      this.nextTime = now + 0.06;
    }
  }

  stop(): void {
    window.clearInterval(this.timer);
    const now = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setValueAtTime(this.out.gain.value, now);
    this.out.gain.linearRampToValueAtTime(0, now + 0.5);
    window.setTimeout(() => this.out.disconnect(), 900);
  }
}

// ── public engine ───────────────────────────────────────────────────────────

// Xylophone bars: flight one climbs, flight two falls.
const XYLO = [72, 74, 76, 79, 81, 84, 86, 88, 91, 93, 91, 88, 86, 84, 81, 79, 76];

export class AudioEngine implements Sfx {
  ctx: AudioContext | null = null;
  musicBus!: GainNode;
  sfxBus!: GainNode;
  reverbLong!: AudioNode;
  reverbShort!: AudioNode;
  noise!: AudioBuffer;
  musicOn = true;
  sfxOn = true;
  mode: Mode = 'marble';

  private program: Program | null = null;
  private raceState: MusicState = 'idle';
  private engineNodes: { o1: OscillatorNode; o2: OscillatorNode; g: GainNode } | null = null;
  private lastClack = 0;
  private lastThud = 0;
  private lastBump = 0;
  private lastStar = 0;

  get ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  /** Must be called from a user gesture (browser autoplay policy). */
  unlock(): void {
    if (!this.ctx) {
      const AC: typeof AudioContext | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.build();
      } catch {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    if (!this.program) this.startProgram();
  }

  private build(): void {
    const ctx = this.ctx!;
    this.master = ctx.createGain();
    this.master.gain.value = 0.85;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 14;
    comp.ratio.value = 6;
    comp.attack.value = 0.003;
    comp.release.value = 0.18;
    this.master.connect(comp);
    comp.connect(ctx.destination);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.musicOn ? 0.7 : 0;
    this.musicBus.connect(this.master);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = this.sfxOn ? 0.9 : 0;
    this.sfxBus.connect(this.master);
    this.noise = noiseBuffer(ctx, 2);

    const long = ctx.createConvolver();
    long.buffer = impulse(ctx, 5.5, 2.4, true);
    const longOut = ctx.createGain();
    longOut.gain.value = 0.55;
    long.connect(longOut);
    longOut.connect(this.master);
    this.reverbLong = long;

    const short = ctx.createConvolver();
    short.buffer = impulse(ctx, 1.4, 2, false);
    const shortOut = ctx.createGain();
    shortOut.gain.value = 0.5;
    short.connect(shortOut);
    shortOut.connect(this.master);
    this.reverbShort = short;
  }

  private master!: GainNode;

  setMode(mode: Mode): void {
    if (mode === this.mode && this.program) return;
    this.mode = mode;
    if (!this.ctx) return;
    this.stopProgram();
    this.startProgram();
  }

  setMusic(on: boolean): void {
    this.musicOn = on;
    if (!this.ctx) return;
    this.musicBus.gain.setTargetAtTime(on ? 0.7 : 0, this.ctx.currentTime, 0.12);
    if (on && !this.program) this.startProgram();
  }

  setSfx(on: boolean): void {
    this.sfxOn = on;
    if (!this.ctx) return;
    this.sfxBus.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.05);
  }

  /** Drives the electro-pop arrangement: menu groove, countdown build, full drop. */
  setRaceState(s: MusicState): void {
    this.raceState = s;
    this.program?.setState(s);
  }

  private startProgram(): void {
    if (!this.ctx || !this.musicOn || this.program) return;
    this.program = this.mode === 'marble' ? new LiminalProgram(this, this.noise) : new ElectroProgram(this, this.noise);
    this.program.start();
    if (this.mode === 'car') this.program.setState(this.raceState);
  }

  private stopProgram(): void {
    this.program?.stop();
    this.program = null;
  }

  // ── helpers ──────────────────────────────────────────────────────────────
  private tone(
    t: number,
    freq: number,
    dur: number,
    type: OscillatorType,
    vel: number,
    dest: AudioNode,
    freqEnd?: number,
  ): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private click(t: number, freq: number, vel: number, dur = 0.02, type: BiquadFilterType = 'bandpass', q = 1.5): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vel, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxBus);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.02);
  }

  private bell(t: number, midi: number, vel: number, decay: number, wet = true): void {
    const ctx = this.ctx!;
    const f = mtof(midi);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.value = f;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * 3;
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.3, t);
    g2.gain.exponentialRampToValueAtTime(0.001, t + decay * 0.3);
    o1.connect(g);
    o2.connect(g2);
    g2.connect(g);
    g.connect(this.sfxBus);
    if (wet) g.connect(this.reverbLong);
    o1.start(t);
    o2.start(t);
    o1.stop(t + decay + 0.05);
    o2.stop(t + decay + 0.05);
  }

  // ── marble sounds ────────────────────────────────────────────────────────
  marbleNote(index: number, impact: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxOn) return;
    const t = ctx.currentTime;
    const vel = clamp(impact / 900, 0.2, 1) * 0.3;
    this.bell(t, XYLO[index % XYLO.length], vel, 1.1);
    this.click(t, 3200, vel * 0.5);
  }

  marbleClack(impact: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxOn) return;
    const t = ctx.currentTime;
    if (t - this.lastClack < 0.035) return;
    this.lastClack = t;
    const vel = clamp(impact / 1100, 0.08, 1) * 0.2;
    this.click(t, 2800, vel, 0.02, 'bandpass', 2.5);
    this.tone(t, 2100, 0.03, 'sine', vel * 0.4, this.sfxBus);
  }

  marbleThud(impact: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxOn) return;
    const t = ctx.currentTime;
    if (t - this.lastThud < 0.045) return;
    this.lastThud = t;
    const vel = clamp(impact / 1500, 0.04, 0.5) * 0.3;
    this.click(t, 500, vel, 0.035, 'lowpass', 0.7);
    this.tone(t, 180, 0.05, 'sine', vel * 0.6, this.sfxBus, 110);
  }

  bumper(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxOn) return;
    const t = ctx.currentTime;
    this.tone(t, 300, 0.2, 'sine', 0.2, this.sfxBus, 640);
    this.bell(t, [84, 86, 88, 91, 93][Math.floor(Math.random() * 5)], 0.1, 0.9);
  }

  gate(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxOn) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(500, t);
    f.frequency.exponentialRampToValueAtTime(2600, t + 0.3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxBus);
    src.start(t);
    src.stop(t + 0.4);
    this.tone(t, 90, 0.16, 'sine', 0.3, this.sfxBus, 50);
  }

  // ── car sounds ───────────────────────────────────────────────────────────
  carBoost(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxOn) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.5;
    f.frequency.setValueAtTime(700, t);
    f.frequency.exponentialRampToValueAtTime(4500, t + 0.55);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.14, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxBus);
    src.start(t);
    src.stop(t + 0.65);
    this.tone(t, 120, 0.45, 'sawtooth', 0.05, this.sfxBus, 520);
  }

  carBump(velocity: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxOn) return;
    const t = ctx.currentTime;
    if (t - this.lastBump < 0.15) return;
    this.lastBump = t;
    this.tone(t, 95, 0.14, 'sine', 0.32 * velocity, this.sfxBus, 48);
    this.click(t, 1400, 0.18, 0.07, 'lowpass', 0.7);
  }

  carEngine(speed: number | null): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (speed === null) {
      this.engineNodes?.g.gain.setTargetAtTime(0, now, 0.12);
      return;
    }
    if (!this.engineNodes) {
      const o1 = ctx.createOscillator();
      o1.type = 'sawtooth';
      const o2 = ctx.createOscillator();
      o2.type = 'square';
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;
      const g2 = ctx.createGain();
      g2.gain.value = 0.3;
      const g = ctx.createGain();
      g.gain.value = 0;
      o1.connect(lp);
      o2.connect(g2);
      g2.connect(lp);
      lp.connect(g);
      g.connect(this.sfxBus);
      o1.start();
      o2.start();
      this.engineNodes = { o1, o2, g };
    }
    const f = 44 + speed * 0.16;
    this.engineNodes.o1.frequency.setTargetAtTime(f, now, 0.07);
    this.engineNodes.o2.frequency.setTargetAtTime(f * 2.02, now, 0.07);
    this.engineNodes.g.gain.setTargetAtTime(0.05, now, 0.1);
  }

  lap(final: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxOn) return;
    const t = ctx.currentTime;
    const notes = final ? [880, 1175, 1568] : [880, 1175];
    notes.forEach((f, i) => this.tone(t + i * 0.09, f, 0.12, 'square', 0.07, this.sfxBus));
  }

  // ── UI sounds ────────────────────────────────────────────────────────────
  countdown(n: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxOn) return;
    const t = ctx.currentTime;
    if (this.mode === 'marble') {
      this.bell(t, 79, 0.22, 0.6);
    } else {
      this.tone(t, 440, 0.16, 'square', 0.1, this.sfxBus);
    }
    void n;
  }

  go(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxOn) return;
    const t = ctx.currentTime;
    if (this.mode === 'marble') {
      this.bell(t, 84, 0.26, 1.4);
      this.bell(t + 0.07, 91, 0.16, 1.4);
      this.bell(t + 0.14, 96, 0.12, 1.6);
    } else {
      this.tone(t, 880, 0.5, 'square', 0.12, this.sfxBus);
    }
  }

  win(mode: Mode): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxOn) return;
    const t = ctx.currentTime + 0.05;
    if (mode === 'marble') {
      [72, 76, 79, 84, 88, 91, 96].forEach((m, i) => this.bell(t + i * 0.09, m, 0.2, 2.2));
      [60, 67, 74, 76].forEach((m) => this.padSwell(t, m, 2.6, 0.05));
    } else {
      const brassy = (tt: number, m: number, dur: number, vel: number) => {
        const f = mtof(m);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(800, tt);
        lp.frequency.linearRampToValueAtTime(4200, tt + 0.05);
        lp.frequency.linearRampToValueAtTime(1800, tt + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, tt);
        g.gain.exponentialRampToValueAtTime(vel, tt + 0.02);
        g.gain.setValueAtTime(vel, tt + dur - 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, tt + dur + 0.1);
        for (const det of [-10, 10]) {
          const o = ctx.createOscillator();
          o.type = 'sawtooth';
          o.frequency.value = f;
          o.detune.value = det;
          o.connect(lp);
          o.start(tt);
          o.stop(tt + dur + 0.12);
        }
        lp.connect(g);
        g.connect(this.sfxBus);
      };
      [72, 76, 79, 84].forEach((m, i) => brassy(t + i * STEP, m, 0.14, 0.09));
      [72, 76, 79, 84, 88].forEach((m) => brassy(t + 4 * STEP, m, 1.2, 0.05));
      this.click(t + 4 * STEP, 5000, 0.3, 1.6, 'highpass', 0.5);
    }
  }

  lose(mode: Mode): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxOn) return;
    const t = ctx.currentTime + 0.05;
    if (mode === 'marble') {
      [67, 64, 60].forEach((m, i) => this.bell(t + i * 0.34, m, 0.16, 2.4));
    } else {
      [63, 62, 61, 60].forEach((m, i) => {
        const last = i === 3;
        const tt = t + i * 0.3;
        const f = mtof(m);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.Q.value = 4;
        lp.frequency.setValueAtTime(1400, tt);
        lp.frequency.exponentialRampToValueAtTime(350, tt + (last ? 0.8 : 0.28));
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, tt);
        g.gain.exponentialRampToValueAtTime(0.11, tt + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, tt + (last ? 0.9 : 0.3));
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(f, tt);
        if (last) o.frequency.exponentialRampToValueAtTime(f * 0.84, tt + 0.8);
        o.connect(lp);
        lp.connect(g);
        g.connect(this.sfxBus);
        o.start(tt);
        o.stop(tt + 1);
      });
    }
  }

  private padSwell(t: number, midi: number, dur: number, vel: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = mtof(midi);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel, t + dur * 0.35);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g);
    g.connect(this.sfxBus);
    g.connect(this.reverbLong);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** Little sparkle for the star celebration. */
  star(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxOn) return;
    const t = ctx.currentTime;
    if (t - this.lastStar < 0.07) return;
    this.lastStar = t;
    const m = [96, 98, 100, 103, 105, 108][Math.floor(Math.random() * 6)];
    this.bell(t, m, 0.045, 0.5, false);
  }
}

export const audio = new AudioEngine();
