// Topic 4: one hit per swing per target, the hit window, reach and arc limits, arcHit (SPEC 2.6).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { arcHit } from '../../src/core/sim.js';
import {
  altConfig,
  angleGap,
  duelAt,
  frame,
  holdAttack,
  mulberry32,
  ofType,
  only,
  placeFighter,
  runTicks,
  runToTick,
  tapOn,
  ticksOf,
  timing,
  trainingAt,
} from './helpers.js';

const T = timing();
const REACH = CONFIG.swing.reach;
const HALF = ((CONFIG.swing.arcDegrees / 2) * Math.PI) / 180;
const DUMMY_R = CONFIG.training.dummy.radius;
const FIGHTER_R = CONFIG.fighter.radius;
const FIRST_ACTIVE = 1 + T.W; // tick 10 for a swing started on tick 1
const LAST_ACTIVE = T.W + T.A; // tick 15

/** The definition of a hit in SPEC 2.6, written out independently. */
function specHit(attacker, angle, target, tr, config = CONFIG) {
  const half = ((config.swing.arcDegrees / 2) * Math.PI) / 180;
  const dx = target.x - attacker.x;
  const dy = target.y - attacker.y;
  const d = Math.hypot(dx, dy);
  if (d > config.swing.reach + tr) return false;
  if (d <= tr) return true;
  return angleGap(Math.atan2(dy, dx), angle) <= half + Math.asin(Math.min(1, tr / d));
}

/** Distance of a case from the nearest decision boundary of the formula (wu or rad). */
function boundaryMargin(attacker, angle, target, tr, config = CONFIG) {
  const half = ((config.swing.arcDegrees / 2) * Math.PI) / 180;
  const dx = target.x - attacker.x;
  const dy = target.y - attacker.y;
  const d = Math.hypot(dx, dy);
  const margins = [Math.abs(d - (config.swing.reach + tr)), Math.abs(d - tr)];
  if (d > tr) margins.push(Math.abs(angleGap(Math.atan2(dy, dx), angle) - (half + Math.asin(Math.min(1, tr / d)))));
  return Math.min(...margins);
}

function angleLimit(d, tr, half = HALF) {
  return half + Math.asin(Math.min(1, tr / d));
}

function probe(angle, tx, ty, radius, config) {
  const attacker = { x: 0, y: 0, swing: { angle } };
  const target = { x: tx, y: ty, radius };
  return config ? arcHit(attacker, target, config) : arcHit(attacker, target);
}

/** One tapped swing in training from (x, y) with swing direction `aim`; returns the hit ticks. */
function trainingSwing(x, y, aim, config = CONFIG) {
  const state = trainingAt('knight', x, y, { aim, config });
  const events = runTicks(state, timing(config).L, only(0, tapOn([1], aim)), config);
  return ticksOf(events, 'hit');
}

/** One tapped swing by fighter 0 at fighter 1, `d` apart on the x axis, swing direction `aim`. */
function duelSwing(d, aim) {
  const state = duelAt('knight', 'knight', { ax: -d / 2, bx: d / 2 });
  const events = runTicks(state, T.L, only(0, tapOn([1], aim)));
  return ticksOf(events, 'hit');
}

// ---- once per target -------------------------------------------------------------------------

test('2.6 one swing hits the dummy once although it stays in the arc for all six active ticks', () => {
  const state = trainingAt('barbarian', -80, 0);
  const events = [];
  for (let tick = 1; tick <= T.L; tick += 1) {
    events.push(...runTicks(state, 1, only(0, tapOn([1]))));
    if (tick >= FIRST_ACTIVE) assert.equal(state.dummy.health, 85, `health after tick ${tick}`);
  }
  assert.deepStrictEqual(ticksOf(events, 'hit'), [FIRST_ACTIVE]);
  assert.equal(state.stats.hitCount, 1);
});

test('2.6 hitIds records "dummy" on the hit tick, keeps it for the rest of the swing and is cleared by the next swing', () => {
  const state = trainingAt('knight', -80, 0);
  runToTick(state, 9, only(0, holdAttack(0)));
  assert.deepStrictEqual(state.fighters[0].swing.hitIds, []);
  for (let tick = 10; tick <= 36; tick += 1) {
    runTicks(state, 1, only(0, holdAttack(0)));
    assert.deepStrictEqual(state.fighters[0].swing.hitIds, ['dummy'], `hitIds after tick ${tick}`);
  }
  runTicks(state, 1, only(0, holdAttack(0)));
  assert.deepStrictEqual(state.fighters[0].swing.hitIds, [], 'a new swing starts with hitIds []');
});

test('2.6 one swing hits a fighter once; hitIds holds the numeric fighter id', () => {
  const state = duelAt('barbarian', 'barbarian');
  const events = [];
  for (let tick = 1; tick <= T.L; tick += 1) {
    events.push(...runTicks(state, 1, only(0, holdAttack(0))));
    if (tick >= FIRST_ACTIVE) {
      assert.deepStrictEqual(state.fighters[0].swing.hitIds, [1], `hitIds after tick ${tick}`);
      assert.equal(state.fighters[1].health, 85, `health after tick ${tick}`);
    }
  }
  assert.deepStrictEqual(ticksOf(events, 'hit'), [FIRST_ACTIVE]);
});

