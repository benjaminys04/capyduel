// Training dummy art (SPEC.md 6.3, 7.4, 7.5): a wooden stick figure planted at the local origin.
// A post in a mound of earth, a crossbar lashed on with rope, a round head with a painted face.
// Every piece is drawn in "home" coordinates (the standing figure; origin = the ground point under
// the post, up is negative y). A pose only moves the pieces: the wobble leans them (a blow across the
// screen) or nods them toward or away from the viewer (a blow down or up the screen), the break tosses
// them to the ground, the reset tosses them back.
import { CONFIG } from '../config.js';
import { STYLE } from './style.js';

const TAU = Math.PI * 2;
const LINE = STYLE.outline;
const FOOT = CONFIG.training.dummy.radius;
const BARE = Math.min(...CONFIG.training.dummy.armorOptions); // the lowest armor option wears no props

// barY: the bar (10 wu tall, centred here) floats 8 wu clear of the pot helmet and 12 of the bare head.
// bounds: every pose the game produces, a hit landing in the middle of a reset included, draws inside
// x -52 to 56, y -107 to 28 (scratch/rev-extent.mjs measures it); this adds a margin.
export const DUMMY_METRICS = { barY: -108, bounds: { left: -60, top: -116, right: 60, bottom: 36 } };

// ---------------------------------------------------------------------------------------------
// Colours. tone() is the one place a colour is resolved, so the hit flash reaches all of them.

function hex(value) {
  const n = parseInt(value.slice(1), 16);
  return { r: n >> 16, g: (n >> 8) & 255, b: n & 255, level: -1, css: '' };
}

const { knight } = STYLE.palette;
const INK = {
  post: hex(STYLE.palette.arena.wood), postLight: hex('#D4A067'), postShade: hex('#9B6A3B'), postLine: hex('#7F5029'),
  bar: hex('#CD9A5E'), barLight: hex('#E7C08A'), barShade: hex('#AE7B45'), barLine: hex('#885729'),
  head: hex('#EDCF9B'), headLight: hex('#FAE7BE'), headShade: hex('#D5AC73'), headLine: hex('#96683A'),
  pith: hex('#F4DFB2'),
  paint: hex('#4A2D1C'), blush: hex('#EE8D74'),
  rope: hex('#F4E4BC'), ropeLine: hex('#A98450'),
  target: hex('#FFF3D8'), targetRed: hex('#DD5B45'), targetLine: hex('#B38650'),
  steel: hex(knight.steel), steelLight: hex(knight.steelLight), steelShade: hex(knight.steelShadow), steelLine: hex('#6B7A8F'),
  grip: hex('#7A4B2A'), gripLine: hex('#523019'),
  dirt: hex('#A47550'), dirtLight: hex('#BF9266'), dirtLine: hex('#7C5236'),
  grass: hex('#8FD060'), grassLine: hex('#55963A'), leaf: hex('#B9E46F'), leafLine: hex('#5E9E3C'),
};
const FLASH = hex(STYLE.flash);
const SHADOW = 'rgba(44, 66, 22, 0.2)';

let flash = 0; // pose.flash of the dummy being drawn

function tone(c) {
  if (c.level !== flash) {
    const mix = (from, to) => Math.round(from + (to - from) * flash);
    c.css = `rgb(${mix(c.r, FLASH.r)},${mix(c.g, FLASH.g)},${mix(c.b, FLASH.b)})`;
    c.level = flash;
  }
  return c.css;
}

