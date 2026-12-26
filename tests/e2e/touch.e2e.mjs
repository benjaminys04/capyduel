#!/usr/bin/env node
// End-to-end playtest of the touch controls (SPEC.md 10.6, tests M1 to M10 and M12 to M14, and 10.12, test C16).
// An emulated phone plays the built page. Its fingers are real touch input, sent through Chrome's own input pipeline
// (several fingers at once, each put down, moved and lifted on its own), so the browser's made-up mouse events and
// clicks behave as on a device. The DOM is read through data-testid, the game through window.__capy.
//
//   node tests/e2e/touch.e2e.mjs [--server 127.0.0.1:8787] [--offline] [--live] [--only M1,M3] [--out <folder>] [--resolve host=ip]
//
//   (default)  Training tests on the built file; the online tests (M7, M8, M13) against a local server started with
//              `npx wrangler dev --port 8787 --ip 127.0.0.1`
//   --offline  skip the online tests (no server needed)
//   --live     everything on https://capyduel.com
//   --resolve  make Chrome reach a host at a given address (right after a deploy, when this computer's name cache is stale)
//
// Needs real browsers: run it outside the command sandbox. Always headless.
// Output: out/e2e-touch/report.md, report.json and screenshots in out/e2e-touch/shots/ (or under --out).
import { chromium, webkit } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterHit, checkDuel, checkGuide, checkHit, checkTraining, damageOf, dpsOf, duelShots, watchDuel } from './armor-checks.mjs';
import { CONFIG } from '../../src/config.js';
import { TOUCH } from '../../src/client/touch.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const flag = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
const only = flag('only') ? new Set(flag('only').split(',')) : null;
const live = args.includes('--live');
const offline = args.includes('--offline');
const server = flag('server') || '127.0.0.1:8787';
const base = live ? `https://${CONFIG.net.host}` : `http://${server}`;
const outDir = path.resolve(ROOT, flag('out') || (live ? 'out/e2e-touch-live' : 'out/e2e-touch'));
const shotDir = path.join(outDir, 'shots');
mkdirSync(shotDir, { recursive: true });
const fileUrl = pathToFileURL(path.join(ROOT, 'capy-duel-demo.html')).href;
const pageUrl = live ? `${base}/` : fileUrl; // where the Training tests open the game

const tid = (id) => `[data-testid="${id}"]`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
class Failure extends Error {}
function expect(ok, message) {
  if (!ok) throw new Failure(message);
}
const near = (a, b, tolerance) => Math.abs(a - b) <= tolerance;
const TICK = CONFIG.tickRate;
const ticksOf = (seconds) => Math.max(1, Math.round(seconds * TICK));
const KIT = Object.fromEntries(Object.entries(CONFIG.kits).map(([cls, k]) => {
  const windup = ticksOf(k.swing.windup);
  const lockedTicks = windup + ticksOf(k.swing.active);
  return [cls, {
    windup, lockedTicks, moveFactor: k.swing.moveFactor, length: Math.max(lockedTicks, ticksOf(k.swing.cooldown)),
    roll: ticksOf(k.roll.time), rollCd: ticksOf(k.roll.cooldown), rollDist: k.roll.distance,
    push: k.knockback.distance, combo: k.combo,
  }];
}));
const ROLL_BUFFER = ticksOf(CONFIG.roll.inputBuffer);
const [low, high] = CONFIG.training.dummy.armorOptions;
const [lowToggle, highToggle] = CONFIG.training.dummy.armorOptions.map(a => `toggle-armor-${a}`);
const valuesOf = attacker => {
  const { combo } = KIT[attacker];
  return [damageOf(attacker), ...(combo ? [damageOf(attacker, combo.damageFactor)] : [])];
};
const pushOf = (cls, power = 1) => KIT[cls].push * (power > 1 ? KIT[cls].combo.knockbackFactor : 1);
const SPEED = CONFIG.fighter.moveSpeed;
const STEP = SPEED / TICK; // wu per tick at full speed
const REACH = Math.min(CONFIG.kits.knight.swing.reach, CONFIG.kits.barbarian.swing.reach);
const BODY = CONFIG.fighter.radius;
const ISLAND = CONFIG.arena.grassRadius;
const ARENA = ISLAND + CONFIG.arena.waterWidth;
const W = 874;
const H = 402; // the phone of the tests, landscape, CSS px
const SIZES = [[874, 402], [844, 390], [667, 375], [667, 325], [640, 304]]; // SPEC 10.6 M2
const NOTCHED = [[874, 350, 62, 21], [640, 328, 44, 21], [640, 304, 0, 24]]; // width, height, side insets, bottom inset
const RING_EDGE = TOUCH.travel + TOUCH.knob / 2 + 8; // the drawn ring's centre keeps this far from every window edge (SPEC 6.4)
const LOCKED_PHASES = new Set(['windup', 'active']);
// Two places on the right half of that phone where a thumb meets no panel: the grass of the arena (the canvas),
// and the bar beside the stage (the page background).
const GRASS = { x: 542, y: 201 };
const BESIDE = { x: W - 30, y: 150 };
const angleDiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const deg = (radians) => (radians * 180) / Math.PI;

// ---------------------------------------------------------------------------------------------------------------
// One browser page and the hands on it. kind: 'phone' (touch only), 'laptop' (a computer with a touch screen),
// 'computer' (keyboard and mouse only).
class Device {
  constructor(page, label, kind) {
    this.page = page;
    this.label = label;
    this.kind = kind;
    this.fingers = new Map();
    this.consoleErrors = [];
    this.toolStyles = 0;
    this.pageErrors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') this.consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => this.pageErrors.push(e.message));
  }

  static async open(browser, label, url = pageUrl, { kind = 'phone', width = W, height = H, wait = 'title', engine = 'chrome', userAgent } = {}) {
    const options =
      kind === 'computer' ? { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 }
      : kind === 'laptop' ? { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, hasTouch: true }
      : { viewport: { width, height }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
    if (userAgent) options.userAgent = userAgent;
    const context = await browser.newContext(options);
    if (kind === 'laptop') {
      // Chrome's touch emulation reports a touch-only device. A laptop with a touch screen has a mouse as its first pointer.
      await context.addInitScript(() => {
        const real = window.matchMedia.bind(window);
        const no = (media) => ({ matches: false, media, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false });
        window.matchMedia = (query) => (/hover:\s*none|pointer:\s*coarse/.test(query) ? no(query) : real(query));
      });
    }
    const page = await context.newPage();
    const device = new Device(page, label, kind);
    device.context = context;
    device.engine = engine;
    if (engine === 'chrome' && kind !== 'computer') device.cdp = await context.newCDPSession(page);
    await page.goto(url);
    await page.waitForFunction((want) => window.__capy && window.__capy.screen() === want, wait, { timeout: 20000 });
    return device;
  }
  async close() {
    await this.context.close();
  }

  // ---- fingers: real touch points, each with its own id
  async sendTouch(type, points) {
    const touchPoints = points.map(([id, p]) => ({ id, x: p.x, y: p.y, radiusX: 11, radiusY: 11, force: 1 }));
    await this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  }
  async fingerDown(id, x, y) {
    this.fingers.set(id, { x, y });
    await this.sendTouch('touchStart', [...this.fingers]);
  }
  async fingerMove(id, x, y) {
    expect(this.fingers.has(id), `test bug: finger ${id} is not down`);
    this.fingers.set(id, { x, y });
    await this.sendTouch('touchMove', [...this.fingers]);
  }
  async fingerUp(id) {
    const point = this.fingers.get(id);
    if (!point) return;
    this.fingers.delete(id);
    await this.sendTouch('touchEnd', [[id, point]]);
  }
  async fingersUp() {
    if (!this.cdp) return;
    this.fingers.clear();
    await this.sendTouch('touchEnd', []).catch(() => {});
  }
  async fingersCancel() {
    this.fingers.clear();
    await this.sendTouch('touchCancel', []);
  }
  async tapAt(x, y, { hold = 40, id = 9 } = {}) {
    if (!this.cdp) {
      await this.page.touchscreen.tap(x, y); // WebKit: Playwright's own single tap
      return;
    }
    await this.fingerDown(id, x, y);
    await sleep(hold);
    await this.fingerUp(id);
  }
  async box(id) {
    const box = await this.loc(id).first().boundingBox();
    expect(box, `${this.label}: ${id} has no box (not rendered)`);
    return { ...box, cx: box.x + box.width / 2, cy: box.y + box.height / 2 };
  }
  // A tap on a control, after checking that the control is really what a finger would hit there.
  async tap(id) {
    const box = await this.box(id);
    const hit = await this.page.evaluate(({ x, y, sel }) => {
      const top = document.elementFromPoint(x, y);
      const want = document.querySelector(sel);
      return { ok: !!top && !!want && (top === want || want.contains(top)), top: top ? top.getAttribute('data-testid') || top.id || top.className || top.tagName : null };
    }, { x: box.cx, y: box.cy, sel: tid(id) });
    expect(hit.ok, `${this.label}: a tap on ${id} at ${box.cx.toFixed(0)}, ${box.cy.toFixed(0)} would land on "${hit.top}"`);
    await this.tapAt(box.cx, box.cy);
  }

  // ---- reading the page
  loc(id) {
    return this.page.locator(tid(id));
  }
  async text(id) {
    return ((await this.loc(id).first().textContent()) || '').trim();
  }
  async attr(id, name) {
    return this.loc(id).first().getAttribute(name);
  }
  async visible(id) {
    return this.page.evaluate((sel) => {
      const node = document.querySelector(sel);
      if (!node) return false;
      for (let n = node; n && n.nodeType === 1; n = n.parentElement) if (n.hasAttribute('hidden')) return false;
      const r = node.getBoundingClientRect();
      const cs = getComputedStyle(node);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
    }, tid(id));
  }
  async waitVisible(id, timeout = 10000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (await this.visible(id)) return;
      await sleep(50);
    }
    throw new Failure(`${this.label}: ${id} did not become visible within ${timeout} ms (screen ${await this.screen()})`);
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
  net() {
    return this.page.evaluate(() => window.__capy.net());
  }
  touch() {
    return this.page.evaluate(() => window.__capy.touch());
  }
  mode() {
    return this.page.evaluate(() => document.documentElement.dataset.input);
  }
  // The local fighter, with the tick of the state it was read from.
  me() {
    return this.page.evaluate(() => {
      const s = window.__capy.state();
      if (!s) return null;
      const n = window.__capy.net();
      const f = s.fighters[s.mode === 'training' || !n || n.you == null ? 0 : n.you];
      return { tick: s.tick, x: f.x, y: f.y, aim: f.aim, phase: f.swing.phase, count: f.swing.count, angle: f.swing.angle, health: f.health, rolls: f.roll.count };
    });
  }
  phase() {
    return this.page.evaluate(() => {
      const node = document.querySelector('[data-testid="screen-duel"]');
      return node ? node.getAttribute('data-phase') : null;
    });
  }
  async expectScreen(name, timeout = 10000) {
    await this.page.waitForFunction((n) => window.__capy.screen() === n, name, { timeout }).catch(() => {});
    await this.frames(2); // the touch layer follows the screen within one rendered frame
    const now = await this.screen();
    await checkGuide(this.page);
    expect(now === name, `${this.label}: expected screen "${name}", the hook says "${now}"`);
  }
  async waitPhase(phase, timeout = 15000) {
    await this.page
      .waitForFunction((p) => document.querySelector('[data-testid="screen-duel"]')?.getAttribute('data-phase') === p, phase, { timeout })
      .catch(() => {});
    const now = await this.phase();
    expect(now === phase, `${this.label}: expected arena phase "${phase}", got "${now}"`);
  }
  async resize(width, height) {
    await this.page.setViewportSize({ width, height });
    await sleep(250);
  }
  async waitTicks(count) {
    const target = (await this.me()).tick + count;
    await this.page.waitForFunction((tick) => window.__capy.state().tick >= tick, target, { timeout: 5000 + count * 2000 / TICK });
  }
  // Waits until the page has rendered `count` more animation frames.
  frames(count = 2) {
    return this.page.evaluate((n) => new Promise((resolve) => {
      const step = () => (n-- > 0 ? requestAnimationFrame(step) : resolve());
      step();
    }), count);
  }
  // A phone's notch and home bar: sets env(safe-area-inset-*) and returns what the page then measures.
  async insets({ left = 0, right = 0, bottom = 0, top = 0 } = {}) {
    await this.cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, left, bottom, right } });
    await sleep(150);
    return this.page.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;left:env(safe-area-inset-left,0px);right:env(safe-area-inset-right,0px);bottom:env(safe-area-inset-bottom,0px);top:env(safe-area-inset-top,0px)';
      document.body.append(probe);
      const r = probe.getBoundingClientRect();
      probe.remove();
      return { left: r.left, right: innerWidth - r.right, bottom: innerHeight - r.bottom, top: r.top };
    });
  }
  // What a finger at this point would touch.
  under(x, y) {
    return this.page.evaluate(({ x, y }) => {
      const top = document.elementFromPoint(x, y);
      return top ? top.closest('[data-testid]')?.getAttribute('data-testid') || top.id || top.tagName : null;
    }, { x, y });
  }
  // The game state at the moment the page receives the end or the cancel of a touch, before the game handles it.
  async armLiftProbe() {
    await this.page.evaluate(() => {
      window.__lift = null;
      const grab = (event) => {
        const s = window.__capy.state();
        if (!s) return;
        const f = s.fighters[0];
        window.__lift = { type: event.type, tick: s.tick, x: f.x, y: f.y, count: f.swing.count };
        window.removeEventListener('touchend', grab, true);
        window.removeEventListener('touchcancel', grab, true);
      };
      window.addEventListener('touchend', grab, true);
      window.addEventListener('touchcancel', grab, true);
    });
  }
  liftProbe() {
    return this.page.evaluate(() => window.__lift);
  }
  // Every click that reaches the page from now on (a click the game swallows is not counted).
  async countClicks() {
    await this.page.evaluate(() => {
      window.__clicks = [];
      if (window.__clicksOn) return;
      window.__clicksOn = true;
      window.addEventListener('click', (event) => {
        window.__clicks.push({ id: event.target.closest?.('[data-testid]')?.getAttribute('data-testid') || event.target.tagName, trusted: event.isTrusted });
      }, true);
    });
  }
  clicks() {
    return this.page.evaluate(() => window.__clicks);
  }
  // Where the touch controls, the panels and the arena are, in client px.
  geometry() {
    return this.page.evaluate(([arenaRadius, lowToggle, highToggle]) => {
      const q = (id) => document.querySelector(`[data-testid="${id}"]`);
      const shown = (el) => {
        if (!el) return false;
        for (let n = el; n && n.nodeType === 1; n = n.parentElement) if (n.hasAttribute('hidden')) return false;
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
      };
      const rect = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.left, y: r.top, w: r.width, h: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
      };
      const stage = document.getElementById('stage').getBoundingClientRect();
      const scale = stage.width / 1280;
      const scaleY = stage.height / 720;
      const centre = window.__capy.toClient(0, 0);
      const side = document.querySelector('#ui .side');
      const stageY = (el) => (el ? (el.getBoundingClientRect().bottom - stage.top) / scaleY : null);
      const pointer = (el) => (el ? getComputedStyle(el).pointerEvents : null);
      return {
        w: innerWidth, h: innerHeight, scale, mode: document.documentElement.dataset.input,
        layer: shown(q('touch-layer')), rotate: shown(q('touch-rotate')),
        layerPointer: pointer(q('touch-layer')), stickPointer: pointer(q('touch-stick')), swingPointer: pointer(q('touch-swing')),
        stick: rect(q('touch-stick')), knob: rect(q('touch-knob')), swing: rect(q('touch-swing')), rotateRect: rect(q('touch-rotate')),
        roll: rect(q('touch-roll')), rollPointer: pointer(q('touch-roll')), rollShown: shown(q('touch-roll')),
        rollHeld: q('touch-roll')?.dataset.held, rollReady: q('touch-roll')?.dataset.ready, hook: window.__capy.touch(),
        rotateTitle: q('touch-rotate-title')?.textContent.trim() ?? null, rotateHelp: q('touch-rotate-help')?.textContent.trim() ?? null,
        rotateHelpShown: shown(q('touch-rotate-help')), oldBrowser: shown(q('old-browser')),
        weapon: q('touch-swing')?.getAttribute('data-weapon'), held: q('touch-swing')?.getAttribute('data-held'),
        panels: [...document.querySelectorAll('#ui .panel, #ui .btn, #ui .side, #ui .toggle-option')].filter(shown).map((el) => ({ id: el.getAttribute('data-testid') || el.className, ...rect(el) })),
        toggleSlots: [lowToggle, highToggle].map(id => {
          const el = q(id);
          return [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight];
        }),
        arena: { cx: centre.x, cy: centre.y, r: arenaRadius * Math.max(scale, scaleY) },
        hints: ['controls-hint', 'duel-controls'].filter((id) => shown(q(id))),
        pressT: shown(document.querySelector('#ui .armor-key')),
        sideBottom: shown(side) ? stageY(side) : null,
        // the damage per second tile, the Last hit box and the panel that holds them (SPEC 8.1)
        dps: [document.querySelector('#ui .tile-wide'), document.querySelector('#ui .last-hit'), side].map((el) => (shown(el) ? rect(el) : null)),
        heights: Object.fromEntries(['btn-change-class', 'btn-menu', 'btn-leave', lowToggle, highToggle].map((id) => [id, shown(q(id)) ? q(id).offsetHeight : null])),
        fonts: Object.fromEntries(['btn-change-class', 'btn-menu', 'btn-leave'].map((id) => [id, shown(q(id)) ? parseFloat(getComputedStyle(q(id)).fontSize) : null])),
        scroll: [window.scrollX, window.scrollY],
      };
    }, [ARENA, lowToggle, highToggle]);
  }
  async shot(name) {
    const file = path.join(shotDir, `${name}.png`);
    await this.page.screenshot({ path: file }).catch(() => {});
    // Playwright's WebKit puts a style element of its own into the page for every screenshot, and the page's
    // policy (SPEC 9.7) refuses it: one console error per screenshot that the game did not cause.
    if (this.engine === 'webkit') this.toolStyles += 1;
    return file;
  }
  // One sample per animation frame: the local fighter and the stick.
  async startRecorder(withRoll = false) {
    await this.page.evaluate((withRoll) => {
      const button = document.querySelector('[data-testid="touch-roll"]');
      window.__rec = { on: true, frames: [] };
      const loop = () => {
        if (!window.__rec.on) return;
        const s = window.__capy.state();
        if (s) {
          const n = window.__capy.net();
          const f = s.fighters[s.mode === 'training' || !n || n.you == null ? 0 : n.you];
          const t = window.__capy.touch();
          const frame = { tick: s.tick, x: f.x, y: f.y, phase: f.swing.phase, count: f.swing.count, stick: t.stick.active, held: t.swing.held };
          if (withRoll) {
            const r = button.getBoundingClientRect();
            Object.assign(frame, {
              aim: f.aim, roll: f.roll, cd: f.rollCooldownLeft, buffer: f.rollBufferLeft, rollTicks: f.rollTicks,
              hook: t.roll, domHeld: button.dataset.held, domReady: button.dataset.ready,
              cx: r.left + r.width / 2, cy: r.top + r.height / 2,
            });
          }
          window.__rec.frames.push(frame);
        }
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }, withRoll);
  }
  async stopRecorder() {
    return this.page.evaluate(() => {
      window.__rec.on = false;
      return window.__rec.frames;
    });
  }

  // ---- the menus, by taps
  async typeName(name) {
    await this.tap('input-name');
    await this.page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    await this.page.keyboard.press('Backspace');
    await this.page.keyboard.type(name, { delay: 15 });
    const value = await this.loc('input-name').inputValue();
    expect(value === name, `${this.label}: the name field holds "${value}" after typing "${name}"`);
  }
  async pickAndStart({ mode, classId, name }) {
    if (mode) await this.tap(`btn-mode-${mode}`);
    await this.expectScreen('classSelect');
    if (name !== undefined) await this.typeName(name);
    await this.tap(`card-${classId}`);
    await this.tap('btn-start');
  }
  async enterTraining(classId = 'knight') {
    await this.pickAndStart({ mode: 'training', classId });
    await this.expectScreen('training');
    await sleep(TOUCH.tapGuard * 1000 + 150); // past the tap guard that follows every screen change
  }
  // Walks to within `distance` wu of a point with the stick, then lifts the thumb.
  async walkTo(x, y, distance, base = { x: 150, y: 250 }) {
    await this.fingerDown(1, base.x, base.y);
    const deadline = Date.now() + 8000;
    for (;;) {
      const me = await this.me();
      const dx = x - me.x;
      const dy = y - me.y;
      const d = Math.hypot(dx, dy);
      if (d <= distance) break;
      expect(Date.now() < deadline, `${this.label}: could not walk to ${x}, ${y} (now at ${me.x.toFixed(0)}, ${me.y.toFixed(0)})`);
      await this.fingerMove(1, base.x + (40 * dx) / d, base.y + (40 * dy) / d);
      await sleep(16);
    }
    await this.fingerUp(1);
    await sleep(60);
  }
}

