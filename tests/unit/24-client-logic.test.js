import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { createDuel, step, ticks } from '../../src/core/sim.js';
import { PATHS, PROTOCOL_VERSION } from '../../src/net/protocol.js';
import { addresses, connect } from '../../src/client/net.js';
import { createOnline } from '../../src/client/online.js';
import { startTraining } from '../../src/client/training.js';
import { createRollLatch } from '../../src/client/roll.js';
import { createAnimation } from '../../src/client/anim.js';

const profile = { classId: 'knight', name: 'Hazel' };
const host = { ...profile, wins: 0, ready: false };
const guest = { name: 'Biscuit', classId: 'barbarian', wins: 0, ready: false };
const room = { t: 'room', phase: 'open', code: 'ABCDE', kind: 'friend', round: 0, you: 0, seats: [host, guest] };
const versions = { v: PROTOCOL_VERSION, cv: CONFIG.version };
const start = { t: 'start', round: 1, you: 0, players: room.seats };

function snap(k = 0) {
  const state = createDuel({ fighters: room.seats });
  return { t: 'snap', k, q: 1, ack: 0, cd: Math.max(0, state.countdownLeft - k), tl: ticks(CONFIG.duel.timeLimit),
    f: state.fighters, in: [null, null], ev: [] };
}

function setup(config) {
  const sockets = [];
  const events = [];
  const page = { visible: true, blocked: false, blockedCalls: 0, time: 0, attack: false, roll: false };
  function openSocket(path, handlers) {
    const sent = [];
    const socket = {
      path, status: 'connecting', sent, rtt: null,
      open() { this.status = 'open'; handlers.open(); },
      send(msg) { sent.push(structuredClone(msg)); },
      close() { this.status = 'closed'; },
      drop() { this.close(); handlers.close(); },
      receive: handlers.message,
    };
    sockets.push(socket);
    return socket;
  }
  const input = {
    frame: (x, y, aim) => ({ moveX: 1, moveY: 0, attack: page.attack, roll: page.roll, aim }),
    reset() {}, release() {},
  };
  const debug = { record(list) { events.push(...list); }, clearEvents() { events.length = 0; } };
  const game = createOnline({
    config, input, debug, openSocket, inviteOrigin: 'http://localhost:8000',
    visible: () => page.visible, now: () => page.time,
    blocked() { page.blockedCalls++; return page.blocked; },
    banner(status, name) { page.banner = [status, name]; },
    show(id) { page.screen = id; if (id === 'title') game.close(); },
    notify(flag) { page.alert = flag; },
  });
  return { sockets, page, game, events, debug, input };
}

function fight(config) {
  const app = setup(config);
  app.game.start('friend', { ...profile });
  const [socket] = app.sockets;
  socket.open();
  socket.receive({ ...room, you: null, seats: [null, null] });
  socket.receive(room);
  socket.receive(start);
  socket.receive(snap());
  return { ...app, socket };
}

test('socket host overrides do not change the invite base', () => {
  const file = { protocol: 'file:', search: '?server=127.0.0.1:8787' };
  const invite = 'https://' + CONFIG.net.host;
  assert.deepEqual(addresses(file), { socket: 'ws://127.0.0.1:8787', invite });
  assert.equal(addresses({ ...file, search: '' }).socket, 'wss://' + CONFIG.net.host);
  assert.equal(addresses({ ...file, search: '?server=example.org' }).socket, 'wss://example.org');
  const origin = 'http://localhost:8787';
  assert.deepEqual(addresses({ protocol: 'http:', host: 'localhost:8787', origin }),
    { socket: 'ws://localhost:8787', invite: origin });
});