function ink(ctx, fill, line, width = LINE) {
  if (fill) {
    ctx.fillStyle = tone(fill);
    ctx.fill();
  }
  if (line) {
    ctx.strokeStyle = tone(line);
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(value, max));
const easeOut = (u) => u * (2 - u);
const easeBoth = (u) => u * u * (3 - 2 * u);

// ---------------------------------------------------------------------------------------------
// The pieces, in home coordinates.

const HEAD = { x: 0, y: -75, r: 15 };
const NECK = { y: -61, tilt: 0.07 };
const BAR = { y: -50, half: 29.5, thick: 11.4, tilt: -0.045 };
const TARGET = { y: -32.5, r: 7.6 };
const LID = { x: -24, y: -45, r: 11, hang: -52 };
const POT = { y: -89.5, tilt: -0.13 };
const SNAG = [[-7.4, -18.6], [-4.4, -24.6], [-1.2, -19.2], [2.6, -21.4], [7.3, -17.4]]; // the splintered top of the stump: one tall splinter on the side the blow came from
const TEAR = [[-7.3, -20.5], [-2.4, -19], [2.2, -21.5], [7.3, -20.5]]; // the torn end of the piece that snapped off

const postEdge = (y) => 7.8 - (1.5 - y) * 0.02; // half width of the tapered post

// Fresh wood at a broken end, between the snap line and a base line. side -1 mirrors the snap line.
function splinters(ctx, edge, baseY, rim, width, side = 1) {
  ctx.beginPath();
  ctx.moveTo(-side * postEdge(baseY), baseY);
  for (const [x, y] of edge) ctx.lineTo(side * x, y);
  ctx.lineTo(side * postEdge(baseY), baseY);
  if (rim) ctx.quadraticCurveTo(0, baseY + rim, -side * postEdge(baseY), baseY);
  else ctx.closePath();
  ink(ctx, INK.pith, INK.postLine, width);
}

// part: 'whole', or after the snap 'stump' and 'upper'. side: the way the pieces fell (1 right, -1 left).
function drawPost(ctx, part, side) {
  const top = part === 'stump' ? -15 : -63.5;
  const bottom = part === 'upper' ? -25 : 1.5;
  if (part !== 'stump') {
    ctx.beginPath(); // the peg the head sits on
    ctx.roundRect(-2.3, -66.5, 4.6, 4.5, 1.6);
    ink(ctx, INK.pith, INK.postLine, 1.8);
  }
  ctx.beginPath();
  ctx.moveTo(-postEdge(bottom), bottom);
  if (part === 'stump') {
    ctx.lineTo(-postEdge(top), top);
    ctx.lineTo(postEdge(top), top);
  } else {
    ctx.lineTo(-postEdge(top), top + 3.5);
    ctx.quadraticCurveTo(-postEdge(top), top, -3, top);
    ctx.lineTo(3, top);
    ctx.quadraticCurveTo(postEdge(top), top, postEdge(top), top + 3.5);
  }
  ctx.lineTo(postEdge(bottom), bottom);
  ctx.closePath();
  ink(ctx, INK.post, INK.postLine);

  ctx.beginPath(); // shaded side
  ctx.moveTo(postEdge(top) - 2.85, top + 3);
  ctx.lineTo(postEdge(bottom) - 2.85, bottom - 2);
  ink(ctx, null, INK.postShade, 3.4);
  ctx.beginPath(); // lit edge
  ctx.moveTo(-postEdge(top) + 2.6, top + 4.5);
  ctx.lineTo(-postEdge(bottom) + 2.6, bottom - 4.5);
  ink(ctx, null, INK.postLight, 1.5);

  if (part === 'whole') {
    ctx.beginPath(); // a knot: a filled spot, so it cannot be read as a ring or a digit
    ctx.ellipse(-1.4, -14.5, 1.4, 2, 0, 0, TAU);
    ink(ctx, INK.postShade);
  } else if (part === 'stump') {
    splinters(ctx, SNAG, -14, 2.8, 2, side);
  } else {
    splinters(ctx, TEAR, -26.5, 0, 1.6);
  }
}

// roll: 0 = the plaque faces us; 1 or -1 = it has turned out of sight, to the right or the left
// (the piece that snapped off rolls over as it falls, and comes to rest on its plaque).
function drawTarget(ctx, roll) {
  const { y, r } = TARGET;
  const facing = Math.cos((roll * Math.PI) / 2);
  if (facing < 0.04) return;
  ctx.save();
  ctx.translate(6.4 * Math.sin((roll * Math.PI) / 2), 0);
  ctx.scale(facing, 1);
  ctx.beginPath();
  ctx.arc(0, y, r, 0, TAU);
  ink(ctx, INK.target, INK.targetLine, 2);
  ctx.beginPath();
  ctx.arc(0, y, r * 0.6, 0, TAU);
  ink(ctx, null, INK.targetRed, 2.1);
  ctx.beginPath();
  ctx.arc(0, y, r * 0.22, 0, TAU);
  ink(ctx, INK.targetRed);
  ctx.restore();
}

function rope(ctx, x0, y0, x1, y1) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ink(ctx, null, INK.ropeLine, 5);
  ink(ctx, null, INK.rope, 2.6);
}

