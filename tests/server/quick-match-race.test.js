// Quick Match from end to end without a browser (SPEC.md 8.4, 9.5): two real pages (the online controller), the real
// queue and real arenas, joined by a simulated network with delays. Time is a number advanced here.
// The question every test asks: after a search, is anybody left alone without a fight?
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { PATHS } from '../../src/net/protocol.js';
import { createOnline } from '../../src/client/online.js';
import { createLobby } from '../../server/lobby.js';
import { createRoom } from '../../server/room.js';

const { wait, grace } = CONFIG.computer;
const TICK = 1000 / CONFIG.tickRate;
const LOOK = 250; // ms between two looks of the queue at its line, as the worker schedules them

// reserve: ms the queue needs to open an arena. Every page has its own delays: `connect` (ms until a socket is open),
// `up` and `down` (ms a message travels to the server and back).
function world({ reserve = 100 } = {}) {
  let now = 0;
  let nextId = 0;
  let nextCode = 0;
  const due = []; // [time, order, action]
  let order = 0;
  const later = (ms, action) => due.push([now + ms, order++, action]);
  const ends = new Map(); // connection id -> { handlers, socket, down, server }
  const rooms = new Map(); // code -> arena
  const pages = [];
  const reservations = [];

  const send = (id, msg) => {
    const end = ends.get(id);
    const copy = structuredClone(msg);
    later(end.down, () => { if (end.socket.status === 'open') end.handlers.message(copy); });
  };
  const close = id => {
    const end = ends.get(id);
    end.server.disconnect(id, now);
    later(end.down, () => {
      if (end.socket.status === 'closed') return;
      end.socket.status = 'closed';
      end.handlers.close();
    });
  };
  const lobby = createLobby({
    send, close,
    openRoom: () => new Promise(resolve => {
      const code = 'ABCD' + (2 + nextCode++);
      reservations.push(code);
      later(reserve, () => {
        rooms.set(code, createRoom({ code, kind: 'quick', send, close, random: () => 0.0042 }));
        resolve(code);
      });
    }),
  });

  function page(name, { connect = 60, up = 30, down = 30, draw = 0, classId = 'knight' } = {}) {
    const sockets = [];
    const me = { name, screen: null, sockets, visible: true };
    function openSocket(path, handlers) {
      const id = nextId++;
      const server = path === PATHS.queue ? lobby : rooms.get(path.slice(PATHS.room.length));
      const socket = {
        path, id, status: 'connecting', sent: [], rtt: up + down,
        send(msg) {
          const text = JSON.stringify(msg);
          socket.sent.push(msg);
          later(up, () => { if (ends.has(id)) server.message(id, text, now); });
        },
        close() {
          if (socket.status === 'closed') return;
          socket.status = 'closed';
          later(up, () => { if (ends.delete(id)) server.disconnect(id, now); });
        },
      };
      sockets.push(socket);
      later(connect, () => {
        if (socket.status === 'closed') return;
        ends.set(id, { handlers, socket, down, server });
        server.connect(id, now, 'wnam');
        socket.status = 'open';
        handlers.open();
      });
      return socket;
    }
    me.game = createOnline({
      openSocket, inviteOrigin: 'http://localhost:8000',
      input: { frame: (x, y, aim) => ({ moveX: 0, moveY: 0, attack: false, roll: false, aim }), reset() {}, release() {} },
      debug: { record() {}, clearEvents() {} },
      visible: () => me.visible, blocked: () => false, now: () => now,
      random: () => draw,
      banner() {}, notify() {},
      show(id) {
        me.screen = id;
        if (id === 'title') me.game.close();
      },
    });
    me.search = () => me.game.start('quick', { classId, name });
    pages.push(me);
    return me;
  }

  // Runs the world up to a time: deliveries, the queue's looks, the arenas' ticks and the pages' frames.
  async function until(time) {
    while (now < time) {
      now = Math.min(time, Math.round((now + TICK) * 1000) / 1000);
      due.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      while (due.length && due[0][0] <= now + 1e-9) {
        due.shift()[2]();
        await null; // the queue goes on after an arena has been opened
        await null;
        due.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      }
      if (Math.floor(now / LOOK) !== Math.floor((now - TICK) / LOOK)) await lobby.tick(now);
      for (const arena of rooms.values()) arena.tick(now);
      for (const each of pages) each.game.advance();
    }
  }

  return { page, until, rooms, reservations, at: (ms, action) => later(ms - now, action), get now() { return now; } };
}