test('2.6 with attack held for 580 ticks there is exactly one hit per swing that reaches its hit window and hitCount never exceeds swing.count', () => {
  const state = trainingAt('knight', -70, 20, { armor: 5 });
  let hitsSinceSwing = 0;
  for (let tick = 1; tick <= 580; tick += 1) {
    const aim = Math.atan2(-state.fighters[0].y, -state.fighters[0].x);
    const events = runTicks(state, 1, only(0, holdAttack(aim)));
    for (const e of events) {
      if (e.type === 'swing') hitsSinceSwing = 0;
      if (e.type === 'hit') hitsSinceSwing += 1;
    }
    assert.ok(hitsSinceSwing <= 1, `two hits from one swing by tick ${tick}`);
    assert.ok(state.stats.hitCount <= state.fighters[0].swing.count);
  }
  assert.equal(state.fighters[0].swing.count, 17);
  assert.equal(state.stats.hitCount, 16, 'the swing begun on tick 577 has not reached its hit window');
});

// ---- the hit window ---------------------------------------------------------------------------

test('2.6 a target that is in the arc only during windup is not hit', () => {
  const state = trainingAt('knight', -80, 0);
  runToTick(state, 9, only(0, tapOn([1])));
  placeFighter(state, 0, -130, 0);
  const events = runToTick(state, 60, only(0, tapOn([1])));
  assert.deepStrictEqual(ticksOf(events, 'hit'), []);
  assert.equal(state.dummy.health, 100);
});

test('2.6 a target entering the arc late in the active window is still hit (moved in before tick 14)', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0 });
  const early = runToTick(state, 13, only(0, tapOn([1])));
  assert.deepStrictEqual(ticksOf(early, 'hit'), []);
  assert.equal(state.fighters[0].swing.phase, 'active');
  placeFighter(state, 0, -80, 0);
  const events = runToTick(state, 36, only(0, tapOn([1])));
  assert.deepStrictEqual(ticksOf(events, 'hit'), [14]);
});

test('2.6 the arc is still tested on the last active tick (tick 15) and no longer on the first recover tick (tick 16)', () => {
  const last = trainingAt('knight', -130, 0, { aim: 0 });
  runToTick(last, LAST_ACTIVE - 1, only(0, tapOn([1])));
  placeFighter(last, 0, -80, 0);
  assert.deepStrictEqual(ticksOf(runToTick(last, 36, only(0, tapOn([1]))), 'hit'), [LAST_ACTIVE]);

  const tooLate = trainingAt('knight', -130, 0, { aim: 0 });
  runToTick(tooLate, LAST_ACTIVE, only(0, tapOn([1])));
  placeFighter(tooLate, 0, -80, 0);
  assert.deepStrictEqual(ticksOf(runToTick(tooLate, 36, only(0, tapOn([1]))), 'hit'), []);
  assert.equal(tooLate.dummy.health, 100);
});

test('2.6 / 2.10 a fighter walking into range during the hit window hits on the tick its position first qualifies (tick 13)', () => {
  // Step 7 uses the positions after movement and collisions of the same tick.
  const stepLength = (CONFIG.fighter.moveSpeed * CONFIG.fighter.swingMoveFactor) / CONFIG.tickRate;
  const limit = REACH + DUMMY_R;
  const hitTick = 13;
  const state = trainingAt('knight', -(limit + stepLength * (hitTick - 0.5)), 0, { aim: 0 });
  const events = [];
  for (let tick = 1; tick <= hitTick; tick += 1) {
    events.push(...runTicks(state, 1, only(0, holdAttack(0, { moveX: 1 }))));
    const d = Math.hypot(state.fighters[0].x, state.fighters[0].y);
    assert.equal(d <= limit, tick >= hitTick, `in range only from tick ${hitTick} (tick ${tick}, distance ${d})`);
  }
  assert.deepStrictEqual(ticksOf(events, 'hit'), [hitTick]);
});

test('2.6 a fighter walking into range on the last active tick hits; one tick later it does not until the next swing', () => {
  const stepLength = (CONFIG.fighter.moveSpeed * CONFIG.fighter.swingMoveFactor) / CONFIG.tickRate;
  const limit = REACH + DUMMY_R;
  const onLast = trainingAt('knight', -(limit + stepLength * (LAST_ACTIVE - 0.5)), 0, { aim: 0 });
  const a = runToTick(onLast, 36, only(0, holdAttack(0, { moveX: 1 })));
  assert.deepStrictEqual(ticksOf(a, 'hit'), [LAST_ACTIVE]);

  const late = trainingAt('knight', -(limit + stepLength * (LAST_ACTIVE + 0.5)), 0, { aim: 0 });
  const b = runToTick(late, 36, only(0, holdAttack(0, { moveX: 1 })));
  assert.deepStrictEqual(ticksOf(b, 'hit'), [], 'in range only from the first recover tick: no hit from this swing');
  const c = runToTick(late, 72, only(0, holdAttack(0, { moveX: 1 })));
  assert.deepStrictEqual(ticksOf(c, 'hit'), [46], 'the next swing hits on its first active tick');
});

test('2.6 a swing aimed away from the dummy produces no hit', () => {
  for (const aim of [Math.PI, Math.PI / 2, -Math.PI / 2, 2.2, -2.2]) {
    assert.deepStrictEqual(trainingSwing(-80, 0, aim), [], `aim ${aim}`);
  }
});

