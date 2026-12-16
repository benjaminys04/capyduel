// The network's share of the delay, measured from this computer without a browser (SPEC 9.9).
// A report, with no pass mark. It opens a few arenas, so do not run it in a loop against the live site.
//   node tools/net-probe.mjs [--base https://capyduel.com] [--arenas 6] [--matches 6] [--quick-wait 0] [--fight 20]
// --quick-wait: seconds the first player waits in the queue before the second joins (does its spot keep its place?).
// 1. edge: round trips to the Worker alone (GET /api/health on one kept connection).
// 2. friend arenas: the ping of N new arenas, each over four separate connections at the same time. The shortest
//    of the four says where the arena was placed; the spread between the four is the route of the connection.
// 3. quick arenas: the same for N Quick Match arenas, each created through the lobby for two players from here.
// 4. fight: two scripted players in one arena. How evenly snapshots arrive, and how long a press waits for its
//    answer (the snapshot that reports the swing) beyond the ping. The players' frame clock runs a quarter of a
//    percent slow, so that in 20 s a press meets every phase of the server's tick about three times.
import { performance } from 'node:perf_hooks';
import { CONFIG } from '../src/config.js';
import { PATHS, PROTOCOL_VERSION } from '../src/net/protocol.js';

const args = process.argv.slice(2);
const arg = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const base = arg('--base', 'http://127.0.0.1:8787').replace(/\/$/, '');
const arenas = Number(arg('--arenas', 6));
const matches = Number(arg('--matches', 6));
const fightSeconds = Number(arg('--fight', 20));
const quickWait = Number(arg('--quick-wait', 0));
const versions = { v: PROTOCOL_VERSION, cv: CONFIG.version };
const frameMs = 1000 / CONFIG.tickRate;
// One fixed phase between a player's frames and the server's ticks would decide the whole result (a press waits
// for the next tick: anything from nothing to a whole tick). A real page has some phase or other in every fight.
const stepMs = frameMs * 1.0025;
const now = () => performance.now();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const round = value => Math.round(value * 10) / 10;

function summary(list) {
  if (!list.length) return null;
  const sorted = list.slice().sort((a, b) => a - b);
  const at = share => sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))];
  const mean = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;
  return {
    n: sorted.length, shortest: round(sorted[0]), p10: round(at(0.1)), median: round(at(0.5)), mean: round(mean),
    p90: round(at(0.9)), p99: round(at(0.99)), longest: round(sorted.at(-1)),
  };
}

function open(path) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(base.replace(/^http/, 'ws') + path);
    const listeners = new Set();
    const connection = {
      send: message => ws.send(JSON.stringify(message)),
      on(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      // The next message of this type that passes the test.
      until(type, test = () => true, ms = 15000) {
        return new Promise((found, failed) => {
          const timer = setTimeout(() => failed(new Error(`no ${type} from ${path} within ${ms} ms`)), ms);
          const off = connection.on(message => {
            if (message.t === 'error') failed(new Error(`${path}: ${message.code}`));
            if (message.t !== type || !test(message)) return;
            clearTimeout(timer);
            off();
            found(message);
          });
        });
      },
      close() {
        try {
          ws.close();
        } catch {
          // Already closed.
        }
      },
    };
    ws.onopen = () => resolve(connection);
    ws.onerror = () => reject(new Error('could not connect to ' + path));
    ws.onmessage = event => {
      const at = now();
      const message = JSON.parse(event.data);
      for (const listener of [...listeners]) listener(message, at);
    };
  });
}

// The server's first `room` message cannot arrive before the listener is in place: `open` resolves in the
// socket's own open event, and a message is a later event.
async function openRoom(path) {
  const connection = await open(path);
  return { connection, room: await connection.until('room') };
}

async function ping(connection, count = 15, gap = 70) {
  const samples = [];
  const off = connection.on((message, at) => {
    if (message.t === 'pong') samples.push(at - message.c);
  });
  for (let i = 0; i < count; i++) {
    connection.send({ t: 'ping', c: now() });
    await sleep(gap);
  }
  await sleep(400);
  off();
  return samples;
}

