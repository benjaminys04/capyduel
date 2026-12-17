// Topic 13: defeat and results (SPEC 2.7 "simultaneous within a tick", 2.8, 4.2, 4.3, 2.10 steps 7 and 8).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import {
  assertAngle,
  assertClose,
  assertDeepClose,
  assertEvents,
  assertPlainJson,
  hitSeries,
  chase,
  duelAt,
  frame,
  jsonCopy,
  ofType,
  only,
  runTicks,
  runToTick,
  tapOn,
  ticksOf,
  timing,
  trainingAt,
} from './helpers.js';

const T = timing(CONFIG, 'barbarian');
const HIT_TICK = 1 + T.W;
const STEP = CONFIG.fighter.moveSpeed / CONFIG.tickRate;

/** Barbarian (fighter 0) taps on tick 1 and lands the blow on the first active tick on a Barbarian with `health` left. */
function knockOut(health = 10) {
  const state = duelAt('barbarian', 'barbarian');
  state.fighters[1].health = health;
  const events = runTicks(state, HIT_TICK, only(0, tapOn([1], 0)));
  return { state, events, last: events.filter((e) => e.tick === HIT_TICK) };
}

/**
 * Both Barbarians swing on tick 1 and trade blows on the first active tick. The victim (fighter 1, 10 health) is also walking,
 * holding attack, and has a fresh buffered press, so every field that defeat must reset is set.
 */
function busyVictim() {
  const state = duelAt('barbarian', 'barbarian');
  state.fighters[1].health = 10;
  const inputs = (tick) => ({
    0: frame({ aim: 0, attack: tick === 1 }),
    1: frame({ aim: Math.PI, attack: tick !== HIT_TICK - 3, roll: tick >= HIT_TICK - 2, moveY: 1 }),
  });
  const before = runToTick(state, HIT_TICK - 1, inputs);
  const snapshot = jsonCopy(state.fighters[1]);
  const events = runTicks(state, 1, inputs);
  return { state, before, snapshot, events, inputs };
}

test('2.8 a fighter whose health reaches 0 is defeated on that tick: alive false, defeatedAtTick = tick, a defeat event', () => {
  const { state, last } = knockOut(10);
  const loser = state.fighters[1];
  assert.equal(loser.health, 0);
  assert.strictEqual(loser.alive, false);
  assert.equal(loser.defeatedAtTick, HIT_TICK);
  assertEvents(ofType(last, 'defeat'), [{ type: 'defeat', tick: HIT_TICK, id: 1 }]);
  assert.strictEqual(state.fighters[0].alive, true);
  assert.equal(state.fighters[0].defeatedAtTick, null);
});

test('2.8 health reaching exactly 0 defeats (15 health, 15 damage); 1 health left does not', () => {
  const exact = knockOut(15);
  assert.equal(exact.state.fighters[1].health, 0);
  assert.strictEqual(exact.state.fighters[1].alive, false);
  assert.deepStrictEqual(exact.state.result, { winnerId: 0, reason: 'ko' });

  const survivor = knockOut(16);
  assert.equal(survivor.state.fighters[1].health, 1);
  assert.strictEqual(survivor.state.fighters[1].alive, true);
  assert.equal(survivor.state.fighters[1].defeatedAtTick, null);
  assert.equal(survivor.state.result, null);
  assert.equal(ofType(survivor.events, 'defeat').length, 0);
  assert.equal(ofType(survivor.events, 'result').length, 0);
});

test('2.8 the scenario for the reset fields: just before the blow the victim is swinging, walking, holding attack and has a buffered press', () => {
  const { snapshot } = busyVictim();
  assert.equal(snapshot.swing.phase, 'windup');
  assert.equal(snapshot.swing.elapsed, T.W - 1);
  assert.strictEqual(snapshot.attackHeld, true);
  assert.equal(snapshot.bufferLeft, T.BUFFER - 1, 'pressed again before the hit');
  assert.strictEqual(snapshot.moving, true);
  assert.ok(Math.abs(snapshot.vy) > 1);
});

