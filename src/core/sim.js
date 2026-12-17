import { CONFIG } from '../config.js';
import { EPSILON, clamp, distance, magnitude, wrap } from './math.js';

export function ticks(seconds, config = CONFIG) {
  return Math.max(1, Math.round(seconds * config.tickRate));
}

// The damage of a hit (SPEC 2.4). Armor does not make it smaller: armor is what the damage lands on first.
export function computeDamage(baseDamage, power = 1) {
  return Math.max(0, baseDamage * power);
}

// How a hit lands on a target with `armor` points left: the armor takes what it can, the rest goes through to health.
export function splitDamage(armor, damage) {
  const absorbed = Math.min(Math.max(0, armor), damage);
  return { absorbed, through: damage - absorbed };
}

// A fight that ran out of time (SPEC 9.3): the fighter with the larger share of its health and armor left wins.
// Compared by cross-multiplying, so that equal shares are exactly equal.
export function timeResult([a, b]) {
  const lead = (a.health + a.armor) * (b.maxHealth + b.maxArmor) - (b.health + b.armor) * (a.maxHealth + a.maxArmor);
  if (lead === 0) return { winnerId: null, reason: 'draw' };
  return { winnerId: lead > 0 ? 0 : 1, reason: 'time' };
}

export function swingTiming(classId, config = CONFIG) {
  const swing = config.kits[classId].swing;
  const windup = ticks(swing.windup, config);
  const active = ticks(swing.active, config);
  return { windup, active, length: Math.max(windup + active, ticks(swing.cooldown, config)) };
}

export function neutralInput() {
  return { moveX: 0, moveY: 0, aim: null, attack: false, roll: false };
}

function checkedSwing(classId, config) {
  const swing = config.kits?.[classId]?.swing;
  if (!Number.isFinite(swing?.reach) || !Number.isFinite(swing.arcDegrees)) {
    throw new RangeError('Invalid swing reach or arc');
  }
  return swing;
}

export function arcHit(attacker, target, config = CONFIG) {
  const { reach, arcDegrees } = checkedSwing(attacker.classId, config);
  const d = distance(attacker, target);
  if (d > reach + target.radius) return false;
  if (d <= target.radius) return true;

  const angle = Math.atan2(target.y - attacker.y, target.x - attacker.x);
  const halfArc = (arcDegrees / 2) * (Math.PI / 180);
  return Math.abs(wrap(angle - attacker.swing.angle)) <= halfArc + Math.asin(clamp(target.radius / d));
}

