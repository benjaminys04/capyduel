// Topic 3: swing timing (SPEC 2.6, 2.10, 4.2): start tick, phase per tick, first hit, spacing, the worked example.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import {
  assertDeepClose,
  assertEvents,
  frame,
  holdAttack,
  ofType,
  only,
  runTicks,
  runToTick,
  tapOn,
  ticksOf,
  timing,
  hitSeries,
  trainingAt,
} from './helpers.js';

const T = timing();

function phaseAt(elapsed, W, A) {
  if (elapsed < W) return 'windup';
  if (elapsed < W + A) return 'active';
  return 'recover';
}

for (const classId of Object.keys(CONFIG.kits)) {
  test('K1 2.6 stored swing timing for ' + classId, () => {
    const t = timing(CONFIG, classId);
    const f = trainingAt(classId, -80, 0).fighters[0];
    assert.deepEqual([f.windupTicks, f.activeTicks, f.swingTicks], [t.W, t.A, t.L]);
  });
}

test('2.6 with attack held from the first tick the swing starts on tick 1', () => {
  const state = trainingAt('knight', -80, 0);
  const events = runTicks(state, 1, only(0, holdAttack(0)));
  assertEvents(events, [{ type: 'swing', tick: 1, id: 0, angle: 0 }]);
  assertDeepClose(state.fighters[0].swing, { phase: 'windup', elapsed: 0, angle: 0, hitIds: [], count: 1 });
});

test('2.6 a fighter that is not attacking stays ready and emits nothing', () => {
  const state = trainingAt('knight', -80, 0);
  const events = runTicks(state, 60, only(0, frame({ aim: 0 })));
  assert.deepStrictEqual(events, []);
  assertDeepClose(state.fighters[0].swing, { phase: 'ready', elapsed: 0, angle: 0, hitIds: [], count: 0 });
});

test('2.6 phase on each tick of a held swing', () => {
  const state = trainingAt('knight', -130, 0);
  const phases = [];
  for (let tick = 1; tick <= T.L; tick += 1) {
    runTicks(state, 1, only(0, holdAttack(0)));
    const swing = state.fighters[0].swing;
    assert.equal(swing.elapsed, tick - 1, `elapsed after tick ${tick}`);
    assert.equal(swing.phase, phaseAt(tick - 1, T.W, T.A), `phase after tick ${tick}`);
    assert.equal(swing.count, 1, `count after tick ${tick}`);
    phases.push(swing.phase);
  }
  const expected = [
    ...Array(T.W).fill('windup'),
    ...Array(T.A).fill('active'),
    ...Array(T.R).fill('recover'),
  ];
  assert.deepStrictEqual(phases, expected);
});

test('2.6 Barbarian phase lengths including recovery', () => {
  const B = timing(CONFIG, 'barbarian');
  const state = trainingAt('barbarian', -130, 0);
  const counts = { windup: 0, active: 0, recover: 0, ready: 0 };
  for (let tick = 1; tick <= B.L; tick += 1) {
    runTicks(state, 1, only(0, tapOn([1])));
    counts[state.fighters[0].swing.phase] += 1;
  }
  assert.deepStrictEqual(counts, { windup: B.W, active: B.A, recover: B.R, ready: 0 });
});

test('2.6 when elapsed reaches L a held attack starts the next swing on that same tick', () => {
  const state = trainingAt('knight', -130, 0);
  runToTick(state, T.L, only(0, holdAttack(0)));
  assert.equal(state.fighters[0].swing.phase, 'recover');
  assert.equal(state.fighters[0].swing.elapsed, T.L - 1);
  const events = runTicks(state, 1, only(0, holdAttack(0)));
  assertEvents(events, [{ type: 'swing', tick: 1 + T.L, id: 0, angle: 0 }]);
  assertDeepClose(state.fighters[0].swing, { phase: 'windup', elapsed: 0, angle: 0, hitIds: [], count: 2 });
});

test('2.6 after a single tap the fighter returns to ready after L ticks: elapsed 0, hitIds [], angle and count kept', () => {
  const aim = Math.PI / 4;
  const state = trainingAt('knight', -50, -50, { aim });
  const events = runToTick(state, T.L, only(0, tapOn([1], aim)));
  assert.deepStrictEqual(ticksOf(events, 'hit'), [1 + T.W]);
  assertDeepClose(state.fighters[0].swing, { phase: 'recover', elapsed: T.L - 1, angle: aim, hitIds: ['dummy'], count: 1 });
  const after = runTicks(state, 1, only(0, tapOn([1], aim)));
  assert.deepStrictEqual(after, []);
  assertDeepClose(state.fighters[0].swing, { phase: 'ready', elapsed: 0, angle: aim, hitIds: [], count: 1 });
  runTicks(state, 50, only(0, tapOn([1], aim)));
  assertDeepClose(state.fighters[0].swing, { phase: 'ready', elapsed: 0, angle: aim, hitIds: [], count: 1 });
});

