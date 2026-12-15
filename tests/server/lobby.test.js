import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { CONFIG } from '../../src/config.js';
import { ticks } from '../../src/core/sim.js';
import { CLOSE } from '../../src/net/protocol.js';
import { host, queue, versions } from './helpers.js';

const join = { t: 'join', ...versions, name: 'Jo', classId: 'knight' };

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
  const other = h.message(4, queue);
  assert.equal(reservations.length, 2);
  reservations.shift()('DEF45');
  await next;
  assert.equal(h.last(1).code, 'DEF45');
  assert.equal(h.last(2).code, 'DEF45');
  assert.equal(h.last(3).t, 'queued');
  reservations.shift()('GHJ67');
  await other;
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

const waitTicks = ticks(CONFIG.net.regionWait);

function pendingRooms(config = CONFIG) {
  const rooms = [];
  const h = host({
    config,
    openRoom(region) {
      const { promise, resolve, reject } = Promise.withResolvers();
      rooms.push({ region, resolve, reject });
      return promise;
    },
  });
  function enter(id, region) {
    h.connect(id, region);
    return h.message(id, queue);
  }
  return { ...h, rooms, enter };
}

test('same-region pairs reserve at once in queue order, including non-hubs and unknown regions', async () => {
  const h = pendingRooms();
  const regions = [...Object.keys(CONFIG.net.regions), null];
  for (const region of regions) h.connect('later-' + region, region);
  for (const region of regions) assert.equal(h.enter(region, region ?? 'constructor'), undefined);
  for (const region of regions) {
    const other = 'later-' + region;
    const pending = h.message(other, queue);
    assert.equal(h.rooms.length, 1);
    const room = h.rooms.shift();
    assert.equal(room.region, region);
    room.resolve('ABC23');
    await pending;
    for (const id of [region, other]) assert.deepEqual(h.last(id), { t: 'matched', code: 'ABC23' });
    assert.deepEqual(h.closed.slice(-2), [region, other].map(id => ({ id, code: CLOSE.done, reason: 'matched' })));
  }
});

test('different regions wait from queue time until the first eligible tick and reserve the middle hub', async () => {
  const h = pendingRooms();
  h.connect(0, 'wnam');
  h.advance();
  assert.equal(h.message(0, queue), undefined);
  assert.equal(h.enter(1, 'weur'), undefined);
  h.advance(waitTicks - 1);
  assert.equal(h.rooms.length, 0);
  h.advance();
  assert.equal(h.rooms[0].region, 'enam');
  h.rooms[0].resolve('ABC23');
  await setImmediate();
  assert.equal(h.last(0).code, 'ABC23');
  assert.deepEqual(h.last(0), h.last(1));
});

test('a newcomer pairs immediately after the older player has waited, with the older hub first', async () => {
  const h = pendingRooms();
  h.enter(0, 'enam');
  h.advance(waitTicks);
  const pending = h.enter(1, 'wnam');
  assert.equal(h.rooms[0].region, 'enam');
  h.rooms[0].resolve('ABC23');
  await pending;
  assert.equal(h.last(1).code, 'ABC23');
});

test('one tick starts independent reservations for both nearest pairs and waits for both', async () => {
  const h = pendingRooms();
  for (const region of ['wnam', 'weur', 'enam', 'eeur']) h.enter(region, region);
  const deadline = CONFIG.net.regionWait * 1000;
  assert.equal(h.game.tick(deadline - 1), undefined);
  assert.equal(h.rooms.length, 0);
  const pending = h.game.tick(deadline);
  assert.deepEqual(h.rooms.map(room => room.region), ['wnam', 'weur']);
  let settled = false;
  pending.then(() => { settled = true; });
  h.rooms[1].resolve('DEF45');
  await setImmediate();
  assert.equal(settled, false);
  assert.deepEqual(h.closed.map(c => c.id), ['weur', 'eeur']);
  assert.equal(h.last('eeur').code, 'DEF45');
  h.rooms[0].resolve('ABC23');
  await pending;
  assert.equal(h.last('wnam').code, 'ABC23');
  assert.deepEqual(h.last('wnam'), h.last('enam'));
});

test('custom wait and points prefer known regions, breaking distance ties by time queued', async () => {
  const net = {
    ...CONFIG.net, regionWait: CONFIG.net.regionWait * 2,
    regions: { a: [0, 0], b: [0, 2], c: [0, -2], d: [0, 10] }, regionHubs: ['b', 'c'],
  };
  const h = pendingRooms({ ...CONFIG, net });
  h.enter(0, 'a');
  h.advance(waitTicks);
  for (const region of [null, 'd', 'c', 'b']) {
    h.enter(String(region), region);
    h.advance();
  }
  assert.equal(h.rooms.length, 0);
  const pending = h.game.tick(net.regionWait * 1000);
  assert.equal(h.rooms.length, 1);
  assert.equal(h.rooms[0].region, 'c');
  h.rooms[0].resolve('ABC23');
  await pending;
  assert.deepEqual(h.closed.map(c => c.id), [0, 'c']);
});

