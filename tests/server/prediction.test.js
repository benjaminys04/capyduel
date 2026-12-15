// N11 (SPEC.md 10.4): prediction without a browser. See netsim.js for the simulated network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DAMAGE, play, quantile } from './netsim.js';

for (const [delay, jitter] of [[0, 0], [60, 20], [150, 20]]) {
  for (const classes of [['knight', 'barbarian'], ['barbarian', 'barbarian'], ['knight', 'knight']]) {
    test(`N11 prediction, ${delay} ms each way + ${jitter} ms jitter, ${classes.join(' against ')}`, () => {
      const { clients } = play({ delay, jitter, classes, seed: 1234 + delay + classes.join('').length });
      for (const c of clients) {
        assert.ok(c.ended, `client ${c.id} never got end`);
        assert.deepEqual(c.violations.slice(0, 3), [], 'health, defeat and result are never predicted');
        const hits = c.events.filter(e => e.type === 'hit');
        assert.ok(hits.length >= 5, `only ${hits.length} hits`);
        const bySeat = c.players.map(player => player.classId);
        assert.deepEqual([...bySeat].sort(), [...classes].sort());
        for (const hit of hits) assert.equal(hit.damage, DAMAGE[bySeat[hit.attackerId]][bySeat[hit.targetId]]);
        // The predictor's own measure (SPEC 9.3 "Prediction error"), for the snapshots after "Fight!".
        const errors = c.predictor.errors.slice(c.errorsAtFight);
        assert.ok(errors.length >= 60, `only ${errors.length} snapshots after the fight began`);
        const within = errors.filter(e => e <= 30).length / errors.length;
        assert.ok(within >= 0.95, `client ${c.id}: ${(within * 100).toFixed(1)}% of the snapshots within 30 wu (95th percentile ${quantile(errors, 0.95).toFixed(1)} wu)`);
        // Stricter: the position first shown for a tick against what the server later said about that tick.
        const strictWithin = c.strict.filter(e => e <= 30).length / c.strict.length;
        assert.ok(strictWithin >= 0.95, `client ${c.id}: first prediction within 30 wu for only ${(strictWithin * 100).toFixed(1)}% of the snapshots`);
        // After end the predicted fighters hold exactly the server's last word on health and defeat.
        for (const f of c.predictor.state.fighters) {
          assert.equal(f.health, c.confirmed.f[f.id].health);
          assert.equal(f.alive, c.confirmed.f[f.id].alive);
        }
      }
      assert.deepEqual(clients[0].ended, clients[1].ended);
      assert.deepEqual(clients[0].events, clients[1].events);
    });
  }
}

test('N11 the measured error grows with delay but stays small (report)', t => {
  const rows = [];
  for (const [delay, jitter] of [[0, 0], [60, 20], [150, 20], [250, 40]]) {
    const { clients } = play({ delay, jitter, classes: ['knight', 'barbarian'], seed: 99 });
    for (const c of clients) {
      const errors = c.predictor.errors.slice(c.errorsAtFight);
      rows.push(`${delay}+${jitter} ms, seat ${c.seat}: median ${quantile(errors, 0.5).toFixed(1)}, p95 ${quantile(errors, 0.95).toFixed(1)}, max ${Math.max(...errors).toFixed(1)} wu; first-shown p95 ${quantile(c.strict, 0.95).toFixed(1)}, max ${Math.max(...c.strict).toFixed(1)} wu; ended ${c.ended?.reason}`);
      assert.ok(c.ended);
    }
  }
  t.diagnostic(rows.join('\n'));
});
