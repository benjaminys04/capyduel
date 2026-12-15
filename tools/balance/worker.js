import { parentPort, Worker } from 'node:worker_threads';
import { fight, counters } from './fight.js';

function batch({ classes, policies, seed, count, level, config, details, offset, pairedSeats }) {
  const reverse = [classes[1], classes[0]];
  const backwards = [policies[1], policies[0]];
  const results = [0, 1].map(() => ({
    wins: 0, losses: 0, draws: 0, seconds: 0, squares: 0,
    ko: [0, 0], ringout: [0, 0], time: [0, 0], stats: [counters(), counters()],
  }));
  let wins = 0, losses = 0;
  for (let i = offset; i < offset + count; i++) {
    const swap = !!(i % 2);
    // In a paired trial the second fight exchanges classes and policies but
    // repeats each physical seat's random stream, cancelling seat luck.
    const trial = pairedSeats ? Math.floor(i / 2) : i;
    const { winnerId, reason, seconds, stats } = fight({
      classes: swap ? reverse : classes, policies: swap ? backwards : policies,
      level, config, seed: (seed + trial) >>> 0, swap: swap && !pairedSeats, details,
    });
    if (winnerId === Number(swap)) wins++;
    if (winnerId === Number(!swap)) losses++;
    if (!details) continue;
    const r = results[+swap];
    if (winnerId === null) r.draws++;
    else {
      r[reason][winnerId]++;
      if (winnerId === 0) r.wins++;
      else r.losses++;
    }
    r.seconds += seconds;
    r.squares += seconds * seconds;
    for (let id = 0; id < 2; id++) {
      const total = r.stats[id];
      for (const key in total) total[key] += stats[id][key];
    }
  }
  return details ? results : [wins, losses];
}

if (parentPort) parentPort.on('message', job => parentPort.postMessage(batch(job)));

// Each batch reports from seat zero's perspective. In the second order the
// Knight is in seat one, so its wins there are seat zero's losses.
function cell([first, second]) {
  const wins = first.wins + second.losses;
  const losses = first.losses + second.wins;
  const draws = first.draws + second.draws;
  const fights = wins + losses + draws;
  const ringouts = first.ringout[0] + first.ringout[1] + second.ringout[0] + second.ringout[1];
  return {
    wins, losses, draws, fights, ringouts, share: (wins + draws / 2) / fights,
    water: ringouts / fights, seconds: (first.seconds + second.seconds) / fights,
  };
}

export async function grid({ run, level, config, seed, fights, knight, barbarian, pairedSeats = false }) {
  const jobs = knight.flatMap(k => barbarian.map(b => ({
    classes: ['knight', 'barbarian'], policies: [k, b], level, config, seed, count: fights,
    details: true, pairedSeats,
  })));
  const results = await run(jobs);
  return knight.map((_, i) => barbarian.map((_, j) => cell(results[i * barbarian.length + j])));
}

function add(a, b) {
  for (const key in b) {
    if (typeof b[key] === 'number') a[key] += b[key];
    else add(a[key], b[key]);
  }
  return a;
}

// Fixed chunk boundaries and summation order, independent of worker count.
export function pool(n) {
  const workers = Array.from({ length: n }, () => new Worker(new URL(import.meta.url)));
  async function run(jobs) {
    const chunks = [];
    const groups = jobs.map(job => {
      const parts = [];
      for (let offset = 0; offset < job.count; offset += 128) {
        parts.push(chunks.length);
        chunks.push({ ...job, offset, count: Math.min(128, job.count - offset) });
      }
      return parts;
    });
    let index = 0;
    const answers = [];
    await Promise.all(workers.map(worker => new Promise((resolve, reject) => {
      let current;
      function send() {
        current = index++;
        if (current < chunks.length) worker.postMessage(chunks[current]);
        else {
          worker.off('error', reject);
          worker.off('message', receive);
          resolve();
        }
      }
      function receive(result) {
        answers[current] = result;
        send();
      }
      worker.on('error', reject);
      worker.on('message', receive);
      send();
    })));
    return groups.map(parts => parts.map(i => answers[i]).reduce(add));
  }
  return { run, close: () => Promise.all(workers.map(worker => worker.terminate())) };
}
