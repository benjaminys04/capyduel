// Topic 9: knockback (SPEC 2.7 steps 4, 5 and 7; test A7).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import {
  EPS,
  altConfig,
  assertAngle,
  assertClose,
  assertDeepClose,
  duelAt,
  frame,
  ofType,
  only,
  radial,
  runTicks,
  runToTick,
  tapOn,
  ticksOf,
  timing,
  trainingAt,
} from './helpers.js';

const T = timing();
const HIT_TICK = 1 + T.W;
const N = T.KNOCK;
const DISTANCE = T.PUSH;

/** Displacement number k of SPEC 2.7: distance × 2(N − k) / (N(N + 1)). */
function knockStep(k, n = N, distance = DISTANCE) {
  return (distance * 2 * (n - k)) / (n * (n + 1));
}

/** A Knight duel where fighter 0 taps on tick 1 and lands its hit on the first active tick. */
function afterFirstHit(options = {}) {
  const state = duelAt('knight', 'knight', options);
  const aim = Math.atan2(state.fighters[1].y - state.fighters[0].y, state.fighters[1].x - state.fighters[0].x);
  const events = runTicks(state, HIT_TICK, only(0, tapOn([1], aim)));
  assert.deepStrictEqual(ticksOf(events, 'hit'), [HIT_TICK]);
  return state;
}

for (const [a, b, powered] of [
  ['knight', 'barbarian', false], ['barbarian', 'knight', false], ['barbarian', 'knight', true],
]) {
  test('K3 ' + a + ' knockback against ' + b + (powered ? ' powered' : ' ordinary'), () => {
    const state = duelAt(a, b);
    const { W, PUSH, KNOCK } = timing(CONFIG, a);
    const { combo } = CONFIG.kits[a];
    const distance = PUSH * (powered ? combo.knockbackFactor : 1);
    if (powered) state.fighters[0].streak = combo.hits - 1;
    runTicks(state, W + 1, only(0, tapOn([1])));
    const still = structuredClone(state);
    const target = state.fighters[1];
    assert.equal(target.knockback.total, KNOCK);
    const walk = { 1: { moveY: 1 } };
    for (let k = 0; k < KNOCK; k++) {
      const x = target.x;
      runTicks(state, 1, walk);
      runTicks(still, 1);
      assertClose(target.x - x, knockStep(k, KNOCK, distance));
      assert.equal(target.moving, false);
      assert.deepEqual(state, still);
    }
    assertClose(target.x, 40 + distance);
    assert.equal(target.knockback, null);
    runTicks(state, 1, walk);
    assert.equal(target.moving, true);
    assertClose(target.y, WALK);
  });
}

test('2.7 ease-out steps shrink and sum to the configured distance', () => {
  const steps = Array.from({ length: N }, (_, k) => knockStep(k));
  assertClose(steps[0], 2 * DISTANCE / (N + 1), 1e-12, 'first displacement');
  assertClose(steps.at(-1), 2 * DISTANCE / (N * (N + 1)), 1e-12, 'last displacement');
  for (let k = 1; k < N; k += 1) assert.ok(steps[k] < steps[k - 1]);
  assertClose(steps.reduce((a, b) => a + b, 0), DISTANCE, 1e-12, 'sum');
});

test('2.7 the hit sets knockback { dirX, dirY, k: 0, total, distance } and moves nothing on the hit tick', () => {
  const state = afterFirstHit();
  const target = state.fighters[1];
  assertDeepClose(target.knockback, { dirX: 1, dirY: 0, k: 0, total: N, distance: DISTANCE }, 1e-9, 'knockback');
  assertClose(target.x, 40, 0, 'x on the hit tick');
  assertClose(target.y, 0, 0, 'y on the hit tick');
  assert.equal(state.fighters[0].knockback, null, 'the attacker has no knockback');
});

