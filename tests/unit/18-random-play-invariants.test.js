// Topic 18: rules of SPEC section 2 checked on every tick of long pseudo-random sessions.
// A small reference model written from the spec (swing machine of 2.6, dummy of 2.9, hit test of 2.6, sanitising of 6.2)
// runs next to the simulation; the two must agree. Inputs come from a seeded generator, with some hostile frames mixed in.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { createDuel, createTraining, setDummyArmor, step } from '../../src/core/sim.js';
import {
  EPS,
  angleGap,
  assertPlainJson,
  dist,
  makeWanderer,
  mulberry32,
  radial,
  timing, tk,
  wrapAngle,
} from './helpers.js';

const T = timing();
const STEP = CONFIG.fighter.moveSpeed / CONFIG.tickRate;
const HOLD = CONFIG.arena.grassRadius - CONFIG.fighter.radius;
const DUMMY_CONTACT = CONFIG.fighter.radius + CONFIG.training.dummy.radius;
const FIGHTER_CONTACT = 2 * CONFIG.fighter.radius;
const KNOWN_EVENTS = new Set(['splash', 'roll', 'swing', 'hit', 'defeat', 'dummyBroken', 'dummyReset', 'fight', 'result']);

// ---- reference pieces written from the spec -----------------------------------------------------

/** SPEC 6.2 sanitising. */
function sanitise(input, previousAim) {
  const f = input ?? {};
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  let mx = num(f.moveX);
  let my = num(f.moveY);
  const length = Math.hypot(mx, my);
  if (length > 1) {
    mx /= length;
    my /= length;
  }
  const aim = typeof f.aim === 'number' && Number.isFinite(f.aim) ? wrapAngle(f.aim) : previousAim;
  return { mx, my, aim, attack: f.attack === true || f.attack === 1, roll: f.roll === true || f.roll === 1 };
}

function phaseOf(elapsed, T) {
  if (elapsed < T.W) return 'windup';
  if (elapsed < T.W + T.A) return 'active';
  return 'recover';
}

/**
 * SPEC 2.6 swing machine and press buffer for one living fighter (2.10 steps 2 to 4).
 * `frozen`: a countdown tick (step 3: only aim and the two held bits follow the input).
 * `canStart`: false once a result is set (2.8: no swing can start).
 */
function makeSwingModel(aim, classId) {
  const T = timing(CONFIG, classId);
  const m = { phase: 'ready', elapsed: 0, count: 0, angle: 0, bufferLeft: 0, attackHeld: false, aim, started: false,
    rollHeld: false, rollBuffer: 0, rollLeft: 0, cooldown: 0, rollCount: 0, rollAngle: 0 };
  // 2.8: the swing is cancelled; bufferLeft and attackHeld are cleared.
  m.defeat = () => {
    m.phase = 'ready';
    m.elapsed = 0;
    m.bufferLeft = 0;
    m.attackHeld = false;
    m.rollHeld = false;
    m.rollLeft = m.rollBuffer = 0;
  };
  m.tick = (input, { frozen = false, canStart = true, pushed = false } = {}) => {
    m.bufferLeft = Math.max(0, m.bufferLeft - 1);
    m.started = m.rolled = false;
    m.rollBuffer = Math.max(0, m.rollBuffer - 1);
    m.cooldown = Math.max(0, m.cooldown - 1);
    const s = sanitise(input, m.aim);
    if (!frozen && s.roll && !m.rollHeld) m.rollBuffer = tk(CONFIG.roll.inputBuffer);
    m.rollHeld = s.roll;
    if (frozen) {
      m.aim = s.aim;
      m.attackHeld = s.attack;
      return s;
    }
    if (s.attack && !m.attackHeld) m.bufferLeft = T.BUFFER;
    m.attackHeld = s.attack;
    if (m.phase !== 'ready') {
      m.elapsed += 1;
      if (m.elapsed >= T.L) {
        m.phase = 'ready';
        m.elapsed = 0;
      } else {
        m.phase = phaseOf(m.elapsed, T);
      }
    }
    m.aim = m.phase === 'windup' || m.phase === 'active' ? m.angle : s.aim;
    if (m.rollLeft && --m.rollLeft === 0) m.cooldown = T.PAUSE;
    if (canStart && !pushed && !m.rollLeft && !m.cooldown && m.rollBuffer &&
        (m.phase === 'ready' || m.phase === 'recover')) {
      m.rolled = true;
      m.rollCount++;
      m.rollLeft = T.ROLL;
      m.rollAngle = m.aim;
      m.rollBuffer = 0;
    }
    if (m.rollLeft) m.aim = m.rollAngle;
    if (!m.rollLeft && canStart && m.phase === 'ready' && (s.attack || m.bufferLeft > 0)) {
      m.phase = 'windup';
      m.elapsed = 0;
      m.angle = m.aim;
      m.count += 1;
      m.bufferLeft = 0;
      m.started = true;
    }
    return s;
  };
  return m;
}

/** SPEC 2.6 hit test, and how far a case is from the nearest decision boundary. */
function hitTest(attacker, angle, target, tr) {
  const { reach, arcDegrees } = CONFIG.kits[attacker.classId].swing;
  const dx = target.x - attacker.x;
  const dy = target.y - attacker.y;
  const d = Math.hypot(dx, dy);
  const margins = [Math.abs(d - (reach + tr)), Math.abs(d - tr)];
  let hit;
  if (d > reach + tr) hit = false;
  else if (d <= tr) hit = true;
  else {
    const limit = arcDegrees * Math.PI / 360 + Math.asin(Math.min(1, tr / d));
    const gap = angleGap(Math.atan2(dy, dx), angle);
    margins.push(Math.abs(gap - limit) * d);
    hit = gap <= limit;
  }
  return { hit, margin: Math.min(...margins) };
}

/** Mixes hostile values into a frame now and then (6.2 says step must sanitise them). */
function withNoise(rng, input) {
  const roll = rng();
  if (roll > 0.06) return input;
  const junk = [NaN, Infinity, -Infinity, '1', null, undefined, 40, -1e9];
  const pick = () => junk[Math.floor(rng() * junk.length)];
  const out = { ...input };
  if (roll < 0.02) out.moveX = pick();
  else if (roll < 0.04) out.moveY = pick();
  else out.aim = [NaN, Infinity, '2', null, 1e4, -777.7][Math.floor(rng() * 6)];
  if (rng() < 0.3) out.attack = [1, 'yes', 2, null, true][Math.floor(rng() * 5)];
  return out;
}

