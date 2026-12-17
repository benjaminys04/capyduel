// Topic 16: determinism and plain JSON state (SPEC 2.10 "The simulation is deterministic", 6.2 "State is plain JSON data").
// Inputs come from a seeded generator in the test (mulberry32), never from Math.random.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDuel, createTraining, setDummyArmor, step } from '../../src/core/sim.js';
import {
  assertPlainJson,
  assertSameJson,
  jsonCopy,
  makeWanderer,
  mulberry32,
  ofType,
} from './helpers.js';

/** Plays a training session with a seeded wanderer and records every input (and armor toggle) as a script. */
function recordTraining(seed, ticks, classId = 'knight') {
  const state = createTraining({ classId });
  const rng = mulberry32(seed);
  const player = makeWanderer(rng, 0, (s) => s.dummy);
  const script = [];
  const events = [];
  for (let tick = 1; tick <= ticks; tick += 1) {
    const toggle = rng() < 0.004;
    if (toggle) setDummyArmor(state, state.dummy.maxArmor === 0 ? 25 : 0);
    const inputs = jsonCopy({ 0: player(tick, state) });
    script.push({ toggle, inputs });
    events.push(...step(state, jsonCopy(inputs)));
  }
  return { state, script, events };
}

/** Replays a training script. `copyAt(tick)` true replaces the state by its JSON copy before that tick. */
function replayTraining(script, classId = 'knight', copyAt = () => false, check = () => {}) {
  let state = createTraining({ classId });
  const events = [];
  script.forEach(({ toggle, inputs }, i) => {
    if (copyAt(i + 1)) state = jsonCopy(state);
    if (toggle) setDummyArmor(state, state.dummy.maxArmor === 0 ? 25 : 0);
    events.push(...step(state, jsonCopy(inputs)));
    check(state, i + 1);
  });
  return { state, events };
}

function newDuel(classes, countdown) {
  return createDuel({ fighters: [{ classId: classes[0] }, { classId: classes[1] }], countdown });
}

function recordDuel(seed, ticks, classes = ['knight', 'barbarian'], countdown = 1.0) {
  const state = newDuel(classes, countdown);
  const rng = mulberry32(seed);
  const a = makeWanderer(rng, 0, (s) => s.fighters[1]);
  const b = makeWanderer(rng, 1, (s) => s.fighters[0]);
  const script = [];
  const events = [];
  for (let tick = 1; tick <= ticks; tick += 1) {
    const inputs = jsonCopy({ 0: a(tick, state), 1: b(tick, state) });
    script.push(inputs);
    events.push(...step(state, jsonCopy(inputs)));
  }
  return { state, script, events };
}

function replayDuel(script, classes = ['knight', 'barbarian'], countdown = 1.0, copyAt = () => false, check = () => {}) {
  let state = newDuel(classes, countdown);
  const events = [];
  script.forEach((inputs, i) => {
    if (copyAt(i + 1)) state = jsonCopy(state);
    events.push(...step(state, jsonCopy(inputs)));
    check(state, i + 1);
  });
  return { state, events };
}

test('6.2 two freshly created states are deep-equal (creation is deterministic)', () => {
  assert.deepStrictEqual(createTraining({ classId: 'knight' }), createTraining({ classId: 'knight' }));
  assert.deepStrictEqual(
    createDuel({ fighters: [{ classId: 'knight' }, { classId: 'barbarian' }] }),
    createDuel({ fighters: [{ classId: 'knight' }, { classId: 'barbarian' }] }),
  );
});

test('16 the scripted training sessions are eventful: they contain swings, hits, a break and a reset', () => {
  const { events, state } = recordTraining(1, 2400);
  assert.ok(ofType(events, 'swing').length >= 20, `swings: ${ofType(events, 'swing').length}`);
  assert.ok(ofType(events, 'hit').length >= 10, `hits: ${ofType(events, 'hit').length}`);
  assert.ok(ofType(events, 'dummyBroken').length >= 1, 'no break in the script');
  assert.ok(ofType(events, 'dummyReset').length >= 1, 'no reset in the script');
  assert.equal(state.tick, 2400);
});

test('16 the scripted duels are eventful: they contain the fight signal, swings, hits and usually a result', () => {
  let results = 0;
  let hits = 0;
  for (const seed of [11, 12, 13, 14]) {
    const { events, state } = recordDuel(seed, 2400);
    assert.equal(ofType(events, 'fight').length, 1);
    const swings = ofType(events, 'swing').length;
    assert.ok(swings >= 10 || (swings > 0 && state.result?.reason === 'ringout'),
      `seed ${seed}: only ${swings} swings without an early ring-out`);
    hits += ofType(events, 'hit').length;
    if (state.result) results += 1;
  }
  assert.ok(hits >= 20, `hits over four duels: ${hits}`);
  assert.ok(results >= 1, 'at least one scripted duel must reach a result');
});

