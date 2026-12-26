import { CONFIG } from '../src/config.js';
import { CLOSE, normalizeCode } from '../src/net/protocol.js';
import { arenaRegion, isRegion, regionDistance } from './region.js';
import { createReceiver, timedOut } from './room.js';

export function createLobby({ config = CONFIG, send, close, openRoom }) {
  const connections = new Map();
  const waiting = new Set();
  let queueOrder = 0;
  // A reservation may finish after several more messages or ticks.
  let clock = 0;

  function connect(id, now, region, ticket) {
    clock = now;
    connections.set(id, {
      id, receive: createReceiver(config, 'lobby', now), connectedAt: now,
      region: isRegion(region, config) ? region : null,
      ticket: typeof ticket === 'string' && ticket.length >= 1 && ticket.length <= 64 ? ticket : null,
      spot: null,
    });
  }

  function spot(ticket, code) {
    if (typeof ticket !== 'string') return;
    for (const connection of connections.values()) {
      if (connection.ticket !== ticket) continue;
      if (connection.spot !== null) return;
      const normalized = normalizeCode(code, config);
      if (normalized === null) return;
      connection.spot = normalized;
      return match();
    }
  }

  function disconnect(id, now = clock) {
    clock = now;
    waiting.delete(connections.get(id));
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

  function opponent(player, line) {
    const anyRegion = timedOut(clock, player.queuedAt, config.net.regionWait * 1000);
    let nearest = null;
    let best = Infinity;
    for (const other of line) {
      if (other === player || !waiting.has(other)) continue;
      if (other.region === player.region) return other;
      if (!anyRegion) continue;
      const distance = player.region === null || other.region === null
        ? Infinity : regionDistance(player.region, other.region, config);
      if (!nearest || distance < best) {
        nearest = other;
        best = distance;
      }
    }
    return nearest;
  }

  async function reserve(first, second) {
    let code;
    try {
      const region = arenaRegion(first.region, second.region, config);
      const spot = first.region === second.region ? first.spot ?? second.spot : null;
      code = await openRoom(region, spot);
    } catch {
      code = null;
    }
    const present = [first, second].filter(player => connections.get(player.id) === player);
    if (code && present.length === 1) {
      const [survivor] = present;
      // The other player left while the arena was being opened. A survivor whose wait ran out meanwhile is told so
      // at once: a new pairing this late could reach a page that has already stopped waiting (SPEC 9.5).
      if (timedOut(clock, survivor.queuedAt, survivor.wait * 1000)) return reject(survivor.id, 'noMatch');
      waiting.add(survivor);
      return match();
    }
    for (const { id } of present) {
      if (!code) {
        reject(id, 'noMatch');
        continue;
      }
      disconnect(id);
      send(id, { t: 'matched', code });
      close(id, CLOSE.done, 'matched');
    }
  }

  function queuePosition(a, b) {
    return a.queuedAt - b.queuedAt || a.order - b.order;
  }

  function waitForSpot(first, second) {
    if (first.region !== second.region || first.spot || second.spot) return false;
    const earlier = first.connectedAt <= second.connectedAt ? first : second;
    const wait = config.net.spotWait;
    return earlier.ticket !== null && wait > 0 && !timedOut(clock, earlier.connectedAt, wait * 1000);
  }

  function match() {
    if (waiting.size < 2) return;
    // Restored players keep their queue order even if several queued in the same millisecond.
    const line = [...waiting].sort(queuePosition);
    const pending = [];
    for (const player of line) {
      if (!waiting.has(player)) continue;
      const other = opponent(player, line);
      if (!other) continue;
      // A player skipped for a spot can still be a later player's opponent.
      const [first, second] = queuePosition(player, other) < 0 ? [player, other] : [other, player];
      if (waitForSpot(first, second)) continue;
      waiting.delete(first);
      waiting.delete(second);
      pending.push(reserve(first, second));
    }
    if (pending.length) return Promise.all(pending);
  }

  function message(id, text, now) {
    clock = now;
    const connection = connections.get(id);
    if (!connection) return;
    const { msg, error } = connection.receive(text, now);
    if (error) return reject(id, error);
    if (connection.queuedAt !== undefined) {
      if (msg.t !== 'ping') return reject(id, 'badMessage');
      send(id, { t: 'pong', c: msg.c });
      return;
    }
    if (msg.t !== 'queue') return reject(id, 'badMessage');
    // A player may ask for a shorter wait than the queue's own (the page then fights the computer, SPEC 8.4).
    connection.wait = Math.min(config.net.queueTimeout, msg.wait ?? Infinity);
    connection.queuedAt = now;
    connection.order = queueOrder++;
    waiting.add(connection);
    send(id, { t: 'queued' });
    return match();
  }

  function tick(now) {
    clock = now;
    for (const [id, connection] of connections) {
      if (connection.queuedAt === undefined) {
        if (timedOut(now, connection.connectedAt, config.net.idleTimeout * 1000)) reject(id, 'badMessage');
      } else if (waiting.has(connection) && timedOut(now, connection.queuedAt, connection.wait * 1000)) {
        // Only a player who is still waiting: one whose arena is being opened gets its match.
        reject(id, 'noMatch');
      }
    }
    return match();
  }

  return { connect, spot, message, disconnect, tick };
}