function assertAngleStored(value, what) {
  assert.ok(typeof value === 'number' && value > -Math.PI - 1e-12 && value <= Math.PI + 1e-12, `${what} = ${value} is not wrapped into (−π, π]`);
}

function assertSwingShape(f, what) {
  const { combo } = CONFIG.kits[f.classId];
  assert.ok(Number.isInteger(f.streak) && f.streak >= 0 && f.streak < (combo?.hits ?? 1), what);
  assertAngleStored(f.roll.angle, what);
  const { phase, elapsed, hitIds } = f.swing;
  assert.ok(Number.isInteger(elapsed), `${what}: elapsed ${elapsed}`);
  if (phase === 'ready') {
    assert.equal(elapsed, 0, `${what}: ready with elapsed ${elapsed}`);
    assert.deepStrictEqual(hitIds, [], `${what}: ready with hitIds`);
  } else {
    assert.ok(['windup', 'active', 'recover'].includes(phase), `${what}: unknown phase ${phase}`);
    assert.equal(phase, phaseOf(elapsed, timing(CONFIG, f.classId)), `${what}: phase ${phase} with elapsed ${elapsed}`);
    assert.ok(elapsed >= 0 && elapsed < f.swingTicks, `${what}: elapsed ${elapsed} out of range`);
  }
  assertAngleStored(f.swing.angle, `${what} swing.angle`);
  assertAngleStored(f.aim, `${what} aim`);
  assertAngleStored(f.lastHitAngle, `${what} lastHitAngle`);
  for (const [name, max] of [
    ['flashLeft', T.FLASH],
    ['hitReactLeft', T.REACT],
    ['bufferLeft', T.BUFFER],
  ]) {
    assert.ok(Number.isInteger(f[name]) && f[name] >= 0 && f[name] <= max, `${what}: ${name} = ${f[name]}`);
  }
}

function eventRank(e) {
  switch (e.type) {
    case 'dummyReset': return 0;
    case 'fight': return 1;
    case 'roll':
    case 'swing': return 2 + e.id;
    case 'hit': return 4 + e.attackerId;
    case 'splash': return 6 + 2 * e.id;
    case 'defeat': return 7 + 2 * e.id;
    case 'dummyBroken': return 10;
    case 'result': return 11;
    default: assert.fail(e.type);
  }
}

function checkPower(f, previous, hit) {
  const { combo } = CONFIG.kits[f.classId];
  const powered = combo && previous + 1 === combo.hits;
  assert.equal(hit.power, powered ? combo.damageFactor : 1);
  assert.equal(hit.streak, combo && !powered ? previous + 1 : 0);
  assert.equal(f.streak, hit.streak);
  return powered;
}

function checkRoll(m, f, events, where) {
  assert.equal(f.rollHeld, m.rollHeld, where);
  assert.equal(f.rollBufferLeft, m.rollBuffer, where);
  assert.equal(f.rollCooldownLeft, m.cooldown, where);
  assert.equal(f.roll.active, !!m.rollLeft, where);
  assert.equal(f.roll.count, m.rollCount, where);
  assert.equal(f.roll.elapsed, m.rollLeft ? f.rollTicks - m.rollLeft : 0, where);
  assert.equal(f.roll.angle, m.rollAngle, where);
  assert.deepEqual(events.filter(e => e.type === 'roll' && e.id === f.id).map(e => e.angle),
    m.rolled ? [m.rollAngle] : [], where);
}

// ---- training -----------------------------------------------------------------------------------

