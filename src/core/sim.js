import { CONFIG } from '../config.js';
import { clamp, distance, magnitude, wrap } from './math.js';

export function ticks(seconds, config = CONFIG) {
  return Math.max(1, Math.round(seconds * config.tickRate));
}

export function computeDamage(baseDamage, armor) {
  return Math.max(0, baseDamage - armor);
}

export function swingLength(windupTicks, config = CONFIG) {
  const { windup, active, cooldown } = config.swing;
  const activeTicks = ticks(active, config);
  const recovery = Math.max(0, ticks(cooldown, config) - ticks(windup, config) - activeTicks);
  return windupTicks + activeTicks + recovery;
}

export function neutralInput() {
  return { moveX: 0, moveY: 0, aim: null, attack: false };
}

export function arcHit(attacker, target, config = CONFIG) {
  const d = distance(attacker, target);
  if (d > config.swing.reach + target.radius) return false;
  if (d <= target.radius) return true;

  const angle = Math.atan2(target.y - attacker.y, target.x - attacker.x);
  const halfArc = (config.swing.arcDegrees / 2) * (Math.PI / 180);
  return Math.abs(wrap(angle - attacker.swing.angle)) <= halfArc + Math.asin(clamp(target.radius / d));
}

function createFighter(id, player, spawn, config) {
  const { classId, name } = player ?? {};
  if (typeof classId !== 'string' || !Object.prototype.hasOwnProperty.call(config.classes, classId)) {
    throw new RangeError('Unknown fighter class');
  }
  const stats = config.classes[classId];
  const { radius, moveSpeed, swingMoveFactor } = config.fighter;
  const windupTicks = ticks(config.swing.windup, config);
  return {
    id, classId, name: typeof name === 'string' ? name : stats.name,
    x: spawn.x, y: spawn.y, vx: 0, vy: 0, moving: false, aim: wrap(spawn.aim),
    health: stats.maxHealth, maxHealth: stats.maxHealth,
    baseDamage: stats.baseDamage, armor: stats.armor,
    radius, moveSpeed, swingMoveFactor, speedFactor: 1,
    windupTicks, swingTicks: swingLength(windupTicks, config),
    isBot: false, alive: true,
    swing: { phase: 'ready', elapsed: 0, angle: 0, hitIds: [], count: 0 },
    attackHeld: false, bufferLeft: 0, knockback: null,
    flashLeft: 0, hitReactLeft: 0, lastHitAngle: 0, defeatedAtTick: null,
  };
}

function checkedArmor(armor, config) {
  const options = config.training.dummy.armorOptions;
  if (typeof armor !== 'number' || !options.includes(armor)) throw new RangeError('Invalid dummy armor');
  return armor || 0;
}

export function createTraining({ classId, dummyArmor, name }, config = CONFIG) {
  const { playerSpawn, dummy } = config.training;
  const { x, y, radius, maxHealth } = dummy;
  const armor = dummyArmor ?? dummy.defaultArmor;
  const player = { classId, name: typeof name === 'string' ? name : 'You' };
  return {
    mode: 'training', tick: 0,
    fighters: [createFighter(0, player, playerSpawn, config)],
    dummy: {
      id: 'dummy', x, y, radius, health: maxHealth, maxHealth,
      armor: checkedArmor(armor, config),
      broken: false, resetLeft: 0, breakCount: 0, flashLeft: 0,
      lastHitTick: null, lastHitAngle: 0, lastResetTick: null,
    },
    stats: { lastHit: null, totalDamage: 0, hitCount: 0 },
    countdownLeft: 0, result: null,
  };
}

export function createDuel(options, config = CONFIG) {
  const { fighters, countdown } = options ?? {};
  if (!Array.isArray(fighters) || fighters.length !== 2) throw new RangeError('Expected two fighters');
  const seconds = countdown ?? config.duel.countdown;
  if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Invalid countdown');
  return {
    mode: 'duel', tick: 0,
    fighters: [0, 1].map(id => createFighter(id, fighters[id], config.duel.spawns[id], config)),
    dummy: null, stats: null,
    countdownLeft: seconds === 0 ? 0 : ticks(seconds, config),
    result: null,
  };
}

export function setDummyArmor(state, armor, config = CONFIG) {
  state.dummy.armor = checkedArmor(armor, config);
}

function sanitize(frame, previousAim) {
  let { moveX, moveY, aim, attack } = frame ?? {};
  if (!Number.isFinite(moveX)) moveX = 0;
  if (!Number.isFinite(moveY)) moveY = 0;
  // Scale before squaring so even the largest finite inputs retain their direction.
  const scale = Math.max(Math.abs(moveX), Math.abs(moveY));
  if (scale > 1) {
    moveX /= scale;
    moveY /= scale;
  }
  const length = magnitude(moveX, moveY);
  if (length > 1) {
    moveX /= length;
    moveY /= length;
  }
  return {
    moveX, moveY,
    aim: Number.isFinite(aim) ? wrap(aim) : previousAim,
    attack: attack === true || attack === 1,
  };
}

