// Topic 34: damage per second in the Training Arena (SPEC 8.1 "Damage per second", 10.11).
// The reading is the damage of the current string of hits on the dummy divided by the time the string took.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { ticks } from '../../src/core/sim.js';
import { createDpsMeter, formatDps } from '../../src/client/dps.js';
import { startTraining } from '../../src/client/training.js';
import { altConfig, assertClose } from './helpers.js';

const hit = (damage, targetId = 'dummy') => [{ type: 'hit', targetId, damage }];
const idle = (meter, n, broken = false) => { for (let i = 0; i < n; i++) meter.advance([], broken); };
const RATE = CONFIG.tickRate;
const GAP = ticks(CONFIG.training.dps.gap);

// A Training game whose player stands in reach of the dummy and holds the attack button.
function holding(classId) {
  const input = { frame: () => ({ aim: 0, attack: true }) };
  const game = startTraining(classId, input, { record() {} });
  const { dummy, fighters: [player] } = game.state;
  player.x = dummy.x - player.radius - dummy.radius;
  return game;
}

// Advances until `count` more hits have landed; returns what the panel showed after each.
function readings(game, count) {
  const { stats } = game.state;
  const out = [];
  for (let i = 0; out.length < count && i < 100000; i++) {
    const before = stats.hitCount;
    game.advance();
    if (stats.hitCount > before) out.push({ shown: game.view().dps, total: stats.totalDamage, hits: stats.hitCount });
  }
  assert.equal(out.length, count);
  return out;
}

test('8.1 the reading is empty before the first hit and is shown as 0', () => {
  const meter = createDpsMeter('knight');
  assert.equal(meter.value(), null);
  idle(meter, 500);
  assert.equal(meter.value(), null);
  assert.equal(formatDps(null), '0');
  assert.equal(startTraining('knight', { frame: () => ({}) }, { record() {} }).view().dps, '0');
});

test('8.1 the number is shown with one decimal', () => {
  assert.equal(formatDps(26.6667), '26.7');
  assert.equal(formatDps(33.3333), '33.3');
  assert.equal(formatDps(20), '20.0');
  assert.equal(formatDps(0.04), '0.0');
});

test('8.1 the first hit of a string is charged one swing of the class', () => {
  for (const classId of ['knight', 'barbarian']) {
    const meter = createDpsMeter(classId);
    const swing = ticks(CONFIG.kits[classId].swing.cooldown);
    meter.advance(hit(CONFIG.classes[classId].baseDamage), false);
    assertClose(meter.value(), CONFIG.classes[classId].baseDamage * RATE / swing);
  }
});

test('8.1 a hit adds the time since the hit before it', () => {
  const meter = createDpsMeter('knight');
  const swing = ticks(CONFIG.kits.knight.swing.cooldown);
  meter.advance(hit(12), false);
  idle(meter, 99);
  meter.advance(hit(12), false);
  assertClose(meter.value(), 24 * RATE / (swing + 100));
  idle(meter, 39);
  meter.advance(hit(30), false);
  assertClose(meter.value(), 54 * RATE / (swing + 140));
});

test('8.1 the reading does not move between hits', () => {
  const meter = createDpsMeter('knight');
  meter.advance(hit(12), false);
  const first = meter.value();
  idle(meter, GAP * 4);
  assert.equal(meter.value(), first);
});

test('8.1 a hit on anything but the dummy, and any other event, is not counted', () => {
  const meter = createDpsMeter('knight');
  meter.advance(hit(12, 1), false);
  meter.advance([{ type: 'swing', id: 0 }, { type: 'dummyReset' }], false);
  assert.equal(meter.value(), null);
});

test('8.1 a pause of exactly the gap keeps the string; one tick more starts a new one', () => {
  const swing = ticks(CONFIG.kits.knight.swing.cooldown);
  const kept = createDpsMeter('knight');
  kept.advance(hit(12), false);
  idle(kept, GAP - 1);
  kept.advance(hit(12), false); // the dummy has stood GAP ticks since the hit
  assertClose(kept.value(), 24 * RATE / (swing + GAP));

  const fresh = createDpsMeter('knight');
  fresh.advance(hit(12), false);
  fresh.advance(hit(12), false);
  idle(fresh, GAP);
  fresh.advance(hit(30), false); // GAP + 1 ticks: a new string, and only its own damage
  assertClose(fresh.value(), 30 * RATE / swing);
});

test('8.1 the time the dummy lies broken is not counted, and the next hit is charged one swing', () => {
  const meter = createDpsMeter('knight');
  const swing = ticks(CONFIG.kits.knight.swing.cooldown);
  meter.advance(hit(12), false);
  idle(meter, 10 * GAP, true); // broken for far longer than the gap
  idle(meter, 50); // then it stands for a while before the next hit
  meter.advance(hit(12), false);
  assertClose(meter.value(), 24 * RATE / (2 * swing), 1e-9, 'the string went on and the wait was not charged');
  idle(meter, 9);
  meter.advance(hit(12), false);
  assertClose(meter.value(), 36 * RATE / (2 * swing + 10), 1e-9, 'after that, time counts again');
});

test('8.1 a dummy that stands unhit for longer than the gap after a break ends the string', () => {
  const meter = createDpsMeter('knight');
  const swing = ticks(CONFIG.kits.knight.swing.cooldown);
  meter.advance(hit(12), false);
  idle(meter, 20, true);
  idle(meter, GAP);
  meter.advance(hit(40), false);
  assertClose(meter.value(), 40 * RATE / swing);
});

test('8.1 the gap and the swing time follow the config', () => {
  const config = altConfig((c) => {
    c.training.dps.gap = 1;
    c.kits.knight.swing.cooldown = 0.5;
  });
  const meter = createDpsMeter('knight', config);
  meter.advance(hit(12), false);
  assertClose(meter.value(), 12 / 0.5);
  idle(meter, ticks(1, config));
  meter.advance(hit(12), false);
  assertClose(meter.value(), 12 / 0.5, 1e-9, 'a new string after one second');
});

for (const classId of ['knight', 'barbarian']) {
  test(`8.1 a ${classId} who holds the attack button reads damage ÷ (hits × one swing), across dummy breaks`, () => {
    const game = holding(classId);
    // One swing as the simulation plays it: a whole number of ticks (the Barbarian's 0.68 s is 41 ticks).
    const swing = ticks(CONFIG.kits[classId].swing.cooldown) / CONFIG.tickRate;
    const breaksBefore = game.state.dummy.breakCount;
    const seen = readings(game, 24);
    for (const { shown, total, hits } of seen) assert.equal(shown, (total / (hits * swing)).toFixed(1), `after hit ${hits}`);
    assert.ok(game.state.dummy.breakCount - breaksBefore >= 2, 'the run must cross at least two breaks');
  });
}

test('8.1 the two classes read their kit numbers: Knight 26.7 on every hit; Barbarian 22.0, 22.0, 36.6', () => {
  assert.deepEqual(readings(holding('knight'), 5).map((r) => r.shown), ['26.7', '26.7', '26.7', '26.7', '26.7']);
  assert.deepEqual(readings(holding('barbarian'), 3).map((r) => r.shown), ['22.0', '22.0', '36.6']);
});

test('8.1 a new Training game starts with an empty reading', () => {
  const game = holding('knight');
  readings(game, 3);
  assert.equal(holding('knight').view().dps, '0');
});

test('8.1 the simulation statistics keep their three fields (the reading lives in the client)', () => {
  const game = holding('knight');
  readings(game, 2);
  assert.deepEqual(Object.keys(game.state.stats), ['lastHit', 'totalDamage', 'hitCount']);
});
