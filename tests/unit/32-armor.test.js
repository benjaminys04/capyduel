// The armor rule of 16 Dec 2026 (SPEC 2.4, 2.9, 6.2, 9.3). Expected sequences use the tick and combo rules in helpers.js.
// The numbers in the test names are the points of the rule:
//  1  classes: Knight 100 health, 12 damage, 25 armor; Barbarian 100, 15, 0
//  2  damage of a hit = max(0, base damage × power); the target does not change it
//  3  a hit lands on the armor first, and what the armor cannot take goes through to health on the same hit
//  4  armor never comes back in a fight: only a new state, setDummyArmor and the dummy's reset set it
//  5  the rest of a hit is as before: knockback, flash, reaction, streak, ring-outs, a knockout at 0 health
//  6  state: `armor` (points left) and `maxArmor` (points at the start) on every fighter and on the dummy
//  7  the `hit` event: `absorbed` (the part the armor took) and `targetArmor` (after the hit)
//  8  the dummy: its armor options, setDummyArmor as a refill, the reset, statistics of the full damage
//  9  exports: computeDamage(baseDamage, power), splitDamage(armor, damage), timeResult([a, b])
// 10  the time limit: the larger share of health and armor left wins, equal shares draw
// 11  config version 6
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { computeDamage, createTraining, predictStep, setDummyArmor, splitDamage, step, timeResult } from '../../src/core/sim.js';
import { createSite } from '../../server/site.js';
import { host, versions } from '../server/helpers.js';
import { CONFIG as ALT } from '../fixtures/alt-config.js';
import {
  altConfig, assertPlainJson, duelAt, hitSeries, holdAttack, jsonCopy, makeWanderer, mulberry32,
  ofType, runTicks, runToTick, ticksOf, timing, tk, trainingAt,
} from './helpers.js';

const classes = Object.keys(CONFIG.classes);
const attack = [holdAttack()];

test('armor 2, 3, 9 | damage and split across the armor boundary', () => {
  for (const base of [-10, 0, 0.5, 1, 12, 15, 1000]) {
    assert.equal(computeDamage(base), Math.max(0, base));
    for (const power of [-1, 0, 0.5, 1, CONFIG.kits.barbarian.combo.damageFactor, 10]) {
      const damage = Math.max(0, base * power);
      assert.equal(computeDamage(base, power), damage);
      for (const armor of [0, Math.max(0, damage - 1), damage, damage + 1, 1e12]) {
        const through = Math.max(0, damage - armor);
        assert.deepEqual(splitDamage(armor, damage), { absorbed: damage - through, through });
      }
    }
  }
});

function checkPool(record, armor, maxArmor, health) {
  assert.equal(record.maxArmor, maxArmor);
  assert.equal(record.armor, armor);
  assert.equal(record.health, health);
}

function checkHit(events, expected, target, maxArmor) {
  const hits = ofType(events, 'hit');
  assert.equal(hits.length, 1, 'one hit by tick ' + expected.tick);
  const hit = hits[0];
  assert.equal(hit.attackerId, 0);
  assert.equal(hit.targetId, target.id);
  for (const key of ['tick', 'power', 'streak', 'damage', 'absorbed', 'targetArmor', 'targetHealth']) {
    assert.equal(hit[key], expected[key], key + ' on hit at tick ' + expected.tick);
  }
  checkPool(target, expected.targetArmor, maxArmor, expected.targetHealth);
}