// ---------------------------------------------------------------------------------------------------------------
const results = [];
// A laptop that goes to sleep in the middle of a test stops the pages, the server and this script alike, and what
// the test finds afterwards is not the game's doing. A timer that should fire twice a second notices the gap, and a
// test that failed across one says so.
let stood = 0;
let beat = Date.now();
setInterval(() => {
  const now = Date.now();
  if (now - beat > 3000) stood += now - beat;
  beat = now;
}, 500).unref();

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
  const stoodBefore = stood;
  const entry = { id, title, status: 'pass', notes: [], error: null };
  const note = (text) => entry.notes.push(text);
  const devices = [];
  const track = (...list) => {
    devices.push(...list);
    return list;
  };
  try {
    await fn({ note, track });
  } catch (err) {
    entry.status = 'FAIL';
    entry.error = err instanceof Failure ? err.message : err && err.stack ? err.stack.split('\n').slice(0, 4).join(' | ') : String(err);
    if (stood > stoodBefore) entry.error += ` [this machine stood still for ${Math.round((stood - stoodBefore) / 1000)} s during the test, most likely asleep: run it again]`;
    entry.error += await slowFrames();
    for (const d of devices) await d.shot(`FAIL-${id}-${d.label}`);
  }
  for (const d of devices) {
    await d.fingersUp().catch(() => {});
    let toolStyles = d.toolStyles;
    const errors = d.consoleErrors.filter((t) => {
      if (/WebSocket connection to .* failed|ERR_INTERNET_DISCONNECTED/i.test(t)) return false;
      if (toolStyles > 0 && /^Refused to apply a stylesheet/.test(t)) {
        toolStyles -= 1; // see shot()
        return false;
      }
      return true;
    });
    for (const [what, list] of [['console errors', errors], ['page errors', d.pageErrors]]) {
      if (!list.length) continue;
      note(`${d.label} ${what}: ${list.slice(0, 3).join(' | ')}`);
      if (entry.status === 'pass') {
        entry.status = 'FAIL';
        entry.error = `${d.label}: ${what}`;
      }
    }
    await d.close().catch(() => {});
  }
  entry.ms = Date.now() - started;
  results.push(entry);
  console.log(`${entry.status === 'pass' ? 'PASS' : 'FAIL'}  ${id}  ${title}  (${(entry.ms / 1000).toFixed(1)} s)${entry.error ? `\n      ${entry.error}` : ''}${entry.notes.length ? `\n      ${entry.notes.join('\n      ')}` : ''}`);
}

const circleHitsRect = (c, radius, r) => Math.hypot(c.cx - Math.max(r.x, Math.min(c.cx, r.x + r.w)), c.cy - Math.max(r.y, Math.min(c.cy, r.y + r.h))) < radius - 0.5;
const hitsOf = async (d) => (await d.events()).filter((e) => e.type === 'hit');
const swingsOf = async (d) => (await d.events()).filter((e) => e.type === 'swing');

// Replay each swing independently of the reported power. A miss clears the streak.
function replayCombo(events, classes, label) {
  for (const [id, cls] of classes.entries()) {
    const { windup, lockedTicks, combo } = KIT[cls];
    const hits = events.filter((e) => e.type === 'hit' && e.attackerId === id);
    let streak = 0;
    let used = 0;
    for (const swing of events.filter((e) => e.type === 'swing' && e.id === id)) {
      const hit = hits[used];
      if (!hit || hit.tick >= swing.tick + lockedTicks) {
        streak = 0;
        continue;
      }
      expect(hit.tick >= swing.tick + windup, `${label}: ${cls} hit at ${hit.tick} outside the hit window of swing ${swing.tick}`);
      used++;
      if (combo) streak++;
      const big = combo && streak === combo.hits;
      const power = big ? combo.damageFactor : 1;
      if (big) streak = 0;
      expect(hit.power === power && hit.streak === streak,
        `${label}: ${cls} hit at ${hit.tick} has power/streak ${hit.power}/${hit.streak}, expected ${power}/${streak}`);
    }
    expect(used === hits.length, `${label}: ${hits.length - used} unmatched hits by ${cls}`);
  }
}

function checkRollButton(g, held, ready, label) {
  const roll = g.hook.roll;
  expect(g.rollShown === g.layer && g.hook.visible === g.layer, `${label}: roll visibility disagrees with the layer`);
  expect(roll && roll.held === held && g.rollHeld === String(held) && g.rollReady === String(roll.ready),
    `${label}: expected held ${held}, got DOM held/ready ${g.rollHeld}/${g.rollReady}, hook ${JSON.stringify(roll)}`);
  if (ready !== undefined) expect(roll.ready === ready, `${label}: expected ready ${ready}, hook ${JSON.stringify(roll)}`);
  const placed = g.layer ? near(roll.x, g.roll.cx, 1) && near(roll.y, g.roll.cy, 1) : roll.x === null && roll.y === null;
  expect(placed, `${label}: roll hook ${JSON.stringify(roll)}, button ${JSON.stringify(g.roll)}`);
}

function checkControls(g, label, side = 0, bottom = 0) {
  const controls = [['stick', g.stick, TOUCH.ring], ['swing button', g.swing, TOUCH.button], ['roll button', g.roll, TOUCH.roll]];
  const x = g.w - Math.max(TOUCH.buttonInset, side + TOUCH.button / 2 + 8) - TOUCH.rollGap;
  const y = g.h - Math.max(Math.max(TOUCH.buttonInset, bottom + TOUCH.button / 2 + 8) - TOUCH.rollDrop, bottom + TOUCH.roll / 2 + 8);
  expect(g.rollShown && g.rollPointer === 'auto' && near(g.roll.cx, x, 1) && near(g.roll.cy, y, 1),
    `${label}: wanted a tappable roll button at ${x}, ${y}, got ${JSON.stringify(g.roll)}`);
  const checked = [];
  for (const [name, c, size] of controls) {
    expect(near(c.w, size, 1.5) && near(c.h, size, 1.5), `${label}: the ${name} is ${c.w.toFixed(1)} × ${c.h.toFixed(1)} px, ${size} wanted`);
    const r = Math.max(c.w, c.h) / 2;
    const clearance = Math.min(c.cx - side, g.w - side - c.cx, c.cy, g.h - bottom - c.cy) - r;
    expect(clearance >= 8 - 0.5, `${label}: the ${name} is only ${clearance.toFixed(1)} px inside the safe edge`);
    for (const other of checked) {
      expect(Math.hypot(c.cx - other.cx, c.cy - other.cy) >= r + other.r, `${label}: the ${name} overlaps the ${other.name}`);
    }
    checked.push({ name, cx: c.cx, cy: c.cy, r });
    const over = g.panels.filter((panel) => circleHitsRect(c, r, panel)).map((panel) => panel.id);
    expect(over.length === 0, `${label}: the ${name} covers ${over.join(', ')}`);
    const waterAllowed = c === g.roll && g.w < 720;
    const radius = waterAllowed ? g.arena.r * ISLAND / ARENA : g.arena.r;
    const gap = Math.hypot(c.cx - g.arena.cx, c.cy - g.arena.cy) - r - radius;
    expect(gap >= -0.5, `${label}: the ${name} reaches ${(-gap).toFixed(1)} px into the ${waterAllowed ? 'island' : 'arena circle'}`);
  }
}

const pin = flag('resolve');
const chrome = await chromium.launch({ channel: 'chrome', headless: true, args: pin ? [`--host-resolver-rules=MAP ${pin.replace('=', ' ')}`] : [] });

// ---------------------------------------------------------------------------------------------------------------
await test('M1', 'An upright phone gets the rotate prompt on the title and in an arena; sideways it plays by touch', async ({ note, track }) => {
  const [p] = track(await Device.open(chrome, 'phone', pageUrl, { width: 402, height: 874 }));
  let g = await p.geometry();
  expect(g.mode === 'touch', `an upright phone starts in input mode "${g.mode}"`);
  expect(g.rotate && !g.layer, `upright on the title: rotate prompt shown ${g.rotate}, touch layer shown ${g.layer}`);
  expect(g.rotateTitle === 'Turn your phone sideways to play', `the rotate prompt reads "${g.rotateTitle}"`);
  expect(g.rotateHelpShown && g.rotateHelp === 'Screen not turning? Switch off rotation lock, or open this page in Safari or Chrome.', `the help line of the rotate prompt reads "${g.rotateHelp}" (shown: ${g.rotateHelpShown})`);
  expect(near(g.rotateRect.x, 0, 0.5) && near(g.rotateRect.y, 0, 0.5) && near(g.rotateRect.w, g.w, 1) && near(g.rotateRect.h, g.h, 1), `the rotate prompt covers ${JSON.stringify(g.rotateRect)} of a ${g.w} × ${g.h} window`);
  const button = await p.box('btn-mode-training');
  const over = await p.under(button.cx, button.cy);
  expect(String(over).startsWith('touch-rotate'), `upright, a finger on the place of the Training button would touch "${over}"`);
  await p.tapAt(button.cx, button.cy);
  await sleep(350);
  expect((await p.screen()) === 'title', 'a tap went through the rotate prompt to the Training button');
  await p.shot('01-rotate-prompt');

  await p.resize(W, H);
  g = await p.geometry();
  expect(!g.rotate && g.mode === 'touch', `sideways: rotate prompt shown ${g.rotate}, mode ${g.mode}`);
  expect(!g.layer, 'the touch layer shows on the title screen');
  await p.enterTraining('knight');
  g = await p.geometry();
  expect(g.layer, 'sideways in Training the touch layer is hidden');

  // Turned upright with both thumbs down: the prompt comes, the walk and the swing stop.
  await p.fingerDown(1, 150, 250);
  await p.fingerMove(1, 150, 290);
  await p.fingerDown(2, GRASS.x, GRASS.y);
  await sleep(250);
  const down = await p.touch();
  expect(down.stick.active && down.swing.held && (await p.me()).y > 8, `test setup: before the turn the hook says ${JSON.stringify(down)}`);
  await p.resize(402, 874);
  g = await p.geometry();
  expect(g.rotate && !g.layer, `upright in Training: rotate prompt shown ${g.rotate}, touch layer shown ${g.layer}`);
  const held = await p.touch();
  expect(!held.stick.active && !held.swing.held && held.rotate, `under the prompt the hook says ${JSON.stringify(held)}`);
  const s1 = await p.me();
  await p.waitTicks(KIT.knight.length + 2); // a swing still held would repeat
  const s2 = await p.me();
  expect(Math.hypot(s2.x - s1.x, s2.y - s1.y) < 0.01, 'the fighter kept walking under the rotate prompt');
  expect(s2.count === s1.count, `the swing kept repeating under the rotate prompt (${s1.count} → ${s2.count} swings)`);

  // Taps on the places of the buttons below the prompt do nothing.
  const armor = (await p.state()).dummy.armor;
  for (const id of ['btn-menu', highToggle]) {
    const box = await p.box(id);
    const top = await p.under(box.cx, box.cy);
    expect(String(top).startsWith('touch-rotate'), `upright, a finger on the place of ${id} would touch "${top}"`);
    await p.tapAt(box.cx, box.cy, { id: 8 });
    await sleep(200);
  }
  expect((await p.screen()) === 'training' && (await p.state()).dummy.armor === armor, `a tap went through the rotate prompt: screen ${await p.screen()}, armor ${(await p.state()).dummy.armor}`);
  const s3 = await p.me();
  expect(s3.count === s2.count && Math.hypot(s3.x - s2.x, s3.y - s2.y) < 0.01, 'a tap on the rotate prompt played the game');
  await p.shot('02-rotate-prompt-arena');

  // Turned back with both thumbs still down: nothing starts again until they are lifted and put down.
  await p.resize(W, H);
  g = await p.geometry();
  expect(g.layer && !g.rotate, 'back sideways the touch layer did not return');
  await p.fingerMove(1, 150, 300);
  await p.fingerMove(2, GRASS.x + 12, GRASS.y);
  await p.waitTicks(KIT.knight.length + 2);
  const back = await p.touch();
  const s4 = await p.me();
  expect(!back.stick.active && !back.swing.held, `thumbs that stayed down through the turn are tracked again: ${JSON.stringify(back)}`);
  expect(s4.count === s3.count && Math.hypot(s4.x - s3.x, s4.y - s3.y) < 0.01, 'thumbs that stayed down through the turn play again without being lifted');
  await p.fingersUp();
  await sleep(120);
  await p.tapAt(GRASS.x, GRASS.y);
  await sleep(250);
  expect((await p.me()).count === s4.count + 1, 'after turning back a fresh tap on the right did not swing');
  note(`prompt: "${g.rotateTitle}" / "${g.rotateHelp}"; walking and swinging stopped at ${s1.x.toFixed(1)}, ${s1.y.toFixed(1)} when the phone turned upright with both thumbs down`);
});

