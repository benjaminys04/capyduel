// Topic 10: timers (SPEC 2.7 steps 3 and 6, 2.9, 2.10 step 2 and the timer rule).
// Timer rule: a timer set to N on tick T reads N after tick T, N − 1 after tick T + 1, and 0 after tick T + N.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDuel } from '../../src/core/sim.js';
import {
  altConfig,
  duelAt,
  frame,
  hitSeries,
  holdAttack,
  only,
  runTicks,
  runToTick,
  tapOn,
  ticksOf,
  timing,
  trainingAt,
} from './helpers.js';

const T = timing();
const B = timing(undefined, 'barbarian');
const BREAK = hitSeries('barbarian').at(-1).tick;
const HIT_TICK = 1 + T.W;

function hitDuel() {
  const state = duelAt('knight', 'knight');
  const events = runTicks(state, HIT_TICK, only(0, tapOn([1], 0)));
  assert.deepStrictEqual(ticksOf(events, 'hit'), [HIT_TICK]);
  return state;
}

test('2.7 timer lengths: flash 7 ticks, hit reaction 15 ticks', () => {
  assert.equal(T.FLASH, 7);
  assert.equal(T.REACT, 15);
});

test('2.7 / 2.10 flashLeft of a hit fighter reads 7 after the hit tick, then 6, 5, … and 0 after tick T + 7', () => {
  const state = hitDuel();
  const target = state.fighters[1];
  assert.equal(target.flashLeft, 7, 'after the hit tick');
  for (let n = 1; n <= 12; n += 1) {
    runTicks(state, 1, {});
    assert.equal(target.flashLeft, Math.max(0, T.FLASH - n), `flashLeft after tick T + ${n}`);
  }
});

test('2.7 / 2.10 hitReactLeft of a hit fighter reads 15 after the hit tick, then 14, 13, … and 0 after tick T + 15', () => {
  const state = hitDuel();
  const target = state.fighters[1];
  assert.equal(target.hitReactLeft, 15, 'after the hit tick');
  for (let n = 1; n <= 22; n += 1) {
    runTicks(state, 1, {});
    assert.equal(target.hitReactLeft, Math.max(0, T.REACT - n), `hitReactLeft after tick T + ${n}`);
  }
});

test('2.7 before the hit tick the timers are 0, and the attacker\'s own timers are not touched by its hit', () => {
  const state = duelAt('knight', 'knight');
  for (let tick = 1; tick < HIT_TICK; tick += 1) {
    runTicks(state, 1, only(0, tapOn([1], 0)));
    assert.equal(state.fighters[1].flashLeft, 0, `target flashLeft after tick ${tick}`);
    assert.equal(state.fighters[1].hitReactLeft, 0, `target hitReactLeft after tick ${tick}`);
  }
  runTicks(state, 1, only(0, tapOn([1], 0)));
  assert.equal(state.fighters[1].flashLeft, 7);
  assert.equal(state.fighters[0].flashLeft, 0);
  assert.equal(state.fighters[0].hitReactLeft, 0);
});

test('2.7 / 2.10 flashLeft of the dummy reads 7 after the hit tick and 0 after tick T + 7', () => {
  const state = trainingAt('knight', -80, 0);
  runTicks(state, HIT_TICK - 1, only(0, tapOn([1])));
  assert.equal(state.dummy.flashLeft, 0, 'before the hit');
  runTicks(state, 1, only(0, tapOn([1])));
  assert.equal(state.dummy.flashLeft, 7, 'after the hit tick');
  assert.equal(state.dummy.lastHitTick, HIT_TICK);
  for (let n = 1; n <= 12; n += 1) {
    runTicks(state, 1, {});
    assert.equal(state.dummy.flashLeft, Math.max(0, T.FLASH - n), `dummy flashLeft after tick T + ${n}`);
  }
});

test('2.10 timers never go below 0', () => {
  const state = hitDuel();
  runTicks(state, 200, {});
  const [a, b] = state.fighters;
  for (const f of [a, b]) {
    assert.equal(f.flashLeft, 0);
    assert.equal(f.hitReactLeft, 0);
    assert.equal(f.bufferLeft, 0);
  }
  const training = trainingAt('knight', -80, 0);
  runTicks(training, 20, only(0, tapOn([1])));
  runTicks(training, 200, {});
  assert.equal(training.dummy.flashLeft, 0);
  assert.equal(training.dummy.resetLeft, 0);
});

