// Topic 14: events (SPEC 6.2 "Events"): exact field sets and the emission order within a tick:
// dummyReset, fight, swing (ascending id), hit (ascending attacker id), defeat (ascending id), dummyBroken, result.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { createDuel, step } from '../../src/core/sim.js';
import {
  hitSeries,
  assertAngle,
  assertClose,
  assertEvents,
  assertPlainJson,
  duelAt,
  frame,
  holdAttack,
  ofType,
  only,
  runTicks,
  runToTick,
  tapOn,
  timing,
  trainingAt,
} from './helpers.js';

const T = timing();
const HIT_TICK = 1 + T.W;
const B = timing(undefined, 'barbarian');
const sequence = hitSeries('barbarian');
const last = sequence.at(-1);
const reset = last.tick + T.RESET;

function keys(event) {
  return Object.keys(event).sort();
}

test('6.2 swing event: exactly type, tick, id, angle', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0 });
  runTicks(state, 2, {});
  const events = runTicks(state, 1, only(0, frame({ aim: -1.25, attack: true })));
  assert.equal(events.length, 1);
  assert.deepStrictEqual(keys(events[0]), ['angle', 'id', 'tick', 'type']);
  assertEvents(events, [{ type: 'swing', tick: 3, id: 0, angle: -1.25 }]);
});

test('6.2 hit event on the dummy: exactly type, tick, attackerId, targetId, damage, absorbed, targetArmor, targetHealth, power, streak, x, y, angle', () => {
  const state = trainingAt('knight', -60, 60, { armor: 25 });
  const aim = Math.atan2(-60, 60);
  const events = runTicks(state, HIT_TICK, only(0, tapOn([1], aim)));
  const hits = ofType(events, 'hit');
  assert.equal(hits.length, 1);
  assert.deepStrictEqual(keys(hits[0]), ['absorbed', 'angle', 'attackerId', 'damage', 'power', 'streak', 'targetArmor', 'targetHealth', 'targetId', 'tick', 'type', 'x', 'y']);
  assertEvents(hits, [
    { type: 'hit', power: 1, streak: 0, tick: HIT_TICK, attackerId: 0, targetId: 'dummy', damage: 12, absorbed: 12, targetArmor: 13, targetHealth: 100, x: 0, y: 0, angle: -Math.PI / 4 },
  ]);
});

test('6.2 hit event on a fighter: targetId is the numeric id, x and y are the target position, angle is attacker → target', () => {
  const state = duelAt('knight', 'barbarian', { ax: -30, ay: -40, bx: 30, by: 40 });
  const aim = Math.atan2(80, 60);
  const events = runTicks(state, HIT_TICK, only(0, tapOn([1], aim)));
  const hits = ofType(events, 'hit');
  assert.equal(hits.length, 1);
  assert.deepStrictEqual(keys(hits[0]), ['absorbed', 'angle', 'attackerId', 'damage', 'power', 'streak', 'targetArmor', 'targetHealth', 'targetId', 'tick', 'type', 'x', 'y']);
  assertEvents(hits, [
    { type: 'hit', power: 1, streak: 0, tick: HIT_TICK, attackerId: 0, targetId: 1, damage: 12, absorbed: 0, targetArmor: 0, targetHealth: 88, x: 30, y: 40, angle: aim },
  ]);
  assert.strictEqual(hits[0].targetId, 1);
  assert.strictEqual(hits[0].attackerId, 0);
});

test('6.2 hit event x, y and angle use the positions of the hit tick (a target that walked until the blow landed)', () => {
  const state = duelAt('knight', 'knight');
  const events = runTicks(state, HIT_TICK, (tick) => ({
    0: frame({ aim: 0, attack: tick === 1 }),
    1: frame({ aim: Math.PI, moveY: 1 }),
  }));
  const hit = ofType(events, 'hit')[0];
  assert.ok(hit, 'the walking target is still inside the arc at impact');
  const target = state.fighters[1];
  const y = HIT_TICK * target.moveSpeed / CONFIG.tickRate;
  assertClose(target.y, y, 1e-9, 'the target walked until impact');
  assertClose(hit.x, 40, 1e-9, 'hit.x');
  assertClose(hit.y, y, 1e-9, 'hit.y');
  assertAngle(hit.angle, Math.atan2(y, 80), 'hit.angle');
  assertAngle(target.lastHitAngle, Math.atan2(y, 80), 'lastHitAngle');
  assert.equal(hit.targetHealth, target.health);
  assert.equal(hit.targetArmor, target.armor);
});

