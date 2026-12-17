import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { ticks } from '../../src/core/sim.js';
import { CLOSE } from '../../src/net/protocol.js';
import { checkHits, host, ready, walkAndSwing } from './helpers.js';

const countdown = ticks(CONFIG.duel.countdown);
const limit = ticks(CONFIG.duel.timeLimit);
const { net, tickRate } = CONFIG;

test('N1 arena: watch before joining, lowest free seat, full, last disconnect', () => {
  const h = host();
  h.connect('a');
  const empty = {
    t: 'room', code: 'ABC23', kind: 'friend', phase: 'open', round: 0, you: null, seats: [null, null],
  };
  assert.deepEqual(h.last('a'), empty);
  h.join('a', 'knight', 'Ana');
  const ana = { name: 'Ana', classId: 'knight', ready: false, wins: 0 };
  assert.deepEqual(h.last('a'), { ...empty, you: 0, seats: [ana, null] });
  h.connect('b');
  assert.deepEqual(h.last('b'), { ...empty, seats: [ana, null] });
  h.join('b');
  assert.equal(h.last('b').you, 1);
  assert.deepEqual(h.last('a').seats, h.last('b').seats);
  h.join('c');
  assert.equal(h.last('c').code, 'full');
  assert.deepEqual(h.closed, [{ id: 'c', code: CLOSE.error, reason: 'full' }]);
  h.disconnect('c');
  assert.equal(h.game.size, 2);
  h.disconnect('a');
  assert.equal(h.game.closed, false);
  assert.equal(h.last('b').seats[0], null);
  h.join('d');
  assert.equal(h.last('d').you, 0);
  h.disconnect('b');
  h.disconnect('d');
  assert.equal(h.game.size, 0);
  assert.equal(h.game.closed, true);
  h.connect('e');
  assert.equal(h.last('e').code, 'noRoom');
});

test('N1 four connections at most, watchers get room updates only', () => {
  const h = host();
  for (let id = 0; id < 5; id++) h.connect(id);
  assert.equal(h.game.size, 4);
  assert.equal(h.last(4).code, 'full');
  h.start();
  h.advance(5);
  assert.equal(h.last(2).phase, 'fight');
  assert.equal(h.last(3).you, null);
  assert.ok(h.all(2).every(m => m.t === 'room'));
});

test('N1 quick reservation expires after 15 s unless a socket connects', () => {
  const h = host({ kind: 'quick' });
  h.advance(15 * tickRate - 1);
  assert.equal(h.game.closed, false);
  h.advance();
  assert.equal(h.game.closed, true);
  const active = host({ kind: 'quick' });
  active.connect(0);
  active.advance(16 * tickRate);
  assert.equal(active.game.closed, false);
  assert.equal(active.last(0).kind, 'quick');
});

test('N2 start: two fresh ready flags, phase and class changes, tick zero then countdown', () => {
  const h = host();
  h.join(0);
  h.message(0, ready);
  assert.equal(h.last(0).seats[0].ready, true);
  assert.equal(h.game.fighting, false);
  h.join(1);
  assert.equal(h.last(1).seats[0].ready, false);
  h.message(1, ready);
  h.message(1, { t: 'class', classId: 'barbarian' });
  h.advance(10);
  assert.equal(h.game.fighting, false);
  assert.equal(h.last(0).seats[1].classId, 'barbarian');
  h.message(0, ready);
  for (const id of [0, 1]) {
    const [room, start, snap] = h.all(id).slice(-3);
    assert.deepEqual(room.seats.map(s => s.ready), [false, false]);
    assert.equal(room.phase, 'fight');
    assert.deepEqual(start, {
      t: 'start', round: 1, you: id, players: [
        { name: 'Player 0', classId: 'knight' }, { name: 'Player 1', classId: 'barbarian' },
      ],
    });
    assert.deepEqual({ ...snap, f: null }, {
      t: 'snap', k: 0, ack: 0, q: 0, cd: countdown, tl: limit, f: null, in: [null, null], ev: [],
    });
    assert.deepEqual(snap.f.map(f => f.classId), ['knight', 'barbarian']);
  }
  h.message(1, { t: 'class', classId: 'knight' });
  h.message(1, ready);
  h.advance(countdown - 1);
  assert.deepEqual(h.events(), []);
  h.advance();
  assert.deepEqual(h.events(), [{ type: 'fight', tick: countdown }]);
  assert.equal(h.last(1).cd, 0);
  assert.equal(h.last(1).tl, limit);
  assert.equal(h.last(1).f[1].classId, 'barbarian');
  assert.equal(h.last(0, 'room').seats[1].ready, false);
  assert.equal(h.all(0, 'snap').length, 1 + countdown);
});

