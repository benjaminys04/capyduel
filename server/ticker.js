// Aim at the original grid. A late wake-up is one call, since the arena catches up itself.
export function createTicker({ now = () => Date.now(), set = setTimeout, clear = clearTimeout } = {}) {
  let active = null;

  function run(period, fn) {
    if (active && active.period === period) {
      active.fn = fn;
      return;
    }
    if (active?.timer != null) clear(active.timer);
    if (period === null) {
      active = null;
      return;
    }

    const start = now();
    const schedule = { period, fn, timer: null };
    active = schedule;
    let n = 1;

    function arm() {
      const due = start + n * period;
      schedule.timer = set(fire, Math.max(0, Math.ceil(due - now())));
    }

    function fire() {
      schedule.timer = null;
      try {
        schedule.fn(now());
      } finally {
        // The callback can stop or restart the schedule, even at the original period.
        if (active === schedule) {
          const time = now();
          n = Math.max(n + 1, Math.ceil((time - start) / period));
          if (start + n * period <= time) n++;
          arm();
        }
      }
    }
    arm();
  }

  return { run, get period() { return active?.period ?? null; } };
}
