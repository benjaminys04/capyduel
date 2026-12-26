import { CONFIG } from '../src/config.js';
import { createDuel, step, ticks, timeResult } from '../src/core/sim.js';
import {
  CLOSE, PROTOCOL_VERSION, cleanName, guestName, packFrame, unpackFrame,
} from '../src/net/protocol.js';

const encoder = new TextEncoder();
const reservationMs = 15_000; // SPEC 9.2, before a quick arena has its first connection
const maxElapsedMs = 250; // SPEC 9.3

// A test clock adding 1000 / tickRate repeatedly can fall just short of a deadline.
export function timedOut(now, since, timeoutMs) {
  return now - since >= timeoutMs - 1e-6;
}

function validInputs({ s, f }) {
  return Number.isSafeInteger(s) && s >= 1 && Array.isArray(f) && f.length >= 1 && f.length <= 4 &&
    Number.isSafeInteger(s + (f.length - 1)) &&
    f.every(frame => Array.isArray(frame) && frame.length === 5 && frame.every(Number.isFinite));
}

function validate(msg, config, channel) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return 'badMessage';
  const { t, v, cv, classId } = msg;
  if (t === 'ping') return Number.isFinite(msg.c) ? null : 'badMessage';
  if (channel === 'lobby') {
    if (t !== 'queue') return 'badMessage';
    // How long this player waits for a live opponent, in seconds (SPEC 9.4). Left out, the queue's own limit holds.
    if (msg.wait !== undefined && !(Number.isFinite(msg.wait) && msg.wait >= 0)) return 'badMessage';
  } else {
    if (t === 'ready' || t === 'leave') return null;
    if (t === 'in') return validInputs(msg) ? null : 'badMessage';
    if (t !== 'join' && t !== 'class') return 'badMessage';
    if (typeof classId !== 'string' || !Object.hasOwn(config.classes, classId)) return 'badMessage';
    if (t === 'class') return null;
    if (typeof msg.name !== 'string') return 'badMessage';
  }
  if (!Number.isFinite(v) || !Number.isFinite(cv)) return 'badMessage';
  return v === PROTOCOL_VERSION && cv === config.version ? null : 'badVersion';
}

// The lobby and arena share the same per-socket wire checks and token bucket.
export function createReceiver(config, channel, connectedAt) {
  const { maxMessageBytes, rateBurst, rateLimit } = config.net;
  let tokens = rateBurst;
  let last = connectedAt;
  return function receive(text, now) {
    if (typeof text !== 'string' || text.length > maxMessageBytes ||
        encoder.encode(text).length > maxMessageBytes) return { error: 'badMessage' };
    tokens = Math.min(rateBurst, tokens + Math.max(0, now - last) * rateLimit / 1000);
    last = now;
    if (tokens < 1 - 1e-9) return { error: 'rateLimited' };
    tokens--;
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      return { error: 'badMessage' };
    }
    const error = validate(msg, config, channel);
    return error ? { error } : { msg };
  };
}

