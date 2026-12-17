import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { startTraining } from '../../src/client/training.js';
import {
  TOUCH, stickVector, dragRing, clampRing, wantsRotate, createTouchTracker,
} from '../../src/client/touch.js';

function makeTracker(now = () => 0) {
  return createTouchTracker({ width: 800, height: 400, now });
}

test('a tapped swing uses dummy armor once and reselecting the setting does not swing', () => {
  const tracker = makeTracker();
  const game = startTraining('knight', tracker, { record() {} });
  const { dummy, fighters: [player], stats } = game.state;
  player.x = dummy.x - player.radius - dummy.radius;
  const [low, high] = CONFIG.training.dummy.armorOptions;
  const { armor, baseDamage } = CONFIG.classes.knight;
  game.toggleArmor();
  tracker.start(1, 500, 100);
  tracker.end(1);
  for (let i = 0; i < player.swingTicks; i++) game.advance();
  const view = game.view();
  assert.deepEqual([view.dummyArmor, view.dummyMaxArmor], [high - baseDamage, high]);
  assert.deepEqual([view.playerArmor, view.playerMaxArmor], [armor, armor]);
  game.toggleArmor();
  assert.equal(game.view().dummyArmor, low);
  game.setArmor(high);
  game.setArmor(high);
  game.advance();
  assert.equal(game.view().dummyArmor, high);
  assert.equal(dummy.health, dummy.maxHealth);
  assert.equal(player.swing.count, 1);
  assert.deepEqual(stats, { lastHit: baseDamage, totalDamage: baseDamage, hitCount: 1 });
});

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) <= 1e-12, `${actual} != ${expected}`);
}

test('U-T1 stickVector respects the dead zone, normalises every heading and has exact axes', () => {
  for (const [dx, dy] of [[0, 0], [-9, 0], [6, -7], [0, 9.99], [5.99, 8]]) {
    assert.deepEqual(stickVector(dx, dy), { moveX: 0, moveY: 0 });
  }
  assert.deepEqual(stickVector(10, 0), { moveX: 1, moveY: 0 });
  assert.deepEqual(stickVector(6, 8), { moveX: 0.6, moveY: 0.8 });
  assert.deepEqual(stickVector(-20, -0), { moveX: -1, moveY: 0 });
  assert.deepEqual(stickVector(0, 20), { moveX: 0, moveY: 1 });
  assert.deepEqual(stickVector(-0, -20), { moveX: 0, moveY: -1 });
  assert.deepEqual(stickVector(20, 0, 21), { moveX: 0, moveY: 0 });
  for (let degree = 0; degree < 360; degree++) {
    const angle = degree * Math.PI / 180;
    const x = Math.cos(angle), y = Math.sin(angle);
    const { moveX, moveY } = stickVector(x * 32, y * 32);
    close(Math.hypot(moveX, moveY), 1);
    close(moveX, x);
    close(moveY, y);
  }
});

test('U-T2 ring follows only excess travel and stays clear of each edge', () => {
  const ring = Object.freeze({ x: 100, y: 100 });
  assert.deepEqual(dragRing(ring, ring), ring);
  assert.deepEqual(dragRing(ring, { x: 120, y: 130 }), ring);
  assert.deepEqual(dragRing(ring, { x: 56, y: 100 }), ring);
  const out = dragRing(ring, { x: 200, y: 100 });
  assert.deepEqual(out, { x: 156, y: 100 });
  const back = dragRing(out, { x: 140, y: 100 });
  assert.deepEqual(back, { x: 156, y: 100 });
  assert.deepEqual(dragRing(back, ring), { x: 144, y: 100 });
  const followed = dragRing(ring, { x: 160, y: 20 });
  close(followed.x, 100 + 56 * 0.6);
  close(followed.y, 100 - 56 * 0.8);
  assert.deepEqual(dragRing(ring, { x: 160, y: 20 }, 50), { x: 130, y: 60 });
  assert.deepEqual(clampRing(ring, 800, 400), ring);
  for (const n of [-200, 0, 1, 77, 78]) {
    assert.deepEqual(clampRing({ x: n, y: 400 - n }, 800, 400), { x: 78, y: 322 });
    assert.deepEqual(clampRing({ x: 800 - n, y: n }, 800, 400), { x: 722, y: 78 });
  }
  assert.deepEqual(clampRing(ring, 155, 400), { x: 77.5, y: 100 });
  assert.deepEqual(clampRing(ring, 800, 120), { x: 100, y: 60 });
  assert.deepEqual(clampRing({ x: 1, y: 399 }, 800, 400, 100), { x: 100, y: 300 });
});

