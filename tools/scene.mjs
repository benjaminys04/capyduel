#!/usr/bin/env node
// Preview and check of one arena scene (SPEC 7.9) without a browser, using @napi-rs/canvas.
//
//   node tools/scene.mjs <id> [--out <folder>] [--file <module>]
//
//   id      meadow | bridge | garden | walls. `meadow` is src/render/arena.js; the others are src/render/scenes/<id>.js
//   --out   output folder (default: out/scenes/<id>)
//   --file  a scene module somewhere else (an attempt), in place of the one the id names
//
// It writes the pictures an artist needs to judge a scene, runs the checks of the contract, and measures what the
// two functions that run every frame cost next to the meadow's.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CONFIG } from '../src/config.js';
import { ROOT, newCanvas, savePng } from './sheet.mjs';

const args = process.argv.slice(2);
const flag = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const id = args[0] && !args[0].startsWith('--') ? args[0] : 'meadow';
const outDir = path.resolve(ROOT, flag('--out') ?? `out/scenes/${id}`);
const arena = CONFIG.arena;
const view = { left: -640, top: -360, right: 640, bottom: 360 };
const waterOut = arena.grassRadius + arena.waterWidth;
const float = arena.grassRadius + arena.waterWidth / 2;

async function load(name, file) {
  const target = file ? path.resolve(ROOT, file)
    : name === 'meadow' ? path.join(ROOT, 'src/render/arena.js') : path.join(ROOT, 'src/render/scenes', name + '.js');
  return import(pathToFileURL(target).href + `?t=${Date.now()}`);
}

const scene = await load(id, flag('--file'));
const meadow = await load('meadow');
const capybara = await import(pathToFileURL(path.join(ROOT, 'src/render/capybara.js')).href);

// What the HUD covers, in world units (origin at the middle of the stage), from the screens of the game.
const HUD = {
  desktop: [
    [-625, -345, 265, 175, 'your bar'], [-625, -160, 265, 48, 'Leave'], [-625, 100, 265, 245, 'Controls'],
    [360, -345, 265, 175, 'their bar'], [-48, -355, 96, 38, 'clock'],
  ],
  phone: [
    [-510, -345, 215, 140, 'your bar'], [-510, -195, 215, 60, 'Leave'], [-600, 25, 170, 170, 'stick'],
    [295, -345, 215, 140, 'their bar'], [345, 105, 95, 95, 'roll'], [455, 45, 145, 150, 'swing'], [-38, -355, 76, 30, 'clock'],
  ],
};
// The two places that no HUD covers in a fight, on a desktop and on a phone alike.
const WINDOWS = [[350, -165, 290, 365, 'showcase'], [-640, -108, 290, 204, 'left window']];

function pose(over = {}) {
  return { time: 0.5, facing: 1, aim: 0, move: 0, walkCycle: 0, ...over };
}

function fighters() {
  return [
    { x: -70, y: 12, classId: 'knight', pose: pose() },
    { x: 96, y: -22, classId: 'barbarian', pose: pose({ facing: -1, aim: Math.PI }) },
    { x: float * Math.cos(-0.6), y: float * Math.sin(-0.6), classId: 'knight', pose: pose({ time: 2.3, water: 1, facing: -1, aim: Math.PI }) },
    { x: -(arena.grassRadius - 3), y: 0, classId: 'barbarian', pose: pose() },
  ];
}

// The frame as the game's renderer puts it together (SPEC 6.3).
function paint(ctx, mod, time, bodies = []) {
  mod.drawArenaBase(ctx, arena, view);
  mod.drawArenaWater(ctx, arena, time);
  mod.drawArenaShore(ctx, arena);
  mod.drawArenaLife?.(ctx, arena, time, view);
  const sorted = [...bodies].sort((a, b) => a.y - b.y);
  for (const pass of [true, false]) {
    for (const body of sorted) {
      ctx.save();
      ctx.translate(body.x, body.y);
      if (pass) capybara.drawFighterShadow(ctx, body.pose);
      else capybara.drawFighter(ctx, body.classId, body.pose, { shadow: false });
      ctx.restore();
    }
  }
}

function stage(scale = 2) {
  const canvas = newCanvas(1280 * scale, 720 * scale);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 640 * scale, 360 * scale);
  return { canvas, ctx };
}