function checkDuel(attacker, defender, config) {
  const state = duelAt(attacker, defender, { config });
  const [a, b] = state.fighters;
  const source = config.classes[attacker];
  const { armor, maxHealth } = config.classes[defender];
  checkPool(a, source.armor, source.armor, source.maxHealth);
  checkPool(b, armor, armor, maxHealth);
  const series = hitSeries(attacker, armor, config, maxHealth);
  for (const expected of series) {
    // Return to centre between hits so the fight ends by knockout.
    const events = runToTick(state, expected.tick, () => [holdAttack(), { moveX: b.x > 40 ? -1 : 0 }], config);
    checkHit(events, expected, b, armor);
    checkPool(a, source.armor, source.armor, source.maxHealth);
    const ko = expected.targetHealth === 0;
    assert.equal(b.alive, !ko);
    assert.deepEqual(ticksOf(events, 'defeat'), ko ? [expected.tick] : []);
    assert.deepEqual(state.result, ko ? { winnerId: 0, reason: 'ko' } : null);
    assertPlainJson(state);
    assert.deepEqual(jsonCopy(state), state);
  }
  assert.equal(b.health, 0);
}

function checkDummy(classId, armor, config) {
  const state = trainingAt(classId, -80, 0, { armor, config });
  const { dummy } = state;
  const { maxHealth } = config.training.dummy;
  const series = hitSeries(classId, armor, config);
  checkPool(dummy, armor, armor, maxHealth);
  for (const [i, expected] of series.entries()) {
    const events = runToTick(state, expected.tick, attack, config);
    checkHit(events, expected, dummy, armor);
    assert.deepEqual(state.stats, { lastHit: expected.damage, totalDamage: expected.total, hitCount: i + 1 });
    const broken = i === series.length - 1;
    assert.equal(dummy.broken, broken);
    assert.deepEqual(ticksOf(events, 'dummyBroken'), broken ? [expected.tick] : []);
  }
  const { W, L, RESET } = timing(config, classId);
  const breakTick = 1 + W + (series.length - 1) * L;
  assert.equal(dummy.lastHitTick, breakTick);
  assert.equal(dummy.resetLeft, RESET);
  const stats = { ...state.stats };
  runTicks(state, RESET - 1, {}, config);
  checkPool(dummy, 0, armor, 0);
  assert.deepEqual(step(state, {}, config), [{ type: 'dummyReset', tick: breakTick + RESET }]);
  checkPool(dummy, armor, armor, maxHealth);
  assert.deepEqual(state.stats, stats);
  assert.deepEqual(jsonCopy(state), state);
}

for (const id of classes) {
  for (const target of classes) {
    test('armor 1–7 | ' + id + ' hits ' + target + ' through knockout', () => checkDuel(id, target, CONFIG));
  }
  for (const armor of CONFIG.training.dummy.armorOptions) {
    test('armor 6–8 | ' + id + ' breaks and resets dummy with ' + armor, () => checkDummy(id, armor, CONFIG));
  }
}

test('armor 3 | powered blow spends remaining armor and hurts health on that tick', () => {
  const { combo } = CONFIG.kits.barbarian;
  const { baseDamage } = CONFIG.classes.barbarian;
  const config = altConfig(c => {
    c.classes.knight.armor = baseDamage * (combo.hits - 1) + 1;
    c.classes.barbarian.armor = 7;
  });
  checkDuel('barbarian', 'knight', config);
});

test('armor 1, 6, 8 | alternate class pools, default, armor options and reset', () => {
  for (const id of classes) {
    for (const other of classes) checkDuel(id, other, ALT);
    const state = createTraining({ classId: id }, ALT);
    const { defaultArmor, armorOptions, maxHealth } = ALT.training.dummy;
    checkPool(state.dummy, defaultArmor, defaultArmor, maxHealth);
    for (const option of armorOptions) {
      setDummyArmor(state, option, ALT);
      checkPool(state.dummy, option, option, maxHealth);
      checkDummy(id, option, ALT);
    }
    for (const option of CONFIG.training.dummy.armorOptions) {
      assert.throws(() => setDummyArmor(state, option, ALT), RangeError);
      assert.throws(() => createTraining({ classId: id, dummyArmor: option }, ALT), RangeError);
    }
  }
});