await test('M2', 'Title to Training by taps; stick, swing and roll sit clear of panels, each other and the island', async ({ note, track }) => {
  const [p] = track(await Device.open(chrome, 'phone'));
  expect((await p.mode()) === 'touch', `a phone starts in input mode "${await p.mode()}"`);
  await p.shot('armor-title');
  await checkGuide(p.page);
  const menu = await p.touch();
  checkRollButton(await p.geometry(), false, false, 'title');
  expect(menu.visible === false && [menu.stick.x, menu.stick.y, menu.stick.knobX, menu.stick.knobY, menu.swing.x, menu.swing.y].every((v) => v === null), `on the title the hook says ${JSON.stringify(menu)}`);
  await p.enterTraining('barbarian');
  let g = await p.geometry();
  expect(g.layer && !g.rotate, `in Training: touch layer shown ${g.layer}, rotate prompt shown ${g.rotate}`);
  expect(g.layerPointer === 'none' && g.stickPointer === 'auto' && g.swingPointer === 'auto', `pointer-events: layer ${g.layerPointer}, stick ${g.stickPointer}, swing ${g.swingPointer}`);
  expect(TOUCH.ring === 112 && TOUCH.knob === 52 && TOUCH.travel === 44 && TOUCH.deadZone === 10 && TOUCH.stickInset === 84 && TOUCH.button === 96 && TOUCH.buttonInset === 76 && TOUCH.roll === 64 && TOUCH.rollGap === 92 && TOUCH.rollDrop === 24, `TOUCH is not the table of SPEC 6.4: ${JSON.stringify(TOUCH)}`);
  expect(near(g.knob.w, TOUCH.knob, 1.5) && near(g.knob.h, TOUCH.knob, 1.5), `the knob is ${g.knob.w} × ${g.knob.h} px, TOUCH.knob is ${TOUCH.knob}`);
  expect(near(g.stick.cx, TOUCH.stickInset, 1.5) && near(g.stick.cy, H - TOUCH.stickInset, 1.5), `the stick rests at ${g.stick.cx}, ${g.stick.cy}; expected ${TOUCH.stickInset}, ${H - TOUCH.stickInset}`);
  expect(near(g.swing.cx, W - TOUCH.buttonInset, 1.5) && near(g.swing.cy, H - TOUCH.buttonInset, 1.5), `the swing button rests at ${g.swing.cx}, ${g.swing.cy}; expected ${W - TOUCH.buttonInset}, ${H - TOUCH.buttonInset}`);
  expect(near(g.knob.cx, g.stick.cx, 1) && near(g.knob.cy, g.stick.cy, 1), 'at rest the knob is not in the middle of the ring');
  const hook = await p.touch();
  expect(hook.mode === 'touch' && hook.visible === true && hook.rotate === false, `the hook says ${JSON.stringify(hook)}`);
  expect(near(hook.stick.x, g.stick.cx, 1) && near(hook.stick.y, g.stick.cy, 1) && near(hook.swing.x, g.swing.cx, 1) && near(hook.swing.y, g.swing.cy, 1), `the hook's positions ${JSON.stringify(hook)} differ from the drawn ones`);
  expect(hook.stick.active === false && hook.stick.moveX === 0 && hook.stick.moveY === 0 && hook.swing.held === false, `at rest the hook says ${JSON.stringify(hook)}`);
  expect(g.weapon === 'mace' && g.held === 'false', `the swing button of a Barbarian has data-weapon "${g.weapon}", data-held "${g.held}"`);
  await p.shot('03-training-touch-874x402');

  // SPEC 6.4 allows the roll button over water only in the narrow windows.
  const clear = (label, { side = 0, bottom = 0 } = {}) => {
    expect(g.layer, `${label}: the touch layer is hidden`);
    expect(g.sideBottom !== null && g.panels.some((panel) => panel.id === 'btn-menu') && g.panels.some((panel) => panel.id === highToggle), `${label}: test setup: the HUD panels were not found`);
    checkControls(g, label, side, bottom);
    checkRollButton(g, false, true, label);
    expect(g.hints.length === 0 && !g.pressT, `${label}: keyboard hints still shown in touch mode: ${g.hints.join(', ')}${g.pressT ? ', Press T' : ''}`);
    expect(g.heights['btn-change-class'] >= 72 && g.heights['btn-menu'] >= 72, `${label}: arena buttons are ${g.heights['btn-change-class']} and ${g.heights['btn-menu']} px tall (72 or more wanted)`);
    expect(g.fonts['btn-change-class'] >= 18 && g.fonts['btn-menu'] >= 18, `${label}: arena button text is ${g.fonts['btn-change-class']} and ${g.fonts['btn-menu']} px (18 or more wanted)`);
    expect(g.heights[lowToggle] >= 56 && g.heights[highToggle] >= 56, `${label}: the armor toggles are ${g.heights[lowToggle]} px tall (56 or more wanted)`);
    expect(g.sideBottom <= 408.5, `${label}: the Training side panel ends at stage y ${g.sideBottom.toFixed(1)} (408 or less wanted)`);
    const [tile, lastHit, panel] = g.dps;
    expect(tile && lastHit && panel, `${label}: the damage per second tile, the Last hit box or the side panel is not shown`);
    expect(Math.abs(tile.y - lastHit.y) < 1 && Math.abs(tile.h - lastHit.h) < 1 && tile.x >= lastHit.x + lastHit.w,
      `${label}: the damage per second tile must stand beside the Last hit box, same top and height: ${JSON.stringify({ tile, lastHit })}`);
    expect(tile.x + tile.w <= panel.x + panel.w + 0.5 && tile.y >= panel.y && Math.abs(tile.w - lastHit.w) < 2,
      `${label}: the damage per second tile must lie inside the side panel, as wide as the Last hit box: ${JSON.stringify({ tile, lastHit, panel })}`);
  };
  // Compare the same layout with the dummy strip on and off. Check the controls and
  // panel bounds in both states, including with a notch and home bar.
  const compareArmor = async (label, insets) => {
    // The pressed toggle translates down by 4 stage pixels. Compare its layout slot,
    // and still check the actual painted rectangle for collisions in clear().
    const layout = ({ panels, toggleSlots, sideBottom, stick, swing, roll }) =>
      JSON.stringify([panels.filter(p => !p.id.startsWith('toggle-armor-')), toggleSlots, sideBottom, stick, swing, roll]);
    const before = layout(g);
    for (const setting of [high, low]) {
      await p.tap(`toggle-armor-${setting}`);
      await p.page.waitForFunction(value => {
        const toggles = [...document.querySelectorAll('.toggle-option')];
        return toggles.every(el => el.getAnimations().length === 0 &&
          el.getAttribute('aria-pressed') === String(el.dataset.testid === `toggle-armor-${value}`));
      }, setting, { timeout: 2000 });
      await checkTraining(p.page, 'barbarian', setting, setting, CONFIG.training.dummy.maxHealth);
      g = await p.geometry();
      clear(label, insets);
      expect(layout(g) === before, `${label}: armor ${setting} moved the HUD or controls: ${before} -> ${layout(g)}`);
    }
  };
  const measured = [];
  for (const [w, h] of SIZES) {
    await p.resize(w, h);
    g = await p.geometry();
    clear(`${w} × ${h}`);
    await compareArmor(`${w} × ${h}`);
    expect(near(g.stick.cx, TOUCH.stickInset, 1.5) && near(g.stick.cy, h - TOUCH.stickInset, 1.5) && near(g.swing.cx, w - TOUCH.buttonInset, 1.5) && near(g.swing.cy, h - TOUCH.buttonInset, 1.5), `${w} × ${h}: the controls rest at ${g.stick.cx}, ${g.stick.cy} and ${g.swing.cx}, ${g.swing.cy}`);
    measured.push(`${w}×${h}: side panel to y ${g.sideBottom.toFixed(0)}`);
    if (w === 844 || (w === 667 && h === 375)) await p.shot(`03-training-touch-${w}x${h}`);
    if (w === 640) await p.shot('04-training-touch-640x304');
    if (w === 667 && h === 325) await p.shot('05-training-touch-667x325');
  }
  // Phones with a notch and a home bar: the insets push the controls in only as far as they must (SPEC 6.4).
  for (const [w, h, side, bottom] of NOTCHED) {
    await p.resize(w, h);
    const got = await p.insets({ left: side, right: side, bottom });
    expect(near(got.left, side, 0.5) && near(got.right, side, 0.5) && near(got.bottom, bottom, 0.5), `test setup: asked for insets ${side} and ${bottom}, the page measures ${JSON.stringify(got)}`);
    await p.frames(2);
    g = await p.geometry();
    const label = `${w} × ${h} with insets ${side} (sides) and ${bottom} (bottom)`;
    const stick = { x: Math.max(TOUCH.stickInset, side + TOUCH.ring / 2 + 8), y: h - Math.max(TOUCH.stickInset, bottom + TOUCH.ring / 2 + 8) };
    const swing = { x: w - Math.max(TOUCH.buttonInset, side + TOUCH.button / 2 + 8), y: h - Math.max(TOUCH.buttonInset, bottom + TOUCH.button / 2 + 8) };
    expect(near(g.stick.cx, stick.x, 1) && near(g.stick.cy, stick.y, 1), `${label}: the stick rests at ${g.stick.cx.toFixed(1)}, ${g.stick.cy.toFixed(1)}; expected ${stick.x}, ${stick.y}`);
    expect(near(g.swing.cx, swing.x, 1) && near(g.swing.cy, swing.y, 1), `${label}: the swing button rests at ${g.swing.cx.toFixed(1)}, ${g.swing.cy.toFixed(1)}; expected ${swing.x}, ${swing.y}`);
    clear(label, { side, bottom });
    await compareArmor(label, { side, bottom });
    measured.push(`${w}×${h} insets ${side}/${bottom}: stick ${g.stick.cx.toFixed(0)}, ${g.stick.cy.toFixed(0)}, button ${g.swing.cx.toFixed(0)}, ${g.swing.cy.toFixed(0)}`);
    if (side === 44) await p.shot('05a-training-touch-640x328-notch');
    if (side === 62) await p.shot('05a-training-touch-874x350-notch');
    if (bottom === 24) {
      // The lower edge of the armor toggle is the nearest thing to the swing button on the shortest phone.
      const toggle = await p.box(highToggle);
      const y = toggle.y + toggle.height - 3;
      const top = await p.under(toggle.cx, y);
      expect(top === highToggle, `${label}: a thumb on the lower edge of the armor ${high} toggle would touch "${top}"`);
      const count = (await p.me()).count;
      await p.tapAt(toggle.cx, y);
      await sleep(250);
      expect((await p.state()).dummy.armor === high && (await p.me()).count === count, `${label}: a tap on the lower edge of the armor ${high} toggle gave armor ${(await p.state()).dummy.armor} and ${(await p.me()).count - count} swings`);
      await p.shot('05b-training-touch-640x304-home-bar');
    }
  }
  await p.insets();
  await p.resize(W, H);

  // The weapon on the button follows the class.
  await p.tap('btn-change-class');
  await p.expectScreen('classSelect');
  expect(!(await p.geometry()).layer, 'the touch layer shows on the class screen');
  await p.shot('armor-class-select');
  await p.tap('card-knight');
  await p.tap('btn-start');
  await p.expectScreen('training');
  await sleep(200);
  g = await p.geometry();
  clear('Knight with player armor');
  await checkTraining(p.page, 'knight', low, low, CONFIG.training.dummy.maxHealth);
  expect(g.weapon === 'sword', `the swing button of a Knight has data-weapon "${g.weapon}"`);
  note(`${measured.join('; ')}`);
});

