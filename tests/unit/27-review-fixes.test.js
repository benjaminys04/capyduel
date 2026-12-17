import assert from 'node:assert/strict';
import test from 'node:test';
import { CONFIG } from '../../src/config.js';
import { EPSILON } from '../../src/core/math.js';
import { createDuel, createTraining, neutralInput, step } from '../../src/core/sim.js';
import { createPredictor } from '../../src/net/predictor.js';
import { packFrame } from '../../src/net/protocol.js';
import { CONFIG as ALT } from '../fixtures/alt-config.js';
import { EPS, assertClose, dist, frame, radial, runTicks, timing, tk } from './helpers.js';

const seats = [0, 1];
const direction = id => id ? 1 : -1;
const facing = sign => sign > 0 ? 0 : Math.PI;
const pair = (a, b = a) => [{ classId: a }, { classId: b }];
const duel = (config, a, b) => createDuel({ fighters: pair(a, b), countdown: 0 }, config);

function snap(state, ack = 0, inputs = [null, null]) {
  return {
    k: state.tick, f: structuredClone(state.fighters), cd: state.countdownLeft, ack, q: 0,
    in: inputs.map(input => input && packFrame(input)),
  };
}

function drawn(p) {
  return p.state.fighters.map(({ x, y }, id) => ({ x: x + p.offsets[id].x, y: y + p.offsets[id].y }));
}

// Use the authoritative post-result simulation as the reference for both fighters.
function checkFinish(p, state, config) {
  const before = drawn(p);
  const clientState = p.state;
  const bodies = [...clientState.fighters];
  const ahead = p.state.tick - state.tick;
  const errors = [...p.errors];
  p.finish(state.result);
  runTicks(state, ahead, null, config);
  assert.equal(p.state, clientState);
  assert.deepEqual(p.state, state);
  assert.equal(p.pending, 0);
  assert.equal(p.wantsExtraTick(), false);
  assert.deepEqual(p.errors, errors);
  for (const id of seats) {
    assert.equal(p.state.fighters[id], bodies[id]);
    assert.ok(dist(before[id], state.fighters[id]) <= config.net.snapDistance);
    assertClose(dist(before[id], drawn(p)[id]), 0, EPS);
  }
}

function rollToTarget(state, roller, aim, config, swingAim) {
  const target = state.fighters[roller];
  const other = state.fighters[1 - roller];
  const last = target.rollTicks;
  const attack = last - other.windupTicks;
  // Allow a windup longer than the roll, too.
  let events;
  for (let i = Math.min(1, attack); i <= last; i++) {
    events = step(state, {
      [roller]: { aim, roll: i === 1 },
      [1 - roller]: { aim: swingAim, attack: swingAim !== undefined && i === attack },
    }, config);
  }
  assert.equal(target.roll.active, swingAim === undefined);
  assert.ok(dist(target, other) < EPS);
  return events.find(e => e.type === 'hit');
}

test('the shared geometric tolerance is the SPEC 1 tolerance', () => {
  assert.equal(EPSILON, EPS);
});

test('packing sets only strictly true buttons, independently', () => {
  for (const value of [false, 0, 1, 2, -1, 'true', {}, null, undefined]) {
    assert.deepEqual(packFrame(frame({ attack: value, roll: true })).slice(3), [0, 1]);
    assert.deepEqual(packFrame(frame({ attack: true, roll: value })).slice(3), [1, 0]);
  }
});

