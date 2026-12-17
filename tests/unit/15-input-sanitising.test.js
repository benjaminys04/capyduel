// Topic 15: input frames and their sanitising (SPEC 6.2 "Input frame" and "Sanitising", 2.5 step 1),
// and the RangeError rules of createTraining / createDuel (SPEC 6.2).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { createDuel, createTraining } from '../../src/core/sim.js';
import {
  assertAngle,
  assertClose,
  assertPlainJson,
  duelAt,
  frame,
  ofType,
  radial,
  runTicks,
  timing,
  trainingAt,
  wrapAngle,
} from './helpers.js';

const T = timing();
const STEP = CONFIG.fighter.moveSpeed / CONFIG.tickRate;
const SPAWN = CONFIG.training.playerSpawn;

function label(value) {
  if (typeof value === 'string') return `the string ${JSON.stringify(value)}`;
  if (typeof value === 'number') return Object.is(value, -0) ? '-0' : String(value);
  if (value === undefined) return 'undefined';
  if (Array.isArray(value)) return `the array ${JSON.stringify(value)}`;
  if (value !== null && typeof value === 'object') return `the object ${JSON.stringify(value)}`;
  return String(value);
}

/** One tick from the training spawn with `input` for fighter 0; returns the state and the displacement. */
function oneTick(input, prepare) {
  const state = createTraining({ classId: 'knight' });
  if (prepare) prepare(state);
  const before = { x: state.fighters[0].x, y: state.fighters[0].y };
  const events = runTicks(state, 1, { 0: input });
  const f = state.fighters[0];
  return { state, f, events, dx: f.x - before.x, dy: f.y - before.y };
}

// ---- missing frames -----------------------------------------------------------------------------

test('6.2 a missing frame means no movement, keep the aim, attack released', () => {
  const state = createTraining({ classId: 'knight' });
  runTicks(state, 1, { 0: frame({ aim: 1.2, attack: false, moveX: -1 }) });
  const before = { x: state.fighters[0].x, y: state.fighters[0].y };
  for (let i = 0; i < 5; i += 1) {
    const events = runTicks(state, 1, {});
    const f = state.fighters[0];
    assert.deepStrictEqual(events, []);
    assertClose(f.x, before.x, 0, 'x');
    assertClose(f.y, before.y, 0, 'y');
    assertAngle(f.aim, 1.2, 'aim is kept');
    assert.strictEqual(f.attackHeld, false);
    assert.strictEqual(f.moving, false);
    assertClose(f.vx, 0, 0, 'vx');
  }
});

test('6.2 a frame given as undefined is a missing frame', () => {
  const state = createTraining({ classId: 'knight' });
  runTicks(state, 1, { 0: frame({ aim: -0.7 }) });
  const events = runTicks(state, 3, { 0: undefined });
  assert.deepStrictEqual(events, []);
  assertAngle(state.fighters[0].aim, -0.7, 'aim is kept');
  assertClose(state.fighters[0].x, SPAWN.x, 0, 'x');
});

test('6.2 a frame given as null is treated as a missing frame', () => {
  const state = createTraining({ classId: 'knight' });
  runTicks(state, 1, { 0: frame({ aim: -0.7 }) });
  const events = runTicks(state, 3, { 0: null });
  assert.deepStrictEqual(events, []);
  assertAngle(state.fighters[0].aim, -0.7, 'aim is kept');
  assertClose(state.fighters[0].x, SPAWN.x, 0, 'x');
});

test('6.2 a missing frame releases attack: the next attack frame is a new press', () => {
  const state = createTraining({ classId: 'knight' });
  const held = { 0: frame({ attack: true }) };
  runTicks(state, 20, held);
  assert.strictEqual(state.fighters[0].attackHeld, true);
  assert.equal(state.fighters[0].bufferLeft, 0, 'holding sets no new buffer');
  runTicks(state, 1, {});
  assert.strictEqual(state.fighters[0].attackHeld, false, 'attack released by the missing frame');
  runTicks(state, 1, held);
  assert.equal(state.fighters[0].bufferLeft, T.BUFFER, 'the attack after the gap is a press (the fighter is still mid-swing)');
});

test('6.2 a missing frame does not start a swing even right after attack was held', () => {
  const state = createTraining({ classId: 'knight' });
  runTicks(state, T.L, { 0: frame({ attack: true }) });
  const events = runTicks(state, 1, {});
  assert.deepStrictEqual(events, [], 'the next tick is the ready tick, but attack counts as released');
  assert.equal(state.fighters[0].swing.count, 1);
});

