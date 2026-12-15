// The storybook capybara: the shared animal, its pose rig and its animations (SPEC.md 6.3, 7.2, 7.5).
// The class costumes and weapons live in knight.js and barbarian.js.
//
// Spaces: "local" is the caller's space mirrored by `facing`; "group" adds the whole-figure lean and
// squash about the feet; "body" is the barrel; "head" turns about the neck. Legs and the weapon are
// drawn in group space so the feet stay planted while the body bobs. The hit arc, the telegraph
// glint, the falling weapon and the dazed stars are placed in local space, inside the bounds.
import { CONFIG } from '../config.js';
import { STYLE } from './style.js';
import { KNIGHT } from './knight.js';
import { BARBARIAN } from './barbarian.js';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const OUT = STYLE.outline;
const FUR = STYLE.palette.fur;
const LOOKS = { knight: KNIGHT, barbarian: BARBARIAN };
const NEUTRAL = { time: 0, facing: 1, aim: 0, move: 0, walkCycle: 0, swing: null, hit: 0, hitAngle: 0, flash: 0, defeat: 0, roll: null, water: 0, charge: 0, telegraph: 0 };
const PHASES = { windup: true, active: true, recover: true };

const PIVOT = { x: -5, y: -34 }; // the barrel turns about its middle
const SHOULDER = { x: 17, y: -26 }; // body space
const NECK = { x: -12, y: 8 }; // head space: the head turns about this point
const HEAD_SCALE = 0.9;
const COCK = 110 * DEG; // how far the weapon is drawn back during the windup
const TELL = 0.45; // extra cock (radians) of a fully telegraphed windup
const ARM_MIN = 4;
const ARM_MAX = 27;
const REACH_BOX = { x: 87, top: -99, bottom: 56.5 }; // resting hold in local space
const FAR_GROUND = -7.5; // the far feet stand this much higher on screen: the ground is seen from above
const STEP_LIFT = 6; // how high a stepping foot is lifted
const IDLE = TAU / 2.4; // every idle motion is a harmonic of the 2.4 s breathing loop

// Tight preview box including the outer studs during a lunging cut and the plume on a rear.
const maxReach = Math.max(...Object.values(CONFIG.kits).map(kit => kit.swing.reach));
const halfWidth = Math.max(REACH_BOX.x, maxReach + 1) + 6;
const top = Math.min(REACH_BOX.top, -maxReach - 1) - 8;
export const FIGHTER_METRICS = {
  barY: -107, bounds: { left: -halfWidth, top, right: halfWidth, bottom: 60 },
};

// ---------------------------------------------------------------------------------------------
// small maths

const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const num = (v, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const lerp = (a, b, t) => a + (b - a) * t;
const ramp = (a, b, v) => clamp((v - a) / (b - a));
const smooth = (t) => t * t * (3 - 2 * t);
const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);
const wrap = (a) => {
  const r = (a + Math.PI) % TAU;
  return (r < 0 ? r + TAU : r) - Math.PI;
};

// ---------------------------------------------------------------------------------------------
// colour: every colour goes through the brush, which mixes it toward STYLE.flash

const rgbCache = new Map();
const alphaCache = new Map();

function rgbOf(hex) {
  let rgb = rgbCache.get(hex);
  if (!rgb) {
    const n = parseInt(hex.slice(1), 16);
    rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    rgbCache.set(hex, rgb);
  }
  return rgb;
}

const FLASH = rgbOf(STYLE.flash);

function tint(hex, alpha, amount) {
  const a = Math.round(clamp(alpha) * 50) / 50;
  if (amount <= 0) {
    if (a >= 1) return hex;
    const key = hex + a;
    let css = alphaCache.get(key);
    if (!css) {
      const [r, g, b] = rgbOf(hex);
      css = `rgba(${r},${g},${b},${a})`;
      alphaCache.set(key, css);
    }
    return css;
  }
  const [r, g, b] = rgbOf(hex);
  const mix = (c, f) => Math.round(c + (f - c) * amount);
  return `rgba(${mix(r, FLASH[0])},${mix(g, FLASH[1])},${mix(b, FLASH[2])},${a})`;
}

function makeBrush(ctx, flash) {
  const f = clamp(flash || 0);
  const ink = (hex, alpha = 1) => tint(hex, alpha, f);
  const line = (hex, alpha = 1) => tint(hex, alpha, f * 0.7); // outlines flash a little less
  return {
    ctx,
    ink,
    line,
    OUT,
    P: STYLE.palette,
    fill(hex, alpha) {
      ctx.fillStyle = ink(hex, alpha);
      ctx.fill();
    },
    stroke(hex, width = OUT, alpha) {
      ctx.strokeStyle = line(hex, alpha);
      ctx.lineWidth = width;
      ctx.stroke();
    },
    shape(fillHex, lineHex, width = OUT) {
      ctx.fillStyle = ink(fillHex);
      ctx.fill();
      ctx.strokeStyle = line(lineHex);
      ctx.lineWidth = width;
      ctx.stroke();
    },
    grad(x0, y0, x1, y1, stops, mix = ink) {
      const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
      for (const [offset, hex, alpha] of stops) gradient.addColorStop(offset, mix(hex, alpha ?? 1));
      return gradient;
    },
    oval(x, y, rx, ry, rot = 0) {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
    },
    // adds a soft fur lock to the current path: a rounded front, a blunt tip lying back at
    // (x + dx, y + dy), a hollow underside. The base is left open inside the shape it grows from.
    lock(x, y, dx, dy) {
      ctx.moveTo(x + 3.6, y + 1.2);
      ctx.quadraticCurveTo(x + 1.4, y + dy - 0.6, x + dx, y + dy);
      ctx.quadraticCurveTo(x - 1.6, y - 0.6, x - 3, y + 1.4);
    },
    sparkle(x, y, r) {
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.quadraticCurveTo(x, y, x, y + r);
      ctx.quadraticCurveTo(x, y, x - r, y);
      ctx.quadraticCurveTo(x, y, x, y - r);
    },
  };
}

// ---------------------------------------------------------------------------------------------
// pose rig

// Defeat: a wobble, then the fall onto the side, then a small settle bounce.
function fallCurve(d) {
  if (d <= 0) return { any: 0, wobble: 0, k: 0, bounce: 0, drop: 0 };
  const wobble = Math.sin((d / 0.5) * TAU) * 0.2 * ramp(0, 0.08, d) * (1 - ramp(0.48, 0.6, d));
  const u = ramp(0.39, 0.84, d);
  const settle = ramp(0.84, 1, d);
  return { any: ramp(0, 0.12, d), wobble, k: u * (0.55 + 0.45 * u), bounce: Math.sin(settle * Math.PI) * (1 - settle), drop: ramp(0.28, 0.62, d) };
}

// How the body follows a swing: it leans away in the windup, lunges through the hit, then settles.
function swingBody(swing, telegraph) {
  if (!swing) return { lunge: 0, pitch: 0, nod: 0, crouch: 0 };
  const t = clamp(swing.t || 0);
  if (swing.phase === 'windup') {
    const e = easeOut(t);
    return { lunge: -(5 + 2 * telegraph) * e, pitch: -(0.07 + 0.08 * telegraph) * e, nod: -0.12 * e, crouch: telegraph * e };
  }
  if (swing.phase === 'active') {
    const e = easeOut(t);
    return { lunge: lerp(-5, 8, e), pitch: lerp(-0.07, 0.08, e), nod: lerp(-0.12, 0.14, e), crouch: 0 };
  }
  const e = 1 - smooth(t);
  return { lunge: 8 * e, pitch: 0.08 * e, nod: 0.14 * e, crouch: 0 };
}

// Where the paw sits around the shoulder for each weapon direction [degrees, dx, dy, length],
// and how much the weapon is foreshortened: shorter pointing away, longer toward the camera.
// Keep the hand in front throughout the facing hysteresis, with extra room for the mace.
const GRIP_KEYS = [
  [-180, -12, 2, 0.95],
  [-135, -14, -8, 0.9],
  [-98, 35, -7, 0.94],
  [-74, 30, -4, 0.94],
  [-45, 21, -3, 0.93],
  [0, 15, 3, 1],
  [45, 11, 11, 1.07],
  [90, 2, 15, 1.1],
  [135, -8, 12, 1.03],
  [180, -12, 2, 0.95],
];

