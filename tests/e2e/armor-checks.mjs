// Checks that the three playtests share (SPEC 10.10): what a hit must do under the armor rule of SPEC 2.4, what the
// armor chips and strips must show in every frame, and that the game shows no "How to play" link.
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import { FIGHTER_METRICS } from '../../src/render/capybara.js';

// The outcomes are derived from the rule as the spec states it, independently of the simulation and the clients.
export const damageOf = (attacker, power = 1, config = CONFIG) =>
  Math.max(0, config.classes[attacker].baseDamage * power);

export function afterHit(armor, health, damage) {
  const absorbed = Math.min(armor, damage);
  return { damage, absorbed, targetArmor: armor - absorbed, targetHealth: Math.max(0, health - (damage - absorbed)) };
}

export function checkHit(hit, expected, label) {
  for (const [key, value] of Object.entries(expected)) {
    assert.equal(hit[key], value, `${label}: ${key} is ${hit[key]}, expected ${value} at tick ${hit.tick}`);
  }
}

// Damage per second as SPEC 8.1 states it, worked out from the event log alone (nothing shared with the client's
// meter): the damage of the current string of hits on the dummy over its time. A hit adds the ticks since the hit
// before it; the first hit of a string, and the first after the dummy stood up again, add one swing instead; a
// string ends when the dummy has stood unhit for more than the gap.
export function dpsOf(events, classId, config = CONFIG) {
  const tk = seconds => Math.max(1, Math.round(seconds * config.tickRate));
  const swing = tk(config.kits[classId].swing.cooldown);
  const gap = tk(config.training.dps.gap);
  let damage = 0, span = 0, shown = '0';
  let since = null; // the tick from which the dummy has stood unhit
  let rose = false; // it lay broken since the last hit
  for (const event of events) {
    if (event.type === 'dummyReset') {
      since = event.tick;
      rose = true;
    }
    if (event.type !== 'hit' || event.targetId !== 'dummy') continue;
    const fresh = since === null || event.tick - since > gap;
    if (fresh) damage = span = 0;
    span += fresh || rose ? swing : event.tick - since;
    damage += event.damage;
    since = event.tick;
    rose = false;
    shown = (damage * config.tickRate / span).toFixed(1);
  }
  return shown;
}

// No screen of the game carries a link to the guide (SPEC 8.1): the guide is at /about only.
export async function checkGuide(page) {
  const found = await page.evaluate(() => ({
    links: document.querySelectorAll('a[href$="/about"], [data-testid="link-how-to"]').length,
    words: /how to play/i.test(document.body.innerText),
  }));
  assert.deepEqual(found, { links: 0, words: false }, 'the game must not show a "How to play" link');
}

// In the page, read the chips and the strip in the same render as state and FX.
// CSS animates the width, so record both the requested ratio and the painted one.
function observeBars(duel) {
  const q = id => document.querySelector(`[data-testid="${id}"]`);
  const visible = el => el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility === 'visible';
  function read(side, body) {
    const health = q(`hud-${side}-health`);
    const points = q(`hud-${side}-armor`);
    const block = health.closest('.health');
    const strip = block.querySelector('.bar-armor');
    const scale = document.getElementById('stage').getBoundingClientRect().width / 1280;
    return {
      side, armor: body.armor, maxArmor: body.maxArmor, health: body.health,
      hp: health.textContent, chip: points.textContent, chipVisible: visible(points),
      mode: block.dataset.armor, strip: visible(strip),
      ratio: new DOMMatrix(strip.style.transform).a,
      width: strip.getBoundingClientRect().width / (strip.parentElement.clientWidth * scale),
      moving: strip.getAnimations().length > 0,
    };
  }
  const api = window.__capy;
  if (!duel) {
    const { fighters, dummy } = api.state();
    return [read('player', fighters[0]), read('dummy', dummy)];
  }
  const rec = window.__armor = { frames: [], on: true };
  const seat = api.net().you;
  let previous = '';
  function frame() {
    if (!rec.on) return;
    const hits = api.events().filter(e => e.type === 'hit').length;
    const bars = api.state().fighters.map((body, id) => read(id === seat ? 'you' : 'foe', body));
    const key = JSON.stringify([hits, bars]);
    if (key !== previous) {
      const numbers = api.fx().numbers.map(n => [n.value, n.power, n.absorbed]);
      rec.frames.push({ hits, bars, numbers });
      previous = key;
    }
    requestAnimationFrame(frame);
  }
  frame();
}

