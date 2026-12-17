// Topic: the public API of src/core/sim.js and the shape of a freshly created state (SPEC 1, 6.2).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import * as sim from '../../src/core/sim.js';
import { altConfig, assertDeepClose, assertPlainJson, frame, timing } from './helpers.js';

const { createDuel, createTraining, neutralInput, step } = sim;

// SPEC 6.2 starts swing.angle at 0 even for duel fighter 1, whose spawn aim is π.
function expectedFighter(config, id, classId, name, spawn) {
  const cls = config.classes[classId];
  const t = timing(config, classId);
  return {
    id,
    classId,
    name,
    x: spawn.x,
    y: spawn.y,
    vx: 0,
    vy: 0,
    moving: false,
    aim: spawn.aim,
    health: cls.maxHealth,
    maxHealth: cls.maxHealth,
    baseDamage: cls.baseDamage,
    armor: cls.armor, maxArmor: cls.armor,
    radius: config.fighter.radius,
    moveSpeed: config.fighter.moveSpeed,
    swingMoveFactor: config.kits[classId].swing.moveFactor,
    speedFactor: 1,
    windupTicks: t.W,
    activeTicks: t.A,
    swingTicks: t.L,
    rollTicks: t.ROLL,
    isBot: false,
    alive: true,
    swing: { phase: 'ready', elapsed: 0, angle: 0, hitIds: [], count: 0 },
    attackHeld: false,
    bufferLeft: 0,
    roll: { active: false, elapsed: 0, angle: 0, count: 0 },
    rollHeld: false, rollBufferLeft: 0, rollCooldownLeft: 0,
    inWater: false, streak: 0,
    knockback: null,
    flashLeft: 0,
    hitReactLeft: 0,
    lastHitAngle: 0,
    defeatedAtTick: null,
  };
}

function expectedDummy(config, armor) {
  const d = config.training.dummy;
  return {
    id: 'dummy',
    x: d.x,
    y: d.y,
    radius: d.radius,
    health: d.maxHealth,
    maxHealth: d.maxHealth,
    armor, maxArmor: armor,
    broken: false,
    resetLeft: 0,
    breakCount: 0,
    flashLeft: 0,
    lastHitTick: null,
    lastHitAngle: 0,
    lastResetTick: null,
  };
}

function expectedTraining(config, classId, name, armor) {
  return {
    mode: 'training',
    tick: 0,
    fighters: [expectedFighter(config, 0, classId, name, config.training.playerSpawn)],
    dummy: expectedDummy(config, armor),
    stats: { lastHit: null, totalDamage: 0, hitCount: 0 },
    countdownLeft: 0,
    result: null,
  };
}

function expectedDuel(config, classes, names, countdownTicks) {
  return {
    mode: 'duel',
    tick: 0,
    fighters: [
      expectedFighter(config, 0, classes[0], names[0], config.duel.spawns[0]),
      expectedFighter(config, 1, classes[1], names[1], config.duel.spawns[1]),
    ],
    dummy: null,
    stats: null,
    countdownLeft: countdownTicks,
    result: null,
  };
}

test('6.2 sim.js exports ticks, computeDamage, splitDamage, timeResult, neutralInput, arcHit, createTraining, createDuel, setDummyArmor, step', () => {
  for (const name of [
    'ticks',
    'computeDamage', 'splitDamage', 'timeResult', 'swingTiming', 'predictStep',
    'neutralInput',
    'arcHit',
    'createTraining',
    'createDuel',
    'setDummyArmor',
    'step',
  ]) {
    assert.equal(typeof sim[name], 'function', `sim.js must export the function ${name}`);
  }
});

test('6.2 neutralInput returns { moveX: 0, moveY: 0, aim: null, attack: false, roll: false }', () => {
  assert.deepStrictEqual(neutralInput(), { moveX: 0, moveY: 0, aim: null, attack: false, roll: false });
});

test('6.2 neutralInput returns a fresh object on every call', () => {
  const a = neutralInput();
  a.moveX = 1;
  a.attack = true;
  a.roll = true;
  assert.deepStrictEqual(neutralInput(), { moveX: 0, moveY: 0, aim: null, attack: false, roll: false });
  assert.notEqual(neutralInput(), neutralInput());
});

test('6.2 createTraining (Knight): the initial state matches the documented shape field by field', () => {
  const state = createTraining({ classId: 'knight' });
  assertDeepClose(state, expectedTraining(CONFIG, 'knight', 'You', CONFIG.training.dummy.defaultArmor), 0);
  assertPlainJson(state);
});