function drawBar(ctx, flutter) {
  const { y, half, thick } = BAR;
  ctx.beginPath();
  ctx.roundRect(-half, y - thick / 2, half * 2, thick, thick / 2);
  ink(ctx, INK.bar, INK.barLine);
  ctx.beginPath(); // underside in shade
  ctx.moveTo(-half + 4.5, y + 2.6);
  ctx.lineTo(half - 6, y + 2.6);
  ink(ctx, null, INK.barShade, 3.4);
  ctx.beginPath(); // lit top
  ctx.moveTo(-half + 5, y - 3);
  ctx.lineTo(-10, y - 3);
  ctx.moveTo(10, y - 3);
  ctx.lineTo(half - 9, y - 3);
  ink(ctx, null, INK.barLight, 1.5);
  ctx.beginPath(); // sawn end
  ctx.ellipse(half - 2.9, y, 2.7, 4.2, 0, 0, TAU);
  ink(ctx, INK.pith, INK.barLine, 1.3);
  ctx.beginPath();
  ctx.ellipse(half - 2.9, y, 0.9, 1.8, 0, 0, TAU);
  ink(ctx, null, INK.headShade, 0.9);
  rope(ctx, 6.8, y - 7, -6.8, y + 7);
  rope(ctx, -6.8, y - 7, 6.8, y + 7);
  drawSprig(ctx, flutter);
}

// A shoot on the crossbar: the wood is still a little alive. One tall leaf at the tip of the stalk and a
// small one low on the other side, so the outline is a plant and never a pair of wings. flutter turns
// it about its foot.
function drawSprig(ctx, flutter) {
  const { y } = BAR;
  ctx.save();
  turnAbout(ctx, 19.5, y - 5.2, flutter);
  ctx.beginPath();
  ctx.moveTo(19.5, y - 5.2);
  ctx.quadraticCurveTo(20, y - 9.4, 21.6, y - 12.6);
  ink(ctx, null, INK.leafLine, 1.8);
  ctx.beginPath();
  ctx.moveTo(21.6, y - 12.6);
  ctx.quadraticCurveTo(22.2, y - 18.6, 28, y - 18.4);
  ctx.quadraticCurveTo(27.6, y - 12.8, 21.6, y - 12.6);
  ctx.moveTo(20.3, y - 8.6);
  ctx.quadraticCurveTo(17.8, y - 8.2, 16.4, y - 10.8);
  ctx.quadraticCurveTo(19, y - 11.4, 20.3, y - 8.6);
  ink(ctx, INK.leaf, INK.leafLine, 1.5);
  ctx.restore();
}

// Shade on the side of a disc that faces `toward`, `depth` wide at its thickest.
function crescent(ctx, cx, cy, r, toward, depth, squash = 1) {
  const beta = Math.acos(depth / (2 * r));
  ctx.beginPath();
  ctx.ellipse(cx, cy, r, r * squash, 0, toward - Math.PI + beta, toward + Math.PI - beta);
  ctx.ellipse(cx - Math.cos(toward) * depth, cy - Math.sin(toward) * depth * squash, r, r * squash, 0, toward + beta, toward - beta, true);
  ctx.closePath();
}

function drawFace(ctx, mood) {
  const { x, y } = HEAD;
  const eyeY = y + 2;
  ctx.beginPath();
  ctx.ellipse(x - 8.9, y + 6.3, 2.7, 1.8, 0, 0, TAU);
  ctx.ellipse(x + 8.9, y + 6.3, 2.7, 1.8, 0, 0, TAU);
  ink(ctx, INK.blush);

  ctx.beginPath();
  if (mood === 'smile') {
    ctx.ellipse(x - 5.6, eyeY, 2, 2.7, 0, 0, TAU);
    ctx.ellipse(x + 5.6, eyeY, 2, 2.7, 0, 0, TAU);
    ink(ctx, INK.paint);
    ctx.beginPath(); // a glint in each eye, on the side the light comes from
    ctx.arc(x - 6.2, eyeY - 1, 0.75, 0, TAU);
    ctx.arc(x + 5, eyeY - 1, 0.75, 0, TAU);
    ink(ctx, INK.headLight);
    ctx.beginPath();
    ctx.moveTo(x - 3.4, y + 6.8);
    ctx.quadraticCurveTo(x, y + 10.4, x + 3.4, y + 6.8);
  } else if (mood === 'ouch') {
    for (const s of [-1, 1]) {
      ctx.moveTo(x + s * 8, eyeY - 2.4);
      ctx.lineTo(x + s * 4.2, eyeY);
      ctx.lineTo(x + s * 8, eyeY + 2.4);
    }
    ctx.moveTo(x + 1.9, y + 8.2);
    ctx.ellipse(x, y + 8.2, 1.9, 2.3, 0, 0, TAU);
  } else {
    for (const s of [-1, 1]) {
      ctx.moveTo(x + s * 5.6 - 2.2, eyeY - 2.2);
      ctx.lineTo(x + s * 5.6 + 2.2, eyeY + 2.2);
      ctx.moveTo(x + s * 5.6 + 2.2, eyeY - 2.2);
      ctx.lineTo(x + s * 5.6 - 2.2, eyeY + 2.2);
    }
    ctx.moveTo(x - 3.6, y + 8.4);
    ctx.quadraticCurveTo(x - 1.8, y + 6.4, x, y + 8.4);
    ctx.quadraticCurveTo(x + 1.8, y + 10.4, x + 3.6, y + 8.4);
  }
  ink(ctx, null, INK.paint, 1.7);
}

