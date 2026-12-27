// Quick Match and the computer opponent (SPEC.md 8.4): a live player first; the computer only when nobody joins
// within the wait. The online controller is driven with fake sockets, a fake clock and a scripted random source.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { ticks } from '../../src/core/sim.js';
import { PATHS, PROTOCOL_VERSION } from '../../src/net/protocol.js';
import { createOnline } from '../../src/client/online.js';

const versions = { v: PROTOCOL_VERSION, cv: CONFIG.version };
const { wait, grace, name: computerName } = CONFIG.computer;
const classIds = Object.keys(CONFIG.classes);
const room = { t: 'room', phase: 'open', code: 'ABCDE', kind: 'quick', round: 0, you: null, seats: [null, null] };
const hazel = { name: 'Hazel', classId: 'knight', wins: 0, ready: false };
const biscuit = { name: 'Biscuit', classId: 'barbarian', wins: 0, ready: false };
const seated = { ...room, you: 0, seats: [hazel, null] }; // this player sits in the arena alone
const met = { ...room, you: 0, seats: [hazel, biscuit] }; // the other player has sat down too
const keen = { ...met, seats: [hazel, { ...biscuit, ready: true }] }; // and has asked for the fight
// The fight begins: the arena says so, in these two messages.
const begun = [{ ...met, phase: 'fight', round: 1 }, { t: 'start', round: 1, you: 0, players: met.seats }];

// `draws` are the values the page's random source gives, in order; after them it gives 0.5.
function setup({ config, draws = [], profile = { classId: 'knight', name: 'Hazel' } } = {}) {
  const sockets = [];
  const page = { visible: true, blocked: false, time: 0, attack: false, moveX: 0, screens: [], released: 0 };
  function openSocket(path, handlers) {
    const sent = [];
    const socket = {
      path, status: 'connecting', sent, rtt: null,
      open() { this.status = 'open'; handlers.open(); },
      send(msg) { sent.push(structuredClone(msg)); },
      close() { this.status = 'closed'; },
      drop() { this.close(); handlers.close(); },
      // A message that arrives although the page has closed the socket, as a real one can.
      receive: handlers.message,
    };
    sockets.push(socket);
    return socket;
  }
  const input = {
    frame: (x, y, aim) => ({ moveX: page.moveX, moveY: 0, attack: page.attack, roll: false, aim }),
    reset() {}, release() { page.released++; },
  };
  const debug = { record() {}, clearEvents() {} };
  const game = createOnline({
    config, input, debug, openSocket, inviteOrigin: 'http://localhost:8000',
    visible: () => page.visible, now: () => page.time, blocked: () => page.blocked,
    random: () => (draws.length ? draws.shift() : 0.5),
    banner() {}, notify() {},
    show(id) {
      page.screen = id;
      page.screens.push(id);
      if (id === 'title') game.close();
    },
  });
  // Lets the clock and the game run for a number of ticks, as the frame loop does.
  function run(count) {
    for (let i = 0; i < count; i++) {
      page.time += 1000 / CONFIG.tickRate;
      game.advance();
    }
  }
  return { sockets, page, game, run, profile, start: () => game.start('quick', profile) };
}

// A search that has ended with the queue's "nobody came", at the moment the wait is over.
function alone(options) {
  const app = setup(options);
  app.start();
  const [queue] = app.sockets;
  queue.open();
  const seconds = queue.sent[0].wait;
  app.page.time = seconds * 1000;
  queue.receive({ t: 'error', code: 'noMatch' });
  app.game.advance();
  return { ...app, queue, seconds };
}

test('the search tells the queue how long this player waits: a time drawn between the two ends of the wait', () => {
  for (const [draw, seconds] of [[0, wait.min], [0.5, (wait.min + wait.max) / 2], [1 - 1e-12, wait.max]]) {
    const { sockets, page, start, game } = setup({ draws: [draw] });
    start();
    assert.equal(page.screen, 'queue');
    assert.equal(sockets[0].path, PATHS.queue);
    sockets[0].open();
    assert.equal(sockets[0].sent.length, 1);
    const { wait: asked, ...rest } = sockets[0].sent[0];
    assert.deepEqual(rest, { t: 'queue', ...versions });
    assert.ok(Math.abs(asked - seconds) < 0.006, `${asked} for a draw of ${draw}`);
    assert.ok(asked >= wait.min && asked <= wait.max);
    assert.equal(game.inspect().wait, wait.min + (wait.max - wait.min) * draw);
    assert.equal(game.view().computer, false);
  }
  assert.ok(wait.min === 5 && wait.max === 5 && wait.max + grace <= 7, 'a search lasts 5 seconds, 7 at most when the queue is silent');
});