test('2.7 knockback starts on the tick after the hit and each displacement follows the linear ease-out formula', () => {
  const state = afterFirstHit();
  const target = state.fighters[1];
  let previous = Infinity;
  for (let k = 0; k < N; k += 1) {
    const before = target.x;
    runTicks(state, 1, {});
    const moved = target.x - before;
    assertClose(moved, knockStep(k), 1e-9, `displacement ${k} on tick ${HIT_TICK + 1 + k}`);
    assert.ok(moved < previous, `displacement ${k} must be smaller than the one before`);
    previous = moved;
    assertClose(target.y, 0, 1e-9, 'y');
    if (k < N - 1) {
      assertDeepClose(target.knockback, { dirX: 1, dirY: 0, k: k + 1, total: N, distance: DISTANCE }, 1e-9, `knockback after displacement ${k}`);
    }
  }
  assert.equal(state.tick, HIT_TICK + N);
  assert.equal(target.knockback, null, 'knockback is null after displacement N − 1 (tick T + N)');
});

test('2.7 the total displacement equals the kit distance along attacker → target', () => {
  const state = afterFirstHit();
  runTicks(state, N, {});
  assertClose(state.fighters[1].x, 40 + DISTANCE, EPS, 'x after the knockback');
  assertClose(state.fighters[1].y, 0, EPS, 'y after the knockback');
  assertClose(state.fighters[0].x, -40, 0, 'the attacker does not move');
});

test('2.7 after the last displacement the fighter stays where it is', () => {
  const state = afterFirstHit();
  runTicks(state, N, {});
  const rest = { x: state.fighters[1].x, y: state.fighters[1].y };
  for (let i = 0; i < 25; i += 1) {
    runTicks(state, 1, {});
    assert.equal(state.fighters[1].knockback, null);
    assertClose(state.fighters[1].x, rest.x, 0, 'x');
    assertClose(state.fighters[1].y, rest.y, 0, 'y');
    assertClose(state.fighters[1].vx, 0, 0, 'vx');
  }
});

test('2.7 the knockback direction is attacker → target for a diagonal blow: (0.6, 0.8)', () => {
  const state = afterFirstHit({ ax: -30, ay: -40, bx: 30, by: 40 });
  assertDeepClose(state.fighters[1].knockback, { dirX: 0.6, dirY: 0.8, k: 0, total: N, distance: DISTANCE }, 1e-9, 'knockback');
  runTicks(state, N, {});
  assertClose(state.fighters[1].x, 30 + 0.6 * DISTANCE, EPS, 'x');
  assertClose(state.fighters[1].y, 40 + 0.8 * DISTANCE, EPS, 'y');
});

test('2.7 fighter 1 hitting fighter 0 pushes it the other way (toward −x)', () => {
  const state = duelAt('barbarian', 'knight');
  runTicks(state, HIT_TICK, only(1, tapOn([1], Math.PI)));
  assertDeepClose(state.fighters[0].knockback, { dirX: -1, dirY: 0, k: 0, total: N, distance: DISTANCE }, 1e-9, 'knockback');
  runTicks(state, N, {});
  assertClose(state.fighters[0].x, -40 - DISTANCE, EPS, 'x');
  assertClose(state.fighters[1].x, 40, 0, 'the attacker does not move');
});

test('2.7 the direction comes from the positions, not from the swing angle: an off-centre swing still pushes straight away', () => {
  const state = duelAt('knight', 'knight');
  const events = runTicks(state, HIT_TICK, only(0, tapOn([1], 0.5)));
  const hit = ofType(events, 'hit')[0];
  assert.ok(hit, 'a swing 0.5 rad off the centre line still hits');
  assertAngle(hit.angle, 0, 'hit event angle');
  assertAngle(state.fighters[1].lastHitAngle, 0, 'lastHitAngle');
  assertDeepClose(state.fighters[1].knockback, { dirX: 1, dirY: 0, k: 0, total: N, distance: DISTANCE }, 1e-9, 'knockback');
});

