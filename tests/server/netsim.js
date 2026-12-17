// A simulated network for test N11 (SPEC.md 10.4): two client predictors play a whole fight against the real arena
// module, with delay and jitter on every message. No browser, no sockets, no clock: time is a number advanced here.
import { CONFIG } from '../../src/config.js';
import { PROTOCOL_VERSION } from '../../src/net/protocol.js';
import { createPredictor } from '../../src/net/predictor.js';
import { createRoom } from '../../server/room.js';

function generator(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

// What a player's hands do: close in, keep the mouse on the opponent, hold attack in range. Seat 1 also
// side-steps in a pattern, so the two bodies keep bumping and the opponent is not standing still.
function hands(state, you, tick, config) {
  const me = state.fighters[you];
  const foe = state.fighters[1 - you];
  const dx = foe.x - me.x;
  const dy = foe.y - me.y;
  const dist = Math.hypot(dx, dy);
  const reach = config.kits[me.classId].swing.reach;
  const close = dist <= reach - 14;
  let moveX = close ? 0 : Math.abs(dx) > 6 ? Math.sign(dx) : 0;
  let moveY = close ? 0 : Math.abs(dy) > 6 ? Math.sign(dy) : 0;
  if (you === 1 && close) moveY = Math.floor(tick / 40) % 2 ? 1 : -1;
  const roll = state.countdownLeft === 0 && me.roll.count === 0;
  return { moveX, moveY, roll, aim: Math.atan2(dy, dx), attack: state.countdownLeft === 0 && dist <= reach + config.fighter.radius - 10 };
}

// A link that delivers in order after `delay` + up to `jitter` ms.
function link(random, delay, jitter) {
  const queue = [];
  let lastDue = 0;
  return {
    get next() { return queue[0]?.due ?? Infinity; },
    send(now, item) {
      lastDue = Math.max(lastDue, now + delay + random() * jitter);
      queue.push({ due: lastDue, item });
      return lastDue - now;
    },
    take(now) {
      const out = [];
      while (queue.length && queue[0].due <= now + 1e-9) out.push(queue.shift().item);
      return out;
    },
  };
}

export function play({ delay, jitter, classes, seed, config = CONFIG, trace, onInput, onSnapshot, displayJitter = 0 }) {
  const tick = 1000 / config.tickRate;
  const random = generator(seed);
  const up = [link(random, delay, jitter), link(random, delay, jitter)];
  const down = [link(random, delay, jitter), link(random, delay, jitter)];
  let now = 0;
  const room = createRoom({
    code: 'TEST2', kind: 'friend', random, config,
    send(id, msg) {
      if (msg.t === 'snap') onSnapshot?.(clients[id], msg, now);
      down[id].send(now, structuredClone(msg));
    },
    close: () => {},
  });
  const clients = [0, 1].map(id => ({
    id, seat: null, players: null, predictor: null, started: false, ended: null, batch: null,
    lastAttack: false, lastRoll: false, nextTick: id * 7.3, ticks: 0,
    confirmed: null, events: [], fightAt: null, errors: [], strict: [], noUnseenHit: [], first: new Map(), violations: [],
  }));
  const say = (id, msg) => up[id].send(now, JSON.stringify(msg));

  // Latency runs use a noisy display clock independent of packet timing. Start a quarter tick
  // into the fixed-step accumulator, as in the page loop. N11 keeps its original fixed phases.
  const display = generator(seed + 1);
  if (displayJitter) {
    for (const c of clients) {
      c.nextDisplay = display() * tick;
      c.nextTick = c.nextDisplay + 0.75 * tick;
    }
  }

  room.connect(0, now);
  room.connect(1, now);
  for (const id of [0, 1]) say(id, { t: 'join', v: PROTOCOL_VERSION, cv: config.version, name: `P${id}`, classId: classes[id] });

  function clientTick(c, flush = false) {
    const p = c.predictor;
    if (!p || !c.confirmed) return;
    if (c.ended) {
      p.tick(null);
      return;
    }
    const frame = hands(p.state, c.seat, c.ticks++, config);
    if (trace) trace(c, frame, now);
    const sent = p.tick(frame);
    if (!c.first.has(p.state.tick)) {
      const { x, y } = p.state.fighters[c.seat];
      c.first.set(p.state.tick, { x, y, base: c.confirmed.k });
    }
    c.batch ??= { t: 'in', s: sent.s, f: [] };
    c.batch.f.push(sent.packed);
    if (flush || c.batch.f.length >= config.net.inputBatch || frame.roll !== c.lastRoll || frame.attack !== c.lastAttack) {
      const wire = say(c.id, c.batch);
      onInput?.(c.id, c.batch, wire);
      c.batch = null;
    }
    c.lastAttack = frame.attack;
    c.lastRoll = frame.roll;
    // Never predicted: health, armor, defeat, result (SPEC 9.3).
    for (const f of p.state.fighters) {
      const truth = c.confirmed.f[f.id];
      if (f.armor !== truth.armor || f.maxArmor !== truth.maxArmor) {
        c.violations.push(`tick ${p.state.tick}: fighter ${f.id} armor ${f.armor}/${f.maxArmor}, confirmed ${truth.armor}/${truth.maxArmor}`);
      }
      if (f.health !== truth.health || f.alive !== truth.alive || f.inWater !== truth.inWater) c.violations.push(`tick ${p.state.tick}: fighter ${f.id} health ${f.health}/${truth.health} alive ${f.alive}/${truth.alive}`);
    }
    if (p.state.result) c.violations.push(`tick ${p.state.tick}: a result before end`);
  }

  function receive(c, msg) {
    if (msg.t === 'room') {
      if (msg.you !== null && msg.seats.every(Boolean) && msg.phase === 'open' && !c.started && !msg.seats[msg.you].ready) say(c.id, { t: 'ready' });
    } else if (msg.t === 'start') {
      c.started = true;
      c.seat = msg.you; // with jitter the second connection can be seated first
      c.players = msg.players;
      c.predictor = createPredictor({ you: msg.you, config });
    } else if (msg.t === 'snap') {
      const p = c.predictor;
      const mine = msg.f[c.seat];
      const first = c.first.get(msg.k);
      if (c.fightAt !== null && first && mine.alive && !mine.knockback) {
        const distance = Math.hypot(first.x - mine.x, first.y - mine.y);
        c.strict.push(distance);
        // Track first draws made before the client learned of its own incoming hit separately.
        const unseen = e => e.type === 'hit' && e.targetId === c.seat && e.tick > first.base;
        if (!c.events.some(unseen) && !msg.ev.some(unseen)) c.noUnseenHit.push(distance);
      }
      for (const k of c.first.keys()) if (k <= msg.k) c.first.delete(k);
      const previousCount = p.errors.length;
      if (!c.confirmed) p.reset(msg);
      else p.snapshot(msg);
      if (c.fightAt !== null) {
        const counts = mine.alive && !mine.knockback;
        if (p.errors.length !== Math.min(600, previousCount + Number(counts))) {
          c.violations.push('wrong error sample count at ' + msg.k);
        }
        if (counts) c.errors.push(p.errors.at(-1));
      }
      c.confirmed = msg;
      c.events.push(...msg.ev);
      if (c.fightAt === null && msg.ev.some(e => e.type === 'fight')) {
        c.fightAt = msg.k;
      }
      if (p.wantsExtraTick()) clientTick(c, true);
    } else if (msg.t === 'end') {
      c.predictor.finish({ winnerId: msg.winner, reason: msg.reason });
      c.ended = msg;
    }
  }

  const step = tick / 4;
  const limit = (config.duel.countdown + config.duel.timeLimit + 5) * 1000;
  let serverNext = 0;
  while (now < limit && !(clients[0].ended && clients[1].ended)) {
    for (const id of [0, 1]) for (const text of up[id].take(now)) room.message(id, text, now);
    if (now >= serverNext - 1e-9) {
      room.tick(now);
      serverNext += tick;
    }
    for (const c of clients) {
      for (const msg of down[c.id].take(now)) receive(c, msg);
      if (displayJitter) {
        if (now < c.nextDisplay) continue;
        const noise = Math.sqrt(-2 * Math.log(1 - display())) * Math.cos(2 * Math.PI * display());
        c.nextDisplay += tick + noise * displayJitter;
      }
      while (now >= c.nextTick - 1e-9) {
        clientTick(c);
        c.nextTick += tick;
      }
    }
    now = displayJitter
      ? Math.min(serverNext, clients[0].nextDisplay, clients[1].nextDisplay, up[0].next, up[1].next, down[0].next, down[1].next)
      : now + step;
  }
  return { clients, now };
}

export const quantile = (list, q) => (list.length ? [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * q))] : 0);
