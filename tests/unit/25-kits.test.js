import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { computeDamage, createDuel, neutralInput, step } from '../../src/core/sim.js';
import {
  altConfig, assertClose, assertPlainJson, dist, duelAt, jsonCopy, makeWanderer, mulberry32,
  ofType, only, runTicks, tapOn, ticksOf, timing, tk, trainingAt,
} from './helpers.js';

const hold = CONFIG.arena.grassRadius - CONFIG.fighter.radius;
const B = timing(CONFIG, 'barbarian');
const K = timing();
const combo = CONFIG.kits.barbarian.combo;

for (const id of Object.keys(CONFIG.kits)) {
  const kit = CONFIG.kits[id];
  const { W, A, L, ROLL, PAUSE } = timing(CONFIG, id);

  for (const armor of CONFIG.training.dummy.armorOptions) {
    test('K2 ' + id + ' consecutive hits, power and streak on armor ' + armor, () => {
      const state = trainingAt(id, -80, 0, { armor });
      // Keep the target available for two complete cycles.
      state.dummy.health = state.dummy.maxHealth = 1000;
      const count = 2 * combo.hits;
      const hits = ofType(runTicks(state, count * L, [{ attack: true }]), 'hit');
      assert.equal(hits.length, count);
      let remaining = armor;
      for (const [i, hit] of hits.entries()) {
        const streak = kit.combo ? (i + 1) % kit.combo.hits : 0;
        const power = kit.combo && streak === 0 ? kit.combo.damageFactor : 1;
        const base = CONFIG.classes[id].baseDamage;
        const absorbed = Math.min(remaining, base * power);
        remaining -= absorbed;
        assert.equal(computeDamage(base, power), base * power);
        assert.deepEqual([hit.damage, hit.power, hit.streak, hit.absorbed, hit.targetArmor],
          [base * power, power, streak, absorbed, remaining]);
      }
    });
  }

  test('K6 ' + id + ' tap rolls immediately along locked aim with exact ease-out and no walking', () => {
    const state = duelAt(id, id, { ax: 0, bx: -hold });
    const f = state.fighters[0];
    assert.equal(f.rollTicks, ROLL);
    const angle = Math.PI / 3;
    for (let e = 0; e < ROLL; e++) {
      const { x, y } = f;
      const events = step(state, [{ roll: e === 0, aim: e ? -1 : angle, moveX: -1, moveY: 1 }]);
      assert.deepEqual(events, e ? [] : [{ type: 'roll', tick: 1, id: 0, angle }]);
      assert.deepEqual(f.roll, { active: true, elapsed: e, count: 1, angle });
      assert.equal(f.moving, false);
      assert.equal(f.aim, angle);
      const d = kit.roll.distance * 2 * (ROLL - e) / (ROLL * (ROLL + 1));
      assertClose(f.x - x, d * Math.cos(angle));
      assertClose(f.y - y, d * Math.sin(angle));
      assertClose(f.vx, d * Math.cos(angle) * CONFIG.tickRate);
      assertClose(f.vy, d * Math.sin(angle) * CONFIG.tickRate);
    }
    assertClose(Math.hypot(f.x, f.y), kit.roll.distance);
    const x = f.x;
    step(state, [{ aim: -1, moveX: 1 }]);
    assert.deepEqual(f.roll, { active: false, elapsed: 0, count: 1, angle });
    assert.equal(f.rollCooldownLeft, PAUSE);
    assert.equal(f.aim, -1);
    assert.equal(f.moving, true);
    assertClose(f.x - x, f.moveSpeed / CONFIG.tickRate);
  });

  test('K6 ' + id + ' roll wins simultaneous starts, held attack starts on the end tick, held roll never repeats', () => {
    const state = duelAt(id, id, { ax: 0, bx: -hold });
    const input = [{ roll: true, attack: true, aim: 0 }];
    assert.deepEqual(runTicks(state, ROLL, input), [{ type: 'roll', tick: 1, id: 0, angle: 0 }]);
    assert.deepEqual(step(state, input), [{ type: 'swing', tick: ROLL + 1, id: 0, angle: 0 }]);
    assert.deepEqual(ofType(runTicks(state, 2 * (ROLL + PAUSE), [{ roll: true }]), 'roll'), []);
    assert.equal(state.fighters[0].roll.count, 1);
  });

  test('K6 ' + id + ' repeated fresh presses reach the exact cooldown boundary', () => {
    const state = duelAt(id, id);
    const period = ROLL + PAUSE;
    // Press on alternate ticks, including each eligible tick, with releases between.
    const events = runTicks(state, 3 * period + 1, tick => {
      const e = (tick - 1) % period;
      return [{ aim: Math.PI, roll: e % 2 === 0 && e < period - 1 }];
    });
    assert.deepEqual(ticksOf(events, 'roll'), [1, 1 + period, 1 + 2 * period, 1 + 3 * period]);
  });

  test('K6 ' + id + ' roll buffer boundary during windup, forbidden through active, allowed in recovery', () => {
    const recover = 1 + W + A;
    // Both candidate presses need to land inside windup for this boundary case.
    const config = altConfig(c => {
      const length = tk(c.roll.inputBuffer, c);
      if (length <= A + 1 || length >= W + A) c.roll.inputBuffer = (A + 2) / c.tickRate;
    });
    const buffer = tk(config.roll.inputBuffer, config);
    for (const lead of [buffer, buffer - 1]) {
      const state = duelAt(id, id, { config });
      const press = recover - lead;
      assert.ok(press > 1 && press <= W);
      const events = runTicks(state, recover, tick => [{
        attack: tick === 1, roll: tick === press, aim: tick === recover ? -1 : Math.PI,
      }], config);
      assert.deepEqual(ofType(events, 'roll'), lead === buffer ? [] :
        [{ type: 'roll', tick: recover, id: 0, angle: -1 }]);
      assert.equal(state.fighters[0].swing.phase, 'recover');
      assert.equal(state.fighters[0].rollBufferLeft, 0);
    }
  });

  test('K6 ' + id + ' recovery keeps its original end tick during a roll, attack taps buffer normally', () => {
    const state = duelAt(id, id);
    const f = state.fighters[0];
    const start = Math.max(W + A + 1, L - Math.floor(ROLL / 2));
    const end = start + ROLL;
    const events = runTicks(state, L, tick => [{ attack: tick === 1, roll: tick === start, aim: Math.PI }]);
    assert.deepEqual(ticksOf(events, 'roll'), [start]);
    assert.equal(f.swing.phase, 'recover');
    step(state, []);
    assert.equal(f.swing.phase, 'ready');
    assert.ok(f.roll.active);
    const later = runTicks(state, end - state.tick, only(0, tapOn([end - 1])));
    assert.deepEqual(ticksOf(later, 'swing'), [end]);
  });

  test('K4 K7 ' + id + ' rolls stop at the hold and at the solid dummy', () => {
    const state = trainingAt(id, -hold + kit.roll.distance / 2, 0);
    runTicks(state, ROLL + 1, [{ roll: true, aim: Math.PI }]);
    assertClose(state.fighters[0].x, -hold);
    const contact = state.dummy.radius + CONFIG.fighter.radius;
    const training = trainingAt(id, -contact - kit.roll.distance / 2, 0);
    for (let i = 0; i <= ROLL; i++) {
      step(training, [{ roll: true, aim: 0 }]);
      assert.ok(dist(training.fighters[0], training.dummy) >= contact - 1e-9);
    }
    assertClose(training.fighters[0].x, -contact);
  });

  test('K7 ' + id + ' rolls pass through fighters and overlap is resolved on the end tick', () => {
    for (const fraction of [0.5, 1]) {
      const d = kit.roll.distance;
      const state = duelAt(id, id, { ax: -d, bx: d * (fraction - 1) });
      const [a, b] = state.fighters;
      const x = b.x;
      for (let e = 0; e < ROLL; e++) {
        step(state, [{ aim: 0, roll: true }]);
        assertClose(a.x, -d * (ROLL - e - 1) * (ROLL - e) / (ROLL * (ROLL + 1)));
        assert.equal(b.x, x);
        assert.equal(a.y, 0);
        assert.equal(b.y, 0);
      }
      if (fraction < 1) assert.ok(a.x > b.x);
      else assertClose(dist(a, b), 0);
      step(state, []);
      assert.ok(dist(a, b) >= a.radius + b.radius - 1e-9);
      if (fraction === 1) assertClose(dist(a, b), a.radius + b.radius);
    }
  });
}

