import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { createTicker } from '../../server/ticker.js';
import { host } from './helpers.js';

const period = 1000 / CONFIG.tickRate;

function clock() {
  let time = 0;
  let pending = null;
  const ticker = createTicker({
    now: () => time,
    set(fn, delay) {
      assert.equal(pending, null, 'only one outstanding timer');
      assert.ok(Number.isInteger(delay) && delay >= 0);
      pending = { fn, due: time + delay };
      return pending;
    },
    clear(handle) {
      assert.equal(handle, pending);
      pending = null;
    },
  });
  return {
    ticker,
    get due() { return pending?.due; },
    elapse(ms) { time += ms; },
    fire(late = 0) {
      const { fn, due } = pending;
      pending = null;
      time = due + late;
      fn();
    },
  };
}

test('600 calls stay on the fractional grid with a whole millisecond clock', () => {
  const c = clock();
  const calls = [];
  c.elapse(123);
  c.ticker.run(period, now => calls.push(now));
  for (let n = 1; n <= 600; n++) {
    const due = 123 + n * period;
    c.fire();
    assert.equal(calls.length, n);
    assert.ok(calls.at(-1) >= due && calls.at(-1) <= due + 1);
    assert.equal(calls.at(-1), Math.ceil(due));
  }
});

test('late timers and a 40 ms stall each fire once and leave later deadlines on the grid', () => {
  const c = clock();
  const calls = [];
  c.ticker.run(period, now => calls.push(now));
  c.fire(5);
  c.fire();
  c.fire(40);
  assert.deepEqual(calls, [22, 34, 90]);
  assert.equal(c.due, 100);
  c.fire();
  c.fire();
  assert.deepEqual(calls, [22, 34, 90, 100, 117]);
});

test('same period replaces the callback without restarting, including during a slow call', () => {
  const c = clock();
  const calls = [];
  c.ticker.run(period, () => assert.fail('replaced callback'));
  c.elapse(10);
  c.ticker.run(period, now => {
    calls.push(now);
    c.ticker.run(period, next => calls.push(next));
    c.elapse(33); // returns exactly on grid point 3
  });
  c.fire();
  assert.equal(c.due, 67);
  c.fire();
  assert.deepEqual(calls, [17, 67]);
  c.ticker.run(null);
  assert.equal(c.due, undefined);
});

test('switch from idle to fighting to stopped from inside the callback', () => {
  const c = clock();
  const calls = [];
  assert.equal(c.ticker.period, null);
  c.ticker.run(250, now => {
    calls.push(now);
    c.ticker.run(period, next => {
      calls.push(next);
      c.ticker.run(null);
    });
  });
  assert.equal(c.ticker.period, 250);
  c.fire();
  assert.equal(c.ticker.period, period);
  c.fire();
  assert.deepEqual(calls, [250, 267]);
  assert.equal(c.ticker.period, null);
  assert.equal(c.due, undefined);
});

test('callback errors surface with the next timeout already scheduled', () => {
  const c = clock();
  const error = new Error('tick failed');
  c.ticker.run(period, () => { throw error; });
  assert.throws(() => c.fire(), error);
  assert.equal(c.due, 34);
  let called;
  c.ticker.run(period, now => { called = now; });
  c.fire();
  assert.equal(called, 34);
});

function arenaSteps(interval) {
  const c = clock();
  const h = host({ config: { ...CONFIG, duel: { ...CONFIG.duel, countdown: 0 } } });
  h.start();
  const steps = [];
  const duration = 10_000;
  function tick(now) {
    const before = h.last(0, 'snap').k;
    h.tickAt(now);
    steps.push(h.last(0, 'snap').k - before);
    if (steps.length % CONFIG.tickRate === 0) {
      h.ping(0);
      h.ping(1);
    }
    if (!interval) c.ticker.run(period, tick);
  }
  if (interval) {
    for (let now = interval; now <= duration; now += interval) tick(now);
  } else {
    c.ticker.run(period, tick);
    while (c.due <= duration) c.fire();
  }
  assert.ok(h.game.fighting);
  return steps;
}

test('10 s in a real arena gives one step per grid call, unlike fixed 16 or 17 ms intervals', () => {
  assert.deepEqual(arenaSteps(), Array(10 * CONFIG.tickRate).fill(1));
  assert.ok(arenaSteps(16).includes(0));
  assert.ok(arenaSteps(17).includes(2));
});