test('N2 clock catches up, caps a late call, and preserves partial ticks', () => {
  const h = host();
  h.start();
  h.game.tick(1000);
  assert.equal(h.last(0).k, 15);
  h.game.tick(1000 + 1000 / tickRate);
  assert.equal(h.last(0).k, 16);
  h.game.tick(1050);
  assert.deepEqual(h.all(0, 'snap').map(s => s.k), Array.from({ length: 19 }, (_, k) => k));
});

for (const id of Object.keys(CONFIG.kits)) {
  test('N3 authority: 240 frames/s with oversized vectors and held attack and roll, ' + id, () => {
    const config = structuredClone(CONFIG);
    config.net.snapshotRate = tickRate; // Observe every step, including the largest roll step.
    const h = host({ config });
    h.start(id);
    h.advance(countdown);
    const initial = h.last(0).f[0];
    const kit = config.kits[id];
    const interval = initial.rollTicks + ticks(kit.roll.cooldown);
    h.advance(2 * tickRate, i => {
      if (i % tickRate === 0) h.ping(1);
      for (let j = 1; j <= 4; j++) {
        h.message(0, { t: 'in', s: (i - 1) * 4 + j, f: [[1000, 1000, 0, 1, 1]],
          health: 9000, armor: 9000, maxArmor: 9000, x: 0, damage: 1000, result: { winnerId: 0 } });
      }
    });
    assert.deepEqual(h.closed, []);
    const snaps = h.all(0, 'snap').filter(s => s.k >= countdown);
    assert.equal(snaps.length, 1 + 2 * tickRate);
    for (let i = 1; i < snaps.length; i++) {
      const a = snaps[i - 1].f[0], b = snaps[i].f[0];
      const max = b.roll.active ? 2 * kit.roll.distance / (initial.rollTicks + 1) : config.fighter.moveSpeed / tickRate;
      assert.ok(Math.hypot(b.x - a.x, b.y - a.y) <= max + 1e-6);
      assert.equal(b.health, config.classes[id].maxHealth);
      assert.equal(b.armor, config.classes[id].armor);
      assert.equal(b.maxArmor, config.classes[id].armor);
    }
    assert.equal(h.events().filter(e => e.type === 'roll').length, 1, 'holding does not repeat');
    assert.ok(h.events().filter(e => e.type === 'swing').length >= 2);
    // Alternate fresh presses so the roll spacing check also exercises repeated starts.
    h.advance(interval * 3, i => {
      h.input(0, 8 * tickRate + i, [1000, 1000, 0, 1, i % 2]);
      if (i % tickRate === 0) h.ping(1);
    });
    for (const [type, min] of [['swing', initial.swingTicks], ['roll', interval]]) {
      const starts = h.events().filter(e => e.type === type);
      assert.ok(starts.length >= 2);
      for (let i = 1; i < starts.length; i++) assert.ok(starts[i].tick - starts[i - 1].tick >= min);
    }
  });
}