function playTraining(seed, ticks, classId) {
  const T = timing(CONFIG, classId);
  const state = createTraining({ classId });
  const rng = mulberry32(seed);
  const wander = makeWanderer(rng, 0, (s) => s.dummy);
  const f = state.fighters[0];
  const dummy = state.dummy;
  const model = makeSwingModel(f.aim, f.classId);
  const { defaultArmor, armorOptions } = CONFIG.training.dummy;
  const ref = { health: dummy.maxHealth, armor: defaultArmor, maxArmor: defaultArmor,
    broken: false, resetLeft: 0, breakCount: 0, flashLeft: 0, lastHitTick: null, lastResetTick: null };
  const totals = { swings: 0, hits: 0, breaks: 0, resets: 0, freeMoves: 0, hitChecks: 0, missChecks: 0 };
  let hitThisSwing = false;
  let lastSwingTick = -Infinity;

  for (let tick = 1; tick <= ticks; tick += 1) {
    if (rng() < 0.004) {
      ref.maxArmor = armorOptions.find(option => option !== ref.maxArmor);
      ref.armor = ref.maxArmor;
      setDummyArmor(state, ref.maxArmor);
    }
    const input = withNoise(rng, wander(tick, state));
    const before = { x: f.x, y: f.y, streak: f.streak };
    const events = step(state, { 0: input });
    const s = model.tick(input);
    const where = `seed ${seed}, tick ${tick}`;

    // 2.10: one tick per step, events stamped with it.
    assert.equal(state.tick, tick, where);
    for (const e of events) {
      assert.ok(KNOWN_EVENTS.has(e.type), `${where}: unknown event ${e.type}`);
      assert.equal(e.tick, tick, `${where}: event ${e.type} has tick ${e.tick}`);
    }

    // 2.6 / 2.10 step 4: the swing machine, the press buffer and the aim follow the reference model.
    assert.equal(f.swing.phase, model.phase, `${where}: swing.phase`);
    assert.equal(f.swing.elapsed, model.elapsed, `${where}: swing.elapsed`);
    assert.equal(f.swing.count, model.count, `${where}: swing.count`);
    assert.equal(f.bufferLeft, model.bufferLeft, `${where}: bufferLeft`);
    assert.strictEqual(f.attackHeld, model.attackHeld, `${where}: attackHeld`);
    assert.ok(angleGap(f.swing.angle, model.angle) < 1e-9, `${where}: swing.angle ${f.swing.angle}, expected ${model.angle}`);
    assert.ok(angleGap(f.aim, model.aim) < 1e-9, `${where}: aim ${f.aim}, expected ${model.aim}`);
    assert.strictEqual(f.moving, !model.rollLeft && (s.mx !== 0 || s.my !== 0), `${where}: moving`);
    assertSwingShape(f, where);
    checkRoll(model, f, events, where);
    const swings = events.filter((e) => e.type === 'swing');
    assert.equal(swings.length, model.started ? 1 : 0, `${where}: swing events`);
    if (model.started) {
      assert.ok(tick - lastSwingTick >= T.C, `${where}: swing starts only ${tick - lastSwingTick} ticks apart`);
      assert.ok(angleGap(swings[0].angle, model.angle) < 1e-9, `${where}: swing event angle`);
      assert.equal(swings[0].id, 0);
      lastSwingTick = tick;
      hitThisSwing = false;
      totals.swings += 1;
    }

    // 2.5: own movement is exact when nothing can be in the way.
    const locked = model.phase === 'windup' || model.phase === 'active';
    const stepLength = STEP * (locked ? CONFIG.kits[f.classId].swing.moveFactor : 1);
    if (!model.rollLeft && dist(before, dummy) >= DUMMY_CONTACT + 4 && Math.hypot(before.x, before.y) <= HOLD - 4) {
      assert.ok(Math.abs(f.x - before.x - s.mx * stepLength) < 1e-9, `${where}: dx ${f.x - before.x}, expected ${s.mx * stepLength}`);
      assert.ok(Math.abs(f.y - before.y - s.my * stepLength) < 1e-9, `${where}: dy ${f.y - before.y}, expected ${s.my * stepLength}`);
      totals.freeMoves += 1;
    }
    assert.ok(Math.abs(f.vx - (f.x - before.x) * CONFIG.tickRate) < 1e-6, `${where}: vx`);
    assert.ok(Math.abs(f.vy - (f.y - before.y) * CONFIG.tickRate) < 1e-6, `${where}: vy`);

    // 2.1 / 2.5: shore hold and dummy body.
    assert.ok(radial(f) <= HOLD + EPS, `${where}: beyond the shore hold (${radial(f)})`);
    assert.ok(dist(f, dummy) >= DUMMY_CONTACT - EPS, `${where}: inside the dummy (${dist(f, dummy)})`);
    assert.ok(dummy.x === CONFIG.training.dummy.x && dummy.y === CONFIG.training.dummy.y, `${where}: the dummy moved`);

    // 2.9 timers of the dummy (2.10 step 2).
    ref.flashLeft = Math.max(0, ref.flashLeft - 1);
    let expectReset = false;
    if (ref.broken) {
      ref.resetLeft -= 1;
      if (ref.resetLeft === 0) {
        ref.health = dummy.maxHealth;
        ref.armor = ref.maxArmor;
        ref.broken = false;
        ref.lastResetTick = tick;
        expectReset = true;
      }
    }

    // 2.6 / 2.4: hits.
    const hits = events.filter((e) => e.type === 'hit');
    assert.ok(hits.length <= 1, `${where}: ${hits.length} hits in one tick`);
    const test26 = hitTest(f, f.swing.angle, dummy, dummy.radius);
    if (hits.length === 1) {
      const hit = hits[0];
      assert.equal(model.phase, 'active', `${where}: a hit outside the hit window`);
      assert.ok(!ref.broken, `${where}: a hit on a broken dummy`);
      assert.ok(!hitThisSwing, `${where}: a second hit from the same swing`);
      hitThisSwing = true;
      assert.equal(hit.attackerId, 0);
      assert.equal(hit.targetId, 'dummy');
      assert.equal(hit.damage, Math.max(0, f.baseDamage * hit.power), `${where}: damage`);
      checkPower(f, before.streak, hit);
      const absorbed = Math.min(ref.armor, hit.damage);
      ref.armor -= absorbed;
      ref.health = Math.max(0, ref.health - (hit.damage - absorbed));
      assert.equal(hit.absorbed, absorbed, where);
      assert.equal(hit.targetArmor, ref.armor, where);
      assert.equal(hit.targetHealth, ref.health, `${where}: targetHealth`);
      assert.ok(hit.x === dummy.x && hit.y === dummy.y, `${where}: hit position`);
      assert.ok(angleGap(hit.angle, Math.atan2(dummy.y - f.y, dummy.x - f.x)) < 1e-9, `${where}: hit angle`);
      assertAngleStored(hit.angle, `${where} hit.angle`);
      assert.ok(angleGap(dummy.lastHitAngle, hit.angle) < 1e-9, `${where}: dummy.lastHitAngle`);
      if (test26.margin > 1e-6) {
        assert.ok(test26.hit, `${where}: a hit although the formula of 2.6 says miss`);
        totals.hitChecks += 1;
      }
      ref.flashLeft = T.FLASH;
      ref.lastHitTick = tick;
      totals.hits += 1;
    } else if (model.phase === 'active' && !ref.broken && !hitThisSwing && test26.margin > 1e-6) {
      assert.ok(!test26.hit, `${where}: no hit although the formula of 2.6 says hit`);
      totals.missChecks += 1;
    }
    assert.deepStrictEqual(f.swing.hitIds, hitThisSwing && model.phase !== 'ready' ? ['dummy'] : [], `${where}: hitIds`);

    // 2.9: break and reset.
    let expectBroken = false;
    if (ref.health === 0 && !ref.broken) {
      ref.broken = true;
      ref.resetLeft = T.RESET;
      ref.breakCount += 1;
      expectBroken = true;
    }
    assert.equal(events.filter((e) => e.type === 'dummyReset').length, expectReset ? 1 : 0, `${where}: dummyReset`);
    assert.equal(events.filter((e) => e.type === 'dummyBroken').length, expectBroken ? 1 : 0, `${where}: dummyBroken`);
    if (expectReset) totals.resets += 1;
    if (expectBroken) totals.breaks += 1;
    for (const key of ['health', 'armor', 'maxArmor', 'broken', 'resetLeft', 'breakCount', 'flashLeft', 'lastHitTick', 'lastResetTick']) {
      assert.strictEqual(dummy[key], ref[key], `${where}: dummy.${key}`);
    }
    assert.equal(f.armor, CONFIG.classes[classId].armor, where);
    assert.equal(f.maxArmor, CONFIG.classes[classId].armor, where);

    // 2.4 / 2.9: nothing attacks the player in training.
    assert.equal(f.health, f.maxHealth, `${where}: the player lost health`);
    assert.strictEqual(f.alive, true);
    assert.equal(f.knockback, null);
    assert.equal(f.flashLeft, 0);
    assert.equal(f.hitReactLeft, 0);
    assert.equal(state.result, null);
    assert.equal(state.countdownLeft, 0);
    assert.equal(events.filter((e) => ['defeat', 'fight', 'result'].includes(e.type)).length, 0, `${where}: duel-only event`);

    // 6.2: order of the events of this tick.
    const ranks = events.map(eventRank);
    assert.deepStrictEqual(ranks, [...ranks].sort((a, b) => a - b), `${where}: event order ${events.map((e) => e.type)}`);

    if (tick % 97 === 0) assertPlainJson(state, `state (${where})`);
  }
  return totals;
}