test('6.2 hit event angle is wrapped: a blow from the right has angle π (not −π)', () => {
  const state = duelAt('knight', 'knight');
  const events = runTicks(state, HIT_TICK, only(1, tapOn([1], Math.PI)));
  const hit = ofType(events, 'hit')[0];
  assertAngle(hit.angle, Math.PI, 'hit.angle');
  assert.ok(hit.angle > 0, 'π is inside (−π, π], −π is not');
});

test('6.2 defeat and result events: exactly type, tick, id and type, tick, winnerId, reason', () => {
  const state = duelAt('barbarian', 'barbarian');
  state.fighters[1].health = 10;
  const events = runTicks(state, 1 + B.W, only(0, tapOn([1], 0)));
  const defeat = ofType(events, 'defeat')[0];
  const result = ofType(events, 'result')[0];
  assert.deepStrictEqual(keys(defeat), ['id', 'tick', 'type']);
  assert.deepStrictEqual(keys(result), ['reason', 'tick', 'type', 'winnerId']);
  assert.deepStrictEqual(defeat, { type: 'defeat', tick: 1 + B.W, id: 1 });
  assert.deepStrictEqual(result, { type: 'result', tick: 1 + B.W, winnerId: 0, reason: 'ko' });
});

test('6.2 dummyBroken and dummyReset events carry only type and tick', () => {
  const state = trainingAt('barbarian', -80, 0);
  const events = runToTick(state, reset, only(0, (tick) => frame({ aim: 0, attack: tick <= last.tick })));
  assert.deepStrictEqual(ofType(events, 'dummyBroken'), [{ type: 'dummyBroken', tick: last.tick }]);
  assert.deepStrictEqual(ofType(events, 'dummyReset'), [{ type: 'dummyReset', tick: reset }]);
});

test('6.2 fight event carries only type and tick', () => {
  const state = createDuel({ fighters: [{ classId: 'knight' }, { classId: 'knight' }], countdown: 0.1 });
  const events = runTicks(state, 10, {});
  assert.deepStrictEqual(events, [{ type: 'fight', tick: 6 }]);
});

test('6.2 step returns only the events of its own tick, each stamped with that tick, in a fresh array', () => {
  const state = trainingAt('barbarian', -80, 0);
  const seen = new Set();
  let total = 0;
  for (let tick = 1; tick <= reset; tick += 1) {
    const events = step(state, { 0: { attack: tick <= last.tick } });
    assert.ok(Array.isArray(events));
    assert.ok(!seen.has(events), 'a new array every tick');
    seen.add(events);
    for (const e of events) {
      assert.equal(e.tick, tick, `event ${e.type} carries the tick it happened on`);
      assert.equal(typeof e.type, 'string');
      assertPlainJson(e, `event ${e.type}`);
    }
    total += events.length;
  }
  // 9 swings (1 … 289), 8 hits (10 … last.tick and reset), one break, one reset.
  assert.equal(total, 2 * sequence.length + 2);
});

test('6.2 only the nine documented event types are ever emitted', () => {
  const known = new Set(['roll', 'splash', 'swing', 'hit', 'defeat', 'dummyBroken', 'dummyReset', 'fight', 'result']);
  const training = trainingAt('barbarian', -80, 0);
  for (const e of runTicks(training, 400, only(0, holdAttack(0, { moveX: 1 })))) assert.ok(known.has(e.type), `unknown event ${e.type}`);
  const duel = createDuel({ fighters: [{ classId: 'knight' }, { classId: 'barbarian' }], countdown: 0.2 });
  const events = [];
  for (let n = 0; n < 3000 && !duel.result; n += 1) {
    events.push(
      ...runTicks(duel, 1, (tick, s) => {
        const [a, b] = s.fighters;
        const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        return {
          0: frame({ aim: Math.atan2(b.y - a.y, b.x - a.x), attack: true, moveX: (b.x - a.x) / d, moveY: (b.y - a.y) / d }),
          1: frame({ aim: Math.atan2(a.y - b.y, a.x - b.x), attack: tick % 90 < 30 }),
        };
      }),
    );
  }
  for (const e of events) assert.ok(known.has(e.type), `unknown event ${e.type}`);
  assert.ok(duel.result, 'the fight ended');
  for (const type of ['fight', 'swing', 'hit', 'defeat', 'result']) {
    assert.ok(ofType(events, type).length >= 1, `the duel emitted ${type}`);
  }
});

