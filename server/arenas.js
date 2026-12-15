import { CONFIG } from '../src/config.js';
import { makeCode } from '../src/net/protocol.js';

// Only the first `get` of an object places it: a region asks for the arena to be created there (SPEC 9.8).
// Without one the arena is created next to its caller.
export function roomStub(env, code, region) {
  return env.ROOM.get(env.ROOM.idFromName(code), region ? { locationHint: region } : undefined);
}

export async function freshRoom(env, request, region, drawCode = makeCode) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = drawCode();
    let response;
    try {
      const stub = roomStub(env, code, region);
      response = request
        ? await stub.fetch(new Request(new URL('/open/' + code, request.url), request))
        : await stub.fetch('https://' + CONFIG.net.host + '/reserve/' + code, { method: 'POST' });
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