for (const [seed, classId] of [
  [1001, 'knight'],
  [1002, 'barbarian'],
  [1003, 'knight'],
  [1004, 'barbarian'],
]) {
  test(`K9 training, ${classId}, seed ${seed}: 4000 pseudo-random ticks agree with the reference model of sections 2.4 to 2.13`, () => {
    const totals = playTraining(seed, 4000, classId);
    assert.ok(totals.swings >= 30, `swings: ${totals.swings}`);
    assert.ok(totals.hits >= 10, `hits: ${totals.hits}`);
    assert.ok(totals.freeMoves >= 500, `free moves checked: ${totals.freeMoves}`);
    assert.ok(totals.hitChecks >= 10 && totals.missChecks >= 20, `hit test checks: ${totals.hitChecks} hits, ${totals.missChecks} misses`);
  });
}

test('2 training: the pseudo-random sessions together break and reset the dummy several times', () => {
  let breaks = 0;
  let resets = 0;
  for (const [seed, classId] of [
    [1001, 'knight'],
    [1003, 'knight'],
    [1005, 'knight'],
  ]) {
    const totals = playTraining(seed, 4000, classId);
    breaks += totals.breaks;
    resets += totals.resets;
  }
  assert.ok(breaks >= 2, `breaks: ${breaks}`);
  assert.ok(resets >= 2, `resets: ${resets}`);
});

// ---- duel ---------------------------------------------------------------------------------------

// On leaving a roll the bodies can start a tick almost coincident at the hold.
// Check the four passes directly, since even four halvings can leave more than 1 wu.
function checkSeparation(before, fighters, inputs, where) {
  const pair = before.map((f, i) => {
    const input = sanitise(inputs[i], f.aim);
    const locked = ['windup', 'active'].includes(fighters[i].swing.phase);
    const k = f.knockback;
    const speed = k ? k.distance * 2 * (k.total - k.k) / (k.total * (k.total + 1)) :
      STEP * (locked ? CONFIG.kits[fighters[i].classId].swing.moveFactor : 1);
    return {
      x: f.x + speed * (k ? k.dirX : input.mx),
      y: f.y + speed * (k ? k.dirY : input.my),
      limit: k ? Infinity : Math.max(HOLD, radial(f)),
    };
  });
  const [a, b] = pair;
  for (let pass = 0; pass < 4; pass++) {
    const d = dist(a, b);
    if (d < FIGHTER_CONTACT) {
      const angle = d ? Math.atan2(b.y - a.y, b.x - a.x) : 0;
      const offset = (FIGHTER_CONTACT - d) / 2;
      const dx = offset * Math.cos(angle), dy = offset * Math.sin(angle);
      a.x -= dx;
      a.y -= dy;
      b.x += dx;
      b.y += dy;
    }
    for (const f of pair) {
      const r = radial(f);
      if (r > f.limit) {
        f.x *= f.limit / r;
        f.y *= f.limit / r;
      }
    }
  }
  pair.forEach((f, i) => assert.ok(dist(f, fighters[i]) < EPS, where));
}

