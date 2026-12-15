// Topic 17: the simulation is driven by the config it is given (SPEC 3, 6.2 "A state belongs to the config it was
// created with", acceptance test D14b). Every test runs with a modified deep copy of CONFIG and expects the
// behaviour to follow the copy. The default behaviour is asserted next to it, so a hard-coded number shows up.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { createDuel, createTraining, setDummyArmor } from '../../src/core/sim.js';
import { CONFIG as FIXTURE } from '../fixtures/alt-config.js';
import {
  EPS,
  altConfig,
  assertAngle,
  assertClose,
  dist,
  duelAt,
  frame,
  holdAttack,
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

/** Swing start ticks and hit ticks of a fighter holding attack at (x, 0) for `until` ticks under `config`. */
function heldSwings(config, until, x = -80, classId = 'knight') {
  const state = trainingAt(classId, x, 0, { aim: 0, config });
  const events = runToTick(state, until, only(0, holdAttack(0)), config);
  return { state, swings: ticksOf(events, 'swing'), hits: ticksOf(events, 'hit'), events };
}

/** Hit ticks of one tapped swing from (x, y) along `aim` under `config`. */
function tappedHits(config, x, y, aim = 0) {
  const state = trainingAt('knight', x, y, { aim, config });
  const events = runTicks(state, timing(config).L, only(0, tapOn([1], aim)), config);
  return ticksOf(events, 'hit');
}

function stepDelta(state, inputs, config, id = 0) {
  const f = state.fighters[id];
  const before = { x: f.x, y: f.y };
  runTicks(state, 1, inputs, config);
  return { dx: f.x - before.x, dy: f.y - before.y };
}

// ---- tickRate ---------------------------------------------------------------------------------

test('3 tickRate 120: the tick counts double (windup 18, cooldown 72) and the fighter copies them', () => {
  const config = altConfig((c) => {
    c.tickRate = 120;
  });
  const t = timing(config);
  assert.deepStrictEqual({ W: t.W, A: t.A, C: t.C, R: t.R, L: t.L }, { W: 18, A: 12, C: 72, R: 42, L: 72 });
  const f = createTraining({ classId: 'knight' }, config).fighters[0];
  assert.equal(f.windupTicks, 18);
  assert.equal(f.swingTicks, 72);
  const { swings, hits } = heldSwings(config, 170);
  assert.deepStrictEqual(swings, [1, 73, 145]);
  assert.deepStrictEqual(hits, [19, 91, 163]);
});

test('3 tickRate 120: a tick moves 210 / 120 = 1.75 wu and vx is still 210 wu/s', () => {
  const config = altConfig((c) => {
    c.tickRate = 120;
  });
  const state = createTraining({ classId: 'knight' }, config);
  const { dx } = stepDelta(state, { 0: frame({ moveX: -1 }) }, config);
  assertClose(dx, -1.75, 1e-9, 'dx');
  assertClose(state.fighters[0].vx, -210, 1e-6, 'vx');
});

test('3 tickRate 120: timers and the countdown follow (flash 14, reset 144, countdown 360)', () => {
  const config = altConfig((c) => {
    c.tickRate = 120;
  });
  const state = trainingAt('knight', -80, 0, { config });
  runToTick(state, 19, only(0, tapOn([1])), config);
  assert.equal(state.dummy.flashLeft, 14);
  assert.equal(timing(config).RESET, 144);
  const duel = createDuel({ fighters: [{ classId: 'knight' }, { classId: 'knight' }] }, config);
  assert.equal(duel.countdownLeft, 360);
  const events = runToTick(duel, 400, {}, config);
  assert.deepStrictEqual(events, [{ type: 'fight', tick: 360 }]);
});

function rate120() {
  return altConfig((c) => {
    c.tickRate = 120;
  });
}

test('3 tickRate 120: the hit window is 12 ticks long (phases 18 / 12 / 42 over a 72-tick swing)', () => {
  const config = rate120();
  const state = trainingAt('knight', -130, 0, { aim: 0, config });
  const phases = [];
  for (let tick = 1; tick <= 73; tick += 1) {
    runTicks(state, 1, only(0, tapOn([1])), config);
    phases.push(state.fighters[0].swing.phase);
  }
  assert.deepStrictEqual(phases, [...Array(18).fill('windup'), ...Array(12).fill('active'), ...Array(42).fill('recover'), 'ready']);
  // The window is still open on tick 30 and closed on tick 31: the fighter is moved into range just before that tick.
  const lateHit = (moveInBeforeTick) => {
    const s = trainingAt('knight', -130, 0, { aim: 0, config });
    runToTick(s, moveInBeforeTick - 1, only(0, tapOn([1])), config);
    placeFighter(s, 0, -80, 0);
    return ticksOf(runToTick(s, 72, only(0, tapOn([1])), config), 'hit');
  };
  assert.deepStrictEqual(lateHit(30), [30]);
  assert.deepStrictEqual(lateHit(31), []);
});

test('3 tickRate 120: the press buffer is 18 ticks (a tap 17 ticks before the ready tick swings, 18 ticks before does not)', () => {
  const config = rate120();
  assert.equal(timing(config).BUFFER, 18);
  const starts = (taps) => {
    const state = trainingAt('knight', -130, 0, { aim: 0, config });
    return ticksOf(runToTick(state, 160, only(0, tapOn(taps)), config), 'swing');
  };
  assert.deepStrictEqual(starts([1, 73 - 17]), [1, 73]);
  assert.deepStrictEqual(starts([1, 73 - 18]), [1]);
});

test('3 tickRate 120: a hit sets flashLeft 14 and hitReactLeft 30, and the knockback is spread over 18 ticks', () => {
  const config = rate120();
  const state = duelAt('knight', 'knight', { config });
  runTicks(state, 19, only(0, tapOn([1], 0)), config);
  const target = state.fighters[1];
  assert.equal(target.flashLeft, 14);
  assert.equal(target.hitReactLeft, 30);
  assert.equal(target.knockback.total, 18);
  assert.equal(target.knockback.k, 0);
  for (let k = 0; k < 18; k += 1) {
    assert.ok(target.knockback !== null, `knockback ended before displacement ${k}`);
    const { dx } = stepDelta(state, {}, config, 1);
    assertClose(dx, (24 * 2 * (18 - k)) / (18 * 19), 1e-9, `displacement ${k}`);
  }
  assert.equal(target.knockback, null);
  assertClose(target.x, 64, EPS, 'x after the knockback');
  assert.equal(target.hitReactLeft, 12);
  assert.equal(target.flashLeft, 0);
});

test('3 tickRate 120: the dummy breaks on tick 451 and is back 144 ticks later, on tick 595', () => {
  const config = rate120();
  const state = trainingAt('barbarian', -80, 0, { config });
  const events = runToTick(state, 451, only(0, holdAttack(0)), config);
  assert.deepStrictEqual(ticksOf(events, 'hit'), [19, 91, 163, 235, 307, 379, 451]);
  assert.deepStrictEqual(ticksOf(events, 'dummyBroken'), [451]);
  assert.equal(state.dummy.resetLeft, 144);
  assert.deepStrictEqual(runToTick(state, 594, {}, config), []);
  assert.equal(state.dummy.broken, true);
  assert.deepStrictEqual(runTicks(state, 1, {}, config), [{ type: 'dummyReset', tick: 595 }]);
  assert.equal(state.dummy.health, 100);
});

test('3 tickRate 120: vy is scaled by the tick rate as well (1.75 wu per tick is 210 wu/s)', () => {
  const config = rate120();
  const state = createTraining({ classId: 'knight' }, config);
  const { dy } = stepDelta(state, { 0: frame({ moveY: -1 }) }, config);
  assertClose(dy, -1.75, 1e-9, 'dy');
  assertClose(state.fighters[0].vy, -210, 1e-6, 'vy');
  assertClose(state.fighters[0].vx, 0, 0, 'vx');
});

test('3 tickRate 40: every count follows the ticks rule (windup 6, active 4, swing 24, buffer 6, knockback 6, flash 5, react 10, reset 48)', () => {
  const config = altConfig((c) => {
    c.tickRate = 40;
  });
  const t = timing(config);
  assert.deepStrictEqual(
    { W: t.W, A: t.A, C: t.C, R: t.R, L: t.L, BUFFER: t.BUFFER, KNOCK: t.KNOCK, FLASH: t.FLASH, REACT: t.REACT, RESET: t.RESET },
    { W: 6, A: 4, C: 24, R: 14, L: 24, BUFFER: 6, KNOCK: 6, FLASH: 5, REACT: 10, RESET: 48 },
  );
  const { swings, hits } = heldSwings(config, 60);
  assert.deepStrictEqual(swings, [1, 25, 49]);
  assert.deepStrictEqual(hits, [7, 31, 55]);

  const tapped = trainingAt('knight', -130, 0, { aim: 0, config });
  const phases = [];
  for (let tick = 1; tick <= 25; tick += 1) {
    runTicks(tapped, 1, only(0, tapOn([1])), config);
    phases.push(tapped.fighters[0].swing.phase);
  }
  assert.deepStrictEqual(phases, [...Array(6).fill('windup'), ...Array(4).fill('active'), ...Array(14).fill('recover'), 'ready']);

  const starts = (taps) => {
    const state = trainingAt('knight', -130, 0, { aim: 0, config });
    return ticksOf(runToTick(state, 60, only(0, tapOn(taps)), config), 'swing');
  };
  assert.deepStrictEqual(starts([1, 25 - 5]), [1, 25], 'a tap 5 ticks early is still buffered');
  assert.deepStrictEqual(starts([1, 25 - 6]), [1], 'a tap 6 ticks early is forgotten');

  const duel = duelAt('knight', 'knight', { config });
  runTicks(duel, 7, only(0, tapOn([1], 0)), config);
  assert.equal(duel.fighters[1].flashLeft, 5);
  assert.equal(duel.fighters[1].hitReactLeft, 10);
  assert.equal(duel.fighters[1].knockback.total, 6);
  assertClose(stepDelta(duel, {}, config, 1).dx, (24 * 2 * 6) / (6 * 7), 1e-9, 'first knockback displacement');
  runTicks(duel, 5, {}, config);
  assert.equal(duel.fighters[1].knockback, null);
  assertClose(duel.fighters[1].x, 64, EPS, 'x after the knockback');

  const training = trainingAt('barbarian', -80, 0, { config });
  const events = runToTick(training, 151, only(0, holdAttack(0)), config);
  assert.deepStrictEqual(ticksOf(events, 'dummyBroken'), [151], 'seventh hit: 7 + 6 × 24');
  assert.equal(training.dummy.resetLeft, 48);
  assert.deepStrictEqual(ticksOf(runToTick(training, 199, {}, config), 'dummyReset'), [199]);
  assertClose(stepDelta(createTraining({ classId: 'knight' }, config), { 0: frame({ moveX: -1 }) }, config).dx, -5.25, 1e-9, 'one tick of walking');
});

// ---- arena and fighter ------------------------------------------------------------------------

for (const grassRadius of [200, 320]) {
  test(`3 arena.grassRadius ${grassRadius}: the fence stops a fighter at ${grassRadius - 26} wu`, () => {
    const config = altConfig((c) => {
      c.arena.grassRadius = grassRadius;
    });
    const state = trainingAt('knight', -130, 0, { aim: Math.PI, config });
    runTicks(state, 120, only(0, frame({ aim: Math.PI, moveX: -1 })), config);
    assertClose(state.fighters[0].x, -(grassRadius - CONFIG.fighter.radius), EPS, 'x');
  });
}

test('3 fighter.radius 30: fence limit 240, dummy contact 52, fighter contact 60', () => {
  const config = altConfig((c) => {
    c.fighter.radius = 30;
  });
  const toFence = trainingAt('knight', -130, 0, { aim: Math.PI, config });
  assert.equal(toFence.fighters[0].radius, 30);
  runTicks(toFence, 80, only(0, frame({ aim: Math.PI, moveX: -1 })), config);
  assertClose(toFence.fighters[0].x, -240, EPS, 'fence');

  const toDummy = trainingAt('knight', -130, 0, { config });
  runTicks(toDummy, 60, only(0, frame({ moveX: 1 })), config);
  assertClose(toDummy.fighters[0].x, -52, EPS, 'dummy contact');

  const duel = duelAt('knight', 'knight', { ax: -100, bx: 100, config });
  runTicks(duel, 80, { 0: frame({ aim: 0, moveX: 1 }), 1: frame({ aim: Math.PI, moveX: -1 }) }, config);
  assertClose(dist(duel.fighters[0], duel.fighters[1]), 60, EPS, 'fighter contact');
});

test('3 fighter.moveSpeed 300: 5 wu per tick and vx 300', () => {
  const config = altConfig((c) => {
    c.fighter.moveSpeed = 300;
  });
  const state = createTraining({ classId: 'barbarian' }, config);
  assert.equal(state.fighters[0].moveSpeed, 300);
  const { dy } = stepDelta(state, { 0: frame({ moveY: 1 }) }, config);
  assertClose(dy, 5, 1e-9, 'dy');
  assertClose(state.fighters[0].vy, 300, 1e-6, 'vy');
  const base = createTraining({ classId: 'barbarian' });
  assertClose(stepDelta(base, { 0: frame({ moveY: 1 }) }).dy, 3.5, 1e-9, 'default dy');
});

test('3 fighter.swingMoveFactor 0.25: a swinging fighter moves 0.875 wu per tick, 3.5 again in recover', () => {
  const config = altConfig((c) => {
    c.fighter.swingMoveFactor = 0.25;
  });
  const state = trainingAt('knight', -150, -60, { aim: Math.PI, config });
  assert.equal(state.fighters[0].swingMoveFactor, 0.25);
  for (let tick = 1; tick <= 36; tick += 1) {
    const { dy } = stepDelta(state, { 0: frame({ aim: Math.PI, attack: tick === 1, moveY: 1 }) }, config);
    assertClose(dy, tick <= 15 ? 0.875 : 3.5, 1e-9, `dy on tick ${tick}`);
  }
});

// ---- swing timing -----------------------------------------------------------------------------

test('3 swing.windup 0.3 s: the hit lands 18 ticks after the start, swing starts stay 36 apart', () => {
  const config = altConfig((c) => {
    c.swing.windup = 0.3;
  });
  const t = timing(config);
  assert.deepStrictEqual({ W: t.W, R: t.R, L: t.L }, { W: 18, R: 12, L: 36 });
  const { swings, hits, state } = heldSwings(config, 100);
  assert.deepStrictEqual(swings, [1, 37, 73]);
  assert.deepStrictEqual(hits, [19, 55, 91]);
  assert.equal(state.fighters[0].windupTicks, 18);
  assert.deepStrictEqual(heldSwings(CONFIG, 100).hits, [10, 46, 82], 'default');
});

test('3 swing.windup 0.3 s: the aim stays locked and the walk stays slow through tick 24', () => {
  const config = altConfig((c) => {
    c.swing.windup = 0.3;
  });
  const state = trainingAt('knight', -150, -60, { aim: 0.5, config });
  for (let tick = 1; tick <= 36; tick += 1) {
    const { dy } = stepDelta(state, { 0: frame({ aim: tick === 1 ? 0.5 : -1, attack: tick === 1, moveY: 1 }) }, config);
    assertClose(dy, tick <= 24 ? 1.75 : 3.5, 1e-9, `dy on tick ${tick}`);
    assertAngle(state.fighters[0].aim, tick <= 24 ? 0.5 : -1, `aim after tick ${tick}`);
  }
});

test('3 swing.active 0.2 s: the hit window is 12 ticks long, so a target reached on tick 20 is still hit', () => {
  const config = altConfig((c) => {
    c.swing.active = 0.2;
  });
  assert.equal(timing(config).A, 12);
  assert.equal(timing(config).R, 15);
  const run = (cfg) => {
    const state = trainingAt('knight', -130, 0, { aim: 0, config: cfg });
    runToTick(state, 19, only(0, tapOn([1])), cfg);
    placeFighter(state, 0, -80, 0);
    return ticksOf(runToTick(state, 36, only(0, tapOn([1])), cfg), 'hit');
  };
  assert.deepStrictEqual(run(config), [20]);
  assert.deepStrictEqual(run(CONFIG), [], 'default: tick 20 is in recover');
  const phases = [];
  const state = trainingAt('knight', -130, 0, { aim: 0, config });
  for (let tick = 1; tick <= 36; tick += 1) {
    runTicks(state, 1, only(0, tapOn([1])), config);
    phases.push(state.fighters[0].swing.phase);
  }
  assert.deepStrictEqual(phases, [...Array(9).fill('windup'), ...Array(12).fill('active'), ...Array(15).fill('recover')]);
});

test('3 swing.cooldown doubled to 1.2 s: swing starts are 72 ticks apart', () => {
  const config = altConfig((c) => {
    c.swing.cooldown = 1.2;
  });
  const { swings, hits, state } = heldSwings(config, 220);
  assert.deepStrictEqual(swings, [1, 73, 145, 217]);
  assert.deepStrictEqual(hits, [10, 82, 154]);
  assert.equal(state.fighters[0].swingTicks, 72);
  assert.deepStrictEqual(heldSwings(CONFIG, 220).swings, [1, 37, 73, 109, 145, 181, 217], 'default');
});

test('3 swing.cooldown 0.3 s: swing starts are 18 ticks apart (recover shrinks to 3 ticks)', () => {
  const config = altConfig((c) => {
    c.swing.cooldown = 0.3;
  });
  assert.equal(timing(config).R, 3);
  const { swings, hits } = heldSwings(config, 60);
  assert.deepStrictEqual(swings, [1, 19, 37, 55]);
  assert.deepStrictEqual(hits, [10, 28, 46]);
});

// ---- reach and arc ----------------------------------------------------------------------------

test('3 swing.reach 120: a dummy 130 wu away is hit (the default 86 misses it); the limit is reach + radius', () => {
  const config = altConfig((c) => {
    c.swing.reach = 120;
  });
  assert.deepStrictEqual(tappedHits(config, -130, 0), [10]);
  assert.deepStrictEqual(tappedHits(CONFIG, -130, 0), []);
  assert.deepStrictEqual(tappedHits(config, -(142 - 1e-3), 0), [10]);
  assert.deepStrictEqual(tappedHits(config, -(142 + 1e-3), 0), []);
});

test('3 swing.reach 40: a dummy 80 wu away is out of reach (the default 86 hits it)', () => {
  const config = altConfig((c) => {
    c.swing.reach = 40;
  });
  assert.deepStrictEqual(tappedHits(config, -80, 0), []);
  assert.deepStrictEqual(tappedHits(CONFIG, -80, 0), [10]);
  assert.deepStrictEqual(tappedHits(config, -(62 - 1e-3), 0), [10]);
  assert.deepStrictEqual(tappedHits(config, -(62 + 1e-3), 0), []);
});

test('3 swing.arcDegrees 180: a swing 1.7 rad off the dummy hits (the default 90° misses); the limit is 90° + asin(tr / d)', () => {
  const config = altConfig((c) => {
    c.swing.arcDegrees = 180;
  });
  const limit = Math.PI / 2 + Math.asin(22 / 80);
  assert.deepStrictEqual(tappedHits(config, -80, 0, 1.7), [10]);
  assert.deepStrictEqual(tappedHits(CONFIG, -80, 0, 1.7), []);
  assert.deepStrictEqual(tappedHits(config, -80, 0, limit - 1e-4), [10]);
  assert.deepStrictEqual(tappedHits(config, -80, 0, -(limit - 1e-4)), [10]);
  assert.deepStrictEqual(tappedHits(config, -80, 0, limit + 1e-4), []);
  assert.deepStrictEqual(tappedHits(config, -80, 0, -(limit + 1e-4)), []);
});

test('3 swing.arcDegrees 20: a swing 0.6 rad off the dummy misses (the default 90° hits); the limit is 10° + asin(tr / d)', () => {
  const config = altConfig((c) => {
    c.swing.arcDegrees = 20;
  });
  const limit = (10 * Math.PI) / 180 + Math.asin(22 / 80);
  assert.deepStrictEqual(tappedHits(config, -80, 0, 0.6), []);
  assert.deepStrictEqual(tappedHits(CONFIG, -80, 0, 0.6), [10]);
  assert.deepStrictEqual(tappedHits(config, -80, 0, limit - 1e-4), [10]);
  assert.deepStrictEqual(tappedHits(config, -80, 0, limit + 1e-4), []);
});

// ---- input buffer -----------------------------------------------------------------------------

test('3 swing.inputBuffer 0.5 s: a tap 29 ticks before the ready tick swings, a tap 30 ticks before does not', () => {
  const config = altConfig((c) => {
    c.swing.inputBuffer = 0.5;
  });
  assert.equal(timing(config).BUFFER, 30);
  const starts = (taps, cfg) => {
    const state = trainingAt('knight', -130, 0, { aim: 0, config: cfg });
    return ticksOf(runToTick(state, 120, only(0, tapOn(taps)), cfg), 'swing');
  };
  assert.deepStrictEqual(starts([1, 37 - 29], config), [1, 37]);
  assert.deepStrictEqual(starts([1, 37 - 30], config), [1]);
  assert.deepStrictEqual(starts([1, 37 - 29], CONFIG), [1], 'default: 9 ticks only');
});

test('3 swing.inputBuffer 0.05 s: a tap 2 ticks before the ready tick swings, a tap 3 ticks before does not', () => {
  const config = altConfig((c) => {
    c.swing.inputBuffer = 0.05;
  });
  assert.equal(timing(config).BUFFER, 3);
  const starts = (taps, cfg) => {
    const state = trainingAt('knight', -130, 0, { aim: 0, config: cfg });
    return ticksOf(runToTick(state, 120, only(0, tapOn(taps)), cfg), 'swing');
  };
  assert.deepStrictEqual(starts([1, 35], config), [1, 37]);
  assert.deepStrictEqual(starts([1, 34], config), [1]);
  assert.deepStrictEqual(starts([1, 34], CONFIG), [1, 37], 'default: 9 ticks');
});

// ---- hit effects ------------------------------------------------------------------------------

test('3 hit.knockbackDistance 60: the target is pushed 60 wu, 12 wu on the first tick', () => {
  const config = altConfig((c) => {
    c.hit.knockbackDistance = 60;
  });
  const state = duelAt('knight', 'knight', { config });
  runTicks(state, 10, only(0, tapOn([1], 0)), config);
  assert.equal(state.fighters[1].knockback.distance, 60);
  const { dx } = stepDelta(state, {}, config, 1);
  assertClose(dx, 12, 1e-9, 'first displacement');
  runTicks(state, 8, {}, config);
  assertClose(state.fighters[1].x, 100, EPS, 'x after the knockback');
});

test('3 hit.knockbackTime 0.3 s: the 24 wu are spread over 18 ticks with the same ease-out formula', () => {
  const config = altConfig((c) => {
    c.hit.knockbackTime = 0.3;
  });
  const n = timing(config).KNOCK;
  assert.equal(n, 18);
  const state = duelAt('knight', 'knight', { config });
  runTicks(state, 10, only(0, tapOn([1], 0)), config);
  assert.equal(state.fighters[1].knockback.total, 18);
  for (let k = 0; k < n; k += 1) {
    const { dx } = stepDelta(state, {}, config, 1);
    assertClose(dx, (24 * 2 * (n - k)) / (n * (n + 1)), 1e-9, `displacement ${k}`);
    assert.equal(state.fighters[1].knockback === null, k === n - 1, `knockback after displacement ${k}`);
  }
  assertClose(state.fighters[1].x, 64, EPS, 'x after the knockback');
});

test('3 hit.flashTime 0.5 s and hit.reactTime 0.4 s: the timers start at 30 and 24', () => {
  const config = altConfig((c) => {
    c.hit.flashTime = 0.5;
    c.hit.reactTime = 0.4;
  });
  const duel = duelAt('knight', 'knight', { config });
  runTicks(duel, 10, only(0, tapOn([1], 0)), config);
  assert.equal(duel.fighters[1].flashLeft, 30);
  assert.equal(duel.fighters[1].hitReactLeft, 24);
  runTicks(duel, 24, {}, config);
  assert.equal(duel.fighters[1].flashLeft, 6);
  assert.equal(duel.fighters[1].hitReactLeft, 0);
  const training = trainingAt('knight', -80, 0, { config });
  runTicks(training, 10, only(0, tapOn([1])), config);
  assert.equal(training.dummy.flashLeft, 30);
});

// ---- training set-up --------------------------------------------------------------------------

test('3 training.playerSpawn: the fighter starts where the config says, facing its aim', () => {
  const config = altConfig((c) => {
    c.training.playerSpawn = { x: 50, y: -80, aim: 1 };
  });
  const f = createTraining({ classId: 'knight' }, config).fighters[0];
  assert.deepStrictEqual({ x: f.x, y: f.y, aim: f.aim }, { x: 50, y: -80, aim: 1 });
});

test('3 training.dummy x and y: the dummy stands, blocks and is hit at the configured place', () => {
  const config = altConfig((c) => {
    c.training.dummy.x = 60;
    c.training.dummy.y = 40;
  });
  const state = trainingAt('knight', -20, 40, { config });
  assert.deepStrictEqual({ x: state.dummy.x, y: state.dummy.y }, { x: 60, y: 40 });
  const events = runTicks(state, 10, only(0, tapOn([1], 0)), config);
  const hit = ofType(events, 'hit')[0];
  assert.ok(hit, 'a dummy 80 wu to the right is hit');
  assertClose(hit.x, 60, 0, 'hit.x');
  assertClose(hit.y, 40, 0, 'hit.y');
  runTicks(state, 80, only(0, frame({ aim: 0, moveX: 1 })), config);
  assertClose(state.fighters[0].x, 60 - 48, EPS, 'the fighter is stopped 48 wu left of the dummy');
  assert.deepStrictEqual({ x: state.dummy.x, y: state.dummy.y }, { x: 60, y: 40 });

  const centre = trainingAt('knight', 0, 0, { aim: 0, config });
  runTicks(centre, 3, {}, config);
  assertClose(centre.fighters[0].x, 0, 0, 'nothing stands at the arena centre any more');
  assertClose(centre.fighters[0].y, 0, 0, 'y');
});

test('3 training.dummy.radius 40: contact at 66 wu and the reach limit at 126 wu', () => {
  const config = altConfig((c) => {
    c.training.dummy.radius = 40;
  });
  const state = trainingAt('knight', -130, 0, { config });
  assert.equal(state.dummy.radius, 40);
  runTicks(state, 60, only(0, frame({ moveX: 1 })), config);
  assertClose(state.fighters[0].x, -66, EPS, 'contact');
  assert.deepStrictEqual(tappedHits(config, -120, 0), [10]);
  assert.deepStrictEqual(tappedHits(CONFIG, -120, 0), []);
  assert.deepStrictEqual(tappedHits(config, -(126 + 1e-3), 0), []);
});

test('3 training.dummy.maxHealth 45: a Barbarian breaks it with the third hit (tick 82) and it resets to 45', () => {
  const config = altConfig((c) => {
    c.training.dummy.maxHealth = 45;
  });
  const state = trainingAt('barbarian', -80, 0, { config });
  assert.equal(state.dummy.health, 45);
  assert.equal(state.dummy.maxHealth, 45);
  const events = runToTick(state, 82, only(0, holdAttack(0)), config);
  assert.deepStrictEqual(ofType(events, 'hit').map((h) => h.targetHealth), [30, 15, 0]);
  assert.deepStrictEqual(ticksOf(events, 'dummyBroken'), [82]);
  const later = runToTick(state, 82 + 72, {}, config);
  assert.deepStrictEqual(ticksOf(later, 'dummyReset'), [154]);
  assert.equal(state.dummy.health, 45);
});

test('3 training.dummy.armorOptions [0, 3, 7] and defaultArmor 3: damage, the toggle and the RangeError follow the copy', () => {
  const config = altConfig((c) => {
    c.training.dummy.armorOptions = [0, 3, 7];
    c.training.dummy.defaultArmor = 3;
  });
  const state = trainingAt('barbarian', -80, 0, { config });
  assert.equal(state.dummy.armor, 3);
  const first = runToTick(state, 10, only(0, holdAttack(0)), config);
  assert.equal(ofType(first, 'hit')[0].damage, 12);
  setDummyArmor(state, 7, config);
  const second = runToTick(state, 46, only(0, holdAttack(0)), config);
  assert.equal(ofType(second, 'hit')[0].damage, 8);
  assert.throws(() => setDummyArmor(state, 5, config), RangeError);
  assert.equal(state.dummy.armor, 7);
  assert.throws(() => createTraining({ classId: 'barbarian', dummyArmor: 5 }, config), RangeError);
  assert.equal(createTraining({ classId: 'barbarian', dummyArmor: 7 }, config).dummy.armor, 7);
  assert.equal(createTraining({ classId: 'barbarian', dummyArmor: 0 }, config).dummy.armor, 0);
  assert.throws(() => createTraining({ classId: 'barbarian', dummyArmor: 3 }), RangeError, '3 is not an option of the default config');
});

for (const [resetDelay, ticks] of [
  [0.5, 30],
  [2.5, 150],
]) {
  test(`3 training.dummy.resetDelay ${resetDelay} s: the dummy is back ${ticks} ticks after it broke`, () => {
    const config = altConfig((c) => {
      c.training.dummy.resetDelay = resetDelay;
    });
    const state = trainingAt('barbarian', -80, 0, { config });
    const events = runToTick(state, 226, only(0, holdAttack(0)), config);
    assert.deepStrictEqual(ticksOf(events, 'dummyBroken'), [226]);
    assert.equal(state.dummy.resetLeft, ticks);
    const before = runToTick(state, 226 + ticks - 1, {}, config);
    assert.deepStrictEqual(before, []);
    assert.equal(state.dummy.broken, true);
    const reset = runTicks(state, 1, {}, config);
    assert.deepStrictEqual(reset, [{ type: 'dummyReset', tick: 226 + ticks }]);
    assert.equal(state.dummy.health, 100);
  });
}

// ---- duel set-up ------------------------------------------------------------------------------

test('3 duel.countdown 1.0 s: "fight" comes on tick 60 and the fighters are frozen until then', () => {
  const config = altConfig((c) => {
    c.duel.countdown = 1.0;
  });
  const state = createDuel({ fighters: [{ classId: 'knight' }, { classId: 'barbarian' }] }, config);
  assert.equal(state.countdownLeft, 60);
  const inputs = { 0: frame({ aim: 0, attack: true, moveX: 1 }), 1: frame({ aim: Math.PI, attack: true, moveX: -1 }) };
  assert.deepStrictEqual(runToTick(state, 59, inputs, config), []);
  assert.equal(state.fighters[0].x, -150);
  const events = runTicks(state, 1, inputs, config);
  assert.deepStrictEqual(events.map((e) => [e.type, e.tick]), [
    ['fight', 60],
    ['swing', 60],
    ['swing', 60],
  ]);
});

test('3 duel.spawns: the fighters start at the configured places and aims', () => {
  const config = altConfig((c) => {
    c.duel.spawns = [
      { x: -60, y: 20, aim: 0.5 },
      { x: 90, y: -30, aim: -2 },
    ];
  });
  const state = createDuel({ fighters: [{ classId: 'knight' }, { classId: 'barbarian' }] }, config);
  assert.deepStrictEqual(state.fighters.map((f) => ({ x: f.x, y: f.y, aim: f.aim })), config.duel.spawns);
});

// ---- classes ----------------------------------------------------------------------------------

test('3 class stats come from the config: changed damage, armor and health give the matching hits', () => {
  const config = altConfig((c) => {
    c.classes.knight = { ...c.classes.knight, maxHealth: 80, baseDamage: 22, armor: 3 };
    c.classes.barbarian = { ...c.classes.barbarian, maxHealth: 120, baseDamage: 9, armor: 4 };
  });
  const training = trainingAt('knight', -80, 0, { config });
  assert.equal(training.fighters[0].health, 80);
  assert.equal(ofType(runTicks(training, 10, only(0, tapOn([1])), config), 'hit')[0].damage, 22);

  const kb = duelAt('knight', 'barbarian', { config });
  assert.deepStrictEqual(kb.fighters.map((f) => f.health), [80, 120]);
  const hits = ofType(
    runTicks(kb, 10, (tick) => ({ 0: frame({ aim: 0, attack: tick === 1 }), 1: frame({ aim: Math.PI, attack: tick === 1 }) }), config),
    'hit',
  );
  assert.deepStrictEqual(hits.map((h) => [h.attackerId, h.damage, h.targetHealth]), [
    [0, 18, 102],
    [1, 6, 74],
  ]);
});

test('3 the class list comes from the config: a class added to the copy can be created, and only there', () => {
  const config = altConfig((c) => {
    c.classes.monk = { id: 'monk', name: 'Monk Capybara', weapon: 'Staff', maxHealth: 70, baseDamage: 8, armor: 2 };
  });
  const state = createTraining({ classId: 'monk' }, config);
  const f = state.fighters[0];
  assert.deepStrictEqual(
    { classId: f.classId, health: f.health, maxHealth: f.maxHealth, baseDamage: f.baseDamage, armor: f.armor },
    { classId: 'monk', health: 70, maxHealth: 70, baseDamage: 8, armor: 2 },
  );
  assert.equal(createDuel({ fighters: [{ classId: 'monk' }, { classId: 'knight' }] }, config).fighters[0].name, 'Monk Capybara');
  assert.throws(() => createTraining({ classId: 'monk' }), RangeError);
  const without = altConfig((c) => {
    delete c.classes.barbarian;
  });
  assert.throws(() => createTraining({ classId: 'barbarian' }, without), RangeError);
});

// ---- one state, one config --------------------------------------------------------------------

test('6.2 two states with different configs stepped in turns each follow their own config', () => {
  const slow = altConfig((c) => {
    c.swing.cooldown = 1.2;
    c.fighter.moveSpeed = 120;
    c.swing.reach = 150;
  });
  const a = trainingAt('knight', -130, 0, { aim: 0 });
  const b = trainingAt('knight', -130, 0, { aim: 0, config: slow });
  const eventsA = [];
  const eventsB = [];
  for (let tick = 1; tick <= 150; tick += 1) {
    eventsA.push(...runTicks(a, 1, only(0, holdAttack(0)), CONFIG));
    eventsB.push(...runTicks(b, 1, only(0, holdAttack(0)), slow));
  }
  assert.deepStrictEqual(ticksOf(eventsA, 'swing'), [1, 37, 73, 109, 145]);
  assert.deepStrictEqual(ticksOf(eventsB, 'swing'), [1, 73, 145]);
  assert.deepStrictEqual(ticksOf(eventsA, 'hit'), [], 'default reach: 130 wu is too far');
  assert.deepStrictEqual(ticksOf(eventsB, 'hit'), [10, 82]);
});

test('6.2 the simulation only reads its config: it runs on a deep-frozen config (tests/fixtures/alt-config.js)', () => {
  assert.ok(Object.isFrozen(FIXTURE) && Object.isFrozen(FIXTURE.swing) && Object.isFrozen(FIXTURE.training.dummy.armorOptions));
  const before = JSON.stringify(FIXTURE);
  const training = trainingAt('knight', -80, 0, { config: FIXTURE });
  runTicks(training, 500, only(0, holdAttack(0, { moveX: 1 })), FIXTURE);
  setDummyArmor(training, 4, FIXTURE);
  const duel = duelAt('knight', 'barbarian', { config: FIXTURE });
  runTicks(duel, 300, (tick, s) => ({ 0: frame({ aim: 0, attack: true, moveX: 1 }), 1: frame({ aim: Math.PI, attack: true }) }), FIXTURE);
  assert.equal(JSON.stringify(FIXTURE), before);
});

// The fixture's damage values (16 and 13 for the Knight, 11 and 8 for the Barbarian) are deliberately none of the
// real ones (15, 10, 5), so a hard-coded copy of a real value cannot pass here.
test('3 / D14c the alternate config fixture drives the simulation: damage 16 and 8, swings 54 ticks apart, dummy health 80, reset after 120 ticks', () => {
  const t = timing(FIXTURE);
  assert.deepStrictEqual({ C: t.C, RESET: t.RESET }, { C: 54, RESET: 120 });
  const state = trainingAt('knight', -80, 0, { config: FIXTURE });
  assert.equal(state.dummy.health, 80);
  assert.equal(state.dummy.armor, 1);
  assert.equal(state.fighters[0].health, 120);
  const events = runToTick(state, 345, only(0, holdAttack(0)), FIXTURE);
  assert.deepStrictEqual(ticksOf(events, 'swing'), [1, 55, 109, 163, 217, 271, 325]);
  const hits = ofType(events, 'hit');
  assert.deepStrictEqual(hits.map((h) => h.tick), [10, 64, 118, 172, 226]);
  assert.deepStrictEqual(hits.map((h) => h.damage), [16, 16, 16, 16, 16], 'Knight 17 against armor 1');
  assert.deepStrictEqual(hits.map((h) => h.targetHealth), [64, 48, 32, 16, 0]);
  assert.deepStrictEqual(ticksOf(events, 'dummyBroken'), [226]);
  assert.equal(ofType(events, 'dummyReset').length, 0);
  const reset = runTicks(state, 1, only(0, holdAttack(0)), FIXTURE);
  assert.deepStrictEqual(reset, [{ type: 'dummyReset', tick: 346 }]);
  assert.equal(state.dummy.health, 80);

  const armored = trainingAt('barbarian', -80, 0, { armor: 4, config: FIXTURE });
  assert.equal(ofType(runTicks(armored, 10, only(0, tapOn([1])), FIXTURE), 'hit')[0].damage, 8, 'Barbarian 12 against armor 4');
  assert.throws(() => createTraining({ classId: 'knight', dummyArmor: 5 }, FIXTURE), RangeError);
  assert.throws(() => setDummyArmor(armored, 0, FIXTURE), RangeError);
});

test('3 / D14c the alternate config fixture: speed 240, reach 100, and the four fighter pairings 14, 11, 16, 9', () => {
  const state = createTraining({ classId: 'knight' }, FIXTURE);
  const { dx } = stepDelta(state, { 0: frame({ moveX: -1 }) }, FIXTURE);
  assertClose(dx, -4, 1e-9, 'dx at 240 wu/s');
  assert.deepStrictEqual(tappedHits(FIXTURE, -(122 - 1e-3), 0), [10]);
  assert.deepStrictEqual(tappedHits(FIXTURE, -(122 + 1e-3), 0), []);
  for (const [attacker, defender, damage] of [
    ['knight', 'barbarian', 14],
    ['barbarian', 'knight', 11],
    ['knight', 'knight', 16],
    ['barbarian', 'barbarian', 9],
  ]) {
    const duel = duelAt(attacker, defender, { config: FIXTURE });
    const hit = ofType(runTicks(duel, 10, only(0, tapOn([1], 0)), FIXTURE), 'hit')[0];
    assert.equal(hit.damage, damage, `${attacker} → ${defender}`);
    assert.equal(hit.targetHealth, FIXTURE.classes[defender].maxHealth - damage);
  }
});
