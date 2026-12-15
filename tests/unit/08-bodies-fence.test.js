// Topic 8: solid bodies and the shore hold (SPEC 2.1, 2.5 "Bodies").

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import {
  EPS,
  assertClose,
  dist,
  duelAt,
  frame,
  hitSeries,
  holdAttack,
  only,
  placeFighter,
  radial,
  runTicks,
  runToTick,
  tapOn,
  timing,
  trainingAt,
} from './helpers.js';

const T = timing();
const R = CONFIG.fighter.radius;
const HOLD = CONFIG.arena.grassRadius - R;
const DUMMY_CONTACT = R + CONFIG.training.dummy.radius; // 48
const FIGHTER_CONTACT = 2 * R; // 52
const STEP = CONFIG.fighter.moveSpeed / CONFIG.tickRate;

test('2.1 / 2.5 contact distances are 48 wu from the dummy and 52 wu between fighters', () => {
  assert.equal(DUMMY_CONTACT, 48);
  assert.equal(FIGHTER_CONTACT, 52);
});

// ---- shore hold ------------------------------------------------------------------------------------

test('K4 2.1 a fighter walking straight out ends exactly on the shore hold limit in sixteen directions over three seconds', () => {
  for (let k = 0; k < 16; k += 1) {
    const angle = (k * Math.PI) / 8 + 0.1;
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const state = trainingAt('knight', 100 * ux, 100 * uy, { aim: angle });
    for (let tick = 1; tick <= CONFIG.tickRate * 3; tick += 1) {
      runTicks(state, 1, only(0, frame({ aim: angle, moveX: ux, moveY: uy })));
      assert.ok(radial(state.fighters[0]) <= HOLD + EPS, `direction ${k}: beyond the shore hold on tick ${tick}`);
    }
    const f = state.fighters[0];
    assertClose(radial(f), HOLD, EPS, `direction ${k}: distance from the centre`);
    assertClose(f.x, HOLD * ux, EPS, `direction ${k}: x`);
    assertClose(f.y, HOLD * uy, EPS, `direction ${k}: y`);
  }
});

test('2.1 held toward the shore hold from the spawn in seven key directions the fighter ends on the limit and never passes it', () => {
  // Moving right from the spawn runs head-on into the dummy; that case is tested below.
  const directions = [
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ];
  for (const [mx, my] of directions) {
    const state = trainingAt('knight', CONFIG.training.playerSpawn.x, CONFIG.training.playerSpawn.y, { aim: 0 });
    for (let tick = 1; tick <= 300; tick += 1) {
      runTicks(state, 1, only(0, frame({ moveX: mx, moveY: my })));
      assert.ok(radial(state.fighters[0]) <= HOLD + EPS, `(${mx}, ${my}): beyond the shore hold on tick ${tick}`);
    }
    assertClose(radial(state.fighters[0]), HOLD, EPS, `(${mx}, ${my}): final distance from the centre`);
  }
});

test('2.1 the shore hold stops a fighter at the same limit whatever its speed along the shore hold', () => {
  const state = trainingAt('barbarian', 0, HOLD - STEP, { aim: 0 });
  for (let tick = 1; tick <= 200; tick += 1) {
    runTicks(state, 1, only(0, frame({ moveX: 1, moveY: 0.4 })));
    assert.ok(radial(state.fighters[0]) <= HOLD + EPS, `beyond the shore hold on tick ${tick}`);
  }
  assertClose(radial(state.fighters[0]), HOLD, EPS, 'final distance from the centre');
});