test('2.7 each new hit sets the timers back to their full values', () => {
  const state = duelAt('knight', 'barbarian', { ax: -26, bx: 26 });
  runToTick(state, T.W + T.L, only(0, holdAttack(0)));
  assert.equal(state.fighters[1].flashLeft, 0);
  assert.equal(state.fighters[1].hitReactLeft, 0);
  const events = runTicks(state, 1, only(0, holdAttack(0)));
  assert.deepStrictEqual(ticksOf(events, 'hit'), [HIT_TICK + T.L]);
  assert.equal(state.fighters[1].flashLeft, 7);
  assert.equal(state.fighters[1].hitReactLeft, 15);
});

test('2.7 a hit while the timers are still running restarts them from the full value (config copy with 60-tick timers)', () => {
  const config = altConfig((c) => {
    c.hit.flashTime = 1.0;
    c.hit.reactTime = 1.5;
  });
  const state = duelAt('knight', 'barbarian', { ax: -26, bx: 26, config });
  runToTick(state, T.W + T.L, only(0, holdAttack(0)), config);
  assert.equal(state.fighters[1].flashLeft, 60 - (T.L - 1));
  assert.equal(state.fighters[1].hitReactLeft, 90 - (T.L - 1));
  runTicks(state, 1, only(0, holdAttack(0)), config);
  assert.equal(state.fighters[1].flashLeft, 60);
  assert.equal(state.fighters[1].hitReactLeft, 90);
});

test('2.7 two fighters hit on different ticks count down independently', () => {
  const state = duelAt('knight', 'knight');
  const inputs = (tick) => ({
    0: frame({ aim: 0, attack: tick === 1 }),
    1: frame({ aim: Math.PI, attack: tick === 4 }),
  });
  runToTick(state, HIT_TICK + 3, inputs);
  assert.equal(state.fighters[1].flashLeft, 7 - 3);
  assert.equal(state.fighters[1].hitReactLeft, 15 - 3);
  assert.equal(state.fighters[0].flashLeft, 7);
  assert.equal(state.fighters[0].hitReactLeft, 15);
  runToTick(state, HIT_TICK + 10, inputs);
  assert.equal(state.fighters[1].flashLeft, 0);
  assert.equal(state.fighters[1].hitReactLeft, 5);
  assert.equal(state.fighters[0].flashLeft, 0);
  assert.equal(state.fighters[0].hitReactLeft, 8);
});

test('2.9 / 2.10 resetLeft reads 72 after the break tick, 71 after the next tick, 1 after tick B + 71 and 0 after tick B + 72', () => {
  const state = trainingAt('barbarian', -80, 0);
  runToTick(state, BREAK - 1, only(0, holdAttack(0)));
  assert.equal(state.dummy.resetLeft, 0, 'before the break');
  runTicks(state, 1, only(0, holdAttack(0)));
  assert.equal(state.dummy.broken, true);
  assert.equal(state.dummy.resetLeft, T.RESET, 'after the break tick');
  for (let n = 1; n <= T.RESET; n += 1) {
    runTicks(state, 1, {});
    assert.equal(state.dummy.resetLeft, T.RESET - n, `resetLeft after tick B + ${n}`);
    assert.equal(state.dummy.broken, n < T.RESET, `broken after tick B + ${n}`);
  }
  assert.equal(state.tick, BREAK + 72);
});

test('2.10 the dummy flash keeps counting down while the dummy is broken', () => {
  const state = trainingAt('barbarian', -80, 0);
  runToTick(state, BREAK, only(0, holdAttack(0)));
  assert.equal(state.dummy.broken, true);
  assert.equal(state.dummy.flashLeft, 7, 'the breaking blow flashes too');
  for (let n = 1; n <= 9; n += 1) {
    runTicks(state, 1, {});
    assert.equal(state.dummy.flashLeft, Math.max(0, 7 - n), `flashLeft after tick B + ${n}`);
  }
});

