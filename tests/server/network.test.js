import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { CLOSE } from '../../src/net/protocol.js';
import { host, queue, ready, versions } from './helpers.js';

const join = { t: 'join', ...versions, name: 'Jo', classId: 'knight' };
const still = [0, 0, 0, 0, 0];
const tap = [0, 0, 0, 1, 0];

function checkError(h, id, code) {
  const error = h.last(id);
  assert.equal(error.t, 'error');
  assert.equal(error.code, code);
  assert.ok(error.message.length > 0);
  assert.deepEqual(h.closed.at(-1), { id, code: CLOSE.error, reason: code });
  h.disconnect(id);
  h.ping(id);
  assert.equal(h.last(id), error);
}

test('N7 malformed, binary, oversized UTF-8, missing and mistyped fields close only the sender', () => {
  const h = host();
  h.join(0);
  const invalid = [
    'not JSON', 'null', '42', '[]', 'true', '{}', new ArrayBuffer(4),
    '{"t":"ping","c":1e400}', '{"t":"in","s":1,"f":[[0,0,1e400,0,0]]}',
    ...[
      { ...join, name: 'é'.repeat(CONFIG.net.maxMessageBytes / 2) },
      { t: 'unknown' }, queue, { t: 'ping' }, { t: 'ping', c: '1' },
      { ...join, name: undefined }, { ...join, name: null }, { ...join, v: '1' }, { ...join, cv: undefined },
      { ...join, classId: ['knight'] }, { ...join, classId: '__proto__' },
      { t: 'class', classId: 'constructor' }, { t: 'class', classId: 'mage' },
      { t: 'in', s: 0, f: [still] }, { t: 'in', s: 1.5, f: [still] },
      { t: 'in', s: 1, f: [] }, { t: 'in', s: 1, f: Array(5).fill(still) },
      { t: 'in', s: 1, f: [[0, 0, 0]] }, { t: 'in', s: 1, f: [[0, 0, 0, true, 0]] },
      { t: 'in', s: 1, f: [[0, 0, 0, 1]] },
      { t: 'in', s: 1, f: [[0, 0, 0, 0, true]] },
      { t: 'in', s: 1, f: [[...still, 0]] },
      { t: 'in', s: 1, f: [still, [0, 0, null, 1, 0]] },
    ].map(m => JSON.stringify(m)),
  ];
  invalid.forEach((text, i) => {
    h.connect(i + 1);
    h.raw(i + 1, text);
    checkError(h, i + 1, 'badMessage');
    assert.equal(h.game.size, 1);
  });
  h.ping(0);
  assert.deepEqual(h.last(0), { t: 'pong', c: 0 });
});

test('N7 version checks, name cleaning, deterministic guest name and same-name seats', () => {
  const h = host();
  h.connect(0);
  for (const old of [{ v: 1 }, { cv: 2 }, { cv: 3 }, { cv: 4 }]) {
    h.connect('old');
    h.message('old', { ...join, ...old });
    checkError(h, 'old', 'badVersion');
  }
  for (const field of ['v', 'cv']) {
    h.connect(field);
    h.message(field, { ...join, [field]: versions[field] + 1 });
    checkError(h, field, 'badVersion');
  }
  h.join(0, 'knight', '  J🌺o   <X>   ');
  h.join(1, 'knight', '🐾');
  assert.deepEqual(h.last(0).seats.map(s => s.name), ['Jo X', 'Capy-0042']);
  h.message(1, { t: 'leave' });
  h.join(1, 'knight', 'Jo X');
  assert.deepEqual(h.last(0).seats.map(s => s.name), ['Jo X', 'Jo X']);
});

test('N7 valid messages in the wrong phase are ignored after validation', () => {
  const h = host();
  h.connect(0);
  for (const msg of [ready, { t: 'class', classId: 'knight' }, { t: 'leave' }, { t: 'in', s: 1, f: [tap] }]) {
    h.message(0, msg);
  }
  assert.equal(h.all(0).length, 1);
  h.join(0);
  h.message(0, join);
  h.input(0, 10, tap);
  h.join(1);
  h.message(0, ready);
  h.message(1, ready);
  h.message(0, join);
  h.message(1, ready);
  h.advance(2);
  assert.equal(h.last(0).ack, 0);
  assert.equal(h.last(0).f[0].name, 'Player 0');
  assert.deepEqual(h.closed, []);
  h.raw(0, 'false');
  checkError(h, 0, 'badMessage');
  assert.equal(h.last(1, 'end').reason, 'forfeit');
});