async function edge() {
  const times = [];
  let colo = null;
  let body = null;
  for (let i = 0; i < 21; i++) {
    const start = now();
    const response = await fetch(base + PATHS.health);
    body = await response.json();
    times.push(now() - start);
    colo = response.headers.get('cf-ray')?.split('-')[1] ?? null;
  }
  return { edge: colo, health: body, roundTripMs: summary(times.slice(1)) }; // the first also opens the connection
}

// Four connections to one arena, pinged at the same moment, so that a bad second on this network hits all alike.
async function arenaPing(first, code) {
  const others = [];
  for (let i = 0; i < 3; i++) others.push((await openRoom(PATHS.room + code)).connection);
  const all = [first, ...others];
  const shortest = (await Promise.all(all.map(connection => ping(connection)))).map(samples => summary(samples).shortest);
  for (const connection of all.reverse()) connection.close();
  return { nearest: Math.min(...shortest), connections: shortest };
}

async function friendArenas() {
  const list = [];
  for (let i = 0; i < arenas; i++) {
    const asked = now();
    const { connection, room } = await openRoom(PATHS.newRoom);
    const openMs = round(now() - asked); // from asking for an arena until it says its code
    list.push({ openMs, ...await arenaPing(connection, room.code) });
    await sleep(900);
  }
  return list;
}

async function quickArenas() {
  const list = [];
  for (let i = 0; i < matches; i++) {
    const a = await open(PATHS.queue);
    a.send({ t: 'queue', ...versions });
    // The first player's pings keep the queue socket alive while it waits.
    for (let waited = 0; waited < quickWait; waited++) {
      a.send({ t: 'ping', c: now() });
      await sleep(1000);
    }
    const dialled = now();
    const b = await open(PATHS.queue);
    const openMs = round(now() - dialled); // until the queue's socket is open
    const matched = Promise.all([a.until('matched', undefined, 30000), b.until('matched', undefined, 30000)]);
    const asked = now();
    b.send({ t: 'queue', ...versions });
    const [{ code }] = await matched;
    const matchMs = now() - asked;
    a.close();
    b.close();
    const { connection } = await openRoom(PATHS.room + code);
    list.push({ openMs, matchMs: round(matchMs), ...await arenaPing(connection, code) });
    await sleep(1500);
  }
  return list;
}

// One scripted player: a frame about every 1/60 s (stepMs) from the first snapshot on, and a one-frame attack
// press now and then.
function player(connection, you, log) {
  let sequence = 0;
  let started = null;
  let frames = 0;
  let nextPress = Infinity;
  let live = false;
  let stopped = false;
  const presses = []; // { at } of presses whose swing has not been reported yet

  function frame() {
    if (stopped) return;
    const press = live && now() >= nextPress;
    if (press) {
      nextPress = now() + 800 + Math.random() * 400;
      presses.push({ at: now() });
    }
    connection.send({ t: 'in', s: ++sequence, f: [[0, 0, 0, press ? 1 : 0, 0]] });
    frames++;
    setTimeout(frame, Math.max(0, started + frames * stepMs - now()));
  }

  connection.on((message, at) => {
    if (message.t !== 'snap') return;
    log.snaps.push({ at, k: message.k, q: message.q, cd: message.cd });
    if (started === null) {
      started = now();
      frame();
    }
    if (!live && message.cd === 0) {
      live = true;
      log.liveAt ??= at;
      nextPress = now() + 300 + Math.random() * 600 + you * 450;
    }
    for (const event of message.ev) {
      if (event.type !== 'swing' || event.id !== you || !presses.length) continue;
      log.answers.push(at - presses.shift().at);
    }
  });
  return { stop() { stopped = true; } };
}