function createInputQueue(net) {
  const frames = [];
  let highest = 0;
  let ack = 0;
  let attackPending = false;
  let rollPending = false;
  let previous = null;
  let repeats = 0;

  function trim(limit) {
    while (frames.length > limit) {
      const { number, frame } = frames.shift();
      ack = number;
      if (frame.attack) attackPending = true;
      if (frame.roll) rollPending = true;
    }
  }

  function push({ s, f }) {
    f.forEach((packed, index) => {
      const number = s + index;
      if (number <= highest) return;
      highest = number;
      frames.push({ number, frame: unpackFrame(packed) });
      trim(net.inputQueueMax);
    });
  }

  function queuedPress(head, key) {
    if (head[key] || previous?.[key]) return;
    const index = frames.findIndex(item => item.frame[key]);
    if (index !== -1) return { index, aim: frames[index].frame.aim };
  }

  function bringForward(head, key, { index, aim }) {
    head[key] = true;
    head.aim = aim;
    for (let i = 0; i < index; i++) {
      frames[i].frame[key] = true;
      frames[i].frame.aim = aim;
    }
  }

  function consume() {
    if (!frames.length) {
      if (repeats >= net.repeatMax) previous = null;
      if (!previous) return null;
      repeats++;
      return previous;
    }
    const { number, frame } = frames.shift();
    ack = number;
    if (attackPending) frame.attack = true;
    if (rollPending) frame.roll = true;
    attackPending = rollPending = false;
    if (net.pressAhead && frames.length) {
      // Read both aims before a later attack can overwrite the roll's aim. Roll wins on the overlap.
      const attack = queuedPress(frame, 'attack');
      const roll = queuedPress(frame, 'roll');
      if (attack) bringForward(frame, 'attack', attack);
      if (roll) bringForward(frame, 'roll', roll);
    }
    previous = frame;
    repeats = 0;
    // Trimming after consumption carries a discarded tap into the *next* tick.
    trim(net.inputQueueTarget);
    return frame;
  }

  return { push, consume, get ack() { return ack; }, get size() { return frames.length; } };
}