test('host joins on room, shows one idle tag, waits while hidden, readies once per new pairing', () => {
  assert.equal(CONFIG.version, 6);
  const { game, page, sockets } = setup();
  assert.equal(game.inspect(), null);
  game.start('friend', profile);
  const [socket] = sockets;
  assert.equal(socket.path, PATHS.newRoom);
  socket.open();
  assert.equal(socket.sent.length, 0);
  socket.receive({ ...room, you: null, seats: [null, null] });
  assert.deepEqual(socket.sent[0], { t: 'join', ...versions, ...profile });
  socket.receive({ ...room, seats: [host, null] });
  assert.equal(game.state, null);
  assert.equal(game.view().link, 'http://localhost:8000/r/ABCDE');
  assert.deepEqual(game.sample(0, 0).map(item => [item.tag, item.ring]), [[host.name, true]]);
  page.visible = false;
  socket.receive(room);
  assert.equal(page.alert, true);
  assert.equal(socket.sent.length, 1);
  page.visible = true;
  game.visibility();
  socket.receive(room);
  assert.equal(page.alert, false);
  assert.deepEqual(socket.sent.slice(1), [{ t: 'ready' }]);
  socket.receive({ ...room, seats: [host, null] });
  socket.receive(room);
  assert.deepEqual(socket.sent.slice(2), [{ t: 'ready' }]);
});

test('the rotate prompt delays automatic ready until the arena is visible, then sends it once', () => {
  const { game, page, sockets } = setup();
  game.start('friend', profile);
  const [socket] = sockets;
  socket.open();
  socket.receive({ ...room, seats: [host, null] });
  page.blocked = true;
  socket.receive(room);
  game.visibility();
  game.recheck();
  assert.deepEqual(socket.sent, []);
  page.blocked = false;
  game.recheck();
  game.recheck();
  socket.receive(room);
  assert.deepEqual(socket.sent, [{ t: 'ready' }]);
});

function openFriendRoom() {
  const { game, page, sockets } = setup();
  game.start('friend', profile);
  const [socket] = sockets;
  socket.open();
  return { game, page, socket };
}

test('recheck skips the rotate prompt and sends nothing when no ready is owed', () => {
  const { game, page, socket } = openFriendRoom();
  function assertIdle() {
    const calls = page.blockedCalls;
    const sent = socket.sent.length;
    game.recheck();
    assert.equal(page.blockedCalls, calls);
    assert.equal(socket.sent.length, sent);
  }

  socket.receive({ ...room, seats: [host, null] });
  assertIdle();
  socket.receive(room);
  assert.deepEqual(socket.sent, [{ t: 'ready' }]);
  assertIdle();
  socket.receive(start);
  socket.receive(snap(ticks(CONFIG.duel.countdown)));
  assert.equal(game.view().phase, 'fight');
  assertIdle();
  socket.receive({ t: 'end', winner: 0, reason: 'ko', wins: [1, 0] });
  page.time += CONFIG.duel.resultDelay * 1000;
  assert.equal(game.view().phase, 'result');
  assertIdle();
});

test('the first unblocked recheck sends the owed ready exactly once', () => {
  const { game, page, socket } = openFriendRoom();
  page.blocked = true;
  socket.receive(room);
  assert.deepEqual(socket.sent, []);
  page.blocked = false;
  game.recheck();
  assert.deepEqual(socket.sent, [{ t: 'ready' }]);
  const calls = page.blockedCalls;
  game.recheck();
  game.recheck();
  assert.equal(page.blockedCalls, calls);
  socket.receive(room);
  assert.deepEqual(socket.sent, [{ t: 'ready' }]);
});

test('hiding the page defers an owed ready until the page becomes visible', () => {
  const { game, page, socket } = openFriendRoom();
  page.blocked = true;
  socket.receive(room);
  page.visible = false;
  game.visibility();
  page.blocked = false;
  game.recheck();
  assert.deepEqual(socket.sent, []);
  page.visible = true;
  game.visibility();
  assert.deepEqual(socket.sent, [{ t: 'ready' }]);
});

