import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { host, walkAndSwing } from './helpers.js';
import { play } from './netsim.js';

const tick = 1000 / CONFIG.tickRate;
const previous = { ...CONFIG.net, inputBatch: 2, inputQueueTarget: 2, snapshotRate: 30 };

function samples(delay, net, seed) {
  const config = { ...CONFIG, net, duel: { ...CONFIG.duel, timeLimit: 60 } };
  const waits = [];
  const frames = [new Map(), new Map()];
  const { clients } = play({
    config, delay, jitter: 4, displayJitter: 0.4, classes: ['knight', 'barbarian'], seed,
    trace(c, frame, now) {
      // Tag each idle frame by aim. ack can include discarded frames, but snap.in is what actually ran.
      Object.assign(frame, { moveX: 0, moveY: 0, aim: Math.atan(c.ticks), attack: false, roll: false });
      frames[c.id].set(frame.aim, { created: now });
    },
    onInput(id, batch, wire) {
      for (const packed of batch.f) frames[id].get(packed[2]).wire = wire;
    },
    onSnapshot(c, snap, now) {
      const packed = snap.in[c.seat];
      if (!packed || snap.cd) return;
      const frame = frames[c.id].get(packed[2]);
      if (!frame) return; // repeated input
      waits.push(now - frame.created - frame.wire);
      frames[c.id].delete(packed[2]);
    },
  });
  assert.ok(clients.every(c => c.ended?.reason === 'draw'));
  assert.ok(waits.length >= config.duel.timeLimit * net.snapshotRate);
  return waits;
}

function measure(delay, net) {
  const waits = [1, 2, 3].flatMap(seed => samples(delay, net, seed));
  return meanTicks(waits);
}

const meanTicks = waits => waits.reduce((a, b) => a + b, 0) / waits.length / tick;
const format = n => `${n.toFixed(3)} ticks (${(n * tick).toFixed(2)} ms)`;
const buttons = [['attack', 3], ['roll', 4]];

function pressSamples(delay, net, seed) {
  const config = { ...CONFIG, net, duel: { ...CONFIG.duel, timeLimit: 60 } };
  const waits = { attack: [], roll: [] };
  const pending = [{}, {}];
  const last = [null, null];
  let lastTick = 0; // when the server sent its latest snapshot: the time of its latest tick
  const { clients } = play({
    config, delay, jitter: 4, displayJitter: 0.4, classes: ['knight', 'barbarian'], seed,
    trace(c, frame, now) {
      Object.assign(frame, {
        moveX: 0, moveY: 0, aim: Math.atan(c.ticks),
        attack: c.ticks % 37 === 5, roll: c.ticks % 191 === 100,
      });
      for (const [key] of buttons) {
        if (!frame[key]) continue;
        // Taps of one button are far apart. Require its edge before the next tap can take its place.
        assert.ok(!pending[c.id][key], `seed ${seed}, client ${c.id} missed ${key}`);
        pending[c.id][key] = { created: now };
      }
    },
    onInput(id, batch, wire) {
      for (const packed of batch.f) {
        for (const [key, bit] of buttons) {
          if (packed[bit]) pending[id][key].wire = wire;
        }
      }
    },
    onSnapshot(c, snap, now) {
      lastTick = now;
      const frame = snap.in[c.seat];
      for (const [key, bit] of buttons) {
        if (!frame?.[bit] || last[c.id]?.[bit]) continue;
        const tap = pending[c.id][key];
        const context = `seed ${seed}, client ${c.id}, tick ${snap.k}, ${key}`;
        assert.ok(tap && tap.created + tap.wire <= now + 1e-9, `unexpected rising edge: ${context}`);
        pending[c.id][key] = null;
        if (!snap.cd) waits[key].push(now - tap.created - tap.wire);
      }
      last[c.id] = frame;
    },
  });
  for (const c of clients) {
    assert.ok(c.ended && c.fightAt !== null);
    if (!net.pressAhead) continue;
    for (const [key] of buttons) {
      // A press that reached the server only after its last tick cannot show: the fight was over (a tap in the last
      // moment of the time limit). Every press that arrived in time must have shown.
      const tap = pending[c.id][key];
      assert.ok(!tap || tap.created + tap.wire > lastTick + 1e-9, `seed ${seed}, client ${c.id} lost ${key}`);
    }
  }
  return waits;
}

for (const delay of [10, 20, 35]) {
  test(`input wait beyond ${delay} ms one way plus jitter`, t => {
    const old = measure(delay, previous);
    const current = measure(delay, CONFIG.net);
    t.diagnostic(`old ${format(old)}, new ${format(current)}`);
    assert.ok(current <= 1.5, format(current));
    assert.ok(old >= 1.9, format(old));
    assert.ok(old - current >= 0.5, format(old - current));
  });

  test(`press wait and one rising edge per tap at ${delay} ms one way plus jitter`, t => {
    const run = net => [1, 2, 3].map(seed => pressSamples(delay, net, seed));
    const off = run({ ...CONFIG.net, pressAhead: false });
    const on = run(CONFIG.net);
    for (const [key] of buttons) {
      const before = meanTicks(off.flatMap(w => w[key]));
      const waits = on.flatMap(w => w[key]);
      const after = meanTicks(waits);
      t.diagnostic(`${key} (${waits.length} taps): off ${format(before)}, on ${format(after)}`);
      assert.ok(after <= 0.8, `${key} on ${format(after)}`);
      assert.ok(before >= 1.1, `${key} off ${format(before)}`);
      assert.ok(before - after >= 0.5, `${key} saved ${format(before - after)}`);
    }
  });
}

test('both players receive a hit in the snapshot of the tick it landed', () => {
  const h = host();
  h.start();
  // Walk into range and land on an odd tick, which used to wait for the next even tick.
  const initial = h.last(0, 'snap');
  const windup = initial.f[0].windupTicks;
  let hitTick = initial.cd + CONFIG.tickRate + windup;
  if (hitTick % 2 === 0) hitTick++;
  const left = walkAndSwing(h, 0, k => k === hitTick - windup);
  const right = walkAndSwing(h, 1, () => false);
  h.advance(hitTick, k => {
    left(k);
    right(k);
  });
  for (const id of [0, 1]) {
    const snap = h.last(id, 'snap');
    assert.equal(snap.k, hitTick);
    assert.ok(snap.ev.some(e => e.type === 'hit' && e.tick === snap.k));
  }
});