test('2.7 lastHitAngle of a fighter is the direction attacker → target', () => {
  const fromLeft = afterFirstHit();
  assertAngle(fromLeft.fighters[1].lastHitAngle, 0, 'hit from the left');
  const diagonal = afterFirstHit({ ax: -30, ay: -40, bx: 30, by: 40 });
  assertAngle(diagonal.fighters[1].lastHitAngle, Math.atan2(0.8, 0.6), 'diagonal blow');
  const fromRight = duelAt('knight', 'knight');
  runTicks(fromRight, HIT_TICK, only(1, tapOn([1], Math.PI)));
  assertAngle(fromRight.fighters[0].lastHitAngle, Math.PI, 'hit from the right');
});

test('2.5 vx includes the knockback, and moving stays false', () => {
  const state = afterFirstHit();
  runTicks(state, 1, {});
  assertClose(state.fighters[1].vx, knockStep(0) * CONFIG.tickRate, 1e-6, 'vx');
  assertClose(state.fighters[1].vy, 0, 1e-6, 'vy');
  assert.strictEqual(state.fighters[1].moving, false);
});

test('2.5 knockback suppresses sideways walking', () => {
  const state = afterFirstHit();
  for (let k = 0; k < N; k += 1) {
    const before = { x: state.fighters[1].x, y: state.fighters[1].y };
    runTicks(state, 1, { 1: frame({ aim: Math.PI, moveY: 1 }) });
    assertClose(state.fighters[1].x - before.x, knockStep(k), 1e-9, `dx on knockback tick ${k}`);
    assertClose(state.fighters[1].y - before.y, 0, 1e-9, `dy on knockback tick ${k}`);
  }
  assertClose(state.fighters[1].x, 40 + DISTANCE, EPS, 'x');
  assertClose(state.fighters[1].y, 0, EPS, 'y');
});

test('K3 2.7 a new hit replaces a knockback in progress (config copy with longer knockback)', () => {
  const config = altConfig((c) => {
    c.kits.knight.knockback.time = 1.0;
  });
  const n = timing(config).KNOCK;
  assert.equal(n, 60);
  const state = duelAt('knight', 'barbarian', { ax: -26, bx: 26, config });
  const target = state.fighters[1];
  const events = runToTick(state, HIT_TICK + T.L, only(0, tapOn([1, 1 + T.L], 0)), config);
  assert.deepStrictEqual(ticksOf(events, 'hit'), [HIT_TICK, HIT_TICK + T.L]);
  // 2.4: a blow on a fighter that is still being knocked back deals the rule value like any other.
  assert.deepStrictEqual(ofType(events, 'hit').map((h) => [h.damage, h.targetHealth]), [[10, 90], [10, 80]]);


  let partial = 0;
  for (let k = 0; k < T.L; k += 1) partial += knockStep(k, n, DISTANCE);
  assertClose(target.x, 26 + partial, EPS, 'x on the second hit tick');
  assertDeepClose(target.knockback, { dirX: 1, dirY: 0, k: 0, total: n, distance: DISTANCE }, 1e-9, 'the new knockback starts from k = 0');

  const first = target.x;
  runTicks(state, 1, {}, config);
  assertClose(target.x - first, knockStep(0, n, DISTANCE), 1e-9, 'the next tick applies displacement 0 of the new knockback');

  runToTick(state, HIT_TICK + T.L + n, {}, config);
  assert.equal(target.knockback, null);
  assertClose(target.x, 26 + partial + DISTANCE, EPS, 'final x: the rest of the first knockback was dropped');
  runTicks(state, 30, {}, config);
  assertClose(target.x, 26 + partial + DISTANCE, EPS, 'nothing is left over');
});

for (const angle of [0, Math.PI / 4]) {
  test('K5 2.7 a push past the hold but short of shore is safe at angle ' + angle, () => {
    const end = CONFIG.arena.grassRadius - Math.min(DISTANCE / 2, CONFIG.fighter.radius / 2);
    const r = end - DISTANCE;
    const x = Math.cos(angle), y = Math.sin(angle);
    const state = afterFirstHit({ ax: (r - 80) * x, ay: (r - 80) * y, bx: r * x, by: r * y });
    runTicks(state, N + 5);
    assertClose(radial(state.fighters[1]), end);
    assert.equal(state.fighters[1].knockback, null);
    assert.equal(state.result, null);
  });
}