// ---- order within a tick ------------------------------------------------------------------------

test('6.2 order: hit before dummyBroken on the break tick', () => {
  const state = trainingAt('barbarian', -80, 0);
  runToTick(state, last.tick - 1, only(0, holdAttack(0)));
  const events = runTicks(state, 1, only(0, holdAttack(0)));
  assertEvents(events, [
    { type: 'hit', power: last.power, streak: last.streak, tick: last.tick, attackerId: 0, targetId: 'dummy', damage: last.damage, absorbed: 0, targetArmor: 0, targetHealth: 0, x: 0, y: 0, angle: 0 },
    { type: 'dummyBroken', tick: last.tick },
  ]);
});

test('6.2 order: dummyReset refills armor before the hit on the reset tick', () => {
  const state = trainingAt('knight', -80, 0, { armor: 25 });
  const end = hitSeries('knight', 25).at(-1).tick;
  const tick = end + T.RESET;
  runToTick(state, end, only(0, holdAttack()));
  assert.equal(state.stats.hitCount, 11, 'the eleventh hit breaks the dummy with 25 armor');
  runToTick(state, tick - 1, only(0, tapOn([tick - T.W])));
  assertEvents(runTicks(state, 1), [
    { type: 'dummyReset', tick },
    { type: 'hit', power: 1, streak: 0, tick, attackerId: 0, targetId: 'dummy', damage: 12, absorbed: 12, targetArmor: 13, targetHealth: 100, x: 0, y: 0, angle: 0 },
  ]);
});

test('6.2 order: dummyReset before swing when a swing starts on the reset tick', () => {
  const state = trainingAt('barbarian', -80, 0);
  const inputs = only(0, (tick) => frame({ aim: 0, attack: tick <= last.tick || tick === reset }));
  runToTick(state, reset - 1, inputs);
  const events = runTicks(state, 1, inputs);
  assertEvents(events, [
    { type: 'dummyReset', tick: reset },
    { type: 'swing', tick: reset, id: 0, angle: 0 },
  ]);
});

test('6.2 order: fight, then swing of fighter 0, then swing of fighter 1', () => {
  const state = createDuel({ fighters: [{ classId: 'barbarian' }, { classId: 'knight' }], countdown: 0.5 });
  const inputs = { 0: holdAttack(0.4), 1: holdAttack(-2.5) };
  assert.deepStrictEqual(runToTick(state, 29, inputs), []);
  assertEvents(runTicks(state, 1, inputs), [
    { type: 'fight', tick: 30 },
    { type: 'swing', tick: 30, id: 0, angle: 0.4 },
    { type: 'swing', tick: 30, id: 1, angle: -2.5 },
  ]);
});

test('6.2 order: swings in ascending fighter id when both start on the same tick', () => {
  const state = duelAt('knight', 'barbarian');
  runTicks(state, 3, {});
  const events = runTicks(state, 1, { 1: holdAttack(Math.PI), 0: holdAttack(0) });
  assertEvents(events, [
    { type: 'swing', tick: 4, id: 0, angle: 0 },
    { type: 'swing', tick: 4, id: 1, angle: Math.PI },
  ]);
});

test('6.2 order: hits in ascending attacker id when both land on the same tick', () => {
  const state = duelAt('knight', 'barbarian');
  const impact = 1 + Math.max(T.W, B.W);
  const events = runTicks(state, impact, (tick) => ({
    0: frame({ aim: 0, attack: tick === impact - T.W }),
    1: frame({ aim: Math.PI, attack: tick === impact - B.W }),
  }));
  assertEvents(events.filter((e) => e.tick === impact), [
    { type: 'hit', power: 1, streak: 0, tick: impact, attackerId: 0, targetId: 1, damage: 12, absorbed: 0, targetArmor: 0, targetHealth: 88, x: 40, y: 0, angle: 0 },
    { type: 'hit', power: 1, streak: 1, tick: impact, attackerId: 1, targetId: 0, damage: 15, absorbed: 15, targetArmor: 10, targetHealth: 100, x: -40, y: 0, angle: Math.PI },
  ]);
});

