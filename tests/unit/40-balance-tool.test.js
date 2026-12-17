import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { neutralInput, swingTiming, ticks, timeResult as simTimeResult } from '../../src/core/sim.js';
import { fight, timeResult } from '../../tools/balance/fight.js';
import { baseline, distances, observe, skills } from '../../tools/balance/player.js';
import { settings, options } from '../../tools/balance/options.js';
import { pool } from '../../tools/balance/worker.js';
import { interval, measureReport } from '../../tools/balance/report.js';
import { crowd, styles } from '../../tools/balance/crowd.js';
import { pools, poolRow, solve } from '../../tools/balance/pool.js';

test('the seed reproduces events and statistics, with or without instrumentation', () => {
  function replay(seed) {
    const events = [];
    const result = fight({ seed, log: line => events.push(line) });
    return { result, events };
  }
  const first = replay(913);
  assert.deepEqual(first, replay(913));
  assert.notDeepEqual(first, replay(914));
  assert.deepEqual(fight({ seed: 913, details: false }), { ...first.result, stats: false });
});

test('B1 in small: swap the random streams of identical policies and the seats mirror', () => {
  for (const id of Object.keys(CONFIG.classes)) {
    const wins = [0, 0];
    const swapped = [0, 0];
    const n = 512;
    for (let seed = 0; seed < n; seed++) {
      const a = fight({ classes: [id, id], seed });
      const b = fight({ classes: [id, id], seed, swap: true });
      if (a.winnerId !== null) wins[a.winnerId]++;
      if (b.winnerId !== null) swapped[b.winnerId]++;
    }
    assert.ok(Math.abs(wins[0] - swapped[1]) / n < 0.03);
    assert.ok(Math.abs(wins[1] - swapped[0]) / n < 0.03);
    assert.ok(Math.abs((wins[0] + swapped[0]) / (2*n) - 0.5) < 0.03);
  }
});

test('time is called at the room deadline and the larger remaining share wins', () => {
  assert.equal(timeResult, simTimeResult);
  const bare = health => ({ health, armor: 0, maxHealth: 100, maxArmor: 0 });
  const knight = { ...bare(100), armor: 10, maxArmor: 25 };
  assert.deepEqual(timeResult([knight, bare(100)]), { winnerId: 1, reason: 'time' });
  for (const [a, b, winnerId] of [[1, 2, 1], [2, 1, 0], [1, 1, null]]) {
    assert.deepEqual(timeResult([bare(a), bare(b)]),
      { winnerId, reason: winnerId === null ? 'draw' : 'time' });
  }
  for (const countdown of [0, CONFIG.duel.countdown]) {
    const config = settings(['duel.countdown=' + countdown, 'duel.timeLimit=1']);
    let frames = 0;
    const f = fight({ config, frames(inputs) {
      frames++;
      inputs[0] = neutralInput();
      inputs[1] = neutralInput();
    } });
    assert.equal(f.reason, 'draw');
    assert.equal(f.winnerId, null);
    assert.equal(f.seconds, config.duel.timeLimit);
    assert.equal(frames, ticks(config.duel.timeLimit, config) + Number(countdown > 0));
  }
});

test('balance fights award time to the Barbarian after one fully absorbed hit', () => {
  const config = structuredClone(CONFIG);
  config.duel.spawns[0].x = -40;
  config.duel.spawns[1].x = 40;
  config.duel.timeLimit = 2;
  const result = fight({ config, frames(inputs, tick) {
    inputs[0] = neutralInput();
    inputs[1] = { ...neutralInput(), aim: Math.PI, attack: tick === 0 };
  } });
  assert.equal(result.stats[1].hits, 1);
  assert.equal(result.stats[1].damage, CONFIG.classes.barbarian.baseDamage);
  assert.equal(result.reason, 'time');
  assert.equal(result.winnerId, 1);
});

