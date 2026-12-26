import { CONFIG } from '../config.js';

const sampleLimit = 36000;

function mean(samples) {
  if (!samples.length) return 0;
  return samples.reduce((sum, value) => sum + value, 0) / samples.length;
}

function p95(samples) {
  if (!samples.length) return 0;
  const sorted = samples.slice().sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * 0.95) - 1];
}

export function installDebug(stage, tags, getOnline, touch, getScene) {
  const history = [];
  const intervals = [];
  const work = [];
  let frames = 0;
  let blendMin = Infinity;
  let blendMax = -Infinity;
  let screen, game;

  function changeScreen(id, controller) {
    screen = id;
    game = controller;
    history.length = 0;
  }

  function record(events) {
    for (const event of events) history.push(event);
    if (history.length > 500) history.splice(0, history.length - 500);
  }

  // blend: how far between two ticks the frame was drawn (SPEC 5.1), for the frames that drew a game.
  function frame(intervalMs, workMs, blend) {
    const index = frames % sampleLimit;
    intervals[index] = intervalMs;
    work[index] = workMs;
    frames++;
    if (blend === undefined) return;
    blendMin = Math.min(blendMin, blend);
    blendMax = Math.max(blendMax, blend);
  }

  function perfReset() {
    frames = 0;
    intervals.length = work.length = 0;
    blendMin = Infinity;
    blendMax = -Infinity;
  }

  function perf() {
    const samples = intervals.filter(value => value !== null);
    const frameMsAvg = mean(samples);
    return {
      frames, fps: frameMsAvg ? 1000 / frameMsAvg : 0,
      frameMsAvg, frameMsP95: p95(samples), workMsAvg: mean(work), workMsP95: p95(work),
      blendMin: blendMin === Infinity ? null : blendMin, blendMax: blendMax === -Infinity ? null : blendMax,
    };
  }

  const hook = Object.freeze({
    version: String(CONFIG.version),
    config: CONFIG,
    screen: () => screen,
    scene: () => getScene(), // the id of the scene the arena is drawn in now (SPEC 7.9)
    state: () => game ? structuredClone(game.state) : null,
    events: () => structuredClone(history),
    fx: () => game ? game.effects.snapshot() : { numbers: [], splashes: [], shake: 0, pips: [], meter: null },
    net: () => structuredClone(getOnline().inspect()),
    lag: ms => getOnline().lag(ms),
    tags: () => structuredClone(tags),
    touch: () => structuredClone(touch.inspect()),
    toWorld: stage.toWorld,
    toClient: stage.toClient,
    perf, perfReset,
  });
  Object.defineProperty(window, '__capy', { value: hook });
  return { changeScreen, record, frame, clearEvents() { history.length = 0; } };
}