test('an opponent leaving cancels the owed ready and a new opponent triggers ready immediately', () => {
  const { game, page, socket } = openFriendRoom();
  page.blocked = true;
  socket.receive(room);
  socket.receive({ ...room, seats: [host, null] });
  page.blocked = false;
  game.recheck();
  assert.deepEqual(socket.sent, []);
  socket.receive({ ...room, seats: [host, { ...guest, name: 'Maple' }] });
  assert.deepEqual(socket.sent, [{ t: 'ready' }]);
});

test('ready skips the rotate prompt when the other seat is empty or the page is hidden', () => {
  const { game, page, socket } = openFriendRoom();
  socket.receive({ ...room, seats: [host, null] });
  game.visibility();
  assert.equal(page.blockedCalls, 0);
  page.visible = false;
  socket.receive(room);
  game.visibility();
  assert.equal(page.blockedCalls, 0);
  assert.deepEqual(socket.sent, []);
});

test('rechecking during a fight sends nothing and leaves prediction running', () => {
  const { game, socket, page } = fight();
  socket.receive(snap(ticks(CONFIG.duel.countdown)));
  const before = socket.sent.length;
  const tick = game.state.tick;
  page.visible = false;
  game.recheck();
  page.visible = true;
  game.recheck();
  assert.equal(socket.sent.length, before);
  game.advance();
  assert.equal(game.state.tick, tick + 1);
});

test('a connection error releases input and ends play', () => {
  const { game, socket, input } = fight();
  let releases = 0;
  input.release = () => { releases++; };
  socket.drop();
  assert.equal(releases, 1);
  assert.equal(game.playing, false);
});

test('invite watches until Enter, reconnects a dropped watcher and can replace a full room', () => {
  const { game, page, sockets } = setup();
  game.watch(room.code);
  const [socket] = sockets;
  socket.open();
  socket.receive({ ...room, you: null, seats: [host, null] });
  assert.deepEqual(page.banner, ['open', host.name]);
  assert.deepEqual(socket.sent, []);
  socket.drop();
  game.start('invited', profile);
  assert.equal(sockets[1].path, PATHS.room + room.code);
  sockets[1].open();
  sockets[1].receive({ ...room, you: null, seats: [host, null] });
  assert.deepEqual(sockets[1].sent, [{ t: 'join', ...versions, ...profile }]);
  game.watch(room.code);
  sockets[2].open();
  sockets[2].receive({ ...room, you: null });
  assert.equal(page.banner[0], 'full');
  game.start('invited', profile);
  assert.equal(sockets[3].path, PATHS.newRoom);
});

// The wait for a live player and the computer that steps in after it have their own file: 41-computer-match.
test('Quick Match searches again, ignores the old close and joins the matched arena', () => {
  const { game, page, sockets } = setup();
  game.start('quick', profile);
  sockets[0].open();
  const { wait, ...first } = sockets[0].sent[0];
  assert.deepEqual(first, { t: 'queue', ...versions });
  assert.ok(wait >= CONFIG.computer.wait.min && wait <= CONFIG.computer.wait.max);
  game.queue();
  assert.equal(sockets[0].status, 'closed');
  sockets[1].open();
  sockets[1].receive({ t: 'matched', code: room.code });
  sockets[1].drop();
  assert.equal(page.screen, 'duel');
  assert.equal(sockets[2].path, PATHS.room + room.code);
  sockets[2].open();
  sockets[2].receive({ ...room, kind: 'quick', you: null, seats: [null, null] });
  assert.deepEqual(sockets[2].sent, [{ t: 'join', ...versions, ...profile }]);
  // The other player sits down and the fight begins: from here on it is a live arena, and losing it is an error.
  sockets[2].receive({ ...room, kind: 'quick' });
  sockets[2].receive({ ...room, kind: 'quick', phase: 'fight', round: 1 });
  sockets[2].receive(start);
  sockets[2].drop();
  assert.equal(game.view().error.message, 'Connection lost.');
});

const pairs = { ...CONFIG, net: { ...CONFIG.net, inputBatch: 2 } };