test('a connection that opens late asks the queue for what is left of the wait, and for nothing once it is over', () => {
  const late = setup({ draws: [0] });
  late.start();
  late.page.time = 1500;
  late.sockets[0].open();
  assert.equal(late.sockets[0].sent[0].wait, wait.min - 1.5);
  const over = setup({ draws: [0] });
  over.start();
  over.page.time = (wait.min + 0.4) * 1000;
  over.sockets[0].open();
  assert.equal(over.sockets[0].sent[0].wait, 0);
  // The page's own clock still ends the search: the grace counts from the wait, not from the connection.
  over.page.time = (wait.min + grace) * 1000;
  over.game.advance();
  assert.equal(over.page.screen, 'duel');
  assert.equal(over.game.view().computer, true);
});

test('nobody joins: when the queue says so and the wait is over, the fight against the computer begins', () => {
  const { game, page, queue, sockets } = alone({ draws: [0.5] });
  assert.equal(page.screen, 'duel');
  assert.deepEqual(page.screens, ['queue', 'duel']);
  assert.equal(queue.status, 'closed');
  assert.equal(sockets.length, 1, 'no arena is opened for a computer fight');
  const view = game.view();
  assert.equal(view.computer, true);
  assert.equal(view.kind, 'quick');
  assert.equal(view.phase, 'countdown');
  assert.equal(view.error, null);
  assert.equal(view.rtt, null);
  assert.equal(view.me.name, 'Hazel');
  assert.equal(view.me.classId, 'knight');
  assert.equal(view.foe.name, computerName);
  assert.ok(classIds.includes(view.foe.classId));
  assert.deepEqual([view.me.wins, view.foe.wins], [0, 0]);
  const net = game.inspect();
  assert.equal(net.computer, true);
  assert.equal(net.status, 'computer');
  assert.equal(net.level, CONFIG.computer.level.start);
  assert.equal(game.state.fighters.length, 2);
  assert.equal(game.state.fighters[1].name, computerName);
  assert.equal(game.sample(0, 0).length, 2);
});

test('the computer takes either class: the draw decides, and both come up', () => {
  const seen = new Set();
  for (const draw of [0, 0.49, 0.5, 0.99]) {
    // draws: the wait, then the computer's class, then the seed of its play
    const { game } = alone({ draws: [0.2, draw, 0.3] });
    const index = Math.floor(draw * classIds.length);
    assert.equal(game.view().foe.classId, classIds[index]);
    seen.add(game.view().foe.classId);
  }
  assert.deepEqual([...seen].sort(), [...classIds].sort());
});

test('an early "nobody came" does not shorten the search: the fight begins only when the wait is over', () => {
  const { sockets, page, game, start } = setup({ draws: [1 - 1e-12] });
  start();
  sockets[0].open();
  page.time = 1000;
  sockets[0].receive({ t: 'error', code: 'noMatch' });
  game.advance();
  assert.equal(page.screen, 'queue');
  assert.equal(game.view().error, null, 'the queue screen shows no error while the wait runs');
  page.time = wait.max * 1000 - 20;
  game.advance();
  assert.equal(page.screen, 'queue');
  page.time = wait.max * 1000;
  game.advance();
  assert.equal(page.screen, 'duel');
  assert.equal(game.view().computer, true);
});

// A search that the queue has answered with a match: this player sits in the arena the queue named, alone so far.
function matched(options, at = 2000) {
  const app = setup(options);
  app.start();
  const [queue] = app.sockets;
  queue.open();
  const seconds = queue.sent[0].wait;
  app.page.time = at;
  queue.receive({ t: 'matched', code: room.code });
  queue.drop(); // the queue closes behind a match
  const arena = app.sockets[1];
  arena.open();
  arena.receive(room);
  arena.receive(seated);
  return { ...app, queue, arena, seconds };
}