test('2.7 the dummy is never displaced by a hit; the hit records lastHitTick and lastHitAngle', () => {
  const state = trainingAt('knight', -50, -50);
  const aim = Math.PI / 4;
  const events = runTicks(state, HIT_TICK + N + 5, only(0, tapOn([1], aim)));
  assert.deepStrictEqual(ticksOf(events, 'hit'), [HIT_TICK]);
  assert.deepStrictEqual({ x: state.dummy.x, y: state.dummy.y }, { x: 0, y: 0 });
  assert.equal(state.dummy.lastHitTick, HIT_TICK);
  assertAngle(state.dummy.lastHitAngle, Math.PI / 4, 'dummy lastHitAngle');
});

test('2.7 the dummy keeps its place through a whole fight across multiple breaks and resets', () => {
  const state = trainingAt('barbarian', -60, 0);
  for (let tick = 1; tick <= 3000 && state.dummy.breakCount < 3; tick += 1) {
    runTicks(state, 1, only(0, frame({ aim: 0, attack: true, moveX: 1 })));
    assert.ok(state.dummy.x === 0 && state.dummy.y === 0, `the dummy moved on tick ${tick}`);
  }
  assert.ok(state.stats.hitCount > 3);
  assert.equal(state.dummy.breakCount, 3);
});

test('K3 2.7 a hit does not interrupt a running swing', () => {
  const state = duelAt('knight', 'knight', { ax: -26, bx: 26 });
  const inputs = tick => [tapOn([1])(tick), tapOn([2], Math.PI)(tick)];
  runToTick(state, T.W, inputs);
  assert.equal(state.fighters[1].swing.phase, 'windup');
  const hits = runTicks(state, 2, inputs);
  assert.deepEqual(ofType(hits, 'hit').map(h => [h.tick, h.attackerId]), [[HIT_TICK, 0], [HIT_TICK + 1, 1]]);
  runToTick(state, 2 + T.L, inputs);
  assert.equal(state.fighters[1].swing.phase, 'ready');
});

test('K3 A7 flash and reaction accompany the full push without changing swing phase', () => {
  const state = duelAt('knight', 'barbarian');
  const target = state.fighters[1];
  const inputs = tick => [tapOn([1])(tick), tapOn([HIT_TICK - 2], Math.PI)(tick)];
  runToTick(state, HIT_TICK, inputs);
  assert.equal(target.flashLeft, T.FLASH);
  assert.equal(target.hitReactLeft, T.REACT);
  assert.equal(target.swing.phase, 'windup');
  assert.equal(target.swing.elapsed, 2);
  const start = target.x;
  runTicks(state, N, inputs);
  assertClose(target.x - start, DISTANCE);
  assertClose(target.y, 0);
  assert.equal(target.swing.elapsed, 2 + N);
});

test('2.7 two fighters hitting each other on the same tick are both knocked back, away from each other', () => {
  const state = duelAt('knight', 'knight');
  const events = runTicks(state, HIT_TICK, (tick) => ({
    0: frame({ aim: 0, attack: tick === 1 }),
    1: frame({ aim: Math.PI, attack: tick === 1 }),
  }));
  assert.equal(ofType(events, 'hit').length, 2);
  assertDeepClose(state.fighters[0].knockback, { dirX: -1, dirY: 0, k: 0, total: N, distance: DISTANCE }, 1e-9, 'fighter 0');
  assertDeepClose(state.fighters[1].knockback, { dirX: 1, dirY: 0, k: 0, total: N, distance: DISTANCE }, 1e-9, 'fighter 1');
  runTicks(state, N, {});
  assertClose(state.fighters[0].x, -40 - DISTANCE, EPS, 'fighter 0 x');
  assertClose(state.fighters[1].x, 40 + DISTANCE, EPS, 'fighter 1 x');
});