test('K4 2.5 between the hold and shore only inward movement can change the hold', () => {
  const r = (HOLD + CONFIG.arena.grassRadius) / 2;
  const state = trainingAt('knight', 0, -r);
  const f = state.fighters[0];
  runTicks(state, 1);
  assert.equal(f.y, -r);
  for (let i = 0; i < CONFIG.tickRate; i++) {
    runTicks(state, 1, [{ moveY: -1 }]);
    assertClose(radial(f), r);
  }
  runTicks(state, 1, [{ moveY: 1 }]);
  assertClose(radial(f), r - STEP);
  runTicks(state, 1, [{ moveY: -1 }]);
  assertClose(radial(f), r - STEP);
  runTicks(state, Math.ceil(R / STEP), [{ moveY: 1 }]);
  assert.ok(radial(f) < HOLD);
  runTicks(state, CONFIG.tickRate, [{ moveY: -1 }]);
  assertClose(radial(f), HOLD);
});

test('2.1 / 6.2 the shore hold limit uses the radius stored on the fighter', () => {
  const state = trainingAt('knight', -150, 0, { aim: Math.PI });
  state.fighters[0].radius = 40;
  runTicks(state, 80, only(0, frame({ aim: Math.PI, moveX: -1 })));
  assertClose(state.fighters[0].x, -(CONFIG.arena.grassRadius - 40), EPS, 'x');
});

// ---- dummy ------------------------------------------------------------------------------------

test('2.5 a fighter walking head-on into the dummy stops at 48 wu and stays there', () => {
  const state = trainingAt('knight', CONFIG.training.playerSpawn.x, 0, { aim: 0 });
  for (let tick = 1; tick <= 90; tick += 1) {
    runTicks(state, 1, only(0, frame({ moveX: 1 })));
    assert.ok(dist(state.fighters[0], state.dummy) >= DUMMY_CONTACT - EPS, `inside the dummy on tick ${tick}`);
  }
  const f = state.fighters[0];
  assertClose(f.x, -DUMMY_CONTACT, EPS, 'x');
  assertClose(f.y, 0, EPS, 'y');
  assertClose(f.vx, 0, 1e-4, 'vx once blocked');
  assert.deepStrictEqual({ x: state.dummy.x, y: state.dummy.y }, { x: 0, y: 0 }, 'the dummy never moves');
});

test('2.5 from sixteen directions a fighter walking at the dummy ends 48 wu from its centre on the same line', () => {
  for (let k = 0; k < 16; k += 1) {
    const angle = (k * Math.PI) / 8 + 0.05;
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const state = trainingAt('barbarian', 120 * ux, 120 * uy);
    for (let tick = 1; tick <= 60; tick += 1) {
      runTicks(state, 1, only(0, frame({ aim: angle + Math.PI, moveX: -ux, moveY: -uy })));
      assert.ok(dist(state.fighters[0], state.dummy) >= DUMMY_CONTACT - EPS, `direction ${k}: inside the dummy on tick ${tick}`);
    }
    assertClose(state.fighters[0].x, DUMMY_CONTACT * ux, EPS, `direction ${k}: x`);
    assertClose(state.fighters[0].y, DUMMY_CONTACT * uy, EPS, `direction ${k}: y`);
  }
});

test('2.5 a fighter walking at the dummy off-centre slides around it and never comes closer than 48 wu', () => {
  const state = trainingAt('knight', -130, 10, { aim: 0 });
  let closest = Infinity;
  for (let tick = 1; tick <= 200; tick += 1) {
    runTicks(state, 1, only(0, frame({ moveX: 1 })));
    closest = Math.min(closest, dist(state.fighters[0], state.dummy));
    assert.ok(closest >= DUMMY_CONTACT - EPS, `inside the dummy on tick ${tick} (${closest})`);
  }
  assertClose(closest, DUMMY_CONTACT, 1e-3, 'it touched the dummy');
  assert.ok(state.fighters[0].x > 100, 'it got past the dummy');
  assert.deepStrictEqual({ x: state.dummy.x, y: state.dummy.y }, { x: 0, y: 0 });
});

