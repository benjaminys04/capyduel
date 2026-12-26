// Topic 1: the config object (SPEC 2.3, 3, 6.1) and the tick rule (SPEC 1).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { ticks } from '../../src/core/sim.js';
import { altConfig } from './helpers.js';

// Pin the current config here so tuning only changes one test file.
const SPEC_CONFIG = {
  version: 5,
  tickRate: 60,
  arena: { grassRadius: 210, waterWidth: 134 },
  classes: {
    knight: { id: 'knight', name: 'Knight Capybara', weapon: 'Sword', maxHealth: 100, baseDamage: 10, armor: 25 },
    barbarian: { id: 'barbarian', name: 'Barbarian Capybara', weapon: 'Mace', maxHealth: 100, baseDamage: 15, armor: 0 },
  },
  kits: {
    knight: {
      swing: { windup: 0.12, active: 0.1, cooldown: 0.45, reach: 86, arcDegrees: 90, moveFactor: 0.5 },
      knockback: { distance: 30, time: 0.15 },
      roll: { distance: 120, time: 0.25, cooldown: 3.0 },
      combo: null,
    },
    barbarian: {
      swing: { windup: 0.2, active: 0.1, cooldown: 0.75, reach: 86, arcDegrees: 90, moveFactor: 1 },
      knockback: { distance: 55, time: 0.2 },
      roll: { distance: 120, time: 0.45, cooldown: 2.5 },
      combo: { hits: 3, damageFactor: 3, knockbackFactor: 1.5 },
    },
  },
  fighter: { radius: 26, moveSpeed: 210 },
  swing: { inputBuffer: 0.15 },
  roll: { inputBuffer: 0.35 },
  water: { plungeTime: 0.3 },
  hit: { flashTime: 0.12, reactTime: 0.25 },
  training: {
    playerSpawn: { x: -130, y: 0, aim: 0 },
    dummy: { x: 0, y: 0, radius: 22, maxHealth: 100, armorOptions: [0, 25], defaultArmor: 0, resetDelay: 1.2 },
    dps: { gap: 3.0 },
  },
  duel: {
    spawns: [
      { x: -135, y: 0, aim: 0 },
      { x: 135, y: 0, aim: Math.PI },
    ],
    countdown: 3.0,
    resultDelay: 1.5,
    timeLimit: 120,
  },
  net: {
    host: 'capyduel.com',
    codeLength: 5,
    snapshotRate: 60,
    inputBatch: 1,
    inputQueueTarget: 1,
    pressAhead: true,
    inputQueueMax: 6,
    repeatMax: 12,
    dryTime: 0.33,
    extrapolationMax: 12,
    snapDistance: 80,
    smoothTime: 0.1,
    pingInterval: 1.0,
    timeout: 5.0,
    idleTimeout: 150,
    roomIdleTimeout: 900,
    queueTimeout: 180,
    regionWait: 3, spotWait: 0.6,
    regions: {
      wnam: [37, -122], enam: [39, -77], weur: [50, 9], eeur: [50, 20], 'apac-ne': [36, 140], 'apac-se': [1, 104],
      oc: [-34, 151], sam: [-23, -47], afr: [-26, 28], me: [25, 55],
    },
    regionHubs: ['wnam', 'enam', 'weur', 'eeur', 'apac-ne', 'apac-se', 'oc'],
    arenaCandidates: 4,
    probeTimeout: 0.5, probeNear: 0.004,
    rateLimit: 120,
    rateBurst: 600,
    maxMessageBytes: 512,
    maxNameLength: 16,
  },
};

function everyObject(value, path, visit) {
  if (value === null || typeof value !== 'object') return;
  visit(value, path);
  for (const key of Object.keys(value)) everyObject(value[key], `${path}.${key}`, visit);
}

test('2.3 class table, Knight Capybara: Sword, health 100, base damage 10, armor 25', () => {
  const k = CONFIG.classes.knight;
  assert.equal(k.id, 'knight');
  assert.equal(k.name, 'Knight Capybara');
  assert.equal(k.weapon, 'Sword');
  assert.equal(k.maxHealth, 100);
  assert.equal(k.baseDamage, 10);
  assert.equal(k.armor, 25);
});

test('2.3 class table, Barbarian Capybara: Mace, health 100, base damage 15, armor 0', () => {
  const b = CONFIG.classes.barbarian;
  assert.equal(b.id, 'barbarian');
  assert.equal(b.name, 'Barbarian Capybara');
  assert.equal(b.weapon, 'Mace');
  assert.equal(b.maxHealth, 100);
  assert.equal(b.baseDamage, 15);
  assert.equal(b.armor, 0);
});

test('2.3 there are exactly two classes and they carry no field beyond the locked table', () => {
  assert.deepStrictEqual(Object.keys(CONFIG.classes).sort(), ['barbarian', 'knight']);
  assert.deepStrictEqual(CONFIG.classes.knight, SPEC_CONFIG.classes.knight);
  assert.deepStrictEqual(CONFIG.classes.barbarian, SPEC_CONFIG.classes.barbarian);
});

test('2.3 the class stats are integers of type number (no strings, no fractions)', () => {
  for (const cls of Object.values(CONFIG.classes)) {
    for (const key of ['maxHealth', 'baseDamage', 'armor']) {
      assert.ok(Number.isInteger(cls[key]), `${cls.id}.${key} must be an integer`);
    }
  }
});