function gripAt(S, phi) {
  const deg = wrap(phi) / DEG;
  let i = 0;
  while (i < GRIP_KEYS.length - 2 && deg >= GRIP_KEYS[i + 1][0]) i++;
  const a = GRIP_KEYS[i];
  const b = GRIP_KEYS[i + 1];
  const s = smooth(clamp((deg - a[0]) / (b[0] - a[0])));
  return { hx: S.x + lerp(a[1], b[1], s), hy: S.y + lerp(a[2], b[2], s), phi, len: lerp(a[3], b[3], s) };
}

// A point of the figure's own space in local space: the lean and squash about the feet.
function toLocal(group, x, y) {
  const c = Math.cos(group.rot);
  const s = Math.sin(group.rot);
  return { x: group.x + x * group.sx * c - y * group.sy * s, y: group.y + x * group.sx * s + y * group.sy * c };
}

// The inverse: a point of local space in the figure's own space.
function toFigure(group, x, y) {
  const c = Math.cos(group.rot);
  const s = Math.sin(group.rot);
  const dx = x - group.x;
  const dy = y - group.y;
  return { x: (dx * c + dy * s) / group.sx, y: (dy * c - dx * s) / group.sy };
}

// During the sweep the weapon tip follows the hit arc on the ground; the paw reaches toward it.
// The arc is fixed in local space, whatever lean or squash the figure has at that moment.
function reachGrip(S, theta, length, group, reach) {
  const radius = sweepRadius(theta, reach);
  const tip = toFigure(group, radius * Math.cos(theta), radius * Math.sin(theta));
  const dx = tip.x - S.x;
  const dy = tip.y - S.y;
  const d = Math.hypot(dx, dy) || 1;
  const arm = clamp(d - length, ARM_MIN, ARM_MAX);
  return { hx: S.x + (dx / d) * arm, hy: S.y + (dy / d) * arm, phi: Math.atan2(dy, dx), len: Math.max(0.6, (d - arm) / length) };
}

// Foreshorten only as the path approaches the bottom of the preview (SPEC 6.3).
function sweepRadius(theta, reach) {
  const forward = Math.min(wrap(theta), Math.PI / 2);
  return Math.min(reach, 51.5 / Math.max(0.1, Math.sin(forward)));
}

function trailOf(theta, t, { reach, sweep }, alpha = 1) {
  const early = 1 - smooth(ramp(0.33, 0.7, t));
  return { theta, reach, sweep, alpha, early, start: theta - sweep * t, span: Math.min(72 * DEG, 36 * DEG + sweep * t) };
}

// Draw the weapon up beside the snout, then over the crown to the nape.
// A downward cut stops earlier on the same path, according to its locked aim.
function windupGrip(S, rest, m, look) {
  const t = m.swing.t;
  const e = easeOut(t);
  const angle = m.swingAngle / DEG;
  const pull = smooth(ramp(44, 20, angle));
  const up = smooth(ramp(0, 0.25, t));
  const cross = pull * smooth(ramp(0.06, 0.43, t));
  const arch = smooth(ramp(0, 0.23, cross)) * smooth(ramp(1, 0.87, cross));
  // On a full pull the weapon only passes behind the head for a moment.
  // Duck further for cuts that hold it directly above the crown.
  const hold = smooth(ramp(1, 0.945, pull));
  const sword = look === KNIGHT;
  const down = smooth(ramp(40, 70, angle));
  const front = lerp(42, 21, down) + (sword ? 0 : 5 * down * smooth(ramp(94, 70, angle)));
  const raise = lerp(e, up, pull);
  const ready = lerp(m.swingAngle, clamp(m.swingAngle - COCK, -1.6, 0), raise);
  const back = clamp(m.swingAngle - COCK, -2.85, -1.92);
  const tremble = Math.sin(m.time * 34) * 0.035 * m.telegraph * e;
  const y = lerp(rest.hy, S.y + lerp(1, 7, down), raise);
  const phi = lerp(ready, back, cross) - TELL * m.telegraph * cross + tremble;
  const lift = arch * lerp(0.83, 1, hold);
  const rearX = S.x - 23 + (1 - e) * 6 - (sword ? 0 : 5 * (arch + m.move * (1 - arch)));
  return {
    hx: lerp(lerp(rest.hx, S.x + front, raise), rearX, cross),
    hy: lerp(lerp(y, S.y - 13, cross), sword ? -82 : -74, lift) - 9 * m.telegraph * e,
    phi: sword ? lerp(phi, -2.56, lift) : phi,
    len: lerp(rest.len, 0.94, e),
    duck: arch * lerp(0.48, 1, hold),
  };
}

// The recover: a short follow-through past the end of the sweep, a quick return to the hold, then
// a small overshoot that settles.
function recoverGrip(S, rest, length, group, m) {
  const t = clamp(m.swing.t || 0);
  const endTheta = m.swingAngle + m.sweep / 2;
  const end = reachGrip(S, endTheta, length, group, m.reach);
  const back = smooth(clamp(t / 0.72));
  const settle = Math.sin(Math.PI * ramp(0.5, 1, t));
  const turn = back + 0.12 * settle * settle;
  const follow = 0.2 * Math.sin(Math.PI * Math.min(1, t / 0.5)) * (1 - t);
  return {
    grip: { hx: lerp(end.hx, rest.hx, back), hy: lerp(end.hy, rest.hy, back), phi: end.phi + wrap(rest.phi - end.phi) * turn + follow, len: lerp(end.len, rest.len, back) },
    trail: t < 0.3 ? trailOf(endTheta, 1, m, 1 - t / 0.3) : null,
  };
}

// Keep every part of the weapon inside the fighter's box whatever the body is doing: shorten it
// at the sides and below, lower the paw at the top. `head` is the weapon's widest part: how far
// back from the tip it sits and its radius.
function boxedReach(grip, reach, length, group, head, extent) {
  const paw = toLocal(group, grip.hx, grip.hy);
  const one = toLocal(group, grip.hx + Math.cos(grip.phi), grip.hy + Math.sin(grip.phi));
  const vx = one.x - paw.x; // how the weapon's head moves in local space per unit of reach
  const vy = one.y - paw.y;
  const side = Math.max(REACH_BOX.x, extent) - head.r;
  const floor = REACH_BOX.bottom - head.r;
  let r = reach - head.back;
  if (paw.x + vx * r > side) r = (side - paw.x) / vx;
  if (paw.x + vx * r < -side) r = (-side - paw.x) / vx;
  if (paw.y + vy * r > floor) r = (floor - paw.y) / vy;
  r = Math.max(r, length * 0.6 - head.back);
  const over = Math.min(REACH_BOX.top, -extent) + head.r - (paw.y + vy * r);
  return { reach: r + head.back, lower: over > 0 ? over / group.sy : 0 };
}

function weaponPose(look, S, group, m) {
  const length = look.weaponLength;
  const { swing } = m;
  const rest = gripAt(S, m.aim);
  const high = smooth(ramp(38, 93, -m.aim / DEG));
  rest.hx += (look.weaponGirth - 4) * 1.85 * high * (1 - m.jolt);
  let grip = rest;
  let trail = null;
  let glint = 0;
  if (swing && swing.phase === 'windup') {
    grip = windupGrip(S, rest, m, look);
    group.sy *= 1 - (look === KNIGHT ? 0.14 : 0.22 + 0.1 * m.telegraph) * grip.duck;
    glint = m.telegraph;
  } else if (swing && swing.phase === 'active') {
    const theta = m.swingAngle + m.sweep * (clamp(swing.t || 0) - 0.5);
    grip = reachGrip(S, theta, length, group, m.reach);
    trail = trailOf(theta, swing.t, m);
  } else if (swing) {
    ({ grip, trail } = recoverGrip(S, rest, length, group, m));
  }
  if (swing?.phase === 'active') return { ...grip, reach: grip.len * length, trail, glint };
  // idle sway, walk swing and the jolt of a hit (the weapon is knocked upward)
  grip.phi += Math.sin(m.time * IDLE + 2) * 0.03 * m.calm + Math.sin(m.cyc + 1) * 0.05 * m.move - 0.45 * m.jolt * Math.cos(grip.phi);
  grip.hx += Math.cos(m.cyc + Math.PI) * 3.2 * m.move - 2 * m.jolt;
  grip.hy += Math.sin(m.time * IDLE + 0.9) * 0.8 * m.calm + Math.sin(m.cyc * 2 + 2.2) * 2.2 * m.move - 3 * m.jolt;
  // Leave room for the follow-through without changing either resting hold.
  const extent = swing?.phase === 'recover' ? (m.reach + 1) * (1 - smooth(swing.t)) : 0;
  const boxed = boxedReach(grip, grip.len * length, length, group, look.weaponHead, extent);
  grip.hy += boxed.lower;
  // During a strong recoil even the shortest hold can reach beyond the side of the box.
  const h = look.weaponHead;
  const end = toLocal(group, grip.hx + Math.cos(grip.phi) * (boxed.reach - h.back),
    grip.hy + Math.sin(grip.phi) * (boxed.reach - h.back));
  const side = Math.max(REACH_BOX.x, extent) - h.r;
  const tuck = clamp(end.x, -side, side) - end.x;
  const lift = Math.max(0, end.y + h.r - REACH_BOX.bottom);
  grip.hx += (tuck * Math.cos(group.rot) - lift * Math.sin(group.rot)) / group.sx;
  grip.hy -= (tuck * Math.sin(group.rot) + lift * Math.cos(group.rot)) / group.sy;
  return { ...grip, reach: boxed.reach, trail, glint };
}