test('2.5 an overlap with the dummy is resolved along the centre line: (−30, −30) is pushed out to 48 wu on the same ray', () => {
  const state = trainingAt('knight', -30, -30, { aim: 0 });
  runTicks(state, 1, only(0, frame()));
  assertClose(state.fighters[0].x, -DUMMY_CONTACT / Math.SQRT2, EPS, 'x');
  assertClose(state.fighters[0].y, -DUMMY_CONTACT / Math.SQRT2, EPS, 'y');
  assert.deepStrictEqual({ x: state.dummy.x, y: state.dummy.y }, { x: 0, y: 0 });
});

test('2.5 a fighter whose centre coincides with the dummy is pushed toward −x', () => {
  const state = trainingAt('knight', 0, 0, { aim: 0 });
  runTicks(state, 1, only(0, frame()));
  assertClose(state.fighters[0].x, -DUMMY_CONTACT, EPS, 'x');
  assertClose(state.fighters[0].y, 0, EPS, 'y');
  assert.deepStrictEqual({ x: state.dummy.x, y: state.dummy.y }, { x: 0, y: 0 });
});

test('2.9 the dummy stays solid while it is broken', () => {
  const state = trainingAt('barbarian', -80, 0);
  runToTick(state, hitSeries('barbarian').at(-1).tick, only(0, holdAttack(0)));
  assert.equal(state.dummy.broken, true);
  for (let tick = 1; tick < T.RESET; tick += 1) {
    runTicks(state, 1, only(0, frame({ moveX: 1 })));
    assert.equal(state.dummy.broken, true);
    assert.ok(dist(state.fighters[0], state.dummy) >= DUMMY_CONTACT - EPS, `inside the broken dummy on tick ${tick}`);
  }
  assertClose(state.fighters[0].x, -DUMMY_CONTACT, EPS, 'x');
});

test('2.5 / 6.2 the dummy contact distance uses the radius stored on the fighter: radius 40 stops at 62', () => {
  const state = trainingAt('knight', -130, 0, { aim: 0 });
  state.fighters[0].radius = 40;
  runTicks(state, 60, only(0, frame({ moveX: 1 })));
  assertClose(state.fighters[0].x, -(40 + CONFIG.training.dummy.radius), EPS, 'x');
});

// ---- fighter against fighter ------------------------------------------------------------------

test('2.5 two fighters walking into each other from their spawns stay at least 52 wu apart and end 26 wu either side of the middle', () => {
  const state = duelAt('knight', 'barbarian', { ax: -150, bx: 150 });
  for (let tick = 1; tick <= 120; tick += 1) {
    runTicks(state, 1, { 0: frame({ aim: 0, moveX: 1 }), 1: frame({ aim: Math.PI, moveX: -1 }) });
    assert.ok(dist(state.fighters[0], state.fighters[1]) >= FIGHTER_CONTACT - EPS, `overlap on tick ${tick}`);
  }
  assertClose(state.fighters[0].x, -R, EPS, 'fighter 0 x');
  assertClose(state.fighters[1].x, R, EPS, 'fighter 1 x');
  assertClose(dist(state.fighters[0], state.fighters[1]), FIGHTER_CONTACT, EPS, 'final distance');
});

test('2.5 a walking fighter pushes a standing one: each takes half of the overlap and they stay 52 wu apart', () => {
  const state = duelAt('knight', 'knight', { ax: -R, bx: R });
  for (let tick = 1; tick <= 40; tick += 1) {
    runTicks(state, 1, { 0: frame({ aim: 0, moveX: 1 }) });
    assertClose(state.fighters[0].x, -R + (tick * STEP) / 2, EPS, `walker x after tick ${tick}`);
    assertClose(state.fighters[1].x, R + (tick * STEP) / 2, EPS, `pushed x after tick ${tick}`);
    assertClose(dist(state.fighters[0], state.fighters[1]), FIGHTER_CONTACT, EPS, `distance after tick ${tick}`);
  }
});

