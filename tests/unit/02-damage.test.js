// Topic 2: the damage rule (SPEC 2.4). Damage depends on the attacker. Armor determines where it lands.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { computeDamage, splitDamage, setDummyArmor } from '../../src/core/sim.js';
import {
  altConfig,
  hitSeries,
  duelAt,
  holdAttack,
  ofType,
  only,
  runTicks,
  runToTick,
  tapOn,
  timing,
  trainingAt,
} from './helpers.js';

const KNIGHT = CONFIG.classes.knight;
const BARBARIAN = CONFIG.classes.barbarian;
const LABEL = { knight: 'Knight', barbarian: 'Barbarian' };
const FIRST_HIT_TICK = 1 + timing().W; // swing starts on tick 1, the hit window opens W ticks later

for (const [attacker, defender, damage, absorbed] of [
  [KNIGHT, BARBARIAN, 12, 0],
  [BARBARIAN, KNIGHT, 15, 15],
  [KNIGHT, KNIGHT, 12, 12],
  [BARBARIAN, BARBARIAN, 15, 0],
]) {
  test(`2.4 computeDamage and splitDamage: ${attacker.name} → ${defender.name}`, () => {
    assert.equal(computeDamage(attacker.baseDamage), damage);
    assert.deepEqual(splitDamage(defender.armor, damage), { absorbed, through: damage - absorbed });
  });
}

test('2.4 computeDamage defaults to ordinary power and accepts explicit power', () => {
  assert.equal(computeDamage(12), 12);
  assert.equal(computeDamage(15), 15);
  assert.equal(computeDamage(12, 0), 0);
  const power = CONFIG.kits.barbarian.combo.damageFactor;
  assert.equal(computeDamage(15, power), 15 * power);
});

test('2.4 computeDamage is max(0, base × power): never negative', () => {
  for (let base = -30; base <= 30; base += 1) {
    for (let power = -1; power <= 30; power += 1) {
      const d = computeDamage(base, power);
      assert.equal(d, Math.max(0, base * power), `computeDamage(${base}, ${power})`);
      assert.ok(d >= 0);
    }
  }
});

function checkFirstHit(hit, target, damage, armor) {
  const absorbed = Math.min(armor, damage);
  assert.equal(hit.damage, damage);
  assert.equal(hit.absorbed, absorbed);
  assert.equal(hit.targetArmor, armor - absorbed);
  assert.equal(hit.targetHealth, 100 - (damage - absorbed));
  assert.equal(target.armor, hit.targetArmor);
  assert.equal(target.health, hit.targetHealth);
}

for (const [classId, armor, expected] of [
  ['knight', 0, 12],
  ['knight', 25, 12],
  ['barbarian', 0, 15],
  ['barbarian', 25, 15],
]) {
  test(`2.4 ${LABEL[classId]} hits armor ${armor} dummy for ${expected}`, () => {
    const state = trainingAt(classId, -80, 0, { armor });
    const events = runTicks(state, 1 + state.fighters[0].windupTicks, only(0, tapOn([1])));
    const hits = ofType(events, 'hit');
    assert.equal(hits.length, 1, 'exactly one hit');
    assert.equal(hits[0].attackerId, 0);
    assert.equal(hits[0].targetId, 'dummy');
    checkFirstHit(hits[0], state.dummy, expected, armor);
    assert.equal(state.stats.lastHit, expected);
    assert.equal(state.fighters[0].health, 100, 'the attacker loses nothing');
  });
}

for (const [attacker, defender, expected] of [
  ['knight', 'barbarian', 12],
  ['barbarian', 'knight', 15],
  ['knight', 'knight', 12],
  ['barbarian', 'barbarian', 15],
]) {
  test(`2.4 ${LABEL[attacker]} hits ${LABEL[defender]} for ${expected} (createDuel, attacker is fighter 0)`, () => {
    const state = duelAt(attacker, defender);
    const events = runTicks(state, 1 + state.fighters[0].windupTicks, only(0, tapOn([1], 0)));
    const hits = ofType(events, 'hit');
    assert.equal(hits.length, 1, 'exactly one hit');
    assert.equal(hits[0].attackerId, 0);
    assert.equal(hits[0].targetId, 1);
    checkFirstHit(hits[0], state.fighters[1], expected, CONFIG.classes[defender].armor);
    assert.equal(state.fighters[0].health, 100);
  });

  test(`2.4 ${LABEL[attacker]} hits ${LABEL[defender]} for ${expected} (createDuel, attacker is fighter 1)`, () => {
    const state = duelAt(defender, attacker);
    const events = runTicks(state, 1 + state.fighters[1].windupTicks, only(1, tapOn([1], Math.PI)));
    const hits = ofType(events, 'hit');
    assert.equal(hits.length, 1, 'exactly one hit');
    assert.equal(hits[0].attackerId, 1);
    assert.equal(hits[0].targetId, 0);
    checkFirstHit(hits[0], state.fighters[0], expected, CONFIG.classes[defender].armor);
    assert.equal(state.fighters[1].health, 100);
  });
}