// Walk back to centre between blows. Seat 1 lands a full combo (one hit without
// a combo), then yields the attack to seat 0. Mirror draw scripts both attack.
function playRound(h, draw = false) {
  const [a, b] = h.last(0).f;
  const quota = CONFIG.kits[b.classId].combo?.hits ?? 1;
  let landed = 0;
  for (let tick = 1; tick <= countdown + limit && h.game.fighting; tick++) {
    const snap = h.last(0, 'snap');
    if (snap.k === tick - 1) landed += snap.ev.filter(e => e.type === 'hit' && e.attackerId === 1).length;
    const [left, right] = snap.f;
    const gap = right.x - left.x;
    const leftInRange = gap <= CONFIG.kits[a.classId].swing.reach + b.radius;
    const rightInRange = gap <= CONFIG.kits[b.classId].swing.reach + a.radius;
    h.input(0, tick, [left.x < -a.radius ? 1 : 0, 0, 0, leftInRange && (draw || landed >= quota) ? 1 : 0, 0]);
    h.input(1, tick, [right.x > b.radius ? -1 : 0, 0, Math.PI, rightInRange && (draw || landed < quota) ? 1 : 0, 0]);
    h.advance();
  }
  assert.equal(h.game.fighting, false);
}

for (const [a, b] of [
  ['knight', 'barbarian'], ['barbarian', 'knight'],
  ['knight', 'knight'], ['barbarian', 'barbarian'],
]) {
  test(`N4 full fight: ${a} vs ${b}, ordinary hits do base damage, final snapshot precedes end`, () => {
    const h = host();
    h.start(a, b);
    const initial = h.last(0);
    const copy = structuredClone(initial);
    playRound(h);
    assert.deepEqual(initial, copy);
    assert.deepEqual(h.events(0), h.events(1));
    const hits = h.events().filter(e => e.type === 'hit');
    assert.ok(hits.some(e => e.attackerId === 1));
    checkHits(hits, [a, b], h.last(0, 'snap').f);
    for (const [seat, classId] of [a, b].entries()) {
      const damage = CONFIG.classes[classId].baseDamage;
      assert.equal(initial.f[seat].armor, CONFIG.classes[classId].armor);
      assert.equal(initial.f[seat].maxArmor, CONFIG.classes[classId].armor);
      const combo = CONFIG.kits[classId].combo;
      const blows = hits.filter(e => e.attackerId === seat);
      assert.ok(blows.some(hit => hit.power === 1 && hit.damage === damage));
      if (combo) assert.ok(blows.some(hit => hit.power === combo.damageFactor));
    }
    for (const id of [0, 1]) {
      const [snap, end, room] = h.all(id).slice(-3);
      assert.equal(snap.t, 'snap');
      assert.deepEqual(snap.ev.slice(-3).map(e => e.type), ['hit', 'defeat', 'result']);
      assert.equal(snap.ev.at(-1).tick, snap.k);
      assert.equal(snap.f[1].health, 0);
      assert.deepEqual(end, { t: 'end', winner: 0, reason: 'ko', wins: [1, 0] });
      assert.equal(room.phase, 'open');
      assert.deepEqual(room.seats.map(s => s.wins), [1, 0]);
    }
    h.advance(6);
    assert.equal(h.all(0, 'end').length, 1);
    h.message(0, ready);
    assert.equal(h.game.fighting, false);
    const next = a === 'knight' ? 'barbarian' : 'knight';
    h.message(0, { t: 'class', classId: next });
    h.message(1, ready);
    assert.equal(h.last(1, 'start').round, 2);
    assert.equal(h.last(0).f[0].classId, next);
    assert.equal(h.last(0).ack, 0);
    playRound(h);
    assert.deepEqual(h.last(1, 'end').wins, [2, 0]);
    h.disconnect(1);
    assert.equal(h.last(0).seats[0].wins, 0);
  });
}

test('N4 simultaneous knockouts preserve both defeats, draw and unchanged scores', () => {
  const h = host();
  h.start('barbarian', 'barbarian');
  playRound(h, true);
  assert.deepEqual(h.events().slice(-5).map(e => e.type), ['hit', 'hit', 'defeat', 'defeat', 'result']);
  assert.deepEqual(h.last(0, 'end'), { t: 'end', winner: null, reason: 'draw', wins: [0, 0] });
  assert.deepEqual(h.last(1, 'end'), h.last(0, 'end'));
});

