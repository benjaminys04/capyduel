// Topic 11: the training dummy (SPEC 2.9, 4.4): break, reset, armor toggle, never moves.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { createTraining, setDummyArmor } from '../../src/core/sim.js';
import {
  assertAngle,
  frame,
  holdAttack,
  jsonCopy,
  makeWanderer,
  mulberry32,
  ofType,
  only,
  runTicks,
  runToTick,
  tapOn,
  ticksOf,
  timing,
  trainingAt,
} from './helpers.js';

const T = timing();
const BREAK_TICK = 226; // Barbarian on armor 0, attack held from tick 1 (SPEC 2.10 worked example)
const RESET_TICK = BREAK_TICK + T.RESET; // 298

/** A Barbarian in range holding attack until the dummy breaks on tick 226. */
function brokenDummy() {
  const state = trainingAt('barbarian', -80, 0);
  const events = runToTick(state, BREAK_TICK, only(0, holdAttack(0)));
  assert.deepStrictEqual(ticksOf(events, 'dummyBroken'), [BREAK_TICK]);
  return state;
}

test('2.9 the dummy starts at 100 health at the arena centre with the default armor 0', () => {
  const dummy = createTraining({ classId: 'barbarian' }).dummy;
  assert.equal(dummy.health, 100);
  assert.equal(dummy.maxHealth, 100);
  assert.equal(dummy.armor, 0);
  assert.equal(dummy.x, 0);
  assert.equal(dummy.y, 0);
  assert.equal(dummy.broken, false);
  assert.equal(T.RESET, 72);
});

test('2.9 the dummy breaks on the tick its health reaches 0 (tick 226): broken, resetLeft 72, breakCount 1', () => {
  const state = trainingAt('barbarian', -80, 0);
  runToTick(state, BREAK_TICK - 1, only(0, holdAttack(0)));
  assert.equal(state.dummy.health, 10);
  assert.equal(state.dummy.broken, false);
  assert.equal(state.dummy.breakCount, 0);
  const events = runTicks(state, 1, only(0, holdAttack(0)));
  assert.deepStrictEqual(events.map((e) => e.type), ['hit', 'dummyBroken']);
  assert.equal(state.dummy.health, 0);
  assert.equal(state.dummy.broken, true);
  assert.equal(state.dummy.resetLeft, 72);
  assert.equal(state.dummy.breakCount, 1);
  assert.equal(state.dummy.lastHitTick, BREAK_TICK);
});

test('2.9 the dummy cannot be hit while broken: swings start on ticks 253 and 289 without a hit before reset', () => {
  const state = brokenDummy();
  const statsAtBreak = jsonCopy(state.stats);
  const events = [];
  for (let tick = BREAK_TICK + 1; tick < RESET_TICK; tick += 1) {
    events.push(...runTicks(state, 1, only(0, holdAttack(0))));
    assert.equal(state.dummy.health, 0, `health on tick ${tick}`);
    assert.equal(state.dummy.broken, true, `broken on tick ${tick}`);
    assert.ok(!state.fighters[0].swing.hitIds.includes('dummy') || tick <= 252, `a new swing recorded the broken dummy on tick ${tick}`);
  }
  assert.deepStrictEqual(ticksOf(events, 'swing'), [253, 289], 'the fighter keeps swinging');
  assert.equal(ofType(events, 'hit').length, 0, 'no hit while broken');
  assert.deepStrictEqual(state.stats, statsAtBreak, 'the statistics do not change while broken');
  assert.equal(state.dummy.lastHitTick, BREAK_TICK);
});

test('2.9 it breaks once: no second dummyBroken and breakCount stays 1 for the 72 broken ticks', () => {
  const state = brokenDummy();
  const events = runToTick(state, RESET_TICK - 1, only(0, holdAttack(0)));
  assert.equal(ofType(events, 'dummyBroken').length, 0);
  assert.equal(state.dummy.breakCount, 1);
});

