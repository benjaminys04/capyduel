import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { findSpot, freshRoom } from '../../server/arenas.js';

const codes = ['AAAAA', 'BBBBB', 'CCCCC', 'DDDDD', 'EEEEE'];
const spot = 'FFFFF';
const hint = { locationHint: 'weur' };
const single = { config: { net: { ...CONFIG.net, arenaCandidates: 1 } } };

function fakeRooms(getStub, draws = codes) {
  const calls = [];
  const ROOM = {
    idFromName: code => ({ code }),
    get({ code }, options) {
      calls.push([code, options]);
      return getStub(code, options);
    },
  };
  let index = 0;
  return { env: { ROOM }, calls, drawCode: () => draws[index++] };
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
  assert.equal(await freshRoom(env, request, undefined, drawCode, single), response);
  assert.deepEqual(calls, [[codes[0], undefined]]);
  assert.equal(forwarded.url, 'https://example.org/open/' + codes[0]);
  assert.equal(forwarded.method, request.method);
  assert.deepEqual([...forwarded.headers], [...request.headers]);
});

test('queue posts a reservation to the configured host and returns the code only on success', async () => {
  const config = { net: { ...CONFIG.net, host: 'queue.example' } };
  for (const [status, result] of [[201, codes[0]], [500, null]]) {
    const requests = [];
    const { env, calls, drawCode } = fakeRooms(() => ({
      async fetch(input, init) {
        requests.push(new Request(input, init));
        return new Response(null, { status });
      },
    }));
    assert.equal(await freshRoom(env, null, 'weur', drawCode, { config }), result);
    assert.deepEqual(requests.map(r => [r.method, r.url]), [['POST', 'https://queue.example/reserve/' + codes[0]]]);
    assert.deepEqual(calls, [[codes[0], hint]]);
  }
});

test('queue reserves the spot first with the optional region and draws nothing on success', async () => {
  const config = { net: { ...CONFIG.net, host: 'queue.example' } };
  for (const region of ['weur', null]) {
    const requests = [];
    const { env, calls, drawCode } = fakeRooms(() => ({
      async fetch(input, init) {
        requests.push(new Request(input, init));
        return new Response(null, { status: 201 });
      },
    }));
    assert.equal(await freshRoom(env, null, region, drawCode, { spot, config }), spot);
    assert.deepEqual(calls, [[spot, region ? hint : undefined]]);
    assert.deepEqual(requests.map(r => [r.method, r.url]), [['POST', 'https://queue.example/reserve/' + spot]]);
    assert.equal(drawCode(), codes[0]);
  }
});

for (const [failure, fail] of [
  ['answers 409', () => answer(409)],
  ['answers 500', () => answer(500)],
  ['throws on get', () => { throw new Error('get failed'); }],
  ['throws on fetch', () => ({ fetch() { throw new Error('fetch failed'); } })],
  ['rejects', () => ({ fetch: () => Promise.reject(new Error('fetch failed')) })],
]) {
  test(`when the spot ${failure}, the queue keeps the hint and all five fresh attempts`, async () => {
    for (const [status, expected] of [[201, codes[4]], [409, null]]) {
      const { env, calls, drawCode } = fakeRooms(code => {
        if (code === spot) return fail();
        return answer(code === codes[4] ? status : 409);
      });
      assert.equal(await freshRoom(env, null, 'weur', drawCode, { spot }), expected);
      assert.deepEqual(calls, [spot, ...codes].map(code => [code, hint]));
    }
  });
}

test('a failed spot without a hint still falls back to a fresh code', async () => {
  const { env, calls, drawCode } = fakeRooms(code => {
    if (code === spot) throw new Error('spot unavailable');
    return answer(201);
  });
  assert.equal(await freshRoom(env, null, null, drawCode, { spot }), codes[0]);
  assert.deepEqual(calls, [[spot, undefined], [codes[0], undefined]]);
});

test('a 409 draws a new code and keeps the region', async () => {
  const { env, calls, drawCode } = fakeRooms(code => answer(code === codes[0] ? 409 : 201));
  assert.equal(await freshRoom(env, null, 'weur', drawCode), codes[1]);
  assert.deepEqual(calls, [[codes[0], hint], [codes[1], hint]]);
});