test('2.8 defeat cancels the swing and resets knockback, vx, vy, bufferLeft, attackHeld and moving', () => {
  // SPEC 2.8 preserves angle and count when defeat cancels a swing.
  const { state, events } = busyVictim();
  assert.deepStrictEqual(events.map((e) => e.type), ['hit', 'hit', 'defeat', 'result']);
  const loser = state.fighters[1];
  assert.strictEqual(loser.alive, false);
  assert.equal(loser.defeatedAtTick, HIT_TICK);
  assertDeepClose(loser.swing, { phase: 'ready', elapsed: 0, angle: Math.PI, hitIds: [], count: 1 }, 1e-9, 'swing');
  assert.equal(loser.knockback, null, 'the killing blow leaves no knockback');
  assertClose(loser.vx, 0, 0, 'vx');
  assertClose(loser.vy, 0, 0, 'vy');
  assert.equal(loser.bufferLeft, 0);
  assert.equal(loser.rollBufferLeft, 0);
  assert.equal(loser.rollHeld, false);
  assert.strictEqual(loser.attackHeld, false);
  assert.strictEqual(loser.moving, false);
  assert.equal(loser.health, 0);
});

test('2.8 defeat changes only what the rule lists: position, aim, class numbers, swing angle and count stay as they were', () => {
  // The record of the victim one tick before the blow, with the changes on the impact tick:
  // its own movement of that tick (alive and swinging in step 5), the blow (2.7) and the defeat (2.8).
  const { state, snapshot } = busyVictim();
  const attacker = state.fighters[0];
  const expected = jsonCopy(snapshot);
  expected.y += (STEP * CONFIG.kits[snapshot.classId].swing.moveFactor);
  expected.health = 0;
  expected.alive = false;
  expected.defeatedAtTick = HIT_TICK;
  expected.swing = { ...snapshot.swing, phase: 'ready', elapsed: 0, hitIds: [] };
  expected.knockback = null;
  expected.vx = 0;
  expected.vy = 0;
  expected.bufferLeft = 0;
  expected.attackHeld = false;
  expected.streak = 1;
  expected.rollBufferLeft = 0;
  expected.rollHeld = false;
  expected.moving = false;
  expected.flashLeft = T.FLASH;
  expected.hitReactLeft = T.REACT;
  expected.lastHitAngle = Math.atan2(expected.y - attacker.y, expected.x - attacker.x);
  assertDeepClose(jsonCopy(state.fighters[1]), expected, 1e-9, 'defeated fighter');
  assertAngle(state.fighters[1].aim, Math.PI, 'the aim it had when it fell');
  assertClose(state.fighters[1].x, 40, 1e-9, 'x');
});

test('2.8 the killing blow still flashes: flashLeft 7, hitReactLeft 15 and lastHitAngle are set, and both keep counting down', () => {
  const { state } = busyVictim();
  const loser = state.fighters[1];
  assert.equal(loser.flashLeft, 7);
  assert.equal(loser.hitReactLeft, 15);
  assertAngle(loser.lastHitAngle, Math.atan2(loser.y - state.fighters[0].y, loser.x - state.fighters[0].x), 'lastHitAngle');
  for (let n = 1; n <= 20; n += 1) {
    runTicks(state, 1, {});
    assert.equal(loser.flashLeft, Math.max(0, 7 - n), `flashLeft ${n} ticks after the defeat`);
    assert.equal(loser.hitReactLeft, Math.max(0, 15 - n), `hitReactLeft ${n} ticks after the defeat`);
  }
});

test('2.8 a defeated fighter is defeated once: no second defeat or result event, and it never comes back', () => {
  const { state } = knockOut(10);
  const events = runTicks(state, 300, { 0: frame({ aim: 0, attack: true, moveY: 1 }), 1: frame({ aim: 1, attack: true, moveX: 1 }) });
  assert.equal(ofType(events, 'defeat').length, 0);
  assert.equal(ofType(events, 'result').length, 0);
  assert.strictEqual(state.fighters[1].alive, false);
  assert.equal(state.fighters[1].defeatedAtTick, HIT_TICK);
  assert.equal(state.fighters[1].health, 0);
  assert.deepStrictEqual(state.result, { winnerId: 0, reason: 'ko' });
});