export function createRoom({ code, kind, config = CONFIG, send, close, random = Math.random }) {
  const { net, duel, tickRate } = config;
  const connections = new Map();
  const seats = [null, null];
  let round = 0;
  let fight = null;
  let closed = false;
  let idleSince = null;

  function sendRoom(id, connection) {
    send(id, {
      t: 'room', code, kind, phase: fight ? 'fight' : 'open', round, you: connection.seat,
      seats: seats.map(seat => seat && {
        name: seat.name, classId: seat.classId, ready: seat.ready, wins: seat.wins,
      }),
    });
  }

  function broadcast() {
    for (const [id, connection] of connections) sendRoom(id, connection);
  }

  function reject(id, reason) {
    const message = {
      full: 'This arena is full.', noRoom: 'This arena has closed.', idle: 'Connection timed out.',
      badVersion: 'Please reload the page.', badMessage: 'Invalid message.', rateLimited: 'Too many messages.',
    }[reason];
    send(id, { t: 'error', code: reason, message });
    close(id, CLOSE.error, reason);
  }

  function connect(id, now) {
    if (closed) return reject(id, 'noRoom');
    if (connections.size >= 4) return reject(id, 'full');
    if (!connections.size) idleSince = now;
    const connection = { seat: null, lastSeen: now, receive: createReceiver(config, 'room', now) };
    connections.set(id, connection);
    sendRoom(id, connection);
  }

  function resetPairing() {
    for (const seat of seats) {
      if (!seat) continue;
      seat.ready = false;
      seat.wins = 0;
    }
    broadcast();
  }

  function join(id, connection, msg, now) {
    const index = seats.indexOf(null);
    if (index === -1) return disconnect(id, now, 'full');
    const name = cleanName(msg.name, config) || guestName(random);
    seats[index] = { id, name, classId: msg.classId };
    connection.seat = index;
    resetPairing();
  }

  function leave(connection, now) {
    const index = connection.seat;
    if (index === null) return;
    if (fight) {
      fight.state.result = { winnerId: 1 - index, reason: 'forfeit' };
      finish(now);
    }
    seats[index] = null;
    connection.seat = null;
    resetPairing();
  }

  function disconnect(id, now, reason) {
    const connection = connections.get(id);
    if (!connection) return;
    connections.delete(id);
    leave(connection, now);
    if (!connections.size) closed = true;
    if (reason) reject(id, reason);
  }

  function message(id, text, now) {
    const connection = connections.get(id);
    if (!connection) return;
    const { msg, error } = connection.receive(text, now);
    if (error) return disconnect(id, now, error);
    connection.lastSeen = now;
    if (msg.t === 'ping') return send(id, { t: 'pong', c: msg.c });
    const index = connection.seat;
    if (index === null) {
      if (msg.t === 'join') join(id, connection, msg, now);
      return;
    }
    if (msg.t === 'leave') return leave(connection, now);
    if (fight) {
      if (msg.t === 'in') fight.queues[index].push(msg);
      return;
    }
    const seat = seats[index];
    if (msg.t === 'class' && seat.classId !== msg.classId) {
      seat.classId = msg.classId;
      broadcast();
    }
    if (msg.t === 'ready' && !seat.ready) {
      seat.ready = true;
      broadcast();
      if (seats.every(player => player?.ready)) start(now);
    }
  }

  function start(now) {
    const players = seats.map(({ name, classId }) => ({ name, classId }));
    const state = createDuel({ fighters: players, countdown: duel.countdown }, config);
    fight = {
      state, queues: seats.map(() => createInputQueue(net)), inputs: [null, null], events: [],
      startedAt: now, lastTick: now, accumulated: 0, limit: state.countdownLeft + ticks(duel.timeLimit, config),
    };
    round++;
    for (const seat of seats) seat.ready = false;
    broadcast();
    seats.forEach(({ id }, you) => send(id, { t: 'start', round, you, players }));
    snapshot();
  }

  function snapshot() {
    const { state, queues, inputs, events, limit } = fight;
    const snap = {
      t: 'snap', k: state.tick, cd: state.countdownLeft, tl: limit - state.tick - state.countdownLeft,
      f: structuredClone(state.fighters), in: inputs.map(frame => frame && packFrame(frame)), ev: events,
    };
    seats.forEach(({ id }, index) => {
      const queue = queues[index];
      if (connections.has(id)) send(id, { ...snap, ack: queue.ack, q: queue.size });
    });
    fight.events = [];
  }

  function finish(now) {
    const { winnerId, reason } = fight.state.result;
    if (winnerId !== null) seats[winnerId].wins++;
    snapshot();
    const wins = seats.map(seat => seat.wins);
    for (const { id } of seats) {
      if (connections.has(id)) send(id, { t: 'end', winner: winnerId, reason, wins });
    }
    fight = null;
    idleSince = now;
    broadcast();
  }

  function advance(now) {
    const { state, queues, limit } = fight;
    fight.inputs = queues.map(queue => queue.consume());
    fight.events.push(...step(state, fight.inputs, config));
    if (!state.result && state.tick >= limit) state.result = timeResult(state.fighters);
    if (state.result) finish(now);
    else if (state.tick % (tickRate / net.snapshotRate) === 0) snapshot();
  }

  function expire(now) {
    if (!connections.size && kind === 'quick') {
      idleSince ??= now;
      if (timedOut(now, idleSince, reservationMs)) closed = true;
      return;
    }
    const idle = !fight && timedOut(now, idleSince, net.roomIdleTimeout * 1000);
    const expired = [];
    for (const [id, { seat, lastSeen }] of connections) {
      const playing = fight && seat !== null;
      const since = playing ? Math.max(lastSeen, fight.startedAt) : lastSeen;
      const timeout = playing ? net.timeout : net.idleTimeout;
      if (idle || timedOut(now, since, timeout * 1000)) expired.push(id);
    }
    // Neither player won if both timed out in the same clock check.
    if (fight && seats.every(seat => expired.includes(seat.id))) {
      fight = null;
      idleSince = now;
    }
    for (const id of expired) disconnect(id, now, 'idle');
  }

  function tick(now) {
    if (closed) return;
    expire(now);
    if (!fight) return;
    const elapsed = Math.max(0, Math.min(now - fight.lastTick, maxElapsedMs));
    fight.lastTick = now;
    fight.accumulated += elapsed * tickRate / 1000;
    // Allow for rounding when the caller advances by fractional milliseconds.
    while (fight && fight.accumulated >= 1 - 1e-7) {
      fight.accumulated--;
      advance(now);
    }
  }

  return {
    connect, message, disconnect, tick,
    get closed() { return closed; },
    get fighting() { return fight !== null; },
    get size() { return connections.size; },
  };
}
