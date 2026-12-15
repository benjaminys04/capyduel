// Rules that SPEC.md gained after the first review round, in sections 2.6, 2.10 and 6.2: neutralInput with a null
// aim, swingLength and R = max(0, ...), no Math.hypot, the createDuel argument checks, default names, and one read
// per frame field. Written from the spec by the reviewer of the unit tests (logs/T1-gaps.md), independent of the
// implementer. Tests marked [new rule] failed on the simulation as it was before the fix round.

import assert from 'node:assert/strict';
import test from 'node:test';
import { CONFIG } from '../../src/config.js';
import * as sim from '../../src/core/sim.js';
import { altConfig, frame, holdAttack, ofType, ticksOf, timing, trainingAt } from './helpers.js';

const { createDuel, createTraining, neutralInput, step, ticks } = sim;
const PAIR = [{ classId: 'knight' }, { classId: 'barbarian' }];

// ---- 6.2 neutralInput: aim null → tests/unit/00-api-state.test.js ---------------------------------------------------
// Replaces the two tests there that still expect aim: 0.

test('[new rule] 6.2 neutralInput returns { moveX: 0, moveY: 0, aim: null, attack: false }', () => {
  assert.deepStrictEqual(neutralInput(), { moveX: 0, moveY: 0, aim: null, attack: false });
});

test('[new rule] 6.2 a null aim keeps the facing: stepping with neutralInput() does not turn a fighter, live or in the countdown', () => {
  const training = createTraining({ classId: 'knight' });
  step(training, { 0: frame({ aim: 1.25 }) });
  for (let i = 0; i < 5; i += 1) step(training, { 0: neutralInput() });
  assert.strictEqual(training.fighters[0].aim, 1.25, 'live ticks');

  const duel = createDuel({ fighters: PAIR });
  for (let i = 0; i < 3; i += 1) step(duel, { 0: neutralInput(), 1: neutralInput() });
  assert.ok(duel.countdownLeft > 0, 'still in the countdown');
  assert.deepStrictEqual(duel.fighters.map((f) => f.aim), [0, Math.PI], 'both keep their spawn aim');
});

// ---- 2.6 swingLength and R = max(0, C − W − A) → tests/unit/03-swing-timing.test.js and 17-config-driven.test.js ---

test('[new rule] 2.6 swingLength(windupTicks, config) computes W + A + R: 36 for a player, 63 for the bot windup', () => {
  assert.equal(typeof sim.swingLength, 'function', 'sim.js must export swingLength');
  assert.equal(sim.swingLength(ticks(CONFIG.swing.windup), CONFIG), 36);
  assert.equal(sim.swingLength(ticks(CONFIG.bot.windup), CONFIG), 63);
  assert.equal(sim.swingLength(20, CONFIG), 20 + 6 + 21);
});

test('[new rule] 2.6 swingLength never lets R go below 0: with a 12-tick cooldown it returns W + A (config copy)', () => {
  assert.equal(typeof sim.swingLength, 'function', 'sim.js must export swingLength');
  const config = altConfig((c) => {
    c.swing.cooldown = 0.2; // 12 ticks, shorter than windup 9 + active 6
  });
  assert.equal(sim.swingLength(9, config), 15);
  assert.equal(sim.swingLength(36, config), 42);
  const exact = altConfig((c) => {
    c.swing.cooldown = 0.25; // 15 ticks: R is exactly 0
  });
  assert.equal(sim.swingLength(9, exact), 15);
});