test('2.6 the first hit lands W ticks after the swing start, on the first active tick', () => {
  const state = trainingAt('knight', -80, 0);
  const before = runToTick(state, T.W, only(0, holdAttack(0)));
  assert.equal(ofType(before, 'hit').length, 0, 'no hit during windup');
  assert.equal(state.fighters[0].swing.phase, 'windup');
  assert.equal(state.dummy.health, 100);
  const events = runTicks(state, 1, only(0, holdAttack(0)));
  assert.deepStrictEqual(ticksOf(events, 'hit'), [1 + T.W]);
  assert.equal(state.fighters[0].swing.phase, 'active');
  assert.equal(state.fighters[0].swing.elapsed, T.W);
});

test('2.6 a hold that begins on tick 5 starts the swing on tick 5 and hits after windup', () => {
  const state = trainingAt('barbarian', -80, 0);
  const { W, L } = timing(CONFIG, 'barbarian');
  const events = runToTick(state, 5 + L + W, only(0, tick => frame({ attack: tick >= 5 })));
  assert.deepEqual(ticksOf(events, 'swing'), [5, 5 + L]);
  assert.deepEqual(ticksOf(events, 'hit'), [5 + W, 5 + L + W]);
});

test('2.6 holding attack gives swing starts exactly L ticks apart', () => {
  const state = trainingAt('knight', -130, 0);
  const events = runToTick(state, 12 * T.L, only(0, holdAttack()));
  assert.deepEqual(ticksOf(events, 'swing'), Array.from({ length: 12 }, (_, i) => 1 + i * T.L));
});

test('2.6 swing.count is the number of swings started so far', () => {
  const state = trainingAt('knight', -130, 0);
  let started = 0;
  for (let tick = 1; tick <= 200; tick += 1) {
    const events = runTicks(state, 1, only(0, holdAttack(0)));
    started += ofType(events, 'swing').length;
    assert.equal(state.fighters[0].swing.count, started, `count after tick ${tick}`);
  }
  assert.equal(started, Math.ceil(200 / T.L));
});

test('2.6 presses during a swing neither restart nor extend it: one swing start in the first L ticks', () => {
  const state = trainingAt('knight', -130, 0);
  const taps = [1, 4, 7, 10, 13, 16, 19, 22, 25];
  let last = -1;
  const events = [];
  for (let tick = 1; tick <= T.L; tick += 1) {
    events.push(...runTicks(state, 1, only(0, tapOn(taps))));
    assert.equal(state.fighters[0].swing.elapsed, last + 1, `elapsed keeps counting on tick ${tick}`);
    last = state.fighters[0].swing.elapsed;
  }
  assert.deepStrictEqual(ticksOf(events, 'swing'), [1]);
  assert.equal(state.fighters[0].swing.count, 1);
});

for (const classId of Object.keys(CONFIG.kits)) {
  const { W, A, L, RESET } = timing(CONFIG, classId);
  const expected = hitSeries(classId);
  const last = expected.at(-1);
  test('K1 2.10 ' + classId + ' held swings and worked hit sequence', () => {
    const state = trainingAt(classId, -80, 0);
    const events = [];
    for (let tick = 1; tick <= last.tick; tick++) {
      events.push(...runTicks(state, 1, only(0, holdAttack())));
      assert.equal(state.fighters[0].swing.phase, phaseAt((tick - 1) % L, W, A));
    }
    assert.deepEqual(ticksOf(events, 'swing'), expected.map(h => h.tick - W));
    assert.deepEqual(ofType(events, 'hit').map(h => [h.tick, h.damage, h.targetHealth]),
      expected.map(h => [h.tick, h.damage, h.targetHealth]));
  });

  test('K1 2.10 ' + classId + ' break tick and total damage', () => {
    const state = trainingAt(classId, -80, 0);
    const before = runToTick(state, last.tick - 1, only(0, holdAttack()));
    assert.equal(ofType(before, 'dummyBroken').length, 0);
    assert.equal(state.dummy.health, expected.at(-2).targetHealth);
    assert.deepEqual(ticksOf(runTicks(state, 1, only(0, holdAttack())), 'dummyBroken'), [last.tick]);
    assert.equal(state.dummy.health, 0);
    assert.equal(state.stats.totalDamage, last.total);
    assert.equal(state.stats.hitCount, expected.length);
  });

  test('K1 2.10 ' + classId + ' dummy resets exactly on schedule', () => {
    const state = trainingAt(classId, -80, 0);
    const before = runToTick(state, last.tick + RESET - 1, only(0, holdAttack()));
    assert.equal(ofType(before, 'dummyReset').length, 0);
    assert.equal(state.dummy.broken, true);
    assert.deepEqual(ticksOf(runTicks(state, 1, only(0, holdAttack())), 'dummyReset'), [last.tick + RESET]);
    assert.equal(state.dummy.lastResetTick, last.tick + RESET);
    assert.equal(state.dummy.broken, false);
  });
}

