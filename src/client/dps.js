import { CONFIG } from '../config.js';
import { ticks } from '../core/sim.js';

// Damage per second in the Training Arena (SPEC 8.1 "Damage per second").
//
// The reading is the damage of the current string of hits on the dummy, divided by the time that string took. Every
// hit adds the time since the hit before it. The first hit of a string adds one swing of the class instead (the time
// from a swing's start to the next possible one), and so does the first hit after the dummy stood up again, so that
// the time the dummy lies broken is not held against the player. A string ends when the dummy has stood for
// `training.dps.gap` seconds without being hit; the reading stays on the screen until the next string begins.
export function createDpsMeter(classId, config = CONFIG) {
  const swing = ticks(config.kits[classId].swing.cooldown, config);
  const gap = ticks(config.training.dps.gap, config);
  let open = false; // a string is running
  let fresh = true; // the next hit is charged one swing: the first of a string, or the first since the dummy stood up
  let damage = 0; // damage of the string
  let span = 0; // ticks charged to the string
  let sinceHit = 0; // ticks the dummy has stood since the last hit
  let value = null; // damage per second, null before the first hit

  // Once per simulation tick, after step(): that tick's events, and whether the dummy was lying broken when it began.
  function advance(events, broken) {
    if (broken) fresh = true;
    else if (open && ++sinceHit > gap) open = false;
    for (const event of events) {
      if (event.type !== 'hit' || event.targetId !== 'dummy') continue;
      if (!open) {
        open = true;
        fresh = true;
        damage = 0;
        span = 0;
      }
      span += fresh ? swing : sinceHit;
      damage += event.damage;
      fresh = false;
      sinceHit = 0;
      value = damage * config.tickRate / span;
    }
  }

  return { advance, value: () => value };
}

// What the Training panel shows: one decimal, and 0 before the first hit.
export function formatDps(value) {
  return value === null || value === undefined ? '0' : value.toFixed(1);
}
