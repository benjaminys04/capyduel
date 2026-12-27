// Topic 13b: the duel countdown (SPEC 2.10 step 3, 6.2 createDuel, test A6).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { createDuel, createTraining } from '../../src/core/sim.js';
import {
  assertAngle,
  assertClose,
  assertEvents,
  frame,
  ofType,
  runTicks,
  runToTick,
  ticksOf,
  timing,
  wrapAngle,
} from './helpers.js';

const T = timing();
const FIGHT_TICK = T.COUNTDOWN; // 180
const STEP = CONFIG.fighter.moveSpeed / CONFIG.tickRate;
const KNIGHT_SWING_STEP = STEP * CONFIG.kits.knight.swing.moveFactor;

function newDuel(options = {}) {
  return createDuel({ fighters: [{ classId: 'knight' }, { classId: 'barbarian' }], ...options });
}

const busy = (tick) => ({
  0: frame({ aim: 0.01 * tick, attack: true, moveX: 1, moveY: 0.3 }),
  1: frame({ aim: Math.PI - 0.01 * tick, attack: true, moveX: -1, moveY: -0.2 }),
});

test('2.10 the default countdown is ticks(duel.countdown) = 180 ticks and counts down by one per tick to 0', () => {
  assert.equal(FIGHT_TICK, 180);
  const state = newDuel();
  assert.equal(state.countdownLeft, 180);
  for (let tick = 1; tick <= 185; tick += 1) {
    runTicks(state, 1, {});
    assert.equal(state.countdownLeft, Math.max(0, 180 - tick), `countdownLeft after tick ${tick}`);
  }
});

test('2.10 before "fight" no position changes, no swing starts and no event is emitted, whatever the inputs', () => {
  const state = newDuel();
  for (let tick = 1; tick < FIGHT_TICK; tick += 1) {
    const events = runTicks(state, 1, busy);
    assert.deepStrictEqual(events, [], `events on tick ${tick}`);
    state.fighters.forEach((f, i) => {
      assert.ok(f.x === CONFIG.duel.spawns[i].x && f.y === CONFIG.duel.spawns[i].y, `fighter ${i} moved on tick ${tick}`);
      assert.equal(f.swing.count, 0, `fighter ${i} swing.count on tick ${tick}`);
      assert.equal(f.swing.phase, 'ready', `fighter ${i} phase on tick ${tick}`);
      assert.strictEqual(f.moving, false, `fighter ${i} moving on tick ${tick}`);
      assertClose(f.vx, 0, 0, `fighter ${i} vx on tick ${tick}`);
      assertClose(f.vy, 0, 0, `fighter ${i} vy on tick ${tick}`);
      assert.equal(f.bufferLeft, 0, `fighter ${i} bufferLeft on tick ${tick}`);
      assert.equal(f.health, 100);
    });
  }
  assert.equal(state.tick, 179);
  assert.equal(state.countdownLeft, 1);
});

test('2.10 "fight" is emitted exactly once, on tick ticks(duel.countdown) = 180', () => {
  const state = newDuel();
  const events = runToTick(state, 600, {});
  assert.deepStrictEqual(ofType(events, 'fight'), [{ type: 'fight', tick: FIGHT_TICK }]);
  assert.deepStrictEqual(events, [{ type: 'fight', tick: FIGHT_TICK }], 'with no input nothing else ever happens');
  assert.equal(state.countdownLeft, 0);
});

test('2.10 during the countdown the aim follows the input (wrapped) and attackHeld follows the attack input', () => {
  const state = newDuel();
  for (let tick = 1; tick <= 60; tick += 1) {
    const aim0 = 0.2 * tick;
    const aim1 = -0.35 * tick;
    const attack = tick % 4 < 2;
    runTicks(state, 1, { 0: frame({ aim: aim0, attack }), 1: frame({ aim: aim1, attack: !attack }) });
    assertAngle(state.fighters[0].aim, wrapAngle(aim0), `fighter 0 aim after tick ${tick}`);
    assertAngle(state.fighters[1].aim, wrapAngle(aim1), `fighter 1 aim after tick ${tick}`);
    assert.strictEqual(state.fighters[0].attackHeld, attack, `fighter 0 attackHeld after tick ${tick}`);
    assert.strictEqual(state.fighters[1].attackHeld, !attack, `fighter 1 attackHeld after tick ${tick}`);
  }
});

