import { MARBLES } from '../game/marble/sim';
import { CARS } from '../game/car/race';
import type { Mode } from '../game/types';
import { CarArt } from './CarArt';

export interface HistoryEntry {
  mode: Mode;
  pick: number;
  winner: number;
  won: boolean;
}

interface Props {
  mode: Mode;
  onMode(m: Mode): void;
  pick: number | null;
  onPick(i: number): void;
  bet: number;
  onBet(n: number): void;
  balance: number;
  onStart(): void;
  onRandom(): void;
  rolling: number | null;
  history: HistoryEntry[];
  soundReady: boolean;
  onSound(): void;
  onRefill(): void;
}

const CHIPS = [50, 100, 250, 500];

export function SelectScreen({
  mode,
  onMode,
  pick,
  onPick,
  bet,
  onBet,
  balance,
  onStart,
  onRandom,
  rolling,
  history,
  soundReady,
  onSound,
  onRefill,
}: Props) {
  const items: { name: string; color: string; number?: number }[] = mode === 'marble' ? MARBLES : CARS;
  const stake = Math.min(bet, balance);
  const canStart = pick !== null && stake > 0;
  const wins = history.filter((h) => h.won).length;

  return (
    <main className="fixed inset-0 z-20 overflow-y-auto px-4 pb-10 pt-16 sm:pt-20">
      <div className="mx-auto max-w-4xl">
        <div className="rise text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.42em] text-cyan-300/80">The intuition test</p>
          <h1 className="mt-2 text-4xl font-extrabold tracking-tight sm:text-6xl">
            Trust your{' '}
            <span className="shimmer bg-gradient-to-r from-cyan-300 via-violet-300 to-pink-300 bg-clip-text text-transparent">
              gut.
            </span>
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-300/85 sm:text-base">
            {mode === 'marble'
              ? 'Four marbles drop through xylophones, a glass slide, sliding doors and windmills. One crosses the line first. Which one is it?'
              : 'Four cars, three laps, one flag. The grid is shuffled every race. Who takes it?'}
          </p>
        </div>

        <div className="rise mt-6 flex justify-center" style={{ animationDelay: '60ms' }}>
          <div className="inline-flex rounded-full bg-white/5 p-1 ring-1 ring-white/10">
            {(['marble', 'car'] as const).map((m) => (
              <button
                key={m}
                onClick={() => onMode(m)}
                className={`rounded-full px-5 py-2 text-xs font-semibold transition sm:text-sm ${
                  mode === m ? 'bg-white text-slate-950 shadow-lg' : 'text-slate-300 hover:text-white'
                }`}
              >
                {m === 'marble' ? 'Marble Run' : 'Night Circuit'}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          {items.map((item, i) => {
            const selected = pick === i;
            const hot = rolling === i;
            return (
              <button
                key={item.name}
                onClick={() => onPick(i)}
                aria-pressed={selected}
                className={`group glass relative overflow-hidden rounded-3xl p-4 text-left transition-all duration-300 sm:p-5 ${
                  selected ? '-translate-y-1.5' : 'hover:-translate-y-1 hover:bg-white/[0.07]'
                } ${hot ? '-translate-y-1.5' : ''}`}
                style={{
                  boxShadow: selected || hot ? `0 0 0 2px ${item.color}, 0 22px 60px -18px ${item.color}` : undefined,
                  borderColor: selected || hot ? item.color : undefined,
                }}
              >
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 h-28 opacity-35 transition-opacity group-hover:opacity-60"
                  style={{ background: `radial-gradient(60% 90% at 50% 0%, ${item.color}, transparent)` }}
                />
                <div className="relative flex h-24 items-center justify-center sm:h-28">
                  {mode === 'marble' ? (
                    <div
                      className={`orb h-20 w-20 transition-transform duration-300 sm:h-24 sm:w-24 ${
                        selected ? 'scale-110' : 'group-hover:scale-105'
                      }`}
                      style={{ ['--c' as string]: item.color }}
                    />
                  ) : (
                    <CarArt
                      color={item.color}
                      number={item.number ?? 0}
                      className={`h-20 w-32 transition-transform duration-300 sm:h-24 sm:w-36 ${
                        selected ? 'scale-110' : 'group-hover:scale-105'
                      }`}
                    />
                  )}
                </div>
                <div className="relative mt-2 flex items-baseline justify-between gap-2">
                  <span className="text-base font-bold sm:text-lg">{item.name}</span>
                  <span className="font-num text-xs text-slate-400">
                    {item.number !== undefined ? `#${item.number}` : `${i + 1} / 4`}
                  </span>
                </div>
                <div className="relative mt-1 h-4 text-[10px] font-bold uppercase tracking-[0.3em]">
                  {selected ? (
                    <span style={{ color: item.color }}>Your pick</span>
                  ) : (
                    <span className="text-slate-500 opacity-0 transition-opacity group-hover:opacity-100">Select</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex justify-center">
          <button
            onClick={onRandom}
            disabled={rolling !== null}
            className="rounded-full border border-white/10 bg-white/5 px-4 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-white/10 disabled:opacity-50"
          >
            {rolling !== null ? 'Shuffling…' : mode === 'car' ? 'Pick a car at random' : 'Pick a marble at random'}
          </button>
        </div>

        <div className="glass mt-5 flex flex-col gap-4 rounded-3xl p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.3em] text-slate-400">Stake</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {CHIPS.filter((c) => c <= balance || c === bet).map((c) => (
                <button
                  key={c}
                  onClick={() => onBet(c)}
                  className={`font-num rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                    bet === c ? 'bg-cyan-300 text-slate-950' : 'bg-white/5 text-slate-200 hover:bg-white/10'
                  }`}
                >
                  {c}
                </button>
              ))}
              <button
                onClick={() => onBet(Math.max(1, balance))}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  bet >= balance && balance > 0 ? 'bg-cyan-300 text-slate-950' : 'bg-white/5 text-slate-200 hover:bg-white/10'
                }`}
              >
                MAX
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 sm:justify-end">
            <div className="text-left sm:text-right">
              <div className="text-[11px] font-semibold uppercase tracking-[0.3em] text-slate-400">If it wins</div>
              <div className="font-num text-lg font-bold text-emerald-300">+{(stake * 3).toLocaleString()}</div>
            </div>
            {balance > 0 ? (
              <button
                onClick={onStart}
                disabled={!canStart}
                className="rounded-2xl bg-gradient-to-r from-cyan-300 via-violet-300 to-pink-300 px-6 py-3.5 text-sm font-extrabold tracking-wide text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-35"
              >
                {pick === null ? 'Pick one to start' : 'Start the race'}
              </button>
            ) : (
              <button
                onClick={onRefill}
                className="rounded-2xl bg-cyan-300 px-6 py-3.5 text-sm font-extrabold tracking-wide text-slate-950 transition hover:brightness-110"
              >
                Refill tokens
              </button>
            )}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[11px] uppercase tracking-[0.28em] text-slate-500">
          <span>1 · Pick</span>
          <span>2 · 3-second countdown</span>
          <span>3 · Watch</span>
        </div>

        {history.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-400">
            <span className="text-[10px] uppercase tracking-[0.3em]">Your last picks</span>
            {history.map((h, i) => {
              const roster = h.mode === 'marble' ? MARBLES : CARS;
              const c = roster[h.pick].color;
              const w = roster[h.winner].name;
              return (
                <span
                  key={i}
                  title={`You picked ${roster[h.pick].name} · ${w} won`}
                  className="h-3 w-3 rounded-full"
                  style={{
                    background: h.won ? c : 'transparent',
                    border: `2px solid ${c}`,
                    opacity: h.won ? 1 : 0.5,
                    boxShadow: h.won ? `0 0 10px ${c}` : 'none',
                  }}
                />
              );
            })}
            <span className="font-num ml-1">
              {wins}/{history.length} right
            </span>
          </div>
        )}

        {!soundReady && (
          <div className="mt-4 flex justify-center">
            <button
              onClick={onSound}
              className="rounded-full border border-cyan-300/30 bg-cyan-300/10 px-4 py-1.5 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-300/20"
            >
              Tap for sound
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
