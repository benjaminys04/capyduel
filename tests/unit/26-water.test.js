import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { step } from '../../src/core/sim.js';
import { assertClose, duelAt, only, radial, runTicks, tapOn, timing, tk } from './helpers.js';

const shore = CONFIG.arena.grassRadius;
const middle = shore + CONFIG.arena.waterWidth / 2;
const hold = shore - CONFIG.fighter.radius;
const plunge = tk(CONFIG.water.plungeTime);
const B = timing(CONFIG, 'barbarian');
const K = timing();

function push(distance, dirX = 1) {
  return { dirX, dirY: 0, distance, k: 0, total: 1 };
}

test('K5 first tick beyond the shore splashes, defeats, then declares ringout and finishes the radial plunge', () => {
  // The blow is horizontal, off the centre line. The plunge must change direction.
  const y = CONFIG.fighter.radius;
  const x = Math.sqrt(hold * hold - y * y);
  const state = duelAt('barbarian', 'knight', { ax: x - CONFIG.kits.barbarian.swing.reach, ay: y, bx: x, by: y });
  const target = state.fighters[1];
  const initial = runTicks(state, B.W + 1, only(0, tapOn([1])));
  assert.equal(initial.at(-1).type, 'hit');
  const health = target.health;
  let expectedX = x;
  for (let k = 0; k < B.KNOCK; k++) {
    expectedX += B.PUSH * 2 * (B.KNOCK - k) / (B.KNOCK * (B.KNOCK + 1));
    const events = step(state, [null, { attack: true, aim: 0, roll: true }]);
    assertClose(target.x, expectedX);
    assertClose(target.y, y);
    const tick = state.tick;
    if (Math.hypot(expectedX, y) <= shore) {
      assert.equal(target.alive, true);
      assert.equal(state.result, null);
      assert.deepEqual(events.map(e => e.type), k === 0 ? ['swing'] : []);
      continue;
    }
    assert.deepEqual(events.slice(-3), [
      { type: 'splash', tick, id: 1, x: target.x, y: target.y },
      { type: 'defeat', tick, id: 1 },
      { type: 'result', tick, winnerId: 0, reason: 'ringout' },
    ]);
    assert.equal(target.defeatedAtTick, tick);
    break;
  }
  assert.deepEqual(state.result, { winnerId: 0, reason: 'ringout' });
  assert.equal(target.health, health);
  assert.equal(target.alive, false);
  assert.equal(target.inWater, true);
  assert.equal(target.swing.phase, 'ready');
  assert.equal(target.roll.active, false);
  assert.deepEqual([target.bufferLeft, target.rollBufferLeft, target.vx, target.vy], [0, 0, 0, 0]);
  assert.deepEqual([target.attackHeld, target.rollHeld, target.moving], [false, false, false]);
  const r = radial(target);
  const dx = target.x / r, dy = target.y / r;
  assert.equal(target.knockback.k, 0);
  assert.equal(target.knockback.total, plunge);
  assertClose(target.knockback.distance, middle - r);
  const inputs = [{ attack: true, moveX: 1 }, { attack: true, moveY: -1, roll: true }];
  let expected = r;
  for (let k = 0; k < plunge; k++) {
    assert.equal(target.knockback.k, k);
    const { x, y } = target;
    assert.deepEqual(step(state, inputs), []);
    assertClose(target.vx, (target.x - x) * CONFIG.tickRate);
    assertClose(target.vy, (target.y - y) * CONFIG.tickRate);
    expected += (middle - r) * 2 * (plunge - k) / (plunge * (plunge + 1));
    assertClose(target.x, expected * dx);
    assertClose(target.y, expected * dy);
    assert.equal(target.health, health);
    assert.deepEqual(state, JSON.parse(JSON.stringify(state)));
  }
  assert.equal(target.knockback, null);
  assertClose(radial(target), middle);
  const stopped = { x: target.x, y: target.y };
  assert.deepEqual(runTicks(state, B.L * 2, inputs), []);
  assert.deepEqual({ x: target.x, y: target.y }, stopped);
  assert.deepEqual([target.vx, target.vy], [0, 0]);
  assert.equal(target.health, health);
});

test('K5 last knockback displacement is exempt, shore equality is safe, even after crossing the island', () => {
  const state = duelAt('knight', 'knight', { ax: 0, ay: hold, bx: -hold });
  const f = state.fighters[1];
  f.knockback = push(shore + hold);
  step(state, []);
  assert.equal(f.x, shore);
  assert.equal(f.knockback, null);
  assert.equal(f.alive, true);
  step(state, [null, { moveX: 1 }]);
  assert.equal(f.x, shore);
  assert.equal(state.result, null);
  f.knockback = push(CONFIG.fighter.moveSpeed / CONFIG.tickRate);
  step(state, []);
  assert.equal(f.inWater, true);
});

test('K5 simultaneous falls emit splash then defeat by seat before a draw', () => {
  const state = duelAt('knight', 'barbarian', { ax: -hold, bx: hold });
  for (const f of state.fighters) f.knockback = push(shore - hold + 1, f.id ? 1 : -1);
  const events = step(state, []);
  assert.deepEqual(events.map(e => [e.type, e.id]), [
    ['splash', 0], ['defeat', 0], ['splash', 1], ['defeat', 1], ['result', undefined],
  ]);
  assert.ok(state.fighters.every(f => f.inWater && !f.alive && f.health === f.maxHealth));
  assert.deepEqual(state.result, { winnerId: null, reason: 'draw' });
});

for (const fallingAttacks of [true, false]) {
  test(fallingAttacks ? 'K5 fighter falling on the tick it knocks out its opponent draws' :
    'K5 lethal hit while crossing the shore still counts as a ring-out', () => {
    const state = duelAt('knight', 'knight', { ax: hold - 2 * CONFIG.fighter.radius, bx: hold });
    const attacker = fallingAttacks ? 1 : 0;
    state.fighters[1 - attacker].armor = 0;
    state.fighters[1 - attacker].health = 1;
    runTicks(state, K.W, only(attacker, tapOn([1], fallingAttacks ? Math.PI : 0)));
    state.fighters[1].knockback = push(shore - hold + 1);
    const events = step(state, []);
    assert.deepEqual(events.map(e => e.type), fallingAttacks ?
      ['hit', 'defeat', 'splash', 'defeat', 'result'] : ['hit', 'splash', 'defeat', 'result']);
    assert.equal(events[0].targetHealth, 0);
    assert.equal(state.fighters[1].inWater, true);
    assert.deepEqual(state.result, fallingAttacks ?
      { winnerId: null, reason: 'draw' } : { winnerId: 0, reason: 'ringout' });
  });
}

test('K5 post-result shore hold keeps a knocked-back winner on land', () => {
  const state = duelAt('barbarian', 'barbarian', { ax: hold - CONFIG.kits.barbarian.swing.reach, bx: hold });
  state.fighters[0].health = 1;
  runTicks(state, 1 + B.W, [{ attack: true, aim: 0 }, { attack: true, aim: Math.PI }]);
  const winner = state.fighters[1];
  assert.ok(winner.knockback);
  for (let i = 0; i <= B.KNOCK; i++) {
    assert.deepEqual(step(state, [null, { moveX: 1 }]), []);
    assert.equal(winner.inWater, false);
    assert.equal(winner.alive, true);
    assertClose(winner.x, hold);
    assert.deepEqual(state.result, { winnerId: 1, reason: 'ko' });
  }
  assert.equal(winner.knockback, null);
});
