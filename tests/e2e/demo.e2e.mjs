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
import { CONFIG } from '../../src/config.js';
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
    for (const key of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']) await this.page.keyboard.up(key);
    await this.page.mouse.up().catch(() => {});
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
            dx: d.x, dy: d.y, dHealth: d.health, dFlash: d.flashLeft, dLastHit: d.lastHitTick, broken: d.broken, armor: d.armor,
            numbers: window.__capy.fx().numbers.map((n) => ({ value: n.value, x: n.x, y: n.y })),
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

const CLASS_TABLE = {
  knight: { name: 'Knight Capybara', weapon: 'Sword', health: '100', damage: '10', armor: '5' },
  barbarian: { name: 'Barbarian Capybara', weapon: 'Mace', health: '100', damage: '15', armor: '0' },
};
const DAMAGE_TABLE = [
  ['knight', 0, 10],
  ['knight', 5, 5],
  ['barbarian', 0, 15],
  ['barbarian', 5, 10],
];
const C = ticksOf(CONFIG.swing.cooldown);
const W = ticksOf(CONFIG.swing.windup);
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
  expect(state.dummy.armor === armor, `the dummy armor is ${state.dummy.armor}, expected ${armor}`);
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
  const modes = await g.page.locator('[data-testid^="btn-mode-"]').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-testid')));
  expect(modes.join(',') === 'btn-mode-training,btn-mode-friend,btn-mode-quick', `the title must list Training Arena, Play a Friend and Quick Match, got [${modes.join(', ')}]`);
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
  for (const [cls, want] of Object.entries(CLASS_TABLE)) {
    const got = {
      name: await g.text('class-name', `card-${cls}`),
      weapon: await g.text('class-weapon', `card-${cls}`),
      health: await g.text('class-health', `card-${cls}`),
      damage: await g.text('class-damage', `card-${cls}`),
      armor: await g.text('class-armor', `card-${cls}`),
    };
    expect(JSON.stringify(got) === JSON.stringify(want), `${cls} card shows ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
    for (const anim of ['idle', 'walk', 'swing', 'hit', 'defeat']) {
      await g.click(`preview-${anim}`, `card-${cls}`);
      expect((await g.pressed(`preview-${anim}`, `card-${cls}`)) === 'true', `${cls} chip ${anim} must be pressed after a click`);
    }
  }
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

await test('D4', 'Movement: 8 directions on both key sets at the config speed; fence and dummy are solid', async ({ open, note }) => {
  const g = await open();
  await g.toTraining('knight');
  await g.walkTo(-175, 0);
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
  await g.page.keyboard.down('KeyW'); // slide along the fence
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
  expect(maxR >= LIMIT - 1e-6, `the fighter never reached the fence (max ${maxR})`);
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
    expect(gaps.every((gap) => gap === C), `${how} held: gaps between swing starts are [${gaps.join(', ')}], expected all ${C}`);
    note(`${how} held: ${swings.length} swings, every gap ${C} ticks`);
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
  expect(hits.every((h) => swings.includes(h.tick - W)), `every hit of a stationary fighter must land ${W} ticks after its swing start`);
  expect(hits.every((h) => h.targetId === 'dummy' && h.attackerId === 0), 'hit events must be fighter 0 on the dummy');
});

await test('D6', 'The four damage values, read from the side panel and from the hit events', async ({ open, note }) => {
  const seen = [];
  for (const cls of ['knight', 'barbarian']) {
    const g = await open();
    await g.toTraining(cls);
    await g.walkTo(STRIKE_X, 0);
    for (const [c, armor, damage] of DAMAGE_TABLE.filter((row) => row[0] === cls)) {
      await setArmor(g, armor);
      const hit = await g.strikeDummy({ withSpace: armor === 5 });
      await g.page.waitForFunction((d) => document.querySelector('[data-testid="stat-last-hit"]').textContent.trim() === String(d), damage, { timeout: 2000 }).catch(() => {});
      const shown = await g.text('stat-last-hit');
      seen.push(`${c} vs armor ${armor}: event ${hit.damage}, panel ${shown}`);
      expect(hit.damage === damage, `${c} vs armor ${armor}: the hit event says ${hit.damage}, expected ${damage}`);
      expect(shown === String(damage), `${c} vs armor ${armor}: Last hit shows "${shown}", expected "${damage}"`);
      expect((await g.text('hud-dummy-armor')) === String(armor), `the HUD must show dummy armor ${armor}`);
    }
  }
  for (const line of seen) note(line);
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
  await setArmor(g, 5).catch(() => {});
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
    const lag = [0, 1, 2].find((k) => frames[i + k] && frames[i + k].numbers.some((n) => n.value === hit.damage && Math.abs(n.x - hit.x) <= 70 && n.y <= hit.y + 20 && n.y >= hit.y - 220));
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
  await g.walkTo(STRIKE_X, 0);
  for (let i = 0; i < 3; i += 1) await g.strikeDummy();
  await setArmor(g, 5);
  for (let i = 0; i < 2; i += 1) await g.strikeDummy({ withSpace: true });
  await setArmor(g, 0);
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
  note(`events: ${hits.length} hits, total ${total}, last ${last}; panel: ${JSON.stringify(shown)}`);
  expect(shown.last === String(last) && shown.total === String(total) && shown.count === String(hits.length), `panel ${JSON.stringify(shown)} does not match the events (last ${last}, total ${total}, count ${hits.length})`);
  const s = await g.state();
  expect(s.stats.totalDamage === total && s.stats.hitCount === hits.length && s.stats.lastHit === last, 'state.stats does not match the events');
  expect(hits.some((h) => h.damage === 15) && hits.some((h) => h.damage === 10), 'the sequence should include hits at both armor settings');
  expect(s.dummy.breakCount >= 1, 'the dummy should have broken once');
});

await test('D9', 'The dummy starts at 100, breaks at 0, cannot be hit while broken, and is back exactly one reset delay later', async ({ open, note }) => {
  const g = await open();
  await g.toTraining('barbarian');
  const start = (await g.state()).dummy;
  expect(start.health === 100 && start.maxHealth === 100 && start.broken === false, `the dummy must start at 100 health, got ${start.health}`);
  expect((await g.text('hud-dummy-health')) === '100', 'the HUD must show dummy health 100');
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
  expect(firstBreakHits.length === 7 && firstBreakHits.every((h) => h.damage === 15), `the Barbarian must break the armor 0 dummy with 7 hits of 15 (got ${firstBreakHits.length})`);
  expect(firstBreakHits[6].tick - firstBreakHits[0].tick === 6 * C, 'the seven hits must be one cooldown apart');
  const whileBroken = frames.filter((f) => f.tick > broke[0] && f.tick < reset[0]);
  expect(whileBroken.length > 20 && whileBroken.every((f) => f.broken === true && f.dHealth === 0), 'the dummy must stay broken at 0 health until the reset');
  const afterReset = frames.find((f) => f.tick >= reset[0]);
  const hitOnReset = hits.filter((h) => h.tick >= reset[0] && h.tick <= afterReset.tick).reduce((sum, h) => sum + h.damage, 0);
  expect(afterReset.dHealth === 100 - hitOnReset && afterReset.broken === false, `after the reset the dummy must be back at 100 (found ${afterReset.dHealth} with ${hitOnReset} damage since)`);
  expect(frames.every((f) => f.dx === start.x && f.dy === start.y), 'the dummy moved');
  expect(frames.every((f) => f.health === 100 && f.hudPlayer === '100'), 'the player health must stay 100');
  note(`breaks at ticks ${broke.slice(0, 2).join(', ')}; resets at ${reset.slice(0, 2).join(', ')} (${RESET} ticks later); no hit in between; 7 hits of 15 to break`);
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
  expect(frames.every((f) => f.hudPlayer === '100'), 'hud-player-health must stay 100');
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
  expect((await g.pressed('toggle-armor-0')) === 'true' && (await g.pressed('toggle-armor-5')) === 'false', 'the armor 0 toggle must start pressed');

  await g.walkTo(STRIKE_X, 0);
  await g.strikeDummy();
  const before = await g.state();
  const snap = (s) => JSON.stringify([s.dummy.health, s.stats, s.fighters[0].swing.count, s.fighters[0].health]);
  await g.page.keyboard.press('KeyT');
  await armorShown(g, 5);
  await g.page.keyboard.press('KeyT');
  await armorShown(g, 0);
  await g.click('toggle-armor-5');
  await armorShown(g, 5);
  await g.click('toggle-armor-5'); // pressing the pressed option again changes nothing
  await armorShown(g, 5);
  await g.click('toggle-armor-0');
  await armorShown(g, 0);
  await g.waitTicks(C + 12);
  const after = await g.state();
  expect(snap(after) === snap(before), `toggling the armor (T and buttons) changed health, statistics or swing count: ${snap(before)} -> ${snap(after)}`);

  // Space after a button click must swing, not press the button again.
  await g.page.keyboard.down('Space');
  await g.page.keyboard.up('Space');
  await g.waitTicks(C + 12);
  const later = await g.state();
  expect(later.fighters[0].swing.count === after.fighters[0].swing.count + 1, 'Space after a UI click must start one swing');
  expect(later.dummy.armor === 0, 'Space after a UI click must not toggle the armor again');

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
  expect((await g.state()).fighters[0].health === 100, 'the player lost health');

  // A fresh Start resets statistics and armor.
  await g.page.keyboard.press('KeyT');
  await g.click('btn-change-class');
  await g.click('btn-start');
  await g.waitTick(2);
  const fresh = await g.state();
  expect(fresh.dummy.armor === CONFIG.training.dummy.defaultArmor && fresh.stats.hitCount === 0 && fresh.stats.lastHit === null && fresh.dummy.health === 100, 'Start must create a fresh state with default armor and zero statistics');
  expect((await g.events()).length === 0 || (await g.events()).every((e) => e.tick <= fresh.tick + 5), 'events() must restart with the new state');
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
  // Damage at both armor options, swing spacing, reset delay.
  const touch = ALT.fighter.radius + d.radius;
  await g.walkTo(-(touch + 30), 0);
  for (const armor of d.armorOptions) {
    await setArmor(g, armor);
    const hit = await g.strikeDummy();
    const want = Math.max(0, ALT.classes.knight.baseDamage - armor);
    expect(!DAMAGE_TABLE.some((row) => row[2] === want), `fixture problem: the alternate damage ${want} is also a real damage value, so this check proves nothing`);
    expect(hit.damage === want && (await g.text('stat-last-hit')) === String(want), `Knight vs armor ${armor}: got ${hit.damage}, the alternate config gives ${want}`);
  }
  await g.aimAt(0, 0);
  await g.page.mouse.down();
  await g.page.waitForFunction(() => window.__capy.events().some((e) => e.type === 'dummyReset'), null, { timeout: 40000 });
  await g.page.mouse.up();
  const ev = await g.events();
  const altC = ticksOf(ALT.swing.cooldown, ALT);
  const swings = ev.filter((e) => e.type === 'swing').map((e) => e.tick);
  const heldGaps = swings.slice(-4).slice(1).map((t, i) => t - swings.slice(-4)[i]);
  expect(heldGaps.length >= 2 && heldGaps.every((gap) => gap === altC), `held swing gaps [${heldGaps.join(', ')}], the alternate config gives ${altC}`);
  const broke = ev.find((e) => e.type === 'dummyBroken').tick;
  const reset = ev.find((e) => e.type === 'dummyReset').tick;
  expect(reset - broke === ticksOf(d.resetDelay, ALT), `reset after ${reset - broke} ticks, the alternate config gives ${ticksOf(d.resetDelay, ALT)}`);
  note(`alternate build: cards, health ${d.maxHealth}, armor options ${d.armorOptions.join('/')}, speed ${ALT.fighter.moveSpeed}, swing gap ${altC}, reset ${ticksOf(d.resetDelay, ALT)} all followed`);
});

await test('D15', 'The built file is one self-contained file: no external reference, and one WebSocket constructor as its only network API', async ({ note }) => {
  const html = readFileSync(demoFile, 'utf8');
  const external = findExternalReferences(html);
  expect(external.length === 0, `external references: ${external.join('; ')}`);
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  // Two inline classic scripts: the old-browser check (SPEC 6.5) and the game.
  expect(scripts.length === 2 && scripts.every((m) => !/\bsrc\s*=/.test(m[1]) && !/type\s*=\s*["']?module/.test(m[1])), `expected two inline classic scripts, found ${scripts.length}`);
  expect(!/<link\b(?![^>]*\bhref\s*=\s*["']data:)/i.test(html), 'a <link> without a data: href');
  const js = scripts.map((m) => m[2]).join('\n');
  for (const api of ['fetch(', 'XMLHttpRequest', 'EventSource', 'sendBeacon', 'import(']) expect(!js.includes(api), `the script contains "${api}"`);
  const sockets = js.split('new WebSocket(').length - 1;
  expect(sockets === 1, `the script contains ${sockets} WebSocket constructors, expected exactly one (the online modes' connection)`);
  const urls = [...html.matchAll(/https?:\/\/[^\s"'<>)]+/g)].map((m) => m[0]);
  const namespace = urls.filter((u) => u.startsWith('http://www.w3.org/'));
  const site = urls.filter((u) => /^https:\/\/capyduel\.com(\/|$)/.test(u));
  const others = [...new Set(urls.filter((u) => !namespace.includes(u) && !site.includes(u)))];
  // The site's own address appears in the link-preview <meta> tags and in the script (the game server's host).
  const metaUrls = [...html.matchAll(/<meta\b[^>]*content="(https?:[^"]+)"/gi)].map((m) => m[1]);
  expect(metaUrls.every((u) => u.startsWith('https://capyduel.com/')), `meta tags point at ${metaUrls.join(', ')}`);
  expect(others.length === 0, `http(s) strings that are neither the SVG namespace nor capyduel.com: ${others.slice(0, 5).join(', ')}`);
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
  await g.page.mouse.click(spot.x, spot.y, { button: 'right' });
  const hud = await g.loc('controls-hint').boundingBox();
  await g.page.mouse.click(hud.x + 20, hud.y + 20, { button: 'right' });
  await g.page.waitForTimeout(150);
  const menu = await g.page.evaluate(() => window.__menu);
  expect(menu.length === 2 && menu.every(Boolean), `${name}: a right click must not open the browser menu (contextmenu prevented: ${JSON.stringify(menu)})`);
  await g.page.mouse.move(spot.x, spot.y);
  await g.waitTicks(C + 5);
  expect((await swingCount(g)) === 2, `${name}: a right click must not swing`);
  await g.page.mouse.down();
  await g.page.mouse.up();
  await g.waitTicks(C + 5);
  expect((await swingCount(g)) === 3, `${name}: a left click after a right click must swing once`);
  done.push('context menu suppressed');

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
  await tall.click('toggle-armor-5');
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
  const g = await open();
  await g.page.waitForTimeout(400);
  await g.shot('01-title');
  await g.click('btn-mode-training');
  await g.page.waitForTimeout(300);
  await g.shot('02-class-select');
  for (const cls of ['knight', 'barbarian']) {
    await g.click(`card-${cls}`);
    for (const anim of ['idle', 'walk', 'swing', 'hit', 'defeat']) {
      await g.click(`preview-${anim}`, `card-${cls}`);
      await g.page.waitForTimeout(anim === 'defeat' ? 1100 : 260);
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
    } else {
      await g.page.mouse.up();
      await setArmor(g, 5);
      await g.strikeDummy();
      await g.shot('05-training-barbarian-armor5-hit');
      await g.walkTo(60, -120);
      await g.aimAt(200, -200);
      await g.waitTicks(4);
      await g.shot('05-training-barbarian-behind');
      await g.page.keyboard.down('KeyS');
      await g.waitTicks(100);
      await g.page.keyboard.up('KeyS');
      await g.aimAt(-200, 300);
      await g.waitTicks(4);
      await g.shot('05-training-barbarian-at-fence');
      await g.page.mouse.down();
      await g.page.waitForFunction(() => window.__capy.state().fighters[0].swing.phase === 'active', null, { timeout: 3000 });
      await g.shot('05-training-barbarian-at-fence-swing');
      await g.page.mouse.up();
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
  await test(`D17-${name}`, `Navigation, the four damage values and a clean load in ${name}`, async ({ open, note }) => {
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
          const hit = await g.strikeDummy({ withSpace: armor === 5 });
          await g.page.waitForTimeout(80);
          const shown = await g.text('stat-last-hit');
          seen.push(`${c} vs ${armor}: ${hit.damage}`);
          expect(hit.damage === damage && shown === String(damage), `${name}: ${c} vs armor ${armor} gave ${hit.damage} (panel "${shown}"), expected ${damage}`);
        }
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