test('armor 4 | no regeneration between swings or while the dummy stands', () => {
  const duel = duelAt('knight', 'knight');
  const training = trainingAt('knight', -80, 0, { armor: 25 });
  for (const state of [duel, training]) {
    const target = state.dummy ?? state.fighters[1];
    runTicks(state, 1 + timing().W, attack);
    checkPool(target, 13, 25, 100);
    for (let tick = 0; tick < CONFIG.tickRate * 10; tick++) {
      step(state, {});
      checkPool(target, 13, 25, 100);
    }
  }
});

test('armor 8 | same setting refills armor, switching also works while broken', () => {
  const state = trainingAt('knight', -80, 0);
  function refill(armor) {
    const expected = jsonCopy(state);
    expected.dummy.armor = expected.dummy.maxArmor = armor;
    setDummyArmor(state, armor);
    assert.deepEqual(state, expected);
  }
  runTicks(state, 1 + timing().W, attack);
  refill(25);
  runTicks(state, timing().L, attack);
  checkPool(state.dummy, 13, 25, 88);
  refill(25);
  refill(0);
  // With armor off, eight more hits break the dummy from 88 health.
  const events = runTicks(state, hitSeries('knight', 0, CONFIG, 88).length * timing().L, attack);
  assert.equal(ofType(events, 'hit').length, 8);
  assert.deepEqual(ticksOf(events, 'dummyBroken'), [state.tick]);
  assert.equal(state.dummy.broken, true);
  refill(25);
  refill(0);
  refill(25);
  const before = jsonCopy(state);
  for (const bad of [5, 26, '25', null, undefined]) {
    assert.throws(() => setDummyArmor(state, bad), RangeError);
    assert.deepEqual(state, before);
  }
  runTicks(state, timing().RESET);
  checkPool(state.dummy, 25, 25, 100);
});

function checkRandomDuel(left, right, seed) {
  const rng = mulberry32(seed);
  const players = [0, 1].map(i => makeWanderer(rng, i, state => state.fighters[1 - i]));
  let state = duelAt(left, right);
  let hits = 0;
  for (let tick = 1; tick <= 5000; tick++) {
    if (state.result) state = duelAt(left, right);
    const before = state.fighters.map(f => ({ armor: f.armor, health: f.health }));
    const events = step(state, players.map(player => player(tick, state)));
    for (const f of state.fighters) {
      const old = before[f.id];
      const hit = events.find(e => e.type === 'hit' && e.targetId === f.id);
      const where = 'seed ' + seed + ', tick ' + tick + ', seat ' + f.id;
      assert.equal(f.maxArmor, CONFIG.classes[f.classId].armor, where);
      assert.ok(Number.isFinite(f.armor) && f.armor >= 0 && f.armor <= old.armor && f.armor <= f.maxArmor, where);
      assert.ok(f.health > 0 || f.armor === 0, where);
      if (!hit) {
        assert.equal(f.armor, old.armor, where);
        assert.equal(f.health, old.health, where);
        continue;
      }
      hits++;
      const damage = state.fighters[hit.attackerId].baseDamage * hit.power;
      assert.equal(hit.damage, damage, where);
      assert.equal(hit.absorbed, Math.min(damage, old.armor), where);
      assert.equal(old.armor - f.armor, hit.absorbed, where);
      assert.equal(hit.targetArmor, f.armor, where);
      assert.equal(hit.targetHealth, f.health, where);
      assert.equal(hit.absorbed + old.health - f.health, Math.min(damage, old.armor + old.health), where);
    }
    if (state.result?.reason === 'ko') assert.equal(state.fighters[1 - state.result.winnerId].health, 0);
    if (tick % CONFIG.tickRate === 0) assert.deepEqual(jsonCopy(state), state);
  }
  assert.ok(hits > 0, 'seed ' + seed + ' must exercise hits');
}

for (const left of classes) {
  for (const right of classes) {
    test('armor 3–7 | random play conserves damage for ' + left + ' vs ' + right, () => {
      for (const seed of [32, 321, 3210]) checkRandomDuel(left, right, seed);
    });
  }
}

