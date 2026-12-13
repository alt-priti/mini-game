// Shared contract between the two race engines, the audio engine and the UI.

export type Mode = 'marble' | 'car';

export interface RaceStanding {
  id: number;
  place: number;
  finished: boolean;
  time: number;
  progress: number;
  lap?: number;
}

/** Sound hooks the engines call while a real (non-demo) race is running. */
export interface Sfx {
  marbleNote(index: number, velocity: number): void;
  marbleClack(velocity: number): void;
  marbleThud(velocity: number): void;
  bumper(): void;
  gate(): void;
  carBoost(): void;
  carBump(velocity: number): void;
  carEngine(speed: number | null): void;
  lap(final: boolean): void;
}

export interface RaceEngineEvents {
  onCountdown?: (n: number) => void;
  onGo?: () => void;
  onFinish?: (winnerId: number) => void;
  onPlace?: (id: number, place: number, time: number) => void;
  onComplete?: () => void;
  onLap?: (id: number, lap: number) => void;
}

export interface RaceEngine {
  events: RaceEngineEvents;
  startDemo(): void;
  startRace(pick: number): void;
  update(dt: number): void;
  render(ctx: CanvasRenderingContext2D, w: number, h: number, dpr: number): void;
  standings(): RaceStanding[];
  time(): number;
  setSfx(sfx: Sfx | null): void;
  dispose(): void;
}

export type RGB = [number, number, number];

export const rgba = (c: RGB, a: number) => {
  const alpha = a < 0 ? 0 : a > 1 ? 1 : a;
  return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${alpha.toFixed(3)})`;
};
export const lighten = (c: RGB, t: number): RGB => [
  c[0] + (255 - c[0]) * t,
  c[1] + (255 - c[1]) * t,
  c[2] + (255 - c[2]) * t,
];
export const darken = (c: RGB, t: number): RGB => [c[0] * (1 - t), c[1] * (1 - t), c[2] * (1 - t)];
export const hexToRgb = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