test('6.2 in a duel a missing frame affects only that fighter', () => {
  const state = duelAt('knight', 'barbarian', { ax: -100, bx: 100 });
  runTicks(state, 10, { 1: frame({ aim: 2, moveY: 1 }) });
  assertClose(state.fighters[0].x, -100, 0, 'fighter 0 x');
  assertClose(state.fighters[0].y, 0, 0, 'fighter 0 y');
  assertAngle(state.fighters[0].aim, 0, 'fighter 0 keeps the aim it had');
  assertClose(state.fighters[1].y, 10 * STEP, 1e-9, 'fighter 1 y');
  assertAngle(state.fighters[1].aim, 2, 'fighter 1 aim');
});

test('6.2 inputs may be an array indexed by fighter id', () => {
  const state = duelAt('knight', 'barbarian', { ax: -100, bx: 100 });
  runTicks(state, 4, [frame({ aim: 0, moveY: -1 }), frame({ aim: Math.PI, moveY: 1 })]);
  assertClose(state.fighters[0].y, -4 * STEP, 1e-9, 'fighter 0 y');
  assertClose(state.fighters[1].y, 4 * STEP, 1e-9, 'fighter 1 y');
});

test('6.2 frames for unknown ids and unknown fields in a frame are ignored', () => {
  const state = createTraining({ classId: 'knight' });
  const events = runTicks(state, 5, {
    0: { moveX: 0, moveY: 1, aim: 0.5, attack: false, extra: 'x', dash: true },
    1: frame({ attack: true, moveX: 1 }),
    7: frame({ attack: true }),
    dummy: frame({ attack: true, moveX: 1 }),
  });
  assert.deepStrictEqual(events, []);
  assertClose(state.fighters[0].y, 5 * STEP, 1e-9, 'y');
  assert.equal(state.fighters.length, 1);
  assert.deepStrictEqual({ x: state.dummy.x, y: state.dummy.y }, { x: 0, y: 0 });
  assertPlainJson(state);
});

test('6.2 a frame with only some fields: absent numbers count as 0 / "keep the aim", absent attack as released', () => {
  const state = createTraining({ classId: 'knight' });
  runTicks(state, 1, { 0: frame({ aim: 0.9 }) });
  const events = runTicks(state, 1, { 0: { attack: true } });
  assert.deepStrictEqual(events.map((e) => e.type), ['swing']);
  assertAngle(events[0].angle, 0.9, 'the swing uses the aim that was kept');
  assertClose(state.fighters[0].x, SPAWN.x, 0, 'x');
  const other = createTraining({ classId: 'knight' });
  runTicks(other, 3, { 0: { moveY: 1 } });
  assertClose(other.fighters[0].y, 3 * STEP, 1e-9, 'y');
  assert.strictEqual(other.fighters[0].attackHeld, false);
  assertAngle(other.fighters[0].aim, SPAWN.aim, 'aim');
});

// ---- move numbers -------------------------------------------------------------------------------

const BAD_NUMBERS = [NaN, Infinity, -Infinity, '1', 'abc', '', null, undefined, true, false, { x: 1 }, [1]];

for (const bad of BAD_NUMBERS) {
  test(`6.2 moveX = ${label(bad)} is not a finite number and becomes 0`, () => {
    const alone = oneTick({ moveX: bad, moveY: 0, aim: 0, attack: false });
    assertClose(alone.dx, 0, 0, 'dx with moveY 0');
    assertClose(alone.dy, 0, 0, 'dy with moveY 0');
    assert.strictEqual(alone.f.moving, false, 'the sanitised vector is zero');
    assertPlainJson(alone.state);

    const withY = oneTick({ moveX: bad, moveY: 1, aim: 0, attack: false });
    assertClose(withY.dx, 0, 1e-12, 'dx with moveY 1');
    assertClose(withY.dy, STEP, 1e-9, 'dy with moveY 1: the good component keeps its full length');
    assertPlainJson(withY.state);
  });

  test(`6.2 moveY = ${label(bad)} is not a finite number and becomes 0`, () => {
    const alone = oneTick({ moveX: 0, moveY: bad, aim: 0, attack: false });
    assertClose(alone.dx, 0, 0, 'dx with moveX 0');
    assertClose(alone.dy, 0, 0, 'dy with moveX 0');
    assert.strictEqual(alone.f.moving, false);
    assertPlainJson(alone.state);

    const withX = oneTick({ moveX: -1, moveY: bad, aim: 0, attack: false });
    assertClose(withX.dx, -STEP, 1e-9, 'dx with moveX −1');
    assertClose(withX.dy, 0, 1e-12, 'dy with moveX −1');
    assertPlainJson(withX.state);
  });
}