test('N7 size before rate before parse, bucket refills per connection', () => {
  for (const oversized of [true, false]) {
    const h = host();
    h.connect(0);
    h.connect(1);
    const message = JSON.stringify({ t: 'ping', c: 1 }).padEnd(CONFIG.net.maxMessageBytes);
    for (let i = 0; i < CONFIG.net.rateBurst; i++) h.raw(0, message);
    h.advance(CONFIG.tickRate);
    for (let i = 0; i < CONFIG.net.rateLimit; i++) h.ping(0);
    assert.equal(h.closed.length, 0);
    h.raw(0, oversized ? message + ' ' : '{');
    checkError(h, 0, oversized ? 'badMessage' : 'rateLimited');
    h.ping(1);
    assert.equal(h.last(1).t, 'pong');
  }
});

function live(net = {}) {
  const config = structuredClone(CONFIG);
  config.duel.countdown = 0;
  Object.assign(config.net, { snapshotRate: config.tickRate }, net);
  const h = host({ config });
  h.start();
  return h;
}

test('N9 burst cap, post-consume trim, duplicate frames, per-seat ack and q', () => {
  const h = live();
  const frames = Array.from({ length: 8 }, (_, i) => [0, 0, i + 1, 0, 0]);
  h.input(0, 1, ...frames.slice(0, 4));
  h.input(0, 5, ...frames.slice(4));
  h.input(0, 1, tap);
  h.advance();
  h.input(0, 8, tap, [0, 0, 9, 0, 0]);
  h.advance(3);
  const snaps = h.all(0, 'snap').slice(1);
  assert.deepEqual(snaps.map(s => [s.in[0][2], s.ack, s.q]), [[3, 7, 1], [8, 8, 1], [9, 9, 0], [9, 9, 0]]);
  for (const [i, snap] of snaps.entries()) {
    assert.deepEqual(h.all(1, 'snap')[i + 1], { ...snap, ack: 0, q: 0 });
  }
  assert.deepEqual(h.events(), []);
});

function applied(h) {
  return h.all(0, 'snap').slice(1).map(s => s.in[0]);
}

const roll = [0, 0, 0, 0, 1];
for (const [key, bit, down, type] of [['attack', 3, tap, 'swing'], ['roll', 4, roll, 'roll']]) {
  const bits = h => applied(h).map(frame => frame?.[bit]);
  const event = (tick, angle = 0) => ({ type, tick, id: 0, angle });

  test(`N9 queued ${key} starts on the first tick without advancing movement`, () => {
    const h = live();
    h.input(0, 1, [1, 0, 0, 0, 0], down);
    h.advance(2);
    assert.deepEqual(bits(h), [1, 1]);
    assert.deepEqual(applied(h).map(f => f[0]), [1, 0]);
    assert.deepEqual(h.events(), [event(1)]);
  });

  test(`N9 ${key} brings the first press aim through every earlier frame`, () => {
    const h = live({ inputQueueTarget: 2 });
    const press = [...down];
    press[2] = 1.5;
    h.input(0, 1, still, [0, 0, -1, 0, 0], press);
    h.advance(3);
    assert.deepEqual(applied(h), [press, press, press]);
    assert.deepEqual(h.events(), [event(1, press[2])]);
  });

  test(`N9 ${key} already at the head keeps its own aim`, () => {
    const h = live();
    const held = [...down];
    held[2] = -1;
    h.input(0, 1, down, held);
    h.advance(2);
    assert.deepEqual(applied(h), [down, held]);
    assert.deepEqual(h.events(), [event(1)]);
  });

  test(`N9 a deep ${key} tap stays down until the queued release`, () => {
    const h = live({ inputQueueTarget: 3 });
    h.input(0, 1, still, still, down, still);
    h.advance(4);
    assert.deepEqual(bits(h), [1, 1, 1, 0]);
    assert.deepEqual(h.events(), [event(1)]);
  });

  for (const empty of [0, CONFIG.net.repeatMax, CONFIG.net.repeatMax + 1]) {
    test(`N9 ${key} release and re-press after ${empty} empty ticks`, () => {
      const h = live();
      h.input(0, 1, down);
      h.advance(1 + empty);
      const expired = empty > CONFIG.net.repeatMax;
      assert.deepEqual(h.last(0).in[0], expired ? null : down);
      h.input(0, 2, still, down);
      h.advance(2);
      assert.deepEqual(bits(h).slice(-2), expired ? [1, 1] : [0, 1]);
      assert.ok(h.last(0).f[0][key === 'attack' ? 'bufferLeft' : 'rollBufferLeft'] > 0);
    });
  }

  for (const pressAhead of [false, undefined]) {
    test(`N9 queued ${key} waits its turn with pressAhead ${pressAhead}`, () => {
      const h = live({ pressAhead });
      h.input(0, 1, still, down);
      h.advance(2);
      assert.deepEqual(bits(h), [0, 1]);
      assert.deepEqual(h.events(), [event(2)]);
    });
  }

  test(`N9 discarded ${key} retained on arrival overflow`, () => {
    const h = live();
    h.input(0, 1, down, still, still, still);
    h.input(0, 5, still, still, still);
    h.advance(2);
    h.input(0, 8, still);
    h.advance();
    assert.deepEqual(bits(h), [1, 0, 0]);
    assert.deepEqual(h.events(), [event(1)]);
  });

  test(`N9 carried ${key} is applied before looking for a later press`, () => {
    const h = live({ inputQueueMax: 2 });
    const later = [...down];
    later[2] = 1;
    h.input(0, 1, down, still, later);
    h.advance(2);
    assert.deepEqual(applied(h), [down, later]);
    assert.deepEqual(h.events(), [event(1)]);
  });

  for (const pressAhead of [true, false]) {
    test(`N9 discarded ${key} retained on post-consume trim${pressAhead ? '' : ' with pressAhead off'}`, () => {
      const h = live({ pressAhead });
      h.input(0, 1, still, down, still, still);
      h.advance(2);
      h.input(0, 8, still);
      h.advance();
      // The tap reaches tick 1 before trimming. Trimming still carries it into tick 2 either way.
      assert.deepEqual(bits(h), pressAhead ? [1, 1, 0] : [0, 1, 0]);
      assert.deepEqual(h.events(), [event(pressAhead ? 1 : 2)]);
    });
  }
}

