import { isDeepStrictEqual } from 'node:util';
import { baseline, distances, mix, skills } from './player.js';
import { fight } from './fight.js';
import { matchups } from './search.js';

const pct = x => (100 * x).toFixed(2) + '%';
const fmt = x => x.toFixed(2);
const pass = b => b ? 'PASS' : 'FAIL';
const inside = (x, lo, hi) => lo <= x && x <= hi;
const sum = xs => xs.reduce((a, b) => a + b, 0);

function groupFor(policies, level, name) {
  const group = policies.groups.find(g => g.level === level && g.name === name);
  if (!group) throw new Error(`No saved ${level} ${name} policies`);
  for (const pop of group.populations) {
    for (const p of pop) {
      if (Object.keys(baseline).some(k => !Number.isFinite(p[k]) || !inside(p[k], 0, 1))) {
        throw new Error('Invalid policy in ' + name);
      }
    }
  }
  return group;
}

function finalists(group) {
  const [a, b = a] = group.populations;
  return [a[0], b[0]];
}

// Even seed starts. Odd seeds reverse both physical seats and their random streams.
function seeds(seed, level, name) {
  const i = Object.keys(skills).indexOf(level) * 3 + Object.keys(matchups).indexOf(name);
  return mix(seed + 1000 + i) & 0x7ffffffe;
}

export function replay(opts, saved) {
  const level = opts.level ?? 'average';
  const classes = (opts.match ?? 'knight,barbarian').split(',');
  if (classes.length !== 2 || !classes.every(c => c === 'knight' || c === 'barbarian')) {
    throw new Error('Use --match class,class');
  }
  const name = classes[0] === classes[1] ? classes[0] : 'cross';
  const reverse = name === 'cross' ? classes[0] === 'barbarian' : !!(opts.fight % 2);
  const policies = saved ? finalists(groupFor(saved, level, name)) : [baseline, baseline];
  if (reverse) policies.reverse();
  console.log(`${classes.join(' vs ')} · ${level} · seed ${opts.fight} · ${saved ? 'saved' : 'starting'} policies`);
  fight({ config: opts.cells[0].config, level, classes, seed: opts.fight,
    policies, swap: reverse, log: console.log });
}

export function interval(count, n) {
  const z = 1.95996398454, p = count / n, adj = z * z / n;
  const mid = (p + adj / 2) / (1 + adj);
  const half = z * Math.sqrt((p * (1 - p) + adj / 4) / n) / (1 + adj);
  return { count, rate: p, low: Math.max(0, mid - half), high: Math.min(1, mid + half) };
}

const ci = a => `${a.count} · ${pct(a.rate)} [${pct(a.low)}, ${pct(a.high)}]`;

function measures(data, fights, wins, config) {
  const { swings, hits, damage, powered, poweredFights, rolls, interrupted, shore, hp } = data;
  return {
    swings: swings / fights, accuracy: swings ? hits / swings : null,
    damage: damage / fights, powered: powered / fights, poweredShare: poweredFights / fights,
    rolls: rolls / fights, interrupted: interrupted / fights,
    shoreSeconds: shore / (config.tickRate * fights), winnerHealth: wins ? hp / wins : null,
    use: Object.fromEntries(['through', 'side', 'away', 'close'].map(k => [k, data[k] / fights])),
  };
}

function combined(data) {
  return data.reduce((a, b) => {
    for (const key of Object.keys(b)) a[key] = (a[key] ?? 0) + b[key];
    return a;
  }, {});
}

