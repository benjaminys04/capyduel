import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { createCanvas } from '@napi-rs/canvas';
import { CONFIG } from '../../src/config.js';
import { createDuel, ticks } from '../../src/core/sim.js';
import { createOnline } from '../../src/client/online.js';
import { drawDummy, DUMMY_METRICS } from '../../src/render/dummy.js';
import { CONFIG as ALT } from '../fixtures/alt-config.js';

const host = { name: 'Hazel', classId: 'knight', ready: false, wins: 0 };
const guest = { name: 'Biscuit', classId: 'barbarian', ready: false, wins: 0 };
const room = { t: 'room', code: 'ABCDE', kind: 'friend', phase: 'open', round: 0, you: 0, seats: [host, guest] };
const start = { t: 'start', round: 1, you: 0, players: room.seats };

function online(config = CONFIG, you = 0, seats = room.seats) {
  const page = { visible: true, time: 0 };
  const events = [];
  let receive;
  const game = createOnline({
    config, visible: () => page.visible, now: () => page.time,
    input: { reset() {}, release() {} }, show() {}, notify() {},
    debug: { record(list) { events.push(...list); }, clearEvents() { events.length = 0; } },
    openSocket(path, handlers) {
      receive = handlers.message;
      return { status: 'open', send() {}, close() {} };
    },
  });
  game.start('friend', { ...room.seats[you] });
  receive({ ...room, you: null, seats: [null, null] });
  receive({ ...room, you, seats });
  return { game, receive, page, events };
}

function snap(k = 0, players = room.seats) {
  const state = createDuel({ fighters: players });
  return {
    t: 'snap', k, q: 1, ack: 0, cd: Math.max(0, state.countdownLeft - k),
    tl: ticks(CONFIG.duel.timeLimit), f: state.fighters, in: [null, null], ev: [],
  };
}

function bars({ classId, health, maxHealth, armor, maxArmor }) {
  return { classId, health, maxHealth, armor, maxArmor };
}

function fresh({ classId }, config) {
  const { maxHealth, armor } = config.classes[classId];
  return { classId, health: maxHealth, maxHealth, armor, maxArmor: armor };
}

for (const you of [0, 1]) {
  test('result picks hide and restore Knight armor for view().' + (you ? 'foe' : 'me') + ' until rematch', () => {
    const { game, receive, page } = online(CONFIG, you);
    function check(first, second) {
      const { me, foe } = game.view();
      assert.deepEqual((you ? [foe, me] : [me, foe]).map(bars), [first, second]);
    }
    check(fresh(host, CONFIG), fresh(guest, CONFIG));
    receive({ ...start, you });
    receive(snap());
    const final = snap(ticks(CONFIG.duel.countdown) + ticks(CONFIG.duel.timeLimit));
    final.tl = 0;
    final.f[0].armor -= CONFIG.classes.barbarian.baseDamage;
    final.f[1].health -= CONFIG.classes.knight.baseDamage;
    const [knight, barbarian] = final.f.map(bars);
    receive(final);
    receive({ t: 'end', winner: 1, reason: 'time', wins: [0, 1] });
    page.time += CONFIG.duel.resultDelay * 1000;
    assert.equal(game.view().phase, 'result');
    const original = [host, { ...guest, wins: 1 }];
    const swapped = original.map((seat, i) => ({ ...seat, classId: original[1 - i].classId }));
    function pick(seats) {
      game.pick(seats[you].classId);
      receive({ ...room, round: 1, seats, you });
      assert.equal(game.view().phase, 'result');
    }
    check(knight, barbarian);
    const changedKnight = { ...knight, classId: 'barbarian', armor: 0, maxArmor: 0 };
    pick([swapped[0], original[1]]);
    check(changedKnight, barbarian);
    pick(swapped);
    check(changedKnight, { ...barbarian, classId: 'knight', armor: 0, maxArmor: 0 });
    pick(original);
    check(knight, barbarian);
    pick(swapped);
    game.rematch();
    receive({ ...start, round: 2, players: swapped, you });
    check(fresh(swapped[0], CONFIG), fresh(swapped[1], CONFIG));
    receive(snap(0, swapped));
    check(fresh(swapped[0], CONFIG), fresh(swapped[1], CONFIG));
  });
}

test('waiting bars use the supplied health and armor before any snapshot', () => {
  const { game, receive } = online(ALT, 0, [host, null]);
  assert.deepEqual(bars(game.view().me), fresh(host, ALT));
  receive(room);
  assert.deepEqual(bars(game.view().foe), fresh(guest, ALT));
  receive(start);
  assert.deepEqual(bars(game.view().me), fresh(host, ALT));
  assert.deepEqual(bars(game.view().foe), fresh(guest, ALT));
});

for (const phase of ['room', 'start']) {
  test('idle fighters use the supplied health and armor after ' + phase, () => {
    const { game, receive } = online(ALT);
    if (phase === 'start') receive(start);
    assert.deepEqual(game.sample(0, 0).map(item => bars(item.body)), room.seats.map(seat => fresh(seat, ALT)));
  });
}

