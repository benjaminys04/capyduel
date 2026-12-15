// Topic 2: the damage rule (SPEC 2.4). The four damage values are asserted as literals.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { computeDamage, setDummyArmor } from '../../src/core/sim.js';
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

test('2.4 computeDamage: Knight → Barbarian = 10', () => {
  assert.equal(computeDamage(KNIGHT.baseDamage, BARBARIAN.armor), 10);
});

test('2.4 computeDamage: Barbarian → Knight = 10', () => {
  assert.equal(computeDamage(BARBARIAN.baseDamage, KNIGHT.armor), 10);
});

test('2.4 computeDamage: Knight → Knight = 5', () => {
  assert.equal(computeDamage(KNIGHT.baseDamage, KNIGHT.armor), 5);
});

test('2.4 computeDamage: Barbarian → Barbarian = 15', () => {
  assert.equal(computeDamage(BARBARIAN.baseDamage, BARBARIAN.armor), 15);
});

test('2.4 computeDamage with the literal class numbers: (15,5)=10, (10,0)=10, (15,0)=15, (10,5)=5', () => {
  assert.equal(computeDamage(15, 5), 10);
  assert.equal(computeDamage(10, 0), 10);
  assert.equal(computeDamage(15, 0), 15);
  assert.equal(computeDamage(10, 5), 5);
});

test('2.4 computeDamage is max(0, base − armor): never negative', () => {
  assert.equal(computeDamage(5, 5), 0);
  assert.equal(computeDamage(3, 5), 0);
  assert.equal(computeDamage(0, 5), 0);
  assert.equal(computeDamage(0, 0), 0);
  assert.equal(computeDamage(10, 1000), 0);
  for (let base = 0; base <= 30; base += 1) {
    for (let armor = 0; armor <= 30; armor += 1) {
      const d = computeDamage(base, armor);
      assert.equal(d, Math.max(0, base - armor), `computeDamage(${base}, ${armor})`);
      assert.ok(d >= 0);
    }
  }
});

for (const [classId, armor, expected] of [
  ['knight', 0, 10],
  ['knight', 5, 5],
  ['barbarian', 0, 15],
  ['barbarian', 5, 10],
]) {
  test(`2.4 ${LABEL[classId]} hits armor ${armor} dummy for ${expected}`, () => {
    const state = trainingAt(classId, -80, 0, { armor });
    const events = runTicks(state, 1 + state.fighters[0].windupTicks, only(0, tapOn([1])));
    const hits = ofType(events, 'hit');
    assert.equal(hits.length, 1, 'exactly one hit');
    assert.equal(hits[0].attackerId, 0);
    assert.equal(hits[0].targetId, 'dummy');
    assert.equal(hits[0].damage, expected);
    assert.equal(hits[0].targetHealth, 100 - expected);
    assert.equal(state.dummy.health, 100 - expected);
    assert.equal(state.stats.lastHit, expected);
    assert.equal(state.fighters[0].health, 100, 'the attacker loses nothing');
  });
}

for (const [attacker, defender, expected] of [
  ['knight', 'barbarian', 10],
  ['barbarian', 'knight', 10],
  ['knight', 'knight', 5],
  ['barbarian', 'barbarian', 15],
]) {
  test(`2.4 ${LABEL[attacker]} hits ${LABEL[defender]} for ${expected} (createDuel, attacker is fighter 0)`, () => {
    const state = duelAt(attacker, defender);
    const events = runTicks(state, 1 + state.fighters[0].windupTicks, only(0, tapOn([1], 0)));
    const hits = ofType(events, 'hit');
    assert.equal(hits.length, 1, 'exactly one hit');
    assert.equal(hits[0].attackerId, 0);
    assert.equal(hits[0].targetId, 1);
    assert.equal(hits[0].damage, expected);
    assert.equal(hits[0].targetHealth, 100 - expected);
    assert.equal(state.fighters[1].health, 100 - expected);
    assert.equal(state.fighters[0].health, 100);
  });

  test(`2.4 ${LABEL[attacker]} hits ${LABEL[defender]} for ${expected} (createDuel, attacker is fighter 1)`, () => {
    const state = duelAt(defender, attacker);
    const events = runTicks(state, 1 + state.fighters[1].windupTicks, only(1, tapOn([1], Math.PI)));
    const hits = ofType(events, 'hit');
    assert.equal(hits.length, 1, 'exactly one hit');
    assert.equal(hits[0].attackerId, 1);
    assert.equal(hits[0].targetId, 0);
    assert.equal(hits[0].damage, expected);
    assert.equal(hits[0].targetHealth, 100 - expected);
    assert.equal(state.fighters[0].health, 100 - expected);
    assert.equal(state.fighters[1].health, 100);
  });
}