test('a live player joins in time: the match is played online and no computer appears, however long it lasts', () => {
  const { sockets, page, game, arena, run } = matched({ draws: [0] });
  assert.equal(page.screen, 'duel');
  assert.equal(arena.path, PATHS.room + room.code);
  assert.deepEqual(arena.sent, [{ t: 'join', ...versions, classId: 'knight', name: 'Hazel' }]);
  assert.equal(game.inspect().wait, wait.min, 'the search runs on while this player sits alone');
  arena.receive(met);
  assert.deepEqual(arena.sent.at(-1), { t: 'ready' });
  assert.equal(game.inspect().wait, wait.min, 'and until the fight begins: the other player may not be looking');
  for (const msg of begun) arena.receive(msg);
  assert.equal(game.inspect().wait, null, 'the fight begins: the search is over');
  run(ticks(wait.max + grace + 5));
  assert.equal(game.view().computer, false);
  assert.equal(game.inspect().computer, false);
  assert.equal(game.view().error, null);
  assert.equal(game.view().foe.name, 'Biscuit');
  assert.deepEqual(page.screens, ['queue', 'duel']);
  assert.equal(sockets.length, 2);
  assert.equal(arena.status, 'open');
  assert.ok(!arena.sent.some(msg => msg.t === 'leave'));
});

test('a match that arrives in the very last moment of the wait still wins over the computer', () => {
  const { sockets, page, game, start } = setup({ draws: [0] });
  start();
  sockets[0].open();
  page.time = wait.min * 1000 + 300; // past the wait, inside the grace: the queue has not answered yet
  game.advance();
  assert.equal(page.screen, 'queue');
  sockets[0].receive({ t: 'matched', code: room.code });
  assert.equal(sockets[1].path, PATHS.room + room.code);
  sockets[1].open();
  sockets[1].receive(room);
  sockets[1].receive(seated);
  page.time = (wait.min + grace) * 1000 - 20; // the fight begins just before this player's search ends
  game.advance();
  sockets[1].receive(met);
  for (const msg of begun) sockets[1].receive(msg);
  page.time += (grace + 1) * 1000;
  game.advance();
  assert.equal(game.view().computer, false);
  assert.equal(game.view().foe.name, 'Biscuit');
});

// A seat taken is not a fight: the other player's page may be in another tab, and a fight starts only in front of
// players who can see it (SPEC 8.3). This player is not kept waiting for somebody who is not looking.
test('matched and both seated, but the other player never asks for the fight: the computer steps in at the end of the search', () => {
  const { page, game, arena } = matched({ draws: [0] });
  arena.receive(met);
  assert.deepEqual(arena.sent.map(msg => msg.t), ['join', 'ready']);
  assert.equal(game.view().notice, 'Waiting for Biscuit to come back…');
  page.time = (wait.min + grace) * 1000 - 20;
  game.advance();
  assert.equal(game.view().computer, false);
  page.time = (wait.min + grace) * 1000;
  game.advance();
  assert.equal(game.view().computer, true);
  assert.equal(game.view().foe.name, computerName);
  assert.deepEqual(arena.sent.map(msg => msg.t), ['join', 'ready', 'leave'], 'the seat is given back');
  assert.equal(arena.status, 'closed');
});

// The fight is certain once both have asked for it. A player who comes back to the page after their own search
// has run out, and finds the other one still waiting for them, gets that fight and not the computer.
test('both have asked for the fight when the search runs out: the live fight wins, the start is on its way', () => {
  const { page, game, arena, run } = matched({ draws: [0] });
  page.visible = false;
  arena.receive(keen); // the other player sat down and is ready; this page is in another tab and asks for nothing
  run(ticks(wait.max + grace + 3));
  assert.deepEqual(arena.sent.map(msg => msg.t), ['join']);
  assert.equal(game.view().computer, false);
  page.visible = true;
  game.visibility(); // back: this player asks for the fight too
  assert.deepEqual(arena.sent.map(msg => msg.t), ['join', 'ready']);
  run(30); // the start has not arrived yet
  assert.equal(game.view().computer, false, 'no computer while the fight is starting');
  assert.ok(!arena.sent.some(msg => msg.t === 'leave'));
  for (const msg of begun) arena.receive(msg);
  run(ticks(3));
  assert.equal(game.view().computer, false);
  assert.equal(game.view().foe.name, 'Biscuit');
  assert.equal(game.inspect().wait, null);
  // If the other player has gone by then, the arena says so and the computer steps in at once.
  const gone = matched({ draws: [0] });
  gone.page.visible = false;
  gone.arena.receive(keen);
  gone.run(ticks(wait.max + grace + 3));
  gone.page.visible = true;
  gone.game.visibility();
  gone.run(5);
  assert.equal(gone.game.view().computer, false);
  gone.arena.receive(seated);
  gone.run(1);
  assert.equal(gone.game.view().computer, true);
  assert.deepEqual(gone.arena.sent.map(msg => msg.t), ['join', 'ready', 'leave']);
});

