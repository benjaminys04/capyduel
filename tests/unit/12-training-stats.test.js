// Topic 12: training statistics (SPEC 6.2 "Training statistics", 2.4, 2.9).
// On every hit on the dummy: lastHit = damage, totalDamage += damage, hitCount += 1.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTraining, setDummyArmor } from '../../src/core/sim.js';
import {
  hitSeries, timing, powerAt,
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

const B = timing(undefined, 'barbarian');
const K = timing();

test('6.2 the statistics start at { lastHit: null, totalDamage: 0, hitCount: 0 }', () => {
  assert.deepStrictEqual(createTraining({ classId: 'knight' }).stats, { lastHit: null, totalDamage: 0, hitCount: 0 });
  assert.deepStrictEqual(createTraining({ classId: 'barbarian', dummyArmor: 25 }).stats, { lastHit: null, totalDamage: 0, hitCount: 0 });
});

test('6.2 swings that miss leave the statistics untouched (lastHit stays null)', () => {
  const state = trainingAt('knight', -80, 0, { aim: Math.PI });
  const events = runTicks(state, 5 * K.L, only(0, holdAttack(Math.PI)));
  assert.equal(ofType(events, 'swing').length, 5);
  assert.equal(ofType(events, 'hit').length, 0);
  assert.deepStrictEqual(state.stats, { lastHit: null, totalDamage: 0, hitCount: 0 });
});

test('6.2 the statistics do not change before the hit tick and change on it', () => {
  const state = trainingAt('barbarian', -80, 0);
  runToTick(state, B.W, only(0, tapOn([1])));
  assert.deepStrictEqual(state.stats, { lastHit: null, totalDamage: 0, hitCount: 0 });
  runTicks(state, 1, only(0, tapOn([1])));
  assert.deepStrictEqual(state.stats, { lastHit: 15, totalDamage: 15, hitCount: 1 });
  runTicks(state, 100, only(0, tapOn([1])));
  assert.deepStrictEqual(state.stats, { lastHit: 15, totalDamage: 15, hitCount: 1 }, 'one swing, one hit');
});

for (const [classId, armor, damage] of [
  ['knight', 0, 12],
  ['knight', 25, 12],
  ['barbarian', 0, 15],
  ['barbarian', 25, 15],
]) {
  test(`6.2 after three hits by a ${classId} on the armor ${armor} dummy`, () => {
    const state = trainingAt(classId, -80, 0, { armor });
    const expected = hitSeries(classId, armor);
    assert.equal(expected[0].damage, damage);
    runToTick(state, expected[2].tick, only(0, holdAttack(0)));
    assert.deepStrictEqual(state.stats, { lastHit: expected[2].damage, totalDamage: expected[2].total, hitCount: 3 });
  });
}

test('6.2 a scripted Barbarian sequence across both armor settings and across a reset', () => {
  const state = trainingAt('barbarian', -80, 0);
  let total = 0, count = 0;
  const all = [];
  for (let cycle = 0; cycle < 2; cycle++) {
    let health = state.dummy.maxHealth;
    for (let i = 1; health > 0; i++) {
      const before = { ...state.stats };
      const armor = i === 3 || i === 4 ? 25 : 0;
      setDummyArmor(state, armor);
      assert.deepEqual(state.stats, before);
      const damage = 15 * powerAt(i);
      total += damage;
      const absorbed = Math.min(damage, armor);
      health = Math.max(0, health - (damage - absorbed));
      const input = only(0, tapOn([state.tick + 1]));
      const events = runTicks(state, B.W + 1, input);
      all.push(...events);
      assert.deepEqual(ofType(events, 'hit').map(h => [h.tick, h.damage, h.absorbed, h.targetArmor, h.targetHealth]),
        [[state.tick, damage, absorbed, armor - absorbed, health]]);
      assert.deepEqual(state.stats, { lastHit: damage, totalDamage: total, hitCount: ++count });
      if (health) runTicks(state, B.L - B.W - 1);
    }
    assert.equal(state.dummy.broken, true);
    const before = { ...state.stats };
    // A missed window while the dummy is broken clears the combo.
    all.push(...runTicks(state, B.RESET, only(0, tapOn([state.tick + B.L - B.W], Math.PI))));
    assert.equal(state.dummy.lastResetTick, state.tick);
    assert.deepEqual(state.stats, before);
    runTicks(state, B.L);
  }
  assert.equal(ticksOf(all, 'dummyBroken').length, 2);
  assert.deepEqual(ticksOf(all, 'dummyReset'), ticksOf(all, 'dummyBroken').map(t => t + B.RESET));
});

test('6.2 a scripted Knight sequence: 12, 12 on armor 0, then 12, 12, 12 through armor 25', () => {
  const state = trainingAt('knight', -80, 0);
  const hold = only(0, holdAttack(0));
  runToTick(state, 1 + K.W + K.L, hold);
  assert.deepStrictEqual(state.stats, { lastHit: 12, totalDamage: 24, hitCount: 2 });
  setDummyArmor(state, 25);
  const events = runToTick(state, 1 + K.W + 4 * K.L, hold);
  assert.deepEqual(ofType(events, 'hit').map(h => [h.damage, h.absorbed, h.targetArmor, h.targetHealth]), [
    [12, 12, 13, 76], [12, 12, 1, 76], [12, 1, 0, 65],
  ]);
  assert.deepStrictEqual(state.stats, { lastHit: 12, totalDamage: 60, hitCount: 5 });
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
    if (tick % 300 === 0) setDummyArmor(state, state.dummy.maxArmor === 0 ? 25 : 0);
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
  const hits = hitSeries('barbarian');
  const last = hits.at(-1);
  runToTick(state, last.tick, only(0, holdAttack(0)));
  assert.deepStrictEqual(state.stats, { lastHit: last.damage, totalDamage: last.total, hitCount: hits.length });
  assert.equal(state.dummy.maxHealth - state.dummy.health, 100);
});

test('4.1 / 6.2 a freshly created state starts its statistics and dummy armor from the defaults again', () => {
  const used = trainingAt('knight', -80, 0);
  setDummyArmor(used, 25);
  runToTick(used, 3 * K.L, only(0, holdAttack(0)));
  assert.equal(used.stats.hitCount, 3);
  const fresh = createTraining({ classId: 'knight' });
  assert.deepStrictEqual(fresh.stats, { lastHit: null, totalDamage: 0, hitCount: 0 });
  assert.equal(fresh.dummy.armor, 0);
  assert.equal(fresh.dummy.maxArmor, 0);
  assert.equal(fresh.dummy.health, 100);
});

test('6.2 a duel has no statistics: stats stays null when fighters hit each other', () => {
  const state = duelAt('knight', 'barbarian');
  const events = runTicks(state, 50, { 0: frame({ aim: 0, attack: true }) });
  assert.ok(ofType(events, 'hit').length >= 1);
  assert.equal(state.stats, null);
  assert.equal(state.dummy, null);
});