// tip: how far the painted face has slid down (+) or up (-) the ball as the head tips toward or away from the viewer.
function drawHead(ctx, mood, tip = 0) {
  const { x, y, r } = HEAD;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ink(ctx, INK.head, INK.headLine);
  crescent(ctx, x, y, r - LINE / 2 + 0.15, 0.95, 4.2);
  ink(ctx, INK.headShade);
  ctx.beginPath();
  ctx.ellipse(x - 6, y - 8, 4.6, 2.8, -0.6, 0, TAU);
  ink(ctx, INK.headLight);
  ctx.beginPath(); // grain of the turned wood
  ctx.moveTo(x + 4.6, y - 11.4);
  ctx.quadraticCurveTo(x + 10.2, y - 9.2, x + 11.8, y - 3.4);
  ctx.moveTo(x + 6.4, y - 8.2);
  ctx.quadraticCurveTo(x + 8.8, y - 6.6, x + 9.4, y - 4.2);
  ink(ctx, null, INK.headShade, 1.4);
  ctx.translate(0, y + tip); // the face slides and flattens toward the edge of the ball
  ctx.scale(1, 1 - 0.06 * Math.abs(tip));
  ctx.translate(0, -y);
  drawFace(ctx, mood);
}

// handle: 1 = it sticks out to the right, -1 = to the left (the pot turns as it falls).
function drawPot(ctx, handle) {
  const reach = 18.5 * Math.abs(handle);
  ctx.beginPath();
  ctx.roundRect(handle < 0 ? -10 - reach : 10, -89.8, reach, 4.6, Math.min(2.3, reach / 2));
  ink(ctx, INK.grip, INK.gripLine, 2);
  ctx.beginPath();
  ctx.roundRect(-11.6, -95.2, 23.2, 13, 3.6);
  ink(ctx, INK.steel, INK.steelLine);
  ctx.beginPath();
  ctx.moveTo(7.9, -91.8);
  ctx.lineTo(7.9, -87);
  ink(ctx, null, INK.steelShade, 3.4);
  ctx.beginPath();
  ctx.moveTo(-7.6, -92);
  ctx.lineTo(-7.6, -88.4);
  ink(ctx, null, INK.steelLight, 2.3);
  ctx.beginPath(); // the bottom of the pot, seen a little from above
  ctx.ellipse(0.6, -93, 6.2, 1.1, 0, 0, TAU);
  ink(ctx, INK.steelLight);
  ctx.beginPath(); // rim
  ctx.roundRect(-14.2, -86, 28.4, 4.8, 2.4);
  ink(ctx, INK.steelLight, INK.steelLine, 2);
}

// flat: 0 = held upright on the arm, 1 = lying on the ground.
function drawLid(ctx, flat) {
  const { x, y, r } = LID;
  const k = 1 - 0.56 * flat;
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * k, 0, 0, TAU);
  ink(ctx, INK.steel, INK.steelLine);
  crescent(ctx, x, y, r - LINE / 2 + 0.15, 0.95, 3.2, k);
  ink(ctx, INK.steelShade);
  ctx.beginPath();
  ctx.ellipse(x, y, r * 0.6, r * 0.6 * k, 0, 0, TAU);
  ink(ctx, null, INK.steelLight, 1.5);
  ctx.beginPath(); // a glint on the rim
  ctx.ellipse(x, y, r * 0.8, r * 0.8 * k, 0, 3.55, 4.3);
  ink(ctx, null, INK.steelLight, 1.7);
  ctx.beginPath(); // the knob follows the tilt
  ctx.arc(x, y - 4 * flat, 2.9, 0, TAU);
  ink(ctx, INK.bar, INK.barLine, 1.6);
}