test('2.9 the dummy is back at full health exactly ticks(resetDelay) = 72 ticks after the break tick (tick 298), not earlier', () => {
  const state = brokenDummy();
  const before = runToTick(state, RESET_TICK - 1, {});
  assert.deepStrictEqual(before, [], 'nothing happens while it lies broken');
  assert.equal(state.dummy.broken, true);
  assert.equal(state.dummy.health, 0);
  assert.equal(state.dummy.resetLeft, 1);
  assert.equal(state.dummy.lastResetTick, null);
  const events = runTicks(state, 1, {});
  assert.deepStrictEqual(events, [{ type: 'dummyReset', tick: RESET_TICK }]);
  assert.equal(state.dummy.health, 100);
  assert.equal(state.dummy.health, state.dummy.maxHealth);
  assert.equal(state.dummy.broken, false);
  assert.equal(state.dummy.resetLeft, 0);
  assert.equal(state.dummy.lastResetTick, RESET_TICK);
  assert.equal(RESET_TICK - BREAK_TICK, 72);
});

test('2.9 a reset changes nothing but health, broken and lastResetTick', () => {
  const state = brokenDummy();
  setDummyArmor(state, 5);
  runToTick(state, RESET_TICK - 1, {});
  const before = jsonCopy(state);
  runTicks(state, 1, {});
  const expected = jsonCopy(before);
  expected.tick = RESET_TICK;
  expected.dummy.health = expected.dummy.maxHealth;
  expected.dummy.broken = false;
  expected.dummy.resetLeft = 0;
  expected.dummy.lastResetTick = RESET_TICK;
  assert.deepStrictEqual(jsonCopy(state), expected);
  assert.equal(state.dummy.breakCount, 1);
  assert.equal(state.dummy.armor, 5);
  assert.equal(state.dummy.lastHitTick, BREAK_TICK);
  assert.deepStrictEqual(state.stats, { lastHit: 15, totalDamage: 105, hitCount: 7 });
});

test('2.9 a reset keeps the record of the last blow: lastHitAngle and lastHitTick are untouched (attacker off the axes)', () => {
  // The Barbarian stands at (−48, −64), 80 wu from the dummy: the direction attacker → dummy is atan2(64, 48) ≈ 0.927 rad,
  // so a reset that cleared lastHitAngle to its initial 0 would show.
  const angle = Math.atan2(64, 48);
  const state = trainingAt('barbarian', -48, -64);
  const events = runToTick(state, BREAK_TICK, only(0, holdAttack(angle)));
  assert.deepStrictEqual(ticksOf(events, 'dummyBroken'), [BREAK_TICK]);
  assertAngle(state.dummy.lastHitAngle, angle, 'lastHitAngle after the breaking blow');
  const later = runToTick(state, RESET_TICK, {});
  assert.deepStrictEqual(ticksOf(later, 'dummyReset'), [RESET_TICK]);
  assert.equal(state.dummy.health, state.dummy.maxHealth);
  assertAngle(state.dummy.lastHitAngle, angle, 'lastHitAngle after the reset');
  assert.equal(state.dummy.lastHitTick, BREAK_TICK);
  assert.equal(state.dummy.breakCount, 1);
});

test('2.9 dummyBroken and dummyReset are each emitted once per break (ticks 226 and 298)', () => {
  const state = trainingAt('barbarian', -80, 0);
  const events = runToTick(state, 400, only(0, (tick) => frame({ aim: 0, attack: tick <= BREAK_TICK })));
  assert.deepStrictEqual(ofType(events, 'dummyBroken'), [{ type: 'dummyBroken', tick: BREAK_TICK }]);
  assert.deepStrictEqual(ofType(events, 'dummyReset'), [{ type: 'dummyReset', tick: RESET_TICK }]);
});

test('2.9 with attack held the cycle repeats: breaks on ticks 226 and 514, resets on 298 and 586, breakCount 2', () => {
  const state = trainingAt('barbarian', -80, 0);
  const events = runToTick(state, 600, only(0, holdAttack(0)));
  assert.deepStrictEqual(ticksOf(events, 'dummyBroken'), [226, 514]);
  assert.deepStrictEqual(ticksOf(events, 'dummyReset'), [298, 586]);
  assert.equal(state.dummy.breakCount, 2);
  assert.deepStrictEqual(
    ticksOf(events, 'hit'),
    [10, 46, 82, 118, 154, 190, 226, 298, 334, 370, 406, 442, 478, 514, 586],
  );
});