test('2.5 two fighters meeting at an angle never overlap (away from the shore hold)', () => {
  const state = duelAt('knight', 'barbarian', { ax: -80, ay: -60, bx: 80, by: -50 });
  let checked = 0;
  let touching = 0;
  for (let tick = 1; tick <= 150; tick += 1) {
    runTicks(state, 1, { 0: frame({ aim: 0, moveX: 1, moveY: 0.6 }), 1: frame({ aim: Math.PI, moveX: -1, moveY: 0.5 }) });
    // Near the shore hold a small overlap may remain (2.5: "under 1 wu"), so the exact check stops before it.
    if (radial(state.fighters[0]) > HOLD - 8 || radial(state.fighters[1]) > HOLD - 8) break;
    checked += 1;
    assert.ok(
      dist(state.fighters[0], state.fighters[1]) >= FIGHTER_CONTACT - EPS,
      `overlap on tick ${tick}: ${dist(state.fighters[0], state.fighters[1])}`,
    );
    if (dist(state.fighters[0], state.fighters[1]) <= FIGHTER_CONTACT + EPS) touching += 1;
  }
  assert.ok(checked >= 60, `only ${checked} ticks were checked`);
  assert.ok(touching >= 10, `the fighters were in contact on only ${touching} ticks`);
});

test('2.5 overlapping fighters are pushed apart along the centre line, half of the overlap each', () => {
  const state = duelAt('knight', 'knight', { ax: 0, ay: 100, bx: 30, by: 140 });
  assert.equal(dist(state.fighters[0], state.fighters[1]), 50);
  runTicks(state, 1, {});
  assertClose(state.fighters[0].x, -0.6, EPS, 'fighter 0 x');
  assertClose(state.fighters[0].y, 99.2, EPS, 'fighter 0 y');
  assertClose(state.fighters[1].x, 30.6, EPS, 'fighter 1 x');
  assertClose(state.fighters[1].y, 140.8, EPS, 'fighter 1 y');
});

test('2.5 fighters with coincident centres separate along x: the lower id toward −x, the higher id toward +x', () => {
  const state = duelAt('knight', 'barbarian');
  placeFighter(state, 0, 50, 50);
  placeFighter(state, 1, 50, 50);
  runTicks(state, 1, {});
  assertClose(state.fighters[0].x, 50 - R, EPS, 'fighter 0 x');
  assertClose(state.fighters[0].y, 50, EPS, 'fighter 0 y');
  assertClose(state.fighters[1].x, 50 + R, EPS, 'fighter 1 x');
  assertClose(state.fighters[1].y, 50, EPS, 'fighter 1 y');
});

test('K4 2.5 a fighter pushed into the shore hold by another stays inside the limit; the remaining overlap is under 1 wu', () => {
  const bx = HOLD - R;
  const state = duelAt('knight', 'knight', { ax: bx - FIGHTER_CONTACT - STEP, bx });
  for (let tick = 1; tick <= 120; tick += 1) {
    runTicks(state, 1, { 0: frame({ aim: 0, moveX: 1 }) });
    assert.ok(radial(state.fighters[0]) <= HOLD + EPS, `fighter 0 beyond the shore hold on tick ${tick}`);
    assert.ok(radial(state.fighters[1]) <= HOLD + EPS, `fighter 1 beyond the shore hold on tick ${tick}`);
    assert.ok(
      dist(state.fighters[0], state.fighters[1]) > FIGHTER_CONTACT - 1,
      `overlap of 1 wu or more on tick ${tick}: ${dist(state.fighters[0], state.fighters[1])}`,
    );
  }
  assertClose(state.fighters[1].x, HOLD, EPS, 'the pushed fighter is pinned on the shore hold');
});