function tuft(ctx, x, y, s) {
  ctx.moveTo(x - 3.2 * s, y);
  ctx.quadraticCurveTo(x - 4.4 * s, y - 3.6, x - 6 * s, y - 5.4);
  ctx.quadraticCurveTo(x - 2.2 * s, y - 4.4, x - 1.2 * s, y - 1.6);
  ctx.quadraticCurveTo(x - 0.8 * s, y - 6, x + 0.6 * s, y - 8.4);
  ctx.quadraticCurveTo(x + 1.8 * s, y - 5, x + 1.4 * s, y - 1.6);
  ctx.quadraticCurveTo(x + 3 * s, y - 4, x + 5.6 * s, y - 4.8);
  ctx.quadraticCurveTo(x + 4.2 * s, y - 2, x + 3.2 * s, y);
}

function drawMound(ctx) {
  ctx.beginPath();
  ctx.ellipse(0, 1.8, 16.2, 7.6, 0, Math.PI, TAU); // a dome of earth
  ctx.ellipse(0, 1.8, 16.2, 4.4, 0, 0, Math.PI);
  ink(ctx, INK.dirt, INK.dirtLine);
  ctx.beginPath();
  ctx.moveTo(-11.6, -0.4);
  ctx.quadraticCurveTo(-10, -2.8, -7, -3.7);
  ink(ctx, null, INK.dirtLight, 1.6);
  ctx.beginPath();
  tuft(ctx, -13, 5.8, 1);
  tuft(ctx, 12.6, 6.4, -0.9);
  ink(ctx, INK.grass, INK.grassLine, 1.6);
}

// ---------------------------------------------------------------------------------------------
// Motion.

const LEAN = 0.27; // radians at the moment of impact
const NOD_TOWARD = 0.2; // how much shorter the post looks when it tips fully toward the viewer
const NOD_AWAY = 0.12; // how much taller when it tips fully away
const NOD_ARMED = 2 / 3; // with armor a blow up the screen nods only this far: the health bar is close above the helmet
const REST_FLAT = 0.3; // how flat the fallen lid lies (0 = upright, 1 = flat on the ground): it leans on the crossbar
const POT_DROP = 2; // worn, the pot sits this much lower than drawPot draws it: pulled down to just above the eyes
const WOBBLE_TURNS = 1.75;
const BOUNCE_FROM = 0.6; // pose.spawn at which the rebuilt figure starts its little bounce
const RESET_HOP = 0.7; // on the way back the pieces arc lower, so the helmet stays under the health bar

// The wobble: 1 at impact, swinging through zero and dying out. t = 0 at impact, 1 when settled.
function wave(t) {
  if (t <= 0) return 1;
  if (t >= 1) return 0;
  return (1 - t) ** 1.5 * Math.cos(t * WOBBLE_TURNS * TAU);
}

// How far a loosely fixed part trails behind the post (the lag closes as the wobble settles).
const trail = (t, lag) => wave(t - lag * (1 - t)) - wave(t);

// The pose with every field present and in range: missing ones mean settled, intact, unarmored.
function settle(pose) {
  const from = pose ?? {};
  const num = (value, fallback) => (Number.isFinite(value) ? value : fallback);
  return {
    hit: clamp(num(from.hit, 0)),
    hitAngle: num(from.hitAngle, 0),
    flash: clamp(num(from.flash, 0)),
    broken: clamp(num(from.broken, 0)),
    spawn: clamp(num(from.spawn, 1)),
    armor: num(from.armor, BARE),
  };
}

