// Topic 7: movement (SPEC 2.5 steps 1–3, vx / vy, moving; 2.6 "a fighter may move while swinging").

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import {
  altConfig,
  assertClose,
  assertDeepClose,
  duelAt,
  frame,
  only,
  runTicks,
  tapOn,
  timing,
  trainingAt,
} from './helpers.js';

const T = timing();
const STEP = CONFIG.fighter.moveSpeed / CONFIG.tickRate; // 3.5 wu per tick
const KNIGHT_SWING_STEP = STEP * CONFIG.kits.knight.swing.moveFactor;
const HOLD = CONFIG.arena.grassRadius - CONFIG.fighter.radius;
const SPEED = CONFIG.fighter.moveSpeed;

const DIRECTIONS = [
  ['right', 1, 0],
  ['left', -1, 0],
  ['down', 0, 1],
  ['up', 0, -1],
  ['down-right', 1, 1],
  ['down-left', -1, 1],
  ['up-right', 1, -1],
  ['up-left', -1, -1],
];

/** Steps one tick and returns the displacement of fighter `id`. */
function stepDelta(state, inputs, id = 0, config = CONFIG) {
  const f = state.fighters[id];
  const before = { x: f.x, y: f.y };
  runTicks(state, 1, inputs, config);
  return { dx: f.x - before.x, dy: f.y - before.y };
}

test('2.5 the per-tick step is moveSpeed / tickRate = 3.5 wu at full speed', () => {
  assert.equal(STEP, 3.5);
});

for (const [name, mx, my] of DIRECTIONS) {
  test(`2.5 moving ${name} covers 3.5 wu per tick along the input direction (speed 210 wu/s)`, () => {
    const state = trainingAt('knight', -130, 0, { aim: 0 });
    const length = Math.hypot(mx, my);
    for (let tick = 1; tick <= 10; tick += 1) {
      const { dx, dy } = stepDelta(state, only(0, frame({ moveX: mx, moveY: my })));
      assertClose(dx, (STEP * mx) / length, 1e-9, `dx on tick ${tick}`);
      assertClose(dy, (STEP * my) / length, 1e-9, `dy on tick ${tick}`);
      assertClose(Math.hypot(dx, dy), STEP, 1e-9, `step length on tick ${tick}`);
      const f = state.fighters[0];
      assertClose(f.vx, (SPEED * mx) / length, 1e-6, 'vx');
      assertClose(f.vy, (SPEED * my) / length, 1e-6, 'vy');
      assertClose(Math.hypot(f.vx, f.vy), 210, 0.01, 'hypot(vx, vy)');
      assert.strictEqual(f.moving, true);
    }
    assertClose(state.fighters[0].x, -130 + (10 * STEP * mx) / length, 1e-9, 'x after 10 ticks');
    assertClose(state.fighters[0].y, (10 * STEP * my) / length, 1e-9, 'y after 10 ticks');
  });
}

test('2.5 a diagonal is exactly as fast as a straight line (no √2 boost)', () => {
  const straight = trainingAt('knight', -130, 0, { aim: 0 });
  const diagonal = trainingAt('knight', -130, 0, { aim: 0 });
  runTicks(straight, 12, only(0, frame({ moveX: 0, moveY: 1 })));
  runTicks(diagonal, 12, only(0, frame({ moveX: -1, moveY: 1 })));
  const a = Math.hypot(straight.fighters[0].x + 130, straight.fighters[0].y);
  const b = Math.hypot(diagonal.fighters[0].x + 130, diagonal.fighters[0].y);
  assertClose(a, 12 * STEP, 1e-9, 'straight distance');
  assertClose(b, 12 * STEP, 1e-9, 'diagonal distance');
});

test('2.5 velocity is applied instantly: the first tick moves a full step and releasing stops at once', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0 });
  const first = stepDelta(state, only(0, frame({ moveY: 1 })));
  assertClose(first.dy, STEP, 1e-9, 'first tick');
  const stop = stepDelta(state, only(0, frame()));
  assertClose(stop.dx, 0, 0, 'dx after release');
  assertClose(stop.dy, 0, 0, 'dy after release');
  assertClose(state.fighters[0].vx, 0, 0, 'vx after release');
  assertClose(state.fighters[0].vy, 0, 0, 'vy after release');
  const reverse = stepDelta(state, only(0, frame({ moveY: -1 })));
  assertClose(reverse.dy, -STEP, 1e-9, 'reversal is instant too');
});

test('2.5 moving is true exactly on ticks with a non-zero move vector', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0 });
  const pattern = [
    [0, 0, false],
    [1, 0, true],
    [0, 0, false],
    [0, -1, true],
    [0.2, 0, true],
    [0, 0, false],
  ];
  pattern.forEach(([moveX, moveY, expected], i) => {
    runTicks(state, 1, only(0, frame({ moveX, moveY })));
    assert.strictEqual(state.fighters[0].moving, expected, `moving after tick ${i + 1}`);
  });
});

