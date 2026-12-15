// Tests that close the gaps a mutation check found in this suite (logs/T1-gaps.md): each one fails on a single
// wrong change of the simulation that no other test noticed. Written from the spec by the reviewer of the unit tests.

import assert from 'node:assert/strict';
import test from 'node:test';
import { CONFIG } from '../../src/config.js';
import { createDuel, createTraining, step } from '../../src/core/sim.js';
import {
  EPS, altConfig, assertClose, dist, duelAt, frame, holdAttack, ofType, only, radial, runTicks, runToTick, tapOn, ticksOf,
  timing, trainingAt,
} from './helpers.js';

const T = timing();
const HIT_TICK = 1 + T.W; // a swing started on tick 1 lands on tick 10
const inside = (angle) => angle > -Math.PI && angle <= Math.PI; // strict: −π itself is outside (−π, π]

// ---- GAP 1 (mutant C02) → tests/unit/00-api-state.test.js -----------------------------------------------------------

test('1 every angle stored in the state is wrapped: a spawn aim outside (−π, π] is stored as wrap(aim) (config copy)', () => {
  const config = altConfig((c) => {
    c.training.playerSpawn.aim = 7; // wrap(7) = 7 − 2π
    c.duel.spawns[0].aim = -Math.PI; // wrap(−π) = +π: the interval is half-open
    c.duel.spawns[1].aim = 3 * Math.PI + 1; // wrap = 1 − π
  });

  const training = createTraining({ classId: 'knight' }, config);
  assertClose(training.fighters[0].aim, 7 - 2 * Math.PI, 1e-12, 'training aim');
  assert.ok(inside(training.fighters[0].aim), 'training aim inside (−π, π]');

  const duel = createDuel({ fighters: [{ classId: 'knight' }, { classId: 'barbarian' }], countdown: 0 }, config);
  assert.strictEqual(duel.fighters[0].aim, Math.PI, 'a spawn aim of −π is stored as +π');
  assertClose(duel.fighters[1].aim, 1 - Math.PI, 1e-12, 'duel aim of fighter 1');
  assert.ok(inside(duel.fighters[1].aim), 'duel aim inside (−π, π]');

  // The stored aim is what a first swing without an aim input uses, so the swing event must be wrapped too.
  const events = step(training, { 0: { attack: true } }, config);
  const swing = ofType(events, 'swing')[0];
  assert.ok(swing, 'the swing starts');
  assertClose(swing.angle, 7 - 2 * Math.PI, 1e-12, 'swing.angle of the event');
  assert.ok(inside(training.fighters[0].swing.angle), 'swing.angle inside (−π, π]');
});

// ---- GAP 2 (mutant R01; X36 is killed only by core-smoke) → tests/unit/14-events.test.js ---------------------------

test('1 / 6.2 a blow whose direction is exactly −π is reported as +π: hit.angle and lastHitAngle lie in (−π, π]', () => {
  // The existing test "hit event angle is wrapped: a blow from the right has angle π (not −π)" cannot fail:
  // with both fighters on y = 0, atan2(+0, −80) is already +π. Here the target stands a hair above the line,
  // so atan2(dy, dx) is exactly −Math.PI and only the wrap of section 1 turns it into +π.
  assert.strictEqual(Math.atan2(-1e-17, -80), -Math.PI, 'set-up: the raw direction is −π');
  const state = duelAt('knight', 'knight', { ax: 40, ay: 0, bx: -40, by: -1e-17 });
  const events = runTicks(state, HIT_TICK, only(0, tapOn([1], Math.PI)));
  const hit = ofType(events, 'hit')[0];
  assert.ok(hit, 'the blow lands');
  assert.equal(hit.attackerId, 0);
  assert.strictEqual(hit.angle, Math.PI, 'hit.angle');
  assert.strictEqual(state.fighters[1].lastHitAngle, Math.PI, 'lastHitAngle');
});

// ---- GAP 3 (mutants C07 and R07) → tests/unit/17-config-driven.test.js ---------------------------------------------