await test('M3', 'The stick: 16 directions at full speed, the knob follows, the ring is dragged, lifting stops the fighter', async ({ note, track }) => {
  const [p] = track(await Device.open(chrome, 'phone'));
  await p.enterTraining('knight');
  const base = { x: 150, y: 250 };
  await p.fingerDown(1, base.x, base.y);
  await sleep(120);
  let t = await p.touch();
  expect(t.stick.active && near(t.stick.x, base.x, 0.75) && near(t.stick.y, base.y, 0.75), `the ring did not come under the thumb: ${JSON.stringify(t.stick)}`);
  expect(t.stick.moveX === 0 && t.stick.moveY === 0, 'a thumb that has not moved already walks');
  const start = await p.me();
  expect(start.x === CONFIG.training.playerSpawn.x && start.y === CONFIG.training.playerSpawn.y, 'the fighter moved inside the dead zone');
  // Inside the dead zone nothing moves.
  await p.fingerMove(1, base.x + TOUCH.deadZone - 3, base.y);
  await sleep(150);
  t = await p.touch();
  expect(near(t.stick.knobX - t.stick.x, TOUCH.deadZone - 3, 0.75) && near(t.stick.knobY, t.stick.y, 0.75), `test setup: the thumb's ${TOUCH.deadZone - 3} px move did not arrive: ${JSON.stringify(t.stick)}`);
  const dead = await p.me();
  expect(dead.x === start.x && dead.y === start.y && t.stick.moveX === 0 && t.stick.moveY === 0, `the fighter moved with the thumb ${TOUCH.deadZone - 3} px off centre (dead zone ${TOUCH.deadZone})`);

  const worst = { speed: 0, angle: 0, knob: 0 };
  for (let i = 0; i < 16; i++) {
    for (const turn of [0, Math.PI]) {
      const want = (i * Math.PI) / 8 + turn;
      const fx = base.x + 40 * Math.cos(want);
      const fy = base.y + 40 * Math.sin(want);
      await p.fingerMove(1, fx, fy);
      await sleep(70);
      const a = await p.me();
      await sleep(150);
      const b = await p.me();
      t = await p.touch();
      const span = b.tick - a.tick;
      expect(span >= 4, `direction ${i}: only ${span} ticks passed in 150 ms`);
      const speed = (Math.hypot(b.x - a.x, b.y - a.y) / span) * TICK;
      const went = Math.atan2(b.y - a.y, b.x - a.x);
      const stick = Math.atan2(t.stick.moveY, t.stick.moveX);
      expect(near(Math.hypot(t.stick.moveX, t.stick.moveY), 1, 1e-9), `direction ${i}: the stick vector has length ${Math.hypot(t.stick.moveX, t.stick.moveY)}`);
      expect(near(speed, SPEED, SPEED * 0.02), `direction ${deg(want).toFixed(1)}°: the fighter walks at ${speed.toFixed(2)} wu/s, expected ${SPEED}`);
      expect(angleDiff(went, stick) <= 0.01, `direction ${deg(want).toFixed(1)}°: the fighter walks toward ${deg(went).toFixed(2)}°, the stick points to ${deg(stick).toFixed(2)}°`);
      expect(angleDiff(stick, want) <= 0.035, `direction ${deg(want).toFixed(1)}°: the stick reads ${deg(stick).toFixed(2)}°`);
      const knobOff = Math.hypot(t.stick.knobX - fx, t.stick.knobY - fy);
      expect(knobOff <= 1, `direction ${deg(want).toFixed(1)}°: the knob is ${knobOff.toFixed(2)} px from the thumb`);
      worst.speed = Math.max(worst.speed, Math.abs(speed - SPEED));
      worst.angle = Math.max(worst.angle, angleDiff(went, want));
      worst.knob = Math.max(worst.knob, knobOff);
    }
  }
  // Exact axes.
  await p.fingerMove(1, base.x + 30, base.y);
  await sleep(60);
  t = await p.touch();
  expect(t.stick.moveX === 1 && t.stick.moveY === 0, `thumb straight right gives ${t.stick.moveX}, ${t.stick.moveY}`);
  await p.shot('06-stick-held');

  // A far drag pulls the ring along.
  await p.fingerMove(1, base.x + 120, base.y);
  await sleep(80);
  t = await p.touch();
  expect(near(t.stick.x, base.x + 120 - TOUCH.travel, 1) && near(t.stick.y, base.y, 1), `after a 120 px drag the ring is at ${t.stick.x.toFixed(1)}, ${t.stick.y.toFixed(1)}; expected ${base.x + 120 - TOUCH.travel}, ${base.y}`);
  expect(near(Math.hypot(t.stick.knobX - t.stick.x, t.stick.knobY - t.stick.y), TOUCH.travel, 1), 'after a far drag the knob is not at the rim of its travel');
  // Back toward the new centre: a small step the other way still walks right, then the dead zone stops.
  await p.fingerMove(1, base.x + 120 - 30, base.y);
  await sleep(60);
  t = await p.touch();
  expect(t.stick.moveX === 1, `30 px back from a dragged ring the stick reads ${t.stick.moveX}, ${t.stick.moveY}`);
  await p.fingerMove(1, base.x + 120 - TOUCH.travel + 2, base.y);
  await sleep(100);
  const still1 = await p.me();
  await sleep(150);
  const still2 = await p.me();
  expect(still1.x === still2.x && still1.y === still2.y, 'the fighter walks with the thumb back in the dead zone');

  // Lifting the thumb stops the fighter within one tick, counted from the state the page had when the lift arrived.
  const stopsAfter = async (what, type, act) => {
    const moving = await p.me();
    await sleep(100);
    await p.armLiftProbe();
    await act();
    await sleep(200);
    const lift = await p.liftProbe();
    const after = await p.me();
    expect(lift && lift.type === type, `test setup: the page saw no ${type} (${JSON.stringify(lift)})`);
    expect(Math.hypot(lift.x - moving.x, lift.y - moving.y) > 3 * STEP, `test setup: the fighter was not walking before the ${what}`);
    expect(after.tick - lift.tick >= 5, `test setup: only ${after.tick - lift.tick} ticks passed after the ${what}`);
    const coast = Math.hypot(after.x - lift.x, after.y - lift.y);
    expect(coast <= STEP + 1e-6, `after the ${what} the fighter went on for ${coast.toFixed(2)} wu (one tick is ${STEP} wu)`);
    return coast;
  };
  await p.fingerMove(1, base.x + 120 - TOUCH.travel - 40, base.y);
  await sleep(150);
  const coastLift = await stopsAfter('thumb lifted', 'touchend', () => p.fingerUp(1));
  t = await p.touch();
  expect(!t.stick.active && t.stick.moveX === 0 && t.stick.moveY === 0, `after lifting the hook says ${JSON.stringify(t.stick)}`);
  expect(near(t.stick.x, TOUCH.stickInset, 1.5) && near(t.stick.y, H - TOUCH.stickInset, 1.5), 'the ring did not return to its rest place');

  // A cancelled touch (the system took it) stops the fighter too.
  await p.fingerDown(1, base.x, base.y);
  await p.fingerMove(1, base.x - 40, base.y);
  await sleep(150);
  const coastCancel = await stopsAfter('touch was cancelled', 'touchcancel', () => p.fingersCancel());
  expect(!(await p.touch()).stick.active, 'after touchcancel the stick is still active');

  // A thumb that lands at the very edge of the window does not walk: the stick starts where the thumb is, and only
  // its picture is pushed into the window.
  for (const [cx, cy] of [[12, H - 12], [6, 200], [200, H - 5]]) {
    const stood = await p.me();
    await p.fingerDown(1, cx, cy);
    await sleep(200);
    t = await p.touch();
    let now = await p.me();
    expect(t.stick.active && t.stick.moveX === 0 && t.stick.moveY === 0 && now.x === stood.x && now.y === stood.y, `a thumb landing at ${cx}, ${cy} walks at once: stick ${t.stick.moveX}, ${t.stick.moveY}, fighter moved ${Math.hypot(now.x - stood.x, now.y - stood.y).toFixed(1)} wu`);
    expect(t.stick.x >= RING_EDGE - 0.5 && t.stick.x <= W - RING_EDGE + 0.5 && t.stick.y >= RING_EDGE - 0.5 && t.stick.y <= H - RING_EDGE + 0.5, `for a thumb at ${cx}, ${cy} the ring is drawn at ${t.stick.x.toFixed(0)}, ${t.stick.y.toFixed(0)}: closer than ${RING_EDGE} px to an edge`);
    expect(near(t.stick.knobX, t.stick.x, 0.75) && near(t.stick.knobY, t.stick.y, 0.75), 'the knob of a stick that has not moved is not in the middle of its ring');
    const push = { x: 30, y: cy > H / 2 ? -30 : 0 };
    const length = Math.hypot(push.x, push.y);
    await p.fingerMove(1, cx + push.x, cy + push.y);
    await sleep(120);
    t = await p.touch();
    expect(near(t.stick.moveX, push.x / length, 0.01) && near(t.stick.moveY, push.y / length, 0.01), `from the edge at ${cx}, ${cy} a push of ${push.x}, ${push.y} px reads ${t.stick.moveX.toFixed(3)}, ${t.stick.moveY.toFixed(3)}`);
    expect(near(t.stick.knobX - t.stick.x, push.x, 0.75) && near(t.stick.knobY - t.stick.y, push.y, 0.75), `from the edge at ${cx}, ${cy} the knob is drawn ${(t.stick.knobX - t.stick.x).toFixed(1)}, ${(t.stick.knobY - t.stick.y).toFixed(1)} px from the middle of its ring; the thumb moved ${push.x}, ${push.y}`);
    const half = TOUCH.knob / 2;
    expect(t.stick.knobX - half >= 0 && t.stick.knobX + half <= W && t.stick.knobY - half >= 0 && t.stick.knobY + half <= H, `from the edge at ${cx}, ${cy} the knob at ${t.stick.knobX.toFixed(0)}, ${t.stick.knobY.toFixed(0)} leaves the window`);
    const from = await p.me();
    await sleep(150);
    now = await p.me();
    const went = Math.atan2(now.y - from.y, now.x - from.x);
    expect(now.tick > from.tick && near(Math.hypot(now.x - from.x, now.y - from.y) / (now.tick - from.tick), STEP, STEP * 0.02) && angleDiff(went, Math.atan2(push.y, push.x)) <= 0.02, `from the edge at ${cx}, ${cy} the fighter walks toward ${deg(went).toFixed(1)}° at ${((Math.hypot(now.x - from.x, now.y - from.y) / (now.tick - from.tick)) * TICK).toFixed(1)} wu/s`);
    await p.fingerUp(1);
    await sleep(80);
  }

  // A second thumb on the left is ignored while the first holds the stick.
  await p.fingerDown(1, base.x, base.y);
  await p.fingerMove(1, base.x, base.y + 40);
  await p.fingerDown(2, 300, 120);
  await p.fingerMove(2, 260, 120);
  await sleep(150);
  t = await p.touch();
  expect(t.stick.moveX === 0 && t.stick.moveY === 1, `with a second thumb on the left the stick reads ${t.stick.moveX}, ${t.stick.moveY}`);
  expect((await p.me()).count === 0 && !t.swing.held, 'a second thumb on the left half swung');
  await p.fingerUp(2);
  await p.fingerUp(1);
  // No swing in all of this.
  expect((await p.me()).count === 0 && (await p.me()).rolls === 0, 'the stick started a swing or roll');
  note(`32 runs: speed off by at most ${worst.speed.toFixed(3)} wu/s, direction by at most ${deg(worst.angle).toFixed(2)}°, knob by at most ${worst.knob.toFixed(2)} px; after a lift the fighter went on for ${coastLift.toFixed(2)} wu, after a cancelled touch ${coastCancel.toFixed(2)} wu; a thumb landing on the window edge stands still until it moves`);
});

await test('M4', 'The swing: one tap one swing toward the dummy, held swings repeat on time, plain and powered hits match the panel', async ({ note, track }) => {
  const [p] = track(await Device.open(chrome, 'phone'));
  await p.enterTraining('knight');
  const dummy = CONFIG.training.dummy;
  // Step off the spawn line first, so that the aim cannot be the spawn aim by accident.
  await p.fingerDown(1, 150, 250);
  await p.fingerMove(1, 150 - 28, 250 + 28);
  await sleep(350);
  await p.fingerUp(1);
  await sleep(80);
  const at = await p.me();
  const toDummy = Math.atan2(dummy.y - at.y, dummy.x - at.x);
  expect(Math.abs(toDummy) > 0.2, `test setup: the fighter is still on the spawn line (${at.x.toFixed(1)}, ${at.y.toFixed(1)})`);
  expect(angleDiff(at.aim, toDummy) < 1e-9, `standing still the fighter faces ${deg(at.aim).toFixed(2)}°, the dummy is at ${deg(toDummy).toFixed(2)}°`);

  // One tap on the right half, on the bare arena.
  await p.tapAt(GRASS.x, GRASS.y);
  await sleep(250);
  let swings = await swingsOf(p);
  expect(swings.length === 1, `one tap started ${swings.length} swings`);
  expect(angleDiff(swings[0].angle, toDummy) < 1e-9, `the swing went to ${deg(swings[0].angle).toFixed(3)}°, the dummy is at ${deg(toDummy).toFixed(3)}°`);
  await p.waitTicks(KIT.knight.length + 2);
  expect((await swingsOf(p)).length === 1, 'a single tap kept swinging');
  // A tap on the swing button itself.
  const g = await p.geometry();
  await p.tapAt(g.swing.cx, g.swing.cy);
  await sleep(250);
  expect((await swingsOf(p)).length === 2, 'a tap on the swing button did not swing');
  // A very short tap (start and end within one frame) still swings once.
  await p.waitTicks(KIT.knight.length + 2);
  await p.tapAt(BESIDE.x, BESIDE.y, { hold: 0 });
  await sleep(250);
  expect((await swingsOf(p)).length === 3, `a quick tap gave ${(await swingsOf(p)).length - 2} swings`);
  await p.waitTicks(KIT.knight.length + 2);
  expect((await swingsOf(p)).length === 3, 'a quick tap kept swinging');

  const seen = [];
  for (const classId of ['knight', 'barbarian']) {
    const kit = KIT[classId];
    if (classId !== 'knight') {
      await p.tap('btn-change-class');
      await p.expectScreen('classSelect');
      await p.tap(`card-${classId}`);
      await p.tap('btn-start');
      await p.expectScreen('training');
      await sleep(TOUCH.tapGuard * 1000 + 150);
    }
    // Hold out of range so the dummy is fresh for the taps below.
    const before = (await swingsOf(p)).length;
    await p.fingerDown(2, GRASS.x, GRASS.y);
    await p.frames(3);
    const held = await p.geometry();
    expect(held.held === 'true' && held.hook.swing.held === true, `while held: data-held "${held.held}", hook ${held.hook.swing.held}`);
    await p.shot(classId === 'knight' ? '07-swing-held' : '07-swing-held-barbarian');
    await p.waitTicks(kit.length * 3 + 2);
    await p.fingerUp(2);
    const repeated = (await swingsOf(p)).slice(before);
    expect(repeated.length >= 4, `${classId}: holding gave ${repeated.length} swings`);
    const gaps = repeated.slice(1).map((s, i) => s.tick - repeated[i].tick);
    expect(gaps.every((gap) => gap === kit.length), `${classId}: held swings are ${gaps.join(', ')} ticks apart, expected ${kit.length}`);
    await p.waitTicks(kit.length + 2);
    expect((await swingsOf(p)).length === before + repeated.length, 'swings went on after the thumb lifted');
    expect((await p.geometry()).held === 'false', 'the swing button still looks pressed');
    expect((await hitsOf(p)).length === 0, 'a swing out of reach hit the dummy');
    seen.push(`${classId} held: gaps ${gaps.join(', ')} ticks`);

    await p.walkTo(dummy.x, dummy.y, REACH - 6);
    for (const armor of dummy.armorOptions) {
      if (armor !== dummy.defaultArmor) {
        // Start the next setting with full health and an empty streak.
        replayCombo(await p.events(), [classId], 'Training');
        expect((await p.me()).rolls === 0, `${classId}: tapping or holding swing rolled`);
        await p.tap('btn-change-class');
        await p.expectScreen('classSelect');
        await p.tap('btn-start');
        await p.expectScreen('training');
        await sleep(TOUCH.tapGuard * 1000 + 150);
        await p.walkTo(dummy.x, dummy.y, REACH - 6);
      }
      await p.tap(`toggle-armor-${armor}`);
      await p.frames(3);
      const hud = (left, hp) => checkTraining(p.page, classId, armor, left, hp);
      let left = armor, hp = dummy.maxHealth, total = 0;
      await hud(left, hp);
      if (armor === high) await p.shot(`armor-${classId}-${left}`);
      const taps = [];
      while (hp > 0) {
        const i = taps.length + 1;
        const label = `${classId} against armor ${armor}, tap ${i}`;
        const swingsThen = (await swingsOf(p)).length;
        const point = i === 2 ? BESIDE : GRASS;
        await p.tapAt(point.x, point.y);
        await p.page.waitForFunction(n => window.__capy.state().stats.hitCount >= n, i, { timeout: 3000 });
        const swings = (await swingsOf(p)).slice(swingsThen);
        const hits = (await hitsOf(p)).slice(i - 1);
        expect(swings.length === 1 && hits.length === 1, `${label}: ${swings.length} swings and ${hits.length} hits`);
        const hit = hits[0];
        const power = kit.combo && i % kit.combo.hits === 0 ? kit.combo.damageFactor : 1;
        const want = damageOf(classId, power);
        const expected = afterHit(left, hp, want);
        checkHit(hit, { ...expected, attackerId: 0, targetId: 'dummy', power, tick: swings[0].tick + kit.windup }, label);
        const number = await p.page.evaluate(() => window.__capy.fx().numbers.at(-1));
        expect(number?.value === want && number.absorbed === expected.absorbed && number.power === power,
          `${label}: wrong floating number ${JSON.stringify(number)}`);
        left = expected.targetArmor;
        hp = expected.targetHealth;
        taps.push(want);
        total += want;
        await hud(left, hp);
        if (armor === high && expected.absorbed) await p.shot(`armor-${classId}-${left}`);
        const last = await p.text('stat-last-hit');
        const shownPower = await p.attr('stat-last-hit', 'data-power');
        const count = await p.text('stat-hit-count');
        const shownTotal = await p.text('stat-total-damage');
        expect(last === String(want) && shownPower === String(power) && count === String(i) && shownTotal === String(total),
          `${label}: panel shows ${last} at power ${shownPower}, ${count} hits for ${shownTotal}, expected ${want} at power ${power}, ${i} for ${total}`);
        const [dps, wantDps] = [await p.text('stat-dps'), dpsOf(await p.events(), classId)];
        expect(dps === wantDps && /^\d+\.\d$/.test(dps), `${label}: the panel shows ${dps} damage per second, the event log gives ${wantDps}`);
        expect((await p.state()).dummy.broken === (hp === 0), label + ': incorrect break');
        await p.page.waitForFunction(t => window.__capy.state().tick >= t, swings[0].tick + kit.length + 1);
        expect((await swingsOf(p)).length === swingsThen + 1 && (await hitsOf(p)).length === i, label + ': repeated tap');
      }
      await p.page.waitForFunction(() => !window.__capy.state().dummy.broken, null, { timeout: 3000 + dummy.resetDelay * 1000 });
      await hud(armor, dummy.maxHealth);
      seen.push(`${classId} vs armor ${armor}: ${taps.join(', ')}`);
    }
    replayCombo(await p.events(), [classId], 'Training');
    expect((await p.me()).rolls === 0, `${classId}: tapping or holding swing rolled`);
    if (classId === 'barbarian') await p.shot('08-training-hits-barbarian');
  }
  note(seen.join('; '));
});