test('N5 a forfeit between ordinary snapshots flushes the pending swing once', () => {
  const config = { ...CONFIG, net: { ...net, snapshotRate: tickRate / 2 } };
  const h = host({ config });
  h.start();
  h.advance(countdown);
  h.input(0, 1, [1, 0, 0, 1, 0]);
  h.advance();
  h.disconnect(1);
  const snap = h.last(0, 'snap');
  assert.equal(snap.k, countdown + 1);
  assert.deepEqual(snap.ev, [{ type: 'swing', tick: countdown + 1, id: 0, angle: 0 }]);
  assert.equal(snap.ack, 1);
  assert.equal(h.all(0)[h.all(0).indexOf(snap) + 1].t, 'end');
  h.advance(10);
  assert.equal(h.events().filter(e => e.type === 'swing').length, 1);
});

test('N5 forfeiting after a per-tick snapshot does not send its swing twice', () => {
  const h = host();
  h.start();
  h.advance(countdown);
  h.input(0, 1, [1, 0, 0, 1, 0]);
  h.advance();
  const swing = h.last(0, 'snap');
  assert.deepEqual(swing.ev, [{ type: 'swing', tick: countdown + 1, id: 0, angle: 0 }]);
  h.disconnect(1);
  assert.deepEqual(h.last(0, 'snap'), { ...swing, ev: [] });
  assert.equal(h.last(0, 'end').reason, 'forfeit');
});

for (const live of [false, true]) {
  for (const action of ['disconnect', 'leave', 'timeout']) {
    test(`N5 ${action} during ${live ? 'fight' : 'countdown'}: forfeit and reusable seat`, () => {
      const config = structuredClone(CONFIG);
      // The normal silence threshold exceeds the countdown.
      if (!live) config.net.timeout = config.duel.countdown / 2;
      const h = host({ config });
      h.start();
      if (live) h.advance(countdown);
      h.ping(0);
      h.ping(1);
      if (action === 'timeout') {
        h.advance(ticks(config.net.timeout) - 1, () => h.ping(1));
        assert.equal(h.game.fighting, true);
        h.advance();
        assert.equal(h.last(0).code, 'idle');
        assert.equal(h.closed[0].code, CLOSE.error);
      } else if (action === 'leave') {
        h.message(0, { t: 'leave' });
        assert.equal(h.last(0).you, null);
      } else h.disconnect(0);
      assert.equal(h.last(1, 'snap').cd > 0, !live);
      assert.deepEqual(h.last(1, 'end'), { t: 'end', winner: 1, reason: 'forfeit', wins: [0, 1] });
      assert.equal(h.last(1).seats[0], null);
      assert.equal(h.last(1).seats[1].wins, 0);
      assert.equal(h.game.closed, false);
      assert.equal(h.game.fighting, false);
      h.disconnect(0);
      h.join(2);
      assert.equal(h.last(2).you, 0);
      assert.equal(h.all(1, 'end').length, 1);
    });
  }
}

test('N5 idle connections and arena expire on separate deadlines', () => {
  const h = host();
  h.join(0);
  h.connect(1);
  h.advance(ticks(net.idleTimeout) - 1);
  assert.equal(h.game.size, 2);
  h.ping(1);
  h.advance();
  assert.equal(h.last(0).code, 'idle');
  assert.equal(h.game.size, 1);
  h.advance(ticks(net.roomIdleTimeout - net.idleTimeout) - 1, i => {
    if (i % tickRate === 0) h.ping(1);
  });
  assert.equal(h.game.closed, false);
  h.advance();
  assert.equal(h.last(1).code, 'idle');
  assert.equal(h.game.closed, true);
});