// The loose pieces. pivot: the point a piece turns about, at home. rest: where that point comes to
// rest on the ground and the turn it has made, for a blow that travelled to the right (a blow to the
// left mirrors the pile). hop: how high it pops on the way; bounce: a small one on landing. Break: it
// leaves at `from` and lands at `land` (fractions of pose.broken). Reset: it jumps back between
// `back[0]` and `back[1]` (fractions of pose.spawn). shade: its ground shadow at rest [rx, ry, below
// the pivot, angle].
const LOOSE = {
  upper: { pivot: [0, -43], rest: [16.5, -6, 1.42], hop: 2, bounce: 2, from: 0.02, land: 0.78, back: [0, 0.42], shade: [22, 4.5, 5, -0.15] },
  bar: { pivot: [0, BAR.y], rest: [-8, 10.5, -0.14], hop: 5, bounce: 3, from: 0.06, land: 0.72, back: [0.06, 0.52], shade: [29, 4.5, 4.5, -0.14] },
  head: { pivot: [HEAD.x, HEAD.y], rest: [22, 9, TAU + 0.5], hop: 22, bounce: 5, from: 0, land: 0.8, back: [0.14, 0.62], shade: [13, 4.6, 12.5, 0] },
  pot: { pivot: [0, POT.y], rest: [-20, -6, -0.35], hop: 16, bounce: 0, from: 0, land: 0.86, back: [0.24, 0.72], shade: [14, 4.2, 7.5, 0] },
  lid: { pivot: [LID.x, LID.y], rest: [-21, 13, -0.5], hop: 3, bounce: 2, from: 0.04, land: 0.7, back: [0.2, 0.66], shade: [11, 3.6, 9.5, 0] },
};
const CHIPS = [
  { pivot: [3, -17], rest: [8, 20, 2.3], hop: 14, bounce: 0, from: 0, land: 0.6, back: [0, 0.36] },
  { pivot: [-2, -22], rest: [-9, 24, -1.4], hop: 20, bounce: 0, from: 0, land: 0.7, back: [0, 0.36] },
  { pivot: [-5, -19], rest: [-27, 23, -3.5], hop: 26, bounce: 0, from: 0, land: 0.82, back: [0, 0.36] },
  { pivot: [5, -21], rest: [31, -20, 3.4], hop: 22, bounce: 0, from: 0, land: 0.76, back: [0, 0.36] },
];

// Where a loose piece is: u = 0 at home, 1 at rest on the ground.
function flight(piece, p, side) {
  let u = 0;
  let after = 0;
  let hop = piece.hop;
  if (p.broken > 0) {
    u = clamp((p.broken - piece.from) / (piece.land - piece.from));
    after = clamp((p.broken - piece.land) / (1 - piece.land));
  } else if (p.spawn < 1) {
    u = 1 - clamp((p.spawn - piece.back[0]) / (piece.back[1] - piece.back[0]));
    hop *= RESET_HOP;
  }
  const [px, py] = piece.pivot;
  const [rx, ry, turn] = piece.rest;
  const lift = hop * 4 * u * (1 - u) + piece.bounce * Math.sin(after * Math.PI) * (1 - after);
  return { u, x: (side * rx - px) * easeOut(u), y: (ry - py) * u * u - lift, r: side * turn * easeBoth(u) };
}

const fallSide = (p) => (Math.cos(p.hitAngle) < 0 ? -1 : 1);

// Moves a piece: carried by the lean of the post while it is home, then by its flight.
function carry(ctx, piece, f, lean) {
  const [px, py] = piece.pivot;
  ctx.translate(f.x, f.y);
  ctx.rotate(lean * (1 - f.u));
  ctx.translate(px, py);
  ctx.rotate(f.r);
  ctx.translate(-px, -py);
}

// The nod carries a part without changing its shape: its centre goes where the foreshortened post takes it.
function nodTo(ctx, cx, cy, m) {
  ctx.translate(0, (m.bob - 1) * (cx * Math.sin(m.lean) + cy * Math.cos(m.lean)));
}

function turnAbout(ctx, px, py, angle) {
  ctx.translate(px, py);
  ctx.rotate(angle);
  ctx.translate(-px, -py);
}

function drawChips(ctx, p, side) {
  ctx.beginPath();
  for (const chip of CHIPS) {
    const f = flight(chip, p, side);
    // they grow out of the break, and on the way back they shrink into the post
    const size = p.broken > 0 ? Math.min(1, 0.3 + 3 * f.u) : Math.sqrt(f.u);
    if (size <= 0) continue;
    ctx.save();
    ctx.translate(chip.pivot[0] + f.x, chip.pivot[1] + f.y);
    ctx.rotate(f.r);
    ctx.roundRect(-3.3 * size, -1.5 * size, 6.6 * size, 3 * size, 0.9 * size);
    ctx.restore();
  }
  ink(ctx, INK.pith, INK.headLine, 1.3);
}