test('2.10 / 6.2 during the countdown a missing frame keeps the aim and releases attack; a non-finite aim keeps the aim', () => {
  const state = newDuel();
  runTicks(state, 1, { 0: frame({ aim: 1.1, attack: true }), 1: frame({ aim: -2, attack: true }) });
  runTicks(state, 1, { 1: frame({ aim: NaN, attack: true }) });
  assertAngle(state.fighters[0].aim, 1.1, 'fighter 0 keeps its aim without a frame');
  assert.strictEqual(state.fighters[0].attackHeld, false, 'a missing frame means attack released');
  assertAngle(state.fighters[1].aim, -2, 'fighter 1 keeps its aim for a NaN aim');
  assert.strictEqual(state.fighters[1].attackHeld, true);
});

test('2.10 an attack held through the countdown starts a swing on the first live tick, which is the "fight" tick (180)', () => {
  const state = newDuel();
  const quiet = runToTick(state, FIGHT_TICK - 1, busy);
  assert.deepStrictEqual(quiet, []);
  const events = runTicks(state, 1, busy);
  assertEvents(events, [
    { type: 'fight', tick: FIGHT_TICK },
    { type: 'swing', tick: FIGHT_TICK, id: 0, angle: wrapAngle(0.01 * FIGHT_TICK) },
    { type: 'swing', tick: FIGHT_TICK, id: 1, angle: wrapAngle(Math.PI - 0.01 * FIGHT_TICK) },
  ]);
  for (const f of state.fighters) {
    assert.equal(f.swing.count, 1);
    assert.equal(f.swing.phase, 'windup');
    assert.equal(f.swing.elapsed, 0);
  }
});

test('2.10 movement begins on the "fight" tick: the first displacement happens on tick 180', () => {
  const state = newDuel();
  const walk = { 0: frame({ aim: 0, moveX: 1 }), 1: frame({ aim: Math.PI, moveX: -1 }) };
  runToTick(state, FIGHT_TICK - 1, walk);
  assert.equal(state.fighters[0].x, CONFIG.duel.spawns[0].x);
  assert.equal(state.fighters[1].x, CONFIG.duel.spawns[1].x);
  runTicks(state, 1, walk);
  assertClose(state.fighters[0].x, CONFIG.duel.spawns[0].x + STEP, 1e-9, 'fighter 0 x after tick 180');
  assertClose(state.fighters[1].x, CONFIG.duel.spawns[1].x - STEP, 1e-9, 'fighter 1 x after tick 180');
  assert.strictEqual(state.fighters[0].moving, true);
  runTicks(state, 9, walk);
  assertClose(state.fighters[0].x, CONFIG.duel.spawns[0].x + 10 * STEP, 1e-9, 'fighter 0 x after tick 189');
});

test('2.10 a fighter that holds attack and walks through the countdown moves at the swing factor on the "fight" tick', () => {
  const state = newDuel();
  const inputs = { 0: frame({ aim: 0, attack: true, moveX: 1 }) };
  runToTick(state, FIGHT_TICK, inputs);
  assertClose(state.fighters[0].x, CONFIG.duel.spawns[0].x + KNIGHT_SWING_STEP, 1e-9, 'x after tick 180');
});

test('2.10 a tap during the countdown is not remembered: no swing starts when the fight begins', () => {
  // Step 3: during the countdown a fighter "only updates its aim and attackHeld", so no press buffer is set.
  for (const tapTick of [150, 172, 175, 178, 179]) {
    const state = newDuel();
    const events = runToTick(state, FIGHT_TICK + 30, (tick) => ({ 0: frame({ aim: 0, attack: tick === tapTick }) }));
    assert.deepStrictEqual(ticksOf(events, 'swing'), [], `tap on tick ${tapTick}`);
    assert.equal(state.fighters[0].swing.count, 0);
  }
});

test('2.10 a press on the "fight" tick itself starts a swing on that tick', () => {
  const state = newDuel();
  const events = runToTick(state, FIGHT_TICK + 30, (tick) => ({ 1: frame({ aim: Math.PI, attack: tick === FIGHT_TICK }) }));
  assertEvents(events, [
    { type: 'fight', tick: FIGHT_TICK },
    { type: 'swing', tick: FIGHT_TICK, id: 1, angle: Math.PI },
  ]);
});