test('2.4 armor depletes and stays gone through powered hits', () => {
  const state = trainingAt('barbarian', -80, 0, { armor: 25 });
  const expected = hitSeries('barbarian', 25);
  const hits = ofType(runToTick(state, expected.at(-1).tick, only(0, holdAttack())), 'hit');
  assert.deepEqual(hits.map(h => [h.damage, h.absorbed, h.targetArmor]),
    expected.map(h => [h.damage, h.absorbed, h.targetArmor]));
  assert.equal(state.dummy.armor, 0);
  assert.equal(state.dummy.health, 0);
});

test('2.4 armor applies only to incoming hits: a Knight (armor 25) still deals its full 12 to armor 0', () => {
  const state = trainingAt('knight', -80, 0, { armor: 0 });
  const events = runToTick(state, FIRST_HIT_TICK + timing().L * 3, only(0, holdAttack(0)));
  const hits = ofType(events, 'hit');
  assert.equal(hits.length, 4);
  for (const hit of hits) assert.equal(hit.damage, 12);
  assert.equal(state.fighters[0].armor, 25);
});

for (const classId of ['barbarian', 'knight']) {
  test('K2 2.4 full ' + classId + ' vs Knight fight to KO through the armor', () => {
    const state = duelAt(classId, 'knight');
    // The defender returns to the centre between blows to avoid a ring-out.
    const expected = hitSeries(classId, KNIGHT.armor, CONFIG, KNIGHT.maxHealth);
    const events = runTicks(state, expected.at(-1).tick, () => ({
      0: holdAttack(), 1: { moveX: state.fighters[1].x > 40 ? -1 : 0 },
    }));
    const hits = ofType(events, 'hit');
    assert.deepEqual(hits.map(h => [h.targetId, h.damage, h.targetHealth, h.power, h.streak]),
      expected.map(h => [1, h.damage, h.targetHealth, h.power, h.streak]));
    assert.equal(state.fighters[1].armor, 0);
    assert.equal(state.fighters[1].health, 0);
    assert.equal(state.fighters[0].health, 100);
    assert.deepStrictEqual(state.result, { winnerId: 0, reason: 'ko' });
  });
}

test('2.4 the final blow on the dummy reports the rule value even on overkill', () => {
  const state = trainingAt('barbarian', -80, 0);
  const expected = hitSeries('barbarian');
  const last = expected.at(-1);
  const hits = ofType(runToTick(state, last.tick, only(0, holdAttack())), 'hit');
  assert.equal(hits.length, expected.length);
  assert.equal(hits.at(-2).targetHealth, expected.at(-2).targetHealth);
  assert.equal(hits.at(-1).damage, last.damage);
  assert.equal(hits.at(-1).targetHealth, 0);
  assert.equal(state.dummy.health, 0);
  assert.equal(state.stats.lastHit, last.damage);
  assert.equal(state.stats.totalDamage, last.total);
});

test('2.4 the final blow on a fighter reports the rule value although less health was left; health stops at 0', () => {
  const state = duelAt('barbarian', 'barbarian');
  state.fighters[1].health = 4;
  const events = runTicks(state, 1 + state.fighters[0].windupTicks, only(0, tapOn([1], 0)));
  const hits = ofType(events, 'hit');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].damage, 15);
  assert.equal(hits[0].targetHealth, 0);
  assert.equal(state.fighters[1].health, 0);
});