function playDuel(seed, ticks, classes, countdown) {
  const state = createDuel({ fighters: [{ classId: classes[0] }, { classId: classes[1] }], countdown });
  const rng = mulberry32(seed);
  const wanderers = [makeWanderer(rng, 0, (s) => s.fighters[1]), makeWanderer(rng, 1, (s) => s.fighters[0])];
  const countdownTicks = state.countdownLeft;
  const totals = { swings: 0, hits: 0, results: 0, closeTicks: 0, hitChecks: 0, missChecks: 0, freeMoves: 0, knockMoves: 0 };
  const models = state.fighters.map((f) => makeSwingModel(f.aim, f.classId));
  const lastSwing = [-Infinity, -Infinity];
  const swingCount = [0, 0];
  const hitBySwing = [new Set(), new Set()];
  let fightSeen = 0;
  let resultTick = null;

  for (let tick = 1; tick <= ticks; tick += 1) {
    const inputs = { 0: withNoise(rng, wanderers[0](tick, state)), 1: withNoise(rng, wanderers[1](tick, state)) };
    const before = state.fighters.map((f) => ({
      x: f.x,
      y: f.y,
      health: f.health, armor: f.armor, streak: f.streak,
      rolling: f.roll.active && f.roll.elapsed + 1 < f.rollTicks,
      alive: f.alive,
      aim: f.aim,
      flashLeft: f.flashLeft,
      hitReactLeft: f.hitReactLeft,
      knockback: f.knockback === null ? null : { ...f.knockback },
    }));
    const resultBefore = state.result && { ...state.result };
    const events = step(state, inputs);
    const where = `seed ${seed}, tick ${tick}`;
    const [a, b] = state.fighters;
    const rolling = before.map((old, i) => old.rolling || events.some(e => e.type === 'roll' && e.id === i));

    assert.equal(state.tick, tick, where);
    for (const e of events) {
      assert.ok(KNOWN_EVENTS.has(e.type), `${where}: unknown event ${e.type}`);
      assert.equal(e.tick, tick, `${where}: event ${e.type} has tick ${e.tick}`);
    }
    const ranks = events.map(eventRank);
    assert.deepStrictEqual(ranks, [...ranks].sort((x, y) => x - y), `${where}: event order ${events.map((e) => e.type)}`);

    // 2.10 step 3: the countdown.
    assert.equal(state.countdownLeft, Math.max(0, countdownTicks - tick), `${where}: countdownLeft`);
    const fights = events.filter((e) => e.type === 'fight').length;
    fightSeen += fights;
    assert.equal(fights, tick === countdownTicks ? 1 : 0, `${where}: fight event`);
    const frozen = tick < countdownTicks;
    if (frozen) {
      assert.deepStrictEqual(events, [], `${where}: an event during the countdown`);
      state.fighters.forEach((f, i) => {
        assert.ok(f.x === before[i].x && f.y === before[i].y, `${where}: fighter ${i} moved during the countdown`);
        assert.equal(f.swing.count, 0);
        const s = sanitise(inputs[i], before[i].aim);
        assert.ok(angleGap(f.aim, s.aim) < 1e-9, `${where}: fighter ${i} aim during the countdown`);
        assert.strictEqual(f.attackHeld, s.attack, `${where}: fighter ${i} attackHeld during the countdown`);
      });
    }

    for (const f of state.fighters) {
      const who = `${where}, fighter ${f.id}`;
      assertSwingShape(f, who);
      // 2.1 shore hold; 2.4 health; 2.8 life.
      const old = before[f.id];
      assert.equal(f.inWater, radial(f) > CONFIG.arena.grassRadius);
      if (f.alive) assert.ok(radial(f) <= CONFIG.arena.grassRadius);
      if (f.alive && (!old.knockback || resultBefore)) assert.ok(radial(f) <= Math.max(HOLD, radial(old)) + EPS, `${who}: beyond the shore hold (${radial(f)})`);
      assert.ok(Number.isInteger(f.health) && f.health >= 0 && f.health <= f.maxHealth, `${who}: health ${f.health}`);
      assert.equal(f.maxArmor, CONFIG.classes[f.classId].armor, who);
      assert.ok(Number.isInteger(f.armor) && f.armor >= 0 && f.armor <= old.armor && f.armor <= f.maxArmor, who);
      assert.ok(f.health > 0 || f.armor === 0, who);
      assert.ok(f.health <= before[f.id].health, `${who}: health went up`);
      assert.strictEqual(f.alive, f.health > 0 && !f.inWater, `${who}: alive with health ${f.health}`);
      assert.strictEqual(f.defeatedAtTick === null, f.alive, `${who}: defeatedAtTick ${f.defeatedAtTick}`);
      if (!before[f.id].alive) {
        if (!old.knockback) assert.ok(f.x === before[f.id].x && f.y === before[f.id].y, `${who}: a defeated fighter moved`);
        assert.strictEqual(f.alive, false, `${who}: came back to life`);
        assert.ok(f.aim === before[f.id].aim, `${who}: a defeated fighter turned`);
      }
      if (!f.alive) {
        assert.equal(f.swing.phase, 'ready', `${who}: a defeated fighter is swinging`);
        if (!f.inWater) assert.equal(f.knockback, null);
        assert.equal(f.roll.active, false);
        assert.equal(f.rollHeld, false);
        assert.equal(f.rollBufferLeft, 0);
        assert.strictEqual(f.moving, false);
        assert.strictEqual(f.attackHeld, false);
        assert.equal(f.bufferLeft, 0);
        // Defeat clears velocity immediately. Later plunge ticks record their own displacement.
        assert.equal(f.vx, old.alive ? 0 : (f.x - old.x) * CONFIG.tickRate);
        assert.equal(f.vy, old.alive ? 0 : (f.y - old.y) * CONFIG.tickRate);
      } else if (!frozen) {
        // 6.2 sanitising and 2.6 aim lock for living fighters on live ticks.
        const s = sanitise(inputs[f.id], before[f.id].aim);
        assert.strictEqual(f.attackHeld, s.attack, `${who}: attackHeld`);
        assert.strictEqual(f.moving, !old.knockback && !rolling[f.id] && (s.mx !== 0 || s.my !== 0), `${who}: moving`);
        const locked = f.swing.phase === 'windup' || f.swing.phase === 'active';
        assert.ok(angleGap(f.aim, rolling[f.id] ? f.roll.angle : locked ? f.swing.angle : s.aim) < 1e-9, `${who}: aim ${f.aim} (${f.swing.phase})`);
        assert.ok(Math.abs(f.vx - (f.x - before[f.id].x) * CONFIG.tickRate) < 1e-6, `${who}: vx`);
        assert.ok(Math.abs(f.vy - (f.y - before[f.id].y) * CONFIG.tickRate) < 1e-6, `${who}: vy`);
      }
      // 2.7 knockback record.
      if (f.knockback !== null) {
        const k = f.knockback;
        assert.deepStrictEqual(Object.keys(k).sort(), ['dirX', 'dirY', 'distance', 'k', 'total']);
        assert.ok(Number.isInteger(k.k) && k.k >= 0 && k.k < k.total, `${who}: knockback.k ${k.k}`);
        const push = timing(CONFIG, classes[1 - f.id]);
        assert.equal(k.total, f.inWater ? tk(CONFIG.water.plungeTime) : push.KNOCK);
        assert.ok(Math.abs(Math.hypot(k.dirX, k.dirY) - 1) < 1e-9, `${who}: knockback direction is not a unit vector`);
      }
    }

    // 2.5: bodies are solid again on the tick a roll ends.
    if (a.alive && b.alive && !rolling.some(Boolean)) {
      const gap = dist(a, b);
      if (radial(a) < HOLD - 2 && radial(b) < HOLD - 2) assert.ok(gap >= FIGHTER_CONTACT - EPS, `${where}: fighters overlap (${gap})`);
      else if (gap < FIGHTER_CONTACT - EPS) {
        checkSeparation(before, state.fighters, inputs, where);
        if (dist(...before) >= FIGHTER_CONTACT - 1) assert.ok(gap > FIGHTER_CONTACT - 1, where);
      }
      if (gap < FIGHTER_CONTACT + 60) totals.closeTicks += 1;
    }

    // 2.6: swings.
    for (const e of events.filter((x) => x.type === 'swing')) {
      const f = state.fighters[e.id];
      assert.ok(tick - lastSwing[e.id] >= f.swingTicks, `${where}: fighter ${e.id} swing starts only ${tick - lastSwing[e.id]} ticks apart`);
      lastSwing[e.id] = tick;
      swingCount[e.id] += 1;
      hitBySwing[e.id] = new Set();
      assert.equal(resultBefore, null, `${where}: a swing started after the result`);
      assert.ok(before[e.id].alive, `${where}: a defeated fighter started a swing`);
      // A fighter defeated on the tick it started a swing has that swing cancelled; its record is checked elsewhere.
      if (f.alive) assert.ok(angleGap(e.angle, f.swing.angle) < 1e-9, `${where}: swing event angle`);
      assertAngleStored(e.angle, `${where} swing event angle`);
      totals.swings += 1;
    }
    state.fighters.forEach((f, i) => assert.equal(f.swing.count, swingCount[i], `${where}: fighter ${i} swing.count`));

    // 2.6 / 2.7 / 2.4: hits.
    const hits = events.filter((e) => e.type === 'hit');
    assert.deepStrictEqual(hits.map((h) => h.attackerId), hits.map((h) => h.attackerId).sort(), `${where}: hits not in ascending attacker id`);
    for (const hit of hits) {
      const attacker = state.fighters[hit.attackerId];
      const target = state.fighters[hit.targetId];
      assert.ok(hit.attackerId !== hit.targetId, `${where}: a fighter hit itself`);
      assert.equal(resultBefore, null, `${where}: a hit after the result`);
      assert.ok(before[hit.attackerId].alive && before[hit.targetId].alive, `${where}: a hit by or on a defeated fighter`);
      assert.ok(!hitBySwing[hit.attackerId].has(hit.targetId), `${where}: a second hit from the same swing`);
      hitBySwing[hit.attackerId].add(hit.targetId);
      assert.equal(hit.damage, Math.max(0, attacker.baseDamage * hit.power), `${where}: damage`);
      const powered = checkPower(attacker, before[attacker.id].streak, hit);
      if (target.alive) {
        const kit = CONFIG.kits[attacker.classId];
        assert.equal(target.knockback.distance, kit.knockback.distance * (powered ? kit.combo.knockbackFactor : 1));
      }
      const { health, armor } = before[hit.targetId];
      const absorbed = Math.min(armor, hit.damage);
      assert.equal(hit.absorbed, absorbed, where);
      assert.equal(hit.targetArmor, armor - absorbed, where);
      assert.equal(target.armor, hit.targetArmor, where);
      assert.equal(hit.targetHealth, Math.max(0, health - (hit.damage - absorbed)), `${where}: targetHealth`);
      assert.equal(target.health, hit.targetHealth, `${where}: target health`);
      assert.ok(Math.abs(hit.x - target.x) < 1e-9 && Math.abs(hit.y - target.y) < 1e-9, `${where}: hit position`);
      const direction = dist(attacker, target) === 0 ? attacker.swing.angle : Math.atan2(target.y - attacker.y, target.x - attacker.x);
      assert.ok(angleGap(hit.angle, direction) < 1e-9, `${where}: hit angle`);
      assertAngleStored(hit.angle, `${where} hit.angle`);
      assert.ok(angleGap(target.lastHitAngle, direction) < 1e-9, `${where}: lastHitAngle`);
      assert.equal(target.flashLeft, T.FLASH, `${where}: flashLeft on the hit tick`);
      assert.equal(target.hitReactLeft, T.REACT, `${where}: hitReactLeft on the hit tick`);
      if (attacker.alive) assert.equal(attacker.swing.phase, 'active', `${where}: a hit outside the hit window`);
      if (target.alive) {
        assert.ok(target.knockback !== null && target.knockback.k === 0, `${where}: knockback not started by the hit`);
        assert.ok(Math.abs(target.knockback.dirX - Math.cos(direction)) < 1e-9 && Math.abs(target.knockback.dirY - Math.sin(direction)) < 1e-9, `${where}: knockback direction`);
      }
      const check = hitTest(attacker, attacker.swing.angle, target, target.radius);
      if (attacker.alive && check.margin > 1e-6) {
        assert.ok(check.hit, `${where}: a hit although the formula of 2.6 says miss`);
        totals.hitChecks += 1;
      }
      totals.hits += 1;
    }
    // No hit although the formula says hit: only checked while both live and no result exists.
    if (!frozen && resultBefore === null && state.result === null) {
      for (const [attacker, target] of [
        [a, b],
        [b, a],
      ]) {
        if (attacker.swing.phase !== 'active' || attacker.swing.hitIds.includes(target.id)) continue;
        const check = hitTest(attacker, attacker.swing.angle, target, target.radius);
        if (check.margin > 1e-6) {
          assert.ok(!check.hit, `${where}: fighter ${attacker.id} did not hit although the formula of 2.6 says hit`);
          totals.missChecks += 1;
        }
      }
    }
    state.fighters.forEach((f, i) => {
      if (f.swing.phase !== 'ready') assert.deepStrictEqual([...f.swing.hitIds].sort(), [...hitBySwing[i]].sort(), `${where}: fighter ${i} hitIds`);
    });

    // 2.10 steps 2 to 5 against the reference model, fighter by fighter.
    state.fighters.forEach((f, i) => {
      const who = `${where}, fighter ${i}`;
      const hitNow = hits.some((h) => h.targetId === i);
      // Step 2: the two display timers count down on every tick, also for a defeated fighter and during the countdown.
      if (!hitNow) {
        assert.equal(f.armor, before[i].armor, who);
        assert.equal(f.health, before[i].health, who);
        assert.equal(f.flashLeft, Math.max(0, before[i].flashLeft - 1), `${who}: flashLeft`);
        assert.equal(f.hitReactLeft, Math.max(0, before[i].hitReactLeft - 1), `${who}: hitReactLeft`);
      }
      if (!before[i].alive) return;
      // Step 4: press buffer, swing machine, aim lock, swing start.
      const model = models[i];
      const sane = model.tick(inputs[i], { frozen, canStart: resultBefore === null, pushed: !!before[i].knockback });
      assert.equal(rolling[i], !!model.rollLeft);
      if (hitNow && model.rollLeft) {
        model.rollLeft = 0;
        model.cooldown = timing(CONFIG, f.classId).PAUSE;
      }
      const fellNow = !f.alive;
      if (fellNow) model.defeat();
      checkRoll(model, f, events, who);
      assert.equal(f.swing.phase, model.phase, `${who}: swing.phase`);
      assert.equal(f.swing.elapsed, model.elapsed, `${who}: swing.elapsed`);
      assert.equal(f.swing.count, model.count, `${who}: swing.count`);
      assert.equal(f.bufferLeft, model.bufferLeft, `${who}: bufferLeft`);
      assert.strictEqual(f.attackHeld, model.attackHeld, `${who}: attackHeld`);
      assert.ok(angleGap(f.aim, model.aim) < 1e-9, `${who}: aim ${f.aim}, expected ${model.aim}`);
      if (!fellNow) assert.ok(angleGap(f.swing.angle, model.angle) < 1e-9, `${who}: swing.angle ${f.swing.angle}, expected ${model.angle}`);
      assert.equal(events.filter((e) => e.type === 'swing' && e.id === i).length, model.started ? 1 : 0, `${who}: swing event`);
      if (frozen || fellNow) return;
      // 2.7: the knockback record advances by one displacement per tick unless a new hit replaced it.
      const kb = before[i].knockback;
      if (!hitNow) {
        const expected = kb === null || kb.k + 1 >= kb.total ? null : { ...kb, k: kb.k + 1 };
        assert.deepStrictEqual(f.knockback, expected, `${who}: knockback record`);
      }
      // Step 5: own movement or the knockback displacement, exact when nothing can be in the way.
      const other = 1 - i;
      const clearOfOther = !before[other].alive || dist(before[i], before[other]) > FIGHTER_CONTACT + 20;
      if (!rolling[i] && clearOfOther && Math.hypot(before[i].x, before[i].y) < HOLD - 10) {
        const locked = model.phase === 'windup' || model.phase === 'active';
        const stepLength = STEP * (locked ? CONFIG.kits[f.classId].swing.moveFactor : 1);
        let dx = sane.mx * stepLength;
        let dy = sane.my * stepLength;
        if (kb !== null) {
          const offset = (kb.distance * 2 * (kb.total - kb.k)) / (kb.total * (kb.total + 1));
          dx = kb.dirX * offset;
          dy = kb.dirY * offset;
          totals.knockMoves += 1;
        }
        assert.ok(Math.abs(f.x - before[i].x - dx) < 1e-9, `${who}: dx ${f.x - before[i].x}, expected ${dx}`);
        assert.ok(Math.abs(f.y - before[i].y - dy) < 1e-9, `${who}: dy ${f.y - before[i].y}, expected ${dy}`);
        totals.freeMoves += 1;
      }
    });

    // 2.8: defeat and result.
    const defeats = events.filter((e) => e.type === 'defeat');
    const fallen = state.fighters.filter((f) => !f.alive && before[f.id].alive).map((f) => f.id);
    assert.deepStrictEqual(defeats.map((e) => e.id), fallen, `${where}: defeat events`);
    assert.deepEqual(events.filter(e => e.type === 'splash'), fallen.filter(i => state.fighters[i].inWater)
      .map(id => ({ type: 'splash', tick, id, x: state.fighters[id].x, y: state.fighters[id].y })));
    assert.ok(!events.some(e => e.type === 'dummyBroken' || e.type === 'dummyReset'));
    for (const id of fallen) assert.equal(state.fighters[id].defeatedAtTick, tick);
    const results = events.filter((e) => e.type === 'result');
    if (fallen.length > 0) {
      const expected = fallen.length === 2 ? { winnerId: null, reason: 'draw' } : { winnerId: 1 - fallen[0], reason: state.fighters[fallen[0]].inWater ? 'ringout' : 'ko' };
      assert.deepStrictEqual(state.result, expected, `${where}: result`);
      assert.deepStrictEqual(results, [{ type: 'result', tick, ...expected }], `${where}: result event`);
      resultTick = tick;
      totals.results += 1;
    } else {
      assert.equal(results.length, 0, `${where}: a result event without a defeat`);
      assert.deepStrictEqual(state.result, resultBefore, `${where}: the result changed`);
    }
    if (resultBefore !== null) {
      assert.equal(events.length, 0, `${where}: events after the result: ${events.map((e) => e.type)}`);
    }
    assert.equal(state.dummy, null);
    assert.equal(state.stats, null);
    if (tick % 97 === 0) assertPlainJson(state, `state (${where})`);
  }
  assert.equal(fightSeen, ticks >= countdownTicks && countdownTicks > 0 ? 1 : 0, `seed ${seed}: fight events`);
  return { ...totals, resultTick, result: state.result };
}