test('2.6 a swing far from any target hits nothing and never hits its own fighter', () => {
  const training = trainingAt('knight', -200, 0, { aim: 0 });
  const a = runTicks(training, 120, only(0, holdAttack(0)));
  assert.equal(ofType(a, 'hit').length, 0);
  const duel = duelAt('knight', 'barbarian', { ax: -150, bx: 150 });
  const b = runTicks(duel, 120, { 0: holdAttack(0), 1: holdAttack(Math.PI) });
  assert.equal(ofType(b, 'hit').length, 0);
  assert.equal(duel.fighters[0].health, 100);
  assert.equal(duel.fighters[1].health, 100);
});

// ---- reach ------------------------------------------------------------------------------------

test('2.6 reach against the dummy: hit just inside d = reach + radius (108), miss just outside', () => {
  const limit = REACH + DUMMY_R;
  assert.equal(limit, 108);
  for (const delta of [1, 1e-2, 1e-4]) {
    assert.deepStrictEqual(trainingSwing(-(limit - delta), 0, 0), [FIRST_ACTIVE], `d = limit − ${delta} must hit`);
    assert.deepStrictEqual(trainingSwing(-(limit + delta), 0, 0), [], `d = limit + ${delta} must miss`);
  }
});

test('2.6 reach against the dummy holds from any side of it', () => {
  const limit = REACH + DUMMY_R;
  for (const phi of [0.6, 1.9, 3.0, -1.1, -2.4]) {
    for (const [d, expected] of [
      [limit - 1e-3, [FIRST_ACTIVE]],
      [limit + 1e-3, []],
    ]) {
      const x = d * Math.cos(phi);
      const y = d * Math.sin(phi);
      assert.deepStrictEqual(trainingSwing(x, y, Math.atan2(-y, -x)), expected, `phi ${phi}, d ${d}`);
    }
  }
});

test('2.6 reach against a fighter: hit just inside d = reach + radius (112), miss just outside', () => {
  const limit = REACH + FIGHTER_R;
  assert.equal(limit, 112);
  for (const delta of [1, 1e-2, 1e-4]) {
    assert.deepStrictEqual(duelSwing(limit - delta, 0), [FIRST_ACTIVE], `d = limit − ${delta} must hit`);
    assert.deepStrictEqual(duelSwing(limit + delta, 0), [], `d = limit + ${delta} must miss`);
  }
});

// ---- angle ------------------------------------------------------------------------------------

test('2.6 arc against the dummy: hit just inside half + asin(tr / d), miss just outside, on both sides', () => {
  for (const d of [50, 80, 107]) {
    const limit = angleLimit(d, DUMMY_R);
    for (const sign of [1, -1]) {
      assert.deepStrictEqual(trainingSwing(-d, 0, sign * (limit - 1e-4)), [FIRST_ACTIVE], `d ${d}: inside, side ${sign}`);
      assert.deepStrictEqual(trainingSwing(-d, 0, sign * (limit + 1e-4)), [], `d ${d}: outside, side ${sign}`);
    }
  }
});

test('2.6 the arc is widened by the target radius: at d = 80 a swing 0.9 rad off the dummy centre (beyond 45°) still hits', () => {
  assert.ok(0.9 > HALF && 0.9 < angleLimit(80, DUMMY_R));
  assert.deepStrictEqual(trainingSwing(-80, 0, 0.9), [FIRST_ACTIVE]);
  assert.deepStrictEqual(trainingSwing(-80, 0, -0.9), [FIRST_ACTIVE]);
  assert.deepStrictEqual(trainingSwing(-80, 0, 1.2), []);
  assert.deepStrictEqual(trainingSwing(-80, 0, -1.2), []);
});

test('2.6 arc against a fighter: hit just inside half + asin(26 / d), miss just outside, on both sides', () => {
  for (const d of [60, 80, 110]) {
    const limit = angleLimit(d, FIGHTER_R);
    for (const sign of [1, -1]) {
      assert.deepStrictEqual(duelSwing(d, sign * (limit - 1e-4)), [FIRST_ACTIVE], `d ${d}: inside, side ${sign}`);
      assert.deepStrictEqual(duelSwing(d, sign * (limit + 1e-4)), [], `d ${d}: outside, side ${sign}`);
    }
  }
});

test('2.6 the arc works across the ±π seam: a fighter left of its target swinging at π − 0.5 and −π + 0.5', () => {
  // Fighter 1 stands right of fighter 0, so the direction to its target is π.
  for (const aim of [Math.PI - 0.5, -Math.PI + 0.5, Math.PI, 3.1, -3.1]) {
    const state = duelAt('knight', 'knight');
    const events = runTicks(state, T.L, only(1, tapOn([1], aim)));
    assert.deepStrictEqual(ticksOf(events, 'hit'), [FIRST_ACTIVE], `aim ${aim}`);
  }
  const limit = angleLimit(80, FIGHTER_R);
  for (const aim of [Math.PI - (limit + 1e-3), -Math.PI + (limit + 1e-3)]) {
    const state = duelAt('knight', 'knight');
    const events = runTicks(state, T.L, only(1, tapOn([1], aim)));
    assert.deepStrictEqual(ticksOf(events, 'hit'), [], `aim ${aim} is outside the arc`);
  }
});

// ---- arcHit directly --------------------------------------------------------------------------

