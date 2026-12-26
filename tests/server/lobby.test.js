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
  h.connect('old');
  h.message('old', { ...queue, cv: 4 });
  checkError(h, 'old', 'badVersion');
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
const spotWaitMs = CONFIG.net.spotWait * 1000;

function pendingRooms(config = CONFIG) {
  const rooms = [];
  const h = host({
    config,
    openRoom(...args) {
      const { promise, resolve, reject } = Promise.withResolvers();
      rooms.push({ args, resolve, reject });
      return promise;
    },
  });
  function enter(id, region, ticket) {
    h.connect(id, region, ticket);
    return h.message(id, queue);
  }
  return { ...h, rooms, enter };
}

test('same-region pairs without tickets reserve at once, including non-hubs and unknown regions', async () => {
  const h = pendingRooms();
  const regions = [...Object.keys(CONFIG.net.regions), null];
  for (const region of regions) h.connect('later-' + region, region);
  for (const region of regions) assert.equal(h.enter(region, region ?? 'constructor'), undefined);
  for (const region of regions) {
    const other = 'later-' + region;
    const pending = h.message(other, queue);
    assert.equal(h.rooms.length, 1);
    const room = h.rooms.shift();
    assert.deepEqual(room.args, [region, null]);
    room.resolve('ABC23');
    await pending;
    for (const id of [region, other]) assert.deepEqual(h.last(id), { t: 'matched', code: 'ABC23' });
    assert.deepEqual(h.closed.slice(-2), [region, other].map(id => ({ id, code: CLOSE.done, reason: 'matched' })));
  }
});

test('new pairs stay queued until either spot arrives, then reserve it immediately', async () => {
  for (const region of ['weur', null]) {
    for (const ticket of ['first', 'second']) {
      const h = pendingRooms();
      assert.equal(h.enter(0, region, 'first'), undefined);
      assert.equal(h.enter(1, region, 'second'), undefined);
      assert.equal(h.rooms.length, 0);
      for (const id of [0, 1]) assert.deepEqual(h.all(id), [{ t: 'queued' }]);

      const pending = h.game.spot(ticket, 'abc23');
      assert.ok(pending instanceof Promise);
      assert.deepEqual(h.rooms.map(room => room.args), [[region, 'ABC23']]);
      let settled = false;
      pending.then(() => { settled = true; });
      await setImmediate();
      assert.equal(settled, false);
      h.rooms[0].resolve('DEF45');
      await pending;
      for (const id of [0, 1]) assert.deepEqual(h.last(id), { t: 'matched', code: 'DEF45' });
    }
  }
});

test('spot wait counts from the earliest connection even when it queues last', async () => {
  const net = { ...CONFIG.net, spotWait: CONFIG.net.spotWait * 2 };
  const h = pendingRooms({ ...CONFIG, net });
  const start = spotWaitMs;
  const deadline = start + net.spotWait * 1000;
  h.tickAt(start);
  h.connect(0, 'weur', 'older');
  h.tickAt(start + spotWaitMs / 2);
  h.enter(1, 'weur', 'newer');
  h.message(0, queue);
  assert.equal(h.rooms.length, 0);
  assert.equal(h.game.tick(deadline - 1), undefined);
  assert.equal(h.rooms.length, 0);
  const pending = h.game.tick(deadline);
  assert.deepEqual(h.rooms.map(room => room.args), [['weur', null]]);
  h.rooms[0].resolve('ABC23');
  await pending;
  assert.deepEqual(h.closed.map(c => c.id), [1, 0]);
});

test('on equal connection times the earlier queue entry decides whether to wait', async () => {
  const h = pendingRooms();
  h.connect(0, 'weur', 'ticket');
  h.enter(1, 'weur');
  const pending = h.message(0, queue);
  assert.deepEqual(h.rooms[0].args, ['weur', null]);
  h.rooms[0].resolve('ABC23');
  await pending;

  const other = pendingRooms();
  other.connect(0, 'weur');
  other.enter(1, 'weur', 'ticket');
  assert.equal(other.message(0, queue), undefined);
  assert.equal(other.rooms.length, 0);
});