test('--set doubles Knight cooldown in real duels without mutating the locked config', () => {
  const old = CONFIG.kits.knight.swing.cooldown;
  const args = ['--set', 'duel.countdown=0', '--set', 'duel.timeLimit=' + 12 * old];
  const base = options(args).cells[0].config;
  const slow = options([...args, '--set', 'kits.knight.swing.cooldown=' + old * 2]).cells[0].config;
  function swings(config) {
    // Stand apart and hold attack to isolate the cooldown from damage and movement.
    return fight({ config, frames(inputs) {
      inputs[0] = { ...neutralInput(), attack: true };
      inputs[1] = neutralInput();
    } }).stats[0].swings;
  }
  assert.equal(swings(base), Math.ceil(ticks(base.duel.timeLimit, base) / swingTiming('knight', base).length));
  assert.ok(Math.abs(swings(slow) - swings(base) / 2) <= 1);
  assert.equal(CONFIG.kits.knight.swing.cooldown, old);
  assert.equal(settings(['kits.barbarian.combo=null']).kits.barbarian.combo, null);
  assert.throws(() => settings(['classes.knight.baseDamage=1']), /locked/);
  assert.throws(() => settings(['__proto__.x=1']));
  assert.throws(() => settings(['kits.knight.swing.cooldown=NaN']));
});

test('public snapshots are detached and never include opponent inputs or buffers', () => {
  const f = { x: 1, y: 1, vx: 2, vy: 2, health: 100, maxHealth: 100, armor: 10, maxArmor: 25,
    swing: { phase: 'ready', elapsed: 0 },
    roll: { active: true }, knockback: null, attackHeld: true, bufferLeft: 1, rollBufferLeft: 1, streak: 0 };
  const view = observe(f);
  f.x++;
  f.armor = 0;
  f.roll.active = false;
  assert.equal(view.x, 1);
  assert.equal(view.armor, 10);
  assert.equal(view.rolling, true);
  for (const key of ['attackHeld', 'bufferLeft', 'rollBufferLeft']) assert.ok(!(key in view));
});

test('every skill sends well-formed frames and accounts for each roll', () => {
  for (const level of Object.keys(skills)) {
    for (let seed = 0; seed < 16; seed++) {
      const { stats } = fight({ level, seed, frames(inputs) {
        for (const f of inputs) {
          assert.ok(Number.isFinite(f.moveX) && Number.isFinite(f.moveY));
          assert.ok(f.moveX ** 2 + f.moveY ** 2 <= 1 + 1e-12);
          assert.ok(f.aim === null || (Number.isFinite(f.aim) && f.aim > -Math.PI && f.aim <= Math.PI));
          assert.equal(typeof f.attack, 'boolean');
          assert.equal(typeof f.roll, 'boolean');
        }
      } });
      for (const f of stats) {
        assert.equal(f.rolls, f.away + f.through + f.side + f.close);
        assert.ok(f.interrupted <= f.rolls && f.powered <= f.hits && f.hits <= f.swings);
      }
    }
  }
});

async function withWorkers(count, evaluate) {
  const workers = pool(count);
  try {
    return await evaluate(workers.run);
  } finally {
    await workers.close();
  }
}

test('parallel evaluation preserves seed order, seat counts and totals', async () => {
  const job = { config: CONFIG, classes: ['knight', 'barbarian'], level: 'average',
    policies: [baseline, baseline], seed: 20, count: 258 };
  const jobs = [{ ...job, details: true }, { ...job, details: false }];
  const data = await withWorkers(1, run => run(jobs));
  assert.deepEqual(data, await withWorkers(2, run => run(jobs)));
  const [[a,b], totals] = data;
  assert.equal(a.wins + a.losses + a.draws, job.count / 2);
  assert.equal(b.wins + b.losses + b.draws, job.count / 2);
  assert.deepEqual(totals, [a.wins + b.losses, a.losses + b.wins]);
});

test('Wilson interval and two-axis sweep', () => {
  const { low, high } = interval(50, 100);
  assert.ok(Math.abs(low - 0.40383) < 0.0001 && Math.abs(high - 0.59617) < 0.0001);
  const opts = options(['--research', '--sweep', 'kits.knight.swing.cooldown=0.4,0.6',
    '--sweep', 'kits.barbarian.roll.time=0.3,0.4,0.5']);
  assert.equal(opts.cells.length, 6);
  assert.equal(opts.cells[5].config.kits.barbarian.roll.time, 0.5);
  assert.equal(opts.cells[5].config.kits.knight.swing.cooldown, 0.6);
});

test('--set separates attack reach from enemy threat and scales spacing by the longer reach', () => {
  const config = settings(['kits.knight.swing.reach=82', 'kits.barbarian.swing.reach=96']);
  const { radius } = config.fighter;
  const knight = distances(baseline, config, 'knight', 'barbarian');
  const barbarian = distances(baseline, config, 'barbarian', 'knight');
  assert.equal(knight.reach, 82 + radius);
  assert.equal(knight.threat, 96 + radius);
  assert.equal(barbarian.reach, knight.threat);
  assert.equal(barbarian.threat, knight.reach);
  assert.equal(knight.range, 2 * radius + baseline.range * 96);
  assert.equal(barbarian.range, knight.range);
  assert.ok(knight.swing < barbarian.swing);
});