function summary(parts, classes, config) {
  const total = key => sum(parts.map(r => r[key]));
  const n = total('wins') + total('losses') + total('draws');
  const seconds = total('seconds') / n;
  const spread = Math.sqrt(Math.max(0, total('squares') / n - seconds ** 2));
  const endings = [0, 1].map(id => ({
    ko: sum(parts.map(r => r.ko[id])), ringout: sum(parts.map(r => r.ringout[id])),
    time: sum(parts.map(r => r.time[id])),
  }));
  return {
    classes, n, seconds, spread, endings, ringout: (endings[0].ringout + endings[1].ringout) / n,
    wins: interval(total('wins'), n), losses: interval(total('losses'), n), draws: interval(total('draws'), n),
    players: classes.map((_, i) => measures(combined(parts.map(r => r.stats[i])), n,
      total(i === 0 ? 'wins' : 'losses'), config)),
  };
}

function reversed(r) {
  return { ...r, wins: r.losses, losses: r.wins, stats: r.stats.toReversed(),
    ko: r.ko.toReversed(), ringout: r.ringout.toReversed(), time: r.time.toReversed() };
}

function summarize(level, results, config) {
  const [[a, b], knight, barbarian] = results;
  const cross = summary([a, reversed(b)], matchups.cross, config);
  const rows = [
    summary([a], matchups.cross, config), summary([b], matchups.cross.toReversed(), config),
    summary(knight, matchups.knight, config), summary(barbarian, matchups.barbarian, config),
  ];
  const [k, bar] = cross.players;
  const checks = {
    B1: rows.slice(2).every(r => [r.wins, r.losses].every(v => inside(v.rate, 0.47, 0.53))),
    B2: inside(cross.wins.rate, 0.45, 0.55),
    length: inside(cross.seconds, 15, 60), water: inside(cross.ringout, 0.20, 0.50),
    power: bar.poweredShare > 0.5, rolls: k.rolls > 0 && bar.rolls > 0,
  };
  checks.B3 = checks.length && checks.water && checks.power && checks.rolls;
  return { level, rows, cross, checks };
}

// Compare the last three champions with the same opponents on fresh samples.
// A mirror champion is also checked against its own copy in this audit.
function auditJobs(group, config, seed, count) {
  const { classes, level, populations, history } = group;
  return populations.map((pop, side) => {
    const opposition = populations[1-side] ?? pop;
    const jobs = [];
    const recent = history[side].slice(-3);
    const indices = recent.map(({ policy }) => {
      const previous = jobs.findIndex(job => isDeepStrictEqual(job.policies[side], policy));
      if (previous !== -1) return previous;
      const start = jobs.length;
      for (const opponent of opposition) {
        const policies = side ? [opponent, policy] : [policy, opponent];
        jobs.push({ classes, level, policies, seed, count, config, details: false });
      }
      return start;
    });
    return { level, name: group.name, side, size: opposition.length, indices, jobs };
  });
}

function auditResult({ level, name, side, size, indices, jobs }) {
  const rates = indices.map(i => jobs.slice(i, i + size).map(job => job.result[side] / job.count));
  const minima = rates.map(r => Math.min(...r));
  return { level, name, side, rates: rates.at(-1), minima,
    delta: minima.at(-1) - minima[0], n: jobs[0].count, seed: jobs[0].seed };
}

export async function report(opts, cell, policies, run, dir) {
  const { config, changes } = cell;
  const { seed, levels, fights } = opts;
  const groups = levels.flatMap(l => Object.keys(matchups).map(name => groupFor(policies, l, name)));
  const jobs = groups.map(g => ({
    level: g.level, classes: g.classes, config, policies: finalists(g), details: true,
    seed: seeds(seed, g.level, g.name), count: g.mirror ? fights : 2 * fights,
  }));
  console.log('Evaluating ' + sum(jobs.map(j => j.count)) + ' holdout fights');
  const results = await run(jobs);
  const tables = levels.map((level, i) => summarize(level, results.slice(3*i, 3*i+3), config));
  // Fixed-policy sweeps are for screening. Keep the headline sample intact and
  // limit the secondary population audit, which otherwise dominates cell time.
  const auditCount = opts.sweep.length && opts.policies ? Math.min(256, fights) : fights;
  const audits = groups.flatMap(g => auditJobs(g, config,
    mix(seed + 2000 + (seeds(0, g.level, g.name) >>> 1)), auditCount));
  const trials = audits.flatMap(a => a.jobs);
  console.log('Checking champions against final populations · ' + trials.length * auditCount + ' fights');
  const answers = await run(trials);
  trials.forEach((job, i) => job.result = answers[i]);
  const row = {
    config, changes, policies, exact: isDeepStrictEqual(config, policies.config),
    source: opts.policies ?? null, seed, fights, tables, audits: audits.map(auditResult),
    seeds: jobs.map(({ level, classes, seed, count }) => ({ level, classes, seed, count })),
    node: process.version, sets: opts.set,
  };
  row.markdown = render(row, dir);
  return row;
}