test('a missing region can still pair with a known one in either order', async () => {
  for (const [a, b] of [[null, 'sam'], ['sam', null]]) {
    const h = pendingRooms();
    h.enter(0, a);
    h.enter(1, b);
    const pending = h.game.tick(CONFIG.net.regionWait * 1000);
    assert.equal(h.rooms[0].region, 'sam');
    h.rooms[0].resolve('ABC23');
    await pending;
    assert.equal(h.last(0).code, 'ABC23');
  }
});

test('a survivor keeps the original wait, discards the code and immediately retries with the nearest player', async () => {
  const h = pendingRooms();
  h.enter(0, 'wnam');
  const pending = h.enter(1, 'wnam');
  h.disconnect(1);
  h.advance(waitTicks);
  h.enter(2, 'weur');
  h.enter(3, 'enam');
  assert.equal(h.rooms.length, 1);
  let settled = false;
  pending.then(() => { settled = true; });
  h.rooms[0].resolve('ABC23');
  await setImmediate();
  assert.equal(settled, false);
  assert.deepEqual(h.all(0), [{ t: 'queued' }]);
  assert.equal(h.rooms[1].region, 'wnam');
  h.rooms[1].resolve('DEF45');
  await pending;
  assert.deepEqual(h.closed.map(c => c.id), [0, 3]);
  assert.equal(h.last(0).code, 'DEF45');
  assert.equal(h.last(2).t, 'queued');
});

test('a survivor returns ahead of a same-region arrival even at the same millisecond', async () => {
  const h = pendingRooms();
  h.enter(0, 'sam');
  const pending = h.enter(1, 'sam');
  h.enter(2, 'sam');
  h.disconnect(0);
  h.rooms[0].resolve('ABC23');
  await setImmediate();
  assert.equal(h.rooms[1].region, 'sam');
  h.rooms[1].resolve('DEF45');
  await pending;
  assert.deepEqual(h.closed.map(c => c.id), [1, 2]);
  assert.equal(h.last(1).code, 'DEF45');
});

test('a survivor without a new opponent times out at the original queue deadline', async () => {
  const h = pendingRooms();
  h.enter(0, 'wnam');
  const pending = h.enter(1, 'wnam');
  h.advance(ticks(CONFIG.net.queueTimeout) - 1);
  h.disconnect(1);
  h.rooms[0].resolve('ABC23');
  await pending;
  assert.deepEqual(h.all(0), [{ t: 'queued' }]);
  h.advance();
  checkError(h, 0, 'noMatch');
});

test('a reservation cannot match a replacement connection after both players leave', async () => {
  const h = pendingRooms();
  h.enter(0, 'afr');
  const pending = h.enter(1, 'afr');
  h.disconnect(0);
  h.disconnect(1);
  h.enter(0, 'afr');
  h.enter(1, 'weur');
  h.rooms[0].resolve('ABC23');
  await pending;
  assert.deepEqual(h.closed, []);
  assert.equal(h.rooms.length, 1);
  for (const id of [0, 1]) assert.deepEqual(h.all(id), [{ t: 'queued' }]);
});

test('held players stay connected past both timeouts and still receive pongs', async () => {
  const h = pendingRooms();
  h.enter(0, 'eeur');
  const pending = h.enter(1, 'eeur');
  h.advance(ticks(Math.max(CONFIG.net.queueTimeout, CONFIG.net.idleTimeout)) + 1);
  assert.deepEqual(h.closed, []);
  assert.equal(h.ping(1), undefined);
  assert.deepEqual(h.last(1), { t: 'pong', c: h.now() });
  h.rooms[0].resolve('ABC23');
  await pending;
  assert.equal(h.last(0).code, 'ABC23');
  assert.equal(h.last(1).code, 'ABC23');
});

test('queue while held is badMessage and a failed reservation rejects only the remaining player', async () => {
  const h = pendingRooms();
  h.enter(0, 'oc');
  const pending = h.enter(1, 'oc');
  h.message(0, queue);
  checkError(h, 0, 'badMessage');
  h.rooms[0].reject(new Error('reservation failed'));
  await pending;
  checkError(h, 1, 'noMatch');
  assert.equal(h.closed.length, 2);
});

test('a synchronous reservation failure closes both held players', async () => {
  const h = host({ openRoom() { throw new Error('reservation failed'); } });
  h.connect(0);
  h.connect(1);
  h.message(0, queue);
  await h.message(1, queue);
  assert.deepEqual(h.closed, [0, 1].map(id => ({ id, code: CLOSE.error, reason: 'noMatch' })));
});

test('unregistered sockets still time out and duplicate queues while waiting are rejected', () => {
  const h = pendingRooms();
  h.connect(0, 'enam');
  h.enter(1, 'wnam');
  h.message(1, queue);
  checkError(h, 1, 'badMessage');
  h.advance(ticks(CONFIG.net.idleTimeout));
  checkError(h, 0, 'badMessage');
});