test('2.8 a defeated fighter ignores input: no movement, no aim change, no swing, no press', () => {
  const { state } = knockOut(10);
  const frozen = jsonCopy(state.fighters[1]);
  const events = [];
  for (let n = 1; n <= 80; n += 1) {
    events.push(
      ...runTicks(state, 1, { 1: frame({ aim: 1.3 + n * 0.1, attack: n % 3 !== 0, moveX: Math.cos(n), moveY: Math.sin(n) }) }),
    );
    const now = jsonCopy(state.fighters[1]);
    // Only the two display timers may still change (they count down).
    now.flashLeft = frozen.flashLeft;
    now.hitReactLeft = frozen.hitReactLeft;
    assert.deepStrictEqual(now, frozen, `the defeated fighter changed ${n} ticks after its defeat`);
  }
  assert.deepStrictEqual(events, []);
});

test('2.8 a defeated fighter cannot hit: its swing in windup when it fell never lands', () => {
  const state = duelAt('barbarian', 'barbarian');
  state.fighters[1].health = 10;
  const inputs = (tick) => ({
    0: frame({ aim: 0, attack: tick === 1 }),
    1: frame({ aim: Math.PI, attack: tick >= 5 }),
  });
  const events = runToTick(state, 80, inputs);
  assert.deepStrictEqual(ticksOf(events, 'swing'), [1, 5]);
  assert.deepStrictEqual(ofType(events, 'hit').map((h) => [h.tick, h.attackerId, h.targetId]), [[HIT_TICK, 0, 1]]);
  assert.equal(state.fighters[0].health, 100, 'the fallen fighter would have struck later');
  assert.equal(state.fighters[1].swing.phase, 'ready');
  assert.equal(state.fighters[1].swing.elapsed, 0);
});

test('2.8 / 2.10 step 8 outside a duel: a training fighter at 0 health is defeated, emits no result and can no longer hit the dummy', () => {
  // Training has no incoming hits, so the test sets health to 0 before the next defeat check.
  // This isolates "a defeated fighter cannot hit" from "no hit is applied once a result is set".
  const state = trainingAt('knight', -80, 0);
  runToTick(state, 5, only(0, tapOn([1])));
  assert.equal(state.fighters[0].swing.phase, 'windup');
  state.fighters[0].health = 0;
  const events = runTicks(state, 1, only(0, frame({ aim: 0, attack: true, moveX: 1 })));
  assertEvents(events, [{ type: 'defeat', tick: 6, id: 0 }]);
  const f = state.fighters[0];
  assert.strictEqual(f.alive, false);
  assert.equal(f.defeatedAtTick, 6);
  assertDeepClose(f.swing, { phase: 'ready', elapsed: 0, angle: 0, hitIds: [], count: 1 }, 1e-9, 'swing');
  assert.strictEqual(f.attackHeld, false);
  assert.strictEqual(f.moving, false);
  assert.equal(state.result, null);
  const later = runTicks(state, 120, only(0, frame({ aim: 0, attack: true })));
  assert.deepStrictEqual(later, []);
  assert.equal(state.dummy.health, 100);
  assert.deepStrictEqual(state.stats, { lastHit: null, totalDamage: 0, hitCount: 0 });
});

// ---- results ----------------------------------------------------------------------------------

test('2.8 a win: state.result is { winnerId: 0, reason: "ko" } and a result event is emitted on the defeat tick', () => {
  const { state, events, last } = knockOut(10);
  assert.deepStrictEqual(state.result, { winnerId: 0, reason: 'ko' });
  assertEvents(last, [
    { type: 'hit', power: 1, streak: 1, tick: HIT_TICK, attackerId: 0, targetId: 1, damage: 15, absorbed: 0, targetArmor: 0, targetHealth: 0, x: 40, y: 0, angle: 0 },
    { type: 'defeat', tick: HIT_TICK, id: 1 },
    { type: 'result', tick: HIT_TICK, winnerId: 0, reason: 'ko' },
  ]);
  assert.equal(ofType(events, 'result').length, 1);
});

test('2.8 no result exists before the defeat tick', () => {
  const state = duelAt('barbarian', 'barbarian');
  state.fighters[1].health = 10;
  const events = runTicks(state, HIT_TICK - 1, only(0, tapOn([1], 0)));
  assert.equal(state.result, null);
  assert.equal(ofType(events, 'result').length, 0);
});