test('five collisions return 503 to a friend and null to the queue', async () => {
  for (const request of [new Request('https://example.org/api/room/new'), null]) {
    const { env, calls, drawCode } = fakeRooms(() => answer(409));
    const result = await freshRoom(env, request, undefined, drawCode, request ? single : undefined);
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

function clock() {
  let time = 0;
  const pending = [];
  function delay(ms) {
    return new Promise(resolve => pending.push({ due: time + ms, resolve }));
  }
  async function advanceTo(end) {
    // Let all continuations from one instant run before advancing the clock.
    for (;;) {
      await new Promise(resolve => process.nextTick(resolve));
      pending.sort((a, b) => a.due - b.due);
      if (!pending.length || pending[0].due > end) break;
      const next = pending.shift();
      time = next.due;
      next.resolve();
    }
    time = end;
  }
  return { now: () => time, delay, advanceTo };
}

function startCandidates(mode, {
  count = 2, draws = codes, region, timeout = CONFIG.net.probeTimeout, probeNear, timer = clock(),
  get = () => {}, probe = () => new Response(null, { status: 204 }), open = () => new Response('opened'),
} = {}) {
  const net = { ...CONFIG.net, host: 'probe.example', arenaCandidates: count, probeTimeout: timeout, probeNear };
  const request = new Request('https://example.org/api/room/new?extra=1', {
    headers: { Upgrade: 'websocket', Origin: 'https://example.org' },
  });
  const probes = [];
  const opens = [];
  const sleeps = [];
  const { env, calls, drawCode } = fakeRooms((code, options) => {
    get(code, options);
    let round = 0;
    return {
      fetch(input, init) {
        const forwarded = new Request(input, init);
        if (new URL(forwarded.url).pathname.startsWith('/probe/')) {
          probes.push({ code, request: forwarded });
          return probe(code, ++round);
        }
        opens.push({ code, request: forwarded, at: timer.now() });
        return open(code);
      },
    };
  }, draws);
  function sleep(ms) {
    sleeps.push(ms);
    return timer.delay(ms);
  }
  const options = { config: { net }, now: timer.now, sleep };
  const result = mode === 'spot'
    ? findSpot(env, drawCode, options)
    : freshRoom(env, request, region, drawCode, options);
  return { calls, probes, opens, sleeps, result, request, net };
}

function startFriend(options) {
  return startCandidates('friend', options);
}

function timedProbes(timer, creation, measured) {
  return async (code, round) => {
    await timer.delay((round === 1 ? creation : measured)[codes.indexOf(code)]);
    return new Response(null, { status: 204 });
  };
}

function checkFourCandidates(run) {
  assert.deepEqual(run.calls, codes.slice(0, 4).map(code => [code, undefined]));
  for (const code of codes.slice(0, 4)) {
    const requests = run.probes.filter(p => p.code === code);
    assert.equal(requests.length, 2);
    for (const { request } of requests) {
      assert.equal(request.method, 'GET');
      assert.equal(request.url, 'https://' + run.net.host + '/probe/' + code);
    }
  }
}

for (const mode of ['friend', 'spot']) {
  test(`${mode} finishes at the near threshold while two objects are still being created`, async () => {
    const timer = clock();
    const response = new Response('opened');
    const run = startCandidates(mode, {
      count: 4, timer, timeout: 0.1, probeNear: 0.006,
      probe: timedProbes(timer, [1, 10, 40, 50], [8, 6, 1, 1]), open: () => response,
    });
    let result;
    run.result.then(value => { result = value; });
    await timer.advanceTo(15);
    assert.equal(result, undefined);
    assert.deepEqual(run.opens, []);
    await timer.advanceTo(16);
    assert.equal(result, mode === 'spot' ? codes[1] : response);
    const probes = [...codes.slice(0, 4), codes[0], codes[1]];
    assert.deepEqual(run.probes.map(p => p.code), probes);
    assert.deepEqual(run.opens.map(o => [o.code, o.at]), mode === 'spot' ? [] : [[codes[1], 16]]);
    await timer.advanceTo(60);
    assert.deepEqual(run.probes.map(p => p.code), probes);
    assert.equal(run.opens.length, mode === 'spot' ? 0 : 1);
  });
}

test('a near candidate taken at opening falls back to the slower candidate already done', async () => {
  const timer = clock();
  const run = startFriend({
    count: 4, timer, timeout: 0.1, probeNear: 0.006,
    probe: timedProbes(timer, [1, 10, 40, 50], [8, 5, 1, 1]),
    open: code => new Response(null, { status: code === codes[1] ? 409 : 200 }),
  });
  await timer.advanceTo(15);
  assert.deepEqual(run.opens.map(o => [o.code, o.at]), [[codes[1], 15], [codes[0], 15]]);
  assert.equal((await run.result).status, 200);
});

for (const [reason, probeNear, time] of [
  ['one millisecond above the threshold', 0.006, 7],
  ['zero milliseconds with no threshold', undefined, 0],
]) {
  test(`a probe taking ${reason} waits for the other candidate`, async () => {
    const timer = clock();
    const run = startFriend({
      timer, timeout: 0.1, probeNear, probe: timedProbes(timer, [1, 20], [time, 1]),
    });
    await timer.advanceTo(20);
    assert.deepEqual(run.opens, []);
    await timer.advanceTo(21);
    assert.deepEqual(run.opens.map(o => [o.code, o.at]), [[time === 0 ? codes[0] : codes[1], 21]]);
    await run.result;
  });
}

test('a pending probe can reject after a near answer without an unhandled rejection', async () => {
  const timer = clock();
  let failed = false;
  const run = startFriend({
    timer, timeout: 0.1, probeNear: 0.006,
    async probe(code, round) {
      if (round === 2 && code === codes[0]) {
        await timer.delay(20);
        failed = true;
        throw new Error('late probe failure');
      }
      return new Response(null, { status: 204 });
    },
  });
  await timer.advanceTo(0);
  assert.deepEqual(run.opens.map(o => o.code), [codes[1]]);
  await run.result;
  assert.equal(failed, false);
  await timer.advanceTo(20);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(failed, true);
  assert.deepEqual(run.opens.map(o => o.code), [codes[1]]);
});

test('findSpot breaks second-probe ties in draw order without opening or reserving anything', async () => {
  const timer = clock();
  const run = startCandidates('spot', {
    count: 4, timer, probe: timedProbes(timer, [1, 5, 1, 1], [30, 2, 15, 2]),
  });
  await timer.advanceTo(31);
  assert.equal(await run.result, codes[1]);
  checkFourCandidates(run);
  assert.deepEqual(run.opens, []);
});

for (const [failure, options] of [
  ['all codes are taken', { probe: () => new Response(null, { status: 409 }) }],
  ['get throws', { get() { throw new Error('unavailable'); } }],
  ['fetch throws', { probe() { throw new Error('unavailable'); } }],
  ['fetch rejects', { probe: () => Promise.reject(new Error('unavailable')) }],
]) {
  test(`findSpot returns null without a fallback when ${failure}`, async () => {
    const run = startCandidates('spot', options);
    assert.equal(await run.result, null);
    assert.deepEqual(run.calls, codes.slice(0, 2).map(code => [code, undefined]));
    assert.deepEqual(run.opens, []);
  });
}

test('findSpot returns null if no candidate completes both probes by the deadline', async () => {
  const timer = clock();
  const run = startCandidates('spot', {
    timer, timeout: 0.025, probe: timedProbes(timer, [1, 30], [30, 1]),
  });
  await timer.advanceTo(25);
  assert.equal(await run.result, null);
  await timer.advanceTo(40);
  assert.deepEqual(run.probes.map(p => p.code), [codes[0], codes[1], codes[0]]);
  assert.deepEqual(run.opens, []);
});

test('findSpot skips the search entirely for one or fewer candidates', async () => {
  for (const count of [1, 0]) {
    const run = startCandidates('spot', { count });
    assert.equal(await run.result, null);
    assert.deepEqual(run.calls, []);
    assert.deepEqual(run.sleeps, []);
  }
});

test('findSpot returns null even when drawing codes throws', async () => {
  const { env, calls } = fakeRooms(() => answer(204));
  assert.equal(await findSpot(env, () => { throw new Error('draw failed'); }), null);
  assert.deepEqual(calls, []);
});

test('parallel probes pick the earliest draw on a tie and forward only its opening request', async () => {
  const timer = clock();
  const response = new Response('opened');
  const run = startFriend({
    count: 4, timer, probe: timedProbes(timer, [1, 5, 1, 1], [30, 2, 15, 2]), open: () => response,
  });
  await timer.advanceTo(0);
  assert.deepEqual(run.probes.map(p => p.code), codes.slice(0, 4));
  await timer.advanceTo(30);
  assert.deepEqual(run.opens, []);
  await timer.advanceTo(31);
  assert.equal(await run.result, response);
  checkFourCandidates(run);
  assert.deepEqual(run.opens.map(o => o.code), [codes[1]]);
  const opened = run.opens[0];
  assert.equal(opened.at, 31);
  assert.equal(opened.request.url, 'https://example.org/open/' + codes[1]);
  assert.equal(opened.request.method, run.request.method);
  assert.deepEqual([...opened.request.headers], [...run.request.headers]);
});

test('slow creation with a fast second probe wins over fast creation with a slow second probe', async () => {
  const timer = clock();
  const run = startFriend({ timer, probe: timedProbes(timer, [1, 40], [20, 1]) });
  await timer.advanceTo(41);
  await run.result;
  assert.deepEqual(run.opens.map(o => o.code), [codes[1]]);
});

test('a failed get excludes that candidate alone', async () => {
  const run = startFriend({
    get(code) { if (code === codes[0]) throw new Error('unavailable'); },
  });
  await run.result;
  assert.deepEqual(run.probes.map(p => p.code), [codes[1], codes[1]]);
  assert.deepEqual(run.opens.map(o => o.code), [codes[1]]);
});

for (const [failure, fail] of [
  ['409', () => new Response(null, { status: 409 })],
  ['another success status', () => new Response(null, { status: 200 })],
  ['a throw', () => { throw new Error('probe failed'); }],
  ['a rejection', () => Promise.reject(new Error('probe failed'))],
]) {
  for (const at of [1, 2]) {
    test(`${failure} on probe ${at} excludes that candidate`, async () => {
      const run = startFriend({
        probe(code, round) {
          if (code === codes[0] && round === at) return fail();
          return new Response(null, { status: 204 });
        },
      });
      await run.result;
      assert.equal(run.probes.filter(p => p.code === codes[0]).length, at);
      assert.deepEqual(run.opens.map(o => o.code), [codes[1]]);
    });
  }
}

test('the deadline selects from finished probes and ignores late successes and failures', async () => {
  const timer = clock();
  const run = startFriend({
    count: 5, timer, timeout: 0.025,
    async probe(code, round) {
      if (code === codes[0] && round === 1) {
        await timer.delay(30);
        throw new Error('late creation failure');
      }
      if (round === 2) {
        await timer.delay([1, 10, 35, 30, 5][codes.indexOf(code)]);
        if (code === codes[2]) throw new Error('late probe failure');
      }
      return new Response(null, { status: 204 });
    },
  });
  await timer.advanceTo(24);
  assert.deepEqual(run.sleeps, [25]);
  assert.deepEqual(run.opens, []);
  await timer.advanceTo(25);
  assert.deepEqual(run.opens.map(o => [o.code, o.at]), [[codes[4], 25]]);
  assert.equal((await run.result).status, 200);
  await timer.advanceTo(100);
  assert.deepEqual(run.opens.map(o => o.code), [codes[4]]);
});

for (const [failure, fail] of [
  ['collides', () => new Response(null, { status: 409 })],
  ['throws', () => { throw new Error('open failed'); }],
  ['rejects', () => Promise.reject(new Error('open failed'))],
]) {
  test(`when the fastest opening request ${failure}, the next fastest response is returned unchanged`, async () => {
    const timer = clock();
    const response = new Response(null, { status: 502 });
    const run = startFriend({
      count: 3, timer, probe: timedProbes(timer, [1, 1, 1], [9, 2, 5]),
      open: code => code === codes[1] ? fail() : response,
    });
    await timer.advanceTo(10);
    assert.equal(await run.result, response);
    assert.deepEqual(run.opens.map(o => o.code), [codes[1], codes[2]]);
  });
}

test('no usable probes starts fresh single draws with the original hint and its fallback', async () => {
  const response = new Response('opened');
  const run = startFriend({
    region: 'weur',
    get(code) { if (code === codes[2]) throw new Error('hint failed'); },
    probe: () => new Response(null, { status: 409 }),
    open: () => response,
  });
  assert.equal(await run.result, response);
  assert.deepEqual(run.calls, [[codes[0], hint], [codes[1], hint], [codes[2], hint], [codes[3], undefined]]);
  assert.deepEqual(run.probes.map(p => p.code), codes.slice(0, 2));
  assert.deepEqual(run.opens.map(o => o.code), [codes[3]]);
});

test('after every measured opening collides, five more collisions produce 503', async () => {
  const draws = [...codes, 'FFFFF', 'GGGGG'];
  const run = startFriend({ draws, open: () => new Response(null, { status: 409 }) });
  assert.equal((await run.result).status, 503);
  assert.deepEqual(run.calls, draws.map(code => [code, undefined]));
  assert.deepEqual(run.opens.map(o => o.code), draws);
  assert.equal(run.probes.length, 4);
});

test('duplicate draws share a single pair of probes and a single opening attempt', async () => {
  const run = startFriend({
    count: 3, draws: [codes[0], codes[0], codes[1], codes[2]],
    open: code => new Response(null, { status: code === codes[0] ? 409 : 200 }),
  });
  await run.result;
  assert.deepEqual(run.calls, [[codes[0], undefined], [codes[1], undefined]]);
  assert.deepEqual(run.probes.map(p => p.code).sort(), [codes[0], codes[0], codes[1], codes[1]]);
  assert.deepEqual(run.opens.map(o => o.code), [codes[0], codes[1]]);
});

test('one or fewer candidates bypasses probes and the deadline entirely', async () => {
  for (const count of [1, 0]) {
    const run = startFriend({ count });
    await run.result;
    assert.deepEqual(run.calls, [[codes[0], undefined]]);
    assert.deepEqual(run.probes, []);
    assert.deepEqual(run.sleeps, []);
    assert.deepEqual(run.opens.map(o => o.request.url), ['https://example.org/open/' + codes[0]]);
  }
});