for (const [seed, classes] of [
  [2001, ['knight', 'barbarian']],
  [2002, ['barbarian', 'knight']],
  [2003, ['knight', 'knight']],
  [2004, ['barbarian', 'barbarian']],
  [2005, ['knight', 'barbarian']],
  [2006, ['knight', 'knight']],
]) {
  test(`K9 duel, ${classes.join(' vs ')}, seed ${seed}: 5000 pseudo-random ticks keep every rule of sections 2.1 to 2.13`, () => {
    const totals = playDuel(seed, 5000, classes, 0.5);
    // A longer reach can end this duel early. Keep the same coverage by
    // checking another full match if the first one was too short.
    if (totals.result && (totals.swings < 10 || totals.closeTicks < 50 || totals.freeMoves < 300)) {
      const extra = playDuel(seed + 100, 5000, classes, 0.5);
      for (const key of ['swings', 'closeTicks', 'freeMoves']) totals[key] += extra[key];
    }
    assert.ok(totals.swings >= 10, `swings: ${totals.swings}`);
    assert.ok(totals.closeTicks >= 50, `ticks with the fighters close: ${totals.closeTicks}`);
    assert.ok(totals.freeMoves >= 300, `movements checked exactly: ${totals.freeMoves}`);
  });
}

test('K9 additional seeded attacks and rolls across all four pairings', () => {
  for (const left of Object.keys(CONFIG.kits)) {
    for (const right of Object.keys(CONFIG.kits)) {
      for (let seed = 2200; seed < 2208; seed++) playDuel(seed, 1200, [left, right], 0);
    }
  }
});