function updateTimers({ fighters, dummy, tick }, events) {
  for (const fighter of fighters) {
    fighter.flashLeft = Math.max(0, fighter.flashLeft - 1);
    fighter.hitReactLeft = Math.max(0, fighter.hitReactLeft - 1);
    fighter.bufferLeft = Math.max(0, fighter.bufferLeft - 1);
  }
  if (!dummy) return;
  dummy.flashLeft = Math.max(0, dummy.flashLeft - 1);
  if (!dummy.broken) return;
  dummy.resetLeft -= 1;
  if (dummy.resetLeft === 0) {
    dummy.health = dummy.maxHealth;
    dummy.broken = false;
    dummy.lastResetTick = tick;
    events.push({ type: 'dummyReset', tick });
  }
}

function resetSwing(swing) {
  swing.phase = 'ready';
  swing.elapsed = 0;
  swing.hitIds = [];
}

function advanceSwing(fighter, config) {
  const { swing, windupTicks, swingTicks } = fighter;
  if (swing.phase === 'ready') return;
  swing.elapsed += 1;
  if (swing.elapsed >= swingTicks) resetSwing(swing);
  else if (swing.elapsed < windupTicks) swing.phase = 'windup';
  else if (swing.elapsed < windupTicks + ticks(config.swing.active, config)) swing.phase = 'active';
  else swing.phase = 'recover';
}

function aimLocked(swing) {
  return swing.phase === 'windup' || swing.phase === 'active';
}

function updateFighter(fighter, input, state, events, config) {
  if (input.attack && !fighter.attackHeld) {
    fighter.bufferLeft = ticks(config.swing.inputBuffer, config);
  }
  fighter.attackHeld = input.attack;

  advanceSwing(fighter, config);
  const { swing } = fighter;
  fighter.aim = aimLocked(swing) ? swing.angle : input.aim;
  if (state.result || swing.phase !== 'ready') return;
  if (!input.attack && fighter.bufferLeft === 0) return;

  swing.phase = 'windup';
  swing.elapsed = 0;
  swing.angle = fighter.aim;
  swing.hitIds = [];
  swing.count += 1;
  fighter.bufferLeft = 0;
  events.push({ type: 'swing', tick: state.tick, id: fighter.id, angle: swing.angle });
}

function move(fighter, { moveX, moveY }, tickRate) {
  const factor = aimLocked(fighter.swing) ? fighter.swingMoveFactor : 1;
  const speed = fighter.moveSpeed * fighter.speedFactor * factor;
  fighter.moving = moveX !== 0 || moveY !== 0;
  fighter.x += moveX * speed / tickRate;
  fighter.y += moveY * speed / tickRate;

  const push = fighter.knockback;
  if (!push) return;
  const { k, total, distance } = push;
  const offset = distance * 2 * (total - k) / (total * (total + 1));
  fighter.x += push.dirX * offset;
  fighter.y += push.dirY * offset;
  push.k += 1;
  if (push.k === total) fighter.knockback = null;
}

function separate(a, b, fixedB) {
  const d = distance(a, b);
  const overlap = a.radius + b.radius - d;
  if (overlap <= 0) return;

  // At coincident centres the first fighter always goes left.
  const shift = fixedB ? overlap : overlap / 2;
  const dx = d === 0 ? shift : (b.x - a.x) / d * shift;
  const dy = d === 0 ? 0 : (b.y - a.y) / d * shift;
  a.x -= dx;
  a.y -= dy;
  if (!fixedB) {
    b.x += dx;
    b.y += dy;
  }
}

function resolveBodies(living, dummy, grassRadius) {
  // Section 2.5 fixes the number and order of constraint passes.
  for (let pass = 0; pass < 4; pass++) {
    if (dummy) {
      for (const fighter of living) separate(fighter, dummy, true);
    }
    if (living.length === 2) separate(living[0], living[1], false);
    for (const fighter of living) {
      const limit = grassRadius - fighter.radius;
      const d = magnitude(fighter.x, fighter.y);
      if (d > limit) {
        fighter.x *= limit / d;
        fighter.y *= limit / d;
      }
    }
  }
}

