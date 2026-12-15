// Topic 12: training statistics (SPEC 6.2 "Training statistics", 2.4, 2.9).
// On every hit on the dummy: lastHit = damage, totalDamage += damage, hitCount += 1.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTraining, setDummyArmor } from '../../src/core/sim.js';
import {
  duelAt,
  frame,
  holdAttack,
  makeWanderer,
  mulberry32,
  ofType,
  only,
  runTicks,
  runToTick,
  tapOn,
  ticksOf,
  trainingAt,
} from './helpers.js';

test('6.2 the statistics start at { lastHit: null, totalDamage: 0, hitCount: 0 }', () => {
  assert.deepStrictEqual(createTraining({ classId: 'knight' }).stats, { lastHit: null, totalDamage: 0, hitCount: 0 });
  assert.deepStrictEqual(createTraining({ classId: 'barbarian', dummyArmor: 5 }).stats, { lastHit: null, totalDamage: 0, hitCount: 0 });
});

test('6.2 swings that miss leave the statistics untouched (lastHit stays null)', () => {
  const state = trainingAt('knight', -80, 0, { aim: Math.PI });
  const events = runTicks(state, 150, only(0, holdAttack(Math.PI)));
  assert.equal(ofType(events, 'swing').length, 5);
  assert.equal(ofType(events, 'hit').length, 0);
  assert.deepStrictEqual(state.stats, { lastHit: null, totalDamage: 0, hitCount: 0 });
});

test('6.2 the statistics do not change before the hit tick and change on it', () => {
  const state = trainingAt('barbarian', -80, 0);
  runToTick(state, 9, only(0, tapOn([1])));
  assert.deepStrictEqual(state.stats, { lastHit: null, totalDamage: 0, hitCount: 0 });
  runTicks(state, 1, only(0, tapOn([1])));
  assert.deepStrictEqual(state.stats, { lastHit: 15, totalDamage: 15, hitCount: 1 });
  runTicks(state, 100, only(0, tapOn([1])));
  assert.deepStrictEqual(state.stats, { lastHit: 15, totalDamage: 15, hitCount: 1 }, 'one swing, one hit');
});

for (const [classId, armor, damage] of [
  ['knight', 0, 10],
  ['knight', 5, 5],
  ['barbarian', 0, 15],
  ['barbarian', 5, 10],
]) {
  test(`6.2 after three hits by a ${classId} on the armor ${armor} dummy: lastHit ${damage}, totalDamage ${3 * damage}, hitCount 3`, () => {
    const state = trainingAt(classId, -80, 0, { armor });
    runToTick(state, 10 + 36 * 2, only(0, holdAttack(0)));
    assert.deepStrictEqual(state.stats, { lastHit: damage, totalDamage: 3 * damage, hitCount: 3 });
  });
}

test('6.2 a scripted Barbarian sequence across both armor settings and across a reset', () => {
  const state = trainingAt('barbarian', -80, 0);
  const hold = only(0, holdAttack(0));
  const all = [];
  const run = (tick) => all.push(...runToTick(state, tick, hold));

  run(46); // hits on ticks 10 and 46 against armor 0
  assert.deepStrictEqual(state.stats, { lastHit: 15, totalDamage: 30, hitCount: 2 });
  assert.equal(state.dummy.health, 70);

  run(50);
  setDummyArmor(state, 5);
  assert.deepStrictEqual(state.stats, { lastHit: 15, totalDamage: 30, hitCount: 2 }, 'the toggle changes no statistic');

  run(118); // hits on ticks 82 and 118 against armor 5
  assert.deepStrictEqual(state.stats, { lastHit: 10, totalDamage: 50, hitCount: 4 });
  assert.equal(state.dummy.health, 50);

  run(120);
  setDummyArmor(state, 0);

  run(226); // hits on ticks 154, 190 and 226 against armor 0
  assert.deepStrictEqual(state.stats, { lastHit: 15, totalDamage: 95, hitCount: 7 });
  assert.equal(state.dummy.health, 5);

  run(262); // the blow on tick 262 finds 5 health and still counts 15
  assert.deepStrictEqual(state.stats, { lastHit: 15, totalDamage: 110, hitCount: 8 });
  assert.equal(state.dummy.health, 0);
  assert.equal(state.dummy.broken, true);

  run(333); // broken: the swing of tick 289 passes through
  assert.deepStrictEqual(state.stats, { lastHit: 15, totalDamage: 110, hitCount: 8 }, 'nothing is counted while broken');

  run(334); // reset on tick 262 + 72 = 334, and the swing begun on tick 325 lands on it
  assert.equal(state.dummy.lastResetTick, 334);
  assert.deepStrictEqual(state.stats, { lastHit: 15, totalDamage: 125, hitCount: 9 }, 'the statistics persist across the reset');
  assert.equal(state.dummy.health, 85);

  run(340);
  setDummyArmor(state, 5);
  run(370); // hit on tick 370 against armor 5
  assert.deepStrictEqual(state.stats, { lastHit: 10, totalDamage: 135, hitCount: 10 });
  assert.equal(state.dummy.health, 75);

  const hits = ofType(all, 'hit');
  assert.deepStrictEqual(hits.map((h) => h.tick), [10, 46, 82, 118, 154, 190, 226, 262, 334, 370]);
  assert.deepStrictEqual(hits.map((h) => h.damage), [15, 15, 10, 10, 15, 15, 15, 15, 15, 10]);
  assert.deepStrictEqual(hits.map((h) => h.targetHealth), [85, 70, 60, 50, 35, 20, 5, 0, 85, 75]);
  assert.deepStrictEqual(ticksOf(all, 'dummyBroken'), [262]);
  assert.deepStrictEqual(ticksOf(all, 'dummyReset'), [334]);
});

