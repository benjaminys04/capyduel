// Topic 2: the damage rule (SPEC 2.4). The four damage values are asserted as literals.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { computeDamage, setDummyArmor } from '../../src/core/sim.js';
import {
  altConfig,
  chase,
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
    const events = runTicks(state, FIRST_HIT_TICK, only(0, tapOn([1])));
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
    const events = runTicks(state, FIRST_HIT_TICK, only(0, tapOn([1], 0)));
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
    const events = runTicks(state, FIRST_HIT_TICK, only(1, tapOn([1], Math.PI)));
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

test('2.4 armor never depletes: every Barbarian hit on the armor 5 dummy deals 10 and the armor stays 5', () => {
  const state = trainingAt('barbarian', -80, 0, { armor: 5 });
  const events = runToTick(state, 10 + 36 * 8, only(0, holdAttack(0)));
  const hits = ofType(events, 'hit');
  assert.equal(hits.length, 9);
  for (const hit of hits) assert.equal(hit.damage, 10);
  assert.equal(state.dummy.armor, 5);
  assert.equal(state.dummy.health, 10);
});

test('2.4 armor applies only to incoming hits: a Knight (armor 5) still deals its full 10 to armor 0', () => {
  const state = trainingAt('knight', -80, 0, { armor: 0 });
  const events = runToTick(state, 10 + 36 * 3, only(0, holdAttack(0)));
  const hits = ofType(events, 'hit');
  assert.equal(hits.length, 4);
  for (const hit of hits) assert.equal(hit.damage, 10);
  assert.equal(state.fighters[0].armor, 5);
});

test('2.4 a full Barbarian vs Knight fight: ten hits of 10, the armor never depletes, health ends at exactly 0', () => {
  const state = duelAt('barbarian', 'knight');
  const events = [];
  for (let n = 0; n < 3000 && !state.result; n += 1) {
    events.push(...runTicks(state, 1, (tick, s) => ({ 0: chase(s, 0, 1) })));
  }
  const hits = ofType(events, 'hit');
  assert.equal(hits.length, 10, 'ten hits of 10 defeat a 100 health Knight');
  hits.forEach((hit, i) => {
    assert.equal(hit.damage, 10);
    assert.equal(hit.targetId, 1);
    assert.equal(hit.targetHealth, 100 - 10 * (i + 1));
  });
  assert.equal(state.fighters[1].armor, 5);
  assert.equal(state.fighters[1].health, 0);
  assert.equal(state.fighters[0].health, 100);
  assert.deepStrictEqual(state.result, { winnerId: 0, reason: 'ko' });
});

test('2.4 a full Knight vs Knight fight needs twenty hits of 5', () => {
  const state = duelAt('knight', 'knight');
  const events = [];
  for (let n = 0; n < 3000 && !state.result; n += 1) {
    events.push(...runTicks(state, 1, (tick, s) => ({ 0: chase(s, 0, 1) })));
  }
  const hits = ofType(events, 'hit');
  assert.equal(hits.length, 20);
  for (const hit of hits) assert.equal(hit.damage, 5);
  assert.equal(state.fighters[1].health, 0);
  assert.deepStrictEqual(state.result, { winnerId: 0, reason: 'ko' });
});

test('2.4 the final blow on the dummy reports the rule value 15 although only 10 health was left; health stops at 0', () => {
  const state = trainingAt('barbarian', -80, 0);
  const events = runToTick(state, 226, only(0, holdAttack(0)));
  const hits = ofType(events, 'hit');
  assert.equal(hits.length, 7);
  assert.equal(hits[5].targetHealth, 10, 'ten health left before the last blow');
  assert.equal(hits[6].damage, 15, 'the damage of a hit is always the rule value');
  assert.equal(hits[6].targetHealth, 0);
  assert.equal(state.dummy.health, 0, 'health is never negative');
  assert.equal(state.stats.lastHit, 15);
  assert.equal(state.stats.totalDamage, 105, 'the statistics use the rule value');
});

test('2.4 the final blow on a fighter reports the rule value although less health was left; health stops at 0', () => {
  const state = duelAt('barbarian', 'barbarian');
  state.fighters[1].health = 4;
  const events = runTicks(state, FIRST_HIT_TICK, only(0, tapOn([1], 0)));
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
    const events = runTicks(state, FIRST_HIT_TICK, only(0, tapOn([1], 0)));
    const hit = ofType(events, 'hit')[0];
    assert.equal(hit.damage, expected, `${attacker} → ${defender}`);
    assert.equal(hit.targetHealth, 0);
    assert.equal(state.fighters[1].health, 0);
  }
});

test('2.4 a hit never heals: with armor above the base damage the target keeps its health (config copy)', () => {
  const config = altConfig((c) => {
    c.training.dummy.armorOptions = [0, 20];
  });
  const state = trainingAt('barbarian', -80, 0, { armor: 20, config });
  const events = runTicks(state, 120, only(0, holdAttack(0)), config);
  assert.equal(state.dummy.health, 100);
  assert.equal(state.stats.totalDamage, 0);
  for (const hit of ofType(events, 'hit')) {
    assert.equal(hit.damage, 0, 'damage is max(0, 15 − 20) = 0');
    assert.equal(hit.targetHealth, 100);
  }
  assert.equal(ofType(events, 'dummyBroken').length, 0);
});