test('armor 5 | a fully absorbed hit still pushes a living Knight into the water', () => {
  const hold = CONFIG.arena.grassRadius - CONFIG.fighter.radius;
  const state = duelAt('barbarian', 'knight', { ax: hold - CONFIG.kits.barbarian.swing.reach, bx: hold });
  const { W, KNOCK, FLASH, REACT } = timing(CONFIG, 'barbarian');
  const events = runTicks(state, W + 1, attack);
  const target = state.fighters[1];
  assert.equal(ofType(events, 'hit')[0].absorbed, 15);
  checkPool(target, 10, 25, 100);
  assert.equal(target.flashLeft, FLASH);
  assert.equal(target.hitReactLeft, REACT);
  assert.equal(state.result, null);
  const fall = runTicks(state, KNOCK);
  assert.deepEqual(fall.map(e => e.type), ['splash', 'defeat', 'result']);
  checkPool(target, 10, 25, 100);
  assert.equal(target.inWater, true);
  assert.deepEqual(state.result, { winnerId: 0, reason: 'ringout' });
});

test('armor 5 | defeat checks health even if a synthetic record still has armor', () => {
  const state = duelAt('knight', 'knight');
  state.fighters[0].armor = 0;
  state.fighters[0].health = 1;
  step(state, {});
  assert.equal(state.result, null);
  state.fighters[1].health = 0;
  assert.ok(state.fighters[1].armor > 0);
  assert.deepEqual(step(state, {}).map(e => e.type), ['defeat', 'result']);
  assert.deepEqual(state.result, { winnerId: 0, reason: 'ko' });
});

test('armor 5 | zero damage still connects, advances the combo and counts toward statistics', () => {
  const config = altConfig(c => { c.classes.barbarian.baseDamage = 0; });
  const state = trainingAt('barbarian', -80, 0, { armor: 25, config });
  const { hits, damageFactor } = config.kits.barbarian.combo;
  const { W, L, FLASH } = timing(config, 'barbarian');
  for (let i = 1; i <= hits; i++) {
    const events = runToTick(state, 1 + W + (i - 1) * L, attack, config);
    const blows = ofType(events, 'hit');
    assert.equal(blows.length, 1);
    const hit = blows[0];
    assert.deepEqual([hit.damage, hit.absorbed, hit.targetArmor, hit.targetHealth], [0, 0, 25, 100]);
    assert.equal(hit.streak, i % hits);
    assert.equal(hit.power, i === hits ? damageFactor : 1);
    assert.equal(state.dummy.flashLeft, FLASH);
    assert.deepEqual(state.stats, { lastHit: 0, totalDamage: 0, hitCount: i });
  }
});

test('armor 9 | predictStep leaves armor alone through active swings and recovery', () => {
  const duel = duelAt('knight', 'barbarian', { config: ALT });
  const training = trainingAt('knight', -80, 0, { armor: 40, config: ALT });
  for (const state of [duel, training]) {
    const bodies = () => state.dummy ? [...state.fighters, state.dummy] : state.fighters;
    for (const body of bodies()) body.armor -= 1;
    const pools = () => bodies().map(f => [f.armor, f.maxArmor, f.health]);
    const before = pools();
    const inputs = [holdAttack(), holdAttack(Math.PI)];
    const live = jsonCopy(state);
    const duration = 2 * Math.max(...state.fighters.map(f => f.swingTicks));
    assert.ok(ofType(runTicks(live, duration, inputs, ALT), 'hit').length > 0);
    for (let i = 0; i < duration; i++) {
      assert.equal(predictStep(state, inputs, ALT), undefined);
      assert.deepEqual(pools(), before);
    }
    assert.ok(state.fighters.every(f => f.swing.count >= 2));
  }
});

test('armor 4, 8 | the dummy reset timer runs before hit testing, including during prediction', () => {
  const state = trainingAt('knight', -80, 0, { armor: 25 });
  const last = hitSeries('knight', 25).at(-1);
  runToTick(state, last.tick, attack);
  runTicks(state, timing().RESET - 1);
  checkPool(state.dummy, 0, 25, 0);
  const predicted = jsonCopy(state);
  predictStep(predicted, {});
  step(state, {});
  assert.deepEqual(predicted, state);
  checkPool(predicted.dummy, 25, 25, 100);
});

