import assert from 'node:assert/strict';
import test from 'node:test';
import { CONFIG } from '../../src/config.js';
import { createDuel, createTraining, step } from '../../src/core/sim.js';
import { createPredictor } from '../../src/net/predictor.js';
import { unpackFrame } from '../../src/net/protocol.js';
import { CONFIG as alternate } from '../fixtures/alt-config.js';
import { altConfig, assertClose, duelAt, frame, runTicks, ticksOf, timing } from './helpers.js';

const classes = ['knight', 'barbarian'];
const fighters = classes.map(classId => ({ classId }));

// Swap the roles too, so neither a fixed multiplier nor a class-name check works.
for (const fast of classes) {
  const config = altConfig(c => {
    for (const id of classes) c.kits[id].swing.moveFactor = id === fast ? 1 : 0.5;
  });

  test(fast + ' swings at full speed, the other class at half speed until recovery', () => {
    const state = duelAt(...classes, { ax: -80, bx: 80, config });
    const times = classes.map(id => timing(config, id));
    const stride = config.fighter.moveSpeed / config.tickRate;
    for (let i = 0; i < Math.max(...times.map(t => t.L)); i++) {
      const before = state.fighters.map(f => f.y);
      const input = frame({ moveY: 1, aim: Math.PI / 2, attack: i === 0 });
      step(state, [input, input], config);
      for (const f of state.fighters) {
        const { W, A, L } = times[f.id];
        const phase = i < W ? 'windup' : i < W + A ? 'active' : i < L ? 'recover' : 'ready';
        assert.equal(f.swing.phase, phase);
        const factor = i < W + A ? config.kits[f.classId].swing.moveFactor : 1;
        assertClose(f.y - before[f.id], stride * factor, 1e-9, f.classId + ' tick ' + state.tick);
      }
    }
  });

  test('only ' + fast + ' keeps a retreating target in range from the very edge of reach', () => {
    for (const id of classes) {
      const distance = config.kits[id].swing.reach + config.fighter.radius;
      const state = duelAt(id, classes.find(other => other !== id), { ax: -distance, bx: 0, config });
      const { W, A } = timing(config, id);
      const events = runTicks(state, W + A, tick => [
        frame({ moveX: 1, attack: tick === 1 }), frame({ moveX: 1 }),
      ], config);
      assert.deepEqual(ticksOf(events, 'hit'), id === fast ? [1 + W] : []);
    }
  });
}

for (const classId of classes) {
  test(classId + ' can roll again exactly one roll and one cooldown after starting', () => {
    for (const config of [CONFIG, alternate]) {
      const state = createTraining({ classId }, config);
      const { ROLL, PAUSE } = timing(config, classId);
      const next = 1 + ROLL + PAUSE;
      // Buffer a second press before readiness so even a one-tick early start is visible.
      const events = runTicks(state, next, tick => [
        frame({ aim: Math.PI / 2, roll: tick === 1 || tick === next - 2 }),
      ], config);
      assert.deepEqual(ticksOf(events, 'roll'), [1, next]);
    }
  });

  test(classId + ' requires a finite swing moveFactor in [0, 1]', () => {
    const config = altConfig();
    const swing = config.kits[classId].swing;
    for (const value of [undefined, null, '1', NaN, Infinity, -Infinity, -0.01, 1.01]) {
      if (value === undefined) delete swing.moveFactor;
      else swing.moveFactor = value;
      assert.throws(() => createTraining({ classId }, config), RangeError);
      assert.throws(() => createDuel({ fighters }, config), RangeError);
    }
    swing.moveFactor = 0;
    const state = createTraining({ classId }, config);
    const before = state.fighters[0].x;
    step(state, [frame({ attack: true, moveX: 1 })], config);
    assert.equal(state.fighters[0].x, before);
  });
}

test('a walking Barbarian swing predicts exactly through delayed acknowledgements', () => {
  for (const config of [CONFIG, alternate]) {
    const state = createDuel({ fighters, countdown: 0 }, config);
    const predictor = createPredictor({ you: 1, config });
    const snapshot = () => ({
      k: state.tick, ack: state.tick, q: 1, cd: 0, f: structuredClone(state.fighters), in: [null, null],
    });
    predictor.reset(snapshot());
    let delayed;
    const { L } = timing(config, 'barbarian');
    for (let i = 0; i < L; i++) {
      const packet = predictor.tick(frame({ aim: Math.PI, moveX: -1, attack: i === 0 }));
      step(state, [null, unpackFrame(packet.packed)], config);
      assert.deepEqual(predictor.state.fighters[1], state.fighters[1]);
      if (delayed) {
        predictor.snapshot(delayed);
        assert.equal(predictor.pending, 1);
        assert.deepEqual(predictor.state.fighters[1], state.fighters[1]);
        assert.deepEqual(predictor.offsets[1], { x: 0, y: 0 });
      }
      delayed = snapshot();
    }
    predictor.snapshot(delayed);
    assert.deepEqual(predictor.errors, Array(L).fill(0));
    assert.equal(predictor.pending, 0);
  }
});