test('a newcomer does not restart the wait of a connection whose spot is overdue', async () => {
  const h = pendingRooms();
  h.enter(0, 'weur', 'older');
  h.tickAt(spotWaitMs + 1);
  const pending = h.enter(1, 'weur', 'newer');
  assert.deepEqual(h.rooms[0].args, ['weur', null]);
  h.rooms[0].resolve('ABC23');
  await pending;
});

test('a zero or missing spot wait allows immediate pairing with tickets', async () => {
  for (const spotWait of [0, undefined]) {
    const h = pendingRooms({ ...CONFIG, net: { ...CONFIG.net, spotWait } });
    h.enter(0, 'weur', 'first');
    const pending = h.enter(1, 'weur', 'second');
    assert.deepEqual(h.rooms[0].args, ['weur', null]);
    h.rooms[0].resolve('ABC23');
    await pending;
  }
});

test('different regions pair at regionWait even with a longer spot wait', async () => {
  const net = { ...CONFIG.net, spotWait: CONFIG.net.regionWait * 2 };
  const h = pendingRooms({ ...CONFIG, net });
  h.enter(0, 'wnam', 'first');
  h.enter(1, 'weur', 'second');
  const deadline = net.regionWait * 1000;
  assert.equal(h.game.tick(deadline - 1), undefined);
  const pending = h.game.tick(deadline);
  assert.deepEqual(h.rooms[0].args, ['enam', null]);
  h.rooms[0].resolve('ABC23');
  await pending;
});

test('leaving during the spot wait leaves the other player queued for a later match', async () => {
  const h = pendingRooms();
  h.enter(0, 'weur', 'first');
  h.enter(1, 'weur', 'second');
  h.disconnect(0);
  assert.equal(h.game.spot('first', 'ABC23'), undefined);
  h.tickAt(spotWaitMs);
  assert.equal(h.rooms.length, 0);
  assert.deepEqual(h.all(1), [{ t: 'queued' }]);
  const pending = h.enter(2, 'weur', 'third');
  assert.deepEqual(h.rooms[0].args, ['weur', null]);
  h.rooms[0].resolve('DEF45');
  await pending;
  assert.deepEqual(h.closed.map(c => c.id), [1, 2]);
});

test('queue timeout still applies while waiting for a spot', () => {
  const net = { ...CONFIG.net, queueTimeout: CONFIG.net.spotWait / 2 };
  const h = pendingRooms({ ...CONFIG, net });
  h.enter(0, 'weur', 'first');
  h.tickAt(spotWaitMs / 4);
  h.enter(1, 'weur', 'second');
  h.tickAt(net.queueTimeout * 1000);
  assert.equal(h.rooms.length, 0);
  checkError(h, 0, 'noMatch');
  assert.deepEqual(h.all(1), [{ t: 'queued' }]);
});

test('three arrivals stay eligible in queue order during the spot wait', async () => {
  for (const ticket of [null, 'second', 'third']) {
    const h = pendingRooms();
    for (const id of ['first', 'second', 'third']) h.enter(id, 'weur', id);
    assert.equal(h.rooms.length, 0);
    const pending = ticket ? h.game.spot(ticket, 'ABC23') : h.game.tick(spotWaitMs);
    assert.deepEqual(h.rooms.map(room => room.args), [['weur', ticket ? 'ABC23' : null]]);
    h.rooms[0].resolve('DEF45');
    await pending;
    assert.deepEqual(h.closed.map(c => c.id), ['first', ticket ?? 'second']);
    assert.deepEqual(h.all(ticket === 'third' ? 'second' : 'third'), [{ t: 'queued' }]);
  }
});

test('same-region pairs prefer the first spot in queue order, including locally', async () => {
  for (const [region, first, second, expected] of [
    ['weur', 'ABC23', 'DEF45', 'ABC23'],
    ['weur', null, 'DEF45', 'DEF45'],
    ['weur', null, null, null],
    [null, 'ABC23', 'DEF45', 'ABC23'],
  ]) {
    const h = pendingRooms();
    h.connect(0, region, 'second');
    h.enter(1, region, 'first');
    h.tickAt(first || second ? spotWaitMs / 2 : spotWaitMs);
    if (second) h.game.spot('second', second);
    if (first) h.game.spot('first', first);
    const pending = h.message(0, queue);
    assert.deepEqual(h.rooms[0].args, [region, expected]);
    h.rooms[0].resolve('GHJ67');
    await pending;
  }
});

