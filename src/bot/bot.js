// The computer opponent of Quick Match (SPEC 8.4). No DOM and no Node APIs in here.
//
// It plays the way a player does: it turns what it sees into input frames, and the simulation applies its
// ordinary rules to them. It sees the other fighter late (its reaction time), misjudges distance and aim a
// little, and has lapses, so it can be baited, hit and beaten. Its eyes and its feet follow the other fighter
// all the time; what it means to do changes only a few times a second. It keeps one plan for a moment at a
// time (go in, keep its distance, back off, pause), and it gives one answer to each threat, which is what
// makes it look like somebody and not like a string of coin flips.
import { CONFIG } from '../config.js';
import { clamp, magnitude, wrap } from '../core/math.js';
import { arcHit, computeDamage, createDuel, neutralInput, predictStep, splitDamage, swingTiming, ticks } from '../core/sim.js';

// Mix 32-bit words, then use a Weyl sequence with a bijective integer finalizer.
export function mix(x) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

export function random(seed) {
  return () => (mix(seed = (seed + 0x9e3779b9) >>> 0) + 0.5) / 2 ** 32;
}

// What a player can see of the other fighter, and nothing else: no inputs, no buffers, no cooldowns.
// No swing starts during a roll, so its phase and elapsed ticks can be counted from the visible start.
export function observe(fighter, view = {}) {
  view.x = fighter.x;
  view.y = fighter.y;
  view.vx = fighter.vx;
  view.vy = fighter.vy;
  view.health = fighter.health;
  view.armor = fighter.armor;
  view.phase = fighter.swing.phase;
  view.elapsed = fighter.swing.elapsed;
  view.rolling = fighter.roll.active;
  view.streak = fighter.streak;
  view.pushed = !!fighter.knockback;
  return view;
}

// The level's reaction time in ticks, and its three errors (SPEC 8.4).
export function skillOf(level, config = CONFIG) {
  const { levels } = config.computer;
  const { reaction, distance, aim, lapse, timing, rhythm } = levels[clamp(Math.round(level), 1, levels.length) - 1];
  return { reaction: ticks(reaction, config), distance, aim, lapse, timing: timing * config.tickRate, rhythm };
}

// One way of playing: every habit drawn between the two ends that the config names for it.
export function drawStyle(rng, config = CONFIG) {
  const style = {};
  for (const [habit, [low, high]] of Object.entries(config.computer.habits)) style[habit] = low + (high - low) * rng();
  return style;
}

