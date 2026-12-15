#!/usr/bin/env node
// Renders the link preview picture, dist/og.jpg (1200 x 630), from the game's own drawing code.
// It is not part of the game: the page never loads it. Other sites read its address from the page's meta tags.
//
//   node tools/og.mjs [--out <file>]
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../src/config.js';
import { STYLE } from '../src/render/style.js';
import { drawArenaBase, drawArenaWater, drawArenaShore, drawFence } from '../src/render/arena.js';
import { drawFighterShadow, drawFighter, demoPose } from '../src/render/capybara.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
GlobalFonts.registerFromPath(path.join(ROOT, 'node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2'), 'Fredoka');

const W = 1200;
const H = 630;
const SCALE = 1.66; // picture pixels per world unit
const CENTER = { x: 0, y: -48 }; // the world point in the middle of the picture
const { ui } = STYLE.palette;

export function renderOg() {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const view = {
    left: CENTER.x - W / 2 / SCALE, right: CENTER.x + W / 2 / SCALE,
    top: CENTER.y - H / 2 / SCALE, bottom: CENTER.y + H / 2 / SCALE,
  };
  const world = () => ctx.setTransform(SCALE, 0, 0, SCALE, W / 2 - CENTER.x * SCALE, H / 2 - CENTER.y * SCALE);
  const arena = CONFIG.arena;

  world();
  drawArenaBase(ctx, arena, view);
  drawArenaWater(ctx, arena, 1.3);
  drawArenaShore(ctx, arena);

  const fighters = [
    { classId: 'knight', x: -104, y: 38, pose: demoPose('swing', 0, { facing: 1, aim: 0, swing: { phase: 'active', t: 0.55, angle: -0.12 } }) },
    { classId: 'barbarian', x: 104, y: 44, pose: demoPose('swing', 0, { facing: -1, aim: Math.PI, swing: { phase: 'windup', t: 0.8, angle: Math.PI } }) },
  ];
  for (const f of fighters) {
    ctx.save();
    ctx.translate(f.x, f.y);
    drawFighterShadow(ctx, f.pose);
    ctx.restore();
  }
  let from = -Infinity;
  for (const f of [...fighters].sort((a, b) => a.y - b.y)) {
    drawFence(ctx, arena, from, f.y);
    ctx.save();
    ctx.translate(f.x, f.y);
    drawFighter(ctx, f.classId, f.pose, { shadow: false });
    ctx.restore();
    from = f.y;
  }
  drawFence(ctx, arena, from, Infinity);

  // Title and tag line.
  ctx.resetTransform();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.font = '700 132px Fredoka';
  ctx.strokeStyle = ui.ink;
  ctx.lineWidth = 26;
  ctx.strokeText('Capy Duel', W / 2, 152);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillText('Capy Duel', W / 2, 160);
  ctx.fillStyle = '#FFF4DC';
  ctx.fillText('Capy Duel', W / 2, 152);

  const line = 'Duel a friend, capybara to capybara  ·  capyduel.com';
  ctx.font = '600 33px Fredoka';
  const tw = ctx.measureText(line).width;
  ctx.fillStyle = ui.ink;
  ctx.beginPath();
  ctx.roundRect(W / 2 - tw / 2 - 28, H - 86, tw + 56, 58, 29);
  ctx.fill();
  ctx.fillStyle = '#FFF4DC';
  ctx.fillText(line, W / 2, H - 46);
  return canvas;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const out = path.resolve(ROOT, args.includes('--out') ? args[args.indexOf('--out') + 1] : 'dist/og.jpg');
  mkdirSync(path.dirname(out), { recursive: true });
  // JPEG keeps the file near 150 KB; some chat apps skip preview pictures above 300 to 600 KB.
  const data = out.endsWith('.png') ? renderOg().toBuffer('image/png') : renderOg().toBuffer('image/jpeg', 90);
  writeFileSync(out, data);
  console.log(`wrote ${path.relative(ROOT, out)}  ${W}x${H}  ${(data.length / 1024).toFixed(1)} KB`);
}
