// Headless check of the car race: track sanity + winner balance over many races.
import { buildTrack } from '../src/game/car/track';
import { CarSim } from '../src/game/car/race';

const N = Number(process.argv[2] ?? 300);
const track = buildTrack();

let kMax = 0;
for (let i = 0; i < track.n; i++) kMax = Math.max(kMax, Math.abs(track.k[i]));
let clearance = Infinity;
for (let i = 0; i < track.n; i += 2) {
  for (let j = i + 2; j < track.n; j += 2) {
    let ds = Math.abs(i - j) * track.ds;
    ds = Math.min(ds, track.length - ds);
    if (ds < 420) continue;
    const d = Math.hypot(track.x[i] - track.x[j], track.y[i] - track.y[j]);
    if (d < clearance) clearance = d;
  }
}
console.log(`track length ${track.length.toFixed(0)}  samples ${track.n}  min radius ${(1 / kMax).toFixed(0)}`);
console.log(`min clearance between distant parts: ${clearance.toFixed(0)} (track width ${track.halfWidth * 2})`);

const wins = [0, 0, 0, 0];
const places = [0, 0, 0, 0];
let total = 0;
let minT = Infinity;
let maxT = 0;
let bumps = 0;
let boosts = 0;
let leadChanges = 0;
let incomplete = 0;
for (let i = 0; i < N; i++) {
  const sim = new CarSim(track, 9000 + i * 104729);
  sim.events.onBump = () => bumps++;
  sim.events.onBoost = () => boosts++;
  sim.startCountdown(0.5);
  let prevLead = -1;
  let t = 0;
  while (sim.state !== 'done' && t < 200) {
    sim.update(1 / 60);
    t += 1 / 60;
    if (sim.state === 'racing' && sim.time > 1.5) {
      const lead = sim.standings()[0].id;
      if (lead !== prevLead && prevLead >= 0) leadChanges++;
      prevLead = lead;
    }
  }
  if (sim.finishCount < 4) incomplete++;
  wins[sim.winner]++;
  for (const c of sim.cars) if (c.place) places[c.place - 1]++;
  total += sim.time;
  minT = Math.min(minT, sim.time);
  maxT = Math.max(maxT, sim.time);
}
console.log(`races: ${N}  winner split: ${wins.join(' / ')}`);
console.log(`finishing places by slot: ${places.join(' / ')}`);
console.log(`race time avg ${(total / N).toFixed(1)}s  min ${minT.toFixed(1)}s  max ${maxT.toFixed(1)}s`);
console.log(`avg bumps/race ${(bumps / N).toFixed(1)}  boosts/race ${(boosts / N).toFixed(1)}  lead changes/race ${(leadChanges / N).toFixed(1)}  incomplete ${incomplete}`);
