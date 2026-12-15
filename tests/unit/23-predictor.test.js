import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { createDuel, predictStep, step, ticks } from '../../src/core/sim.js';
import { createPredictor } from '../../src/net/predictor.js';
import { packFrame, unpackFrame } from '../../src/net/protocol.js';

const idle = { moveX: 0, moveY: 0, aim: 0, attack: false, roll: false };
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
    assert.equal(p.errors.length, Math.floor((360 - delay) * CONFIG.net.snapshotRate / CONFIG.tickRate));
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
  while (!state.result && state.tick < state.fighters[0].swingTicks) {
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

for (const [overrides, count] of [[{}, 20], [{ dryTime: 0.21 }, 13], [{ snapshotRate: 30 }, 10]]) {
  test(`queue feedback fires once after ${count} consecutive zero depths`, () => {
    const config = { ...CONFIG, net: { ...CONFIG.net, ...overrides } };
    const p = createPredictor({ you: 0, config });
    const msg = snap(duel());
    p.reset({ ...msg, q: 1 });
    for (const lastDepth of [1, 0, 0]) {
      for (let n = 1; n < count; n++) {
        p.snapshot(msg);
        assert.equal(p.wantsExtraTick(), false, `early at snapshot ${n}`);
      }
      p.snapshot({ ...msg, q: lastDepth });
      assert.equal(p.wantsExtraTick(), lastDepth === 0);
      assert.equal(p.wantsExtraTick(), false);
    }
  });
}

for (const you of [0, 1]) {
  test('K11 local roll agrees with the server at zero delay for seat ' + you, () => {
    const state = duel();
    const p = createPredictor({ you });
    p.reset(snap(state));
    const n = state.fighters[you].rollTicks;
    for (let i = 1; i <= n + 1; i++) {
      const frame = { ...walking, aim: you ? Math.PI : 0, roll: i === 1 };
      const msg = p.tick(frame);
      const inputs = [null, null];
      inputs[you] = msg.packed;
      step(state, { [you]: unpackFrame(msg.packed) });
      assert.deepEqual(p.state, state);
      assert.equal(p.state.fighters[you].roll.active, i <= n);
      p.snapshot(snap(state, msg.s, inputs));
    }
    assert.deepEqual(p.errors, Array(n + 1).fill(0));
  });
}

test('K11 predicted knockback crosses shore without a defeat, authoritative plunge continues after finish', () => {
  const state = duel();
  const you = 1;
  const f = state.fighters[you];
  f.x = CONFIG.arena.grassRadius - 1;
  f.knockback = { dirX: 1, dirY: 0, k: 0, total: 1, distance: 2 };
  const p = createPredictor({ you });
  p.reset(snap(state));
  const ahead = structuredClone(state);
  assert.equal(predictStep(ahead, [null, idle]), undefined);
  const predicted = ahead.fighters[you];
  assert.ok(predicted.x > CONFIG.arena.grassRadius);
  assert.equal(predicted.alive, true);
  assert.equal(predicted.inWater, false);
  assert.equal(ahead.result, null);
  p.tick(idle);
  assert.deepEqual(p.state, ahead);
  step(state, [null, idle]);
  assert.equal(f.inWater, true);
  p.snapshot(snap(state, 1));
  assert.deepEqual(p.errors, []);
  assert.equal(p.state.result, null);
  p.finish(state.result);
  const copy = structuredClone(state);
  for (let i = 0; i < ticks(CONFIG.water.plungeTime) + 1; i++) {
    predictStep(copy, []);
    assert.equal(p.tick(null), null);
    step(state, []);
    assert.deepEqual(copy, state);
    assert.deepEqual(p.state, state);
  }
  assert.equal(f.knockback, null);
  assert.ok(Math.abs(f.x - CONFIG.arena.grassRadius - CONFIG.arena.waterWidth / 2) < 1e-9);
});

test('K11 only snapshots with own fighter alive and free of knockback count toward prediction error', () => {
  const state = duel();
  const p = createPredictor({ you: 0 });
  p.reset(snap(state));
  const push = { dirX: 1, dirY: 0, k: 0, total: 2, distance: 1 };
  for (const [own, alive, foe, count] of [[push, true, null, 0], [null, true, push, 1], [null, false, null, 1]]) {
    const { s } = p.tick(idle);
    step(state, []);
    Object.assign(state.fighters[0], { alive, knockback: own });
    state.fighters[1].knockback = foe;
    p.snapshot(snap(state, s));
    assert.equal(p.errors.length, count);
  }
});

test('K11 extrapolated roll is held only through the input horizon and cannot retrigger', () => {
  const state = duel();
  const p = createPredictor({ you: 0 });
  const roll = { ...idle, roll: true, aim: Math.PI };
  step(state, [idle, roll]);
  p.reset(snap(state, 1, [packFrame(idle), packFrame(roll)]));
  const f = p.state.fighters[1];
  for (let i = 1; i <= f.rollTicks + ticks(CONFIG.kits[f.classId].roll.cooldown) + 1; i++) {
    p.tick(idle);
    assert.equal(f.rollHeld, i <= CONFIG.net.extrapolationMax);
    assert.equal(f.roll.count, 1);
  }
});

test('K11 errors retain the last 600 eligible same-tick distances after replay', () => {
  const state = duel();
  const p = createPredictor({ you: 0 });
  p.reset(snap(state));
  p.tick(idle);
  p.tick(idle);
  step(state, []);
  state.fighters[0].x += 4;
  p.snapshot(snap(state, 1));
  step(state, []);
  state.fighters[0].x += 2;
  p.snapshot(snap(state, 2));
  assert.deepEqual(p.errors, [4, 2]);
  for (let i = 0; i < 599; i++) {
    const { s } = p.tick(idle);
    step(state, []);
    p.snapshot(snap(state, s));
  }
  assert.deepEqual(p.errors, [2, ...Array(599).fill(0)]);
});