test('6.2 a scripted Knight sequence: 10, 10 on armor 0, then 5, 5, 5 on armor 5', () => {
  const state = trainingAt('knight', -80, 0);
  const hold = only(0, holdAttack(0));
  runToTick(state, 46, hold);
  assert.deepStrictEqual(state.stats, { lastHit: 10, totalDamage: 20, hitCount: 2 });
  setDummyArmor(state, 5);
  runToTick(state, 154, hold);
  assert.deepStrictEqual(state.stats, { lastHit: 5, totalDamage: 35, hitCount: 5 });
  assert.equal(state.dummy.health, 65);
});

test('6.2 the statistics equal the hit events on every tick of a 2500-tick pseudo-random session with armor toggles', () => {
  const state = createTraining({ classId: 'barbarian' });
  const rng = mulberry32(99);
  const player = makeWanderer(rng, 0, (s) => s.dummy);
  let total = 0;
  let count = 0;
  let last = null;
  for (let tick = 1; tick <= 2500; tick += 1) {
    if (tick % 300 === 0) setDummyArmor(state, state.dummy.armor === 0 ? 5 : 0);
    const events = runTicks(state, 1, (t, s) => ({ 0: player(t, s) }));
    for (const hit of ofType(events, 'hit')) {
      assert.equal(hit.targetId, 'dummy');
      total += hit.damage;
      count += 1;
      last = hit.damage;
    }
    assert.deepStrictEqual(state.stats, { lastHit: last, totalDamage: total, hitCount: count }, `statistics after tick ${tick}`);
    assert.ok(state.stats.hitCount <= state.fighters[0].swing.count, 'hitCount never exceeds swing.count');
  }
  assert.ok(count >= 10, `the session must contain hits (${count})`);
});

test('6.2 the statistics count every blow at its rule value, so totalDamage can exceed the health actually removed', () => {
  const state = trainingAt('barbarian', -80, 0);
  runToTick(state, 226, only(0, holdAttack(0)));
  assert.deepStrictEqual(state.stats, { lastHit: 15, totalDamage: 105, hitCount: 7 });
  assert.equal(state.dummy.maxHealth - state.dummy.health, 100);
});

test('4.1 / 6.2 a freshly created state starts its statistics and dummy armor from the defaults again', () => {
  const used = trainingAt('knight', -80, 0);
  setDummyArmor(used, 5);
  runToTick(used, 100, only(0, holdAttack(0)));
  assert.equal(used.stats.hitCount, 3);
  const fresh = createTraining({ classId: 'knight' });
  assert.deepStrictEqual(fresh.stats, { lastHit: null, totalDamage: 0, hitCount: 0 });
  assert.equal(fresh.dummy.armor, 0);
  assert.equal(fresh.dummy.health, 100);
});

test('6.2 a duel has no statistics: stats stays null when fighters hit each other', () => {
  const state = duelAt('knight', 'barbarian');
  const events = runTicks(state, 50, { 0: frame({ aim: 0, attack: true }) });
  assert.ok(ofType(events, 'hit').length >= 1);
  assert.equal(state.stats, null);
  assert.equal(state.dummy, null);
});