for (const noRecovery of [false, true]) {
  test('K2 miss resets exactly at window close, zero recovery = ' + noRecovery, () => {
    const config = altConfig(c => {
      c.training.dummy.maxHealth = 1000;
      if (noRecovery) c.kits.barbarian.swing.cooldown = 0;
    });
    const { W, A, L } = timing(config, 'barbarian');
    const state = trainingAt('barbarian', -80, 0, { config });
    const f = state.fighters[0];
    const count = combo.hits - 1;
    const first = runTicks(state, count * L, [{ attack: true }], config);
    assert.ok(ofType(first, 'hit').every(h => h.power === 1));
    const miss = runTicks(state, W + A, [{ attack: true, aim: Math.PI }], config);
    assert.deepEqual(ofType(miss, 'hit'), []);
    assert.equal(f.streak, count);
    step(state, [], config);
    assert.equal(f.streak, 0);
    runTicks(state, L, {}, config);
    const next = ofType(runTicks(state, combo.hits * L, [{ attack: true, aim: 0 }], config), 'hit');
    assert.deepEqual(next.map(h => h.power), [...Array(count).fill(1), combo.damageFactor]);
  });
}

test('K2 being hit, rolling, and waiting do not reset a streak', () => {
  const state = duelAt('barbarian', 'knight');
  const f = state.fighters[0];
  const streak = combo.hits - 1;
  f.streak = streak;
  const hit = runTicks(state, K.W + 1, only(1, tapOn([1], Math.PI)));
  assert.equal(ofType(hit, 'hit').length, 1);
  assert.equal(f.streak, streak);
  runTicks(state, K.KNOCK);
  step(state, [{ roll: true, aim: Math.PI }]);
  assert.equal(f.roll.active, true);
  runTicks(state, B.ROLL + B.PAUSE + B.L);
  assert.equal(f.streak, streak);
});