test('sends a single numbered input immediately on every tick', () => {
  const { game, socket } = fight();
  for (let s = 1; s <= CONFIG.tickRate; s++) {
    game.advance();
    const packets = socket.sent.filter(msg => msg.t === 'in');
    assert.equal(packets.length, s);
    assert.deepEqual(packets.at(-1), { t: 'in', s, f: [[1, 0, 0, 0, 0]] });
  }
});

test('inputBatch 2 batches pairs, flushes attack edges and neutral input on hide, resumes on next snapshot', () => {
  const { game, page, socket } = fight(pairs);
  const packets = () => socket.sent.filter(msg => msg.t === 'in');
  game.advance();
  assert.equal(packets().length, 0);
  game.advance();
  page.attack = true;
  game.advance();
  page.attack = false;
  game.advance();
  assert.deepEqual(packets().map(msg => [msg.s, msg.f.length]), [[1, 2], [3, 1], [4, 1]]);
  page.visible = false;
  game.visibility();
  assert.deepEqual(packets().at(-1).f, [[0, 0, 0, 0, 0]]);
  socket.receive(snap(6));
  page.visible = true;
  game.visibility();
  game.advance();
  assert.equal(game.state.tick, 6);
  socket.receive(snap(8));
  assert.equal(game.inspect().pending, 0);
  game.advance();
  game.advance();
  assert.equal(packets().at(-1).s, 6);
});

test('server events create damage numbers, result waits for animation, rematch is manual', () => {
  const { game, events, page, socket } = fight();
  const msg = snap(ticks(CONFIG.duel.countdown));
  const damage = CONFIG.classes.knight.baseDamage;
  msg.f[1].health -= damage;
  msg.ev = [{ type: 'hit', x: 25, y: 0, damage, absorbed: 0, targetArmor: 0, targetHealth: msg.f[1].health, targetId: 1 }];
  socket.receive(msg);
  assert.equal(game.view().countdown, 'Fight!');
  assert.deepEqual(events, msg.ev);
  assert.equal(game.effects.snapshot().numbers[0].value, damage);
  assert.equal(game.effects.snapshot().numbers[0].absorbed, 0);
  socket.receive({ t: 'end', winner: 0, reason: 'ko', wins: [1, 0] });
  socket.receive({ ...room, round: 1, seats: [{ ...host, wins: 1 }, { ...guest, ready: true }] });
  const before = socket.sent.length;
  game.advance();
  assert.equal(game.view().result, null);
  page.time += CONFIG.duel.resultDelay * 1000;
  assert.equal(game.view().result.score, 'You 1 – 0 Biscuit');
  assert.equal(game.view().rematch, 'Biscuit wants a rematch');
  assert.equal(socket.sent.length, before);
  game.pick('barbarian');
  game.rematch();
  assert.deepEqual(socket.sent.slice(before), [{ t: 'class', classId: 'barbarian' }, { t: 'ready' }]);
  socket.receive({ ...start, round: 2 });
  socket.receive(snap());
  assert.deepEqual(events, []);
  assert.equal(game.view().phase, 'countdown');
  assert.equal(game.effects.snapshot().numbers.length, 0);
  assert.equal(game.view().me.armor, CONFIG.classes.knight.armor);
  assert.equal(game.view().foe.armor, CONFIG.classes.barbarian.armor);
});

