import assert from 'node:assert/strict';
import test from 'node:test';
import { CONFIG } from '../../src/config.js';
import { neutralInput } from '../../src/core/sim.js';
import { createPredictor } from '../../src/net/predictor.js';
import { CLOSE } from '../../src/net/protocol.js';
import { CONFIG as ALT } from '../fixtures/alt-config.js';
import { host } from './helpers.js';

const idle = [0, 0, 0, 0, 0];
const tap = [0, 0, 0, 0, 1];
const max = Number.MAX_SAFE_INTEGER;

function liveRoom(config) {
  const h = host({ config });
  h.start();
  h.advance(h.last(0, 'snap').cd);
  assert.equal(h.last(0, 'snap').cd, 0);
  return h;
}

for (const [label, config] of [['default', CONFIG], ['alternate', ALT]]) {
  const interval = config.tickRate / config.net.snapshotRate;
  for (const id of [0, 1]) {
    const name = label + ' seat ' + id + ' ';

    test(name + 'rejects the whole batch for an unsafe first or last sequence number', () => {
      for (const [s, frames] of [[max + 1, [idle]], [max + 1, [idle, tap]], [max, [idle, tap]],
        [max - 2, [idle, idle, idle, tap]]]) {
        const h = liveRoom(config);
        h.input(id, s, ...frames);
        assert.equal(h.last(id, 'error').code, 'badMessage');
        assert.deepEqual(h.closed, [{ id, code: CLOSE.error, reason: 'badMessage' }]);
        const end = h.last(1 - id, 'end');
        assert.equal(end.reason, 'forfeit');
        assert.equal(end.winner, 1 - id);
        assert.equal(h.game.fighting, false);
      }
    });

    test(name + 'accepts safe packets through the last representable sequence number', () => {
      for (const frames of [[tap], [idle, tap]]) {
        const h = liveRoom(config);
        h.input(id, max - (frames.length - 1), ...frames);
        h.advance(Math.ceil(frames.length / interval) * interval);
        const snap = h.last(id, 'snap');
        assert.equal(h.last(id, 'error'), undefined);
        assert.equal(snap.ack, max);
        assert.equal(snap.f[id].roll.count, 1);
      }
    });

    test(name + 'neutral prediction keeps facing and truthy non-buttons stay released in the room', () => {
      const h = liveRoom(config);
      const p = createPredictor({ you: id, config });
      const initial = h.last(id, 'snap');
      p.reset(initial);
      const count = 2 * interval;
      h.advance(count, i => {
        const frame = neutralInput();
        if (i > 1) frame.attack = frame.roll = 2;
        const { s, packed } = p.tick(frame);
        h.input(id, s, packed);
      });
      const snap = h.last(id, 'snap');
      assert.equal(h.last(id, 'error'), undefined);
      assert.ok(h.game.fighting);
      assert.equal(snap.ack, count);
      assert.equal(snap.k, p.state.tick);
      assert.equal(snap.f[id].aim, initial.f[id].aim);
      assert.equal(snap.f[id].swing.count, 0);
      assert.equal(snap.f[id].roll.count, 0);
      assert.deepEqual(snap.f[id], p.state.fighters[id]);
    });

    test(name + 'a late ping arriving before the next clock check keeps the fight live', () => {
      const h = host({ config });
      h.start();
      const dt = 1000 / config.tickRate;
      const timeout = config.net.timeout * 1000;
      const due = Math.round(timeout / dt);
      const ping = JSON.stringify({ t: 'ping', c: 0 });
      h.game.message(id, ping, dt / 4);
      h.advance(due, i => {
        if (i === due) h.ping(1 - id);
      });
      h.game.message(id, ping, timeout + dt / 2);
      h.advance();
      assert.equal(h.all(id, 'pong').length, 2);
      assert.deepEqual(h.closed, []);
      assert.equal(h.last(1 - id, 'end'), undefined);
      assert.ok(h.game.fighting);
    });
  }
}