// Gather the legs and pull the chin down before most of the turn.
function tuckAt(t) {
  return smooth(clamp(Math.min(t, 1 - t) / 0.23));
}

function curlRig(rig, look, tuck, t) {
  const heavy = look === BARBARIAN;
  const { legs, arm, weapon, cloth } = rig;
  rig.tuck = tuck;
  for (const [leg, x, y] of [[legs.nearHind, -14, -6], [legs.farHind, -5, -5], [legs.farFront, 8, -7]]) {
    leg.bx = lerp(leg.bx, x, tuck);
    leg.by = lerp(leg.by, y, tuck);
  }
  arm.ax = lerp(arm.ax, 9, tuck);
  arm.ay = lerp(arm.ay, -24, tuck);
  arm.bx = weapon.hx = lerp(arm.bx, 12, tuck);
  arm.by = weapon.hy = lerp(arm.by, -16, tuck);
  // Fold through depth: the tip comes toward the camera and then back
  // across the belly. Only the grip turns through a wide angle.
  const turn = wrap(3.05 - weapon.phi);
  const short = Math.sin(Math.abs(turn) * 0.5) * Math.sin(Math.PI * tuck);
  weapon.phi += turn * tuck;
  weapon.reach = lerp(weapon.reach, heavy ? 45 : 49, tuck);
  weapon.scale = 1 - 0.32 * tuck;
  weapon.shorten = 1 - 0.77 * short;
  cloth.drift = lerp(cloth.drift, 5 + 3 * Math.sin(TAU * t), tuck);
  cloth.lift = lerp(cloth.lift, -4 + 2 * Math.cos(TAU * t), tuck);
  cloth.swing = lerp(cloth.swing, -0.46 * Math.sin(TAU * t), tuck);
  rig.earFlick *= 1 - tuck;
  if (tuck > 0.4) rig.eye = 'closed';
}

// Mirror the wheel with the animal. Bank the tuck toward the direction of
// travel and foreshorten the turn across the screen for up/down rolls.
function tumble(ctx, roll, look, tuck) {
  const { t, angle } = roll;
  const heavy = look === BARBARIAN;
  const depth = Math.sin(angle);
  const spin = TAU * t - 0.58 * Math.sin(TAU * t);
  const bank = depth * 0.86 * Math.sin(Math.PI * t) ** 2;
  const near = depth * Math.sin(spin + bank) * tuck;
  const squash = (heavy ? 0.17 : 0.1) * Math.sin(tuck * Math.PI);
  const size = heavy ? 0.91 : 0.83;
  const radius = heavy ? 34 : 30;
  const bounce = (heavy ? 2 : 3) * Math.sin(spin) ** 2 * tuck;
  ctx.translate(0, -lerp(34, radius, tuck) * (1 - squash) - bounce + 3 * near);
  ctx.scale(1 + squash * 0.5 - 0.1 * depth * depth * tuck, 1 - squash);
  ctx.rotate(spin + bank);
  ctx.scale(lerp(1, size - 0.08, tuck) + 0.07 * near, lerp(1, size + 0.025, tuck) + 0.05 * near);
  ctx.translate(4 * tuck, 34);
}

