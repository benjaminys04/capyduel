import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { ticks } from '../../src/core/sim.js';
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
  for (const old of [{ v: 1 }, { cv: 2 }]) {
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

test('N8 Quick Match FIFO, matched close, queue cancellation, wait timeout despite pings', async () => {
  const codes = ['ABC23', 'DEF45'];
  const h = host({ openRoom: async () => codes.shift() });
  for (const id of [0, 1, 2, 3, 4, 5]) h.connect(id);
  for (const id of [2, 0, 1]) await h.message(id, queue);
  for (const id of [2, 0]) {
    assert.deepEqual(h.all(id), [{ t: 'queued' }, { t: 'matched', code: 'ABC23' }]);
  }
  assert.deepEqual(h.closed.map(c => [c.id, c.code]), [[2, CLOSE.done], [0, CLOSE.done]]);
  assert.deepEqual(h.last(1), { t: 'queued' });
  h.disconnect(1);
  await h.message(3, queue);
  assert.deepEqual(h.last(3), { t: 'queued' });
  await h.message(4, queue);
  assert.equal(h.last(3).code, 'DEF45');
  assert.deepEqual(h.last(3), h.last(4));
  assert.equal(h.all(1).length, 1);
  await h.message(5, queue);
  h.advance(ticks(CONFIG.net.queueTimeout) - 1, i => {
    if (i % CONFIG.tickRate === 0) h.ping(5);
  });
  assert.equal(h.last(5).t, 'pong');
  h.advance();
  checkError(h, 5, 'noMatch');
});

test('N8 departures during pending reservation leave the survivor first in line', async () => {
  const reservations = [];
  const h = host({ openRoom: () => new Promise(resolve => reservations.push(resolve)) });
  for (const id of [0, 1, 2, 3, 4]) h.connect(id);
  await h.message(0, queue);
  const pending = h.message(1, queue);
  h.disconnect(0);
  reservations.shift()('ABC23');
  await pending;
  assert.deepEqual(h.last(1), { t: 'queued' });
  const next = h.message(2, queue);
  h.message(3, queue);
  h.message(4, queue);
  assert.equal(reservations.length, 1);
  reservations.shift()('DEF45');
  await Promise.resolve();
  assert.equal(h.last(1).code, 'DEF45');
  assert.equal(h.last(2).code, 'DEF45');
  assert.equal(h.last(3).t, 'queued');
  reservations.shift()('GHJ67');
  await next;
  assert.equal(h.last(3).code, 'GHJ67');
  assert.equal(h.last(4).code, 'GHJ67');
  assert.equal(h.all(0).length, 1);
});

test('N8 lobby enforces queue first, version, shape, rate and reservation failure', async () => {
  const h = host({ openRoom: async () => null });
  for (const id of [0, 1, 2, 3, 4, 5]) h.connect(id);
  h.ping(0);
  checkError(h, 0, 'badMessage');
  h.message(1, { ...queue, cv: 0 });
  checkError(h, 1, 'badVersion');
  h.message(2, join);
  checkError(h, 2, 'badMessage');
  await h.message(3, queue);
  for (let i = 0; i < CONFIG.net.rateBurst; i++) h.ping(3);
  checkError(h, 3, 'rateLimited');
  await h.message(4, queue);
  await h.message(5, queue);
  assert.deepEqual(h.all(4).map(m => m.t), ['queued', 'error']);
  assert.equal(h.last(4).code, 'noMatch');
  checkError(h, 5, 'noMatch');
});

function live() {
  const config = structuredClone(CONFIG);
  config.duel.countdown = 0;
  config.net.snapshotRate = config.tickRate;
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
  assert.deepEqual(snaps.map(s => [s.in[0][2], s.ack, s.q]), [[3, 6, 2], [7, 7, 2], [8, 8, 1], [9, 9, 0]]);
  for (const [i, snap] of snaps.entries()) {
    assert.deepEqual(h.all(1, 'snap')[i + 1], { ...snap, ack: 0, q: 0 });
  }
  assert.deepEqual(h.events(), []);
});

for (const overflow of [true, false]) {
  test(`N9 discarded attack retained on ${overflow ? 'arrival overflow' : 'post-consume trim'}`, () => {
    const h = live();
    if (overflow) {
      h.input(0, 1, tap, still, still, still);
      h.input(0, 5, still, still, still);
    } else {
      h.input(0, 1, still, tap, still, still);
    }
    h.advance(3);
    assert.deepEqual(h.all(0, 'snap').slice(1).map(s => s.in[0][3]), overflow ? [1, 0, 0] : [0, 1, 0]);
    assert.deepEqual(h.events(), [{ type: 'swing', tick: overflow ? 1 : 2, id: 0, angle: 0 }]);
  });
}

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

for (const overflow of [true, false]) {
  test('N9 discarded roll retained on ' + (overflow ? 'arrival overflow' : 'post-consume trim'), () => {
    const h = live();
    const roll = [0, 0, 0, 0, 1];
    if (overflow) {
      h.input(0, 1, roll, still, still, still);
      h.input(0, 5, still, still, still);
    } else {
      h.input(0, 1, still, roll, still, still);
    }
    h.advance(3);
    assert.deepEqual(h.all(0, 'snap').slice(1).map(s => s.in[0][4]), overflow ? [1, 0, 0] : [0, 1, 0]);
    assert.deepEqual(h.events(), [{ type: 'roll', tick: overflow ? 1 : 2, id: 0, angle: 0 }]);
  });
}

test('N9 consecutive consumed roll bits including a discarded tap do not create a second press', () => {
  const h = live();
  const roll = [0, 0, 0, 0, 1];
  h.input(0, 1, roll, roll, still, still);
  h.advance(2);
  assert.equal(h.last(0).in[0][4], 1);
  assert.equal(h.last(0).f[0].rollBufferLeft, 0);
  assert.equal(h.last(0).f[0].roll.count, 1);
});