export function createBrain(me, foeClass, style, skill, config, seed) {
  const rng = random(seed);
  const kit = config.kits[me.classId];
  const enemy = config.kits[foeClass];
  const { tickRate } = config;
  const { grassRadius } = config.arena;
  const { plans, memory, rollPause, approach, spacing, decisions, footwork } = config.computer;
  const { radius, moveSpeed, windupTicks, swingTicks, swingMoveFactor } = me;
  const reach = kit.swing.reach + radius; // how far my swing lands, centre to centre
  const threat = enemy.swing.reach + radius; // how far the other's swing lands
  const advance = moveSpeed * enemy.swing.moveFactor * enemy.swing.windup; // what the other covers while it winds up
  const edge = threat + advance + radius * spacing.edge; // inside this, a swing that starts now can land on me
  const guard = radius + reach * style.guard; // nearer to the shore than this, I mind it
  const close = 2 * radius + (reach - 2 * radius) * spacing.close; // where I stand to hit
  const spar = edge + radius * (spacing.sparScale * style.range - spacing.sparOffset); // where I stand to wait
  const hover = edge + radius * (spacing.hoverScale * style.range - spacing.hoverOffset);
  const far = edge + spacing.far * radius; // where I go to get away
  const full = me.maxHealth + me.maxArmor;
  const foeFull = config.classes[foeClass].maxHealth + config.classes[foeClass].armor;
  const hold = Math.max(decisions.minTicks, Math.round(skill.reaction / decisions.perReaction));
  const horizon = windupTicks / tickRate;
  const step = moveSpeed / tickRate; // what a fighter walks in one tick
  const { length: cycle, windup: wind, active } = swingTiming(foeClass, config);
  const lands = wind + active;
  const buffer = ticks(config.roll.inputBuffer, config);
  const pause = ticks(rollPause, config);
  const sword = me.classId === 'knight';
  const evade = ticks(approach.evade, config);
  const turnPause = ticks(approach.turnPause, config);
  const caution = Math.max(0, 1 - skill.rhythm / approach.patience);
  const tracking = style.lead * (1 - caution * (1 - approach.confidence));
  const drift = Math.sqrt(1 - memory * memory);
  const frame = neutralInput();
  frame.aim = me.aim;

  // What it has decided. Decisions change these a few times a second.
  let next = 0;
  let plan = 'spar';
  let planUntil = 0;
  let spin = rng() < 0.5 ? -1 : 1;
  let circle = 1;
  let leap = false; // this attack opens with a roll toward the other fighter
  let reads = false; // for this plan it reads the other's swings and picks its moments between them
  let answer = 'stand'; // how it meets the threat it is under: stand, step, side or away
  let goal = spar; // the distance it wants
  let turn = 1; // how much it circles
  let margin = 0; // how far inside its reach the other must be before it swings
  let trade = false; // keep attacking under pressure, even while being pushed
  let dodge = false; // save a roll for the powered hit
  let lastTurn = -turnPause;
  let walkAngle = null;
  let rush = null; // roll in if the opponent hangs back
  let stale = false; // a lapse: its hands and feet go on as they were
  let rollAim = null; // the way of a roll that is pressed and has not begun
  let rollUntil = 0;
  let rollThought = 0;
  let purpose = null;
  let wasHurt = false;
  let wasDanger = false;
  let distanceError = 0;
  let aimError = 0;
  let timingError = 0;
  let seen = Infinity;
  let seenSwing = false;
  let pursuit = 0; // how often the other fighter walks toward us, ignoring rolls and shoves
  let busy = 0; // how much of the time it has seen the other fighter swinging lately
  // What its hands and feet do, every tick.
  let forward = 0; // along the line to the other fighter: 1 toward it, -1 away
  let sideways = 0; // across that line
  let attack = false;
  // What it believes about the other fighter, refreshed every tick from what it is shown.
  let bearing = me.aim, gap = Infinity, ax = 1, ay = 0, px = 0, py = 0;
  let radial = 0; // how fast the other moves away from it along the line between them
  let impact = Infinity; // ticks to the next expected active window, if there is a beat to follow
  let from = 0; // ticks until the swing the other has begun has landed or missed (0: none on its way)
  let until = 0; // ticks until the other's next swing can land at the earliest

  function sense(foe) {
    seenSwing ||= foe.phase !== 'ready';
    // A shove quickly runs out of speed. Only lead a fighter moving under its own power.
    const speed = magnitude(foe.vx, foe.vy);
    const projection = (foe.pushed ? 0 : tracking) * Math.min(1, moveSpeed / (speed || 1)) * skill.reaction / tickRate;
    px = foe.x + projection * foe.vx;
    py = foe.y + projection * foe.vy;
    const dx = px - me.x, dy = py - me.y;
    const d = magnitude(dx, dy);
    if (d) bearing = Math.atan2(dy, dx);
    ax = Math.cos(bearing);
    ay = Math.sin(bearing);
    gap = Math.max(0, d + distanceError);
    radial = clamp(ax * foe.vx + ay * foe.vy, -moveSpeed, moveSpeed);
    // How far along the other's swing must be by now. A fighter that swings without a pause keeps its beat,
    // and a computer that reads swings counts on it; otherwise a swing it saw long ago tells it nothing.
    let elapsed = foe.phase === 'ready' ? -1 : foe.elapsed + skill.reaction + timingError;
    if (elapsed >= cycle) elapsed = (reads || dodge) && busy > approach.pressure ? elapsed % cycle : -1;
    impact = elapsed < 0 ? Infinity : elapsed <= wind ? wind - elapsed : cycle + wind - elapsed;
    from = elapsed < 0 ? 0 : Math.max(0, lands - elapsed);
    until = elapsed < 0 ? Math.max(0, wind - skill.reaction) : cycle - elapsed + wind;
  }

  function begin(kind, tick) {
    const [shortest, longest] = plans[kind];
    const factor = decisions.minPlanFactor + decisions.planSpread * style.stay;
    const seconds = (shortest + (longest - shortest) * rng()) * factor;
    plan = kind;
    planUntil = tick + Math.max(1, Math.round(seconds * tickRate));
    if (rng() < decisions.switchSide) spin = -spin;
    // Most of the time it circles; now and then it holds its ground.
    circle = rng() < style.turn ? 1 : footwork.drift * rng();
    leap = kind === 'press' && rng() < style.close;
    reads = rng() < skill.rhythm;
  }

  const shoreAt = (x, y) => grassRadius - magnitude(x, y);
  const distance = kit.roll.distance;
  const dryRadius = grassRadius - spacing.dry * radius;
  const shove = enemy.knockback.distance * (enemy.combo?.knockbackFactor ?? 1);
  const driftRoom = Math.max(shove, step * skill.reaction);

  function landingLimit() {
    // A roll away can start after an unseen shove, even before we see the first swing.
    if (seenSwing || purpose === 'away') return dryRadius - driftRoom;
    return magnitude(px - me.x, py - me.y) < 2 * radius + step ? dryRadius - radius : dryRadius;
  }

  const landing = angle => magnitude(me.x + Math.cos(angle) * distance, me.y + Math.sin(angle) * distance);

  function safeAim(angle) {
    const limit = landingLimit();
    if (landing(angle) <= limit) return angle;
    const inward = Math.atan2(-me.y, -me.x);
    const r = magnitude(me.x, me.y);
    if (!r || !distance || Math.abs(r - distance) >= limit) return inward;
    // The two circles meet at the furthest safe turns to either side of straight in.
    const cosine = (r * r + distance * distance - limit * limit) / (2 * r * distance);
    const turn = Math.acos(clamp(cosine, -1, 1));
    return wrap(inward + Math.sign(wrap(angle - inward)) * turn);
  }

  function roll(why, angle, tick) {
    const aim = wrap(angle + aimError);
    if (landing(aim) > dryRadius) return false;
    purpose = why;
    frame.roll = true;
    rollAim = aim;
    rollUntil = tick + buffer;
    rollThought = tick + pause;
    return true;
  }

  // One answer per threat: stand and trade blows, step out of reach, or roll out of the way.
  function meet(alert, cornered, ready) {
    if (cornered || rng() >= (alert ? style.respect : style.bait)) return 'stand';
    const way = rng();
    if (ready && way < style.side) return 'side';
    if (ready && way < style.side + style.away) return 'away';
    return 'step';
  }

  function decide(tick, t, foe) {
    next = tick + hold + Math.floor(rng() * hold);
    if (rollAim === null) purpose = null;
    // Its misjudgements drift: it is wrong the same way for a moment, as a person is (Box-Muller for the two draws).
    const z = Math.sqrt(-2 * Math.log(rng()));
    const u = 2 * Math.PI * rng();
    distanceError = memory * distanceError + drift * skill.distance * z * Math.cos(u);
    aimError = memory * aimError + drift * skill.aim * z * Math.sin(u);
    timingError = memory * timingError + drift * skill.timing * Math.sqrt(3) * (2 * rng() - 1);
    busy += (Number(foe.phase !== 'ready') - busy) * decisions.recent;
    sense(foe);
    stale = rng() < skill.lapse;
    if (stale) {
      // A lapse: the moment passes it by. Sometimes it freezes, sometimes it swings without looking.
      const slip = rng();
      if (slip < decisions.freeze) forward = sideways = 0;
      else if (slip > 1 - decisions.blindSwing && seen < far) attack = true;
      return;
    }

    seen = gap;
    const shore = shoreAt(me.x, me.y);
    const near = shore < guard;
    const cornered = near && ax * me.x + ay * me.y < 0; // the other stands between me and the middle
    const pinned = shoreAt(px, py) < guard && ax * px + ay * py > 0; // my hit would push it at the water
    const charged = kit.combo && me.streak + 1 === kit.combo.hits;
    const alert = enemy.combo && foe.streak + 1 === enemy.combo.hits;
    const safe = from === 0 && until > hold; // its swing has missed or hit, and it cannot swing yet
    const danger = !foe.rolling && !safe && gap < edge;
    const hurt = !!me.knockback || me.hitReactLeft > 0;
    const ready = !me.roll.active && !me.rollCooldownLeft && tick >= rollThought;
    // Who is ahead is read as the time limit reads it: by the share of health and armor each has left.
    const behind = (foe.health + foe.armor) / foeFull - (me.health + me.armor) / full;
    const push = style.health * Math.abs(behind) + style.clock * t ** decisions.clockPower;
    const urgency = behind > 0 ? push : -decisions.defendLead * push;

    // Distinguish a sustained rush from swings on the retreat. The mace needs time to finish its combo.
    if (!foe.pushed && !foe.rolling) {
      pursuit += (Number(radial < 0) - pursuit) * decisions.recent;
    }
    const pressing = busy > approach.pressure && pursuit > approach.pressure;
    const confident = reads || caution === 0;
    const commit = sword ? confident || (pressing && skill.rhythm > 0)
      : confident && (pressing || (me.streak > 0 && hurt));
    dodge = sword && commit && ready && alert;
    if (rush === null && tick > skill.reaction) rush = rng() < approach.rush;
    trade = commit && gap < far
      && (busy > approach.pressure || hurt || (gap < edge && radial < 0 && caution === 0));

    const opening = safe && (!reads || radial < 0) && gap < reach + spacing.punish * radius;
    // The plan: kept until its time is up, or until something happens that changes it.
    if (trade) {
      if (plan !== 'press' || tick >= planUntil) begin('press', tick);
    } else if (hurt && !wasHurt && !cornered && rng() < (alert ? style.respect : style.flinch)) begin('reset', tick);
    else if (plan !== 'press' && opening && rng() < style.punish) begin('press', tick);
    else if (plan !== 'press' && pinned && rng() < style.push) begin('press', tick);
    else if (plan !== 'press' && charged && rng() < style.commit) begin('press', tick);
    else if (plan !== 'press' && cornered && gap < edge && rng() < style.fight) begin('press', tick);
    else if (tick >= planUntil || (plan === 'rest' && danger)) {
      if (plan !== 'rest' && !danger && rng() < style.rest) begin('rest', tick);
      // Against a fighter that never stops swinging, one that reads swings would rather pick its moments than brawl.
      else {
        const chance = (style.press + urgency) * (1 - busy * skill.rhythm * style.read);
        begin(rng() < clamp(chance, decisions.minPress, decisions.maxPress) ? 'press' : 'spar', tick);
      }
    }
    const timed = plan === 'spar' && reads;
    if (timed || !danger) answer = 'stand';
    else if (!wasDanger || (hurt && !wasHurt)) answer = meet(alert, cornered, ready);
    wasHurt = hurt;
    wasDanger = danger;

    const retreat = answer !== 'stand' && (plan !== 'press' || alert);
    if (retreat) goal = threat + spacing.retreat * radius;
    else if (plan === 'press') goal = close;
    else if (plan === 'reset') goal = far;
    else goal = timed ? hover : spar - urgency * radius;
    turn = plan === 'rest' && !retreat ? 0 : plan === 'press' && !retreat ? footwork.press : circle;
    const going = plan === 'press' || timed || (safe && gap < reach + spacing.opening * radius);
    margin = radius * ((going ? spacing.eager : spacing.careful) - style.eager);
    margin += approach.caution * caution * Math.min(1, busy / approach.pressure);
    if (charged && !pinned) margin = Math.max(margin, radius * spacing.charged); // the big hit is not thrown at air

    if (ready) {
      // Treat a lead of at most one hit as even while the two health estimates catch up.
      const losing = (foe.health + foe.armor) * full > (me.health + me.armor + me.baseDamage) * foeFull;
      considerRoll(tick, cornered, retreat, losing);
    }
  }

  function considerRoll(tick, cornered, retreat, losing) {
    const inside = Math.sign(me.x * ay - me.y * ax) || spin;
    const flank = sword ? bearing : bearing + inside * approach.flank;
    const risky = tick <= skill.reaction || busy >= decisions.recent;
    const canLeap = !risky || (!reads && caution > 0);
    if (rush && !me.roll.count && !busy && radial >= 0 && gap > reach && gap < reach + distance
      && roll('close', flank, tick)) return;
    if (dodge) return; // act() times the roll against the expected hit
    if (trade) {
      // A roll can give up the next swing. Keep the lead, or save the roll for the charged hit.
      if (!cornered && (enemy.combo || !losing)) return;
      if (gap < reach && (until <= evade || from > 0)) {
        if (gap < distance && roll('through', bearing, tick)) return;
        roll('away', bearing + Math.PI, tick);
      }
      return;
    }
    if (cornered && gap < distance && rng() < style.through) roll('through', bearing, tick);
    else if (answer === 'side') {
      const first = bearing + inside * Math.PI / 2;
      if (!roll('side', first, tick)) roll('side', first + Math.PI, tick);
      answer = 'step';
    } else if (answer === 'away') {
      roll('away', bearing + Math.PI, tick);
      answer = 'step';
    } else if (leap && canLeap && plan === 'press' && !retreat && gap > reach && gap < reach + distance) {
      leap = false;
      roll('close', bearing, tick);
    }
  }

  // Whether the other will be inside its reach by the time a swing that starts now arrives. Both keep moving meanwhile.
  function inReach() {
    const lead = horizon * (moveSpeed * swingMoveFactor * forward - style.lead * radial);
    const closingLead = sword ? approach.swordLead : approach.maceLead;
    const maxLead = radial >= 0 ? approach.chaseLead : closingLead;
    return gap <= reach + Math.min(maxLead, lead - margin);
  }

  // Walk to a distance and hold it. The dead band is wider for starting than for stopping, so it does not dither.
  function keep(distance) {
    const error = gap - distance;
    return Math.abs(error) < radius * (forward ? spacing.stop : spacing.start) ? 0 : Math.sign(error);
  }

  // The push eases out. The steps still to come sum to a fraction of its original distance.
  function remainingPush(push) {
    if (!push) return 0;
    const left = push.total - push.k;
    return push.distance * left * (left + 1) / (push.total * (push.total + 1));
  }

  // Avoid committing to a windup that would lock us out of rolling through the third hit.
  function breakCombo(tick) {
    attack = false;
    if (impact > evade) return;
    dodge = false;
    if (gap < reach && roll('through', bearing, tick)) return;
    if (!roll('away', bearing + Math.PI, tick)) roll('side', bearing + spin * Math.PI / 2, tick);
  }

  // Its hands and feet, every tick: they carry out what it has decided, on what it sees now.
  function act(tick) {
    const swinging = me.swing.phase === 'windup' || me.swing.phase === 'active';
    const closing = Math.max(footwork.minClosing, step * (swinging ? swingMoveFactor : 1) - radial / tickRate); // wu a tick, walking in
    const entry = Math.max(0, gap - threat) / closing; // ticks until it is inside the other's reach
    if (trade) {
      forward = 1;
      const recoil = approach.recoil * remainingPush(me.knockback);
      attack = sword ? gap + recoil <= reach + approach.swordLead - margin : inReach();
    } else if (plan === 'rest' && answer === 'stand') {
      forward = 0;
      attack = gap < reach - spacing.rest * radius; // at rest it swings only at somebody who walks into it
    } else if (plan === 'spar' && reads && answer === 'stand') {
      // Picking its moments: it waits just outside the other's reach, steps in when the other's swing has
      // landed or missed, hits, and is out again before the next one can land.
      const mine = me.swing.phase === 'ready' ? 0 : swingTicks - me.swing.elapsed; // ticks until it can swing again
      const hit = Math.max(mine + windupTicks + 1, (gap - reach + margin) / closing);
      if (swinging) {
        forward = gap > reach - margin - footwork.follow ? 1 : 0; // its swing is on its way: it sees the swing through
      } else if (entry >= from - footwork.entrySlack && hit + footwork.hitBuffer <= until) {
        forward = gap > reach - margin - footwork.enter ? 1 : 0;
        attack = inReach();
      } else {
        forward = keep(goal);
        // Too late to get out: it trades the blow.
        attack = gap < threat && (threat - gap) / Math.max(footwork.minEscape, step + radial / tickRate) > until && inReach();
      }
    } else {
      forward = keep(goal);
      // It does not walk into a swing that is on its way, when it reads swings: it waits a moment at the edge.
      if (reads && forward > 0 && gap > threat && entry < from) forward = 0;
      attack = inReach();
    }
    // Once the mace is committed, close the last stretch even if the plan has changed.
    if (!sword && swinging && seenSwing && gap > reach - margin - footwork.follow) forward = 1;
    if (!trade && sword && reads && radial < 0 && forward > 0) attack ||= gap <= reach + approach.swordLead - margin;
    if (dodge && impact <= evade + windupTicks + me.activeTicks && gap < edge) breakCombo(tick);
    // Circle toward the middle. In recovery, leave room for individual circling habits.
    const orbit = trade && me.swing.phase === 'recover' ? style.turn : turn;
    sideways = orbit * clamp((me.x * ay - me.y * ax) / radius + spin * footwork.circle, -1, 1);
  }

  function steer(tick) {
    if (!stale) act(tick);
    const shore = shoreAt(me.x, me.y);
    const inward = shore < guard ? style.guard * (1 + (guard - shore) / radius) : 0;
    const mx = ax * forward - ay * sideways - inward * me.x / grassRadius;
    const my = ay * forward + ax * sideways - inward * me.y / grassRadius;
    const length = magnitude(mx, my);
    // A player walks or stands: there is no half pace on a keyboard.
    const pace = length > footwork.deadZone ? 1 / length : 0;
    const heading = Math.atan2(my, mx);
    const reverse = pace && walkAngle !== null && Math.abs(wrap(heading - walkAngle)) > Math.PI / 2;
    if (!reverse || tick - lastTurn >= turnPause) {
      if (reverse) lastTurn = tick;
      if (pace) walkAngle = heading;
      frame.moveX = mx * pace;
      frame.moveY = my * pace;
    }
    // A roll goes the way the fighter aims when it begins, so the aim is held until a pressed roll has begun.
    if (tick >= rollUntil) rollAim = null;
    const pending = rollAim !== null && !me.roll.active && !me.rollCooldownLeft;
    if (pending) rollAim = safeAim(rollAim);
    // A hit we haven't seen may have delayed the start. Keep sending the aim until the press expires.
    frame.aim = rollAim ?? wrap(bearing + aimError);
    // Keep a sword press out of the input buffer so a late roll decision can still change the entry.
    const canStart = me.swing.phase === 'ready' || me.swing.elapsed + 1 >= swingTicks;
    frame.attack = attack && !pending && (!sword || canStart);
  }

  return {
    // tick: ticks since "Fight!"; limit: the ticks a fight may last; foe: what it sees of the other fighter.
    input(tick, limit, foe) {
      frame.roll = false;
      if (tick >= next) decide(tick, tick / limit, foe);
      else sense(foe);
      steer(tick);
      return frame;
    },
    get purpose() { return purpose; },
    get plan() { return plan; },
  };
}

