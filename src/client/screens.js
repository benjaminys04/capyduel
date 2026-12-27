// The DOM screens of Capy Duel.
// Contract: SPEC.md 6.4 (createUI, the pointer rule) and the data-testid list of 10.2. Styled by ui.css.
import { cleanName } from '../net/protocol.js';
import { CONFIG } from '../config.js';
import { drawFighter, demoPose, FIGHTER_METRICS } from '../render/capybara.js';
import { SCENES, sceneOf, drawScenePicture } from '../render/scenes.js';
import { STAGE } from './stage.js';

const ANIMS = ['idle', 'walk', 'swing', 'hit', 'defeat', 'roll'];
const DASH = '–';
const BOUNDS = FIGHTER_METRICS.bounds;
const SHARP = 2; // canvas pixels per CSS pixel, so previews stay crisp when the stage is scaled up
const TITLE_SCALE = 2.4; // CSS pixels per world unit for the two title capybaras

// Last hit is coloured like the floating damage numbers: the largest possible hit, the smallest, and the rest.
const DAMAGES = Object.values(CONFIG.classes).map((cls) => Math.max(0, cls.baseDamage));
const BIG_HIT = Math.max(...DAMAGES);
const SMALL_HIT = new Set(DAMAGES).size > 2 ? Math.min(...DAMAGES) : null; // with two values the smaller is the middle tier
const hitTier = (value) => (value === BIG_HIT ? 'big' : value === SMALL_HIT ? 'small' : 'mid');

// Letters of the wordmark: [character, tilt in degrees, drop in px]. The gap has no tilt.
const WORDMARK = [['C', -6, 2], ['a', 4, 7], ['p', -3, 3], ['y', 5, -2], [' '], ['D', -5, 0], ['u', 3, 6], ['e', -4, 2], ['l', 6, -3]];

// Inline SVG icons on a 24 x 24 grid. Colours come from the i-* classes in ui.css.
const ICONS = {
  heart: '<path class="i-red" d="M12 20.6C6.4 16.5 2.9 13.3 2.9 9.2c0-2.9 2.2-5.1 4.9-5.1 1.7 0 3.2.9 4.2 2.3 1-1.4 2.5-2.3 4.2-2.3 2.7 0 4.9 2.2 4.9 5.1 0 4.1-3.5 7.3-9.1 11.4z"/><path class="i-shine" d="M7.4 7.1C6.3 7.4 5.6 8.3 5.6 9.5"/>',
  burst: '<path class="i-orange" d="M12 1.8l2.4 4.5 4.8-1.5-1.5 4.8 4.5 2.4-4.5 2.4 1.5 4.8-4.8-1.5L12 22.2l-2.4-4.5-4.8 1.5 1.5-4.8L1.8 12l4.5-2.4-1.5-4.8 4.8 1.5z"/><circle class="i-glow" cx="12" cy="12" r="3.3"/>',
  shield: '<path class="i-gold" d="M12 2.6l7.6 2.7v6c0 4.7-3 8.3-7.6 10.1-4.6-1.8-7.6-5.4-7.6-10.1v-6z"/><path class="i-glow" d="M12 5.5v13c-3-1.5-4.9-4-4.9-7.2V7.2z"/>',
  sword: '<path class="i-pale" d="M20.8 3.2l-1 5.2-9.6 9.6-3.2-3.2 9.6-9.6z"/><path class="i-gold" d="M5.3 12.4l6.3 6.3-1.7 1.7-6.3-6.3z"/><path class="i-wood" d="M6.6 16.2l1.2 1.2-3.3 3.3c-.4.4-1 .4-1.3 0-.4-.4-.4-1 0-1.3z"/>',
  mace: '<path class="i-wood" d="M10.9 11.9l1.6 1.6-7.6 7.6c-.5.5-1.2.5-1.6 0-.4-.4-.4-1.1 0-1.6z"/><path class="i-pale" d="M15.3 4.6L17.8 1.9l-.1 3.7zM18.4 6.3l3.7-.1-2.7 2.5zM19.4 9.7l2.7 2.5-3.7-.1zM17.7 12.8l.1 3.7-2.5-2.7zM14.3 13.8l-2.5 2.7.1-3.7zM11.2 12.1l-3.7.1 2.7-2.5zM10.2 8.7L7.5 6.2l3.7.1zM11.9 5.6l-.1-3.7 2.5 2.7z"/><circle class="i-dark" cx="14.8" cy="9.2" r="5.1"/><path class="i-shine" d="M12.3 8c.4-1 1.2-1.7 2.2-2"/>',
  dummy: '<ellipse class="i-ground" cx="12" cy="21" rx="6.5" ry="1.8"/><rect class="i-wood" x="10.4" y="9" width="3.2" height="12" rx="1.4"/><rect class="i-wood" x="3.6" y="10.4" width="16.8" height="3.4" rx="1.7"/><circle class="i-wood" cx="12" cy="5.6" r="3.8"/>',
  mouse: '<rect class="i-pale" x="6.2" y="2.4" width="11.6" height="19.2" rx="5.8"/><path class="i-line" d="M6.4 10.2h11.2M12 2.6v7.4"/>',
  click: '<rect class="i-pale" x="6.2" y="2.4" width="11.6" height="19.2" rx="5.8"/><path class="i-orange" d="M12 2.6v7.6H6.2V8.2c0-3.2 2.6-5.6 5.8-5.6z"/><path class="i-line" d="M6.4 10.2h11.2M12 2.6v7.4"/>',
  check: '<path class="i-mark-edge" d="M5 12.6l4.4 4.4L19 7.4"/><path class="i-mark" d="M5 12.6l4.4 4.4L19 7.4"/>',
  back: '<path class="i-mark" d="M14.6 5.4L8 12l6.6 6.6"/>',
  sparkle: '<path class="i-gold" d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z"/>',
  play: '<path class="i-solid" d="M8 5.3v13.4c0 .9 1 1.4 1.7.9l9.5-6.7c.6-.4.6-1.4 0-1.8L9.7 4.4C9 3.9 8 4.4 8 5.3z"/>',
};
// Icon names by mode id (a mode carries only id, label and blurb) and by the weapon a class has in CONFIG.
const MODE_ICONS = { training: 'dummy', friend: 'heart', quick: 'sword' };
const WEAPON_ICONS = { sword: 'sword', mace: 'mace' };