test('2.6 each swing duration is rounded to ticks on its own: windup 0.158 s and active 0.108 s give W 9, A 6, R 21, L 36', () => {
  // 9.48 and 6.48 ticks. R = C − ticks(windup) − A = 36 − 9 − 6 = 21, so L stays 36. Rounding (C − windup − active)
  // in seconds gives 20, and rounding (windup + active) as one span gives a 7-tick hit window.
  const config = altConfig((c) => {
    c.swing.windup = 0.158;
    c.swing.active = 0.108;
  });
  const t = timing(config);
  assert.deepStrictEqual([t.W, t.A, t.R, t.L], [9, 6, 21, 36], 'tick counts by the rule of section 1');

  const state = trainingAt('knight', -60, 0, { config });
  assert.equal(state.fighters[0].windupTicks, 9);
  assert.equal(state.fighters[0].swingTicks, 36);

  const events = [];
  const phases = [];
  for (let tick = 1; tick <= 80; tick += 1) {
    events.push(...step(state, { 0: holdAttack(0) }, config));
    phases.push(state.fighters[0].swing.phase);
  }
  const expected = [];
  for (let tick = 1; tick <= 80; tick += 1) {
    const elapsed = (tick - 1) % 36;
    expected.push(elapsed < 9 ? 'windup' : elapsed < 15 ? 'active' : 'recover');
  }
  assert.deepStrictEqual(phases, expected, 'windup on 9 ticks, active on 6, recover on 21');
  assert.deepStrictEqual(ticksOf(events, 'swing'), [1, 37, 73]);
  assert.deepStrictEqual(ticksOf(events, 'hit'), [10, 46]);
});

// ---- GAP 4 (mutant D35) → tests/unit/14-events.test.js -------------------------------------------------------------

test('6.2 order: hit, defeat, dummyBroken on one tick (a training fighter at 0 health lands the breaking blow)', () => {
  // Set health to 0 while the fighter is still alive. The seventh hit lands before step 8
  // marks the defeat and then breaks the dummy.
  const state = trainingAt('barbarian', -60, 0);
  runToTick(state, 225, only(0, holdAttack(0)));
  assert.equal(state.dummy.health, 10, 'set-up: six hits landed, the seventh is due on tick 226');
  state.fighters[0].health = 0;
  const events = step(state, { 0: holdAttack(0) });
  assert.deepStrictEqual(events.map((e) => e.type), ['hit', 'defeat', 'dummyBroken']);
  assert.deepStrictEqual(events.map((e) => e.tick), [226, 226, 226]);
  assert.equal(state.fighters[0].alive, false);
  assert.equal(state.dummy.broken, true);
  assert.equal(state.result, null, 'no result outside a duel');
});

// ---- GAP 5 (mutant R12) → tests/unit/13b-countdown.test.js ---------------------------------------------------------

test('2.10 step 3: the collision passes are skipped during the countdown: overlapping spawns separate only on the fight tick (config copy)', () => {
  const config = altConfig((c) => {
    c.duel.spawns[0].x = -10; // 20 wu apart: the two bodies overlap by 32 wu
    c.duel.spawns[1].x = 10;
    c.duel.countdown = 0.5;
  });
  const fightTick = timing(config).COUNTDOWN; // 30
  const state = createDuel({ fighters: [{ classId: 'knight' }, { classId: 'barbarian' }] }, config);
  runTicks(state, fightTick - 1, {}, config);
  assert.deepStrictEqual(state.fighters.map((f) => [f.x, f.y]), [[-10, 0], [10, 0]], 'nothing moves before the fight tick');
  assert.deepStrictEqual(state.fighters.map((f) => [f.vx, f.vy]), [[0, 0], [0, 0]]);

  const events = runTicks(state, 1, {}, config);
  assert.deepStrictEqual(events.map((e) => e.type), ['fight']);
  assertClose(state.fighters[0].x, -26, EPS, 'fighter 0 after the first live tick');
  assertClose(state.fighters[1].x, 26, EPS, 'fighter 1 after the first live tick');
});

test('2.10 step 3: the fence clamp is skipped during the countdown: a spawn outside the limit is clamped on the fight tick (config copy)', () => {
  const config = altConfig((c) => {
    c.duel.spawns[0].x = -300; // outside 270 − 26 = 244
    c.duel.countdown = 0.5;
  });
  const fightTick = timing(config).COUNTDOWN;
  const state = createDuel({ fighters: [{ classId: 'knight' }, { classId: 'knight' }] }, config);
  runTicks(state, fightTick - 1, {}, config);
  assert.equal(state.fighters[0].x, -300, 'untouched while the countdown runs');
  runTicks(state, 1, {}, config);
  assertClose(state.fighters[0].x, -(CONFIG.arena.grassRadius - CONFIG.fighter.radius), EPS, 'clamped on the fight tick');
});

// ---- GAP 6 (mutant R25) → tests/unit/15-input-sanitising.test.js ---------------------------------------------------