test('2.7 a target in body contact with its attacker is still knocked the full distance away', () => {
  const state = afterFirstHit({ ax: -26, bx: 26 });
  runTicks(state, N, {});
  assertClose(state.fighters[1].x, 26 + DISTANCE, EPS, 'target x');
  assertClose(state.fighters[0].x, -26, EPS, 'attacker x');
});

// ---- what a hit does not do (2.7 items 4 and 6) -------------------------------------------------

const WALK = CONFIG.fighter.moveSpeed / CONFIG.tickRate;

test('2.7 the knockback is not scaled by the target speedFactor: a slow walker (0.45) is pushed the same distance, step by step', () => {
  const state = duelAt('knight', 'knight');
  state.fighters[1].speedFactor = 0.45; // 6.2: step reads speedFactor from the fighter (2.5: it scales own movement only)
  runTicks(state, HIT_TICK, only(0, tapOn([1], 0)));
  for (let k = 0; k < N; k += 1) {
    const before = state.fighters[1].x;
    runTicks(state, 1, {});
    assertClose(state.fighters[1].x - before, knockStep(k), 1e-9, `displacement ${k}`);
  }
  assertClose(state.fighters[1].x, 40 + DISTANCE, EPS, 'x after the knockback');
});

test('2.7 the knockback does not depend on the health left: a target with 1 health left is pushed the full distance', () => {
  const state = duelAt('knight', 'barbarian');
  state.fighters[1].health = 11;
  runTicks(state, HIT_TICK, only(0, tapOn([1], 0)));
  assert.equal(state.fighters[1].health, 1);
  assertDeepClose(state.fighters[1].knockback, { dirX: 1, dirY: 0, k: 0, total: N, distance: DISTANCE }, 1e-9, 'knockback');
  runTicks(state, N, {});
  assertClose(state.fighters[1].x, 40 + DISTANCE, EPS, 'x after the knockback');
  assert.equal(state.fighters[1].knockback, null);
});

test('2.7 there is no stun: a fighter starts a swing right after a hit, inside its hit reaction and its knockback', () => {
  const state = duelAt('knight', 'knight', { ax: -26, bx: 26 });
  const inputs = (tick) => ({
    0: frame({ aim: 0, attack: tick === 1 }),
    1: frame({ aim: Math.PI, attack: tick === HIT_TICK + 1 }),
  });
  runToTick(state, HIT_TICK, inputs);
  assert.equal(state.fighters[1].hitReactLeft, T.REACT);
  const events = runTicks(state, 1, inputs);
  assert.deepStrictEqual(events.map((e) => [e.type, e.tick, e.id]), [['swing', HIT_TICK + 1, 1]]);
  assert.ok(state.fighters[1].hitReactLeft > 0, 'the hit reaction is still running');
  assert.ok(state.fighters[1].knockback !== null, 'the knockback is still running');
  assert.equal(state.fighters[1].swing.phase, 'windup');

  const later = runToTick(state, HIT_TICK + 1 + T.L, inputs);
  assert.deepStrictEqual(ofType(later, 'hit').map((h) => [h.tick, h.attackerId, h.targetId, h.damage]), [[HIT_TICK + 1 + T.W, 1, 0, 10]]);
});

test('2.7 there is no stun: a press made during the hit reaction is buffered like any other press', () => {

  const state = duelAt('knight', 'knight');
  const inputs = (tick) => ({
    0: frame({ aim: 0, attack: tick === T.L - 5 - T.W }),
    1: frame({ aim: 0, attack: tick === 1 || tick === T.L - 3 }),
  });
  const events = runToTick(state, 60, inputs);
  assert.deepStrictEqual(ofType(events, 'hit').map((h) => [h.tick, h.attackerId, h.targetId]), [[T.L - 5, 0, 1]]);
  assert.deepStrictEqual(ofType(events, 'swing').map((e) => [e.tick, e.id]), [[1, 1], [T.L - 5 - T.W, 0], [T.L + 1, 1]]);
});