test('2.6 arcHit returns a boolean: true straight ahead in reach, false behind', () => {
  assert.strictEqual(probe(0, 60, 0, DUMMY_R), true);
  assert.strictEqual(probe(Math.PI, 60, 0, DUMMY_R), false);
  assert.strictEqual(probe(Math.PI / 2, 0, 70, FIGHTER_R), true, 'π/2 points down (+y)');
  assert.strictEqual(probe(-Math.PI / 2, 0, 70, FIGHTER_R), false);
  assert.strictEqual(probe(-Math.PI / 2, 0, -70, FIGHTER_R), true, '−π/2 points up (−y)');
});

test('2.6 arcHit reach: d > reach + tr misses, a little less hits (tr 22, 26, 0 and 40)', () => {
  for (const tr of [22, 26, 0, 40]) {
    const limit = REACH + tr;
    for (const phi of [0, 0.7, -2.3, Math.PI]) {
      const inside = limit - 1e-4;
      const outside = limit + 1e-4;
      assert.strictEqual(probe(phi, inside * Math.cos(phi), inside * Math.sin(phi), tr), true, `tr ${tr}, phi ${phi}: inside`);
      assert.strictEqual(probe(phi, outside * Math.cos(phi), outside * Math.sin(phi), tr), false, `tr ${tr}, phi ${phi}: outside`);
    }
  }
});

test('2.6 arcHit: d ≤ tr is a hit whatever the swing direction (the attacker stands inside the target circle)', () => {
  for (const angle of [0, 1, Math.PI, -2, -Math.PI / 2]) {
    assert.strictEqual(probe(angle, 0, 0, DUMMY_R), true, `coincident centres, angle ${angle}`);
    assert.strictEqual(probe(angle, 10, 0, DUMMY_R), true, `d = 10, angle ${angle}`);
    assert.strictEqual(probe(angle, DUMMY_R - 1e-4, 0, DUMMY_R), true, `d just under tr, angle ${angle}`);
    assert.strictEqual(probe(angle, 0, -(FIGHTER_R - 1e-4), FIGHTER_R), true);
  }
});

test('2.6 arcHit: just outside the target circle the angle rule applies again (pointing straight away misses)', () => {
  const d = DUMMY_R + 0.5;
  assert.ok(angleLimit(d, DUMMY_R) < Math.PI);
  assert.strictEqual(probe(Math.PI, d, 0, DUMMY_R), false);
  assert.strictEqual(probe(0, d, 0, DUMMY_R), true);
  assert.strictEqual(probe(angleLimit(d, DUMMY_R) - 1e-4, d, 0, DUMMY_R), true);
  assert.strictEqual(probe(angleLimit(d, DUMMY_R) + 1e-4, d, 0, DUMMY_R), false);
});

test('2.6 arcHit angle limit: |wrap(angleTo(T) − angle)| ≤ half + asin(min(1, tr / d)), both sides, many distances', () => {
  for (const tr of [22, 26, 40, 5]) {
    for (const d of [tr + 2, 30, 45, 60, 80, 100, REACH + tr - 1]) {
      if (d <= tr || d > REACH + tr) continue;
      const limit = angleLimit(d, tr);
      if (limit >= Math.PI - 1e-3) continue;
      for (const base of [0, 1.3, -2.9, Math.PI]) {
        const tx = d * Math.cos(base);
        const ty = d * Math.sin(base);
        for (const sign of [1, -1]) {
          assert.strictEqual(probe(base + sign * (limit - 1e-4), tx, ty, tr), true, `tr ${tr}, d ${d}, base ${base}, side ${sign}: inside`);
          assert.strictEqual(probe(base + sign * (limit + 1e-4), tx, ty, tr), false, `tr ${tr}, d ${d}, base ${base}, side ${sign}: outside`);
        }
      }
    }
  }
});

test('2.6 arcHit with a point target (radius 0): the limit is exactly half the arc (45°)', () => {
  for (const d of [1, 40, 85.9]) {
    assert.strictEqual(probe(HALF - 1e-4, d, 0, 0), true);
    assert.strictEqual(probe(HALF + 1e-4, d, 0, 0), false);
    assert.strictEqual(probe(-(HALF - 1e-4), d, 0, 0), true);
    assert.strictEqual(probe(-(HALF + 1e-4), d, 0, 0), false);
  }
  assert.strictEqual(probe(2, 0, 0, 0), true, 'd = 0 ≤ tr = 0 is a hit');
});

test('2.6 arcHit handles the ±π seam (the angle difference is wrapped)', () => {
  const at = (direction, d) => [d * Math.cos(direction), d * Math.sin(direction)];
  assert.strictEqual(probe(Math.PI - 0.05, ...at(-Math.PI + 0.05, 60), DUMMY_R), true);
  assert.strictEqual(probe(-Math.PI + 0.05, ...at(Math.PI - 0.05, 60), DUMMY_R), true);
  assert.strictEqual(probe(3, ...at(-3, 60), 0), true, '3 and −3 are 0.283 rad apart through the seam');
  assert.strictEqual(probe(-3, ...at(3, 60), 0), true);
  assert.strictEqual(probe(Math.PI, ...at(-Math.PI + 0.1, 60), 0), true);
  assert.strictEqual(probe(2.5, ...at(-2.5, 60), 0), false, '2.5 and −2.5 are 1.283 rad apart: outside 45°');
});