test('U-T3 rotate prompt is for narrow upright touch screens only', () => {
  assert.equal(wantsRotate('touch', 320, 568), true);
  assert.equal(wantsRotate('keys', 599, 600), false);
  assert.equal(wantsRotate('touch', 599, 600), true);
  assert.equal(wantsRotate('touch', 600, 800), false);
  assert.equal(wantsRotate('touch', 402, 402), false);
  assert.equal(wantsRotate('touch', 402, 320), false);
  assert.equal(wantsRotate('keys', 402, 874), false);
});

test('U-T4 halves are decided at start, with one stick and no promotion of ignored touches', () => {
  const crossing = makeTracker();
  assert.equal(crossing.start(0, 399, 200), 'stick');
  crossing.move(0, 450, 200);
  assert.equal(crossing.stick.active, true);
  assert.deepEqual(crossing.frame(0, 0, 0), { moveX: 1, moveY: 0, aim: 0, attack: false, roll: false });
  crossing.end(0);
  assert.equal(crossing.start(1, 399, 200), 'stick');

  const t = makeTracker();
  assert.equal(t.start(0, 399.99, 200), 'stick');
  assert.equal(t.start(1, 400, 200), 'swing');
  assert.equal(t.start(2, 799, 200), 'swing');
  assert.equal(t.start(3, 100, 100), null);
  assert.equal(t.start(4, 100, 100, 'roll'), 'roll');
  assert.equal(t.start(5, 700, 100, 'roll'), 'roll');
  t.end(4);
  assert.ok(t.roll.held);
  t.end(5);
  assert.ok(!t.roll.held);
  t.resize(1200, 400);
  t.move(1, 200, 200);
  t.move(0, 700, 200);
  assert.equal(t.stick.moveX, 1);
  t.end(2);
  assert.equal(t.swing.held, true);
  t.end(0);
  t.move(3, 120, 100);
  assert.equal(t.stick.active, false);
  t.end(3);
  assert.equal(t.start(3, 500, 100), 'stick');
});

