#!/usr/bin/env node
// Frame strips of the real game, for the look review (SPEC 10.5): the built page is played in headless Chrome with
// the browser clock stepped by hand, one screenshot per rendered frame, tiled into contact sheets.
//
//   node tools/frames.mjs [--file <html>] [--out <folder>] [--classes knight,barbarian] [--only swing-right,walk] [--zoom 1]
//
//   --zoom   size of a frame in the sheet, in sheet pixels per CSS pixel (default 0.75; the screenshots hold 2)
//
// Needs a real browser: run it outside the command sandbox. Always headless.
// Sheets (per class): idle, walk, swing-right, swing-up, swing-down, swing-left, hit-dummy, break, reset,
// and from the class select cards: card-hit, card-defeat.
import { chromium } from 'playwright';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './build.mjs';
import { CONFIG } from '../src/config.js';

const args = process.argv.slice(2);
const flag = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
const file = path.resolve(ROOT, flag('file') || 'capy-duel-demo.html');
const outDir = path.resolve(ROOT, flag('out') || 'out/frames');
const classes = (flag('classes') || 'knight,barbarian').split(',');
const only = flag('only') ? new Set(flag('only').split(',')) : null;
const zoom = Number(flag('zoom') || 0.75);
mkdirSync(outDir, { recursive: true });

const FRAME = 1000 / 60;
const tid = (id) => `[data-testid="${id}"]`;
const TOUCH = CONFIG.fighter.radius + CONFIG.training.dummy.radius;

const browser = await chromium.launch({ channel: 'chrome', headless: true });

async function openGame(classId) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.clock.install({ time: 0 });
  await page.goto(pathToFileURL(file).href);
  // Freeze the page's clock: from here on time moves only when step() moves it, one display frame at a time
  // (an installed clock that is not paused keeps running while a screenshot is taken).
  await page.clock.pauseAt(1200);
  const step = async (n = 1) => {
    for (let i = 0; i < n; i += 1) await page.clock.runFor(FRAME);
  };
  await step(20);
  const state = () => page.evaluate(() => window.__capy.state());
  const toClient = (x, y) => page.evaluate(([wx, wy]) => window.__capy.toClient(wx, wy), [x, y]);
  const aimAt = async (x, y) => {
    const p = await toClient(x, y);
    await page.mouse.move(p.x, p.y);
    await step(2);
  };
  async function walkTo(x, y, tol = 5) {
    const keys = { KeyA: false, KeyD: false, KeyW: false, KeyS: false };
    const set = async (key, down) => {
      if (keys[key] === down) return;
      keys[key] = down;
      await (down ? page.keyboard.down(key) : page.keyboard.up(key));
    };
    for (let guard = 0; guard < 900; guard += 1) {
      const f = (await state()).fighters[0];
      const dx = x - f.x;
      const dy = y - f.y;
      if (Math.abs(dx) <= tol && Math.abs(dy) <= tol) break;
      await set('KeyD', dx > tol);
      await set('KeyA', dx < -tol);
      await set('KeyS', dy > tol);
      await set('KeyW', dy < -tol);
      await step(1);
    }
    for (const key of Object.keys(keys)) await set(key, false);
    await step(30); // let the walk blend settle
  }
  // One screenshot per `every` stepped frames, cropped to a world rectangle, tiled into a sheet.
  async function strip(name, { frames, every = 1, world, columns = 8, label = '' }) {
    if (only && !only.has(name)) return;
    const a = await toClient(world[0], world[1]);
    const b = await toClient(world[2], world[3]);
    const clip = { x: Math.round(a.x), y: Math.round(a.y), width: Math.round(b.x - a.x), height: Math.round(b.y - a.y) };
    const shots = [];
    for (let i = 0; i < frames; i += 1) {
      shots.push({ png: await page.screenshot({ clip }), tick: await page.evaluate(() => (window.__capy.state() ? window.__capy.state().tick : null)) });
      await step(every);
    }
    await tile(`${classId}-${name}`, shots, clip, columns, `${classId}: ${name}${label ? ` (${label})` : ''}; every ${every === 1 ? '' : `${every}${every === 2 ? 'nd' : 'th'} `}frame at 60 per second, left to right, top to bottom`);
  }
  return { page, context, step, state, toClient, aimAt, walkTo, strip, errors };
}

async function tile(name, shots, clip, columns, title) {
  const w = Math.round(clip.width * zoom);
  const h = Math.round(clip.height * zoom);
  const rows = Math.ceil(shots.length / columns);
  const canvas = createCanvas(columns * w, rows * h + 44);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#2b1d12';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff6e3';
  ctx.font = '18px sans-serif';
  ctx.fillText(title, 12, 28);
  for (let i = 0; i < shots.length; i += 1) {
    const img = await loadImage(shots[i].png);
    const x = (i % columns) * w;
    const y = 44 + Math.floor(i / columns) * h;
    ctx.drawImage(img, x, y, w, h);
    ctx.strokeStyle = 'rgba(43,29,18,0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    ctx.fillStyle = 'rgba(43,29,18,0.7)';
    ctx.fillRect(x + 3, y + 3, 58, 19);
    ctx.fillStyle = '#fff6e3';
    ctx.font = '13px sans-serif';
    ctx.fillText(shots[i].tick === null ? `#${i}` : `t ${shots[i].tick}`, x + 8, y + 17);
  }
  const out = path.join(outDir, `${name}.png`);
  writeFileSync(out, canvas.toBuffer('image/png'));
  console.log(`wrote ${path.relative(ROOT, out)}  ${canvas.width}x${canvas.height}`);
}