// A match alone does not end the search (SPEC 8.4): the other player may never arrive, because their page gave up
// a moment earlier or was closed. This player is then not left in the arena.
test('matched, but the other player never sits down: at the end of the search the arena is left and the computer steps in', () => {
  const { page, game, arena, sockets } = matched({ draws: [0] });
  assert.equal(game.view().notice, 'Waiting for your opponent…');
  page.time = (wait.min + grace) * 1000 - 20;
  game.advance();
  assert.equal(game.view().computer, false);
  assert.equal(arena.status, 'open');
  page.time = (wait.min + grace) * 1000;
  game.advance();
  assert.equal(game.view().computer, true);
  assert.equal(game.view().phase, 'countdown');
  assert.equal(game.view().foe.name, computerName);
  assert.deepEqual(arena.sent.map(msg => msg.t), ['join', 'leave'], 'the seat is given back');
  assert.equal(arena.status, 'closed');
  assert.deepEqual(page.screens, ['queue', 'duel', 'duel']);
  // Whatever the arena still sends is not acted on: not the late opponent, not a start, not an error.
  arena.receive(met);
  arena.receive({ t: 'start', round: 1, you: 0, players: met.seats });
  arena.receive({ t: 'error', code: 'noRoom' });
  arena.drop();
  assert.equal(game.view().computer, true);
  assert.equal(game.view().foe.name, computerName);
  assert.equal(game.view().error, null);
  assert.equal(sockets.length, 2);
});

test('matched, but the other player never sits down and this player has not been seated either: the same', () => {
  const { sockets, page, game, start } = setup({ draws: [0] });
  start();
  sockets[0].open();
  page.time = 3000;
  sockets[0].receive({ t: 'matched', code: room.code });
  const arena = sockets[1]; // never opens
  page.time = (wait.min + grace) * 1000;
  game.advance();
  assert.equal(game.view().computer, true);
  assert.deepEqual(arena.sent, [], 'nothing is sent on a socket that never opened');
  assert.equal(arena.status, 'closed');
});

test('matched, but the arena cannot be used before the other player sits: the computer steps in at the end of the wait', () => {
  for (const code of ['noRoom', 'full', 'idle', 'lost']) {
    // The arena fails while the wait still runs: the computer comes when the wait is over, not at once.
    const early = matched({ draws: [0] }, 2000);
    if (code === 'lost') early.arena.drop();
    else early.arena.receive({ t: 'error', code });
    early.game.advance();
    assert.equal(early.game.view().computer, false, code);
    assert.equal(early.game.view().error, null, `${code} is not shown as an error during a search`);
    early.page.time = wait.min * 1000 - 20;
    early.game.advance();
    assert.equal(early.game.view().computer, false, code);
    early.page.time = wait.min * 1000;
    early.game.advance();
    assert.equal(early.game.view().computer, true, code);
    // The arena fails after the wait, inside the grace: the computer comes at once.
    const late = matched({ draws: [0] }, wait.min * 1000 + 200);
    if (code === 'lost') late.arena.drop();
    else late.arena.receive({ t: 'error', code });
    late.game.advance();
    assert.equal(late.game.view().computer, true, code);
    assert.equal(late.game.view().error, null);
  }
});

test('matched, and the arena tells an old page to reload: that stays an error, and no computer appears', () => {
  const { page, game, arena, run } = matched({ draws: [0] });
  arena.receive({ t: 'error', code: 'badVersion', message: 'Please reload the page.' });
  run(ticks(wait.max + grace + 3));
  assert.equal(game.view().computer, false);
  assert.equal(game.view().error.message, 'Please reload the page.');
  assert.equal(page.screen, 'duel');
});

test('alone in the arena with the page hidden or the phone upright: the computer waits until the player is back', () => {
  for (const away of ['visible', 'blocked']) {
    const { page, game, arena, run } = matched({ draws: [0] });
    page[away] = away === 'blocked';
    run(ticks(wait.max + grace + 3));
    assert.equal(game.view().computer, false, away);
    assert.equal(arena.status, 'open');
    page[away] = away !== 'blocked';
    game.advance();
    assert.equal(game.view().computer, true, away);
    assert.deepEqual(arena.sent.map(msg => msg.t), ['join', 'leave']);
  }
  // The other player arrives and is ready while this one is away: on coming back this player asks for the fight,
  // and it stays a live arena.
  const { page, game, arena, run } = matched({ draws: [0] });
  page.visible = false;
  run(ticks(wait.max + grace + 3));
  arena.receive(keen);
  page.visible = true;
  game.visibility();
  run(10);
  assert.equal(game.view().computer, false);
  assert.equal(game.view().foe.name, 'Biscuit');
  assert.deepEqual(arena.sent.map(msg => msg.t), ['join', 'ready']);
});

