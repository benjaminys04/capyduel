// Points the first test round found open in SPEC.md and that the spec now settles (sections 2.4, 2.7, 2.8, 2.10
// and 6.2): options given as null, exact armor values, the blow direction when two fighters stand on one point,
// the first result standing, damage numbers read from the records in the state, and a missing inputs object.
// Expected values come from the spec text only.

import assert from 'node:assert/strict';
import test from 'node:test';
import { CONFIG } from '../../src/config.js';
import { createDuel, createTraining, step } from '../../src/core/sim.js';
import { altConfig, duelAt, frame, ofType, only, runTicks, tapOn, timing, trainingAt } from './helpers.js';

const T = timing();
const PAIR = [{ classId: 'knight' }, { classId: 'barbarian' }];
const DEFAULT_ARMOR = CONFIG.training.dummy.defaultArmor;

test('6.2 an option that is undefined or null is not given: createTraining takes the default dummy armor', () => {
  for (const dummyArmor of [undefined, null]) {
    const state = createTraining({ classId: 'knight', dummyArmor });
    assert.equal(state.dummy.armor, DEFAULT_ARMOR, `dummyArmor: ${dummyArmor}`);
  }
});

test('6.2 exact values only: createTraining throws RangeError for an armor that only converts to a listed number', () => {
  for (const dummyArmor of ['25', '0', true, false, [25], {}, NaN]) {
    assert.throws(() => createTraining({ classId: 'knight', dummyArmor }), RangeError, `dummyArmor: ${JSON.stringify(dummyArmor)}`);
  }
});

test('6.2 an option that is undefined or null is not given: createDuel takes the default countdown', () => {
  for (const countdown of [undefined, null]) {
    const state = createDuel({ fighters: PAIR, countdown });
    assert.equal(state.countdownLeft, T.COUNTDOWN, `countdown: ${countdown}`);
  }
});

test('2.7 item 7: two fighters on one point: hit.angle, lastHitAngle and the knockback all use swing.angle (config copy, radius 0)', () => {
  const config = altConfig((c) => {
    c.fighter.radius = 0;
  });
  const state = duelAt('knight', 'knight', { ax: 10, ay: 5, bx: 10, by: 5, config });
  const events = runTicks(state, T.W + 1, only(0, tapOn([1], 1)), config);
  const hits = ofType(events, 'hit');
  assert.equal(hits.length, 1, 'the blow lands: d = 0 is inside the target circle');
  assert.equal(hits[0].angle, 1, 'hit.angle');
  assert.equal(state.fighters[1].lastHitAngle, 1, 'lastHitAngle');
  assert.ok(Math.abs(state.fighters[1].knockback.dirX - Math.cos(1)) < 1e-12, 'knockback x');
  assert.ok(Math.abs(state.fighters[1].knockback.dirY - Math.sin(1)) < 1e-12, 'knockback y');
});

test('2.8 the first result stands: no further defeats are checked (health written by the test)', () => {
  const state = duelAt('knight', 'barbarian');
  state.fighters[1].health = 0;
  const first = step(state, {});
  assert.deepStrictEqual(ofType(first, 'result').map((e) => [e.winnerId, e.reason]), [[0, 'ko']]);
  state.fighters[0].health = 0;
  const later = step(state, {});
  assert.deepStrictEqual(ofType(later, 'defeat').map((e) => e.id), [], 'step 8 is skipped after the result');
  assert.equal(ofType(later, 'result').length, 0, 'no second result event');
  assert.deepStrictEqual(state.result, { winnerId: 0, reason: 'ko' });
  assert.equal(state.fighters[0].alive, true);
});

test('2.4 step takes baseDamage and armor from the records in the state, not from config.classes (values written by the test)', () => {
  const state = trainingAt('knight', -60, 0, { armor: 25 });
  state.fighters[0].baseDamage = 40;
  state.dummy.armor = 3;
  const hits = ofType(runTicks(state, T.W + 1, only(0, tapOn([1]))), 'hit');
  assert.deepStrictEqual(hits.map(h => [h.damage, h.absorbed, h.targetArmor]), [[40, 3, 0]]);
  assert.equal(state.dummy.health, state.dummy.maxHealth - 37);

  const duel = duelAt('knight', 'knight');
  duel.fighters[1].armor = 9;
  const blows = ofType(runTicks(duel, T.W + 1, only(0, tapOn([1]))), 'hit');
  assert.deepStrictEqual(blows.map(h => [h.damage, h.absorbed, h.targetArmor, h.targetHealth]),
    [[CONFIG.classes.knight.baseDamage, 9, 0, 100 - (CONFIG.classes.knight.baseDamage - 9)]]);
});

test('6.2 a missing or null inputs object means neutral frames for everyone, on live ticks and during the countdown', () => {
  for (const inputs of [undefined, null]) {
    const training = createTraining({ classId: 'knight' });
    step(training, { 0: frame({ aim: 1.25 }) });
    const before = { x: training.fighters[0].x, y: training.fighters[0].y };
    assert.deepStrictEqual(step(training, inputs), [], `training, inputs ${inputs}`);
    assert.equal(training.fighters[0].aim, 1.25, 'the aim is kept');
    assert.deepStrictEqual({ x: training.fighters[0].x, y: training.fighters[0].y }, before, 'no movement');

    const duel = createDuel({ fighters: PAIR });
    assert.deepStrictEqual(step(duel, inputs), [], `countdown tick, inputs ${inputs}`);
    assert.equal(duel.countdownLeft, T.COUNTDOWN - 1);
    assert.deepStrictEqual(duel.fighters.map((f) => f.attackHeld), [false, false]);
  }
});
