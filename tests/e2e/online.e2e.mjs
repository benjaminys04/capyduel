#!/usr/bin/env node
// End-to-end playtest of the online modes (SPEC.md 10.4, tests N12 to N18).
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
import { CONFIG } from '../../src/config.js';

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
const DAMAGE = { knight: { knight: 5, barbarian: 10 }, barbarian: { knight: 10, barbarian: 15 } }; // SPEC 2.4: attacker → target
const ALL_DAMAGE = new Set([5, 10, 15]);
const REACH = CONFIG.swing.reach;
const BODY = CONFIG.fighter.radius;

// ---------------------------------------------------------------------------------------------------------------
class Player {
  constructor(page, label) {
    this.page = page;
    this.label = label;
    this.consoleErrors = [];
    this.pageErrors = [];
    this.sockets = [];
    page.on('console', (m) => {
      if (m.type() === 'error') this.consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => this.pageErrors.push(e.message));
    page.on('websocket', (ws) => this.sockets.push(ws.url()));
  }

  static async open(browser, label, url = `${base}/`, { wait = 'title' } = {}) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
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
    for (const key of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space']) await this.page.keyboard.up(key).catch(() => {});
    await this.page.mouse.up().catch(() => {});
  }
  async shot(name) {
    const file = path.join(shotDir, `${name}.png`);
    await this.page.screenshot({ path: file }).catch(() => {});
    return file;
  }
  // Records, once per animation frame: the countdown text, the arena phase and the values of the floating numbers.
  async startRecorder() {
    await this.page.evaluate(() => {
      const q = (id) => document.querySelector(`[data-testid="${id}"]`);
      const shown = (node) => {
        if (!node) return false;
        for (let n = node; n && n.nodeType === 1; n = n.parentElement) if (n.hasAttribute('hidden')) return false;
        return node.getBoundingClientRect().width > 0;
      };
      window.__rec = { on: true, countdown: [], numbers: [], phases: [], clock: [], frames: 0 };
      const push = (list, value) => {
        if (list[list.length - 1] !== value) list.push(value);
      };
      const seen = new Set();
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
        for (const n of window.__capy.fx().numbers) {
          const key = `${n.value}@${Math.round(n.x0 ?? n.bornX ?? 0)}:${n.born ?? n.tick ?? n.id ?? ''}`;
          if (!seen.has(n)) {
            // Objects are recreated by the hook on each call, so identify a number by its value and birth data.
            if (!seen.has(key)) {
              seen.add(key);
              rec.numbers.push(n.value);
            }
          }
        }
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

// One player's hands for a fight: walk up to the opponent, aim with the mouse, click to swing.
// `swings` caps how many swings this player starts (Infinity = keep fighting).
async function hands(player, { swings = Infinity, stop }) {
  const page = player.page;
  const down = { KeyW: false, KeyA: false, KeyS: false, KeyD: false };
  const set = async (key, want) => {
    if (down[key] === want) return;
    down[key] = want;
    if (want) await page.keyboard.down(key);
    else await page.keyboard.up(key);
  };
  let started = 0;
  let lastCount = null;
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
        return { me: { x: me.x, y: me.y, phase: me.swing.phase, count: me.swing.count, alive: me.alive }, foe: { x: foe.x, y: foe.y, alive: foe.alive }, cd: s.countdownLeft, result: s.result, aim };
      })
      .catch(() => null);
    if (!info) {
      await sleep(30);
      continue;
    }
    if (info.result || !info.me.alive || !info.foe.alive) break;
    if (lastCount !== null && info.me.count > lastCount) started += info.me.count - lastCount;
    lastCount = info.me.count;
    const dx = info.foe.x - info.me.x;
    const dy = info.foe.y - info.me.y;
    const dist = Math.hypot(dx, dy);
    const close = dist <= REACH - 14; // well inside reach of the opponent's centre
    await set('KeyD', !close && dx > 6);
    await set('KeyA', !close && dx < -6);
    await set('KeyS', !close && dy > 6);
    await set('KeyW', !close && dy < -6);
    await page.mouse.move(info.aim.x, info.aim.y);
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
  return started;
}

// Plays one fight to its end. `plan`: { a: swings, b: swings }. Returns what both pages saw.
async function playFight(a, b, plan = {}) {
  const stop = { done: false };
  const ended = async (p) => (await p.phase()) === 'result';
  const watcher = (async () => {
    const deadline = Date.now() + 160000;
    while (Date.now() < deadline) {
      if ((await ended(a).catch(() => false)) && (await ended(b).catch(() => false))) break;
      await sleep(100);
    }
    stop.done = true;
  })();
  await Promise.all([hands(a, { swings: plan.a ?? Infinity, stop }), hands(b, { swings: plan.b ?? Infinity, stop }), watcher]);
  await a.releaseAll();
  await b.releaseAll();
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

// Checks one finished fight on both pages: the result panels agree, and every hit shows the damage of SPEC 2.4.
// `classes` and `winner` are by page (0 = page a, 1 = page b); the seats are read from the pages.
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
  expect(titles[0] === want[0] && titles[1] === want[1], `${label}: result titles are ${JSON.stringify(titles)}, expected ${JSON.stringify(want)}`);
  expect(reasons[0] === reason && reasons[1] === reason, `${label}: result reasons are ${JSON.stringify(reasons)}, expected "${reason}"`);
  const counts = [];
  for (const p of [a, b]) {
    const hits = await hitsOf(p);
    expect(hits.length > 0, `${label}: ${p.label} saw no hit event`);
    for (const h of hits) {
      const wantDamage = DAMAGE[classes[h.attackerId]][classes[h.targetId]];
      expect(h.damage === wantDamage, `${label}: ${p.label} saw a hit of ${h.damage} by ${classes[h.attackerId]} on ${classes[h.targetId]}, SPEC 2.4 says ${wantDamage}`);
    }
    counts.push(hits.length);
  }
  expect(counts[0] === counts[1], `${label}: the two pages saw different numbers of hits (${counts.join(' and ')})`);
  const hits = await hitsOf(a);
  const by = [seatA, seatB].map((seat) => hits.filter((h) => h.attackerId === seat).length);
  if (note) note(`${label}: ${byPage[0]} landed ${by[0]} × ${DAMAGE[byPage[0]][byPage[1]]}, ${byPage[1]} landed ${by[1]} × ${DAMAGE[byPage[1]][byPage[0]]}; result ${titles.join(' / ')} (${reason})`);
  return { hits, by };
}

// Opens a friend arena on page A and brings page B in through the invite link. Returns the link.
async function meet(browserA, browserB, { nameA = 'Hazel', nameB = 'Biscuit', classA = 'knight', classB = 'barbarian', urlA, joinUrl, note, track = () => {} } = {}) {
  const a = await Player.open(browserA, 'A', urlA);
  track(a);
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
async function test(id, title, fn) {
  if (only && !only.has(id)) return;
  const started = Date.now();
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
    for (const p of players) {
      await p.releaseAll().catch(() => {});
      await p.shot(`FAIL-${id}-${p.label}`);
    }
  }
  for (const p of players) {
    const errors = p.consoleErrors.filter((t) => !/WebSocket connection to .* failed|ERR_INTERNET_DISCONNECTED/i.test(t));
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
const chrome = await chromium.launch({ channel: 'chrome', headless: true, args: pin ? [`--host-resolver-rules=MAP ${pin.replace('=', ' ')}`] : [] });

// ---------------------------------------------------------------------------------------------------------------
await test(live ? 'N18' : 'N12', `Play a Friend by invite link on ${base}: names, countdown, knockout, rematch with a new class, forfeit`, async ({ note, track }) => {
  if (live) {
    // Asked through Chrome, so that --resolve applies to these checks too.
    const context = await chrome.newContext();
    const probe = await context.newPage();
    const get = async (url) => {
      const res = await probe.goto(url);
      return { status: res.status(), text: await res.text() };
    };
    for (const url of [`${base}/api/health`, `https://www.${CONFIG.net.host}/api/health`]) {
      const res = await get(url);
      let body = {};
      try { body = JSON.parse(res.text); } catch { /* reported below */ }
      expect(res.status === 200 && body.ok === true && body.cv === CONFIG.version, `${url} answered ${res.status} ${res.text.slice(0, 80)}`);
    }
    const www = await get(`https://www.${CONFIG.net.host}/`);
    expect(www.status === 200 && www.text.includes('data-testid="game-canvas"'), `https://www.${CONFIG.net.host}/ did not serve the game page (${www.status})`);
    const invite = await get(`${base}/r/ABCDE`);
    expect(invite.status === 200 && invite.text.includes('data-testid="game-canvas"'), `${base}/r/ABCDE did not serve the game page (${invite.status})`);
    await context.close();
    note('health answers on both hosts; www and /r/CODE serve the game page');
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
    expect(rec.numbers.length > 0 && rec.numbers.every((v) => v === 10), `${p.label}: floating numbers were ${JSON.stringify(rec.numbers)}, every one must be 10`);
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
  await playFight(a, b, { a: 4, b: Infinity });
  await checkFight(a, b, { classes: ['knight', 'knight'], winner: 1, note, label: 'fight 2 (mirror)' });
  for (const p of [a, b]) {
    const rec = await p.stopRecorder();
    expect(rec.numbers.length > 0 && rec.numbers.every((v) => v === 5), `${p.label}: floating numbers in the mirror fight were ${JSON.stringify(rec.numbers)}, every one must be 5`);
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
  await a.waitPhase('countdown', 15000);
  const [na, nb] = [await a.net(), await b.net()];
  // Either player may get the left seat: both connect to the new arena at the same moment.
  expect(na.code === nb.code && na.kind === 'quick' && na.you !== nb.you && [0, 1].includes(na.you) && [0, 1].includes(nb.you), `arena ${na.code}/${nb.code}, kind ${na.kind}, seats ${na.you}/${nb.you}`);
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

if (live) {
  await test('N18-quick', `Quick Match on ${base}: two players meet and fight; a lone player can cancel`, quickMatch);
  await test('N18-file', 'The file build, opened from the disk with no setting, plays on the live server', fileBuild(''));
}

if (!live) {
  await test('N13', 'Damage online: Knight against Knight shows 5, Barbarian against Barbarian shows 15', async ({ note, track }) => {
    const m = await meet(chrome, chrome, { classA: 'barbarian', classB: 'barbarian', nameA: 'Mace One', nameB: 'Mace Two', track });
    const { a, b } = m;
    await a.startRecorder();
    await b.startRecorder();
    await b.pickAndStart({ classId: 'barbarian', name: m.nameB, label: 'Enter arena' });
    await a.waitPhase('countdown', 10000);
    await a.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
    await playFight(a, b, { a: 2, b: Infinity });
    await checkFight(a, b, { classes: ['barbarian', 'barbarian'], winner: 1, note, label: 'Barbarian against Barbarian' });
    for (const p of [a, b]) {
      const rec = await p.stopRecorder();
      expect(rec.numbers.length > 0 && rec.numbers.every((v) => v === 15), `${p.label}: floating numbers were ${JSON.stringify(rec.numbers)}, every one must be 15`);
    }
    // Swap to Knight against Barbarian the other way round: the host a Knight, hit by the guest's mace for 10.
    await a.click('next-class-knight');
    await a.click('btn-rematch');
    await b.click('btn-rematch');
    await a.waitPhase('countdown', 10000);
    await a.startRecorder();
    await a.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
    await playFight(a, b, { a: Infinity, b: Infinity });
    const ended = await a.attr('result-title', 'data-value');
    const hits = await hitsOf(a);
    for (const h of hits) expect(h.damage === 10, `Knight against Barbarian: a hit of ${h.damage} (attacker seat ${h.attackerId})`);
    const rec = await a.stopRecorder();
    expect(rec.numbers.every((v) => v === 10), `floating numbers were ${JSON.stringify(rec.numbers)}, every one must be 10`);
    note(`Knight against Barbarian, both swinging freely: ${hits.length} hits, all 10; the host's result: ${ended}`);
  });

  await test('N14', 'Quick Match: two players meet and fight; a lone player can cancel', quickMatch);

  await test('N15', 'The file build, pointed at the server with ?server=, can open an arena and join one', fileBuild(`?server=${encodeURIComponent(server)}`));

  await test('N16', 'With 100 ms of delay each way on both pages the fight completes and prediction stays close', async ({ note, track }) => {
    const m = await meet(chrome, chrome, { classA: 'knight', classB: 'knight', nameA: 'Laggy One', nameB: 'Laggy Two', track });
    const { a, b } = m;
    await a.page.evaluate(() => window.__capy.lag(100));
    await b.page.evaluate(() => window.__capy.lag(100));
    await b.pickAndStart({ classId: 'knight', name: m.nameB, label: 'Enter arena' });
    await a.waitPhase('countdown', 15000);
    await a.page.waitForFunction(() => window.__capy.state() && window.__capy.state().countdownLeft === 0, null, { timeout: 10000 });
    await playFight(a, b, { a: Infinity, b: 6 });
    await checkFight(a, b, { classes: ['knight', 'knight'], winner: 0, note, label: 'delayed fight' });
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
    expect(title !== 'Capy Duel', 'the hidden host tab kept the plain title although the friend had arrived');
    expect((await a.page.title()) === 'Capy Duel', `the title is "${await a.page.title()}" after the host came back`);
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