function boxes(ctx, list, fill, stroke) {
  ctx.save();
  ctx.font = '600 13px Fredoka, sans-serif';
  ctx.textBaseline = 'top';
  for (const [x, y, w, h, label] of list) {
    if (fill) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 14);
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(x, y, w, h);
    }
    ctx.fillStyle = fill ? '#5A3A22' : stroke;
    ctx.fillText(label, x + 8, y + 6);
  }
  ctx.restore();
}

function pictures() {
  const full = stage();
  paint(full.ctx, scene, 1.7, fighters());
  savePng(full.canvas, path.join(outDir, `${id}-full.png`));

  const empty = stage(1);
  paint(empty.ctx, scene, 1.7);
  savePng(empty.canvas, path.join(outDir, `${id}-empty.png`));

  for (const [name, list] of Object.entries(HUD)) {
    const shot = stage(1);
    paint(shot.ctx, scene, 1.7, fighters());
    boxes(shot.ctx, list, 'rgba(255, 246, 227, 0.96)');
    boxes(shot.ctx, WINDOWS, null, '#FF2E88');
    savePng(shot.canvas, path.join(outDir, `${id}-hud-${name}.png`));
  }

  // Under the pale glass of the menu screens (the title and the class choice).
  const title = stage(1);
  paint(title.ctx, scene, 1.7);
  title.ctx.fillStyle = 'rgba(255, 251, 240, 0.74)';
  title.ctx.beginPath();
  title.ctx.roundRect(-628, -350, 1256, 696, 34);
  title.ctx.fill();
  savePng(title.canvas, path.join(outDir, `${id}-title.png`));

  // Four moments, 0.8 s apart, of the two windows: what moves must show here.
  const strip = newCanvas(4 * 580, 365);
  const sctx = strip.getContext('2d');
  for (let i = 0; i < 4; i++) {
    const frame = stage(1);
    paint(frame.ctx, scene, 0.4 + i * 0.8);
    sctx.drawImage(frame.canvas, 640 + 350, 360 - 165, 290, 365, i * 580, 0, 290, 365);
    sctx.drawImage(frame.canvas, 0, 360 - 108, 290, 204, i * 580 + 290, 0, 290, 204);
  }
  savePng(strip, path.join(outDir, `${id}-frames.png`));

  // Close-ups at 3x: the shore of the island, and the showcase.
  const close = newCanvas(900, 900);
  const cctx = close.getContext('2d');
  cctx.setTransform(3, 0, 0, 3, 450 - 3 * 200, 450 - 3 * 60);
  paint(cctx, scene, 1.7, fighters());
  savePng(close, path.join(outDir, `${id}-close-shore.png`));
  const hero = newCanvas(870, 1095);
  const hctx = hero.getContext('2d');
  hctx.setTransform(3, 0, 0, 3, -350 * 3, 165 * 3);
  paint(hctx, scene, 1.7);
  savePng(hero, path.join(outDir, `${id}-close-showcase.png`));
}

function pixels(draw, scale = 1) {
  const canvas = newCanvas(1280 * scale, 720 * scale);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 640 * scale, 360 * scale);
  draw(ctx);
  return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
}

// The share of the pixels that `inside` accepts and that the drawing touched (alpha above a faint trace).
function touched(data, inside) {
  let hits = 0, count = 0;
  for (let y = 0; y < 720; y++) {
    for (let x = 0; x < 1280; x++) {
      const wx = x - 639.5, wy = y - 359.5;
      if (!inside(wx, wy, Math.hypot(wx, wy))) continue;
      count++;
      if (data[(y * 1280 + x) * 4 + 3] > 8) hits++;
    }
  }
  return count ? hits / count : 0;
}