test('2.6 arcHit accepts unwrapped swing angles the same as their wrapped value', () => {
  const tau = 2 * Math.PI;
  for (const angle of [0.3, -1.2, 2.9]) {
    for (const [tx, ty] of [
      [70, 10],
      [-40, 50],
      [10, -90],
    ]) {
      const expected = specHit({ x: 0, y: 0 }, angle, { x: tx, y: ty }, DUMMY_R);
      assert.strictEqual(probe(angle, tx, ty, DUMMY_R), expected);
      assert.strictEqual(probe(angle + tau, tx, ty, DUMMY_R), expected, `angle ${angle} + 2π`);
      assert.strictEqual(probe(angle - tau, tx, ty, DUMMY_R), expected, `angle ${angle} − 2π`);
    }
  }
});

test('2.6 arcHit depends only on relative positions (translation invariance)', () => {
  for (const [ox, oy] of [
    [0, 0],
    [137, -55],
    [-200.5, 91.25],
  ]) {
    const attacker = { x: ox, y: oy, swing: { angle: 0.4 } };
    assert.strictEqual(arcHit(attacker, { x: ox + 70, y: oy + 30, radius: 22 }), true);
    assert.strictEqual(arcHit(attacker, { x: ox - 70, y: oy - 30, radius: 22 }), false);
    assert.strictEqual(arcHit(attacker, { x: ox + 120, y: oy, radius: 22 }), false);
  }
});

test('2.6 arcHit works on the fighter and dummy records of a state', () => {
  const state = trainingAt('knight', -80, 0);
  state.fighters[0].swing.angle = 0;
  assert.strictEqual(arcHit(state.fighters[0], state.dummy), true);
  state.fighters[0].swing.angle = Math.PI;
  assert.strictEqual(arcHit(state.fighters[0], state.dummy), false);
  const duel = duelAt('knight', 'barbarian');
  duel.fighters[0].swing.angle = 0;
  duel.fighters[1].swing.angle = 0;
  assert.strictEqual(arcHit(duel.fighters[0], duel.fighters[1]), true);
  assert.strictEqual(arcHit(duel.fighters[1], duel.fighters[0]), false, 'fighter 1 swings away from fighter 0');
});

test('2.6 arcHit agrees with the formula of 2.6 on 6000 pseudo-random cases', () => {
  const rng = mulberry32(20260614);
  let checked = 0;
  let hits = 0;
  for (let i = 0; i < 6000; i += 1) {
    const attacker = { x: (rng() - 0.5) * 400, y: (rng() - 0.5) * 400 };
    const angle = (rng() - 0.5) * 2 * Math.PI;
    const direction = rng() * 2 * Math.PI;
    const tr = [22, 26, 0, 10, 60][Math.floor(rng() * 5)];
    const d = rng() < 0.15 ? rng() * tr * 1.2 : rng() * (REACH + tr) * 1.25;
    const target = { x: attacker.x + d * Math.cos(direction), y: attacker.y + d * Math.sin(direction) };
    if (boundaryMargin(attacker, angle, target, tr) < 1e-6) continue;
    const expected = specHit(attacker, angle, target, tr);
    const actual = arcHit({ ...attacker, swing: { angle } }, { ...target, radius: tr });
    assert.strictEqual(actual, expected, `case ${i}: attacker ${JSON.stringify(attacker)}, angle ${angle}, target ${JSON.stringify(target)}, radius ${tr}`);
    checked += 1;
    if (expected) hits += 1;
  }
  assert.ok(checked > 5500, `only ${checked} cases were away from a boundary`);
  assert.ok(hits > 500 && hits < checked - 500, 'the sample must contain many hits and many misses');
});

test('3 arcHit reads reach and arcDegrees from the config it is given', () => {
  const short = altConfig((c) => {
    c.swing.reach = 40;
  });
  const long = altConfig((c) => {
    c.swing.reach = 150;
  });
  assert.strictEqual(probe(0, 80, 0, DUMMY_R), true);
  assert.strictEqual(probe(0, 80, 0, DUMMY_R, short), false, 'reach 40 + 22 < 80');
  assert.strictEqual(probe(0, 61.9, 0, DUMMY_R, short), true);
  assert.strictEqual(probe(0, 160, 0, DUMMY_R), false);
  assert.strictEqual(probe(0, 160, 0, DUMMY_R, long), true, 'reach 150 + 22 ≥ 160');

  const narrow = altConfig((c) => {
    c.swing.arcDegrees = 10;
  });
  const wide = altConfig((c) => {
    c.swing.arcDegrees = 180;
  });
  const narrowLimit = angleLimit(80, DUMMY_R, (5 * Math.PI) / 180);
  const wideLimit = angleLimit(80, DUMMY_R, Math.PI / 2);
  assert.strictEqual(probe(0.5, 80, 0, DUMMY_R), true);
  assert.strictEqual(probe(0.5, 80, 0, DUMMY_R, narrow), false);
  assert.strictEqual(probe(narrowLimit - 1e-4, 80, 0, DUMMY_R, narrow), true);
  assert.strictEqual(probe(narrowLimit + 1e-4, 80, 0, DUMMY_R, narrow), false);
  assert.strictEqual(probe(1.5, 80, 0, DUMMY_R), false);
  assert.strictEqual(probe(1.5, 80, 0, DUMMY_R, wide), true);
  assert.strictEqual(probe(wideLimit - 1e-4, 80, 0, DUMMY_R, wide), true);
  assert.strictEqual(probe(wideLimit + 1e-4, 80, 0, DUMMY_R, wide), false);
});

