// Headless check of the marble course: runs many races and reports whether
// anyone gets stuck, how long races take and whether every marble can win.
import { buildCourse } from '../src/game/marble/course';
import { MarbleSim } from '../src/game/marble/sim';

const N = Number(process.argv[2] ?? 200);
const course = buildCourse();
const wins = [0, 0, 0, 0];
let total = 0;
let maxT = 0;
let minT = Infinity;
let respawns = 0;
let incomplete = 0;
const respawnWhere: Record<string, number> = {};
const leadAt: number[] = course.sections.map(() => 0);

for (let i = 0; i < N; i++) {
  const sim = new MarbleSim(course, 5000 + i * 7919);
  sim.events.onRespawn = (m) => {
    respawns++;
    const key = sim.sectionAt(m.y).name + ' y=' + Math.round(m.y / 100) * 100;
    respawnWhere[key] = (respawnWhere[key] ?? 0) + 1;
  };
  const seen = new Set<number>();
  sim.events.onPlace = (id, place, time) => {
    if (place === 1) {
      const m = sim.marbles[id];
      const sec = sim.sectionAt(m.y).index;
      void sec;
      void time;
    }
  };
  sim.startCountdown(0.5);
  let t = 0;
  while (sim.state !== 'done' && t < 240) {
    sim.update(1 / 60);
    t += 1 / 60;
    // which section is the leader in, and has the pack reached it yet
    const lead = sim.standings()[0];
    const lm = sim.marbles[lead.id];
    const s = sim.sectionAt(lm.y).index;
    if (!seen.has(s)) {
      seen.add(s);
      leadAt[s]++;
    }
  }
  if (sim.finishCount < 4) {
    incomplete++;
    if (incomplete <= 5) {
      console.log(
        `  race ${i}: only ${sim.finishCount} finished;`,
        sim.marbles.map((m) => `${m.id}@${m.x.toFixed(0)},${m.y.toFixed(0)}${m.finished ? '✓' : ''}`).join(' '),
      );
    }
  }
  wins[sim.winner]++;
  total += sim.time;
  maxT = Math.max(maxT, sim.time);
  minT = Math.min(minT, sim.time);
}

console.log(`races: ${N}`);
console.log(`winner split: ${wins.join(' / ')}`);
console.log(`race time avg ${(total / N).toFixed(1)}s  min ${minT.toFixed(1)}s  max ${maxT.toFixed(1)}s`);
console.log(`respawns: ${respawns}  incomplete races: ${incomplete}`);
console.log('respawn spots:', respawnWhere);
console.log('leader reached section:', leadAt.join(' '));
console.log('sections:', course.sections.map((s) => `${s.name} [${s.y0}-${s.y1}]`).join(' | '));
console.log(`course height: ${course.height}  bodies: ${course.world.statics.length}`);