function same(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

// The mean colour of a region, in CIE Lab, so that two regions can be compared the way an eye would.
function meanLab(data, inside) {
  const sum = [0, 0, 0];
  let count = 0;
  for (let y = 0; y < 720; y += 2) {
    for (let x = 0; x < 1280; x += 2) {
      const wx = x - 639.5, wy = y - 359.5;
      if (!inside(wx, wy, Math.hypot(wx, wy))) continue;
      const i = (y * 1280 + x) * 4;
      for (let k = 0; k < 3; k++) {
        const c = data[i + k] / 255;
        sum[k] += c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      }
      count++;
    }
  }
  const [r, g, b] = sum.map(v => v / count);
  const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const fy = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const fz = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function difference(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function contrast(mod) {
  const g = arena.grassRadius;
  const frame = pixels(ctx => { mod.drawArenaBase(ctx, arena, view); mod.drawArenaWater(ctx, arena, 1.7); mod.drawArenaShore(ctx, arena); });
  return difference(meanLab(frame, (x, y, r) => r < g - 8), meanLab(frame, (x, y, r) => r > g + 14 && r < waterOut - 14));
}

function cost(mod) {
  const { ctx } = stage(2);
  const run = () => {
    const start = performance.now();
    for (let i = 0; i < 40; i++) {
      mod.drawArenaWater(ctx, arena, i / 13);
      mod.drawArenaLife?.(ctx, arena, i / 13, view);
      ctx.getImageData(0, 0, 1, 1); // makes the canvas finish the drawing, so that the time is the whole cost
    }
    return (performance.now() - start) / 40;
  };
  run();
  return Array.from({ length: 7 }, run).sort((a, b) => a - b)[3];
}

function checks() {
  const results = [];
  const check = (ok, text) => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${text}`); };
  const g = arena.grassRadius;

  const base = pixels(ctx => scene.drawArenaBase(ctx, arena, view));
  check(touched(base, () => true) === 1, 'drawArenaBase fills the whole view (no see-through pixel)');
  check(same(base, pixels(ctx => scene.drawArenaBase(ctx, arena, view))), 'drawArenaBase paints the same picture every time');

  const water = pixels(ctx => { scene.drawArenaWater(ctx, arena, 0.9); scene.drawArenaWater(ctx, arena, 2.3); });
  check(touched(water, (x, y, r) => r < g - 4) === 0, 'drawArenaWater leaves the island alone');
  check(touched(water, (x, y, r) => r > waterOut + 10) === 0, `drawArenaWater stays inside the ring (r up to ${waterOut + 10})`);
  check(!same(pixels(ctx => scene.drawArenaWater(ctx, arena, 0.9)), pixels(ctx => scene.drawArenaWater(ctx, arena, 1.5))),
    'drawArenaWater moves with time');
  check(same(pixels(ctx => scene.drawArenaWater(ctx, arena, 0.9)), pixels(ctx => scene.drawArenaWater(ctx, arena, 0.9))),
    'drawArenaWater paints the same picture for the same time');

  const shore = pixels(ctx => scene.drawArenaShore(ctx, arena));
  check(touched(shore, x => Math.abs(x) > 361) === 0, 'drawArenaShore stays inside the centre square (|x| up to 360)');
  check(touched(shore, (x, y, r) => r < g + 2) === 0, 'drawArenaShore leaves the island and its rim alone');
  check(touched(shore, (x, y, r) => Math.abs(r - float) < 34) === 0, 'drawArenaShore leaves the floating circle clear (34 wu each side)');

  if (scene.drawArenaLife) {
    const life = pixels(ctx => { for (let i = 0; i < 12; i++) scene.drawArenaLife(ctx, arena, i * 0.37, view); });
    check(touched(life, (x, y, r) => r < waterOut) === 0, `drawArenaLife stays outside the water ring (r from ${waterOut})`);
    check(touched(life, () => true) > 0, 'drawArenaLife draws something');
    check(!same(pixels(ctx => scene.drawArenaLife(ctx, arena, 0.9, view)), pixels(ctx => scene.drawArenaLife(ctx, arena, 1.5, view))),
      'drawArenaLife moves with time');
    check(same(pixels(ctx => scene.drawArenaLife(ctx, arena, 0.9, view)), pixels(ctx => scene.drawArenaLife(ctx, arena, 0.9, view))),
      'drawArenaLife paints the same picture for the same time');
  } else if (id !== 'meadow') check(false, 'drawArenaLife is exported');

  if (id !== 'meadow') check(/^#[0-9a-fA-F]{6}$/.test(scene.EDGE ?? ''), 'EDGE is a colour written as #rrggbb');

  // The floor against the water: the shore must read at a glance.
  const apart = contrast(scene), reference = contrast(meadow);
  check(apart >= 0.7 * reference, `the floor and the water are as far apart in colour as 0.7 of the meadow's ` +
    `(${apart.toFixed(0)} against the meadow's ${reference.toFixed(0)}, CIE Lab distance of the mean colours)`);

  const ours = cost(scene), theirs = cost(meadow);
  check(ours <= 3 * theirs, `the two functions that run every frame cost at most 3 times the meadow's water ` +
    `(${ours.toFixed(2)} ms against ${theirs.toFixed(2)} ms at 2560 x 1440 on the CPU)`);
  return results.every(Boolean);
}

pictures();
const ok = checks();
console.log(ok ? 'All checks pass.' : 'Some checks FAIL.');
process.exitCode = ok ? 0 : 1;