test('Leave or Escape while alone in the arena: back to the menu, and no fight begins afterwards', () => {
  const { page, game, arena, run } = matched({ draws: [0] });
  page.screen = 'title';
  game.close();
  assert.deepEqual(arena.sent.map(msg => msg.t), ['join', 'leave']);
  assert.equal(arena.status, 'closed');
  run(ticks(wait.max + grace + 3));
  assert.equal(page.screen, 'title');
  assert.equal(game.playing, false);
});

test('the other player sits down and leaves again before the countdown: this player is told, and the computer steps in when the search is over', () => {
  const { page, game, arena } = matched({ draws: [0] });
  arena.receive(met);
  arena.receive(seated);
  page.time = (wait.min + grace) * 1000 - 20;
  game.advance();
  const view = game.view();
  assert.equal(view.computer, false);
  assert.equal(view.notice, 'Your opponent left.');
  assert.equal(view.findNew, true, 'a new search can be started at once');
  page.time = (wait.min + grace) * 1000;
  game.advance();
  assert.equal(game.view().computer, true);
  assert.equal(game.view().foe.name, computerName);
  assert.deepEqual(arena.sent.map(msg => msg.t), ['join', 'ready', 'leave']);
});

// After the first fight the search is long over: an opponent who leaves then is reported, as always (SPEC 8.3).
test('an opponent who leaves after a fight has begun brings no computer', () => {
  const { game, arena, run } = matched({ draws: [0] });
  arena.receive(met);
  for (const msg of begun) arena.receive(msg);
  arena.receive({ ...seated, round: 1 });
  run(ticks(wait.max + grace + 3));
  assert.equal(game.view().computer, false);
  assert.equal(game.view().notice, 'Your opponent left.');
  assert.equal(game.inspect().wait, null);
  assert.ok(!arena.sent.some(msg => msg.t === 'leave'));
});

test('once the computer fight has begun, nothing the queue still sends changes it', () => {
  const { game, queue, sockets, page } = alone();
  queue.receive({ t: 'matched', code: room.code });
  queue.receive({ t: 'error', code: 'badVersion' });
  queue.drop();
  assert.equal(sockets.length, 1);
  assert.equal(page.screen, 'duel');
  assert.equal(game.view().computer, true);
  assert.equal(game.view().error, null);
});

test('Cancel during the search: the queue is left, and no fight begins afterwards', () => {
  for (const verdict of [false, true]) {
    const { sockets, page, game, start, run } = setup({ draws: [0] });
    start();
    sockets[0].open();
    page.time = 1500;
    if (verdict) sockets[0].receive({ t: 'error', code: 'noMatch' });
    game.advance();
    page.screen = 'title';
    game.close(); // what Cancel and Escape do
    assert.equal(sockets[0].status, 'closed');
    run(ticks(wait.max + grace + 3));
    assert.equal(page.screen, 'title');
    assert.equal(game.playing, false);
    assert.equal(game.state, null);
    assert.equal(sockets.length, 1);
  }
});

test('the queue cannot be reached: the computer steps in at the end of the wait, not at once', () => {
  const { sockets, page, game, start } = setup({ draws: [0.5] });
  start();
  const seconds = (wait.min + wait.max) / 2;
  sockets[0].drop(); // never opened
  game.advance();
  assert.equal(page.screen, 'queue');
  assert.equal(game.view().error, null);
  page.time = seconds * 1000 - 20;
  game.advance();
  assert.equal(page.screen, 'queue');
  page.time = seconds * 1000;
  game.advance();
  assert.equal(page.screen, 'duel');
  assert.equal(game.view().computer, true);
});

test('a silent queue: the computer steps in once the grace after the wait has passed, and the queue is closed', () => {
  const { sockets, page, game, start } = setup({ draws: [0] });
  start();
  sockets[0].open();
  page.time = (wait.min + grace) * 1000 - 20;
  game.advance();
  assert.equal(page.screen, 'queue');
  assert.equal(sockets[0].status, 'open');
  page.time = (wait.min + grace) * 1000;
  game.advance();
  assert.equal(page.screen, 'duel');
  assert.equal(sockets[0].status, 'closed');
  assert.equal(game.view().computer, true);
  assert.ok(wait.max + grace <= 10);
});