test('2.6 the simulation and arcHit agree: a tapped swing from random spots hits exactly when arcHit says so', () => {
  const rng = mulberry32(77);
  let hits = 0;
  let misses = 0;
  for (let i = 0; i < 300; i += 1) {
    const d = 50 + rng() * 75;
    const phi = rng() * 2 * Math.PI;
    const x = d * Math.cos(phi);
    const y = d * Math.sin(phi);
    const aim = Math.atan2(-y, -x) + (rng() - 0.5) * 3;
    const dummy = { x: 0, y: 0 };
    if (boundaryMargin({ x, y }, aim, dummy, DUMMY_R) < 1e-6) continue;
    const expected = specHit({ x, y }, aim, dummy, DUMMY_R);
    const ticks = trainingSwing(x, y, aim);
    assert.deepStrictEqual(ticks, expected ? [FIRST_ACTIVE] : [], `case ${i}: from (${x}, ${y}) aiming ${aim}`);
    if (expected) hits += 1;
    else misses += 1;
  }
  assert.ok(hits > 40 && misses > 40, `the sample must contain both outcomes (${hits} hits, ${misses} misses)`);
});

test('2.6 a fighter may keep attacking the dummy from contact distance (48 wu): the hit lands on the first active tick', () => {
  const state = trainingAt('knight', -48, 0);
  const events = runTicks(state, T.L, only(0, frame({ aim: 0, attack: true, moveX: 1 })));
  assert.deepStrictEqual(ticksOf(events, 'hit'), [FIRST_ACTIVE]);
});

// ---- the target circle is the target's own circle ----------------------------------------------

test('2.6 / 6.2 reach uses the radius stored on the target fighter: a radius 40 target is hit from 120 wu, a radius 26 target is not', () => {
  // 6.2: step reads `radius` from the fighter. Reach limit = 86 + target radius: 112 for 26, 126 for 40.
  const swingAt = (targetRadius, attackerRadius) => {
    const state = duelAt('knight', 'knight', { ax: -60, bx: 60 });
    state.fighters[0].radius = attackerRadius;
    state.fighters[1].radius = targetRadius;
    return ofType(runTicks(state, T.L, only(0, tapOn([1], 0))), 'hit').map((h) => [h.tick, h.targetId]);
  };
  assert.deepStrictEqual(swingAt(FIGHTER_R, FIGHTER_R), [], '120 wu is beyond 86 + 26');
  assert.deepStrictEqual(swingAt(40, FIGHTER_R), [[FIRST_ACTIVE, 1]], '120 wu is inside 86 + 40');
  assert.deepStrictEqual(swingAt(FIGHTER_R, 40), [], 'the attacker radius plays no part in the hit test');
});

test('2.6 / 6.2 the arc widening asin(tr / d) uses the radius stored on the target fighter', () => {
  // At d = 100 the limit is 45° + asin(26 / 100) = 1.0484 rad for radius 26 and 45° + asin(40 / 100) = 1.1969 rad for radius 40.
  const offset = 1.12;
  assert.ok(offset > angleLimit(100, FIGHTER_R) + 0.05 && offset < angleLimit(100, 40) - 0.05);
  const swingAt = (targetRadius, attackerRadius, aim) => {
    const state = duelAt('knight', 'knight', { ax: -50, bx: 50 });
    state.fighters[0].radius = attackerRadius;
    state.fighters[1].radius = targetRadius;
    return ticksOf(runTicks(state, T.L, only(0, tapOn([1], aim))), 'hit');
  };
  for (const aim of [offset, -offset]) {
    assert.deepStrictEqual(swingAt(FIGHTER_R, FIGHTER_R, aim), [], `radius 26, aim ${aim}`);
    assert.deepStrictEqual(swingAt(40, FIGHTER_R, aim), [FIRST_ACTIVE], `radius 40, aim ${aim}`);
    assert.deepStrictEqual(swingAt(FIGHTER_R, 40, aim), [], `attacker radius 40, aim ${aim}`);
  }
});

// ---- positions used by the hit test (2.10 step 7) ----------------------------------------------

test('2.10 step 7 hit tests use the positions after the collisions: a target held back by the fence is in reach', () => {
  // Fighter 1 leans on the fence limit at (244, 0) and keeps walking outward: before the clamp of each tick it
  // stands at 247.5. Fighter 0 is 111 wu from the clamped position (limit 112) and 114.5 wu from the unclamped one.
  const limit = CONFIG.arena.grassRadius - FIGHTER_R;
  const state = duelAt('knight', 'knight', { ax: limit - 111, ay: 0, bx: limit, by: 0 });
  const events = runTicks(state, T.L, (tick) => ({
    0: frame({ aim: 0, attack: tick === 1 }),
    1: frame({ aim: Math.PI, moveX: 1 }),
  }));
  const hits = ofType(events, 'hit');
  assert.deepStrictEqual(hits.map((h) => [h.tick, h.attackerId, h.targetId]), [[FIRST_ACTIVE, 0, 1]]);
  assert.ok(Math.abs(hits[0].x - limit) <= 1e-6, `the hit is reported at the clamped position (x = ${hits[0].x})`);
});

