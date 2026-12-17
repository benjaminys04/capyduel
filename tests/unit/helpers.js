// Shared helpers for the unit tests. Written from SPEC.md alone (sections 1, 2, 3, 6.1, 6.2).
// Expected values are derived here from CONFIG and the tick rule, never from the code under test.

import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { createDuel, createTraining, step } from '../../src/core/sim.js';

/** SPEC 1: geometric rules hold within 1e-6 wu. */
export const EPS = 1e-6;

/** SPEC 1 tick rule, re-implemented so that expected tick counts do not depend on the implementation. */
export function tk(seconds, config = CONFIG) {
  return Math.max(1, Math.round(seconds * config.tickRate));
}

/** Tick counts of SPEC 2.6, 2.7 and 2.9 for a player fighter under `config`. */
export function timing(config = CONFIG, classId = 'knight') {
  const kit = config.kits[classId];
  const W = tk(kit.swing.windup, config);
  const A = tk(kit.swing.active, config);
  const C = tk(kit.swing.cooldown, config);
  const R = Math.max(0, C - W - A);
  return {
    W,
    A,
    C,
    R,
    L: W + A + R,
    BUFFER: tk(config.swing.inputBuffer, config),
    KNOCK: tk(kit.knockback.time, config),
    PUSH: kit.knockback.distance,
    ROLL: tk(kit.roll.time, config),
    PAUSE: tk(kit.roll.cooldown, config),
    FLASH: tk(config.hit.flashTime, config),
    REACT: tk(config.hit.reactTime, config),
    RESET: tk(config.training.dummy.resetDelay, config),
    COUNTDOWN: tk(config.duel.countdown, config),
  };
}

/** A mutable deep copy of CONFIG, optionally changed by `mutate`. */
export function altConfig(mutate) {
  const copy = structuredClone(CONFIG);
  if (mutate) mutate(copy);
  return copy;
}

/** A complete input frame; unspecified fields are neutral. */
export function frame(over = {}) {
  return { moveX: 0, moveY: 0, aim: 0, attack: false, roll: false, ...over };
}

/** A frame that holds attack while aiming at `aim`. */
export function holdAttack(aim = 0, over = {}) {
  return frame({ aim, attack: true, ...over });
}

/**
 * Steps `n` ticks. `inputFor` is an inputs object used on every tick, or a function
 * (tickAboutToRun, state) → inputs object keyed by fighter id. Returns all events in order.
 */
export function runTicks(state, n, inputFor, config = CONFIG) {
  const events = [];
  for (let i = 0; i < n; i += 1) {
    const tick = state.tick + 1;
    const inputs = typeof inputFor === 'function' ? inputFor(tick, state) : inputFor;
    const out = step(state, inputs ?? {}, config);
    assert.ok(Array.isArray(out), `step must return an array of events (tick ${tick})`);
    events.push(...out);
  }
  return events;
}

/** Steps until `state.tick === tick`. */
export function runToTick(state, tick, inputFor, config = CONFIG) {
  assert.ok(tick >= state.tick, `runToTick: tick ${tick} is in the past (state.tick ${state.tick})`);
  return runTicks(state, tick - state.tick, inputFor, config);
}

/** Inputs for fighter `id` only: `frameFor(tick, state)` may return undefined for "no frame". */
export function only(id, frameFor) {
  return (tick, state) => {
    const f = typeof frameFor === 'function' ? frameFor(tick, state) : frameFor;
    return f === undefined ? {} : { [id]: f };
  };
}

/** Attack is true exactly on the listed ticks (single-tick taps), aiming at `aim`. */
export function tapOn(tickList, aim = 0, over = {}) {
  const set = new Set(tickList);
  return (tick) => frame({ aim, attack: set.has(tick), ...over });
}

export function placeFighter(state, id, x, y, aim) {
  const f = state.fighters[id];
  f.x = x;
  f.y = y;
  if (aim !== undefined) f.aim = aim;
  return f;
}

/** A training state with the fighter placed at (x, y), aiming at the dummy unless `aim` is given. */
export function trainingAt(classId, x, y, { armor, aim, config = CONFIG } = {}) {
  const options = armor === undefined ? { classId } : { classId, dummyArmor: armor };
  const state = createTraining(options, config);
  placeFighter(state, 0, x, y, aim ?? Math.atan2(state.dummy.y - y, state.dummy.x - x));
  return state;
}