test('[new rule] 2.6 fighter.swingTicks always comes from swingLength, in training and in a duel, for several config copies', () => {
  assert.equal(typeof sim.swingLength, 'function', 'sim.js must export swingLength');
  const copies = [
    CONFIG,
    altConfig((c) => { c.swing.cooldown = 0.2; }),
    altConfig((c) => { c.swing.cooldown = 0.1; }),
    altConfig((c) => { c.swing.cooldown = 1.2; c.swing.windup = 0.3; }),
    altConfig((c) => { c.swing.active = 0.4; }),
    altConfig((c) => { c.tickRate = 120; c.swing.cooldown = 0.2; }),
  ];
  for (const config of copies) {
    const fighters = [
      ...createTraining({ classId: 'barbarian' }, config).fighters,
      ...createDuel({ fighters: PAIR, countdown: 0 }, config).fighters,
    ];
    for (const fighter of fighters) {
      assert.equal(fighter.swingTicks, sim.swingLength(fighter.windupTicks, config));
      assert.ok(fighter.swingTicks >= fighter.windupTicks + ticks(config.swing.active, config), 'never shorter than windup + hit window');
    }
  }
});

test('[new rule] 2.6 a cooldown shorter than windup + hit window: the swing runs its whole windup and whole hit window and has no recover (config copy, 12-tick cooldown)', () => {
  const config = altConfig((c) => {
    c.swing.cooldown = 0.2;
  });
  const state = trainingAt('knight', -60, 0, { config });
  assert.equal(state.fighters[0].windupTicks, 9);
  assert.equal(state.fighters[0].swingTicks, 15);
  const events = [];
  const phases = [];
  for (let tick = 1; tick <= 45; tick += 1) {
    events.push(...step(state, { 0: holdAttack(0) }, config));
    phases.push(state.fighters[0].swing.phase);
  }
  const expected = [];
  for (let tick = 1; tick <= 45; tick += 1) expected.push((tick - 1) % 15 < 9 ? 'windup' : 'active');
  assert.deepStrictEqual(phases, expected, '9 windup ticks, 6 active ticks, never "recover"');
  assert.deepStrictEqual(ticksOf(events, 'swing'), [1, 16, 31]);
  assert.deepStrictEqual(ticksOf(events, 'hit'), [10, 25, 40]);
});

test('[new rule] 2.6 a swing can always hit: with a cooldown shorter than the windup itself the hit window still opens (config copy, 6-tick cooldown)', () => {
  const config = altConfig((c) => {
    c.swing.cooldown = 0.1;
  });
  assert.equal(timing(config).C, 6);
  const state = trainingAt('barbarian', -60, 0, { config });
  const events = [];
  for (let tick = 1; tick <= 40; tick += 1) events.push(...step(state, { 0: holdAttack(0) }, config));
  assert.deepStrictEqual(ticksOf(events, 'swing'), [1, 16, 31]);
  assert.deepStrictEqual(ofType(events, 'hit').map((h) => [h.tick, h.damage]), [[10, 15], [25, 15], [40, 15]]);
});

// ---- 2.10 no Math.hypot → tests/unit/16-determinism-plain-state.test.js (next to the Math.random test) --------------

test('[new rule] 2.10 the simulation never calls Math.hypot: creation, movement, bodies, the fence, hits and arcHit', () => {
  const original = Math.hypot;
  let calls = 0;
  const seen = { swing: 0, hit: 0, defeat: 0 };
  Math.hypot = (...args) => {
    calls += 1;
    return original(...args);
  };
  try {
    // Training: walk into the dummy while swinging, then run along the fence with an over-long move vector.
    const training = createTraining({ classId: 'knight' });
    for (let tick = 1; tick <= 400; tick += 1) {
      const input = tick <= 150 ? { moveX: 1, moveY: 0.2, aim: 0, attack: true } : { moveX: 3, moveY: -4, aim: 2, attack: tick % 50 === 0 };
      for (const e of step(training, { 0: input })) if (e.type in seen) seen[e.type] += 1;
    }
    // Duel: both walk into each other and trade blows until one falls, then the survivor walks to the fence.
    const duel = createDuel({ fighters: [{ classId: 'barbarian' }, { classId: 'barbarian' }], countdown: 0 });
    for (let tick = 1; tick <= 500; tick += 1) {
      const inputs = { 0: { moveX: 1, moveY: 0, aim: 0, attack: true }, 1: { moveX: -1, moveY: 0, aim: Math.PI, attack: tick > 20 } };
      for (const e of step(duel, inputs)) if (e.type in seen) seen[e.type] += 1;
    }
    sim.arcHit({ x: 0, y: 0, swing: { angle: 0 } }, { x: 50, y: 10, radius: 22 });
    sim.arcHit({ x: 0, y: 0, swing: { angle: 0 } }, { x: 10, y: 0, radius: 22 });
  } finally {
    Math.hypot = original;
  }
  assert.ok(seen.swing > 5 && seen.hit > 5 && seen.defeat >= 1, `the script must be eventful: ${JSON.stringify(seen)}`);
  assert.equal(calls, 0, `Math.hypot was called ${calls} times`);
});

