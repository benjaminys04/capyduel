import { CONFIG } from '../config.js';
import { clamp } from '../core/math.js';
import { ticks } from '../core/sim.js';
import { STYLE } from '../render/style.js';

const plungeTicks = ticks(CONFIG.water.plungeTime);
const flashTicks = ticks(CONFIG.hit.flashTime);
const reactTicks = ticks(CONFIG.hit.reactTime);
const defeatTicks = ticks(STYLE.anim.defeatTime);
const resetTicks = ticks(CONFIG.training.dummy.resetDelay);
const wobbleTicks = ticks(STYLE.anim.dummyWobbleTime);
const breakTicks = ticks(STYLE.anim.dummyBreakTime);
const spawnTicks = ticks(STYLE.anim.dummySpawnTime);
const moveStep = 1 / (0.1 * CONFIG.tickRate);
const liftStep = 1 / (0.15 * CONFIG.tickRate);

function swingPose(fighter, alpha, result) {
  const { swing, windupTicks, activeTicks, swingTicks } = fighter;
  if (swing.phase === 'ready') return null;
  let start = 0;
  let length = windupTicks;
  if (swing.phase === 'active') {
    start = windupTicks;
    length = activeTicks;
  } else if (swing.phase === 'recover') {
    start = windupTicks + activeTicks;
    length = swingTicks - start;
  }
  result.phase = swing.phase;
  result.t = clamp((swing.elapsed - start + alpha) / length);
  result.angle = swing.angle;
  return result;
}

function fighterPose(item, tick, alpha) {
  const { body, pose } = item;
  pose.aim = body.aim;
  pose.move = item.previousMove + alpha * (item.move - item.previousMove);
  pose.walkCycle = (item.cycle + alpha * item.stride) % 1;
  pose.swing = swingPose(body, alpha, item.swing);
  if (item.remote && pose.swing?.phase === 'windup') {
    // Stretch the remaining windup from its first visible frame to the real hit window.
    const elapsed = body.swing.elapsed + alpha;
    if (item.seenSwing !== body.swing.count) {
      item.seenSwing = body.swing.count;
      item.firstSeen = elapsed;
    }
    pose.swing.t = clamp((elapsed - item.firstSeen) / (body.windupTicks - item.firstSeen));
  }
  pose.hit = clamp((Math.max(body.hitReactLeft, item.reactLeft) - alpha) / reactTicks);
  const sinceDefeat = tick + alpha - body.defeatedAtTick;
  pose.defeat = body.alive || body.inWater ? 0 : clamp(sinceDefeat / defeatTicks);
  pose.water = body.inWater ? clamp(sinceDefeat / plungeTicks) : 0;
  pose.roll = body.roll.active ? item.roll : null;
  if (pose.roll) {
    pose.roll.t = clamp((body.roll.elapsed + alpha) / body.rollTicks);
    pose.roll.angle = body.roll.angle;
  }
  const { combo } = CONFIG.kits[body.classId];
  pose.charge = combo ? clamp(body.streak / (combo.hits - 1)) : 0;
  pose.telegraph = 0;
}

function dummyPose({ body, pose }, tick, alpha) {
  pose.hit = body.lastHitTick === null ? 0 : clamp(1 - (tick + alpha - body.lastHitTick) / wobbleTicks);
  pose.broken = body.broken ? clamp((resetTicks - body.resetLeft + alpha) / breakTicks) : 0;
  pose.spawn = body.lastResetTick === null ? 1 : clamp((tick + alpha - body.lastResetTick) / spawnTicks);
  pose.armor = body.armor;
}

function track(body) {
  const dummy = body.id === 'dummy';
  const pose = dummy ? {} : { facing: Math.cos(body.aim) < 0 ? -1 : 1 };
  return {
    body, dummy, pose, swing: {}, roll: {},
    x: body.x, y: body.y, lastX: body.x, lastY: body.y, dx: 0, dy: 0,
    previousMove: 0, move: 0, cycle: 0, stride: 0, flashLeft: 0, reactLeft: 0,
    armorLift: body.armor > 0 ? 1 : 0, // 1 while the armor bar shows above the health bar
  };
}

export function createAnimation(state, { you, name } = {}) {
  const items = state.fighters.map(track);
  for (const item of items) {
    item.local = you === undefined || item.body.id === you;
    item.remote = !item.local;
    item.tag = you === undefined ? name : item.body.name;
    item.ring = you !== undefined && item.local;
  }
  if (state.dummy) items.push(track(state.dummy));

  // Snapshots replace fighter records. Retain pose memory and interpolation by seat.
  function reconcile(next, offsets, snap) {
    state = next;
    for (const item of items) {
      const id = item.body.id;
      item.body = state.fighters[id];
      item.offset = offsets[id];
      // Replaying pending inputs can use up the entire flash before the first draw.
      if (snap.ev.some(event => event.type === 'hit' && event.targetId === id)) {
        item.flashLeft = snap.f[id].flashLeft;
        item.reactLeft = snap.f[id].hitReactLeft;
      }
      const x = item.body.x + item.offset.x;
      const y = item.body.y + item.offset.y;
      if (Math.hypot(x - item.lastX, y - item.lastY) > CONFIG.net.snapDistance) {
        item.lastX = x;
        item.lastY = y;
        item.dx = item.dy = 0;
      }
    }
  }

  // Record every tick, including intermediate ticks on a slow frame.
  function advance() {
    for (const item of items) {
      const { body } = item;
      const x = body.x + (item.offset?.x ?? 0);
      const y = body.y + (item.offset?.y ?? 0);
      item.dx = x - item.lastX;
      item.dy = y - item.lastY;
      item.lastX = x;
      item.lastY = y;
      item.armorLift = clamp(item.armorLift + (body.armor > 0 ? liftStep : -liftStep));
      if (item.dummy) continue;

      if (item.flashLeft) item.flashLeft--;
      if (item.reactLeft) item.reactLeft--;
      const cosine = Math.cos(body.aim);
      if (cosine > 0.1) item.pose.facing = 1;
      if (cosine < -0.1) item.pose.facing = -1;
      item.previousMove = item.move;
      item.move = clamp(item.move + (body.moving ? moveStep : -moveStep));
      item.cycle = (item.cycle + item.stride) % 1;
      item.stride = body.moving ? Math.hypot(item.dx, item.dy) / STYLE.anim.walkCycleDistance : 0;
    }
  }

  function sample(time, alpha) {
    for (const item of items) {
      const { body, pose } = item;
      item.x = item.lastX - (1 - alpha) * item.dx;
      item.y = item.lastY - (1 - alpha) * item.dy;
      pose.time = time;
      pose.flash = clamp((Math.max(body.flashLeft, item.flashLeft) - alpha) / flashTicks);
      pose.hitAngle = body.lastHitAngle;
      if (item.dummy) dummyPose(item, state.tick, alpha);
      else fighterPose(item, state.tick, alpha);
    }
    return items;
  }

  return { advance, reconcile, sample };
}
