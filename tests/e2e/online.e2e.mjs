#!/usr/bin/env node
// End-to-end playtest of the online modes (SPEC.md 10.4, tests N12 to N18, 10.7, tests K22 to K24, and 10.12,
// tests C10 to C14, C17 and C19: the computer of Quick Match, its races with a live player, the arenas, the menus).
// Two real browser pages play each other through a running game server, with real keyboard and mouse events.
// The DOM is read through data-testid, the game through window.__capy.
//
//   node tests/e2e/online.e2e.mjs [--server 127.0.0.1:8787] [--live] [--only N12,N14] [--cross] [--out <folder>] [--resolve host=ip]
//
//   --server   host[:port] of a local server started with `npx wrangler dev --port 8787 --ip 127.0.0.1` (the default)
//   --live     play on https://capyduel.com instead (tests N18, N18-quick, N18-file)
//   --cross    also play one fight between different browser engines (Chrome, WebKit, Firefox)
//   --resolve  make Chrome reach a host at a given address (right after a deploy, when this computer's name cache is stale)
//
// Needs real browsers: run it outside the command sandbox. Always headless.
// Output: out/e2e-online/report.md, report.json and screenshots in out/e2e-online/shots/ (or under --out).
import { chromium, webkit, firefox } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { get as httpsGet } from 'node:https';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { checkDuel, checkGuide, damageOf, duelShots, watchDuel } from './armor-checks.mjs';
import { CONFIG } from '../../src/config.js';
import { ticks } from '../../src/core/sim.js';
import { SCENES } from '../../src/render/scenes.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const flag = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
const only = flag('only') ? new Set(flag('only').split(',')) : null;
const live = args.includes('--live');
const cross = args.includes('--cross');
const server = flag('server') || '127.0.0.1:8787';
const base = live ? `https://${CONFIG.net.host}` : `http://${server}`;
const outDir = path.resolve(ROOT, flag('out') || (live ? 'out/e2e-live' : 'out/e2e-online'));
const shotDir = path.join(outDir, 'shots');
mkdirSync(shotDir, { recursive: true });
const fileUrl = pathToFileURL(path.join(ROOT, 'capy-duel-demo.html')).href;

const tid = (id) => `[data-testid="${id}"]`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
class Failure extends Error {}
function expect(ok, message) {
  if (!ok) throw new Failure(message);
}
const REACH = Math.min(CONFIG.kits.knight.swing.reach, CONFIG.kits.barbarian.swing.reach);
const BODY = CONFIG.fighter.radius;
const GRASS = CONFIG.arena.grassRadius;
const HOLD = GRASS - BODY; // nobody walks or rolls past this distance from the centre (SPEC 2.12)
const FLOAT = GRASS + CONFIG.arena.waterWidth / 2; // where a fighter in the water comes to rest
// The kit numbers are read from the config, never written here: they are tuned.
const KIT = Object.fromEntries(Object.entries(CONFIG.kits).map(([cls, k]) => [cls, {
  W: ticks(k.swing.windup), A: ticks(k.swing.active), C: Math.max(ticks(k.swing.windup) + ticks(k.swing.active), ticks(k.swing.cooldown)),
  push: k.knockback.distance, pushTicks: ticks(k.knockback.time),
  roll: ticks(k.roll.time), rollCd: ticks(k.roll.cooldown), rollDist: k.roll.distance, combo: k.combo,
}]));
const valuesOf = attacker => {
  const { combo } = KIT[attacker];
  return [damageOf(attacker), ...(combo ? [damageOf(attacker, combo.damageFactor)] : [])];
};
const pushOf = (attacker, power = 1) => KIT[attacker].push * (power > 1 ? KIT[attacker].combo.knockbackFactor : 1);
const sameSet = (x, y) => x.length === y.length && [...x].sort((m, n) => m - n).join() === [...y].sort((m, n) => m - n).join();
const CENTRE = { x: 0, y: 0 };

// Words that would give an arena's look away, and every frame a page may send with the fields it may carry
// (SPEC 9.4). A frame of another kind, or with one field more, fails the arenas test.
const ARENA_WORDS = /garden|walls|bridge|meadow|scene|arena/i;
const FRAMES = new Set(['queue: cv v wait', 'join: classId cv name v', 'ready: ', 'leave: ', 'class: classId', 'in: f s', 'ping: c']);

// ---------------------------------------------------------------------------------------------------------------
class Player {
  constructor(page, label) {
    this.page = page;
    this.label = label;
    this.consoleErrors = [];
    this.pageErrors = [];
    this.sockets = [];
    this.sent = []; // what the page sent to the server, without the input frames and the pings
    this.received = []; // what the server sent to the page, without the snapshots and the pongs
    this.shapes = new Map(); // every kind of frame the page sent, inputs and pings included: "type: its fields" -> how many
    this.named = []; // frames the page sent that name an arena's look in any way
    this.toolStyles = 0;
    page.on('console', (m) => {
      if (m.type() === 'error') this.consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => this.pageErrors.push(e.message));
    page.on('websocket', (ws) => {
      this.sockets.push(ws.url());
      ws.on('framesent', ({ payload }) => {
        const text = String(payload);
        if (!/^\{"t":"(in|ping)"/.test(text)) this.sent.push(text);
        if (ARENA_WORDS.test(text)) this.named.push(text);
        let shape = 'not JSON';
        try {
          const msg = JSON.parse(text);
          shape = `${msg.t}: ${Object.keys(msg).filter((key) => key !== 't').sort().join(' ')}`;
          // An input frame is a list of rows of five numbers: a choice could hide in a sixth.
          if (msg.t === 'in' && !(Array.isArray(msg.f) && msg.f.every((row) => Array.isArray(row) && row.length === 5 && row.every((n) => typeof n === 'number')))) shape += ' (rows not five numbers)';
        } catch {}
        this.shapes.set(shape, (this.shapes.get(shape) ?? 0) + 1);
      });
      ws.on('framereceived', ({ payload }) => {
        const text = String(payload);
        if (!/^\{"t":"(snap|pong)"/.test(text)) this.received.push(text);
      });
    });
  }

  // `init` is a script the page runs before its own (a test that needs to fix what the page draws at random).
  static async open(browser, label, url = `${base}/`, { wait = 'title', init = null, context: extra = {} } = {}) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2, ...extra });
    if (init) await context.addInitScript(init);
    const page = await context.newPage();
    const player = new Player(page, label);
    player.context = context;
    await page.goto(url);
    await page.waitForFunction((want) => window.__capy && window.__capy.screen() === want, wait, { timeout: 20000 });
    return player;
  }
  async close() {
    await this.context.close();
  }