function checkSolution(matrix, expected) {
  const result = solve(matrix);
  const { x, y, lower, upper, value } = result;
  assert.ok(lower <= expected + 1e-12 && upper >= expected - 1e-12);
  assert.equal(value, (lower + upper) / 2);
  assert.ok(Math.abs(value - expected) < 1e-3);
  for (const mix of [x, y]) {
    assert.ok(mix.every(p => p >= 0 && p <= 1));
    assert.ok(Math.abs(mix.reduce((a, b) => a + b) - 1) < 1e-12);
  }
  const replies = matrix[0].map((_, j) => matrix.reduce((s, row, i) => s + x[i] * row[j], 0));
  assert.equal(lower, Math.min(...replies));
  assert.equal(upper, Math.max(...matrix.map(row => row.reduce((s, a, j) => s + y[j] * a, 0))));
  return result;
}

test('pool saddle point has exact pure strategies and bounds', () => {
  const s = checkSolution([[0.1, 0.2], [0.6, 0.8]], 0.6);
  assert.equal(s.knightIndex, 1);
  assert.equal(s.barbarianIndex, 0);
  assert.deepEqual([s.pureK, s.pureB, s.lower, s.upper], Array(4).fill(0.6));
});

test('pool matching pennies splits both mixes evenly', () => {
  const s = checkSolution([[1, 0], [0, 1]], 0.5);
  for (const p of [...s.x, ...s.y]) assert.ok(Math.abs(p - 0.5) < 1e-3);
});

test('pool mixed 3 × 3 game equalises the three diagonal payoffs', () => {
  const s = checkSolution([[1, 0, 0], [0, 0.5, 0], [0, 0, 0.25]], 1 / 7);
  for (const mix of [s.x, s.y]) {
    mix.forEach((p, i) => assert.ok(Math.abs(p - 2 ** i / 7) < 1e-3));
  }
});

test('crowd styles start with baseline, then sample all its traits from the seed', () => {
  const list = styles(20, 0);
  assert.equal(list.length, 20);
  assert.deepEqual(list, styles(20, 0));
  assert.notDeepEqual(list, styles(20, 1));
  assert.deepEqual(list[0], baseline);
  for (const p of list) {
    assert.deepEqual(Object.keys(p), Object.keys(baseline));
    assert.ok(Object.values(p).every(v => v >= 0 && v < 1));
  }
});

const sample = { levels: ['average'], styles: 3, seed: 93, fights: 2, config: CONFIG };

function fraction(n) {
  assert.ok(Number.isFinite(n) && n >= 0 && n <= 1, String(n));
}

function checkGrid(row, m, n) {
  assert.equal(row.cells.length, m);
  assert.equal(row.fights, m * n * sample.fights);
  fraction(row.water);
  assert.ok(row.seconds > 0 && row.seconds <= CONFIG.duel.timeLimit);
  for (const cells of row.cells) {
    assert.equal(cells.length, n);
    for (const c of cells) {
      assert.equal(c.wins + c.losses + c.draws, sample.fights);
      assert.equal(c.fights, sample.fights);
      fraction(c.share);
      fraction(c.water);
      assert.equal(c.share, (c.wins + c.draws / 2) / c.fights);
      assert.equal(c.water, c.ringouts / c.fights);
    }
  }
}

test('two workers reproduce every pair in the crowd including the diagonal', () => withWorkers(2, async run => {
  const result = await crowd({ ...sample, run });
  assert.deepEqual(result, await crowd({ ...sample, run }));
  const [row] = result.rows;
  checkGrid(row, 3, 3);
  fraction(row.share);
  fraction(row.same);
  assert.equal(row.wins + row.losses + row.draws, row.fights);
  assert.equal(row.share, (row.wins + row.draws / 2) / row.fights);
  assert.equal(row.same, row.cells.reduce((s, cells, i) => s + cells[i].share, 0) / 3);
}));