// ---- move length --------------------------------------------------------------------------------

test('6.2 a move vector longer than 1 is divided by its length: (5, 1) moves at 11.3°, not 45°', () => {
  const { dx, dy } = oneTick(frame({ moveX: 5, moveY: 1 }));
  const length = Math.hypot(5, 1);
  assertClose(dx, (STEP * 5) / length, 1e-9, 'dx');
  assertClose(dy, (STEP * 1) / length, 1e-9, 'dy');
  assertClose(Math.hypot(dx, dy), STEP, 1e-9, 'step length');
  const degrees = (Math.atan2(dy, dx) * 180) / Math.PI;
  assertClose(degrees, 11.3099, 1e-3, 'direction in degrees');
  assert.ok(Math.abs(degrees - 45) > 30, 'a per-component clamp would give 45°');
});

for (const [mx, my] of [
  [3, 4],
  [-10, 0],
  [0, -2.5],
  [1, 1],
  [1, 0.5],
  [-1.2, 0.9],
  [1000, -1],
  [1.0001, 0],
]) {
  test(`6.2 move (${mx}, ${my}) is longer than 1: one full step along its own direction`, () => {
    const { dx, dy } = oneTick(frame({ moveX: mx, moveY: my }));
    const length = Math.hypot(mx, my);
    assertClose(dx, (STEP * mx) / length, 1e-9, 'dx');
    assertClose(dy, (STEP * my) / length, 1e-9, 'dy');
  });
}

for (const [mx, my] of [
  [0.6, 0.6],
  [0.5, 0],
  [-0.3, 0.4],
  [0, 1],
  [0.6, -0.8],
  [0.01, 0.02],
]) {
  test(`6.2 move (${mx}, ${my}) is not longer than 1 and is used as it is`, () => {
    const { dx, dy, f } = oneTick(frame({ moveX: mx, moveY: my }));
    assertClose(dx, STEP * mx, 1e-9, 'dx');
    assertClose(dy, STEP * my, 1e-9, 'dy');
    assert.strictEqual(f.moving, true);
  });
}

test('6.2 no move vector, however large, moves a fighter more than one step per tick', () => {
  const vectors = [
    [1e6, 1e6],
    [-1e12, 3],
    [1e150, -1e150],
    [1e308, 1e308],
    [Number.MAX_VALUE, 0],
    [5e-324, 0],
    [2, 2],
  ];
  for (const [mx, my] of vectors) {
    const { dx, dy, state } = oneTick(frame({ moveX: mx, moveY: my }));
    assert.ok(Number.isFinite(dx) && Number.isFinite(dy), `(${mx}, ${my}) gave a non-finite position`);
    assert.ok(Math.hypot(dx, dy) <= STEP + 1e-9, `(${mx}, ${my}) moved ${Math.hypot(dx, dy)} wu in one tick`);
    assertPlainJson(state);
  }
});

test('6.2 a finite move vector whose length is beyond the floating-point range still moves one full step along its direction', () => {
  // SPEC 6.2 scales by the larger component first to avoid overflow in the length.
  const big = Number.MAX_VALUE;
  for (const [mx, my, ux, uy] of [
    [big, big, Math.SQRT1_2, Math.SQRT1_2],
    [-big, big, -Math.SQRT1_2, Math.SQRT1_2],
    [1.5e308, -1.5e308, Math.SQRT1_2, -Math.SQRT1_2],
    [big, big / 2, 2 / Math.sqrt(5), 1 / Math.sqrt(5)],
  ]) {
    const { dx, dy, f } = oneTick(frame({ moveX: mx, moveY: my }));
    assertClose(dx, STEP * ux, 1e-9, `(${mx}, ${my}): dx`);
    assertClose(dy, STEP * uy, 1e-9, `(${mx}, ${my}): dy`);
    assert.strictEqual(f.moving, true);
  }
});

test('6.2 huge move vectors whose length is still a finite number keep their direction: (1e308, 1e308) moves 3.5 wu at 45°', () => {
  for (const [mx, my] of [
    [1e308, 1e308],
    [1e150, -1e150],
    [-1e12, 3],
    [Number.MAX_VALUE, 0],
    [0, -Number.MAX_VALUE],
  ]) {
    const { dx, dy } = oneTick(frame({ moveX: mx, moveY: my }));
    const length = Math.hypot(mx, my);
    assert.ok(Number.isFinite(length));
    assertClose(dx, STEP * (mx / length), 1e-9, `(${mx}, ${my}): dx`);
    assertClose(dy, STEP * (my / length), 1e-9, `(${mx}, ${my}): dy`);
  }
});