const fighting = page => ['countdown', 'fight'].includes(page.game.view().phase);
const live = page => page.game.view().computer === false && fighting(page) && page.game.view().foe !== null;
const computer = page => page.game.view().computer === true && fighting(page);

test('two players who search at the same time meet in one arena, and neither is given the computer', async () => {
  const w = world();
  const a = w.page('Ada');
  const b = w.page('Bo', { classId: 'barbarian' });
  a.search();
  w.at(1500, () => b.search());
  await w.until(20000);
  assert.ok(live(a) && live(b), 'both are in a live fight');
  assert.equal(a.game.view().foe.name, 'Bo');
  assert.equal(b.game.view().foe.name, 'Ada');
  assert.equal(a.game.inspect().code, b.game.inspect().code);
  assert.equal(w.reservations.length, 1);
  assert.equal(a.game.inspect().wait, null, 'the search is over');
});

test('a player alone gets the computer when their wait is over, and no arena is opened for it', async () => {
  const w = world();
  const a = w.page('Ada', { draw: 0.5 });
  a.search();
  const seconds = (wait.min + wait.max) / 2;
  await w.until(seconds * 1000 - 50);
  assert.equal(a.screen, 'queue');
  await w.until(seconds * 1000 + 400);
  assert.ok(computer(a), 'the computer stepped in within a look of the queue after the wait');
  assert.equal(w.reservations.length, 0);
});

// The trace from the review of phase 11. A's wait is 5 s. B arrives at 4.9 s and the queue pairs them, but the arena
// takes two seconds to open: A's page stops waiting at 7.0 s (wait + grace) and plays the computer; the queue's
// "matched" reaches both pages a moment later. Before the fix B sat in that arena alone for up to fifteen minutes.
test('a match announced after one page has stopped waiting leaves nobody alone: the other player gets the computer too', async () => {
  const w = world({ reserve: 2090 });
  const a = w.page('Ada', { connect: 100, draw: 0 });
  const b = w.page('Bo', { connect: 0, up: 0, draw: 0, classId: 'barbarian' });
  a.search();
  w.at(4900, () => b.search());
  await w.until(6980);
  assert.equal(a.screen, 'queue');
  assert.equal(b.screen, 'queue');
  await w.until(7010);
  assert.ok(computer(a), 'A waited 5 s and the grace, heard nothing, and plays the computer');
  await w.until(7200);
  assert.equal(w.reservations.length, 1);
  assert.equal(b.screen, 'duel');
  assert.equal(b.game.view().computer, false);
  assert.equal(b.game.view().notice, 'Waiting for your opponent…');
  assert.equal(a.sockets.length, 1, 'A never opens the arena');
  // B's own wait: 5 s from 4.9 s, and the grace.
  const cutoff = 4900 + (wait.min + grace) * 1000;
  await w.until(cutoff - 50);
  assert.equal(b.game.view().computer, false);
  await w.until(cutoff + 50);
  assert.ok(computer(b), 'B is not left waiting: the computer steps in at the end of B\'s own search');
  const arena = b.sockets[1];
  assert.equal(arena.path, PATHS.room + w.reservations[0]);
  assert.deepEqual(arena.sent.map(msg => msg.t), ['join', 'leave']);
  assert.equal(arena.status, 'closed');
  await w.until(20000);
  assert.ok(computer(a) || a.game.view().ended, 'A still plays the computer');
  assert.ok(computer(b) || b.game.view().ended, 'B still plays the computer');
  assert.equal(w.rooms.get(w.reservations[0]).size, 0, 'nobody is left in the arena');
});

test('a slow arena inside the grace still gives a live fight', async () => {
  const w = world({ reserve: 1400 });
  const a = w.page('Ada', { draw: 0 });
  const b = w.page('Bo', { draw: 0, classId: 'barbarian' });
  a.search();
  w.at(4800, () => b.search());
  await w.until(wait.min * 1000 + 300);
  assert.equal(a.screen, 'queue', 'the wait is over, the queue has said nothing yet, A still waits');
  await w.until(20000);
  assert.ok(live(a) && live(b), 'both are in a live fight');
  assert.equal(w.reservations.length, 1);
});

