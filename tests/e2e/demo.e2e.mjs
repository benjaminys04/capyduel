#!/usr/bin/env node
// End-to-end playtest of the built demo (SPEC.md 10.2, tests D1 to D17).
// A real browser plays the built file from its file:// URL with real keyboard and mouse events.
// The DOM is read through data-testid, the game through window.__capy. Timing is asserted in simulation ticks.
//
//   node tests/e2e/demo.e2e.mjs [--only D5,D6] [--no-build] [--browsers chrome,webkit,firefox] [--file <html>] [--out <folder>]
//
// Needs a real browser: run it outside the command sandbox. Always headless.
// Output: out/e2e/report.md, out/e2e/report.json and screenshots in out/e2e/shots/ (or under --out).
import { chromium, webkit, firefox } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildPage, findExternalReferences, ROOT } from '../../tools/build.mjs';
import { afterHit, damageOf, checkGuide, checkHit, checkTraining, dpsOf } from './armor-checks.mjs';
import { CONFIG } from '../../src/config.js';
import { SCENES } from '../../src/render/scenes.js';
import { CONFIG as ALT } from '../fixtures/alt-config.js';

const args = process.argv.slice(2);
const flag = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
const only = flag('only') ? new Set(flag('only').split(',')) : null;
const browsersWanted = (flag('browsers') || 'chrome,webkit,firefox').split(',');
const outDir = path.resolve(ROOT, flag('out') || 'out/e2e');
const shotDir = path.join(outDir, 'shots');
mkdirSync(shotDir, { recursive: true });

const demoFile = path.resolve(ROOT, flag('file') || 'capy-duel-demo.html');
const altFile = path.join(outDir, 'alt-config-demo.html');
if (!args.includes('--no-build')) {
  if (!flag('file')) await buildPage();
  await buildPage({ config: 'tests/fixtures/alt-config.js', out: altFile });
}
const demoUrl = pathToFileURL(demoFile).href;
const altUrl = pathToFileURL(altFile).href;

const ticksOf = (seconds, config = CONFIG) => Math.max(1, Math.round(seconds * config.tickRate));
const tid = (id) => `[data-testid="${id}"]`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