test('other answers of the queue stay errors: an old page is told to reload, and no computer appears', () => {
  for (const code of ['badVersion', 'rateLimited', 'badMessage']) {
    const { sockets, page, game, start, run } = setup();
    start();
    sockets[0].open();
    sockets[0].receive({ t: 'error', code });
    run(ticks(wait.max + grace + 1));
    assert.equal(page.screen, 'queue');
    assert.equal(game.view().error.code, code);
    assert.equal(game.view().computer, false);
  }
});

test('the fight waits for a player who can see it: not while the page is hidden or asks to turn the phone', () => {
  for (const hurdle of ['visible', 'blocked']) {
    const { sockets, page, game, start } = setup({ draws: [0] });
    start();
    sockets[0].open();
    page.time = wait.min * 1000;
    sockets[0].receive({ t: 'error', code: 'noMatch' });
    page[hurdle] = hurdle === 'blocked';
    page.time += 60_000;
    game.advance();
    assert.equal(page.screen, 'queue', hurdle);
    page[hurdle] = hurdle !== 'blocked';
    game.advance();
    assert.equal(page.screen, 'duel', hurdle);
    assert.equal(game.view().phase, 'countdown', 'the fight starts with its countdown when the player is back');
  }
});

test('the computer fight runs by the rules of a duel: countdown, "Fight!", a clock, and the computer moves and swings', () => {
  const { game, run, page } = alone();
  const seen = [];
  const countdown = ticks(CONFIG.duel.countdown);
  for (let i = 0; i < countdown + 5; i++) {
    run(1);
    const text = game.view().countdown;
    if (seen.at(-1) !== text) seen.push(text);
  }
  assert.deepEqual(seen, ['3', '2', '1', 'Fight!']);
  assert.equal(game.view().phase, 'fight');
  assert.equal(game.playing, true);
  assert.equal(game.view().seconds, Math.ceil((ticks(CONFIG.duel.timeLimit) - 5) / CONFIG.tickRate));
  const foe = game.state.fighters[1];
  const from = { x: foe.x, y: foe.y };
  let swings = 0;
  for (let i = 0; i < ticks(6) && !game.state.result; i++) {
    const before = foe.swing.count;
    run(1);
    if (foe.swing.count > before) swings++;
  }
  assert.ok(Math.hypot(foe.x - from.x, foe.y - from.y) > 20 || game.state.result, 'the computer walks');
  assert.ok(swings >= 1, 'the computer swings at a player who stands still');
  assert.ok(game.state.fighters[0].health + game.state.fighters[0].armor <
    game.state.fighters[0].maxHealth + game.state.fighters[0].maxArmor, 'and it lands a hit');
  assert.equal(page.screen, 'duel');
});

// A player who stands still loses; the result follows the rules of an online fight.
function lost(options) {
  const app = alone(options);
  for (let i = 0; i < ticks(CONFIG.duel.countdown + CONFIG.duel.timeLimit) + 5 && !app.game.state.result; i++) app.run(1);
  return app;
}

test('a result: the panel waits its moment, the score counts, and the level of the computer follows the player', () => {
  const { game, run, page } = lost({ draws: [0, 0, 0.7] });
  const { result } = game.state;
  assert.equal(result.winnerId, 1);
  assert.ok(['ko', 'ringout'].includes(result.reason));
  assert.equal(game.playing, false);
  assert.ok(page.released >= 1, 'the keys are let go');
  assert.equal(game.view().result, null, 'the panel waits for the result delay');
  assert.equal(game.view().ended, true);
  run(ticks(CONFIG.duel.resultDelay) + 1);
  const view = game.view();
  assert.equal(view.phase, 'result');
  assert.equal(view.result.outcome, 'defeat');
  assert.equal(view.result.reason, result.reason);
  assert.equal(view.result.explanation, result.reason === 'ko' ? 'Knockout' : 'Knocked into the water');
  assert.equal(view.result.score, `You 0 – 1 ${computerName}`);
  assert.equal(view.findNew, true);
  assert.equal(view.rematch, '');
  assert.equal(view.readySent, false);
  assert.deepEqual([view.me.wins, view.foe.wins], [0, 1]);
  assert.equal(game.inspect().level, CONFIG.computer.level.start - 1, 'easier after a loss');
});