/**
 * A live duel (no countdown) with the fighters placed and facing each other.
 * Default: 80 wu apart on the x axis, well inside reach + radius and away from the shore.
 * countdownLeft is forced to 0 so these tests do not depend on how `countdown: 0` is represented.
 */
export function duelAt(classA, classB, { ax = -40, ay = 0, bx = 40, by = 0, config = CONFIG } = {}) {
  const state = createDuel({ fighters: [{ classId: classA }, { classId: classB }], countdown: 0 }, config);
  state.countdownLeft = 0;
  placeFighter(state, 0, ax, ay, Math.atan2(by - ay, bx - ax));
  placeFighter(state, 1, bx, by, Math.atan2(ay - by, ax - bx));
  return state;
}

/** A frame for fighter `id` that walks toward fighter `targetId`, aims at it and holds attack. */
export function chase(state, id, targetId, over = {}) {
  const me = state.fighters[id];
  const target = state.fighters[targetId];
  const dx = target.x - me.x;
  const dy = target.y - me.y;
  const d = Math.hypot(dx, dy) || 1;
  return frame({ moveX: dx / d, moveY: dy / d, aim: Math.atan2(dy, dx), attack: true, ...over });
}

export function ofType(events, type) {
  return events.filter((e) => e.type === type);
}

export function ticksOf(events, type) {
  return ofType(events, type).map((e) => e.tick);
}

export function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function radial(e) {
  return Math.hypot(e.x, e.y);
}

export function angleTo(from, to) {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

/** SPEC 1: wrap(a) maps an angle into (−π, π]. */
export function wrapAngle(a) {
  const tau = 2 * Math.PI;
  let r = a % tau;
  if (r > Math.PI) r -= tau;
  if (r <= -Math.PI) r += tau;
  return r;
}

/** Smallest absolute difference between two directions. */
export function angleGap(a, b) {
  return Math.abs(wrapAngle(a - b));
}

export function assertClose(actual, expected, tol = 1e-9, message = 'value') {
  assert.equal(typeof actual, 'number', `${message}: expected a number, got ${show(actual)}`);
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${message}: expected ${expected} (±${tol}), got ${actual}`,
  );
}

/** A stored angle must lie in (−π, π] and point the same way as `expected`. */
export function assertAngle(actual, expected, message = 'angle', tol = 1e-9) {
  assert.equal(typeof actual, 'number', `${message}: expected a number, got ${show(actual)}`);
  assert.ok(Number.isFinite(actual), `${message}: not finite (${actual})`);
  assert.ok(actual > -Math.PI - 1e-12 && actual <= Math.PI + 1e-12, `${message}: ${actual} is outside (−π, π]`);
  assert.ok(angleGap(actual, expected) <= tol, `${message}: expected direction ${expected}, got ${actual}`);
}

function show(v) {
  if (typeof v === 'number') return String(v);
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
}

/**
 * Deep comparison with exact key sets and strict types; numbers may differ by `tol`
 * (so −0 equals 0 and harmless float noise is ignored).
 */
export function assertDeepClose(actual, expected, tol = 1e-9, path = 'value') {
  if (typeof expected === 'number') {
    assert.equal(typeof actual, 'number', `${path}: expected the number ${expected}, got ${show(actual)}`);
    assert.ok(Math.abs(actual - expected) <= tol, `${path}: expected ${expected}, got ${actual}`);
    return;
  }
  if (expected === null || typeof expected !== 'object') {
    assert.ok(actual === expected, `${path}: expected ${show(expected)}, got ${show(actual)}`);
    return;
  }
  if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual), `${path}: expected an array, got ${show(actual)}`);
    assert.equal(actual.length, expected.length, `${path}: expected ${show(expected)}, got ${show(actual)}`);
    expected.forEach((v, i) => assertDeepClose(actual[i], v, tol, `${path}[${i}]`));
    return;
  }
  assert.ok(
    actual !== null && typeof actual === 'object' && !Array.isArray(actual),
    `${path}: expected an object, got ${show(actual)}`,
  );
  assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort(), `${path}: key set differs`);
  for (const key of Object.keys(expected)) assertDeepClose(actual[key], expected[key], tol, `${path}.${key}`);
}

/** Events compared one by one with exact field sets (SPEC 6.2). */
export function assertEvents(actual, expected, message = 'events') {
  assert.deepEqual(
    actual.map((e) => e.type),
    expected.map((e) => e.type),
    `${message}: event types and order`,
  );
  expected.forEach((e, i) => assertDeepClose(actual[i], e, 1e-9, `${message}[${i}] (${e.type})`));
}

/** SPEC 6.2: the state is plain JSON data: no functions, no class instances, no undefined, finite numbers. */
export function assertPlainJson(value, path = 'state') {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return;
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${path}: ${value} is not a finite number (not JSON)`);
    return;
  }
  assert.equal(typeof value, 'object', `${path}: a ${typeof value} is not JSON data`);
  if (Array.isArray(value)) {
    assert.equal(Object.getPrototypeOf(value), Array.prototype, `${path}: not a plain array`);
    assert.equal(Object.keys(value).length, value.length, `${path}: sparse array or extra properties`);
    value.forEach((v, i) => assertPlainJson(v, `${path}[${i}]`));
    return;
  }
  assert.equal(Object.getPrototypeOf(value), Object.prototype, `${path}: not a plain object`);
  assert.equal(Object.getOwnPropertySymbols(value).length, 0, `${path}: symbol keys`);
  for (const key of Object.keys(value)) assertPlainJson(value[key], `${path}.${key}`);
}