function describe(p, config, classId, otherClass) {
  const d = distances(p, config, classId, otherClass);
  const trigger = p.swing === 1 ? 'holds attack' : p.swing === 0 ? 'avoids swinging' :
    `swings at a projected ${fmt(d.swing)} wu`;
  return [
    `Stands at ${fmt(d.range)} wu, ${trigger}, leads by ${pct(p.lead)} of delayed movement.`,
    `Presses ${pct(p.press)}, backs off threats ${pct(p.bait)}, punishes recovery ${pct(p.punish)}, disengages after hits ${pct(p.disengage)}.`,
    `Guards within ${fmt(d.guard)} wu of shore, turns inward at ${pct(p.turn)} strength, presses a pinned target ${pct(p.push)}.`,
    `Rolls through from that shore zone ${pct(p.through)}, sideways ${pct(p.side)}, away ${pct(p.away)}, to close ${pct(p.close)}. Saves a low-risk roll ${pct(p.reserve)}.`,
    `Presses on own charge ${pct(p.commit)}, backs off enemy charge ${pct(p.respect)}. Health and late-clock pressure weights ${fmt(p.health)} and ${fmt(p.clock)}.`,
  ].join(' ');
}

const short = id => id === 'knight' ? 'K' : 'B';
const label = r => r.classes.map(short).join('–');
const end = data => [data.ko, data.ringout, data.time].join('/');
const maybe = (v, format) => v == null ? '—' : format(v);

function table(t, row) {
  const { level, rows, cross: c, checks: a } = t;
  const [k, b] = c.players;
  const out = [
    '## ' + level,
    '',
    `**B1 ${pass(a.B1)}** · target 47–53% for both seats in both mirrors.`,
    '',
    `**B2 ${pass(a.B2)}** · Knight wins ${c.wins.count}/${c.n} across both seats, ${pct(c.wins.rate)} [${pct(c.wins.low)}, ${pct(c.wins.high)}]. Target 45–55%.`,
    '',
    `**B3 ${pass(a.B3)}** · mean ${fmt(c.seconds)} s (15–60 ${pass(a.length)}) · ring-outs ${pct(c.ringout)} (20–50% ${pass(a.water)}) · Barbarian power in ${pct(b.poweredShare)} (>50% ${pass(a.power)}) · rolls K/B ${fmt(k.rolls)}/${fmt(b.rolls)} (both >0 ${pass(a.rolls)}).`,
    '',
    '| Seats 0–1 | Wins 0 | Wins 1 | Draws | KO/water/time 0 | KO/water/time 1 | Seconds ± SD |',
    '|---|---|---|---|---|---|---|',
  ];
  for (const r of rows) {
    out.push(`| ${label(r)} | ${ci(r.wins)} | ${ci(r.losses)} | ${ci(r.draws)} | ${end(r.endings[0])} | ${end(r.endings[1])} | ${fmt(r.seconds)} ± ${fmt(r.spread)} |`);
  }
  out.push('', '| Seats | Seat | Swings | Hit % | Damage | Power hits | ≥1 power | Rolls | Through / side / away / close | Hit rolling | Shore s | Winner HP |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of [...rows, c]) {
    r.players.forEach((m, i) => out.push(
      `| ${r === c ? 'Pooled' : label(r)} | ${r === c ? '' : i + ' '}${short(r.classes[i])} | ${fmt(m.swings)} | ${maybe(m.accuracy, pct)} | ${fmt(m.damage)} | ${fmt(m.powered)} | ${pct(m.poweredShare)} | ${fmt(m.rolls)} | ${Object.values(m.use).map(fmt).join(' / ')} | ${fmt(m.interrupted)} | ${fmt(m.shoreSeconds)} | ${maybe(m.winnerHealth, fmt)} |`));
  }
  out.push('', '### Final opponents in rank order', '',
    '| Script | Win rates against each opponent (%) | Minimum | Last three minima | Change (pp) |',
    '|---|---|---|---|---|');
  const audits = row.audits.filter(r => r.level === level);
  const descriptions = [];
  for (const r of audits) {
    const g = groupFor(row.policies, level, r.name);
    const name = g.classes[r.side] + (g.mirror ? ' mirror' : ' cross');
    out.push(`| ${name} | ${r.rates.map(x => fmt(100*x)).join(', ')} | ${pct(r.minima.at(-1))} | ${r.minima.map(pct).join(' → ')} | ${fmt(100*r.delta)} |`);
    descriptions.push(`**${name}** ${describe(g.populations[r.side][0], row.config, g.classes[r.side], g.classes[1 - r.side])}`);
  }
  out.push('', '### Selected policies', '', descriptions.join('\n\n'));
  return out.join('\n');
}

