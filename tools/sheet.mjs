#!/usr/bin/env node
// Renders art pose sheets to PNG without a browser, using @napi-rs/canvas (same Skia engine as Chrome).
//
//   node tools/sheet.mjs <set> [--dir <render dir>] [--out <folder>] [--tag <prefix>]
//
//   set     fighters | dummy | arena | all            (default: all)
//   --dir   folder holding capybara.js, dummy.js, arena.js (default: src/render).
//           A file missing from --dir is taken from src/render instead.
//   --out   output folder (default: out)
//   --tag   file name prefix (default: none)
//
// Also usable as a library: import { renderGrid, loadArt, newCanvas, savePng } from './sheet.mjs'.
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FONT_FILE = path.join(ROOT, 'node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2');
try {
  GlobalFonts.registerFromPath(FONT_FILE, 'Fredoka');
} catch {
  /* labels fall back to a system font */
}

const GRASS = '#8CCB5E';
const D2R = Math.PI / 180;

export function newCanvas(w, h) {
  return createCanvas(Math.round(w), Math.round(h));
}

export function savePng(canvas, file) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, canvas.toBuffer('image/png'));
  console.log(`wrote ${path.relative(ROOT, file)}  ${canvas.width}x${canvas.height}`);
  return file;
}

export async function loadArt(dir = 'src/render') {
  const base = path.isAbsolute(dir) ? dir : path.join(ROOT, dir);
  const fallback = path.join(ROOT, 'src/render');
  const load = async (name) => {
    const file = existsSync(path.join(base, name)) ? path.join(base, name) : path.join(fallback, name);
    const mod = await import(pathToFileURL(file).href + `?t=${Date.now()}`);
    return { mod, file: path.relative(ROOT, file) };
  };
  const [capybara, dummy, arena, config] = await Promise.all([
    load('capybara.js'),
    load('dummy.js'),
    load('arena.js'),
    import(pathToFileURL(path.join(ROOT, 'src/config.js')).href),
  ]);
  return { capybara: capybara.mod, dummy: dummy.mod, arena: arena.mod, CONFIG: config.CONFIG, files: { capybara: capybara.file, dummy: dummy.file, arena: arena.file } };
}

// cells: [{ label, draw(ctx) }]. draw() runs with the origin at the cell's ground point, scaled by `scale`.
export function renderGrid(cells, { cols = 4, cellW = 320, cellH = 280, originX = 0.5, originY = 0.78, scale = 2, bg = GRASS, title = '', guide = null } = {}) {
  const rows = Math.ceil(cells.length / cols);
  const head = title ? 34 : 0;
  const canvas = newCanvas(cols * cellW, rows * cellH + head);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (title) {
    ctx.fillStyle = 'rgba(40,30,20,0.85)';
    ctx.font = '600 18px Fredoka, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 12, head / 2);
  }
  cells.forEach((cell, i) => {
    const cx = (i % cols) * cellW;
    const cy = head + Math.floor(i / cols) * cellH;
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx, cy, cellW, cellH);
    ctx.clip();
    ctx.fillStyle = (i + Math.floor(i / cols)) % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(cx, cy, cellW, cellH);
    ctx.translate(cx + cellW * originX, cy + cellH * originY);
    ctx.scale(scale, scale);
    if (guide) guide(ctx, cell);
    ctx.save();
    cell.draw(ctx);
    ctx.restore();
    ctx.restore();
    ctx.fillStyle = 'rgba(40,30,20,0.8)';
    ctx.font = '500 13px Fredoka, sans-serif';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(cell.label, cx + 8, cy + cellH - 8);
  });
  return canvas;
}

// Thin guides: the collision circle on the ground and, when the cell asks for it, the true 90 degree hit arc.
function fighterGuide(CONFIG) {
  return (ctx, cell) => {
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 0.75;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(0, 0, cell.radius ?? CONFIG.fighter.radius, 0, Math.PI * 2);
    ctx.stroke();
    if (cell.arc !== undefined) {
      const half = (CONFIG.swing.arcDegrees / 2) * D2R;
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, CONFIG.swing.reach, cell.arc - half, cell.arc + half);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
  };
}

const basePose = (over = {}) => ({ time: 0, facing: 1, aim: 0, move: 0, walkCycle: 0, swing: null, hit: 0, hitAngle: 0, flash: 0, defeat: 0, telegraph: 0, ...over });