test('2.3 shared move speed, body size and input buffer with reach and arc in each kit', () => {
  for (const cls of Object.values(CONFIG.classes)) {
    for (const key of ['radius', 'moveSpeed', 'moveFactor', 'windup', 'active', 'cooldown', 'reach', 'arcDegrees']) {
      assert.ok(!(key in cls), `class ${cls.id} must not override ${key}`);
    }
  }
  for (const key of ['radius', 'moveSpeed']) assert.equal(typeof CONFIG.fighter[key], 'number');
  assert.deepEqual(Object.keys(CONFIG.swing), ['inputBuffer']);
  for (const { swing } of Object.values(CONFIG.kits)) {
    assert.equal(typeof swing.moveFactor, 'number');
    assert.equal(typeof swing.reach, 'number');
    assert.equal(typeof swing.arcDegrees, 'number');
  }
});

test('6.1 CONFIG matches the pinned table exactly', () => {
  assert.deepStrictEqual(CONFIG, SPEC_CONFIG);
});

test('6.1 CONFIG is deep-frozen: every nested object and array is frozen', () => {
  let count = 0;
  everyObject(CONFIG, 'CONFIG', (value, path) => {
    count += 1;
    assert.ok(Object.isFrozen(value), `${path} is not frozen`);
  });
  assert.ok(count >= 15, 'the walk must have visited the nested objects');
});

test('6.1 CONFIG rejects writes: changing, adding or deleting a value throws', () => {
  assert.throws(() => {
    CONFIG.tickRate = 30;
  }, TypeError);
  assert.throws(() => {
    CONFIG.classes.knight.baseDamage = 99;
  }, TypeError);
  assert.throws(() => {
    CONFIG.classes.barbarian.armor = 7;
  }, TypeError);
  assert.throws(() => {
    CONFIG.kits.knight.swing.cooldown = 0.1;
  }, TypeError);
  assert.throws(() => {
    CONFIG.training.dummy.armorOptions.push(9);
  }, TypeError);
  assert.throws(() => {
    CONFIG.duel.spawns[0].x = 0;
  }, TypeError);
  assert.throws(() => {
    CONFIG.classes.wizard = { id: 'wizard' };
  }, TypeError);
  assert.throws(() => {
    delete CONFIG.classes.knight;
  }, TypeError);
  assert.equal(CONFIG.tickRate, 60);
  assert.equal(CONFIG.classes.knight.baseDamage, 10);
  assert.equal(CONFIG.classes.barbarian.armor, 0);
  assert.deepStrictEqual(CONFIG.training.dummy.armorOptions, [0, 25]);
});

test('3 kit tick counts and recovery by class', () => {
  for (const [id, expected] of [['knight', [7, 6, 27, 14, 9, 15, 180]], ['barbarian', [12, 6, 45, 27, 12, 27, 150]]]) {
    const { swing, knockback, roll } = CONFIG.kits[id];
    const w = ticks(swing.windup), a = ticks(swing.active), c = ticks(swing.cooldown);
    assert.deepEqual([w, a, c, c - w - a, ticks(knockback.time), ticks(roll.time), ticks(roll.cooldown)], expected);
  }
});

test('3 input buffers and plunge', () => {
  assert.equal(ticks(CONFIG.swing.inputBuffer), 9);
  assert.equal(ticks(CONFIG.roll.inputBuffer), 21);
  assert.equal(ticks(CONFIG.water.plungeTime), 18);
});

test('3 flash, hit reaction, dummy reset and countdown', () => {
  assert.equal(ticks(CONFIG.hit.flashTime), 7);
  assert.equal(ticks(CONFIG.hit.reactTime), 15);
  assert.equal(ticks(CONFIG.training.dummy.resetDelay), 72);
  assert.equal(ticks(CONFIG.duel.countdown), 180);
});

test('1 ticks(s) = max(1, round(s × tickRate)) for a range of durations', () => {
  const samples = [0.01, 0.02, 0.05, 0.1, 0.12, 0.15, 0.2, 0.25, 0.3, 0.33, 0.5, 0.6, 0.75, 1, 1.2, 1.8, 2, 2.2, 3, 10];
  for (const s of samples) {
    assert.equal(ticks(s), Math.max(1, Math.round(s * 60)), `ticks(${s})`);
  }
  assert.equal(ticks(1), 60);
  assert.equal(ticks(0.12), 7, '7.2 rounds down to 7');
  assert.equal(ticks(0.33), 20, '19.8 rounds up to 20');
});

test('1 ticks never returns less than 1 (a zero or tiny duration is one tick)', () => {
  assert.equal(ticks(0), 1);
  assert.equal(ticks(0.001), 1);
  assert.equal(ticks(0.008), 1);
  assert.equal(ticks(1 / 60), 1);
});

test('1 ticks returns whole numbers', () => {
  for (const s of [0.07, 0.11, 0.123, 0.4567, 0.999, 1.234]) {
    assert.ok(Number.isInteger(ticks(s)), `ticks(${s}) must be a whole number`);
  }
});

test('6.2 ticks(seconds, config) uses the tickRate of the config it is given', () => {
  const fast = altConfig((c) => {
    c.tickRate = 120;
  });
  const slow = altConfig((c) => {
    c.tickRate = 20;
  });
  assert.equal(ticks(0.15, fast), 18);
  assert.equal(ticks(0.6, fast), 72);
  assert.equal(ticks(1, fast), 120);
  assert.equal(ticks(0.6, slow), 12);
  assert.equal(ticks(1, slow), 20);
  assert.equal(ticks(0.01, slow), 1);
  assert.equal(ticks(0.6), 36, 'the default config is CONFIG');
});