test('2.4 health is never negative for any pairing when the target is almost out of health', () => {
  for (const [attacker, defender, expected] of [
    ['knight', 'barbarian', 12],
    ['barbarian', 'knight', 15],
    ['knight', 'knight', 12],
    ['barbarian', 'barbarian', 15],
  ]) {
    const state = duelAt(attacker, defender);
    state.fighters[1].armor = 0;
    state.fighters[1].health = 1;
    const events = runTicks(state, 1 + state.fighters[0].windupTicks, only(0, tapOn([1], 0)));
    const hit = ofType(events, 'hit')[0];
    assert.equal(hit.damage, expected, `${attacker} → ${defender}`);
    assert.equal(hit.targetHealth, 0);
    assert.equal(state.fighters[1].health, 0);
  }
});

test('2.4 a hit never heals: with armor above the base damage the target keeps its health (config copy)', () => {
  const config = altConfig((c) => {
    c.training.dummy.armorOptions = [0, 1000];
  });
  const state = trainingAt('barbarian', -80, 0, { armor: 1000, config });
  const events = runTicks(state, 120, only(0, holdAttack(0)), config);
  assert.equal(state.dummy.health, 100);
  const hits = ofType(events, 'hit');
  const series = hitSeries('barbarian', 1000, config).filter(h => h.tick <= state.tick);
  assert.equal(hits.length, series.length);
  assert.equal(state.stats.totalDamage, series.at(-1).total);
  assert.equal(state.dummy.armor, 1000 - series.at(-1).total);
  for (const [i, hit] of hits.entries()) {
    assert.equal(hit.damage, series[i].damage);
    assert.equal(hit.absorbed, hit.damage);
    assert.equal(hit.targetHealth, 100);
  }
  assert.equal(ofType(events, 'dummyBroken').length, 0);
});

test('2.4 a blow whose damage is 0 is still a hit: one hit event with damage 0 and hitCount 1', () => {
  const config = altConfig((c) => {
    c.classes.knight.baseDamage = 0;
    c.training.dummy.armorOptions = [0, 1000];
  });
  const state = trainingAt('knight', -80, 0, { armor: 1000, config });
  const events = runTicks(state, 1 + state.fighters[0].windupTicks, only(0, tapOn([1])), config);
  const hits = ofType(events, 'hit');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].damage, 0);
  assert.deepStrictEqual(state.stats, { lastHit: 0, totalDamage: 0, hitCount: 1 });
});

test('2.4 excess armor protects a wounded fighter until the pool is exhausted (config copy)', () => {
  // Hit four carries 8 through 40 armor. With 48 armor it spends the last point exactly.
  for (const [armor, expected, finalHealth] of [
    [40, [[12, 28, 60], [12, 16, 60], [12, 4, 60], [12, 0, 52], [12, 0, 40]], 40],
    [48, [[12, 36, 60], [12, 24, 60], [12, 12, 60], [12, 0, 60], [12, 0, 48]], 48],
  ]) {
    const config = altConfig((c) => {
      c.classes.barbarian.armor = armor;
    });
    const state = duelAt('knight', 'barbarian', { config });
    state.fighters[1].health = 60;
    const events = runTicks(state, 5 * timing(config).L, { 0: holdAttack(), 1: { moveX: -1 } }, config);
    assert.deepEqual(ofType(events, 'hit').map(h => [h.damage, h.targetArmor, h.targetHealth]), expected);
    assert.equal(state.fighters[1].health, finalHealth);
    assert.equal(state.result, null);
  }
});

test('2.4 the dummy takes damage by the same rule after an armor change mid-fight', () => {
  const state = trainingAt('barbarian', -80, 0);
  const first = runToTick(state, 1 + state.fighters[0].windupTicks, only(0, holdAttack(0)));
  assert.equal(ofType(first, 'hit')[0].damage, 15);
  setDummyArmor(state, 25);
  const second = runTicks(state, state.fighters[0].swingTicks, only(0, holdAttack(0)));
  const expected = hitSeries('barbarian')[1].damage;
  assert.equal(ofType(second, 'hit')[0].damage, expected);
  assert.equal(state.dummy.health, 85 - Math.max(0, expected - 25));
});

test('2.4 / 2.9 the dummy never attacks: a Knight fighting it for 600 ticks keeps 100 health and is never a target', () => {
  const state = trainingAt('knight', -60, 0);
  const events = runTicks(state, 600, only(0, holdAttack(0, { moveX: 1 })));
  assert.equal(state.fighters[0].health, 100);
  assert.equal(state.fighters[0].alive, true);
  for (const hit of ofType(events, 'hit')) {
    assert.equal(hit.targetId, 'dummy');
    assert.equal(hit.attackerId, 0);
  }
  assert.equal(ofType(events, 'defeat').length, 0);
});