test('6.2 createTraining (Barbarian, dummy armor 25, named): the initial state matches the documented shape', () => {
  const state = createTraining({ classId: 'barbarian', dummyArmor: 25, name: 'Bruno' });
  assertDeepClose(state, expectedTraining(CONFIG, 'barbarian', 'Bruno', 25), 0);
  assertPlainJson(state);
});

test('6.2 createTraining: the fighter copies the locked class stats (100/10/25 and 100/15/0)', () => {
  const k = createTraining({ classId: 'knight' }).fighters[0];
  assert.deepStrictEqual(
    { health: k.health, maxHealth: k.maxHealth, baseDamage: k.baseDamage, armor: k.armor, maxArmor: k.maxArmor },
    { health: 100, maxHealth: 100, baseDamage: 10, armor: 25, maxArmor: 25 },
  );
  const b = createTraining({ classId: 'barbarian' }).fighters[0];
  assert.deepStrictEqual(
    { health: b.health, maxHealth: b.maxHealth, baseDamage: b.baseDamage, armor: b.armor, maxArmor: b.maxArmor },
    { health: 100, maxHealth: 100, baseDamage: 15, armor: 0, maxArmor: 0 },
  );
});

test('6.2 createTraining defaults: dummyArmor is training.dummy.defaultArmor and name is "You"', () => {
  const state = createTraining({ classId: 'knight' });
  assert.equal(state.dummy.armor, CONFIG.training.dummy.defaultArmor);
  assert.equal(state.fighters[0].name, 'You');
  assert.equal(state.fighters.length, 1);
});

test('6.2 createTraining: the player spawns at training.playerSpawn and the dummy at training.dummy', () => {
  const state = createTraining({ classId: 'knight' });
  const f = state.fighters[0];
  assert.deepStrictEqual({ x: f.x, y: f.y, aim: f.aim }, { ...CONFIG.training.playerSpawn });
  assert.deepStrictEqual(
    { x: state.dummy.x, y: state.dummy.y, radius: state.dummy.radius },
    { x: CONFIG.training.dummy.x, y: CONFIG.training.dummy.y, radius: CONFIG.training.dummy.radius },
  );
});

test('2.9 the dummy starts with 100 health, not broken, breakCount 0', () => {
  const d = createTraining({ classId: 'knight' }).dummy;
  assert.equal(d.health, 100);
  assert.equal(d.maxHealth, 100);
  assert.equal(d.broken, false);
  assert.equal(d.breakCount, 0);
  assert.equal(d.resetLeft, 0);
});

test('6.2 createDuel (Knight vs Barbarian): the initial state matches the documented shape field by field', () => {
  // The Fighter listing gives swing.angle 0 and lastHitAngle 0 as initial values for both fighters,
  // while aim comes from the spawn (π for fighter 1).
  const state = createDuel({ fighters: [{ classId: 'knight' }, { classId: 'barbarian' }] });
  const expected = expectedDuel(
    CONFIG,
    ['knight', 'barbarian'],
    ['Knight Capybara', 'Barbarian Capybara'],
    timing().COUNTDOWN,
  );
  assertDeepClose(state, expected, 0);
  assertPlainJson(state);
});

test('6.2 createDuel: mirror matches are allowed and both fighters get the same class stats', () => {
  for (const classId of ['knight', 'barbarian']) {
    const state = createDuel({ fighters: [{ classId }, { classId }] });
    const name = CONFIG.classes[classId].name;
    assertDeepClose(state, expectedDuel(CONFIG, [classId, classId], [name, name], timing().COUNTDOWN), 0);
  }
});

test('6.2 createDuel: a missing name defaults to the class name and a given name is kept', () => {
  const state = createDuel({ fighters: [{ classId: 'barbarian', name: 'Ada' }, { classId: 'knight' }] });
  assert.equal(state.fighters[0].name, 'Ada');
  assert.equal(state.fighters[1].name, 'Knight Capybara');
  const other = createDuel({ fighters: [{ classId: 'barbarian' }, { classId: 'knight', name: 'Bo' }] });
  assert.equal(other.fighters[0].name, 'Barbarian Capybara');
  assert.equal(other.fighters[1].name, 'Bo');
});

test('6.2 createDuel: fighters are in spawn order with ids 0 and 1 at duel.spawns', () => {
  const state = createDuel({ fighters: [{ classId: 'knight' }, { classId: 'barbarian' }] });
  state.fighters.forEach((f, i) => {
    assert.equal(f.id, i);
    assert.deepStrictEqual({ x: f.x, y: f.y, aim: f.aim }, { ...CONFIG.duel.spawns[i] });
  });
});

