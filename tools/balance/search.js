import { baseline, mix, random } from './player.js';

export const matchups = {
  cross: ['knight', 'barbarian'],
  knight: ['knight', 'knight'],
  barbarian: ['barbarian', 'barbarian'],
};

const size = 12;
const traits = Object.keys(baseline);

function fresh(rng) {
  return Object.fromEntries(traits.map(k => [k, rng()]));
}

function breed(parents, rng, progress) {
  const next = parents.slice(0, size / 2);
  while (next.length < size - 1) {
    const a = parents[Math.floor(rng() ** 2 * next.length / 2)];
    const b = parents[Math.floor(rng() * size / 2)];
    const child = { ...a };
    const target = traits[Math.floor(rng() * traits.length)];
    for (const key of traits) {
      if (rng() < 0.18) child[key] = b[key];
      if (key === target || rng() < 0.2) {
        const delta = (2 * rng() - 1) * (0.5 - 0.38 * progress);
        child[key] = Math.min(1, Math.max(0, child[key] + delta));
      }
    }
    if (!next.some(p => traits.every(k => p[k] === child[k]))) next.push(child);
  }
  next.push(fresh(rng));
  return next;
}

function rank(population, scores) {
  return population.map((policy, i) => ({
    policy, min: Math.min(...scores[i]), mean: scores[i].reduce((a, b) => a + b) / scores[i].length,
  })).sort((a, b) => b.min - a.min || b.mean - a.mean);
}

function generation(group, count, seed) {
  const { classes, level, populations } = group;
  const [left, right = left] = populations;
  const pairs = [];
  for (let i = 0; i < size; i++) {
    for (let j = group.mirror ? i + 1 : 0; j < size; j++) {
      pairs.push({ i, j, classes, level, policies: [left[i], right[j]], seed, count });
    }
  }
  return pairs;
}

function select(group, pairs, rng, progress) {
  const scores = group.populations.map(pop => pop.map(() => []));
  for (const { i, j, result: [wins, losses], count } of pairs) {
    scores[0][i].push(wins / count);
    scores.at(-1)[j].push(losses / count);
  }
  group.populations = group.populations.map((pop, side) => {
    const sorted = rank(pop, scores[side]);
    group.history[side].push(sorted[0]);
    const ranked = sorted.map(p => p.policy);
    return progress === 1 ? ranked : breed(ranked, rng, progress);
  });
}

export async function search({ config, levels, seed, quick, run }) {
  const rounds = quick ? 16 : 32;
  const count = quick ? 384 : 1280;

  const groups = levels.flatMap(level => Object.entries(matchups).map(([name, classes]) => {
    const rng = random(mix(seed ^ (['novice', 'average', 'expert'].indexOf(level) * 3 + Object.keys(matchups).indexOf(name))));
    const mirror = name !== 'cross';
    const populations = classes.slice(0, mirror ? 1 : 2).map(() =>
      [baseline, ...Array.from({ length: size - 1 }, () => fresh(rng))]);
    return { level, name, classes, mirror, populations, rng, history: populations.map(() => []) };
  }));
  for (let r = 0; r < rounds; r++) {
    const jobs = groups.map(group => generation(group, count, mix(seed + r + 1)));
    const flat = jobs.flat();
    const answers = await run(flat.map(job => ({ ...job, config, details: false })));
    flat.forEach((job, i) => job.result = answers[i]);
    groups.forEach((g, i) => select(g, jobs[i], g.rng, (r + 1) / rounds));
    const floors = groups.filter(g => !g.mirror).map(g =>
      g.level + ' ' + g.history.map(h => (100 * h.at(-1).min).toFixed(1)).join('/'));
    console.log(`Round ${r+1}/${rounds} · minimum win % K/B · ${floors.join('  ')} · ${flat.length * count} fights`);
  }
  return { config, seed, rounds, count, groups };
}