test('N5 simultaneous silence disconnects both players without awarding a win', () => {
  const h = host();
  h.start();
  h.advance(ticks(net.timeout));
  assert.equal(h.game.closed, true);
  assert.equal(h.game.fighting, false);
  for (const id of [0, 1]) {
    assert.equal(h.last(id).code, 'idle');
    assert.equal(h.all(id, 'end').length, 0);
  }
});

for (const hurt of [false, true]) {
  test(`N6 exactly the full time limit after fight: ${hurt ? 'larger remaining share wins' : 'draw'}`, () => {
    const h = host();
    h.start();
    h.advance(countdown);
    const a = walkAndSwing(h, 0, () => false);
    const b = walkAndSwing(h, 1);
    h.advance(limit - 1, i => {
      if (hurt && i <= tickRate) {
        a(i);
        b(i);
      }
      if (i % tickRate === 0) {
        h.ping(0);
        h.ping(1);
      }
    });
    assert.equal(h.game.fighting, true);
    h.advance();
    assert.equal(h.game.fighting, false);
    const snap = h.last(0, 'snap');
    assert.equal(snap.k - h.events().find(e => e.type === 'fight').tick, limit);
    assert.equal(snap.tl, 0);
    assert.deepEqual(h.last(0, 'end'), {
      t: 'end', winner: hurt ? 1 : null, reason: hurt ? 'time' : 'draw', wins: [0, hurt ? 1 : 0],
    });
  });
}

test('N4 N21 a ring-out sends both clients the plunge and events before end and updates wins', () => {
  const h = host();
  h.start('barbarian', 'knight');
  const hold = CONFIG.arena.grassRadius - CONFIG.fighter.radius;
  // Build the streak at centre, then follow the Knight to the shore for the powered blow.
  const { combo, swing } = CONFIG.kits.barbarian;
  for (let i = 1; i <= countdown + limit && h.game.fighting; i++) {
    const [a, b] = h.last(0, 'snap').f;
    const charged = a.streak === combo.hits - 1;
    const close = b.x - a.x <= swing.reach + b.radius;
    const goal = charged ? hold - swing.reach : -a.radius;
    h.input(0, i, [a.x < goal ? 1 : 0, 0, 0, close && (!charged || b.x === hold) ? 1 : 0, 0]);
    h.input(1, i, [charged ? 1 : b.x > b.radius ? -1 : 0, 0, Math.PI, 0, 0]);
    h.advance();
  }
  for (const id of [0, 1]) {
    const [snap, end, room] = h.all(id).slice(-3);
    assert.equal(snap.t, 'snap');
    const loser = snap.f[1];
    assert.equal(loser.alive, false);
    assert.equal(loser.inWater, true);
    assert.ok(loser.health > 0);
    const lastHit = h.events(id).filter(e => e.type === 'hit').at(-1);
    assert.equal(lastHit.x, hold);
    assert.equal(lastHit.power, combo.damageFactor);
    assert.equal(lastHit.damage, CONFIG.classes.barbarian.baseDamage * combo.damageFactor);
    assert.equal(lastHit.targetArmor, loser.armor);
    assert.equal(lastHit.targetHealth, loser.health);
    assert.deepEqual(snap.ev.slice(-3), [
      { type: 'splash', tick: snap.k, id: 1, x: loser.x, y: loser.y },
      { type: 'defeat', tick: snap.k, id: 1 },
      { type: 'result', tick: snap.k, winnerId: 0, reason: 'ringout' },
    ]);
    assert.deepEqual(loser.knockback, { dirX: 1, dirY: 0, k: 0, total: ticks(CONFIG.water.plungeTime),
      distance: CONFIG.arena.grassRadius + CONFIG.arena.waterWidth / 2 - loser.x });
    assert.deepEqual(end, { t: 'end', winner: 0, reason: 'ringout', wins: [1, 0] });
    assert.deepEqual(room.seats.map(s => s.wins), [1, 0]);
  }
});