test('2.9 the dummy can be hit again on the reset tick by a swing whose hit window began while it was broken', () => {
  // Swing started on tick 286: active on ticks 295 to 300. The dummy is whole again on tick 298.
  const state = brokenDummy();
  const events = runToTick(state, 330, only(0, tapOn([286], 0)));
  assert.deepStrictEqual(ticksOf(events, 'swing'), [286]);
  assert.deepStrictEqual(ticksOf(events, 'dummyReset'), [RESET_TICK]);
  assert.deepStrictEqual(ticksOf(events, 'hit'), [RESET_TICK]);
  assert.equal(state.dummy.health, 85);
});

test('2.9 a swing whose hit window ends just before the reset tick does not hit', () => {
  // Swing started on tick 283: active on ticks 292 to 297, one tick too early.
  const state = brokenDummy();
  const events = runToTick(state, 330, only(0, tapOn([283], 0)));
  assert.deepStrictEqual(ticksOf(events, 'swing'), [283]);
  assert.deepStrictEqual(ticksOf(events, 'hit'), []);
  assert.equal(state.dummy.health, 100);
});

test('2.9 Barbarian on the armor 5 dummy: ten hits of 10, break on tick 334, reset on tick 406', () => {
  const state = trainingAt('barbarian', -80, 0, { armor: 5 });
  const events = runToTick(state, 406, only(0, holdAttack(0)));
  assert.deepStrictEqual(ticksOf(events, 'dummyBroken'), [334]);
  assert.deepStrictEqual(ticksOf(events, 'dummyReset'), [406]);
  assert.equal(ofType(events, 'hit').filter((h) => h.tick <= 334).length, 10);
});

test('2.9 Knight on the armor 5 dummy: twenty hits of 5, break on tick 694, reset on tick 766', () => {
  const state = trainingAt('knight', -80, 0, { armor: 5 });
  const events = runToTick(state, 765, only(0, holdAttack(0)));
  const hits = ofType(events, 'hit');
  assert.equal(hits.length, 20);
  assert.ok(hits.every((h) => h.damage === 5));
  assert.deepStrictEqual(ticksOf(events, 'dummyBroken'), [694]);
  assert.deepStrictEqual(ticksOf(events, 'dummyReset'), []);
  const last = runTicks(state, 1, only(0, holdAttack(0)));
  assert.deepStrictEqual(ticksOf(last, 'dummyReset'), [766]);
});

test('2.9 the dummy never moves in a 3000-tick pseudo-random run (walking, pushing, hitting, armor toggles)', () => {
  const state = createTraining({ classId: 'knight' });
  const rng = mulberry32(4242);
  const player = makeWanderer(rng, 0, (s) => s.dummy);
  let hits = 0;
  for (let tick = 1; tick <= 3000; tick += 1) {
    if (tick % 400 === 0) setDummyArmor(state, state.dummy.armor === 0 ? 5 : 0);
    const events = runTicks(state, 1, (t, s) => ({ 0: player(t, s) }));
    hits += ofType(events, 'hit').length;
    assert.ok(state.dummy.x === CONFIG.training.dummy.x && state.dummy.y === CONFIG.training.dummy.y, `the dummy moved on tick ${tick}`);
    assert.equal(state.dummy.radius, CONFIG.training.dummy.radius);
  }
  assert.ok(hits >= 10, `the run must actually hit the dummy (${hits} hits)`);
  assert.ok(state.dummy.breakCount >= 1, 'the run must break the dummy at least once');
});

// ---- armor toggle -----------------------------------------------------------------------------

test('2.9 setDummyArmor changes later hits only: a Barbarian deals 15, then 10 after switching to 5, then 15 again', () => {
  const state = trainingAt('barbarian', -80, 0);
  const first = runToTick(state, 10, only(0, holdAttack(0)));
  assert.equal(ofType(first, 'hit')[0].damage, 15);
  setDummyArmor(state, 5);
  assert.equal(state.dummy.armor, 5);
  assert.equal(state.dummy.health, 85, 'the earlier hit is not re-priced');
  const second = runToTick(state, 46, only(0, holdAttack(0)));
  assert.equal(ofType(second, 'hit')[0].damage, 10);
  setDummyArmor(state, 0);
  const third = runToTick(state, 82, only(0, holdAttack(0)));
  assert.equal(ofType(third, 'hit')[0].damage, 15);
  assert.equal(state.dummy.health, 60);
});

