import { weaponIconMarkup } from './screens.js';
import { CONFIG } from '../config.js';
import { createRollLatch } from './roll.js';

export const TOUCH = Object.freeze({
  ring: 112, knob: 52, travel: 44, deadZone: 10, stickInset: 84, button: 96, buttonInset: 76,
  roll: 64, rollGap: 92, rollDrop: 24,
  phoneWidth: 600, tapGuard: 0.4, ghostMouse: 1, tapSlop: 10,
});

export function stickVector(dx, dy, deadZone = TOUCH.deadZone) {
  const length = Math.hypot(dx, dy);
  if (!length || length < deadZone) return { moveX: 0, moveY: 0 };
  return { moveX: dx / length || 0, moveY: dy / length || 0 };
}

export function dragRing(origin, finger, travel = TOUCH.travel) {
  const dx = finger.x - origin.x;
  const dy = finger.y - origin.y;
  const distance = Math.hypot(dx, dy);
  if (distance <= travel) return { ...origin };
  return { x: finger.x - dx / distance * travel, y: finger.y - dy / distance * travel };
}

export function clampRing(point, width, height, inset = TOUCH.travel + TOUCH.knob / 2 + 8) {
  function clamp(value, size) {
    if (size < 2 * inset) return size / 2;
    return Math.max(inset, Math.min(size - inset, value));
  }
  return { x: clamp(point.x, width), y: clamp(point.y, height) };
}

export function wantsRotate(mode, width, height) {
  return mode === 'touch' && height > width && width < TOUCH.phoneWidth;
}

export function createTouchTracker({ width, height, now = () => performance.now(), rollAim = CONFIG.roll.inputBuffer }) {
  let stick = null;
  const swings = new Set();
  const rolls = createRollLatch();
  let aimUntil = -Infinity;
  let pressed = false;
  let resetAt = -Infinity;

  function start(id, x, y, part) {
    if (part !== 'roll' && x < width / 2) {
      if (stick) return null;
      stick = { id, origin: { x, y }, dx: 0, dy: 0 };
      return 'stick';
    }
    const time = now();
    if (time - resetAt < TOUCH.tapGuard * 1000) return null;
    if (part === 'roll') {
      rolls.press(id);
      aimUntil = time + rollAim * 1000;
      return 'roll';
    }
    swings.add(id);
    pressed = true;
    return 'swing';
  }

  // Return whether the event belongs to the game, for preventDefault().
  function move(id, x, y) {
    if (stick?.id !== id) return swings.has(id) || rolls.has(id);
    stick.origin = dragRing(stick.origin, { x, y });
    stick.dx = x - stick.origin.x;
    stick.dy = y - stick.origin.y;
    return true;
  }

  function end(id) {
    if (stick?.id !== id) return swings.delete(id) || rolls.end(id);
    stick = null;
    return true;
  }

  function release() {
    stick = null;
    swings.clear();
    rolls.clear();
    aimUntil = -Infinity;
    pressed = false;
  }

  function reset() {
    release();
    resetAt = now();
  }

  function resize(w, h) {
    width = w;
    height = h;
  }

  function movement() {
    return stick ? stickVector(stick.dx, stick.dy) : { moveX: 0, moveY: 0 };
  }

  function frame(originX, originY, fallbackAim, target) {
    const { moveX, moveY } = movement();
    let aim = fallbackAim;
    if ((moveX || moveY) && now() < aimUntil) {
      aim = Math.atan2(moveY, moveX);
    } else if (target && (target.x !== originX || target.y !== originY)) {
      aim = Math.atan2(target.y - originY, target.x - originX);
    }
    const attack = pressed || swings.size > 0;
    pressed = false;
    return { moveX, moveY, aim, attack, roll: rolls.frame() };
  }

  function stickState() {
    if (!stick) return { active: false, x: null, y: null, knobX: null, knobY: null, ...movement() };
    // Only the drawing moves away from the edges. The thumb's offset stays the same.
    const { x, y } = clampRing(stick.origin, width, height);
    return { active: true, x, y, knobX: x + stick.dx, knobY: y + stick.dy, ...movement() };
  }

  return {
    start, move, end, release, reset, resize, frame,
    get stick() { return stickState(); },
    get swing() { return { held: swings.size > 0 }; },
    get roll() { return { held: rolls.held }; },
  };
}