// ---- aim ----------------------------------------------------------------------------------------

for (const bad of [NaN, Infinity, -Infinity, '2', '', null, undefined, true, { a: 1 }, [2]]) {
  test(`6.2 aim = ${label(bad)} is not a finite number: the fighter keeps its previous aim`, () => {
    const state = createTraining({ classId: 'knight' });
    runTicks(state, 1, { 0: frame({ aim: 1.25 }) });
    runTicks(state, 1, { 0: { moveX: 0, moveY: 0, aim: bad, attack: false } });
    assertAngle(state.fighters[0].aim, 1.25, 'aim');
    assertPlainJson(state);
    const events = runTicks(state, 1, { 0: { moveX: 0, moveY: 0, aim: bad, attack: true } });
    assertAngle(events[0].angle, 1.25, 'a swing started on such a tick uses the kept aim');
    assertAngle(state.fighters[0].swing.angle, 1.25, 'swing.angle');
  });
}

test('6.2 a non-finite aim on the very first tick keeps the spawn aim', () => {
  const state = createDuel({ fighters: [{ classId: 'knight' }, { classId: 'barbarian' }], countdown: 0 });
  runTicks(state, 1, { 0: frame({ aim: NaN }), 1: frame({ aim: Infinity }) });
  assertAngle(state.fighters[0].aim, CONFIG.duel.spawns[0].aim, 'fighter 0');
  assertAngle(state.fighters[1].aim, CONFIG.duel.spawns[1].aim, 'fighter 1');
});

for (const aim of [7, -7, 4, -4, 3 * Math.PI + 0.5, -3 * Math.PI - 0.5, 2 * Math.PI, -2 * Math.PI, 100, -100, 1000.5, 0, 3, -3, 1e-9]) {
  test(`6.2 aim = ${aim} is stored as wrap(aim) inside (−π, π]`, () => {
    const { f } = oneTick(frame({ aim }));
    assertAngle(f.aim, wrapAngle(aim), 'aim', 1e-9);
    assert.ok(f.aim > -Math.PI && f.aim <= Math.PI, `${f.aim} is outside (−π, π]`);
  });
}

test('1 wrap keeps π: an aim of exactly π stays π', () => {
  const { f } = oneTick(frame({ aim: Math.PI }));
  assertClose(f.aim, Math.PI, 1e-12, 'aim');
});

test('1 wrap maps into the half-open interval (−π, π]: an aim of exactly −π becomes π', () => {
  // The interval excludes −π and includes π, so the double −Math.PI is stored as +Math.PI.
  const { f } = oneTick(frame({ aim: -Math.PI }));
  assertClose(f.aim, Math.PI, 1e-12, 'aim');
});

test('6.2 a huge but finite aim is still wrapped into (−π, π]', () => {
  for (const aim of [1e6, -1e9, 1e15, 1e300, -Number.MAX_VALUE]) {
    const { f, state } = oneTick(frame({ aim }));
    assert.ok(Number.isFinite(f.aim), `aim ${aim} gave ${f.aim}`);
    assert.ok(f.aim > -Math.PI - 1e-9 && f.aim <= Math.PI + 1e-9, `aim ${aim} was stored as ${f.aim}, outside (−π, π]`);
    assertPlainJson(state);
  }
});

// ---- attack -------------------------------------------------------------------------------------

for (const value of [true, 1]) {
  test(`6.2 attack = ${label(value)} counts as attack: a swing starts and attackHeld becomes true`, () => {
    const { events, f } = oneTick({ moveX: 0, moveY: 0, aim: 0, attack: value });
    assert.deepStrictEqual(events.map((e) => e.type), ['swing']);
    assert.strictEqual(f.attackHeld, true, 'attackHeld is the sanitised boolean');
  });
}

for (const value of [false, 0, undefined, null, 'true', '1', 'yes', '', 2, -1, 0.5, 1.5, NaN, Infinity, {}, [], [1], [true]]) {
  test(`6.2 attack = ${label(value)} is not attack (only true or 1 are): no swing starts`, () => {
    const state = createTraining({ classId: 'knight' });
    const events = runTicks(state, 12, { 0: { moveX: 0, moveY: 0, aim: 0, attack: value } });
    assert.deepStrictEqual(events, []);
    assert.equal(state.fighters[0].swing.count, 0);
    assert.strictEqual(state.fighters[0].attackHeld, false);
    assert.equal(state.fighters[0].bufferLeft, 0);
    assertPlainJson(state);
  });
}