// ---- 6.2 createDuel argument checks → tests/unit/15-input-sanitising.test.js ---------------------------------------

for (const [label, fighters] of [
  ['undefined', undefined],
  ['null', null],
  ['an empty array', []],
  ['an array of one entry', [{ classId: 'knight' }]],
  ['an array of three entries', [{ classId: 'knight' }, { classId: 'knight' }, { classId: 'barbarian' }]],
  ['an array-like object { 0, 1, length: 2 }', { 0: { classId: 'knight' }, 1: { classId: 'knight' }, length: 2 }],
  ['a string of two characters', 'ab'],
  ['a number', 2],
]) {
  test(`[new rule] 6.2 createDuel throws RangeError when fighters is ${label}`, () => {
    assert.throws(() => createDuel({ fighters }), RangeError);
    assert.throws(() => createDuel({ fighters, countdown: 0 }), RangeError);
  });
}

for (const [label, countdown] of [
  ['-1', -1],
  ['-0.001', -0.001],
  ['NaN', NaN],
  ['Infinity', Infinity],
  ['-Infinity', -Infinity],
  ['the string "3"', '3'],
  ['true', true],
  ['[1]', [1]],
  ['{}', {}],
]) {
  test(`[new rule] 6.2 createDuel throws RangeError for countdown ${label} (given, and not a finite number of at least 0)`, () => {
    assert.throws(() => createDuel({ fighters: PAIR, countdown }), RangeError);
  });
}

test('6.2 createDuel accepts every finite countdown of at least 0 and a countdown that is left out', () => {
  // Whether an explicit null counts as "given" is not decided by the sentence, so null is not asserted here.
  assert.equal(createDuel({ fighters: PAIR, countdown: 0 }).countdownLeft, 0);
  assert.equal(createDuel({ fighters: PAIR, countdown: 0.5 }).countdownLeft, 30);
  assert.equal(createDuel({ fighters: PAIR, countdown: 10 }).countdownLeft, 600);
  assert.equal(createDuel({ fighters: PAIR }).countdownLeft, ticks(CONFIG.duel.countdown));
  assert.equal(createDuel({ fighters: PAIR, countdown: undefined }).countdownLeft, ticks(CONFIG.duel.countdown));
});

// ---- 6.2 names → tests/unit/00-api-state.test.js -------------------------------------------------------------------

for (const [label, name] of [
  ['null', null],
  ['the number 42', 42],
  ['true', true],
  ['an object', { first: 'Ada' }],
  ['an array', ['Ada']],
  ['a function', () => 'Ada'],
]) {
  test(`[new rule] 6.2 a name that is ${label} becomes the default name: "You" in training, the class name in a duel`, () => {
    const training = createTraining({ classId: 'barbarian', name });
    assert.strictEqual(training.fighters[0].name, 'You');
    const duel = createDuel({ fighters: [{ classId: 'knight', name }, { classId: 'barbarian', name }] });
    assert.deepStrictEqual(duel.fighters.map((f) => f.name), [CONFIG.classes.knight.name, CONFIG.classes.barbarian.name]);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(training)), training, 'the state is plain JSON');
    assert.deepStrictEqual(JSON.parse(JSON.stringify(duel)), duel, 'the state is plain JSON');
  });
}