function buildRig(look, p, tuck, kit) {
  const B = look.build;
  const facing = p.facing < 0 ? -1 : 1;
  const time = p.time || 0;
  const move = clamp(p.move || 0);
  const cyc = (p.walkCycle || 0) * TAU;
  const hit = clamp(p.hit || 0);
  const telegraph = clamp(p.telegraph || 0);
  const fall = fallCurve(clamp(p.defeat || 0));
  const localAngle = (a) => wrap(facing === 1 ? a : Math.PI - a);
  const aim = localAngle(p.aim || 0);
  const swing = p.swing && PHASES[p.swing.phase] === true && fall.any === 0 ? p.swing : null;
  const swingAngle = swing ? localAngle(swing.angle ?? p.aim ?? 0) : aim;
  const breath = Math.sin(time * IDLE);
  const calm = (1 - move) * (1 - fall.any) * (1 - tuck);
  const jolt = hit * (2 - hit);
  const blowX = Math.cos(p.hitAngle || 0) * facing;
  const blowY = Math.sin(p.hitAngle || 0);
  const sb = swingBody(swing, telegraph);
  const dirX = Math.cos(swingAngle);
  const dirY = Math.sin(swingAngle);
  const lying = smooth(fall.k);

  // the whole figure, about the feet. A lean pivots on the feet of its low side, so none sink into
  // the ground. A telegraphed windup rears up on the hind feet.
  // Duck underneath an overhead cut, opening up the silhouette of the tip.
  const overhead = smooth(ramp(0.45, 0.95, -dirY));
  const duck = overhead * (1 - sb.crouch) * (!swing ? 0 : swing.phase === 'windup' ? smooth(swing.t)
    : swing.phase === 'active' ? 1 : 1 - smooth(ramp(0, 0.48, swing.t)));
  const lean = blowX * 0.15 * jolt + fall.wobble - 0.29 * sb.crouch;
  // Leave headroom for the steel dome even at the top of a full breath.
  const breathing = look === KNIGHT ? 0.01 * breath - 0.018 : 0.028 * breath;
  const group = {
    x: dirX * sb.lunge + blowX * 6 * jolt,
    y: dirY * sb.lunge * 0.45 + blowY * 4 * jolt - Math.abs(lean) * (24 + B.stance),
    rot: lean + 0.29 * Math.sin(fall.k * Math.PI) + 0.12 * fall.k,
    sx: (1 + 0.1 * jolt + 0.03 * fall.k) * (1 + 0.04 * sb.crouch),
    sy: (1 - 0.19 * duck) * (1 - 0.14 * jolt) * (1 + breathing * calm) * (1 - 0.05 * fall.k) * (1 - 0.1 * sb.crouch),
  };

  // the barrel
  const body = {
    x: move * Math.sin(cyc * 2 + 0.5) * 0.6,
    y: B.rise + move * (0.7 - 2.6 * Math.abs(Math.sin(cyc))) - breath * 1.1 * calm + (15 - B.rise) * fall.k - 6 * fall.bounce,
    rot: B.pitch * (1 - fall.k) + sb.pitch * dirX + move * Math.sin(cyc + 0.8) * 0.04,
  };
  if (tuck) {
    body.rot *= 1 - tuck;
    body.y *= 1 - tuck;
  }
  const bc = Math.cos(body.rot);
  const bs = Math.sin(body.rot);
  const toGroup = (x, y) => {
    const dx = x - PIVOT.x;
    const dy = y - PIVOT.y;
    return { x: PIVOT.x + dx * bc - dy * bs + body.x, y: PIVOT.y + dx * bs + dy * bc + body.y };
  };

  // the head tilts toward the aim, nods with a swing and rests on the ground when defeated
  const up = 1 - fall.any;
  const head = {
    x: B.headX + 5 * fall.k - blowX * 1.5 * jolt,
    y: B.headY - Math.sin(time * IDLE - 0.6) * 1.3 * calm + move * Math.sin(cyc * 2 + 1.4) * 0.8 + Math.sin(aim) * 1.5 * up + (B.headDrop - 11) * fall.k,
    rot: B.headRot * up + Math.sin(aim) * (aim < 0 ? 0.14 : 0.2) * up - Math.sin(time * IDLE - 0.6) * 0.018 * calm + sb.nod * dirX + blowX * 0.22 * jolt + 0.54 * fall.k + fall.wobble * 0.6,
  };
  if (tuck) {
    head.x = lerp(head.x, 9, tuck);
    head.y = lerp(head.y, -43, tuck);
    head.rot = lerp(head.rot, 0.56, tuck);
  }
  if (p.water) {
    const lift = smooth(ramp(0.35, 1, p.water));
    head.rot = lerp(head.rot, -0.16 + breath * 0.03, lift);
    head.y -= lift * (look === KNIGHT ? 0 : 6);
  }
  const hc = Math.cos(head.rot);
  const hs = Math.sin(head.rot);
  const headPoint = (x, y) => {
    const dx = (x - NECK.x) * HEAD_SCALE;
    const dy = (y - NECK.y) * HEAD_SCALE;
    return { x: head.x + NECK.x * HEAD_SCALE + dx * hc - dy * hs, y: head.y + NECK.y * HEAD_SCALE + dx * hs + dy * hc };
  };

  // legs: three stand, the near front one is the weapon arm. Walking, a planted foot travels back
  // at the speed of the ground and then swings forward in an arc. Each leg knows two feet: where
  // it stands (bx, by) and where it lies when the fighter is down (fx, fy).
  const spread = B.stance * (1 - 0.5 * move) + 3 * fall.any * (1 - fall.k);
  const step = (phase, amp) => {
    const u = (((cyc / TAU + phase) % 1) + 1) % 1;
    if (u < 0.5) return { x: amp * (1 - 4 * u) * move, y: 0 };
    const v = (u - 0.5) * 2;
    return { x: -amp * Math.cos(Math.PI * v) * move, y: -Math.sin(Math.PI * v) * STEP_LIFT * move };
  };
  const leg = (hip, hipDown, foot, footDown, phase, amp, extra) => {
    const s = step(phase, amp);
    const h = toGroup(lerp(hip[0], hipDown[0], lying), lerp(hip[1], hipDown[1], lying));
    // a lifted leg bends at the knee
    return { ax: h.x, ay: h.y, bx: foot[0] + s.x, by: foot[1] + s.y, fx: footDown[0], fy: footDown[1], ...extra, bend: (extra.bend - s.y * 0.7) * (1 - lying) };
  };
  // The low mantle leaves little room for the returning foot under the chest.
  const advance = look === BARBARIAN ? move : 0;
  const legs = {
    farHind: leg([-14, -23], [-24, -23], [-13 - spread * 0.7, FAR_GROUND], [-32, 5], 0.5, 11.5, { w: 9.5, tone: FUR.far, bend: -1.5 }),
    farFront: leg([20, -23], [4, -22], [21 + spread + 5 * advance, FAR_GROUND + 3 * advance], [10, 7], 0, 11.5, { w: 9, tone: FUR.far, bend: 1 }),
    nearHind: leg([-24, -21], [-22, -39], [-25 - spread, 0], [-29, -30], 0, 12, { w: 11.5, tone: FUR.base, bend: -2 }),
  };

  const S = toGroup(SHOULDER.x, SHOULDER.y);
  const weapon = weaponPose(look, S, group, {
    swing, aim, swingAngle, telegraph, time, calm, move, cyc, jolt,
    reach: kit.swing.reach, sweep: kit.swing.arcDegrees * DEG,
  });

  // once the weapon is dropped the near front leg comes down like the others
  const limp = smooth(fall.drop);
  const armStep = step(0.5, 7);
  const armDown = { x: lerp(S.x + 5 + spread + armStep.x, 4, lying), y: lerp(armStep.y, -30, lying) };
  const armHip = toGroup(19, -21.5);
  const arm = {
    ax: lerp(lerp(S.x + 0.48 * Math.max(0, weapon.hx - S.x - 20), armHip.x, limp), -1, lying),
    ay: lerp(lerp(S.y, armHip.y, limp), -23, lying),
    bx: lerp(weapon.hx, armDown.x, limp),
    by: lerp(weapon.hy, armDown.y, limp),
    w: 8.5 + limp,
    tone: FUR.base,
    bend: 1.5 * limp * (1 - lying),
    elbow: 0.35 * Math.max(0, weapon.hx - S.x - 20) * (1 - limp),
    asLeg: limp,
  };

  // the dazed stars circle level above the crown, wherever the head has got to
  const crownAt = headPoint(-2, -37);
  const crownIn = toGroup(crownAt.x, crownAt.y);
  const crown = toLocal(group, crownIn.x, crownIn.y);

  const blink = time % 2.4;
  const flickAt = time % 4.8;
  let eye = 'open';
  if (hit > 0.12) eye = 'squeeze';
  else if (blink > 1.04 && blink < 1.22 && !swing) eye = 'closed';

  return {
    time,
    move,
    cyc,
    breath,
    calm,
    jolt,
    hit,
    fall,
    lying,
    sole: ramp(0.35, 0.8, lying), // how far the near feet have turned their soles to the viewer
    group,
    body,
    head,
    headPoint,
    toGroup,
    crown,
    legs,
    arm,
    weapon,
    limp,
    eye,
    earFlick: flickAt > 3.3 && flickAt < 3.75 && fall.any === 0 ? Math.sin(((flickAt - 3.3) / 0.45) * Math.PI) : 0,
    gearTilt: -0.72 * lying, // headgear knocked askew by the fall
    scruff: B.scruff,
    glare: B.glare || 0,
    neck: { nape: headPoint(-17, -10.5), throat: headPoint(6, 10.5) },
    // secondary motion shared by cape, plume, pelt and necklace
    cloth: {
      drift: move * (4 + Math.sin(cyc * 2) * 1.6) + Math.sin(time * IDLE + 0.5) * 1.5 * calm + sb.lunge * 0.5 - blowX * 4 * jolt,
      lift: move * (2.4 + Math.sin(cyc * 2 + 1.2) * 2.2) + Math.sin(time * IDLE * 2 + 0.7) * 1 * calm + 3 * jolt,
      swing: Math.sin(time * IDLE + 1.2) * 0.1 * calm + move * Math.sin(cyc * 2 + 2) * 0.16 - blowX * 0.3 * jolt + sb.lunge * 0.02,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// the animal

// A stubby limb: an outlined thick curve from a to b, ending in a foot with dark toes.
// `sole` (0 to 1) turns the underside of the foot toward the viewer (the fighter lies on its side).
function drawLimb(g, limb, foot, sole = 0) {
  const { ctx } = g;
  const { ax, ay, bx, by, bend, w, tone } = limb;
  const ex = bx;
  const ey = by - foot * (w / 2 + 0.2);
  const mx = (ax + ex) / 2 + bend;
  const my = (ay + ey) / 2 + (limb.elbow || 0);
  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(mx, my, ex, ey);
  };
  trace();
  ctx.strokeStyle = g.line(FUR.outline);
  ctx.lineWidth = w + OUT * 2;
  ctx.stroke();
  const fx = bx + w * 0.2 * (1 - sole) * foot;
  const fy = by - lerp(3.3, 4.6, sole) * foot;
  const rx = w * lerp(0.66, 0.56, sole) * foot;
  const ry = lerp(3.3, 5, sole) * foot;
  if (foot) {
    g.oval(fx, fy, rx, ry);
    g.shape(tone, FUR.outline);
  }
  trace();
  ctx.strokeStyle = g.ink(tone);
  ctx.lineWidth = w;
  ctx.stroke();
  if (!foot) return;
  const cap = smooth(ramp(0.65, 1, foot)) * (1 - smooth(ramp(0, 0.65, sole)));
  if (cap > 0) {
    // A low scalloped cap with two fur notches, tucked under the turning pad.
    ctx.save();
    ctx.translate(fx, fy);
    ctx.scale(rx * cap, ry * cap);
    ctx.beginPath();
    ctx.moveTo(-1, 0);
    ctx.quadraticCurveTo(-0.58, -0.58, -0.22, -0.15);
    ctx.lineTo(-0.16, 0.32);
    ctx.quadraticCurveTo(-0.02, -0.77, 0.34, -0.42);
    ctx.lineTo(0.42, 0.09);
    ctx.quadraticCurveTo(0.79, -0.86, 1, 0);
    ctx.arc(0, 0, 1, 0, Math.PI);
    g.fill(FUR.toe);
    ctx.restore();
  }
  if (sole > 0.05) {
    // The pad and the fan of three toes turn toward the viewer.
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate((bx < 0 ? -1 : 1) * lerp(0.58, 2.54, smooth(ramp(-24, 0, by))) * sole);
    g.oval(0, 0, 6.4 * sole, 7.2 * sole);
    g.shape(FUR.light, FUR.outline, 2.2);
    g.oval(0, 1.8, 3.5 * sole, 2.8 * sole);
    g.fill(FUR.shadow);
    for (const i of [-1, 0, 1]) {
      g.oval(i * 3.3 * sole, (-3.7 + Math.abs(i)) * sole, 1.27 * sole, 1.62 * sole);
      g.fill(FUR.toe);
    }
    ctx.restore();
  }
}

function traceBack(ctx, rig) {
  const { nape } = rig.neck;
  ctx.moveTo(-42.5, -35);
  ctx.bezierCurveTo(-44, -49, -35, -57.5, -20, -57.5);
  ctx.bezierCurveTo(-8, -57.5, 0, -56.5, 8, -55.5);
  ctx.bezierCurveTo(12, -55, nape.x - 4, nape.y + clamp((-55.5 - nape.y) * 0.9, -6, 6), nape.x, nape.y);
}

function traceBody(ctx, rig) {
  const { throat } = rig.neck;
  ctx.beginPath();
  traceBack(ctx, rig);
  ctx.lineTo(throat.x, throat.y); // hidden under the head
  ctx.bezierCurveTo(throat.x + 3, throat.y + 6, 33, -38, 31.5, -29);
  ctx.bezierCurveTo(30, -19, 17, -12, 1, -12);
  if (rig.scruff > 1) {
    ctx.quadraticCurveTo(-3, -12, -5, -12.5);
    ctx.quadraticCurveTo(-8, -10, -13, -10.4);
    ctx.lineTo(-11, -12.5);
    ctx.bezierCurveTo(-26, -13, -37, -15, -40, -25);
    ctx.quadraticCurveTo(-42.5, -27, -43.5, -31);
    ctx.lineTo(-41.6, -30);
    ctx.quadraticCurveTo(-42.5, -32, -42.5, -35);
  } else {
    ctx.bezierCurveTo(-16, -12, -33, -12.5, -39, -22);
    ctx.bezierCurveTo(-41.5, -26, -42.5, -30, -42.5, -35);
  }
  ctx.closePath();
}

// Fur locks break the silhouette of the back: [x, y, dx, dy] is a base point on the outline and the
// tip offset. They lie back along the fur, wide at the base, low and blunt, so nothing reads as a
// thorn; rump and belly locks are part of the outline itself.
const TUFTS = {
  back: [[-22, -57.5, -4.6, -2.5], [-9, -57.6, -5.2, -3], [3, -56.7, -4.4, -2.3]], // under the costume: the bare animal only
  scruff: [[-29, -56, -4, -2.2], [-21, -57, -3, -2]], // the scruffier class: one more behind its mantle
};
// Coarse fur strokes on the flank [x, y]; the scruffier class gets the second set as well.
const STROKES = [[-6, -41], [3, -32], [-16, -48], [9, -46], [-3, -23], [-32, -44]];
const SCRUFF_STROKES = [[-22, -36], [-36, -33], [14, -27], [-12, -29], [-30, -24], [22, -36]];

function drawTufts(g, list, scale) {
  g.ctx.beginPath();
  for (const [x, y, dx, dy] of list) g.lock(x, y, dx * scale, dy * scale);
  g.shape(FUR.back, FUR.outline, 2);
}

// The spine, a little inside the outline: the figure is seen from slightly above, so the back
// shows its top and the far side falls away beyond this line.
function traceSpine(ctx, rig) {
  const { nape } = rig.neck;
  ctx.moveTo(-38.6, -38);
  ctx.bezierCurveTo(-37.6, -49.6, -26, -52.2, -11, -51.9);
  ctx.bezierCurveTo(-1, -51.6, 7, -50.2, nape.x - 2, nape.y + 6.4);
}

function drawBody(g, rig, bare) {
  const { ctx } = g;
  traceBody(ctx, rig);
  ctx.fillStyle = g.grad(0, -58, 0, -11, [[0, FUR.back], [0.5, FUR.base], [1, FUR.light]]);
  ctx.fill();
  ctx.save();
  ctx.clip();
  g.oval(-3, -12, 28, 7.5);
  g.fill(FUR.belly, 0.6);
  g.oval(27, -31, 7, 12, 0.1);
  g.fill(FUR.light, 0.35);
  if (rig.lying > 0) {
    // rolled onto the side: the pale belly turns toward the viewer
    g.oval(-9, -18 - 14 * rig.lying, 28, 18);
    g.fill(FUR.rim, rig.lying);
    g.oval(-11, -17 - 14 * rig.lying, 20, 12);
    g.fill(FUR.cream, rig.lying * 0.64);
  }
  // the top of the back: the far side in shade along the outline, warm light on the spine
  ctx.beginPath();
  traceBack(ctx, rig);
  ctx.strokeStyle = g.ink(FUR.far, 0.42);
  ctx.lineWidth = 10;
  ctx.stroke();
  ctx.beginPath();
  traceSpine(ctx, rig);
  ctx.strokeStyle = g.ink(FUR.rim, 0.16);
  ctx.lineWidth = 12;
  ctx.stroke();
  ctx.strokeStyle = g.ink(FUR.rim, 0.5);
  ctx.lineWidth = 4.6;
  ctx.stroke();
  // a few coarse fur strokes on the flank
  ctx.beginPath();
  for (const [x, y] of rig.scruff > 1 ? STROKES.concat(SCRUFF_STROKES) : STROKES) {
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x - 2, y + 0.5, x - 3.6, y + 2.4);
  }
  ctx.strokeStyle = g.ink(FUR.shadow, 0.38);
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
  traceBody(ctx, rig);
  g.stroke(FUR.outline);
  if (bare) drawTufts(g, TUFTS.back, rig.scruff);
  if (rig.scruff > 1) drawTufts(g, TUFTS.scruff, rig.scruff);
}

// The haunch: a darker, soft thigh over the top of the near hind leg.
function drawHaunch(g, rig) {
  const { ctx } = g;
  const show = 1 - rig.lying;
  if (show <= 0) return;
  g.oval(-24, -30, 14.5, 16, -0.15);
  g.fill(FUR.shadow, 0.2 * show);
  ctx.beginPath();
  ctx.moveTo(-15.5, -44);
  ctx.bezierCurveTo(-8.5, -39, -8.5, -26, -14.5, -18);
  ctx.strokeStyle = g.line(FUR.outline, 0.4 * show);
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function traceSkull(ctx) {
  ctx.moveTo(-19, -8.5);
  ctx.bezierCurveTo(-18, -14.5, -12.5, -17.6, -5.5, -17.5);
  ctx.bezierCurveTo(2, -17.4, 9, -16.2, 14.5, -14.8);
}

// A brick with rounded corners: straight from forehead to nose, a deep blunt muzzle, a heavy jaw.
function traceHead(ctx, closed) {
  ctx.beginPath();
  traceSkull(ctx);
  ctx.bezierCurveTo(19.4, -13.6, 20.8, -10, 20.6, -5);
  ctx.bezierCurveTo(20.5, -1, 20.6, 3, 19.6, 6.2);
  ctx.bezierCurveTo(18.6, 9.6, 15, 11.2, 10, 11.8);
  ctx.bezierCurveTo(2, 12.8, -8, 14.4, -14.5, 10.5);
  if (closed) {
    ctx.bezierCurveTo(-19.5, 7, -21, -1, -19, -8.5);
    ctx.closePath();
  }
}

function drawEar(g, x, y, rot, tone, inner) {
  const { ctx } = g;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  g.oval(0, -2.3, 2.9, 3.4);
  g.shape(tone, FUR.outline, 2.2);
  if (inner) {
    g.oval(0.25, -2, 1.25, 1.75);
    g.fill(FUR.earInner, 0.6);
  }
  ctx.restore();
}

function drawEye(g, rig) {
  const { ctx } = g;
  const x = -3.5;
  const dazed = smooth(rig.fall.any);
  const y = lerp(-6.6, -5, dazed);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1.22, 1.22);
  ctx.translate(-x, -y);
  if (dazed < 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1 - dazed, 1 - dazed);
    ctx.translate(-x, -y);
    drawLid(g, rig, x, y);
    ctx.restore();
  }
  if (dazed > 0) {
    ctx.translate(x, y);
    ctx.scale(dazed, dazed);
    ctx.translate(-x, -y);
    g.oval(x, y, 4.6, 4.6);
    g.shape(FUR.belly, FUR.outline, 1.2);
    ctx.beginPath();
    const spin = rig.time * 5;
    for (let i = 0; i <= 13; i++) {
      const a = spin + i * 0.75;
      const r = 0.3 + i * 0.26;
      if (i) ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      else ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    g.stroke(FUR.eye, 1.3);
  }
  ctx.restore();
}

function drawLid(g, rig, x, y) {
  const { ctx } = g;
  if (rig.eye === 'squeeze') {
    ctx.beginPath();
    ctx.moveTo(x - 3.2, y - 2.8);
    ctx.lineTo(x + 2.6, y);
    ctx.lineTo(x - 3.2, y + 2.8);
    g.stroke(FUR.eye, 2);
  } else if (rig.eye === 'closed') {
    ctx.beginPath();
    ctx.moveTo(x - 3.4, y + 0.4);
    ctx.quadraticCurveTo(x, y + 2.8, x + 3.4, y + 0.2);
    g.stroke(FUR.eye, 1.8);
  } else {
    // a small dark eye under a heavy, softly arched lid
    g.oval(x, y, 3.5, 3.5);
    g.fill(FUR.eye);
    ctx.beginPath();
    // (`glare` lowers the lid toward the nose: calm for the knight, fierce for the barbarian)
    const glare = rig.glare;
    ctx.moveTo(x - 4.3, y - 0.1 - glare);
    ctx.quadraticCurveTo(x, y - 1.45 + glare * 0.5, x + 4.3, y - 0.5 + glare * 1.3);
    ctx.arc(x, y - 0.3, 4.3, 0, Math.PI, true);
    ctx.closePath();
    g.fill(FUR.lid);
    ctx.beginPath();
    ctx.moveTo(x - 4.4, y + 0.1 - glare);
    ctx.quadraticCurveTo(x, y - 1.45 + glare * 0.5, x + 4.2, y - 0.5 + glare * 1.3);
    g.stroke(FUR.eye, 1.32);
    g.oval(x + 1.17, y + 0.7, 1.03, 1.03);
    g.fill(FUR.cream);
  }
}

// The dark nose patch wraps round the top front corner of the muzzle.
function drawNose(g) {
  const { ctx } = g;
  ctx.beginPath();
  ctx.moveTo(11, -15.8);
  ctx.bezierCurveTo(16, -15.2, 20.7, -13.6, 20.7, -7.6);
  ctx.bezierCurveTo(20.8, -4.8, 19.4, -3.6, 17.6, -3.6);
  ctx.bezierCurveTo(14.4, -5.4, 12, -10, 11, -15.8);
  g.fill(FUR.nose);
  g.oval(17.5, -8.6, 1.45, 2.1, 0.5);
  g.fill(FUR.eye, 0.85);
  ctx.beginPath();
  ctx.moveTo(14, -13.6);
  ctx.quadraticCurveTo(16.6, -13.2, 18.2, -11.6);
  ctx.strokeStyle = g.ink(FUR.rim, 0.4);
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function drawMouth(g, rig) {
  const { ctx } = g;
  ctx.beginPath();
  ctx.moveTo(20.4, -3.6);
  ctx.lineTo(19.9, 2.2);
  if (rig.eye === 'squeeze' && rig.fall.any === 0) {
    g.stroke(FUR.outline, 1.5);
    g.oval(17.2, 5.2, 2.2, 2.6, 0.2);
    g.shape(FUR.nose, FUR.outline, 1.2);
    return;
  }
  ctx.quadraticCurveTo(16.8, 6, 12, 3.2);
  g.stroke(FUR.outline, 1.5);
  if (rig.fall.any > 0) {
    const show = smooth(rig.fall.any);
    g.oval(18.4, 3.4 + 4.4 * show, 2.6 * show, 4.4 * show, 0.35);
    g.shape(FUR.tongue, FUR.outline, 1.1 * show);
  }
}

function inHead(ctx, rig, draw) {
  const { head } = rig;
  ctx.save();
  ctx.translate(head.x + NECK.x * HEAD_SCALE, head.y + NECK.y * HEAD_SCALE);
  ctx.rotate(head.rot);
  ctx.scale(HEAD_SCALE, HEAD_SCALE);
  ctx.translate(-NECK.x, -NECK.y);
  draw();
  ctx.restore();
}

// What sits behind the head: the far ear, the brow of the far eye and the far parts of the headgear.
function drawHeadBack(g, rig, look, bare) {
  drawEar(g, -9.5, -16, -0.15 - rig.earFlick * 0.45, FUR.far, false);
  g.oval(-0.6, -16.4, 4.4, 2.7, 0.05);
  g.shape(FUR.far, FUR.outline, 2.2);
  if (!bare) look.behindHead(g, rig);
}

function drawHead(g, rig, look, bare) {
  const { ctx } = g;
  const flick = rig.earFlick;
  traceHead(ctx, true);
  ctx.fillStyle = g.grad(0, -18, 0, 13, [[0, FUR.back], [0.42, FUR.base], [1, FUR.light]]);
  ctx.fill();
  ctx.save();
  ctx.clip();
  g.oval(11, 2, 11, 9.5);
  g.fill(FUR.belly, 0.5);
  g.oval(-5, 7, 10, 6.5);
  g.fill(FUR.light, 0.3);
  g.oval(1.9, 1.3, 4.9, 2.8, -0.08);
  g.fill(FUR.blush, 0.78);
  // the top of the head: its far side in shade along the outline, warm light on the near brow
  ctx.beginPath();
  traceSkull(ctx);
  ctx.strokeStyle = g.ink(FUR.far, 0.4);
  ctx.lineWidth = 7.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-15.5, -11.2);
  ctx.bezierCurveTo(-9, -14.2, 2, -13.9, 12.4, -11.4);
  ctx.strokeStyle = g.ink(FUR.rim, 0.5);
  ctx.lineWidth = 3.2;
  ctx.stroke();
  drawNose(g);
  ctx.restore();
  traceHead(ctx, false);
  g.stroke(FUR.outline);
  drawMouth(g, rig);
  if (!bare) look.face(g, rig);
  drawEye(g, rig);
  if (!bare) look.headgear(g, rig);
  drawEar(g, -14 - flick * 0.8, -13.6 - flick * 0.6, -0.42 - flick * 0.85 - rig.lying * 0.5, FUR.base, true);
  if (!bare) look.overHead(g, rig);
}

// Three little stars circling a dazed head. Drawn in local space and kept inside the bounds.
function drawDizzy(g, rig) {
  const { ctx } = g;
  const alpha = rig.fall.any;
  const box = FIGHTER_METRICS.bounds;
  const cx = clamp(rig.crown.x - rig.lying * 6, box.left + 25, box.right - 25);
  const cy = Math.max(rig.crown.y - rig.lying * 16, box.top + 14);
  for (let i = 0; i < 3; i++) {
    const a = rig.time * 3.2 + (i * TAU) / 3;
    const depth = Math.sin(a);
    g.sparkle(cx + Math.cos(a) * 16, cy + depth * 5, 5.1 + depth * 0.7);
    ctx.fillStyle = g.ink(STYLE.palette.knight.goldLight, alpha);
    ctx.fill();
    g.stroke(STYLE.palette.knight.goldLine, 1.45, alpha);
  }
}

// Concentric sweeps in ground space, independent of the lunging and breathing transforms.
function drawSmear(g, trail, tone) {
  const { ctx } = g;
  const { theta, reach, sweep, span, alpha, early, start } = trail;
  const tail = theta - span;
  // For a rearward cut the trailing end can be lower than the tip.
  const crossesBottom = wrap(theta - Math.PI / 2);
  const low = crossesBottom >= 0 && crossesBottom <= span ? 1 : Math.max(0.1, Math.sin(tail));
  const r = Math.min(sweepRadius(theta, reach), 55 / low);
  const inner = r * 0.55;
  const wash = (color, opacity) => g.grad(
    r * Math.cos(tail), r * Math.sin(tail), r * Math.cos(theta), r * Math.sin(theta),
    [[0, color, 0], [0.55, color, opacity * alpha * 0.62], [1, color, opacity * alpha]]);
  ctx.save();
  // Keep the original gradient and round contact cap. Only a fading rim
  // precedes the starting ray, and it dies away as the bright tail catches up.
  if (start > tail) {
    const taper = Math.min(18 * DEG, start - tail);
    const a = start - taper;
    const width = (r - 1) * Math.sin(taper);
    ctx.beginPath();
    ctx.arc(0, 0, r - 1, a, start);
    ctx.lineCap = 'butt';
    ctx.strokeStyle = g.grad(0, 0, -width * Math.sin(a), width * Math.cos(a),
      [[0, STYLE.flash, 0], [1, STYLE.flash, 0.4 * alpha * ramp(0, 36 * DEG, start - tail)]]);
    ctx.lineWidth = 2.7;
    ctx.stroke();
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r + 2, start, start + sweep);
    ctx.closePath();
    ctx.clip();
  }
  ctx.beginPath();
  ctx.arc(0, 0, r - 1, tail, theta);
  ctx.lineTo(inner * Math.cos(theta - 0.13), inner * Math.sin(theta - 0.13));
  ctx.quadraticCurveTo(inner * Math.cos(tail), inner * Math.sin(tail),
    (r - 1) * Math.cos(tail), (r - 1) * Math.sin(tail));
  ctx.closePath();
  ctx.fillStyle = wash(tone, 0.67 + 0.19 * early);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, r - 1, tail, theta);
  ctx.strokeStyle = wash(STYLE.flash, 0.86 + 0.1 * early);
  ctx.lineWidth = 2.7;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.86, tail + 0.28, theta - 0.06);
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
}