test('the crowd gives identical classes exactly half of every same-style pair', () => withWorkers(2, async run => {
  const config = structuredClone(CONFIG);
  config.classes.barbarian = { ...config.classes.knight, id: 'barbarian' };
  config.kits.barbarian = config.kits.knight;
  const { rows: [row] } = await crowd({ ...sample, config, fights: 6, run });
  assert.equal(row.same, 0.5);
  row.cells.forEach((cells, i) => assert.equal(cells[i].share, 0.5));
}));

test('crowd counts second-seat wins, half draws and water in both seat orders', async () => {
  const run = async () => [[
    { wins: 1, losses: 1, draws: 1, ringout: [1, 0], seconds: 30 },
    { wins: 0, losses: 2, draws: 1, ringout: [0, 2], seconds: 18 },
  ]];
  const result = await crowd({ ...sample, styles: 1, fights: 6, run });
  const [row] = result.rows;
  assert.deepEqual([row.wins, row.losses, row.draws], [3, 1, 2]);
  assert.equal(row.share, 4 / 6);
  assert.equal(row.same, row.share);
  assert.equal(row.water, 0.5);
  assert.equal(row.seconds, 8);
  const md = measureReport({ mode: 'crowd', seed: sample.seed, fights: 6, ...result,
    sets: ['duel.countdown=0', 'duel.timeLimit=30'] });
  assert.match(md, /^# Crowd .*duel.countdown=0.*duel.timeLimit=30/);
  assert.match(md, /average .*66.67%.*50.00%.*8.00/);
});

test('two workers reproduce a rectangular champion pool and its weighted outcomes', () => withWorkers(2, async run => {
  const { average } = await pools(sample.levels);
  assert.deepEqual(average.runs, []);
  assert.deepEqual(average.knight[0], baseline);
  assert.deepEqual(average.barbarian[0], baseline);
  const opts = { ...sample, run, level: 'average', runs: [],
    knight: average.knight.slice(0, 2), barbarian: average.barbarian.slice(0, 3) };
  const row = await poolRow(opts);
  assert.deepEqual(row, await poolRow(opts));
  checkGrid(row, 2, 3);
  for (const n of [row.value, row.lower, row.upper, row.pureK, row.pureB]) fraction(n);
  assert.ok(row.lower <= row.value && row.value <= row.upper);
  for (const key of ['water', 'seconds']) {
    const mean = row.cells.reduce((s, cells, i) =>
      s + row.x[i] * cells.reduce((t, cell, j) => t + row.y[j] * cell[key], 0), 0);
    assert.ok(Math.abs(mean - row[key]) < 1e-12);
  }
}));

test('measure flags set defaults, allow explicit overrides and leave search defaults alone', () => {
  assert.equal(options([]).fights, 4000);
  assert.equal(options(['--quick']).fights, 2000);
  assert.equal(options(['--crowd']).styles, 20);
  assert.equal(options(['--crowd']).fights, 64);
  assert.equal(options(['--crowd', '--quick']).fights, 32);
  assert.equal(options(['--pool']).fights, 128);
  assert.equal(options(['--pool', '--quick']).fights, 64);
  assert.ok(options(['--pool', '--with-runs'])['with-runs']);
  const opts = options(['--crowd', '--styles', '3', '--level', 'expert', '--seed', '0', '--quick',
    '--workers', '2', '--fights', '8', '--name', 'check', '--set', 'duel.countdown=0', '--set', 'duel.timeLimit=1']);
  assert.equal(opts.styles, 3);
  assert.deepEqual(opts.levels, ['expert']);
  assert.deepEqual([opts.seed, opts.workers, opts.fights, opts.name], [0, 2, 8, 'check']);
  assert.equal(opts.cells[0].config.duel.countdown, 0);
  assert.equal(opts.cells[0].config.duel.timeLimit, 1);
});

test('measure flags reject search and replay options and conflicting modes', () => {
  for (const mode of ['--crowd', '--pool']) {
    for (const args of [['--sweep', 'duel.countdown=0,1'], ['--fight', '0'], ['--policies', 'saved.json'],
      ['--research'], ['--match', 'knight,knight'], ['--save', 'file.json']]) {
      assert.throws(() => options([mode, ...args]), new RegExp(mode + '.*' + args[0]));
    }
  }
  assert.throws(() => options(['--crowd', '--pool']), /--crowd.*--pool/);
  assert.throws(() => options(['--crowd', '--with-runs']), /--with-runs/);
  assert.throws(() => options(['--pool', '--styles', '3']), /--styles/);
  assert.throws(() => options(['--crowd', '--styles', '0']), /integer/);
});