for (const [seed, classId] of [
  [1, 'knight'],
  [2, 'barbarian'],
  [3, 'knight'],
]) {
  test(`2.10 determinism (training, ${classId}, seed ${seed}): replaying the same scripted inputs gives deep-equal events and state`, () => {
    const first = recordTraining(seed, 2400, classId);
    const second = replayTraining(first.script, classId);
    assert.deepStrictEqual(second.events, first.events);
    assert.deepStrictEqual(second.state, first.state);
    const third = replayTraining(first.script, classId);
    assert.deepStrictEqual(third.state, second.state);
  });
}

for (const [seed, classes] of [
  [11, ['knight', 'barbarian']],
  [12, ['barbarian', 'knight']],
  [13, ['knight', 'knight']],
  [14, ['barbarian', 'barbarian']],
]) {
  test(`2.10 determinism (duel, ${classes.join(' vs ')}, seed ${seed}): replaying the same scripted inputs gives deep-equal events and state`, () => {
    const first = recordDuel(seed, 2400, classes);
    const second = replayDuel(first.script, classes);
    assert.deepStrictEqual(second.events, first.events);
    assert.deepStrictEqual(second.state, first.state);
  });
}

test('2.10 determinism holds tick by tick: two training runs never differ at any tick', () => {
  const first = recordTraining(21, 1500);
  const snapshots = [];
  replayTraining(first.script, 'knight', () => false, (state) => snapshots.push(JSON.stringify(state)));
  replayTraining(first.script, 'knight', () => false, (state, tick) => {
    assert.equal(JSON.stringify(state), snapshots[tick - 1], `the runs differ after tick ${tick}`);
  });
});

test('6.2 the training state is plain JSON data after every tick (no undefined, NaN, functions or class instances)', () => {
  const first = recordTraining(31, 1500, 'barbarian');
  assertPlainJson(createTraining({ classId: 'barbarian' }));
  replayTraining(first.script, 'barbarian', () => false, (state, tick) => assertPlainJson(state, `state after tick ${tick}`));
  for (const e of first.events) assertPlainJson(e, `event ${e.type} of tick ${e.tick}`);
});

test('6.2 the duel state is plain JSON data after every tick, through the countdown, the fight and the result', () => {
  for (const seed of [11, 13]) {
    const first = recordDuel(seed, 2400, ['knight', 'knight']);
    replayDuel(first.script, ['knight', 'knight'], 1.0, () => false, (state, tick) => assertPlainJson(state, `state after tick ${tick}`));
    for (const e of first.events) assertPlainJson(e, `event ${e.type} of tick ${e.tick}`);
  }
});

test('6.2 a JSON round trip gives back an equal state at any moment of a session', () => {
  const first = recordTraining(41, 900);
  replayTraining(first.script, 'knight', () => false, (state, tick) => {
    if (tick % 37 === 0) assertSameJson(jsonCopy(state), state, `round trip after tick ${tick}`);
  });
});

for (const cut of [1, 137, 500, 1203]) {
  test(`6.2 a training state copied with JSON.parse(JSON.stringify()) before tick ${cut} continues identically`, () => {
    const first = recordTraining(51, 1800);
    const second = replayTraining(first.script, 'knight', (tick) => tick === cut);
    assertSameJson(second.events, first.events, 'events');
    assertSameJson(second.state, first.state, 'final state');
  });
}

for (const cut of [1, 60, 61, 333, 900]) {
  test(`6.2 a duel state copied with JSON.parse(JSON.stringify()) before tick ${cut} continues identically`, () => {
    const classes = ['knight', 'barbarian'];
    const first = recordDuel(61, 1800, classes);
    const second = replayDuel(first.script, classes, 1.0, (tick) => tick === cut);
    assertSameJson(second.events, first.events, 'events');
    assertSameJson(second.state, first.state, 'final state');
  });
}

test('6.2 a training session survives being copied through JSON before every single tick', () => {
  const first = recordTraining(71, 1500);
  const second = replayTraining(first.script, 'knight', () => true);
  assertSameJson(second.events, first.events, 'events');
  assertSameJson(second.state, first.state, 'final state');
});