test('only text tickets of length 1 through 64 accept a spot', async () => {
  for (const [ticket, expected] of [
    [undefined, null], [null, null], [42, null], [{}, null], ['', null], ['a'.repeat(65), null],
    ['a', 'ABC23'], ['a'.repeat(64), 'ABC23'],
  ]) {
    const h = pendingRooms();
    h.enter(0, 'weur', ticket);
    assert.equal(h.game.spot(ticket, 'ABC23'), undefined);
    const pending = h.enter(1, 'weur');
    assert.deepEqual(h.rooms[0].args, ['weur', expected]);
    h.rooms[0].resolve('DEF45');
    await pending;
  }
});

test('a code-shaped ticket is not a spot and only the first valid code for an exact ticket sticks', async () => {
  const h = pendingRooms();
  h.enter(0, 'weur', 'ABC23');
  h.game.spot('abc23', 'GHJ67');
  h.game.spot('ABC23', 'invalid');
  h.game.spot('ABC23', 'def45');
  h.game.spot('ABC23', 'GHJ67');
  const pending = h.enter(1, 'weur');
  assert.deepEqual(h.rooms[0].args, ['weur', 'DEF45']);
  h.rooms[0].resolve('DEF45');
  await pending;
});

test('unknown and departed tickets cannot give a spot to a replacement connection', async () => {
  const h = pendingRooms();
  h.enter(0, 'weur', 'old');
  h.disconnect(0);
  h.game.spot('new', 'ABC23');
  h.enter(0, 'weur', 'new');
  for (const ticket of ['old', 'unknown', undefined]) {
    assert.equal(h.game.spot(ticket, 'DEF45'), undefined);
  }
  h.tickAt(spotWaitMs);
  const pending = h.enter(1, 'weur');
  assert.deepEqual(h.rooms[0].args, ['weur', null]);
  h.rooms[0].resolve('GHJ67');
  await pending;
});

test('duplicate tickets give the spot only to the first connection found', async () => {
  const h = pendingRooms();
  h.connect(0, 'weur', 'shared');
  h.enter(1, 'wnam', 'shared');
  h.game.spot('shared', 'ABC23');
  h.game.spot('shared', 'DEF45');
  h.message(0, queue);
  h.tickAt(spotWaitMs);
  const first = h.enter(2, 'weur');
  const second = h.enter(3, 'wnam');
  assert.deepEqual(h.rooms.map(room => room.args), [['weur', 'ABC23'], ['wnam', null]]);
  h.rooms[0].resolve('ABC23');
  h.rooms[1].resolve('GHJ67');
  await Promise.all([first, second]);
});

test('only an accepted spot starts a pass between ticks using the last lobby time', async () => {
  const h = pendingRooms();
  h.enter(0, 'wnam', 'waiting');
  h.enter(1, 'weur', 'other');
  assert.equal(h.game.spot('other', 'DEF45'), undefined);
  const deadline = CONFIG.net.regionWait * 1000;
  h.game.message(0, JSON.stringify({ t: 'ping', c: deadline }), deadline);
  for (const [ticket, code] of [
    ['unknown', 'ABC23'], ['other', 'ABC23'], ['waiting', 'invalid'], ['waiting', undefined],
  ]) {
    assert.equal(h.game.spot(ticket, code), undefined);
  }
  assert.equal(h.rooms.length, 0);
  const pending = h.game.spot('waiting', 'ABC23');
  assert.ok(pending instanceof Promise);
  assert.deepEqual(h.rooms[0].args, ['enam', null]);
  h.rooms[0].resolve('DEF45');
  await pending;
});

test('a spot arriving during a reservation applies only to the next pairing', async () => {
  const h = pendingRooms();
  h.enter(0, 'weur', 'held');
  h.tickAt(spotWaitMs);
  const pending = h.enter(1, 'weur');
  assert.equal(h.game.spot('held', 'ABC23'), undefined);
  assert.deepEqual(h.rooms.map(room => room.args), [['weur', null]]);
  h.disconnect(1);
  h.rooms[0].resolve('DEF45');
  await pending;
  const next = h.enter(2, 'weur');
  assert.deepEqual(h.rooms[1].args, ['weur', 'ABC23']);
  h.rooms[1].resolve('ABC23');
  await next;
});