function buildLayer() {
  function part(name) {
    const node = document.createElement('div');
    node.id = 'touch-' + name;
    node.dataset.testid = node.id;
    return node;
  }

  const layer = part('layer');
  layer.id = 'touch';
  layer.setAttribute('aria-hidden', 'true');
  layer.hidden = true;
  for (const key of ['ring', 'knob', 'stickInset', 'button', 'buttonInset', 'roll', 'rollGap', 'rollDrop']) {
    layer.style.setProperty('--' + key, TOUCH[key] + 'px');
  }

  const ring = part('stick');
  const knob = part('knob');
  ring.innerHTML = `<svg viewBox="0 0 106 106">
    <path d="M46 14l7-5 7 5 M92 46l5 7-5 7 M60 92l-7 5-7-5 M14 60l-5-7 5-7"/>
  </svg>`;
  ring.append(knob);
  const swing = part('swing');
  swing.dataset.held = 'false';
  swing.dataset.weapon = 'sword';
  swing.innerHTML = weaponIconMarkup('sword') + weaponIconMarkup('mace');
  const roll = part('roll');
  roll.dataset.held = roll.dataset.ready = 'false';
  roll.innerHTML = `<svg viewBox="0 0 32 32">
    <path d="M26 12a11 11 0 1 0 0 9M26 4v8h-8"/>
    <circle cx="15.5" cy="16" r="3.3"/>
  </svg>`;
  layer.append(ring, swing, roll);

  const rotate = part('rotate');
  rotate.hidden = true;
  rotate.setAttribute('role', 'status');
  rotate.innerHTML = `<div>
    <svg viewBox="0 0 72 72" aria-hidden="true">
      <rect x="20" y="8" width="32" height="56" rx="7"/>
      <path d="M32 15h8 M34 57h4"/>
    </svg>
    <span data-testid="touch-rotate-title">Turn your phone sideways to play</span>
    <span data-testid="touch-rotate-help">Screen not turning? Switch off rotation lock, or open this page in Safari or Chrome.</span>
  </div>`;
  document.body.append(layer, rotate);
  return { layer, ring, knob, swing, roll, rotate };
}

function centre(element) {
  const rect = element.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

// Browsers can omit the click when a second finger is down.
function createButtonTaps() {
  const pending = new Map();
  let completed = [];

  function share() {
    for (const tap of pending.values()) tap.shared = true;
  }

  function track(event, touch) {
    const { identifier, target, clientX: x, clientY: y } = touch;
    if (event.type === 'touchstart') {
      const button = target.closest?.('button');
      if (button && !button.disabled) {
        pending.set(identifier, { button, x, y, shared: event.touches.length > 1 });
      }
      return;
    }

    const tap = pending.get(identifier);
    if (!tap) return;
    const moved = Math.hypot(x - tap.x, y - tap.y) > TOUCH.tapSlop;
    if (moved || event.type !== 'touchmove') pending.delete(identifier);
    if (moved || event.type !== 'touchend' || !tap.shared) return;
    const { button } = tap;
    if (!button.isConnected || button.disabled || !button.contains(document.elementFromPoint(x, y))) return;
    if (event.cancelable) event.preventDefault();
    const now = performance.now();
    completed = completed.filter(tap => tap.until >= now);
    completed.push({ x, y, until: now + 700 });
    button.click();
  }

  function duplicate(event) {
    if (!event.isTrusted) return false;
    const now = performance.now();
    return completed.some(tap => now <= tap.until && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) <= 30);
  }

  // A click can arrive after the tap itself changed screens.
  return { share, track, duplicate, clear() { pending.clear(); } };
}

