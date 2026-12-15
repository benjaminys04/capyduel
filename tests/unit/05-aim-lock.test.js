// Topic 5: aim lock (SPEC 2.6, 2.10 step 4d). The aim is locked to swing.angle through windup and active.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertAngle,
  assertEvents,
  duelAt,
  frame,
  ofType,
  only,
  runTicks,
  ticksOf,
  timing,
  trainingAt,
  wrapAngle,
} from './helpers.js';

const T = timing();
const LOCK_END = T.W + T.A; // last locked tick of a swing started on tick 1

test('2.6 swing.angle and the swing event carry the aim of the start tick', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0 });
  const events = runTicks(state, 1, only(0, frame({ aim: 0.7, attack: true })));
  assertEvents(events, [{ type: 'swing', tick: 1, id: 0, angle: 0.7 }]);
  assertAngle(state.fighters[0].swing.angle, 0.7, 'swing.angle');
  assertAngle(state.fighters[0].aim, 0.7, 'aim');
});

test('2.6 the swing angle is the input aim of the start tick, wrapped into (−π, π]', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0 });
  const events = runTicks(state, 1, only(0, frame({ aim: 4, attack: true })));
  assertAngle(events[0].angle, 4 - 2 * Math.PI, 'swing event angle');
  assertAngle(state.fighters[0].swing.angle, 4 - 2 * Math.PI, 'swing.angle');
});

test('2.6 changing the aim input during windup and active does not change aim; it follows the input again from recover', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0.3 });
  const inputAim = (tick) => (tick === 1 ? 0.3 : 0.3 + 0.17 * tick);
  for (let tick = 1; tick <= T.L; tick += 1) {
    runTicks(state, 1, only(0, frame({ aim: inputAim(tick), attack: tick === 1 })));
    const f = state.fighters[0];
    assertAngle(f.swing.angle, 0.3, `swing.angle after tick ${tick}`);
    if (tick <= LOCK_END) {
      assert.ok(f.swing.phase === 'windup' || f.swing.phase === 'active');
      assertAngle(f.aim, 0.3, `aim is locked after tick ${tick} (${f.swing.phase})`);
    } else {
      assert.equal(f.swing.phase, 'recover');
      assertAngle(f.aim, wrapAngle(inputAim(tick)), `aim follows the input after tick ${tick} (recover)`);
    }
  }
});

test('2.6 the lock ends exactly on the first recover tick, not a tick earlier or later', () => {
  const state = trainingAt('barbarian', -130, 0, { aim: 0 });
  const input = (tick) => frame({ aim: tick === 1 ? 0 : 2, attack: tick === 1 });
  const { W, A } = timing(undefined, 'barbarian');
  runTicks(state, W + A, only(0, input));
  assert.equal(state.tick, W + A);
  assertAngle(state.fighters[0].aim, 0, 'last locked aim');
  runTicks(state, 1, only(0, input));
  assertAngle(state.fighters[0].aim, 2, 'first free aim');
});

test('2.6 the hit direction is locked: turning away after the start still hits the dummy', () => {
  const state = trainingAt('knight', -80, 0, { aim: 0 });
  const events = runTicks(state, T.L, only(0, (tick) => frame({ aim: tick === 1 ? 0 : Math.PI, attack: tick === 1 })));
  const hits = ofType(events, 'hit');
  assert.deepStrictEqual(hits.map((h) => h.tick), [1 + T.W]);
  assert.equal(state.dummy.health, 90);
});

test('2.6 the hit direction is locked: a swing started facing away is not redirected by aiming at the dummy', () => {
  const state = trainingAt('knight', -80, 0, { aim: Math.PI });
  const events = [];
  for (let tick = 1; tick <= T.L; tick += 1) {
    events.push(...runTicks(state, 1, only(0, frame({ aim: tick === 1 ? Math.PI : 0, attack: tick === 1 }))));
    if (tick <= LOCK_END) assertAngle(state.fighters[0].aim, Math.PI, `aim after tick ${tick}`);
    else assertAngle(state.fighters[0].aim, 0, `aim after tick ${tick}`);
  }
  assert.deepStrictEqual(ticksOf(events, 'hit'), []);
  assert.equal(state.dummy.health, 100);
});

test('2.6 sweeping the aim across the dummy during the active window does not produce a hit', () => {
  const state = trainingAt('knight', -80, 0, { aim: 2.5 });
  const events = runTicks(
    state,
    T.L,
    only(0, (tick) => frame({ aim: tick === 1 ? 2.5 : 2.5 - 0.25 * tick, attack: tick === 1 })),
  );
  assert.deepStrictEqual(ticksOf(events, 'hit'), []);
});