for (const [label, config] of [['default', CONFIG], ['alternate', ALT]]) {
  const { grassRadius: shore, waterWidth } = config.arena;
  const { radius } = config.fighter;
  const hold = shore - radius;
  const rollDistance = config.kits.knight.roll.distance;
  const heavy = timing(config, 'barbarian');

  test(label + ' countdown and initial fighter timings require safe tick counts', () => {
    const fighters = pair('knight', 'barbarian');
    const safe = Math.floor(Number.MAX_SAFE_INTEGER / config.tickRate);
    const state = createDuel({ fighters, countdown: safe }, config);
    assert.equal(state.countdownLeft, safe * config.tickRate);
    step(state, [], config);
    assert.equal(state.countdownLeft, safe * config.tickRate - 1);
    for (const countdown of [safe + 1, Number.MAX_VALUE]) {
      assert.throws(() => createDuel({ fighters, countdown }, config), RangeError);
      assert.throws(() => createDuel({ fighters: fighters.toReversed(), countdown }, config), RangeError);
    }
    for (const [action, field] of [['swing', 'windup'], ['swing', 'active'], ['swing', 'cooldown'], ['roll', 'time']]) {
      const changed = structuredClone(config);
      changed.kits.knight[action][field] = safe + 1;
      assert.throws(() => createDuel({ fighters }, changed), RangeError);
      assert.throws(() => createTraining({ classId: 'knight' }, changed), RangeError);
    }
  });

  test(label + ' the separation direction changes at the tolerance, including against the dummy', () => {
    for (const gap of [EPS / 2, EPS]) {
      const state = duel(config, 'knight');
      const [a, b] = state.fighters;
      a.x = b.x = 0;
      a.y = gap;
      step(state, [], config);
      assertClose(dist(a, b), 2 * radius, EPS);
      assertClose(a.x, gap < EPS ? -radius : 0, EPS);
      assertClose(b.x, gap < EPS ? radius : 0, EPS);
      const practice = createTraining({ classId: 'knight' }, config);
      const player = practice.fighters[0];
      player.x = practice.dummy.x;
      player.y = practice.dummy.y + gap;
      step(practice, [], config);
      assertClose(player.x, practice.dummy.x - (gap < EPS ? radius + practice.dummy.radius : 0), EPS);
    }
  });

  for (const id of seats) {
    const name = label + ' seat ' + id + ' ';
    const sign = direction(id);
    const aim = facing(sign);

    test(name + 'a last-step hit on a coincident roller points out to sea on either shore', () => {
      const state = duel(config, 'knight');
      const roller = state.fighters[id];
      const out = -sign;
      roller.x = out * (hold - rollDistance);
      state.fighters[1 - id].x = out * hold;
      const hit = rollToTarget(state, id, facing(out), config, facing(out));
      assert.equal(hit.targetId, id);
      assert.equal(hit.angle, facing(out));
      assert.equal(roller.lastHitAngle, hit.angle);
      assertClose(roller.knockback.dirX, out);
      assertClose(roller.knockback.dirY, 0);
      runTicks(state, roller.knockback.total, null, config);
      assert.deepEqual(state.result, { winnerId: 1 - id, reason: 'ringout' });
    });

    test(name + 'a tiny legal sideways move cannot amplify separation or knockback', () => {
      for (const gap of [2.7e-162, EPS / 2]) for (const attack of [false, true]) {
        const state = duel(config, 'knight');
        const [a, b] = state.fighters;
        const roller = state.fighters[id];
        roller.x = -rollDistance / 2;
        state.fighters[1 - id].x = rollDistance / 2;
        step(state, { [id]: { moveY: sign * gap * config.tickRate / config.fighter.moveSpeed } }, config);
        const hit = rollToTarget(state, id, 0, config, attack ? Math.PI : undefined);
        if (attack) {
          assert.equal(hit.angle, Math.PI);
          const { dirX, dirY } = roller.knockback;
          assertClose(Math.hypot(dirX, dirY), 1);
          assertClose(dirX, -1);
          assertClose(dirY, 0);
        } else {
          step(state, [], config);
          assertClose(dist(a, b), a.radius + b.radius, EPS);
          assert.ok(a.x < b.x);
          assertClose(a.y - b.y, 0, EPS);
        }
      }
    });

    test(name + 'at exactly the tolerance the hit follows the line between centres', () => {
      const state = duel(config, 'knight');
      const target = state.fighters[id];
      const attacker = state.fighters[1 - id];
      runTicks(state, attacker.windupTicks, { [attacker.id]: { aim: 0, attack: true } }, config);
      // Cancel the first roll displacement exactly, leaving only the vertical gap.
      attacker.x = 0;
      target.x = -2 * rollDistance / (target.rollTicks + 1);
      target.y = sign * EPS;
      step(state, { [id]: { aim: 0, roll: true } }, config);
      assert.equal(dist(attacker, target), EPS);
      assert.equal(target.lastHitAngle, sign * Math.PI / 2);
      assert.equal(target.knockback.dirY, sign);
    });

    test(name + 'a full eased hit ending on the shore is safe through the tolerance only', () => {
      const state = duel(config, 'barbarian');
      const target = state.fighters[id];
      target.x = sign * (shore - heavy.PUSH);
      state.fighters[1 - id].x = target.x - sign * config.kits.barbarian.swing.reach;
      runTicks(state, heavy.W + 1, { [1 - id]: { aim, attack: true } }, config);
      assert.equal(target.knockback.distance, heavy.PUSH);
      runTicks(state, heavy.KNOCK, null, config);
      assertClose(radial(target), shore, EPS);
      assert.equal(state.result, null);
      for (const excess of [EPS, 2 * EPS]) {
        target.x = sign * shore;
        target.knockback = { dirX: sign, dirY: 0, k: 0, total: 1, distance: excess };
        step(state, [], config);
        assert.equal(target.inWater, excess > EPS);
      }
    });

    test(name + 'an interrupted roll uses the victim’s own cooldown', () => {
      for (const victim of ['knight', 'barbarian']) {
        const changed = structuredClone(config);
        const attacker = victim === 'knight' ? 'barbarian' : 'knight';
        const kit = changed.kits[victim];
        kit.roll.cooldown += config.kits[attacker].roll.cooldown;
        const state = duel(changed, id ? attacker : victim, id ? victim : attacker);
        const target = state.fighters[id];
        for (const f of state.fighters) f.x = direction(f.id) * radius;
        const swing = { [1 - id]: { attack: true, aim } };
        runTicks(state, state.fighters[1 - id].windupTicks, swing, changed);
        const events = step(state, { [id]: { roll: true, aim: facing(-sign) } }, changed);
        assert.deepEqual(events.map(e => e.type), ['roll', 'hit']);
        assert.equal(events[1].targetId, id);
        assert.equal(target.roll.active, false);
        assert.equal(target.rollCooldownLeft, tk(kit.roll.cooldown, changed));
      }
    });

    test(name + 'roll exit at the hold resolves while idle, worst along the x axis', t => {
      const diameter = radius * 2;
      const perTick = 2 ** 4; // Four passes, each halving the radial overlap.
      const limit = Math.ceil(Math.log(diameter / EPS) / Math.log(perTick)) - 1;
      let worst = 0;
      let residual = 0;
      for (let i = 0; i < 64; i++) {
        const angle = i * Math.PI / 32;
        const state = duel(config, 'knight');
        for (const f of state.fighters) {
          const r = f.id === id ? hold - rollDistance : hold;
          f.x = r * Math.cos(angle);
          f.y = r * Math.sin(angle);
        }
        rollToTarget(state, id, angle, config);
        step(state, [], config);
        assert.equal(state.fighters[id].roll.active, false);
        const overlap = () => diameter - dist(...state.fighters);
        if (i === 0) assertClose(overlap(), diameter / perTick, EPS);
        let extra = 0;
        while (overlap() > EPS && extra < limit) {
          step(state, [], config);
          extra++;
          if (extra === 1) assert.ok(overlap() < 1);
        }
        assert.ok(overlap() <= EPS, 'residual overlap at angle ' + angle + ' = ' + overlap());
        assert.equal(state.result, null);
        worst = Math.max(worst, extra);
        // Distinguish SPEC 1 contact from exact equality after floating-point rounding.
        while (overlap() > 0) {
          const before = state.fighters.map(({ x, y }) => ({ x, y }));
          step(state, [], config);
          extra++;
          if (before.every((point, seat) => dist(point, state.fighters[seat]) === 0)) break;
          assert.ok(extra < 100, 'idle positions failed to settle');
        }
        if (i === 0) t.diagnostic('x-axis after ' + extra + ' idle ticks, overlap ' + overlap());
        residual = Math.max(residual, overlap());
      }
      assert.equal(worst, limit);
      t.diagnostic(worst + ' additional idle ticks to within tolerance across 64 directions, largest residue ' + residual);
    });

    test(name + 'KO winner pushed at the hold stays on land despite unacknowledged frames', () => {
      const state = duel(config, 'barbarian');
      const winner = state.fighters[id], loser = state.fighters[1 - id];
      winner.x = sign * hold;
      loser.x = sign * (hold - config.kits.barbarian.swing.reach);
      loser.armor = 0;
      loser.health = winner.baseDamage;
      const inputs = state.fighters.map(f => frame({ aim: f.aim, attack: true }));
      runTicks(state, heavy.W, inputs, config);
      const p = createPredictor({ you: id, config });
      p.reset(snap(state, state.tick, inputs));
      const { s } = p.tick(inputs[id]);
      for (let i = 0; i < heavy.KNOCK; i++) p.tick(inputs[id]);
      step(state, inputs, config);
      assert.deepEqual(state.result, { winnerId: id, reason: 'ko' });
      assert.ok(winner.knockback);
      p.snapshot(snap(state, s, inputs));
      assert.equal(p.pending, heavy.KNOCK);
      assertClose(radial(p.state.fighters[id]), hold + heavy.PUSH, EPS);
      checkFinish(p, state, config);
      assertClose(radial(p.state.fighters[id]), hold, EPS);
      assert.equal(p.tick(inputs[id]), null);
      assertClose(radial(p.state.fighters[id]), hold, EPS);
    });

    for (const draw of [false, true]) {
      test(name + (draw ? 'double fall draw' : 'ring-out') + ' continues a mid-plunge replay through finish', () => {
        const state = duel(config, 'knight');
        for (const f of state.fighters) {
          if (!draw && f.id !== id) continue;
          f.x = direction(f.id) * hold;
          f.knockback = { dirX: direction(f.id), dirY: 0, k: 0, total: 1, distance: radius + 2 * EPS };
        }
        const p = createPredictor({ you: id, config });
        p.reset(snap(state));
        const plunge = tk(config.water.plungeTime, config);
        const ahead = Math.floor(plunge / 2);
        for (let i = 0; i <= ahead; i++) p.tick(neutralInput());
        step(state, [], config);
        assert.deepEqual(state.result, draw ? { winnerId: null, reason: 'draw' } : { winnerId: 1 - id, reason: 'ringout' });
        p.snapshot(snap(state, 1));
        checkFinish(p, state, config);
        assert.equal(p.state.fighters[id].knockback.k, ahead);
        for (let i = ahead; i < plunge; i++) assert.equal(p.tick(null), null);
        runTicks(state, plunge - ahead, null, config);
        assert.deepEqual(p.state, state);
        for (const f of p.state.fighters) if (draw || f.id === id) {
          assert.equal(f.knockback, null);
          assertClose(radial(f), shore + waterWidth / 2, EPS);
        }
      });
    }

    test(name + 'forfeit replays elapsed time from an old snapshot without either input', () => {
      const state = duel(config, 'knight');
      const p = createPredictor({ you: id, config });
      p.reset(snap(state));
      const inputs = [frame({ moveY: 1 }), frame({ moveY: -1 })];
      for (let i = 0; i < 10; i++) {
        const { s } = p.tick(inputs[id]);
        step(state, inputs, config);
        p.snapshot(snap(state, s, inputs));
      }
      const latest = snap(state);
      for (let i = 0; i < tk(config.net.smoothTime, config); i++) p.tick(inputs[id]);
      p.tick(null); // Elapsed prediction can exceed the number of pending frames.
      assert.ok(p.state.fighters.every(f => f.y !== latest.f[f.id].y));
      state.result = { winnerId: id, reason: 'forfeit' };
      checkFinish(p, state, config);
      const offsets = structuredClone(p.offsets);
      assert.ok(offsets.every(o => o.y !== 0));
      for (let i = 0; i < tk(config.net.smoothTime, config); i++) p.tick(null);
      for (const seat of seats) assertClose(p.offsets[seat].y, offsets[seat].y / 10);
    });

    test(name + 'first snapshot and no snapshot both support an immediate result', () => {
      const p = createPredictor({ you: id, config });
      const result = { winnerId: id, reason: 'forfeit' };
      const before = structuredClone(p.state);
      p.finish(result);
      assert.deepEqual(p.state, { ...before, result });
      const state = duel(config, 'barbarian');
      p.reset(snap(state));
      state.result = result;
      checkFinish(p, state, config);
      assert.equal(p.tick(frame({ attack: true })), null);
    });

    test(name + 'a finish correction beyond snapDistance clears the offset', () => {
      const state = duel(config, 'knight');
      const p = createPredictor({ you: id, config });
      p.reset(snap(state));
      const stride = config.fighter.moveSpeed / config.tickRate;
      const count = Math.floor(config.net.snapDistance / stride) + 1;
      for (let i = 0; i < count; i++) p.tick(frame({ moveX: -sign }));
      assert.ok(dist(drawn(p)[id], state.fighters[id]) > config.net.snapDistance);
      state.result = { winnerId: id, reason: 'forfeit' };
      p.finish(state.result);
      runTicks(state, count, null, config);
      assert.deepEqual(p.state, state);
      assert.deepEqual(p.offsets[id], { x: 0, y: 0 });
    });

    test(name + 'non-finite or missing aim is filled once before packing, prediction and replay', () => {
      for (const aim of [null, undefined, NaN, Infinity, -Infinity, '0']) {
        const state = duel(config, 'knight');
        const p = createPredictor({ you: id, config });
        p.reset(snap(state));
        const angle = sign * Math.PI / 2;
        const { s } = p.tick(frame({ aim: angle }));
        const input = { ...neutralInput(), moveY: sign, aim, attack: true };
        if (aim === undefined) delete input.aim;
        const { packed } = p.tick(Object.freeze(input));
        assert.deepEqual(packed, [0, sign, angle, 1, 0]);
        assert.equal(p.state.fighters[id].swing.angle, angle);
        step(state, [], config); // A correction changes the aim before the pending swing.
        p.snapshot(snap(state, s));
        step(state, { [id]: { ...input, aim: angle } }, config);
        assert.deepEqual(p.state, state);
      }
    });
  }
}