function drawWeapon(g, look, x, y, phi, reach, scale, shorten) {
  const { ctx } = g;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(phi);
  if (scale) ctx.scale(scale, scale);
  if (Math.cos(phi) < 0) ctx.scale(1, -1); // keep the lit edge on top
  if (shorten && look === KNIGHT) ctx.scale(shorten, 1);
  look.weapon(g, shorten && look === BARBARIAN ? 14 + (reach - 14) * shorten : reach);
  ctx.restore();
}

function drawPaw(g, x, y) {
  const { ctx } = g;
  g.oval(x, y, 4.9, 4.7);
  g.shape(FUR.light, FUR.outline, 2.2);
  ctx.beginPath();
  ctx.moveTo(x - 1.4, y - 1.6);
  ctx.lineTo(x - 1.6, y + 1.8);
  ctx.moveTo(x + 1.4, y - 1.8);
  ctx.lineTo(x + 1.2, y + 1.6);
  g.stroke(FUR.outline, 1, 0.55);
}

function drawArmAndWeapon(g, rig, look, bare) {
  const { ctx } = g;
  const { weapon, arm, limp, fall } = rig;
  drawLimb(g, arm, arm.asLeg, rig.sole);
  if (bare) return;
  if (look.shoulder && limp < 1) {
    ctx.save();
    ctx.translate(arm.ax, arm.ay);
    ctx.scale(1 - limp, 1 - limp);
    look.shoulder(g, { ax: 0, ay: 0 });
    ctx.restore();
  }
  if (limp > 0) drawDroppedWeapon(g, rig, look);
  else drawWeapon(g, look, weapon.hx, weapon.hy, weapon.phi, weapon.reach, weapon.scale, weapon.shorten);
  // Uncurl the paw over the handle while the foreleg unfolds underneath.
  const grip = 1 - smooth(ramp(0.06, 0.68, fall.drop));
  if (grip > 0) {
    ctx.save();
    ctx.translate(arm.bx, arm.by);
    ctx.scale(grip, grip);
    drawPaw(g, 0, 0);
    ctx.restore();
  }
}

