import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { freshRoom } from '../../server/arenas.js';

const codes = ['AAAAA', 'BBBBB', 'CCCCC', 'DDDDD', 'EEEEE'];
const hint = { locationHint: 'weur' };

function fakeRooms(getStub) {
  const calls = [];
  const ROOM = {
    idFromName: code => ({ code }),
    get({ code }, options) {
      calls.push([code, options]);
      return getStub(code, options);
    },
  };
  let index = 0;
  return { env: { ROOM }, calls, drawCode: () => codes[index++] };
}

function answer(status) {
  return { fetch: async () => new Response(null, { status }) };
}

test('friend arena forwards the request to the new code without a hint and returns the original response', async () => {
  const request = new Request('https://example.org/api/room/new?extra=1', {
    method: 'GET', headers: { Upgrade: 'websocket', Origin: 'https://example.org' },
  });
  const response = new Response('opened');
  let forwarded;
  const { env, calls, drawCode } = fakeRooms(() => ({
    async fetch(input) {
      forwarded = input;
      return response;
    },
  }));
  assert.equal(await freshRoom(env, request, undefined, drawCode), response);
  assert.deepEqual(calls, [[codes[0], undefined]]);
  assert.equal(forwarded.url, 'https://example.org/open/' + codes[0]);
  assert.equal(forwarded.method, request.method);
  assert.deepEqual([...forwarded.headers], [...request.headers]);
});

test('queue posts a reservation to the configured host and returns the code only on success', async () => {
  for (const [status, result] of [[201, codes[0]], [500, null]]) {
    const { env, calls, drawCode } = fakeRooms(() => ({
      async fetch(input, init) {
        const request = new Request(input, init);
        assert.equal(request.url, 'https://' + CONFIG.net.host + '/reserve/' + codes[0]);
        assert.equal(request.method, 'POST');
        return new Response(null, { status });
      },
    }));
    assert.equal(await freshRoom(env, null, 'weur', drawCode), result);
    assert.deepEqual(calls, [[codes[0], hint]]);
  }
});

test('a 409 draws a new code and keeps the region', async () => {
  const { env, calls, drawCode } = fakeRooms(code => answer(code === codes[0] ? 409 : 201));
  assert.equal(await freshRoom(env, null, 'weur', drawCode), codes[1]);
  assert.deepEqual(calls, [[codes[0], hint], [codes[1], hint]]);
});

test('five collisions return 503 to a friend and null to the queue', async () => {
  for (const request of [new Request('https://example.org/api/room/new'), null]) {
    const { env, calls, drawCode } = fakeRooms(() => answer(409));
    const result = await freshRoom(env, request, undefined, drawCode);
    if (request) assert.equal(result.status, 503);
    else assert.equal(result, null);
    assert.deepEqual(calls, codes.map(code => [code, undefined]));
  }
});

for (const [failure, fail] of [
  ['get throws', error => { throw error; }],
  ['fetch throws', error => ({ fetch() { throw error; } })],
  ['fetch rejects', error => ({ fetch: () => Promise.reject(error) })],
]) {
  test(`when hinted ${failure}, all later codes omit the hint even after a collision`, async () => {
    const { env, calls, drawCode } = fakeRooms((code, options) => {
      if (options) return fail(new Error('hint failed'));
      return answer(code === codes[1] ? 409 : 201);
    });
    assert.equal(await freshRoom(env, null, 'weur', drawCode), codes[2]);
    assert.deepEqual(calls, [[codes[0], hint], [codes[1], undefined], [codes[2], undefined]]);
  });

  test(`when unhinted ${failure}, the caller gets the same error without a retry`, async () => {
    const error = new Error('unavailable');
    const { env, calls, drawCode } = fakeRooms(() => fail(error));
    await assert.rejects(freshRoom(env, null, null, drawCode), caught => caught === error);
    assert.deepEqual(calls, [[codes[0], undefined]]);
  });
}

test('a failed hint consumes one of the five attempts', async () => {
  const { env, calls, drawCode } = fakeRooms((code, options) => {
    if (options) throw new Error('hint failed');
    return answer(409);
  });
  assert.equal(await freshRoom(env, null, 'weur', drawCode), null);
  assert.deepEqual(calls, codes.map((code, i) => [code, i === 0 ? hint : undefined]));
});
