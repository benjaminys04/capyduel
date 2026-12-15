import { DurableObject } from 'cloudflare:workers';
import { CONFIG } from '../src/config.js';
import { CLOSE, PATHS, makeCode, normalizeCode } from '../src/net/protocol.js';
import { createRoom } from './room.js';
import { createLobby } from './lobby.js';
import { createSite } from './site.js';
import hashes from '../dist/site.json';

function noRoom() {
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  server.send(JSON.stringify({ t: 'error', code: 'noRoom', message: 'This arena has closed.' }));
  server.close(CLOSE.error, 'noRoom');
  return new Response(null, { status: 101, webSocket: client });
}

function roomStub(env, code) {
  return env.ROOM.get(env.ROOM.idFromName(code));
}

async function freshRoom(env, request) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = makeCode();
    const stub = roomStub(env, code);
    const response = request
      ? await stub.fetch(new Request(new URL('/open/' + code, request.url), request))
      : await stub.fetch('https://' + CONFIG.net.host + '/reserve/' + code, { method: 'POST' });
    if (response.status === 409) continue;
    if (request) return response;
    return response.ok ? code : null;
  }
  return request ? new Response('No arena available', { status: 503 }) : null;
}

export default createSite(hashes, (request, env, pathname) => {
  if (pathname === PATHS.queue) return env.LOBBY.get(env.LOBBY.idFromName('lobby')).fetch(request);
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
  period = null;
  timer = null;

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

  accept() {
    const [client, server] = Object.values(new WebSocketPair());
    const id = ++this.nextId;
    server.accept();
    this.sockets.set(id, server);
    server.addEventListener('message', event => {
      if (!this.sockets.has(id)) return;
      const pending = this.game.message(id, event.data, Date.now());
      if (pending) this.ctx.waitUntil(pending.finally(() => this.schedule()));
      this.schedule();
    });
    server.addEventListener('close', () => this.disconnected(id));
    server.addEventListener('error', () => this.disconnected(id));
    this.game.connect(id, Date.now());
    this.schedule();
    return new Response(null, { status: 101, webSocket: client });
  }

  schedule() {
    if (this.game?.closed) this.game = null;
    const period = this.interval();
    if (this.period === period) return;
    if (this.timer !== null) clearInterval(this.timer);
    this.period = period;
    this.timer = period === null ? null : setInterval(() => {
      this.game.tick(Date.now());
      this.schedule();
    }, period);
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

  fetch() {
    this.game ??= createLobby({ send: this.send, close: this.close, openRoom: () => freshRoom(this.env) });
    return this.accept();
  }
}
