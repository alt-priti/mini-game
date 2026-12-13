import { useEffect, useRef, useState } from 'react';
import { MarbleEngine } from './game/marble/engine';
import { CarEngine } from './game/car/engine';
import { MARBLES } from './game/marble/sim';
import { CARS } from './game/car/race';
import type { Mode, RaceEngine, RaceStanding } from './game/types';
import { audio } from './audio/audio';
import { TopBar } from './components/TopBar';
import { SelectScreen, type HistoryEntry } from './components/SelectScreen';
import { Countdown } from './components/Countdown';
import { RaceHud } from './components/RaceHud';
import { ResultPanel } from './components/ResultPanel';
import { Stars } from './components/Stars';
import { loadJSON, loadNumber, save } from './utils/storage';

type Phase = 'select' | 'countdown' | 'racing' | 'result';
const LAPS = 3;
const REFILL = 500;

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<RaceEngine | null>(null);
  const timers = useRef<number[]>([]);
  const rollTimers = useRef<number[]>([]);
  const pickRef = useRef<number | null>(null);
  const stakeRef = useRef(0);
  const modeRef = useRef<Mode>('marble');
  const phaseRef = useRef<Phase>('select');
  const winnerRef = useRef<number | null>(null);

  const [mode, setModeState] = useState<Mode>('marble');
  const [phase, setPhaseState] = useState<Phase>('select');
  const [pick, setPickState] = useState<number | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [winner, setWinnerState] = useState<number | null>(null);
  const [won, setWon] = useState(false);
  const [standings, setStandings] = useState<RaceStanding[]>([]);
  const [clock, setClock] = useState(0);
  const [lap, setLap] = useState(1);
  const [balance, setBalance] = useState(() => loadNumber('gf.balance', 1000));
  const [bet, setBet] = useState(100);
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadJSON<HistoryEntry[]>('gf.history', []));
  const [musicOn, setMusicOn] = useState(() => loadNumber('gf.music', 1) === 1);
  const [sfxOn, setSfxOn] = useState(() => loadNumber('gf.sfx', 1) === 1);
  const [soundReady, setSoundReady] = useState(false);
  const [rolling, setRolling] = useState<number | null>(null);

  const setMode = (m: Mode) => {
    modeRef.current = m;
    setModeState(m);
  };
  const setPhase = (p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  };
  const setPick = (p: number | null) => {
    pickRef.current = p;
    setPickState(p);
  };
  const setWinner = (w: number | null) => {
    winnerRef.current = w;
    setWinnerState(w);
  };

  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timers.current.push(id);
  };
  const clearTimers = () => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
  };

  // ── engine lifecycle (one engine per mode) ───────────────────────────────
  useEffect(() => {
    const engine: RaceEngine = mode === 'marble' ? new MarbleEngine() : new CarEngine();
    engineRef.current = engine;
    engine.setSfx(audio);

    engine.events.onCountdown = (n) => {
      setCount(n);
      audio.countdown(n);
    };
    engine.events.onGo = () => {
      setCount(0);
      setPhase('racing');
      audio.go();
      audio.setRaceState('race');
      later(() => setCount(null), 900);
    };
    engine.events.onLap = (_id, l) => setLap(l);
    engine.events.onFinish = (id) => {
      const didWin = id === pickRef.current;
      const stake = stakeRef.current;
      setWinner(id);
      setWon(didWin);
      later(() => audio.setRaceState('idle'), 1600);
      if (didWin) {
        setBalance((b) => b + stake * 4);
        audio.win(modeRef.current);
      } else {
        audio.lose(modeRef.current);
      }
      setHistory((h) => [...h.slice(-11), { mode: modeRef.current, pick: pickRef.current ?? 0, winner: id, won: didWin }]);
      later(() => setPhase('result'), didWin ? 3200 : 1900);
    };

    engine.startDemo();
    return () => {
      clearTimers();
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // ── frame loop ───────────────────────────────────────────────────────────
  useEffect(() => {
    let raf = 0;
    let last = -1;
    let poll = 0;
    const frame = (now: number) => {
      if (last < 0) last = now;
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      const canvas = canvasRef.current;
      const engine = engineRef.current;
      if (canvas && engine) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = window.innerWidth;
        const h = window.innerHeight;
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          engine.update(dt);
          engine.render(ctx, w, h, dpr);
        }
        poll += dt;
        if (poll > 0.1) {
          poll = 0;
          if (phaseRef.current !== 'select') {
            setStandings(engine.standings());
            setClock(engine.time());
          }
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  // ── audio unlock + persistence ───────────────────────────────────────────
  useEffect(() => {
    audio.musicOn = musicOn;
    audio.sfxOn = sfxOn;
    const unlock = () => {
      audio.unlock();
      audio.setMode(modeRef.current);
      setSoundReady(true);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => save('gf.balance', String(balance)), [balance]);
  useEffect(() => save('gf.history', JSON.stringify(history)), [history]);

  // ── actions ──────────────────────────────────────────────────────────────
  const changeMode = (m: Mode) => {
    if (m === modeRef.current) return;
    setMode(m);
    setPick(null);
    audio.unlock();
    audio.setMode(m);
    audio.setRaceState('idle');
  };

  const startRace = () => {
    const p = pickRef.current;
    if (p === null) return;
    // busted? the house fronts a refill so "race again" always works
    const stake = Math.min(bet, balance > 0 ? balance : REFILL);
    audio.unlock();
    setSoundReady(true);
    audio.setMode(modeRef.current);
    audio.setRaceState('countdown');
    clearTimers();
    stakeRef.current = stake;
    setBalance(balance > 0 ? balance - stake : REFILL - stake);
    setWinner(null);
    setWon(false);
    setLap(1);
    setClock(0);
    setCount(3);
    setPhase('countdown');
    engineRef.current?.startRace(p);
  };

  const quit = () => {
    clearTimers();
    // an abandoned race that has not been decided yet gets its stake back
    if (winnerRef.current === null && phaseRef.current !== 'select') {
      setBalance((b) => b + stakeRef.current);
    }
    setCount(null);
    setWinner(null);
    setWon(false);
    setStandings([]);
    setPhase('select');
    audio.setRaceState('idle');
    engineRef.current?.startDemo();
  };

  const randomPick = () => {
    if (rolling !== null) return;
    const total = 13 + Math.floor(Math.random() * 5);
    let i = 0;
    const tick = () => {
      setRolling(i % 4);
      i++;
      if (i < total) {
        const id = window.setTimeout(tick, 55 + i * 13);
        rollTimers.current.push(id);
      } else {
        setRolling(null);
        setPick((total - 1) % 4);
      }
    };
    tick();
  };

  const toggleMusic = () => {
    const next = !musicOn;
    setMusicOn(next);
    audio.setMusic(next);
    save('gf.music', next ? '1' : '0');
  };
  const toggleSfx = () => {
    const next = !sfxOn;
    setSfxOn(next);
    audio.setSfx(next);
    save('gf.sfx', next ? '1' : '0');
  };
  const refill = () => setBalance((b) => b + REFILL);

  const roster = mode === 'marble' ? MARBLES : CARS;
  let streak = 0;
  for (let i = history.length - 1; i >= 0 && history[i].won; i--) streak++;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#05060f]">
      <canvas ref={canvasRef} className="fixed inset-0 h-full w-full" />

      {phase === 'select' && (
        <div className="pointer-events-none fixed inset-0 bg-gradient-to-b from-[#05060f]/80 via-[#05060f]/65 to-[#05060f]/85" />
      )}

      {won && phase !== 'select' && <Stars color={roster[pick ?? 0].color} />}

      <TopBar
        balance={balance}
        streak={streak}
        musicOn={musicOn}
        sfxOn={sfxOn}
        inRace={phase !== 'select'}
        onToggleMusic={toggleMusic}
        onToggleSfx={toggleSfx}
        onQuit={quit}
        onRefill={refill}
      />

      {phase === 'select' && (
        <SelectScreen
          mode={mode}
          onMode={changeMode}
          pick={pick}
          onPick={setPick}
          bet={bet}
          onBet={setBet}
          balance={balance}
          onStart={startRace}
          onRandom={randomPick}
          rolling={rolling}
          history={history}
          soundReady={soundReady}
          onSound={() => {
            audio.unlock();
            audio.setMode(modeRef.current);
            setSoundReady(true);
          }}
          onRefill={refill}
        />
      )}

      <Countdown n={count} mode={mode} />

      {phase !== 'select' && pick !== null && (
        <RaceHud
          mode={mode}
          standings={standings}
          pick={pick}
          clock={clock}
          lap={lap}
          totalLaps={LAPS}
          winner={winner}
          won={won}
        />
      )}

      {phase === 'result' && winner !== null && pick !== null && (
        <ResultPanel
          mode={mode}
          pick={pick}
          winner={winner}
          won={won}
          stake={stakeRef.current}
          standings={standings}
          onAgain={startRace}
          onChange={quit}
        />
      )}
    </div>
  );
}