test('6.2 order: a swing start comes before a hit of the same tick (fighter 0 starts while fighter 1 lands)', () => {
  const state = duelAt('barbarian', 'barbarian');
  const events = runTicks(state, 1 + B.W, (tick) => ({
    0: frame({ aim: 0, attack: tick === 1 + B.W }),
    1: frame({ aim: Math.PI, attack: tick === 1 }),
  }));
  assertEvents(events.filter((e) => e.tick === 1 + B.W), [
    { type: 'swing', tick: 1 + B.W, id: 0, angle: 0 },
    { type: 'hit', power: 1, streak: 1, tick: 1 + B.W, attackerId: 1, targetId: 0, damage: 15, absorbed: 0, targetArmor: 0, targetHealth: 85, x: -40, y: 0, angle: Math.PI },
  ]);
});

test('6.2 order: swing, hit, defeat, result on one tick (the victim starts a swing on the tick it falls)', () => {
  const state = duelAt('barbarian', 'barbarian');
  state.fighters[1].health = 10;
  const events = runTicks(state, 1 + B.W, (tick) => ({
    0: frame({ aim: 0, attack: tick === 1 }),
    1: frame({ aim: Math.PI, attack: tick === 1 + B.W }),
  }));
  assertEvents(events.filter((e) => e.tick === 1 + B.W), [
    { type: 'swing', tick: 1 + B.W, id: 1, angle: Math.PI },
    { type: 'hit', power: 1, streak: 1, tick: 1 + B.W, attackerId: 0, targetId: 1, damage: 15, absorbed: 0, targetArmor: 0, targetHealth: 0, x: 40, y: 0, angle: 0 },
    { type: 'defeat', tick: 1 + B.W, id: 1 },
    { type: 'result', tick: 1 + B.W, winnerId: 0, reason: 'ko' },
  ]);
  assert.equal(state.fighters[1].swing.phase, 'ready', 'the swing it had just started is cancelled');
  assert.equal(state.fighters[1].swing.count, 1, 'count still records the swing that was started');
});

test('6.2 order: hit, hit, defeat 0, defeat 1, result on a double knockout', () => {
  const state = duelAt('knight', 'knight');
  state.fighters[0].armor = state.fighters[1].armor = 0;
  state.fighters[0].health = 5;
  state.fighters[1].health = 5;
  const events = runTicks(state, HIT_TICK, (tick) => ({
    0: frame({ aim: 0, attack: tick === 1 }),
    1: frame({ aim: Math.PI, attack: tick === 1 }),
  }));
  assertEvents(events.filter((e) => e.tick === HIT_TICK), [
    { type: 'hit', power: 1, streak: 0, tick: HIT_TICK, attackerId: 0, targetId: 1, damage: 12, absorbed: 0, targetArmor: 0, targetHealth: 0, x: 40, y: 0, angle: 0 },
    { type: 'hit', power: 1, streak: 0, tick: HIT_TICK, attackerId: 1, targetId: 0, damage: 12, absorbed: 0, targetArmor: 0, targetHealth: 0, x: -40, y: 0, angle: Math.PI },
    { type: 'defeat', tick: HIT_TICK, id: 0 },
    { type: 'defeat', tick: HIT_TICK, id: 1 },
    { type: 'result', tick: HIT_TICK, winnerId: null, reason: 'draw' },
  ]);
});

test('6.2 the events of a whole training session, in order (two taps against armor 25)', () => {
  const state = trainingAt('barbarian', -80, 0, { armor: 25 });
  const second = hitSeries('barbarian', 25)[1];
  const events = runToTick(state, 2 * B.L, only(0, tapOn([1, 1 + B.L], 0)));
  assertEvents(events, [
    { type: 'swing', tick: 1, id: 0, angle: 0 },
    { type: 'hit', power: 1, streak: 1, tick: 1 + B.W, attackerId: 0, targetId: 'dummy', damage: 15, absorbed: 15, targetArmor: 10, targetHealth: 100, x: 0, y: 0, angle: 0 },
    { type: 'swing', tick: 1 + B.L, id: 0, angle: 0 },
    { type: 'hit', power: second.power, streak: second.streak, tick: 1 + B.L + B.W, attackerId: 0,
      targetId: 'dummy', damage: second.damage, absorbed: second.absorbed, targetArmor: second.targetArmor, targetHealth: second.targetHealth, x: 0, y: 0, angle: 0 },
  ]);
});