test('online armor updates on the hit snapshot and an untouched rematch is level at time', () => {
  const { game, socket, page } = fight();
  const { armor, maxHealth } = CONFIG.classes.knight;
  const damage = CONFIG.classes.barbarian.baseDamage;
  let left = armor;
  for (let i = 1; i <= 2; i++) {
    const msg = snap(ticks(CONFIG.duel.countdown) + i * ticks(CONFIG.kits.barbarian.swing.cooldown));
    const absorbed = Math.min(left, damage);
    left -= absorbed;
    const health = maxHealth - Math.max(0, i * damage - armor);
    Object.assign(msg.f[0], { armor: left, health });
    msg.ev = [{ type: 'hit', x: 0, y: 0, attackerId: 1, targetId: 0, damage, absorbed, targetArmor: left, targetHealth: health }];
    socket.receive(msg);
    const { me } = game.view();
    assert.deepEqual([me.armor, me.maxArmor, me.health], [left, armor, health]);
    const number = game.effects.snapshot().numbers.at(-1);
    assert.deepEqual([number.value, number.absorbed], [damage, absorbed]);
  }
  socket.receive({ t: 'end', reason: 'time', winner: 1, wins: [0, 1] });
  page.time += CONFIG.duel.resultDelay * 1000;
  game.rematch();
  socket.receive({ ...start, round: 2 });
  socket.receive(snap());
  assert.equal(game.view().me.armor, armor);
  socket.receive({ ...snap(ticks(CONFIG.duel.countdown + CONFIG.duel.timeLimit)), tl: 0 });
  socket.receive({ t: 'end', reason: 'draw', winner: null, wins: [0, 1] });
  page.time += CONFIG.duel.resultDelay * 1000;
  assert.equal(game.view().result.outcome, 'draw');
  assert.equal(game.view().result.explanation, 'Level when time ran out');
});

test('a Knight tag descends smoothly after armor breaks while the Barbarian tag stays down', () => {
  const state = createDuel({ fighters: room.seats, countdown: 0 });
  const animation = createAnimation(state, { you: 0 });
  const lift = () => animation.sample(0, 0).map(item => item.armorLift);
  assert.deepEqual(lift(), [1, 0]);
  state.fighters[0].armor = 0;
  let previous = 1;
  const duration = ticks(0.15);
  for (let i = 1; i <= duration; i++) {
    animation.advance();
    const [knight, barbarian] = lift();
    assert.ok(knight < previous && knight >= 0);
    assert.equal(barbarian, 0);
    previous = knight;
  }
  assert.ok(previous < 1e-6);
});

test('forfeit preserves the final score and restores the invite before the next pairing', () => {
  const { game, socket } = fight();
  socket.receive({ t: 'end', winner: 0, reason: 'forfeit', wins: [2, 1] });
  socket.receive({ ...room, seats: [host, null] });
  assert.equal(game.view().phase, 'result');
  assert.equal(game.view().result.score, 'You 2 – 1 Biscuit');
  assert.equal(game.view().foe, null);
  assert.ok(game.view().link);
  socket.receive(room);
  assert.equal(game.view().phase, 'waiting');
  assert.equal(socket.sent.filter(msg => msg.t === 'ready').length, 2);
});

test('Leave asks twice in a fight and confirmation expires', () => {
  const { game, socket, page } = fight();
  game.leave();
  assert.equal(game.view().confirm, true);
  page.time += 3001;
  assert.equal(game.view().confirm, false);
  game.leave();
  game.leave();
  assert.equal(page.screen, 'title');
  assert.equal(socket.sent.at(-1).t, 'leave');
  assert.equal(socket.status, 'closed');
});

test('late opponent windup begins at zero, then rejoins the actual active pose', () => {
  const state = createDuel({ fighters: room.seats });
  const foe = state.fighters[1];
  Object.assign(foe.swing, { count: 1, phase: 'windup', elapsed: foe.windupTicks - 2 });
  const animation = createAnimation(state, { you: 0 });
  const pose = () => animation.sample(0, 0)[1].pose.swing;
  assert.equal(pose().t, 0);
  foe.swing.elapsed++;
  assert.equal(pose().t, 0.5);
  foe.swing.elapsed++;
  foe.swing.phase = 'active';
  assert.equal(pose().phase, 'active');
  assert.equal(pose().t, 0);
});

test('Training retains You without a tag and shows a named player without an online ring', () => {
  const { input, debug } = setup();
  const plain = startTraining('knight', input, debug);
  assert.equal(plain.view().playerName, 'You');
  assert.ok(!plain.sample(0, 0)[0].tag);
  const named = startTraining('knight', input, debug, host.name);
  assert.equal(named.view().playerName, host.name);
  assert.equal(named.sample(0, 0)[0].tag, host.name);
  assert.equal(named.sample(0, 0)[0].ring, false);
});

