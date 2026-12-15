import { glob, readFile } from 'node:fs/promises';
import { baseline } from './player.js';
import { grid } from './worker.js';

export async function pools(levels, withRuns = false) {
  const file = new URL('./champions.json', import.meta.url);
  const saved = JSON.parse(await readFile(file, 'utf8'));
  const result = Object.fromEntries(levels.map(level => [level, {
    knight: [baseline, ...saved.levels[level].knight],
    barbarian: [baseline, ...saved.levels[level].barbarian],
    runs: [],
  }]));
  if (!withRuns) return result;

  const files = await Array.fromAsync(glob('out/balance/*/policies.json'));
  for (const path of files.sort()) {
    const { groups } = JSON.parse(await readFile(path, 'utf8'));
    for (const { level, name, populations } of groups) {
      if (name !== 'cross' || !Object.hasOwn(result, level)) continue;
      result[level].knight.push(...populations[0].slice(0, 2));
      result[level].barbarian.push(...populations[1].slice(0, 2));
      result[level].runs.push(path);
    }
  }
  return result;
}

function normalize(weights) {
  const total = weights.reduce((s, w) => s + w, 0);
  return weights.map(w => w / total);
}

function payoffs(rows, opponent) {
  return rows.map(row => row.reduce((s, value, i) => s + value * opponent[i], 0));
}

function update(mix, scores, direction) {
  return normalize(mix.map((p, i) => p * Math.exp(direction * scores[i])));
}

// Multiplicative weights with a look ahead. Each side first forecasts one
// step, then updates its original mix against the opponent's forecast.
function mixes(rows, columns) {
  let x = rows.map(() => 1 / rows.length);
  let y = columns.map(() => 1 / columns.length);
  const xs = x.map(() => 0), ys = y.map(() => 0);
  for (let t = 0; t < 4000; t++) {
    const nextX = update(x, payoffs(rows, y), 1);
    const nextY = update(y, payoffs(columns, x), -1);
    x = update(x, payoffs(rows, nextY), 1);
    y = update(y, payoffs(columns, nextX), -1);
    nextX.forEach((p, i) => xs[i] += p);
    nextY.forEach((p, j) => ys[j] += p);
  }
  return { x: normalize(xs), y: normalize(ys) };
}

// All scores are Knight shares. Rows maximise, columns minimise.
export function solve(rows) {
  const columns = rows[0].map((_, j) => rows.map(row => row[j]));
  const floors = rows.map(row => Math.min(...row));
  const ceilings = columns.map(column => Math.max(...column));
  const pureK = Math.max(...floors), pureB = Math.min(...ceilings);
  const knightIndex = floors.indexOf(pureK), barbarianIndex = ceilings.indexOf(pureB);
  const { x, y } = pureK === pureB ? {
    x: rows.map((_, i) => Number(i === knightIndex)),
    y: columns.map((_, j) => Number(j === barbarianIndex)),
  } : mixes(rows, columns);
  const lower = Math.min(...payoffs(columns, x));
  const upper = Math.max(...payoffs(rows, y));
  return { x, y, lower, upper, value: (lower + upper) / 2, pureK, pureB, knightIndex, barbarianIndex };
}

export async function poolRow({ level, knight, barbarian, runs, seed, config, fights, run }) {
  const cells = await grid({ level, knight, barbarian, seed, config, fights, run });
  const solution = solve(cells.map(row => row.map(c => c.share)));
  let water = 0, seconds = 0;
  cells.forEach((row, i) => row.forEach((cell, j) => {
    const weight = solution.x[i] * solution.y[j];
    water += weight * cell.water;
    seconds += weight * cell.seconds;
  }));
  return {
    level, knight, barbarian, runs, fights: knight.length * barbarian.length * fights,
    ...solution, water, seconds, cells,
  };
}

export async function poolMeasure(opts) {
  const scripts = await pools(opts.levels, opts['with-runs']);
  const rows = [];
  for (const level of opts.levels) rows.push(await poolRow({ ...opts, level, ...scripts[level] }));
  return { rows };
}
