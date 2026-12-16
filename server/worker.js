import { DurableObject } from 'cloudflare:workers';
import { CONFIG } from '../src/config.js';
import { CLOSE, PATHS, normalizeCode } from '../src/net/protocol.js';
import { findSpot, freshRoom, roomStub } from './arenas.js';
import { createRoom } from './room.js';
import { createLobby } from './lobby.js';
import { regionOf } from './region.js';
import { createTicker } from './ticker.js';
import { createSite } from './site.js';
import hashes from '../dist/site.json';

function noRoom() {
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  server.send(JSON.stringify({ t: 'error', code: 'noRoom', message: 'This arena has closed.' }));
  server.close(CLOSE.error, 'noRoom');
  return new Response(null, { status: 101, webSocket: client });
}

export default createSite(hashes, (request, env, pathname, ctx) => {
  if (pathname === PATHS.queue) {
    // The lobby learns the player's region and, a moment later, a spot for an arena near the player (SPEC 9.8):
    // nothing finer. The address is rebuilt, so a page cannot name a region, a ticket or a spot.
    const url = new URL(PATHS.queue, request.url);
    const region = regionOf(request.cf);
    if (region) url.searchParams.set('region', region);
    const ticket = crypto.randomUUID();
    url.searchParams.set('ticket', ticket);
    const lobby = env.LOBBY.get(env.LOBBY.idFromName('lobby'));
    // The search runs beside the connection, so that joining the queue does not wait for it.
    ctx.waitUntil(findSpot(env).then(spot => spot
      && lobby.fetch('https://' + CONFIG.net.host + '/spot/' + ticket + '/' + spot, { method: 'POST' })).catch(() => {}));
    return lobby.fetch(new Request(url, request));
  }
  if (pathname === PATHS.newRoom) return freshRoom(env, request);
  let code;
  try {
    code = normalizeCode(decodeURIComponent(pathname.slice(PATHS.room.length)));
  } catch {
    return noRoom();
  }
  if (!code) return noRoom();
  return roomStub(env, code).fetch(new Request(new URL('/join/' + code, request.url), request));
});

// The socket map also guards against late close/error events after a server close.
class SocketHost extends DurableObject {
  sockets = new Map();
  nextId = 0;
  ticker = createTicker();

  send = (id, object) => {
    const socket = this.sockets.get(id);
    if (!socket) return;
    try {
      socket.send(JSON.stringify(object));
    } catch {
      // Complete the current broadcast before handling the departure.
      queueMicrotask(() => this.disconnected(id));
    }
  };

  close = (id, code, reason) => {
    const socket = this.sockets.get(id);
    this.sockets.delete(id);
    try {
      socket?.close(code, reason);
    } catch {
      // The peer may already have closed its socket.
    }
  };

  disconnected(id) {
    if (!this.sockets.delete(id)) return;
    this.game.disconnect(id, Date.now());
    this.schedule();
  }

  // A lobby's message or tick can start reservations: keep the object alive until they are dealt with.
  settle(pending) {
    if (pending) this.ctx.waitUntil(pending.finally(() => this.schedule()));
    this.schedule();
  }

  // details: what the game's connect takes after the id and the time (the lobby: region and ticket).
  accept(...details) {
    const [client, server] = Object.values(new WebSocketPair());
    const id = ++this.nextId;
    server.accept();
    this.sockets.set(id, server);
    server.addEventListener('message', event => {
      if (this.sockets.has(id)) this.settle(this.game.message(id, event.data, Date.now()));
    });
    server.addEventListener('close', () => this.disconnected(id));
    server.addEventListener('error', () => this.disconnected(id));
    this.game.connect(id, Date.now(), ...details);
    this.schedule();
    return new Response(null, { status: 101, webSocket: client });
  }

  // The ticker aims every call at the 1/60 s grid, so a fight gets one simulation step per call (SPEC 9.3).
  schedule() {
    if (this.game?.closed) this.game = null;
    this.ticker.run(this.interval(), () => this.settle(this.game.tick(Date.now())));
  }
}

export class Room extends SocketHost {
  interval() {
    if (!this.game) return null;
    return this.game.fighting ? 1000 / CONFIG.tickRate : 250;
  }

  fetch(request) {
    const [, action, code] = new URL(request.url).pathname.split('/');
    if (action === 'join') return this.game ? this.accept() : noRoom();
    if (this.game) return new Response(null, { status: 409 });
    // Asked by the Worker while it looks for the nearest of several objects (SPEC 9.8). Creates no arena.
    if (action === 'probe') return new Response(null, { status: 204 });
    const reserve = action === 'reserve' && request.method === 'POST';
    if (!reserve && action !== 'open') return new Response(null, { status: 404 });
    this.game = createRoom({ code, kind: reserve ? 'quick' : 'friend', send: this.send, close: this.close });
    if (!reserve) return this.accept();
    this.game.tick(Date.now()); // Start the reservation clock before the first interval.
    this.schedule();
    return new Response(null, { status: 201 });
  }
}

export class Lobby extends SocketHost {
  interval() {
    return this.sockets.size ? 250 : null;
  }

  fetch(request) {
    const url = new URL(request.url);
    const [, action, ticket, code] = url.pathname.split('/');
    // The Worker's word on where an arena for the player with this ticket would run best (SPEC 9.8).
    // A pair may have been waiting for it.
    if (action === 'spot') {
      if (request.method === 'POST' && this.game) this.settle(this.game.spot(ticket, code));
      return new Response(null, { status: 204 });
    }
    this.game ??= createLobby({
      send: this.send, close: this.close,
      openRoom: (region, spot) => freshRoom(this.env, null, region, undefined, { spot }),
    });
    return this.accept(url.searchParams.get('region'), url.searchParams.get('ticket'));
  }
}