test('2.4 armor never depletes, even on powered hits', () => {
  const state = trainingAt('barbarian', -80, 0, { armor: 5 });
  const expected = hitSeries('barbarian', 5);
  const hits = ofType(runToTick(state, expected.at(-1).tick, only(0, holdAttack())), 'hit');
  assert.deepEqual(hits.map(h => h.damage), expected.map(h => h.damage));
  assert.equal(state.dummy.armor, 5);
  assert.equal(state.dummy.health, 0);
});

test('2.4 armor applies only to incoming hits: a Knight (armor 5) still deals its full 10 to armor 0', () => {
  const state = trainingAt('knight', -80, 0, { armor: 0 });
  const events = runToTick(state, FIRST_HIT_TICK + timing().L * 3, only(0, holdAttack(0)));
  const hits = ofType(events, 'hit');
  assert.equal(hits.length, 4);
  for (const hit of hits) assert.equal(hit.damage, 10);
  assert.equal(state.fighters[0].armor, 5);
});

for (const classId of ['barbarian', 'knight']) {
  test('K2 2.4 full ' + classId + ' vs Knight fight to KO with armor intact', () => {
    const state = duelAt(classId, 'knight');
    // The defender returns to the centre between blows to avoid a ring-out.
    const expected = hitSeries(classId, 5);
    const events = runTicks(state, expected.at(-1).tick, () => ({
      0: holdAttack(), 1: { moveX: state.fighters[1].x > 40 ? -1 : 0 },
    }));
    const hits = ofType(events, 'hit');
    assert.deepEqual(hits.map(h => [h.targetId, h.damage, h.targetHealth, h.power, h.streak]),
      expected.map(h => [1, h.damage, h.targetHealth, h.power, h.streak]));
    assert.equal(state.fighters[1].armor, 5);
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
    ['knight', 'barbarian', 10],
    ['barbarian', 'knight', 10],
    ['knight', 'knight', 5],
    ['barbarian', 'barbarian', 15],
  ]) {
    const state = duelAt(attacker, defender);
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
  assert.equal(state.stats.totalDamage, 0);
  for (const hit of ofType(events, 'hit')) {
    assert.equal(hit.damage, 0, 'damage is max(0, powered damage − armor) = 0');
    assert.equal(hit.targetHealth, 100);
  }
  assert.equal(ofType(events, 'dummyBroken').length, 0);
});

test('2.4 a blow whose damage is 0 is still a hit: one hit event with damage 0 and hitCount 1', () => {
  // SPEC 2.4 counts a connected swing even when armor absorbs all the damage.
  const config = altConfig((c) => {
    c.training.dummy.armorOptions = [0, 1000];
  });
  const state = trainingAt('knight', -80, 0, { armor: 1000, config });
  const events = runTicks(state, 1 + state.fighters[0].windupTicks, only(0, tapOn([1])), config);
  const hits = ofType(events, 'hit');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].damage, 0);
  assert.deepStrictEqual(state.stats, { lastHit: 0, totalDamage: 0, hitCount: 1 });
});

test('2.4 a fighter whose armor exceeds the attacker base damage takes 0 and never gains health (config copy)', () => {
  const config = altConfig((c) => {
    c.classes.barbarian.armor = 40;
  });
  const state = duelAt('knight', 'barbarian', { config });
  state.fighters[1].health = 60;
  const events = runTicks(state, 200, () => ({ 0: holdAttack(), 1: { moveX: -1 } }), config);
  assert.equal(state.fighters[1].health, 60);
  for (const hit of ofType(events, 'hit')) {
    assert.equal(hit.damage, 0);
    assert.equal(hit.targetHealth, 60);
  }
  assert.equal(state.result, null);
});

test('2.4 the dummy takes damage by the same rule after an armor change mid-fight', () => {
  const state = trainingAt('barbarian', -80, 0);
  const first = runToTick(state, 1 + state.fighters[0].windupTicks, only(0, holdAttack(0)));
  assert.equal(ofType(first, 'hit')[0].damage, 15);
  setDummyArmor(state, 5);
  const second = runTicks(state, state.fighters[0].swingTicks, only(0, holdAttack(0)));
  const expected = hitSeries('barbarian', 5)[1].damage;
  assert.equal(ofType(second, 'hit')[0].damage, expected);
  assert.equal(state.dummy.health, 85 - expected);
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
  assert.deepStrictEqual(ofType([...first, ...later], 'dummyBroken'), []);
  assert.deepStrictEqual(state.stats, { lastHit: 0, totalDamage: 0, hitCount: 2 });
});
