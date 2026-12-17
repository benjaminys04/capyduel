import { clamp, magnitude, wrap } from '../../src/core/math.js';
import { neutralInput } from '../../src/core/sim.js';

export const skills = {
  novice:  { reaction: 20, distance: 16, aim: 0.25, lapse: 0.12 },
  average: { reaction: 15, distance: 9, aim: 0.12, lapse: 0.06 },
  expert:  { reaction: 11, distance: 4, aim: 0.05, lapse: 0.02 },
};

// Mix 32-bit words, then use a Weyl sequence with a bijective integer finalizer.
export function mix(x) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

export function random(seed) {
  return () => (mix(seed = (seed + 0x9e3779b9) >>> 0) + 0.5) / 2 ** 32;
}

// All traits are fractions in [0,1]. The same starting policy and bounds for both sides.
export const baseline = {
  range: 0.4, swing: 0.55, lead: 0.65, press: 0.45, bait: 0.4, punish: 0.8,
  disengage: 0.2, guard: 0.7, turn: 0.45, push: 0.8, away: 0.2, through: 0.8,
  close: 0.2, side: 0.15, reserve: 0.45, commit: 0.65, respect: 0.6,
  health: 0.35, clock: 0.8,
};

export function distances(p, config, classId, otherClass) {
  const { radius } = config.fighter;
  const reach = config.kits[classId].swing.reach + radius;
  const threat = config.kits[otherClass].swing.reach + radius;
  return {
    reach, threat,
    range: 2 * radius + p.range * (Math.max(reach, threat) - radius),
    swing: reach * (0.68 + 0.58 * p.swing),
    guard: radius + reach * p.guard,
  };
}

// Only public observations go into the delay line. No inputs or queues.
export function observe(f, view = {}) {
  view.x = f.x;
  view.y = f.y;
  view.vx = f.vx;
  view.vy = f.vy;
  view.health = f.health;
  view.armor = f.armor;
  view.phase = f.swing.phase;
  view.elapsed = f.swing.elapsed;
  view.rolling = f.roll.active;
  view.streak = f.streak;
  view.pushed = !!f.knockback;
  return view;
}