await test('M5', 'Two thumbs: walking and swinging at once, tick by tick; a tap on a HUD button with the stick held', async ({ note, track }) => {
  const [p] = track(await Device.open(chrome, 'phone'));
  await p.enterTraining('barbarian');
  const { lockedTicks, moveFactor, length } = KIT.barbarian;
  // Leave enough room to sample a full-speed swing and the walk on both sides of it.
  const hold = ISLAND - BODY;
  await p.walkTo(-0.6 * hold, -0.5 * hold, 8);
  const base = { x: 40, y: 250 }; // in the bar beside the stage: the page background, not the canvas
  await p.startRecorder();
  await p.fingerDown(1, base.x, base.y);
  await p.fingerMove(1, base.x, base.y + 40); // walk straight down
  await sleep(220);
  const aimed = await p.touch();
  expect(aimed.stick.moveX === 0 && aimed.stick.moveY === 1, `test setup: the stick reads ${aimed.stick.moveX}, ${aimed.stick.moveY}, straight down was wanted`);
  await p.fingerDown(2, BESIDE.x, BESIDE.y); // the other thumb, also beside the stage
  await sleep(40);
  await p.fingerUp(2);
  await p.waitTicks(lockedTicks + 10);
  const turn = await p.me();
  await p.fingerMove(1, base.x - 40, base.y); // the stick thumb is still in charge: turn left
  await sleep(260);
  await p.fingerUp(1);
  await sleep(120);
  const frames = await p.stopRecorder();
  const swings = await swingsOf(p);
  expect(swings.length === 1, `a tap with the other thumb started ${swings.length} swings`);
  const T = swings[0].tick;
  // Tick by tick: kit speed on the ticks of the windup and the hit window (T to T + lockedTicks - 1), full speed around them.
  const byTick = new Map(frames.map((f) => [f.tick, f]));
  const seen = { before: 0, locked: 0, after: 0 };
  for (let tick = T - 8; tick <= T + lockedTicks + 8; tick++) {
    const from = byTick.get(tick - 1);
    const to = byTick.get(tick);
    if (!from || !to) continue;
    const locked = LOCKED_PHASES.has(to.phase);
    expect(locked === (tick >= T && tick < T + lockedTicks), `at tick ${tick} the swing that started at ${T} is in phase "${to.phase}"`);
    const want = STEP * (locked ? moveFactor : 1);
    expect(near(to.y - from.y, want, 1e-6) && Math.abs(to.x - from.x) < 1e-9, `on tick ${tick} (${to.phase}) the fighter moved ${(to.x - from.x).toFixed(3)}, ${(to.y - from.y).toFixed(3)} wu; ${want} straight down was wanted`);
    expect(to.stick, `at tick ${tick} the stick had lost its thumb`);
    seen[locked ? 'locked' : tick < T ? 'before' : 'after'] += 1;
  }
  expect(seen.before >= 3 && seen.locked >= 8 && seen.after >= 3, `test setup: too few tick pairs were recorded around the swing (${JSON.stringify(seen)})`);
  const a = [...frames].reverse().find((f) => f.tick <= T - 3);
  const b = frames.find((f) => f.tick >= T + lockedTicks + 3 && f.tick <= T + lockedTicks + 20);
  expect(a && b, `test setup: no samples around the swing at tick ${T}`);
  const walked = b.y - a.y;
  const full = (b.tick - a.tick - lockedTicks) * STEP + lockedTicks * STEP * moveFactor;
  expect(near(walked, full, 1e-6), `through the swing the fighter walked ${walked.toFixed(3)} wu in ${b.tick - a.tick} ticks; expected ${full.toFixed(3)}`);
  const end = frames[frames.length - 1];
  await p.waitTicks(Math.max(1, T + length - end.tick));
  expect(end.x < turn.x - 20, `after the tap the stick thumb turned left, the fighter went from x ${turn.x.toFixed(1)} to ${end.x.toFixed(1)}`);

  // Both thumbs down for a while: the fighter walks and keeps swinging.
  const before = (await swingsOf(p)).length;
  await p.fingerDown(1, base.x, base.y);
  await p.fingerMove(1, base.x + 28, base.y - 28);
  await p.fingerDown(2, BESIDE.x, BESIDE.y);
  const from = await p.me();
  await p.waitTicks(Math.max(length + 4, ticksOf(1.5)));
  const held = await p.touch();
  expect(held.stick.active && held.swing.held, `with both thumbs down the hook says ${JSON.stringify(held)}`);
  await p.shot('09-two-thumbs');
  const together = (await swingsOf(p)).length - before;
  await p.fingerUp(1); // the stick thumb lifts first, the swing thumb stays
  await sleep(100);
  const stopped = await p.me();
  await p.waitTicks(length + 2);
  const later = await p.me();
  expect(Math.hypot(later.x - stopped.x, later.y - stopped.y) <= STEP + 1e-6, 'the fighter walked on after the stick thumb lifted');
  expect((await p.touch()).swing.held, 'lifting the stick thumb ended the swing hold');
  const alone = (await swingsOf(p)).length - before - together;
  await p.fingerUp(2);
  expect(together >= 2 && alone >= 1, `with both thumbs down ${together} swings started, with the swing thumb alone ${alone}`);
  expect(stopped.x > from.x + 100 && stopped.y < from.y - 100, `with both thumbs down the fighter went from ${from.x.toFixed(0)}, ${from.y.toFixed(0)} to ${stopped.x.toFixed(0)}, ${stopped.y.toFixed(0)}`);
  await p.waitTicks(length + 2);
  expect((await p.me()).rolls === 0, 'walking and swinging started a roll');

  // A thumb rests on the stick; the other thumb taps the HUD. Browsers send no click for such a tap: the game completes it.
  await p.fingerDown(1, base.x, base.y);
  await sleep(120);
  expect((await p.touch()).stick.active, 'test setup: the stick did not take the resting thumb');
  const rest = await p.me();
  await p.countClicks();
  expect((await p.state()).dummy.armor === low, 'test setup: the dummy does not start at armor 0');
  await p.tap(highToggle);
  await sleep(500);
  let clicks = await p.clicks();
  expect((await p.state()).dummy.armor === high, `with a thumb on the stick, a tap on the armor ${high} toggle left the armor at ${(await p.state()).dummy.armor} (clicks: ${JSON.stringify(clicks)})`);
  expect(clicks.length === 1 && clicks[0].id === highToggle, `that tap gave ${clicks.length} clicks: ${JSON.stringify(clicks)}`);
  const mid = await p.me();
  expect(mid.count === rest.count && mid.x === rest.x && mid.y === rest.y && (await p.touch()).stick.active, 'the tap on the toggle swung, moved the fighter or took the stick from the resting thumb');
  await p.tap(lowToggle);
  await sleep(500);
  clicks = await p.clicks();
  expect((await p.state()).dummy.armor === low && clicks.length === 2, `a second such tap, on armor 0: armor ${(await p.state()).dummy.armor}, ${clicks.length} clicks in all`);
  // A finger that slides off the button is not a tap.
  const toggle = await p.box(highToggle);
  await p.fingerDown(7, toggle.cx, toggle.cy);
  await p.fingerMove(7, toggle.cx - 30, toggle.cy);
  await p.fingerUp(7);
  await sleep(300);
  expect((await p.state()).dummy.armor === low && (await p.clicks()).length === 2, 'a finger that slid 30 px across the armor toggle pressed it');
  await p.tap('btn-menu');
  await p.expectScreen('title');
  await sleep(800);
  clicks = await p.clicks();
  expect((await p.screen()) === 'title' && clicks.length === 3 && clicks[2].id === 'btn-menu', `with a thumb on the stick, a tap on Menu: screen ${await p.screen()}, clicks ${JSON.stringify(clicks)}`);
  await p.fingerUp(1);
  await sleep(300);
  expect((await p.screen()) === 'title', 'lifting the resting thumb on the title screen pressed something');
  note(`${seen.before + seen.locked + seen.after} tick pairs around the swing: ${seen.locked} at ${moveFactor}× speed, ${seen.before + seen.after} at full speed, all exact; ${together} swings while walking with both thumbs down, ${alone} more with the swing thumb alone; with a thumb on the stick the armor toggles and Menu worked, one click each`);
});

await test('M6', 'Taps on the HUD do their job and play nothing; a double tap on Start does not swing', async ({ note, track }) => {
  const [p] = track(await Device.open(chrome, 'phone'));
  await p.pickAndStart({ mode: 'training', classId: 'knight' });
  await p.expectScreen('training');
  // The second tap of a double tap on Start lands where Start was.
  const where = { x: W / 2 + 140, y: H - 40 };
  await p.tapAt(where.x, where.y);
  await sleep(600);
  expect((await p.me()).count === 0 && (await p.me()).rolls === 0, 'a tap right after the screen opened swung (tap guard)');
  await p.tap('btn-change-class');
  await p.expectScreen('classSelect');
  const start = await p.box('btn-start');
  await p.tapAt(start.cx, start.cy);
  await sleep(110);
  await p.tapAt(start.cx, start.cy);
  await p.expectScreen('training');
  await sleep(700);
  let me = await p.me();
  expect(me.count === 0 && me.rolls === 0, `a double tap on Start started ${me.count} swings and ${me.rolls} rolls`);
  expect(me.x === CONFIG.training.playerSpawn.x && me.y === CONFIG.training.playerSpawn.y, 'a double tap on Start moved the fighter');
  // After the guard a tap swings again.
  await p.tapAt(GRASS.x, GRASS.y);
  await sleep(250);
  expect((await p.me()).count === 1, 'after the tap guard a tap on the right did not swing');
  await p.waitTicks(KIT.knight.length + 1);

  // The armor toggles are on the right half: they toggle and do not swing.
  const snapshot = async () => {
    const s = await p.state();
    return JSON.stringify([s.fighters[0].x, s.fighters[0].y, s.fighters[0].swing.count, s.fighters[0].roll.count, s.dummy.health, s.stats]);
  };
  const before = await snapshot();
  for (const armor of [high, low, high]) {
    await p.tap(`toggle-armor-${armor}`);
    await sleep(150);
    expect((await p.state()).dummy.armor === armor, `the armor ${armor} toggle did not work by tap`);
    expect((await p.attr(`toggle-armor-${armor}`, 'aria-pressed')) === 'true', `the armor ${armor} toggle is not shown as pressed`);
  }
  // Taps on panels that are not buttons do nothing.
  for (const id of ['hud-player-name', 'hud-dummy-name', 'stat-total-damage']) {
    const box = await p.box(id);
    await p.tapAt(box.cx, box.cy);
    await sleep(120);
  }
  await sleep(300);
  expect((await snapshot()) === before, `taps on the HUD played the game: ${before} -> ${await snapshot()}`);
  expect((await p.mode()) === 'touch', `taps on buttons left the page in "${await p.mode()}" mode`);
  const t = await p.touch();
  expect(!t.stick.active && !t.swing.held && !t.roll.held, `after HUD taps the hook says ${JSON.stringify(t)}`);

  await p.tap('btn-menu');
  await p.expectScreen('title');
  expect(!(await p.geometry()).layer, 'the touch layer shows on the title screen');
  // A tap on the empty meadow of the title keeps touch mode (the browser's made-up mouse events follow it).
  await p.tapAt(60, 60);
  await sleep(400);
  expect((await p.mode()) === 'touch', 'a tap on the title background left touch mode');
  // Back into Training: nothing held over from the menus.
  await p.enterTraining('knight');
  await sleep(300);
  me = await p.me();
  expect(me.count === 0 && me.rolls === 0 && me.x === CONFIG.training.playerSpawn.x, 'something was carried from the menus into the arena');
  const g = await p.geometry();
  expect(g.scroll[0] === 0 && g.scroll[1] === 0, `the page is scrolled to ${g.scroll.join(', ')}`);
  note('armor toggles, Change class and Menu work by tap; none of them moved or swung');
});

// Check every rendered sample against the event tick, including frames that span several sim ticks.
function checkRollFrames(frames, event, kit, label) {
  const end = event.tick + kit.roll;
  const readyAt = end + kit.rollCd;
  const active = [];
  for (const f of frames) {
    const where = `${label} tick ${f.tick}`;
    const elapsed = f.tick - event.tick;
    const rolling = elapsed >= 0 && f.tick < end;
    const cd = f.tick >= end ? Math.max(0, readyAt - f.tick) : 0;
    const ready = !rolling && !cd;
    expect(f.rollTicks === kit.roll && f.roll.active === rolling && f.cd === cd,
      `${where}: active ${f.roll.active}, cooldown ${f.cd}, expected ${rolling}/${cd} (start ${event.tick}, end ${end})`);
    expect(f.hook.ready === ready && f.domReady === String(ready) && f.domHeld === String(f.hook.held),
      `${where}: expected ready ${ready}, DOM held/ready ${f.domHeld}/${f.domReady}, hook ${JSON.stringify(f.hook)}`);
    expect(near(f.hook.x, f.cx, 1) && near(f.hook.y, f.cy, 1), `${where}: hook and button centres differ`);
    if (rolling) {
      expect(f.roll.elapsed === elapsed && angleDiff(f.roll.angle, event.angle) < 1e-9 && angleDiff(f.aim, event.angle) < 1e-9,
        `${where}: roll ${JSON.stringify(f.roll)}, aim ${f.aim}, expected elapsed ${elapsed} at ${event.angle}`);
      active.push(f);
    }
  }
  expect(active.length && frames.some((f) => f.cd > 0) && frames.at(-1).tick >= readyAt, `${label}: missing roll, cooldown or ready samples`);
  return active;
}

async function blockedRoll(p, w, h, screen) {
  const x = w - TOUCH.buttonInset - TOUCH.rollGap;
  const y = h - TOUCH.buttonInset + TOUCH.rollDrop;
  checkRollButton(await p.geometry(), false, undefined, screen);
  await p.fingerDown(3, x, y);
  await p.frames(3);
  const g = await p.geometry();
  checkRollButton(g, false, undefined, screen);
  expect(!g.layer && !g.hook.swing.held && !g.hook.stick.active, `${screen}: touching the hidden roll button played`);
  await p.fingerUp(3);
  await p.frames(3);
  expect((await p.screen()) === screen, `${screen}: hidden roll tap changed screen`);
}

async function trainingRolls(p, cls, note) {
  const kit = KIT[cls];
  const dummy = CONFIG.training.dummy;
  const toDummy = (f) => Math.atan2(dummy.y - f.y, dummy.x - f.x);
  const rolls = async () => (await p.events()).filter((e) => e.type === 'roll');
  const checkCount = async (n) => {
    const events = await rolls();
    const me = await p.me();
    expect(events.length === n && me.rolls === n && me.count === 0 && !(await swingsOf(p)).length,
      `${cls}: wanted ${n} rolls and no swing, got ${events.length} roll events, ${me.rolls} rolls, ${me.count} swings`);
    return events.at(-1);
  };

  await blockedRoll(p, W, H, 'title');
  await p.enterTraining(cls);
  await p.resize(H, W);
  expect((await p.touch()).rotate, 'test setup: no rotate prompt');
  await blockedRoll(p, H, W, 'training');
  await p.resize(W, H);
  await checkCount(0);
  checkRollButton(await p.geometry(), false, true, cls);

  // The spawn is too close for an unobstructed roll. Walk off-axis almost to the shore.
  const hold = ISLAND - BODY;
  await p.walkTo(-0.8 * hold, -0.6 * hold, 12);
  const start = await p.me();
  const aim = toDummy(start);
  expect(Math.hypot(start.x - dummy.x, start.y - dummy.y) > kit.rollDist + BODY + dummy.radius && Math.abs(aim) > 0.2,
    `${cls}: not enough clear ground for a ${kit.rollDist} wu roll from ${start.x}, ${start.y}`);
  await p.startRecorder(true);
  await p.tap('touch-roll');
  await p.page.waitForFunction(() => window.__capy.state().fighters[0].rollCooldownLeft > 0, null, { timeout: 5000 });
  const first = await checkCount(1);
  const at = await p.me();
  expect(angleDiff(first.angle, aim) < 1e-9 && near(at.x - start.x, kit.rollDist * Math.cos(aim), 1e-6) && near(at.y - start.y, kit.rollDist * Math.sin(aim), 1e-6),
    `${cls}: rolled ${at.x - start.x}, ${at.y - start.y} at ${first.angle}, expected ${kit.rollDist} wu toward ${aim}`);
  checkRollButton(await p.geometry(), false, false, `${cls} cooldown`);
  await p.tap('touch-roll');
  await p.waitTicks(kit.rollCd + ROLL_BUFFER);
  await checkCount(1);
  const rest = await p.stopRecorder();
  const tapped = checkRollFrames(rest, first, kit, `${cls} at rest`);
  expect(tapped.some((f) => !f.hook.held) && !rest.some((f) => f.held), `${cls}: a roll tap stuck or pressed swing`);
  for (const f of tapped) {
    const left = kit.roll - f.roll.elapsed - 1;
    const distance = kit.rollDist * (1 - left * (left + 1) / (kit.roll * (kit.roll + 1)));
    expect(near(Math.hypot(f.x - start.x, f.y - start.y), distance, 1e-6), `${cls}: wrong roll distance on tick ${f.tick}, expected ${distance}`);
  }
  expect(rest.some((f) => f.cd > f.buffer && f.buffer > 0 && f.hook.held) && rest.at(-1).buffer === 0,
    `${cls}: cooldown tap did not enter and expire in the buffer before ready`);
  checkRollButton(await p.geometry(), false, true, `${cls} after cooldown`);

  // Keep the stick pointed away from the target. Section 6.4 overrides aim for the
  // press buffer, which can outlast a short roll. Check the return with the stick still down.
  await p.fingerDown(1, 150, 250);
  await p.fingerMove(1, 150, 290);
  await p.frames(2);
  await p.startRecorder(true);
  await p.tap('touch-roll');
  await p.waitTicks(Math.max(kit.roll, ROLL_BUFFER) + 5);
  const second = await checkCount(2);
  const facing = await p.me();
  const stick = (await p.touch()).stick;
  expect(stick.active && stick.moveY === 1 && angleDiff(second.angle, Math.PI / 2) <= 0.05,
    `${cls}: stick ${JSON.stringify(stick)}, roll angle ${second.angle}`);
  expect(angleDiff(facing.aim, toDummy(facing)) < 0.05, `${cls}: after the roll faces ${facing.aim}, dummy at ${toDummy(facing)}`);
  await p.fingerUp(1);
  await p.waitTicks(kit.rollCd + 2);
  const directed = await p.stopRecorder();
  const moving = checkRollFrames(directed, second, kit, `${cls} directed`);
  const reacquired = directed.find((f) => f.cd && f.stick && angleDiff(f.aim, toDummy(f)) < 0.05);
  expect(reacquired, `${cls}: stick still held, never turned back to the dummy`);
  const from = moving[0], to = moving.at(-1);
  expect(to.y > from.y && angleDiff(Math.atan2(to.y - from.y, to.x - from.x), Math.PI / 2) <= 0.05,
    `${cls}: the fighter did not travel down along the stick`);

  // Release the stick during a roll. Aim must now face the dummy immediately on exit.
  // Keep the roll finger down through ready and beyond a second possible start.
  const button = await p.box('touch-roll');
  await p.fingerDown(1, 150, 250);
  await p.fingerMove(1, 190, 250);
  await p.startRecorder(true);
  await p.fingerDown(3, button.cx, button.cy);
  await p.frames(2);
  checkRollButton(await p.geometry(), true, false, `${cls} held`);
  await p.fingerUp(1);
  await p.shot(`16-roll-held-${cls}`);
  await p.waitTicks(kit.roll + kit.rollCd + 3);
  checkRollButton(await p.geometry(), true, true, `${cls} still held`);
  const third = await checkCount(3);
  const held = await p.stopRecorder();
  const rolling = checkRollFrames(held, third, kit, `${cls} held`);
  expect(rolling.some((f) => f.hook.held && !f.stick) && held.some((f) => f.cd && f.hook.held), `${cls}: lost the held roll`);
  const exit = held.find((f) => f.cd);
  expect(angleDiff(exit.aim, toDummy(exit)) < 1e-9, `${cls}: failed to face the dummy as the roll ended`);
  await p.fingerUp(3);
  await p.frames(2);
  checkRollButton(await p.geometry(), false, true, `${cls} lifted`);

  await p.tap('touch-swing');
  await p.waitTicks(kit.length + 2);
  await p.tapAt(GRASS.x, GRASS.y);
  await p.waitTicks(kit.length + 2);
  expect((await swingsOf(p)).length === 2 && (await rolls()).length === 3, `${cls}: swing button or right half failed to swing alone`);

  // Three fingers: walking, rolling along the stick, holding swing through the roll.
  const swing = await p.box('touch-swing');
  await p.fingerDown(1, 150, 250);
  await p.fingerMove(1, 150, 210);
  await p.fingerDown(3, button.cx, button.cy);
  await p.fingerDown(2, swing.cx, swing.cy);
  await p.frames(2);
  const all = await p.geometry();
  checkRollButton(all, true, false, `${cls} three fingers`);
  expect(all.hook.stick.active && all.hook.stick.moveY === -1 && all.hook.swing.held && all.held === 'true' && (await p.state()).fighters[0].roll.active,
    `${cls}: three fingers gave ${JSON.stringify(all.hook)}`);
  await p.shot(`17-three-fingers-${cls}`);
  await p.waitTicks(kit.roll + 2);
  await p.fingerUp(3);
  await p.frames(2);
  const two = await p.touch();
  expect(!two.roll.held && two.swing.held && two.stick.active, `${cls}: lifting roll disturbed another finger`);
  await p.fingersUp();
  const events = await rolls();
  const attack = (await swingsOf(p))[2];
  expect(events.length === 4 && angleDiff(events[3].angle, -Math.PI / 2) <= 0.05 && attack?.tick === events[3].tick + kit.roll,
    `${cls}: three fingers gave roll ${JSON.stringify(events[3])} and swing ${JSON.stringify(attack)}`);
  note(`${cls}: ${kit.rollDist} wu in ${kit.roll} ticks, cooldown ${kit.rollCd} ticks, early tap expired, held once, stick error ${angleDiff(second.angle, Math.PI / 2).toFixed(3)} rad, facing dummy with stick held ${reacquired.tick - second.tick - kit.roll} ticks after roll, three-finger swing at roll end`);
}