function fighterSheets(art, outDir, tag) {
  const { drawFighter } = art.capybara;
  const guide = fighterGuide(art.CONFIG);
  const files = [];
  for (const cls of ['knight', 'barbarian']) {
    const cell = (label, pose, extra = {}) => ({ label: `${cls}: ${label}`, draw: (ctx) => drawFighter(ctx, cls, basePose(pose)), ...extra });

    const move = [
      cell('idle t=0', { time: 0 }),
      cell('idle t=0.8', { time: 0.8 }),
      cell('idle t=1.6', { time: 1.6 }),
      cell('idle t=3.5 (blink or ear flick)', { time: 3.5 }),
      cell('walk 0.00', { time: 0.0, move: 1, walkCycle: 0 }),
      cell('walk 0.25', { time: 0.12, move: 1, walkCycle: 0.25 }),
      cell('walk 0.50', { time: 0.25, move: 1, walkCycle: 0.5 }),
      cell('walk 0.75', { time: 0.37, move: 1, walkCycle: 0.75 }),
    ];
    files.push(savePng(renderGrid(move, { cols: 4, guide, title: `${cls}: idle and walk (scale 2, facing right)` }), path.join(outDir, `${tag}fighters-${cls}-move.png`)));

    const sw = (phase, t) => cell(`swing ${phase} t=${t}`, { time: 1, swing: { phase, t, angle: 0 } }, { arc: 0 });
    const swing = [sw('windup', 0), sw('windup', 0.5), sw('windup', 1), sw('active', 0), sw('active', 0.33), sw('active', 0.66), sw('active', 1), sw('recover', 0.2), sw('recover', 0.6), sw('recover', 1)];
    files.push(savePng(renderGrid(swing, { cols: 5, cellW: 330, cellH: 300, originX: 0.42, guide, title: `${cls}: swing, aim right. The dashed wedge is the true 90 degree hit arc (reach 86)` }), path.join(outDir, `${tag}fighters-${cls}-swing.png`)));

    const hd = [
      cell('hit=1.0 (blow travels left)', { time: 2, hit: 1, hitAngle: Math.PI, flash: 0 }),
      cell('hit=0.6', { time: 2.1, hit: 0.6, hitAngle: Math.PI }),
      cell('hit=0.25', { time: 2.2, hit: 0.25, hitAngle: Math.PI }),
      cell('hit=1.0 flash=1.0', { time: 2, hit: 1, hitAngle: Math.PI, flash: 1 }),
      cell('hit=0.8 flash=0.5', { time: 2, hit: 0.8, hitAngle: Math.PI, flash: 0.5 }),
      cell('defeat 0.2', { time: 3, defeat: 0.2 }),
      cell('defeat 0.45', { time: 3.2, defeat: 0.45 }),
      cell('defeat 0.7', { time: 3.4, defeat: 0.7 }),
      cell('defeat 1.0', { time: 3.9, defeat: 1 }),
      cell('defeat 1.0, later', { time: 5.5, defeat: 1 }),
    ];
    files.push(savePng(renderGrid(hd, { cols: 5, cellW: 300, guide, title: `${cls}: hit reaction, flash and defeat (scale 2)` }), path.join(outDir, `${tag}fighters-${cls}-hit-defeat.png`)));

    const aimCell = (deg, extra = {}) => {
      const aim = deg * D2R;
      const facing = Math.cos(aim) >= 0 ? 1 : -1;
      return cell(`aim ${deg} deg${extra.swing ? ', swing active 0.5' : ''}`, { time: 1, aim, facing, ...(extra.swing ? { swing: { phase: 'active', t: 0.5, angle: aim } } : {}) }, { arc: aim });
    };
    const aims = [aimCell(0), aimCell(-45), aimCell(-90), aimCell(90), aimCell(135), aimCell(180), aimCell(-135), aimCell(45), aimCell(-90, { swing: true }), aimCell(90, { swing: true }), aimCell(180, { swing: true }), aimCell(-135, { swing: true })];
    files.push(savePng(renderGrid(aims, { cols: 4, cellW: 360, cellH: 340, originY: 0.6, guide, title: `${cls}: aim directions (0 = right, 90 = down). Facing flips for left aims` }), path.join(outDir, `${tag}fighters-${cls}-aim.png`)));
  }

  // Size check: both classes together at the sizes the game uses.
  const sizes = newCanvas(1280, 520);
  const ctx = sizes.getContext('2d');
  ctx.fillStyle = GRASS;
  ctx.fillRect(0, 0, 1280, 520);
  const put = (x, y, s, cls, pose) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    drawFighter(ctx, cls, basePose(pose));
    ctx.restore();
  };
  put(190, 440, 3.2, 'knight', { time: 0.4 });
  put(560, 440, 3.2, 'barbarian', { time: 0.4, facing: -1, aim: Math.PI });
  put(800, 200, 1, 'knight', { time: 0.4 });
  put(900, 200, 1, 'barbarian', { time: 0.4, facing: -1, aim: Math.PI });
  put(1000, 200, 1, 'knight', { time: 0.2, move: 1, walkCycle: 0.3 });
  put(1100, 200, 1, 'barbarian', { time: 1, swing: { phase: 'active', t: 0.5, angle: 0 } });
  put(800, 330, 0.5, 'knight', { time: 0.4 });
  put(860, 330, 0.5, 'barbarian', { time: 0.4, facing: -1, aim: Math.PI });
  put(920, 330, 0.5, 'knight', { time: 1, swing: { phase: 'active', t: 0.5, angle: 0 } });
  put(980, 330, 0.5, 'barbarian', { time: 0.2, move: 1, walkCycle: 0.3 });
  put(820, 470, 1.5, 'knight', { time: 3.9, defeat: 1 });
  put(1010, 470, 1.5, 'barbarian', { time: 3.9, defeat: 1 });
  ctx.fillStyle = 'rgba(40,30,20,0.85)';
  ctx.font = '600 16px Fredoka, sans-serif';
  ctx.fillText('scale 3.2 (title and class select)', 20, 28);
  ctx.fillText('scale 1 (in the arena)', 780, 90);
  ctx.fillText('scale 0.5 (must still be told apart)', 780, 262);
  ctx.fillText('scale 1.5, defeated', 780, 392);
  files.push(savePng(sizes, path.join(outDir, `${tag}fighters-sizes.png`)));
  return files;
}

