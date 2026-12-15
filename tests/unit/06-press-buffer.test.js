// Topic 6: presses and the input buffer (SPEC 2.6 "Press" and "Start", 2.10 timer rule).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  altConfig,
  frame,
  only,
  runTicks,
  runToTick,
  tapOn,
  ticksOf,
  timing,
  trainingAt,
} from './helpers.js';

const T = timing();
const READY_TICK = 1 + T.L; // a swing started on tick 1 is over on tick 37

function swingTicksFor(attackOn, until = 120, config) {
  const state = trainingAt('knight', -130, 0, { aim: 0, config });
  const events = runToTick(state, until, only(0, (tick) => frame({ attack: attackOn(tick) })), config);
  return { starts: ticksOf(events, 'swing'), state };
}

test('2.6 the input buffer is ticks(swing.inputBuffer) = 9 ticks', () => {
  assert.equal(T.BUFFER, 9);
});

test('2.6 a single-tick tap on a ready fighter starts a swing at once', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0 });
  const quiet = runToTick(state, 4, only(0, tapOn([5])));
  assert.deepStrictEqual(quiet, []);
  const events = runTicks(state, 1, only(0, tapOn([5])));
  assert.deepStrictEqual(ticksOf(events, 'swing'), [5]);
  assert.equal(state.fighters[0].swing.phase, 'windup');
  assert.equal(state.fighters[0].swing.count, 1);
});

test('2.6 one tap gives exactly one swing', () => {
  const { starts, state } = swingTicksFor((tick) => tick === 1, 200);
  assert.deepStrictEqual(starts, [1]);
  assert.equal(state.fighters[0].swing.count, 1);
  assert.equal(state.fighters[0].swing.phase, 'ready');
});

test('2.6 starting a swing clears bufferLeft (it reads 0 right after the start tick)', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0 });
  runTicks(state, 1, only(0, tapOn([1])));
  assert.equal(state.fighters[0].swing.count, 1);
  assert.equal(state.fighters[0].bufferLeft, 0);
});

test('2.6 / 2.10 a press during a swing sets bufferLeft to 9 and it counts down one per tick to 0', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0 });
  runToTick(state, 19, only(0, tapOn([1, 20])));
  assert.equal(state.fighters[0].bufferLeft, 0);
  for (let tick = 20; tick <= 36; tick += 1) {
    runTicks(state, 1, only(0, tapOn([1, 20])));
    assert.equal(state.fighters[0].bufferLeft, Math.max(0, T.BUFFER - (tick - 20)), `bufferLeft after tick ${tick}`);
  }
  assert.equal(state.fighters[0].swing.count, 1);
});

test('2.6 a tap 8 ticks before the ready tick (tick 29) starts a swing on the ready tick (tick 37)', () => {
  assert.equal(READY_TICK - (T.BUFFER - 1), 29);
  const { starts, state } = swingTicksFor((tick) => tick === 1 || tick === 29);
  assert.deepStrictEqual(starts, [1, 37]);
  assert.equal(state.fighters[0].swing.count, 2);
});

test('2.6 a tap 9 ticks before the ready tick (tick 28) does not start a swing', () => {
  assert.equal(READY_TICK - T.BUFFER, 28);
  const { starts, state } = swingTicksFor((tick) => tick === 1 || tick === 28);
  assert.deepStrictEqual(starts, [1]);
  assert.equal(state.fighters[0].swing.count, 1);
  assert.equal(state.fighters[0].swing.phase, 'ready');
});

test('2.6 a press on tick P can start a swing on ticks P to P + 8 and not on P + 9 (every lead from 1 to 14)', () => {
  for (let lead = 1; lead <= 14; lead += 1) {
    const press = READY_TICK - lead;
    const { starts } = swingTicksFor((tick) => tick === 1 || tick === press);
    const expected = lead <= T.BUFFER - 1 ? [1, READY_TICK] : [1];
    assert.deepStrictEqual(starts, expected, `a tap ${lead} ticks before the ready tick (tick ${press})`);
  }
});

