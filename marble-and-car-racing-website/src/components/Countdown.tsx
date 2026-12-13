import type { Mode } from '../game/types';

export function Countdown({ n, mode }: { n: number | null; mode: Mode }) {
  if (n === null) return null;
  const go = n === 0;
  const lit = go ? 5 : n === 3 ? 2 : n === 2 ? 4 : 5;
  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col items-center justify-center">
      {mode === 'car' && (
        <div className="mb-6 flex gap-2.5 rounded-2xl bg-black/60 px-4 py-3 ring-1 ring-white/10">
          {[0, 1, 2, 3, 4].map((i) => {
            const on = i < lit;
            const c = go ? '#34d399' : '#ff3b4e';
            return (
              <span
                key={i}
                className="h-5 w-5 rounded-full transition-colors duration-150 sm:h-6 sm:w-6"
                style={{ background: on ? c : '#1b2033', boxShadow: on ? `0 0 18px ${c}` : 'none' }}
              />
            );
          })}
        </div>
      )}
      <div
        key={n}
        data-testid="countdown"
        className={`${go ? 'go-pop' : 'count-pop'} text-[20vh] leading-none font-extrabold tracking-tighter ${
          go ? 'text-emerald-300' : 'text-white'
        }`}
        style={{ textShadow: go ? '0 0 70px rgba(52,211,153,0.85)' : '0 0 70px rgba(94,230,255,0.75)' }}
      >
        {go ? 'GO!' : n}
      </div>
    </div>
  );
}