test('2.7 a hit does not clear the buffered press of its target', () => {
  const state = duelAt('knight', 'knight');
  const inputs = (tick) => ({
    0: frame({ aim: 0, attack: tick === T.L - 5 - T.W }),
    1: frame({ aim: 0, attack: tick === 1 || tick === T.L - 6 }),
  });
  runToTick(state, T.L - 5, inputs);
  assert.equal(state.fighters[1].hitReactLeft, T.REACT, 'the blow landed');
  assert.equal(state.fighters[1].bufferLeft, T.BUFFER - 1, 'the previous press is still buffered');
  const events = runToTick(state, 60, inputs);
  assert.deepStrictEqual(ofType(events, 'swing').map((e) => [e.tick, e.id]), [[T.L + 1, 1]]);
});

test('2.7 there is no stun: a hit does not turn its target, and afterwards the target turns with its input and walks at full speed', () => {
  const state = duelAt('knight', 'knight');
  const inputs = (tick) => ({
    0: frame({ aim: 0, attack: tick === 1 }),
    1: frame({ aim: tick <= HIT_TICK ? 1 : -2, moveY: tick > HIT_TICK ? 1 : 0 }),
  });
  runToTick(state, HIT_TICK, inputs);
  const target = state.fighters[1];
  assert.equal(target.hitReactLeft, T.REACT);
  assertAngle(target.aim, 1, 'aim on the hit tick');
  const y0 = target.y;
  for (let n = 1; n <= Math.max(T.REACT, N + 1); n += 1) {
    runTicks(state, 1, inputs);
    assertAngle(target.aim, -2, `aim ${n} ticks after the hit`);
    assertClose(target.y - y0, Math.max(0, n - N) * WALK, 1e-9, `own movement ${n} ticks after the hit`);
    assert.strictEqual(target.moving, n > N);
  }
  assertClose(target.x, 40 + DISTANCE, EPS, 'the knockback ran alongside');
});

// ---- axis-aligned blows: the unused component of the direction is exactly zero ------------------

for (const [name, a, b, dir] of [
  ['straight down', { x: 0, y: -40 }, { x: 0, y: 40 }, { dirX: 0, dirY: 1 }],
  ['straight up', { x: 0, y: 40 }, { x: 0, y: -40 }, { dirX: 0, dirY: -1 }],
  ['straight right', { x: -40, y: 30 }, { x: 40, y: 30 }, { dirX: 1, dirY: 0 }],
  ['straight left', { x: 40, y: -30 }, { x: -40, y: -30 }, { dirX: -1, dirY: 0 }],
]) {
  test(`2.7 a blow ${name} pushes ${name}: direction (${dir.dirX}, ${dir.dirY}) and no sideways movement`, () => {
    const state = duelAt('knight', 'knight', { ax: a.x, ay: a.y, bx: b.x, by: b.y });
    const aim = Math.atan2(b.y - a.y, b.x - a.x);
    const events = runTicks(state, HIT_TICK, only(0, tapOn([1], aim)));
    assert.deepStrictEqual(ticksOf(events, 'hit'), [HIT_TICK]);
    const target = state.fighters[1];
    assertDeepClose(target.knockback, { ...dir, k: 0, total: N, distance: DISTANCE }, 1e-12, 'knockback');
    runTicks(state, N, {});
    assertClose(target.x, b.x + dir.dirX * DISTANCE, 1e-9, 'x after the knockback');
    assertClose(target.y, b.y + dir.dirY * DISTANCE, 1e-9, 'y after the knockback');
    assert.equal(target.knockback, null);
  });
}

// ---- the two positions coincide ----------------------------------------------------------------

