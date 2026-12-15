// A release and re-press between ticks need a low frame between the two rising edges.
export function createRollLatch() {
  const sources = new Set();
  let presses = 0;
  let previous = false;

  function press(id) {
    if (!sources.size) presses++;
    sources.add(id);
  }

  function frame() {
    if (presses && previous) {
      previous = false;
      return false;
    }
    previous = presses > 0 || sources.size > 0;
    if (presses) presses--;
    return previous;
  }

  function clear() {
    sources.clear();
    previous = false;
    presses = 0;
  }

  return {
    press, frame, clear,
    has: id => sources.has(id),
    end: id => sources.delete(id),
    get held() { return sources.size > 0; },
  };
}
