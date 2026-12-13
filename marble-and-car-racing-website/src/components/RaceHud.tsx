import { MARBLES } from '../game/marble/sim';
import { CARS } from '../game/car/race';
import type { Mode, RaceStanding } from '../game/types';
import { formatClock } from '../utils/format';

interface Props {
  mode: Mode;
  standings: RaceStanding[];
  pick: number;
  clock: number;
  lap: number;
  totalLaps: number;
  winner: number | null;
  won: boolean;
}

export function RaceHud({ mode, standings, pick, clock, lap, totalLaps, winner, won }: Props) {
  const items = mode === 'marble' ? MARBLES : CARS;
  const winItem = winner !== null ? items[winner] : null;

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 top-14 z-20 flex flex-col items-center sm:top-4">
        <div className="glass font-num rounded-full px-4 py-1.5 text-sm font-bold tracking-wider sm:text-base">
          {formatClock(clock)}
        </div>
        {mode === 'car' && (
          <div className="mt-2 text-[11px] font-semibold uppercase tracking-[0.34em] text-slate-300">
            Lap <span className="font-num text-white">{lap}</span> / {totalLaps}
            {lap === totalLaps && <span className="ml-2 text-pink-300">final lap</span>}
          </div>
        )}
      </div>

      <div className="pointer-events-none fixed left-3 top-28 z-20 flex flex-col gap-1.5 sm:left-6 sm:top-24">
        {standings.map((s) => {
          const item = items[s.id];
          const me = s.id === pick;
          return (
            <div
              key={s.id}
              className={`glass flex items-center gap-2 rounded-full py-1.5 pl-2 pr-3 text-xs transition-all ${
                me ? 'ring-1 ring-white/60' : 'opacity-85'
              }`}
            >
              <span className="font-num w-4 text-center font-bold text-slate-300">{s.place}</span>
              <span className="h-3 w-3 rounded-full" style={{ background: item.color, boxShadow: `0 0 10px ${item.color}` }} />
              <span className="font-semibold">{item.name}</span>
              {me && <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[9px] font-bold tracking-wider">YOU</span>}
              {s.finished && <span className="font-num text-[10px] text-slate-400">{s.time.toFixed(1)}s</span>}
            </div>
          );
        })}
      </div>

      {mode === 'marble' && (
        <div className="pointer-events-none fixed right-3 top-1/2 z-20 h-[46vh] w-1.5 -translate-y-1/2 rounded-full bg-white/10 sm:right-6">
          <div className="absolute -bottom-5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-sm bg-[conic-gradient(#fff_25%,#0b0f1c_0_50%,#fff_0_75%,#0b0f1c_0)] bg-[length:6px_6px]" />
          {standings.map((s) => {
            const item = items[s.id];
            const me = s.id === pick;
            return (
              <div
                key={s.id}
                className={`absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-[top] duration-150 ${
                  me ? 'h-4 w-4 ring-2 ring-white' : 'h-3 w-3'
                }`}
                style={{
                  top: `${Math.min(100, Math.max(0, s.progress * 100))}%`,
                  background: item.color,
                  boxShadow: `0 0 12px ${item.color}`,
                }}
              />
            );
          })}
        </div>
      )}

      {winItem && (
        <div className="pointer-events-none fixed inset-x-0 top-24 z-20 flex justify-center px-4 sm:top-20">
          <div className="rise glass flex items-center gap-2 rounded-full px-5 py-2 text-sm font-bold">
            <span className="h-3 w-3 rounded-full" style={{ background: winItem.color, boxShadow: `0 0 12px ${winItem.color}` }} />
            <span>
              {winItem.name} wins{won ? ' — you called it!' : ' — not your pick'}
            </span>
          </div>
        </div>
      )}
    </>
  );
}