test('2.10 step 7 hit tests use the positions after the collisions: an attacker held back by the fence is in reach', () => {
  // Fighter 0 leans on the fence at (−244, 0), walks outward (1.75 wu per tick while it swings) and swings inward.
  // Its target is 111 wu from the clamped position and 112.75 wu from the unclamped one.
  const limit = CONFIG.arena.grassRadius - FIGHTER_R;
  const state = duelAt('knight', 'knight', { ax: -limit, ay: 0, bx: -limit + 111, by: 0 });
  const events = runTicks(state, T.L, only(0, (tick) => frame({ aim: 0, attack: tick === 1, moveX: -1 })));
  assert.deepStrictEqual(ofType(events, 'hit').map((h) => [h.tick, h.attackerId, h.targetId]), [[FIRST_ACTIVE, 0, 1]]);
});

// ---- the two distance rules at exact equality --------------------------------------------------

test('2.6 arcHit: "if d > reach + tr: miss" is strict, a target at exactly d = reach + tr straight ahead is hit', () => {
  for (const tr of [22, 26, 0, 40]) {
    const limit = REACH + tr; // 108, 112, 86, 126: whole numbers, so the distance is exact
    assert.strictEqual(probe(0, limit, 0, tr), true, `tr ${tr}: on the +x axis`);
    assert.strictEqual(probe(Math.PI, -limit, 0, tr), true, `tr ${tr}: on the −x axis`);
    assert.strictEqual(probe(Math.PI / 2, 0, limit, tr), true, `tr ${tr}: on the +y axis`);
    assert.strictEqual(probe(-Math.PI / 2, 0, -limit, tr), true, `tr ${tr}: on the −y axis`);
    assert.strictEqual(probe(0, limit + 1, 0, tr), false, `tr ${tr}: 1 wu further`);
  }
});

test('2.6 arcHit: "else if d ≤ tr: hit" includes equality, at exactly d = tr the swing direction does not matter', () => {
  // Without the equality the angle rule would apply: its limit at d = tr is 45° + asin(1) = 135°, so a swing
  // pointing straight away from the target (180°) would miss.
  for (const tr of [22, 26, 40]) {
    assert.strictEqual(probe(Math.PI, tr, 0, tr), true, `tr ${tr}: pointing straight away`);
    assert.strictEqual(probe(0, -tr, 0, tr), true, `tr ${tr}: pointing straight away (other side)`);
    assert.strictEqual(probe(Math.PI / 2, 0, -tr, tr), true, `tr ${tr}: pointing straight away (target above)`);
    assert.strictEqual(probe(2.9, tr, 0, tr), true, `tr ${tr}: 166° off`);
  }
});

test('2.6 a dummy at exactly d = reach + radius (108 wu) is in reach of a swing aimed at it', () => {
  assert.deepStrictEqual(trainingSwing(-(REACH + DUMMY_R), 0, 0), [FIRST_ACTIVE]);
  assert.deepStrictEqual(trainingSwing(0, REACH + DUMMY_R, -Math.PI / 2), [FIRST_ACTIVE]);
  assert.deepStrictEqual(trainingSwing(-(REACH + DUMMY_R + 0.5), 0, 0), []);
});

// ---- the "≤" of the angle rule, on an exact boundary -------------------------------------------

test('2.6 the angle rule is "≤": with a zero-width arc a point target exactly on the swing axis is hit, and one just off the axis is missed', () => {
  // arcDegrees 0 gives half = 0 exactly, and a target radius of 0 gives asin(tr / d) = 0 exactly, so the
  // limit of the rule is exactly 0. A target straight toward +x has angleTo(T) = atan2(0, positive) = 0
  // exactly. This is the one place where a case can stand on the boundary without any rounding.
  const line = altConfig((c) => {
    c.swing.arcDegrees = 0;
  });
  const attacker = { x: -30, y: 7, swing: { angle: 0 } };
  assert.strictEqual(arcHit(attacker, { x: 40, y: 7, radius: 0 }, line), true, 'on the axis: |0| ≤ 0 is a hit');
  assert.strictEqual(arcHit(attacker, { x: -29, y: 7, radius: 0 }, line), true, 'on the axis, 1 wu away');
  assert.strictEqual(arcHit(attacker, { x: 40, y: 7.001, radius: 0 }, line), false, 'just off the axis on one side');
  assert.strictEqual(arcHit(attacker, { x: 40, y: 6.999, radius: 0 }, line), false, 'just off the axis on the other side');
  assert.strictEqual(arcHit(attacker, { x: -100, y: 7, radius: 0 }, line), false, 'behind the attacker');
  // Reach for a point target: d > reach + 0 is a miss, d = reach is not.
  assert.strictEqual(arcHit(attacker, { x: -30 + REACH, y: 7, radius: 0 }, line), true, 'exactly at the reach');
  assert.strictEqual(arcHit(attacker, { x: -30 + REACH + 0.001, y: 7, radius: 0 }, line), false, 'just beyond the reach');
  // The same point targets with the default 90° arc: the limit is 45° on both sides.
  const fortyFour = (44 * Math.PI) / 180;
  const fortySix = (46 * Math.PI) / 180;
  for (const sign of [1, -1]) {
    assert.strictEqual(arcHit({ x: 0, y: 0, swing: { angle: 0 } }, { x: 50 * Math.cos(sign * fortyFour), y: 50 * Math.sin(sign * fortyFour), radius: 0 }), true);
    assert.strictEqual(arcHit({ x: 0, y: 0, swing: { angle: 0 } }, { x: 50 * Math.cos(sign * fortySix), y: 50 * Math.sin(sign * fortySix), radius: 0 }), false);
  }
});

// ---- once per target, across a dummy reset ------------------------------------------------------

