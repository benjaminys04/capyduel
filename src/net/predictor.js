import { CONFIG } from '../config.js';
import { createDuel, predictStep, ticks } from '../core/sim.js';
import { packFrame, unpackFrame } from './protocol.js';

export function createPredictor({ you, config = CONFIG }) {
  const foe = 1 - you;
  const { extrapolationMax, smoothTime, snapDistance } = config.net;
  const decay = 0.1 ** (1 / ticks(smoothTime, config));
  const pending = [];
  const offsets = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  const positions = new Array(120);
  const errors = [];
  let sequence = 0;
  let zeros = 0;
  let baseTick, opponent, released;
  // An inert, drawable state even before the first reset.
  let state = createDuel({ fighters: Object.keys(config.classes).map(classId => ({ classId })) }, config);

  function restore(snap) {
    baseTick = snap.k;
    state = {
      mode: 'duel', tick: snap.k, fighters: structuredClone(snap.f), dummy: null,
      stats: null, countdownLeft: snap.cd, result: null,
    };
    opponent = snap.in[foe] && unpackFrame(snap.in[foe]);
    released = { moveX: 0, moveY: 0, aim: opponent?.aim ?? state.fighters[foe].aim, attack: false };
    zeros = snap.q === 0 ? zeros + 1 : 0;
  }

  function reset(snap) {
    // Resume within a round without reusing input numbers already sent.
    sequence = snap.k === 0 ? 0 : Math.max(sequence, snap.ack);
    if (snap.k === 0) errors.length = 0;
    pending.length = zeros = 0;
    positions.fill(null);
    for (const offset of offsets) offset.x = offset.y = 0;
    restore(snap);
  }

  function predict(frame) {
    const other = state.tick - baseTick < extrapolationMax ? opponent : released;
    predictStep(state, { [you]: frame, [foe]: other }, config);
    const { x, y } = state.fighters[you];
    positions[state.tick % positions.length] = { tick: state.tick, x, y };
  }

  function snapshot(snap) {
    const at = positions[snap.k % positions.length];
    if (at?.tick === snap.k) {
      errors.push(Math.hypot(at.x - snap.f[you].x, at.y - snap.f[you].y));
      if (errors.length > 600) errors.shift();
    }
    while (pending.length && pending[0].s <= snap.ack) pending.shift();
    const previous = state.fighters;
    restore(snap);
    for (const { frame } of pending) predict(frame);
    for (const [id, offset] of offsets.entries()) {
      offset.x += previous[id].x - state.fighters[id].x;
      offset.y += previous[id].y - state.fighters[id].y;
      if (Math.hypot(offset.x, offset.y) > snapDistance) offset.x = offset.y = 0;
    }
  }

  function tick(frame) {
    let message = null;
    if (frame && !state.result) {
      const s = ++sequence;
      pending.push({ s, frame: { ...frame } });
      message = { s, packed: packFrame(frame) };
      predict(frame);
    } else {
      predictStep(state, {}, config);
    }
    for (const offset of offsets) {
      offset.x *= decay;
      offset.y *= decay;
    }
    return message;
  }

  function finish(result) {
    state.result = { ...result };
    pending.length = zeros = 0;
  }

  function wantsExtraTick() {
    if (zeros < 10) return false;
    zeros = 0;
    return true;
  }

  return {
    reset, snapshot, tick, finish, wantsExtraTick, offsets, errors,
    get state() { return state; },
    get pending() { return pending.length; },
  };
}