test('6.2 a duel survives being copied through JSON before every single tick (mid-swing, mid-knockback, after the result)', () => {
  for (const [seed, classes] of [
    [81, ['knight', 'knight']],
    [82, ['barbarian', 'knight']],
  ]) {
    const first = recordDuel(seed, 1800, classes);
    const second = replayDuel(first.script, classes, 1.0, () => true);
    assertSameJson(second.events, first.events, `events (seed ${seed})`);
    assertSameJson(second.state, first.state, `final state (seed ${seed})`);
  }
});

test('2.10 the simulation keeps no hidden state between calls: two games stepped in turns equal the same games played one after the other', () => {
  const a = recordTraining(91, 800, 'knight');
  const b = recordDuel(92, 800, ['barbarian', 'knight']);
  let stateA = createTraining({ classId: 'knight' });
  const stateB = newDuel(['barbarian', 'knight'], 1.0);
  const eventsA = [];
  const eventsB = [];
  for (let i = 0; i < 800; i += 1) {
    if (a.script[i].toggle) setDummyArmor(stateA, stateA.dummy.maxArmor === 0 ? 25 : 0);
    eventsA.push(...step(stateA, jsonCopy(a.script[i].inputs)));
    eventsB.push(...step(stateB, jsonCopy(b.script[i])));
    if (i === 400) stateA = jsonCopy(stateA);
  }
  assertSameJson(eventsA, a.events, 'training events');
  assertSameJson(stateA, a.state, 'training state');
  assert.deepStrictEqual(eventsB, b.events);
  assert.deepStrictEqual(stateB, b.state);
});

test('2.10 the simulation uses no Math.random and no wall clock (Date, performance.now, process.hrtime, process.uptime)', () => {
  const first = recordTraining(101, 600);
  const duel = recordDuel(102, 900, ['barbarian', 'barbarian']);
  const RealDate = globalThis.Date;
  const original = { random: Math.random, hrtime: process.hrtime, uptime: process.uptime };
  const calls = [];
  const note = (name, value) => () => {
    calls.push(name);
    return value;
  };
  const hrtime = note('process.hrtime', [0, 0]);
  hrtime.bigint = note('process.hrtime.bigint', 0n);
  let trainingRun;
  let duelRun;
  Math.random = note('Math.random', 0.123);
  performance.now = note('performance.now', 0);
  process.hrtime = hrtime;
  process.uptime = note('process.uptime', 0);
  globalThis.Date = new Proxy(RealDate, {
    construct(target) {
      calls.push('new Date');
      return new target(0);
    },
    apply() {
      calls.push('Date()');
      return '';
    },
    get(target, key, receiver) {
      return key === 'now' ? note('Date.now', 0) : Reflect.get(target, key, receiver);
    },
  });
  try {
    trainingRun = replayTraining(first.script);
    duelRun = replayDuel(duel.script, ['barbarian', 'barbarian']);
  } finally {
    Math.random = original.random;
    delete performance.now;
    process.hrtime = original.hrtime;
    process.uptime = original.uptime;
    globalThis.Date = RealDate;
  }
  assert.deepStrictEqual(calls, [], 'the simulation called a random or clock function');
  assert.equal(typeof performance.now(), 'number', 'the test restored performance.now');
  assert.ok(Date.now() > 1e12 && new Date().getTime() > 1e12, 'the test restored Date');
  assert.deepStrictEqual(trainingRun.state, first.state);
  assert.deepStrictEqual(trainingRun.events, first.events);
  assert.deepStrictEqual(duelRun.state, duel.state);
  assert.deepStrictEqual(duelRun.events, duel.events);
});

test('2.10 the same state and the same inputs always give the same next state and events (one tick, 300 samples)', () => {
  const first = recordDuel(111, 900, ['knight', 'barbarian']);
  let state = newDuel(['knight', 'barbarian'], 1.0);
  first.script.forEach((inputs, i) => {
    if (i % 3 === 0) {
      const twinA = jsonCopy(state);
      const twinB = jsonCopy(state);
      const eventsA = step(twinA, jsonCopy(inputs));
      const eventsB = step(twinB, jsonCopy(inputs));
      assert.deepStrictEqual(eventsB, eventsA, `events differ for the same state and inputs (tick ${i + 1})`);
      assert.deepStrictEqual(twinB, twinA, `states differ for the same state and inputs (tick ${i + 1})`);
    }
    step(state, jsonCopy(inputs));
  });
  assertSameJson(state, first.state, 'final state');
});