// How a pose moves the standing figure. lean: the post, about the ground point, for the part of the
// blow that runs across the screen. drag, swing, flutter: how far the head, the hanging lid and the
// sprig trail behind the post. nod: the part of the blow that runs up or down the screen tips the
// figure away from the viewer (-) or toward the viewer (+); bob is how tall the tipped post looks, and
// nodLag how far the loose parts trail behind it. wide, tall: the squash of the jolt and of the little
// bounce that ends the reset. hop: the helmet jumps on the head.
function motion(p) {
  const standing = p.broken === 0;
  const t = 1 - p.hit;
  const across = Math.cos(p.hitAngle);
  const depth = Math.sin(p.hitAngle);
  const sway = standing ? wave(t) : p.hit ** 3; // once it breaks it only falls away from the blow
  const lag = (amount, gain = 1) => (standing ? gain * across * trail(t, amount) : 0);
  let squash = standing ? 0.06 * p.hit ** 8 * across * across : 0;
  if (standing && p.spawn > BOUNCE_FROM && p.spawn < 1) {
    const v = (p.spawn - BOUNCE_FROM) / (1 - BOUNCE_FROM);
    squash += 0.12 * Math.sin(v * TAU) * (1 - v) ** 0.8;
  }
  const up = p.spawn ** 3; // while the pieces are still jumping back the nod is held down
  // Tipping away makes the figure taller, and with armor the helmet may only rise as far as the health
  // bar: a blow up the screen then nods two thirds as far, there and back, so the answer stays smaller
  // than the blow. (The answer to a blow down the screen rises less, and needs no limit.)
  const reach = p.armor > BARE && depth < 0 ? NOD_ARMED : 1;
  const nod = standing ? depth * sway * up * reach : 0;
  return {
    lean: LEAN * across * sway,
    drag: lag(0.07),
    swing: lag(0.14),
    flutter: lag(0.2, 1.5),
    nod,
    bob: 1 - (nod > 0 ? NOD_TOWARD : NOD_AWAY) * nod,
    nodLag: standing ? depth * trail(t, 0.1) * up : 0,
    wide: 1 + squash * 0.6,
    tall: 1 - squash,
    hop: -3 * Math.sin(Math.PI * clamp(t / 0.3)) * p.hit,
  };
}

function drawHelmet(ctx, pot, m, side) {
  const worn = 1 - pot.u;
  ctx.save();
  nodTo(ctx, 0, HEAD.y, m);
  carry(ctx, LOOSE.pot, pot, m.lean);
  turnAbout(ctx, 0, NECK.y, (NECK.tilt + 0.55 * m.drag) * worn);
  turnAbout(ctx, 0, HEAD.y, (POT.tilt + 0.5 * m.drag) * worn);
  ctx.translate(0, (m.hop + 2.5 * m.nodLag + POT_DROP) * worn);
  drawPot(ctx, Math.cos(Math.PI * pot.u * (side < 0 ? 1.7 : 0.7))); // it spins as it flies, and lands three quarters turned, handle outward
  ctx.restore();
}