test('2.5 / 6.2 fighter contact uses the radii stored on the fighters: 26 + 40 keeps them 66 wu apart', () => {
  const state = duelAt('knight', 'knight', { ax: -100, bx: 100 });
  state.fighters[1].radius = 40;
  for (let tick = 1; tick <= 80; tick += 1) {
    runTicks(state, 1, { 0: frame({ aim: 0, moveX: 1 }), 1: frame({ aim: Math.PI, moveX: -1 }) });
    assert.ok(dist(state.fighters[0], state.fighters[1]) >= 66 - EPS, `overlap on tick ${tick}`);
  }
  assertClose(dist(state.fighters[0], state.fighters[1]), 66, EPS, 'final distance');
});

// ---- defeated fighters ------------------------------------------------------------------------

test('2.5 a defeated fighter is not solid and does not move: the survivor walks straight through it', () => {
  const state = duelAt('barbarian', 'barbarian');
  state.fighters[1].health = 10;
  runTicks(state, 1 + state.fighters[0].windupTicks, only(0, tapOn([1], 0)));
  assert.equal(state.fighters[1].alive, false);
  const corpse = { x: state.fighters[1].x, y: state.fighters[1].y };
  assertClose(corpse.x, 40, EPS, 'the defeated fighter was not displaced');
  let closest = Infinity;
  for (let i = 0; i < 80; i += 1) {
    runTicks(state, 1, { 0: frame({ aim: 0, moveX: 1 }), 1: frame({ aim: Math.PI, moveX: -1, moveY: 1 }) });
    closest = Math.min(closest, dist(state.fighters[0], state.fighters[1]));
    assert.deepStrictEqual({ x: state.fighters[1].x, y: state.fighters[1].y }, corpse, 'a defeated fighter does not move');
  }
  assert.ok(closest < 2, `the survivor must pass through the body (closest ${closest})`);
  assert.ok(state.fighters[0].x > corpse.x + FIGHTER_CONTACT, 'the survivor ended on the far side');
});

test('2.5 a defeated fighter is not pushed by the survivor and does not push it', () => {
  const state = duelAt('barbarian', 'barbarian');
  state.fighters[1].health = 10;
  runTicks(state, 1 + state.fighters[0].windupTicks, only(0, tapOn([1], 0)));
  const corpse = { x: state.fighters[1].x, y: state.fighters[1].y };
  placeFighter(state, 0, corpse.x - 5, corpse.y);
  runTicks(state, 1, {});
  assertClose(state.fighters[0].x, corpse.x - 5, EPS, 'the survivor was not pushed out');
  assert.deepStrictEqual({ x: state.fighters[1].x, y: state.fighters[1].y }, corpse);
});

// ---- the four passes --------------------------------------------------------------------------

test('2.5 the overlap pass runs exactly 4 times per tick: pushing a fighter that leans on the shore hold leaves one sixteenth of the overlap', () => {
  // Fighter 1 stands on the shore hold limit. Fighter 0 touches it and walks 3.5 wu into it.
  // Pass 1 splits the 3.5 wu overlap (1.75 each) and its clamp puts fighter 1 back on the hold, so 1.75 wu is left.
  // Every further pass halves what is left: 0.875, 0.4375 and, after the fourth pass, 0.21875 wu.
  const state = duelAt('knight', 'knight', { ax: HOLD - FIGHTER_CONTACT, ay: 0, bx: HOLD, by: 0 });
  const inputs = { 0: frame({ aim: 0, moveX: 1 }), 1: frame({ aim: Math.PI }) };
  runTicks(state, 1, inputs);
  const left = STEP / 2 ** 4;
  assert.equal(left, 0.21875);
  assertClose(state.fighters[1].x, HOLD, 1e-9, 'fighter 1 x (the shore hold clamp is exact after the last pass)');
  assertClose(state.fighters[0].x, HOLD - FIGHTER_CONTACT + left, 1e-9, 'fighter 0 x');
  assertClose(FIGHTER_CONTACT - dist(state.fighters[0], state.fighters[1]), left, 1e-9, 'overlap left after the fourth pass');
  assertClose(state.fighters[0].y, 0, 0, 'fighter 0 y');
  assertClose(state.fighters[1].y, 0, 0, 'fighter 1 y');
  // Three passes would leave 0.4375 wu and five passes 0.109375 wu: both are far outside the tolerance above.
  // Second tick: the overlap before the passes is 3.5 + 0.21875, and again one sixteenth of it is left.
  runTicks(state, 1, inputs);
  const left2 = (STEP + left) / 2 ** 4;
  assert.equal(left2, 0.232421875);
  assertClose(state.fighters[0].x, HOLD - FIGHTER_CONTACT + left2, 1e-9, 'fighter 0 x after the second tick');
  assertClose(state.fighters[1].x, HOLD, 1e-9, 'fighter 1 x after the second tick');
});