test('N9 bringing both presses forward gives roll the aim on overlapping frames', () => {
  const h = live({ inputQueueTarget: 3 });
  h.input(0, 1, still, [0, 0, 1, 1, 0], still, [0, 0, -1, 0, 1]);
  h.advance(4);
  assert.deepEqual(applied(h), [
    [0, 0, -1, 1, 1], [0, 0, -1, 1, 1], [0, 0, -1, 0, 1], [0, 0, -1, 0, 1],
  ]);
  assert.deepEqual(h.events(), [{ type: 'roll', tick: 1, id: 0, angle: -1 }]);
});

test('N9 the original roll aim wins even when the attack is farther back', () => {
  const h = live({ inputQueueTarget: 2 });
  h.input(0, 1, still, [0, 0, -1, 0, 1], [0, 0, 1, 1, 0]);
  h.advance();
  assert.deepEqual(h.last(0).in[0], [0, 0, -1, 1, 1]);
  assert.deepEqual(h.events(), [{ type: 'roll', tick: 1, id: 0, angle: -1 }]);
});

test('N9 repeat the last frame exactly repeatMax ticks, then stop until a fresh frame', () => {
  const h = live();
  h.advance();
  assert.deepEqual(h.last(0).in, [null, null]);
  const move = [1, 0, 1, 0, 0];
  h.input(0, 1, move);
  h.advance(1 + CONFIG.net.repeatMax);
  const before = h.last(0);
  assert.deepEqual(before.in[0], move);
  assert.equal(before.f[0].moving, true);
  h.input(0, 1, tap);
  h.advance();
  const after = h.last(0);
  assert.equal(after.in[0], null);
  assert.equal(after.f[0].moving, false);
  assert.equal(after.f[0].x, before.f[0].x);
  assert.equal(after.f[0].aim, move[2]);
  h.input(0, 2, move);
  h.advance();
  assert.equal(h.last(0).f[0].moving, true);
});

test('N9 consecutive consumed roll bits including a discarded tap do not create a second press', () => {
  const h = live();
  h.input(0, 1, roll, roll, still, still);
  h.advance(2);
  assert.equal(h.last(0).in[0][4], 1);
  assert.equal(h.last(0).f[0].rollBufferLeft, 0);
  assert.equal(h.last(0).f[0].roll.count, 1);
});