function drawFigure(ctx, p) {
  const side = fallSide(p);
  const m = motion(p);
  const armed = p.armor > BARE;
  const upper = flight(LOOSE.upper, p, side);
  const bar = flight(LOOSE.bar, p, side);
  const head = flight(LOOSE.head, p, side);
  const pot = flight(LOOSE.pot, p, side);
  const lid = flight(LOOSE.lid, p, side);
  const split = upper.u > 0;
  const potBehind = pot.u > 0.6; // near the ground the pot lies behind the stump
  const mood = p.broken > 0 || head.u > 0.12 ? 'dazed' : p.hit > 0.3 ? 'ouch' : 'smile';

  ctx.save(); // behind the mound: the post, or the piece that snapped off
  ctx.scale(m.wide, m.tall);
  ctx.save();
  ctx.scale(1, m.bob); // the post foreshortens as it nods
  if (split) carry(ctx, LOOSE.upper, upper, m.lean);
  else ctx.rotate(m.lean);
  drawPost(ctx, split ? 'upper' : 'whole');
  ctx.restore();
  ctx.save(); // the plaque rides on the post and stays round
  nodTo(ctx, 0, TARGET.y, m);
  if (split) carry(ctx, LOOSE.upper, upper, m.lean);
  else ctx.rotate(m.lean);
  drawTarget(ctx, side * upper.u);
  ctx.restore();
  if (armed && potBehind) drawHelmet(ctx, pot, m, side);
  ctx.restore();

  if (split) {
    ctx.save(); // the stump: upright while broken; on the way back it takes up the lean of the piece returning to it
    if (p.broken === 0) ctx.rotate(m.lean * (1 - upper.u));
    drawPost(ctx, 'stump', side);
    ctx.restore();
  }
  drawMound(ctx); // the base: it never moves

  ctx.save(); // in front of it: the crossbar, the chips, the lid, the head, the pot
  ctx.scale(m.wide, m.tall);
  ctx.save();
  nodTo(ctx, 0, BAR.y, m);
  carry(ctx, LOOSE.bar, bar, m.lean);
  turnAbout(ctx, 0, BAR.y, (BAR.tilt + 0.3 * m.drag) * (1 - bar.u));
  drawBar(ctx, (m.flutter + 0.8 * m.nodLag) * (1 - bar.u));
  ctx.restore();
  if (split) drawChips(ctx, p, side);
  if (armed) {
    ctx.save();
    nodTo(ctx, LID.x, LID.y, m);
    carry(ctx, LOOSE.lid, lid, m.lean);
    turnAbout(ctx, LID.x, LID.hang, (BAR.tilt - 0.9 * m.swing) * (1 - lid.u));
    drawLid(ctx, REST_FLAT * lid.u + 0.45 * Math.abs(m.nodLag) * (1 - lid.u));
    ctx.restore();
  }
  ctx.save();
  nodTo(ctx, 0, HEAD.y, m);
  carry(ctx, LOOSE.head, head, m.lean);
  turnAbout(ctx, 0, NECK.y, (NECK.tilt + 0.55 * m.drag) * (1 - head.u));
  ctx.translate(0, 2.5 * m.nodLag * (1 - head.u));
  drawHead(ctx, mood, 2.4 * m.nod * (1 - head.u));
  ctx.restore();
  if (armed && !potBehind) drawHelmet(ctx, pot, m, side);
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------
// Contract.

export function demoDummyPose(anim, time) {
  const pose = { time, hit: 0, hitAngle: 0, flash: 0, broken: 0, spawn: 1, armor: 0 };
  const { dummyWobbleTime, dummyBreakTime, dummySpawnTime } = STYLE.anim;
  const blow = (t) => {
    pose.hit = clamp(1 - t / dummyWobbleTime);
    pose.flash = clamp(1 - t / CONFIG.hit.flashTime);
  };
  if (anim === 'hit') {
    blow(time % (dummyWobbleTime + 0.6));
  } else if (anim === 'break') {
    const t = time % (dummyBreakTime + 1.75);
    blow(t);
    pose.broken = clamp(t / dummyBreakTime);
  } else if (anim === 'reset') {
    const t = time % (dummySpawnTime + 1.25);
    pose.spawn = clamp(t / dummySpawnTime);
  }
  return pose;
}

export function drawDummyShadow(ctx, pose) {
  const p = settle(pose);
  const side = fallSide(p);
  const down = flight(LOOSE.upper, p, side).u;
  const drift = down > 0 ? 0 : 5 * Math.cos(p.hitAngle) * wave(1 - p.hit);
  ctx.save();
  ctx.fillStyle = SHADOW;
  for (const part of [1, 0.66]) {
    const size = part * (1 - 0.3 * down);
    ctx.beginPath();
    ctx.ellipse(1.5 + drift * (1 - part), 1.5, (FOOT - 3) * size, 7.6 * size, 0, 0, TAU);
    ctx.fill();
  }
  for (const name of p.armor > BARE ? ['upper', 'bar', 'head', 'pot', 'lid'] : ['upper', 'bar', 'head']) {
    const piece = LOOSE[name];
    const f = flight(piece, p, side);
    if (f.u <= 0.4) continue;
    const [rx, ry, below, angle] = piece.shade;
    const size = clamp((f.u - 0.4) / 0.6);
    ctx.beginPath();
    ctx.ellipse(piece.pivot[0] + f.x, piece.rest[1] + below, rx * size, ry * size, side * angle, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

export function drawDummy(ctx, pose, opts) {
  const p = settle(pose);
  if (opts?.shadow !== false) drawDummyShadow(ctx, p);
  ctx.save();
  flash = p.flash;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  drawFigure(ctx, p);
  ctx.restore();
}