export function player(me, otherClass, p, skill, config, seed) {
  const rng = random(seed);
  const kit = config.kits[me.classId];
  const enemy = config.kits[otherClass];
  const { range, swing, guard, reach, threat } = distances(p, config, me.classId, otherClass);
  const enemyHorizon = enemy.swing.windup;
  const enemyFactor = enemy.swing.moveFactor;
  const { grassRadius } = config.arena;
  const { tickRate } = config;
  const { moveSpeed, radius, windupTicks, swingMoveFactor } = me;
  // What each side started with: health and armor together (SPEC 2.4).
  const full = me.maxHealth + me.maxArmor;
  const foeFull = config.classes[otherClass].maxHealth + config.classes[otherClass].armor;
  const hold = Math.round(skill.reaction / 3);
  const horizon = windupTicks / tickRate;
  const spin = rng() < 0.5 ? -1 : 1;
  const frame = neutralInput();
  let next = 0;
  let purpose = null;

  function decide(tick, t, foe) {
    next = tick + hold + Math.floor(rng() * hold);
    frame.roll = false;
    frame.attack = false;
    purpose = null;
    if (rng() < skill.lapse) {
      // Keep walking with stale aim, freeze, or swing without checking.
      const mistake = rng();
      if (mistake < 1 / 3) frame.moveX = frame.moveY = 0;
      else if (mistake > 2 / 3) frame.attack = true;
      return;
    }

    // Box-Muller gives independent range and aim errors per decision.
    const z = Math.sqrt(-2 * Math.log(rng()));
    const u = 2 * Math.PI * rng();
    const noise = skill.aim * z * Math.sin(u);
    const speed = magnitude(foe.vx, foe.vy);
    const projection = p.lead * Math.min(1, moveSpeed / (speed || 1)) * skill.reaction / tickRate;
    const x = foe.x + projection * foe.vx;
    const y = foe.y + projection * foe.vy;
    const dx = x - me.x, dy = y - me.y;
    const d = magnitude(dx, dy);
    const gap = Math.max(0, d + skill.distance * z * Math.cos(u));
    const aim = d ? Math.atan2(dy, dx) : me.aim;
    const ax = Math.cos(aim), ay = Math.sin(aim);
    const radial = clamp(ax * foe.vx + ay * foe.vy, -moveSpeed, moveSpeed);
    const shore = grassRadius - magnitude(me.x, me.y);
    const near = shore < guard;
    const pinned = grassRadius - magnitude(x, y) < guard && ax * x + ay * y > 0;
    const charged = kit.combo && me.streak + 1 === kit.combo.hits;
    const alert = enemy.combo && foe.streak + 1 === enemy.combo.hits;
    const recoveredSoon = (foe.elapsed + skill.reaction + hold) / tickRate >= enemy.swing.cooldown;
    const open = (foe.elapsed + skill.reaction) / tickRate >= enemy.swing.windup + enemy.swing.active;
    const safe = foe.phase !== 'ready' && open && !recoveredSoon;
    const danger = !foe.rolling && !safe && gap < threat + moveSpeed * enemyFactor * enemyHorizon + radius * 0.5;
    const hurt = !!me.knockback || me.hitReactLeft > 0;
    const retreat = (hurt && rng() < p.disengage) || (danger && rng() < (alert ? p.respect : p.bait));
    // Who is ahead is read as the time limit reads it: by the share of health and armor each has left.
    const behind = (foe.health + foe.armor) / foeFull - (me.health + me.armor) / full;
    const urgency = Math.sign(behind) * (p.health * Math.abs(behind) + p.clock * t ** 4);
    const chase = !retreat && (rng() < p.press + urgency || (safe && rng() < p.punish)
      || (pinned && rng() < p.push) || (charged && rng() < p.commit));
    const goal = chase ? 2 * radius : retreat ? threat + radius : range - urgency * radius;
    let forward = clamp((gap - goal) / radius, -1, 1);
    if (chase) forward = 1;
    // Orbit toward the centre side of the line of attack.
    const lateral = me.x * ay - me.y * ax;
    const sideways = p.turn * clamp(lateral / radius + spin * 0.45, -1, 1);
    const inward = near ? p.guard * (1 + (guard - shore) / radius) : 0;
    let mx = ax * forward - ay * sideways - inward * me.x / grassRadius;
    let my = ay * forward + ax * sideways - inward * me.y / grassRadius;
    const norm = Math.max(1, magnitude(mx, my));
    frame.moveX = mx / norm;
    frame.moveY = my / norm;
    frame.aim = wrap(aim + noise);

    // Anticipate movement through our own windup at this kit's swing speed.
    const closing = moveSpeed * swingMoveFactor * forward - p.lead * radial;
    const threshold = swing + horizon * closing;
    frame.attack = p.swing === 1 || (p.swing > 0 && gap <= threshold && (!retreat || gap < threshold - radius));
    if (me.roll.active || me.rollCooldownLeft || me.knockback ||
        me.swing.phase === 'windup' || me.swing.phase === 'active') return;
    if (rng() < p.reserve && !near && !danger && !alert) return;
    let angle = aim;
    if (near && ax * me.x + ay * me.y < 0 && gap < kit.roll.distance && rng() < p.through) {
      purpose = 'through';
    } else if (danger && rng() < p.side) {
      purpose = 'side';
      angle += (Math.sign(lateral) || spin) * Math.PI / 2;
    } else if (danger && !near && rng() < p.away) {
      purpose = 'away';
      angle += Math.PI;
    } else if (!retreat && gap > reach && gap < reach + kit.roll.distance && rng() < p.close) {
      purpose = 'close';
    }
    if (purpose) {
      frame.roll = true;
      frame.attack = false;
      frame.aim = wrap(angle + noise);
    }
  }

  return {
    input(tick, limit, foe) {
      if (tick >= next) decide(tick, tick / limit, foe);
      else frame.roll = false;
      return frame;
    },
    get purpose() { return purpose; },
  };
}