function collectHits(living, dummy, config) {
  const targets = dummy && !dummy.broken ? [...living, dummy] : living;
  const hits = [];
  for (const attacker of living) {
    const { swing } = attacker;
    if (swing.phase !== 'active') continue;
    for (const target of targets) {
      if (target === attacker || swing.hitIds.includes(target.id)) continue;
      if (arcHit(attacker, target, config)) hits.push({ attacker, target });
    }
  }
  return hits;
}

function applyHit({ attacker, target }, state, events, config) {
  const { tick, stats } = state;
  const { x, y } = target;
  const dx = x - attacker.x;
  const dy = y - attacker.y;
  const d = magnitude(dx, dy);
  const angle = d === 0 ? attacker.swing.angle : wrap(Math.atan2(dy, dx));
  const damage = computeDamage(attacker.baseDamage, target.armor);
  attacker.swing.hitIds.push(target.id);
  target.health = Math.max(0, target.health - damage);
  events.push({
    type: 'hit', tick, attackerId: attacker.id, targetId: target.id,
    damage, targetHealth: target.health, x, y, angle,
  });
  target.flashLeft = ticks(config.hit.flashTime, config);
  target.lastHitAngle = angle;

  if (target === state.dummy) {
    target.lastHitTick = tick;
    stats.lastHit = damage;
    stats.totalDamage += damage;
    stats.hitCount += 1;
  } else {
    // A tiny negative component can underflow to -0 during normalization.
    target.knockback = {
      dirX: d === 0 ? Math.cos(angle) : (dx / d || 0),
      dirY: d === 0 ? Math.sin(angle) : (dy / d || 0),
      k: 0, total: ticks(config.hit.knockbackTime, config),
      distance: config.hit.knockbackDistance,
    };
    target.hitReactLeft = ticks(config.hit.reactTime, config);
  }
}

function defeat(fighter, tick) {
  fighter.alive = false;
  fighter.defeatedAtTick = tick;
  resetSwing(fighter.swing);
  fighter.knockback = null;
  fighter.vx = 0;
  fighter.vy = 0;
  fighter.bufferLeft = 0;
  fighter.attackHeld = false;
  fighter.moving = false;
}

function resolveDefeats(state, events, config) {
  const { tick, fighters, dummy } = state;
  let defeated = false;
  for (const fighter of fighters) {
    if (!fighter.alive || fighter.health > 0) continue;
    defeat(fighter, tick);
    events.push({ type: 'defeat', tick, id: fighter.id });
    defeated = true;
  }
  if (dummy && !dummy.broken && dummy.health === 0) {
    dummy.broken = true;
    dummy.resetLeft = ticks(config.training.dummy.resetDelay, config);
    dummy.breakCount += 1;
    events.push({ type: 'dummyBroken', tick });
  }
  if (state.mode === 'duel' && defeated && !state.result) {
    const winner = fighters.find(fighter => fighter.alive);
    state.result = winner ? { winnerId: winner.id, reason: 'ko' } : { winnerId: null, reason: 'draw' };
    events.push({ type: 'result', tick, ...state.result });
  }
}

function advance(state, inputs, config, predict) {
  const events = [];
  state.tick += 1;
  updateTimers(state, events);

  const living = state.fighters.filter(fighter => fighter.alive);
  if (state.countdownLeft > 0) {
    state.countdownLeft -= 1;
    if (state.countdownLeft > 0) {
      for (const fighter of living) {
        const input = sanitize(inputs?.[fighter.id], fighter.aim);
        fighter.aim = input.aim;
        fighter.attackHeld = input.attack;
      }
      return events;
    }
    events.push({ type: 'fight', tick: state.tick });
  }

  const moves = [];
  for (const fighter of living) {
    const input = sanitize(inputs?.[fighter.id], fighter.aim);
    updateFighter(fighter, input, state, events, config);
    moves.push({ fighter, input, x: fighter.x, y: fighter.y });
  }
  for (const { fighter, input } of moves) move(fighter, input, config.tickRate);
  resolveBodies(living, state.dummy, config.arena.grassRadius);
  for (const { fighter, x, y } of moves) {
    fighter.vx = (fighter.x - x) * config.tickRate;
    fighter.vy = (fighter.y - y) * config.tickRate;
  }

  if (predict) return events;
  if (!state.result) {
    const hits = collectHits(living, state.dummy, config);
    for (const hit of hits) applyHit(hit, state, events, config);
  }
  resolveDefeats(state, events, config);
  return events;
}

export function step(state, inputs, config = CONFIG) {
  return advance(state, inputs, config, false);
}

// One tick of step() without its last two parts: no hit is applied, nobody is defeated, no result is set,
// and nothing is returned. The online client runs it between server snapshots (SPEC 9.3).
export function predictStep(state, inputs, config = CONFIG) {
  advance(state, inputs, config, true);
}