test('2.5 a fighter with no movement input stays put with vx = vy = 0 and moving false', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0 });
  runTicks(state, 30, only(0, frame()));
  const f = state.fighters[0];
  assertDeepClose({ x: f.x, y: f.y, vx: f.vx, vy: f.vy, moving: f.moving }, { x: -130, y: 0, vx: 0, vy: 0, moving: false }, 0);
});

test('2.5 a move vector shorter than 1 keeps its length: (0.5, 0) moves at half speed', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0 });
  const half = stepDelta(state, only(0, frame({ moveX: -0.5 })));
  assertClose(half.dx, -STEP * 0.5, 1e-9, 'dx');
  assertClose(state.fighters[0].vx, -SPEED * 0.5, 1e-6, 'vx');
  const other = stepDelta(state, only(0, frame({ moveX: -0.3, moveY: 0.4 })));
  assertClose(other.dx, -0.3 * STEP, 1e-9, 'dx for (−0.3, 0.4)');
  assertClose(other.dy, 0.4 * STEP, 1e-9, 'dy for (−0.3, 0.4)');
});

test('2.5 Knight uses its swing factor on windup and active ticks, full speed in recover and after', () => {
  const state = trainingAt('knight', -150, -60, { aim: Math.PI });
  for (let tick = 1; tick <= 45; tick += 1) {
    const { dx, dy } = stepDelta(state, only(0, frame({ aim: Math.PI, attack: tick === 1, moveY: 1 })));
    const phase = state.fighters[0].swing.phase;
    const expected = tick <= T.W + T.A ? KNIGHT_SWING_STEP : STEP;
    assertClose(dy, expected, 1e-9, `dy on tick ${tick} (${phase})`);
    assertClose(dx, 0, 1e-9, `dx on tick ${tick}`);
    assertClose(state.fighters[0].vy, expected * CONFIG.tickRate, 1e-6, `vy on tick ${tick}`);
  }
  assertClose(state.fighters[0].y, -60 + (T.W + T.A) * KNIGHT_SWING_STEP + (45 - T.W - T.A) * STEP, 1e-9, 'y after 45 ticks');
});

test('2.5 / 2.10 the tick a swing starts already moves at the swing factor (the swing starts before movement)', () => {
  const state = trainingAt('knight', -150, 0, { aim: Math.PI });
  const { dy } = stepDelta(state, only(0, frame({ aim: Math.PI, attack: true, moveY: 1 })));
  assert.equal(state.fighters[0].swing.phase, 'windup');
  assertClose(dy, KNIGHT_SWING_STEP, 1e-9, 'dy on the start tick');
});

test('2.5 with attack held the fighter is slow during windup and active each cycle', () => {
  const config = altConfig(c => { c.kits.barbarian.swing.moveFactor = 0.6; });
  const B = timing(config, 'barbarian');
  const state = trainingAt('barbarian', -100, -140, { aim: Math.PI, config });
  for (let tick = 1; tick <= 2 * B.L; tick += 1) {
    const { dy } = stepDelta(state, only(0, frame({ aim: Math.PI, attack: true, moveY: 1 })), 0, config);
    const locked = (tick - 1) % B.L < B.W + B.A;
    assertClose(dy, STEP * (locked ? config.kits.barbarian.swing.moveFactor : 1), 1e-9, 'tick ' + tick);
  }
});

test('2.5 a long-windup fighter uses its swing factor for all 42 locked ticks, then moves at full speed', () => {
  const state = trainingAt('knight', -HOLD / 2, -120, { aim: Math.PI });
  const f = state.fighters[0];
  f.windupTicks = 36;
  f.swingTicks = 36 + T.A + T.R;
  for (let tick = 1; tick <= f.swingTicks; tick += 1) {
    const { dy } = stepDelta(state, only(0, frame({ aim: Math.PI, attack: tick === 1, moveY: 1 })));
    assertClose(dy, tick <= 36 + T.A ? KNIGHT_SWING_STEP : STEP, 1e-9, `dy on tick ${tick}`);
  }
});

test('2.5 speedFactor scales the speed (0.45 gives 1.575 wu per tick)', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0 });
  state.fighters[0].speedFactor = 0.45;
  const { dx } = stepDelta(state, only(0, frame({ moveX: -1 })));
  assertClose(dx, -STEP * 0.45, 1e-9, 'dx');
  assertClose(state.fighters[0].vx, -SPEED * 0.45, 1e-6, 'vx');
  const slow = stepDelta(state, only(0, frame({ moveX: -1, attack: true })));
  assertClose(slow.dx, -STEP * 0.45 * CONFIG.kits.knight.swing.moveFactor, 1e-9, 'speedFactor and the swing factor multiply');
});