test('a player who leaves right after the match was announced does not strand the other one', async () => {
  const w = world();
  const a = w.page('Ada', { draw: 0 });
  const b = w.page('Bo', { draw: 0.5, classId: 'barbarian', connect: 400 });
  a.search();
  w.at(2000, () => b.search());
  // Ada closes the page the moment the queue's "matched" arrives (before she has sat down).
  await w.until(2000 + 400 + 30 + 100 + 30 + 5);
  assert.equal(a.screen, 'duel');
  assert.equal(a.game.inspect().you, null);
  a.game.close();
  const cutoff = 2000 + ((wait.min + wait.max) / 2 + grace) * 1000;
  await w.until(cutoff - 50);
  assert.equal(b.game.view().computer, false);
  assert.equal(b.game.view().notice, 'Waiting for your opponent…');
  await w.until(cutoff + 50);
  assert.ok(computer(b));
});

// A fight starts only in front of players who can see it (SPEC 8.3), so a matched player whose page is in another
// tab sits in the arena without asking for the fight. Nobody is kept waiting for him.
test('an opponent who is matched but not looking keeps nobody waiting: both get the computer, each at their own time', async () => {
  const w = world();
  const a = w.page('Ada', { draw: 0 });
  const b = w.page('Bo', { draw: 0, classId: 'barbarian' });
  b.visible = false; // Bo's page is in the background: he sits, but no countdown starts
  a.search();
  w.at(1000, () => b.search());
  await w.until(3000);
  assert.equal(a.game.view().foe.name, 'Bo');
  assert.equal(a.game.view().notice, 'Waiting for Bo to come back…');
  assert.equal(a.game.inspect().wait, wait.min, 'Bo sat down, but no fight has begun: Ada\'s search runs on');
  const cutoff = (wait.min + grace) * 1000;
  await w.until(cutoff - 50);
  assert.equal(a.game.view().computer, false);
  await w.until(cutoff + 50);
  assert.ok(computer(a), 'Ada plays the computer at the end of her own search');
  const arena = a.sockets[1];
  assert.deepEqual(arena.sent.map(msg => msg.t), ['join', 'ready', 'leave']);
  // Bo comes back long after his own search has run out: the arena is empty, and the computer steps in at once.
  await w.until(30000);
  assert.equal(b.game.view().computer, false);
  b.visible = true;
  b.game.visibility();
  await w.until(30100);
  assert.ok(computer(b), 'Bo plays the computer as soon as he is back');
  assert.equal(w.rooms.get(w.reservations[0]).size, 0, 'nobody is left in the arena');
});

test('an opponent who comes back to the page in time gets the live fight, even after his own search has run out', async () => {
  const w = world();
  const a = w.page('Ada', { draw: 0 });
  const b = w.page('Bo', { draw: 0, classId: 'barbarian' });
  a.visible = false; // Ada pressed Find match and looked at another tab
  a.search();
  // Bo arrives in the last moment of Ada's wait, is matched with her and waits for her.
  w.at(4900, () => b.search());
  await w.until(7500); // Ada's own search (5 s and the grace) ran out at 7.0 s
  assert.equal(b.game.view().notice, 'Waiting for Ada to come back…');
  a.visible = true;
  a.game.visibility();
  await w.until(8500);
  assert.ok(live(a) && live(b), 'both are in a live fight');
  assert.equal(a.game.view().foe.name, 'Bo');
  await w.until(20000);
  assert.equal(a.game.view().computer, false);
  assert.equal(b.game.view().computer, false);
});

test('a player whose opponent sits down and leaves again before any fight is told so, and gets the computer at the end of the search', async () => {
  const w = world();
  const a = w.page('Ada', { draw: 0 });
  const b = w.page('Bo', { draw: 0, classId: 'barbarian' });
  b.visible = false;
  a.search();
  w.at(1000, () => b.search());
  await w.until(3000);
  assert.equal(a.game.view().foe.name, 'Bo');
  b.game.close();
  await w.until(4000);
  const view = a.game.view();
  assert.equal(view.computer, false);
  assert.equal(view.notice, 'Your opponent left.');
  assert.equal(view.findNew, true);
  await w.until((wait.min + grace) * 1000 + 50);
  assert.ok(computer(a));
});
