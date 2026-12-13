import type { ReactNode } from 'react';

interface Props {
  balance: number;
  streak: number;
  musicOn: boolean;
  sfxOn: boolean;
  inRace: boolean;
  onToggleMusic(): void;
  onToggleSfx(): void;
  onQuit(): void;
  onRefill(): void;
}

function IconButton({
  onClick,
  active,
  label,
  children,
}: {
  onClick: () => void;
  active: boolean;
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={`glass flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-white/10 ${
        active ? 'text-cyan-200' : 'text-slate-500'
      }`}
    >
      {children}
    </button>
  );
}

export function TopBar({ balance, streak, musicOn, sfxOn, inRace, onToggleMusic, onToggleSfx, onQuit, onRefill }: Props) {
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-40 flex items-center justify-between px-3 py-3 sm:px-6">
      <div className="pointer-events-auto flex items-center gap-3">
        <div className="orb h-8 w-8" style={{ ['--c' as string]: '#5ee6ff' }} />
        <div className="leading-tight">
          <div className="text-xs font-extrabold tracking-[0.24em] sm:text-sm">GUT FEELING</div>
          <div className="hidden text-[10px] uppercase tracking-[0.34em] text-slate-400 sm:block">intuition test</div>
        </div>
      </div>

      <div className="pointer-events-auto flex items-center gap-2">
        {inRace && (
          <button
            onClick={onQuit}
            className="glass rounded-full px-3.5 py-2 text-xs font-semibold tracking-wide text-slate-200 transition hover:bg-white/10"
          >
            ✕ Quit
          </button>
        )}
        <div className="glass flex items-center gap-2 rounded-full px-3.5 py-2 text-sm">
          <span className="text-cyan-300">◈</span>
          <span className="font-num font-bold" data-testid="balance">
            {balance.toLocaleString()}
          </span>
          {balance < 50 && !inRace && (
            <button
              onClick={onRefill}
              className="ml-1 rounded-full bg-cyan-400/20 px-2 py-0.5 text-[11px] font-semibold text-cyan-200 transition hover:bg-cyan-400/30"
            >
              + refill
            </button>
          )}
        </div>
        {streak > 0 && (
          <div className="glass hidden items-center gap-1.5 rounded-full px-3 py-2 text-xs sm:flex">
            <span className="text-amber-300">★</span>
            <span className="font-num font-bold">{streak}</span>
            <span className="text-slate-400">streak</span>
          </div>
        )}
        <IconButton onClick={onToggleMusic} active={musicOn} label={musicOn ? 'Mute music' : 'Play music'}>
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 18V5l11-2v13" />
            <circle cx="6.5" cy="18" r="2.5" />
            <circle cx="17.5" cy="16" r="2.5" />
          </svg>
        </IconButton>
        <IconButton onClick={onToggleSfx} active={sfxOn} label={sfxOn ? 'Mute effects' : 'Play effects'}>
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 9v6h4l5 4V5L7 9H3z" />
            {sfxOn ? <path d="M16 8.5a5 5 0 0 1 0 7" /> : <path d="M16 9.5l5 5m0-5l-5 5" />}
          </svg>
        </IconButton>
      </div>
    </header>
  );
}