test('2.4 a blow whose damage is 0 is still a hit: one hit event with damage 0 and hitCount 1', () => {
  // SPEC 2.4 counts a connected swing even when armor absorbs all the damage.
  const config = altConfig((c) => {
    c.training.dummy.armorOptions = [0, 20];
  });
  const state = trainingAt('knight', -80, 0, { armor: 20, config });
  const events = runTicks(state, FIRST_HIT_TICK, only(0, tapOn([1])), config);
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
  const events = runTicks(state, 200, (tick, s) => ({ 0: chase(s, 0, 1) }), config);
  assert.equal(state.fighters[1].health, 60);
  for (const hit of ofType(events, 'hit')) {
    assert.equal(hit.damage, 0);
    assert.equal(hit.targetHealth, 60);
  }
  assert.equal(state.result, null);
});

test('2.4 the dummy takes damage by the same rule after an armor change mid-fight (15 then 10 for a Barbarian)', () => {
  const state = trainingAt('barbarian', -80, 0);
  const first = runToTick(state, 10, only(0, holdAttack(0)));
  assert.equal(ofType(first, 'hit')[0].damage, 15);
  setDummyArmor(state, 5);
  const second = runToTick(state, 46, only(0, holdAttack(0)));
  assert.equal(ofType(second, 'hit')[0].damage, 10);
  assert.equal(state.dummy.health, 75);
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
  const events = runTicks(state, FIRST_HIT_TICK, only(0, tapOn([1], aim)), config);
  const hits = ofType(events, 'hit');
  assert.deepStrictEqual(hits.map((h) => [h.tick, h.attackerId, h.targetId, h.damage, h.targetHealth]), [[FIRST_HIT_TICK, 0, 1, 0, 100]]);
  assert.deepStrictEqual(attacker.swing.hitIds, [1], 'the swing has used its one hit on this target');
  assert.equal(target.health, 100);
  assert.equal(target.flashLeft, 7);
  assert.equal(target.hitReactLeft, 15);
  assert.ok(Math.abs(target.lastHitAngle - aim) < 1e-9, `lastHitAngle ${target.lastHitAngle}`);
  assert.ok(target.knockback !== null, 'the blow starts a knockback');
  assert.deepStrictEqual([target.knockback.k, target.knockback.total, target.knockback.distance], [0, 9, 24]);
  assert.ok(Math.abs(target.knockback.dirX - 0.8) < 1e-9 && Math.abs(target.knockback.dirY - 0.6) < 1e-9, 'pushed along attacker → target');

  // The rest of the hit window (ticks 11 to 15) and of the swing: no second hit from this swing.
  const rest = runToTick(state, 36, only(0, tapOn([1], aim)), config);
  assert.deepStrictEqual(ofType(rest, 'hit'), [], 'one swing hits a target at most once, also for 0 damage');
  assert.ok(Math.abs(target.x - (40 + 24 * 0.8)) < 1e-9 && Math.abs(target.y - (30 + 24 * 0.6)) < 1e-9, `pushed 24 wu: (${target.x}, ${target.y})`);
  assert.equal(target.knockback, null);
  assert.equal(target.alive, true);
  assert.equal(state.result, null);
});

test('2.4 / 2.7 a blow of 0 damage on the dummy is a full hit: one hit per swing, flash, lastHitTick and the statistics (config copy)', () => {
  const config = altConfig((c) => {
    c.training.dummy.armorOptions = [0, 20];
  });
  const state = trainingAt('knight', -80, 0, { armor: 20, config });
  const first = runToTick(state, FIRST_HIT_TICK, only(0, holdAttack(0)), config);
  assert.deepStrictEqual(ofType(first, 'hit').map((h) => [h.tick, h.damage, h.targetHealth]), [[FIRST_HIT_TICK, 0, 100]]);
  assert.equal(state.dummy.flashLeft, 7);
  assert.equal(state.dummy.lastHitTick, FIRST_HIT_TICK);
  assert.deepStrictEqual(state.fighters[0].swing.hitIds, ['dummy']);

  const later = runToTick(state, 72, only(0, holdAttack(0)), config);
  assert.deepStrictEqual(ofType(later, 'hit').map((h) => [h.tick, h.damage, h.targetHealth]), [[46, 0, 100]], 'one hit per swing: the next one is the next swing\'s');
  assert.equal(state.dummy.lastHitTick, 46);
  assert.equal(state.dummy.health, 100);
  assert.equal(state.dummy.broken, false);
  assert.equal(state.dummy.breakCount, 0);
  assert.deepStrictEqual(ofType([...first, ...later], 'dummyBroken'), []);
  assert.deepStrictEqual(state.stats, { lastHit: 0, totalDamage: 0, hitCount: 2 });
});