test('2.6 with attack held each swing locks the aim of its own start tick', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0 });
  const inputAim = (tick) => 0.01 * tick;
  const events = [];
  for (let tick = 1; tick <= 3 * T.L; tick += 1) {
    events.push(...runTicks(state, 1, only(0, frame({ aim: inputAim(tick), attack: true }))));
    const f = state.fighters[0];
    const start = tick - (tick - 1) % T.L;
    assertAngle(f.swing.angle, inputAim(start), `swing.angle after tick ${tick}`);
    const sinceStart = tick - start;
    if (sinceStart < T.W + T.A) assertAngle(f.aim, inputAim(start), `locked aim after tick ${tick}`);
    else assertAngle(f.aim, inputAim(tick), `free aim after tick ${tick}`);
  }
  assertEvents(ofType(events, 'swing'), [
    { type: 'swing', tick: 1, id: 0, angle: 0.01 },
    { type: 'swing', tick: 1 + T.L, id: 0, angle: inputAim(1 + T.L) },
    { type: 'swing', tick: 1 + 2 * T.L, id: 0, angle: inputAim(1 + 2 * T.L) },
  ]);
});

test('2.6 a buffered press swings along the aim of the tick the swing starts, not the tick of the press', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0 });
  const aimAt = (tick) => (tick < T.L - 1 ? 0 : tick <= T.L ? 1 : 2);
  const events = runTicks(
    state,
    40,
    only(0, (tick) => frame({ aim: aimAt(tick), attack: tick === 1 || tick === T.L - 1 })),
  );
  assertEvents(ofType(events, 'swing'), [
    { type: 'swing', tick: 1, id: 0, angle: 0 },
    { type: 'swing', tick: 1 + T.L, id: 0, angle: 2 },
  ]);
  assertAngle(state.fighters[0].swing.angle, 2);
});

test('2.6 while ready the aim follows the input every tick', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0 });
  for (let tick = 1; tick <= 40; tick += 1) {
    const aim = Math.sin(tick) * 3;
    runTicks(state, 1, only(0, frame({ aim })));
    assertAngle(state.fighters[0].aim, aim, `aim after tick ${tick}`);
    assert.equal(state.fighters[0].swing.phase, 'ready');
  }
});

test('2.6 a long-windup fighter keeps its aim locked through its whole windup and active (ticks 1–42) and frees it on tick 43', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0.5 });
  const f = state.fighters[0];
  f.windupTicks = 36;
  f.swingTicks = 36 + T.A + T.R;
  for (let tick = 1; tick <= f.swingTicks; tick += 1) {
    runTicks(state, 1, only(0, frame({ aim: tick === 1 ? 0.5 : -1, attack: tick === 1 })));
    if (tick <= 36 + T.A) assertAngle(f.aim, 0.5, `locked after tick ${tick}`);
    else assertAngle(f.aim, -1, `free after tick ${tick}`);
  }
});

test('2.6 moving while swinging does not unlock or change the aim', () => {
  const state = trainingAt('knight', -130, 100, { aim: 1 });
  for (let tick = 1; tick <= LOCK_END; tick += 1) {
    runTicks(state, 1, only(0, frame({ aim: tick === 1 ? 1 : -2, attack: tick === 1, moveX: -0.3, moveY: 1 })));
    assertAngle(state.fighters[0].aim, 1, `aim after tick ${tick}`);
    assert.equal(state.fighters[0].moving, true);
  }
});

test('2.6 aim lock in a duel: both fighters keep their start aim and still hit each other after turning away', () => {
  const state = duelAt('knight', 'knight');
  const events = runTicks(state, 1 + T.W, (tick) => ({
    0: frame({ aim: tick === 1 ? 0 : Math.PI, attack: tick === 1 }),
    1: frame({ aim: tick === 1 ? Math.PI : 0, attack: tick === 1 }),
  }));
  assertAngle(state.fighters[0].aim, 0, 'fighter 0 aim');
  assertAngle(state.fighters[1].aim, Math.PI, 'fighter 1 aim');
  const hits = ofType(events, 'hit');
  assert.deepStrictEqual(hits.map((h) => [h.tick, h.attackerId, h.targetId]), [
    [1 + T.W, 0, 1],
    [1 + T.W, 1, 0],
  ]);
});