test('Rematch starts the next fight at once, with the class picked for it, against the same computer', () => {
  const { game, run } = lost({ draws: [0, 0.99, 0.7] });
  run(ticks(CONFIG.duel.resultDelay) + 1);
  const foeClass = game.view().foe.classId;
  game.pick('barbarian');
  assert.equal(game.view().me.classId, 'barbarian');
  assert.equal(game.view().classId, 'barbarian');
  assert.equal(game.view().me.armor, 0, 'the armor of the fight that is over belongs to the class that fought');
  game.pick('wizard');
  assert.equal(game.view().me.classId, 'barbarian', 'only a class of the game');
  game.rematch();
  const view = game.view();
  assert.equal(view.phase, 'countdown');
  assert.equal(view.result, null);
  assert.equal(game.inspect().round, 2);
  assert.equal(game.state.fighters[0].classId, 'barbarian');
  assert.equal(view.foe.classId, foeClass);
  assert.deepEqual([view.me.wins, view.foe.wins], [0, 1]);
  assert.equal(view.me.health, CONFIG.classes.barbarian.maxHealth);
  assert.equal(game.playing, true);
});

test('Rematch and a class pick do nothing while a fight is on', () => {
  const { game, run } = alone();
  run(ticks(CONFIG.duel.countdown) + 3);
  const tick = game.state.tick;
  game.rematch();
  game.pick('barbarian');
  assert.equal(game.state.tick, tick);
  assert.equal(game.view().me.classId, 'knight');
  assert.equal(game.inspect().round, 1);
});

test('Find new opponent searches again: a live player first, with a new wait, and the picked class', () => {
  const { game, run, sockets, page } = lost({ draws: [0, 0, 0.7, 1 - 1e-12] });
  run(ticks(CONFIG.duel.resultDelay) + 1);
  game.pick('barbarian');
  game.queue();
  assert.equal(page.screen, 'queue');
  assert.equal(game.view().computer, false);
  assert.equal(game.state, null);
  assert.equal(sockets.length, 2);
  assert.equal(sockets[1].path, PATHS.queue);
  sockets[1].open();
  assert.equal(sockets[1].sent[0].wait, wait.max);
  sockets[1].receive({ t: 'matched', code: room.code });
  sockets[2].open();
  sockets[2].receive(room);
  assert.deepEqual(sockets[2].sent, [{ t: 'join', ...versions, classId: 'barbarian', name: 'Hazel' }]);
});

test('the level rises after a win and stays inside its range; it is kept from one opponent to the next', () => {
  // A knight whose every hit ends the fight, against a computer that is a barbarian: walk in and swing.
  const strong = { ...CONFIG, classes: { ...CONFIG.classes, knight: { ...CONFIG.classes.knight, baseDamage: 1000 } } };
  const app = setup({ config: strong, draws: [0, 0.99, 0.1] });
  const { game, page, sockets, run } = app;
  const { level } = CONFIG.computer;
  let expected = level.start;
  for (let round = 0; round < level.max - level.start + 2; round++) {
    if (round === 0) app.start();
    else game.queue();
    const queue = sockets.at(-1);
    queue.open();
    page.time += queue.sent[0].wait * 1000 + 1; // the clock is a sum of ticks by now: a millisecond covers its rounding
    queue.receive({ t: 'error', code: 'noMatch' });
    game.advance();
    assert.equal(game.inspect().level, expected, 'the level carries over to a new opponent');
    if (game.view().foe.classId !== 'barbarian') game.close(); // a mirror match would be decided by who hits first
    else {
      page.moveX = 1;
      page.attack = true;
      for (let i = 0; i < ticks(30) && !game.state.result; i++) run(1);
      assert.equal(game.state.result.winnerId, 0);
      expected = Math.min(level.max, expected + 1);
      assert.equal(game.inspect().level, expected);
      run(ticks(CONFIG.duel.resultDelay) + 1);
      assert.equal(game.view().result.outcome, 'victory');
      assert.equal(game.view().result.score, `You 1 – 0 ${computerName}`);
    }
  }
  assert.equal(expected, level.max);
});