async function fight() {
  const first = await openRoom(PATHS.newRoom);
  const a = first.connection;
  const seated = a.until('room', room => room.you === 0);
  a.send({ t: 'join', ...versions, name: 'Probe A', classId: 'knight' });
  const { code } = await seated;
  const { connection: b } = await openRoom(PATHS.room + code);
  const both = [a, b].map(connection => connection.until('room', room => room.seats.every(Boolean)));
  b.send({ t: 'join', ...versions, name: 'Probe B', classId: 'barbarian' });
  await Promise.all(both);
  const logs = [{ snaps: [], answers: [], pings: [] }, { snaps: [], answers: [], pings: [] }];
  const players = [player(a, 0, logs[0]), player(b, 1, logs[1])];
  const pingers = [a, b].map((connection, index) => {
    const off = connection.on((message, at) => {
      if (message.t === 'pong') logs[index].pings.push(at - message.c);
    });
    const timer = setInterval(() => connection.send({ t: 'ping', c: now() }), 250);
    return () => {
      clearInterval(timer);
      off();
    };
  });
  // A second, idle arena, pinged all through the fight: a stall that shows here too is this computer's network.
  const { connection: idle } = await openRoom(PATHS.newRoom);
  const control = [];
  idle.on((message, at) => {
    if (message.t === 'pong') control.push({ sent: message.c, ms: at - message.c });
  });
  const controlTimer = setInterval(() => idle.send({ t: 'ping', c: now() }), 100);
  const started = Promise.all([a.until('start'), b.until('start')]);
  a.send({ t: 'ready' });
  b.send({ t: 'ready' });
  await started;
  await sleep((CONFIG.duel.countdown + fightSeconds) * 1000);
  for (const each of players) each.stop();
  for (const stop of pingers) stop();
  clearInterval(controlTimer);
  a.send({ t: 'leave' });
  await sleep(200);
  a.close();
  b.close();
  idle.close();

  return logs.map(({ snaps, answers, pings, liveAt }, index) => {
    const during = snaps.filter(snap => snap.at >= liveAt);
    const gaps = during.slice(1).map((snap, i) => snap.at - during[i].at);
    const seconds = (during.at(-1).at - during[0].at) / 1000;
    const rtt = summary(pings);
    const waits = answers.map(answer => answer - rtt.median);
    return {
      player: index === 0 ? 'A (knight)' : 'B (barbarian)',
      snapshots: during.length, perSecond: round((during.length - 1) / seconds),
      skippedTicks: during.slice(1).filter((snap, i) => snap.k !== during[i].k + 1).length,
      gapMs: summary(gaps),
      gapsOver: { '25 ms': gaps.filter(gap => gap > 25).length, '34 ms': gaps.filter(gap => gap > 34).length,
        '50 ms': gaps.filter(gap => gap > 50).length, '100 ms': gaps.filter(gap => gap > 100).length },
      // Every wait of more than 60 ms for a snapshot, with the slowest ping of the idle arena sent during that wait.
      // A stall that both players report after the same tick is the server's or the shared way; one alone is that
      // player's connection.
      stalls: during.slice(1).map((snap, i) => ({ from: during[i].at, to: snap.at, tick: during[i].k }))
        .filter(gap => gap.to - gap.from > 60)
        .map(gap => ({
          afterTick: gap.tick,
          gapMs: round(gap.to - gap.from),
          idleArenaPingMs: round(Math.max(0, ...control.filter(c => c.sent >= gap.from - 100 && c.sent <= gap.to).map(c => c.ms))),
        })),
      idleArenaPingMs: index === 0 ? summary(control.map(c => c.ms)) : undefined,
      queueEmptyShare: round(during.filter(snap => snap.q === 0).length / during.length),
      pingMs: rtt,
      pressToAnswerMs: summary(answers),
      waitBeyondPingMs: summary(waits),
    };
  });
}

// How the arenas of one kind lie: the nearest connection of each (where it was placed), and all connections.
function placed(list) {
  return {
    nearestMs: summary(list.map(arena => arena.nearest)),
    anyConnectionMs: summary(list.flatMap(arena => arena.connections)),
    arenas: list.map(arena => arena.connections.join(' ')),
    openMs: summary(list.map(arena => arena.openMs)),
    ...(list[0]?.matchMs === undefined ? {} : { matchMs: summary(list.map(arena => arena.matchMs)) }),
  };
}

const report = { base, at: new Date().toISOString() };
report.edge = await edge();
if (arenas) report.friendArenas = placed(await friendArenas());
if (matches) report.quickArenas = placed(await quickArenas());
if (fightSeconds) report.fight = await fight();
console.log(JSON.stringify(report, null, 1));
process.exit(0);