test('K6 countdown, knockback and result block rolls, and holding across countdown creates no press', () => {
  const state = createDuel({ fighters: [{ classId: 'knight' }, { classId: 'knight' }] });
  const held = [{ roll: true, aim: 1 }];
  runTicks(state, state.countdownLeft - 1, held);
  const f = state.fighters[0];
  assert.equal(f.rollHeld, true);
  assert.equal(f.rollBufferLeft, 0);
  assert.deepEqual(step(state, held).map(e => e.type), ['fight']);
  assert.equal(f.roll.count, 0);
  step(state, []);
  f.knockback = { k: 0, total: 1, distance: K.PUSH, dirX: 1, dirY: 0 };
  assert.deepEqual(step(state, held), []);
  assert.equal(f.roll.active, false);
  assert.deepEqual(step(state, []).map(e => e.type), ['roll']);
  state.result = { winnerId: 0, reason: 'time' };
  const events = runTicks(state, K.ROLL + K.PAUSE + 10, t => [{ roll: t % 2 }]);
  assert.deepEqual(events, []);
  assert.equal(f.roll.count, 1);
});

test('K7 a rolling target takes full damage, starts cooldown immediately and slides from the following tick', () => {
  const state = duelAt('knight', 'barbarian');
  runTicks(state, K.W, only(0, tapOn([1])));
  const target = state.fighters[1];
  const x = target.x;
  const events = step(state, [null, { roll: 1, aim: 0 }]);
  assert.deepEqual(events.map(e => e.type), ['roll', 'hit']);
  assert.equal(target.health, 90);
  assertClose(target.x, x + 2 * CONFIG.kits.barbarian.roll.distance / (B.ROLL + 1));
  assert.equal(target.roll.active, false);
  assert.equal(target.roll.elapsed, 0);
  assert.equal(target.rollCooldownLeft, B.PAUSE);
  assert.equal(target.knockback.k, 0);
  step(state, []);
  assertClose(target.x, events[1].x + 2 * K.PUSH / (K.KNOCK + 1));
  assert.equal(target.rollCooldownLeft, B.PAUSE - 1);
});

test('K8 only true and 1 request a roll, omitted fields release it', () => {
  assert.equal(neutralInput().roll, false);
  for (const roll of [1, true, false, 0, 2, -1, '1', 'true', null, undefined, [], {}, Infinity]) {
    const state = duelAt('knight', 'barbarian');
    const expected = roll === true || roll === 1;
    step(state, [{ roll }]);
    assert.equal(state.fighters[0].rollHeld, expected);
    assert.equal(state.fighters[0].roll.active, expected);
    step(state, [{ attack: false }]);
    assert.equal(state.fighters[0].rollHeld, false);
  }
});

test('K8 mixed fight is deterministic and deep-equals its JSON copy on every tick', () => {
  const config = altConfig(c => {
    c.arena.grassRadius *= 10;
    for (const cls of Object.values(c.classes)) cls.maxHealth = 100000;
  });
  const a = duelAt('knight', 'barbarian', { config });
  const b = jsonCopy(a);
  const rng = mulberry32(1234);
  const players = [0, 1].map(i => makeWanderer(rng, i, s => s.fighters[1 - i]));
  const seen = new Set();
  for (let tick = 1; tick <= 3000; tick++) {
    const input = players.map(p => p(tick, a));
    const events = step(a, input, config);
    for (const e of events) seen.add(e.type);
    assert.deepEqual(events, step(b, input, config));
    assert.deepEqual(a, b);
    assertPlainJson(a);
    assert.deepEqual(a, jsonCopy(a));
  }
  assert.deepEqual(seen, new Set(['hit', 'swing', 'roll']));
});
