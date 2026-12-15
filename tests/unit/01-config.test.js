// Topic 1: the config object (SPEC 2.3, 3, 6.1) and the tick rule (SPEC 1).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { ticks } from '../../src/core/sim.js';
import { altConfig } from './helpers.js';

// The listing of SPEC section 3, transcribed from the spec text.
const SPEC_CONFIG = {
  version: 2,
  tickRate: 60,
  arena: { grassRadius: 270, fenceWidth: 14, waterWidth: 60 },
  classes: {
    knight: { id: 'knight', name: 'Knight Capybara', weapon: 'Sword', maxHealth: 100, baseDamage: 10, armor: 5 },
    barbarian: { id: 'barbarian', name: 'Barbarian Capybara', weapon: 'Mace', maxHealth: 100, baseDamage: 15, armor: 0 },
  },
  fighter: { radius: 26, moveSpeed: 210, swingMoveFactor: 0.5 },
  swing: { windup: 0.15, active: 0.1, cooldown: 0.6, reach: 86, arcDegrees: 90, inputBuffer: 0.15 },
  hit: { knockbackDistance: 24, knockbackTime: 0.15, flashTime: 0.12, reactTime: 0.25 },
  training: {
    playerSpawn: { x: -130, y: 0, aim: 0 },
    dummy: { x: 0, y: 0, radius: 22, maxHealth: 100, armorOptions: [0, 5], defaultArmor: 0, resetDelay: 1.2 },
  },
  duel: {
    spawns: [
      { x: -150, y: 0, aim: 0 },
      { x: 150, y: 0, aim: Math.PI },
    ],
    countdown: 3.0,
    resultDelay: 1.5,
    timeLimit: 120,
  },
  bot: {
    moveSpeedFactor: 0.45,
    swingInterval: 2.0,
    swingIntervalJitter: 0.2,
    windup: 0.6,
    engageDistance: 70,
    swingDistance: 100,
  },
  net: {
    host: 'capyduel.com',
    codeLength: 5,
    snapshotRate: 30,
    inputQueueTarget: 2,
    inputQueueMax: 6,
    repeatMax: 12,
    extrapolationMax: 12,
    snapDistance: 80,
    smoothTime: 0.1,
    pingInterval: 1.0,
    timeout: 5.0,
    idleTimeout: 150,
    roomIdleTimeout: 900,
    queueTimeout: 180,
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

test('2.3 class table, Knight Capybara: Sword, health 100, base damage 10, armor 5', () => {
  const k = CONFIG.classes.knight;
  assert.equal(k.id, 'knight');
  assert.equal(k.name, 'Knight Capybara');
  assert.equal(k.weapon, 'Sword');
  assert.equal(k.maxHealth, 100);
  assert.equal(k.baseDamage, 10);
  assert.equal(k.armor, 5);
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

test('2.3 move speed, body size, reach, arc and swing timing are single values shared by both classes', () => {
  for (const cls of Object.values(CONFIG.classes)) {
    for (const key of ['radius', 'moveSpeed', 'swingMoveFactor', 'windup', 'active', 'cooldown', 'reach', 'arcDegrees']) {
      assert.ok(!(key in cls), `class ${cls.id} must not override ${key}`);
    }
  }
  for (const key of ['radius', 'moveSpeed', 'swingMoveFactor']) assert.equal(typeof CONFIG.fighter[key], 'number');
  for (const key of ['windup', 'active', 'cooldown', 'reach', 'arcDegrees', 'inputBuffer']) {
    assert.equal(typeof CONFIG.swing[key], 'number');
  }
});

test('6.1 CONFIG equals the listing of SPEC section 3 exactly', () => {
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
    CONFIG.swing.cooldown = 0.1;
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
  assert.deepStrictEqual(CONFIG.training.dummy.armorOptions, [0, 5]);
});

test('3 derived tick counts: windup 9, active 6, cooldown 36, input buffer 9', () => {
  assert.equal(ticks(CONFIG.swing.windup), 9);
  assert.equal(ticks(CONFIG.swing.active), 6);
  assert.equal(ticks(CONFIG.swing.cooldown), 36);
  assert.equal(ticks(CONFIG.swing.inputBuffer), 9);
});

test('3 derived tick counts: knockback 9, flash 7, hit reaction 15, dummy reset 72', () => {
  assert.equal(ticks(CONFIG.hit.knockbackTime), 9);
  assert.equal(ticks(CONFIG.hit.flashTime), 7);
  assert.equal(ticks(CONFIG.hit.reactTime), 15);
  assert.equal(ticks(CONFIG.training.dummy.resetDelay), 72);
});

test('3 derived tick counts: recover 21, bot windup 36, countdown 180', () => {
  const recover = ticks(CONFIG.swing.cooldown) - ticks(CONFIG.swing.windup) - ticks(CONFIG.swing.active);
  assert.equal(recover, 21);
  assert.equal(ticks(CONFIG.bot.windup), 36);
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