/** Equal as JSON text (the sign of zero is ignored, as it is on the wire). */
export function assertSameJson(actual, expected, message = 'JSON') {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) return;
  assert.deepEqual(JSON.parse(a), JSON.parse(b), message);
  assert.equal(a, b, `${message}: same values but a different key order`);
}

export function jsonCopy(value) {
  return JSON.parse(JSON.stringify(value));
}

/** A small seeded generator for scripted pseudo-random inputs (the tests never use Math.random). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A lively pseudo-random player: walks in segments (often toward its target so that hits happen),
 * aims near the target, taps and holds attack. Deterministic for a given generator and state.
 */
export function makeWanderer(rng, id, targetOf) {
  let segmentLeft = 0;
  let move = { x: 0, y: 0 };
  let attack = false;
  let seek = false;
  let aimOffset = 0;
  return function next(tick, state) {
    const me = state.fighters[id];
    const target = targetOf(state);
    if (segmentLeft <= 0) {
      segmentLeft = 1 + Math.floor(rng() * 45);
      const roll = rng();
      seek = roll < 0.45;
      if (roll >= 0.45 && roll < 0.6) {
        move = { x: 0, y: 0 };
      } else {
        const a = rng() * 2 * Math.PI;
        const len = rng() < 0.2 ? rng() : 1 + rng();
        move = { x: Math.cos(a) * len, y: Math.sin(a) * len };
      }
      attack = rng() < 0.6;
      aimOffset = rng() < 0.7 ? (rng() - 0.5) * 0.8 : (rng() - 0.5) * 9;
    }
    segmentLeft -= 1;
    const toTarget = Math.atan2(target.y - me.y, target.x - me.x);
    const mx = seek ? Math.cos(toTarget) : move.x;
    const my = seek ? Math.sin(toTarget) : move.y;
    const flicker = rng() < 0.05;
    return { moveX: mx, moveY: my, aim: toTarget + aimOffset, attack: flicker ? !attack : attack, roll: rng() < 0.025 };
  };
}

export function powerAt(index, classId = 'barbarian', config = CONFIG) {
  const { combo } = config.kits[classId];
  return combo && index % combo.hits === 0 ? combo.damageFactor : 1;
}

// Expected uninterrupted sequence of hits, from the damage and combo rules.
export function hitSeries(classId, armor = 0, config = CONFIG, health = config.training.dummy.maxHealth) {
  const { W, L } = timing(config, classId);
  const { combo } = config.kits[classId];
  const hits = [];
  let total = 0;
  for (let i = 0; total < health + armor; i++) {
    const streak = combo ? (i + 1) % combo.hits : 0;
    const power = powerAt(i + 1, classId, config);
    const damage = Math.max(0, config.classes[classId].baseDamage * power);
    assert.ok(damage > 0, 'hitSeries expects damaging hits');
    const absorbed = Math.min(damage, Math.max(0, armor - total));
    total += damage;
    const targetArmor = Math.max(0, armor - total);
    const targetHealth = Math.max(0, health - Math.max(0, total - armor));
    hits.push({ tick: 1 + W + i * L, damage, absorbed, targetArmor, targetHealth, power, streak, total });
  }
  return hits;
}