test('a fight that runs out of time is decided on what each fighter has left, as online', () => {
  const short = { ...CONFIG, duel: { ...CONFIG.duel, timeLimit: 0.5 } };
  const limit = ticks(CONFIG.duel.countdown) + ticks(0.5);
  const { start } = CONFIG.computer.level;
  // What the player and the computer have left, as shares of their full health and armor.
  for (const [mine, theirs, outcome, winnerId, reason, explanation, change] of [
    [0.8, 0.4, 'victory', 0, 'time', 'Time is up', 1],
    [0.4, 0.8, 'defeat', 1, 'time', 'Time is up', -1],
    [0.6, 0.6, 'draw', null, 'draw', 'Level when time ran out', 0],
  ]) {
    const { game, run } = alone({ config: short });
    run(limit - 1);
    assert.equal(game.state.tick, limit - 1);
    assert.equal(game.state.result, null, 'no result one tick before the clock runs out');
    assert.equal(game.view().seconds, 1);
    for (const [fighter, share] of [[game.state.fighters[0], mine], [game.state.fighters[1], theirs]]) {
      fighter.armor = 0;
      fighter.health = Math.round(share * (fighter.maxHealth + fighter.maxArmor));
    }
    run(1);
    assert.deepEqual(game.state.result, { winnerId, reason }, `${mine} against ${theirs}`);
    assert.equal(game.inspect().level, Math.max(CONFIG.computer.level.min, start + change), outcome);
    run(ticks(CONFIG.duel.resultDelay) + 1);
    const view = game.view();
    assert.equal(view.result.outcome, outcome);
    assert.equal(view.result.explanation, explanation);
    assert.equal(view.result.score, `You ${Number(winnerId === 0)} – ${Number(winnerId === 1)} ${computerName}`);
    assert.equal(view.seconds, 0);
  }
});

test('the level falls after a loss and never below the lowest one, however often the player loses', () => {
  const { level } = CONFIG.computer;
  const app = lost({ draws: [0, 0, 0.7] });
  const { game, run } = app;
  let expected = Math.max(level.min, level.start - 1);
  assert.equal(game.inspect().level, expected);
  for (let fights = 2; fights <= level.start - level.min + 3; fights++) {
    run(ticks(CONFIG.duel.resultDelay) + 1);
    game.rematch();
    assert.equal(game.inspect().round, fights);
    assert.equal(game.inspect().level, expected, 'the rematch is played at the level the last result left');
    for (let i = 0; i < ticks(CONFIG.duel.countdown + CONFIG.duel.timeLimit) + 5 && !game.state.result; i++) run(1);
    assert.equal(game.state.result.winnerId, 1, 'a player who does nothing loses');
    expected = Math.max(level.min, expected - 1);
    assert.equal(game.inspect().level, expected);
  }
  assert.equal(expected, level.min);
  assert.equal(game.view().foe.wins, level.start - level.min + 3);
});

test('Leave asks once more during a fight and goes straight to the menu after it', () => {
  const { game, run, page } = alone();
  run(ticks(CONFIG.duel.countdown) + 5);
  game.leave();
  assert.equal(page.screen, 'duel');
  assert.equal(game.view().confirm, true);
  page.time += 3001;
  assert.equal(game.view().confirm, false);
  game.leave();
  assert.equal(game.view().confirm, true);
  game.leave();
  assert.equal(page.screen, 'title');
  assert.equal(game.state, null);
  assert.equal(game.playing, false);

  const after = lost();
  after.run(ticks(CONFIG.duel.resultDelay) + 1);
  after.game.leave();
  assert.equal(after.page.screen, 'title');
});

test('nothing moves in a computer fight while the page asks the player to turn the phone', () => {
  const { game, run, page } = alone();
  run(ticks(CONFIG.duel.countdown) + 20);
  const tick = game.state.tick;
  page.blocked = true;
  run(120);
  assert.equal(game.state.tick, tick);
  page.blocked = false;
  run(1);
  assert.equal(game.state.tick, tick + 1);
});

test('the same draws give the same fight: the computer fight is as repeatable as the simulation', () => {
  // draws: the wait, the computer's class, the seed of its play
  const play = seed => {
    const { game } = lost({ draws: [0.3, 0.6, seed] });
    return JSON.stringify([game.state.result, game.state.tick, game.state.fighters.map(f => [f.x, f.y, f.health, f.armor])]);
  };
  assert.equal(play(0.123), play(0.123));
  assert.notEqual(play(0.123), play(0.877), 'another seed, another fight');
});

test('a player without a name gets a guest name, as online; the computer keeps its own', () => {
  const { game } = alone({ profile: { classId: 'barbarian', name: '' }, draws: [0, 0.1234, 0, 0.5] });
  assert.match(game.view().me.name, /^Capy-\d{4}$/);
  assert.equal(game.view().foe.name, computerName);
  assert.equal(game.view().me.classId, 'barbarian');
});

test('a friend arena never brings the computer', () => {
  const { sockets, page, game, run } = setup();
  game.start('friend', { classId: 'knight', name: 'Hazel' });
  assert.equal(sockets[0].path, PATHS.newRoom);
  sockets[0].open();
  run(ticks(wait.max + grace + 5));
  assert.equal(page.screen, 'duel');
  assert.equal(game.view().computer, false);
  assert.equal(game.inspect().wait, null);
  assert.deepEqual(sockets[0].sent, []);
});