test('6.2 attack given as 1 on every tick is a hold, not a press per tick: swings stay L ticks apart and the buffer stays empty', () => {
  const state = createTraining({ classId: 'knight' });
  const events = [];
  for (let tick = 1; tick <= 3 * T.L; tick += 1) {
    events.push(...runTicks(state, 1, { 0: { moveX: 0, moveY: 0, aim: 0, attack: tick % 2 ? 1 : true } }));
    assert.equal(state.fighters[0].bufferLeft, 0, `bufferLeft after tick ${tick}`);
    assert.strictEqual(state.fighters[0].attackHeld, true);
  }
  assert.deepStrictEqual(ofType(events, 'swing').map((e) => e.tick), [1, 1 + T.L, 1 + 2 * T.L]);
});

// ---- hostile frames -----------------------------------------------------------------------------

test('6.2 garbage frames never corrupt the state: it stays finite, plain JSON and inside the shore hold', () => {
  const garbage = [
    { moveX: NaN, moveY: NaN, aim: NaN, attack: NaN },
    { moveX: '5', moveY: [], aim: {}, attack: 'yes' },
    { moveX: Infinity, moveY: -Infinity, aim: Infinity, attack: true },
    { moveX: 1e308, moveY: -1e308, aim: 1e308, attack: 1 },
    { moveX: null, moveY: null, aim: null, attack: null },
    { moveX: -Infinity, moveY: 1, aim: -1e300, attack: 0 },
    { moveX: 'left', moveY: true, aim: '0.5', attack: '1' },
    { moveX: [1], moveY: { x: 1 }, aim: [3], attack: [] },
    {},
    [],
  ];
  const state = trainingAt('knight', -80, 0);
  let n = 0;
  for (let round = 0; round < 6; round += 1) {
    for (const g of garbage) {
      runTicks(state, 1, { 0: g });
      n += 1;
      assertPlainJson(state, `state after garbage frame ${n}`);
      assert.ok(radial(state.fighters[0]) <= CONFIG.arena.grassRadius - CONFIG.fighter.radius + 1e-6);
      assert.ok(state.fighters[0].aim > -Math.PI - 1e-9 && state.fighters[0].aim <= Math.PI + 1e-9);
    }
  }
  assert.equal(state.tick, n);
});

// ---- RangeError ---------------------------------------------------------------------------------

for (const classId of ['wizard', '', 'Knight', 'KNIGHT', 'knight ', 'dummy', 'constructor', 'toString', 'hasOwnProperty', '__proto__', 0, 1, null, undefined]) {
  test(`6.2 createTraining throws RangeError for the unknown classId ${label(classId)}`, () => {
    assert.throws(() => createTraining({ classId }), RangeError);
    assert.throws(() => createTraining({ classId, dummyArmor: 25, name: 'x' }), RangeError);
  });

  test(`6.2 createDuel throws RangeError for the unknown classId ${label(classId)} in either slot`, () => {
    assert.throws(() => createDuel({ fighters: [{ classId }, { classId: 'knight' }] }), RangeError);
    assert.throws(() => createDuel({ fighters: [{ classId: 'barbarian' }, { classId }], countdown: 0 }), RangeError);
  });
}

test('6.2 createTraining and createDuel accept exactly the two class ids of the config', () => {
  for (const classId of Object.keys(CONFIG.classes)) {
    assert.equal(createTraining({ classId }).fighters[0].classId, classId);
    const duel = createDuel({ fighters: [{ classId }, { classId }] });
    assert.equal(duel.fighters[0].classId, classId);
    assert.equal(duel.fighters[1].classId, classId);
  }
});

for (const armor of [1, 3, 4.99, 5, 24.99, -5, 10, 50, NaN, Infinity]) {
  test(`6.2 createTraining throws RangeError for dummyArmor ${armor} (not in armorOptions [0, 25])`, () => {
    assert.throws(() => createTraining({ classId: 'knight', dummyArmor: armor }), RangeError);
    assert.throws(() => createTraining({ classId: 'barbarian', dummyArmor: armor }), RangeError);
  });
}

test('6.2 createTraining accepts every listed dummyArmor and uses the default when it is left out', () => {
  for (const armor of CONFIG.training.dummy.armorOptions) {
    assert.strictEqual(createTraining({ classId: 'knight', dummyArmor: armor }).dummy.armor, armor);
  }
  assert.strictEqual(createTraining({ classId: 'knight' }).dummy.armor, CONFIG.training.dummy.defaultArmor);
  assert.strictEqual(createTraining({ classId: 'knight', dummyArmor: undefined }).dummy.armor, CONFIG.training.dummy.defaultArmor);
});