await test('M14', 'Roll by tap, stick direction and aim, cooldown, held and simultaneous touches for both classes', async ({ track, note }) => {
  for (const cls of ['knight', 'barbarian']) {
    const [p] = track(await Device.open(chrome, cls));
    await trainingRolls(p, cls, note);
  }
});

await test('M9', 'A computer with a touch screen: touches give touch mode, a fresh game key or a real click gives keys mode back', async ({ note, track }) => {
  const [p] = track(await Device.open(chrome, 'laptop', pageUrl, { kind: 'laptop' }));
  expect((await p.mode()) === 'keys', `a computer starts in input mode "${await p.mode()}"`);
  await p.page.click(tid('btn-mode-training'));
  await p.page.click(tid('card-knight'));
  await p.page.click(tid('btn-start'));
  await p.expectScreen('training');
  let g = await p.geometry();
  expect(g.mode === 'keys' && !g.layer && !g.rotate, `on a computer: mode ${g.mode}, touch layer shown ${g.layer}`);
  expect(g.hints.includes('controls-hint') && g.pressT, 'the keyboard hints are missing in keys mode');
  await sleep(500);

  // The first touch of the page is a tap on the armor toggle. The touch HUD is laid out differently: the toggle
  // must stay under the finger until its click has landed.
  const before = await p.box(highToggle);
  await p.countClicks();
  await p.tap(highToggle);
  await sleep(600);
  g = await p.geometry();
  let clicks = await p.clicks();
  expect((await p.state()).dummy.armor === high, `the first touch of the page, a tap on the armor ${high} toggle, left the armor at ${(await p.state()).dummy.armor} (clicks: ${JSON.stringify(clicks)})`);
  expect(clicks.length === 1 && clicks[0].id === highToggle, `that tap gave the clicks ${JSON.stringify(clicks)}`);
  expect(g.mode === 'touch' && g.layer && g.hints.length === 0, `after that tap: mode ${g.mode}, touch layer shown ${g.layer}, hints ${g.hints.join(', ') || 'none'}`);
  expect((await p.me()).count === 0, 'the first tap on a toggle swung');
  checkRollButton(g, false, true, 'laptop touch mode');
  const after = await p.box(highToggle);
  await p.shot('10-laptop-touch-mode');

  // In touch mode a tap on a button stays a tap: its made-up mouse events must not leave touch mode.
  await p.tap(lowToggle);
  await sleep(400);
  expect((await p.state()).dummy.armor === low && (await p.mode()) === 'touch', `after a tap on a button: armor ${(await p.state()).dummy.armor}, mode ${await p.mode()}`);

  // A fresh game key: keys mode, and the key counts at once.
  const x0 = (await p.me()).x;
  await p.page.keyboard.down('KeyD');
  await sleep(250);
  g = await p.geometry();
  expect(g.mode === 'keys' && !g.layer && g.hints.includes('controls-hint'), `after pressing D: mode ${g.mode}, touch layer shown ${g.layer}`);
  checkRollButton(g, false, undefined, 'laptop keys mode');
  expect((await p.me()).x > x0 + 20, 'the key press that switched to keys mode did not move the fighter');

  // With D still held, a thumb takes the stick: touch mode, and the layer shows. The key's auto-repeat must not take it back.
  await p.fingerDown(1, 300, 500);
  await p.fingerMove(1, 300, 540);
  await sleep(200);
  g = await p.geometry();
  expect(g.mode === 'touch' && g.layer && (await p.touch()).stick.active, `after a touch on the arena: mode ${g.mode}, touch layer shown ${g.layer}`);
  const held = await p.me();
  await p.page.keyboard.down('KeyD'); // already down: the browser's repeat of a held key
  await p.page.keyboard.down('KeyD');
  await sleep(250);
  const repeated = await p.touch();
  const walked = await p.me();
  expect((await p.mode()) === 'touch' && repeated.stick.active && repeated.stick.moveY === 1, `a repeat of the held D left touch mode or dropped the thumb: mode ${await p.mode()}, stick ${JSON.stringify(repeated.stick)}`);
  expect(walked.y > held.y + 20 && Math.abs(walked.x - held.x) < 1e-6, `during the key repeat the fighter went from ${held.x.toFixed(1)}, ${held.y.toFixed(1)} to ${walked.x.toFixed(1)}, ${walked.y.toFixed(1)}; straight down with the stick was wanted`);
  await p.page.keyboard.up('KeyD');
  await p.fingerUp(1);
  await sleep(120);
  const x1 = (await p.me()).x;
  await p.page.keyboard.down('KeyD'); // a fresh press
  await sleep(250);
  await p.page.keyboard.up('KeyD');
  expect((await p.mode()) === 'keys' && (await p.me()).x > x1 + 20, `a fresh press of D after the repeat: mode ${await p.mode()}, the fighter moved ${((await p.me()).x - x1).toFixed(1)} wu`);

  // A tap on the right of the arena: touch mode again, one swing.
  await p.tapAt(900, 400);
  await sleep(250);
  expect((await p.mode()) === 'touch', 'a tap did not bring touch mode back');
  const swingsBefore = (await p.me()).count;
  expect(swingsBefore === 1, `the tap on the right swung ${swingsBefore} times`);
  // A mouse press on the arena less than a second after a touch is taken for one of the browser's made-up events.
  await p.page.mouse.move(700, 300);
  await p.page.mouse.down();
  await sleep(40);
  await p.page.mouse.up();
  await sleep(200);
  expect((await p.mode()) === 'touch' && (await p.me()).count === swingsBefore, `a mouse press 0.3 s after a touch: mode ${await p.mode()}, ${(await p.me()).count - swingsBefore} more swings`);
  // More than a second after the last touch a real press counts: keys mode, and it swings.
  await sleep(TOUCH.ghostMouse * 1000 + 300);
  await p.page.mouse.down();
  await sleep(40);
  await p.page.mouse.up();
  await sleep(300);
  expect((await p.mode()) === 'keys', 'a real mouse click on the arena did not give keys mode');
  expect((await p.me()).count === swingsBefore + 1, 'the click that switched to keys mode did not swing');
  // In keys mode the mouse aims again.
  const me = await p.me();
  const want = await p.page.evaluate(({ x, y }) => {
    const w = window.__capy.toWorld(700, 300);
    return Math.atan2(w.y - y, w.x - x);
  }, me);
  await p.page.mouse.move(701, 300);
  await p.page.mouse.move(700, 300);
  await p.waitTicks(KIT.knight.length + 1);
  expect(angleDiff((await p.me()).aim, want) < 0.02, 'back in keys mode the aim does not follow the mouse');
  note(`first touch on the armor toggle worked (the toggle moved from y ${before.y.toFixed(0)} to y ${after.y.toFixed(0)} only after its click); D → keys mode; a thumb with D held → touch mode, and the key repeat did not undo it; a fresh D → keys mode; a mouse press 0.3 s after a touch is ignored, one 1.3 s after it gives keys mode and swings`);
});