// The tell of a telegraphed windup: a growing sparkle inside a pulsing ring, near the weapon's
// tip. Drawn in local space over everything, so it is never hidden, and kept inside the bounds.
function drawGlint(g, rig) {
  const { ctx } = g;
  const { weapon } = rig;
  const glint = weapon.glint;
  const pulse = 0.94 + 0.06 * Math.sin(rig.time * 16);
  const ring = 7 + 12 * glint * pulse;
  const at = weapon.reach * 0.86;
  const p = toLocal(rig.group, weapon.hx + Math.cos(weapon.phi) * at, weapon.hy + Math.sin(weapon.phi) * at);
  const box = FIGHTER_METRICS.bounds;
  const x = clamp(p.x, box.left + ring + 4, box.right - ring - 4);
  const y = clamp(p.y, box.top + ring + 4, box.bottom - ring - 4);
  g.oval(x, y, ring, ring);
  ctx.strokeStyle = g.ink(STYLE.flash, 0.85 * glint);
  ctx.lineWidth = 2.6;
  ctx.stroke();
  g.sparkle(x, y, (6 + 12 * glint) * pulse);
  g.fill(STYLE.flash, 0.95 * Math.min(1, glint * 2));
}

// The dropped weapon tumbles from the paw to the ground in front of the fighter.
function drawDroppedWeapon(g, rig, look) {
  const { weapon, group, fall } = rig;
  const e = smooth(fall.drop);
  const from = toLocal(group, weapon.hx, weapon.hy);
  const rest = look.dropped;
  const reach = lerp(weapon.reach, look.weaponLength, e);
  const start = weapon.phi + group.rot;
  const phi = start + wrap(rest.angle - start) * e + Math.sin(e * Math.PI) * 0.7;
  let x = lerp(from.x, rest.x, e);
  let y = lerp(from.y, rest.y, e) - Math.sin(e * Math.PI) * 9;
  // a blow can knock the falling weapon outward: push it back so its head stays in the box
  const { back, r } = look.weaponHead;
  const hx = x + Math.cos(phi) * (reach - back);
  const hy = y + Math.sin(phi) * (reach - back);
  x += clamp(hx, r - REACH_BOX.x, REACH_BOX.x - r) - hx;
  y += clamp(hy, REACH_BOX.top + r, REACH_BOX.bottom - r) - hy;
  // Leave the body's transform gradually, in the same layer as the held weapon.
  const at = toFigure(group, x, y);
  const { ctx } = g;
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(lerp(1, 1 / group.sx, e), lerp(1, 1 / group.sy, e));
  drawWeapon(g, look, 0, 0, phi - group.rot, reach);
  ctx.restore();
}