test('2.9 an armor change takes effect on the next hit, even for a swing already in its windup', () => {
  const state = trainingAt('knight', -80, 0);
  runToTick(state, 5, only(0, tapOn([1])));
  assert.equal(state.fighters[0].swing.phase, 'windup');
  setDummyArmor(state, 5);
  const events = runToTick(state, 20, only(0, tapOn([1])));
  const hits = ofType(events, 'hit');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].damage, 5);
});

test('2.9 setDummyArmor keeps the dummy health, the statistics and everything else', () => {
  const state = trainingAt('barbarian', -80, 0);
  runToTick(state, 50, only(0, holdAttack(0)));
  const before = jsonCopy(state);
  setDummyArmor(state, 5);
  const expected = jsonCopy(before);
  expected.dummy.armor = 5;
  assert.deepStrictEqual(jsonCopy(state), expected);
  assert.equal(state.dummy.health, 70);
  assert.deepStrictEqual(state.stats, { lastHit: 15, totalDamage: 30, hitCount: 2 });
  assert.equal(state.fighters[0].swing.count, 2);
});

test('2.9 setting the armor to the value it already has changes nothing', () => {
  const state = trainingAt('knight', -80, 0, { armor: 5 });
  runToTick(state, 12, only(0, holdAttack(0)));
  const before = jsonCopy(state);
  setDummyArmor(state, 5);
  assert.deepStrictEqual(jsonCopy(state), before);
});

test('2.9 setDummyArmor works while the dummy is broken and does not disturb the reset', () => {
  const state = brokenDummy();
  runToTick(state, 250, {});
  const left = state.dummy.resetLeft;
  setDummyArmor(state, 5);
  assert.equal(state.dummy.armor, 5);
  assert.equal(state.dummy.broken, true);
  assert.equal(state.dummy.health, 0);
  assert.equal(state.dummy.resetLeft, left);
  assert.deepStrictEqual(state.stats, { lastHit: 15, totalDamage: 105, hitCount: 7 });
  const events = runToTick(state, 320, only(0, (tick) => frame({ aim: 0, attack: tick >= 300 })));
  assert.deepStrictEqual(ticksOf(events, 'dummyReset'), [RESET_TICK]);
  const hits = ofType(events, 'hit');
  assert.deepStrictEqual(hits.map((h) => [h.tick, h.damage]), [[309, 10]]);
  assert.equal(state.dummy.health, 90);
});

for (const bad of [1, 3, 4.5, -5, 10, 50, NaN, Infinity, undefined]) {
  test(`6.2 setDummyArmor(${bad}) throws RangeError: the value is not in armorOptions [0, 5]`, () => {
    const state = trainingAt('knight', -80, 0);
    runToTick(state, 12, only(0, holdAttack(0)));
    const before = jsonCopy(state);
    assert.throws(() => setDummyArmor(state, bad), RangeError);
    assert.deepStrictEqual(jsonCopy(state), before, 'a rejected call leaves the state untouched');
  });
}

for (const [label, bad] of [
  ['null', null],
  ['the string "5"', '5'],
  ['the string "0"', '0'],
  ['true', true],
  ['[5]', [5]],
]) {
  test(`6.2 setDummyArmor(${label}) throws RangeError: only the listed numbers are accepted`, () => {
    // SPEC 6.2 requires an exact numeric match without coercion.
    const state = trainingAt('knight', -80, 0);
    const before = jsonCopy(state);
    assert.throws(() => setDummyArmor(state, bad), RangeError);
    assert.deepStrictEqual(jsonCopy(state), before);
  });
}

test('6.2 setDummyArmor accepts both listed options at any time', () => {
  const state = trainingAt('knight', -80, 0);
  for (const armor of [5, 0, 0, 5, 5, 0]) {
    setDummyArmor(state, armor);
    assert.strictEqual(state.dummy.armor, armor);
  }
});