function render(row, dir) {
  const { policies, config, sets, changes } = row;
  const names = [...sets, ...changes];
  const all = row.tables.length === Object.keys(skills).length;
  const headline = ['B1', 'B2', 'B3'].map(k =>
    k + ' ' + pass(row.tables.every(t => t.checks[k]))).join(' · ');
  const group = row.seeds[0];
  const example = ['node tools/balance.mjs', '--policies ' + dir + '/policies.json',
    ...names.map(n => '--set ' + n), '--level ' + group.level, '--fight ' + group.seed];
  return [
    '# Capy Duel balance',
    `**${headline}** across ${all ? 'all three levels' : 'the requested level only'}.`,
    `Island radius ${config.arena.grassRadius} wu · water width ${config.arena.waterWidth} wu. ` +
      Object.entries(config.kits).map(([id, kit]) =>
        `${config.classes[id].name} moves at ${pct(kit.swing.moveFactor)} speed during windup and active swings and waits ${kit.roll.cooldown} s after a roll.`
      ).join(' '),
    `Node ${row.node} · evaluation seed ${row.seed} · ${row.fights} fights per ordered matchup · ${row.source ? 'reused ' + row.source : 'new search'} · policies trained on this exact config **${row.exact ? 'yes' : 'no'}**. Overrides ${names.join(', ') || 'none'}.`,
    `Both sides use the same decision rules. Opponent observations lag by the reaction delay, with velocity extrapolation capped at walking speed. New decisions last one to two thirds of the delay. Range and aim errors are Gaussian. A lapse freezes, walks on or swings blindly.

` +
      ['| Skill | Delay (ticks) | Range σ (wu) | Aim σ (rad) | Lapse |', '|---|---|---|---|---|',
        ...Object.entries(skills).map(([name, s]) => `| ${name} | ${s.reaction} | ${s.distance} | ${s.aim} | ${pct(s.lapse)} |`)].join('\n'),
    `Search seed ${policies.seed}, ${policies.rounds} generations, ${policies.count} fights per pair. Separate populations of 12 per class and matchup. Rank by worst raw win rate, breaking ties by mean. Keep six, breed five and inject one random challenger. Mirrors play all distinct pairs. The audit replays the last three champions against the same final field, including mirror self-play, with ${row.audits[0].n} new fights per pair. Change is last minus third-last. The minimum measures robustness to this field only.`,
    `K = Knight, B = Barbarian. Independent fight seeds, alternating seats. W/L/D show counts, rates and marginal 95% Wilson intervals. Draws earn neither seat a win. B2 and B3 pool both cross orders. Intervals describe fight sampling for fixed policies, excluding search uncertainty.`,
    `Seconds exclude countdown. Rates per fight except hit share, power prevalence and remaining HP conditional on winning. Damage includes overkill. Roll uses count intent at start, even if interrupted. Shore time counts tick starts within ${2 * config.fighter.radius} wu of the edge. Policy percentages are conditional on opportunity and earlier decisions, including roll priority. Inapplicable combo traits are inert.`,
    ...row.tables.map(t => table(t, row)),
    '## Replay',
    'Use the matching skill and seats. The cross block alternates K–B then B–K. Mirror blocks alternate the random streams. Seed ranges below are inclusive.',
    row.seeds.map(g => `- ${g.level} ${label(g)} · ${g.seed}–${g.seed+g.count-1}`).join('\n'),
    '```sh\n' + example.join(' ') + '\n```',
    'For B–K use --match barbarian,knight. For mirrors use --match knight,knight or --match barbarian,barbarian. Full vectors, history, configuration and unrounded results are in report.json.',
    '',
  ].join('\n\n');
}