function hiddenFight() {
  const app = online();
  app.receive(start);
  app.receive(snap(ticks(CONFIG.duel.countdown)));
  app.page.visible = false;
  app.game.visibility();
  return app;
}

// Sparks and dust are drawn but aren't exposed by effects.snapshot(). Sample the
// impact and ground separately, below the floating text and without any fighters.
function particles(effects, target) {
  function painted(draw) {
    const ctx = createCanvas(120, 120).getContext('2d');
    ctx.translate(60 - target.x, 80 - target.y);
    draw(ctx);
    return ctx.getImageData(0, 0, 120, 120).data.some(Boolean);
  }
  return {
    sparks: painted(ctx => effects.foreground(ctx, 0)),
    dust: painted(ctx => effects.ground(ctx, [], 0)),
  };
}

test('hidden hits and rolls update bars and debug events, effects resume on the first visible snapshot', () => {
  const { game, receive, page, events } = hiddenFight();
  const expected = [];
  const fighters = snap().f;
  let tick = ticks(CONFIG.duel.countdown);
  function hit(id, roll) {
    const target = fighters[id];
    const { classId, baseDamage: damage } = fighters[1 - id];
    const absorbed = Math.min(target.armor, damage);
    target.armor -= absorbed;
    target.health -= damage - absorbed;
    tick += ticks(CONFIG.kits[classId].swing.cooldown);
    const msg = { ...snap(tick), f: structuredClone(fighters) };
    if (roll) msg.ev.push({ type: 'roll', tick, id, angle: target.aim });
    msg.ev.push({ type: 'hit', tick, targetId: id, attackerId: 1 - id, x: target.x, y: target.y,
      damage, absorbed, targetArmor: target.armor, targetHealth: target.health });
    expected.push(...structuredClone(msg.ev));
    receive(msg);
    assert.deepEqual(events, expected);
    assert.deepEqual([bars(game.view().me), bars(game.view().foe)], fighters.map(bars));
    const numbers = game.effects.snapshot().numbers.map(n => [n.value, n.absorbed]);
    assert.deepEqual({ numbers, ...particles(game.effects, target) }, {
      numbers: page.visible ? [[damage, absorbed]] : [], sparks: page.visible, dust: page.visible && roll,
    });
  }
  hit(0, true);
  hit(0, false);
  page.visible = true;
  game.visibility();
  assert.deepEqual(game.effects.snapshot().numbers, []);
  hit(1, true);
});

test('a splash is recorded while hidden and drawn only when received visibly', () => {
  for (const visible of [false, true]) {
    const { game, receive, page, events } = hiddenFight();
    if (visible) {
      page.visible = true;
      game.visibility();
    }
    const msg = snap(ticks(CONFIG.duel.countdown) + 1);
    const x = CONFIG.arena.grassRadius + 1;
    Object.assign(msg.f[1], { x, alive: false, inWater: true, defeatedAtTick: msg.k });
    msg.ev.push({ type: 'splash', tick: msg.k, id: 1, x, y: 0 }, { type: 'defeat', tick: msg.k, id: 1 });
    receive(msg);
    assert.deepEqual(events, msg.ev);
    assert.equal(game.effects.snapshot().splashes.length, visible ? 1 : 0);
  }
});

// The renderer imports CONFIG at module load. Redirect just this fresh copy's
// config import, leaving the default renderer and the fixture's own imports alone.
async function alternateDummy() {
  const url = new URL('../../src/render/dummy.js?alternate', import.meta.url);
  const fixture = new URL('../fixtures/alt-config.js', import.meta.url);
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL === url.href && specifier === '../config.js') return next(fixture.href, context);
      return next(specifier, context);
    },
  });
  try {
    return (await import(url.href)).drawDummy;
  } finally {
    hook.deregister();
  }
}

function props(draw, armor) {
  const { left, top, right, bottom } = DUMMY_METRICS.bounds;
  const ctx = createCanvas(right - left, bottom - top).getContext('2d');
  ctx.translate(-left, -top);
  draw(ctx, { armor }, { shadow: false });
  const crop = (x, y, w, h) => Buffer.from(ctx.getImageData(x - left, y - top, w, h).data);
  return { pot: crop(-22, -105, 48, 26), lid: crop(-38, -59, 28, 28) };
}

test('the dummy wears both pot and lid down to its last armor point in either config', async () => {
  const bare = props(drawDummy, 0);
  const full = props(drawDummy, CONFIG.training.dummy.armorOptions.at(-1));
  for (const part of ['pot', 'lid']) assert.ok(!bare[part].equals(full[part]), part + ' must change the drawing');
  for (const [draw, config] of [[drawDummy, CONFIG], [await alternateDummy(), ALT]]) {
    const options = config.training.dummy.armorOptions;
    const mismatches = [];
    for (let armor = Math.max(...options); armor >= 0; armor--) {
      const actual = props(draw, armor);
      const expected = armor > 0 ? full : bare;
      for (const part of ['pot', 'lid']) {
        if (!actual[part].equals(expected[part])) mismatches.push(part + ' at ' + armor);
      }
    }
    assert.deepEqual(mismatches, [], 'unexpected prop pixels with armor options ' + options);
  }
});