function inBody(ctx, rig, draw) {
  ctx.save();
  ctx.translate(PIVOT.x + rig.body.x, PIVOT.y + rig.body.y);
  ctx.rotate(rig.body.rot);
  ctx.translate(-PIVOT.x, -PIVOT.y);
  draw();
  ctx.restore();
}

function drawFigure(g, rig, look, bare) {
  const { ctx } = g;
  const { legs, lying } = rig;
  // The feet swing up from their planted positions as the belly rolls into view.
  const turn = smooth(ramp(0.08, 0.91, lying));
  const reveal = smooth(ramp(0, 0.25, rig.fall.k));
  const feet = [legs.farHind, legs.farFront, legs.nearHind];
  if (!bare) inBody(ctx, rig, () => look.behindBody(g, rig));
  if (reveal < 1) {
    for (const l of feet) {
      // Tuck the standing legs under the barrel as the soles turn toward us.
      drawLimb(g, reveal ? { ...l, by: lerp(l.by, l.ay, reveal * reveal) } : l, 1);
    }
  }
  inBody(ctx, rig, () => {
    drawBody(g, rig, bare);
    drawHaunch(g, rig);
    if (!bare) look.overBody(g, rig);
  });
  if (reveal > 0) {
    for (const l of feet) {
      const bx = lerp(l.bx, l.fx, turn);
      const by = lerp(l.by, l.fy, turn);
      ctx.save();
      ctx.translate(bx, by - 5);
      ctx.scale(reveal, reveal);
      ctx.translate(-bx, 5 - by);
      drawLimb(g, { ...l, ax: lerp(bx, l.ax, turn), ay: lerp(by - 6, l.ay, turn),
        bx, by, tone: FUR.base }, 1, easeOut(turn));
      ctx.restore();
    }
  }
  // The cheek and helmet always occlude the weapon, even mid-turn.
  inBody(ctx, rig, () => inHead(ctx, rig, () => drawHeadBack(g, rig, look, bare)));
  drawArmAndWeapon(g, rig, look, bare);
  inBody(ctx, rig, () => inHead(ctx, rig, () => drawHead(g, rig, look, bare)));
  if (!bare) inBody(ctx, rig, () => look.front(g, rig));
}

// Water stays level in local space while the animal tips in. The meniscus
// in front traces the same curve that hides the submerged part of the rig.
function waterEdge(ctx, y) {
  ctx.beginPath();
  ctx.moveTo(-40, y - 2);
  ctx.bezierCurveTo(-29, y + 6, 21, y + 8, 40, y - 2);
}

function ripples(g, water) {
  const { ctx, time } = g;
  const { foam, deep } = STYLE.palette.pool;
  const fade = smooth(ramp(0.23, 0.83, water));
  g.oval(0, 1, 35, 8);
  g.fill(deep, 0.5 * fade);
  for (const offset of [0, 0.5]) {
    const t = (time / 2.8 + offset) % 1;
    const a = Math.sin(t * Math.PI) * fade;
    ctx.beginPath();
    ctx.ellipse(0, 1, 31 + 8 * t, 7 + 9 * t, 0, -0.9, 0.55 + t);
    g.stroke(foam, 1.6, a * 0.7);
    ctx.beginPath();
    ctx.ellipse(0, 1, 31 + 8 * t, 7 + 9 * t, 0, 1.33 + t, 2.9 + t * 0.6);
    g.stroke(foam, 1.6, a * 0.8);
    ctx.beginPath();
    ctx.ellipse(0, 1, 31 + 8 * t, 7 + 9 * t, 0, 3.65, 4.7);
    g.stroke(foam, 1.4, a * 0.7);
  }
}