test('2.6 once per target also holds across a dummy reset: a swing that broke the dummy cannot hit it again when it stands up inside the same hit window (config copy with a 120-tick window)', () => {
  // Default timings never let a dummy reset inside the swing that broke it. This config copy does:
  // W = 9, A = 120, C = 180 (so R = 51, L = 180), and a dummy of 15 health that one Barbarian blow breaks.
  // Tick 10: hit and break. Tick 82: reset, with the same swing still active (ticks 10 to 129) and the dummy
  // still in its arc. "One swing can hit a given target at most once": the next hit is the next swing's.
  const config = altConfig((c) => {
    c.swing.active = 2.0;
    c.swing.cooldown = 3.0;
    c.training.dummy.maxHealth = 15;
  });
  const state = trainingAt('barbarian', -80, 0, { config });
  const fighter = state.fighters[0];
  assert.deepStrictEqual([fighter.windupTicks, fighter.swingTicks], [9, 180]);
  const events = runToTick(state, 129, only(0, holdAttack(0)), config);
  assert.deepStrictEqual(events.map((e) => [e.type, e.tick]), [
    ['swing', 1],
    ['hit', 10],
    ['dummyBroken', 10],
    ['dummyReset', 82],
  ]);
  assert.equal(fighter.swing.phase, 'active', 'tick 129 is the last tick of the hit window');
  assert.deepStrictEqual(fighter.swing.hitIds, ['dummy']);
  assert.equal(state.dummy.health, 15, 'the dummy stands at full health, untouched since its reset');
  assert.equal(state.dummy.broken, false);
  assert.deepStrictEqual(state.stats, { lastHit: 15, totalDamage: 15, hitCount: 1 });

  const later = runToTick(state, 190, only(0, holdAttack(0)), config);
  assert.deepStrictEqual(later.map((e) => [e.type, e.tick]), [
    ['swing', 181],
    ['hit', 190],
    ['dummyBroken', 190],
  ]);
  assert.deepStrictEqual(state.stats, { lastHit: 15, totalDamage: 30, hitCount: 2 });
});

// ---- the far corners of the arc: the formula is the definition ----------------------------------

test('2.6 the formula is the definition of a hit: near a far corner of the arc it hits a target that exact sector contact would miss', () => {
  // Positions are given in the frame of one edge ray of the arc (45° from the swing axis): `along` the ray
  // and `side` wu outside it. Past the end of the ray (along > reach) the nearest point of the sector is its
  // corner, so true circle-sector contact needs hypot(along − reach, side) ≤ tr. The formula of 2.6 only asks
  // for d ≤ reach + tr and side ≤ tr, which is the "slightly more generous" region the spec describes.
  const corner = (along, side, sign) => {
    const h = sign * HALF;
    return { x: along * Math.cos(h) - sign * side * Math.sin(h), y: along * Math.sin(h) + sign * side * Math.cos(h) };
  };
  const attacker = { x: 0, y: 0, swing: { angle: 0 } };
  for (const sign of [1, -1]) {
    // Dummy-sized target: 104.9 wu away, 26.2 wu from the corner (more than its radius 22), 20 wu beside the ray.
    assert.ok(Math.hypot(103 - REACH, 20) > DUMMY_R + 4, 'the case is clearly outside exact sector contact');
    assert.strictEqual(arcHit(attacker, { ...corner(103, 20, sign), radius: DUMMY_R }), true, `dummy radius, corner ${sign}`);
    // Fighter-sized target: 106.7 wu away, 30 wu from the corner (radius 26), 24 wu beside the ray.
    assert.ok(Math.hypot(104 - REACH, 24) > FIGHTER_R + 3);
    assert.strictEqual(arcHit(attacker, { ...corner(104, 24, sign), radius: FIGHTER_R }), true, `fighter radius, corner ${sign}`);
    // Controls just outside the formula: more than tr beside the ray, or more than reach + tr away.
    assert.strictEqual(arcHit(attacker, { ...corner(103, 23.5, sign), radius: DUMMY_R }), false, 'side 23.5 > 22');
    assert.strictEqual(arcHit(attacker, { ...corner(107, 20, sign), radius: DUMMY_R }), false, 'd = 108.9 > 108');
    assert.strictEqual(arcHit(attacker, { ...corner(104, 27.5, sign), radius: FIGHTER_R }), false, 'side 27.5 > 26');
  }

  // The same through step: the dummy sits at such a corner of a Knight's swing and is hit on tick 10.
  for (const sign of [1, -1]) {
    const offset = corner(103, 20, sign);
    const state = trainingAt('knight', -offset.x, -offset.y, { aim: 0 });
    const events = runTicks(state, LAST_ACTIVE, only(0, tapOn([1], 0)));
    assert.deepStrictEqual(ticksOf(events, 'hit'), [FIRST_ACTIVE], `dummy at a far corner (${sign})`);
  }
  // And a fighter target at a far corner of the other fighter's swing.
  for (const sign of [1, -1]) {
    const offset = corner(104, 24, sign);
    const state = duelAt('knight', 'knight', { ax: -60, ay: 0, bx: -60 + offset.x, by: offset.y });
    const events = runTicks(state, LAST_ACTIVE, only(0, tapOn([1], 0)));
    assert.deepStrictEqual(ofType(events, 'hit').map((h) => [h.tick, h.attackerId, h.targetId]), [[FIRST_ACTIVE, 0, 1]], `fighter at a far corner (${sign})`);
  }
});