function pool(health, armor = 0, maxArmor = 0, maxHealth = 100) {
  return { health, armor, maxArmor, maxHealth };
}

for (const [label, a, b, winnerId] of [
  ['untouched', pool(100, 25, 25), pool(100), null],
  ['lost armor only', pool(100, 10, 25), pool(100), 1],
  ['80 of 125 beats 60 of 100', pool(80, 0, 25), pool(60), 0],
  ['80 of 125 loses to 65 of 100', pool(80, 0, 25), pool(65), 1],
  ['60 of 120 ties 50 of 100', pool(60, 0, 20), pool(50), null],
  ['armor makes an exact tie', pool(100, 10, 25), pool(88), null],
  ['different health maxima', pool(90, 0, 0, 120), pool(80), 1],
  ['one point of armor decides it', pool(100, 11, 25), pool(88), 0],
  ['no rounding of close shares', pool(10000, 0, 1, 10000), pool(9999, 0, 0, 10000), 0],
  // Both quotients round to the same double. The safe integer cross products differ by one.
  ['exact cross products', pool(60_000_000, 0, 0, 119_999_999), pool(60_000_001, 0, 0, 120_000_001), 0],
]) {
  test('armor 10 | timeResult in both orders: ' + label, () => {
    const reason = winnerId === null ? 'draw' : 'time';
    assert.deepEqual(timeResult([a, b]), { winnerId, reason });
    assert.deepEqual(timeResult([b, a]), { winnerId: winnerId === null ? null : 1 - winnerId, reason });
  });
}

for (const hurt of [false, true]) {
  test('armor 10 | room deadline: ' + (hurt ? 'armor loss alone loses' : 'untouched fighters draw'), () => {
    const config = altConfig(c => {
      c.duel.spawns[0].x = -40;
      c.duel.spawns[1].x = 40;
      c.duel.timeLimit = 2;
    });
    const h = host({ config });
    h.start('knight', 'barbarian');
    h.advance(tk(config.duel.countdown, config));
    h.ping(0);
    h.ping(1);
    if (hurt) {
      h.input(1, 1, [0, 0, Math.PI, 1, 0], [0, 0, Math.PI, 0, 0]);
    }
    h.advance(tk(config.duel.timeLimit, config) - 1);
    assert.equal(h.game.fighting, true);
    h.advance();
    assert.equal(h.game.fighting, false);
    assert.deepEqual(h.closed, []);
    for (const seat of [0, 1]) {
      const snap = h.last(seat, 'snap');
      assert.equal(snap.tl, 0);
      checkPool(snap.f[0], hurt ? 10 : 25, 25, 100);
      checkPool(snap.f[1], 0, 0, 100);
      assert.equal(ofType(h.events(seat), 'hit').length, hurt ? 1 : 0);
      assert.deepEqual(h.last(seat, 'end'), {
        t: 'end', winner: hurt ? 1 : null, reason: hurt ? 'time' : 'draw', wins: [0, hurt ? 1 : 0],
      });
    }
  });
}

test('armor 11 | health endpoint advertises the room version and the old page must reload', async () => {
  const response = await createSite().fetch(new Request('https://' + CONFIG.net.host + '/api/health'));
  assert.equal(response.status, 200);
  const { cv, v } = await response.json();
  assert.deepEqual({ cv, v }, versions);
  const join = { t: 'join', v, cv, name: 'Jo', classId: 'knight' };
  for (const oldVersion of [4, 5]) {
    const h = host();
    h.connect(0);
    h.connect(1);
    h.message(0, { ...join, cv: oldVersion });
    assert.deepEqual(h.last(0), { t: 'error', code: 'badVersion', message: 'Please reload the page.' });
    h.message(1, join);
    assert.equal(h.last(1).you, 0);
  }
});