// ---- a blow of 0 damage has every other effect of a hit (2.7 lists them without a damage condition) ----

test('2.4 / 2.7 a blow of 0 damage on a fighter is a full hit: one hit per swing, flash, hit reaction, knockback and lastHitAngle (config copy)', () => {
  const config = altConfig((c) => {
    c.classes.knight.baseDamage = 0;
    c.classes.barbarian.armor = 40;
  });
  const state = duelAt('knight', 'barbarian', { ax: -40, ay: -30, bx: 40, by: 30, config });
  const [attacker, target] = state.fighters;
  const aim = Math.atan2(60, 80);
  const events = runTicks(state, 1 + state.fighters[0].windupTicks, only(0, tapOn([1], aim)), config);
  const hits = ofType(events, 'hit');
  assert.deepStrictEqual(hits.map((h) => [h.tick, h.attackerId, h.targetId, h.damage, h.targetHealth]), [[FIRST_HIT_TICK, 0, 1, 0, 100]]);
  assert.deepStrictEqual(attacker.swing.hitIds, [1], 'the swing has used its one hit on this target');
  assert.equal(target.health, 100);
  assert.equal(target.armor, 40);
  assert.equal(hits[0].absorbed, 0);
  assert.equal(target.flashLeft, 7);
  assert.equal(target.hitReactLeft, 15);
  assert.ok(Math.abs(target.lastHitAngle - aim) < 1e-9, `lastHitAngle ${target.lastHitAngle}`);
  assert.ok(target.knockback !== null, 'the blow starts a knockback');
  assert.deepStrictEqual([target.knockback.k, target.knockback.total, target.knockback.distance], [0, timing(config).KNOCK, timing(config).PUSH]);
  assert.ok(Math.abs(target.knockback.dirX - 0.8) < 1e-9 && Math.abs(target.knockback.dirY - 0.6) < 1e-9, 'pushed along attacker → target');

  // The rest of the hit window and of the swing: no second hit from this swing.
  const rest = runToTick(state, timing(config).L, only(0, tapOn([1], aim)), config);
  assert.deepStrictEqual(ofType(rest, 'hit'), [], 'one swing hits a target at most once, also for 0 damage');
  assert.ok(Math.abs(target.x - (40 + timing(config).PUSH * 0.8)) < 1e-9 && Math.abs(target.y - (30 + timing(config).PUSH * 0.6)) < 1e-9, `pushed: (${target.x}, ${target.y})`);
  assert.equal(target.knockback, null);
  assert.equal(target.alive, true);
  assert.equal(state.result, null);
});

test('2.4 / 2.7 a blow of 0 damage on the dummy is a full hit: one hit per swing, flash, lastHitTick and the statistics (config copy)', () => {
  const config = altConfig((c) => {
    c.classes.knight.baseDamage = 0;
    c.training.dummy.armorOptions = [0, 1000];
  });
  const state = trainingAt('knight', -80, 0, { armor: 1000, config });
  const first = runToTick(state, 1 + state.fighters[0].windupTicks, only(0, holdAttack(0)), config);
  assert.deepStrictEqual(ofType(first, 'hit').map((h) => [h.tick, h.damage, h.targetHealth]), [[FIRST_HIT_TICK, 0, 100]]);
  assert.equal(state.dummy.flashLeft, 7);
  assert.equal(state.dummy.lastHitTick, FIRST_HIT_TICK);
  assert.deepStrictEqual(state.fighters[0].swing.hitIds, ['dummy']);

  const later = runToTick(state, timing(config).L * 2, only(0, holdAttack(0)), config);
  assert.deepStrictEqual(ofType(later, 'hit').map((h) => [h.tick, h.damage, h.targetHealth]), [[FIRST_HIT_TICK + timing(config).L, 0, 100]], 'one hit per swing: the next one is the next swing\'s');
  assert.equal(state.dummy.lastHitTick, FIRST_HIT_TICK + timing(config).L);
  assert.equal(state.dummy.health, 100);
  assert.equal(state.dummy.broken, false);
  assert.equal(state.dummy.breakCount, 0);
  assert.equal(state.dummy.armor, 1000);
  assert.deepStrictEqual(ofType([...first, ...later], 'dummyBroken'), []);
  assert.deepStrictEqual(state.stats, { lastHit: 0, totalDamage: 0, hitCount: 2 });
});