test('6.2 createDuel: countdownLeft is ticks(duel.countdown) = 180 by default', () => {
  const state = createDuel({ fighters: [{ classId: 'knight' }, { classId: 'knight' }] });
  assert.equal(state.countdownLeft, 180);
  assert.equal(state.countdownLeft, timing().COUNTDOWN);
});

test('6.2 createDuel: the countdown option is in seconds (1.5 s gives countdownLeft 90)', () => {
  const state = createDuel({ fighters: [{ classId: 'knight' }, { classId: 'knight' }], countdown: 1.5 });
  assert.equal(state.countdownLeft, Math.round(1.5 * CONFIG.tickRate));
});

test('1 fighter ids are the numbers 0 and 1 and the dummy id is the string "dummy"', () => {
  const duel = createDuel({ fighters: [{ classId: 'knight' }, { classId: 'barbarian' }] });
  assert.ok(duel.fighters[0].id === 0 && duel.fighters[1].id === 1);
  const training = createTraining({ classId: 'knight' });
  assert.ok(training.fighters[0].id === 0);
  assert.ok(training.dummy.id === 'dummy');
});

test('6.2 training has a dummy and stats and no result; a duel has neither dummy nor stats', () => {
  const training = createTraining({ classId: 'knight' });
  assert.equal(training.mode, 'training');
  assert.notEqual(training.dummy, null);
  assert.deepStrictEqual(training.stats, { lastHit: null, totalDamage: 0, hitCount: 0 });
  assert.equal(training.result, null);
  assert.equal(training.countdownLeft, 0);
  const duel = createDuel({ fighters: [{ classId: 'knight' }, { classId: 'barbarian' }] });
  assert.equal(duel.mode, 'duel');
  assert.equal(duel.dummy, null);
  assert.equal(duel.stats, null);
  assert.equal(duel.result, null);
});

test('2.10 step advances exactly one tick, mutates the state and returns an array of events', () => {
  const state = createTraining({ classId: 'knight' });
  for (let i = 1; i <= 5; i += 1) {
    const events = step(state, {});
    assert.ok(Array.isArray(events));
    assert.deepStrictEqual(events, [], 'a quiet tick emits no event');
    assert.equal(state.tick, i);
  }
});

test('6.2 every event carries type and the tick it happened on', () => {
  const state = createTraining({ classId: 'knight' });
  step(state, {});
  step(state, {});
  const events = step(state, { 0: frame({ attack: true }) });
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'swing');
  assert.equal(events[0].tick, 3);
  assert.equal(state.tick, 3);
});

test('6.2 two states are independent: stepping one never changes the other', () => {
  const a = createTraining({ classId: 'knight' });
  const b = createTraining({ classId: 'knight' });
  const before = JSON.stringify(b);
  for (let i = 0; i < 50; i += 1) step(a, { 0: frame({ moveX: 1, moveY: 0.5, aim: 1, attack: true }) });
  assert.equal(JSON.stringify(b), before);
  assert.notEqual(JSON.stringify(a), before);
});

test('6.2 a new state is never linked to an earlier one (fresh nested objects)', () => {
  const a = createTraining({ classId: 'knight' });
  const b = createTraining({ classId: 'knight' });
  assert.notEqual(a.fighters, b.fighters);
  assert.notEqual(a.fighters[0], b.fighters[0]);
  assert.notEqual(a.fighters[0].swing, b.fighters[0].swing);
  assert.notEqual(a.fighters[0].swing.hitIds, b.fighters[0].swing.hitIds);
  assert.notEqual(a.dummy, b.dummy);
  assert.notEqual(a.stats, b.stats);
});

test('6.2 a state built from a config copy reads its spawn, class and fighter numbers from that copy', () => {
  const config = altConfig((c) => {
    c.training.playerSpawn = { x: 50, y: -80, aim: 1 };
    c.training.dummy.x = 60;
    c.training.dummy.y = 40;
    c.training.dummy.radius = 30;
    c.training.dummy.maxHealth = 45;
    c.training.dummy.armorOptions = [0, 3, 7];
    c.training.dummy.defaultArmor = 3;
    c.classes.knight.maxHealth = 80;
    c.classes.knight.baseDamage = 22;
    c.classes.knight.armor = 3;
    c.fighter.radius = 30;
    c.fighter.moveSpeed = 300;
    c.kits.knight.swing.moveFactor = 0.25;
    c.kits.knight.swing.windup = 0.3;
    c.kits.knight.swing.active = 0.2;
    c.kits.knight.swing.cooldown = 1.2;
  });
  const state = createTraining({ classId: 'knight' }, config);
  assertDeepClose(state, expectedTraining(config, 'knight', 'You', 3), 0);
  const f = state.fighters[0];
  assert.equal(f.windupTicks, 18);
  assert.equal(f.swingTicks, 72);
  assert.equal(f.radius, 30);
  assert.equal(f.health, 80);
});