test('U-T5 stick starts still, follows the thumb and stops on lift, ignoring unrelated ids', () => {
  const t = makeTracker();
  const rest = { active: false, x: null, y: null, knobX: null, knobY: null, moveX: 0, moveY: 0 };
  assert.deepEqual(t.stick, rest);
  for (const y of [0, 100]) {
    t.start(0, 0, y);
    const drawnY = y === 0 ? 78 : 100;
    assert.deepEqual(t.stick, { active: true, x: 78, y: drawnY, knobX: 78, knobY: drawnY, moveX: 0, moveY: 0 });
    assert.deepEqual(t.frame(0, 0, 0), { moveX: 0, moveY: 0, aim: 0, attack: false, roll: false });
    t.move(0, 10, y);
    assert.deepEqual(t.stick, { active: true, x: 78, y: drawnY, knobX: 88, knobY: drawnY, moveX: 1, moveY: 0 });
    t.end(0);
  }
  t.start(1, 100, 100);
  t.move(1, 104, 105);
  assert.deepEqual(t.stick, { active: true, x: 100, y: 100, knobX: 104, knobY: 105, moveX: 0, moveY: 0 });
  assert.deepEqual(t.frame(0, 0, 1), { moveX: 0, moveY: 0, aim: 1, attack: false, roll: false });
  t.move(1, 106, 108);
  assert.deepEqual(t.frame(0, 0, 1), { moveX: 0.6, moveY: 0.8, aim: 1, attack: false, roll: false });
  t.move(1, 115, 120);
  const before = t.stick;
  t.move(9, 250, 200);
  assert.deepEqual(t.stick, before);
  t.end(9);
  assert.deepEqual(t.stick, before);
  assert.deepEqual(t.frame(0, 0, 1, null), { moveX: 0.6, moveY: 0.8, aim: 1, attack: false, roll: false });
  t.move(1, 300, 100);
  assert.deepEqual(t.stick, { active: true, x: 256, y: 100, knobX: 300, knobY: 100, moveX: 1, moveY: 0 });
  t.move(1, 0, 100);
  assert.equal(t.stick.x, 78);
  assert.equal(t.stick.knobX, 78 - TOUCH.travel);
  t.end(1);
  assert.deepEqual(t.stick, rest);
  assert.deepEqual(t.frame(0, 0, 1), { moveX: 0, moveY: 0, aim: 1, attack: false, roll: false });

  t.resize(874, 402);
  t.start(2, 150, 318);
  t.move(2, 190, 318);
  assert.equal(t.stick.y, 318);
  t.resize(640, 304);
  assert.deepEqual(t.stick, { active: true, x: 150, y: 226, knobX: 190, knobY: 226, moveX: 1, moveY: 0 });
  assert.deepEqual(t.frame(0, 0, 1), { moveX: 1, moveY: 0, aim: 1, attack: false, roll: false });
});

test('U-T6 swing latches a quick tap once and stays held through the last finger', () => {
  const t = makeTracker();
  const attack = () => t.frame(0, 0, 0, null).attack;
  assert.equal(attack(), false);
  t.start(1, 500, 100);
  t.end(1);
  assert.equal(t.swing.held, false);
  assert.equal(attack(), true);
  assert.equal(attack(), false);
  t.start(2, 500, 100);
  assert.equal(attack(), true);
  assert.equal(attack(), true);
  t.start(3, 600, 100);
  t.end(2);
  assert.equal(attack(), true);
  assert.equal(attack(), true);
  t.end(3);
  assert.equal(attack(), false);
  t.start(2, 500, 100);
  t.start(3, 600, 100);
  assert.equal(attack(), true);
  t.end(3);
  for (let i = 0; i < 2; i++) {
    assert.equal(t.swing.held, true);
    assert.equal(attack(), true);
  }
  t.end(2);
  assert.equal(t.swing.held, false);
  assert.equal(attack(), false);
});

test('U-T7 aim follows the target from the player, falling back for missing or coincident targets', () => {
  const t = makeTracker();
  const aim = target => t.frame(3, 4, 1.25, target).aim;
  assert.equal(aim({ x: 2, y: 3 }), -3 * Math.PI / 4);
  assert.equal(aim({ x: 3, y: 9 }), Math.PI / 2);
  assert.equal(aim({ x: 3, y: 4 }), 1.25);
  assert.equal(aim(null), 1.25);
  assert.equal(aim(), 1.25);
  assert.equal(aim({ x: 2, y: 4 }), Math.PI);
  assert.equal(aim({ x: 4, y: 4 }), 0);
  t.start(1, 100, 100);
  t.move(1, 100, 120);
  t.start(2, 500, 100);
  for (const [x, angle] of [[2, Math.PI], [4, 0]]) {
    assert.deepEqual(t.frame(3, 4, 1.25, { x, y: 4 }), { moveX: 0, moveY: 1, aim: angle, attack: true, roll: false });
  }
});

