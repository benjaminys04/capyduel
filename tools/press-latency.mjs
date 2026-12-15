// A real browser against a real server: how long from pressing attack until the server's word that the swing
// began is back in the page (SPEC 9.9). Two headless Chrome pages fight in a friend arena; page A presses N times.
// A report, with no pass mark. Start a server first (`npm run dev`), then:
//   node tools/press-latency.mjs [--base http://127.0.0.1:8787] [--n 60]
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const arg = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const base = arg('--base', 'http://127.0.0.1:8787');
const presses = Number(arg('--n', 60));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const tid = (id) => `[data-testid="${id}"]`;

// Runs in the page before the game: notes when a press happens, and when each snapshot and each input message passes.
function hook() {
  const log = { presses: [], swings: [], snaps: [], sent: [] };
  window.__lat = log;
  const Real = window.WebSocket;
  window.WebSocket = class extends Real {
    constructor(...rest) {
      super(...rest);
      this.addEventListener('message', (event) => {
        if (typeof event.data !== 'string' || !event.data.startsWith('{"t":"snap"')) return;
        const at = performance.now();
        const snap = JSON.parse(event.data);
        log.snaps.push(at);
        for (const ev of snap.ev || []) if (ev.type === 'swing') log.swings.push({ at, id: ev.id });
      });
    }
    send(data) {
      if (typeof data === 'string' && data.startsWith('{"t":"in"')) log.sent.push([performance.now(), data.length]);
      return super.send(data);
    }
  };
  window.addEventListener('mousedown', () => log.presses.push(performance.now()), true);
}

async function open(browser, url, screen) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.addInitScript(hook);
  await page.goto(url);
  await page.waitForFunction((want) => window.__capy && window.__capy.screen() === want, screen, { timeout: 20000 });
  return page;
}

const round = (value) => Math.round(value * 10) / 10;
const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const a = await open(browser, base + '/', 'title');
  await a.click(tid('btn-mode-friend'));
  await a.click(tid('card-knight'));
  await a.click(tid('btn-start'));
  await a.waitForSelector(tid('invite-link'), { state: 'visible', timeout: 10000 });
  const code = (await a.textContent(tid('invite-link'))).trim().split('/').pop();
  const b = await open(browser, `${base}/r/${code}`, 'classSelect');
  await b.click(tid('card-barbarian'));
  await b.click(tid('btn-start'));
  await a.waitForFunction(() => {
    const state = window.__capy.state();
    return state && state.mode === 'duel' && state.countdownLeft === 0;
  }, null, { timeout: 20000 });
  const you = await a.evaluate(() => window.__capy.net().you);
  await a.bringToFront();
  await a.mouse.move(640, 300);
  await sleep(500);
  for (let i = 0; i < presses; i++) {
    await a.mouse.down();
    await sleep(60);
    await a.mouse.up();
    await sleep(640 + Math.random() * 40); // longer than a whole swing, and off the tick grid
    if (await a.evaluate(() => Boolean(window.__capy.state().result))) break;
  }
  const log = await a.evaluate(() => window.__lat);
  const ping = await a.evaluate(() => window.__capy.net().rtt);
  const mine = log.swings.filter((swing) => swing.id === you);
  const waits = log.presses
    .map((press) => mine.find((swing) => swing.at > press)?.at - press)
    .filter((wait) => wait < 400)
    .sort((x, y) => x - y);
  const gaps = log.snaps.slice(1).map((at, i) => at - log.snaps[i]);
  console.log(JSON.stringify({
    base, presses: log.presses.length, measured: waits.length,
    pingMs: ping, // the page's own round trip to the arena, as its corner shows it
    pressToAnswerMs: {
      mean: round(mean(waits)), median: round(waits[Math.floor(waits.length / 2)]),
      shortest: round(waits[0]), longest: round(waits.at(-1)),
    },
    snapshotsPerSecond: round(log.snaps.length / ((log.snaps.at(-1) - log.snaps[0]) / 1000)),
    longestSnapshotGapMs: round(Math.max(...gaps)),
    inputMessagesPerSecond: round(log.sent.length / ((log.sent.at(-1)[0] - log.sent[0][0]) / 1000)),
    inputBytesPerMessage: Math.round(mean(log.sent.map(([, bytes]) => bytes))),
  }, null, 2));
} finally {
  await browser.close();
}