function dummySheets(art, outDir, tag) {
  const { drawDummy } = art.dummy;
  const guide = fighterGuide(art.CONFIG);
  const radius = art.CONFIG.training.dummy.radius;
  const base = (over = {}) => ({ time: 0, hit: 0, hitAngle: 0, flash: 0, broken: 0, spawn: 1, armor: 0, ...over });
  const cell = (label, pose) => ({ label: `dummy: ${label}`, radius, draw: (ctx) => drawDummy(ctx, base(pose)) });
  const cells = [
    cell('idle, armor 0', {}),
    cell('idle, armor 5', { armor: 5 }),
    cell('hit=1.0 (blow travels right)', { hit: 1, hitAngle: 0 }),
    cell('hit=0.7', { hit: 0.7, hitAngle: 0 }),
    cell('hit=0.4', { hit: 0.4, hitAngle: 0 }),
    cell('hit=1.0 (blow travels left)', { hit: 1, hitAngle: Math.PI }),
    cell('hit=1.0 flash=1.0', { hit: 1, hitAngle: 0, flash: 1 }),
    cell('hit=0.8 flash=0.5, armor 5', { hit: 0.8, hitAngle: 0, flash: 0.5, armor: 5 }),
    cell('broken 0.3', { broken: 0.3 }),
    cell('broken 0.65', { broken: 0.65 }),
    cell('broken 1.0', { broken: 1 }),
    cell('broken 1.0, armor 5', { broken: 1, armor: 5 }),
    cell('spawn 0.15', { spawn: 0.15 }),
    cell('spawn 0.5', { spawn: 0.5 }),
    cell('spawn 0.85', { spawn: 0.85 }),
    cell('spawn 1.0 = idle', { spawn: 1 }),
  ];
  const big = savePng(renderGrid(cells, { cols: 4, guide, title: 'dummy: all states (scale 2)' }), path.join(outDir, `${tag}dummy-states.png`));
  const small = savePng(renderGrid(cells.slice(0, 8), { cols: 8, cellW: 150, cellH: 150, scale: 1, guide, title: 'dummy at scale 1 (in the arena)' }), path.join(outDir, `${tag}dummy-small.png`));
  return [big, small];
}

