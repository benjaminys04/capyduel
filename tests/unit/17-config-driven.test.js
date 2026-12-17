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
  hitSeries, tk,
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

const K = timing();
const B = timing(CONFIG, 'barbarian');

function schedule(until, length, first = 1) {
  const times = [];
  for (let tick = first; tick <= until; tick += length) times.push(tick);
  return times;
}

for (const rate of [120, 40]) {
  const config = altConfig(c => { c.tickRate = rate; });
  const t = timing(config);
  const label = '3 tickRate ' + rate + ' ';

  test(label + 'kit timing, held swing starts and hits', () => {
    const { state, swings, hits } = heldSwings(config, 3 * t.L);
    const f = state.fighters[0];
    assert.deepEqual([f.windupTicks, f.activeTicks, f.swingTicks], [t.W, t.A, t.L]);
    assert.deepEqual(swings, [1, 1 + t.L, 1 + 2 * t.L]);
    assert.deepEqual(hits, swings.map(s => s + t.W));
  });

  for (const axis of ['x', 'y']) {
    test(label + 'step and velocity on ' + axis, () => {
      const state = createTraining({ classId: 'knight' }, config);
      const delta = stepDelta(state, [{ [axis === 'x' ? 'moveX' : 'moveY']: -1 }], config);
      assertClose(delta['d' + axis], -config.fighter.moveSpeed / rate);
      assertClose(state.fighters[0]['v' + axis], -config.fighter.moveSpeed);
    });
  }

  test(label + 'flash and countdown', () => {
    const state = trainingAt('knight', -80, 0, { config });
    runTicks(state, 1 + t.W, only(0, tapOn([1])), config);
    assert.equal(state.dummy.flashLeft, t.FLASH);
    const duel = createDuel({ fighters: [{ classId: 'knight' }, { classId: 'knight' }] }, config);
    assert.equal(duel.countdownLeft, t.COUNTDOWN);
    assert.deepEqual(runTicks(duel, t.COUNTDOWN, {}, config), [{ type: 'fight', tick: t.COUNTDOWN }]);
  });

  test(label + 'phase lengths and last active tick', () => {
    const state = trainingAt('knight', -130, 0, { config });
    for (let i = 0; i <= t.L; i++) {
      runTicks(state, 1, only(0, tapOn([1])), config);
      assert.equal(state.fighters[0].swing.phase,
        i < t.W ? 'windup' : i < t.W + t.A ? 'active' : i < t.L ? 'recover' : 'ready');
    }
    for (const late of [0, 1]) {
      const attempt = trainingAt('knight', -(config.kits.knight.swing.reach + config.training.dummy.radius + 1), 0, { config });
      const entry = t.W + t.A + late;
      runTicks(attempt, entry - 1, only(0, tapOn([1])), config);
      placeFighter(attempt, 0, -80, 0);
      assert.deepEqual(ticksOf(runTicks(attempt, 1, {}, config), 'hit'), late ? [] : [entry]);
    }
  });

  test(label + 'press buffer boundaries', () => {
    for (const lead of [t.BUFFER - 1, t.BUFFER]) {
      const state = trainingAt('knight', -130, 0, { config });
      const events = runTicks(state, 2 * t.L, only(0, tapOn([1, 1 + t.L - lead])), config);
      assert.deepEqual(ticksOf(events, 'swing'), lead < t.BUFFER ? [1, 1 + t.L] : [1]);
    }
  });

  test(label + 'hit timers and knockback curve', () => {
    const state = duelAt('knight', 'knight', { config });
    runTicks(state, 1 + t.W, only(0, tapOn([1])), config);
    const target = state.fighters[1];
    assert.equal(target.flashLeft, t.FLASH);
    assert.equal(target.hitReactLeft, t.REACT);
    assert.equal(target.knockback.total, t.KNOCK);
    for (let k = 0; k < t.KNOCK; k++) {
      assert.equal(target.knockback.k, k);
      const { dx } = stepDelta(state, {}, config, 1);
      assertClose(dx, t.PUSH * 2 * (t.KNOCK - k) / (t.KNOCK * (t.KNOCK + 1)));
    }
    assert.equal(target.knockback, null);
    assertClose(target.x, 40 + t.PUSH);
    assert.equal(target.hitReactLeft, Math.max(0, t.REACT - t.KNOCK));
    assert.equal(target.flashLeft, Math.max(0, t.FLASH - t.KNOCK));
  });

  test(label + 'dummy break and reset', () => {
    const hits = hitSeries('barbarian', 0, config);
    const end = hits.at(-1).tick;
    const state = trainingAt('barbarian', -80, 0, { config });
    const events = runToTick(state, end, only(0, holdAttack()), config);
    assert.deepEqual(ticksOf(events, 'hit'), hits.map(h => h.tick));
    assert.deepEqual(ticksOf(events, 'dummyBroken'), [end]);
    assert.equal(state.dummy.resetLeft, t.RESET);
    assert.deepEqual(runTicks(state, t.RESET - 1, {}, config), []);
    assert.equal(state.dummy.broken, true);
    assert.deepEqual(runTicks(state, 1, {}, config), [{ type: 'dummyReset', tick: end + t.RESET }]);
    assert.equal(state.dummy.health, 100);
  });
}