test('2.8 the other fighter wins: when fighter 0 falls the winner is fighter 1', () => {
  const state = duelAt('knight', 'barbarian');
  state.fighters[0].armor = 0;
  state.fighters[0].health = 5;
  const events = runTicks(state, HIT_TICK, only(1, tapOn([1], Math.PI)));
  assert.deepStrictEqual(state.result, { winnerId: 1, reason: 'ko' });
  assertEvents(events.filter((e) => e.tick === HIT_TICK), [
    { type: 'hit', power: 1, streak: 1, tick: HIT_TICK, attackerId: 1, targetId: 0, damage: 15, absorbed: 0, targetArmor: 0, targetHealth: 0, x: -40, y: 0, angle: Math.PI },
    { type: 'defeat', tick: HIT_TICK, id: 0 },
    { type: 'result', tick: HIT_TICK, winnerId: 1, reason: 'ko' },
  ]);
  assert.strictEqual(state.fighters[0].alive, false);
  assert.strictEqual(state.fighters[1].alive, true);
});

test('2.7 hits within a tick are simultaneous: the victim of a killing blow still lands its own blow of that tick', () => {
  const { state, events } = busyVictim();
  const hits = ofType(events, 'hit');
  assert.deepStrictEqual(hits.map((h) => [h.attackerId, h.targetId, h.damage, h.targetHealth]), [
    [0, 1, 15, 0],
    [1, 0, 15, 85],
  ]);
  assert.equal(state.fighters[0].health, 85);
  assert.deepStrictEqual(state.result, { winnerId: 0, reason: 'ko' });
});

test('2.7 simultaneous hits with the roles swapped: fighter 0 falls and its blow of the same tick still counts', () => {
  const state = duelAt('barbarian', 'barbarian');
  state.fighters[0].health = 10;
  const events = runTicks(state, HIT_TICK, (tick) => ({
    0: frame({ aim: 0, attack: tick === 1 }),
    1: frame({ aim: Math.PI, attack: tick === 1 }),
  }));
  assert.deepStrictEqual(events.filter((e) => e.tick === HIT_TICK).map((e) => e.type), ['hit', 'hit', 'defeat', 'result']);
  assert.equal(state.fighters[1].health, 85);
  assert.equal(state.fighters[0].health, 0);
  assert.deepStrictEqual(state.result, { winnerId: 1, reason: 'ko' });
});

test('2.8 after a result the knockback of the survivor still runs its course (steps 5 and 6 are not switched off)', () => {
  // Both Barbarians strike on the first active tick. Fighter 1 falls; fighter 0 survives with a knockback that starts on the next tick.
  const state = duelAt('barbarian', 'barbarian');
  state.fighters[1].health = 10;
  runTicks(state, HIT_TICK, (tick) => ({
    0: frame({ aim: 0, attack: tick === 1 }),
    1: frame({ aim: Math.PI, attack: tick === 1 }),
  }));
  assert.deepStrictEqual(state.result, { winnerId: 0, reason: 'ko' });
  const survivor = state.fighters[0];
  assertDeepClose(survivor.knockback, { dirX: -1, dirY: 0, k: 0, total: T.KNOCK, distance: T.PUSH }, 1e-9, 'knockback');
  assertClose(survivor.x, -40, 1e-9, 'x on the hit tick');
  for (let k = 0; k < T.KNOCK; k += 1) {
    const before = survivor.x;
    runTicks(state, 1, {});
    const expected = (T.PUSH * 2 * (T.KNOCK - k)) / (T.KNOCK * (T.KNOCK + 1));
    assertClose(before - survivor.x, expected, 1e-9, `displacement ${k} after the result`);
  }
  assert.equal(survivor.knockback, null);
  assertClose(survivor.x, -40 - T.PUSH, 1e-6, 'x after the knockback');
  assert.equal(survivor.health, 85);
});

test('2.8 after a result the survivor still turns with its input (roll starts, swing starts and hits are switched off)', () => {
  const { state } = knockOut(10);
  for (let tick = HIT_TICK + 1; tick <= 60; tick += 1) {
    const aim = 2 + tick * 0.01;
    runTicks(state, 1, only(0, frame({ aim })));
    assertAngle(state.fighters[0].aim, tick <= T.W + T.A ? 0 : aim, `aim after tick ${tick}`);
  }
  assert.equal(state.fighters[0].swing.phase, 'ready');
});