class Failure extends Error {}
function expect(ok, message) {
  if (!ok) throw new Failure(message);
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// ---------------------------------------------------------------------------------------------------------------
// A page of the game with helpers. Every request, console error and page error is recorded for test D1.
class Game {
  constructor(page, config) {
    this.page = page;
    this.config = config;
    this.requests = [];
    this.failedRequests = [];
    this.consoleErrors = [];
    this.pageErrors = [];
    page.on('request', (r) => {
      if (!r.url().startsWith('data:')) this.requests.push(r.url());
    });
    page.on('requestfailed', (r) => this.failedRequests.push(r.url()));
    page.on('console', (m) => {
      if (m.type() === 'error') this.consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => this.pageErrors.push(e.message));
  }

  static async open(browser, { url = demoUrl, dpr = 1, config = CONFIG, width = 1280, height = 720 } = {}) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
    const offlineFirst = browser.browserType().name() !== 'webkit';
    if (offlineFirst) await context.setOffline(true);
    const page = await context.newPage();
    const game = new Game(page, config);
    game.context = context;
    await page.goto(url);
    if (!offlineFirst) await context.setOffline(true);
    await page.waitForFunction(() => window.__capy && window.__capy.screen() === 'title', null, { timeout: 15000 });
    return game;
  }

  async close() {
    await this.context.close();
  }

  loc(id) {
    return this.page.locator(tid(id));
  }
  async text(id, within) {
    const scope = within ? this.page.locator(`${tid(within)} ${tid(id)}`) : this.loc(id);
    return ((await scope.first().textContent()) || '').trim();
  }
  async pressed(id, within) {
    const scope = within ? this.page.locator(`${tid(within)} ${tid(id)}`) : this.loc(id);
    return scope.first().getAttribute('aria-pressed');
  }
  async click(id, within) {
    const scope = within ? this.page.locator(`${tid(within)} ${tid(id)}`) : this.loc(id);
    await scope.first().click();
  }
  screen() {
    return this.page.evaluate(() => window.__capy.screen());
  }
  state() {
    return this.page.evaluate(() => window.__capy.state());
  }
  events() {
    return this.page.evaluate(() => window.__capy.events());
  }
  async visibleScreens() {
    return this.page.evaluate(() => [...document.querySelectorAll('[data-testid^="screen-"]')].filter((n) => !n.hasAttribute('hidden')).map((n) => n.getAttribute('data-testid')));
  }
  async expectScreen(name, testid) {
    await this.page.waitForFunction((n) => window.__capy.screen() === n, name, { timeout: 5000 }).catch(() => {});
    const now = await this.screen();
    expect(now === name, `expected screen "${name}", the hook says "${now}"`);
    await checkGuide(this.page);
    const visible = await this.visibleScreens();
    expect(visible.length === 1 && visible[0] === testid, `expected exactly ${testid} visible, got [${visible.join(', ')}]`);
  }
  async tick() {
    return this.page.evaluate(() => {
      const s = window.__capy.state();
      return s ? s.tick : null;
    });
  }
  async waitTick(n, timeout = 20000) {
    await this.page.waitForFunction(
      (target) => {
        const s = window.__capy.state();
        return s && s.tick >= target;
      },
      n,
      { timeout },
    );
  }
  async waitTicks(delta, timeout = 20000) {
    const now = await this.tick();
    await this.waitTick(now + delta, timeout);
    return now + delta;
  }
  async toClient(x, y) {
    return this.page.evaluate(([wx, wy]) => window.__capy.toClient(wx, wy), [x, y]);
  }
  async aimAt(x, y) {
    const p = await this.toClient(x, y);
    await this.page.mouse.move(p.x, p.y);
    return p;
  }
  async releaseAll() {
    for (const key of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight']) await this.page.keyboard.up(key);
    await this.page.mouse.up().catch(() => {});
    await this.page.mouse.up({ button: 'right' }).catch(() => {});
  }

  async toTraining(classId = 'knight') {
    if ((await this.screen()) === 'title') await this.click('btn-mode-training');
    await this.expectScreen('classSelect', 'screen-class-select');
    await this.click(`card-${classId}`);
    await this.click('btn-start');
    await this.expectScreen('training', 'screen-training');
    await this.waitTick(2);
  }

  // Walk with WASD until the fighter is within `tol` of (x, y). A small feedback loop, like a player's hands.
  async walkTo(x, y, tol = 7) {
    const keys = { KeyA: false, KeyD: false, KeyW: false, KeyS: false };
    const set = async (key, down) => {
      if (keys[key] === down) return;
      keys[key] = down;
      if (down) await this.page.keyboard.down(key);
      else await this.page.keyboard.up(key);
    };
    const deadline = Date.now() + 15000;
    for (;;) {
      const f = (await this.state()).fighters[0];
      const dx = x - f.x;
      const dy = y - f.y;
      if (Math.abs(dx) <= tol && Math.abs(dy) <= tol) break;
      expect(Date.now() < deadline, `walkTo(${x}, ${y}) timed out at (${f.x.toFixed(1)}, ${f.y.toFixed(1)})`);
      await set('KeyD', dx > tol);
      await set('KeyA', dx < -tol);
      await set('KeyS', dy > tol);
      await set('KeyW', dy < -tol);
    }
    for (const key of Object.keys(keys)) await set(key, false);
    await this.waitTicks(2);
    return (await this.state()).fighters[0];
  }

  hitCount() {
    return this.page.evaluate(() => window.__capy.events().filter((e) => e.type === 'hit').length);
  }
  // Stand in reach of the dummy, aim at it, click once, and return the hit event.
  async strikeDummy({ withSpace = false } = {}) {
    const state = await this.state();
    await this.aimAt(state.dummy.x, state.dummy.y);
    await this.waitTicks(2);
    // Let any swing in progress finish, so this press starts its own swing.
    await this.page.waitForFunction(() => window.__capy.state().fighters[0].swing.phase === 'ready', null, { timeout: 5000 });
    const before = await this.hitCount();
    if (withSpace) {
      await this.page.keyboard.down('Space');
      await this.page.keyboard.up('Space');
    } else {
      await this.page.mouse.down();
      await this.page.mouse.up();
    }
    await this.page.waitForFunction((n) => window.__capy.events().filter((e) => e.type === 'hit').length > n, before, { timeout: 5000 });
    const hits = (await this.events()).filter((e) => e.type === 'hit');
    return hits[hits.length - 1];
  }

  // Records one sample per animation frame, after the game has drawn that frame.
  async startRecorder() {
    await this.page.evaluate(() => {
      const read = (id) => {
        const node = document.querySelector(`[data-testid="${id}"]`);
        return node ? node.textContent.trim() : null;
      };
      window.__rec = { on: true, frames: [] };
      const loop = () => {
        if (!window.__rec.on) return;
        const s = window.__capy.state();
        if (s && s.dummy) {
          const f = s.fighters[0];
          const d = s.dummy;
          window.__rec.frames.push({
            tick: s.tick, x: f.x, y: f.y, vx: f.vx, vy: f.vy, aim: f.aim, phase: f.swing.phase, count: f.swing.count, health: f.health,
            rolling: f.roll.active, rollCount: f.roll.count, rollCd: f.rollCooldownLeft, streak: f.streak, moving: f.moving,
            dx: d.x, dy: d.y, dHealth: d.health, dFlash: d.flashLeft, dLastHit: d.lastHitTick, broken: d.broken, armor: d.armor,
            numbers: window.__capy.fx().numbers.map((n) => ({ value: n.value, x: n.x, y: n.y, power: n.power, absorbed: n.absorbed })),
            shake: window.__capy.fx().shake, meter: window.__capy.fx().meter, pips: window.__capy.fx().pips,
            hudDummy: read('hud-dummy-health'), hudPlayer: read('hud-player-health'), lastHit: read('stat-last-hit'),
            scrollX: window.scrollX, scrollY: window.scrollY, top: document.scrollingElement ? document.scrollingElement.scrollTop : 0,
          });
        }
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
  }
  async stopRecorder() {
    return this.page.evaluate(() => {
      window.__rec.on = false;
      return window.__rec.frames;
    });
  }
  async shot(name) {
    const file = path.join(shotDir, `${name}.png`);
    await this.page.screenshot({ path: file });
    return file;
  }
}

// ---------------------------------------------------------------------------------------------------------------
const results = [];
const allGames = [];
let chrome = null;

// Chrome draws 30 frames a second, not 60, on a laptop that runs on a low battery, and a check that counts frames
// or reads every tick cannot pass then. A failed test measures a blank page and says so.
async function slowFrames() {
  let context;
  try {
    context = await chrome.newContext();
    const page = await context.newPage();
    const fps = await page.evaluate(() => new Promise((done) => {
      let frames = 0;
      const began = performance.now();
      const count = (time) => {
        frames += 1;
        if (time - began >= 500) done(frames / ((time - began) / 1000));
        else requestAnimationFrame(count);
      };
      requestAnimationFrame(count);
    }));
    return fps < 50 ? ` [this browser draws ${Math.round(fps)} frames a second, not 60, as Chrome does on a laptop on a low battery: checks that count frames or read every tick cannot pass, run it again on mains power]` : '';
  } catch {
    return '';
  } finally {
    await context?.close().catch(() => {});
  }
}

async function test(id, title, fn) {
  if (only && !only.has(id)) return;
  const started = Date.now();
  const entry = { id, title, status: 'pass', notes: [], error: null };
  const note = (text) => entry.notes.push(text);
  const games = [];
  const open = async (options) => {
    const game = await Game.open(options && options.browser ? options.browser : chrome, options);
    games.push(game);
    allGames.push({ id, game });
    return game;
  };
  try {
    await fn({ open, note });
  } catch (err) {
    entry.status = 'FAIL';
    entry.error = err instanceof Failure ? err.message : err && err.stack ? err.stack.split('\n').slice(0, 4).join(' | ') : String(err);
    entry.error += await slowFrames();
    for (const game of games) {
      await game.releaseAll().catch(() => {});
      await game.shot(`FAIL-${id}`).catch(() => {});
    }
  }
  for (const game of games) {
    entry.requests = (entry.requests || []).concat(game.requests);
    if (game.consoleErrors.length) note(`console errors: ${game.consoleErrors.slice(0, 3).join(' | ')}`);
    if (game.pageErrors.length) note(`page errors: ${game.pageErrors.slice(0, 3).join(' | ')}`);
    await game.close().catch(() => {});
  }
  entry.ms = Date.now() - started;
  results.push(entry);
  console.log(`${entry.status === 'pass' ? 'PASS' : 'FAIL'}  ${id}  ${title}${entry.error ? `\n      ${entry.error}` : ''}${entry.notes.length ? `\n      ${entry.notes.join('\n      ')}` : ''}`);
}

const [low, high] = CONFIG.training.dummy.armorOptions;
const CLASS_TABLE = Object.fromEntries(Object.values(CONFIG.classes).map(c => [c.id, {
  name: c.name, weapon: c.weapon, health: String(c.maxHealth), damage: String(c.baseDamage), armor: String(c.armor),
}]));
const DAMAGE_TABLE = Object.keys(CONFIG.classes).flatMap(cls =>
  CONFIG.training.dummy.armorOptions.map(armor => [cls, armor, damageOf(cls)]));
// Kit numbers in ticks, per class (SPEC 2.3, 2.6, 2.11). They are tuned, so every expectation is computed from the config.
const kitOf = (cls, config = CONFIG) => {
  const k = config.kits[cls];
  return {
    W: ticksOf(k.swing.windup, config), A: ticksOf(k.swing.active, config), C: ticksOf(k.swing.cooldown, config),
    roll: ticksOf(k.roll.time, config), rollCd: ticksOf(k.roll.cooldown, config), rollDist: k.roll.distance, combo: k.combo,
  };
};
const KIT = { knight: kitOf('knight'), barbarian: kitOf('barbarian') };
const C = Math.max(KIT.knight.C, KIT.barbarian.C); // a wait that covers one whole swing of either class
const ROLL_BUFFER = ticksOf(CONFIG.roll.inputBuffer);
// The damage of consecutive hits of one class on a dummy (SPEC 2.4, 2.13), and the hits that break it.
function hitSeries(cls, armor, count, config = CONFIG, health = config.training.dummy.maxHealth) {
  const { combo } = config.kits[cls];
  const out = [];
  for (let n = 1; n <= count && health > 0; n++) {
    const streak = combo ? n % combo.hits : 0;
    const power = combo && !streak ? combo.damageFactor : 1;
    const next = afterHit(armor, health, damageOf(cls, power, config));
    out.push({ ...next, power, streak });
    armor = next.targetArmor;
    health = next.targetHealth;
  }
  return out;
}
function hitsToBreak(cls, armor, health, config = CONFIG) {
  const hits = hitSeries(cls, armor, 200, config, health);
  expect(hits.at(-1)?.targetHealth === 0, 'test setup: the dummy must break');
  return hits;
}
const FLASH = ticksOf(CONFIG.hit.flashTime);
const RESET = ticksOf(CONFIG.training.dummy.resetDelay);
const LIMIT = CONFIG.arena.grassRadius - CONFIG.fighter.radius;
const TOUCH = CONFIG.fighter.radius + CONFIG.training.dummy.radius;
const STRIKE_X = -(TOUCH + 28); // a spot left of the dummy, well inside reach

// Waits until the state, the toggle and the HUD all show this armor (the UI follows on the next rendered frame).
async function armorShown(game, armor) {
  await game.page
    .waitForFunction(
      (a) => {
        const q = (id) => document.querySelector(`[data-testid="${id}"]`);
        return window.__capy.state().dummy.armor === a && q(`toggle-armor-${a}`).getAttribute('aria-pressed') === 'true' && q('hud-dummy-armor').textContent.trim() === String(a);
      },
      armor,
      { timeout: 3000 },
    )
    .catch(() => {});
  const state = await game.state();
  expect(state.dummy.maxArmor === armor && state.dummy.armor === armor, `the dummy armor is ${state.dummy.armor}, expected ${armor}`);
  expect((await game.pressed(`toggle-armor-${armor}`)) === 'true', `toggle-armor-${armor} is not pressed although the dummy armor is ${armor}`);
  expect((await game.text('hud-dummy-armor')) === String(armor), `hud-dummy-armor shows "${await game.text('hud-dummy-armor')}", expected "${armor}"`);
}
async function setArmor(game, armor) {
  await game.click(`toggle-armor-${armor}`);
  await armorShown(game, armor);
}

// ---------------------------------------------------------------------------------------------------------------
chrome = await chromium.launch({ channel: 'chrome', headless: true });

await test('D2', 'Navigation with the mouse and Esc', async ({ open }) => {
  const g = await open();
  await g.expectScreen('title', 'screen-title');
  expect(await g.page.evaluate(() => window.__capy.version === '6'), 'expected version 6');
  const modes = await g.page.locator('[data-testid^="btn-mode-"]').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid')));
  expect(modes.join(',') === 'btn-mode-quick,btn-mode-friend,btn-mode-training', `the title must list Quick Match, Play a Friend and Training Arena, in that order, got [${modes.join(', ')}]`);
  // Where they stand, in stage px: the three buttons from top to bottom in that order, and the arena picker under them.
  // The two arrive with a short slide (7.10): they are measured where they come to rest.
  await g.page.evaluate(() => Promise.all([...document.querySelectorAll('.modes, [data-testid="arena-picker"]')]
    .flatMap((node) => node.getAnimations()).map((animation) => animation.finished)));
  const title = await g.page.evaluate(() => {
    const ui = document.getElementById('ui').getBoundingClientRect();
    const k = ui.width / 1280;
    const box = (node) => { const b = node.getBoundingClientRect(); return { top: (b.top - ui.top) / k, bottom: (b.bottom - ui.top) / k }; };
    return {
      labels: [...document.querySelectorAll('[data-testid^="btn-mode-"] .mode-label')].map((n) => n.textContent),
      buttons: [...document.querySelectorAll('[data-testid^="btn-mode-"]')].map(box),
      picker: box(document.querySelector('[data-testid="arena-picker"]')),
    };
  });
  expect(title.labels.join(' / ') === 'Quick Match / Play a Friend / Training Arena', `the mode buttons read [${title.labels.join(' / ')}]`);
  expect(title.buttons.every((b, i) => i === 0 || b.top > title.buttons[i - 1].bottom), `the mode buttons must stand one under the other in the listed order: ${JSON.stringify(title.buttons)}`);
  const under = title.picker.top - title.buttons[2].bottom;
  const foot = 720 - title.picker.bottom;
  expect(Math.abs(under - 23) <= 0.5 && Math.abs(foot - 33) <= 0.5, `the arena picker must stand 23 px under the last mode button and 33 px above the foot of the stage, got ${under.toFixed(1)} and ${foot.toFixed(1)}`);
  expect((await g.page.evaluate(() => window.__capy.net())) === null, 'net() must be null before an online mode is chosen');
  expect((await g.state()) === null, 'state() must be null outside an arena');
  await g.click('btn-mode-training');
  await g.expectScreen('classSelect', 'screen-class-select');
  await g.click('btn-back');
  await g.expectScreen('title', 'screen-title');
  await g.click('btn-mode-training');
  await g.expectScreen('classSelect', 'screen-class-select');
  await g.page.keyboard.press('Escape');
  await g.expectScreen('title', 'screen-title');
  await g.click('btn-mode-training');
  await g.click('btn-start');
  await g.expectScreen('training', 'screen-training');
  await g.click('btn-change-class');
  await g.expectScreen('classSelect', 'screen-class-select');
  await g.click('btn-start');
  await g.expectScreen('training', 'screen-training');
  await g.page.keyboard.press('Escape');
  await g.expectScreen('classSelect', 'screen-class-select');
  await g.click('btn-start');
  await g.expectScreen('training', 'screen-training');
  await g.click('btn-menu');
  await g.expectScreen('title', 'screen-title');
  expect((await g.state()) === null, 'state() must be null again on the title');
});

await test('D3', 'Class cards show the locked stats; selection works and survives Change class', async ({ open }) => {
  const g = await open();
  await g.click('btn-mode-training');
  expect((await g.pressed('card-knight')) === 'true' && (await g.pressed('card-barbarian')) === 'false', 'the Knight must be preselected on first use');
  const rule = await g.page.locator('.rule-line > span').allTextContents();
  expect(rule.join(' ') === 'Damage dealt = base damage × hit power · Armor takes hits first. Once it is used up, it is gone', rule.join(' '));
  for (const [cls, want] of Object.entries(CLASS_TABLE)) {
    const got = {
      name: await g.text('class-name', `card-${cls}`),
      weapon: await g.text('class-weapon', `card-${cls}`),
      health: await g.text('class-health', `card-${cls}`),
      damage: await g.text('class-damage', `card-${cls}`),
      armor: await g.text('class-armor', `card-${cls}`),
    };
    expect(JSON.stringify(got) === JSON.stringify(want), `${cls} card shows ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
    for (const anim of ['idle', 'walk', 'swing', 'hit', 'defeat', 'roll']) {
      await g.click(`preview-${anim}`, `card-${cls}`);
      expect((await g.pressed(`preview-${anim}`, `card-${cls}`)) === 'true', `${cls} chip ${anim} must be pressed after a click`);
    }
    // The kit (SPEC 8.1): a style line and five tiles.
    const kit = CONFIG.kits[cls];
    const tile = {};
    for (const id of ['class-style', 'class-swing', 'class-reach', 'class-knockback', 'class-roll', 'class-combo']) {
      expect((await g.page.locator(`${tid(`card-${cls}`)} ${tid(id)}`).count()) === 1, `${cls} card: missing ${id}`);
      tile[id] = await g.text(id, `card-${cls}`);
    }
    expect(tile['class-style'].length >= 20, `${cls} card: the style line is too short to say how the class plays ("${tile['class-style']}")`);
    expect(tile['class-style'].includes('on the run') === (kit.swing.moveFactor === 1), `${cls} card: swing movement does not match its kit`);
    expect(tile['class-swing'].includes(String(kit.swing.cooldown)), `${cls} card: the swing tile "${tile['class-swing']}" must show ${kit.swing.cooldown}`);
    expect(tile['class-roll'].includes(String(kit.roll.time)), `${cls} card: the roll tile "${tile['class-roll']}" must show ${kit.roll.time}`);
    if (kit.combo) expect(tile['class-combo'].includes(String(kit.combo.damageFactor)), `${cls} card: the third-hit tile "${tile['class-combo']}" must show ${kit.combo.damageFactor}`);
    else expect(!/\d/.test(tile['class-combo']), `${cls} card: the third-hit tile "${tile['class-combo']}" must show no number for a class without a combo`);
  }
  const boxes = {};
  for (const cls of ['knight', 'barbarian']) boxes[cls] = await g.loc(`card-${cls}`).boundingBox();
  expect(near(boxes.knight.width, boxes.barbarian.width, 1) && near(boxes.knight.height, boxes.barbarian.height, 1), `the two class cards must be the same size (${JSON.stringify(boxes)})`);
  await g.click('card-barbarian');
  expect((await g.pressed('card-barbarian')) === 'true' && (await g.pressed('card-knight')) === 'false', 'clicking the Barbarian card must select it');
  await g.click('btn-start');
  await g.expectScreen('training', 'screen-training');
  expect((await g.state()).fighters[0].classId === 'barbarian', 'the fighter must be the selected class');
  await g.click('btn-change-class');
  expect((await g.pressed('card-barbarian')) === 'true', 'the selection must survive Change class');
  await g.click('card-knight');
  await g.click('btn-start');
  expect((await g.state()).fighters[0].classId === 'knight', 'the fighter must follow a changed selection');
});

await test('D4', 'Movement: 8 directions on both key sets at the config speed; walking stops at the shore; the dummy is solid', async ({ open, note }) => {
  const g = await open();
  await g.toTraining('knight');
  await g.walkTo(-(LIMIT + TOUCH) / 2, 0);
  const R2 = Math.SQRT1_2;
  const dirs = [
    [['KeyD'], ['ArrowRight'], 1, 0], [['KeyA'], ['ArrowLeft'], -1, 0],
    [['KeyW'], ['ArrowUp'], 0, -1], [['KeyS'], ['ArrowDown'], 0, 1],
    [['KeyD', 'KeyS'], ['ArrowRight', 'ArrowDown'], R2, R2], [['KeyA', 'KeyW'], ['ArrowLeft', 'ArrowUp'], -R2, -R2],
    [['KeyD', 'KeyW'], ['ArrowRight', 'ArrowUp'], R2, -R2], [['KeyA', 'KeyS'], ['ArrowLeft', 'ArrowDown'], -R2, R2],
  ];
  let worst = 0;
  for (const set of [0, 1]) {
    for (const d of dirs) {
      const keys = d[set];
      for (const key of keys) await g.page.keyboard.down(key);
      await g.waitTicks(5);
      const f = (await g.state()).fighters[0];
      for (const key of keys) await g.page.keyboard.up(key);
      const speed = Math.hypot(f.vx, f.vy);
      worst = Math.max(worst, Math.abs(speed - CONFIG.fighter.moveSpeed));
      expect(near(speed, CONFIG.fighter.moveSpeed, 0.01), `${keys.join('+')}: speed ${speed.toFixed(4)}, expected ${CONFIG.fighter.moveSpeed}`);
      expect(near(f.vx / speed, d[2], 1e-6) && near(f.vy / speed, d[3], 1e-6), `${keys.join('+')}: direction (${(f.vx / speed).toFixed(3)}, ${(f.vy / speed).toFixed(3)}), expected (${d[2].toFixed(3)}, ${d[3].toFixed(3)})`);
      await g.waitTicks(3);
      const rest = (await g.state()).fighters[0];
      expect(rest.vx === 0 && rest.vy === 0 && rest.moving === false, `${keys.join('+')}: the fighter must stop when the keys are released`);
    }
  }
  note(`largest speed error ${worst.toExponential(2)} wu/s over 16 samples`);

  await g.startRecorder();
  await g.page.keyboard.down('KeyA');
  await g.waitTicks(180);
  await g.page.keyboard.down('KeyW'); // slide along the shore
  await g.waitTicks(90);
  await g.page.keyboard.up('KeyA');
  await g.page.keyboard.up('KeyW');
  await g.walkTo(-120, 0);
  await g.page.keyboard.down('ArrowRight'); // into the dummy
  await g.waitTicks(120);
  await g.page.keyboard.down('ArrowDown'); // and around it
  await g.waitTicks(60);
  await g.page.keyboard.up('ArrowRight');
  await g.page.keyboard.up('ArrowDown');
  const frames = await g.stopRecorder();
  const maxR = Math.max(...frames.map((f) => Math.hypot(f.x, f.y)));
  const minD = Math.min(...frames.map((f) => Math.hypot(f.x - f.dx, f.y - f.dy)));
  note(`largest distance from the centre ${maxR.toFixed(6)} (limit ${LIMIT}); closest to the dummy ${minD.toFixed(6)} (limit ${TOUCH}); ${frames.length} frames`);
  expect(maxR <= LIMIT + 1e-6, `the fighter got to ${maxR} from the centre, limit ${LIMIT}`);
  expect(maxR >= LIMIT - 1e-6, `the fighter never reached the hold line at the shore (max ${maxR})`);
  expect(minD >= TOUCH - 1e-6, `the fighter got ${minD} from the dummy, limit ${TOUCH}`);
  expect(minD <= TOUCH + 1e-6, `the fighter never touched the dummy (min ${minD})`);
  expect(frames.every((f) => f.dx === CONFIG.training.dummy.x && f.dy === CONFIG.training.dummy.y), 'the dummy moved');
});

await test('D5', 'Aim follows the mouse; click and Space swing; held swings are exactly one cooldown apart; one hit per swing', async ({ open, note }) => {
  const g = await open();
  await g.toTraining('knight');
  await g.walkTo(-170, 60);
  let worstAim = 0;
  for (let i = 0; i < 12; i += 1) {
    const f0 = (await g.state()).fighters[0];
    const a = (i / 12) * Math.PI * 2 + 0.2;
    const target = { x: f0.x + Math.cos(a) * 70, y: f0.y + Math.sin(a) * 70 };
    await g.aimAt(target.x, target.y);
    await g.waitTicks(3);
    const f = (await g.state()).fighters[0];
    const err = Math.abs(wrapAngle(f.aim - Math.atan2(target.y - f.y, target.x - f.x)));
    worstAim = Math.max(worstAim, err);
    expect(err <= 0.02, `aim is ${err.toFixed(4)} rad off the mouse direction at angle ${a.toFixed(2)}`);
  }
  note(`largest aim error ${worstAim.toFixed(5)} rad over 12 directions`);

  // One quick click, one tap of Space: exactly one swing each. Aimed away from the dummy: no hit.
  await g.aimAt(-240, 60);
  await g.waitTicks(2);
  let count = (await g.state()).fighters[0].swing.count;
  const KC = KIT.knight.C;
  const KW = KIT.knight.W;
  await g.page.mouse.down();
  await g.page.mouse.up();
  await g.waitTicks(C + 10);
  expect((await g.state()).fighters[0].swing.count === count + 1, `a quick click must start exactly one swing (count went ${count} -> ${(await g.state()).fighters[0].swing.count})`);
  count += 1;
  await g.page.keyboard.down('Space');
  await g.page.keyboard.up('Space');
  await g.waitTicks(C + 10);
  expect((await g.state()).fighters[0].swing.count === count + 1, 'a tap of Space must start exactly one swing');
  expect((await g.hitCount()) === 0, 'swings aimed away from the dummy must not hit');

  // Held: swing starts exactly C ticks apart, for the mouse button and for Space.
  for (const how of ['mouse', 'Space']) {
    const from = await g.tick();
    if (how === 'mouse') await g.page.mouse.down();
    else await g.page.keyboard.down('Space');
    await g.waitTicks(180 + C);
    if (how === 'mouse') await g.page.mouse.up();
    else await g.page.keyboard.up('Space');
    const to = await g.tick();
    const swings = (await g.events()).filter((e) => e.type === 'swing' && e.tick > from && e.tick <= to).map((e) => e.tick);
    expect(swings.length >= 5, `${how} held for 3 s gave only ${swings.length} swings`);
    const gaps = swings.slice(1).map((t, i) => t - swings[i]);
    expect(gaps.every((gap) => gap === KC), `${how} held: gaps between swing starts are [${gaps.join(', ')}], expected all ${KC}`);
    note(`${how} held: ${swings.length} swings, every gap ${KC} ticks`);
    await g.waitTicks(C + 5);
  }

  // In reach, held on the dummy: at most one hit between two swing starts, and hits never outnumber swings.
  await g.walkTo(STRIKE_X, 0);
  await g.aimAt(0, 0);
  await g.waitTicks(2);
  await g.page.mouse.down();
  await g.waitTicks(4 * C + 5);
  await g.page.mouse.up();
  await g.waitTicks(C);
  const ev = await g.events();
  const s = await g.state();
  const swings = ev.filter((e) => e.type === 'swing').map((e) => e.tick);
  const hits = ev.filter((e) => e.type === 'hit');
  expect(hits.length >= 4, `holding attack on the dummy gave only ${hits.length} hits`);
  for (let i = 0; i < swings.length; i += 1) {
    const inWindow = hits.filter((h) => h.tick >= swings[i] && (i + 1 >= swings.length || h.tick < swings[i + 1]));
    expect(inWindow.length <= 1, `swing at tick ${swings[i]} produced ${inWindow.length} hits`);
  }
  expect(s.stats.hitCount <= s.fighters[0].swing.count, 'hitCount exceeds swing.count');
  expect(hits.every((h) => swings.includes(h.tick - KW)), `every hit of a stationary fighter must land ${KW} ticks after its swing start`);

  // The Barbarian swings on its own, slower clock.
  const b = await open();
  await b.toTraining('barbarian');
  await b.walkTo(-170, 60);
  await b.aimAt(-240, 60);
  await b.waitTicks(2);
  const bFrom = await b.tick();
  await b.page.mouse.down();
  await b.waitTicks(4 * KIT.barbarian.C + 10);
  await b.page.mouse.up();
  const bSwings = (await b.events()).filter((e) => e.type === 'swing' && e.tick > bFrom).map((e) => e.tick);
  const bGaps = bSwings.slice(1).map((t, i) => t - bSwings[i]);
  expect(bGaps.length >= 3 && bGaps.every((gap) => gap === KIT.barbarian.C), `Barbarian held: gaps [${bGaps.join(', ')}], expected all ${KIT.barbarian.C}`);
  expect(KIT.barbarian.C > KC, `the Barbarian must swing slower than the Knight (${KIT.barbarian.C} against ${KC} ticks)`);
  note(`Barbarian held: every gap ${KIT.barbarian.C} ticks (Knight ${KC})`);
  expect(hits.every((h) => h.targetId === 'dummy' && h.attackerId === 0), 'hit events must be fighter 0 on the dummy');
});

// Start each pairing fresh. A swing can expend the last armor and take health on the same tick.
async function playTrainingSeries(g, note) {
  const { config } = g;
  const { dummy } = config.training;
  for (const cls of Object.keys(config.classes)) {
    for (const setting of dummy.armorOptions) {
      if (await g.screen() === 'training') await g.click('btn-change-class');
      await g.toTraining(cls);
      await g.walkTo(dummy.x - config.fighter.radius - dummy.radius - 24, dummy.y);
      await setArmor(g, setting);
      const hud = (armor, hp) => checkTraining(g.page, cls, setting, armor, hp, config);
      await hud(setting, dummy.maxHealth);
      const capture = config === CONFIG && setting === high;
      if (capture) await g.shot(`armor-${cls}-${setting}`);
      const hits = hitsToBreak(cls, setting, dummy.maxHealth, config);
      let total = 0;
      for (const [i, want] of hits.entries()) {
        const label = `${cls} vs ${setting}, hit ${i + 1}`;
        const hit = await g.strikeDummy({ withSpace: setting !== dummy.defaultArmor });
        checkHit(hit, want, label);
        total += want.damage;
        const number = await g.page.evaluate(() => window.__capy.fx().numbers.at(-1));
        expect(number?.value === want.damage && number.power === want.power && number.absorbed === want.absorbed,
          `${label}: floating number ${JSON.stringify(number)} expected ${JSON.stringify(want)}`);
        const state = await g.state();
        expect(state.stats.hitCount === i + 1 && state.stats.lastHit === want.damage && state.stats.totalDamage === total, label + ': wrong statistics');
        expect(await g.text('stat-last-hit') === String(want.damage) && await g.text('stat-total-damage') === String(total)
          && await g.text('stat-hit-count') === String(i + 1) && await g.loc('stat-last-hit').getAttribute('data-power') === String(want.power),
          label + ': panel does not show damage, power, total and count');
        const [dps, wantDps] = [await g.text('stat-dps'), dpsOf(await g.events(), cls, config)];
        expect(dps === wantDps && /^\d+\.\d$/.test(dps), `${label}: the panel shows ${dps} damage per second, the event log gives ${wantDps}`);
        const broken = i + 1 === hits.length;
        expect(state.dummy.broken === broken && state.dummy.breakCount === Number(broken), label + ': wrong break count');
        await hud(want.targetArmor, want.targetHealth);
        if (capture && want.absorbed) await g.shot(`armor-${cls}-${want.targetArmor}`);
      }
      await g.page.waitForFunction(() => window.__capy.events().some(e => e.type === 'dummyReset'));
      const events = await g.events();
      const broke = events.find(e => e.type === 'dummyBroken');
      const reset = events.find(e => e.type === 'dummyReset');
      expect(broke.tick === events.findLast(e => e.type === 'hit').tick && reset.tick - broke.tick === ticksOf(dummy.resetDelay, config),
        `${cls} vs ${setting}: wrong break/reset ticks`);
      await hud(setting, dummy.maxHealth);
      expect(!(await g.state()).dummy.broken && await g.text('stat-total-damage') === String(total), 'reset changed statistics or left dummy broken');
      note(`${cls} vs ${setting}, broke on hit ${hits.length}, reset to ${setting}/${dummy.maxHealth}. Armor/health: ${hits.map(h => h.targetArmor + '/' + h.targetHealth).join(', ')}`);
    }
  }
}

await test('D6', 'Both classes against both settings, every hit through break and reset', async ({ open, note }) => {
  await playTrainingSeries(await open({ dpr: 2 }), note);
});

await test('D7', 'Every hit shows a floating number at once, a flash and a wobble', async ({ open, note }) => {
  const g = await open();
  await g.toTraining('knight');
  await g.walkTo(STRIKE_X, 0);
  await g.aimAt(0, 0);
  await g.waitTicks(2);
  await g.startRecorder();
  await g.page.mouse.down();
  await g.waitTicks(3 * C);
  await g.page.keyboard.press('KeyT');
  await armorShown(g, high);
  await g.waitTicks(3 * C);
  await g.page.mouse.up();
  await g.waitTicks(20);
  const frames = await g.stopRecorder();
  const hits = (await g.events()).filter((e) => e.type === 'hit');
  expect(hits.length >= 4, `expected at least 4 hits, got ${hits.length}`);
  let worstLag = 0;
  for (const hit of hits) {
    const i = frames.findIndex((f) => f.tick >= hit.tick);
    expect(i >= 0, `no frame recorded at or after hit tick ${hit.tick}`);
    const lag = [0, 1, 2].find((k) => frames[i + k] && frames[i + k].numbers.some((n) => n.value === hit.damage && n.absorbed === hit.absorbed && Math.abs(n.x - hit.x) <= 70 && n.y <= hit.y + 20 && n.y >= hit.y - 220));
    expect(lag !== undefined, `hit at tick ${hit.tick} (${hit.damage}): no floating number with that value near the dummy within 2 frames (numbers: ${JSON.stringify(frames[i].numbers)})`);
    worstLag = Math.max(worstLag, lag);
    const f = frames[i];
    expect(f.dLastHit === hit.tick || hits.some((h) => h.tick > hit.tick && h.tick <= f.tick), `lastHitTick is ${f.dLastHit} at frame tick ${f.tick}, expected ${hit.tick}`);
    if (f.tick - hit.tick < FLASH) expect(f.dFlash === FLASH - (f.tick - hit.tick), `flashLeft is ${f.dFlash} at tick ${f.tick}, expected ${FLASH - (f.tick - hit.tick)} (hit on tick ${hit.tick})`);
  }
  expect(frames.some((f) => f.numbers.length >= 2), 'numbers should overlap in time when hits come 0.6 s apart and last 0.9 s');
  note(`${hits.length} hits; each number appeared within ${worstLag} frame(s) of its hit; flash and lastHitTick as specified`);
});

await test('D8', 'Side panel statistics match the events across both armor settings and a dummy reset', async ({ open, note }) => {
  const g = await open();
  await g.toTraining('barbarian');
  expect((await g.text('stat-last-hit')) === '–' && (await g.text('stat-total-damage')) === '0' && (await g.text('stat-hit-count')) === '0', 'fresh statistics must read dash, 0, 0');
  expect((await g.text('stat-dps')) === '0', 'damage per second must read 0 before the first hit');
  await g.walkTo(STRIKE_X, 0);
  for (let i = 0; i < 3; i += 1) await g.strikeDummy();
  await setArmor(g, high);
  for (let i = 0; i < 2; i += 1) await g.strikeDummy({ withSpace: true });
  await setArmor(g, low);
  await g.aimAt(0, 0);
  await g.page.mouse.down();
  await g.page.waitForFunction(() => window.__capy.events().some((e) => e.type === 'dummyReset'), null, { timeout: 20000 });
  await g.waitTicks(C + 12);
  await g.page.mouse.up();
  await g.waitTicks(C + 5);
  const hits = (await g.events()).filter((e) => e.type === 'hit');
  const total = hits.reduce((sum, h) => sum + h.damage, 0);
  const last = hits[hits.length - 1].damage;
  await g.page.waitForTimeout(100);
  const shown = { last: await g.text('stat-last-hit'), total: await g.text('stat-total-damage'), count: await g.text('stat-hit-count') };
  const dps = { shown: await g.text('stat-dps'), want: dpsOf(await g.events(), 'barbarian') };
  expect(dps.shown === dps.want && Number(dps.shown) > 0, `damage per second: the panel shows ${dps.shown}, the event log gives ${dps.want}`);
  note(`events: ${hits.length} hits, total ${total}, last ${last}; panel: ${JSON.stringify(shown)}; damage per second ${dps.shown}`);
  expect(shown.last === String(last) && shown.total === String(total) && shown.count === String(hits.length), `panel ${JSON.stringify(shown)} does not match the events (last ${last}, total ${total}, count ${hits.length})`);
  const s = await g.state();
  expect(s.stats.totalDamage === total && s.stats.hitCount === hits.length && s.stats.lastHit === last, 'state.stats does not match the events');
  expect(hits.some(h => h.absorbed > 0) && hits.some(h => h.absorbed === 0) && hits.every(h => h.damage === damageOf('barbarian', h.power)), 'the sequence should include hits at both armor settings');
  expect(s.dummy.breakCount >= 1, 'the dummy should have broken once');
});

await test('D9', 'The dummy starts at 100, breaks at 0, cannot be hit while broken, and is back exactly one reset delay later', async ({ open, note }) => {
  const g = await open();
  await g.toTraining('barbarian');
  const start = (await g.state()).dummy;
  const { maxHealth } = CONFIG.training.dummy;
  const playerHealth = CONFIG.classes.barbarian.maxHealth;
  expect(start.health === maxHealth && start.maxHealth === maxHealth && start.broken === false, `the dummy must start at 100 health, got ${start.health}`);
  expect((await g.text('hud-dummy-health')) === String(maxHealth), 'the HUD must show full dummy health');
  await g.walkTo(STRIKE_X, 0);
  await g.aimAt(0, 0);
  await g.waitTicks(2);
  await g.startRecorder();
  await g.page.keyboard.down('Space');
  await g.page.waitForFunction(() => window.__capy.events().filter((e) => e.type === 'dummyReset').length >= 2, null, { timeout: 40000 });
  await g.page.keyboard.up('Space');
  const frames = await g.stopRecorder();
  const ev = await g.events();
  const broke = ev.filter((e) => e.type === 'dummyBroken').map((e) => e.tick);
  const reset = ev.filter((e) => e.type === 'dummyReset').map((e) => e.tick);
  const hits = ev.filter((e) => e.type === 'hit');
  expect(broke.length >= 2 && reset.length >= 2, 'expected two breaks and two resets');
  for (let i = 0; i < 2; i += 1) {
    expect(reset[i] - broke[i] === RESET, `reset ${reset[i]} came ${reset[i] - broke[i]} ticks after break ${broke[i]}, expected ${RESET}`);
    expect(!hits.some((h) => h.tick > broke[i] && h.tick < reset[i]), `a hit landed while the dummy was broken (between ticks ${broke[i]} and ${reset[i]})`);
    const breaking = hits.filter((h) => h.tick === broke[i]);
    expect(breaking.length === 1 && breaking[0].targetHealth === 0, 'the break must come on the tick of the hit that took the dummy to 0');
  }
  const firstBreakHits = hits.filter((h) => h.tick <= broke[0]);
  const wantBreak = hitsToBreak('barbarian', low, start.maxHealth);
  expect(firstBreakHits.map((h) => h.damage).join() === wantBreak.map((h) => h.damage).join(), `the Barbarian must break the armor 0 dummy with hits of ${wantBreak.map((h) => h.damage).join(', ')} (got ${firstBreakHits.map((h) => h.damage).join(', ')})`);
  expect(firstBreakHits[firstBreakHits.length - 1].tick - firstBreakHits[0].tick === (firstBreakHits.length - 1) * KIT.barbarian.C, 'the hits must be one Barbarian cooldown apart');
  const whileBroken = frames.filter((f) => f.tick > broke[0] && f.tick < reset[0]);
  expect(whileBroken.length > 20 && whileBroken.every((f) => f.broken === true && f.dHealth === 0), 'the dummy must stay broken at 0 health until the reset');
  const afterReset = frames.find((f) => f.tick >= reset[0]);
  const hitOnReset = hits.filter((h) => h.tick >= reset[0] && h.tick <= afterReset.tick).reduce((sum, h) => sum + h.damage, 0);
  expect(afterReset.dHealth === maxHealth - hitOnReset && afterReset.broken === false, `after the reset the dummy must be back at 100 (found ${afterReset.dHealth} with ${hitOnReset} damage since)`);
  expect(frames.every((f) => f.dx === start.x && f.dy === start.y), 'the dummy moved');
  expect(frames.every((f) => f.health === playerHealth && f.hudPlayer === String(playerHealth)), 'the player health must stay 100');
  note(`breaks at ticks ${broke.slice(0, 2).join(', ')}; resets at ${reset.slice(0, 2).join(', ')} (${RESET} ticks later); no hit in between; hits of ${wantBreak.map((h) => h.damage).join(', ')} to break`);
});

await test('D10', 'The top bars track health; screenshots show world bars and top bars', async ({ open, note }) => {
  const g = await open();
  await g.toTraining('barbarian');
  await g.walkTo(STRIKE_X, 0);
  await g.aimAt(0, 0);
  await g.waitTicks(2);
  await g.startRecorder();
  await g.page.mouse.down();
  await g.waitTicks(5 * C);
  await g.page.mouse.up();
  await g.waitTicks(10);
  const frames = await g.stopRecorder();
  const wrong = frames.filter((f) => f.hudDummy !== String(f.dHealth));
  expect(wrong.length === 0, `hud-dummy-health disagreed with the state on ${wrong.length} of ${frames.length} frames (first: shows ${wrong[0] && wrong[0].hudDummy}, state ${wrong[0] && wrong[0].dHealth})`);
  expect(frames.every((f) => f.hudPlayer === String(CONFIG.classes.barbarian.maxHealth)), 'hud-player-health must stay 100');
  expect(new Set(frames.map((f) => f.dHealth)).size >= 4, 'the dummy health should have stepped down several times');
  expect((await g.text('hud-player-name')).length > 0 && (await g.text('hud-dummy-name')).length > 0, 'both top bars must carry a name');
  note(`HUD matched the state on all ${frames.length} frames`);
});

await test('D16', 'Spawn, dash, controls hint, T and the toggles, no swing from UI clicks, no scrolling', async ({ open }) => {
  const g = await open();
  await g.toTraining('knight');
  const s0 = await g.state();
  const spawn = CONFIG.training.playerSpawn;
  expect(s0.tick <= 30 && s0.fighters[0].x === spawn.x && s0.fighters[0].y === spawn.y, `the fighter must start at the spawn (${spawn.x}, ${spawn.y}), found (${s0.fighters[0].x}, ${s0.fighters[0].y})`);
  expect(s0.dummy.armor === CONFIG.training.dummy.defaultArmor, 'the dummy must start with the default armor');
  expect((await g.text('stat-last-hit')) === '–', 'Last hit must show an en dash before the first hit');
  expect(await g.loc('controls-hint').isVisible(), 'the controls hint must be visible');
  expect((await g.pressed(`toggle-armor-${low}`)) === 'true' && (await g.pressed(`toggle-armor-${high}`)) === 'false', 'the armor 0 toggle must start pressed');

  await g.walkTo(STRIKE_X, 0);
  await g.strikeDummy();
  const snap = s => JSON.stringify([s.dummy.health, s.stats, s.fighters[0].swing.count, s.fighters[0].health]);
  async function change(value, key = false) {
    const before = snap(await g.state());
    if (key) await g.page.keyboard.press('KeyT');
    else await g.click(`toggle-armor-${value}`);
    await armorShown(g, value);
    const after = snap(await g.state());
    expect(after === before, `setting armor to ${value} changed health, statistics or swing count: ${before} -> ${after}`);
  }
  await change(high, true);
  await g.strikeDummy();
  await change(low, true); // T uses the setting even after some points have gone.
  await change(high);
  await g.strikeDummy();
  await change(high); // reselecting restores the full amount
  await change(low);
  const beforeWait = snap(await g.state());
  await g.waitTicks(C + 12); // Finish recovery and catch an unintended buffered swing.
  const after = await g.state();

  expect(snap(after) === beforeWait, 'a toggle buffered a swing');
  // Space after a button click must swing, not press the button again.
  await g.page.keyboard.down('Space');
  await g.page.keyboard.up('Space');
  await g.waitTicks(C + 12);
  const later = await g.state();
  expect(later.fighters[0].swing.count === after.fighters[0].swing.count + 1, 'Space after a UI click must start one swing');
  expect(later.dummy.armor === low, 'Space after a UI click must not toggle the armor again');

  // Scrolling and the player's safety.
  await g.startRecorder();
  for (const key of ['Space', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight']) {
    await g.page.keyboard.down(key);
    await g.waitTicks(6);
    await g.page.keyboard.up(key);
  }
  const frames = await g.stopRecorder();
  expect(frames.every((f) => f.scrollX === 0 && f.scrollY === 0 && f.top === 0), 'the page scrolled');
  expect(!(await g.events()).some((e) => e.type === 'hit' && e.targetId !== 'dummy'), 'a hit targeted something other than the dummy');
  expect((await g.state()).fighters[0].health === CONFIG.classes.knight.maxHealth, 'the player lost health');

  // A fresh Start resets statistics and armor.
  await g.page.keyboard.press('KeyT');
  await g.click('btn-change-class');
  await g.click('btn-start');
  await g.waitTick(2);
  const fresh = await g.state();
  expect(fresh.dummy.armor === CONFIG.training.dummy.defaultArmor && fresh.stats.hitCount === 0 && fresh.stats.lastHit === null && fresh.dummy.health === CONFIG.training.dummy.maxHealth, 'Start must create a fresh state with default armor and zero statistics');
  expect((await g.events()).length === 0 || (await g.events()).every((e) => e.tick <= fresh.tick + 5), 'events() must restart with the new state');
});

await test('K20', 'Roll: one press of Shift or the right button rolls once toward the mouse, by the kit numbers; the shore and the dummy stop it', async ({ open, note }) => {
  for (const cls of ['knight', 'barbarian']) {
    const kit = KIT[cls];
    const g = await open();
    await g.toTraining(cls);
    const me = async () => (await g.state()).fighters[0];
    const ready = () => g.page.waitForFunction(() => {
      const f = window.__capy.state().fighters[0];
      return !f.roll.active && f.rollCooldownLeft === 0 && f.swing.phase === 'ready';
    }, null, { timeout: 8000 });
    // Aim, press, wait for the roll to end. Returns the fighter before and after, the roll event and the frames.
    const rollOnce = async (press, aimX, aimY) => {
      await ready();
      await g.aimAt(aimX, aimY);
      await g.waitTicks(3);
      const at = await me();
      await g.startRecorder();
      await press();
      await g.page.waitForFunction((n) => window.__capy.state().fighters[0].roll.count > n, at.roll.count, { timeout: 3000 }).catch(() => {});
      expect((await me()).roll.count === at.roll.count + 1, `${cls}: the press started no roll (count ${at.roll.count} -> ${(await me()).roll.count})`);
      await g.page.waitForFunction(() => !window.__capy.state().fighters[0].roll.active, null, { timeout: 5000 });
      await g.waitTicks(3);
      const frames = await g.stopRecorder();
      const ev = (await g.events()).filter((e) => e.type === 'roll').pop();
      return { at, end: await me(), ev, frames };
    };
    const shift = async () => {
      await g.page.keyboard.down('ShiftLeft');
      await g.page.keyboard.up('ShiftLeft');
    };
    const rightButton = async () => {
      await g.page.mouse.down({ button: 'right' });
      await g.page.mouse.up({ button: 'right' });
    };

    // 1. A tap of Shift: one roll along the aim, the kit's distance in the kit's ticks, the aim held meanwhile.
    // Leave a clear roll-length lane between the dummy and the hold, even on a smaller island.
    const x = -0.6 * LIMIT, y = 0.43 * LIMIT;
    await g.walkTo(x, y);
    for (const [label, press, target] of [['Shift', shift, [0, 2 * y]], ['the right button', rightButton, [x, -y]], ['Shift again', shift, [0, y]]]) {
      const r = await rollOnce(press, target[0], target[1]);
      const want = Math.atan2(target[1] - r.at.y, target[0] - r.at.x);
      expect(Math.abs(wrapAngle(r.ev.angle - want)) <= 0.02, `${cls}, ${label}: the roll went at ${r.ev.angle.toFixed(3)} rad, the mouse was at ${want.toFixed(3)}`);
      const dx = r.end.x - r.at.x;
      const dy = r.end.y - r.at.y;
      expect(near(dx, Math.cos(r.ev.angle) * kit.rollDist, 1e-6) && near(dy, Math.sin(r.ev.angle) * kit.rollDist, 1e-6), `${cls}, ${label}: the roll moved (${dx.toFixed(4)}, ${dy.toFixed(4)}), expected ${kit.rollDist} wu along its angle`);
      const during = r.frames.filter((f) => f.tick >= r.ev.tick && f.tick < r.ev.tick + kit.roll);
      const after = r.frames.filter((f) => f.tick >= r.ev.tick + kit.roll);
      expect(during.length >= 3 && during.every((f) => f.rolling && f.aim === r.ev.angle && f.moving === false), `${cls}, ${label}: for ${kit.roll} ticks from the roll event the fighter must be rolling with its aim held`);
      expect(after.length >= 1 && after.every((f) => !f.rolling), `${cls}, ${label}: the roll must be over ${kit.roll} ticks after it started`);
      expect(r.end.rollCooldownLeft > 0 && r.end.rollCooldownLeft <= kit.rollCd, `${cls}, ${label}: the cooldown must run after the roll (${r.end.rollCooldownLeft})`);
      // The roll meter (SPEC 7.7): full before, refilling after.
      const meterBefore = r.frames.find((f) => f.tick < r.ev.tick);
      const meterAfter = after[after.length - 1];
      if (meterBefore) expect(meterBefore.meter && meterBefore.meter.value === 1, `${cls}, ${label}: the roll meter must be full before the roll (${JSON.stringify(meterBefore.meter)})`);
      expect(meterAfter.meter && meterAfter.meter.value < 1, `${cls}, ${label}: the roll meter must be refilling after the roll (${JSON.stringify(meterAfter.meter)})`);
      expect(r.frames.every((f) => f.scrollX === 0 && f.scrollY === 0), `${cls}, ${label}: the page scrolled`);
      await g.walkTo(x, y);
    }

    // 2. Holding does not repeat, and a press during the cooldown does nothing once its buffer has passed.
    await ready();
    const c0 = (await me()).roll.count;
    await g.page.keyboard.down('ShiftLeft');
    await g.waitTicks(kit.roll + kit.rollCd + 40);
    await g.page.keyboard.up('ShiftLeft');
    expect((await me()).roll.count === c0 + 1, `${cls}: Shift held for ${kit.roll + kit.rollCd + 40} ticks must roll exactly once (count ${c0} -> ${(await me()).roll.count})`);
    await ready();
    await g.walkTo(x, y);
    await ready();
    await shift();
    await g.page.waitForFunction(() => !window.__capy.state().fighters[0].roll.active && window.__capy.state().fighters[0].rollCooldownLeft > 0, null, { timeout: 5000 });
    const c1 = (await me()).roll.count;
    if (kit.rollCd > ROLL_BUFFER + 12) {
      await shift(); // early in the cooldown: the press is forgotten before a roll may start
      await g.waitTicks(kit.rollCd + 10);
      expect((await me()).roll.count === c1, `${cls}: a press early in the cooldown must not roll later (count ${c1} -> ${(await me()).roll.count})`);
    }
    await ready();
    expect(await g.page.evaluate(() => window.__capy.fx().meter && window.__capy.fx().meter.value === 1), `${cls}: the roll meter must be full again when the cooldown is over`);

    // 3. A roll toward the water ends on the hold line; a roll into the dummy stops at it.
    await g.walkTo(-(LIMIT - 45), 0);
    const out = await rollOnce(shift, -500, 0);
    expect(near(Math.hypot(out.end.x, out.end.y), LIMIT, 1e-6), `${cls}: a roll toward the water must end on the hold line ${LIMIT}, ended at ${Math.hypot(out.end.x, out.end.y)}`);
    expect(Math.max(...out.frames.map((f) => Math.hypot(f.x, f.y))) <= LIMIT + 1e-6, `${cls}: the roll went past the hold line`);
    await g.walkTo(-(TOUCH + 70), 0);
    const into = await rollOnce(shift, 0, 0);
    const closest = Math.min(...into.frames.map((f) => Math.hypot(f.x - f.dx, f.y - f.dy)));
    expect(closest >= TOUCH - 1e-6, `${cls}: the roll went into the dummy (${closest} from it, limit ${TOUCH})`);
    expect(Math.hypot(into.end.x, into.end.y) <= TOUCH + 12, `${cls}: a roll at the dummy from ${TOUCH + 70} wu must end against it (ended ${Math.hypot(into.end.x, into.end.y).toFixed(2)} from the centre)`);

    // 4. With attack held, a roll press still rolls (it waits for the hit window to close), and no swing starts in a roll.
    await g.walkTo(x, y);
    await ready();
    await g.aimAt(x, -y);
    await g.page.mouse.down();
    await g.waitTicks(kit.C + 3);
    const c2 = (await me()).roll.count;
    await shift();
    await g.page.waitForFunction((n) => window.__capy.state().fighters[0].roll.count > n, c2, { timeout: 3000 }).catch(() => {});
    expect((await me()).roll.count === c2 + 1, `${cls}: a roll press while attack is held must roll once the swing allows it`);
    await g.page.waitForFunction(() => !window.__capy.state().fighters[0].roll.active, null, { timeout: 5000 });
    await g.waitTicks(kit.C);
    await g.page.mouse.up();
    const evs = await g.events();
    const lastRoll = evs.filter((e) => e.type === 'roll').pop();
    const swings = evs.filter((e) => e.type === 'swing').map((e) => e.tick);
    expect(!swings.some((t) => t >= lastRoll.tick && t < lastRoll.tick + kit.roll), `${cls}: a swing started during the roll (roll at ${lastRoll.tick}, swings ${swings.filter((t) => t >= lastRoll.tick - 5).join(', ')})`);
    expect(swings.includes(lastRoll.tick + kit.roll), `${cls}: with attack held a swing must start on the tick the roll ends (${lastRoll.tick + kit.roll}); swings: ${swings.filter((t) => t >= lastRoll.tick).join(', ')}`);
    note(`${cls}: roll ${kit.rollDist} wu in ${kit.roll} ticks by Shift and by the right button; held once; cooldown ${kit.rollCd}; held at the shore and at the dummy; no swing inside a roll`);
    if (cls === 'knight') await g.shot('09-training-knight-after-rolls');
  }
  expect(KIT.knight.roll < KIT.barbarian.roll, `the Knight's roll must be the quicker one (${KIT.knight.roll} against ${KIT.barbarian.roll} ticks)`);
});

await test('K21', 'Combo: the third hit in a row is the powered one and is shown as such; a miss resets the count; the Knight has none', async ({ open, note }) => {
  const combo = CONFIG.kits.barbarian.combo;
  expect(Boolean(combo) && combo.hits >= 2, 'the Barbarian must have a combo in the config');
  const g = await open();
  await g.toTraining('barbarian');
  await g.walkTo(STRIKE_X, 0);
  const pipsOf = async () => (await g.page.evaluate(() => window.__capy.fx().pips)).find((p) => p.id === 0);
  const fresh = await pipsOf();
  expect(fresh && fresh.total === combo.hits - 1 && fresh.filled === 0, `the Barbarian must carry ${combo.hits - 1} empty streak pips at the start (${JSON.stringify(fresh)})`);
  // hits - 1 plain hits, each filling a pip, then the powered one.
  const want = hitSeries('barbarian', low, combo.hits);
  for (let i = 0; i < combo.hits; i += 1) {
    const last = i === combo.hits - 1;
    if (last) await g.startRecorder();
    const hit = await g.strikeDummy();
    expect(hit.damage === want[i].damage && hit.power === want[i].power && hit.streak === want[i].streak, `hit ${i + 1} in a row: got ${hit.damage} (power ${hit.power}, streak ${hit.streak}), expected ${want[i].damage} (power ${want[i].power}, streak ${want[i].streak})`);
    await g.page.waitForFunction((n) => (window.__capy.fx().pips.find((p) => p.id === 0) || {}).filled === n, want[i].streak, { timeout: 2000 }).catch(() => {});
    expect((await pipsOf()).filled === want[i].streak, `after hit ${i + 1} in a row ${want[i].streak} pips must be filled (${JSON.stringify(await pipsOf())})`);
    expect((await g.state()).fighters[0].streak === want[i].streak, `after hit ${i + 1} the fighter's streak must be ${want[i].streak}`);
    if (i === combo.hits - 2) await g.shot('10-training-barbarian-charged');
    if (last) {
      await g.waitTicks(12);
      await g.shot('10-training-barbarian-powered-hit');
      const frames = await g.stopRecorder();
      const shown = frames.filter((f) => f.tick >= hit.tick).slice(0, 3);
      expect(shown.some((f) => f.numbers.some((n) => n.value === hit.damage && n.power === combo.damageFactor)), `the powered hit must float a number ${hit.damage} marked power ${combo.damageFactor} within 2 frames (${JSON.stringify(shown.map((f) => f.numbers))})`);
      expect(frames.some((f) => f.tick >= hit.tick && f.shake > 0), 'the stage must shake on the powered hit');
      expect(!frames.some((f) => f.tick < hit.tick && f.shake > 0), 'the stage shook before the powered hit');
      expect(frames[frames.length - 1].shake === 0 || frames.length < 8, 'the shake must die away');
    }
  }
  // A swing in the air between two hits resets the count.
  await g.strikeDummy();
  expect((await g.state()).fighters[0].streak === 1, 'one hit must give streak 1');
  await g.aimAt(-400, 0);
  await g.page.waitForFunction(() => window.__capy.state().fighters[0].swing.phase === 'ready', null, { timeout: 5000 });
  const swingsBefore = (await g.state()).fighters[0].swing.count;
  await g.page.mouse.down();
  await g.page.mouse.up();
  await g.page.waitForFunction((n) => window.__capy.state().fighters[0].swing.count > n, swingsBefore, { timeout: 3000 }).catch(() => {});
  expect((await g.state()).fighters[0].swing.count === swingsBefore + 1, 'the click away from the dummy started no swing');
  expect((await g.state()).fighters[0].streak === 1, 'the streak must stand until the swing has missed');
  await g.waitTicks(KIT.barbarian.W + KIT.barbarian.A + 3);
  expect((await g.state()).fighters[0].streak === 0 && (await pipsOf()).filled === 0, 'a swing that hits nothing must reset the streak and empty the pips');
  const again = await g.strikeDummy();
  expect(again.power === 1 && again.streak === 1, `the hit after a miss must be a plain first hit (power ${again.power}, streak ${again.streak})`);
  // Rolling and waiting do not reset it.
  await g.page.keyboard.down('ShiftLeft');
  await g.page.keyboard.up('ShiftLeft');
  await g.waitTicks(KIT.barbarian.roll + 40);
  expect((await g.state()).fighters[0].streak === 1, 'a roll and a wait must not change the streak');
  note(`Barbarian: ${want.map((h) => h.damage).join(', ')} with the last one powered, pips ${want.map((h) => h.streak).join(', ')}; a miss resets; a roll does not`);

  // The Knight: no pips, never a powered hit.
  const k = await open();
  await k.toTraining('knight');
  await k.walkTo(STRIKE_X, 0);
  const kPips = (await k.page.evaluate(() => window.__capy.fx().pips)).find((p) => p.id === 0);
  expect(CONFIG.kits.knight.combo === null ? !kPips : true, `the Knight has no combo and must carry no pips (${JSON.stringify(kPips)})`);
  const kHits = [];
  for (let i = 0; i < 4; i += 1) kHits.push(await k.strikeDummy());
  const kWant = hitSeries('knight', low, 4);
  expect(kHits.map((h) => `${h.damage}/${h.power}`).join() === kWant.map((h) => `${h.damage}/${h.power}`).join(), `Knight: four hits in a row gave ${kHits.map((h) => `${h.damage} (power ${h.power})`).join(', ')}`);
  note(`Knight: ${kHits.map((h) => h.damage).join(', ')}, none powered`);
});

await test('C20', 'Arenas in Training: the Training Arena is drawn in the arena that was picked, and a hit is the same hit in each', async ({ open, note }) => {
  const g = await open();
  const scene = () => g.page.evaluate(() => window.__capy.scene());
  // The mean colour of the picture's four corners: far from the island, where only the arena's surroundings are.
  const corners = () => g.page.evaluate(() => {
    const canvas = document.getElementById('world');
    const ctx = canvas.getContext('2d');
    const size = Math.round(canvas.width / 16);
    const sum = [0, 0, 0];
    for (const [x, y] of [[0, 0], [canvas.width - size, 0], [0, canvas.height - size], [canvas.width - size, canvas.height - size]]) {
      const { data } = ctx.getImageData(x, y, size, size);
      for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c += 1) sum[c] += data[i + c];
    }
    return sum.map((v) => Math.round(v / (4 * size * size)));
  });
  const seen = [];
  for (const entry of SCENES) {
    await g.click(`arena-${entry.id}`);
    expect((await scene()) === entry.id, `a click on the picture of the ${entry.name} gave "${await scene()}" on the title`);
    await g.toTraining('knight');
    expect((await scene()) === entry.id, `${entry.name} picked: the Training Arena is drawn as "${await scene()}"`);
    await g.walkTo(STRIKE_X, 0);
    const hit = await g.strikeDummy();
    const dummy = (await g.state()).dummy;
    expect(hit.damage === CONFIG.classes.knight.baseDamage && dummy.health === CONFIG.training.dummy.maxHealth - hit.damage,
      `${entry.name}: a Knight's hit did ${hit.damage} and left the dummy at ${dummy.health}`);
    await g.page.waitForTimeout(200);
    seen.push({ name: entry.name, colour: await corners() });
    await g.shot(`c20-training-${entry.id}`);
    await g.click('btn-menu');
    await g.expectScreen('title', 'screen-title');
    expect((await scene()) === entry.id, `back on the menu after Training in the ${entry.name} the arena is "${await scene()}"`);
  }
  for (let i = 0; i < seen.length; i += 1) {
    for (let j = i + 1; j < seen.length; j += 1) {
      const apart = Math.hypot(...seen[i].colour.map((v, c) => v - seen[j].colour[c]));
      expect(apart >= 12, `the Training Arena looks the same in the ${seen[i].name} (${seen[i].colour}) and the ${seen[j].name} (${seen[j].colour})`);
    }
  }
  // The choice is kept: after a reload the Training Arena is still drawn in the arena picked last.
  const last = SCENES[SCENES.length - 1];
  await g.page.reload();
  await g.page.waitForFunction(() => window.__capy && window.__capy.screen() === 'title', null, { timeout: 15000 });
  await g.toTraining('barbarian');
  expect((await scene()) === last.id, `after a reload the Training Arena is drawn as "${await scene()}", expected the ${last.name}`);
  note(`Training in ${seen.map((s) => `${s.name} (corners rgb ${s.colour.join(' ')})`).join(', ')}; a Knight's hit did ${CONFIG.classes.knight.baseDamage} in each; the pick survived a reload`);
});

await test('D13', 'Performance at 1280 x 720, device pixel ratio 2, 600 frames of play', async ({ open, note }) => {
  const g = await open({ dpr: 2 });
  await g.toTraining('knight');
  await g.walkTo(STRIKE_X, 0);
  await g.aimAt(0, 0);
  await g.page.mouse.down();
  await g.waitTicks(30);
  await g.page.evaluate(() => window.__capy.perfReset());
  const path8 = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
  let step = 0;
  for (;;) {
    const perf = await g.page.evaluate(() => window.__capy.perf());
    if (perf.frames >= 600) break;
    const key = path8[step % 4];
    await g.page.keyboard.down(key);
    await g.page.waitForTimeout(220);
    await g.page.keyboard.up(key);
    step += 1;
    expect(step < 200, 'the performance run did not reach 600 frames');
  }
  await g.page.mouse.up();
  const perf = await g.page.evaluate(() => window.__capy.perf());
  const hits = await g.hitCount();
  note(`frames ${perf.frames}, fps ${perf.fps.toFixed(1)}, frame ms avg ${perf.frameMsAvg.toFixed(2)} p95 ${perf.frameMsP95.toFixed(2)}, work ms avg ${perf.workMsAvg.toFixed(2)} p95 ${perf.workMsP95.toFixed(2)}, ${hits} hits during the run`);
  expect(hits >= 3, 'the scripted play should land hits during the run');
  expect(perf.workMsAvg <= 5, `workMsAvg ${perf.workMsAvg.toFixed(2)} exceeds 5 ms`);
  expect(perf.workMsP95 <= 10, `workMsP95 ${perf.workMsP95.toFixed(2)} exceeds 10 ms`);
  // The work time is only the script side of a frame. The frame rate is what a player sees.
  expect(perf.fps >= 55, `the run reached only ${perf.fps.toFixed(1)} frames per second`);
  expect(perf.frameMsP95 <= 25, `frameMsP95 ${perf.frameMsP95.toFixed(2)} exceeds 25 ms`);
});

await test('D14c', 'A bundle built with another config shows and plays by the other numbers', async ({ open, note }) => {
  const g = await open({ url: altUrl, config: ALT });
  await g.click('btn-mode-training');
  for (const cls of ['knight', 'barbarian']) {
    const c = ALT.classes[cls];
    const style = await g.text('class-style', `card-${cls}`);
    expect(style.includes('on the run') === (ALT.kits[cls].swing.moveFactor === 1), `${cls} card: swing movement does not match the alternate kit`);
    const got = [await g.text('class-health', `card-${cls}`), await g.text('class-damage', `card-${cls}`), await g.text('class-armor', `card-${cls}`)];
    expect(got.join() === [c.maxHealth, c.baseDamage, c.armor].join(), `${cls} card shows ${got.join('/')}, the alternate config says ${c.maxHealth}/${c.baseDamage}/${c.armor}`);
  }
  await g.click('card-knight');
  await g.click('btn-start');
  await g.expectScreen('training', 'screen-training');
  const d = ALT.training.dummy;
  expect((await g.text('hud-dummy-health')) === String(d.maxHealth), `dummy health must start at ${d.maxHealth}`);
  expect((await g.text('hud-player-health')) === String(ALT.classes.knight.maxHealth), `player health must show ${ALT.classes.knight.maxHealth}`);
  expect((await g.text('hud-dummy-armor')) === String(d.defaultArmor), `dummy armor must start at ${d.defaultArmor}`);
  for (const armor of d.armorOptions) expect((await g.loc(`toggle-armor-${armor}`).count()) === 1, `missing toggle-armor-${armor}`);
  // Speed.
  await g.page.keyboard.down('KeyA');
  await g.waitTicks(5);
  const moving = (await g.state()).fighters[0];
  await g.page.keyboard.up('KeyA');
  expect(near(Math.hypot(moving.vx, moving.vy), ALT.fighter.moveSpeed, 0.01), `speed ${Math.hypot(moving.vx, moving.vy)}, the alternate config says ${ALT.fighter.moveSpeed}`);
  // The alternate roll is short enough to fit between spawn and the south shore.
  await g.waitTicks(2);
  const at = (await g.state()).fighters[0];
  await g.aimAt(at.x, at.y + ALT.kits.knight.roll.distance);
  await g.waitTicks(2);
  await g.page.keyboard.press('ShiftLeft');
  await g.waitTicks(kitOf('knight', ALT).roll + 4);
  const rolled = (await g.state()).fighters[0];
  expect(rolled.roll.count === 1 && !rolled.roll.active && near(rolled.y - at.y, ALT.kits.knight.roll.distance, 0.01),
    `alternate roll: ${rolled.y - at.y} wu, expected ${ALT.kits.knight.roll.distance}`);
  // Damage at both armor options, swing spacing, reset delay.
  const touch = ALT.fighter.radius + d.radius;
  await g.walkTo(-(touch + 30), 0);
  // Consecutive hits of the alternate Knight, one per armor option, with whatever combo the alternate kit gives it.
  const altSeries = hitSeries('knight', d.defaultArmor, d.armorOptions.length, ALT);
  for (const armor of d.armorOptions) {
    await setArmor(g, armor);
    const hit = await g.strikeDummy();
    const want = altSeries.shift().damage;
    expect(!DAMAGE_TABLE.some((row) => row[2] === want), `fixture problem: the alternate damage ${want} is also a real damage value, so this check proves nothing`);
    expect(hit.damage === want && (await g.text('stat-last-hit')) === String(want), `Knight vs armor ${armor}: got ${hit.damage}, the alternate config gives ${want}`);
  }
  await g.aimAt(0, 0);
  await g.page.mouse.down();
  await g.page.waitForFunction(() => window.__capy.events().some((e) => e.type === 'dummyReset'), null, { timeout: 40000 });
  await g.page.mouse.up();
  const ev = await g.events();
  const altC = kitOf('knight', ALT).C;
  expect(altC !== KIT.knight.C, 'fixture problem: the alternate swing cooldown equals the real one, so this check proves nothing');
  const swings = ev.filter((e) => e.type === 'swing').map((e) => e.tick);
  const heldGaps = swings.slice(-4).slice(1).map((t, i) => t - swings.slice(-4)[i]);
  expect(heldGaps.length >= 2 && heldGaps.every((gap) => gap === altC), `held swing gaps [${heldGaps.join(', ')}], the alternate config gives ${altC}`);
  const broke = ev.find((e) => e.type === 'dummyBroken').tick;
  const reset = ev.find((e) => e.type === 'dummyReset').tick;
  expect(reset - broke === ticksOf(d.resetDelay, ALT), `reset after ${reset - broke} ticks, the alternate config gives ${ticksOf(d.resetDelay, ALT)}`);
  await playTrainingSeries(g, note);
  note(`alternate build: cards, health ${d.maxHealth}, armor options ${d.armorOptions.join('/')}, speed ${ALT.fighter.moveSpeed}, swing gap ${altC}, reset ${ticksOf(d.resetDelay, ALT)} all followed`);
});

await test('D15', 'The built file is one self-contained file: no external reference, and one WebSocket constructor as its only network API', async ({ note }) => {
  const html = readFileSync(demoFile, 'utf8');
  const external = findExternalReferences(html);
  expect(external.length === 0, `external references: ${external.join('; ')}`);
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  // Two classic scripts plus a single inline data block. findExternalReferences checks the site links.
  const data = scripts.filter(m => m[1].trim() === 'type="application/ld+json"');
  expect(scripts.length === 3 && data.length === 1 && scripts.filter(m => !m[1].trim()).length === 2, 'expected two inline classic scripts and JSON-LD');
  JSON.parse(data[0][2]);
  const js = scripts.map((m) => m[2]).join('\n');
  for (const api of ['fetch(', 'XMLHttpRequest', 'EventSource', 'sendBeacon', 'import(']) expect(!js.includes(api), `the script contains "${api}"`);
  const sockets = js.split('new WebSocket(').length - 1;
  expect(sockets === 1, `the script contains ${sockets} WebSocket constructors, expected exactly one (the online modes' connection)`);
  const urls = [...html.matchAll(/https?:\/\/[^\s"'<>)]+/g)].map((m) => m[0]);
  const namespace = urls.filter((u) => u.startsWith('http://www.w3.org/'));
  const site = urls.filter((u) => /^https:\/\/capyduel\.com(\/|$)/.test(u));
  const others = [...new Set(urls.filter((u) => !namespace.includes(u) && !site.includes(u) && !['https://schema.org', 'https://schema.org/MultiPlayer'].includes(u)))];
  // The site's own address appears in the link-preview <meta> tags and in the script (the game server's host).
  const metaUrls = [...html.matchAll(/<meta\b[^>]*content="(https?:[^"]+)"/gi)].map((m) => m[1]);
  expect(metaUrls.every((u) => u.startsWith('https://capyduel.com/')), `meta tags point at ${metaUrls.join(', ')}`);
  expect(others.length === 0, `http(s) strings that are outside the SVG namespace, schema.org identifiers and capyduel.com: ${others.slice(0, 5).join(', ')}`);
  note(`${(statSync(demoFile).size / 1024).toFixed(0)} KB; one WebSocket constructor; http(s) strings: ${namespace.length} SVG namespace, ${site.length} capyduel.com (${metaUrls.length} in link-preview meta tags)`);
});


// D18: the edges of input. What a player does by accident must never leave the fighter walking or swinging by
// itself, select the page, or open a browser menu over the game.
async function edgeCases({ open, note }, browser, name) {
  const opt = (extra = {}) => (browser ? { browser, ...extra } : extra);
  const swingCount = async (g) => (await g.state()).fighters[0].swing.count;
  const done = [];

  // 1. A double click on the mode button must not pick the class card that appears under the cursor.
  const g = await open(opt());
  const modeBox = await g.loc('btn-mode-training').boundingBox();
  for (const share of [0.15, 0.5, 0.85]) {
    await g.page.mouse.dblclick(modeBox.x + modeBox.width * share, modeBox.y + modeBox.height / 2);
    await g.expectScreen('classSelect', 'screen-class-select');
    expect((await g.pressed('card-knight')) === 'true', `${name}: a double click ${share * 100}% across the Training Arena button selected another class`);
    await g.click('btn-back');
    await g.expectScreen('title', 'screen-title');
  }
  done.push('double click on the mode button keeps the Knight');

  // 2. A double click on Start must not swing; with the cursor resting the fighter keeps its spawn aim.
  await g.click('btn-mode-training');
  const startBox = await g.loc('btn-start').boundingBox();
  await g.page.mouse.dblclick(startBox.x + startBox.width / 2, startBox.y + startBox.height / 2);
  await g.expectScreen('training', 'screen-training');
  await g.waitTick(30);
  expect((await swingCount(g)) === 0, `${name}: a double click on Start started a swing`);
  const spawnAim = CONFIG.training.playerSpawn.aim;
  expect((await g.state()).fighters[0].aim === spawnAim, `${name}: with the cursor resting after Start the fighter must keep its spawn aim ${spawnAim}, found ${(await g.state()).fighters[0].aim}`);
  await g.aimAt(CONFIG.training.playerSpawn.x, 200);
  await g.waitTicks(3);
  expect(near((await g.state()).fighters[0].aim, Math.PI / 2, 0.02), `${name}: the aim must follow the mouse as soon as it moves`);
  await g.page.mouse.down();
  await g.page.mouse.up();
  await g.waitTicks(C + 5);
  expect((await swingCount(g)) === 1, `${name}: a separate click after Start must start exactly one swing`);
  const spot = await g.toClient(CONFIG.training.playerSpawn.x, 120);
  await g.page.mouse.dblclick(spot.x, spot.y);
  await g.waitTicks(C + 5);
  expect((await swingCount(g)) === 2, `${name}: a double click on the arena during play must still swing (count ${await swingCount(g)})`);
  done.push('double click on Start does not swing; spawn aim kept until the mouse moves');

  // 2b. Clicking on in place after Start: the browser numbers those clicks 2, 3, 4 ... (event.detail). The first one
  //     and any within half a second are the tail of the click on Start; after that they must swing.
  await g.click('btn-change-class');
  await g.expectScreen('classSelect', 'screen-class-select');
  const pressInPlace = async (clickCount) => {
    await g.page.mouse.down({ clickCount });
    await g.page.mouse.up({ clickCount });
  };
  await g.page.mouse.click(startBox.x + startBox.width / 2, startBox.y + startBox.height / 2);
  await pressInPlace(2); // at once, so both land well inside the half second whatever the machine load
  await pressInPlace(3);
  await g.expectScreen('training', 'screen-training');
  await g.waitTick(24);
  expect((await swingCount(g)) === 0, `${name}: clicks in place within half a second of Start must not swing (count ${await swingCount(g)})`);
  await g.waitTick(48);
  await pressInPlace(4);
  await g.waitTicks(4);
  expect((await swingCount(g)) === 1, `${name}: a click in place 0.8 s after Start must swing even though the browser counts it as click 4 of a sequence (count ${await swingCount(g)})`);
  await g.waitTicks(C + 2);
  await pressInPlace(5);
  await g.waitTicks(4);
  expect((await swingCount(g)) === 2, `${name}: the next click in place must swing too (count ${await swingCount(g)})`);
  done.push('clicks in place after Start swing once half a second has passed');

  // 3. No browser menu over the game, and the mouse keeps working after a right click.
  await g.page.evaluate(() => {
    window.__menu = [];
    window.addEventListener('contextmenu', (event) => window.__menu.push(event.defaultPrevented));
  });
  const rolls0 = (await g.state()).fighters[0].roll.count;
  await g.page.mouse.click(spot.x, spot.y, { button: 'right' });
  // The click falls into the swing before it: the press is remembered and the roll starts when the hit window closes.
  await g.page.waitForFunction((n) => window.__capy.state().fighters[0].roll.count > n, rolls0, { timeout: 2000 }).catch(() => {});
  expect((await g.state()).fighters[0].roll.count === rolls0 + 1, `${name}: a right click on the arena must roll once (count ${rolls0} -> ${(await g.state()).fighters[0].roll.count})`);
  await g.page.waitForFunction(() => {
    const f = window.__capy.state().fighters[0];
    return !f.roll.active && f.rollCooldownLeft === 0;
  }, null, { timeout: 8000 });
  const hud = await g.loc('controls-hint').boundingBox();
  await g.page.mouse.click(hud.x + 20, hud.y + 20, { button: 'right' });
  await g.page.waitForTimeout(150);
  expect((await g.state()).fighters[0].roll.count === rolls0 + 1, `${name}: a right click on a HUD panel must not roll`);
  const menu = await g.page.evaluate(() => window.__menu);
  expect(menu.length === 2 && menu.every(Boolean), `${name}: a right click must not open the browser menu (contextmenu prevented: ${JSON.stringify(menu)})`);
  await g.page.mouse.move(spot.x, spot.y);
  await g.waitTicks(C + 5);
  expect((await swingCount(g)) === 2, `${name}: a right click must not swing`);
  await g.page.mouse.down();
  await g.page.mouse.up();
  await g.waitTicks(C + 5);
  expect((await swingCount(g)) === 3, `${name}: a left click after a right click must swing once`);
  done.push('context menu suppressed; a right click on the arena rolls once and never swings');

  // 4. macOS sends no keyup for a key released while Cmd is down. Played here as the events a Mac delivers.
  const key = (type, init) => g.page.evaluate(([t, i]) => window.dispatchEvent(new KeyboardEvent(t, { bubbles: true, cancelable: true, ...i })), [type, init]);
  await key('keydown', { code: 'KeyS', key: 's' });
  await g.waitTicks(4);
  expect((await g.state()).fighters[0].moving === true, `${name}: a movement keydown must move the fighter`);
  await key('keydown', { code: 'MetaLeft', key: 'Meta', metaKey: true });
  await key('keyup', { code: 'MetaLeft', key: 'Meta' });
  await g.waitTicks(6);
  expect((await g.state()).fighters[0].moving === false, `${name}: a movement key that was down when Cmd was pressed stayed held`);
  await key('keydown', { code: 'MetaLeft', key: 'Meta', metaKey: true });
  await key('keydown', { code: 'KeyA', key: 'a', metaKey: true });
  await key('keyup', { code: 'MetaLeft', key: 'Meta' });
  await g.waitTicks(6);
  expect((await g.state()).fighters[0].moving === false, `${name}: a movement key pressed while Cmd was down stayed held`);
  done.push('no stuck key after Cmd');

  // 5. T follows the letter (other keyboard layouts) and never fires with Cmd, Ctrl or Alt.
  const [armorA, armorB] = CONFIG.training.dummy.armorOptions;
  await key('keydown', { code: 'KeyK', key: 't' }); // Dvorak: the key labelled T
  await armorShown(g, armorB);
  for (const mod of ['metaKey', 'ctrlKey', 'altKey']) await key('keydown', { code: 'KeyT', key: 't', [mod]: true });
  await g.waitTicks(4);
  expect((await g.state()).dummy.armor === armorB, `${name}: T with Cmd, Ctrl or Alt held changed the dummy armor`);
  await key('keydown', { code: 'KeyT', key: 'y' }); // Dvorak: the key at the QWERTY T position
  await armorShown(g, armorA);
  done.push('T by letter and by position, not with modifiers');

  // 6. Nothing can be selected, and a held press that is dragged afterwards still releases.
  await g.page.keyboard.press('ControlOrMeta+a');
  await g.page.waitForTimeout(120);
  const selection = await g.page.evaluate(() => {
    const s = window.getSelection();
    return { type: s.type, text: s.toString() };
  });
  expect(selection.type !== 'Range' && selection.text === '', `${name}: Select All selected something: ${JSON.stringify(selection)}`);
  const from = await g.toClient(-60, 150);
  await g.page.mouse.move(from.x, from.y);
  const c0 = await swingCount(g);
  await g.page.mouse.down();
  await g.page.waitForTimeout(320); // a press held this long turns into a native drag if anything is selected
  await g.page.mouse.move(from.x + 70, from.y + 25, { steps: 8 });
  await g.waitTicks(2);
  const dragged = (await g.state()).fighters[0];
  await g.page.mouse.up();
  await g.waitTicks(3);
  const c1 = await swingCount(g);
  await g.waitTicks(2 * C + 10);
  const c2 = await swingCount(g);
  expect(c1 > c0, `${name}: a held press on the arena must swing`);
  expect(c2 === c1, `${name}: swings kept starting after the mouse button was released (${c1} -> ${c2}): the release was lost`);
  const world = await g.page.evaluate(([x, y]) => window.__capy.toWorld(x, y), [from.x + 70, from.y + 25]);
  if (dragged.swing.phase === 'ready' || dragged.swing.phase === 'recover') {
    expect(Math.abs(wrapAngle(dragged.aim - Math.atan2(world.y - dragged.y, world.x - dragged.x))) <= 0.05, `${name}: the aim froze while the mouse was dragged with the button down`);
  }
  done.push('nothing selectable; drag with the button held releases');

  // 7. Losing focus releases keys and the button but the cursor is still where it was.
  await g.aimAt(0, 200);
  await g.waitTicks(3);
  await g.page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await g.page.keyboard.down('KeyW');
  await g.waitTicks(30);
  const walked = (await g.state()).fighters[0];
  await g.page.keyboard.up('KeyW');
  expect(Math.abs(wrapAngle(walked.aim - Math.atan2(200 - walked.y, 0 - walked.x))) <= 0.05, `${name}: after the window lost focus the aim no longer follows the resting cursor`);
  done.push('focus loss keeps the cursor position');

  // 8. The band around the stage is part of the arena for a click (a tall window has bands above and below).
  const tall = await open(opt({ width: 800, height: 900 }));
  await tall.toTraining('knight');
  await tall.page.mouse.move(400, 60);
  await tall.waitTicks(3);
  const under = await tall.page.evaluate(() => document.elementFromPoint(400, 60).tagName);
  expect(under !== 'CANVAS', `${name}: expected a band above the stage at (400, 60), found the canvas`);
  await tall.page.mouse.down();
  await tall.page.mouse.up();
  await tall.waitTicks(C + 5);
  expect((await swingCount(tall)) === 1, `${name}: a click in the band around the stage (on ${under}) must swing`);
  await tall.click(`toggle-armor-${high}`);
  await tall.waitTicks(C + 5);
  expect((await swingCount(tall)) === 1, `${name}: a click on a HUD control must still not swing`);
  done.push('a click in the letterbox band swings');

  // 9. The stage sits on the pixel grid, so the browser shows the canvas one to one.
  const sizes = [[1366, 768, 1], [1440, 789, 1], [1000, 700, 1], [1512, 865, 2]];
  if (!browser) sizes.push([1280, 617, 1.5], [1536, 730, 1.25]);
  for (const [w, h, dpr] of sizes) {
    const p = await open(opt({ width: w, height: h, dpr }));
    const box = await p.page.evaluate(() => {
      const c = document.querySelector('[data-testid="game-canvas"]');
      const r = c.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height, bw: c.width, bh: c.height, dpr: window.devicePixelRatio };
    });
    // Chrome lays out in 1/64 of a CSS pixel, so a box on a fractional device grid reads up to 1/64 px off.
    const whole = (v) => Math.abs(v - Math.round(v)) < 0.04;
    expect([box.left, box.top, box.width, box.height].every((v) => whole(v * box.dpr)), `${name}: at ${w} x ${h}, density ${dpr}, the stage is off the pixel grid: ${JSON.stringify(box)}`);
    const k = Math.min(box.dpr, 2);
    expect(box.bw === Math.round(box.width * k) && box.bh === Math.round(box.height * k), `${name}: at ${w} x ${h}, density ${dpr}, the backing store ${box.bw} x ${box.bh} does not match the box ${box.width} x ${box.height}`);
    // The box may be one grid step short of the fit on each axis (SPEC 5.2): 1 CSS px at 100% and 200%, 2 at 150%, 4 at 125%.
    let gridStep = 1;
    while (gridStep < 20 && Math.abs(gridStep * box.dpr - Math.round(gridStep * box.dpr)) > 1e-3) gridStep += 1;
    const slack = gridStep + 0.01;
    expect(box.width >= Math.min(w, (h * 16) / 9) - slack && box.height >= Math.min(h, (w * 9) / 16) - slack, `${name}: at ${w} x ${h} the stage does not fill the window: ${JSON.stringify(box)}`);
    expect([box.left, box.top, box.width, box.height].every((v) => whole(v)), `${name}: at ${w} x ${h}, density ${dpr}, the stage box is not in whole CSS pixels: ${JSON.stringify(box)}`);
    await p.close();
  }
  done.push(`stage on the pixel grid at ${sizes.length} window sizes`);
  note(done.join('; '));
}

await test('D18', 'Input edge cases: double clicks, right click, Cmd, T by letter, selection, focus loss, letterbox clicks, pixel grid', (ctx) => edgeCases(ctx, null, 'chrome'));

await test('SHOTS', 'Screenshots of every screen for the look review', async ({ open, note }) => {
  const g = await open({ dpr: 2 });
  await g.page.waitForTimeout(400);
  await g.shot('01-title');
  await g.click('btn-mode-training');
  await g.page.waitForTimeout(300);
  await g.shot('02-class-select');
  for (const cls of ['knight', 'barbarian']) {
    await g.click(`card-${cls}`);
    for (const anim of ['idle', 'walk', 'swing', 'hit', 'defeat', 'roll']) {
      await g.click(`preview-${anim}`, `card-${cls}`);
      await g.page.waitForTimeout(anim === 'defeat' ? 1100 : anim === 'roll' ? 620 : 260);
      await g.shot(`03-class-${cls}-${anim}`);
    }
  }
  for (const [n, cls] of [['04', 'knight'], ['05', 'barbarian']]) {
    if ((await g.screen()) !== 'classSelect') await g.click('btn-change-class');
    await g.click(`card-${cls}`);
    await g.click('btn-start');
    await g.waitTick(20);
    await g.shot(`${n}-training-${cls}-rest`);
    await g.walkTo(STRIKE_X, 0);
    await g.aimAt(0, 0);
    await g.waitTicks(2);
    await g.page.mouse.down();
    await g.page.waitForFunction(() => window.__capy.events().some((e) => e.type === 'swing'), null, { timeout: 3000 });
    await g.shot(`${n}-training-${cls}-windup`);
    await g.page.waitForFunction(() => window.__capy.events().some((e) => e.type === 'hit'), null, { timeout: 3000 });
    await g.shot(`${n}-training-${cls}-hit`);
    await g.page.waitForFunction(() => window.__capy.events().filter((e) => e.type === 'hit').length >= 3, null, { timeout: 6000 });
    await g.shot(`${n}-training-${cls}-hits`);
    if (cls === 'knight') {
      await g.page.waitForFunction(() => window.__capy.events().some((e) => e.type === 'dummyBroken'), null, { timeout: 20000 });
      await g.page.mouse.up();
      await g.page.waitForTimeout(250);
      await g.shot('04-training-knight-dummy-broken');
      await g.page.waitForFunction(() => window.__capy.events().some((e) => e.type === 'dummyReset'), null, { timeout: 10000 });
      await g.page.waitForTimeout(120);
      await g.shot('04-training-knight-dummy-reset');
      await g.walkTo(-120, 120);
      await g.aimAt(200, 120);
      await g.waitTicks(3);
      await g.page.keyboard.down('ShiftLeft');
      await g.page.keyboard.up('ShiftLeft');
      await g.page.waitForFunction(() => window.__capy.state().fighters[0].roll.active && window.__capy.state().fighters[0].roll.elapsed >= 4, null, { timeout: 3000 }).catch(() => {});
      await g.shot('04-training-knight-roll');
    } else {
      await g.page.mouse.up();
      await setArmor(g, high);
      await g.strikeDummy();
      await g.shot('05-training-barbarian-armored-hit');
      await g.walkTo(60, -120);
      await g.aimAt(200, -200);
      await g.waitTicks(4);
      await g.shot('05-training-barbarian-behind');
      await g.page.keyboard.down('KeyS');
      await g.waitTicks(100);
      await g.page.keyboard.up('KeyS');
      await g.aimAt(-200, 300);
      await g.waitTicks(4);
      await g.shot('05-training-barbarian-at-shore');
      await g.page.mouse.down();
      await g.page.waitForFunction(() => window.__capy.state().fighters[0].swing.phase === 'active', null, { timeout: 3000 });
      await g.shot('05-training-barbarian-at-shore-swing');
      await g.page.mouse.up();
      await g.walkTo(-120, 120);
      await g.aimAt(200, 120);
      await g.waitTicks(3);
      await g.page.keyboard.down('ShiftLeft');
      await g.page.keyboard.up('ShiftLeft');
      await g.page.waitForFunction(() => window.__capy.state().fighters[0].roll.active && window.__capy.state().fighters[0].roll.elapsed >= 6, null, { timeout: 3000 }).catch(() => {});
      await g.shot('05-training-barbarian-roll');
    }
  }
  const big = await open({ dpr: 2 });
  await big.toTraining('knight');
  await big.walkTo(STRIKE_X, 0);
  await big.aimAt(0, 0);
  await big.page.mouse.down();
  await big.page.waitForFunction(() => window.__capy.events().filter((e) => e.type === 'hit').length >= 2, null, { timeout: 6000 });
  await big.shot('06-training-knight-hit-2x');
  await big.page.mouse.up();
  for (const [w, h] of [[960, 540], [1920, 1080], [1500, 1000]]) {
    const other = await open({ width: w, height: h });
    await other.page.waitForTimeout(300);
    await other.shot(`07-title-${w}x${h}`);
    await other.toTraining('knight');
    await other.walkTo(STRIKE_X, 0);
    await other.strikeDummy();
    await other.shot(`07-training-${w}x${h}`);
  }
  note(`screenshots in ${path.relative(ROOT, shotDir)}`);
});

// D17: the core of the run again in WebKit and Firefox.
const others = { webkit, firefox };
for (const name of ['webkit', 'firefox']) {
  if (!browsersWanted.includes(name)) continue;
  await test(`D17-${name}`, `Navigation, the damage values, a roll and a clean load in ${name}`, async ({ open, note }) => {
    let browser;
    try {
      browser = await others[name].launch({ headless: true });
    } catch (err) {
      throw new Failure(`could not launch ${name}: ${String(err.message || err).split('\n')[0]}`);
    }
    try {
      const seen = [];
      for (const cls of ['knight', 'barbarian']) {
        const g = await open({ browser });
        await g.expectScreen('title', 'screen-title');
        await g.click('btn-mode-training');
        await g.expectScreen('classSelect', 'screen-class-select');
        await g.page.keyboard.press('Escape');
        await g.expectScreen('title', 'screen-title');
        await g.toTraining(cls);
        await g.walkTo(STRIKE_X, 0);
        for (const [c, armor, damage] of DAMAGE_TABLE.filter((row) => row[0] === cls)) {
          await setArmor(g, armor);
          const hit = await g.strikeDummy({ withSpace: armor === high });
          await g.page.waitForTimeout(80);
          const shown = await g.text('stat-last-hit');
          seen.push(`${c} vs ${armor}: ${hit.damage}`);
          expect(hit.damage === damage && shown === String(damage), `${name}: ${c} vs armor ${armor} gave ${hit.damage} (panel "${shown}"), expected ${damage}`);
        }
        // The third hit in a row, and one roll.
        const third = await g.strikeDummy();
        const wantThird = hitSeries(cls, high, 3)[2];
        seen.push(`${cls} third in a row vs ${high}: ${third.damage}`);
        expect(third.damage === wantThird.damage && third.power === wantThird.power, `${name}: ${cls}'s third hit in a row at setting ${high} gave ${third.damage} (power ${third.power}), expected ${wantThird.damage} (power ${wantThird.power})`);
        const rolls = (await g.state()).fighters[0].roll.count;
        await g.aimAt(-300, 0);
        await g.waitTicks(3);
        await g.page.keyboard.down('ShiftLeft');
        await g.page.keyboard.up('ShiftLeft');
        await g.waitTicks(KIT[cls].roll + 12);
        expect((await g.state()).fighters[0].roll.count === rolls + 1, `${name}: Shift must roll once (${cls})`);
        await g.shot(`08-${name}-training-${cls}`);
        await g.click('btn-menu');
        await g.expectScreen('title', 'screen-title');
        if (cls === 'knight') await g.shot(`08-${name}-title`);
        expect(g.consoleErrors.length === 0 && g.pageErrors.length === 0, `${name}: console or page errors: ${[...g.consoleErrors, ...g.pageErrors].slice(0, 2).join(' | ')}`);
        const extra = g.requests.filter((u) => u !== demoUrl);
        expect(extra.length === 0 && g.failedRequests.length === 0, `${name}: unexpected requests: ${extra.concat(g.failedRequests).slice(0, 3).join(', ')}`);
      }
      note(`${name} ${browser.version()}: ${seen.join('; ')}`);
    } finally {
      for (const entry of allGames.filter((e) => e.id === `D17-${name}`)) await entry.game.close().catch(() => {});
      await browser.close();
    }
  });
}

for (const name of ['webkit', 'firefox']) {
  if (!browsersWanted.includes(name)) continue;
  await test(`D18-${name}`, `Input edge cases in ${name}`, async (ctx) => {
    let browser;
    try {
      browser = await others[name].launch({ headless: true });
    } catch (err) {
      throw new Failure(`could not launch ${name}: ${String(err.message || err).split('\n')[0]}`);
    }
    try {
      await edgeCases(ctx, browser, name);
    } finally {
      for (const entry of allGames.filter((e) => e.id === `D18-${name}`)) await entry.game.close().catch(() => {});
      await browser.close();
    }
  });
}

// D1 is judged over the whole Chrome run: one request per page (the document), no failed request, no error.
await test('D1', 'One file, offline: the only request is the document; no console error, no page error (whole run)', async ({ open, note }) => {
  const g = await open();
  await g.toTraining('knight');
  await g.waitTicks(30);
  const chromeGames = allGames.filter((e) => !e.id.startsWith('D17') && !e.id.startsWith('D18-'));
  let pages = 0;
  for (const { id, game } of chromeGames) {
    pages += 1;
    const wantUrl = game.config === ALT ? altUrl : demoUrl;
    const extra = game.requests.filter((u) => u !== wantUrl);
    expect(game.requests.length >= 1 && extra.length === 0, `${id}: requests other than the document: ${extra.slice(0, 3).join(', ') || '(document missing)'}`);
    expect(game.failedRequests.length === 0, `${id}: failed requests: ${game.failedRequests.slice(0, 3).join(', ')}`);
    expect(game.consoleErrors.length === 0, `${id}: console errors: ${game.consoleErrors.slice(0, 3).join(' | ')}`);
    expect(game.pageErrors.length === 0, `${id}: page errors: ${game.pageErrors.slice(0, 3).join(' | ')}`);
  }
  note(`${pages} pages opened offline from file:// in Chrome ${chrome.version()}: one request each (the document), no console error, no page error`);
});

await chrome.close();

// ---------------------------------------------------------------------------------------------------------------
const failed = results.filter((r) => r.status !== 'pass');
const lines = [
  '# Capy Duel demo: end-to-end playtest',
  '',
  `File: \`${path.relative(ROOT, demoFile)}\` (${(statSync(demoFile).size / 1024).toFixed(0)} KB). ${results.length - failed.length} of ${results.length} passed.`,
  '',
  '| Test | Result | What was checked | Measured |',
  '|---|---|---|---|',
  ...results.map((r) => `| ${r.id} | ${r.status === 'pass' ? 'pass' : '**FAIL**'} | ${r.title} | ${[r.error, ...r.notes].filter(Boolean).join('<br>').replace(/\|/g, '\\|')} |`),
  '',
];
writeFileSync(path.join(outDir, 'report.md'), lines.join('\n'));
writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(results.map(({ requests, ...rest }) => rest), null, 1));
console.log(`\n${results.length - failed.length} of ${results.length} passed. Report: ${path.relative(ROOT, path.join(outDir, 'report.md'))}`);
process.exitCode = failed.length ? 1 : 0;