const problems = [];
for (const classId of classes) {
  const g = await openGame(classId);
  const { page, step } = g;

  // Class select: the hit and defeat previews on the card (the player is never hit in Training).
  await page.click(tid('btn-mode-training'));
  await step(3);
  await page.click(tid(`card-${classId}`));
  await step(3);
  const card = await page.locator(tid(`card-${classId}`)).boundingBox();
  const cardWorld = await page.evaluate(([x, y, w, h]) => {
    const a = window.__capy.toWorld(x, y);
    const b = window.__capy.toWorld(x + w, y + h * 0.6);
    return [a.x, a.y, b.x, b.y];
  }, [card.x, card.y, card.width, card.height]);
  for (const anim of ['hit', 'defeat']) {
    await page.click(`${tid(`card-${classId}`)} ${tid(`preview-${anim}`)}`);
    await g.strip(`card-${anim}`, { frames: anim === 'defeat' ? 36 : 20, every: 2, world: cardWorld, columns: 6, label: 'class card preview' });
  }
  await page.click(tid('btn-start'));
  await step(5);

  const spawn = CONFIG.training.playerSpawn;
  const near = [spawn.x - 110, spawn.y - 130, spawn.x + 130, spawn.y + 70];
  await g.aimAt(0, 0);
  await g.strip('idle', { frames: 30, every: 5, world: near, label: 'standing, aiming at the dummy' });

  // Walk: right, then left.
  await g.walkTo(-200, 110);
  await g.aimAt(200, 110);
  await page.keyboard.down('KeyD');
  await step(12);
  await g.strip('walk', { frames: 30, every: 2, world: [-230, -20, 130, 180], columns: 5, label: 'walking right, camera fixed' });
  await page.keyboard.up('KeyD');
  await g.aimAt(-260, 110);
  await page.keyboard.down('KeyA');
  await step(12);
  await g.strip('walk-left', { frames: 30, every: 2, world: [-230, -20, 130, 180], columns: 5, label: 'walking left, camera fixed' });
  await page.keyboard.up('KeyA');

  // Swings in four directions, away from the dummy except the first. Every walk keeps clear of the dummy.
  await g.walkTo(-200, 110);
  await g.walkTo(-(TOUCH + 28), 0);
  const f0 = (await g.state()).fighters[0];
  const dirs = [
    ['swing-right', f0.x + 80, f0.y, 'hitting the dummy'],
  ];
  for (const [name, ax, ay, label] of dirs) {
    await g.aimAt(ax, ay);
    await page.mouse.down();
    await step(1);
    await page.mouse.up();
    await g.strip(name, { frames: 40, every: 1, world: [f0.x - 100, f0.y - 135, f0.x + 190, f0.y + 85], label });
    await step(40);
  }
  await g.walkTo(-150, 80);
  const f1 = (await g.state()).fighters[0];
  for (const [name, dx, dy] of [['swing-up', 0, -90], ['swing-down', 0, 90], ['swing-left', -90, 0]]) {
    await g.aimAt(f1.x + dx, f1.y + dy);
    await page.mouse.down();
    await step(1);
    await page.mouse.up();
    await g.strip(name, { frames: 40, every: 1, world: [f1.x - 135, f1.y - 140, f1.x + 135, f1.y + 110] });
    await step(40);
  }

  // Break and reset of the dummy.
  await g.walkTo(-(TOUCH + 28), 0);
  await g.aimAt(0, 0);
  await page.mouse.down();
  for (let guard = 0; guard < 1200; guard += 1) {
    const s = await g.state();
    const { combo } = CONFIG.kits[classId];
    const power = combo && s.fighters[0].streak === combo.hits - 1 ? combo.damageFactor : 1;
    const damage = CONFIG.classes[classId].baseDamage * power;
    if (s.dummy.health + s.dummy.armor <= damage && s.fighters[0].swing.phase === 'windup') break;
    await step(1);
  }
  const scene = [-(TOUCH + 28) - 100, -140, 110, 90];
  await g.strip('break', { frames: 40, every: 2, world: scene, label: 'the blow that breaks the dummy' });
  await page.mouse.up();
  for (let guard = 0; guard < 400; guard += 1) {
    const s = await g.state();
    if (s.dummy.broken && s.dummy.resetLeft <= 6) break;
    await step(1);
  }
  await g.strip('reset', { frames: 30, every: 2, world: scene, label: 'the dummy comes back' });

  if (g.errors.length) problems.push(`${classId}: ${g.errors.slice(0, 3).join(' | ')}`);
  await g.context.close();
}
await browser.close();
if (problems.length) {
  console.error(`page errors:\n  ${problems.join('\n  ')}`);
  process.exitCode = 1;
}
