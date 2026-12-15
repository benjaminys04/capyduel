import { CONFIG } from '../../src/config.js';
import { createDuel, step, neutralInput, ticks } from '../../src/core/sim.js';
import { magnitude } from '../../src/core/math.js';
import { baseline, mix, observe, player, skills } from './player.js';

export function timeResult([a, b]) {
  if (a.health === b.health) return { winnerId: null, reason: 'draw' };
  return { winnerId: a.health > b.health ? 0 : 1, reason: 'time' };
}

export function counters() {
  return { swings: 0, hits: 0, damage: 0, powered: 0, poweredFights: 0, rolls: 0,
    through: 0, side: 0, away: 0, close: 0, interrupted: 0, shore: 0, hp: 0 };
}

function record(events, stats, rolling, bots, fighters, config, log) {
  for (const e of events) {
    if (e.type === 'result' || e.type === 'fight') continue;
    const f = fighters[e.id ?? e.attackerId];
    const a = stats[f.id];
    const line = log && (message => log(`tick ${e.tick}  ${f.id} ${f.classId} ${message}`));
    if (e.type === 'swing') {
      a.swings++;
      line?.(`swings at ${e.angle.toFixed(2)} rad`);
    } else if (e.type === 'roll') {
      a.rolls++;
      a[bots[e.id].purpose]++;
      rolling[e.id] = true;
      line?.(`rolls ${bots[e.id].purpose} at ${e.angle.toFixed(2)} rad`);
    } else if (e.type === 'hit') {
      a.hits++;
      a.damage += e.damage;
      const kit = config.kits[f.classId];
      const powered = kit.combo && e.streak === 0;
      if (powered) {
        a.powered++;
        a.poweredFights = 1;
      }
      if (rolling[e.targetId]) stats[e.targetId].interrupted++;
      line?.(`hits ${e.targetId} for ${e.damage} (×${e.power}, ${e.targetHealth} HP left), knockback ${kit.knockback.distance * (powered ? kit.combo.knockbackFactor : 1)} wu at ${e.angle.toFixed(2)} rad`);
    } else if (e.type === 'defeat') line?.(f.inWater ? 'falls into water' : 'knocked out');
  }
}

export function fight({
  config = CONFIG, classes = ['knight', 'barbarian'], policies = [baseline, baseline],
  level = 'average', levels = [level, level], seed = 1, swap = false,
  details = true, log, frames,
} = {}) {
  const state = createDuel({ fighters: classes.map(classId => ({ classId })) }, config);
  const { fighters, countdownLeft } = state;
  const limit = ticks(config.duel.timeLimit, config);
  const inputs = [neutralInput(), neutralInput()];
  const stats = details && [counters(), counters()];
  const rolling = [false, false];
  const bots = fighters.map((f, i) => player(f, classes[1-i], policies[i], skills[levels[i]],
    config, mix(seed ^ ((i ^ swap) ? 0x9e3779b9 : 0))));
  const delays = levels.map(l => Array.from({ length: skills[l].reaction }, () => ({})));
  const initial = fighters.map(f => observe(f));
  const near = config.arena.grassRadius - 2 * config.fighter.radius;
  while (state.countdownLeft > 1) step(state, inputs, config);
  let tick = 0;
  while (!state.result && state.tick < countdownLeft + limit) {
    for (let i = 0; i < 2; i++) {
      const f = fighters[i], history = delays[i];
      const view = history[tick % history.length];
      inputs[i] = bots[i].input(tick, limit, tick < history.length ? initial[1-i] : view);
      observe(fighters[1-i], view);
      if (details) {
        rolling[i] = f.roll.active && f.roll.elapsed + 1 < f.rollTicks;
        if (magnitude(f.x, f.y) >= near) stats[i].shore++;
      }
    }
    frames?.(inputs, tick);
    const events = step(state, inputs, config);
    if (details && events.length) record(events, stats, rolling, bots, fighters, config, log);
    tick++;
  }
  const { winnerId, reason } = state.result ?? timeResult(fighters);
  if (details && winnerId !== null) stats[winnerId].hp = fighters[winnerId].health;
  const seconds = (state.tick - countdownLeft) / config.tickRate;
  log?.(`${seconds.toFixed(2)} s  ${reason}, winner ${winnerId ?? 'none'}`);
  return { winnerId, reason, seconds, stats };
}