test('2.8 a draw: both fighters fall on the same tick, winnerId null and reason "draw"', () => {
  const state = duelAt('barbarian', 'barbarian');
  state.fighters[0].health = 15;
  state.fighters[1].health = 7;
  const events = runTicks(state, HIT_TICK, (tick) => ({
    0: frame({ aim: 0, attack: tick === 1 }),
    1: frame({ aim: Math.PI, attack: tick === 1 }),
  }));
  assertEvents(events.filter((e) => e.tick === HIT_TICK), [
    { type: 'hit', power: 1, streak: 1, tick: HIT_TICK, attackerId: 0, targetId: 1, damage: 15, absorbed: 0, targetArmor: 0, targetHealth: 0, x: 40, y: 0, angle: 0 },
    { type: 'hit', power: 1, streak: 1, tick: HIT_TICK, attackerId: 1, targetId: 0, damage: 15, absorbed: 0, targetArmor: 0, targetHealth: 0, x: -40, y: 0, angle: Math.PI },
    { type: 'defeat', tick: HIT_TICK, id: 0 },
    { type: 'defeat', tick: HIT_TICK, id: 1 },
    { type: 'result', tick: HIT_TICK, winnerId: null, reason: 'draw' },
  ]);
  assert.deepStrictEqual(state.result, { winnerId: null, reason: 'draw' });
  for (const f of state.fighters) {
    assert.strictEqual(f.alive, false);
    assert.equal(f.defeatedAtTick, HIT_TICK);
    assert.equal(f.health, 0);
    assert.equal(f.knockback, null);
  }
  assertPlainJson(state);
});

test('2.8 a draw between a Knight and a Barbarian (10 and 15 damage after armor is gone)', () => {
  const state = duelAt('knight', 'barbarian');
  state.fighters[0].armor = 0;
  state.fighters[0].health = 15;
  state.fighters[1].health = 10;
  const impact = 1 + Math.max(...state.fighters.map(f => f.windupTicks));
  const events = runTicks(state, impact, (tick) => ({
    0: frame({ aim: 0, attack: tick === impact - state.fighters[0].windupTicks }),
    1: frame({ aim: Math.PI, attack: tick === impact - state.fighters[1].windupTicks }),
  }));
  assert.deepStrictEqual(events.filter((e) => e.tick === impact).map((e) => e.type), ['hit', 'hit', 'defeat', 'defeat', 'result']);
  assert.deepStrictEqual(state.result, { winnerId: null, reason: 'draw' });
});

test('2.8 the result is set once and stays: later ticks emit no result and do not change it', () => {
  const { state } = knockOut(10);
  const result = jsonCopy(state.result);
  const events = runTicks(state, 400, (tick, s) => ({ 0: chase(s, 0, 1) }));
  assert.equal(ofType(events, 'result').length, 0);
  assert.deepStrictEqual(state.result, result);
});

test('2.8 after a result no swing starts, however long the survivor holds or taps attack', () => {
  const { state } = knockOut(10);
  assert.equal(state.fighters[0].swing.count, 1);
  const events = runTicks(state, 200, only(0, (tick) => frame({ aim: 0, attack: tick % 50 < 40 })));
  assert.equal(ofType(events, 'swing').length, 0);
  assert.equal(state.fighters[0].swing.count, 1);
  assert.equal(state.fighters[0].swing.phase, 'ready', 'the swing that won the fight ran out and none followed');
});

test('2.8 after a result the survivor can still move, at full speed once its last swing is over', () => {
  const { state } = knockOut(10);
  const start = { x: state.fighters[0].x, y: state.fighters[0].y };
  runTicks(state, 5, only(0, frame({ aim: 0, moveY: -1 })));
  assert.ok(state.fighters[0].y < start.y - 1, 'the survivor moved right after the result');
  runToTick(state, T.L + 1, only(0, frame({ aim: 0, moveY: -1 })));
  const before = state.fighters[0].y;
  runTicks(state, 10, only(0, frame({ aim: 0, moveY: -1 })));
  assertClose(state.fighters[0].y - before, -10 * STEP, 1e-9, 'ten ticks at full speed');
  assert.strictEqual(state.fighters[0].moving, true);
  assertClose(state.fighters[0].vy, -CONFIG.fighter.moveSpeed, 1e-6, 'vy');
});

