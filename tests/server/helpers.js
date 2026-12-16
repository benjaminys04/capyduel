import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { PROTOCOL_VERSION } from '../../src/net/protocol.js';
import { createRoom } from '../../server/room.js';
import { createLobby } from '../../server/lobby.js';

export const versions = { v: PROTOCOL_VERSION, cv: CONFIG.version };
export const ready = { t: 'ready' };
export const queue = { t: 'queue', ...versions };

export function host({ config = CONFIG, kind = 'friend', openRoom } = {}) {
  const sent = new Map();
  const closed = [];
  let clock = 0;
  const now = () => clock;
  const send = (id, msg) => sent.get(id).push(msg);
  const close = (id, code, reason) => closed.push({ id, code, reason });
  const game = openRoom
    ? createLobby({ config, send, close, openRoom })
    : createRoom({ config, kind, code: 'ABC23', send, close, random: () => 0.0042 });
  game.tick(now());

  function connect(id, region, ticket) {
    sent.set(id, []);
    game.connect(id, now(), region, ticket);
  }

  function message(id, msg) {
    return game.message(id, JSON.stringify(msg), now());
  }

  function join(id, classId = 'knight', name = 'Player ' + id) {
    if (!sent.has(id)) connect(id);
    message(id, { t: 'join', v: PROTOCOL_VERSION, cv: config.version, classId, name });
  }

  function start(a = 'knight', b = 'barbarian') {
    join(0, a);
    join(1, b);
    message(0, ready);
    message(1, ready);
    assert.ok(game.fighting);
  }

  function tickAt(time) {
    clock = time;
    game.tick(clock);
  }

  function advance(count = 1, beforeTick) {
    for (let i = 1; i <= count; i++) {
      beforeTick?.(i);
      tickAt(clock + 1000 / config.tickRate);
    }
  }

  return {
    game, connect, message, join, start, advance, tickAt, closed, now,
    raw: (id, text) => game.message(id, text, now()),
    disconnect: id => game.disconnect(id, now()),
    all: (id, type) => type ? sent.get(id).filter(m => m.t === type) : sent.get(id),
    last: (id, type) => sent.get(id).findLast(m => !type || m.t === type),
    events: (id = 0) => sent.get(id).flatMap(m => m.ev ?? []),
    ping: id => message(id, { t: 'ping', c: now() }),
    input: (id, s, ...f) => message(id, { t: 'in', s, f }),
  };
}

// Each player walks toward the other from their spawn, facing inward.
export function walkAndSwing(h, id, attack = () => true) {
  const direction = id === 0 ? 1 : -1;
  const aim = id === 0 ? 0 : Math.PI;
  return tick => h.input(id, tick, [direction, 0, aim, attack(tick) ? 1 : 0, 0]);
}