function drawSwimmer(g, rig, look, bare, water) {
  const { ctx, time } = g;
  const sink = smooth(ramp(0.05, 0.76, water));
  const float = smooth(ramp(0.7, 1, water));
  const tip = Math.sin(Math.PI * water);
  // A downward aim can start well below the feet. Bring the surface
  // up to meet it, without cutting off its tip on the first frame.
  const { group, weapon, arm } = rig;
  const down = smooth(ramp(0, 0.82, Math.sin(weapon.phi)));
  const surface = (6 + 55 * down) * (1 - smooth(ramp(0, 0.44, water)));
  const spread = 1.25 - 0.31 * float;
  const bob = Math.sin(time * IDLE + 0.6);
  rig.eye = water > 0.15 ? 'closed' : rig.eye;
  // The hand lets go as it dips below the surface. The loose weapon
  // continues downward, even if it was pointing straight up on entry.
  const dip = 34 * smooth(ramp(0.04, 0.56, water));
  const release = smooth(ramp(0.46, 0.91, water));
  arm.by += dip;
  weapon.hy += dip + release * 68;
  ctx.scale(1 - 0.085 * float, 1 - 0.06 * float);
  ripples(g, water);
  ctx.save();
  ctx.scale(spread, 1);
  waterEdge(ctx, surface);
  ctx.lineTo(100, surface - 2);
  ctx.lineTo(100, -110);
  ctx.lineTo(-100, -110);
  ctx.lineTo(-100, surface - 2);
  ctx.closePath();
  ctx.clip();
  ctx.scale(1 / spread, 1);
  ctx.translate(-12 * tip, (look === KNIGHT ? 48 : 42) * sink - 6 * float + bob * float);
  ctx.rotate(0.38 * tip);
  ctx.scale(1 - 0.19 * sink, group.sy * (1 - 0.05 * tip));
  drawFigure(g, rig, look, bare);
  ctx.restore();
  const alpha = smooth(ramp(0.07 + 0.17 * down, 0.5, water));
  ctx.save();
  ctx.translate(0, surface);
  ctx.scale(spread, 1);
  waterEdge(ctx, 0);
  g.stroke(STYLE.palette.arena.waterLight, 5, 0.7 * alpha);
  g.stroke(STYLE.palette.pool.foam, 1.65, alpha);
  for (const [x, y, rx] of [[-29, 2, 4.6], [-21, 4.1, 1.7], [17, 4.8, 3.4], [30, 2, 2.3]]) {
    g.oval(x, y + 0.6 * bob, rx, 1.3, -x * 0.006);
    g.fill(STYLE.palette.pool.foam, 0.9 * alpha);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------
// contract

// A pose as the rig reads it. A missing field is a neutral idle; so is anything that is not a
// finite number, or a swing whose phase is not one of the three (nothing non-finite may reach a
// gradient or a transform).
function readPose(pose) {
  const q = pose || {};
  const aim = num(q.aim);
  const s = q.swing;
  return {
    time: clamp(num(q.time), -1e9, 1e9),
    facing: num(q.facing, 1) < 0 ? -1 : 1,
    aim,
    move: clamp(num(q.move)),
    walkCycle: num(q.walkCycle) % 1,
    swing: s && PHASES[s.phase] === true ? { phase: s.phase, t: clamp(num(s.t)), angle: num(s.angle, aim) } : null,
    hit: clamp(num(q.hit)),
    hitAngle: num(q.hitAngle),
    flash: clamp(num(q.flash)),
    defeat: clamp(num(q.defeat)),
    roll: q.roll ? { t: clamp(num(q.roll.t)), angle: num(q.roll.angle, aim) } : null,
    water: clamp(num(q.water)),
    charge: clamp(num(q.charge)),
    telegraph: clamp(num(q.telegraph)),
  };
}

export function drawFighterShadow(ctx, pose) {
  const water = clamp(num(pose?.water));
  if (water >= 0.5) return;
  const defeat = water ? 0 : clamp(num(pose?.defeat));
  const k = fallCurve(defeat).k;
  const tuck = !water && !defeat && pose?.roll ? tuckAt(clamp(num(pose.roll.t))) : 0;
  ctx.save();
  if (water) ctx.globalAlpha *= 1 - 2 * water;
  if (tuck) ctx.scale(1 - 0.24 * tuck, 1 - 0.17 * tuck);
  ctx.fillStyle = 'rgba(52,70,28,0.14)';
  ctx.beginPath();
  ctx.ellipse(0, 1.5 + 3 * k, 32 + 12 * k, 13 + 3 * k, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(52,70,28,0.2)';
  ctx.beginPath();
  ctx.ellipse(0, 1.5 + 3 * k, 26 + 12 * k, 9.5 + 3 * k, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

export function drawFighter(ctx, classId, pose, opts) {
  const p = readPose(pose);
  const id = classId === 'barbarian' ? classId : 'knight'; // an unknown class is drawn as the knight
  const look = LOOKS[id];
  const shadow = !opts || opts.shadow !== false;
  const bare = !!opts && opts.bare === true; // the animal alone, for art checks
  if (shadow) drawFighterShadow(ctx, p);
  const g = makeBrush(ctx, p.flash);
  g.charge = p.charge * (1 - smooth(ramp(0, 0.35, p.water)));
  g.time = p.time;
  const roll = p.water || p.defeat ? null : p.roll;
  const tuck = roll ? tuckAt(roll.t) : 0;
  const motion = p.water || roll
    ? { ...NEUTRAL, facing: p.facing, aim: roll ? roll.angle : p.aim, time: p.time, water: p.water }
    : p;
  const rig = buildRig(look, motion, tuck, CONFIG.kits[id]);
  if (tuck) curlRig(rig, look, tuck, roll.t);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.scale(p.facing < 0 ? -1 : 1, 1);
  if (p.water) {
    drawSwimmer(g, rig, look, bare, p.water);
    ctx.restore();
    return;
  }
  if (tuck) tumble(ctx, roll, look, tuck);
  if (rig.weapon.trail && !bare) drawSmear(g, rig.weapon.trail, look.smear);
  ctx.save();
  ctx.translate(rig.group.x, rig.group.y);
  ctx.rotate(rig.group.rot);
  ctx.scale(rig.group.sx, rig.group.sy);
  drawFigure(g, rig, look, bare);
  ctx.restore();
  if (rig.weapon.glint > 0 && rig.limp === 0 && !bare) drawGlint(g, rig);
  if (rig.fall.any > 0) drawDizzy(g, rig);
  ctx.restore();
}

export function demoPose(anim, time, overrides = {}, classId = 'knight') {
  const over = overrides || {};
  time = num(time);
  const pose = { ...NEUTRAL, time };
  const kit = classId === 'barbarian' ? CONFIG.kits.barbarian : CONFIG.kits.knight;
  const { windup, active, cooldown } = kit.swing;
  const angle = num(over.aim);
  if (anim === 'walk') {
    pose.move = 1;
    pose.walkCycle = ((time * CONFIG.fighter.moveSpeed) / STYLE.anim.walkCycleDistance) % 1;
  } else if (anim === 'swing') {
    const t = time % (Math.max(cooldown, windup + active) + 0.7);
    if (t < windup) pose.swing = { phase: 'windup', t: t / windup, angle };
    else if (t < windup + active) pose.swing = { phase: 'active', t: (t - windup) / active, angle };
    else if (t < cooldown) pose.swing = { phase: 'recover', t: (t - windup - active) / (cooldown - windup - active), angle };
  } else if (anim === 'roll') {
    const rest = 0.55;
    const t = time % (kit.roll.time + 2 * rest) - rest;
    if (t >= 0 && t < kit.roll.time) pose.roll = { t: t / kit.roll.time, angle };
  } else if (anim === 'water') {
    const plunge = CONFIG.water.plungeTime;
    pose.water = Math.min(1, (time % (plunge + 3.6)) / plunge);
  } else if (anim === 'hit') {
    const t = time % 1.2;
    pose.hit = Math.max(0, 1 - t / CONFIG.hit.reactTime);
    pose.flash = Math.max(0, 1 - t / CONFIG.hit.flashTime);
    pose.hitAngle = Math.PI;
  } else if (anim === 'defeat') {
    const t = time % (STYLE.anim.defeatTime + 1.8);
    pose.defeat = Math.min(1, t / STYLE.anim.defeatTime);
  }
  return readPose({ ...pose, ...over });
}