test('2.9 a swing active on the reset tick hits the fresh dummy', () => {
  const state = trainingAt('knight', -80, 0);
  const reset = hitSeries('knight').at(-1).tick + T.RESET;
  runToTick(state, reset - T.RESET, only(0, holdAttack()));
  assert.equal(state.stats.hitCount, 9, 'the ninth hit breaks the unarmored dummy');
  runToTick(state, reset - 1, only(0, tapOn([reset - T.W])));
  assertEvents(runTicks(state, 1), [
    { type: 'dummyReset', tick: reset },
    { type: 'hit', tick: reset, attackerId: 0, targetId: 'dummy', damage: 12, power: 1, streak: 0,
      absorbed: 0, targetArmor: 0, targetHealth: 88, x: 0, y: 0, angle: 0 },
  ]);
});

test('2.6 stored long windup and active duration still leave the expected recovery', () => {
  const state = trainingAt('knight', -80, 0);
  const f = state.fighters[0];
  const W = T.W * 2;
  f.windupTicks = W;
  f.activeTicks = T.A + 1;
  f.swingTicks = W + f.activeTicks + T.R;
  const counts = { windup: 0, active: 0, recover: 0, ready: 0 };
  const events = [];
  for (let tick = 1; tick <= f.swingTicks; tick += 1) {
    events.push(...runTicks(state, 1, only(0, holdAttack(0))));
    assert.equal(f.swing.phase, phaseAt(tick - 1, W, f.activeTicks), `phase after tick ${tick}`);
    assert.equal(f.swing.elapsed, tick - 1);
    counts[f.swing.phase] += 1;
  }
  assert.deepStrictEqual(counts, { windup: W, active: f.activeTicks, recover: T.R, ready: 0 });
  assert.deepStrictEqual(ticksOf(events, 'swing'), [1]);
  assert.deepStrictEqual(ticksOf(events, 'hit'), [1 + W], 'the hit window opens after the long windup');
  const next = runTicks(state, 1, only(0, holdAttack(0)));
  assert.deepStrictEqual(ticksOf(next, 'swing'), [1 + f.swingTicks], 'the next swing starts when elapsed reaches swingTicks');
});

test('2.6 a long-windup fighter holding attack swings every swingTicks = 63 ticks and hits 36 ticks after each start', () => {
  const state = trainingAt('barbarian', -80, 0);
  const f = state.fighters[0];
  f.windupTicks = 36;
  f.swingTicks = 63;
  const events = runToTick(state, 200, only(0, holdAttack(0)));
  assert.deepStrictEqual(ticksOf(events, 'swing'), [1, 64, 127, 190]);
  assert.deepStrictEqual(ticksOf(events, 'hit'), [37, 100, 163]);
});

test('6.2 step reads windupTicks and swingTicks from the fighter: a shorter windup hits sooner and repeats sooner', () => {
  const state = trainingAt('knight', -80, 0);
  const f = state.fighters[0];
  f.windupTicks = 3;
  f.swingTicks = 3 + T.A + T.R;
  const events = runToTick(state, 3 * f.swingTicks, only(0, holdAttack(0)));
  assert.deepStrictEqual(ticksOf(events, 'swing'), [1, 1 + f.swingTicks, 1 + 2 * f.swingTicks]);
  assert.deepStrictEqual(ticksOf(events, 'hit'), [4, 4 + f.swingTicks, 4 + 2 * f.swingTicks]);
});

test('2.6 starting a swing sets elapsed = 0 and hitIds = []: values left on a ready fighter do not leak into the new swing', () => {
  // The simulation itself always leaves elapsed 0 and hitIds empty on a ready fighter, so the stale values are written
  // by the test. 2.6 "Start" lists elapsed = 0 and hitIds = [] among the fields a start sets; this checks that sentence on its own.
  const state = trainingAt('knight', -80, 0);
  state.fighters[0].swing.hitIds = ['dummy'];
  state.fighters[0].swing.elapsed = 5;
  const first = runTicks(state, 1, only(0, tapOn([1])));
  assert.deepStrictEqual(ticksOf(first, 'swing'), [1]);
  assertDeepClose(state.fighters[0].swing, { phase: 'windup', elapsed: 0, angle: 0, hitIds: [], count: 1 }, 1e-9, 'swing after the start tick');
  const later = runToTick(state, T.L, only(0, tapOn([1])));
  assert.deepStrictEqual(ticksOf(later, 'hit'), [1 + T.W], 'the new swing hits the dummy W ticks after its start');
});