for (const [label, classId] of [
  ['the array ["knight"]', ['knight']],
  ['the array ["barbarian"]', ['barbarian']],
  ['an object whose toString() gives "knight"', { toString: () => 'knight' }],
]) {
  test(`6.2 a classId that only converts to a class id is unknown: ${label} throws RangeError`, () => {
    assert.throws(() => createTraining({ classId }), RangeError);
    assert.throws(() => createDuel({ fighters: [{ classId }, { classId: 'knight' }] }), RangeError);
    assert.throws(() => createDuel({ fighters: [{ classId: 'knight' }, { classId }], countdown: 0 }), RangeError);
  });
}

// ---- GAP 7 (mutants C10 and R40) → tests/unit/15-input-sanitising.test.js ------------------------------------------

// SPEC 6.2 "Exact values only" now settles this: the value itself must be a number in armorOptions; undefined and
// null count as not given and take the default (tested in 21-settled-points.test.js).
for (const [label, armor] of [['the string "5"', '5'], ['the string "0"', '0'], ['true', true], ['[5]', [5]]]) {
  test(`6.2 createTraining throws RangeError for dummyArmor ${label}: only the listed numbers are accepted`, () => {
    assert.throws(() => createTraining({ classId: 'knight', dummyArmor: armor }), RangeError);
    assert.throws(() => createTraining({ classId: 'barbarian', dummyArmor: armor, name: 'x' }), RangeError);
  });
}

// ---- GAP 8 (mutant C01) → tests/unit/00-api-state.test.js ----------------------------------------------------------

test('6.2 only a MISSING name gets the default: an empty-string name is kept', () => {
  // Decided by the SPEC.md edit of 14 Dec, 15:00 (6.2): "A name that is missing, null or not a string becomes the
  // default name". The empty string is a string, so it is kept. (Before that edit the point was open.)
  // The cases null and "not a string" are in out/review-tests/round2/round2.test.js.
  assert.strictEqual(createTraining({ classId: 'knight', name: '' }).fighters[0].name, '');
  const duel = createDuel({ fighters: [{ classId: 'knight', name: '' }, { classId: 'barbarian' }] });
  assert.strictEqual(duel.fighters[0].name, '');
  assert.strictEqual(duel.fighters[1].name, CONFIG.classes.barbarian.name);
});

// ---- OPTIONAL, hand-built states (mutants R38 and X35) → tests/unit/13-defeat-result.test.js -----------------------

test('4.3 life is one way: a defeated fighter stays defeated when its health is written back above 0 (health written by the test)', () => {
  const state = duelAt('barbarian', 'barbarian');
  state.fighters[1].health = 10;
  runTicks(state, HIT_TICK, only(0, tapOn([1], 0)));
  assert.equal(state.fighters[1].alive, false, 'set-up: knocked out on tick 10');
  state.fighters[1].health = 50;
  const { x, y } = state.fighters[1];
  const events = runTicks(state, 20, { 1: frame({ moveX: 1, aim: 1, attack: true }) });
  assert.equal(state.fighters[1].alive, false);
  assert.equal(state.fighters[1].defeatedAtTick, HIT_TICK);
  assert.deepStrictEqual([state.fighters[1].x, state.fighters[1].y], [x, y], 'still ignores input');
  assert.deepStrictEqual(events, [], 'no second defeat, no swing');
});

test('2.6 targets are the other LIVING fighters: a swing through a defeated fighter hits nothing (result cleared by the test)', () => {
  // No rule produces a defeated fighter without a result, so the test clears the result itself.
  const state = duelAt('barbarian', 'barbarian');
  state.fighters[1].health = 10;
  runTicks(state, HIT_TICK, only(0, tapOn([1], 0)));
  assert.equal(state.fighters[1].alive, false, 'set-up: knocked out on tick 10');
  state.result = null;
  const events = runTicks(state, 90, only(0, holdAttack(0)));
  assert.ok(ofType(events, 'swing').length >= 1, 'the survivor swings again');
  assert.deepStrictEqual(ofType(events, 'hit'), [], 'the defeated fighter is not a target');
  assert.equal(state.fighters[1].flashLeft, 0);
});

// ---- GAP 9, low priority (mutant Y10) → tests/unit/17-config-driven.test.js ----------------------------------------

