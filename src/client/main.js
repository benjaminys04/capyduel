import { CONFIG } from '../config.js';
import { createStage } from './stage.js';
import { cleanName, parseInvite } from '../net/protocol.js';
import { addresses } from './net.js';
import { createOnline } from './online.js';
import { createInput, isNameField } from './input.js';
import { createUI } from './screens.js';
import { startTraining } from './training.js';
import { createRenderer } from './renderer.js';
import { installDebug } from './debug.js';

const modes = [{
  id: 'training', label: 'Training Arena', blurb: 'Practice on a wooden dummy and see your damage.',
}, {
  id: 'friend', label: 'Play a Friend', blurb: 'Open an arena and send your friend the link.',
}, {
  id: 'quick', label: 'Quick Match', blurb: 'Duel the next player who is waiting.',
}];
const dt = 1 / CONFIG.tickRate;

function read(key) {
  try { return localStorage.getItem('capyduel.' + key); } catch { return null; }
}

function save(key, value) {
  try { localStorage.setItem('capyduel.' + key, value); } catch {}
}

function dropInvitation() {
  try {
    const params = new URLSearchParams(location.search);
    for (const key of [...params.keys()]) if (key.toLowerCase() === 'room') params.delete(key);
    const path = location.protocol === 'file:' ? location.pathname : '/';
    history.replaceState(null, '', path + (params.size ? '?' + params : ''));
  } catch {}
}

async function boot() {
  const pageTitle = document.title;
  await Promise.race([
    document.fonts.load('600 16px Fredoka').catch(() => {}),
    new Promise(resolve => setTimeout(resolve, 1000)),
  ]);

  const canvas = document.getElementById('world');
  const root = document.getElementById('ui');
  const stage = createStage(document.getElementById('stage'), canvas, root);
  const renderer = createRenderer(stage, canvas);
  let screen, game;
  const stored = read('class');
  let classId = Object.hasOwn(CONFIG.classes, stored) ? stored : 'knight';
  let name = cleanName(read('name'));
  let modeId;
  let accumulator = dt / 4;
  let screenChangedAt;
  let time = 0;
  let previous = null;
  let request;

  const input = createInput(stage, canvas, () => screen === 'training' || (screen === 'duel' && online.playing));
  const debug = installDebug(stage, renderer.tags, () => online, input.touch);
  const online = createOnline({
    input, debug, inviteOrigin: addresses(location).invite,
    blocked: () => { stage.checkSize(); return input.touch.rotate; },
    show(id) { if (id === 'title') title(); else show(id); },
    banner(status, host) { ui.setBanner(status, host); },
    notify(waiting) { document.title = waiting ? 'Your friend is here! · Capy Duel' : pageTitle; },
  });

  function choose(id) {
    classId = id;
    save('class', classId);
  }

  const ui = createUI(root, {
    onMode(id) {
      modeId = id;
      selectClass();
    },
    onClass: choose,
    onName(value) {
      name = value;
      save('name', name);
    },
    onStart() {
      if (modeId === 'training') show('training', { classId });
      else {
        if (modeId === 'invited' && online.opensNew()) {
          dropInvitation();
          modeId = 'friend';
        }
        online.start(modeId, { classId, name });
      }
    },
    onLeave: online.leave,
    onQueue: online.queue,
    onRematch: online.rematch,
    onNextClass(id) { choose(id); online.pick(id); },
    onBack: title,
    onDummyArmor(armor) { game.setArmor(armor); },
    onChangeClass: selectClass,
    onMenu: title,
  });

  function show(id, params) {
    input.reset();
    accumulator = dt / 4;
    screenChangedAt = performance.now();
    screen = id;
    if (id === 'training') game = startTraining(classId, input, debug, name);
    else if (id === 'duel' || id === 'queue') game = online;
    else game = null;
    debug.changeScreen(id, game);
    ui.show(id, params);
    if (game) updateView();
  }

  function updateView() {
    const view = game.view();
    if (screen === 'training') ui.setTraining(view);
    else ui.setOnline(view);
    return view.me?.classId ?? classId;
  }

  function title() {
    online.close();
    if (modeId === 'invited') dropInvitation();
    modeId = null;
    show('title', { modes });
  }

  function selectClass() {
    show('classSelect', { modeId, classId, name });
  }

  window.addEventListener('click', event => {
    if (event.detail > 1 && performance.now() - screenChangedAt < 500) {
      event.stopPropagation();
      event.preventDefault();
    }
  }, true);

  window.addEventListener('keydown', event => {
    if (event.repeat) return;
    if (isNameField(event)) {
      if (event.code === 'Escape') event.target.blur();
      return;
    }
    if (event.code === 'Escape') {
      if (screen === 'training') selectClass();
      else if (screen === 'classSelect' || screen === 'queue') title();
      else if (screen === 'duel') online.leave();
    } else if (screen === 'training' && !event.metaKey && !event.ctrlKey && !event.altKey &&
      (event.code === 'KeyT' || event.key === 't' || event.key === 'T')) {
      game.toggleArmor();
    }
  });

  function frame(now) {
    if (document.hidden) return;
    const start = performance.now();
    request = requestAnimationFrame(frame);
    if (!input.touch.rotate) online.recheck();
    const interval = previous === null ? null : now - previous;
    previous = now;
    const elapsed = Math.min((interval ?? 0) / 1000, 0.1);
    time += elapsed;

    let localClass = classId;
    let rollReady = false;
    if (game) {
      accumulator += elapsed;
      for (let i = 0; i < 5 && accumulator >= dt; i++) {
        game.advance();
        accumulator -= dt;
      }
      if (accumulator >= dt) accumulator = dt / 4;
      const alpha = accumulator / dt;
      const items = game.sample(time, alpha);
      const me = items.find(item => item.local)?.body;
      rollReady = Boolean(me?.alive && game.state && !game.state.countdownLeft && !game.state.result &&
        !me.roll.active && !me.rollCooldownLeft && (game !== online || online.playing));
      renderer.draw(time, items, game.effects, alpha);
      localClass = updateView();
    } else {
      renderer.draw(time);
    }
    input.touch.update({ weapon: CONFIG.classes[localClass].weapon.toLowerCase(), rollReady });
    ui.tick(time);
    debug.frame(interval, performance.now() - start);
  }

  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(request);
    previous = null;
    if (document.hidden) input.release();
    else request = requestAnimationFrame(frame);
    online.visibility();
  });

  let code;
  try { code = parseInvite(location); } catch {} // An invalid percent escape is not an invite.
  if (code) {
    modeId = 'invited';
    selectClass();
    online.watch(code);
  } else title();
  if (!document.hidden) request = requestAnimationFrame(frame);
}

if (!window.__capyOld) boot();
