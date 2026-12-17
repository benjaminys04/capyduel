import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { createDuel, createTraining, setDummyArmor, step } from '../../src/core/sim.js';
import { CONFIG as alternate } from '../fixtures/alt-config.js';

import { hitSeries, timing, tk } from './helpers.js';

const attack = { 0: { attack: true } };

function run(state, until, inputs, config = CONFIG) {
  const events = [];
  while (state.tick < until) events.push(...step(state, inputs, config));
  return events;
}

function duel(left, right, countdown = 0) {
  const fighters = [{ classId: left, name: 'Left' }, { classId: right, name: 'Right' }];
  const state = createDuel({ fighters, countdown });
  state.fighters[0].x = -40;
  state.fighters[1].x = 40;
  return state;
}

test('held attack breaks the dummy, then a timed swing hits on the reset tick', () => {
  const state = createTraining({ classId: 'barbarian' });
  const { W, RESET } = timing(CONFIG, 'barbarian');
  const hits = hitSeries('barbarian');
  const last = hits.at(-1);
  state.fighters[0].x = -80;
  const events = run(state, last.tick, attack);
  const times = type => events.filter(e => e.type === type).map(e => e.tick);
  assert.deepEqual(times('swing'), hits.map(h => h.tick - W));
  assert.deepEqual(times('hit'), hits.map(h => h.tick));
  assert.deepEqual(times('dummyBroken'), [last.tick]);
  assert.deepEqual(state.stats, { lastHit: last.damage, totalDamage: last.total, hitCount: hits.length });
  assert.equal(state.dummy.resetLeft, RESET);
  setDummyArmor(state, 25);
  run(state, last.tick + RESET - W - 1);
  assert.deepEqual(run(state, last.tick + RESET - 1, attack).map(e => e.type), ['swing']);
  assert.equal(state.dummy.health, 0);
  assert.deepEqual(step(state, attack).map(e => e.type), ['dummyReset', 'hit']);
  const damage = hitSeries('barbarian', 25, CONFIG, 1000)[hits.length].damage;
  assert.equal(state.dummy.health, 100 - Math.max(0, damage - 25));
  assert.deepEqual(state.stats, { lastHit: damage, totalDamage: last.total + damage, hitCount: hits.length + 1 });
});

test('all class pairs deal the same damage to a fighter and matching dummy', () => {
  for (const [left, right, armor, damage] of [
    ['knight', 'barbarian', 0, 10],
    ['barbarian', 'knight', 25, 15],
    ['knight', 'knight', 25, 10],
    ['barbarian', 'barbarian', 0, 15],
  ]) {
    const training = createTraining({ classId: left, dummyArmor: armor });
    training.fighters[0].x = -80;
    for (const state of [training, duel(left, right)]) {
      const hits = run(state, state.fighters[0].swingTicks, attack).filter(e => e.type === 'hit');
      const absorbed = Math.min(damage, armor);
      assert.deepEqual(hits.map(e => [e.tick, e.damage, e.absorbed, e.targetArmor, e.targetHealth]),
        [[1 + state.fighters[0].windupTicks, damage, absorbed, armor - absorbed, 100 - (damage - absorbed)]]);
    }
  }
});

test('the fight tick is live and both lethal hits precede both defeats', () => {
  const state = duel('knight', 'knight', CONFIG.duel.countdown);
  for (const fighter of state.fighters) {
    fighter.armor = 0;
    fighter.health = 1;
  }
  const impact = tk(CONFIG.duel.countdown) + timing().W;
  const both = { 0: { moveX: 1, attack: 1 }, 1: { moveX: -1, attack: true } };
  assert.deepEqual(run(state, 179, both), []);
  assert.deepEqual(state.fighters.map(f => [f.x, f.attackHeld, f.bufferLeft]), [
    [-40, true, 0], [40, true, 0],
  ]);
  assert.deepEqual(step(state, both).map(e => e.type), ['fight', 'swing', 'swing']);
  const events = run(state, impact, both);
  assert.deepEqual(events.map(e => [e.type, e.attackerId ?? e.id ?? null]), [
    ['hit', 0], ['hit', 1], ['defeat', 0], ['defeat', 1], ['result', null],
  ]);
  assert.deepEqual(state.result, { winnerId: null, reason: 'draw' });
  assert.deepEqual(run(state, 240, both), []);
  for (const fighter of state.fighters) {
    assert.equal(fighter.defeatedAtTick, impact);
    assert.equal(fighter.knockback, null);
    assert.equal(fighter.flashLeft + fighter.hitReactLeft, 0);
  }
});

test('JSON snapshots continue identically through knockback, KO and survivor movement', () => {
  const state = duel('barbarian', 'barbarian');
  // Leave room for knockback during the fight, then walk the survivor to shore.
  while (state.tick < hitSeries('barbarian').at(-1).tick + CONFIG.tickRate * 3) {
    const chase = { 0: { moveX: state.result ? 1 : 0.5, attack: true }, 1: { moveX: -1 } };
    const copy = JSON.parse(JSON.stringify(state));
    assert.deepEqual(copy, state);
    assert.deepEqual(step(copy, chase), step(state, chase));
    assert.deepEqual(copy, state);
  }
  assert.deepEqual(state.result, { winnerId: 0, reason: 'ko' });
  assert.equal(state.fighters[0].swing.count, hitSeries('barbarian').length);
  assert.equal(state.fighters[0].x, CONFIG.arena.grassRadius - CONFIG.fighter.radius);
});

test('a stored windup and length override the player defaults under alternate config', () => {
  const state = createTraining({ classId: 'knight' }, alternate);
  const fighter = state.fighters[0];
  fighter.x = -110;
  assert.equal(fighter.swingTicks, timing(alternate).L);
  fighter.windupTicks += 8;
  fighter.swingTicks += 8;
  assert.throws(() => setDummyArmor(state, 0, alternate), RangeError);
  assert.deepEqual(run(state, 1 + fighter.swingTicks, attack, alternate).map(e => [e.type, e.tick]), [
    ['swing', 1], ['hit', 1 + fighter.windupTicks], ['swing', 1 + fighter.swingTicks],
  ]);
  assert.equal(state.dummy.health, 71);
});

test('extreme finite vectors retain direction and invalid frames keep aim', () => {
  const state = createTraining({ classId: 'barbarian' });
  const fighter = state.fighters[0];
  const max = Number.MAX_VALUE;
  step(state, { 0: { moveX: max, moveY: -max, aim: -Math.PI, attack: '1' } });
  assert.ok(Math.abs(fighter.vx - CONFIG.fighter.moveSpeed / Math.SQRT2) < 1e-6);
  assert.ok(Math.abs(fighter.vx + fighter.vy) < 1e-6);
  for (const frame of [{ moveX: NaN, moveY: Infinity, aim: -Infinity, attack: 2 }, null, undefined]) {
    assert.deepEqual(step(state, { 0: frame }), []);
    assert.equal(fighter.moving, false);
    assert.equal(fighter.aim, Math.PI);
    assert.equal(fighter.swing.count, 0);
  }
});

test('signed zero in armor, aim and knockback round-trips through JSON', () => {
  const state = createTraining({ classId: 'knight', dummyArmor: -0 });
  step(state, { 0: { aim: -2 * Math.PI, attack: true } });
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);

  const match = duel('knight', 'knight');
  step(match, { ...attack, 1: { moveY: -Number.MIN_VALUE } });
  run(match, 1 + timing().W);
  assert.deepEqual(JSON.parse(JSON.stringify(match)), match);
});