test('2.5 the half-and-half push between two fighters is not a config number: swingMoveFactor 0.25 still splits the overlap in two (config copy)', () => {
  const config = altConfig((c) => {
    c.fighter.swingMoveFactor = 0.25;
  });
  const state = duelAt('knight', 'knight', { ax: -20, bx: 20, config }); // 40 wu apart: 12 wu of overlap
  runTicks(state, 1, {}, config);
  assertClose(state.fighters[0].x, -26, EPS, 'fighter 0');
  assertClose(state.fighters[1].x, 26, EPS, 'fighter 1');
});

// ---- THIN SPOTS: rules that only the pseudo-random model of 18 catches today (mutants P12, D08, K06) ---------------

test('2.6 every press sets the buffer again: a second press while the buffer is running restarts it at 9', () => {
  // → tests/unit/06-press-buffer.test.js
  const state = trainingAt('knight', -200, 0);
  const events = [];
  const buffer = {};
  for (let tick = 1; tick <= 40; tick += 1) {
    events.push(...step(state, { 0: frame({ attack: tick === 1 || tick === 24 || tick === 30 }) }));
    buffer[tick] = state.fighters[0].bufferLeft;
  }
  assert.equal(buffer[24], T.BUFFER, 'press on tick 24');
  assert.equal(buffer[29], T.BUFFER - 5, 'five ticks later');
  assert.equal(buffer[30], T.BUFFER, 'the press on tick 30 restarts the buffer');
  // The first buffer alone would have run out on tick 33; the second one reaches the ready tick 37.
  assert.deepStrictEqual(ticksOf(events, 'swing'), [1, 37]);
});

test('2.8 defeat sets vx and vy to 0 for a victim that was walking when the blow landed', () => {
  // → tests/unit/13-defeat-result.test.js
  const state = duelAt('barbarian', 'barbarian', { ax: -40, bx: 60 });
  state.fighters[1].health = 10;
  const inputs = (tick) => ({ 0: frame({ aim: 0, attack: tick === 1 }), 1: frame({ moveX: -1, moveY: 0.5, aim: Math.PI }) });
  runTicks(state, HIT_TICK - 1, inputs);
  assert.ok(state.fighters[1].vx < -100 && state.fighters[1].vy > 50, 'set-up: the victim is walking on both axes');
  const events = runTicks(state, 1, inputs);
  assert.deepStrictEqual(events.map((e) => e.type), ['hit', 'defeat', 'result']);
  assert.strictEqual(state.fighters[1].vx, 0);
  assert.strictEqual(state.fighters[1].vy, 0);
  assert.strictEqual(state.fighters[1].moving, false);
});

test('2.10 / 6.2 during the countdown attackHeld follows the SANITISED attack: only true or 1 count', () => {
  // → tests/unit/13b-countdown.test.js
  const state = createDuel({ fighters: [{ classId: 'knight' }, { classId: 'barbarian' }] });
  step(state, { 0: { attack: 'yes' }, 1: { attack: 2 } });
  assert.deepStrictEqual(state.fighters.map((f) => f.attackHeld), [false, false]);
  step(state, { 0: { attack: 1 }, 1: { attack: true } });
  assert.deepStrictEqual(state.fighters.map((f) => f.attackHeld), [true, true]);
  step(state, { 0: { attack: [1] }, 1: { attack: '1' } });
  assert.deepStrictEqual(state.fighters.map((f) => f.attackHeld), [false, false]);
});

test('2.8 after a result the fence and the bodies still hold (only swing starts and hits are switched off)', () => {
  // → tests/unit/13-defeat-result.test.js. Today only the pseudo-random duels of 18 and core-smoke catch mutant R39.
  const state = duelAt('barbarian', 'barbarian');
  state.fighters[1].health = 10;
  runTicks(state, HIT_TICK, only(0, tapOn([1], 0)));
  assert.ok(state.result, 'set-up: knockout on tick 10');
  runTicks(state, 120, only(0, frame({ moveX: 1 })));
  assertClose(radial(state.fighters[0]), CONFIG.arena.grassRadius - CONFIG.fighter.radius, EPS, 'the survivor stops at the fence');

  // Two living fighters under a result written by the test (a forfeit, as in phase 4) still cannot overlap.
  const forfeit = duelAt('knight', 'knight');
  forfeit.result = { winnerId: 0, reason: 'forfeit' };
  runTicks(forfeit, 30, { 0: frame({ moveX: 1 }), 1: frame({ moveX: -1, aim: Math.PI }) });
  assertClose(dist(forfeit.fighters[0], forfeit.fighters[1]), 2 * CONFIG.fighter.radius, EPS, 'still 52 wu apart');
});