// Keep separate storage for the parts a step can replace as well as the parts it changes in place.
function snapshot(fighter) {
  return { fighter, swing: fighter.swing, hits: fighter.swing.hitIds, roll: fighter.roll, push: {} };
}

function copyFighter(to, from) {
  const { fighter, swing, hits, roll, push } = to;
  Object.assign(fighter, from);
  fighter.swing = Object.assign(swing, from.swing);
  swing.hitIds = hits;
  hits.length = from.swing.hitIds.length;
  for (let i = 0; i < hits.length; i++) hits[i] = from.swing.hitIds[i];
  fighter.roll = Object.assign(roll, from.roll);
  fighter.knockback = from.knockback && Object.assign(push, from.knockback);
}

// A rolling ghost is no obstacle. A shove soon stops, so don't extend it into a walk.
function placeGhost(ghost, walk, view) {
  ghost.x = view.x;
  ghost.y = view.y;
  ghost.vx = ghost.vy = 0;
  ghost.moving = false;
  ghost.alive = !view.rolling;
  walk.moveX = view.pushed ? 0 : view.vx / ghost.moveSpeed;
  walk.moveY = view.pushed ? 0 : view.vy / ghost.moveSpeed;
}

// Apply one expected hit to the private replay. The next delayed snapshot replaces this guess.
function expectHit(me, ghost, view, config) {
  const { knockback, combo } = config.kits[ghost.classId];
  const powered = combo && view.streak + 1 === combo.hits;
  const damage = computeDamage(ghost.baseDamage, powered ? combo.damageFactor : 1);
  const { absorbed, through } = splitDamage(me.armor, damage);
  me.armor -= absorbed;
  me.health = Math.max(0, me.health - through);
  me.hitReactLeft = ticks(config.hit.reactTime, config);
  if (me.roll.active) {
    me.roll.active = false;
    me.roll.elapsed = 0;
    me.rollCooldownLeft = ticks(config.kits[me.classId].roll.cooldown, config);
  }
  const angle = Math.atan2(me.y - ghost.y, me.x - ghost.x);
  me.knockback = {
    dirX: Math.cos(angle), dirY: Math.sin(angle), k: 0, total: ticks(knockback.time, config),
    distance: knockback.distance * (powered ? combo.knockbackFactor : 1),
  };
}