test('2.7 item 4: if the two positions coincide the push goes along swing.angle (zero-radius fighters of a config copy sharing one position)', () => {
  // Use zero-radius bodies to isolate the direction fallback from collision and roll movement.
  const cfg = altConfig((c) => {
    c.fighter.radius = 0;
  });
  for (const aim of [1, -2.5, Math.PI / 2]) {
    const state = duelAt('knight', 'barbarian', { ax: 30, ay: -20, bx: 30, by: -20, config: cfg });
    const events = runTicks(state, HIT_TICK, only(0, tapOn([1], aim)), cfg);
    const hits = ofType(events, 'hit');
    assert.deepStrictEqual(hits.map((h) => [h.tick, h.attackerId, h.targetId, h.damage]), [[HIT_TICK, 0, 1, 10]], `aim ${aim}`);
    const [attacker, target] = state.fighters;
    assert.deepStrictEqual([attacker.x, attacker.y, target.x, target.y], [30, -20, 30, -20], 'nobody has moved yet');
    assertDeepClose(target.knockback, { dirX: Math.cos(aim), dirY: Math.sin(aim), k: 0, total: N, distance: DISTANCE }, 1e-12, `knockback for aim ${aim}`);
    runTicks(state, N, {}, cfg);
    assertClose(target.x, 30 + DISTANCE * Math.cos(aim), 1e-9, `x after the knockback, aim ${aim}`);
    assertClose(target.y, -20 + DISTANCE * Math.sin(aim), 1e-9, `y after the knockback, aim ${aim}`);
    assert.deepStrictEqual([attacker.x, attacker.y], [30, -20], 'the attacker stays where it was');
    assert.equal(target.knockback, null);
  }
});

// ---- a new hit replaces the whole record, direction included ------------------------------------

test('K3 2.7 a new hit replaces the direction of a knockback in progress too: a second blow from another side turns the push (config copy, 60-tick knockback)', () => {
  const config = altConfig((c) => {
    c.kits.knight.knockback.time = 1.0;
  });
  const n = timing(config).KNOCK;
  assert.equal(n, 60);
  const state = duelAt('knight', 'knight', { config });
  const [attacker, target] = state.fighters;
  const first = runToTick(state, T.L, only(0, tapOn([1], 0)), config);
  assert.deepStrictEqual(ticksOf(first, 'hit'), [HIT_TICK]);
  assertDeepClose(target.knockback, { dirX: 1, dirY: 0, k: T.L - HIT_TICK, total: n, distance: DISTANCE }, 1e-9, 'first knockback before the next swing');


  attacker.x = target.x;
  attacker.y = target.y - 70;
  const second = runToTick(state, HIT_TICK + T.L, only(0, tapOn([T.L + 1], Math.PI / 2)), config);
  assert.deepStrictEqual(ofType(second, 'swing').map((e) => e.tick), [T.L + 1]);
  assert.deepStrictEqual(ticksOf(second, 'hit'), [HIT_TICK + T.L]);


  const dx = target.x - attacker.x;
  const dy = target.y - attacker.y;
  const d = Math.hypot(dx, dy);
  assert.ok(dx > 0 && dx < DISTANCE && Math.abs(dy - 70) < 1e-9, `offsets on the second hit tick: (${dx}, ${dy})`);
  assertDeepClose(target.knockback, { dirX: dx / d, dirY: dy / d, k: 0, total: n, distance: DISTANCE }, 1e-9, 'the second blow replaces the record, direction included');
  assertAngle(target.lastHitAngle, Math.atan2(dy, dx), 'lastHitAngle');

  const from = { x: target.x, y: target.y };
  runTicks(state, 1, {}, config);
  assertClose(target.x - from.x, (dx / d) * knockStep(0, n, DISTANCE), 1e-9, 'x step on the next tick: nothing is left of the first push');
  assertClose(target.y - from.y, (dy / d) * knockStep(0, n, DISTANCE), 1e-9, 'y step on the next tick');
  runToTick(state, HIT_TICK + T.L + n, {}, config);
  assert.equal(target.knockback, null);
  assertClose(target.x, from.x + (dx / d) * DISTANCE, 1e-9, 'final x');
  assertClose(target.y, from.y + (dy / d) * DISTANCE, 1e-9, 'final y');
});
