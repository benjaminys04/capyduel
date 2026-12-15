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
  tk,
  trainingAt,
} from './helpers.js';

const T = timing();

function phaseAt(elapsed, W, A) {
  if (elapsed < W) return 'windup';
  if (elapsed < W + A) return 'active';
  return 'recover';
}

test('2.6 tick counts for a player: W 9, A 6, C 36, R 21, L 36', () => {
  assert.deepStrictEqual({ W: T.W, A: T.A, C: T.C, R: T.R, L: T.L }, { W: 9, A: 6, C: 36, R: 21, L: 36 });
  const f = trainingAt('knight', -80, 0).fighters[0];
  assert.equal(f.windupTicks, 9);
  assert.equal(f.swingTicks, 36);
});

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

test('2.6 phase on each tick of a held swing: windup on ticks 1–9, active 10–15, recover 16–36', () => {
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
    ...Array(9).fill('windup'),
    ...Array(6).fill('active'),
    ...Array(21).fill('recover'),
  ];
  assert.deepStrictEqual(phases, expected);
});

test('2.6 the three phases last 9, 6 and 21 ticks (the recover length is C − windup − active)', () => {
  const state = trainingAt('barbarian', -130, 0);
  const counts = { windup: 0, active: 0, recover: 0, ready: 0 };
  for (let tick = 1; tick <= 36; tick += 1) {
    runTicks(state, 1, only(0, tapOn([1])));
    counts[state.fighters[0].swing.phase] += 1;
  }
  assert.deepStrictEqual(counts, { windup: 9, active: 6, recover: 21, ready: 0 });
});

test('2.6 when elapsed reaches L a held attack starts the next swing on that same tick (tick 37)', () => {
  const state = trainingAt('knight', -130, 0);
  runToTick(state, 36, only(0, holdAttack(0)));
  assert.equal(state.fighters[0].swing.phase, 'recover');
  assert.equal(state.fighters[0].swing.elapsed, 35);
  const events = runTicks(state, 1, only(0, holdAttack(0)));
  assertEvents(events, [{ type: 'swing', tick: 37, id: 0, angle: 0 }]);
  assertDeepClose(state.fighters[0].swing, { phase: 'windup', elapsed: 0, angle: 0, hitIds: [], count: 2 });
});

test('2.6 after a single tap the fighter returns to ready on tick 37: elapsed 0, hitIds [], angle and count kept', () => {
  const aim = Math.PI / 4;
  const state = trainingAt('knight', -50, -50, { aim });
  const events = runToTick(state, 36, only(0, tapOn([1], aim)));
  assert.deepStrictEqual(ticksOf(events, 'hit'), [10]);
  assertDeepClose(state.fighters[0].swing, { phase: 'recover', elapsed: 35, angle: aim, hitIds: ['dummy'], count: 1 });
  const after = runTicks(state, 1, only(0, tapOn([1], aim)));
  assert.deepStrictEqual(after, []);
  assertDeepClose(state.fighters[0].swing, { phase: 'ready', elapsed: 0, angle: aim, hitIds: [], count: 1 });
  runTicks(state, 50, only(0, tapOn([1], aim)));
  assertDeepClose(state.fighters[0].swing, { phase: 'ready', elapsed: 0, angle: aim, hitIds: [], count: 1 });
});

test('2.6 the first hit lands W = 9 ticks after the swing start (tick 10), on the first active tick', () => {
  const state = trainingAt('knight', -80, 0);
  const before = runToTick(state, 9, only(0, holdAttack(0)));
  assert.equal(ofType(before, 'hit').length, 0, 'no hit during windup');
  assert.equal(state.fighters[0].swing.phase, 'windup');
  assert.equal(state.dummy.health, 100);
  const events = runTicks(state, 1, only(0, holdAttack(0)));
  assert.deepStrictEqual(ticksOf(events, 'hit'), [10]);
  assert.equal(state.fighters[0].swing.phase, 'active');
  assert.equal(state.fighters[0].swing.elapsed, 9);
  assert.equal(10 - 1, T.W);
});

test('2.6 a hold that begins on tick 5 starts the swing on tick 5 and hits on tick 14', () => {
  const state = trainingAt('barbarian', -80, 0);
  const events = runToTick(state, 60, only(0, (tick) => frame({ aim: 0, attack: tick >= 5 })));
  assert.deepStrictEqual(ticksOf(events, 'swing'), [5, 41]);
  assert.deepStrictEqual(ticksOf(events, 'hit'), [14, 50]);
});