function drawArenaScene(ctx, art, { time = 0, entities = [] }) {
  const { drawArenaBase, drawArenaWater, drawArenaShore, drawFence } = art.arena;
  const arena = art.CONFIG.arena;
  const view = { left: -640, top: -360, right: 640, bottom: 360 };
  drawArenaBase(ctx, arena, view);
  drawArenaWater(ctx, arena, time);
  drawArenaShore(ctx, arena);
  // Same order as the game's renderer (SPEC 6.3): all shadows, then entities by ground y between fence bands.
  const sorted = [...entities].sort((a, b) => a.y - b.y);
  for (const e of sorted) {
    ctx.save();
    ctx.translate(e.x, e.y);
    e.shadow(ctx);
    ctx.restore();
  }
  let from = -Infinity;
  for (const e of sorted) {
    drawFence(ctx, arena, from, e.y);
    ctx.save();
    ctx.translate(e.x, e.y);
    e.draw(ctx);
    ctx.restore();
    from = e.y;
  }
  drawFence(ctx, arena, from, Infinity);
}

function arenaSheets(art, outDir, tag) {
  const { drawFighter, drawFighterShadow } = art.capybara;
  const { drawDummy, drawDummyShadow } = art.dummy;
  const R = art.CONFIG.arena.grassRadius - art.CONFIG.fighter.radius;
  const fighter = (x, y, cls, over = {}) => {
    const pose = basePose({ time: 0.5, ...over });
    return { x, y, shadow: (ctx) => drawFighterShadow(ctx, pose), draw: (ctx) => drawFighter(ctx, cls, pose, { shadow: false }) };
  };
  const dummy = (x, y, over = {}) => {
    const pose = { time: 0, hit: 0, hitAngle: 0, flash: 0, broken: 0, spawn: 1, armor: 0, ...over };
    return { x, y, shadow: (ctx) => drawDummyShadow(ctx, pose), draw: (ctx) => drawDummy(ctx, pose, { shadow: false }) };
  };
  const scenes = {
    empty: [],
    training: [dummy(0, 0), fighter(-130, 0, 'knight')],
    edges: [dummy(0, 0, { armor: 5 }), fighter(0, -R, 'knight'), fighter(0, R, 'barbarian', { facing: -1, aim: Math.PI }), fighter(-R, 0, 'barbarian'), fighter(R, 0, 'knight', { facing: -1, aim: Math.PI }), fighter(-R * 0.7, R * 0.7, 'knight'), fighter(R * 0.7, -R * 0.7, 'barbarian', { facing: -1, aim: Math.PI })],
  };
  const files = [];
  for (const [name, entities] of Object.entries(scenes)) {
    const canvas = newCanvas(1280, 720);
    const ctx = canvas.getContext('2d');
    ctx.translate(640, 360);
    drawArenaScene(ctx, art, { time: name === 'training' ? 1.7 : 0, entities });
    files.push(savePng(canvas, path.join(outDir, `${tag}arena-${name}.png`)));
  }
  // 2x close-ups of the four edges (fence, water, bank) with the edge fighters in place.
  const crops = { top: [0, -270], bottom: [0, 270], left: [-270, 0], right: [270, 0] };
  for (const [name, [cx, cy]] of Object.entries(crops)) {
    const canvas = newCanvas(1120, 640);
    const ctx = canvas.getContext('2d');
    ctx.translate(560, 320);
    ctx.scale(2, 2);
    ctx.translate(-cx, -cy);
    drawArenaScene(ctx, art, { time: 0.6, entities: scenes.edges });
    files.push(savePng(canvas, path.join(outDir, `${tag}arena-closeup-${name}.png`)));
  }
  return files;
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (name, fallback) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : fallback;
  };
  const set = args[0] && !args[0].startsWith('--') ? args[0] : 'all';
  const outDir = path.resolve(ROOT, opt('out', 'out'));
  const tag = opt('tag', '');
  const art = await loadArt(opt('dir', 'src/render'));
  console.log(`art: ${JSON.stringify(art.files)}`);
  if (set === 'fighters' || set === 'all') fighterSheets(art, outDir, tag);
  if (set === 'dummy' || set === 'all') dummySheets(art, outDir, tag);
  if (set === 'arena' || set === 'all') arenaSheets(art, outDir, tag);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