test('2.8 once a result is set no hit is applied and no swing starts, even with both fighters alive (a forfeit result as in phase 4)', () => {
  // The result is written by the test, as the phase 4 server does for a forfeit (the reason is part of the 6.2 state).
  const state = duelAt('knight', 'barbarian');
  const inputs = (tick) => ({
    0: frame({ aim: 0, attack: tick === 1 }),
    1: frame({ aim: Math.PI, attack: tick >= 7 }),
  });
  runToTick(state, 5, inputs);
  state.result = { winnerId: 0, reason: 'forfeit' };
  const events = runToTick(state, 120, inputs);
  assert.equal(ofType(events, 'hit').length, 0, 'the swing that was in its windup lands no blow');
  assert.equal(ofType(events, 'swing').length, 0, 'fighter 1 cannot start a swing');
  assert.equal(ofType(events, 'defeat').length, 0);
  assert.equal(ofType(events, 'result').length, 0);
  assert.equal(state.fighters[0].health, 100);
  assert.equal(state.fighters[1].health, 100);
  assert.equal(state.fighters[1].swing.count, 0);
  assert.deepStrictEqual(state.result, { winnerId: 0, reason: 'forfeit' });
});

test('2.8 with a result set both living fighters can still walk', () => {
  const state = duelAt('knight', 'barbarian', { ax: -100, bx: 100 });
  state.result = { winnerId: 1, reason: 'forfeit' };
  runTicks(state, 10, { 0: frame({ aim: 0, moveY: 1 }), 1: frame({ aim: Math.PI, moveY: -1 }) });
  assertClose(state.fighters[0].y, 10 * STEP, 1e-9, 'fighter 0 y');
  assertClose(state.fighters[1].y, -10 * STEP, 1e-9, 'fighter 1 y');
});

test('2.8 a full fight without touching the state: a Barbarian chasing a non-attacking Barbarian wins by KO', () => {
  // Approach at a walk so the opponent has room to return after each push.
  const state = duelAt('barbarian', 'barbarian', { ax: CONFIG.duel.spawns[0].x, bx: CONFIG.duel.spawns[1].x });
  const events = [];
  for (let n = 0; n < 3000 && !state.result; n += 1) {
    events.push(...runTicks(state, 1, (tick, s) => ({ 0: chase(s, 0, 1, { moveX: 0.5 }), 1: { moveX: -1 } })));
  }
  const hits = ofType(events, 'hit');
  assert.deepStrictEqual(hits.map((h) => h.damage), hitSeries('barbarian').map(h => h.damage));
  assert.deepStrictEqual(hits.map((h) => h.targetHealth), hitSeries('barbarian').map(h => h.targetHealth));
  const endTick = state.tick;
  assert.deepStrictEqual(
    events.filter((e) => e.tick === endTick).map((e) => e.type),
    ['hit', 'defeat', 'result'],
  );
  assert.deepStrictEqual(state.result, { winnerId: 0, reason: 'ko' });
  assert.equal(state.fighters[1].defeatedAtTick, endTick);
  assert.equal(state.fighters[0].health, 100);
});

test('2.8 a full fight between two chasing Barbarians started on the same tick ends in a draw', () => {
  const state = duelAt('barbarian', 'barbarian', { ax: -150, bx: 150 });
  const events = [];
  for (let n = 0; n < 3000 && !state.result; n += 1) {
    events.push(...runTicks(state, 1, (tick, s) => ({ 0: chase(s, 0, 1), 1: chase(s, 1, 0) })));
  }
  assert.deepStrictEqual(state.result, { winnerId: null, reason: 'draw' });
  assert.equal(ofType(events, 'hit').length, 2 * hitSeries('barbarian').length);
  assert.equal(state.fighters[0].health, 0);
  assert.equal(state.fighters[1].health, 0);
});

test('4.3 life is one way: alive never returns for a defeated fighter while the state lives', () => {
  const { state } = knockOut(10);
  for (let i = 0; i < 500; i += 1) {
    runTicks(state, 1, { 0: frame({ aim: 0 }), 1: frame({ aim: 0, attack: true, moveX: 1 }) });
    assert.strictEqual(state.fighters[1].alive, false);
    assert.equal(state.fighters[1].health, 0);
  }
});