test('6.2 step reads moveSpeed and swingMoveFactor from the fighter record', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0 });
  const f = state.fighters[0];
  f.moveSpeed = 120;
  f.swingMoveFactor = 0.2;
  const free = stepDelta(state, only(0, frame({ moveY: 1 })));
  assertClose(free.dy, 120 / CONFIG.tickRate, 1e-9, 'free step');
  const swinging = stepDelta(state, only(0, frame({ moveY: 1, attack: true })));
  assertClose(swinging.dy, (120 / CONFIG.tickRate) * 0.2, 1e-9, 'step while winding up');
});

test('2.3 both classes walk identically: same path for the same inputs', () => {
  const paths = ['knight', 'barbarian'].map((classId) => {
    const state = trainingAt(classId, -150, 40, { aim: 2 });
    const path = [];
    for (let tick = 1; tick <= 120; tick += 1) {
      const a = tick * 0.21;
      runTicks(state, 1, only(0, frame({ aim: 2, moveX: Math.cos(a), moveY: Math.sin(a), attack: false })));
      path.push([state.fighters[0].x, state.fighters[0].y, state.fighters[0].vx, state.fighters[0].vy]);
    }
    return path;
  });
  assert.deepStrictEqual(paths[0], paths[1]);
});

test('2.5 vx, vy record the real displacement: pressed against the shore hold the fighter has vx = vy = 0 but is still "moving"', () => {
  const state = trainingAt('knight', -HOLD + STEP, 0, { aim: Math.PI });
  runTicks(state, 5, only(0, frame({ aim: Math.PI, moveX: -1 })));
  const f = state.fighters[0];
  assertClose(f.x, -(CONFIG.arena.grassRadius - f.radius), 1e-6, 'x at the shore hold');
  assertClose(f.vx, 0, 1e-6, 'vx');
  assertClose(f.vy, 0, 1e-6, 'vy');
  assert.strictEqual(f.moving, true, 'moving reflects the input, not the displacement');
});

test('2.5 vx, vy on the tick the shore hold is reached record only the distance actually covered', () => {
  const state = trainingAt('knight', -HOLD + 1.5, 0, { aim: Math.PI });
  const { dx } = stepDelta(state, only(0, frame({ aim: Math.PI, moveX: -1 })));
  assertClose(dx, -1.5, 1e-6, 'only 1.5 wu were free');
  assertClose(state.fighters[0].vx, -1.5 * CONFIG.tickRate, 1e-4, 'vx');
});

test('2.5 vx, vy include a push from another fighter: a standing fighter that is pushed has a velocity but moving stays false', () => {
  const state = duelAt('knight', 'knight', { ax: -26, bx: 26 });
  const before = { a: state.fighters[0].x, b: state.fighters[1].x };
  runTicks(state, 1, { 0: frame({ aim: 0, moveX: 1 }) });
  const [a, b] = state.fighters;
  assertClose(a.x - before.a, STEP / 2, 1e-6, 'the walker advances half a step');
  assertClose(b.x - before.b, STEP / 2, 1e-6, 'the other is pushed half a step');
  assertClose(a.vx, SPEED / 2, 1e-4, 'walker vx');
  assertClose(b.vx, SPEED / 2, 1e-4, 'pushed vx');
  assert.strictEqual(a.moving, true);
  assert.strictEqual(b.moving, false);
});

test('2.5 in a duel each fighter moves by its own input only', () => {
  const state = duelAt('knight', 'barbarian', { ax: -100, bx: 100 });
  runTicks(state, 10, { 0: frame({ aim: 0, moveY: 1 }), 1: frame({ aim: Math.PI, moveX: 1, moveY: -1 }) });
  const [a, b] = state.fighters;
  assertClose(a.x, -100, 1e-9, 'fighter 0 x');
  assertClose(a.y, 10 * STEP, 1e-9, 'fighter 0 y');
  assertClose(b.x, 100 + (10 * STEP) / Math.SQRT2, 1e-9, 'fighter 1 x');
  assertClose(b.y, (-10 * STEP) / Math.SQRT2, 1e-9, 'fighter 1 y');
});

test('2.5 a single tap does not slow the fighter beyond its windup and active ticks', () => {
  const state = trainingAt('knight', -150, -100, { aim: Math.PI });
  runTicks(state, T.L, only(0, (tick) => ({ ...tapOn([1], Math.PI)(tick), moveY: 1 })));
  assertClose(state.fighters[0].y, -100 + (T.W + T.A) * KNIGHT_SWING_STEP + T.R * STEP, 1e-9, 'y after one full swing');
});