// Both seats are seen late. Only our own commands since then are known.
export function createController(state, id, style, skill, config, seed) {
  const me = state.fighters[id];
  const foe = state.fighters[1 - id];
  const fighters = state.fighters.map(({ classId }) => ({ classId }));
  const world = createDuel({ fighters, countdown: 0 }, config);
  const belief = snapshot(world.fighters[id]);
  const ghost = world.fighters[1 - id];
  const inputs = [neutralInput(), neutralInput()];
  const brain = createBrain(belief.fighter, ghost.classId, style, skill, config, seed);
  const limit = ticks(config.duel.timeLimit, config);
  const history = Array.from({ length: skill.reaction }, () => ({
    self: snapshot(structuredClone(belief.fighter)), view: {}, input: neutralInput(),
  }));
  const idle = neutralInput();
  const end = ghost.windupTicks + ghost.activeTicks;
  const hitTime = ticks(config.hit.reactTime, config);
  let landed = false;
  let tick = 0;

  function frame() {
    if (state.countdownLeft > 1 || state.result || !me.alive) return idle;
    const slot = history[tick % history.length];
    const start = Math.max(0, tick - history.length);
    const base = history[start % history.length];
    // Until the ring fills, replay from the opening positions.
    if (!tick) {
      copyFighter(base.self, me);
      observe(foe, base.view);
    }
    const { view } = base;
    const self = belief.fighter;
    copyFighter(belief, base.self.fighter);
    placeGhost(ghost, inputs[1 - id], view);
    // Guess that the swing was aimed at us when it started. Only a confirmed hit persists across replays.
    if (view.phase === 'windup' && !view.elapsed) {
      ghost.swing.angle = Math.atan2(self.y - view.y, self.x - view.x);
      landed = false;
    }
    if (view.phase === 'active' && self.hitReactLeft === hitTime) landed = true;
    let incoming = !landed && (view.phase === 'windup' || view.phase === 'active');
    world.tick = start;
    for (let i = start; i < tick; i++) {
      inputs[id] = history[i % history.length].input;
      predictStep(world, inputs, config);
      if (incoming) {
        const elapsed = view.elapsed + i - start + 1;
        if (elapsed >= end) incoming = false;
        else if (elapsed >= ghost.windupTicks && arcHit(ghost, self, config)) {
          expectHit(self, ghost, view, config);
          incoming = false;
        }
      }
    }
    const input = brain.input(tick, limit, view);
    if (tick) {
      copyFighter(slot.self, me);
      observe(foe, slot.view);
    }
    Object.assign(slot.input, input);
    tick++;
    return input;
  }

  return { frame, get plan() { return brain.plan; }, get purpose() { return brain.purpose; } };
}

// The computer in seat `id` of a duel: call frame() once before every step of the simulation.
export function createOpponent(state, id, { level, seed = 1, style, config = CONFIG } = {}) {
  const skill = skillOf(level ?? config.computer.level.start, config);
  style ??= drawStyle(random(mix(seed)), config);
  return createController(state, id, style, skill, config, mix(seed ^ 0x51ed270b));
}
