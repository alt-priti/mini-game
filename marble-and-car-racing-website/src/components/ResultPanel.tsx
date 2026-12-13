import { MARBLES } from '../game/marble/sim';
import { CARS } from '../game/car/race';
import type { Mode, RaceStanding } from '../game/types';
import { formatSeconds } from '../utils/format';
import { CarArt } from './CarArt';

interface Props {
  mode: Mode;
  pick: number;
  winner: number;
  won: boolean;
  stake: number;
  standings: RaceStanding[];
  onAgain(): void;
  onChange(): void;
}

export function ResultPanel({ mode, pick, winner, won, stake, standings, onAgain, onChange }: Props) {
  const items: { name: string; color: string; number?: number }[] = mode === 'marble' ? MARBLES : CARS;
  const winItem = items[winner];
  const pickItem = items[pick];

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center p-4">
      <div className="rise glass pointer-events-auto w-full max-w-md rounded-3xl p-6 sm:p-7" data-testid="result">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center">
            {mode === 'marble' ? (
              <div className="orb float h-14 w-14" style={{ ['--c' as string]: winItem.color }} />
            ) : (
              <CarArt color={winItem.color} number={winItem.number ?? 0} className="h-16 w-28" />
            )}
          </div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.34em] text-slate-400">
            {won ? 'Intuition confirmed' : 'The gut was wrong'}
          </p>
          <h2 className="mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">{won ? 'You called it!' : 'Not this time.'}</h2>
          <p className="mt-2 text-sm text-slate-300">
            <span className="font-semibold" style={{ color: winItem.color }}>
              {winItem.name}
            </span>{' '}
            crossed the line first.{!won && ` You backed ${pickItem.name}.`}
          </p>
          <div
            className={`font-num mt-4 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-bold ${
              won ? 'bg-emerald-400/15 text-emerald-300' : 'bg-rose-400/10 text-rose-300'
            }`}
          >
            {won ? `+${(stake * 4).toLocaleString()}` : `−${stake.toLocaleString()}`}
            <span className="font-sans font-normal text-slate-400">{won ? 'payout' : 'staked'}</span>
          </div>
        </div>

        <div className="mt-5 space-y-1.5">
          {standings.map((s) => {
            const item = items[s.id];
            const me = s.id === pick;
            return (
              <div
                key={s.id}
                className={`flex items-center gap-3 rounded-2xl px-3 py-2 text-sm ${
                  me ? 'bg-white/10 ring-1 ring-white/30' : 'bg-white/[0.04]'
                }`}
              >
                <span className="font-num w-5 text-center font-bold text-slate-300">{s.place}</span>
                <span className="h-3 w-3 rounded-full" style={{ background: item.color, boxShadow: `0 0 10px ${item.color}` }} />
                <span className="font-semibold">{item.name}</span>
                {me && <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[9px] font-bold tracking-wider">YOU</span>}
                <span className="font-num ml-auto text-xs text-slate-400">{s.finished ? formatSeconds(s.time) : 'still racing…'}</span>
              </div>
            );
          })}
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            onClick={onChange}
            className="rounded-2xl border border-white/10 bg-white/5 py-3 text-sm font-semibold transition hover:bg-white/10"
          >
            Change pick
          </button>
          <button
            onClick={onAgain}
            className="rounded-2xl py-3 text-sm font-extrabold text-slate-950 transition hover:brightness-110"
            style={{ background: `linear-gradient(135deg, #ffffff, ${winItem.color})` }}
          >
            Race again
          </button>
        </div>
      </div>
    </div>
  );
}