export function weaponIconMarkup(name) {
  return `<svg class="icon-${name}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'text') node.textContent = value;
    else if (key === 'html') node.innerHTML = value;
    else if (key === 'testid') node.setAttribute('data-testid', value);
    else node.setAttribute(key, value);
  }
  node.append(...[].concat(children));
  return node;
}

const icon = (name) => el('span', { class: `icon icon-${name}`, html: `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>` });
const weaponIconName = (cls) => WEAPON_ICONS[cls.weapon.toLowerCase()] || 'sword';
const key = (label) => el('kbd', { class: 'key', text: label });

// Every button gives up focus after a click, so Space never presses it again during play (SPEC 6.4).
// `stay` is for a menu button that is pressed again and again (the arenas): pressed from the keyboard it keeps
// the focus, so Enter or Space goes on to the next arena and a screen reader hears the new name.
function button(attrs, children, onClick, { stay = false } = {}) {
  const node = el('button', { type: 'button', ...attrs }, children);
  node.addEventListener('click', (event) => {
    if (!stay || event.detail) node.blur(); // detail is 0 for a click made with the keyboard
    onClick(event);
  });
  return node;
}

// ---- fighter previews: one canvas, one fighter, drawn by the art module

function createPreview(classId, pose) {
  const canvas = el('canvas', { class: 'fighter' });
  return { canvas, ctx: canvas.getContext('2d'), classId, pose, scale: 0, x: 0, y: 0 };
}

// width and height are the canvas box in CSS px; (x, y) is the fighter's ground point inside it.
function placePreview(preview, width, height, scale, x, y) {
  Object.assign(preview, { scale, x, y });
  preview.canvas.width = Math.round(width * SHARP);
  preview.canvas.height = Math.round(height * SHARP);
}

function drawPreview(preview, time) {
  const { canvas, ctx, scale, x, y } = preview;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale * SHARP, 0, 0, scale * SHARP, x * SHARP, y * SHARP);
  drawFighter(ctx, preview.classId, preview.pose(time));
}

// Fits the whole of FIGHTER_METRICS.bounds into the canvas box that ui.css gives a class card, so no pose is clipped.
function fitPreviewToBox(preview) {
  const { clientWidth: width, clientHeight: height } = preview.canvas;
  const scale = Math.min(width / (BOUNDS.right - BOUNDS.left), height / (BOUNDS.bottom - BOUNDS.top));
  const x = width / 2 - ((BOUNDS.left + BOUNDS.right) / 2) * scale;
  const y = height - BOUNDS.bottom * scale;
  placePreview(preview, width, height, scale, x, y);
  preview.canvas.parentNode.style.setProperty('--ground', `${y}px`);
}

// ---- arena pictures: every scene is drawn once into a small canvas, one a frame so a menu never stalls, and
// then copied wherever it is shown (SPEC 7.9)

const PICTURE = { width: 95, height: 56 }; // CSS px
const STAGE_VIEW = { left: -STAGE.width / 2, top: -STAGE.height / 2, right: STAGE.width / 2, bottom: STAGE.height / 2 };

function createPictures() {
  const made = new Map(); // scene id -> its finished picture
  const waiting = []; // [scene, canvas]: canvases that show a scene as soon as its picture is made

  function make(scene) {
    const canvas = el('canvas', { width: PICTURE.width * SHARP, height: PICTURE.height * SHARP });
    drawScenePicture(canvas.getContext('2d'), scene, canvas.width, canvas.height, CONFIG.arena, STAGE_VIEW);
    made.set(scene.id, canvas);
    return canvas;
  }

  // A browser may take a canvas's memory back (a phone that was locked, a graphics restart) and hand it back
  // empty. A canvas that comes back is drawn again, from pictures made anew: the kept ones may be empty too.
  function frame() {
    const canvas = el('canvas', { class: 'arena-picture', width: PICTURE.width * SHARP, height: PICTURE.height * SHARP });
    let shown = null;
    function set(next) {
      shown = next;
      waiting.push([next, canvas]);
    }
    canvas.addEventListener('contextrestored', () => {
      made.clear();
      if (shown) set(shown);
    });
    return { canvas, set };
  }

  // Called every frame while a menu is open: finishes one waiting canvas.
  function step() {
    const next = waiting.shift();
    if (!next) return;
    const [scene, canvas] = next;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(made.get(scene.id) ?? make(scene), 0, 0);
  }

  return { frame, step };
}

// The four arenas of the title screen: a picture of each, and the name of the chosen one.
function arenaPicker(call, pictures) {
  const name = el('span', { class: 'arena-name', testid: 'arena-name' });
  const place = el('span', { class: 'arena-place', testid: 'arena-place' });
  const picks = {};
  for (const scene of SCENES) {
    const picture = pictures.frame();
    picture.set(scene);
    picks[scene.id] = button({ class: 'arena-pick', testid: `arena-${scene.id}`, 'aria-pressed': 'false',
      'aria-label': `${scene.name}, ${scene.place}`, title: scene.name },
    [picture.canvas, el('span', { class: 'arena-check' }, icon('check'))], () => call('onArena', scene.id), { stay: true });
  }
  const node = el('div', { class: 'arenas', testid: 'arena-picker' }, [
    el('div', { class: 'arena-head' }, [name, place]),
    el('div', { class: 'arena-row', role: 'group', 'aria-label': 'Arena' }, Object.values(picks)),
  ]);
  function set(id) {
    const chosen = sceneOf(id);
    setText(name, chosen.name);
    setText(place, chosen.place);
    for (const [key, pick] of Object.entries(picks)) pick.setAttribute('aria-pressed', String(key === chosen.id));
  }
  return { node, set };
}

// The arena on the class select screen, where an invited friend arrives: one button that goes to the next arena.
function arenaSwitch(call, pictures) {
  const picture = pictures.frame();
  const name = el('span', { class: 'arena-switch-name', testid: 'arena-switch-name' });
  let chosen = null;
  // The name takes two lines, so the button stays clear of the heading and of an invitation beside it.
  const node = button({ class: 'btn arena-switch', testid: 'arena-switch', title: 'Your arena. Press for the next one' }, [
    picture.canvas,
    name,
    el('span', { class: 'arena-switch-go' }, icon('play')),
  ], () => call('onArena', SCENES[(SCENES.indexOf(chosen) + 1) % SCENES.length].id), { stay: true });
  function set(id) {
    const next = sceneOf(id);
    if (next === chosen) return;
    chosen = next;
    setText(name, chosen.name);
    node.setAttribute('aria-label', `Your arena: ${chosen.name}. Change the arena`);
    picture.set(chosen);
  }
  return { node, set };
}

// ---- title

function wordmark() {
  const letter = ([char, tilt, drop], index) => {
    const node = el('span', { class: char === ' ' ? 'wm-gap' : index < 4 ? 'wm-letter' : 'wm-letter wm-word-2', text: char });
    if (char !== ' ') {
      node.style.setProperty('--tilt', `${tilt}deg`);
      node.style.setProperty('--drop', `${drop}px`);
      node.style.setProperty('--i', String(index));
      node.style.transform = `translateY(${drop}px) rotate(${tilt}deg)`;
    }
    return node;
  };
  const layer = (name) => el('span', { class: `wm-layer wm-${name}`, 'aria-hidden': 'true' }, WORDMARK.map(letter));
  const sparkle = (n) => el('span', { class: `wm-sparkle wm-sparkle-${n}`, 'aria-hidden': 'true' }, icon('sparkle'));
  return el('h1', { class: 'wordmark', 'aria-label': 'Capy Duel' }, [...['edge', 'line', 'fill'].map(layer), ...[1, 2, 3].map(sparkle)]);
}

// A capybara on its little grass base. The canvas is sized from the art's bounds around the ground point.
function titleFighter(cls, facing, timeOffset, actionAt) {
  const half = Math.max(-BOUNDS.left, BOUNDS.right); // the mirrored drawing has to fit too
  const width = 2 * half * TITLE_SCALE;
  const height = (BOUNDS.bottom - BOUNDS.top) * TITLE_SCALE;
  const aim = facing === 1 ? -0.45 : -Math.PI + 0.45;
  const reducedMotion = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  const pose = (time) => {
    const idleTime = time + timeOffset;
    const act = !reducedMotion?.matches && actionAt ? actionAt(time) : null;
    if (!act) return demoPose('idle', idleTime, { facing, aim }, cls.id);
    const base = { facing, aim, time: idleTime };
    if (act.anim === 'swing') return demoPose('swing', act.elapsed, base, cls.id);
    if (act.anim === 'roll') return demoPose('roll', act.elapsed + 0.55, base, cls.id);
    if (act.anim === 'walk') {
      const move = Math.max(0, Math.min(1, act.elapsed / 0.12, (act.duration - act.elapsed) / 0.15));
      return demoPose('walk', act.elapsed, { ...base, move }, cls.id);
    }
    return demoPose('idle', idleTime, { facing, aim }, cls.id);
  };
  const preview = createPreview(cls.id, pose);
  placePreview(preview, width, height, TITLE_SCALE, width / 2, -BOUNDS.top * TITLE_SCALE);
  Object.assign(preview.canvas.style, { width: `${width}px`, height: `${height}px`, left: `${-width / 2}px`, top: `${BOUNDS.top * TITLE_SCALE}px` });
  const node = el('div', { class: `title-fighter title-fighter-${facing === 1 ? 'left' : 'right'}` }, [
    el('div', { class: 'title-base' }),
    preview.canvas,
    el('div', { class: 'title-nameplate', text: cls.name }),
  ]);
  return { node, preview };
}

function buildTitle(call, pictures) {
  const arenas = arenaPicker(call, pictures);
  const [first, second] = Object.values(CONFIG.classes);
  // Deterministic non-overlapping showcase schedule: varied quiet gaps and irregular turns so the two
  // capybaras never act together and never feel like a metronome.
  const actLength = (cls, anim) => {
    const kit = CONFIG.kits[cls.id];
    if (anim === 'swing') return Math.max(kit.swing.cooldown, kit.swing.windup + kit.swing.active);
    if (anim === 'roll') return kit.roll.time;
    return 0.85;
  };
  const beats = [
    [0, 'swing', 2.7], [1, 'walk', 3.4], [0, 'roll', 2.4], [1, 'swing', 3.9], [0, 'walk', 2.9],
    [1, 'roll', 4.2], [1, 'swing', 2.6], [0, 'swing', 3.6], [0, 'walk', 2.5], [1, 'walk', 3.1],
  ];
  let cursor = 1.8;
  const schedule = beats.map(([who, anim, rest]) => {
    const duration = actLength(who === 0 ? first : second, anim);
    const entry = { who, anim, start: cursor, duration };
    cursor += duration + rest;
    return entry;
  });
  const cycle = cursor;
  const actionFor = (who) => (time) => {
    if (!Number.isFinite(time) || time < 0) return null;
    const t = time % cycle;
    for (const act of schedule) {
      if (t >= act.start && t < act.start + act.duration) {
        return act.who === who ? { anim: act.anim, elapsed: t - act.start, duration: act.duration } : null;
      }
    }
    return null;
  };
  const fighters = [titleFighter(first, 1, 0, actionFor(0)), titleFighter(second, -1, 1.3, actionFor(1))];
  const drift = el('div', { class: 'title-drift', 'aria-hidden': 'true' }, [
    el('span', { class: 'drift-item drift-petal drift-1' }),
    el('span', { class: 'drift-item drift-sparkle drift-2' }, icon('sparkle')),
    el('span', { class: 'drift-item drift-petal drift-3' }),
    el('span', { class: 'drift-item drift-petal drift-4' }),
    el('span', { class: 'drift-item drift-sparkle drift-5' }, icon('sparkle')),
  ]);
  const modeList = el('div', { class: 'modes' });
  let listed = '';

  const modeButton = (mode) => button({ class: 'btn btn-primary mode', testid: `btn-mode-${mode.id}` }, [
    el('span', { class: 'mode-icon' }, icon(MODE_ICONS[mode.id] || 'sword')),
    el('span', { class: 'mode-text' }, [el('span', { class: 'mode-label', text: mode.label }), el('span', { class: 'mode-blurb', text: mode.blurb })]),
    el('span', { class: 'mode-go' }, icon('play')),
  ], () => call('onMode', mode.id));

  // Buttons are rebuilt only when the list of modes really changes.
  function setModes(modes) {
    const wanted = JSON.stringify(modes);
    if (wanted === listed) return;
    listed = wanted;
    modeList.replaceChildren(...modes.map(modeButton));
  }

  const node = el('section', { class: 'screen screen-title', testid: 'screen-title', hidden: '' }, [
    drift,
    ...fighters.map((fighter) => fighter.node),
    el('div', { class: 'title-main' }, [
      wordmark(),
      el('p', { class: 'tagline' }, el('span', { text: 'A free 1v1 capybara fight in your browser' })),
      modeList,
      arenas.node,
    ]),
  ]);
  return { node, setModes, setArena: arenas.set, previews: fighters.map((fighter) => fighter.preview) };
}

// ---- class select

function comboWord(hits) {
  const words = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
  return words[hits - 1] ?? hits + 'th';
}

function kitDetails(id) {
  const kit = CONFIG.kits[id];
  const other = Object.values(CONFIG.kits).find(value => value !== kit);
  const combo = kit.combo ?? other.combo;
  const ordinal = combo ? comboWord(combo.hits) : null;
  const movement = kit.swing.moveFactor === 1 ? ', swung on the run' : '';
  const style = kit.combo
    ? `Heavy mace${movement}. Every ${ordinal} hit in a row is a big one. Knocks you far.`
    : `Fast sword${movement}. Quick roll. Wins by landing more hits and not getting hit.`;
  const reach = kit.swing.reach;
  const range = reach === other.swing.reach ? 'Medium' : reach > other.swing.reach ? 'Long' : 'Short';
  const push = kit.knockback.distance > other.knockback.distance ? 'Far' : 'Short';
  const speed = kit.roll.time < other.roll.time ? 'Quick' : 'Slow';
  // The same value can be addressed within its card or directly by class.
  const value = (name, text) => el('span', { testid: 'class-' + name },
    el('span', { testid: `class-${name}-${id}`, text }));
  const tile = (name, label, text) => el('div', { class: 'kit-tile' }, [
    el('span', { class: 'stat-label', text: label }), value(name, text),
  ]);
  return [
    el('p', { class: 'kit-style' }, value('style', style)),
    el('div', { class: 'kit-tiles' }, [
      tile('swing', 'Swing', kit.swing.cooldown + ' s'),
      tile('reach', 'Reach', range + ' ' + reach),
      tile('knockback', 'Knockback', push + ' ' + kit.knockback.distance),
      tile('roll', 'Roll', speed + ' ' + kit.roll.time + ' s'),
      tile('combo', ordinal ? ordinal[0].toUpperCase() + ordinal.slice(1) + ' hit' : 'Combo',
        kit.combo ? '× ' + kit.combo.damageFactor : DASH),
    ]),
  ];
}

function classCard(cls, clock, onPick) {
  const preview = createPreview(cls.id, (time) => demoPose(preview.anim, time - preview.since, {}, cls.id));
  Object.assign(preview, { anim: 'idle', since: 0 });
  const chips = {};
  const chipRow = el('div', { class: 'chips' });
  for (const anim of ANIMS) {
    const label = anim[0].toUpperCase() + anim.slice(1);
    const text = anim === 'roll'
      ? el('span', { testid: 'preview-roll-' + cls.id, text: label, 'aria-pressed': 'false' })
      : label;
    chips[anim] = button({ class: 'chip', testid: `preview-${anim}`, 'aria-pressed': String(anim === 'idle') }, text, (event) => {
      event.stopPropagation(); // a chip changes the preview only, never the selection
      Object.assign(preview, { anim, since: clock.time });
      for (const [name, chip] of Object.entries(chips)) chip.setAttribute('aria-pressed', String(name === anim));
      chips.roll.firstElementChild.setAttribute('aria-pressed', String(anim === 'roll'));
    });
    chipRow.append(chips[anim]);
  }
  const stat = (iconName, label, testid, value) => el('div', { class: 'stat' }, [
    el('div', { class: 'stat-top' }, [icon(iconName), el('span', { class: 'stat-value', testid, text: String(value) })]),
    el('div', { class: 'stat-label', text: label }),
  ]);
  // The stretched pick button makes the whole card clickable and keeps native Enter and Space.
  const pick = el('button', { type: 'button', class: 'card-pick', 'aria-label': `Choose ${cls.name}` });
  const node = el('div', { class: 'card', testid: `card-${cls.id}`, 'aria-pressed': 'false' }, [
    pick,
    el('div', { class: 'card-stage' }, preview.canvas),
    el('div', { class: 'card-badge' }, icon('check')),
    el('h2', { class: 'card-name', testid: 'class-name', text: cls.name }),
    el('div', { class: 'card-weapon' }, [icon(weaponIconName(cls)), el('span', { class: 'card-weapon-label', text: 'Weapon' }), el('span', { class: 'card-weapon-value', testid: 'class-weapon', text: cls.weapon })]),
    el('div', { class: 'stats' }, [
      stat('heart', 'Health', 'class-health', cls.maxHealth),
      stat('burst', 'Base damage', 'class-damage', cls.baseDamage),
      stat('shield', 'Armor', 'class-armor', cls.armor),
    ]),
    ...kitDetails(cls.id),
    chipRow,
  ]);
  node.addEventListener('click', () => {
    pick.blur();
    onPick(cls.id);
  });
  return { node, pick, preview };
}

function buildClassSelect(call, clock, pictures) {
  const arena = arenaSwitch(call, pictures);
  let selected = Object.keys(CONFIG.classes)[0];
  const cards = {};
  function select(classId) {
    selected = classId;
    for (const [id, card] of Object.entries(cards)) {
      card.node.setAttribute('aria-pressed', String(id === classId));
      card.pick.setAttribute('aria-pressed', String(id === classId)); // the same state for screen readers
    }
  }
  for (const cls of Object.values(CONFIG.classes)) {
    cards[cls.id] = classCard(cls, clock, (classId) => {
      select(classId);
      call('onClass', classId);
    });
  }
  const previews = Object.values(cards).map((card) => card.preview);
  const name = el('input', { class: 'name-input', testid: 'input-name', type: 'text', placeholder: 'Capy',
    autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Your name' });
  function edit() {
    const raw = name.value;
    const cleaned = cleanName(raw);
    // Allow a single separating space until the next letter arrives.
    const pending = cleaned && raw.endsWith(' ') && Array.from(cleaned).length < CONFIG.net.maxNameLength;
    const display = cleaned + (pending ? ' ' : '');
    if (display !== raw) {
      const caret = name.selectionStart;
      const prefix = raw.slice(0, caret);
      const position = cleanName(prefix).length + (prefix.endsWith(' ') && prefix.trim() ? 1 : 0);
      name.value = display;
      name.setSelectionRange(position, position);
    }
    call('onName', cleaned);
  }
  name.addEventListener('input', event => { if (!event.isComposing) edit(); });
  name.addEventListener('compositionend', edit);
  name.addEventListener('blur', () => { name.value = cleanName(name.value); });

  const heading = el('h1', { class: 'select-heading' }, [icon('sparkle'), 'Choose your capybara', icon('sparkle')]);
  const banner = el('div', { class: 'invite-banner', testid: 'invite-banner', 'aria-live': 'polite' });
  const startLabel = el('span');
  const opensNew = () => ['closed', 'full'].includes(banner.dataset.status);
  // The host's name is the only part that is ever cut short, with an ellipsis, when the line would not fit.
  const bannerHost = el('span', { class: 'invite-host' });
  const bannerRest = el('span', { class: 'invite-rest' });
  banner.append(bannerHost, bannerRest);
  function setBanner(status, host) {
    const messages = { checking: 'Checking your invitation…', open: ' invites you to a duel',
      full: 'This arena is full.', closed: 'This arena has closed.' };
    banner.dataset.status = status;
    setText(bannerHost, status === 'open' ? host : '');
    setText(bannerRest, messages[status]);
    setText(startLabel, opensNew() ? 'Open arena' : 'Enter arena');
  }
  const node = el('section', { class: 'screen screen-select', testid: 'screen-class-select', hidden: '' }, [
    heading,
    arena.node,
    el('div', { class: 'cards' }, Object.values(cards).map((card) => card.node)),
    el('p', { class: 'rule' }, el('span', { class: 'rule-line' }, [
      el('span', { class: 'rule-part', text: 'Damage dealt' }),
      el('span', { class: 'rule-sign', text: '=' }),
      el('span', { class: 'rule-part' }, [icon('burst'), 'base damage × hit power']),
      el('span', { class: 'rule-sign', text: '·' }),
      el('span', { class: 'rule-part' }, [icon('shield'), 'Armor takes hits first. Once it is used up, it is gone']),
    ])),
    el('div', { class: 'actions' }, [
      button({ class: 'btn btn-back', testid: 'btn-back' }, [icon('back'), 'Back'], () => call('onBack')),
      el('label', { class: 'name-label' }, ['Your name', name]),
      button({ class: 'btn btn-primary btn-start', testid: 'btn-start' }, [startLabel, icon('play')], () => call('onStart')),
    ]),
  ]);
  // Called while the screen is visible: the canvas boxes have a size only then.
  function open({ classId, modeId, name: value }) {
    name.value = value || '';
    heading.hidden = modeId === 'invited';
    if (heading.hidden) {
      heading.after(banner);
      setBanner('checking');
    } else {
      banner.remove();
      setText(startLabel, { training: 'Start', friend: 'Open arena', quick: 'Find match' }[modeId] || 'Start');
    }
    select(classId || selected);
    for (const preview of previews) if (!preview.scale) fitPreviewToBox(preview);
  }
  return { node, open, previews, setBanner, banner, setArena: arena.set };
}

// ---- training HUD

// armorTestid: where the block itself shows the armor points (the dummy's bar shows them under its name instead).
function healthBlock(testid, armorTestid) {
  const value = el('span', { class: 'health-value', testid });
  const max = el('span');
  const fill = el('div', { class: 'bar-fill' });
  const trail = el('div', { class: 'bar-trail' });
  const armorFill = el('div', { class: 'bar-armor' });
  const bar = el('div', { class: 'bar' }, [trail, fill, armorFill]);
  const label = el('span', { class: 'label', text: 'Health' });
  const armorValue = armorTestid ? el('span', { class: 'armor-points', testid: armorTestid }) : null;
  const chip = armorValue ? [el('span', { class: 'armor-chip', title: 'Armor' }, [icon('shield'), armorValue])] : [];
  const line = el('div', { class: 'health-line' }, [icon('heart'), label, ...chip, el('span', { class: 'health-number' }, [value, '/', max])]);
  const node = el('div', { class: 'health', 'data-armor': 'none' }, [line, bar]);
  return { node, label, value, max, fill, trail, bar, armorFill, armorValue, shown: {}, armorShown: { state: 'none' } };
}

// The armor a fighter has left: a steel strip on top of the health bar, and the points. Both go when the armor is gone.
function setArmor(block, armor, maxArmor) {
  const has = maxArmor > 0 && armor > 0;
  const ratio = has ? Math.min(1, armor / maxArmor) : 0;
  const was = block.armorShown;
  const now = { state: has ? 'on' : 'none', armor: has ? armor : 0, ratio };
  block.armorShown = now;
  if (now.state !== was.state) block.node.setAttribute('data-armor', now.state);
  if (block.armorValue && now.armor !== was.armor) block.armorValue.textContent = now.armor;
  if (now.ratio !== was.ratio) block.armorFill.style.transform = `scaleX(${ratio})`;
}

// Writes only the parts that changed: a hit moves the number and the bar, seldom the maximum or the colour.
function setHealth(block, health, maxHealth) {
  const ratio = maxHealth > 0 ? Math.min(1, Math.max(0, health / maxHealth)) : 0;
  const was = block.shown;
  const now = { health, maxHealth, ratio, level: ratio > 0.5 ? 'good' : ratio > 0.25 ? 'warn' : 'bad' };
  block.shown = now;
  if (now.health !== was.health) block.value.textContent = health;
  if (now.maxHealth !== was.maxHealth) block.max.textContent = maxHealth;
  if (now.ratio !== was.ratio) block.fill.style.transform = block.trail.style.transform = `scaleX(${ratio})`;
  if (now.level !== was.level) block.bar.setAttribute('data-level', now.level);
}

function controlsHint(online = false) {
  const row = (action, keys) => el('div', { class: 'hint-row' }, [el('span', { class: 'hint-action', text: action }), el('span', { class: 'hint-keys' }, keys)]);
  return el('div', { class: 'panel hint', testid: online ? 'duel-controls' : 'controls-hint' }, [
    el('div', { class: 'panel-title', text: 'Controls' }),
    row('Move', [key('W'), key('A'), key('S'), key('D')]),
    row('Aim and swing', [icon('click'), 'Mouse', el('span', { class: 'hint-more' }, ['Hold left click or ', key('Space')])]),
    row('Roll', [key('Shift'), 'or right click']),
    el('p', { class: 'hint-goal', text: online ? 'Knock them out, or into the water.' : '' }),
  ]);
}

function pop(node) {
  node.animate([{ transform: 'scale(1.4)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'cubic-bezier(0.2, 1.4, 0.4, 1)' });
}

function buildTraining(call) {
  const hint = controlsHint();
  const player = healthBlock('hud-player-health', 'hud-player-armor');
  const dummy = healthBlock('hud-dummy-health');
  dummy.label.after(el('span', { class: 'broken-tag', text: 'Broken' }));
  const playerName = el('div', { class: 'topbar-name', testid: 'hud-player-name' });
  const className = el('div', { class: 'topbar-sub' });
  const dummyName = el('div', { class: 'topbar-name', testid: 'hud-dummy-name' });
  const dummyArmor = el('span', { class: 'armor-value', testid: 'hud-dummy-armor' });
  const lastHit = el('span', { class: 'last-hit-value', testid: 'stat-last-hit', 'data-tier': 'none', text: DASH });
  const totalDamage = el('span', { class: 'tile-value', testid: 'stat-total-damage', text: '0' });
  const hitCount = el('span', { class: 'tile-value', testid: 'stat-hit-count', text: '0' });
  const dps = el('span', { class: 'tile-value', testid: 'stat-dps', text: '0' });
  const playerBar = el('div', { class: 'panel topbar' }, [
    el('div', { class: 'topbar-head' }, [el('span', { class: 'badge' }, [icon('sword'), icon('mace')]), el('div', { class: 'topbar-names' }, [playerName, className])]),
    player.node,
  ]);
  const dummyBar = el('div', { class: 'panel topbar' }, [
    el('div', { class: 'topbar-head' }, [
      el('span', { class: 'badge badge-dummy' }, icon('dummy')),
      el('div', { class: 'topbar-names' }, [dummyName, el('div', { class: 'topbar-sub' }, [icon('shield'), el('span', { text: 'Armor' }), dummyArmor])]),
    ]),
    dummy.node,
  ]);
  const toggles = {};
  const toggleRow = el('div', { class: 'toggle' });
  for (const armor of CONFIG.training.dummy.armorOptions) {
    toggles[armor] = button({ class: 'btn toggle-option', testid: `toggle-armor-${armor}`, 'aria-pressed': 'false', 'aria-label': `Dummy armor ${armor}` }, [icon('shield'), String(armor)], () => call('onDummyArmor', armor));
    toggleRow.append(toggles[armor]);
  }
  const tile = (label, value, wide) => el('div', { class: wide ? 'tile tile-wide' : 'tile' }, [value, el('span', { class: 'tile-label', text: label })]);
  const node = el('section', { class: 'screen', testid: 'screen-training', hidden: '' }, [
    el('div', { class: 'hud-column hud-left' }, [
      playerBar,
      el('div', { class: 'hud-buttons' }, [
        button({ class: 'btn btn-small', testid: 'btn-change-class', text: 'Change class' }, [], () => call('onChangeClass')),
        button({ class: 'btn btn-small', testid: 'btn-menu', text: 'Menu' }, [], () => call('onMenu')),
      ]),
      hint,
    ]),
    el('div', { class: 'hud-column hud-right' }, [
      dummyBar,
      el('div', { class: 'panel side' }, [
        el('div', { class: 'last-hit' }, [el('span', { class: 'last-hit-label', text: 'Last hit' }), lastHit, el('span', { class: 'last-hit-empty', text: 'No hits yet' })]),
        el('div', { class: 'tiles' }, [tile('Damage per second', dps, true), tile('Total damage', totalDamage), tile('Hit count', hitCount)]),
        el('div', { class: 'armor-head' }, [el('span', { class: 'panel-title', text: 'Dummy armor' }), el('span', { class: 'armor-key' }, ['Press', key('T')])]),
        toggleRow,
      ]),
    ]),
  ]);

  // The view values now in the DOM: setTraining runs every frame and writes only what changed.
  const shown = {};
  const changed = (view, ...keys) => {
    let any = false;
    for (const name of keys) {
      if (shown[name] !== view[name]) {
        shown[name] = view[name];
        any = true;
      }
    }
    return any;
  };

  function set(view) {
    const hitsBefore = shown.hitCount;
    if (changed(view, 'classId')) {
      const cls = CONFIG.classes[view.classId];
      className.textContent = cls.name;
      const { combo } = CONFIG.kits[view.classId];
      hint.querySelector('.hint-goal').textContent = combo
        ? `Hit the dummy. Every ${comboWord(combo.hits)} Barbarian hit in a row is a big one.`
        : 'Hit the dummy. The Knight swings fast.';
      playerBar.setAttribute('data-weapon', weaponIconName(cls)); // ui.css shows that icon in the badge
    }
    if (changed(view, 'playerName')) playerName.textContent = view.playerName;
    if (changed(view, 'playerHealth', 'playerMaxHealth')) setHealth(player, view.playerHealth, view.playerMaxHealth);
    if (changed(view, 'playerArmor', 'playerMaxArmor')) setArmor(player, view.playerArmor, view.playerMaxArmor);
    if (changed(view, 'dummyName')) dummyName.textContent = view.dummyName;
    if (changed(view, 'dummyHealth', 'dummyMaxHealth')) setHealth(dummy, view.dummyHealth, view.dummyMaxHealth);
    if (changed(view, 'dummyBroken')) dummyBar.classList.toggle('is-broken', Boolean(view.dummyBroken));
    // dummyArmor is what the dummy has left; dummyMaxArmor is the setting of the toggle.
    if (changed(view, 'dummyArmor', 'dummyMaxArmor')) {
      dummyArmor.textContent = view.dummyArmor;
      setArmor(dummy, view.dummyArmor, view.dummyMaxArmor);
      for (const [armor, toggle] of Object.entries(toggles)) toggle.setAttribute('aria-pressed', String(Number(armor) === view.dummyMaxArmor));
    }
    if (changed(view, 'lastHit', 'lastPower')) {
      const none = view.lastHit === null || view.lastHit === undefined;
      lastHit.dataset.power = String(view.lastPower ?? 1);
      lastHit.textContent = none ? DASH : view.lastHit;
      lastHit.setAttribute('data-tier', none ? 'none' : view.lastPower > 1 ? 'big' : hitTier(view.lastHit));
    }
    if (changed(view, 'totalDamage')) totalDamage.textContent = view.totalDamage;
    if (changed(view, 'dps')) dps.textContent = view.dps;
    if (changed(view, 'hitCount')) {
      hitCount.textContent = view.hitCount;
      if (view.hitCount > hitsBefore) pop(lastHit);
    }
  }
  return { node, set };
}

// ---- online screens

function setText(node, value) {
  const text = String(value);
  if (node.textContent !== text) node.textContent = text;
}

function display(node, visible) {
  if (node.hidden === Boolean(visible)) node.hidden = !visible;
}

function action(call, testid, text, handler, primary = false) {
  return button({ class: primary ? 'btn btn-primary' : 'btn', testid, text }, [], () => call(handler));
}

function duelBar(side) {
  const name = el('div', { class: 'topbar-name', testid: `hud-${side}-name` });
  const cls = el('div', { class: 'topbar-sub' });
  const wins = el('span', { testid: `hud-${side}-wins` });
  const health = healthBlock(`hud-${side}-health`, `hud-${side}-armor`);
  const node = el('div', { class: 'panel topbar' }, [
    el('div', { class: 'topbar-head' }, [
      el('span', { class: 'badge' }, [icon('sword'), icon('mace')]),
      el('div', { class: 'topbar-names' }, [name, cls]),
    ]),
    health.node,
    el('div', { class: 'wins' }, [icon('sparkle'), 'Fights won', wins]),
  ]);

  function set(player) {
    const selected = CONFIG.classes[player?.classId];
    setText(name, player?.name ?? DASH);
    setText(cls, selected?.name ?? 'Waiting');
    setText(wins, player?.wins ?? DASH);
    const weapon = selected ? weaponIconName(selected) : '';
    if (node.dataset.weapon !== weapon) node.dataset.weapon = weapon;
    setHealth(health, player?.health ?? DASH, player?.maxHealth ?? DASH);
    setArmor(health, player?.armor ?? 0, player?.maxArmor ?? 0);
  }
  return { node, set };
}

function buildInvite() {
  const link = el('span', { class: 'invite-link', testid: 'invite-link' });
  let timer;
  const copy = button({ class: 'btn btn-primary', testid: 'btn-copy-link', text: 'Copy link' }, [], async () => {
    const value = link.textContent;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const selection = window.getSelection();
      selection.removeAllRanges();
      const range = document.createRange();
      range.selectNodeContents(link);
      selection.addRange(range);
      return;
    }
    if (value !== link.textContent) return;
    setText(copy, 'Copied!');
    clearTimeout(timer);
    timer = setTimeout(() => setText(copy, 'Copy link'), 2000);
  });
  const node = el('div', { class: 'invite-panel', testid: 'invite-panel' }, [
    el('div', { class: 'invite-heading', text: 'Send this link to your friend' }),
    el('div', { class: 'invite-row' }, [link, copy]),
  ]);
  function set(value) {
    display(node, value);
    if (value && value !== link.textContent) {
      clearTimeout(timer);
      setText(copy, 'Copy link');
      setText(link, value);
    }
  }
  return { node, set };
}

function buildResult(call) {
  const title = el('h1', { testid: 'result-title' });
  const reason = el('div', { testid: 'result-reason' });
  const score = el('div', { class: 'score' });
  const choices = Object.values(CONFIG.classes).map(cls => button({
    class: 'btn next-class', testid: `next-class-${cls.id}`, 'data-id': cls.id,
  }, [icon(weaponIconName(cls)), cls.name], () => call('onNextClass', cls.id)));
  const rematch = action(call, 'btn-rematch', 'Rematch', 'onRematch', true);
  const status = el('p', { testid: 'rematch-status', 'aria-live': 'polite' });
  const node = el('div', { class: 'result', testid: 'result-panel' }, [
    title, reason, score,
    el('div', { class: 'panel-title', text: 'Your next capybara' }),
    el('div', { class: 'online-row' }, choices),
    status, rematch,
  ]);
  function set(view) {
    const { result, classId, foe, readySent } = view;
    display(node, result);
    if (!result) return;
    if (title.dataset.value !== result.outcome) {
      title.dataset.value = result.outcome;
      setText(title, { victory: 'Victory', defeat: 'Defeat', draw: 'Draw' }[result.outcome]);
    }
    if (reason.dataset.value !== result.reason) reason.dataset.value = result.reason;
    setText(reason, result.explanation);
    setText(score, result.score);
    for (const choice of choices) {
      const pressed = String(choice.dataset.id === classId);
      if (choice.getAttribute('aria-pressed') !== pressed) choice.setAttribute('aria-pressed', pressed);
    }
    display(rematch, foe);
    if (rematch.disabled !== readySent) rematch.disabled = readySent;
    display(status, foe);
    setText(status, view.rematch);
  }
  return { node, set };
}

function buildOnline(call) {
  const back = action(call, 'btn-back-to-menu', 'Back to Menu', 'onMenu');
  const cancel = action(call, 'btn-cancel-queue', 'Cancel', 'onMenu');
  const queueStatus = el('div', { testid: 'queue-status', 'aria-live': 'polite', text: 'Looking for another player…' });
  // What happens when nobody comes (SPEC 8.4): said before it happens, so the computer is never taken for a player.
  const queueHint = el('p', { class: 'queue-hint', testid: 'queue-hint',
    text: `If nobody joins in ${CONFIG.computer.wait.max} seconds, the ${CONFIG.computer.name.toLowerCase()} steps in.` });
  const queueDots = el('div', { class: 'queue-dots', 'aria-hidden': 'true' }, [el('i'), el('i'), el('i')]);
  const queueActions = el('div', { class: 'online-row' }, cancel);
  const queuePanel = el('div', { class: 'panel dialog' }, [
    el('h1', { text: 'Quick Match' }), queueDots, queueStatus, queueHint, queueActions,
  ]);
  const queue = el('section', { class: 'screen', testid: 'screen-queue', hidden: '' }, queuePanel);

  const me = duelBar('you');
  const foe = duelBar('foe');
  const ping = el('span', { class: 'panel ping', testid: 'ping' });
  const leave = action(call, 'btn-leave', 'Leave', 'onLeave');
  const clock = el('div', { class: 'panel fight-clock', testid: 'fight-clock' });
  const countdown = el('div', { class: 'countdown', testid: 'countdown' });
  const notice = el('div', { testid: 'duel-notice', 'aria-live': 'polite' });
  const invite = buildInvite();
  const result = buildResult(call);
  const find = action(call, 'btn-find-new', 'Find new opponent', 'onQueue');
  const footer = el('div', { class: 'online-row' });
  const dialog = el('div', { class: 'panel dialog' }, [result.node, notice, invite.node, footer]);
  const hud = el('div', {}, [
    el('div', { class: 'hud-column hud-left' }, [
      me.node, el('div', { class: 'hud-buttons' }, [leave, ping]), controlsHint(true),
    ]),
    el('div', { class: 'hud-column hud-right' }, foe.node),
    clock, countdown, dialog,
  ]);
  const duel = el('section', { class: 'screen', testid: 'screen-duel', hidden: '' }, hud);
  const errorText = el('p');
  const error = el('div', { class: 'panel dialog', testid: 'online-error', role: 'alert', hidden: '' }, errorText);

  function set(view, current) {
    const inQueue = current === 'queue';
    const failed = Boolean(view.error);
    const parent = inQueue ? queue : duel;
    if (error.parentNode !== parent) parent.append(error);
    display(error, failed);
    display(queuePanel, !failed);
    display(hud, !failed);
    const footerParent = view.result ? result.node : dialog;
    if (footer.parentNode !== footerParent) footerParent.append(footer);
    const menuSlot = failed ? error : inQueue ? queueActions : footer;
    if (back.parentNode !== menuSlot) menuSlot.append(back);
    display(back, failed || view.result);
    if (failed) {
      if (error.dataset.code !== view.error.code) error.dataset.code = view.error.code;
      setText(errorText, view.error.message);
      return;
    }
    if (inQueue) return; // the search has one look: it ends in a fight, against a player or against the computer
    const { phase, seconds, rtt } = view;
    if (duel.dataset.phase !== phase) duel.dataset.phase = phase;
    me.set(view.me);
    foe.set(view.foe);
    setText(ping, rtt === null ? DASH : `${rtt} ms`);
    display(ping, !view.computer); // a fight against the computer runs in this browser: there is no connection to time
    if (duel.dataset.foe !== (view.computer ? 'computer' : 'player')) duel.dataset.foe = view.computer ? 'computer' : 'player';
    setText(leave, view.confirm ? 'Leave and forfeit?' : 'Leave');
    setText(clock, `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
    display(clock, !view.ended && (phase === 'countdown' || phase === 'fight'));
    display(countdown, view.countdown);
    setText(countdown, view.countdown);
    display(dialog, phase === 'waiting' || view.result);
    display(notice, phase === 'waiting' || (view.result && !view.foe));
    setText(notice, view.notice);
    invite.set(view.link);
    result.set(view);
    if (view.kind === 'quick' && !find.parentNode) footer.prepend(find);
    if (view.kind !== 'quick' && find.parentNode) find.remove();
    display(find, view.findNew);
    display(footer, view.findNew || view.result);
  }
  return { queue: { node: queue }, duel: { node: duel }, set };
}