test('an authoritative hit still flashes when pending input replay outlasts the reaction', () => {
  const { game, socket } = fight();
  const msg = snap(ticks(CONFIG.duel.countdown));
  const target = msg.f[1];
  target.flashLeft = ticks(CONFIG.hit.flashTime);
  target.hitReactLeft = ticks(CONFIG.hit.reactTime);
  for (let i = 0; i <= target.hitReactLeft; i++) game.advance();
  msg.ev = [{ type: 'hit', targetId: target.id, x: target.x, y: target.y, damage: 0 }];
  socket.receive(msg);
  assert.equal(game.state.fighters[1].flashLeft, 0);
  const { pose } = game.sample(0, 0)[1];
  assert.equal(pose.flash, 1);
  assert.equal(pose.hit, 1);
  for (let i = 0; i < target.hitReactLeft; i++) game.advance();
  game.sample(0, 0);
  assert.equal(pose.flash, 0);
  assert.equal(pose.hit, 0);
});

test('connection preserves packet order across lag changes and measures the last five pongs', t => {
  const globals = ['location', 'WebSocket', 'setTimeout', 'setInterval', 'clearInterval'];
  const original = new Map(globals.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  t.after(() => {
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  let clock = 0, socket, ping, interval, delay = 100;
  const sent = [], received = [], timeouts = [];
  t.mock.method(performance, 'now', () => clock);
  Object.assign(globalThis, {
    location: { protocol: 'file:', search: '' },
    WebSocket: class {
      static OPEN = 1;
      readyState = 1;
      constructor() { socket = this; }
      send(text) { sent.push(JSON.parse(text)); }
      close() { this.readyState = 3; }
    },
    setTimeout(fn, ms) { timeouts.push({ fn, ms }); },
    setInterval(fn, ms) { ping = fn; interval = ms; return 1; },
    clearInterval() { ping = null; },
  });
  const net = connect(PATHS.queue, {
    open() {}, message(msg) { received.push(msg); }, error: assert.fail, close: assert.fail,
  }, () => delay);
  socket.onopen();
  assert.equal(interval, CONFIG.net.pingInterval * 1000);
  for (const n of [1, 2]) {
    net.send({ t: 'ping', c: n });
    socket.onmessage({ data: JSON.stringify({ t: 'queued', n }) });
    delay = 0;
  }
  assert.equal(sent.length + received.length, 0);
  clock = 100;
  for (const { fn, ms } of timeouts.reverse()) {
    assert.equal(ms, 100);
    fn();
  }
  assert.deepEqual(sent.map(msg => msg.c), [1, 2]);
  assert.deepEqual(received.map(msg => msg.n), [1, 2]);
  for (const rtt of [900, 29, 70, 30, 11, 31]) {
    ping();
    clock += rtt;
    socket.onmessage({ data: JSON.stringify({ t: 'pong', c: sent.at(-1).c }) });
  }
  assert.equal(net.rtt, 30);
  net.close();
  assert.equal(ping, null);
  assert.equal(net.status, 'closed');
});

test('roll latch separates rapid presses, including two before one frame, and combines held bindings', () => {
  const latch = createRollLatch();
  const sample = count => Array.from({ length: count }, latch.frame);
  latch.press('ShiftLeft');
  latch.end('ShiftLeft');
  latch.press('right');
  assert.deepEqual(sample(4), [true, false, true, true]);
  latch.press('ShiftRight');
  latch.end('right');
  assert.equal(latch.frame(), true);
  latch.end('ShiftRight');
  latch.press('right');
  latch.end('right');
  assert.deepEqual(sample(3), [false, true, false]);
  latch.press('ShiftLeft');
  latch.clear();
  assert.deepEqual(sample(2), [false, false]);
});

test('inputBatch 2 flushes both roll edges immediately and prediction matches the five sent fields', () => {
  const { game, page, socket } = fight(pairs);
  socket.receive(snap(ticks(CONFIG.duel.countdown)));
  const packets = () => socket.sent.filter(msg => msg.t === 'in');
  page.roll = true;
  game.advance();
  assert.equal(game.state.fighters[0].roll.active, true);
  assert.deepEqual(packets(), [{ t: 'in', s: 1, f: [[1, 0, 0, 0, 1]] }]);
  page.roll = false;
  game.advance();
  assert.deepEqual(packets()[1], { t: 'in', s: 2, f: [[1, 0, 0, 0, 0]] });
  game.advance();
  assert.equal(packets().length, 2);
  page.roll = page.attack = true;
  game.advance();
  assert.deepEqual(packets()[2], { t: 'in', s: 3, f: [[1, 0, 0, 0, 0], [1, 0, 0, 1, 1]] });
  page.visible = false;
  game.visibility();
  assert.deepEqual(packets()[3].f, [[0, 0, 0, 0, 0]]);
});

test('both poses use fighter timing, roll angle, render interpolation and kit charge', () => {
  const state = createDuel({ fighters: room.seats, countdown: 0 });
  const animation = createAnimation(state);
  const alpha = 0.37;
  for (const body of state.fighters) {
    const sample = () => animation.sample(1, alpha)[body.id].pose;
    assert.equal(sample().roll, null);
    assert.equal(sample().water, 0);
    assert.equal(sample().charge, 0);
    const { combo } = CONFIG.kits[body.classId];
    for (let i = 1; i <= (combo?.hits ?? 1); i++) {
      body.streak = i;
      assert.equal(sample().charge, combo ? Math.min(1, i / (combo.hits - 1)) : 0);
    }
    const elapsed = Math.floor(body.rollTicks / 2);
    Object.assign(body.roll, { active: true, elapsed, angle: -1.25 });
    assert.deepEqual(sample().roll, { t: (elapsed + alpha) / body.rollTicks, angle: -1.25 });
    body.roll.active = false;
    Object.assign(body.swing, { phase: 'active', elapsed: body.windupTicks });
    assert.equal(sample().swing.t, alpha / body.activeTicks);
    const recover = body.windupTicks + body.activeTicks;
    if (body.swingTicks > recover) {
      Object.assign(body.swing, { phase: 'recover', elapsed: recover });
      assert.equal(sample().swing.t, alpha / (body.swingTicks - recover));
    }
  }
});

test('a shore crossing centres the splash at the float position before the delayed ringout result', () => {
  const { game, page, socket } = fight();
  const msg = snap(ticks(CONFIG.duel.countdown));
  const state = createDuel({ fighters: room.seats, countdown: 0 });
  state.tick = msg.k;
  const foe = state.fighters[1];
  // Use a diagonal well beyond snapDistance from spawn to isolate the plunge from smoothing.
  const dirX = -0.6, dirY = 0.8;
  foe.x = dirX * CONFIG.arena.grassRadius;
  foe.y = dirY * CONFIG.arena.grassRadius;
  foe.knockback = { dirX, dirY, k: 0, total: 1, distance: 1 };
  const ev = step(state, {});
  socket.receive({ ...msg, k: state.tick, f: state.fighters, ev });
  socket.receive({ t: 'end', winner: 0, reason: state.result.reason, wins: [1, 0] });
  const sample = () => game.sample(0, 0.5)[1];
  const n = ticks(CONFIG.water.plungeTime);
  assert.equal(sample().pose.water, 0.5 / n);
  for (let i = 1; i <= n; i++) {
    game.advance();
    assert.equal(sample().pose.defeat, 0);
    assert.equal(sample().pose.water, Math.min(1, (i + 0.5) / n));
  }
  const splashes = game.effects.snapshot().splashes;
  assert.equal(splashes.length, 1);
  const middle = CONFIG.arena.grassRadius + CONFIG.arena.waterWidth / 2;
  game.advance();
  for (const { x, y } of [splashes[0], sample()]) {
    assert.ok(Math.abs(x - dirX * middle) < 1e-6);
    assert.ok(Math.abs(y - dirY * middle) < 1e-6);
  }
  assert.equal(sample().tag, guest.name);
  assert.equal(game.view().result, null);
  page.time += CONFIG.duel.resultDelay * 1000;
  assert.equal(game.view().result.reason, 'ringout');
  assert.equal(game.view().result.explanation, 'Knocked into the water');
});

test('a broken dummy takes a new setting immediately and keeps it on reset', () => {
  const { debug } = setup();
  const input = { frame: () => ({ aim: 0, attack: true }) };
  const game = startTraining('knight', input, debug);
  const { dummy, fighters: [player], stats } = game.state;
  const [low, high] = CONFIG.training.dummy.armorOptions;
  player.x = dummy.x - player.radius - dummy.radius;
  const hits = Math.ceil((dummy.maxHealth + low) / CONFIG.classes.knight.baseDamage);
  for (let i = 0; i < hits * player.swingTicks && !dummy.broken; i++) game.advance();
  assert.ok(dummy.broken);
  input.frame = () => ({});
  const before = structuredClone(stats);
  const count = player.swing.count;
  for (const setting of [high, low, high]) {
    game.setArmor(setting);
    const v = game.view();
    assert.deepEqual([v.dummyBroken, v.dummyHealth, v.dummyArmor, v.dummyMaxArmor], [true, 0, setting, setting]);
  }
  for (let i = 0; i < ticks(CONFIG.training.dummy.resetDelay); i++) game.advance();
  assert.deepEqual([dummy.broken, dummy.health, dummy.armor, dummy.maxArmor], [false, dummy.maxHealth, high, high]);
  assert.deepEqual(stats, before);
  assert.equal(player.swing.count, count);
});

test('Training keeps the last hit power on the panel, emits it on the number and shakes only for a combo', () => {
  const { debug } = setup();
  const input = { frame: () => ({ moveX: 0, moveY: 0, aim: 0, attack: true, roll: false }) };
  const game = startTraining('barbarian', input, debug);
  const { dummy, fighters, stats } = game.state;
  const [player] = fighters;
  const { combo } = CONFIG.kits[player.classId];
  player.x = dummy.x - player.radius - dummy.radius;
  player.y = dummy.y;
  assert.equal(game.view().lastPower, 1);
  const setting = CONFIG.training.dummy.armorOptions.at(-1);
  game.setArmor(setting);
  let armor = setting;
  let health = dummy.maxHealth;
  for (let n = 1; n <= combo.hits; n++) {
    for (let i = 0; i < player.swingTicks && stats.hitCount < n; i++) game.advance();
    assert.equal(stats.hitCount, n);
    const power = n === combo.hits ? combo.damageFactor : 1;
    const damage = CONFIG.classes.barbarian.baseDamage * power;
    const absorbed = Math.min(armor, damage);
    armor -= absorbed;
    health = Math.max(0, health - (damage - absorbed));
    const view = game.view();
    assert.deepEqual([view.dummyArmor, view.dummyMaxArmor, view.dummyHealth], [armor, setting, health]);
    assert.equal(game.sample(0, 0).find(item => item.dummy).pose.armor, armor);
    assert.equal(game.view().lastPower, power);
    game.effects.begin(0);
    const fx = game.effects.snapshot();
    assert.equal(fx.shake > 0, power > 1);
    assert.equal(fx.numbers.at(-1).power, power);
    assert.equal(fx.numbers.at(-1).absorbed, absorbed);
    assert.equal(stats.lastHit, damage);
    assert.equal(fx.numbers.at(-1).value, stats.lastHit);
  }
  input.frame = () => ({});
  for (let i = 0; i < CONFIG.tickRate; i++) game.advance();
  game.effects.begin(0);
  assert.equal(game.effects.snapshot().shake, 0);
  assert.equal(game.view().lastPower, combo.damageFactor);
});