test('U-T8 release and reset forget all ids and the latch, only reset guards new swings', () => {
  for (const action of ['release', 'reset']) {
    let ms = 1000;
    const t = makeTracker(() => ms);
    t.start(4, 100, 100);
    t.move(4, 130, 100);
    assert.equal(t.stick.moveX, 1);
    t.start(2, 500, 100);
    t.start(3, 600, 100);
    t[action]();
    const idle = { moveX: 0, moveY: 0, aim: 0, attack: false, roll: false };
    assert.deepEqual(t.frame(0, 0, 0), idle);
    for (const id of [4, 2, 3]) {
      t.move(id, 150, 100);
      assert.deepEqual(t.frame(0, 0, 0), idle);
      t.end(id);
      assert.deepEqual(t.frame(0, 0, 0), idle);
    }
    assert.equal(t.stick.active, false);
    assert.equal(t.swing.held, false);
    assert.equal(t.start(1, 100, 100), 'stick');
    assert.equal(t.start(5, 500, 100), action === 'reset' ? null : 'swing');
    if (action === 'reset') {
      ms += 399;
      assert.equal(t.start(6, 600, 100), null);
      ms++;
      t.move(6, 600, 130);
      assert.equal(t.frame(0, 0, 0).attack, false);
      assert.equal(t.start(7, 500, 100), 'swing');
    }
    t.end(4);
    t.end(2);
    t.end(3);
    assert.equal(t.stick.active, true);
    assert.equal(t.swing.held, true);
    t.release();
    for (const clear of [false, true]) {
      assert.equal(t.start(8, 500, 100), 'swing');
      t.end(8);
      if (clear) t.release();
      assert.equal(t.frame(0, 0, 0).attack, !clear);
      assert.equal(t.frame(0, 0, 0).attack, false);
    }
  }
});

test('U-T9 roll guard, latch, held bit and stick aim are independent of the swing', () => {
  let ms = 0;
  const rollAim = 0.37;
  const t = createTouchTracker({ width: 800, height: 400, now: () => ms, rollAim });
  const frame = () => t.frame(0, 0, 0, { x: -1, y: 0 });
  t.reset();
  t.start(1, 120, 100);
  t.move(1, 120, 140);
  ms = TOUCH.tapGuard * 1000 - 1;
  assert.equal(t.start(2, 600, 300, 'roll'), null);
  assert.deepEqual(frame(), { moveX: 0, moveY: 1, aim: Math.PI, attack: false, roll: false });
  ms++;
  assert.equal(t.start(2, 600, 300, 'roll'), 'roll');
  assert.equal(t.move(2, 30, 20), true);
  assert.equal(t.roll.held, true);
  assert.deepEqual(frame(), { moveX: 0, moveY: 1, aim: Math.PI / 2, attack: false, roll: true });
  t.move(1, 120, 101);
  assert.equal(frame().aim, Math.PI);
  t.move(1, 140, 100);
  ms += rollAim * 1000 - 1;
  assert.equal(frame().aim, 0);
  ms++;
  assert.equal(frame().aim, Math.PI);
  assert.equal(frame().roll, true);
  t.end(2);
  assert.equal(frame().roll, false);
  t.start(3, 600, 300, 'roll');
  t.end(3);
  assert.equal(t.roll.held, false);
  assert.equal(frame().roll, true);
  assert.equal(frame().roll, false);
  assert.equal(frame().aim, 0);
  t.start(4, 600, 300);
  assert.equal(frame().attack, true);
  assert.equal(frame().roll, false);
});

test('U-T9 reset and release clear roll touches, taps and their temporary aim', () => {
  for (const action of ['reset', 'release']) {
    const t = makeTracker();
    t.start(1, 600, 100, 'roll');
    t[action]();
    assert.equal(t.roll.held, false);
    assert.equal(t.end(1), false);
    t.start(2, 100, 100);
    t.move(2, 100, 120);
    const frame = t.frame(0, 0, 0, { x: -1, y: 0 });
    assert.equal(frame.roll, false);
    assert.equal(frame.aim, Math.PI);
  }
});
