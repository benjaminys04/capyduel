const controls = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space',
]);

export function isNameField(event) {
  return event.target?.dataset?.testid === 'input-name';
}

export function createInput(stage, canvas, playing = () => true) {
  const keys = new Set();
  let held = false;
  let pressed = false;
  let pointer = null;
  let firstPress = true;
  let resetAt = performance.now();
  let clientX, clientY;

  function release() {
    keys.clear();
    held = pressed = false;
  }

  function reset() {
    release();
    pointer = null;
    firstPress = true;
    resetAt = performance.now();
  }

  function keydown(event) {
    if (isNameField(event)) return;
    if (event.key === 'Meta' || event.key === 'OS') return keys.clear();
    const { code } = event;
    if (!controls.has(code)) return;
    // Allow native keyboard activation of focused menu buttons.
    if (code === 'Space' && !playing() && event.target !== document.body) return;
    if (code === 'Space' || code.startsWith('Arrow')) event.preventDefault();
    if (event.repeat || event.metaKey) return;
    keys.add(code);
    if (code === 'Space') pressed = true;
  }

  function keyup(event) {
    if (isNameField(event)) return;
    if (event.key === 'Meta' || event.key === 'OS') return keys.clear();
    keys.delete(event.code);
  }

  function point(event) {
    clientX = event.clientX;
    clientY = event.clientY;
    pointer = stage.toWorld(clientX, clientY);
  }

  function move(event) {
    if (held && (event.buttons & 1) === 0) held = false;
    point(event);
  }

  function down(event) {
    if (event.button !== 0) return;
    const { target } = event;
    if (target !== canvas && target !== document.body && target !== document.documentElement) return;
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
    if (event.button === 0) held = false;
  }

  function frame(originX, originY, fallbackAim) {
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
    return { moveX: right - left, moveY: down - up, aim, attack };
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
      if (!isNameField(event)) event.preventDefault();
    }, options);
  }
  const unsubscribe = stage.onResize(() => {
    if (pointer) pointer = stage.toWorld(clientX, clientY);
  });

  function destroy() {
    listeners.abort();
    unsubscribe();
    reset();
  }

  return { frame, reset, release, destroy };
}