function checkBar(bar, armor, maxArmor, health, label) {
  const on = armor > 0;
  const expected = on ? armor / maxArmor : 0;
  const where = `${label} ${bar.side}: ${JSON.stringify(bar)}`;
  assert.deepEqual([bar.armor, bar.maxArmor, bar.health], [armor, maxArmor, health], where);
  assert.deepEqual([bar.hp, bar.chip], [String(health), String(armor)], where);
  assert.deepEqual([bar.mode, bar.strip, bar.chipVisible], [on ? 'on' : 'none', on, on || bar.side === 'dummy'], where);
  assert.ok(Math.abs(bar.ratio - expected) < 1e-5, where);
  if (!bar.moving) assert.ok(Math.abs(bar.width - expected) < 0.005, where);
}

export async function checkTraining(page, cls, setting, armor, health, config = CONFIG) {
  const player = config.classes[cls];
  await page.evaluate(async () => {
    const strips = [...document.querySelectorAll('.bar-armor')];
    await Promise.all(strips.flatMap(el => el.getAnimations().map(a => a.finished)));
  });
  const [you, dummy] = await page.evaluate(observeBars, false);
  assert.ok(!you.moving && !dummy.moving, 'armor strip did not settle');
  checkBar(you, player.armor, player.armor, player.maxHealth, cls);
  checkBar(dummy, armor, setting, health, cls);
  assert.equal(await page.locator('[data-testid^="toggle-armor-"]').count(), config.training.dummy.armorOptions.length);
  for (const value of config.training.dummy.armorOptions) {
    assert.equal(await page.getByTestId(`toggle-armor-${value}`).getAttribute('aria-pressed'), String(value === setting));
  }
}

export async function watchDuel(a, b) {
  await Promise.all([a, b].map(p => p.page.evaluate(observeBars, true)));
}

export async function checkDuel(a, b, classes) {
  const hits = (await a.events()).filter(e => e.type === 'hit');
  assert.deepEqual((await b.events()).filter(e => e.type === 'hit'), hits, 'server hits differ between pages');
  const pools = classes.map(id => {
    const { armor, maxHealth } = CONFIG.classes[id];
    return { armor, health: maxHealth };
  });
  const history = [pools.slice()];
  for (const hit of hits) {
    const { attackerId, targetId, power } = hit;
    const { armor, health } = pools[targetId];
    const next = afterHit(armor, health, damageOf(classes[attackerId], power));
    checkHit(hit, next, classes.join(' vs '));
    pools[targetId] = { armor: next.targetArmor, health: next.targetHealth };
    history.push(pools.slice());
  }
  for (const p of [a, b]) {
    const frames = await p.page.evaluate(() => {
      window.__armor.on = false;
      return window.__armor.frames;
    });
    let seen = 0;
    for (const frame of frames) {
      const label = `${p.label} after ${frame.hits} hits`;
      for (const [id, bar] of frame.bars.entries()) {
        const { armor, health } = history[frame.hits][id];
        checkBar(bar, armor, CONFIG.classes[classes[id]].armor, health, label);
      }
      // Simultaneous hits can arrive in one frame. Match every new number, including overkill.
      const added = hits.slice(seen, frame.hits).map(h => [h.damage, h.power, h.absorbed]);
      if (added.length) assert.deepEqual(frame.numbers.slice(-added.length), added, label);
      seen = frame.hits;
    }
    assert.equal(seen, hits.length, `${p.label}: missing rendered hits`);
  }
}

// These rounds are played along the horizontal diameter, clear of the north shore.
export async function duelShots(a, b, dir, mirror = false) {
  const { armor, maxHealth } = CONFIG.classes.knight;
  const first = afterHit(armor, maxHealth, damageOf('barbarian'));
  const second = afterHit(first.targetArmor, first.targetHealth, damageOf('barbarian'));
  const stages = mirror ? [armor] : [armor, first.targetArmor, second.targetArmor];
  for (const left of stages) {
    await Promise.all([a, b].map(async p => {
      await p.page.waitForFunction(n => window.__capy.state()?.fighters[0].armor === n, left, { timeout: 10000 });
      if (left !== armor) await p.page.waitForTimeout(left ? 310 : 170);
      const { fighters, tags } = await p.page.evaluate(() => ({
        fighters: window.__capy.state().fighters, tags: window.__capy.tags(),
      }));
      const name = mirror ? 'mirror' : left;
      await p.page.screenshot({ path: dir + '/armor-' + name + '-' + p.label + '.png' });
      assert.equal(fighters[0].armor, left);
      assert.equal(fighters[0].health, left ? maxHealth : second.targetHealth);
      assert.equal(fighters[1].armor, mirror ? armor : CONFIG.classes.barbarian.armor);
      assert.equal(tags.length, 2);
      for (const f of fighters) {
        const tag = tags.find(t => t.id === f.id);
        assert.ok(tag?.text && tag.text === f.name, JSON.stringify(tags));
        const barTop = f.y + FIGHTER_METRICS.barY - 5 - (f.armor ? 8 : 0);
        assert.ok(tag.y + 10 < barTop, `${tag.text} overlaps bar at ${barTop}: ${tag.y}`);
      }
    }));
  }
}