// ---- arena and fighter ------------------------------------------------------------------------

for (const grassRadius of [200, 320]) {
  test(`3 arena.grassRadius ${grassRadius}: the shore hold stops a fighter at ${grassRadius - 26} wu`, () => {
    const config = altConfig((c) => {
      c.arena.grassRadius = grassRadius;
    });
    const state = trainingAt('knight', -130, 0, { aim: Math.PI, config });
    runTicks(state, 120, only(0, frame({ aim: Math.PI, moveX: -1 })), config);
    assertClose(state.fighters[0].x, -(grassRadius - CONFIG.fighter.radius), EPS, 'x');
  });
}

test('3 fighter.radius 30: shore hold, dummy contact 52, fighter contact 60', () => {
  const config = altConfig((c) => {
    c.fighter.radius = 30;
  });
  const toShore = trainingAt('knight', -130, 0, { aim: Math.PI, config });
  assert.equal(toShore.fighters[0].radius, 30);
  runTicks(toShore, 80, only(0, frame({ aim: Math.PI, moveX: -1 })), config);
  assertClose(toShore.fighters[0].x, 30 - config.arena.grassRadius, EPS, 'shore hold');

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

test('3 kits.knight.swing.moveFactor 0.25: a swinging fighter moves 0.875 wu per tick, 3.5 again in recover', () => {
  const config = altConfig((c) => {
    c.kits.knight.swing.moveFactor = 0.25;
  });
  const state = trainingAt('knight', -150, -60, { aim: Math.PI, config });
  assert.equal(state.fighters[0].swingMoveFactor, 0.25);
  for (let tick = 1; tick <= 36; tick += 1) {
    const { dy } = stepDelta(state, { 0: frame({ aim: Math.PI, attack: tick === 1, moveY: 1 }) }, config);
    assertClose(dy, tick <= K.W + K.A ? 0.875 : 3.5, 1e-9, `dy on tick ${tick}`);
  }
});

// ---- swing timing -----------------------------------------------------------------------------

for (const id of Object.keys(CONFIG.kits)) {
  for (const [field, value] of [['windup', 0.3], ['active', 0.2], ['cooldown', 1.2], ['cooldown', 0.3]]) {
    test('K12 ' + id + ' swing.' + field + ' = ' + value + ' drives phases, hits and repeat', () => {
      const config = altConfig(c => { c.kits[id].swing[field] = value; });
      const { W, A, L } = timing(config, id);
      const { swings, hits } = heldSwings(config, 3 * L, -80, id);
      assert.deepEqual(swings, [1, 1 + L, 1 + 2 * L]);
      assert.deepEqual(hits, swings.map(s => s + W));
      const state = trainingAt(id, -150, -60, { aim: 0, config });
      for (let i = 0; i < L; i++) {
        const { dy } = stepDelta(state, [{ aim: i ? 1 : 0, moveY: 0.5, attack: !i }], config);
        const f = state.fighters[0];
        assert.equal(f.swing.phase, i < W ? 'windup' : i < W + A ? 'active' : 'recover');
        assert.equal(f.aim, i < W + A ? 0 : 1);
        assertClose(dy, 0.5 * f.moveSpeed / config.tickRate * (i < W + A ? f.swingMoveFactor : 1));
      }
    });
  }

  test('K12 ' + id + ' extending active permits late entry', () => {
    const longer = altConfig(c => { c.kits[id].swing.active += 0.2; });
    const { W, A } = timing(CONFIG, id);
    for (const config of [longer, CONFIG]) {
      const state = trainingAt(id, -(config.kits[id].swing.reach + config.training.dummy.radius + 1), 0, { config });
      runTicks(state, W + A, only(0, tapOn([1])), config);
      placeFighter(state, 0, -80, 0);
      assert.equal(ofType(runTicks(state, 1, {}, config), 'hit').length, config === longer ? 1 : 0);
    }
  });
}

test('3 kits.knight.swing.reach 120: a dummy just outside the normal range is hit; the limit is reach + radius', () => {
  const config = altConfig((c) => {
    c.kits.knight.swing.reach = 120;
  });
  const gap = CONFIG.kits.knight.swing.reach + CONFIG.training.dummy.radius + 1;
  assert.deepStrictEqual(tappedHits(config, -gap, 0), [1 + K.W]);
  assert.deepStrictEqual(tappedHits(CONFIG, -gap, 0), []);
  assert.deepStrictEqual(tappedHits(config, -(142 - 1e-3), 0), [1 + K.W]);
  assert.deepStrictEqual(tappedHits(config, -(142 + 1e-3), 0), []);
});

test('3 kits.knight.swing.reach 40: a dummy 80 wu away is out of reach (the default hits it)', () => {
  const config = altConfig((c) => {
    c.kits.knight.swing.reach = 40;
  });
  assert.deepStrictEqual(tappedHits(config, -80, 0), []);
  assert.deepStrictEqual(tappedHits(CONFIG, -80, 0), [1 + K.W]);
  assert.deepStrictEqual(tappedHits(config, -(62 - 1e-3), 0), [1 + K.W]);
  assert.deepStrictEqual(tappedHits(config, -(62 + 1e-3), 0), []);
});

test('3 kits.knight.swing.arcDegrees 180: a swing 1.7 rad off the dummy hits (the default misses); the limit is 90° + asin(tr / d)', () => {
  const config = altConfig((c) => {
    c.kits.knight.swing.arcDegrees = 180;
  });
  const limit = Math.PI / 2 + Math.asin(22 / 80);
  assert.deepStrictEqual(tappedHits(config, -80, 0, 1.7), [1 + K.W]);
  assert.deepStrictEqual(tappedHits(CONFIG, -80, 0, 1.7), []);
  assert.deepStrictEqual(tappedHits(config, -80, 0, limit - 1e-4), [1 + K.W]);
  assert.deepStrictEqual(tappedHits(config, -80, 0, -(limit - 1e-4)), [1 + K.W]);
  assert.deepStrictEqual(tappedHits(config, -80, 0, limit + 1e-4), []);
  assert.deepStrictEqual(tappedHits(config, -80, 0, -(limit + 1e-4)), []);
});

test('3 kits.knight.swing.arcDegrees 20: a swing 0.6 rad off the dummy misses (the default hits); the limit is 10° + asin(tr / d)', () => {
  const config = altConfig((c) => {
    c.kits.knight.swing.arcDegrees = 20;
  });
  const limit = (10 * Math.PI) / 180 + Math.asin(22 / 80);
  assert.deepStrictEqual(tappedHits(config, -80, 0, 0.6), []);
  assert.deepStrictEqual(tappedHits(CONFIG, -80, 0, 0.6), [1 + K.W]);
  assert.deepStrictEqual(tappedHits(config, -80, 0, limit - 1e-4), [1 + K.W]);
  assert.deepStrictEqual(tappedHits(config, -80, 0, limit + 1e-4), []);
});

// ---- input buffer -----------------------------------------------------------------------------

for (const seconds of [0.5, 0.05]) {
  test('3 swing.inputBuffer ' + seconds + ' boundary compared with default', () => {
    const config = altConfig(c => {
      c.swing.inputBuffer = seconds;
      c.kits.knight.swing.cooldown = 1;
    });
    const baseline = structuredClone(config);
    baseline.swing.inputBuffer = CONFIG.swing.inputBuffer;
    const { BUFFER, L } = timing(config);
    for (const lead of [BUFFER - 1, BUFFER]) {
      for (const cfg of [config, baseline]) {
        const state = trainingAt('knight', -80, 0, { config: cfg });
        const events = runTicks(state, 2 * L, only(0, tapOn([1, 1 + L - lead])), cfg);
        assert.deepEqual(ticksOf(events, 'swing'), lead < timing(cfg).BUFFER ? [1, L + 1] : [1]);
      }
    }
  });
}

for (const id of Object.keys(CONFIG.kits)) {
  for (const [field, value] of [['distance', 47], ['time', 0.3]]) {
    test('K12 ' + id + ' knockback.' + field + ' drives the entire push', () => {
      const config = altConfig(c => { c.kits[id].knockback[field] = value; });
      const { W, KNOCK, PUSH } = timing(config, id);
      const state = duelAt(id, 'knight', { config });
      runTicks(state, W + 1, only(0, tapOn([1])), config);
      assert.equal(state.fighters[1].knockback.total, KNOCK);
      assert.equal(state.fighters[1].knockback.distance, PUSH);
      for (let k = 0; k < KNOCK; k++) {
        const { dx } = stepDelta(state, {}, config, 1);
        assertClose(dx, PUSH * 2 * (KNOCK - k) / (KNOCK * (KNOCK + 1)));
        assert.equal(state.fighters[1].knockback === null, k === KNOCK - 1);
      }
      assertClose(state.fighters[1].x, 40 + PUSH);
    });
  }
}

test('3 hit.flashTime 0.5 s and hit.reactTime 0.4 s: the timers start at 30 and 24', () => {
  const config = altConfig((c) => {
    c.hit.flashTime = 0.5;
    c.hit.reactTime = 0.4;
  });
  const duel = duelAt('knight', 'knight', { config });
  runTicks(duel, 1 + K.W, only(0, tapOn([1], 0)), config);
  assert.equal(duel.fighters[1].flashLeft, 30);
  assert.equal(duel.fighters[1].hitReactLeft, 24);
  runTicks(duel, 24, {}, config);
  assert.equal(duel.fighters[1].flashLeft, 6);
  assert.equal(duel.fighters[1].hitReactLeft, 0);
  const training = trainingAt('knight', -80, 0, { config });
  runTicks(training, 1 + K.W, only(0, tapOn([1])), config);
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
  const events = runTicks(state, 1 + K.W, only(0, tapOn([1], 0)), config);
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

test('3 training.dummy.radius 40: contact at 66 wu and a larger hit area', () => {
  const config = altConfig((c) => {
    c.training.dummy.radius = 40;
  });
  const state = trainingAt('knight', -130, 0, { config });
  assert.equal(state.dummy.radius, 40);
  runTicks(state, 60, only(0, frame({ moveX: 1 })), config);
  assertClose(state.fighters[0].x, -66, EPS, 'contact');
  const limit = config.kits.knight.swing.reach + state.dummy.radius;
  assert.deepStrictEqual(tappedHits(config, -limit, 0), [1 + K.W]);
  assert.deepStrictEqual(tappedHits(CONFIG, -limit, 0), []);
  assert.deepStrictEqual(tappedHits(config, -(limit + 1e-3), 0), []);
});

test('3 training.dummy.maxHealth 45: a Barbarian breaks it and it resets to 45', () => {
  const config = altConfig((c) => {
    c.training.dummy.maxHealth = 45;
  });
  const state = trainingAt('barbarian', -80, 0, { config });
  assert.equal(state.dummy.health, 45);
  assert.equal(state.dummy.maxHealth, 45);
  const hits = hitSeries('barbarian', 0, config);
  const end = hits.at(-1).tick;
  const events = runToTick(state, end, only(0, holdAttack(0)), config);
  assert.deepStrictEqual(ofType(events, 'hit').map((h) => h.targetHealth), hits.map(h => h.targetHealth));
  assert.deepStrictEqual(ticksOf(events, 'dummyBroken'), [end]);
  const later = runToTick(state, end + B.RESET, {}, config);
  assert.deepStrictEqual(ticksOf(later, 'dummyReset'), [end + B.RESET]);
  assert.equal(state.dummy.health, 45);
});

test('3 training.dummy.armorOptions [0, 3, 7] and defaultArmor 3: damage, the toggle and the RangeError follow the copy', () => {
  const config = altConfig((c) => {
    c.training.dummy.armorOptions = [0, 3, 7];
    c.training.dummy.defaultArmor = 3;
  });
  const state = trainingAt('barbarian', -80, 0, { config });
  assert.equal(state.dummy.armor, 3);
  const first = runToTick(state, B.W + 1, only(0, holdAttack(0)), config);
  assert.deepEqual(ofType(first, 'hit').map(h => [h.damage, h.absorbed, h.targetHealth]), [[15, 3, 88]]);
  setDummyArmor(state, 7, config);
  const second = runToTick(state, B.W + 1 + B.L, only(0, holdAttack(0)), config);
  assert.equal(ofType(second, 'hit')[0].damage, hitSeries('barbarian', 7, config)[1].damage);
  assert.equal(ofType(second, 'hit')[0].absorbed, 7);
  assert.throws(() => setDummyArmor(state, 25, config), RangeError);
  assert.equal(state.dummy.armor, 0);
  assert.equal(state.dummy.maxArmor, 7);
  assert.throws(() => createTraining({ classId: 'barbarian', dummyArmor: 25 }, config), RangeError);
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
    const end = hitSeries('barbarian', 0, config).at(-1).tick;
    const events = runToTick(state, end, only(0, holdAttack(0)), config);
    assert.deepStrictEqual(ticksOf(events, 'dummyBroken'), [end]);
    assert.equal(state.dummy.resetLeft, ticks);
    const before = runToTick(state, end + ticks - 1, {}, config);
    assert.deepStrictEqual(before, []);
    assert.equal(state.dummy.broken, true);
    const reset = runTicks(state, 1, {}, config);
    assert.deepStrictEqual(reset, [{ type: 'dummyReset', tick: end + ticks }]);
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
  assert.equal(state.fighters[0].x, config.duel.spawns[0].x);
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
  assert.equal(ofType(runTicks(training, 1 + K.W, only(0, tapOn([1])), config), 'hit')[0].damage, 22);

  config.kits.barbarian.swing.windup = config.kits.knight.swing.windup;
  const kb = duelAt('knight', 'barbarian', { config });
  assert.deepStrictEqual(kb.fighters.map((f) => f.health), [80, 120]);
  const hits = ofType(
    runTicks(kb, 1 + K.W, (tick) => ({ 0: frame({ aim: 0, attack: tick === 1 }), 1: frame({ aim: Math.PI, attack: tick === 1 }) }), config),
    'hit',
  );
  assert.deepStrictEqual(hits.map((h) => [h.attackerId, h.damage, h.absorbed, h.targetArmor, h.targetHealth]), [
    [0, 22, 4, 0, 102],
    [1, 9, 3, 0, 74],
  ]);
});

test('3 the class list comes from the config: a class added to the copy can be created, and only there', () => {
  const config = altConfig((c) => {
    c.kits.monk = structuredClone(c.kits.knight);
    c.classes.monk = { id: 'monk', name: 'Monk Capybara', weapon: 'Staff', maxHealth: 70, baseDamage: 8, armor: 2 };
  });
  const state = createTraining({ classId: 'monk' }, config);
  const f = state.fighters[0];
  assert.deepStrictEqual(
    { classId: f.classId, health: f.health, maxHealth: f.maxHealth, baseDamage: f.baseDamage, armor: f.armor, maxArmor: f.maxArmor },
    { classId: 'monk', health: 70, maxHealth: 70, baseDamage: 8, armor: 2, maxArmor: 2 },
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
    c.kits.knight.swing.cooldown = 1.2;
    c.fighter.moveSpeed = 120;
    c.kits.knight.swing.reach = 150;
  });
  const gap = CONFIG.kits.knight.swing.reach + CONFIG.training.dummy.radius + 1;
  const a = trainingAt('knight', -gap, 0, { aim: 0 });
  const b = trainingAt('knight', -gap, 0, { aim: 0, config: slow });
  const eventsA = [];
  const eventsB = [];
  for (let tick = 1; tick <= 150; tick += 1) {
    eventsA.push(...runTicks(a, 1, only(0, holdAttack(0)), CONFIG));
    eventsB.push(...runTicks(b, 1, only(0, holdAttack(0)), slow));
  }
  assert.deepStrictEqual(ticksOf(eventsA, 'swing'), schedule(150, K.L));
  assert.deepStrictEqual(ticksOf(eventsB, 'swing'), schedule(150, timing(slow).L));
  assert.deepStrictEqual(ticksOf(eventsA, 'hit'), [], 'outside the default reach');
  assert.deepStrictEqual(ticksOf(eventsB, 'hit'), schedule(150, timing(slow).L, 1 + K.W));
});

test('6.2 the simulation only reads its config: it runs on a deep-frozen config (tests/fixtures/alt-config.js)', () => {
  assert.ok(Object.isFrozen(FIXTURE) && Object.isFrozen(FIXTURE.swing) && Object.isFrozen(FIXTURE.training.dummy.armorOptions));
  const before = JSON.stringify(FIXTURE);
  const training = trainingAt('knight', -80, 0, { config: FIXTURE });
  runTicks(training, 500, only(0, holdAttack(0, { moveX: 1 })), FIXTURE);
  setDummyArmor(training, 40, FIXTURE);
  const duel = duelAt('knight', 'barbarian', { config: FIXTURE });
  runTicks(duel, 300, (tick, s) => ({ 0: frame({ aim: 0, attack: true, moveX: 1 }), 1: frame({ aim: Math.PI, attack: true }) }), FIXTURE);
  assert.equal(JSON.stringify(FIXTURE), before);
});

test('3 / D14c the alternate config fixture drives the simulation: damage 17 and 12, kit timing, dummy health 80, reset after 120 ticks', () => {
  const t = timing(FIXTURE);
  const expected = hitSeries('knight', FIXTURE.training.dummy.defaultArmor, FIXTURE);
  const end = expected.at(-1).tick;
  const resetTick = end + t.RESET;
  const state = trainingAt('knight', -80, 0, { config: FIXTURE });
  assert.equal(state.dummy.health, 80);
  assert.equal(state.dummy.armor, 8);
  assert.equal(state.fighters[0].health, 120);
  const events = runToTick(state, resetTick - 1, only(0, holdAttack(0)), FIXTURE);
  assert.deepStrictEqual(ticksOf(events, 'swing'), schedule(resetTick - 1, t.L));
  const hits = ofType(events, 'hit');
  assert.deepStrictEqual(hits.map((h) => h.tick), expected.map(h => h.tick));
  assert.deepStrictEqual(hits.map((h) => h.damage), [17, 17, 17, 17, 17, 17], 'Knight 17 against armor 8');
  assert.deepStrictEqual(hits.map((h) => h.targetHealth), [71, 54, 37, 20, 3, 0]);
  assert.deepStrictEqual(ticksOf(events, 'dummyBroken'), [end]);
  assert.equal(ofType(events, 'dummyReset').length, 0);
  const reset = runTicks(state, 1, only(0, holdAttack(0)), FIXTURE);
  assert.deepStrictEqual(reset, [{ type: 'dummyReset', tick: resetTick }]);
  assert.equal(state.dummy.health, 80);
  assert.equal(state.dummy.armor, 8);

  const armored = trainingAt('barbarian', -80, 0, { armor: 40, config: FIXTURE });
  assert.equal(ofType(runTicks(armored, 1 + timing(FIXTURE, 'barbarian').W, only(0, tapOn([1])), FIXTURE), 'hit')[0].damage, 12, 'Barbarian 12 against armor 40');
  assert.equal(armored.dummy.armor, 28);
  assert.equal(armored.dummy.health, 80);
  assert.throws(() => createTraining({ classId: 'knight', dummyArmor: 25 }, FIXTURE), RangeError);
  assert.throws(() => setDummyArmor(armored, 0, FIXTURE), RangeError);
});

test('3 / D14c the alternate config fixture: speed 240, Knight reach 100, and the four fighter pairings with armor on both classes', () => {
  const state = createTraining({ classId: 'knight' }, FIXTURE);
  const { dx } = stepDelta(state, { 0: frame({ moveX: -1 }) }, FIXTURE);
  assertClose(dx, -4, 1e-9, 'dx at 240 wu/s');
  assert.deepStrictEqual(tappedHits(FIXTURE, -(122 - 1e-3), 0), [1 + timing(FIXTURE).W]);
  assert.deepStrictEqual(tappedHits(FIXTURE, -(122 + 1e-3), 0), []);
  for (const [attacker, defender, damage] of [
    ['knight', 'barbarian', 17],
    ['barbarian', 'knight', 12],
    ['knight', 'knight', 17],
    ['barbarian', 'barbarian', 12],
  ]) {
    const duel = duelAt(attacker, defender, { config: FIXTURE });
    const hit = ofType(runTicks(duel, 1 + timing(FIXTURE, attacker).W, only(0, tapOn([1], 0)), FIXTURE), 'hit')[0];
    assert.equal(hit.damage, damage, `${attacker} → ${defender}`);
    const { armor, maxHealth } = FIXTURE.classes[defender];
    assert.equal(hit.absorbed, Math.min(armor, damage));
    assert.equal(hit.targetArmor, Math.max(0, armor - damage));
    assert.equal(hit.targetHealth, maxHealth - Math.max(0, damage - armor));
  }
});

for (const id of Object.keys(CONFIG.kits)) {
  test('K12 ' + id + ' roll distance, duration, cooldown and buffer from a modified config', () => {
    const config = altConfig(c => {
      c.kits[id].roll = { time: 0.35, cooldown: 0.6, distance: 81 };
      c.roll.inputBuffer = 0.08;
    });
    const { ROLL, PAUSE } = timing(config, id);
    const buffer = tk(config.roll.inputBuffer, config);
    for (const lead of [buffer, buffer - 1]) {
      const state = duelAt(id, id, { ax: 0, bx: config.fighter.radius - config.arena.grassRadius, config });
      const f = state.fighters[0];
      assert.equal(f.rollTicks, ROLL);
      runTicks(state, ROLL, [{ roll: true, aim: 0 }], config);
      assertClose(f.x, config.kits[id].roll.distance);
      assert.equal(f.roll.active, true);
      runTicks(state, 1, {}, config);
      assert.equal(f.rollCooldownLeft, PAUSE);
      const ready = state.tick + PAUSE;
      const events = runTicks(state, PAUSE, t => [{ roll: t === ready - lead }], config);
      assert.deepEqual(ticksOf(events, 'roll'), lead === buffer ? [] : [ready]);
    }
  });

  test('K2 K12 ' + id + ' modified combo length, powered hit through remaining armor, and powered push', () => {
    const config = altConfig(c => {
      c.kits[id].combo = { hits: 2, damageFactor: 4, knockbackFactor: 1.75 };
    });
    const { combo, knockback } = config.kits[id];
    const state = duelAt(id, 'knight', { config });
    const [a, b] = state.fighters;
    for (let count = 1; count <= combo.hits; count++) {
      const { armor, health } = b;
      const events = runTicks(state, count === 1 ? a.windupTicks + 1 : a.swingTicks, [{ attack: true }], config);
      const hit = ofType(events, 'hit')[0];
      const powered = count === combo.hits;
      const power = powered ? combo.damageFactor : 1;
      assert.equal(hit.power, power);
      assert.equal(hit.streak, count % combo.hits);
      assert.equal(hit.damage, a.baseDamage * power);
      assert.equal(hit.absorbed, Math.min(armor, hit.damage));
      assert.equal(b.armor, Math.max(0, armor - hit.damage));
      assert.equal(b.health, health - (hit.damage - hit.absorbed));
      assert.equal(b.knockback.distance, knockback.distance * (powered ? combo.knockbackFactor : 1));
      if (!powered) b.knockback = null; // Keep the next swing in reach.
    }
    const x = b.x;
    runTicks(state, tk(knockback.time, config), {}, config);
    assertClose(b.x - x, knockback.distance * combo.knockbackFactor);
  });
}

test('K12 modified shore, water width and plunge duration determine fall and final position', () => {
  const config = altConfig(c => {
    c.arena.grassRadius = 210;
    c.arena.waterWidth = 98;
    c.water.plungeTime = 0.55;
  });
  const { grassRadius, waterWidth } = config.arena;
  const state = duelAt('barbarian', 'knight', { bx: grassRadius - 1, config });
  const target = state.fighters[1];
  target.knockback = { dirX: 1, dirY: 0, distance: 2, k: 0, total: 1 };
  runTicks(state, 1, {}, config);
  assert.ok(target.inWater);
  const n = tk(config.water.plungeTime, config);
  assert.equal(target.knockback.total, n);
  runTicks(state, n - 1, {}, config);
  assert.ok(target.x < grassRadius + waterWidth / 2);
  runTicks(state, 1, {}, config);
  assertClose(target.x, grassRadius + waterWidth / 2);
  assert.equal(target.knockback, null);
});