// ---------------------------------------------------------------------------------------------------------------
// Online. Record from before the first swing until the result. Floating numbers have no
// identity in the hook, so compare distinct (damage, power) pairs with the event log.
async function recordNumbers(p) {
  await p.page.evaluate(() => {
    const rec = window.__numbers = { on: true, pairs: [], shake: 0 };
    const loop = () => {
      if (!rec.on) return;
      const fx = window.__capy.fx();
      for (const n of fx.numbers) {
        const pair = `${n.value}x${n.power}`;
        if (!rec.pairs.includes(pair)) rec.pairs.push(pair);
      }
      rec.shake = Math.max(rec.shake, fx.shake);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
}

async function checkNumbers(p, hits, classes, label) {
  const rec = await p.page.evaluate(() => {
    window.__numbers.on = false;
    return window.__numbers;
  });
  const allowed = classes.flatMap(valuesOf);
  const want = [...new Set(hits.map((h) => `${h.damage}x${h.power}`))];
  expect(rec.pairs.every((pair) => allowed.includes(Number(pair.split('x')[0]))) && rec.pairs.sort().join() === want.sort().join(),
    `${label}: ${p.label} showed ${rec.pairs.join(', ')}, expected ${want.join(', ')} (damage × power)`);
  const big = hits.some((h) => h.power > 1);
  expect(big ? rec.shake > 0 : rec.shake === 0, `${label}: ${p.label} shake ${rec.shake}, powered hit: ${big}`);
}

// Budget even a perfect run of hits below lethal damage for the player who stops attacking.
function swingBudget(attacker, target, limit) {
  const { combo } = KIT[attacker];
  let health = CONFIG.classes[target].maxHealth + CONFIG.classes[target].armor;
  for (let i = 1; i <= limit; i++) {
    const power = combo && i % combo.hits === 0 ? combo.damageFactor : 1;
    health -= damageOf(attacker, power);
    if (health <= 0) return i - 1;
  }
  return limit;
}

// The limited player walks back home after every push. The other closes to swing range.
// Both use the same plan, with a stick and taps on a phone, WASD and a mouse on a computer.
async function play(p, limit, stop) {
  const computer = p.kind === 'computer';
  const keys = new Set();
  const set = async (key, down) => {
    if (keys.has(key) === down) return;
    if (down) keys.add(key);
    else keys.delete(key);
    await p.page.keyboard[down ? 'down' : 'up'](key);
  };
  const move = async (dx, dy, slack) => {
    const dist = Math.hypot(dx, dy);
    const walk = dist > slack;
    if (computer) {
      await set('KeyD', walk && dx > 6);
      await set('KeyA', walk && dx < -6);
      await set('KeyS', walk && dy > 6);
      await set('KeyW', walk && dy < -6);
    } else if (walk) {
      const x = 70, y = H - 110;
      if (!p.fingers.has(1)) await p.fingerDown(1, x, y);
      await p.fingerMove(1, x + 40 * dx / dist, y + 40 * dy / dist);
    } else if (p.fingers.has(1)) await p.fingerUp(1);
  };
  const home = Number.isFinite(limit);
  const seat = (await p.net()).you;
  const initial = await p.state();
  const cls = initial.fighters[seat].classId;
  const other = initial.fighters[1 - seat].classId;
  const swings = home ? swingBudget(cls, other, limit) : Infinity;
  // Let a fighter pushed toward the shore walk back before even the strongest push can reach water.
  const safeRadius = ISLAND - pushOf(cls, KIT[cls].combo?.damageFactor);
  const first = initial.fighters[seat].swing.count;
  const deadline = Date.now() + 150000;
  while (!stop.done && Date.now() < deadline) {
    const { me, foe, aim, cd, result } = await p.page.evaluate((id) => {
      const s = window.__capy.state();
      const foe = s.fighters[1 - id];
      return { me: s.fighters[id], foe, aim: window.__capy.toClient(foe.x, foe.y), cd: s.countdownLeft, result: s.result };
    }, seat);
    if (result || !me.alive || !foe.alive) break;
    const dx = foe.x - me.x, dy = foe.y - me.y;
    if (home) await move(-me.x, -me.y, 10);
    else await move(dx, dy, REACH - 14);
    if (computer) await p.page.mouse.move(aim.x, aim.y);
    const inRange = Math.hypot(dx, dy) <= REACH + BODY - 10 && Math.hypot(foe.x, foe.y) <= safeRadius;
    if (!cd && inRange && me.swing.phase === 'ready' && me.swing.count - first < swings) {
      if (computer) await p.page.mouse.click(aim.x, aim.y, { delay: 20 });
      else await p.tapAt(W - 90, H - 150, { id: 2, hold: 20 });
      await sleep(40);
    } else await sleep(16);
  }
  await move(0, 0, 0);
  await p.fingersUp();
}

async function fight(a, b, plan) {
  await watchDuel(a, b);
  const stop = { done: false };
  try {
    await Promise.all([play(a, plan.a, stop), play(b, plan.b, stop), a.waitPhase('result', 160000), b.waitPhase('result', 160000)]);
  } finally {
    stop.done = true;
  }
}

// Both pages agree on the hits and on the result, and every hit is the damage of SPEC 2.4. `classes` and `winner` are by page.
async function checkFight(a, b, { classes: byPage, winner, label }) {
  const seatA = (await a.net()).you;
  const seatB = (await b.net()).you;
  expect(seatA !== seatB && [0, 1].includes(seatA) && [0, 1].includes(seatB), `${label}: the pages hold seats ${seatA} and ${seatB}`);
  const classes = seatA === 0 ? byPage : [byPage[1], byPage[0]];
  await a.waitPhase('result', 20000);
  await b.waitPhase('result', 20000);
  await a.waitVisible('result-panel');
  await b.waitVisible('result-panel');
  for (const p of [a, b]) {
    const held = (await p.net()).seats.map((seat) => seat && seat.classId);
    expect(held[0] === classes[0] && held[1] === classes[1], `${label}: ${p.label} says the arena holds the classes ${held.join(', ')}; expected ${classes.join(', ')}`);
  }
  const titles = [await a.attr('result-title', 'data-value'), await b.attr('result-title', 'data-value')];
  const want = winner === 0 ? ['victory', 'defeat'] : ['defeat', 'victory'];
  expect(titles[0] === want[0] && titles[1] === want[1], `${label}: result titles are ${JSON.stringify(titles)}, expected ${JSON.stringify(want)}`);
  await checkDuel(a, b, classes);
  const lists = [];
  for (const p of [a, b]) {
    expect(await p.attr('result-reason', 'data-value') === 'ko', `${label}: ${p.label} result panel did not show a knockout`);
    const events = await p.events();
    const hits = events.filter((e) => e.type === 'hit');
    replayCombo(events, classes, `${label}, ${p.label}`);
    expect(hits.length > 0, `${label}: ${p.label} saw no hit event`);
    for (const h of hits) {
      expect([0, 1].includes(h.attackerId) && h.targetId === 1 - h.attackerId, `${label}: invalid hit ${JSON.stringify(h)}`);
      const wantDamage = damageOf(classes[h.attackerId], h.power);
      expect(h.damage === wantDamage, `${label}: ${p.label} saw a hit of ${h.damage} by ${classes[h.attackerId]} on ${classes[h.targetId]}, SPEC 2.4 says ${wantDamage}`);
    }
    await checkNumbers(p, hits, classes, label);
    lists.push(hits.map((h) => `${h.tick}:${h.attackerId}>${h.targetId}:${h.damage}x${h.power}:${h.streak}:${h.targetHealth}`).join(' '));
  }
  expect(lists[0] === lists[1], `${label}: the two pages saw different hits: [${lists[0]}] and [${lists[1]}]`);
  const winnerSeat = winner === 0 ? seatA : seatB;
  const ends = [];
  for (const p of [a, b]) {
    const state = await p.state();
    const health = state.fighters.map((f) => f.health);
    expect(state.result && state.result.winnerId === winnerSeat && state.result.reason === 'ko' && health[1 - winnerSeat] === 0 && health[winnerSeat] > 0, `${label}: ${p.label} ends with ${JSON.stringify(state.result)} and health ${health.join(' / ')}; a knockout won by seat ${winnerSeat} was expected`);
    ends.push(`${JSON.stringify(state.result)} ${health.join('/')}`);
  }
  expect(ends[0] === ends[1], `${label}: the two pages end differently: ${ends.join(' and ')}`);
  const hits = await hitsOf(a);
  const byPageHits = [seatA, seatB].map((seat) => hits.filter((h) => h.attackerId === seat));
  const landed = byPageHits.map((list) => `${list.length} × ${[...new Set(list.map((h) => h.damage))].join('/') || 'nothing'}`);
  const errors = [];
  for (const p of [a, b]) {
    const net = await p.net();
    const sorted = [...net.errors].sort((x, y) => x - y);
    errors.push({ count: sorted.length, max: sorted[sorted.length - 1] ?? 0, p95: sorted[Math.floor(sorted.length * 0.95)] ?? 0, rtt: net.rtt });
  }
  for (const e of errors) expect(e.count > 0 && e.p95 <= 30, `${label}: ${e.count} prediction samples, 95% of them within ${e.p95.toFixed(1)} wu (30 wanted)`);
  return { by: byPageHits.map((list) => list.length), landed, titles, errors, health: ends[0] };
}
const predictionNote = (r) => r.errors.map((e) => `${e.count} samples, 95% within ${e.p95.toFixed(1)} wu, largest ${e.max.toFixed(1)} wu, round trip ${e.rtt} ms`).join('; ');

// Opens a friend arena on device A by taps and brings device B in through the invite link.
async function meet(a, openB, { nameA, classA }) {
  await a.pickAndStart({ mode: 'friend', classId: classA, name: nameA });
  await a.expectScreen('duel');
  await a.waitPhase('waiting');
  await a.waitVisible('invite-panel');
  expect(!(await a.geometry()).layer, 'the touch layer shows while waiting for the friend');
  const link = await a.text('invite-link');
  expect(/\/r\/[A-Z0-9]{5}$/.test(link), `the invite link is "${link}"`);
  const code = link.slice(-CONFIG.net.codeLength);
  expect(link === `${base}/r/${code}` && (await a.net()).code === code, `the invite link is "${link}"; the arena is ${(await a.net()).code} on ${base}`);
  const b = await openB(link);
  await b.page.waitForFunction(() => document.querySelector('[data-testid="invite-banner"]')?.getAttribute('data-status') === 'open', null, { timeout: 10000 }).catch(() => {});
  expect((await b.attr('invite-banner', 'data-status')) === 'open', `B: the invite banner status is "${await b.attr('invite-banner', 'data-status')}"`);
  expect((await b.net()).code === code, `B opened arena ${(await b.net()).code}, the link names ${code}`);
  return { b, link };
}

if (!offline) {
  await test('M7', `Two phones duel on ${base}: arena by taps, the host walks over with the stick and wins by tapping, rematch by taps`, async ({ note, track }) => {
    const [a] = track(await Device.open(chrome, 'A', `${base}/`));
    await checkGuide(a.page);
    const { b, link } = await meet(a, async (url) => track(await Device.open(chrome, 'B', url, { wait: 'classSelect' }))[0], { nameA: 'Hazel', classA: 'knight' });
    // The host comes back from the messages app with the phone still upright: no countdown behind the rotate prompt.
    await a.resize(402, 874);
    expect((await a.geometry()).rotate, 'test setup: the upright host shows no rotate prompt');
    await b.pickAndStart({ classId: 'barbarian', name: 'Biscuit' });
    await b.expectScreen('duel');
    await sleep(1500);
    const phases = [await a.phase(), await b.phase()];
    expect(phases[0] === 'waiting' && phases[1] === 'waiting', `with the host's phone upright the arena is in "${phases[0]}" for the host and "${phases[1]}" for the guest; no countdown was wanted`);
    const notice = await b.text('duel-notice');
    expect(/Waiting for Hazel to come back/.test(notice), `the guest reads "${notice}" while the host's phone is upright`);
    await a.resize(W, H);
    await a.waitPhase('countdown', 15000);
    await b.waitPhase('countdown', 15000);
    let g = await a.geometry();
    expect(g.layer && g.weapon === 'sword', `host in the countdown: touch layer shown ${g.layer}, weapon "${g.weapon}"`);
    expect(g.hints.length === 0 && g.heights['btn-leave'] >= 72 && g.fonts['btn-leave'] >= 18, `host HUD: hints ${g.hints.join(', ') || 'none'}, Leave ${g.heights['btn-leave']} px tall with ${g.fonts['btn-leave']} px text`);
    checkControls(g, 'host countdown');
    checkRollButton(g, false, false, 'host countdown');
    g = await b.geometry();
    expect(g.layer && g.weapon === 'mace', `guest in the countdown: touch layer shown ${g.layer}, weapon "${g.weapon}"`);

    checkControls(g, 'guest countdown');
    checkRollButton(g, false, false, 'guest countdown');

    await Promise.all([a, b].map(recordNumbers));
    // Both thumbs go down in the countdown and stay down: nothing happens until "Fight!", and then it does.
    const seatA = (await a.net()).you;
    const spawn = CONFIG.duel.spawns[seatA];
    const dir = spawn.x < 0 ? 1 : -1; // toward the opponent
    await sleep(TOUCH.tapGuard * 1000 + 50); // past the tap guard that follows the start of a round
    await a.fingerDown(1, 70, 290);
    await a.fingerMove(1, 70 + 40 * dir, 290);
    await a.fingerDown(2, W - 90, 250);
    await sleep(400);
    const waiting = await a.me();
    const left = (await a.state()).countdownLeft;
    const hook = await a.touch();
    expect(left > 0, 'test setup: the countdown was over when the thumbs were checked');
    expect(hook.stick.active && hook.swing.held, `during the countdown the hook says ${JSON.stringify(hook)}`);
    expect(waiting.x === spawn.x && waiting.y === spawn.y && waiting.count === 0, `during the countdown the host is at ${waiting.x}, ${waiting.y} with ${waiting.count} swings; its spawn is ${spawn.x}, ${spawn.y}`);
    await a.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
    await sleep(400);
    const started = await a.me();
    expect((started.x - spawn.x) * dir > 20 && started.count >= 1, `thumbs held through the countdown: 0.4 s after "Fight!" the host is at ${started.x.toFixed(1)}, ${started.y.toFixed(1)} with ${started.count} swings`);
    await a.fingersUp();
    await a.shot('11-duel-touch-host');

    // Each stick, alone, moves its own fighter, and the other page sees it: the frames go through the server.
    // The walk leaves the line between the two fighters, so the automatic aim has to turn.
    const fightersOn = (d) => d.page.evaluate(() => window.__capy.state().fighters.map((f) => ({ x: f.x, y: f.y, aim: f.aim })));
    const walks = [];
    for (const [mover, other, way] of [[b, a, 1], [a, b, -1]]) { // the guest walks down the screen, the host up
      const seat = (await mover.net()).you;
      await mover.waitTicks(KIT.knight.length + 2); // any swing of the round's start is over
      const before = await fightersOn(other);
      await mover.fingerDown(1, 70, 250);
      await mover.fingerMove(1, 70, 250 + 40 * way);
      await sleep(500);
      await mover.fingerUp(1);
      await sleep(400);
      const after = await fightersOn(other);
      const own = await fightersOn(mover);
      const walked = (after[seat].y - before[seat].y) * way;
      expect(walked > 60 && Math.abs(after[seat].x - before[seat].x) < 1, `${mover.label}'s stick, pushed ${way > 0 ? 'down' : 'up'} for 0.5 s: ${other.label} saw its fighter go ${(after[seat].x - before[seat].x).toFixed(1)}, ${walked.toFixed(1)} wu`);
      expect(Math.hypot(after[1 - seat].x - before[1 - seat].x, after[1 - seat].y - before[1 - seat].y) < 0.01, `${other.label}'s fighter moved while only ${mover.label} played`);
      expect(Math.hypot(own[seat].x - after[seat].x, own[seat].y - after[seat].y) < 1, `after the walk the two pages disagree on where ${mover.label}'s fighter stands`);
      const toFoe = Math.atan2(own[1 - seat].y - own[seat].y, own[1 - seat].x - own[seat].x);
      expect(angleDiff(own[seat].aim, toFoe) < 0.02 && angleDiff(after[seat].aim, toFoe) < 0.05, `${mover.label} faces ${deg(own[seat].aim).toFixed(1)}° (${other.label} sees ${deg(after[seat].aim).toFixed(1)}°); its opponent is at ${deg(toFoe).toFixed(1)}°`);
      expect(Math.abs(toFoe) > 0.2 && Math.abs(Math.abs(toFoe) - Math.PI) > 0.2, 'test setup: the walk did not leave the line between the fighters');
      walks.push(`${mover.label} ${walked.toFixed(0)} wu`);
    }

    checkRollButton(await a.geometry(), false, true, 'host in fight');
    await a.tap('touch-roll');
    const rolls = [];
    for (const d of [a, b]) {
      await d.page.waitForFunction((seat) => window.__capy.events().some((e) => e.type === 'roll' && e.id === seat), seatA, { timeout: 5000 });
      const events = (await d.events()).filter((e) => e.type === 'roll' && e.id === seatA);
      expect(events.length === 1, `${d.label}: one host tap gave ${events.length} host roll events`);
      rolls.push(events[0]);
    }
    expect(rolls[0].tick === rolls[1].tick && rolls[0].angle === rolls[1].angle, `host roll differs: ${JSON.stringify(rolls)}`);
    await a.waitTicks(KIT.knight.roll + 1);
    note(`Both pages saw the host roll at tick ${rolls[0].tick}`);
    await fight(a, b, { a: Infinity, b: 3 });
    const first = await checkFight(a, b, { classes: ['knight', 'barbarian'], winner: 0, label: 'first fight' });
    expect(first.by[0] > 0 && first.by[1] > 0, `first fight: the host landed ${first.by[0]} hits, the guest ${first.by[1]}; both were to land some`);
    g = await a.geometry();
    expect(!g.layer, 'the touch layer shows over the result panel');
    checkRollButton(g, false, false, 'host result');
    await a.shot('12-duel-touch-result');
    // Rematch by taps, with the classes swapped by taps.
    await a.tap('next-class-barbarian');
    await b.tap('next-class-knight');
    await a.tap('btn-rematch');
    await b.tap('btn-rematch');
    await a.waitPhase('countdown', 15000);
    await b.waitPhase('countdown', 15000);
    for (const d of [a, b]) await d.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
    await sleep(300);
    const looks = [await a.geometry(), await b.geometry()];
    expect(looks[0].layer && looks[1].layer && looks[0].weapon === 'mace' && looks[1].weapon === 'sword', `in the rematch the swing buttons show "${looks[0].weapon}" and "${looks[1].weapon}" (layers shown: ${looks[0].layer}, ${looks[1].layer})`);
    await Promise.all([a, b].map(recordNumbers));
    await fight(a, b, { a: 2, b: Infinity });
    const second = await checkFight(a, b, { classes: ['barbarian', 'knight'], winner: 1, label: 'rematch' });
    expect(second.by[1] > 0, 'rematch: the guest landed no hit');
    note(`link ${link}; with the host's phone upright the guest read "${notice}" and no countdown ran; thumbs held through the countdown did nothing until "Fight!"; each stick alone: ${walks.join(', ')}, seen by the other page`);
    note(`first fight: Knight (host) landed ${first.landed[0]}, Barbarian (guest) ${first.landed[1]}, final health ${first.health}; rematch: Barbarian (host) landed ${second.landed[0]}, Knight (guest) ${second.landed[1]}, final health ${second.health}`);
    await a.tap('next-class-knight');
    await a.tap('btn-rematch');
    await b.tap('btn-rematch');
    await Promise.all([a, b].map(p => p.waitPhase('fight')));
    await duelShots(a, b, shotDir, true);
    note(`prediction on the two phones, first fight: ${predictionNote(first)}; rematch: ${predictionNote(second)}`);
  });

  await test('M8', `A phone against a computer on ${base}: touch against keyboard and mouse, same result on both`, async ({ note, track }) => {
    const [a] = track(await Device.open(chrome, 'phone', `${base}/`));
    const { b } = await meet(a, async (url) => track(await Device.open(chrome, 'computer', url, { kind: 'computer', wait: 'classSelect' }))[0], { nameA: 'Thumbs', classA: 'barbarian' });
    await b.page.click(tid('card-barbarian'));
    await b.page.click(tid('btn-start'));
    await a.waitPhase('countdown', 15000);
    await b.waitPhase('countdown', 15000);
    expect((await a.mode()) === 'touch' && (await b.mode()) === 'keys', `modes: phone ${await a.mode()}, computer ${await b.mode()}`);
    expect(!(await b.geometry()).layer && (await b.geometry()).hints.includes('duel-controls'), 'the computer page shows the touch layer or lost its controls hint');
    await a.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
    await Promise.all([a, b].map(recordNumbers));
    await fight(a, b, { a: Infinity, b: 4 });
    const r = await checkFight(a, b, { classes: ['barbarian', 'barbarian'], winner: 0, label: 'phone against computer' });
    expect(r.by[0] > 0 && r.by[1] > 0, `the phone landed ${r.by[0]} hits, the computer ${r.by[1]}; both were to land some`);
    await b.shot('13-computer-result');
    note(`Barbarian (phone, touch) landed ${r.landed[0]}, Barbarian (computer, keys and mouse) ${r.landed[1]}; result ${r.titles.join(' / ')}, final health ${r.health}; prediction: ${predictionNote(r)}`);
  });

  await test('M13', `A host who comes back from another app on ${base}: no countdown behind the rotate prompt and no hang, whatever the browser reports first`, async ({ note, track }) => {
    // Browsers do not agree on whether a returning page hears "you are visible" or "your window changed" first, and a
    // real browser cannot be told which order to use. So the page's visibility is simulated as in the online playtest
    // (document.visibilityState is overridden and the event dispatched), and where the order matters the window size
    // is too (innerWidth and innerHeight are overridden and later given back; a `resize` is dispatched only when the
    // browser would send one).
    // The host waits sideways and goes to another app; the guest arrives and is ready.
    const arrive = async (n) => {
      const [a] = track(await Device.open(chrome, `A${n}`, `${base}/`));
      await a.page.evaluate(() => {
        const real = { innerWidth: Object.getOwnPropertyDescriptor(window, 'innerWidth'), innerHeight: Object.getOwnPropertyDescriptor(window, 'innerHeight') };
        window.__size = (w, h) => {
          Object.defineProperty(window, 'innerWidth', w === undefined ? real.innerWidth : { configurable: true, get: () => w });
          Object.defineProperty(window, 'innerHeight', h === undefined ? real.innerHeight : { configurable: true, get: () => h });
        };
        window.__visible = (visible) => {
          Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (visible ? 'visible' : 'hidden') });
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => !visible });
          document.dispatchEvent(new Event('visibilitychange'));
        };
      });
      const { b } = await meet(a, async (url) => track(await Device.open(chrome, `B${n}`, url, { wait: 'classSelect' }))[0], { nameA: 'Hazel', classA: 'knight' });
      await a.frames(3);
      await a.page.evaluate(() => window.__visible(false));
      await b.pickAndStart({ classId: 'barbarian', name: 'Biscuit' });
      await b.expectScreen('duel');
      await a.page.waitForFunction(() => {
        const net = window.__capy.net();
        return net.seats.every(Boolean) && net.seats[1 - net.you].ready;
      }, null, { timeout: 10000 });
      const phases = [await a.phase(), await b.phase()];
      expect(phases[0] === 'waiting' && phases[1] === 'waiting', `with the host in another app the arena is in "${phases[0]}" / "${phases[1]}"`);
      return [a, b];
    };

    async function finish(a, b) {
      await Promise.all([a, b].map(recordNumbers));
      await a.waitPhase('fight');
      await Promise.all([
        fight(a, b, { a: 0, b: Infinity }),
        a.label === 'A1' ? duelShots(a, b, shotDir) : null,
      ]);
      const r = await checkFight(a, b, { classes: ['knight', 'barbarian'], winner: 1, label: a.label });
      expect(r.by[0] === 0 && r.by[1] > 0, `${a.label}: expected only the guest to attack`);
      note(`${a.label}: guest won by knockout, ${r.landed[1]}, prediction: ${predictionNote(r)}`);
    }

    // The two orders are independent: both are played even when the first one fails.
    let notice = '';
    const failures = [];
    const part = async (name, fn) => {
      try { await fn(); } catch (e) { failures.push(`${name}: ${e.message}`); }
    };

    await part('"visible" before the new size', async () => {
      // 1. "Visible" is reported before the new size: the window is already upright when the page comes back, but no
      //    resize event has said so yet.
      const [a, b] = await arrive(1);
      await a.page.evaluate(() => {
        window.__size(402, 874);
        window.__visible(true);
      });
      await sleep(1500);
      const phases = [await a.phase(), await b.phase()];
      const hook = await a.touch();
      expect(hook.rotate, 'a host who came back upright sees no rotate prompt');
      expect(phases[0] === 'waiting' && phases[1] === 'waiting', `the host came back upright, and the arena went to "${phases[0]}" / "${phases[1]}": the countdown ran behind the rotate prompt`);
      notice = await b.text('duel-notice');
      expect(/Waiting for Hazel to come back/.test(notice), `the guest reads "${notice}" while the host's phone is upright`);
      // The phone is turned sideways and the browser says nothing at all: the size check finds out by itself.
      await a.page.evaluate(() => window.__size());
      expect((await a.page.evaluate(() => `${window.innerWidth}x${window.innerHeight}`)) === `${W}x${H}`, 'test setup: the simulated window size did not go away');
      await a.waitPhase('countdown', 5000);
      await b.waitPhase('countdown', 5000);
      expect(!(await a.touch()).rotate, 'the rotate prompt is still up during the countdown');
      await finish(a, b);
    });

    await part('the sideways size between "visible" and the first frame', async () => {
      // 2. The window turned upright while the page was hidden, and on the way back the sideways size arrives right
      //    after "visible", before a single frame is drawn.
      const [a, b] = await arrive(2);
      await a.page.evaluate(() => {
        window.__size(402, 874);
        window.dispatchEvent(new Event('resize'));
      });
      const hook = await a.touch();
      expect(hook.rotate, 'test setup: the hidden page did not take the upright size');
      const drawn = await a.page.evaluate(() => {
        let frames = 0; // frames drawn before this function returns: there must be none
        requestAnimationFrame(() => { frames += 1; });
        window.__visible(true);
        const promptAtReturn = window.__capy.touch().rotate;
        window.__size();
        window.dispatchEvent(new Event('resize'));
        return { frames, promptAtReturn, promptAfter: window.__capy.touch().rotate, size: `${window.innerWidth}x${window.innerHeight}` };
      });
      expect(drawn.frames === 0 && drawn.promptAtReturn && !drawn.promptAfter && drawn.size === `${W}x${H}`, `test setup: ${JSON.stringify(drawn)}; wanted the prompt up at the return, gone after the resize, and no frame in between`);
      await a.waitPhase('countdown', 5000).catch((e) => { throw new Error(`the sideways size arrived between "visible" and the first frame, and nobody was ready: ${e.message}`); });
      await b.waitPhase('countdown', 5000);
      await finish(a, b);
    });

    expect(failures.length === 0, failures.join(' || '));
    note(`"visible" before the upright size: no countdown for 1.5 s, the guest read "${notice}", and it started once the size check saw the phone sideways; sideways size between "visible" and the first frame: the countdown started`);
  });
}