test('2.5 the four passes at an angle: a fighter pushed against the shore hold off the axes matches the rules of 2.5 replayed by hand', () => {
  // The three rules of one pass for two fighters (no dummy in a duel), written out from the spec and run 4 times.
  const reference = (a, b) => {
    for (let pass = 0; pass < 4; pass += 1) {
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      const overlap = FIGHTER_CONTACT - d;
      if (overlap > 0) {
        const ux = (b.x - a.x) / d;
        const uy = (b.y - a.y) / d;
        a.x -= (ux * overlap) / 2;
        a.y -= (uy * overlap) / 2;
        b.x += (ux * overlap) / 2;
        b.y += (uy * overlap) / 2;
      }
      for (const f of [a, b]) {
        const r = Math.hypot(f.x, f.y);
        if (r > HOLD) {
          f.x *= HOLD / r;
          f.y *= HOLD / r;
        }
      }
    }
  };
  const bx = HOLD * 0.6, by = HOLD * 0.8;
  const state = duelAt('knight', 'knight', { ax: bx - 36, ay: by - 45, bx, by });
  assertClose(radial(state.fighters[1]), HOLD, 1e-9, 'fighter 1 starts on the shore hold limit');
  for (let tick = 1; tick <= 12; tick += 1) {
    const a = { x: state.fighters[0].x + STEP * 0.8, y: state.fighters[0].y + STEP * 0.6 };
    const b = { x: state.fighters[1].x, y: state.fighters[1].y };
    reference(a, b);
    runTicks(state, 1, { 0: frame({ aim: 0, moveX: 0.8, moveY: 0.6 }), 1: frame({ aim: Math.PI }) });
    assertClose(state.fighters[0].x, a.x, 1e-9, `fighter 0 x on tick ${tick}`);
    assertClose(state.fighters[0].y, a.y, 1e-9, `fighter 0 y on tick ${tick}`);
    assertClose(state.fighters[1].x, b.x, 1e-9, `fighter 1 x on tick ${tick}`);
    assertClose(state.fighters[1].y, b.y, 1e-9, `fighter 1 y on tick ${tick}`);
    assert.ok(radial(state.fighters[1]) <= HOLD + EPS);
    assert.ok(FIGHTER_CONTACT - dist(state.fighters[0], state.fighters[1]) < 1, 'the overlap left at the shore hold stays under 1 wu');
  }
});

// ---- slow approaches (the rules hold within 1e-6 wu, SPEC 1) -----------------------------------

test('2.1 the shore hold limit holds for a slow approach: a 0.0035 wu step across the limit is clamped back onto it', () => {
  const state = trainingAt('knight', -(HOLD - 0.001), 0, { aim: Math.PI });
  runTicks(state, 1, only(0, frame({ aim: Math.PI, moveX: -0.001 })));
  assertClose(state.fighters[0].x, -HOLD, EPS, 'x');
  assert.ok(radial(state.fighters[0]) <= HOLD + EPS, `beyond the shore hold: ${radial(state.fighters[0])}`);
});

