import assert from 'node:assert/strict';
import test from 'node:test';
import { createEffects } from '../../src/client/fx.js';
import { arcHit, createDuel, createTraining } from '../../src/core/sim.js';
import { CONFIG as fixture } from '../fixtures/alt-config.js';
import { EPS, duelAt, ofType, only, runTicks, tapOn, trainingAt } from './helpers.js';

const classes = ['knight', 'barbarian'];
const fighters = classes.map(classId => ({ classId }));

// Give each class a turn with the longer, wider swing, leaving timing alone.
function geometry({ reach, arcDegrees }) {
  return { reach, arcDegrees };
}

const reversed = structuredClone(fixture);
for (const [i, id] of classes.entries()) {
  Object.assign(reversed.kits[id].swing, geometry(fixture.kits[classes[1 - i]].swing));
}

function swingHits(config, classId, target, gap, offset = 0) {
  const dummy = target === 'dummy';
  const state = dummy
    ? trainingAt(classId, -gap, 0, { config })
    : duelAt(...classes, { ax: 0, bx: gap, config });
  const attacker = state.fighters.find(f => f.classId === classId);
  const input = only(attacker.id, tapOn([1], attacker.aim + offset));
  const events = runTicks(state, attacker.swingTicks, input, config);
  return ofType(events, 'hit').map(hit => hit.targetId);
}

for (const config of [fixture, reversed]) {
  const { knight, barbarian } = config.kits;
  const midReach = (knight.swing.reach + barbarian.swing.reach) / 2;
  const midAngle = (knight.swing.arcDegrees + barbarian.swing.arcDegrees) * Math.PI / 720;
  const long = knight.swing.reach > midReach ? 'knight' : 'barbarian';

  for (const target of ['fighter', 'dummy']) {
    const radius = target === 'dummy' ? config.training.dummy.radius : config.fighter.radius;
    const label = long + ' has the longer, wider swing against a ' + target;

    test(label + ' — distance between reach limits', () => {
      for (const [i, id] of classes.entries()) {
        const expected = target === 'dummy' ? 'dummy' : 1 - i;
        assert.deepEqual(swingHits(config, id, target, midReach + radius), id === long ? [expected] : []);
      }
    });

    test(label + ' — angle between the two half-arcs, on either edge', () => {
      const gap = Math.min(knight.swing.reach, barbarian.swing.reach);
      for (const [i, id] of classes.entries()) {
        const expected = target === 'dummy' ? 'dummy' : 1 - i;
        for (const sign of [-1, 1]) {
          // Put the near tangent of the target circle halfway between the edge rays.
          const offset = sign * (midAngle + Math.asin(radius / gap));
          assert.deepEqual(swingHits(config, id, target, gap, offset), id === long ? [expected] : []);
        }
      }
    });
  }
}

for (const [i, classId] of classes.entries()) {
  test(classId + ' hits at reach plus target radius and misses one tolerance step farther', () => {
    for (const target of ['fighter', 'dummy']) {
      const dummy = target === 'dummy';
      const limit = fixture.kits[classId].swing.reach + (dummy ? fixture.training.dummy.radius : fixture.fighter.radius);
      assert.deepEqual(swingHits(fixture, classId, target, limit), [dummy ? 'dummy' : 1 - i]);
      assert.deepEqual(swingHits(fixture, classId, target, limit + EPS), []);
    }
  });

  for (const field of ['reach', 'arcDegrees']) {
    test(classId + ' missing ' + field + ' is rejected even with an old global value', () => {
      const config = structuredClone(fixture);
      config.swing[field] = config.kits[classId].swing[field];
      delete config.kits[classId].swing[field];
      assert.throws(() => createDuel({ fighters }, config), RangeError);
      assert.throws(() => createTraining({ classId }, config), RangeError);
      const attacker = { classId, x: 0, y: 0, swing: { angle: 0 } };
      assert.throws(() => arcHit(attacker, fixture.training.dummy, config), RangeError);
    });
  }
}

test('ground preview and active arc use the swinging class for the sector, rim and glow', t => {
  const original = globalThis.Path2D;
  t.after(() => {
    if (original === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = original;
  });
  globalThis.Path2D = class {
    moveTo() {}
    closePath() {}
    arc(x, y, radius, start, end) { this.args = [x, y, radius, start, end]; }
  };
  const drawn = [];
  const ctx = {
    save() {}, restore() {}, translate() {}, rotate() {},
    createRadialGradient(x, y, inner, cx, cy, outer) { return { outer, addColorStop() {} }; },
    fill(path) { drawn.push([this.fillStyle.outer, path.args]); },
    stroke(path) { drawn.push(path.args); },
  };
  const effects = createEffects(fixture.kits);
  for (const phase of ['windup', 'active']) {
    const items = classes.map(classId => ({
      x: 0, y: 0, body: { classId }, pose: { swing: { angle: 0, phase, t: 0.5 } },
    }));
    effects.ground(ctx, items, 0);
    for (const id of classes) {
      const { reach, arcDegrees } = fixture.kits[id].swing;
      const half = arcDegrees * Math.PI / 360;
      assert.deepEqual(drawn.shift(), [reach, [0, 0, reach, -half, half]]);
      assert.deepEqual(drawn.shift(), [0, 0, reach - 1, -half, half]);
    }
    assert.equal(drawn.length, 0);
  }
});