test('2 duel: the pseudo-random duels together contain many hits, checked hits and misses, and at least two results', () => {
  let hits = 0;
  let hitChecks = 0;
  let missChecks = 0;
  let results = 0;
  let knockMoves = 0;
  for (const [seed, classes] of [
    [2001, ['knight', 'barbarian']],
    [2003, ['knight', 'knight']],
    [2005, ['knight', 'barbarian']],
    [2006, ['knight', 'knight']],
  ]) {
    const totals = playDuel(seed, 5000, classes, 0.5);
    knockMoves += totals.knockMoves;
    hits += totals.hits;
    hitChecks += totals.hitChecks;
    missChecks += totals.missChecks;
    results += totals.results;
  }
  assert.ok(hits >= 20, `hits: ${hits}`);
  assert.ok(hitChecks >= 20, `hits checked against the formula: ${hitChecks}`);
  assert.ok(missChecks >= 20, `misses checked against the formula: ${missChecks}`);
  assert.ok(results >= 2, `results: ${results}`);
  assert.ok(knockMoves >= 20, `knockback displacements checked exactly: ${knockMoves}`);
});

test('2 duel with the default 3 s countdown: the same rules hold from tick 1 through the fight', () => {
  const totals = playDuel(2101, 3000, ['barbarian', 'knight'], undefined);
  assert.ok(totals.swings >= 5, `swings: ${totals.swings}`);
});