test('2.5 dummy contact is exact for a slow approach: a 0.006 wu overlap is pushed back out to 48 wu', () => {
  const state = trainingAt('knight', -(DUMMY_CONTACT + 0.001), 0, { aim: 0 });
  runTicks(state, 1, only(0, frame({ moveX: 0.002 })));
  assertClose(state.fighters[0].x, -DUMMY_CONTACT, EPS, 'x');
});

test('2.5 fighter contact is exact for a slow approach: a 0.006 wu overlap is split and the two end 52 wu apart', () => {
  const state = duelAt('knight', 'knight', { ax: -(R + 0.001), bx: R });
  runTicks(state, 1, { 0: frame({ aim: 0, moveX: 0.002 }), 1: frame({ aim: Math.PI }) });
  assertClose(dist(state.fighters[0], state.fighters[1]), FIGHTER_CONTACT, EPS, 'distance');
  assertClose(state.fighters[0].x, -(R - 0.003), EPS, 'fighter 0 x');
  assertClose(state.fighters[1].x, R + 0.003, EPS, 'fighter 1 x');
});

// ---- the order of the rules inside one pass: dummy first, shore hold clamp last ----------------------

test('2.5 one pass is "dummy, then shore hold clamp": a fighter wedged between the dummy and the shore hold stays inside the shore hold exactly (config copy with the dummy near the shore hold)', () => {
  // With the dummy at the centre no fighter can touch the dummy and the shore hold at once. A config copy moves the
  // dummy close enough to the shore that the two contact circles intersect.
  const config = structuredClone(CONFIG);
  const dummyX = HOLD - 34;
  config.training.dummy.x = dummyX;
  config.training.dummy.y = 0;
  const state = trainingAt('knight', Math.sqrt(HOLD ** 2 - 100 ** 2), 100, { config });
  const me = state.fighters[0];
  assert.deepStrictEqual([state.dummy.x, state.dummy.y], [dummyX, 0], 'the dummy stands at the training.dummy position');

  // The rules of 2.5 replayed by hand for one fighter: move, then 4 × (dummy rule, clamp).
  const replay = (pos) => {
    let x = pos.x;
    let y = pos.y - STEP;
    for (let pass = 0; pass < 4; pass += 1) {
      const dx = x - dummyX;
      const d = Math.hypot(dx, y);
      if (d < DUMMY_CONTACT) {
        x = dummyX + (dx / d) * DUMMY_CONTACT;
        y = (y / d) * DUMMY_CONTACT;
      }
      const r = Math.hypot(x, y);
      if (r > HOLD) {
        x *= HOLD / r;
        y *= HOLD / r;
      }
    }
    return { x, y };
  };

  let wedgedTicks = 0;
  for (let n = 1; n <= 120; n += 1) {
    const expected = replay(me);
    runTicks(state, 1, only(0, frame({ moveY: -1 })), config);
    assertClose(me.x, expected.x, 1e-9, `x after tick ${n}`);
    assertClose(me.y, expected.y, 1e-9, `y after tick ${n}`);
    assert.ok(radial(me) <= HOLD + 1e-9, `tick ${n}: |position| = ${radial(me)} is beyond the shore hold limit`);
    assert.ok(me.y > 30, `tick ${n}: the fighter squeezed through the gap (y = ${me.y})`);
    if (dist(me, state.dummy) < DUMMY_CONTACT + 0.5 && radial(me) > HOLD - 0.5) wedgedTicks += 1;
  }
  assert.ok(wedgedTicks >= 60, `ticks spent wedged between the dummy and the shore hold: ${wedgedTicks}`);
  const x = (HOLD ** 2 - DUMMY_CONTACT ** 2 + dummyX ** 2) / (2 * dummyX);
  assertClose(me.x, x, 0.6, 'x of the wedge point');
  assertClose(me.y, Math.sqrt(HOLD ** 2 - x ** 2), 0.6, 'y of the wedge point');
  assert.deepStrictEqual([state.dummy.x, state.dummy.y], [dummyX, 0], 'the dummy never moves');
});