function createFighter(id, player, spawn, config) {
  const { classId, name } = player ?? {};
  if (typeof classId !== 'string' || !Object.prototype.hasOwnProperty.call(config.classes, classId)) {
    throw new RangeError('Unknown fighter class');
  }
  const { moveFactor: swingMoveFactor } = checkedSwing(classId, config);
  if (!Number.isFinite(swingMoveFactor) || swingMoveFactor < 0 || swingMoveFactor > 1) {
    throw new RangeError('Invalid swing moveFactor');
  }
  const stats = config.classes[classId];
  const { radius, moveSpeed } = config.fighter;
  const timing = swingTiming(classId, config);
  const rollTicks = ticks(config.kits[classId].roll.time, config);
  if (!Number.isSafeInteger(timing.length) || !Number.isSafeInteger(rollTicks)) {
    throw new RangeError('Invalid fighter tick count');
  }
  return {
    id, classId, name: typeof name === 'string' ? name : stats.name,
    x: spawn.x || 0, y: spawn.y || 0, vx: 0, vy: 0, moving: false, aim: wrap(spawn.aim),
    health: stats.maxHealth, maxHealth: stats.maxHealth,
    baseDamage: stats.baseDamage, armor: stats.armor, maxArmor: stats.armor,
    radius, moveSpeed, swingMoveFactor, speedFactor: 1,
    windupTicks: timing.windup, activeTicks: timing.active, swingTicks: timing.length,
    rollTicks,
    isBot: false, alive: true,
    swing: { phase: 'ready', elapsed: 0, angle: 0, hitIds: [], count: 0 },
    attackHeld: false, bufferLeft: 0,
    roll: { active: false, elapsed: 0, angle: 0, count: 0 },
    rollHeld: false, rollBufferLeft: 0, rollCooldownLeft: 0,
    streak: 0, knockback: null, inWater: false,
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
  const player = { classId, name: typeof name === 'string' ? name : 'You' };
  const fighters = [createFighter(0, player, playerSpawn, config)];
  const armor = checkedArmor(dummyArmor ?? dummy.defaultArmor, config);
  return {
    mode: 'training', tick: 0,
    fighters,
    dummy: {
      id: 'dummy', x: x || 0, y: y || 0, radius, health: maxHealth, maxHealth,
      armor, maxArmor: armor,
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
  const countdownLeft = seconds === 0 ? 0 : ticks(seconds, config);
  if (!Number.isSafeInteger(countdownLeft)) throw new RangeError('Invalid countdown tick count');
  return {
    mode: 'duel', tick: 0,
    fighters: [0, 1].map(id => createFighter(id, fighters[id], config.duel.spawns[id], config)),
    dummy: null, stats: null,
    countdownLeft,
    result: null,
  };
}

// Gives the dummy that much armor, whole: the choice is also what a reset brings back.
export function setDummyArmor(state, armor, config = CONFIG) {
  state.dummy.armor = state.dummy.maxArmor = checkedArmor(armor, config);
}

function sanitize(frame, previousAim) {
  let { moveX, moveY, aim, attack, roll } = frame ?? {};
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
    roll: roll === true || roll === 1,
  };
}

function updateTimers({ fighters, dummy, tick }, events) {
  for (const fighter of fighters) {
    fighter.flashLeft = Math.max(0, fighter.flashLeft - 1);
    fighter.hitReactLeft = Math.max(0, fighter.hitReactLeft - 1);
    fighter.bufferLeft = Math.max(0, fighter.bufferLeft - 1);
    fighter.rollBufferLeft = Math.max(0, fighter.rollBufferLeft - 1);
    fighter.rollCooldownLeft = Math.max(0, fighter.rollCooldownLeft - 1);
  }
  if (!dummy) return;
  dummy.flashLeft = Math.max(0, dummy.flashLeft - 1);
  if (!dummy.broken) return;
  dummy.resetLeft -= 1;
  if (dummy.resetLeft === 0) {
    dummy.health = dummy.maxHealth;
    dummy.armor = dummy.maxArmor;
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

function advanceSwing(fighter) {
  const { swing, windupTicks, activeTicks, swingTicks } = fighter;
  if (swing.phase === 'ready') return;
  swing.elapsed += 1;
  // Check before resetting the swing, even when there is no recovery phase.
  if (swing.elapsed === windupTicks + activeTicks && !swing.hitIds.length) fighter.streak = 0;
  if (swing.elapsed >= swingTicks) resetSwing(swing);
  else if (swing.elapsed < windupTicks) swing.phase = 'windup';
  else if (swing.elapsed < windupTicks + activeTicks) swing.phase = 'active';
  else swing.phase = 'recover';
}

function aimLocked(swing) {
  return swing.phase === 'windup' || swing.phase === 'active';
}

function endRoll(fighter, config) {
  fighter.roll.active = false;
  fighter.roll.elapsed = 0;
  fighter.rollCooldownLeft = ticks(config.kits[fighter.classId].roll.cooldown, config);
}

function updateFighter(fighter, input, state, events, config) {
  if (input.attack && !fighter.attackHeld) {
    fighter.bufferLeft = ticks(config.swing.inputBuffer, config);
  }
  if (input.roll && !fighter.rollHeld) {
    fighter.rollBufferLeft = ticks(config.roll.inputBuffer, config);
  }
  fighter.attackHeld = input.attack;
  fighter.rollHeld = input.roll;

  advanceSwing(fighter);
  const { swing, roll } = fighter;
  if (roll.active) {
    roll.elapsed += 1;
    if (roll.elapsed >= fighter.rollTicks) endRoll(fighter, config);
  }
  fighter.aim = roll.active ? roll.angle : aimLocked(swing) ? swing.angle : input.aim;
  if (state.result || roll.active || aimLocked(swing)) return;
  if (fighter.rollBufferLeft > 0 && !fighter.rollCooldownLeft && !fighter.knockback) {
    roll.active = true;
    roll.elapsed = 0;
    roll.angle = fighter.aim;
    roll.count += 1;
    fighter.rollBufferLeft = 0;
    events.push({ type: 'roll', tick: state.tick, id: fighter.id, angle: roll.angle });
    return;
  }
  if (swing.phase !== 'ready') return;
  if (!input.attack && fighter.bufferLeft === 0) return;

  swing.phase = 'windup';
  swing.elapsed = 0;
  swing.angle = fighter.aim;
  swing.hitIds = [];
  swing.count += 1;
  fighter.bufferLeft = 0;
  events.push({ type: 'swing', tick: state.tick, id: fighter.id, angle: swing.angle });
}

function easeStep(distance, k, total) {
  return distance * 2 * (total - k) / (total * (total + 1));
}

function moveKnockback(fighter) {
  const push = fighter.knockback;
  const offset = easeStep(push.distance, push.k, push.total);
  fighter.x += push.dirX * offset;
  fighter.y += push.dirY * offset;
  push.k += 1;
  if (push.k === push.total) fighter.knockback = null;
}

function move(fighter, { moveX, moveY }, config) {
  fighter.moving = false;
  if (fighter.knockback) return moveKnockback(fighter);
  const { roll, rollTicks, classId } = fighter;
  if (roll.active) {
    const offset = easeStep(config.kits[classId].roll.distance, roll.elapsed, rollTicks);
    fighter.x += Math.cos(roll.angle) * offset;
    fighter.y += Math.sin(roll.angle) * offset;
    return;
  }
  const factor = aimLocked(fighter.swing) ? fighter.swingMoveFactor : 1;
  const speed = fighter.moveSpeed * fighter.speedFactor * factor;
  fighter.moving = moveX !== 0 || moveY !== 0;
  fighter.x += moveX * speed / config.tickRate;
  fighter.y += moveY * speed / config.tickRate;
}

function separate(a, b, fixedB) {
  const d = distance(a, b);
  const overlap = a.radius + b.radius - d;
  if (overlap <= 0) return;

  // At coincident centres the first fighter always goes left.
  const shift = fixedB ? overlap : overlap / 2;
  const dx = d < EPSILON ? shift : (b.x - a.x) / d * shift;
  const dy = d < EPSILON ? 0 : (b.y - a.y) / d * shift;
  a.x -= dx;
  a.y -= dy;
  if (!fixedB) {
    b.x += dx;
    b.y += dy;
  }
}

function resolveBodies(living, dummy, moves) {
  // Section 2.5 fixes the number and order of constraint passes.
  for (let pass = 0; pass < 4; pass++) {
    if (dummy) {
      for (const fighter of living) separate(fighter, dummy, true);
    }
    if (living.length === 2 && !living[0].roll.active && !living[1].roll.active) {
      separate(living[0], living[1], false);
    }
    for (const { fighter, limit } of moves) {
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
  const coincident = d < EPSILON;
  const angle = coincident ? attacker.swing.angle : wrap(Math.atan2(dy, dx));
  const { combo, knockback } = config.kits[attacker.classId];
  if (combo) attacker.streak += 1;
  const powered = combo && attacker.streak === combo.hits;
  if (powered) attacker.streak = 0;
  const power = powered ? combo.damageFactor : 1;
  const damage = computeDamage(attacker.baseDamage, power);
  const { absorbed, through } = splitDamage(target.armor, damage);
  attacker.swing.hitIds.push(target.id);
  target.armor -= absorbed;
  target.health = Math.max(0, target.health - through);
  events.push({
    type: 'hit', tick, attackerId: attacker.id, targetId: target.id,
    damage, absorbed, targetArmor: target.armor, targetHealth: target.health,
    x, y, angle, power, streak: attacker.streak,
  });
  target.flashLeft = ticks(config.hit.flashTime, config);
  target.lastHitAngle = angle;

  if (target === state.dummy) {
    target.lastHitTick = tick;
    stats.lastHit = damage;
    stats.totalDamage += damage;
    stats.hitCount += 1;
  } else {
    if (target.roll.active) endRoll(target, config);
    // A tiny negative component can underflow to -0 during normalization.
    target.knockback = {
      dirX: coincident ? Math.cos(angle) : (dx / d || 0),
      dirY: coincident ? Math.sin(angle) : (dy / d || 0),
      k: 0, total: ticks(knockback.time, config),
      distance: knockback.distance * (powered ? combo.knockbackFactor : 1),
    };
    target.hitReactLeft = ticks(config.hit.reactTime, config);
  }
}

function defeat(fighter, tick) {
  fighter.alive = false;
  fighter.defeatedAtTick = tick;
  resetSwing(fighter.swing);
  fighter.roll.active = false;
  fighter.roll.elapsed = 0;
  fighter.rollBufferLeft = 0;
  fighter.rollHeld = false;
  fighter.knockback = null;
  fighter.vx = 0;
  fighter.vy = 0;
  fighter.bufferLeft = 0;
  fighter.attackHeld = false;
  fighter.moving = false;
}

function resolveDefeats(state, events, config) {
  const { tick, fighters, dummy } = state;
  const { grassRadius, waterWidth } = config.arena;
  let reason = null;
  for (const fighter of fighters) {
    if (!fighter.alive) continue;
    const { id, x, y } = fighter;
    const r = magnitude(x, y);
    const fell = r > grassRadius + EPSILON;
    if (!fell && fighter.health > 0) continue;
    defeat(fighter, tick);
    if (fell) {
      fighter.inWater = true;
      fighter.knockback = {
        dirX: x / r || 0, dirY: y / r || 0, k: 0, total: ticks(config.water.plungeTime, config),
        distance: Math.max(0, grassRadius + waterWidth / 2 - r),
      };
      events.push({ type: 'splash', tick, id, x, y });
    }
    events.push({ type: 'defeat', tick, id });
    reason = fell ? 'ringout' : 'ko';
  }
  if (dummy && !dummy.broken && dummy.health === 0) {
    dummy.broken = true;
    dummy.resetLeft = ticks(config.training.dummy.resetDelay, config);
    dummy.breakCount += 1;
    events.push({ type: 'dummyBroken', tick });
  }
  if (state.mode === 'duel' && reason) {
    const winner = fighters.find(fighter => fighter.alive);
    state.result = winner ? { winnerId: winner.id, reason } : { winnerId: null, reason: 'draw' };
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
        fighter.rollHeld = input.roll;
      }
      return events;
    }
    events.push({ type: 'fight', tick: state.tick });
  }

  const moves = [];
  for (const fighter of living) {
    const input = sanitize(inputs?.[fighter.id], fighter.aim);
    updateFighter(fighter, input, state, events, config);
    // The final knockback step is exempt too, even though it clears knockback.
    const { x, y } = fighter;
    const limit = fighter.knockback && !state.result ? Infinity :
      Math.max(config.arena.grassRadius - fighter.radius, magnitude(x, y));
    moves.push({ fighter, input, x, y, limit });
  }
  for (const { fighter, input } of moves) move(fighter, input, config);
  for (const fighter of state.fighters) {
    if (!fighter.inWater) continue;
    const { x, y } = fighter;
    if (fighter.knockback) moveKnockback(fighter);
    fighter.vx = (fighter.x - x) * config.tickRate;
    fighter.vy = (fighter.y - y) * config.tickRate;
  }
  resolveBodies(living, state.dummy, moves);
  for (const { fighter, x, y } of moves) {
    fighter.x ||= 0;
    fighter.y ||= 0;
    fighter.vx = (fighter.x - x) * config.tickRate;
    fighter.vy = (fighter.y - y) * config.tickRate;
  }

  if (predict || state.result) return events;
  const hits = collectHits(living, state.dummy, config);
  for (const hit of hits) applyHit(hit, state, events, config);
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