// With the same kit, only class stats and names differ.
const matching = structuredClone(CONFIG);
matching.kits.barbarian = structuredClone(matching.kits.knight);
// Keep this comparison on the island for the whole trace.
matching.arena.grassRadius = 10000;
// ---- 2.3 ------------------------------

const CLASS_FIELDS = ['classId', 'name', 'health', 'maxHealth', 'baseDamage', 'armor', 'maxArmor'];

function withoutClassFields(fighter) {
  const rest = { ...fighter };
  for (const key of CLASS_FIELDS) delete rest[key];
  return rest;
}

function withoutDamage(event) {
  const { damage, absorbed, targetArmor, targetHealth, ...rest } = event;
  return rest;
}

test('2.3 with matching kits in a duel with damage, armor and remaining health excluded, the same inputs give a Knight pair and a Barbarian pair the same positions, swings, knockbacks, timers and events', () => {
  // Health is raised by the test so that nobody falls and the two fights stay comparable for 3000 ticks.
  const make = (classId) => {
    const state = createDuel({ fighters: [{ classId }, { classId }], countdown: 0.5 }, matching);
    for (const f of state.fighters) {
      f.health = 100000;
      f.maxHealth = 100000;
    }
    return state;
  };
  const knights = make('knight');
  const barbarians = make('barbarian');
  const rng = mulberry32(3001);
  const players = [makeWanderer(rng, 0, (s) => s.fighters[1]), makeWanderer(rng, 1, (s) => s.fighters[0])];
  let hits = 0;
  let knockbackTicks = 0;
  for (let tick = 1; tick <= 3000; tick += 1) {
    const inputs = { 0: players[0](tick, knights), 1: players[1](tick, knights) };
    const eventsK = step(knights, inputs, matching);
    const eventsB = step(barbarians, JSON.parse(JSON.stringify(inputs)), matching);
    assert.deepStrictEqual(eventsB.map(withoutDamage), eventsK.map(withoutDamage), `events of tick ${tick}`);
    for (const e of eventsK.filter((x) => x.type === 'hit')) {
      assert.equal(e.damage, 10, 'Knight → Knight');
      hits += 1;
    }
    for (const e of eventsB.filter((x) => x.type === 'hit')) assert.equal(e.damage, 15, 'Barbarian → Barbarian');
    assert.deepStrictEqual(barbarians.fighters.map(withoutClassFields), knights.fighters.map(withoutClassFields), `fighter records after tick ${tick}`);
    if (knights.fighters.some((f) => f.knockback !== null)) knockbackTicks += 1;
  }
  assert.ok(hits >= 20, `hits: ${hits}`);
  assert.ok(knockbackTicks >= 100, `ticks with a knockback in progress: ${knockbackTicks}`);
});

test('2.3 with matching kits in training with an unbroken dummy, the same inputs give a Knight and a Barbarian the same movement, swings and hit ticks', () => {
  // The dummy health is raised by the test so that it never breaks and both sessions stay comparable.
  const make = (classId) => {
    const state = createTraining({ classId }, matching);
    state.dummy.health = 100000;
    state.dummy.maxHealth = 100000;
    return state;
  };
  const knight = make('knight');
  const barbarian = make('barbarian');
  const rng = mulberry32(3002);
  const player = makeWanderer(rng, 0, (s) => s.dummy);
  let hits = 0;
  for (let tick = 1; tick <= 3000; tick += 1) {
    const inputs = { 0: player(tick, knight) };
    const eventsK = step(knight, inputs, matching);
    const eventsB = step(barbarian, JSON.parse(JSON.stringify(inputs)), matching);
    assert.deepStrictEqual(eventsB.map(withoutDamage), eventsK.map(withoutDamage), `events of tick ${tick}`);
    for (const e of eventsK.filter((x) => x.type === 'hit')) {
      assert.equal(e.damage, 10, 'Knight on armor 0');
      hits += 1;
    }
    for (const e of eventsB.filter((x) => x.type === 'hit')) assert.equal(e.damage, 15, 'Barbarian on armor 0');
    assert.deepStrictEqual(withoutClassFields(barbarian.fighters[0]), withoutClassFields(knight.fighters[0]), `fighter record after tick ${tick}`);
    const { health: healthK, ...dummyK } = knight.dummy;
    const { health: healthB, ...dummyB } = barbarian.dummy;
    assert.deepStrictEqual(dummyB, dummyK, `dummy record after tick ${tick}`);
    assert.equal(100000 - healthK, 10 * hits);
    assert.equal(100000 - healthB, 15 * hits);
  }
  assert.ok(hits >= 10, `hits: ${hits}`);
  assert.deepStrictEqual(knight.stats, { lastHit: 10, totalDamage: 10 * hits, hitCount: hits });
  assert.deepStrictEqual(barbarian.stats, { lastHit: 15, totalDamage: 15 * hits, hitCount: hits });
});
