// Runtime smoke test: drives the real React app in jsdom with a stubbed canvas
// and audio context, through complete races in both modes, and fails loudly on
// any exception or broken flow. Run with:
//   npx esbuild scripts/smoke.tsx --bundle --platform=node --format=cjs --jsx=automatic --external:jsdom --outfile=scripts/.smoke.cjs && node scripts/.smoke.cjs
import { check, hasFailed, pump, window } from './smoke-env';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';

async function main() {
  const { default: App } = await import('../src/App');
  const container = document.getElementById('root')!;
  const root = createRoot(container);
  await act(async () => {
    root.render(createElement(App));
  });

  const text = () => container.textContent ?? '';
  const buttons = () => Array.from(document.querySelectorAll('button')) as HTMLButtonElement[];
  const find = (label: string, exact = false) =>
    buttons().find((x) => (exact ? (x.textContent ?? '').trim() === label : (x.textContent ?? '').includes(label)));
  const click = async (label: string, exact = false) => {
    const b = find(label, exact);
    if (!b) throw new Error('button not found: ' + label);
    await act(async () => {
      b.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    });
  };
  const balance = () => Number((document.querySelector('[data-testid="balance"]')?.textContent ?? '').replace(/,/g, ''));
  const frames = async (n: number) => {
    await act(async () => {
      pump(n);
    });
  };

  /** Runs one race from the select screen and returns what happened. */
  async function race(pickLabel: string, stake: number) {
    const before = balance();
    await click(pickLabel);
    await click('Start the race');
    const seen: string[] = [];
    const laps = new Set<string>();
    let result = '';
    let stars = false;
    for (let i = 0; i < 700; i++) {
      await frames(4);
      const c = document.querySelector('[data-testid="countdown"]')?.textContent;
      if (c && seen[seen.length - 1] !== c) seen.push(c);
      const m = text().match(/Lap (\d) \/ 3/);
      if (m) laps.add(m[1]);
      if (!result) {
        if (text().includes('You called it!')) result = 'won';
        else if (text().includes('Not this time.')) result = 'lost';
      }
      if (document.querySelector('[data-testid="stars"]')) stars = true;
      if (result) break;
    }
    return { before, after: balance(), seen, result, stars, laps, stake };
  }

  /** Races at 50 a go until the player wins, so the celebration is exercised. */
  async function searchWin(label: string, names: string[]) {
    let wins = 0;
    for (let i = 0; i < 16 && wins === 0; i++) {
      if (find('Refill tokens')) await click('Refill tokens');
      await click('50', true);
      const r = await race(names[i % names.length], 50);
      if (r.result === 'won') {
        wins++;
        check(r.stars, `${label}: win shows stars`);
        check(r.after === r.before - 50 + 200, `${label}: win pays 4x (${r.before} → ${r.after})`);
        await frames(60); // let the star animation run for a while
      } else if (r.result !== 'lost') {
        check(false, `${label}: race did not finish`);
      }
      if (wins === 0) await click('Change pick');
    }
    check(wins === 1, `${label}: a win was reached and rendered`);
  }

  console.log('marble mode');
  await frames(60);
  check(text().includes('Trust your'), 'select screen renders');
  check(balance() === 1000, 'starting balance is 1000');
  await frames(3000); // soak the attract-mode demo loop (several demo races)
  check(text().includes('Trust your'), 'demo loop keeps running behind the menu');

  const m = await race('Ruby', 100);
  console.log('  countdown seen:', m.seen.join(' → '));
  check(m.seen.join(',') === '3,2,1,GO!', 'countdown runs 3 → 2 → 1 → GO');
  check(m.result === 'won' || m.result === 'lost', 'marble race reaches a result');
  check(m.after === m.before - 100 + (m.result === 'won' ? 400 : 0), `balance settles correctly (${m.before} → ${m.after}, ${m.result})`);
  check(m.stars === (m.result === 'won'), 'stars overlay only on a win');
  check(document.querySelectorAll('[data-testid="result"] .font-num').length >= 4, 'result panel lists the standings');

  // quitting an undecided race refunds the stake
  await click('Race again');
  await frames(10);
  const mid = balance();
  await click('✕ Quit');
  await frames(5);
  check(balance() === mid + 100, 'quitting an undecided race refunds the stake');
  check(text().includes('Trust your'), 'quit returns to the select screen');

  await searchWin('marble', ['Ruby', 'Sapphire', 'Emerald', 'Amber']);
  await click('Change pick');

  console.log('car mode');
  await click('Night Circuit');
  await frames(40);
  check(text().toLowerCase().includes('four cars'), 'car copy shown');
  await frames(3000); // soak the car demo loop
  await click('Pick a car at random');
  await frames(80);
  check(!!find('Start the race') && !find('Start the race')!.disabled, 'random pick selects a car');
  const picked = find('Your pick');
  const c = await race((picked?.textContent ?? 'Comet').slice(0, 6), 100);
  console.log('  countdown seen:', c.seen.join(' → '), '| laps seen:', [...c.laps].join(','));
  check(c.seen.join(',') === '3,2,1,GO!', 'car countdown runs 3 → 2 → 1 → GO');
  check(c.result === 'won' || c.result === 'lost', 'car race reaches a result');
  check(c.laps.has('2') && c.laps.has('3'), 'lap counter advances');
  check(c.stars === (c.result === 'won'), 'stars overlay only on a win (car)');
  await click('Change pick');

  await searchWin('car', ['Comet', 'Phantom', 'Viper', 'Blaze']);

  console.log(hasFailed() ? '\nSMOKE TEST FAILED' : '\nSMOKE TEST PASSED');
  process.exit(hasFailed() ? 1 : 0);
}

main().catch((e) => {
  console.error('SMOKE TEST CRASHED');
  console.error(e);
  process.exit(1);
});
