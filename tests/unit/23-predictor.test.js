import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { createDuel, step, ticks } from '../../src/core/sim.js';
import { createPredictor } from '../../src/net/predictor.js';
import { packFrame, unpackFrame } from '../../src/net/protocol.js';

const idle = { moveX: 0, moveY: 0, aim: 0, attack: false };
const walking = { ...idle, moveX: 1 };
const duel = () => createDuel({ fighters: [{ classId: 'knight' }, { classId: 'barbarian' }], countdown: 0 });
function snap(state, ack = 0, inputs = [null, null], q = 0) {
  return { t: 'snap', k: state.tick, ack, q, f: structuredClone(state.fighters),
    cd: state.countdownLeft, tl: ticks(CONFIG.duel.timeLimit), in: inputs, ev: [] };
}

for (const delay of [0, 6]) {
  test(`predictor follows walking and turning with ${delay} ticks each way`, () => {
    const state = duel();
    const p = createPredictor({ you: 1 });
    const up = [], down = [];
    let ack = 0;
    p.reset(snap(state));
    for (let i = 1; i <= 360; i++) {
      const angle = i / 18;
      const frame = { ...idle, moveX: Math.cos(angle), moveY: Math.sin(angle), aim: angle };
      up.push(p.tick(frame));
      const packet = up.length > delay ? up.shift() : null;
      if (packet) ack = packet.s;
      step(state, [idle, packet && unpackFrame(packet.packed)]);
      if (i % (CONFIG.tickRate / CONFIG.net.snapshotRate) === 0) {
        down.push({ due: i + delay, msg: snap(state, ack, [packFrame(idle), packet?.packed ?? null]) });
      }
      if (down[0]?.due === i) {
        const { msg } = down.shift();
        p.snapshot(msg);
        assert.equal(p.pending, i - msg.ack);
      }
    }
    assert.ok(p.errors.length >= 170);
    assert.ok(Math.max(...p.errors) <= (delay ? 30 : 0));
  });
}

test('replay drops acknowledged frames, preserves sequence across visibility reset and eases both offsets', () => {
  const p = createPredictor({ you: 0 });
  const state = duel();
  const initial = snap(state);
  p.reset(initial);
  const first = p.tick(walking);
  assert.deepEqual(first, { s: 1, packed: packFrame(walking) });
  p.tick(idle);
  step(state, [idle, walking]);
  p.snapshot(snap(state, 1));
  assert.equal(p.pending, 1);
  assert.equal(p.state.tick, 2);
  assert.equal(p.state.fighters[0].x, initial.f[0].x);
  const stride = CONFIG.fighter.moveSpeed / CONFIG.tickRate;
  assert.deepEqual(p.offsets, [{ x: stride, y: 0 }, { x: -stride, y: 0 }]);
  for (let i = 0; i < ticks(CONFIG.net.smoothTime); i++) p.tick(idle);
  for (const { x } of p.offsets) assert.ok(Math.abs(Math.abs(x) - stride / 10) < 1e-6);
  state.fighters[0].y += CONFIG.net.snapDistance + 1;
  p.snapshot(snap(state, 2));
  assert.deepEqual(p.offsets[0], { x: 0, y: 0 });
  p.reset(snap(state, 2));
  assert.equal(p.pending, 0);
  assert.equal(p.tick(idle).s, 3 + ticks(CONFIG.net.smoothTime));
  p.reset(initial);
  assert.equal(p.tick(idle).s, 1);
});

test('opponent extrapolation stops at the configured limit and retains aim', () => {
  const p = createPredictor({ you: 0 });
  const state = duel();
  const frame = { ...walking, aim: 1 };
  p.reset(snap(state, 0, [null, packFrame(frame)]));
  for (let i = 0; i < CONFIG.net.extrapolationMax; i++) p.tick(idle);
  const before = p.state.fighters[1].x;
  assert.ok(before > state.fighters[1].x);
  p.tick(idle);
  assert.equal(p.state.fighters[1].x, before);
  assert.equal(p.state.fighters[1].aim, 1);
});

test('only authoritative snapshots can hurt or defeat, and only finish sets result', () => {
  const p = createPredictor({ you: 0 });
  const state = duel();
  state.fighters[0].x = -35;
  state.fighters[1].x = 35;
  state.fighters[1].health = 1;
  const initial = snap(state);
  p.reset(initial);
  const attack = { ...idle, attack: true };
  while (!state.result && state.tick < ticks(CONFIG.swing.cooldown)) {
    p.tick(attack);
    step(state, [attack, idle]);
    assert.equal(p.state.fighters[1].health, 1);
    assert.equal(p.state.fighters[1].alive, true);
    assert.equal(p.state.result, null);
  }
  assert.equal(initial.f[0].swing.count, 0);
  assert.ok(state.result);
  p.snapshot(snap(state, state.tick));
  assert.equal(p.state.fighters[1].alive, false);
  assert.equal(p.state.result, null);
  p.finish(state.result);
  const flash = p.state.fighters[1].flashLeft;
  assert.equal(p.tick(null), null);
  assert.equal(p.state.fighters[1].flashLeft, flash - 1);
  assert.deepEqual(p.state.result, state.result);
});

test('queue feedback needs ten consecutive zero depths and fires just once', () => {
  const p = createPredictor({ you: 0 });
  const msg = snap(duel());
  p.reset({ ...msg, q: 1 });
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 9; j++) {
      p.snapshot(msg);
      assert.equal(p.wantsExtraTick(), false);
    }
    p.snapshot({ ...msg, q: i === 0 ? 1 : 0 });
    assert.equal(p.wantsExtraTick(), i === 1);
    assert.equal(p.wantsExtraTick(), false);
  }
});