test('2.10 timers are step 2 of every tick: they also run down during a duel countdown', () => {
  // The countdown (step 3) skips steps 4 to 8 only. Values are placed by the test: nothing sets them before "fight".
  const state = createDuel({ fighters: [{ classId: 'knight' }, { classId: 'barbarian' }] });
  state.fighters[0].flashLeft = 5;
  state.fighters[1].hitReactLeft = 3;
  state.fighters[1].bufferLeft = 4;
  state.fighters[1].rollBufferLeft = 4;
  state.fighters[1].rollCooldownLeft = 4;
  const events = runTicks(state, 2, {});
  assert.ok(state.countdownLeft > 0);
  assert.equal(state.fighters[0].flashLeft, 3);
  assert.equal(state.fighters[1].hitReactLeft, 1);
  assert.equal(state.fighters[1].rollBufferLeft, 2);
  assert.equal(state.fighters[1].rollCooldownLeft, 2);
  assert.equal(state.fighters[1].bufferLeft, 2, 'bufferLeft is one of the timers of step 2');
  events.push(...runTicks(state, 5, {}));
  assert.equal(state.fighters[0].flashLeft, 0);
  assert.equal(state.fighters[1].hitReactLeft, 0);
  assert.equal(state.fighters[1].bufferLeft, 0);
  assert.deepStrictEqual(events, [], 'steps 4 to 8 are skipped: the buffer starts no swing during the countdown');
  assert.equal(state.fighters[1].swing.count, 0);
});

test('2.7 / 2.9 a flashing dummy can still be hit, and the hit restarts its flash from the full value (config copy with a 60-tick flash)', () => {
  // 2.6 Targets: "the dummy when it is not broken". The flash is a display timer, not a shield.
  const config = altConfig((c) => {
    c.hit.flashTime = 1.0;
  });
  const state = trainingAt('barbarian', -80, 0, { config });
  const events = runToTick(state, B.W + B.L, only(0, holdAttack(0)), config);
  assert.equal(state.dummy.flashLeft, 60 - (B.L - 1), 'still flashing from the first hit');
  events.push(...runTicks(state, 1, only(0, holdAttack(0)), config));
  assert.deepStrictEqual(ticksOf(events, 'hit'), [1 + B.W, 1 + B.W + B.L]);
  assert.equal(state.dummy.flashLeft, 60);
  const second = hitSeries('barbarian')[1];
  assert.equal(state.dummy.health, second.targetHealth);
  assert.deepStrictEqual(state.stats, { lastHit: second.damage, totalDamage: second.total, hitCount: 2 });
});

test('2.8 / 2.10 timers keep running after a result: the winner\'s flash from a traded blow still counts down', () => {
  const state = duelAt('barbarian', 'barbarian');
  state.fighters[1].health = 10;
  runTicks(state, 1 + B.W, (tick) => ({
    0: frame({ aim: 0, attack: tick === 1 }),
    1: frame({ aim: Math.PI, attack: tick === 1 }),
  }));
  assert.deepStrictEqual(state.result, { winnerId: 0, reason: 'ko' });
  assert.equal(state.fighters[0].flashLeft, 7);
  assert.equal(state.fighters[0].hitReactLeft, 15);
  runTicks(state, 7, {});
  assert.equal(state.fighters[0].flashLeft, 0);
  assert.equal(state.fighters[0].hitReactLeft, 8);
  runTicks(state, 8, {});
  assert.equal(state.fighters[0].hitReactLeft, 0);
});

test('2.9 a reset changes nothing else: a dummy flash that is still running goes on counting across the reset (config copy with a 120-tick flash)', () => {
  const config = altConfig((c) => {
    c.hit.flashTime = 2.0;
  });
  const state = trainingAt('barbarian', -80, 0, { config });
  const events = runToTick(state, BREAK, only(0, holdAttack(0)), config);
  assert.deepStrictEqual(ticksOf(events, 'dummyBroken'), [BREAK]);
  assert.equal(state.dummy.flashLeft, 120, 'after the breaking blow');
  for (let n = 1; n <= T.RESET + 3; n += 1) {
    const later = runTicks(state, 1, {}, config);
    assert.equal(state.dummy.flashLeft, 120 - n, `flashLeft after tick B + ${n}`);
    assert.deepStrictEqual(ticksOf(later, 'dummyReset'), n === T.RESET ? [BREAK + T.RESET] : [], `dummyReset on tick B + ${n}`);
  }
  assert.equal(state.dummy.broken, false);
  assert.equal(state.dummy.health, 100);
});