test('2.6 holding attack gives swing starts exactly C = 36 ticks apart', () => {
  const state = trainingAt('knight', -130, 0);
  const events = runToTick(state, 400, only(0, holdAttack(0)));
  const starts = ticksOf(events, 'swing');
  assert.deepStrictEqual(starts, [1, 37, 73, 109, 145, 181, 217, 253, 289, 325, 361, 397]);
  for (let i = 1; i < starts.length; i += 1) assert.equal(starts[i] - starts[i - 1], T.C);
  assert.equal(T.C / CONFIG.tickRate, 0.6, 'the cooldown is 0.6 s from swing start to swing start');
});

test('2.6 swing.count is the number of swings started so far', () => {
  const state = trainingAt('knight', -130, 0);
  let started = 0;
  for (let tick = 1; tick <= 200; tick += 1) {
    const events = runTicks(state, 1, only(0, holdAttack(0)));
    started += ofType(events, 'swing').length;
    assert.equal(state.fighters[0].swing.count, started, `count after tick ${tick}`);
  }
  assert.equal(started, 6);
});

test('2.6 presses during a swing neither restart nor extend it: one swing start in ticks 1–36', () => {
  const state = trainingAt('knight', -130, 0);
  const taps = [1, 4, 7, 10, 13, 16, 19, 22, 25];
  let last = -1;
  const events = [];
  for (let tick = 1; tick <= 36; tick += 1) {
    events.push(...runTicks(state, 1, only(0, tapOn(taps))));
    assert.equal(state.fighters[0].swing.elapsed, last + 1, `elapsed keeps counting on tick ${tick}`);
    last = state.fighters[0].swing.elapsed;
  }
  assert.deepStrictEqual(ticksOf(events, 'swing'), [1]);
  assert.equal(state.fighters[0].swing.count, 1);
});

test('2.3 swing timing is identical for both classes', () => {
  const runs = ['knight', 'barbarian'].map((classId) => {
    const state = trainingAt(classId, -80, 0);
    const phases = [];
    const events = [];
    for (let tick = 1; tick <= 220; tick += 1) {
      events.push(...runTicks(state, 1, only(0, holdAttack(0))));
      phases.push(`${state.fighters[0].swing.phase}:${state.fighters[0].swing.elapsed}`);
    }
    return { phases, swings: ticksOf(events, 'swing'), hits: ticksOf(events, 'hit') };
  });
  assert.deepStrictEqual(runs[0], runs[1]);
  assert.deepStrictEqual(runs[0].hits, [10, 46, 82, 118, 154, 190]);
});

test('2.10 worked example: swings start on ticks 1, 37, 73 …; hits land on ticks 10, 46, 82, 118, 154, 190 and 226', () => {
  const state = trainingAt('barbarian', -80, 0);
  const phaseByTick = {};
  const events = [];
  for (let n = 0; n < 400 && state.tick < 297; n += 1) {
    events.push(...runTicks(state, 1, only(0, holdAttack(0))));
    phaseByTick[state.tick] = state.fighters[0].swing.phase;
  }
  assert.deepStrictEqual(ticksOf(events, 'swing'), [1, 37, 73, 109, 145, 181, 217, 253, 289]);
  for (let tick = 1; tick <= 36; tick += 1) {
    assert.equal(phaseByTick[tick] === 'active', tick >= 10 && tick <= 15, `active exactly on ticks 10 to 15 (tick ${tick})`);
  }
  const hits = ofType(events, 'hit');
  assert.deepStrictEqual(hits.map((h) => h.tick), [10, 46, 82, 118, 154, 190, 226]);
  assert.deepStrictEqual(hits.map((h) => h.damage), [15, 15, 15, 15, 15, 15, 15]);
  assert.deepStrictEqual(hits.map((h) => h.targetHealth), [85, 70, 55, 40, 25, 10, 0]);
});

test('2.10 worked example: the seventh hit breaks the dummy on tick 226 with 105 total damage, 3.75 s after the first swing started', () => {
  const state = trainingAt('barbarian', -80, 0);
  const before = runToTick(state, 225, only(0, holdAttack(0)));
  assert.equal(ofType(before, 'dummyBroken').length, 0);
  assert.equal(state.dummy.broken, false);
  assert.equal(state.dummy.health, 10);
  const events = runTicks(state, 1, only(0, holdAttack(0)));
  assert.deepStrictEqual(ticksOf(events, 'hit'), [226]);
  assert.deepStrictEqual(ticksOf(events, 'dummyBroken'), [226]);
  assert.equal(state.dummy.broken, true);
  assert.equal(state.dummy.health, 0);
  assert.equal(state.stats.totalDamage, 105);
  assert.equal(state.stats.hitCount, 7);
  assert.equal((226 - 1) / CONFIG.tickRate, 3.75);
});

