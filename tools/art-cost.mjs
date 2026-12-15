// Draw cost of the fighter art in Node (CPU canvas): milliseconds per fighter draw, averaged over a pose mix.
//   node tools/art-cost.mjs [--dir src/render]
import { createCanvas } from '@napi-rs/canvas';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const args = process.argv.slice(2);
const i = args.indexOf('--dir');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const art = await import(pathToFileURL(path.resolve(ROOT, i >= 0 ? args[i + 1] : 'src/render', 'capybara.js')).href);
const canvas = createCanvas(640, 520);
const ctx = canvas.getContext('2d');
const poses = [];
for (let k = 0; k < 60; k++) {
  const time = k / 20;
  poses.push({ time, facing: 1, aim: 0.3 * Math.sin(k), move: 0, walkCycle: 0 });
  poses.push({ time, facing: -1, aim: Math.PI, move: 1, walkCycle: (k / 12) % 1 });
  poses.push({ time, facing: 1, aim: 0, swing: { phase: ['windup', 'active', 'recover'][k % 3], t: (k % 10) / 10, angle: 0 } });
}
for (const classId of ['knight', 'barbarian']) {
  const run = () => {
    const start = performance.now();
    for (const pose of poses) {
      ctx.setTransform(2, 0, 0, 2, 320, 400);
      art.drawFighterShadow(ctx, pose);
      art.drawFighter(ctx, classId, pose, { shadow: false });
    }
    return (performance.now() - start) / poses.length;
  };
  run();
  const samples = Array.from({ length: 7 }, run).sort((a, b) => a - b);
  console.log(`${classId}: ${samples[3].toFixed(3)} ms per draw (median of 7 runs of ${poses.length} draws at scale 2)`);
}