test('6.2 a name that is a string is kept as it is, the empty string included', () => {
  for (const name of ['Ada', '', ' ', 'You', '42']) {
    assert.strictEqual(createTraining({ classId: 'knight', name }).fighters[0].name, name);
    const duel = createDuel({ fighters: [{ classId: 'knight', name }, { classId: 'barbarian' }] });
    assert.strictEqual(duel.fighters[0].name, name);
    assert.strictEqual(duel.fighters[1].name, CONFIG.classes.barbarian.name);
  }
});

// ---- 6.2 "step reads each field of a frame once" → tests/unit/15-input-sanitising.test.js --------------------------

// A frame whose four fields are getters. answers[field] is the list of values returned on the first, second, …
// read (the last one repeats); reads[field] counts the reads.
function countingFrame(answers) {
  const reads = { moveX: 0, moveY: 0, aim: 0, attack: 0 };
  const input = {};
  for (const field of Object.keys(reads)) {
    Object.defineProperty(input, field, {
      enumerable: true,
      get() {
        const list = answers[field];
        const value = list[Math.min(reads[field], list.length - 1)];
        reads[field] += 1;
        return value;
      },
    });
  }
  return { input, reads };
}

for (const [label, answers] of [
  ['a full frame', { moveX: [1], moveY: [0.5], aim: [1], attack: [true] }],
  ['attack given as 1', { moveX: [0], moveY: [0], aim: [0], attack: [1] }],
  ['a frame of garbage', { moveX: ['x'], moveY: [NaN], aim: [null], attack: ['yes'] }],
]) {
  test(`[new rule] 6.2 step reads each field of a frame once on a live tick (${label})`, () => {
    const state = createTraining({ classId: 'knight' });
    const { input, reads } = countingFrame(answers);
    step(state, { 0: input });
    assert.deepStrictEqual(reads, { moveX: 1, moveY: 1, aim: 1, attack: 1 });
  });

  test(`[new rule] 6.2 step reads no field of a frame twice on a countdown tick (${label})`, () => {
    const state = createDuel({ fighters: PAIR });
    const { input, reads } = countingFrame(answers);
    step(state, { 0: input });
    assert.equal(reads.aim, 1, 'aim');
    assert.equal(reads.attack, 1, 'attack');
    assert.ok(reads.moveX <= 1 && reads.moveY <= 1, `move fields: ${JSON.stringify(reads)}`);
  });
}

test('[new rule] 6.2 one read per field: a field that answers differently on a second read cannot slip past the sanitising', () => {
  // Each field gives a good value on the first read and garbage afterwards. With one read per field the tick is
  // an ordinary one: a full step along +x, aim 0.5, a swing along 0.5. With a second read the garbage would be
  // used after the first value had passed the check (a NaN position or aim in the state, or a lost attack).
  const state = createTraining({ classId: 'knight' });
  const { x, y } = state.fighters[0];
  const { input } = countingFrame({ moveX: [1, NaN], moveY: [0, Infinity], aim: [0.5, NaN], attack: [1, 'yes'] });
  const events = step(state, { 0: input });
  const fighter = state.fighters[0];
  assert.deepStrictEqual(events.map((e) => e.type), ['swing'], 'attack 1 was read once and counts');
  assert.strictEqual(events[0].angle, 0.5);
  assert.strictEqual(fighter.aim, 0.5);
  assert.ok(Math.abs(fighter.x - (x + (CONFIG.fighter.moveSpeed * CONFIG.fighter.swingMoveFactor) / CONFIG.tickRate)) < 1e-9, `x = ${fighter.x}`);
  assert.strictEqual(fighter.y, y);
  assert.strictEqual(fighter.attackHeld, true);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(state)), state, 'no NaN reached the state');
});
