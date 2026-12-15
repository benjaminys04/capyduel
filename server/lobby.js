import { CONFIG } from '../src/config.js';
import { CLOSE } from '../src/net/protocol.js';
import { createReceiver, timedOut } from './room.js';

export function createLobby({ config = CONFIG, send, close, openRoom }) {
  const connections = new Map();
  const waiting = new Set();
  let reserving = false;

  function connect(id, now) {
    connections.set(id, { receive: createReceiver(config, 'lobby', now), connectedAt: now });
  }

  function disconnect(id, now) {
    waiting.delete(id);
    connections.delete(id);
  }

  function reject(id, code) {
    disconnect(id);
    const message = {
      badMessage: 'Invalid message.', badVersion: 'Please reload the page.',
      rateLimited: 'Too many messages.', noMatch: 'Nobody else is looking for a match right now.',
    }[code];
    send(id, { t: 'error', code, message });
    close(id, CLOSE.error, code);
  }

  async function match() {
    if (reserving) return;
    reserving = true;
    try {
      while (waiting.size >= 2) {
        let code;
        try {
          code = await openRoom();
        } catch {
          code = null;
        }
        // During the reservation a socket can close or time out. Take the
        // oldest two still waiting, leaving a lone survivor in first place.
        if (waiting.size < 2) break;
        const [first, second] = waiting;
        for (const id of [first, second]) {
          if (!code) {
            reject(id, 'noMatch');
            continue;
          }
          disconnect(id);
          send(id, { t: 'matched', code });
          close(id, CLOSE.done, 'matched');
        }
      }
    } finally {
      reserving = false;
    }
  }

  function message(id, text, now) {
    const connection = connections.get(id);
    if (!connection) return;
    const { msg, error } = connection.receive(text, now);
    if (error) return reject(id, error);
    if (msg.t === 'ping' && waiting.has(id)) return send(id, { t: 'pong', c: msg.c });
    if (msg.t !== 'queue' || waiting.has(id)) return reject(id, 'badMessage');
    connection.queuedAt = now;
    waiting.add(id);
    send(id, { t: 'queued' });
    return match();
  }

  function tick(now) {
    for (const [id, connection] of connections) {
      if (waiting.has(id)) {
        if (timedOut(now, connection.queuedAt, config.net.queueTimeout * 1000)) reject(id, 'noMatch');
      } else if (timedOut(now, connection.connectedAt, config.net.idleTimeout * 1000)) {
        reject(id, 'badMessage'); // No initial queue message.
      }
    }
  }

  return { connect, message, disconnect, tick };
}
