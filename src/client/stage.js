export const STAGE = Object.freeze({ width: 1280, height: 720 });

function gridStep(density) {
  for (let step = 1; step <= 20; step++) {
    const pixels = step * density;
    if (Math.abs(pixels - Math.round(pixels)) <= 0.001) return step;
  }
  return 1;
}

export function createStage(stageEl, canvas, uiRoot) {
  const { width, height } = STAGE;
  const listeners = new Set();
  let boxWidth, boxHeight, dpr;

  function resize() {
    const fit = Math.min(window.innerWidth / width, window.innerHeight / height);
    const density = window.devicePixelRatio || 1;
    const step = gridStep(density);
    const down = value => Math.floor(value / step + 1e-9) * step;
    const w = Math.max(step, down(width * fit));
    const h = Math.max(step, down(height * fit));
    stageEl.style.left = Math.max(0, down((window.innerWidth - w) / 2)) + 'px';
    stageEl.style.top = Math.max(0, down((window.innerHeight - h) / 2)) + 'px';
    if (boxWidth !== w || boxHeight !== h) {
      boxWidth = w;
      boxHeight = h;
      stageEl.style.width = canvas.style.width = w + 'px';
      stageEl.style.height = canvas.style.height = h + 'px';
      uiRoot.style.transform = `scale(${w / width}, ${h / height})`;
    }
    dpr = Math.min(density, 2);
    const pixelWidth = Math.max(1, Math.round(w * dpr));
    const pixelHeight = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    for (const fn of listeners) fn();
  }

  // A window can move between displays without changing its CSS size.
  function watchDensity() {
    const query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    query.addEventListener('change', watchDensity, { once: true });
    resize();
  }
  window.addEventListener('resize', resize);
  watchDensity();

  return {
    get scale() { return boxWidth / width; },
    get dpr() { return dpr; },
    toWorld(clientX, clientY) {
      const r = canvas.getBoundingClientRect();
      return {
        x: ((clientX - r.left) / r.width - 0.5) * width,
        y: ((clientY - r.top) / r.height - 0.5) * height,
      };
    },
    toClient(x, y) {
      const r = canvas.getBoundingClientRect();
      return {
        x: r.left + (x / width + 0.5) * r.width,
        y: r.top + (y / height + 0.5) * r.height,
      };
    },
    applyWorldTransform(ctx) {
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, canvas.width / 2, canvas.height / 2);
    },
    onResize(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
