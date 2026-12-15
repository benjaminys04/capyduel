import { baseline, random } from './player.js';
import { grid } from './worker.js';

export function styles(count, seed) {
  const rng = random(seed);
  const traits = Object.keys(baseline);
  return [baseline, ...Array.from({ length: count - 1 }, () =>
    Object.fromEntries(traits.map(key => [key, rng()])))];
}

export async function crowd({ levels, styles: count, seed, fights, config, run }) {
  const list = styles(count, seed);
  const rows = [];
  for (const level of levels) {
    const cells = await grid({
      knight: list, barbarian: list, level, seed, fights, config, run, pairedSeats: true,
    });
    const all = cells.flat();
    const diagonal = cells.map((row, i) => row[i]);
    const sum = key => all.reduce((total, c) => total + c[key], 0);
    const share = pairs => pairs.reduce((total, c) => total + c.wins + c.draws / 2, 0)
      / (pairs.length * fights);
    rows.push({
      level, fights: sum('fights'), wins: sum('wins'), losses: sum('losses'), draws: sum('draws'),
      share: share(all), same: share(diagonal), water: sum('ringouts') / sum('fights'),
      seconds: sum('seconds') / all.length, cells,
    });
  }
  return { styles: list, rows };
}