if (!offline && !live) {
  // Only against the local server: a search on the live site could meet a real player.
  await test('C16', `A phone alone in Quick Match on ${base}: an arena picked by tap, the computer steps in, the thumbs play it`, async ({ note, track }) => {
    const [p] = track(await Device.open(chrome, 'P', `${base}/`));
    // The arena pictures are small on a phone: a tap must still pick one.
    const picture = await p.box('arena-walls');
    await p.tap('arena-walls');
    await p.frames(2);
    const picked = await p.page.evaluate(() => [window.__capy.scene(), document.querySelector('[data-testid="arena-walls"]').getAttribute('aria-pressed'), document.querySelector('[data-testid="arena-name"]').textContent]);
    expect(picked[0] === 'walls' && picked[1] === 'true' && picked[2] === "Xi'an Walled City Arena", `after a tap on the fourth arena picture: ${picked.join(', ')}`);
    await p.shot('30-phone-title-walls');
    // A finger gets more room than the picture: the name line above it, the strip below it and half of each gap.
    const third = await p.box('arena-garden');
    const owner = (x, y) => p.page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest('button')?.getAttribute('data-testid') ?? null, [x, y]);
    const room = { above: await owner(third.cx, third.y - 12), below: await owner(third.cx, third.y + third.height + 4), gap: await owner(third.x + third.width + 1.5, third.cy) };
    expect(room.above === 'arena-garden' && room.below === 'arena-garden' && ['arena-garden', 'arena-walls'].includes(room.gap), `around the third picture a finger hits ${JSON.stringify(room)}`);
    const mode = await p.box('btn-mode-quick');
    expect((await owner(mode.cx, mode.y + mode.height - 3)) === 'btn-mode-quick', 'the room above the pictures takes the bottom edge of the Quick Match button');
    await p.tapAt(third.cx, third.y - 12);
    await p.frames(2);
    expect((await p.page.evaluate(() => window.__capy.scene())) === 'garden', 'a tap on the name line above the third picture does not pick the garden');
    await p.tap('arena-walls');
    await p.frames(2);
    // Class select: the arena button can be hit over more height than it shows.
    await p.tap('btn-mode-quick');
    await p.expectScreen('classSelect');
    const button = await p.box('arena-switch');
    const reach = await p.page.evaluate(([x, top, bottom]) => {
      const mine = (y) => document.elementFromPoint(x, y)?.closest('button')?.getAttribute('data-testid') === 'arena-switch';
      let from = top;
      let to = bottom;
      while (mine(from - 1)) from--;
      while (mine(to + 1)) to++;
      return to - from;
    }, [button.cx, button.y, button.y + button.height]);
    expect(reach >= 40, `the arena button can be hit over ${reach.toFixed(0)} CSS px of height (it shows ${button.height.toFixed(0)})`);
    expect((await p.text('arena-switch-name')) === "Xi'an Walled City Arena", `the arena button reads "${await p.text('arena-switch-name')}"`);
    await p.shot('30b-phone-class-select-walls');
    await p.pickAndStart({ classId: 'knight', name: 'Thumb' });
    const queued = Date.now();
    await p.expectScreen('queue');
    const asked = (await p.net()).wait;
    await p.shot('31-phone-queue');
    const { wait, grace, name } = CONFIG.computer;
    await p.page.waitForFunction(() => window.__capy.screen() === 'duel', null, { timeout: (wait.max + grace + 8) * 1000 }).catch(() => {});
    const waited = (Date.now() - queued) / 1000;
    await p.expectScreen('duel');
    const net = await p.net();
    expect(net.computer === true && net.seats[1].name === name && net.seats[0].name === 'Thumb', `net ${JSON.stringify(net).slice(0, 200)}`);
    expect(waited >= asked - 0.6 && waited <= asked + grace + 1.5, `the fight began after ${waited.toFixed(1)} s; this player's wait was ${asked.toFixed(1)} s`);
    expect((await p.page.evaluate(() => window.__capy.scene())) === 'walls', 'the computer fight is not drawn in the picked arena');
    await p.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
    await sleep(TOUCH.tapGuard * 1000 + 150);
    const layer = await p.touch();
    expect(layer.mode === 'touch' && layer.visible && !layer.rotate && layer.swing.x !== null && layer.roll.x !== null, `the touch layer in a computer fight: ${JSON.stringify(layer).slice(0, 200)}`);
    await p.shot('32-phone-computer-fight');
    // One tap, one swing; the stick walks.
    const before = await p.me();
    await p.tapAt(layer.swing.x, layer.swing.y);
    await p.page.waitForFunction((count) => window.__capy.state().result || window.__capy.state().fighters[0].swing.count > count, before.count, { timeout: 3000 }).catch(() => {});
    const swung = await p.me();
    expect(swung.count === before.count + 1 || (await p.state()).result, `a tap on the swing button: swing count ${before.count} -> ${swung.count}`);
    const from = await p.me();
    await p.fingerDown(1, 150, 250);
    await p.fingerMove(1, 150, 190);
    await p.waitTicks(20);
    const to = await p.me();
    await p.fingerUp(1);
    expect(Math.hypot(to.x - from.x, to.y - from.y) > 20 || (await p.state()).result, `the stick moved the fighter ${Math.hypot(to.x - from.x, to.y - from.y).toFixed(0)} wu in 20 ticks`);
    // Leave by taps: it asks once more, then goes to the title.
    if (!(await p.state()).result) {
      await p.tap('btn-leave');
      await p.page.waitForFunction(() => document.querySelector('[data-testid="btn-leave"]').textContent.trim() !== 'Leave', null, { timeout: 2000 }).catch(() => {});
      expect((await p.text('btn-leave')) === 'Leave and forfeit?', `the Leave button reads "${await p.text('btn-leave')}" after one tap`);
      await p.tap('btn-leave');
    } else {
      await p.waitVisible('btn-back-to-menu', 5000);
      await p.tap('btn-back-to-menu');
    }
    await p.expectScreen('title');
    note(`the fourth arena picture is ${Math.round(picture.width)} x ${Math.round(picture.height)} CSS px on this phone and a tap picks it; searched ${waited.toFixed(1)} s (wait ${asked.toFixed(1)} s), then "${name}" as a ${net.seats[1].classId}; a tap swung once and the stick walked ${Math.hypot(to.x - from.x, to.y - from.y).toFixed(0)} wu`);
  });
}

await test('M12', 'A browser that is too old gets one line of text instead of a broken page', async ({ note, track }) => {
  const line = 'Capy Duel needs a newer browser. Please update this one, or open capyduel.com on another phone or computer.';
  const missing = {
    'canvas roundRect': () => { delete CanvasRenderingContext2D.prototype.roundRect; },
    structuredClone: () => { delete window.structuredClone; },
    'Object.hasOwn': () => { delete Object.hasOwn; },
  };
  for (const [what, strip] of Object.entries(missing)) {
    const context = await chrome.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    try {
      await context.addInitScript(strip);
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (e) => problems.push(e.message));
      page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
      await page.goto(pageUrl);
      await sleep(1600); // the game would have booted by now (it waits up to 1 s for its font)
      const seen = await page.evaluate(() => {
        const el = document.querySelector('[data-testid="old-browser"]');
        const r = el ? el.getBoundingClientRect() : null;
        return { text: el ? el.textContent.trim() : null, shown: !!el && !el.hidden && getComputedStyle(el).display !== 'none' && r.width > 0 && r.height > 0, stage: getComputedStyle(document.getElementById('stage')).display, game: typeof window.__capy, touchLayer: !!document.querySelector('[data-testid="touch-layer"]') };
      });
      expect(seen.shown && seen.text === line, `without ${what} the page shows "${seen.text}" (shown: ${seen.shown})`);
      expect(seen.stage === 'none' && seen.game === 'undefined' && !seen.touchLayer, `without ${what} the game still started: stage display "${seen.stage}", hook ${seen.game}, touch layer built ${seen.touchLayer}`);
      expect(problems.length === 0, `without ${what} the page logged: ${problems.slice(0, 2).join(' | ')}`);
      if (what === 'canvas roundRect') await page.screenshot({ path: path.join(shotDir, '15-old-browser.png') });
    } finally {
      await context.close();
    }
  }
  const [p] = track(await Device.open(chrome, 'phone'));
  expect(!(await p.geometry()).oldBrowser, 'an up-to-date browser shows the old-browser line');
  note(`shown without ${Object.keys(missing).join(', without ')}; never in an up-to-date browser`);
});

await chrome.close();

await test('M10', 'WebKit with an iPhone profile: menus by tap, the stick, swing and roll taps, no page error', async ({ note, track }) => {
  const safari = await webkit.launch({ headless: true });
  try {
    const userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
    const [p] = track(await Device.open(safari, 'iphone', pageUrl, { engine: 'webkit', userAgent }));
    const first = await p.mode();
    await p.tap('btn-mode-training');
    await p.expectScreen('classSelect');
    expect((await p.mode()) === 'touch', `after the first tap WebKit is in "${await p.mode()}" mode`);
    await p.tap('card-barbarian');
    await p.tap('btn-start');
    await p.expectScreen('training');
    await sleep(TOUCH.tapGuard * 1000 + 200);
    const g = await p.geometry();
    expect(g.layer && !g.rotate && g.weapon === 'mace', `WebKit in Training: touch layer shown ${g.layer}, weapon "${g.weapon}"`);
    expect(near(g.stick.cx, TOUCH.stickInset, 1.5) && near(g.stick.cy, H - TOUCH.stickInset, 1.5) && near(g.swing.cx, W - TOUCH.buttonInset, 1.5) && near(g.swing.cy, H - TOUCH.buttonInset, 1.5), `WebKit: stick at ${g.stick.cx}, ${g.stick.cy}, swing button at ${g.swing.cx}, ${g.swing.cy}`);
    expect(g.hints.length === 0 && g.sideBottom !== null && g.sideBottom <= 408.5, `WebKit: hints ${g.hints.join(', ') || 'none'}, side panel to y ${g.sideBottom}`);
    checkControls(g, 'WebKit');
    checkRollButton(g, false, true, 'WebKit');
    // A tap on the right swings (Playwright's real touch tap).
    await p.tapAt(GRASS.x, GRASS.y);
    await sleep(300);
    expect((await p.me()).count === 1, `WebKit: a tap on the right started ${(await p.me()).count} swings`);
    expect((await p.mode()) === 'touch', 'WebKit: the tap left touch mode');
    // The stick, with touch events made in the page (WebKit has no way to hold a finger from outside).
    const made = await p.page.evaluate(() => {
      // Like a real finger, the touch belongs to whatever lies under the point where it came down.
      let target = null;
      const init = (x, y) => ({ identifier: 4, target, clientX: x, clientY: y, pageX: x, pageY: y, screenX: x, screenY: y, radiusX: 10, radiusY: 10, force: 1 });
      let how = 'TouchEvent';
      try {
        target = document.body;
        const t = new Touch(init(1, 1));
        new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [t], targetTouches: [t], changedTouches: [t] }); // eslint-disable-line no-new
      } catch {
        how = 'Event'; // this WebKit build cannot construct touches: a plain event that carries the same lists
      }
      window.__finger = (type, x, y) => {
        if (type === 'touchstart') target = document.elementFromPoint(x, y);
        const lifted = type === 'touchend' || type === 'touchcancel';
        const hit = target.getAttribute('data-testid') || target.id || target.tagName;
        if (how === 'TouchEvent') {
          const t = new Touch(init(x, y));
          target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches: lifted ? [] : [t], targetTouches: lifted ? [] : [t], changedTouches: [t] }));
          return hit;
        }
        const t = init(x, y);
        const event = new Event(type, { bubbles: true, cancelable: true, composed: true });
        Object.defineProperties(event, { touches: { value: lifted ? [] : [t] }, targetTouches: { value: lifted ? [] : [t] }, changedTouches: { value: [t] } });
        target.dispatchEvent(event);
        return hit;
      };
      return how;
    });
    {
      const from = await p.me();
      const hit = await p.page.evaluate(() => window.__finger('touchstart', 200, 250));
      expect(hit === 'game-canvas', `WebKit: a thumb at 200, 250 lands on "${hit}", the arena was wanted`);
      await p.page.evaluate(() => window.__finger('touchmove', 200, 210));
      await sleep(300);
      const t = await p.touch();
      expect(t.stick.active && t.stick.moveX === 0 && t.stick.moveY === -1, `WebKit: the stick reads ${JSON.stringify(t.stick)}`);
      await p.shot('14-webkit-stick');
      await p.page.evaluate(() => window.__finger('touchend', 200, 210));
      const lifted = await p.me();
      await sleep(200);
      const after = await p.me();
      expect(lifted.y < from.y - 30 && Math.abs(lifted.x - from.x) < 1e-9, `WebKit: the stick moved the fighter from ${from.x}, ${from.y} to ${lifted.x.toFixed(1)}, ${lifted.y.toFixed(1)}`);
      expect(Math.hypot(after.x - lifted.x, after.y - lifted.y) <= STEP + 1e-6, 'WebKit: the fighter walked on after the thumb lifted');
    }
    await p.tap('touch-roll');
    await p.waitTicks(KIT.barbarian.roll + 2);
    expect((await p.me()).rolls === 1 && (await p.me()).count === 1, 'WebKit: a roll tap did not roll exactly once without swinging');
    await p.tap('btn-menu');
    await p.expectScreen('title');
    note(`first mode "${first}", "touch" after the first tap; the stick was driven with ${made === 'TouchEvent' ? 'touch events' : 'plain events carrying touch lists'} made in the page`);
  } finally {
    await safari.close().catch(() => {});
  }
});

// ---------------------------------------------------------------------------------------------------------------
const failed = results.filter((r) => r.status !== 'pass');
const lines = [
  `# Capy Duel touch controls: end-to-end playtest (${live ? base : 'the built file'}${offline ? '' : `, online tests on ${base}`})`,
  '',
  `${results.length - failed.length} of ${results.length} passed.`,
  '',
  '| Test | Result | What was checked | Measured |',
  '|---|---|---|---|',
  ...results.map((r) => `| ${r.id} | ${r.status === 'pass' ? 'pass' : '**FAIL**'} | ${r.title} | ${[r.error, ...r.notes].filter(Boolean).join('<br>').replace(/\|/g, '\\|')} |`),
  '',
];
writeFileSync(path.join(outDir, 'report.md'), lines.join('\n'));
writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(results, null, 1));
console.log(`\n${results.length - failed.length} of ${results.length} passed. Report: ${path.relative(ROOT, path.join(outDir, 'report.md'))}`);
process.exitCode = failed.length ? 1 : 0;
