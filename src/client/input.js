import { createTouchControls } from './touch.js';
import { createRollLatch } from './roll.js';

const controls = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight',
]);

export function isNameField(event) {
  return event.target?.dataset?.testid === 'input-name';
}

export function createInput(stage, canvas, playing = () => true) {
  const keys = new Set();
  const roll = createRollLatch();
  let held = false;
  let pressed = false;
  let pointer = null;
  let firstPress = true;
  let resetAt = performance.now();
  let clientX, clientY;

  function clearKeyboard() {
    keys.clear();
    roll.end('ShiftLeft');
    roll.end('ShiftRight');
  }

  function releaseKeys() {
    clearKeyboard();
    roll.clear();
    held = pressed = false;
  }

  const touch = createTouchControls({
    canvas, playing,
    onModeChange() {
      releaseKeys();
      pointer = null;
    },
  });

  function release() {
    releaseKeys();
    touch.release();
  }

  function reset() {
    releaseKeys();
    pointer = null;
    firstPress = true;
    resetAt = performance.now();
    touch.reset();
  }

  function keydown(event) {
    if (isNameField(event)) return;
    if (event.key === 'Meta' || event.key === 'OS') return clearKeyboard();
    const { code } = event;
    if (!controls.has(code)) return;
    if (!event.repeat && !event.metaKey) touch.useKeys();
    // Allow native keyboard activation of focused menu buttons.
    if (code === 'Space' && !playing() && event.target !== document.body) return;
    if (code === 'Space' || code.startsWith('Arrow')) event.preventDefault();
    if (event.repeat || event.metaKey) return;
    if (code.startsWith('Shift')) {
      if (playing()) roll.press(code);
      return;
    }
    keys.add(code);
    if (code === 'Space') pressed = true;
  }

  function keyup(event) {
    if (isNameField(event)) return;
    if (event.key === 'Meta' || event.key === 'OS') return clearKeyboard();
    roll.end(event.code);
    keys.delete(event.code);
  }

  function point(event) {
    clientX = event.clientX;
    clientY = event.clientY;
    pointer = stage.toWorld(clientX, clientY);
  }

  function move(event) {
    if (touch.ghost(event) || touch.mode === 'touch') return;
    if (held && (event.buttons & 1) === 0) held = false;
    if (!(event.buttons & 2)) roll.end('right');
    point(event);
  }

  function down(event) {
    const { target } = event;
    if (target !== canvas && target !== document.body && target !== document.documentElement) return;
    if (touch.ghost(event)) return;
    touch.useKeys();
    if (event.button === 2 && playing()) {
      point(event);
      roll.press('right');
      return;
    }
    if (event.button !== 0) return;
    // Always drop the first continuation, even after the double-click window.
    if (resetAt !== null && event.detail > 1 && (firstPress || performance.now() - resetAt < 500)) {
      firstPress = false;
      return;
    }
    resetAt = null;
    point(event);
    held = pressed = true;
  }

  function up(event) {
    if (touch.ghost(event) || touch.mode === 'touch') return;
    if (event.button === 0) held = false;
    if (event.button === 2) roll.end('right');
  }

  function frame(originX, originY, fallbackAim, target) {
    if (touch.mode === 'touch') return touch.frame(originX, originY, fallbackAim, target);
    const right = keys.has('KeyD') || keys.has('ArrowRight');
    const left = keys.has('KeyA') || keys.has('ArrowLeft');
    const down = keys.has('KeyS') || keys.has('ArrowDown');
    const up = keys.has('KeyW') || keys.has('ArrowUp');
    const attack = pressed || held || keys.has('Space');
    pressed = false;

    let aim = fallbackAim;
    if (pointer) {
      const dx = pointer.x - originX;
      const dy = pointer.y - originY;
      if (Math.hypot(dx, dy) > 1e-6) aim = Math.atan2(dy, dx);
    }
    // The simulation normalises diagonals for every input source.
    return { moveX: right - left, moveY: down - up, aim, attack, roll: roll.frame() };
  }

  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  window.addEventListener('keydown', keydown, options);
  window.addEventListener('keyup', keyup, options);
  window.addEventListener('blur', release, options);
  window.addEventListener('mousemove', move, options);
  window.addEventListener('mouseup', up, options);
  window.addEventListener('mousedown', down, options);
  for (const type of ['contextmenu', 'selectstart', 'dragstart']) {
    window.addEventListener(type, event => {
      if (isNameField(event)) return;
      if (type !== 'dragstart' && event.target.closest?.('[data-testid="invite-link"]')) return;
      event.preventDefault();
    }, options);
  }
  const unsubscribe = stage.onResize(() => {
    if (pointer) pointer = stage.toWorld(clientX, clientY);
  });

  function destroy() {
    listeners.abort();
    unsubscribe();
    reset();
    touch.destroy();
  }

  return { frame, reset, release, destroy, touch };
}