  loc(id) {
    return this.page.locator(tid(id));
  }
  async text(id) {
    return ((await this.loc(id).first().textContent()) || '').trim();
  }
  async attr(id, name) {
    return this.loc(id).first().getAttribute(name);
  }
  async click(id) {
    await this.loc(id).first().click();
  }
  async visible(id) {
    return this.page.evaluate((sel) => {
      const node = document.querySelector(sel);
      if (!node) return false;
      for (let n = node; n && n.nodeType === 1; n = n.parentElement) if (n.hasAttribute('hidden')) return false;
      const r = node.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(node).visibility !== 'hidden';
    }, tid(id));
  }
  async waitVisible(id, timeout = 10000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (await this.visible(id)) return;
      await sleep(50);
    }
    throw new Failure(`${this.label}: ${id} did not become visible within ${timeout} ms (screen ${await this.screen()}, phase ${await this.phase()})`);
  }
  screen() {
    return this.page.evaluate(() => window.__capy.screen());
  }
  scene() {
    return this.page.evaluate(() => window.__capy.scene());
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
  tags() {
    return this.page.evaluate(() => window.__capy.tags());
  }
  phase() {
    return this.page.evaluate(() => {
      const node = document.querySelector('[data-testid="screen-duel"]');
      return node ? node.getAttribute('data-phase') : null;
    });
  }
  async visibleScreens() {
    return this.page.evaluate(() => [...document.querySelectorAll('[data-testid^="screen-"]')].filter((n) => !n.hasAttribute('hidden')).map((n) => n.getAttribute('data-testid')));
  }
  async expectScreen(name, testid, timeout = 10000) {
    await this.page.waitForFunction((n) => window.__capy.screen() === n, name, { timeout }).catch(() => {});
    const now = await this.screen();
    expect(now === name, `${this.label}: expected screen "${name}", the hook says "${now}"`);
    await checkGuide(this.page);
    const visible = await this.visibleScreens();
    expect(visible.length === 1 && visible[0] === testid, `${this.label}: expected exactly ${testid} visible, got [${visible.join(', ')}]`);
  }
  async waitPhase(phase, timeout = 15000) {
    await this.page
      .waitForFunction((p) => document.querySelector('[data-testid="screen-duel"]')?.getAttribute('data-phase') === p, phase, { timeout })
      .catch(() => {});
    const now = await this.phase();
    expect(now === phase, `${this.label}: expected arena phase "${phase}", got "${now}" (net ${JSON.stringify(await this.net().catch(() => null))?.slice(0, 300)})`);
  }
  // Types with real key presses, one key at a time, into the name field.
  async typeName(name) {
    await this.click('input-name');
    await this.page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
    await this.page.keyboard.press('Backspace');
    await this.page.keyboard.type(name, { delay: 15 });
    const value = await this.loc('input-name').inputValue();
    expect(value === name, `${this.label}: the name field holds "${value}" after typing "${name}"`);
  }
  async pickAndStart({ mode, classId, name, label }) {
    if (mode) await this.click(`btn-mode-${mode}`);
    await this.expectScreen('classSelect', 'screen-class-select');
    if (name !== undefined) await this.typeName(name);
    await this.click(`card-${classId}`);
    if (label) {
      const got = await this.text('btn-start');
      expect(got === label, `${this.label}: the start button reads "${got}", expected "${label}"`);
    }
    await this.click('btn-start');
  }
  async releaseAll() {
    for (const key of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight']) await this.page.keyboard.up(key).catch(() => {});
    await this.page.mouse.up().catch(() => {});
    await this.page.mouse.up({ button: 'right' }).catch(() => {});
  }
  // The local fighter, the other one and the seat, as this page has them.
  async sides() {
    return this.page.evaluate(() => {
      const s = window.__capy.state();
      const you = window.__capy.net().you;
      return { you, me: s.fighters[you], foe: s.fighters[1 - you], tick: s.tick, result: s.result };
    });
  }
  async waitTicks(n) {
    const from = (await this.state()).tick;
    await this.page.waitForFunction(([t, k]) => window.__capy.state().tick >= t + k, [from, n], { timeout: 10000 + n * 40 });
  }
  async aimWorld(x, y) {
    const c = await this.page.evaluate(([wx, wy]) => window.__capy.toClient(wx, wy), [x, y]);
    await this.page.mouse.move(c.x, c.y);
  }
  // Walks the local fighter to a world point with W, A, S, D and lets go. Ends within `slack` wu on each axis.
  async walkTo(x, y, slack = 4) {
    const down = { KeyW: false, KeyA: false, KeyS: false, KeyD: false };
    const set = async (key, want) => {
      if (down[key] === want) return;
      down[key] = want;
      if (want) await this.page.keyboard.down(key);
      else await this.page.keyboard.up(key);
    };
    const deadline = Date.now() + 12000;
    for (;;) {
      const { me } = await this.sides();
      const dx = x - me.x;
      const dy = y - me.y;
      const there = Math.abs(dx) <= slack && Math.abs(dy) <= slack;
      await set('KeyD', !there && dx > slack);
      await set('KeyA', !there && dx < -slack);
      await set('KeyS', !there && dy > slack);
      await set('KeyW', !there && dy < -slack);
      if (there) break;
      if (Date.now() > deadline) throw new Failure(`${this.label}: could not walk to (${x}, ${y}); standing at (${me.x.toFixed(1)}, ${me.y.toFixed(1)})`);
      await sleep(10);
    }
    await this.waitTicks(8); // the server has the same position by now
    return (await this.sides()).me;
  }
  // One roll press: 'shift' or 'right' (the right mouse button). Returns the roll event once the roll is over.
  async rollOnce(how) {
    const before = (await this.sides()).me.roll.count;
    if (how === 'right') {
      await this.page.mouse.down({ button: 'right' });
      await sleep(30);
      await this.page.mouse.up({ button: 'right' });
    } else {
      await this.page.keyboard.down('ShiftLeft');
      await sleep(30);
      await this.page.keyboard.up('ShiftLeft');
    }
    await this.page.waitForFunction((n) => window.__capy.state().fighters[window.__capy.net().you].roll.count > n, before, { timeout: 3000 }).catch(() => {});
    const now = (await this.sides()).me.roll.count;
    expect(now === before + 1, `${this.label}: a roll press (${how}) started ${now - before} rolls`);
    await this.page.waitForFunction(() => !window.__capy.state().fighters[window.__capy.net().you].roll.active, null, { timeout: 5000 });
    await this.waitTicks(10);
    const { you } = await this.sides();
    return (await this.events()).filter((e) => e.type === 'roll' && e.id === you).pop();
  }
  // Records one fighter's position on this page, once per animation frame.
  async startTrack(id) {
    await this.page.evaluate((who) => {
      window.__track = { on: true, frames: [] };
      const loop = () => {
        if (!window.__track.on) return;
        const s = window.__capy.state();
        const f = s && s.fighters && s.fighters[who];
        if (f) window.__track.frames.push({ k: s.tick, x: f.x, y: f.y, pushed: Boolean(f.knockback), rolling: f.roll.active });
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }, id);
  }
  async stopTrack() {
    return this.page.evaluate(() => {
      window.__track.on = false;
      return window.__track.frames;
    });
  }
  async shot(name) {
    const file = path.join(shotDir, `${name}.png`);
    await this.page.screenshot({ path: file }).catch(() => {});
    // Playwright's WebKit puts a style element of its own into the page for every screenshot, and the page's
    // policy (SPEC 9.7) refuses it: one console error per screenshot that the game did not cause.
    if (this.page.context().browser()?.browserType().name() === 'webkit') this.toolStyles += 1;
    return file;
  }
  // Records, once per animation frame: the countdown text, the arena phase, the values of the floating numbers,
  // whether a splash is showing and the strongest stage shake.
  async startRecorder() {
    await this.page.evaluate(() => {
      const q = (id) => document.querySelector(`[data-testid="${id}"]`);
      const shown = (node) => {
        if (!node) return false;
        for (let n = node; n && n.nodeType === 1; n = n.parentElement) if (n.hasAttribute('hidden')) return false;
        return node.getBoundingClientRect().width > 0;
      };
      window.__rec = { on: true, countdown: [], numbers: [], powered: [], phases: [], clock: [], frames: 0, splashFrames: 0, shake: 0 };
      const push = (list, value) => {
        if (list[list.length - 1] !== value) list.push(value);
      };
      const loop = () => {
        const rec = window.__rec;
        if (!rec.on) return;
        rec.frames += 1;
        const cd = q('countdown');
        push(rec.countdown, shown(cd) ? cd.textContent.trim() : '');
        const duel = q('screen-duel');
        push(rec.phases, duel && !duel.hasAttribute('hidden') ? duel.getAttribute('data-phase') : '');
        const clock = q('fight-clock');
        if (shown(clock)) push(rec.clock, clock.textContent.trim());
        // `numbers` and `powered` hold each value shown once: the hook gives a floating number no identity.
        const fx = window.__capy.fx();
        for (const n of fx.numbers) {
          if (!rec.numbers.includes(n.value)) rec.numbers.push(n.value);
          if (n.power > 1 && !rec.powered.includes(n.value)) rec.powered.push(n.value);
        }
        if (fx.splashes.length) rec.splashFrames += 1;
        if (fx.shake > rec.shake) rec.shake = fx.shake;
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
  }
  async stopRecorder() {
    return this.page.evaluate(() => {
      window.__rec.on = false;
      return window.__rec;
    });
  }
}

// One player's hands for a fight: walk with W, A, S, D, aim with the mouse, click to swing, tap Shift to roll.
//   swings     how many swings this player starts at most (Infinity = keep fighting)
//   home       { x, y }: stand on this spot and come back to it when pushed away; without it the player walks up
//              to the opponent
//   post       { x, y }: walk to this spot once, then put the controls down for good (never swings)
//   chase      with a limited number of swings: still walk up to the opponent (see playFight)
//   rollEvery  ms between roll presses (0 = never)
async function hands(player, { swings = Infinity, stop, home = null, post = null, rollEvery = 0 }) { // `chase` is read by playFight
  const page = player.page;
  const down = { KeyW: false, KeyA: false, KeyS: false, KeyD: false };
  const set = async (key, want) => {
    if (down[key] === want) return;
    down[key] = want;
    if (want) await page.keyboard.down(key);
    else await page.keyboard.up(key);
  };
  const walk = async (dx, dy, on, slack = 6) => {
    await set('KeyD', on && dx > slack);
    await set('KeyA', on && dx < -slack);
    await set('KeyS', on && dy > slack);
    await set('KeyW', on && dy < -slack);
  };
  let started = 0;
  let rolled = 0;
  let lastCount = null;
  let arrived = false;
  let lastRoll = Date.now();
  const deadline = Date.now() + 150000;
  for (;;) {
    if (stop.done || Date.now() > deadline) break;
    const info = await page
      .evaluate(() => {
        const s = window.__capy.state();
        const n = window.__capy.net();
        if (!s || !n || n.you === null || n.you === undefined || !s.fighters) return null;
        const me = s.fighters[n.you];
        const foe = s.fighters[1 - n.you];
        const aim = window.__capy.toClient(foe.x, foe.y);
        const canRoll = !me.roll.active && me.rollCooldownLeft === 0 && !me.knockback && me.swing.phase !== 'windup' && me.swing.phase !== 'active';
        return { me: { x: me.x, y: me.y, phase: me.swing.phase, count: me.swing.count, alive: me.alive, canRoll }, foe: { x: foe.x, y: foe.y, alive: foe.alive }, cd: s.countdownLeft, result: s.result, aim };
      })
      .catch(() => null);
    if (!info) {
      await sleep(30);
      continue;
    }
    if (info.result || !info.me.alive || !info.foe.alive) break;
    if (lastCount !== null && info.me.count > lastCount) started += info.me.count - lastCount;
    lastCount = info.me.count;
    if (post) {
      const px = post.x - info.me.x;
      const py = post.y - info.me.y;
      if (Math.abs(px) <= 4 && Math.abs(py) <= 4) arrived = true;
      await walk(px, py, !arrived, 4);
      await sleep(10);
      continue;
    }
    const dx = info.foe.x - info.me.x;
    const dy = info.foe.y - info.me.y;
    const dist = Math.hypot(dx, dy);
    if (home) {
      const hx = home.x - info.me.x;
      const hy = home.y - info.me.y;
      await walk(hx, hy, Math.hypot(hx, hy) > 10);
    } else {
      await walk(dx, dy, dist > REACH - 14); // stop well inside reach of the opponent's centre
    }
    await page.mouse.move(info.aim.x, info.aim.y);
    if (rollEvery && info.cd === 0 && info.me.canRoll && Date.now() - lastRoll >= rollEvery) {
      await page.keyboard.down('ShiftLeft');
      await sleep(20);
      await page.keyboard.up('ShiftLeft');
      lastRoll = Date.now();
      rolled += 1;
    }
    if (info.cd === 0 && dist <= REACH + BODY - 10 && info.me.phase === 'ready' && started < swings) {
      await page.mouse.down();
      await sleep(20);
      await page.mouse.up();
      await sleep(40);
    } else {
      await sleep(16);
    }
  }
  for (const key of Object.keys(down)) await set(key, false);
  return { started, rolled };
}

// Plays one fight to its end. `plan`: { a, b }, each a number of swings or the options of `hands`.
// A player with a limited number of swings waits in the middle of the arena, where no push can reach the water:
// so the fight ends in a knockout. `until` (async, optional) ends the playing before the fight is over.
async function playFight(a, b, plan = {}, { until = null } = {}) {
  await watchDuel(a, b);
  const stop = { done: false };
  const ended = async (p) => (await p.phase()) === 'result';
  const options = (value) => {
    const o = typeof value === 'object' && value !== null ? { ...value } : { swings: value ?? Infinity };
    if (Number.isFinite(o.swings ?? Infinity) && !o.home && !o.post && !o.chase) o.home = CENTRE;
    return o;
  };
  const watcher = (async () => {
    const deadline = Date.now() + 160000;
    while (Date.now() < deadline) {
      if (until ? await until().catch(() => false) : (await ended(a).catch(() => false)) && (await ended(b).catch(() => false))) break;
      await sleep(100);
    }
    stop.done = true;
  })();
  const [ha, hb] = await Promise.all([hands(a, { ...options(plan.a), stop }), hands(b, { ...options(plan.b), stop }), watcher]);
  await a.releaseAll();
  await b.releaseAll();
  return { a: ha, b: hb };
}

async function hitsOf(player) {
  return (await player.events()).filter((e) => e.type === 'hit');
}

// The round trip and the prediction error of one page during the fight it has just played.
async function netFigures(p) {
  const net = await p.net();
  const state = await p.state();
  const fought = Math.max(1, Math.floor((state.tick - CONFIG.duel.countdown * CONFIG.tickRate) / 2));
  const errors = net.errors.slice(-Math.min(fought, net.errors.length));
  const sorted = [...errors].sort((x, y) => x - y);
  const at = (q) => (sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0);
  return { rtt: net.rtt, count: errors.length, median: at(0.5), p95: at(0.95), max: sorted[sorted.length - 1] ?? 0, within: errors.length ? errors.filter((e) => e <= 30).length / errors.length : 1 };
}

// Replays the streak rule (SPEC 2.13) over one page's event log. Every swing either hits (the count goes up by one,
// and the hit that completes the combo is the powered one, after which the count is 0) or closes without a hit (the
// count goes back to 0). A class without a combo never lands a powered hit. Returns the powered hits per seat.
function replayCombo(events, classes, label) {
  const powered = [0, 0];
  for (const [id, cls] of classes.entries()) {
    const kit = KIT[cls];
    const hits = events.filter((e) => e.type === 'hit' && e.attackerId === id);
    if (!kit.combo) {
      for (const h of hits) expect(h.power === 1 && h.streak === 0, `${label}: a ${cls} hit has power ${h.power} and streak ${h.streak}`);
      continue;
    }
    const used = new Set();
    let streak = 0;
    for (const s of events.filter((e) => e.type === 'swing' && e.id === id)) {
      const h = hits.find((x) => !used.has(x) && x.tick >= s.tick + kit.W && x.tick <= s.tick + kit.W + kit.A);
      if (!h) {
        streak = 0;
        continue;
      }
      used.add(h);
      streak += 1;
      const big = streak === kit.combo.hits;
      if (big) {
        streak = 0;
        powered[id] += 1;
      }
      expect(h.power === (big ? kit.combo.damageFactor : 1) && h.streak === streak, `${label}: the ${cls}'s hit at tick ${h.tick} has power ${h.power} and streak ${h.streak}; by the swings before it, it should have power ${big ? kit.combo.damageFactor : 1} and streak ${streak}`);
    }
    expect(used.size === hits.length, `${label}: ${hits.length - used.size} of the ${cls}'s hits belong to no swing in the event log`);
  }
  return powered;
}

// Checks one finished fight on both pages: the result panels agree, every hit shows the damage of SPEC 2.4 for its
// power, and the powered hits are the ones the combo rule gives.
// `classes` and `winner` are by page (0 = page a, 1 = page b); the seats are read from the pages.
// `reason` is the expected reason, or a list of acceptable ones.
async function checkFight(a, b, { classes: byPage, winner, reason = 'ko', note, label }) {
  const seatA = (await a.net()).you;
  const seatB = (await b.net()).you;
  expect(seatA !== seatB && [0, 1].includes(seatA) && [0, 1].includes(seatB), `${label}: the pages hold seats ${seatA} and ${seatB}`);
  const classes = seatA === 0 ? byPage : [byPage[1], byPage[0]];
  await a.waitPhase('result', 20000);
  await b.waitPhase('result', 20000);
  await a.waitVisible('result-panel');
  await b.waitVisible('result-panel');
  const titles = [await a.attr('result-title', 'data-value'), await b.attr('result-title', 'data-value')];
  const reasons = [await a.attr('result-reason', 'data-value'), await b.attr('result-reason', 'data-value')];
  const want = winner === 0 ? ['victory', 'defeat'] : winner === 1 ? ['defeat', 'victory'] : ['draw', 'draw'];
  if (winner !== undefined) expect(titles[0] === want[0] && titles[1] === want[1], `${label}: result titles are ${JSON.stringify(titles)}, expected ${JSON.stringify(want)}`);
  expect(reasons[0] === reasons[1] && [].concat(reason).includes(reasons[0]), `${label}: result reasons are ${JSON.stringify(reasons)}, expected ${JSON.stringify(reason)}`);
  await checkDuel(a, b, classes);
  const counts = [];
  let powered = [0, 0];
  for (const p of [a, b]) {
    const events = await p.events();
    const hits = events.filter((e) => e.type === 'hit');
    expect(hits.length > 0, `${label}: ${p.label} saw no hit event`);
    for (const h of hits) {
      const combo = KIT[classes[h.attackerId]].combo;
      expect(h.power === 1 || (combo && h.power === combo.damageFactor), `${label}: ${p.label} saw a hit of power ${h.power} by ${classes[h.attackerId]}`);
      const wantDamage = damageOf(classes[h.attackerId], h.power);
      expect(h.damage === wantDamage, `${label}: ${p.label} saw a hit of ${h.damage} (power ${h.power}) by ${classes[h.attackerId]} on ${classes[h.targetId]}, SPEC 2.4 says ${wantDamage}`);
    }
    powered = replayCombo(events, classes, `${label}, ${p.label}`);
    counts.push(hits.length);
  }
  expect(counts[0] === counts[1], `${label}: the two pages saw different numbers of hits (${counts.join(' and ')})`);
  const hits = await hitsOf(a);
  const seats = [seatA, seatB];
  const by = seats.map((seat) => hits.filter((h) => h.attackerId === seat).length);
  const big = seats.map((seat) => powered[seat]);
  const line = (i) => `${byPage[i]} landed ${by[i]} (${hits.filter((h) => h.attackerId === seats[i]).map((h) => h.damage).join(', ') || 'none'})`;
  if (note) note(`${label}: ${line(0)}; ${line(1)}; result ${titles.join(' / ')} (${reasons[0]})`);
  return { hits, by, big, reason: reasons[0], seats };
}

// What one page shows after a fight: the floating numbers must be exactly the hit values of its event log.
async function checkNumbers(p, rec, label, allowed) {
  const values = [...new Set((await hitsOf(p)).map((h) => h.damage))];
  expect(sameSet(rec.numbers, values), `${label}: ${p.label} showed the floating numbers ${JSON.stringify(rec.numbers)}, its hits were worth ${JSON.stringify(values)}`);
  expect(rec.numbers.every((v) => allowed.includes(v)), `${label}: ${p.label} showed ${JSON.stringify(rec.numbers)}; only ${JSON.stringify(allowed)} can happen in this pairing`);
  const strong = [...new Set((await hitsOf(p)).filter((h) => h.power > 1).map((h) => h.damage))];
  expect(sameSet(rec.powered, strong), `${label}: ${p.label} marked ${JSON.stringify(rec.powered)} as powered numbers, the powered hits were worth ${JSON.stringify(strong)}`);
  expect(strong.length ? rec.shake > 0 : rec.shake === 0, `${label}: ${p.label}: stage shake ${rec.shake} with ${strong.length ? 'a' : 'no'} powered hit`);
}

// Opens a friend arena on page A and brings page B in through the invite link. Returns the link.
async function meet(browserA, browserB, { nameA = 'Hazel', nameB = 'Biscuit', classA = 'knight', classB = 'barbarian', urlA, joinUrl, note, track = () => {} } = {}) {
  const a = await Player.open(browserA, 'A', urlA);
  track(a);
  await checkGuide(a.page);
  await a.pickAndStart({ mode: 'friend', classId: classA, name: nameA, label: 'Open arena' });
  await a.expectScreen('duel', 'screen-duel');
  await a.waitPhase('waiting');
  await a.waitVisible('invite-panel');
  const link = await a.text('invite-link');
  expect(/\/r\/[A-Z0-9]{5}$/.test(link), `the invite link is "${link}"`);
  const code = link.slice(-CONFIG.net.codeLength);
  const b = await Player.open(browserB, 'B', joinUrl ? joinUrl(code) : live ? link : `${base}/r/${code}`, { wait: 'classSelect' });
  track(b);
  await b.expectScreen('classSelect', 'screen-class-select');
  await b.page.waitForFunction(() => document.querySelector('[data-testid="invite-banner"]')?.getAttribute('data-status') === 'open', null, { timeout: 10000 }).catch(() => {});
  const status = await b.attr('invite-banner', 'data-status');
  expect(status === 'open', `B: the invite banner status is "${status}", expected "open"`);
  const banner = await b.text('invite-banner');
  expect(banner.includes(nameA), `B: the invite banner reads "${banner}", it should name "${nameA}"`);
  if (note) note(`link ${link}; banner "${banner}"`);
  return { a, b, link, code, nameA, nameB, classA, classB };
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

async function test(id, title, fn) {
  if (only && !only.has(id)) return;
  const started = Date.now();
  const stoodBefore = stood;
  const entry = { id, title, status: 'pass', notes: [], error: null };
  const note = (text) => entry.notes.push(text);
  const players = [];
  const track = (...list) => {
    players.push(...list);
    return list;
  };
  try {
    await fn({ note, track });
  } catch (err) {
    entry.status = 'FAIL';
    entry.error = err instanceof Failure ? err.message : err && err.stack ? err.stack.split('\n').slice(0, 4).join(' | ') : String(err);
    if (stood > stoodBefore) entry.error += ` [this machine stood still for ${Math.round((stood - stoodBefore) / 1000)} s during the test, most likely asleep: run it again]`;
    for (const p of players) {
      await p.releaseAll().catch(() => {});
      await p.shot(`FAIL-${id}-${p.label}`);
    }
  }
  for (const p of players) {
    let toolStyles = p.toolStyles;
    const errors = p.consoleErrors.filter((t) => {
      if (/WebSocket connection to .* failed|ERR_INTERNET_DISCONNECTED/i.test(t)) return false;
      if (toolStyles > 0 && /^Refused to apply a stylesheet/.test(t)) {
        toolStyles -= 1; // see shot()
        return false;
      }
      return true;
    });
    if (errors.length) {
      note(`${p.label} console errors: ${errors.slice(0, 3).join(' | ')}`);
      if (entry.status === 'pass') {
        entry.status = 'FAIL';
        entry.error = `${p.label}: console errors`;
      }
    }
    if (p.pageErrors.length) {
      note(`${p.label} page errors: ${p.pageErrors.slice(0, 3).join(' | ')}`);
      if (entry.status === 'pass') {
        entry.status = 'FAIL';
        entry.error = `${p.label}: page errors`;
      }
    }
    await p.close().catch(() => {});
  }
  entry.ms = Date.now() - started;
  results.push(entry);
  console.log(`${entry.status === 'pass' ? 'PASS' : 'FAIL'}  ${id}  ${title}  (${(entry.ms / 1000).toFixed(1)} s)${entry.error ? `\n      ${entry.error}` : ''}${entry.notes.length ? `\n      ${entry.notes.join('\n      ')}` : ''}`);
}

const pin = flag('resolve');
// One request with exactly the Accept-Encoding given (or none), and the bytes as they arrived.
function rawGet(url, accept) {
  const headers = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' };
  if (accept) headers['Accept-Encoding'] = accept;
  return new Promise((resolve, reject) => {
    httpsGet(url, { headers }, (res) => {
      const parts = [];
      res.on('data', (part) => parts.push(part));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }));
    }).on('error', reject);
  });
}
const chrome = await chromium.launch({ channel: 'chrome', headless: true, args: pin ? [`--host-resolver-rules=MAP ${pin.replace('=', ' ')}`] : [] });

// ---------------------------------------------------------------------------------------------------------------
await test(live ? 'N18' : 'N12', `Play a Friend by invite link on ${base}: names, countdown, knockout, rematch with a new class, forfeit`, async ({ note, track }) => {
  if (live) {
    // Asked through Chrome, so that --resolve applies to these checks too.
    const context = await chrome.newContext();
    const probe = await context.newPage();
    const get = async (url) => {
      const res = await probe.goto(url);
      return { status: res.status(), text: await res.text(), headers: res.headers(), url: probe.url() };
    };
    for (const url of [`${base}/api/health`, `https://www.${CONFIG.net.host}/api/health`]) {
      const res = await get(url);
      let body = {};
      try { body = JSON.parse(res.text); } catch { /* reported below */ }
      expect(res.status === 200 && body.ok === true && body.cv === CONFIG.version, `${url} answered ${res.status} ${res.text.slice(0, 80)}`);
    }
    // One address: www and plain http end on https://capyduel.com/ (SPEC 9.7).
    for (const from of [`https://www.${CONFIG.net.host}/`, `http://${CONFIG.net.host}/`, `http://www.${CONFIG.net.host}/about`]) {
      const res = await get(from);
      const want = `${base}${new URL(from).pathname}`;
      expect(res.status === 200 && res.url === want, `${from} ended on ${res.url} (${res.status}), ${want} wanted`);
    }
    const home = await get(`${base}/`);
    expect(home.status === 200 && home.text.includes('data-testid="game-canvas"'), `${base}/ did not serve the game page (${home.status})`);
    const invite = await get(`${base}/r/ABCDE`);
    expect(invite.status === 200 && invite.text.includes('data-testid="game-canvas"'), `${base}/r/ABCDE did not serve the game page (${invite.status})`);
    expect((invite.headers['x-robots-tag'] || '').includes('noindex'), `${base}/r/ABCDE is not marked noindex ("${invite.headers['x-robots-tag']}")`);
    expect(!home.headers['x-robots-tag'], `${base}/ carries X-Robots-Tag "${home.headers['x-robots-tag']}"`);
    // The headers every page answer carries, and the policy of the game page: scripts and styles by hash only.
    const wanted = {
      'strict-transport-security': /max-age=31536000/, 'x-content-type-options': /^nosniff$/, 'x-frame-options': /^DENY$/,
      'referrer-policy': /^strict-origin-when-cross-origin$/, 'cross-origin-opener-policy': /^same-origin$/, 'permissions-policy': /camera=\(\)/,
      'content-security-policy': /default-src 'none'.*script-src 'sha256-[^;]*; style-src 'sha256-/, 'cache-control': /^no-cache, no-transform$/,
    };
    for (const [key, pattern] of Object.entries(wanted)) {
      expect(pattern.test(home.headers[key] || ''), `${base}/ answers ${key}: "${home.headers[key]}"`);
    }
    expect(!/unsafe-inline|unsafe-eval/.test(home.headers['content-security-policy']), 'the policy of the game page allows unsafe-inline or unsafe-eval');
    // The page a browser gets is the page that was built: nothing between the server and the browser added a script.
    const added = home.text.match(/<script[^>]+src=[^>]*>/i);
    expect(!added, `the page a browser gets from ${base}/ carries a script the build does not have: ${added && added[0].slice(0, 120)}`);
    // The pages and files for search engines and answer engines.
    const about = await get(`${base}/about`);
    expect(about.status === 200 && about.text.includes('How to play Capy Duel') && about.text.includes('application/ld+json'), `${base}/about did not serve the guide (${about.status})`);
    for (const [file, needle] of [['robots.txt', 'Sitemap: https://capyduel.com/sitemap.xml'], ['sitemap.xml', '<loc>https://capyduel.com/about</loc>'], ['llms.txt', '# Capy Duel']]) {
      const res = await get(`${base}/${file}`);
      expect(res.status === 200 && res.text.includes(needle), `${base}/${file} answered ${res.status} without "${needle}"`);
    }
    for (const file of ['favicon.svg', 'favicon.ico', 'favicon-96x96.png', 'apple-touch-icon.png', 'og.jpg', 'site.webmanifest']) {
      const res = await context.request.get(`${base}/${file}`);
      expect(res.status() === 200, `${base}/${file} answered ${res.status()}`);
    }
    const missing = await context.request.get(`${base}/no-such-page`);
    expect(missing.status() === 404 && (missing.headers()['x-robots-tag'] || '').includes('noindex'), `${base}/no-such-page answered ${missing.status()}`);
    expect((await context.request.get(`${base}/site.json`)).status() === 404, 'the build file site.json is served');
    // The page travels compressed, in the form each client asks for, and every form is the same page (SPEC 9.7).
    expect(home.headers['content-encoding'] === 'br' && /accept-encoding/i.test(home.headers.vary || ''), `${base}/ reaches a browser with Content-Encoding "${home.headers['content-encoding']}" and Vary "${home.headers.vary}"`);
    if (!pin) {
      const sizes = [];
      for (const [accept, encoding] of [['br', 'br'], ['gzip', 'gzip'], ['gzip, deflate, br', 'br'], [null, undefined]]) {
        const raw = await rawGet(`${base}/`, accept);
        const text = (encoding === 'br' ? brotliDecompressSync(raw.body) : encoding === 'gzip' ? gunzipSync(raw.body) : raw.body).toString();
        expect(raw.status === 200 && raw.headers['content-encoding'] === encoding, `${base}/ asked with Accept-Encoding "${accept}" answered ${raw.status} with Content-Encoding "${raw.headers['content-encoding']}"`);
        expect(text === home.text, `${base}/ as ${encoding || 'plain'} does not decode to the page a browser gets`);
        sizes.push(`${encoding || 'plain'} ${raw.body.length}`);
        if (encoding === 'br') expect(raw.body.length < 150000, `${base}/ as Brotli is ${raw.body.length} bytes`);
      }
      expect((await context.request.get(`${base}/index.html.br`)).status() === 404, 'the build file index.html.br is served');
      note(`the game page on the wire, in bytes: ${[...new Set(sizes)].join(', ')}`);
    }
    await context.close();
    note('health answers on both hosts; www and http end on https://capyduel.com; the page carries its security headers; /r/CODE is noindex; the guide, robots.txt, sitemap.xml, llms.txt and the icons are served');
  }
  if (!live) {
    const health = await (await fetch(`${base}/api/health`)).json();
    expect(health.ok && health.cv === CONFIG.version && health.cv === 6, JSON.stringify(health));
  }
  const m = await meet(chrome, chrome, { note, track });
  const { a, b } = m;
  await a.shot('01-host-waiting');
  await b.shot('02-guest-invited');
  // Copy link puts the invite link on the clipboard and says so.
  await a.context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await a.click('btn-copy-link');
  await a.page.waitForFunction(() => document.querySelector('[data-testid="btn-copy-link"]')?.textContent.trim() === 'Copied!', null, { timeout: 3000 }).catch(() => {});
  const copied = await a.page.evaluate(() => navigator.clipboard.readText()).catch((e) => `unreadable: ${e.message}`);
  expect(copied === m.link && (await a.text('btn-copy-link')) === 'Copied!', `Copy link: the clipboard holds "${copied}", the button reads "${await a.text('btn-copy-link')}"`);
  await a.startRecorder();
  await b.startRecorder();
  await b.pickAndStart({ classId: 'barbarian', name: m.nameB, label: 'Enter arena' });
  await b.expectScreen('duel', 'screen-duel');

  // Both pages show both names: top bars and name tags.
  for (const [p, mine, theirs] of [[a, m.nameA, m.nameB], [b, m.nameB, m.nameA]]) {
    await p.page.waitForFunction(() => (window.__capy.tags() || []).length === 2, null, { timeout: 10000 }).catch(() => {});
    const tags = await p.tags();
    const texts = tags.map((t) => t.text).sort();
    expect(tags.length === 2 && texts.join('|') === [m.nameA, m.nameB].sort().join('|'), `${p.label}: name tags are ${JSON.stringify(tags)}`);
    const local = tags.filter((t) => t.local);
    expect(local.length === 1 && local[0].text === mine, `${p.label}: the local tag should be "${mine}", tags ${JSON.stringify(tags)}`);
    expect((await p.text('hud-you-name')) === mine && (await p.text('hud-foe-name')) === theirs, `${p.label}: top bars read "${await p.text('hud-you-name')}" and "${await p.text('hud-foe-name')}"`);
  }

  // Countdown, then the fight. A fights on; B swings three times and then only walks.
  await a.waitPhase('countdown', 10000);
  await a.shot('03-countdown-host');
  await a.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
  await a.shot('04-fight-start');
  const mid = (async () => {
    await sleep(3500);
    await a.shot('05-fight-host');
    await b.shot('06-fight-guest');
  })();
  await playFight(a, b, { a: Infinity, b: 3 });
  await mid;
  const classes1 = ['knight', 'barbarian'];
  const fight1 = await checkFight(a, b, { classes: classes1, winner: 0, note, label: 'fight 1' });
  expect(fight1.by[1] >= 1, 'fight 1: the guest never landed a hit, so Barbarian → Knight was not seen');
  if (live) {
    for (const p of [a, b]) {
      const f = await netFigures(p);
      note(`${p.label} on the real network: round trip ${Math.round(f.rtt)} ms, prediction error median ${f.median.toFixed(1)} wu, 95th percentile ${f.p95.toFixed(1)} wu, max ${f.max.toFixed(1)} wu over ${f.count} snapshots`);
      expect(f.within >= 0.95, `${p.label}: only ${(f.within * 100).toFixed(1)}% of the snapshots had a prediction error of 30 wu or less`);
    }
  }
  await a.shot('07-result-host');
  await b.shot('08-result-guest');
  for (const p of [a, b]) {
    const rec = await p.stopRecorder();
    const seq = rec.countdown.filter((t) => t !== '').join(' ');
    expect(seq === '3 2 1 Fight!', `${p.label}: the countdown showed "${seq}"`);
    await checkNumbers(p, rec, 'fight 1', [...valuesOf('knight'), ...valuesOf('barbarian')]);
    expect(rec.clock.length > 2 && rec.clock.every((t) => /^\d:\d\d$/.test(t)), `${p.label}: the fight clock showed ${JSON.stringify(rec.clock.slice(0, 5))}`);
    const state = await p.state();
    expect(state.fighters[1].health === 0 && state.fighters[0].health > 0, `${p.label}: final health ${state.fighters.map((f) => f.health).join(' / ')}`);
  }
  expect((await a.text('hud-you-wins')) === '1' && (await a.text('hud-foe-wins')) === '0', `A: wins read ${await a.text('hud-you-wins')} : ${await a.text('hud-foe-wins')}`);
  expect((await b.text('hud-you-wins')) === '0' && (await b.text('hud-foe-wins')) === '1', `B: wins read ${await b.text('hud-you-wins')} : ${await b.text('hud-foe-wins')}`);

  // Rematch: the guest picks the Knight on the result panel. No fight starts until both have pressed Rematch.
  await b.click('next-class-knight');
  await b.page.waitForFunction(() => document.querySelector('[data-testid="next-class-knight"]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 2000 }).catch(() => {});
  expect((await b.attr('next-class-knight', 'aria-pressed')) === 'true', 'B: next-class-knight is not pressed after a click');
  await b.click('btn-rematch');
  await sleep(700);
  expect((await a.phase()) === 'result' && (await b.phase()) === 'result', `a fight started after only one player pressed Rematch (${await a.phase()}, ${await b.phase()})`);
  const waiting = await a.text('rematch-status');
  expect(waiting.includes(m.nameB), `A: the rematch status reads "${waiting}", it should name ${m.nameB}`);
  await a.startRecorder();
  await b.startRecorder();
  await a.click('btn-rematch');
  await a.waitPhase('countdown', 10000);
  await b.waitPhase('countdown', 10000);
  const net2 = await a.net();
  expect(net2.round === 2 && net2.seats[1].classId === 'knight', `round ${net2.round}, the guest's class is ${net2.seats[1]?.classId}`);
  await a.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
  await duelShots(a, b, shotDir, true);
  await playFight(a, b, { a: 4, b: Infinity });
  await checkFight(a, b, { classes: ['knight', 'knight'], winner: 1, note, label: 'fight 2 (mirror)' });
  for (const p of [a, b]) {
    const rec = await p.stopRecorder();
    await checkNumbers(p, rec, 'fight 2 (mirror)', valuesOf('knight'));
    expect(rec.numbers.length === 1 && rec.numbers[0] === damageOf('knight'), `${p.label}: floating numbers in the mirror fight were ${JSON.stringify(rec.numbers)}, every one must be ${damageOf('knight')}`);
  }
  expect((await a.text('hud-you-wins')) === '1' && (await a.text('hud-foe-wins')) === '1', `A: wins read ${await a.text('hud-you-wins')} : ${await a.text('hud-foe-wins')} after two fights`);

  // Third fight: the guest closes the page during the fight. The host wins by forfeit and gets the invite panel back.
  await a.click('btn-rematch');
  await b.click('btn-rematch');
  await a.waitPhase('countdown', 10000);
  await a.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
  await sleep(600);
  await b.close();
  await a.waitPhase('result', 15000);
  await a.waitVisible('result-panel');
  expect((await a.attr('result-title', 'data-value')) === 'victory' && (await a.attr('result-reason', 'data-value')) === 'forfeit', `A after the guest left: ${await a.attr('result-title', 'data-value')} / ${await a.attr('result-reason', 'data-value')}`);
  await a.waitVisible('invite-panel');
  expect((await a.text('invite-link')) === m.link, `A: the invite link changed to "${await a.text('invite-link')}"`);
  await a.shot('09-forfeit-host');
  note('fight 3: the guest closed the page during the fight; the host got Victory by forfeit and the invite panel with the same link');

  // The link still works: a new guest joins the same arena.
  const c = await Player.open(chrome, 'C', live ? m.link : `${base}/r/${m.code}`, { wait: 'classSelect' });
  track(c);
  await c.page.waitForFunction(() => document.querySelector('[data-testid="invite-banner"]')?.getAttribute('data-status') === 'open', null, { timeout: 10000 }).catch(() => {});
  await c.pickAndStart({ classId: 'barbarian', name: 'Capy Three', label: 'Enter arena' });
  await c.expectScreen('duel', 'screen-duel');
  await a.waitPhase('countdown', 15000);
  await c.waitPhase('countdown', 15000);
  note('a new guest joined through the same link and a new countdown started');
});

const quickMatch = async ({ note, track }) => {
  const [solo] = track(await Player.open(chrome, 'S'));
  await solo.pickAndStart({ mode: 'quick', classId: 'knight', name: 'Solo', label: 'Find match' });
  await solo.expectScreen('queue', 'screen-queue');
  await solo.shot('10-queue');
  const status = await solo.text('queue-status');
  const hint = await solo.text('queue-hint');
  expect(status === 'Looking for another player…', `the queue screen reads "${status}"`);
  expect(await solo.visible('queue-hint') && hint === `If nobody joins in ${WAIT.max} seconds, the computer steps in.`, `the queue screen does not say when the computer steps in ("${hint}")`);
  await solo.click('btn-cancel-queue');
  await sleep(300);
  const after = await solo.screen();
  expect(after === 'classSelect' || after === 'title', `after Cancel the screen is "${after}"`);
  note(`the queue screen read "${status}"; Cancel went to ${after}`);
  await solo.close();

  const [a] = track(await Player.open(chrome, 'A'));
  const [b] = track(await Player.open(chrome, 'B'));
  await a.pickAndStart({ mode: 'quick', classId: 'barbarian', name: 'Quick One', label: 'Find match' });
  await a.expectScreen('queue', 'screen-queue');
  await sleep(500);
  await b.pickAndStart({ mode: 'quick', classId: 'knight', name: 'Quick Two', label: 'Find match' });
  await a.expectScreen('duel', 'screen-duel', 15000);
  await b.expectScreen('duel', 'screen-duel', 15000);
  // Both pages must have drawn the countdown: the one that sat first shows its opponent a frame after the other one's start.
  await Promise.all([a, b].map((p) => p.waitPhase('countdown', 15000)));
  const [na, nb] = [await a.net(), await b.net()];
  // Either player may get the left seat: both connect to the new arena at the same moment.
  expect(na.code === nb.code && na.kind === 'quick' && na.you !== nb.you && [0, 1].includes(na.you) && [0, 1].includes(nb.you), `arena ${na.code}/${nb.code}, kind ${na.kind}, seats ${na.you}/${nb.you}`);
  // Two live players who meet inside the wait play each other: no computer on either page (SPEC 8.4).
  expect(na.computer === false && nb.computer === false, `a live match is marked as a computer fight (${na.computer}/${nb.computer})`);
  expect((await a.text('hud-foe-name')) === 'Quick Two' && (await b.text('hud-foe-name')) === 'Quick One', `the opponents read "${await a.text('hud-foe-name')}" and "${await b.text('hud-foe-name')}"`);
  expect(await a.visible('ping'), 'a live match shows no ping');
  expect(!(await a.visible('invite-panel')), 'a Quick Match arena shows the invite panel');
  await a.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
  await playFight(a, b, { a: Infinity, b: 2 });
  await checkFight(a, b, { classes: ['barbarian', 'knight'], winner: 0, note, label: 'quick match' });
  expect(await a.visible('btn-find-new'), 'A: no "Find new opponent" button on the result panel of a Quick Match');
  await a.shot('11-quick-result');
  await b.click('btn-back-to-menu');
  await b.expectScreen('title', 'screen-title');
  await a.click('btn-find-new');
  await a.expectScreen('queue', 'screen-queue');
  note('after the fight: one went back to the menu, the other pressed Find new opponent and is queued again');
};

// ---- the computer of Quick Match (SPEC 8.4) and the arenas (SPEC 7.9)
const WAIT = CONFIG.computer.wait;
const GRACE = CONFIG.computer.grace;
const WAIT_TEXT = WAIT.min === WAIT.max ? `${WAIT.min} s` : `${WAIT.min} to ${WAIT.max} s`;
const fought = () => window.__capy.state() && window.__capy.state().countdownLeft === 0;

// Walks at the other fighter, aims at it and swings when it is near, until the fight has a result.
async function brawl(p, seconds = CONFIG.duel.timeLimit + 10) {
  const deadline = Date.now() + seconds * 1000;
  let down = null;
  while (Date.now() < deadline) {
    const { me, foe, result } = await p.sides();
    if (result) break;
    await p.aimWorld(foe.x, foe.y);
    const dx = foe.x - me.x;
    const dy = foe.y - me.y;
    const far = Math.hypot(dx, dy) > REACH + BODY - 15;
    const want = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'KeyD' : 'KeyA') : dy > 0 ? 'KeyS' : 'KeyW';
    if (down && (down !== want || !far)) {
      await p.page.keyboard.up(down);
      down = null;
    }
    if (far && !down) {
      await p.page.keyboard.down(want);
      down = want;
    }
    if (Math.hypot(dx, dy) < REACH + BODY + 15) {
      await p.page.mouse.down();
      await sleep(40);
      await p.page.mouse.up();
    }
    await sleep(60);
  }
  await p.releaseAll();
}

const computerFight = async ({ note, track }) => {
  const [p] = track(await Player.open(chrome, 'S'));
  await p.pickAndStart({ mode: 'quick', classId: 'knight', name: 'Solo', label: 'Find match' });
  const queued = Date.now();
  await p.expectScreen('queue', 'screen-queue');
  const asked = (await p.net()).wait;
  expect(asked >= WAIT.min && asked <= WAIT.max, `the page waits ${asked} s for a live player; the wait is ${WAIT_TEXT}`);
  await p.page.evaluate(() => window.__capy.perfReset());
  await p.page.waitForFunction(() => window.__capy.screen() === 'duel', null, { timeout: (WAIT.max + GRACE + 8) * 1000 }).catch(() => {});
  const waited = (Date.now() - queued) / 1000;
  await p.expectScreen('duel', 'screen-duel');
  // It was the queue that ended the search: it took this player's wait, and answered "nobody came" when it was over.
  const asks = p.sent.map((text) => JSON.parse(text));
  expect(asks.length === 1 && asks[0].t === 'queue' && asks[0].wait > asked - 3 && asks[0].wait <= asked, `the page sent ${JSON.stringify(asks)}; its wait is ${asked} s`);
  const answers = p.received.map((text) => JSON.parse(text));
  expect(answers.length === 2 && answers[0].t === 'queued' && answers[1].t === 'error' && answers[1].code === 'noMatch', `the queue answered ${JSON.stringify(answers)}`);
  expect(waited < asked + GRACE, `the fight began ${waited.toFixed(2)} s into a wait of ${asked.toFixed(2)} s: that is the silent cutoff, not the queue's answer`);
  // The tick that starts the fight changes the screen: no frame is drawn outside the two ticks it lies between.
  await p.page.waitForFunction(() => window.__capy.perf().frames >= 30, null, { timeout: 5000 });
  const blend = await p.page.evaluate(() => window.__capy.perf());
  expect(blend.blendMin >= 0 && blend.blendMax < 1, `a frame was drawn at ${blend.blendMin} .. ${blend.blendMax} between ticks (must stay in 0 .. 1)`);
  expect(waited >= asked - 0.6 && waited <= asked + GRACE + 1.5, `the fight began ${waited.toFixed(1)} s after the search started; this player's wait was ${asked.toFixed(1)} s`);
  expect(waited >= 5 - 0.6 && waited <= 5 + 1.5, `the search lasted ${waited.toFixed(1)} s; it must last 5 s`);
  const net = await p.net();
  expect(net.computer === true && net.status === 'computer' && net.level === CONFIG.computer.level.start && net.round === 1, `net ${JSON.stringify(net).slice(0, 240)}`);
  const [me, foe] = net.seats;
  expect(me.name === 'Solo' && me.classId === 'knight' && foe.name === CONFIG.computer.name && Object.hasOwn(CONFIG.classes, foe.classId), `seats ${JSON.stringify(net.seats.map((s) => [s.name, s.classId]))}`);
  expect((await p.text('hud-foe-name')) === CONFIG.computer.name, `the opponent's bar reads "${await p.text('hud-foe-name')}"`);
  expect(!(await p.visible('ping')), 'a fight against the computer shows a ping');
  expect(!(await p.visible('invite-panel')), 'a fight against the computer shows the invite panel');
  const tags = await p.tags();
  expect(tags.some((t) => t.text === CONFIG.computer.name && !t.local) && tags.some((t) => t.text === 'Solo' && t.local), `name tags ${JSON.stringify(tags)}`);
  const arenas = p.sockets.filter((url) => url.includes('/api/room'));
  expect(arenas.length === 0, `a fight against the computer opened an arena on the server (${arenas.join(', ')})`);
  await p.shot('13-computer-countdown');

  // The player stands still: the computer comes over and swings, by the rules of the game.
  await p.page.waitForFunction(fought, null, { timeout: 10000 });
  const from = (await p.state()).fighters[1];
  await p.page.waitForFunction(() => window.__capy.state().result || window.__capy.state().fighters[1].swing.count >= 1, null, { timeout: 20000 });
  const now = (await p.state()).fighters[1];
  const walked = Math.hypot(now.x - from.x, now.y - from.y);
  expect(walked > 30, `the computer walked ${walked.toFixed(0)} wu before its first swing at a player who stands still`);
  await p.shot('14-computer-fight');
  await brawl(p);
  await p.waitPhase('result', 20000);
  const state = await p.state();
  const { winnerId, reason } = state.result;
  const outcome = await p.attr('result-title', 'data-value');
  expect(outcome === (winnerId === 0 ? 'victory' : winnerId === 1 ? 'defeat' : 'draw'), `the panel says "${outcome}" for winner ${winnerId}`);
  for (const id of ['btn-rematch', 'btn-find-new', 'btn-back-to-menu']) expect(await p.visible(id), `the result panel of a computer fight has no ${id}`);
  const { level } = CONFIG.computer;
  const expected = Math.min(level.max, Math.max(level.min, level.start + (winnerId === 0 ? 1 : winnerId === 1 ? -1 : 0)));
  expect((await p.net()).level === expected, `after a ${outcome} the level is ${(await p.net()).level}, expected ${expected}`);
  const swings = state.fighters[1].swing.count;
  const rolls = state.fighters[1].roll.count;
  expect(swings >= 1, 'the computer never swung');
  await p.shot('15-computer-result');

  // Rematch starts the next fight at once, against the same computer.
  await p.click('btn-rematch');
  await p.waitPhase('countdown', 5000);
  const again = await p.net();
  expect(again.round === 2 && again.seats[1].classId === foe.classId && again.computer === true, `after Rematch: round ${again.round}, opponent ${again.seats[1].classId}`);
  await p.page.waitForFunction(fought, null, { timeout: 10000 });
  await p.click('btn-leave');
  // The button's text follows on the next frame.
  await p.page.waitForFunction(() => document.querySelector('[data-testid="btn-leave"]').textContent.trim() !== 'Leave', null, { timeout: 2000 }).catch(() => {});
  expect((await p.text('btn-leave')) === 'Leave and forfeit?' && (await p.screen()) === 'duel', `Leave during a computer fight: the button reads "${await p.text('btn-leave')}" on screen ${await p.screen()}`);
  await p.click('btn-leave');
  await p.expectScreen('title', 'screen-title');
  expect((await p.state()) === null && (await p.net()) === null, 'the computer fight is still there after leaving');
  note(`searched ${waited.toFixed(1)} s (wait ${asked.toFixed(1)} s); the computer was a ${foe.classId}: ${outcome} by ${reason}, ${swings} swings and ${rolls} rolls by the computer, ${walked.toFixed(0)} wu walked before its first swing; level ${level.start} -> ${expected}`);
};

// The built file with a server that cannot be reached: the search still ends in a fight.
const computerOffline = async ({ note, track }) => {
  const [p] = track(await Player.open(chrome, 'F', `${fileUrl}?server=127.0.0.1:59999`));
  await p.pickAndStart({ mode: 'quick', classId: 'barbarian', name: 'Offline', label: 'Find match' });
  const queued = Date.now();
  await p.expectScreen('queue', 'screen-queue');
  const asked = (await p.net()).wait;
  await sleep(1500);
  expect((await p.screen()) === 'queue' && !(await p.visible('online-error')), `1.5 s into a search without a server the screen is "${await p.screen()}"${(await p.visible('online-error')) ? ' with an error panel' : ''}`);
  await p.page.waitForFunction(() => window.__capy.screen() === 'duel', null, { timeout: (WAIT.max + GRACE + 8) * 1000 }).catch(() => {});
  const waited = (Date.now() - queued) / 1000;
  await p.expectScreen('duel', 'screen-duel');
  expect(waited >= asked - 0.6 && waited <= asked + 1.5, `without a server the fight began after ${waited.toFixed(1)} s; this player's wait was ${asked.toFixed(1)} s`);
  const net = await p.net();
  expect(net.computer === true && net.seats[0].name === 'Offline' && net.seats[1].name === CONFIG.computer.name, `net ${JSON.stringify(net).slice(0, 200)}`);
  await p.page.waitForFunction(fought, null, { timeout: 10000 });
  await brawl(p);
  await p.waitPhase('result', 20000);
  expect(['victory', 'defeat', 'draw'].includes(await p.attr('result-title', 'data-value')), `result "${await p.attr('result-title', 'data-value')}"`);
  await p.click('btn-back-to-menu');
  await p.expectScreen('title', 'screen-title');
  note(`no server: searched ${waited.toFixed(1)} s (wait ${asked.toFixed(1)} s), then a whole fight against the computer, and back to the menu`);
};

// A live player who arrives late in another player's wait is still that player's opponent.
const lateArrival = async ({ note, track }) => {
  // The first player's search draws the longest wait there is; the second player comes a second before its end.
  const late = WAIT.max - 1;
  const [a] = track(await Player.open(chrome, 'A', `${base}/`, { init: () => { Math.random = () => 0.999999; } }));
  const [b] = track(await Player.open(chrome, 'B'));
  await a.pickAndStart({ mode: 'quick', classId: 'knight', name: 'Early', label: 'Find match' });
  const queued = Date.now();
  await a.expectScreen('queue', 'screen-queue');
  const asked = (await a.net()).wait;
  expect(asked > WAIT.max - 0.01 && asked <= WAIT.max, `the first player waits ${asked} s, expected ${WAIT.max} s`);
  await b.click('btn-mode-quick');
  await b.expectScreen('classSelect', 'screen-class-select');
  await b.typeName('Late');
  await b.click('card-barbarian');
  const pause = late * 1000 - (Date.now() - queued);
  expect(pause > 0, `the second player was not ready within ${late} s of the first one's search (${-pause} ms late)`);
  await sleep(pause);
  expect((await a.screen()) === 'queue', `${late} s into a wait of ${WAIT.max} s the first player is on "${await a.screen()}"`);
  await b.click('btn-start');
  const started = Date.now();
  await a.expectScreen('duel', 'screen-duel', 8000);
  await b.expectScreen('duel', 'screen-duel', 8000);
  const met = (Date.now() - queued) / 1000;
  await Promise.all([a, b].map((p) => p.waitPhase('countdown', 15000)));
  const [na, nb] = [await a.net(), await b.net()];
  expect(na.code === nb.code && na.kind === 'quick' && na.computer === false && nb.computer === false, `arena ${na.code}/${nb.code}, computer ${na.computer}/${nb.computer}`);
  expect(na.wait === null && nb.wait === null, `both players sit in the arena, but a search still runs (${na.wait}, ${nb.wait})`);
  expect((await a.text('hud-foe-name')) === 'Late' && (await b.text('hud-foe-name')) === 'Early', `the opponents read "${await a.text('hud-foe-name')}" and "${await b.text('hud-foe-name')}"`);
  // Both searches would have ended by now (the second one at the latest a full wait and its grace after it began):
  // both players are still in the same live fight, nobody was given the computer, and nobody has left.
  await sleep(Math.max(0, (WAIT.max + GRACE + 1) * 1000 - (Date.now() - started)));
  for (const p of [a, b]) {
    const net = await p.net();
    const state = await p.state();
    expect(net.computer === false && net.code === na.code && net.seats.every(Boolean) && (await p.screen()) === 'duel', `${p.label} after both waits had run out: computer ${net.computer}, arena ${net.code}, seats ${JSON.stringify(net.seats.map((seat) => seat && seat.name))}`);
    expect(state && state.result === null && (await p.phase()) === 'fight', `${p.label} after both waits had run out: phase "${await p.phase()}", result ${JSON.stringify(state && state.result)}`);
    const searches = p.sockets.filter((url) => url.includes('/api/queue')).length;
    expect(searches === 1, `${p.label} opened the queue ${searches} times`);
  }
  note(`the second player pressed Find match ${late.toFixed(1)} s into the first player's ${asked.toFixed(1)} s wait; both were in arena ${na.code} after ${met.toFixed(1)} s, and both were still fighting there ${((Date.now() - queued) / 1000).toFixed(0)} s after the first search began`);
};

// The page's visibility is simulated, as in N17: document.visibilityState is overridden and the event dispatched.
const lookAway = (p, hidden) =>
  p.page.evaluate((h) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
// Presses Find match and turns away in the same instant: nothing the server sends can come in between.
const searchAndLookAway = (p) =>
  p.page.evaluate(() => {
    document.querySelector('[data-testid="btn-start"]').click();
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
const choose = async (p, classId, name) => {
  await p.click('btn-mode-quick');
  await p.expectScreen('classSelect', 'screen-class-select');
  await p.typeName(name);
  await p.click(`card-${classId}`);
};
const left = (p) => p.sent.filter((text) => text === '{"t":"leave"}').length;
// On a connection without delay the server's answer is back before the page's next frame, and a page that gives up
// too early would not be caught. 100 ms each way is a long but ordinary connection.
const slow = (p) => p.page.evaluate(() => window.__capy.lag(100));
// A message leaves a slowed page 100 ms after the page sent it.
const leftSoon = async (p) => {
  for (let i = 0; i < 20 && !left(p); i += 1) await sleep(50);
  return left(p);
};

// A matched opponent whose page is in the background keeps nobody waiting, and one who comes back to a player
// who still waits gets the live fight, although their own search has run out (SPEC 8.4). Both pages have 100 ms
// of delay each way.
const awayOpponent = async ({ note, track }) => {
  const shortest = { init: () => { Math.random = () => 0; } };
  const longest = { init: () => { Math.random = () => 0.999999; } };
  const cutoff = WAIT.min + GRACE; // of a search with the shortest wait that no verdict ended
  const notes = [];

  // 1. The opponent never looks: each of the two gets the computer, at their own time.
  {
    const [a] = track(await Player.open(chrome, 'A', `${base}/`, shortest));
    const [b] = track(await Player.open(chrome, 'B', `${base}/`, shortest));
    await Promise.all([a, b].map(slow));
    await choose(b, 'barbarian', 'Away');
    await a.pickAndStart({ mode: 'quick', classId: 'knight', name: 'Here', label: 'Find match' });
    const queuedA = Date.now();
    await a.expectScreen('queue', 'screen-queue');
    const asked = (await a.net()).wait;
    expect(Math.abs(asked - WAIT.min) < 0.01, `the first player waits ${asked} s, expected ${WAIT.min} s`);
    await searchAndLookAway(b);
    const queuedB = Date.now();
    // Both sit in one arena. The one who looks has asked for the fight, the other has not: no fight begins.
    await a.expectScreen('duel', 'screen-duel', 8000);
    await a.page.waitForFunction(() => window.__capy.net().seats.every(Boolean), null, { timeout: 5000 }).catch(() => {});
    await sleep(Math.max(0, 3000 - (Date.now() - queuedA)));
    const [na, nb] = [await a.net(), await b.net()];
    expect(na.code && na.code === nb.code && na.kind === 'quick' && na.you !== nb.you, `arena ${na.code}/${nb.code}, seats ${na.you}/${nb.you}`);
    expect(na.seats.every(Boolean) && na.seats[nb.you].name === 'Away' && na.seats[na.you].ready === true && na.seats[nb.you].ready === false,
      `3 s in, the arena's seats are ${JSON.stringify(na.seats)}`);
    expect(na.computer === false && na.phase === 'waiting' && na.round === 0 && na.wait !== null,
      `3 s in, the waiting player: computer ${na.computer}, phase ${na.phase}, round ${na.round}, search ${na.wait}`);
    const notice = await a.text('duel-notice');
    const title = await b.page.title();
    expect(/Away/.test(notice), `the waiting player's notice "${notice}" should name the opponent`);
    expect(title !== 'Capy Duel | Capybara Fight Game, 1v1 Online in Your Browser', 'the hidden page kept its plain title although an opponent waits');
    // The waiting player's own search runs out: the seat is given up and the computer steps in.
    await a.page.waitForFunction(() => window.__capy.net().computer === true, null, { timeout: Math.max(1000, (cutoff + 3) * 1000 - (Date.now() - queuedA)) }).catch(() => {});
    const gaveUp = (Date.now() - queuedA) / 1000;
    expect((await a.net()).computer === true && (await a.screen()) === 'duel', `${gaveUp.toFixed(1)} s after Find match the waiting player is on "${await a.screen()}", computer ${(await a.net()).computer}`);
    expect(gaveUp >= cutoff - 0.3 && gaveUp <= cutoff + 1.2, `the waiting player got the computer after ${gaveUp.toFixed(2)} s; the search lasts ${cutoff} s`);
    expect((await leftSoon(a)) === 1, `the waiting player sent ${left(a)} leave messages`);
    await a.waitPhase('countdown', 5000);
    // The one who is away: no fight begins behind a hidden page, however long ago their own search ran out.
    await sleep(Math.max(0, (cutoff + 1) * 1000 - (Date.now() - queuedB)));
    const away = await b.net();
    expect(away.computer === false && away.round === 0 && away.seats.filter(Boolean).length === 1 && left(b) === 0,
      `behind the hidden page: computer ${away.computer}, round ${away.round}, seats ${JSON.stringify(away.seats)}, ${left(b)} leave messages`);
    await lookAway(b, false);
    const back = Date.now();
    await b.page.waitForFunction(() => window.__capy.net().computer === true, null, { timeout: 4000 }).catch(() => {});
    const took = Date.now() - back;
    expect((await b.net()).computer === true && (await b.screen()) === 'duel' && took < 1500, `${took} ms after coming back the other player is on "${await b.screen()}", computer ${(await b.net()).computer}`);
    expect((await leftSoon(b)) === 1, `the player who came back sent ${left(b)} leave messages`);
    await b.waitPhase('countdown', 5000);
    for (const p of [a, b]) {
      const searches = p.sockets.filter((url) => url.includes('/api/queue')).length;
      expect(searches === 1, `${p.label} opened the queue ${searches} times`);
    }
    notes.push(`an opponent who never looked ("${notice}"): the waiting player got the computer ${gaveUp.toFixed(1)} s after Find match, the other one ${took} ms after coming back`);
    await a.close();
    await b.close();
  }

  // 2. The opponent comes back after their own search has run out, to a player who still waits: the live fight.
  {
    const [b] = track(await Player.open(chrome, 'B', `${base}/`, shortest));
    const [a] = track(await Player.open(chrome, 'A', `${base}/`, longest));
    await Promise.all([a, b].map(slow));
    await choose(a, 'knight', 'Patient');
    await choose(b, 'barbarian', 'Back Soon');
    await searchAndLookAway(b);
    const queuedB = Date.now();
    await sleep(3500);
    await a.click('btn-start');
    const queuedA = Date.now();
    await a.expectScreen('duel', 'screen-duel', 8000);
    await a.page.waitForFunction(() => window.__capy.net().seats.every(Boolean), null, { timeout: 5000 }).catch(() => {});
    // The absent player's search (the shortest wait and its grace) runs out; the other one's began 3.5 s later
    // and lasts at least that much longer.
    await sleep(Math.max(0, (cutoff + 1.5) * 1000 - (Date.now() - queuedB)));
    const [na, nb] = [await a.net(), await b.net()];
    expect(na.code && na.code === nb.code && na.you !== nb.you && na.seats.every(Boolean) && nb.seats.every(Boolean),
      `arena ${na.code}/${nb.code}, seats ${JSON.stringify(na.seats)} and ${JSON.stringify(nb.seats)}`);
    expect(na.computer === false && nb.computer === false && na.round === 0 && na.phase === 'waiting' && left(a) + left(b) === 0,
      `before the return: computer ${na.computer}/${nb.computer}, round ${na.round}, phase ${na.phase}, ${left(a) + left(b)} leave messages`);
    const waited = (Date.now() - queuedB) / 1000;
    await lookAway(b, false);
    await Promise.all([a, b].map((p) => p.waitPhase('countdown', 5000)));
    expect((await a.net()).computer === false && (await b.net()).computer === false,
      `a fight against the computer began although both players had asked for the live fight (${(await a.net()).computer}/${(await b.net()).computer})`);
    expect((await a.text('hud-foe-name')) === 'Back Soon' && (await b.text('hud-foe-name')) === 'Patient', `the opponents read "${await a.text('hud-foe-name')}" and "${await b.text('hud-foe-name')}"`);
    // Past the waiting player's own cutoff too: both are still in the same live fight, and nobody has left.
    await sleep(Math.max(0, (WAIT.max + GRACE + 1) * 1000 - (Date.now() - queuedA)));
    for (const p of [a, b]) {
      const net = await p.net();
      const state = await p.state();
      expect(net.computer === false && net.code === na.code && net.seats.every(Boolean) && net.wait === null && (await p.screen()) === 'duel',
        `${p.label} after both searches had run out: computer ${net.computer}, arena ${net.code}, seats ${JSON.stringify(net.seats.map((seat) => seat && seat.name))}, search ${net.wait}, screen "${await p.screen()}"`);
      expect(state && state.result === null && (await p.phase()) === 'fight', `${p.label} after both searches had run out: phase "${await p.phase()}", result ${JSON.stringify(state && state.result)}`);
      expect(left(p) === 0, `${p.label} sent ${left(p)} leave messages`);
    }
    notes.push(`an opponent who came back ${waited.toFixed(1)} s after their own Find match (their search lasts ${cutoff} s) to a player still waiting: the live fight in arena ${na.code}, still on ${((Date.now() - queuedA) / 1000).toFixed(0)} s after the second search began`);
  }
  note(notes.join('; '));
};

// The menus after the review of phase 11: the arena controls by keyboard, the longest invitation next to the
// longest arena name, a picture the browser took back, and a player who asked for less motion.
const menus = async ({ note, track }) => {
  const [a] = track(await Player.open(chrome, 'A'));
  const focus = (p) => p.page.evaluate(() => document.activeElement?.dataset.testid ?? document.activeElement?.tagName);
  // Keyboard: a press picks and keeps the focus; a mouse click gives it up (Space is the swing in a fight).
  await a.loc('arena-bridge').focus();
  await a.page.keyboard.press('Space');
  expect((await a.scene()) === 'bridge' && (await focus(a)) === 'arena-bridge', `Space on the second picture: scene ${await a.scene()}, focus on ${await focus(a)}`);
  await a.page.keyboard.press('Tab');
  await a.page.keyboard.press('Enter');
  expect((await a.scene()) === 'garden' && (await focus(a)) === 'arena-garden', `Tab and Enter: scene ${await a.scene()}, focus on ${await focus(a)}`);
  await a.click('arena-walls');
  expect((await a.scene()) === 'walls' && (await focus(a)) === 'BODY', `a mouse click on the fourth picture: scene ${await a.scene()}, focus on ${await focus(a)}`);
  // The check mark of the chosen picture: not black, and below the line that names the arena.
  for (const scene of SCENES) {
    await a.click(`arena-${scene.id}`);
    await sleep(250);
    const mark = await a.page.evaluate((sel) => {
      const badge = document.querySelector(`${sel} .arena-check`);
      return { colour: getComputedStyle(badge).color, top: badge.getBoundingClientRect().top, line: document.querySelector('.arena-head').getBoundingClientRect().bottom };
    }, tid(`arena-${scene.id}`));
    expect(mark.colour !== 'rgb(0, 0, 0)' && mark.top >= mark.line - 0.5, `${scene.name}: the check mark is ${mark.colour}, its top at ${mark.top.toFixed(1)}, the name line ends at ${mark.line.toFixed(1)}`);
  }
  // A picture whose canvas the browser took back and returned empty is drawn again.
  const restored = await a.page.evaluate(async (sel) => {
    const canvas = document.querySelector(sel);
    const ctx = canvas.getContext('2d');
    const lit = () => {
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let n = 0;
      for (let i = 3; i < data.length; i += 4) n += data[i] > 0;
      return n;
    };
    const before = lit();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const cleared = lit();
    canvas.dispatchEvent(new Event('contextrestored'));
    await new Promise((resolve) => setTimeout(resolve, 500));
    return { before, cleared, after: lit() };
  }, `${tid('arena-garden')} canvas`);
  expect(restored.before > 0 && restored.cleared === 0 && restored.after === restored.before, `a picture that was emptied and restored: ${JSON.stringify(restored)}`);

  // The longest name a host can have, against every arena name: the invitation ends before the arena button,
  // and only the name is cut short.
  const longest = 'W'.repeat(CONFIG.net.maxNameLength);
  await a.pickAndStart({ mode: 'friend', classId: 'knight', name: longest, label: 'Open arena' });
  await a.expectScreen('duel', 'screen-duel');
  await a.waitVisible('invite-panel');
  const code = (await a.text('invite-link')).slice(-CONFIG.net.codeLength);
  const [b] = track(await Player.open(chrome, 'B', `${base}/r/${code}`, { wait: 'classSelect' }));
  await b.page.waitForFunction(() => document.querySelector('[data-testid="invite-banner"]')?.getAttribute('data-status') === 'open', null, { timeout: 10000 });
  const gaps = [];
  for (const scene of SCENES) {
    expect((await b.text('arena-switch-name')) === scene.name, `the arena button reads "${await b.text('arena-switch-name')}", expected "${scene.name}"`);
    const boxes = await b.page.evaluate(() => {
      const rect = (sel) => document.querySelector(sel).getBoundingClientRect();
      const [banner, button, host, cards] = ['[data-testid="invite-banner"]', '[data-testid="arena-switch"]', '.invite-host', '.cards'].map(rect);
      const node = document.querySelector('.invite-host');
      return { bannerRight: banner.right, buttonLeft: button.left, buttonBottom: button.bottom, cardsTop: cards.top, cut: node.scrollWidth > node.clientWidth, hostWidth: host.width };
    });
    expect(boxes.bannerRight + 6 <= boxes.buttonLeft, `${scene.name}: the invitation ends at ${boxes.bannerRight.toFixed(0)} and the arena button starts at ${boxes.buttonLeft.toFixed(0)}`);
    expect((await b.text('invite-banner')) === `${longest} invites you to a duel` && boxes.cut && boxes.hostWidth > 100, `${scene.name}: the invitation reads "${await b.text('invite-banner')}", name cut: ${boxes.cut}, name width ${boxes.hostWidth.toFixed(0)}`);
    gaps.push(Math.round(boxes.buttonLeft - boxes.bannerRight));
    if (scene.id === 'garden') await b.shot('24-invitation-longest-name');
    // Keyboard on the arena button: it goes on to the next arena and keeps the focus.
    await b.loc('arena-switch').focus();
    await b.page.keyboard.press(scene.id === 'bridge' ? 'Space' : 'Enter');
    expect((await focus(b)) === 'arena-switch', `after a key press on the arena button the focus is on ${await focus(b)}`);
  }
  expect((await b.scene()) === SCENES[0].id, `four presses of the arena button end on "${await b.scene()}"`);
  // An ordinary name is shown whole.
  await a.click('btn-leave');
  await a.expectScreen('title', 'screen-title');
  await a.pickAndStart({ mode: 'friend', classId: 'knight', name: 'Hazel', label: 'Open arena' });
  await a.waitVisible('invite-panel');
  const second = (await a.text('invite-link')).slice(-CONFIG.net.codeLength);
  const [c] = track(await Player.open(chrome, 'C', `${base}/r/${second}`, { wait: 'classSelect' }));
  await c.page.waitForFunction(() => document.querySelector('[data-testid="invite-banner"]')?.getAttribute('data-status') === 'open', null, { timeout: 10000 });
  const whole = await c.page.evaluate(() => {
    const node = document.querySelector('.invite-host');
    return node.scrollWidth <= node.clientWidth;
  });
  expect(whole && (await c.text('invite-banner')) === 'Hazel invites you to a duel', `an ordinary invitation reads "${await c.text('invite-banner')}", name whole: ${whole}`);
  // Into a fight from the keyboard: the fight holds no focus, so Space swings.
  await c.loc('arena-switch').focus();
  await c.page.keyboard.press('Enter');
  await c.pickAndStart({ classId: 'barbarian', name: 'Biscuit', label: 'Enter arena' });
  await c.waitPhase('countdown', 15000);
  expect((await focus(c)) === 'BODY', `in the arena the focus is on ${await focus(c)}`);

  // Less motion: the arena behind the menu stands still, nothing slides on hover; a fight still moves.
  const [r] = track(await Player.open(chrome, 'R', `${base}/`, { context: { reducedMotion: 'reduce' } }));
  await r.click('arena-bridge');
  await sleep(300);
  const frames = () => r.page.evaluate(async () => {
    const canvas = document.getElementById('world');
    const first = canvas.toDataURL();
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return first === canvas.toDataURL();
  });
  expect(await frames(), 'with reduced motion the arena behind the title still moves');
  const transform = (sel) => r.page.evaluate((s) => getComputedStyle(document.querySelector(s)).transform, sel);
  await r.loc('arena-garden').hover();
  expect((await transform(tid('arena-garden'))) === 'none' && (await r.page.evaluate((s) => getComputedStyle(document.querySelector(s)).transitionDuration, tid('arena-garden'))) === '0s', 'with reduced motion a hovered arena picture moves');
  await r.loc('btn-mode-quick').hover();
  expect((await transform(`${tid('btn-mode-quick')} .mode-go .icon`)) === 'none', 'with reduced motion the arrow of a hovered mode button moves');
  await r.click('btn-mode-training');
  await r.expectScreen('classSelect', 'screen-class-select');
  for (const [button, icon] of [['btn-start', '.icon'], ['btn-back', '.icon'], ['arena-switch', '.arena-switch-go .icon']]) {
    await r.loc(button).hover();
    expect((await transform(`${tid(button)} ${icon}`)) === 'none', `with reduced motion the arrow of a hovered ${button} moves`);
  }
  expect(await frames(), 'with reduced motion the arena behind the class select still moves');
  await r.click('btn-start');
  await r.expectScreen('training', 'screen-training');
  expect(!(await frames()), 'with reduced motion the Training Arena stands still: its water is part of the game');
  // Without the setting the arena behind a menu does move (the first guest is still choosing a class).
  expect((await b.screen()) === 'classSelect' && !(await b.page.evaluate(async () => {
    const canvas = document.getElementById('world');
    const first = canvas.toDataURL();
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return first === canvas.toDataURL();
  })), 'without reduced motion the arena behind the class select stands still');
  note(`arena pictures and the arena button by keyboard keep the focus, a mouse click gives it up; the invitation of "${longest}" ends ${Math.min(...gaps)} px or more before the arena button for all four arenas, with only the name cut; a restored picture is drawn again (${restored.after} lit pixels); reduced motion: the menu's arena and its hover arrows stand still, Training still moves`);
};

const cancelledSearch = async ({ note, track }) => {
  const [p] = track(await Player.open(chrome, 'S'));
  for (const way of ['Cancel', 'Escape']) {
    await p.pickAndStart({ mode: 'quick', classId: 'barbarian', name: 'Solo', label: 'Find match' });
    await p.expectScreen('queue', 'screen-queue');
    await sleep(1200);
    if (way === 'Escape') await p.page.keyboard.press('Escape');
    else await p.click('btn-cancel-queue');
    await sleep(300);
    const left = await p.screen();
    expect(left === 'title', `${way} during the search went to "${left}"`);
    await sleep((WAIT.max + GRACE + 1.5) * 1000);
    expect((await p.screen()) === 'title' && (await p.state()) === null, `${way}: ${WAIT.max + GRACE + 1.5} s after the search was left the screen is "${await p.screen()}"`);
  }
  note(`after Cancel and after Escape the page stayed on the title for ${WAIT.max + GRACE + 1.5} s: no fight began`);
};

const arenas = async ({ note, track }) => {
  const [a] = track(await Player.open(chrome, 'A'));
  expect((await a.scene()) === SCENES[0].id && (await a.text('arena-name')) === 'Open Field Arena', `a first visit shows "${await a.text('arena-name')}" (${await a.scene()})`);
  const names = SCENES.map((scene) => scene.name);
  expect(names.join(' | ') === "Open Field Arena | Golden Gate Bridge Arena | Shahzadeh Mahan Garden Arena | Xi'an Walled City Arena", `the arenas are ${names.join(' | ')}`);
  await a.click('arena-garden');
  expect((await a.scene()) === 'garden' && (await a.text('arena-name')) === 'Shahzadeh Mahan Garden Arena' && (await a.attr('arena-garden', 'aria-pressed')) === 'true', `after picking the garden: ${await a.scene()}, "${await a.text('arena-name')}"`);
  await a.shot('16-title-garden');
  await a.pickAndStart({ mode: 'friend', classId: 'knight', name: 'Hazel', label: 'Open arena' });
  await a.expectScreen('duel', 'screen-duel');
  await a.waitVisible('invite-panel');
  const code = (await a.text('invite-link')).slice(-CONFIG.net.codeLength);
  const [b] = track(await Player.open(chrome, 'B', `${base}/r/${code}`, { wait: 'classSelect' }));
  // The guest arrives on the class select screen: the arena button there goes round the four.
  const round = [];
  for (let i = 0; i < SCENES.length; i++) {
    round.push(await b.text('arena-switch-name'));
    await b.click('arena-switch');
  }
  expect(round.join(' | ') === names.join(' | ') && (await b.scene()) === SCENES[0].id, `the arena button went ${round.join(' | ')} and ended on ${await b.scene()}`);
  for (let i = 0; i < 3; i++) await b.click('arena-switch');
  expect((await b.text('arena-switch-name')) === "Xi'an Walled City Arena" && (await b.scene()) === 'walls', `the guest's arena is "${await b.text('arena-switch-name')}"`);
  await b.pickAndStart({ classId: 'barbarian', name: 'Biscuit', label: 'Enter arena' });
  await Promise.all([a, b].map((p) => p.waitPhase('countdown', 15000)));
  // Each player fights in the arena they picked; it is the same fight for both.
  expect((await a.scene()) === 'garden' && (await b.scene()) === 'walls', `in the fight the host sees "${await a.scene()}" and the guest "${await b.scene()}"`);
  const [na, nb] = [await a.net(), await b.net()];
  expect(na.code === nb.code && na.you !== nb.you, `arena ${na.code}/${nb.code}, seats ${na.you}/${nb.you}`);
  await a.page.waitForFunction(fought, null, { timeout: 10000 });
  await a.shot('17-duel-garden');
  await b.shot('18-duel-walls');
  await playFight(a, b, { a: Infinity, b: 2 });
  await checkFight(a, b, { classes: ['knight', 'barbarian'], winner: 0, note, label: 'two arenas' });
  // The choice stays on the player's own device: nothing either page sent names an arena, in any frame (the
  // input frames and the pings included), and no frame has a field that the protocol does not know.
  const told = [...a.named, ...b.named, ...[...a.sockets, ...b.sockets].filter((url) => /garden|walls|bridge|meadow|scene/i.test(url))];
  expect(told.length === 0, `the server was told about an arena: ${told.slice(0, 2).join(' ; ')}`);
  expect(a.sent.length >= 2 && b.sent.length >= 2, `only ${a.sent.length} and ${b.sent.length} messages were seen leaving the pages`);
  const shapes = new Map();
  for (const p of [a, b]) for (const [shape, count] of p.shapes) shapes.set(shape, (shapes.get(shape) ?? 0) + count);
  const strange = [...shapes.keys()].filter((shape) => !FRAMES.has(shape));
  expect(strange.length === 0, `frames the protocol does not know left the pages: ${strange.join(' ; ')}`);
  const inputs = shapes.get('in: f s') ?? 0;
  const pings = shapes.get('ping: c') ?? 0;
  expect(inputs > 100 && pings >= 2, `only ${inputs} input frames and ${pings} pings were checked`);
  const saved = await Promise.all([a, b].map((p) => p.page.evaluate(() => localStorage.getItem('capyduel.arena'))));
  expect(saved[0] === 'garden' && saved[1] === 'walls', `saved choices: ${saved.join(', ')}`);

  // The Training Arena wears the chosen arena too; the choice is still there on the menu, and after a reload.
  await a.click('btn-back-to-menu');
  await a.expectScreen('title', 'screen-title');
  await a.pickAndStart({ mode: 'training', classId: 'knight' });
  await a.expectScreen('training', 'screen-training');
  expect((await a.scene()) === 'garden', `the Training Arena is drawn as "${await a.scene()}" after the garden was picked`);
  await a.shot('19-training-garden');
  await a.click('btn-menu');
  await a.expectScreen('title', 'screen-title');
  expect((await a.scene()) === 'garden', `back on the menu the arena is "${await a.scene()}"`);
  await a.page.reload();
  await a.page.waitForFunction(() => window.__capy && window.__capy.screen() === 'title', null, { timeout: 20000 });
  expect((await a.scene()) === 'garden' && (await a.attr('arena-garden', 'aria-pressed')) === 'true', `after a reload the arena is "${await a.scene()}"`);
  note(`host in the garden, guest at the walls, one fight (arena ${na.code}); ${[...shapes.values()].reduce((sum, n) => sum + n, 0)} frames left the pages (${inputs} inputs, ${pings} pings), none names an arena and none has an unknown field; the Training Arena wore the garden too; the choice survived a reload`);
};

// `query` is what the file needs to find the server: `?server=host:port` locally, nothing for the live site.
const fileBuild = (query) => async ({ note, track }) => {
  const m = await meet(chrome, chrome, {
    urlA: `${fileUrl}${query}`,
    joinUrl: (code) => `${fileUrl}${query ? `${query}&` : '?'}room=${code}`,
    nameA: 'File Host',
    nameB: 'File Guest',
    track,
  });
  const { a, b } = m;
  expect(m.link === `https://${CONFIG.net.host}/r/${m.code}`, `a page opened from a file shows the link "${m.link}"`);
  await b.pickAndStart({ classId: 'barbarian', name: m.nameB, label: 'Enter arena' });
  await a.waitPhase('countdown', 10000);
  await b.waitPhase('countdown', 10000);
  await a.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
  await playFight(a, b, { a: Infinity, b: 1 });
  await checkFight(a, b, { classes: ['knight', 'barbarian'], winner: 0, note, label: 'file build' });
  note(`both pages ran from ${path.basename(fileUrl)}; sockets: ${[...new Set([...a.sockets, ...b.sockets].map((u) => u.replace(/[A-Z0-9]{5}$/, 'CODE')))].join(', ')}`);
};

// A fight that ends in the water. The loser walks to the shore and puts the controls down; the winner walks up and
// swings. The Barbarian needs one hit there, the Knight two.
const ringOut = async ({ note, track }) => {
  const m = await meet(chrome, chrome, { classA: 'barbarian', classB: 'knight', nameA: 'Hazel', nameB: 'Biscuit', track });
  const { a, b } = m;
  const spot = HOLD - 18; // 18 wu inside the hold line: one Barbarian push from here ends in the water, one Knight push does not
  expect(spot + KIT.barbarian.push > GRASS + 8 && spot + KIT.knight.push < GRASS - 4 && spot + 2 * KIT.knight.push > GRASS + 8, `with pushes of ${KIT.barbarian.push} and ${KIT.knight.push} wu this test needs another spot than ${spot}`);
  await a.startRecorder();
  await b.startRecorder();
  await b.pickAndStart({ classId: 'knight', name: m.nameB, label: 'Enter arena' });
  await a.waitPhase('countdown', 10000);
  await a.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
  const shots = (async () => {
    await a.page.waitForFunction(() => window.__capy.fx().splashes.length > 0, null, { timeout: 30000 }).catch(() => {});
    await a.shot('16-ringout-splash-host');
    await b.shot('17-ringout-splash-guest');
  })();
  await b.walkTo(spot, 0);
  await playFight(a, b, { a: Infinity, b: { post: { x: spot, y: 0 } } });
  await shots;
  const check = async (label, { winner, loserClass, winnerClass, hitsWanted }) => {
    const fight = await checkFight(a, b, { classes: winner === 0 ? [winnerClass, loserClass] : [loserClass, winnerClass], winner, reason: 'ringout', note, label });
    const loserSeat = fight.seats[1 - winner];
    expect(fight.hits.length === hitsWanted && fight.hits.every((h) => h.targetId === loserSeat), `${label}: ${fight.hits.length} hits (${fight.hits.map((h) => `${h.attackerId}→${h.targetId}`).join(', ')}), expected ${hitsWanted} on the player at the shore`);
    const { armor, maxHealth } = CONFIG.classes[loserClass];
    const dealt = fight.hits.reduce((sum, h) => sum + damageOf(winnerClass, h.power), 0);
    const left = maxHealth - Math.max(0, dealt - armor);
    for (const p of [a, b]) {
      const s = await p.state();
      const loser = s.fighters[loserSeat];
      const victor = s.fighters[1 - loserSeat];
      expect(!loser.alive && loser.inWater === true && loser.armor === Math.max(0, armor - dealt) && loser.health === left && left > 0, `${label}: ${p.label} has the loser alive ${loser.alive}, in the water ${loser.inWater}, health ${loser.health} (expected ${left})`);
      expect(Math.abs(Math.hypot(loser.x, loser.y) - FLOAT) < 1e-6, `${label}: ${p.label} has the loser floating ${Math.hypot(loser.x, loser.y).toFixed(3)} wu from the centre, expected ${FLOAT}`);
      expect(victor.alive && !victor.inWater && Math.hypot(victor.x, victor.y) <= HOLD + 1e-6, `${label}: ${p.label} has the winner alive ${victor.alive} at ${Math.hypot(victor.x, victor.y).toFixed(2)} wu`);
      const events = await p.events();
      const splashes = events.filter((e) => e.type === 'splash');
      const defeats = events.filter((e) => e.type === 'defeat');
      expect(splashes.length === 1 && splashes[0].id === loserSeat && Math.hypot(splashes[0].x, splashes[0].y) > GRASS, `${label}: ${p.label} saw the splash events ${JSON.stringify(splashes)}`);
      expect(defeats.length === 1 && defeats[0].id === loserSeat && defeats[0].tick === splashes[0].tick, `${label}: ${p.label} saw the defeat events ${JSON.stringify(defeats)} (splash at tick ${splashes[0].tick})`);
      expect((await p.text('result-reason')) === 'Knocked into the water', `${label}: ${p.label} reads "${await p.text('result-reason')}" under the result`);
      const rec = await p.stopRecorder();
      expect(rec.splashFrames > 0, `${label}: ${p.label} never showed a splash`);
      await checkNumbers(p, rec, label, valuesOf(winnerClass));
      // In the water: no health bar, pips or roll meter over the fighter, and the name tag stays (SPEC 7.7).
      const fx = await p.page.evaluate(() => window.__capy.fx());
      expect(!fx.pips.some((x) => x.id === loserSeat) && !(fx.meter && fx.meter.id === loserSeat), `${label}: ${p.label} still shows pips or a roll meter for the fighter in the water (${JSON.stringify({ pips: fx.pips, meter: fx.meter })})`);
      expect((await p.tags()).length === 2, `${label}: ${p.label} shows ${(await p.tags()).length} name tags after the fall`);
    }
    return fight;
  };
  await check('ring-out by the Barbarian', { winner: 0, loserClass: 'knight', winnerClass: 'barbarian', hitsWanted: 1 });
  await a.shot('18-ringout-result-host');
  await b.shot('19-ringout-result-guest');
  expect((await a.text('hud-you-wins')) === '1' && (await b.text('hud-foe-wins')) === '1', `wins after the ring-out: host ${await a.text('hud-you-wins')}, as the guest sees it ${await b.text('hud-foe-wins')}`);

  // Rematch the other way round: the host waits at the left shore, the Knight needs two hits.
  await a.click('btn-rematch');
  await b.click('btn-rematch');
  await a.waitPhase('countdown', 10000);
  await a.startRecorder();
  await b.startRecorder();
  await a.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
  await a.walkTo(-spot, 0);
  await playFight(a, b, { a: { post: { x: -spot, y: 0 } }, b: Infinity });
  await check('ring-out by the Knight', { winner: 1, loserClass: 'barbarian', winnerClass: 'knight', hitsWanted: 2 });
  note(`from ${spot} wu out, the Barbarian's push (${KIT.barbarian.push} wu) put the Knight in the water with one hit and ${CONFIG.classes.knight.maxHealth - Math.max(0, damageOf('barbarian') - CONFIG.classes.knight.armor)} health left; the Knight's (${KIT.knight.push} wu) needed two`);
};

await test(live ? 'N18-ringout' : 'K22', `Knocked into the water on ${base}: the fight ends at once, both pages agree, the loser floats`, ringOut);

if (!live) {
  await test('K23', 'Knockback online: each class pushes by its own distance, the powered hit further', async ({ note, track }) => {
    const seen = [];
    for (const [attacker, target] of [['barbarian', 'knight'], ['knight', 'barbarian']]) {
      const m = await meet(chrome, chrome, { classA: attacker, classB: target, nameA: 'Pusher', nameB: 'Pushed', track });
      const { a, b } = m;
      await b.pickAndStart({ classId: target, name: m.nameB, label: 'Enter arena' });
      await a.waitPhase('countdown', 10000);
      await a.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
      // The guest walks to a spot and stands still; then the host walks up and swings three times. The host comes
      // from the left (seat 0), so the three pushes go to the right: the spot leaves them room inside the hold line.
      const room = 2 * pushOf(attacker) + pushOf(attacker, KIT[attacker].combo ? KIT[attacker].combo.damageFactor : 1);
      const post = { x: Math.min(0, HOLD - 20 - room), y: 0 };
      expect(post.x > CONFIG.duel.spawns[0].x + 2 * BODY + 10, `K23 needs ${room} wu of room for three pushes; the island is too small for this test`);
      await b.walkTo(post.x, post.y);
      await a.startTrack(1);
      await b.startTrack(1);
      const swings = 3;
      let settled = 0;
      await playFight(a, b, { a: { swings, chase: true }, b: { post } }, {
        until: async () => {
          const hits = await hitsOf(a);
          if (hits.length < swings) return false;
          settled += 1;
          return settled > 12; // 1.2 s after the third hit: its push is long over
        },
      });
      const tracks = [await a.stopTrack(), await b.stopTrack()];
      const hits = await hitsOf(a);
      expect(hits.length === swings && hits.every((h) => h.attackerId === 0 && h.targetId === 1), `${attacker}: ${hits.length} hits after ${swings} swings at a player who stands still`);
      await checkDuel(a, b, [attacker, target]);
      const pushes = [];
      for (const [i, frames] of tracks.entries()) {
        const page = i === 0 ? 'the pusher' : 'the pushed player';
        for (const [n, h] of hits.entries()) {
          const end = h.tick + KIT[attacker].pushTicks + 8;
          const next = hits[n + 1] ? hits[n + 1].tick : Infinity;
          const before = frames.filter((f) => f.k < h.tick && !f.pushed).pop();
          const after = frames.find((f) => f.k >= end && f.k < next && !f.pushed);
          expect(before && after, `${attacker} hit ${n + 1}: the track of ${page} has no frame before or after the push`);
          const moved = Math.hypot(after.x - before.x, after.y - before.y);
          const want = pushOf(attacker, h.power);
          expect(Math.abs(moved - want) < 1e-6, `${attacker} hit ${n + 1} (power ${h.power}): on the page of ${page} the push moved the target ${moved.toFixed(6)} wu, expected ${want}`);
          // Away from the attacker: the push direction is the hit's angle.
          const angle = Math.atan2(after.y - before.y, after.x - before.x);
          expect(Math.abs(Math.atan2(Math.sin(angle - h.angle), Math.cos(angle - h.angle))) < 1e-6, `${attacker} hit ${n + 1}: pushed at ${angle.toFixed(4)} rad, the hit's angle is ${h.angle.toFixed(4)}`);
          if (i === 0) pushes.push(want);
        }
        expect(frames.some((f) => f.pushed), `${attacker}: the page of ${page} never showed the target being pushed`);
      }
      const wantDamage = hits.map((h) => damageOf(attacker, h.power));
      expect(hits.map((h) => h.damage).join() === wantDamage.join(), `${attacker}: damages ${hits.map((h) => h.damage).join(', ')}`);
      if (KIT[attacker].combo && KIT[attacker].combo.hits === 3) expect(hits[2].power === KIT[attacker].combo.damageFactor, `${attacker}: the third hit in a row at a standing target was not the powered one`);
      seen.push(`${attacker}: pushes ${pushes.join(', ')} wu for ${hits.map((h) => h.damage).join(', ')} damage`);
      await a.close();
      await b.close();
    }
    expect(KIT.barbarian.push > KIT.knight.push, `the Barbarian must push further than the Knight (${KIT.barbarian.push} against ${KIT.knight.push})`);
    note(seen.join('; '));
  });

  await test('K24', 'Roll online: Shift and the right button roll once along the aim, through the other player, by the kit numbers; the shore stops a roll', async ({ note, track }) => {
    const m = await meet(chrome, chrome, { classA: 'knight', classB: 'barbarian', nameA: 'Roller', nameB: 'Rock', track });
    const { a, b } = m;
    await b.pickAndStart({ classId: 'barbarian', name: m.nameB, label: 'Enter arena' });
    await a.waitPhase('countdown', 10000);
    // A roll press during the countdown does nothing.
    await a.page.keyboard.down('ShiftLeft');
    await sleep(40);
    await a.page.keyboard.up('ShiftLeft');
    await a.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
    await a.waitTicks(ticks(CONFIG.roll.inputBuffer) + 6);
    expect((await a.sides()).me.roll.count === 0, 'a roll press during the countdown started a roll');
    const ready = (p) => p.page.waitForFunction(() => {
      const f = window.__capy.state().fighters[window.__capy.net().you];
      return !f.roll.active && f.rollCooldownLeft === 0;
    }, null, { timeout: 8000 });
    const rollDuration = (frames) => {
      const on = frames.findIndex((f) => f.rolling);
      const off = frames.findIndex((f, i) => i > on && !f.rolling);
      return on >= 0 && off > on ? frames[off].k - frames[on].k : null;
    };
    const done = [];

    // 1. Through the other player and back: Shift, then the right button.
    // A roll through a player still at spawn can now reach the hold before travelling its full length.
    const rock = await b.walkTo(HOLD / 2, 0);
    let me = await a.walkTo(rock.x - (2 * BODY + 8), rock.y);
    for (const how of ['shift', 'right']) {
      await ready(a);
      me = (await a.sides()).me;
      const foe0 = (await a.sides()).foe;
      await a.aimWorld(foe0.x, foe0.y);
      await a.waitTicks(4);
      await a.startTrack(0);
      await b.startTrack(0);
      const ev = await a.rollOnce(how);
      const [mine, theirs] = [await a.stopTrack(), await b.stopTrack()];
      const want = Math.atan2(foe0.y - me.y, foe0.x - me.x);
      expect(Math.abs(Math.atan2(Math.sin(ev.angle - want), Math.cos(ev.angle - want))) < 0.03, `roll by ${how}: went at ${ev.angle.toFixed(3)} rad, the mouse was on the other player at ${want.toFixed(3)}`);
      for (const p of [a, b]) {
        const s = await p.state();
        const roller = s.fighters[0];
        const other = s.fighters[1];
        const dx = roller.x - me.x;
        const dy = roller.y - me.y;
        expect(Math.abs(dx - Math.cos(ev.angle) * KIT.knight.rollDist) < 1e-6 && Math.abs(dy - Math.sin(ev.angle) * KIT.knight.rollDist) < 1e-6, `roll by ${how}: ${p.label} has the roller moved by (${dx.toFixed(4)}, ${dy.toFixed(4)}), expected ${KIT.knight.rollDist} wu along the roll`);
        expect(other.x === foe0.x && other.y === foe0.y, `roll by ${how}: ${p.label} has the other player moved from (${foe0.x}, ${foe0.y}) to (${other.x}, ${other.y}); a roll passes through`);
        expect(Math.sign(roller.x - other.x) === -Math.sign(me.x - foe0.x), `roll by ${how}: ${p.label} has the roller on the same side of the other player as before`);
      }
      const closest = Math.min(...mine.map((f) => Math.hypot(f.x - foe0.x, f.y - foe0.y)));
      expect(closest < BODY, `roll by ${how}: the roller's path came no closer than ${closest.toFixed(1)} wu to the other player's centre`);
      const took = rollDuration(mine);
      expect(took !== null && Math.abs(took - KIT.knight.roll) <= 3, `roll by ${how}: the roll took ${took} ticks on the roller's page, the kit says ${KIT.knight.roll}`);
      expect(theirs.some((f) => f.rolling), `roll by ${how}: the other page never showed the roll`);
      const fx = await a.page.evaluate(() => window.__capy.fx());
      expect(fx.meter && fx.meter.id === 0 && fx.meter.value < 1, `roll by ${how}: the roll meter after the roll is ${JSON.stringify(fx.meter)}`);
      done.push(`${how}: ${KIT.knight.rollDist} wu through the other player in ${took} ticks`);
    }
    await a.shot('22-roll-through-host');

    // 2. The Barbarian's roll: the same distance, slower.
    await ready(b);
    const bar = (await b.sides()).me;
    await b.aimWorld(0, 0);
    await b.waitTicks(4);
    await b.startTrack(1);
    const evB = await b.rollOnce('shift');
    const tookB = rollDuration(await b.stopTrack());
    for (const p of [a, b]) {
      const roller = (await p.state()).fighters[1];
      const moved = Math.hypot(roller.x - bar.x, roller.y - bar.y);
      expect(Math.abs(moved - KIT.barbarian.rollDist) < 1e-6, `Barbarian roll: ${p.label} has it moved ${moved.toFixed(4)} wu, expected ${KIT.barbarian.rollDist}`);
    }
    expect(tookB !== null && Math.abs(tookB - KIT.barbarian.roll) <= 3, `Barbarian roll: took ${tookB} ticks, the kit says ${KIT.barbarian.roll}`);
    expect(KIT.knight.roll < KIT.barbarian.roll, `the Knight's roll must be the quicker one (${KIT.knight.roll} against ${KIT.barbarian.roll} ticks)`);
    done.push(`Barbarian: ${KIT.barbarian.rollDist} wu in ${tookB} ticks (angle ${evB.angle.toFixed(2)})`);

    // 3. Holding Shift rolls once; the next roll needs a new press after the cooldown.
    await ready(a);
    const count0 = (await a.sides()).me.roll.count;
    await a.aimWorld(0, 0);
    await a.page.keyboard.down('ShiftLeft');
    await a.waitTicks(KIT.knight.roll + KIT.knight.rollCd + 30);
    await a.page.keyboard.up('ShiftLeft');
    expect((await a.sides()).me.roll.count === count0 + 1, `Shift held for ${KIT.knight.roll + KIT.knight.rollCd + 30} ticks rolled ${(await a.sides()).me.roll.count - count0} times`);

    // 4. A roll toward the water ends on the hold line and nobody falls.
    await ready(a);
    me = await a.walkTo(-(HOLD - 50), 0);
    await a.aimWorld(-600, 0); // a point inside the window, beyond the water
    await a.waitTicks(4);
    await a.rollOnce('shift');
    for (const p of [a, b]) {
      const s = await p.state();
      const r = Math.hypot(s.fighters[0].x, s.fighters[0].y);
      expect(Math.abs(r - HOLD) < 1e-6 && s.fighters[0].alive && !s.result, `shore: ${p.label} has the roller ${r.toFixed(4)} wu out (hold line ${HOLD}), alive ${s.fighters[0].alive}, result ${JSON.stringify(s.result)}`);
    }
    await a.shot('23-roll-at-shore-host');
    done.push(`a roll at the water stopped on the hold line (${HOLD} wu)`);
    note(done.join('; '));
  });
}


if (live) {
  await test('N18-quick', `Quick Match on ${base}: two players meet and fight; a lone player can cancel`, quickMatch);
  await test('N18-file', 'The file build, opened from the disk with no setting, plays on the live server', fileBuild(''));
}

if (!live) {
  await test('N13', 'Damage online: the Barbarian\'s third hit in a row is the big one against either class; the Knight never has one', async ({ note, track }) => {
    const combo = KIT.barbarian.combo;
    expect(Boolean(combo), 'the Barbarian must have a combo in the config');
    const m = await meet(chrome, chrome, { classA: 'barbarian', classB: 'barbarian', nameA: 'Mace One', nameB: 'Mace Two', track });
    const { a, b } = m;
    await a.startRecorder();
    await b.startRecorder();
    await b.pickAndStart({ classId: 'barbarian', name: m.nameB, label: 'Enter arena' });
    await a.waitPhase('countdown', 10000);
    await a.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
    // The host swings twice and then waits in the middle; the guest keeps swinging, so its hits come in a row.
    await playFight(a, b, { a: 2, b: Infinity });
    const one = await checkFight(a, b, { classes: ['barbarian', 'barbarian'], winner: 1, note, label: 'Barbarian against Barbarian' });
    const plain = damageOf('barbarian');
    const big = damageOf('barbarian', combo.damageFactor);
    expect(one.big[1] >= 1, `Barbarian against Barbarian: the guest landed ${one.by[1]} hits and none was the powered one`);
    const guestHits = one.hits.filter((h) => h.attackerId === one.seats[1]).map((h) => h.damage);
    const wantStart = Array.from({ length: combo.hits }, (_, i) => (i === combo.hits - 1 ? big : plain));
    expect(guestHits.slice(0, combo.hits).join() === wantStart.join(), `Barbarian against Barbarian: the guest's first hits were ${guestHits.slice(0, combo.hits).join(', ')}, expected ${wantStart.join(', ')}`);
    for (const p of [a, b]) {
      const rec = await p.stopRecorder();
      await checkNumbers(p, rec, 'Barbarian against Barbarian', valuesOf('barbarian'));
      expect(rec.numbers.includes(plain) && rec.numbers.includes(big), `${p.label}: floating numbers were ${JSON.stringify(rec.numbers)}; both ${plain} and ${big} must have shown`);
    }
    await a.shot('15-powered-result-host');
    // The host changes to the Knight. The same mace blows spend armor first.
    await a.click('next-class-knight');
    await a.click('btn-rematch');
    await b.click('btn-rematch');
    await a.waitPhase('countdown', 10000);
    await a.startRecorder();
    await b.startRecorder();
    await a.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
    await Promise.all([duelShots(a, b, shotDir), playFight(a, b, { a: 1, b: Infinity })]);
    const two = await checkFight(a, b, { classes: ['knight', 'barbarian'], winner: 1, note, label: 'Barbarian against Knight' });
    const onKnight = two.hits.filter(h => h.attackerId === two.seats[1]);
    expect(onKnight.slice(0, combo.hits).map(h => h.damage).join() === wantStart.join(), 'mace combo changed on Knight');
    const { maxHealth, armor } = CONFIG.classes.knight;
    let remaining = maxHealth + armor;
    let blows = 0;
    while (remaining > 0) remaining -= wantStart[blows++ % combo.hits];
    expect(onKnight.length === blows, `Knight fell in ${onKnight.length} hits, expected ${blows}`);
    expect(two.big[1] >= 1 && two.big[0] === 0, `Barbarian against Knight: powered hits by seat ${JSON.stringify(two.big)}`);
    for (const p of [a, b]) {
      const rec = await p.stopRecorder();
      await checkNumbers(p, rec, 'Barbarian against Knight', [...valuesOf('barbarian'), ...valuesOf('knight')]);
      expect(rec.numbers.includes(plain) && rec.numbers.includes(big), `${p.label}: floating numbers were ${JSON.stringify(rec.numbers)}; both ${plain} and ${big} must have shown`);
    }
    note(`seen on both pages: ${plain} and ${big} between Barbarians, ${plain} and ${big} by the Barbarian on the Knight; the Knight's hits were never powered`);
  });

  await test('N13-time', 'Untouched Knight and Barbarian draw on time with both pools full', async ({ track }) => {
    const { a, b, nameB } = await meet(chrome, chrome, { track });
    await b.pickAndStart({ classId: 'barbarian', name: nameB, label: 'Enter arena' });
    await Promise.all([a, b].map(p => p.waitPhase('countdown')));
    await watchDuel(a, b);
    const timeout = 1000 * (CONFIG.duel.countdown + CONFIG.duel.timeLimit + CONFIG.duel.resultDelay + 15);
    await Promise.all([a, b].map(p => p.waitPhase('result', timeout)));
    await checkDuel(a, b, ['knight', 'barbarian']);
    for (const p of [a, b]) {
      const result = (await p.state()).result;
      expect(result?.reason === 'draw' && result.winnerId === null && (await hitsOf(p)).length === 0, JSON.stringify(result));
      expect(await p.attr('result-title', 'data-value') === 'draw', `${p.label}: time limit should give a draw`);
      const text = await p.text('result-reason');
      expect(await p.visible('result-reason') && text === 'Level when time ran out', `${p.label}: time draw reads "${text}"`);
    }
    await a.shot('time-draw');
  });

  await test('N14', 'Quick Match: two players meet and fight; a lone player can cancel', quickMatch);

  await test('C10', 'Quick Match alone: after 5 s the computer steps in, moves and swings; result, Rematch and Leave work', computerFight);

  await test('C11', 'A search left with Cancel or Escape never starts a fight', cancelledSearch);

  await test('C14', 'A live player who arrives a second before the end of another player\'s wait is matched with them; no computer appears', lateArrival);

  await test('C19', 'A matched opponent whose page is in the background keeps nobody waiting; one who comes back to a waiting player gets the live fight', awayOpponent);

  await test('C17', 'Menus: arena controls by keyboard, the longest invitation, a restored picture, reduced motion', menus);

  await test('C13', 'The built file with no server to reach: the search ends in a fight against the computer', computerOffline);

  await test('C12', 'Arenas: each player fights in the arena they picked, the server is told nothing, the Training Arena wears the pick too', arenas);

  await test('N15', 'The file build, pointed at the server with ?server=, can open an arena and join one', fileBuild(`?server=${encodeURIComponent(server)}`));

  await test('N16', 'With 100 ms of delay each way on both pages a fight with rolls completes and prediction stays close', async ({ note, track }) => {
    const m = await meet(chrome, chrome, { classA: 'knight', classB: 'knight', nameA: 'Laggy One', nameB: 'Laggy Two', track });
    const { a, b } = m;
    await a.page.evaluate(() => window.__capy.lag(100));
    await b.page.evaluate(() => window.__capy.lag(100));
    await b.pickAndStart({ classId: 'knight', name: m.nameB, label: 'Enter arena' });
    await a.waitPhase('countdown', 15000);
    await a.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
    const played = await playFight(a, b, { a: { swings: Infinity, rollEvery: 1600 }, b: 6 });
    await checkFight(a, b, { classes: ['knight', 'knight'], winner: 0, note, label: 'delayed fight' });
    const rolls = (await a.events()).filter((e) => e.type === 'roll').length;
    expect(played.a.rolled >= 2 && rolls >= 2, `the delayed fight had ${rolls} rolls (${played.a.rolled} presses); it must include rolls`);
    note(`${rolls} rolls by the winner during the delayed fight`);
    for (const p of [a, b]) {
      const f = await netFigures(p);
      note(`${p.label}: rtt ${Math.round(f.rtt)} ms, ${f.count} snapshots after "Fight!", prediction error median ${f.median.toFixed(1)} wu, 95th percentile ${f.p95.toFixed(1)} wu, max ${f.max.toFixed(1)} wu`);
      expect(f.rtt >= 180, `${p.label}: the measured round trip is ${f.rtt} ms although 100 ms of delay each way is on`);
      expect(f.within >= 0.95, `${p.label}: only ${(f.within * 100).toFixed(1)}% of the snapshots had a prediction error of 30 wu or less`);
    }
  });

  await test('N17', 'Typing a name plays nothing; the name shows in Training; a hidden host is not thrown into a countdown', async ({ note, track }) => {
    const [t] = track(await Player.open(chrome, 'T'));
    await t.click('btn-mode-training');
    await t.expectScreen('classSelect', 'screen-class-select');
    await t.typeName('Sad Twa D');
    expect((await t.screen()) === 'classSelect', `typing a name left the class select (${await t.screen()})`);
    await t.click('card-barbarian');
    await t.click('btn-start');
    await t.expectScreen('training', 'screen-training');
    await t.page.waitForFunction(() => (window.__capy.tags() || []).length === 1, null, { timeout: 5000 }).catch(() => {});
    const tags = await t.tags();
    expect(tags.length === 1 && tags[0].text === 'Sad Twa D', `Training name tags: ${JSON.stringify(tags)}`);
    expect((await t.text('hud-player-name')) === 'Sad Twa D', `the Training top bar reads "${await t.text('hud-player-name')}"`);
    const s0 = await t.state();
    expect(s0.fighters[0].swing.count === 0 && s0.dummy.armor === CONFIG.training.dummy.defaultArmor, `after typing a name the fighter had swung ${s0.fighters[0].swing.count} times, dummy armor ${s0.dummy.armor}`);
    await t.shot('12-training-named');
    await t.page.reload();
    await t.page.waitForFunction(() => window.__capy && window.__capy.screen() === 'title', null, { timeout: 15000 });
    await t.click('btn-mode-training');
    const kept = await t.loc('input-name').inputValue();
    expect(kept === 'Sad Twa D' && (await t.attr('card-barbarian', 'aria-pressed')) === 'true', `after a reload the name field holds "${kept}" and the Barbarian card pressed is ${await t.attr('card-barbarian', 'aria-pressed')}`);
    await t.typeName('');
    await t.click('btn-start');
    await t.expectScreen('training', 'screen-training');
    await sleep(300);
    expect((await t.tags()).length === 0 && (await t.text('hud-player-name')) === 'You', `with no name: tags ${JSON.stringify(await t.tags())}, top bar "${await t.text('hud-player-name')}"`);
    note('W, A, S, D, T and Space typed into the name field; the name is the tag and the top bar in Training, survives a reload, and no name gives "You" and no tag');

    // Hidden host. The page's visibility is simulated: document.visibilityState is overridden and the event dispatched.
    const [a] = track(await Player.open(chrome, 'A'));
    await a.pickAndStart({ mode: 'friend', classId: 'knight', name: 'Away Host', label: 'Open arena' });
    await a.waitPhase('waiting');
    await a.waitVisible('invite-panel');
    const link = await a.text('invite-link');
    const setHidden = (hidden) =>
      a.page.evaluate((h) => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
        document.dispatchEvent(new Event('visibilitychange'));
      }, hidden);
    await setHidden(true);
    const [b] = track(await Player.open(chrome, 'B', `${base}/r/${link.slice(-CONFIG.net.codeLength)}`, { wait: 'classSelect' }));
    await b.page.waitForFunction(() => document.querySelector('[data-testid="invite-banner"]')?.getAttribute('data-status') === 'open', null, { timeout: 10000 }).catch(() => {});
    await b.pickAndStart({ classId: 'barbarian', name: 'Guest', label: 'Enter arena' });
    await b.expectScreen('duel', 'screen-duel');
    await sleep(2500);
    const held = await b.net();
    expect(held.phase === 'waiting' && held.round === 0, `with the host hidden the arena is in phase ${held.phase}, round ${held.round}`);
    const notice = await b.text('duel-notice');
    const title = await a.page.title();
    await setHidden(false);
    await b.waitPhase('countdown', 10000);
    note(`host hidden: no fight for 2.5 s, the guest read "${notice}", the host's tab title was "${title}"; the countdown started when the host came back`);
    expect(/Away Host/.test(notice), `the guest's notice "${notice}" should name the host`);
    expect(title === 'Your friend is here! · Capy Duel', 'the hidden host tab kept the plain title although the friend had arrived');
    expect((await a.page.title()) === 'Capy Duel | Capybara Fight Game, 1v1 Online in Your Browser', `the title is "${await a.page.title()}" after the host came back`);
  });

  await test('N20', 'Arena errors in plain words: a closed arena, a full arena, Leave during a fight', async ({ note, track }) => {
    const [x] = track(await Player.open(chrome, 'X', `${base}/r/ZZZZZ`, { wait: 'classSelect' }));
    await x.page.waitForFunction(() => ['closed', 'full'].includes(document.querySelector('[data-testid="invite-banner"]')?.getAttribute('data-status')), null, { timeout: 10000 }).catch(() => {});
    expect((await x.attr('invite-banner', 'data-status')) === 'closed', `an unknown arena shows banner status "${await x.attr('invite-banner', 'data-status')}"`);
    expect((await x.text('btn-start')) === 'Open arena', `with a closed arena the start button reads "${await x.text('btn-start')}"`);
    await x.shot('13-invite-closed');
    const closedText = await x.text('invite-banner');

    const m = await meet(chrome, chrome, { nameA: 'Host', nameB: 'Guest', track });
    const { a, b } = m;
    await b.pickAndStart({ classId: 'barbarian', name: m.nameB, label: 'Enter arena' });
    await a.waitPhase('countdown', 10000);
    const [c] = track(await Player.open(chrome, 'C', `${base}/r/${m.code}`, { wait: 'classSelect' }));
    await c.page.waitForFunction(() => ['closed', 'full'].includes(document.querySelector('[data-testid="invite-banner"]')?.getAttribute('data-status')), null, { timeout: 10000 }).catch(() => {});
    expect((await c.attr('invite-banner', 'data-status')) === 'full', `a third visitor sees banner status "${await c.attr('invite-banner', 'data-status')}"`);
    const fullText = await c.text('invite-banner');
    await c.shot('14-invite-full');

    // Leave during the fight asks once more, then forfeits.
    await a.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
    await b.click('btn-leave');
    await sleep(200);
    expect((await b.screen()) === 'duel', 'one press of Leave during a fight left the arena');
    const ask = await b.text('btn-leave');
    await b.click('btn-leave');
    await b.expectScreen('title', 'screen-title');
    await a.waitPhase('result', 10000);
    expect((await a.attr('result-reason', 'data-value')) === 'forfeit' && (await a.attr('result-title', 'data-value')) === 'victory', `the host saw ${await a.attr('result-title', 'data-value')} / ${await a.attr('result-reason', 'data-value')}`);
    note(`closed arena banner: "${closedText}"; full arena banner: "${fullText}"; Leave asked "${ask}" and the second press forfeited`);
  });
}

if (cross) {
  for (const [nameA, typeA, nameB, typeB] of [['webkit', webkit, 'firefox', firefox], ['firefox', firefox, 'chrome', null], ['chrome', null, 'webkit', webkit]]) {
    await test(`X-${nameA}-${nameB}`, `One fight between ${nameA} (host) and ${nameB} (guest)`, async ({ note, track }) => {
      const ba = typeA ? await typeA.launch({ headless: true }) : chrome;
      const bb = typeB ? await typeB.launch({ headless: true }) : chrome;
      try {
        const m = await meet(ba, bb, { nameA: `Host ${nameA}`.slice(0, 16), nameB: `Guest ${nameB}`.slice(0, 16), track });
        const { a, b } = m;
        await b.pickAndStart({ classId: 'barbarian', name: m.nameB, label: 'Enter arena' });
        await a.waitPhase('countdown', 15000);
        await a.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
        await playFight(a, b, { a: Infinity, b: 3 });
        await checkFight(a, b, { classes: ['knight', 'barbarian'], winner: 0, note, label: `${nameA} against ${nameB}` });
        await a.shot(`20-${nameA}-host-result`);
        await b.shot(`21-${nameB}-guest-result`);
        await a.close();
        await b.close();
      } finally {
        if (typeA) await ba.close().catch(() => {});
        if (typeB) await bb.close().catch(() => {});
      }
    });
  }
}

await chrome.close();

// ---------------------------------------------------------------------------------------------------------------
const failed = results.filter((r) => r.status !== 'pass');
const lines = [
  `# Capy Duel online: end-to-end playtest on ${base}`,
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