test('2.6 the buffered swing starts exactly on the ready tick, never earlier', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0 });
  const events = runToTick(state, READY_TICK - 1, only(0, tapOn([1, 33])));
  assert.deepStrictEqual(ticksOf(events, 'swing'), [1]);
  assert.equal(state.fighters[0].swing.phase, 'recover');
  assert.ok(state.fighters[0].bufferLeft > 0);
  const next = runTicks(state, 1, only(0, tapOn([1, 33])));
  assert.deepStrictEqual(ticksOf(next, 'swing'), [READY_TICK]);
  assert.equal(state.fighters[0].bufferLeft, 0, 'the start consumed the buffered press');
});

test('2.6 a buffered press is used once: the swing it starts is not followed by another', () => {
  const { starts } = swingTicksFor((tick) => tick === 1 || tick === 30, 200);
  assert.deepStrictEqual(starts, [1, 37]);
});

test('2.6 a tap on the ready tick itself starts the swing on that tick', () => {
  const { starts } = swingTicksFor((tick) => tick === 1 || tick === READY_TICK);
  assert.deepStrictEqual(starts, [1, READY_TICK]);
});

test('2.6 holding is a single press: a hold released before the ready tick does not swing again', () => {
  const { starts } = swingTicksFor((tick) => tick >= 1 && tick <= 36);
  assert.deepStrictEqual(starts, [1], 'released on the ready tick, and the press of tick 1 is long gone');
});

test('2.6 a hold that began late in the swing and is released on the ready tick does not swing: the buffer is set by the press only', () => {
  // The press is on tick 20, so its buffer has run out by tick 29. Keeping the button down must not re-arm it.
  const { starts } = swingTicksFor((tick) => tick === 1 || (tick >= 20 && tick <= 36));
  assert.deepStrictEqual(starts, [1]);
});

test('2.6 a hold still down on the ready tick starts the next swing without a new press', () => {
  const { starts } = swingTicksFor((tick) => tick === 1 || (tick >= 20 && tick <= 37));
  assert.deepStrictEqual(starts, [1, 37]);
});

test('2.6 releasing and pressing again counts as a new press (release on 36, press on 37)', () => {
  const { starts } = swingTicksFor((tick) => tick !== 36 && tick <= 37);
  assert.deepStrictEqual(starts, [1, 37]);
});

test('2.6 attackHeld is the attack value of the tick just simulated', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0 });
  const pattern = [true, true, false, true, false, false, true, true, true, false];
  pattern.forEach((attack, i) => {
    runTicks(state, 1, only(0, frame({ attack })));
    assert.strictEqual(state.fighters[0].attackHeld, attack, `attackHeld after tick ${i + 1}`);
  });
});

test('2.6 with an inputBuffer longer than the cooldown one tap still gives one swing (config copy)', () => {
  const config = altConfig((c) => {
    c.swing.inputBuffer = 2.0;
  });
  assert.ok(timing(config).BUFFER > timing(config).C);
  const { starts, state } = swingTicksFor((tick) => tick === 1, 300, config);
  assert.deepStrictEqual(starts, [1]);
  assert.equal(state.fighters[0].swing.count, 1);
});

test('2.6 with an inputBuffer longer than the cooldown a second tap gives exactly one more swing (config copy)', () => {
  const config = altConfig((c) => {
    c.swing.inputBuffer = 2.0;
  });
  const { starts } = swingTicksFor((tick) => tick === 1 || tick === 3, 300, config);
  assert.deepStrictEqual(starts, [1, 37], 'the start on tick 37 clears the 120-tick buffer');
});

test('2.6 buffered presses work the same for the Barbarian', () => {
  const state = trainingAt('barbarian', -130, 0, { aim: 0 });
  const events = runToTick(state, 120, only(0, tapOn([1, 29, 64])));
  assert.deepStrictEqual(ticksOf(events, 'swing'), [1, 37], 'the tap on 64 is 9 ticks before the ready tick 73');
});