test('the lobby discards invalid spots and normalizes codes using the configured length', async () => {
  for (const spot of [23456, 'ABC2', 'ABC20', undefined, 'abc23']) {
    const h = pendingRooms();
    h.enter(0, 'wnam', 'first');
    h.game.spot('first', spot);
    h.tickAt(spotWaitMs);
    const pending = h.enter(1, 'wnam');
    assert.deepEqual(h.rooms[0].args, ['wnam', spot === 'abc23' ? 'ABC23' : null]);
    h.rooms[0].resolve('DEF45');
    await pending;
  }
  const h = pendingRooms({ ...CONFIG, net: { ...CONFIG.net, codeLength: 4 } });
  h.enter(0, 'wnam', 'first');
  h.game.spot('first', 'ABC23');
  h.connect(1, 'wnam', 'second');
  h.game.spot('second', 'def4');
  const pending = h.message(1, queue);
  assert.deepEqual(h.rooms[0].args, ['wnam', 'DEF4']);
  h.rooms[0].resolve('DEF4');
  await pending;
});

test('different regions wait from queue time until the first eligible tick and reserve the middle hub', async () => {
  const h = pendingRooms();
  h.connect(0, 'wnam', 'first');
  h.game.spot('first', 'ABC23');
  h.advance();
  assert.equal(h.message(0, queue), undefined);
  assert.equal(h.enter(1, 'weur', 'second'), undefined);
  h.game.spot('second', 'DEF45');
  h.advance(waitTicks - 1);
  assert.equal(h.rooms.length, 0);
  h.advance();
  assert.deepEqual(h.rooms[0].args, ['enam', null]);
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
  assert.deepEqual(h.rooms[0].args, ['enam', null]);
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
  assert.deepEqual(h.rooms.map(room => room.args), [['wnam', null], ['weur', null]]);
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
  assert.deepEqual(h.rooms[0].args, ['c', null]);
  h.rooms[0].resolve('ABC23');
  await pending;
  assert.deepEqual(h.closed.map(c => c.id), [0, 'c']);
});

