import { CONFIG } from '../src/config.js';
import { makeCode } from '../src/net/protocol.js';

// Only the first `get` of an object places it: a region asks for the arena to be created there (SPEC 9.8).
// Without one the arena is created next to its caller.
export function roomStub(env, code, region) {
  return env.ROOM.get(env.ROOM.idFromName(code), region ? { locationHint: region } : undefined);
}

function openRoom(stub, code, request) {
  return stub.fetch(new Request(new URL('/open/' + code, request.url), request));
}

function reserveRoom(stub, code, net) {
  return stub.fetch('https://' + net.host + '/reserve/' + code, { method: 'POST' });
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function nearestRooms(env, region, drawCode, net, now = Date.now, sleep = delay) {
  const codes = new Set();
  for (let i = 0; i < net.arenaCandidates; i++) codes.add(drawCode());
  const candidates = Array.from(codes, code => ({ code }));
  const cutoff = Promise.withResolvers();
  let finished = false;
  function finish() {
    finished = true;
    cutoff.resolve();
  }
  sleep(net.probeTimeout * 1000).then(finish, cutoff.reject);

  async function probe(candidate) {
    const stub = roomStub(env, candidate.code, region);
    const url = 'https://' + net.host + '/probe/' + candidate.code;
    // The first request creates the object. Only the second measures the route.
    if ((await stub.fetch(url)).status !== 204 || finished) return;
    const start = now();
    if ((await stub.fetch(url)).status !== 204 || finished) return;
    candidate.time = now() - start;
    candidate.stub = stub;
    if (net.probeNear !== undefined && candidate.time <= net.probeNear * 1000) finish();
  }

  // Observe late failures even after a near answer or timeout. Stable sort breaks ties in draw order.
  await Promise.race([Promise.allSettled(candidates.map(probe)), cutoff.promise]);
  return candidates.filter(candidate => candidate.stub).sort((a, b) => a.time - b.time);
}

export async function findSpot(env, drawCode = makeCode, options = {}) {
  try {
    const { now, sleep, config = CONFIG } = options;
    if (config.net.arenaCandidates <= 1) return null;
    const [nearest] = await nearestRooms(env, null, drawCode, config.net, now, sleep);
    return nearest?.code ?? null;
  } catch {
    return null;
  }
}

export async function freshRoom(env, request, region, drawCode = makeCode, {
  now, sleep, config = CONFIG, spot,
} = {}) {
  if (!request && spot) {
    try {
      const stub = roomStub(env, spot, region);
      const response = await reserveRoom(stub, spot, config.net);
      if (response.ok) return spot;
    } catch {
      // A spot can fail independently of the hint. Keep the region for the first fresh code.
    }
  }

  if (request && config.net.arenaCandidates > 1) {
    const candidates = await nearestRooms(env, region, drawCode, config.net, now, sleep);
    for (const { stub, code } of candidates) {
      try {
        const response = await openRoom(stub, code, request);
        if (response.status !== 409) return response;
      } catch {
        // A failed object, like a newly taken code, leaves the next choice available.
        continue;
      }
    }
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = drawCode();
    let response;
    try {
      const stub = roomStub(env, code, region);
      response = request
        ? await openRoom(stub, code, request)
        : await reserveRoom(stub, code, config.net);
    } catch (error) {
      if (!region) throw error;
      region = null;
      continue;
    }
    if (response.status === 409) continue;
    if (request) return response;
    return response.ok ? code : null;
  }
  return request ? new Response('No arena available', { status: 503 }) : null;
}