test('6.2 a duel built from a config copy reads duel.spawns and duel.countdown from that copy', () => {
  const config = altConfig((c) => {
    c.duel.spawns = [
      { x: -60, y: 20, aim: 0.5 },
      { x: 90, y: -30, aim: -2 },
    ];
    c.duel.countdown = 1.0;
  });
  const state = createDuel({ fighters: [{ classId: 'barbarian' }, { classId: 'knight' }] }, config);
  assertDeepClose(
    state,
    expectedDuel(config, ['barbarian', 'knight'], ['Barbarian Capybara', 'Knight Capybara'], 60),
    0,
  );
});

// ---- the shape stays the documented one while the game runs --------------------------------------

function assertShape(state, expected, where) {
  const keys = (o) => Object.keys(o).sort();
  assert.deepStrictEqual(keys(state), keys(expected), `${where}: state fields`);
  assert.equal(state.fighters.length, expected.fighters.length, `${where}: number of fighters`);
  state.fighters.forEach((f, i) => {
    assert.deepStrictEqual(keys(f), keys(expected.fighters[i]), `${where}: fields of fighter ${i}`);
    assert.deepStrictEqual(keys(f.swing), keys(expected.fighters[i].swing), `${where}: swing fields of fighter ${i}`);
    if (f.knockback !== null) {
      assert.deepStrictEqual(keys(f.knockback), ['dirX', 'dirY', 'distance', 'k', 'total'], `${where}: knockback fields of fighter ${i}`);
    }
  });
  if (expected.dummy === null) assert.equal(state.dummy, null, `${where}: dummy`);
  else assert.deepStrictEqual(keys(state.dummy), keys(expected.dummy), `${where}: dummy fields`);
  if (expected.stats === null) assert.equal(state.stats, null, `${where}: stats`);
  else assert.deepStrictEqual(keys(state.stats), keys(expected.stats), `${where}: stats fields`);
  if (state.result !== null) assert.deepStrictEqual(keys(state.result), ['reason', 'winnerId'], `${where}: result fields`);
}

test('6.2 a training state keeps exactly the documented fields through swings, hits, a break and a reset', () => {
  const state = createTraining({ classId: 'knight' });
  const expected = expectedTraining(CONFIG, 'knight', 'You', 0);
  let hits = 0;
  let resets = 0;
  for (let tick = 1; tick <= 420; tick += 1) {
    const events = step(state, { 0: frame({ moveX: 1, aim: 0, attack: tick % 90 !== 0 }) });
    hits += events.filter((e) => e.type === 'hit').length;
    resets += events.filter((e) => e.type === 'dummyReset').length;
    assertShape(state, expected, `after tick ${tick}`);
  }
  assert.ok(hits >= 7 && resets >= 1, `the session must contain hits and a reset (${hits} hits, ${resets} resets)`);
  assertPlainJson(state);
});

test('6.2 a duel state keeps exactly the documented fields through the countdown, knockbacks, a defeat and the result', () => {
  const state = createDuel({ fighters: [{ classId: 'knight' }, { classId: 'barbarian' }], countdown: 0.2 });
  const expected = expectedDuel(CONFIG, ['knight', 'barbarian'], ['Knight Capybara', 'Barbarian Capybara'], 12);
  let knockbacks = 0;
  for (let tick = 1; tick <= 900; tick += 1) {
    const [a, b] = state.fighters;
    const toB = Math.atan2(b.y - a.y, b.x - a.x);
    step(state, {
      0: frame({ moveX: Math.cos(toB), moveY: Math.sin(toB), aim: toB, attack: true }),
      1: frame({ aim: toB + Math.PI, attack: tick % 3 === 0 }),
    });
    if (b.knockback !== null) knockbacks += 1;
    assertShape(state, expected, `after tick ${tick}`);
  }
  assert.ok(knockbacks > 20, 'the session must contain knockbacks');
  assert.ok(state.result !== null, 'the session must reach a result');
  assertPlainJson(state);
});