// ---- the UI

export function createUI(root, handlers = {}) {
  const call = (name, ...args) => {
    if (typeof handlers[name] === 'function') handlers[name](...args);
  };
  const clock = { time: 0 }; // the last tick time, so a preview animation can start at the moment its chip is clicked
  const pictures = createPictures();
  const title = buildTitle(call, pictures);
  const classSelect = buildClassSelect(call, clock, pictures);
  const training = buildTraining(call);
  const online = buildOnline(call);
  const screens = { title, classSelect, training, queue: online.queue, duel: online.duel };
  let current = null;
  root.append(...Object.values(screens).map(screen => screen.node));

  function show(screen, params = {}) {
    current = screen;
    for (const [id, part] of Object.entries(screens)) part.node.toggleAttribute('hidden', id !== screen);
    if (screen === 'title') title.setModes(params.modes || []);
    if (screen === 'classSelect') classSelect.open(params);
    else classSelect.banner.remove();
  }

  // Draws only the previews of the screen that is visible.
  function tick(time) {
    clock.time = time;
    for (const preview of screens[current]?.previews ?? []) drawPreview(preview, time);
    if (current === 'title' || current === 'classSelect') pictures.step();
  }

  // The arena the player has chosen (SPEC 7.9): both menus show it.
  function setArena(id) {
    title.setArena(id);
    classSelect.setArena(id);
  }

  return {
    show, setTraining: training.set, tick, setArena,
    setBanner: classSelect.setBanner,
    setOnline: view => online.set(view, current),
  };
}