export function sweep(opts, rows) {
  const header = ['Overrides', 'Exact config', ...opts.levels.map(l => l + ' K wins'), 'Water', 'Mean s'];
  return [
    '# Capy Duel sweep',
    '',
    (opts.research ? 'New search per cell' : 'Reused policies from ' + opts.policies) +
      ` · ${opts.fights} fights per seat order per level · seed ${opts.seed}. Water and duration pool cross fights across the selected levels.`,
    '',
    '| ' + header.join(' | ') + ' |',
    '|' + header.map(() => '---|').join(''),
    ...rows.map(row => {
      const data = row.tables.map(t => t.cross);
      const avg = key => sum(data.map(c => c[key])) / data.length;
      return '| ' + [row.changes.join(', '), row.exact ? 'yes' : 'no', ...data.map(c => pct(c.wins.rate)),
        pct(avg('ringout')), fmt(avg('seconds'))].join(' | ') + ' |';
    }), '',
  ].join('\n');
}

export function measureReport({ mode, sets, seed, fights, styles, withRuns, rows }) {
  const crowd = mode === 'crowd';
  const field = crowd ? styles.length + ' styles' : 'baseline #0 + champions' + (withRuns ? ' + local runs' : '');
  const title = [crowd ? 'Crowd' : 'Pool', field, 'seed ' + seed, fights + ' fights per pair', ...sets];
  const header = crowd
    ? ['Skill', 'Knight share', 'Same style', 'Water', 'Mean s', 'Fights']
    : ['Skill', 'Pool K × B', 'Knight value', 'Lower', 'Upper', 'Pure K (max-min)', 'Pure B (min-max)',
      'Mix water', 'Mix mean s', 'Fights'];
  const table = rows.map(r => {
    const scores = crowd ? [pct(r.share), pct(r.same)] : [
      r.knight.length + ' × ' + r.barbarian.length, pct(r.value), pct(r.lower), pct(r.upper),
      '#' + r.knightIndex + ' · ' + pct(r.pureK), '#' + r.barbarianIndex + ' · ' + pct(r.pureB),
    ];
    return [r.level, ...scores, pct(r.water), fmt(r.seconds), r.fights];
  });
  return [
    '# ' + title.join(' · '), '',
    ...[header, header.map(() => '---'), ...table].map(cols => '| ' + cols.join(' | ') + ' |'),
    '',
    crowd
      ? 'The crowd averages the Knight’s share across all pairs of scripted play styles, counting draws as half wins.'
      : 'The pool estimates the Knight’s share when scripted players choose their best mix of strategies, counting draws as half wins.',
    'These simulations have no network delay and do not measure human play.',
    '',
  ].join('\n');
}