test('a missing region can still pair with a known one in either order', async () => {
  for (const [a, b] of [[null, 'sam'], ['sam', null]]) {
    const h = pendingRooms();
    h.enter(0, a, 'first');
    h.enter(1, b, 'second');
    h.game.spot('first', 'ABC23');
    h.game.spot('second', 'DEF45');
    const pending = h.game.tick(CONFIG.net.regionWait * 1000);
    assert.deepEqual(h.rooms[0].args, ['sam', null]);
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
  assert.deepEqual(h.rooms[1].args, ['wnam', null]);
  h.rooms[1].resolve('DEF45');
  await pending;
  assert.deepEqual(h.closed.map(c => c.id), [0, 3]);
  assert.equal(h.last(0).code, 'DEF45');
  assert.equal(h.last(2).t, 'queued');
});

test('a survivor keeps their spot ahead of a same-region arrival even at the same millisecond', async () => {
  const h = pendingRooms();
  h.enter(0, 'sam', 'first');
  h.game.spot('first', 'ABC23');
  h.connect(1, 'sam', 'second');
  h.game.spot('second', 'DEF45');
  const pending = h.message(1, queue);
  assert.deepEqual(h.rooms[0].args, ['sam', 'ABC23']);
  h.enter(2, 'sam', 'third');
  h.game.spot('third', 'GHJ67');
  h.disconnect(0);
  h.rooms[0].resolve('ABC23');
  await setImmediate();
  assert.deepEqual(h.rooms[1].args, ['sam', 'DEF45']);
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

test('N8 a six-second wait expires exactly six seconds after queue entry despite pings', () => {
  const h = pendingRooms();
  h.connect(0);
  h.tickAt(500);
  h.message(0, { ...queue, wait: 6 });
  h.advance(ticks(6) - 1, i => {
    if (i % CONFIG.tickRate === 0) h.ping(0);
  });
  assert.equal(h.last(0).t, 'pong');
  assert.deepEqual(h.closed, []);
  h.advance();
  checkError(h, 0, 'noMatch');
});

test('N8 a requested wait longer than queueTimeout ends at the queue limit', () => {
  const h = pendingRooms();
  h.connect(0);
  h.message(0, { ...queue, wait: CONFIG.net.queueTimeout + 10 });
  const limit = CONFIG.net.queueTimeout * 1000;
  h.tickAt(limit - 1);
  assert.deepEqual(h.all(0), [{ t: 'queued' }]);
  h.tickAt(limit);
  checkError(h, 0, 'noMatch');
});

test('N8 a zero wait acknowledges the queue and expires on the next tick', () => {
  const h = pendingRooms();
  h.connect(0);
  h.message(0, { ...queue, wait: 0 });
  assert.deepEqual(h.all(0), [{ t: 'queued' }]);
  assert.deepEqual(h.closed, []);
  h.advance();
  checkError(h, 0, 'noMatch');
});

test('N8 overlapping waits match both players without a later timeout', async () => {
  const h = host({ openRoom: async () => 'ABC23' });
  h.connect(0);
  h.message(0, { ...queue, wait: 6 });
  h.tickAt(5999);
  h.connect(1);
  await h.message(1, { ...queue, wait: 5 });
  h.tickAt(11000);
  for (const id of [0, 1]) {
    assert.deepEqual(h.all(id), [{ t: 'queued' }, { t: 'matched', code: 'ABC23' }]);
  }
  assert.deepEqual(h.closed, [0, 1].map(id => ({ id, code: CLOSE.done, reason: 'matched' })));
});

test('N8 a player joining after the first timeout waits alone for their own deadline', () => {
  const h = pendingRooms();
  h.connect(0);
  h.message(0, { ...queue, wait: 5 });
  h.tickAt(5000);
  // checkError disconnects the player, which would hide a stale queue entry here.
  assert.equal(h.last(0).code, 'noMatch');
  assert.deepEqual(h.closed, [{ id: 0, code: CLOSE.error, reason: 'noMatch' }]);
  h.tickAt(5100);
  h.connect(1);
  h.message(1, { ...queue, wait: 6 });
  h.tickAt(11099);
  assert.deepEqual(h.rooms, []);
  assert.deepEqual(h.all(1), [{ t: 'queued' }]);
  h.tickAt(11100);
  checkError(h, 1, 'noMatch');
});

test('N8 players waiting in different regions keep independent fractional waits', () => {
  const h = pendingRooms();
  const wait = CONFIG.net.regionWait / 2;
  h.connect(0, 'wnam');
  h.connect(1, 'weur');
  h.message(0, { ...queue, wait });
  h.message(1, { ...queue, wait: wait / 2 });
  h.tickAt(wait * 1000 / 2);
  checkError(h, 1, 'noMatch');
  assert.deepEqual(h.all(0), [{ t: 'queued' }]);
  h.tickAt(wait * 1000);
  checkError(h, 0, 'noMatch');
  assert.deepEqual(h.rooms, []);
});

test('N8 both players still get matched when their waits expire during a reservation', async () => {
  const h = pendingRooms();
  h.connect(0);
  h.connect(1);
  h.message(0, { ...queue, wait: 5 });
  const pending = h.message(1, { ...queue, wait: 6 });
  assert.equal(h.rooms.length, 1);
  h.tickAt(6001);
  assert.deepEqual(h.closed, []);
  h.rooms[0].resolve('ABC23');
  await pending;
  for (const id of [0, 1]) {
    assert.deepEqual(h.all(id), [{ t: 'queued' }, { t: 'matched', code: 'ABC23' }]);
  }
});

test('N8 a survivor returns with the original deadline; if it passed during the reservation, the survivor is told at once', async () => {
  for (const returnedAt of [4500, 5500]) {
    const h = pendingRooms();
    h.connect(0);
    h.message(0, { ...queue, wait: 5 });
    h.tickAt(1000);
    h.connect(1);
    const pending = h.message(1, { ...queue, wait: 8 });
    h.disconnect(1);
    h.tickAt(returnedAt);
    assert.deepEqual(h.closed, []);
    h.rooms[0].resolve('ABC23');
    await pending;
    assert.deepEqual(h.all(1), [{ t: 'queued' }]);
    if (returnedAt < 5000) {
      h.tickAt(4999);
      assert.deepEqual(h.all(0), [{ t: 'queued' }]);
      h.tickAt(5000);
    }
    checkError(h, 0, 'noMatch');
  }
});

// The queue looks at its line four times a second. In the quarter second between the end of a player's wait and
// that look the player is still in line, and somebody who arrives then is their opponent: a live player comes first.
test('N8 a player who arrives after the end of a wait, before the queue has dismissed that player, is still matched with them', async () => {
  const h = host({ openRoom: async () => 'ABC23' });
  h.connect(0);
  h.message(0, { ...queue, wait: 5 });
  h.tickAt(4900);
  assert.deepEqual(h.all(0), [{ t: 'queued' }]);
  h.connect(1);
  // The arrival at 5.05 s comes before the queue's next look.
  await h.game.message(1, JSON.stringify({ ...queue, wait: 6 }), 5050);
  for (const id of [0, 1]) {
    assert.deepEqual(h.all(id), [{ t: 'queued' }, { t: 'matched', code: 'ABC23' }]);
  }
  h.tickAt(5250);
  assert.deepEqual(h.closed, [0, 1].map(id => ({ id, code: CLOSE.done, reason: 'matched' })));
});

// The first pairing fell through late. A second pairing would be announced when the page may already have stopped
// waiting (its grace is counted from the end of the wait), so the survivor is dismissed and the third player waits on.
test('N8 a survivor whose wait ran out during the reservation is not paired again: the next player in line waits on', async () => {
  const h = pendingRooms();
  h.connect(0);
  h.message(0, { ...queue, wait: 5 });
  h.tickAt(1000);
  h.connect(1);
  const first = h.message(1, { ...queue, wait: 8 });
  assert.equal(h.rooms.length, 1);
  h.tickAt(2000);
  h.disconnect(1);
  h.tickAt(5000); // the wait of player 0 ends while the arena is still being opened
  assert.deepEqual(h.closed, []);
  h.tickAt(5100);
  h.connect(2);
  h.message(2, { ...queue, wait: 7 });
  assert.equal(h.rooms.length, 1, 'player 0 is not in line while the first arena is being opened');
  h.rooms[0].resolve('ABC23');
  await first;
  assert.equal(h.rooms.length, 1, 'no second arena is opened for a player whose wait is over');
  assert.equal(h.last(0).code, 'noMatch');
  assert.deepEqual(h.closed, [{ id: 0, code: CLOSE.error, reason: 'noMatch' }]);
  assert.deepEqual(h.all(2), [{ t: 'queued' }]);
  h.tickAt(12099);
  assert.deepEqual(h.all(2), [{ t: 'queued' }]);
  h.tickAt(12100);
  checkError(h, 2, 'noMatch');
});

// The same, in time: a survivor whose wait still runs is paired with the next player at once.
test('N8 a survivor whose wait still runs is paired with the next player in line', async () => {
  const h = pendingRooms();
  h.connect(0);
  h.message(0, { ...queue, wait: 5 });
  h.tickAt(1000);
  h.connect(1);
  const first = h.message(1, { ...queue, wait: 8 });
  h.tickAt(2000);
  h.disconnect(1);
  h.connect(2);
  h.message(2, { ...queue, wait: 7 });
  h.tickAt(3000);
  h.rooms[0].resolve('ABC23');
  await setImmediate();
  assert.equal(h.rooms.length, 2, 'the survivor and the next player get a new arena');
  h.rooms[1].resolve('DEF45');
  await first;
  for (const id of [0, 2]) assert.deepEqual(h.last(id), { t: 'matched', code: 'DEF45' });
});

test('N8 negative, string, null and non-finite waits are badMessage on the wire', () => {
  // host.message uses JSON.stringify, so NaN reaches the lobby as null.
  for (const wait of [-1, '5', null, NaN]) {
    const h = pendingRooms();
    h.connect(0);
    h.message(0, { ...queue, wait });
    checkError(h, 0, 'badMessage');
  }
  // A valid JSON number can also overflow to Infinity when parsed.
  const h = pendingRooms();
  h.connect(0);
  h.raw(0, `{"t":"queue","v":${versions.v},"cv":${versions.cv},"wait":1e999}`);
  checkError(h, 0, 'badMessage');
});