export function createTouchControls({ canvas, playing, onModeChange }) {
  const { layer, ring, knob, swing, roll, rotate } = buildLayer();
  const tracker = createTouchTracker({ width: window.innerWidth, height: window.innerHeight });
  const taps = createButtonTaps();
  let mode = window.matchMedia('(hover: none) and (pointer: coarse)').matches ? 'touch' : 'keys';
  let lastTouch = -Infinity;
  let pendingSwitch = false;
  let switchTimer, scrollTimer;
  document.documentElement.dataset.input = mode;

  function release() {
    taps.clear();
    tracker.release();
  }

  function reset() {
    taps.clear();
    tracker.reset();
  }

  function layout() {
    const { innerWidth: width, innerHeight: height } = window;
    tracker.resize(width, height);
    const upright = wantsRotate(mode, width, height);
    if (upright && rotate.hidden) release();
    rotate.hidden = !upright;
    layer.hidden = mode !== 'touch' || upright || !playing();
  }

  function setMode(next) {
    if (mode === next) return;
    clearTimeout(switchTimer);
    pendingSwitch = false;
    release();
    onModeChange?.();
    mode = next;
    document.documentElement.dataset.input = mode;
    layout();
  }

  function useKeys() {
    setMode('keys');
  }

  function ghost(event) {
    return event.sourceCapabilities?.firesTouchEvents || performance.now() - lastTouch < TOUCH.ghostMouse * 1000;
  }

  function arena(target) {
    return target === canvas || target === document.body || target === document.documentElement || layer.contains(target);
  }

  function click(event) {
    if (taps.duplicate(event)) {
      event.stopImmediatePropagation();
      if (event.cancelable) event.preventDefault();
      return;
    }
    if (pendingSwitch) setMode('touch');
  }

  function gameTouch(type, { identifier, target, clientX, clientY }) {
    if (type === 'touchstart') {
      if (!rotate.hidden || !playing() || !arena(target)) return false;
      tracker.start(identifier, clientX, clientY, roll.contains(target) ? 'roll' : undefined);
      return true;
    }
    if (type === 'touchmove') return tracker.move(identifier, clientX, clientY);
    return tracker.end(identifier);
  }

  function handleTouch(event) {
    lastTouch = performance.now();
    if (event.type === 'touchstart') {
      if (mode === 'keys') {
        // Keep the HUD in place until the browser has picked the click target.
        if (Array.from(event.changedTouches).some(touch => arena(touch.target))) setMode('touch');
        else {
          clearTimeout(switchTimer);
          pendingSwitch = true;
        }
      }
      taps.share();
    } else if (pendingSwitch && !event.touches.length) {
      switchTimer = setTimeout(() => setMode('touch'), 400);
    }
    if (mode !== 'touch') return;
    for (const touch of event.changedTouches) {
      if (gameTouch(event.type, touch)) {
        if (event.cancelable) event.preventDefault();
      } else taps.track(event, touch);
    }
  }

  function scrollHome() {
    if (mode === 'touch') window.scrollTo(0, 0);
  }

  const listeners = new AbortController();
  const { signal } = listeners;
  for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
    window.addEventListener(type, handleTouch, { passive: false, signal });
  }
  window.addEventListener('click', click, { capture: true, signal });
  window.addEventListener('gesturestart', event => {
    if (mode === 'touch' && event.cancelable) event.preventDefault();
  }, { passive: false, signal });
  window.addEventListener('focusout', event => {
    if (mode !== 'touch' || event.target?.dataset?.testid !== 'input-name') return;
    scrollHome();
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(scrollHome, 350);
  }, { signal });
  window.addEventListener('resize', () => {
    layout();
    if (document.activeElement?.dataset?.testid !== 'input-name') scrollHome();
  }, { signal });
  window.addEventListener('orientationchange', layout, { signal });
  layout();

  function update({ weapon, rollReady }) {
    const hidden = mode !== 'touch' || !rotate.hidden || !playing();
    if (layer.hidden !== hidden) layer.hidden = hidden;
    const held = String(tracker.swing.held);
    if (swing.dataset.weapon !== weapon) swing.dataset.weapon = weapon;
    if (swing.dataset.held !== held) swing.dataset.held = held;
    const rolling = String(tracker.roll.held);
    if (roll.dataset.held !== rolling) roll.dataset.held = rolling;
    if (roll.dataset.ready !== String(rollReady)) roll.dataset.ready = String(rollReady);
    if (hidden && !ring.dataset.active) return;
    const stick = tracker.stick;
    if (stick.active) {
      ring.style.left = stick.x + 'px';
      ring.style.top = stick.y + 'px';
      knob.style.left = `calc(50% + ${stick.knobX - stick.x}px)`;
      knob.style.top = `calc(50% + ${stick.knobY - stick.y}px)`;
      if (!ring.dataset.active) ring.dataset.active = 'true';
    } else if (ring.dataset.active) {
      ring.removeAttribute('style');
      knob.removeAttribute('style');
      delete ring.dataset.active;
    }
  }

  function inspect() {
    const position = element => layer.hidden ? { x: null, y: null } : centre(element);
    const pos = position(knob);
    return {
      mode, visible: !layer.hidden, rotate: !rotate.hidden,
      stick: { ...tracker.stick, ...position(ring), knobX: pos.x, knobY: pos.y },
      swing: { ...tracker.swing, ...position(swing) },
      roll: { ...tracker.roll, ready: roll.dataset.ready === 'true', ...position(roll) },
    };
  }

  function destroy() {
    listeners.abort();
    clearTimeout(switchTimer);
    clearTimeout(scrollTimer);
    release();
    layer.remove();
    rotate.remove();
    delete document.documentElement.dataset.input;
  }

  return {
    get mode() { return mode; },
    get rotate() { return !rotate.hidden; },
    useKeys, ghost, update, inspect, destroy,
    frame: tracker.frame, reset, release,
  };
}