test('2.10 worked example: the dummy resets on tick 298 and not a tick earlier', () => {
  const state = trainingAt('barbarian', -80, 0);
  const events = runToTick(state, 297, only(0, holdAttack(0)));
  assert.equal(ofType(events, 'dummyReset').length, 0);
  assert.equal(state.dummy.broken, true);
  assert.equal(state.dummy.health, 0);
  const last = runTicks(state, 1, only(0, holdAttack(0)));
  assert.deepStrictEqual(ticksOf(last, 'dummyReset'), [298]);
  assert.equal(state.dummy.broken, false);
  assert.equal(state.dummy.lastResetTick, 298);
  assert.equal(298 - 226, tk(CONFIG.training.dummy.resetDelay));
});

test('2.9 / 2.10 worked example continued: the swing that is active on the reset tick hits the fresh dummy on tick 298', () => {
  // Swing starts stay 36 apart (…, 253, 289), so tick 298 is the first active tick of the swing begun on 289.
  // 2.9: the dummy "can be hit again on that same tick".
  const state = trainingAt('barbarian', -80, 0);
  runToTick(state, 297, only(0, holdAttack(0)));
  const events = runTicks(state, 1, only(0, holdAttack(0)));
  assertEvents(events, [
    { type: 'dummyReset', tick: 298 },
    { type: 'hit', tick: 298, attackerId: 0, targetId: 'dummy', damage: 15, targetHealth: 85, x: 0, y: 0, angle: 0 },
  ]);
  assert.equal(state.dummy.health, 85);
  assert.equal(state.stats.totalDamage, 120);
  assert.equal(state.stats.hitCount, 8);
});

test('2.10 the same schedule for a Knight on armor 0: ten hits of 10, break on tick 334, reset on tick 406', () => {
  const state = trainingAt('knight', -80, 0);
  const events = runToTick(state, 405, only(0, holdAttack(0)));
  const hitTicks = Array.from({ length: 10 }, (_, k) => 10 + 36 * k);
  assert.deepStrictEqual(ticksOf(events, 'hit'), hitTicks);
  assert.equal(hitTicks[9], 334);
  assert.deepStrictEqual(ticksOf(events, 'dummyBroken'), [334]);
  assert.equal(ofType(events, 'dummyReset').length, 0);
  const last = runTicks(state, 1, only(0, holdAttack(0)));
  assert.deepStrictEqual(ticksOf(last, 'dummyReset'), [406]);
});

test('2.6 a fighter with a longer windupTicks and swingTicks (as the phase 3 bot) still opens its hit window and recovers for 21 ticks', () => {
  const state = trainingAt('knight', -80, 0);
  const f = state.fighters[0];
  const W = tk(CONFIG.bot.windup);
  f.windupTicks = W;
  f.swingTicks = W + T.A + T.R;
  assert.equal(f.swingTicks, 63);
  const counts = { windup: 0, active: 0, recover: 0, ready: 0 };
  const events = [];
  for (let tick = 1; tick <= f.swingTicks; tick += 1) {
    events.push(...runTicks(state, 1, only(0, holdAttack(0))));
    assert.equal(f.swing.phase, phaseAt(tick - 1, W, T.A), `phase after tick ${tick}`);
    assert.equal(f.swing.elapsed, tick - 1);
    counts[f.swing.phase] += 1;
  }
  assert.deepStrictEqual(counts, { windup: 36, active: 6, recover: 21, ready: 0 });
  assert.deepStrictEqual(ticksOf(events, 'swing'), [1]);
  assert.deepStrictEqual(ticksOf(events, 'hit'), [1 + W], 'the hit window opens after the long windup (tick 37)');
  const next = runTicks(state, 1, only(0, holdAttack(0)));
  assert.deepStrictEqual(ticksOf(next, 'swing'), [64], 'the next swing starts when elapsed reaches swingTicks');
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
  const events = runToTick(state, 70, only(0, holdAttack(0)));
  assert.deepStrictEqual(ticksOf(events, 'swing'), [1, 31, 61]);
  assert.deepStrictEqual(ticksOf(events, 'hit'), [4, 34, 64]);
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
  assert.deepStrictEqual(ticksOf(later, 'hit'), [1 + T.W], 'the new swing hits the dummy 9 ticks after its start');
});