test('6.2 createDuel countdown option: 0.5 s puts "fight" on tick 30 and the tick before is still frozen', () => {
  const state = newDuel({ countdown: 0.5 });
  assert.equal(state.countdownLeft, 30);
  const before = runToTick(state, 29, busy);
  assert.deepStrictEqual(before, []);
  assert.equal(state.fighters[0].x, CONFIG.duel.spawns[0].x);
  const events = runTicks(state, 1, busy);
  assert.deepStrictEqual(events.map((e) => [e.type, e.tick]), [
    ['fight', 30],
    ['swing', 30],
    ['swing', 30],
  ]);
  assert.notEqual(state.fighters[0].x, CONFIG.duel.spawns[0].x);
});

test('2.10 a one-tick countdown: "fight" on tick 1 and tick 1 is already live', () => {
  const state = newDuel({ countdown: 1 / CONFIG.tickRate });
  assert.equal(state.countdownLeft, 1);
  const events = runTicks(state, 1, busy);
  assert.deepStrictEqual(events.map((e) => e.type), ['fight', 'swing', 'swing']);
  assert.equal(state.countdownLeft, 0);
  assert.notEqual(state.fighters[0].x, CONFIG.duel.spawns[0].x);
});

test('6.2 countdown: 0 starts live: fighters move and swing on tick 1', () => {
  const state = newDuel({ countdown: 0 });
  const events = runTicks(state, 1, busy);
  assert.deepStrictEqual(ticksOf(events, 'swing'), [1, 1]);
  assert.notEqual(state.fighters[0].x, CONFIG.duel.spawns[0].x);
  assert.notEqual(state.fighters[1].x, CONFIG.duel.spawns[1].x);
  assert.equal(state.countdownLeft, 0);
  assert.equal(state.fighters[0].swing.count, 1);
  assert.equal(state.fighters[1].swing.count, 1);
});

test('6.2 countdown: 0 starts live: countdownLeft is 0 at creation and no "fight" event is ever emitted', () => {
  // SPEC 6.2 gives a zero countdown its own rule because ticks(0) would return 1.
  const state = newDuel({ countdown: 0 });
  assert.equal(state.countdownLeft, 0);
  const events = runTicks(state, 60, {});
  assert.equal(ofType(events, 'fight').length, 0);
});

test('6.2 training has no countdown: countdownLeft is 0, tick 1 is live and no "fight" event exists', () => {
  const state = createTraining({ classId: 'knight' });
  assert.equal(state.countdownLeft, 0);
  const events = runTicks(state, 1, { 0: frame({ aim: 0, attack: true, moveY: 1 }) });
  assert.deepStrictEqual(events.map((e) => e.type), ['swing']);
  assertClose(state.fighters[0].y, KNIGHT_SWING_STEP, 1e-9, 'y after tick 1');
  const later = runTicks(state, 300, {});
  assert.equal(ofType(later, 'fight').length, 0);
  assert.equal(state.countdownLeft, 0);
});

test('2.10 A6: "fight" comes 180 ticks after createDuel and the duel then plays out normally (a Knight beats a non-attacking Barbarian with nine hits)', () => {
  const state = newDuel();
  const events = [];
  for (let n = 0; n < 4000 && !state.result; n += 1) {
    events.push(
      ...runTicks(state, 1, (tick, s) => {
        const [a, b] = s.fighters;
        // Stop in reach so repeated body pushes cannot turn the KO into a ring-out.
        const reach = CONFIG.kits[a.classId].swing.reach;
        return {
          1: frame({ moveX: -1 }),
          0: frame({ aim: 0, attack: true, moveX: b.x - a.x > reach ? 1 : 0 }),
        };
      }),
    );
  }
  assert.deepStrictEqual(ticksOf(events, 'fight'), [180]);
  const firstSwing = ofType(events, 'swing')[0];
  assert.equal(firstSwing.tick, 180);
  const hits = ofType(events, 'hit');
  assert.ok(hits.every((h) => h.tick > 180));
  assert.deepStrictEqual(state.result, { winnerId: 0, reason: 'ko' });
  assert.equal(hits.length, 9, 'a Knight needs nine hits of 12 on the Barbarian');
  assert.deepEqual(hits.slice(-2).map(h => [h.damage, h.targetHealth]), [[12, 4], [12, 0]]);
});
