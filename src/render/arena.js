// Arena art (SPEC.md 6.3 and 7.6): the bank, the water bed and the grass (static base), the animated
// water, the shore details (static) and the banded wooden fence. World coordinates, origin at the
// arena centre, +y down. Upright things (posts, reeds) rise toward -y from their base on the ground.
import { STYLE } from './style.js';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const PAL = STYLE.palette.arena;
// The fence posts carry the full outline; the small scenery (stones, pads, reeds, bushes, clumps) uses
// 0.5 to 0.8 of it, so that it stays quieter than the fighters.
const LINE = STYLE.outline;

// Colours that only the arena uses. The shared ones come from STYLE.palette.arena.
// Entries written as 'r,g,b' are used with a changing alpha.
const INK = {
  meadowTuft: '#63A848',
  meadowLight: '164,214,112',
  meadowDark: '96,160,66',
  sandLine: '#CDAE74',
  sandWet: '#D8BC82',
  sandSpeck: '#C9AA70',
  bankFace: '#B8935C',
  waterDeep: '#47AECB',
  waterSoft: '#76CEDD',
  waterShallow: '#9BDFE6',
  waterEdge: '#C2EEEC',
  waterShade: '30,108,140',
  waterTint: '168,236,238',
  waterDark: '52,150,186',
  foam: '#F4FFFC',
  footing: '#E6CC94',
  footingLine: '#C8A86C',
  footingFace: '#A8834E',
  lawnCore: '#ACE07C',
  lawnMid: '#9BD56B',
  grassEdge: '#78BC50',
  grassRim: '66,138,50',
  grassPatchLight: '190,234,134',
  grassPatchDark: '104,176,70',
  tuftDark: '#72B44C',
  tuftLight: '#BCE98C',
  petalWhite: '#FFFAEE',
  petalPink: '#F8B9C6',
  petalYellow: '#FFE48E',
  heart: '#F2B33D',
  shadow: '48,72,26',
  woodCrown: '#F2D49A',
  woodLight: '#E6BC78',
  woodFace: '#CC9A54',
  woodShade: '#AE7A3E',
  woodRail: '#DDB06A',
  padFill: '#6CB85A',
  padFillAlt: '#82C768',
  padLight: '#A2DB80',
  padLine: '#3F8A45',
  reedStem: '#5A9A44',
  reedLeaf: '#77B857',
  reedLine: '#3C7A38',
  reedHead: '#8C5A2F',
  reedHeadLine: '#6B4226',
  stone: '#CBC2AF',
  stoneShade: '#AEA490',
  stoneLight: '#E8E1D0',
  stoneLine: '#8F8470',
  clump: '#93D169',
  clumpLine: '#4C9A41',
  bush: '#62AE4A',
  bushShade: '#4E9A40',
  bushLight: '#8DCE64',
  bushLine: '#3C873A',
};
const PETALS = [INK.petalWhite, INK.petalYellow, INK.petalPink];
const LOTUS = {
  pink: { petal: '#F7A8BD', line: '#D9788F', heart: '#FFE3E8' },
  white: { petal: '#FFF7EC', line: '#DDB9A6', heart: '#FFE9A8' },
};

// ---------------------------------------------------------------- helpers

// Stable pseudo-random number in [0, 1) from two small integers (no Math.random: details must not move).
function rand(index, salt = 0) {
  let h = Math.imul(index + 1, 0x27d4eb2d) ^ Math.imul(salt + 1, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

let ringsMemo = null;

// The radii of the three zones, read from the arena (cached: the water asks for them every frame).
function rings(arena) {
  const memo = ringsMemo;
  if (memo && memo.grass === arena.grassRadius && memo.fenceWidth === arena.fenceWidth && memo.waterWidth === arena.waterWidth) return memo;
  const fenceOut = arena.grassRadius + arena.fenceWidth;
  ringsMemo = { grass: arena.grassRadius, fenceWidth: arena.fenceWidth, fenceOut, waterWidth: arena.waterWidth, waterOut: fenceOut + arena.waterWidth };
  return ringsMemo;
}

function polar(radius, degrees) {
  return [Math.cos(degrees * DEG) * radius, Math.sin(degrees * DEG) * radius];
}

function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}

function oval(ctx, x, y, rx, ry, turn = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, turn, 0, TAU);
}

// Dashes are written as fractions of one pattern, and a whole number of patterns goes round a circle,
// so a dashed circle has no seam. `offset` slides the pattern along (1 = one whole pattern).
// The list handed to the canvas is reused, because the water sets its dashes every frame.
const dashScratch = [];

function setDash(ctx, dash, pattern, offset) {
  dashScratch.length = dash.length;
  for (let i = 0; i < dash.length; i++) dashScratch[i] = dash[i] * pattern;
  ctx.setLineDash(dashScratch);
  ctx.lineDashOffset = -pattern * offset;
}

// A smooth periodic wobble in [-1, 1] around the circle.
function wobble(angle, seed) {
  return 0.5 * Math.sin(3 * angle + seed) + 0.3 * Math.sin(7 * angle + seed * 2.3) + 0.2 * Math.sin(13 * angle + seed * 4.1);
}

// Closed smooth curve through a list of [x, y] points.
function smoothClosed(ctx, pts) {
  const n = pts.length;
  ctx.beginPath();
  ctx.moveTo((pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2);
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  }
  ctx.closePath();
}

function ringPath(ctx, radiusAt, steps = 120) {
  const pts = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * TAU;
    const r = radiusAt(a);
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  smoothClosed(ctx, pts);
}

// A blob whose colour fades to nothing at its rim.
function softBlob(ctx, x, y, rx, ry, rgb, alpha, turn = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(1, ry / rx);
  const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  fade.addColorStop(0, `rgba(${rgb},${alpha})`);
  fade.addColorStop(0.5, `rgba(${rgb},${alpha * 0.6})`);
  fade.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = fade;
  circle(ctx, 0, 0, rx);
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- plants and stones

// The blades of a tuft of grass, in units of its size: [foot x, bend x, bend y, tip x, tip y] with y
// upward. Four tufts of two, three or four blades; each is also used mirrored, which makes eight.
const TUFTS = [
  [[-0.5, -0.55, 0.6, -0.95, 1], [0, 0.05, 0.8, 0, 1.35], [0.5, 0.55, 0.6, 0.95, 1]],
  [[-0.3, -0.4, 0.7, -0.7, 1.2], [0.3, 0.4, 0.65, 0.75, 1.05]],
  [[-0.55, -0.7, 0.45, -1.15, 0.7], [-0.05, -0.1, 0.85, 0.15, 1.5], [0.45, 0.6, 0.65, 1.05, 1.1]],
  [[-0.6, -0.7, 0.5, -1.1, 0.85], [-0.15, -0.2, 0.8, -0.3, 1.3], [0.25, 0.3, 0.75, 0.45, 1.2], [0.65, 0.8, 0.4, 1.25, 0.65]],
];

// Adds a tuft of short blades to the current path. Which of the eight it is follows from where it
// stands, so a tuft never changes and the lawn is not one stamp repeated.
function tuftPath(ctx, x, y, s, lean) {
  const pick = Math.abs(Math.round(x * 7 + y * 13));
  const side = (pick >> 2) % 2 ? -s : s;
  for (const [foot, bendX, bendY, tipX, tipY] of TUFTS[pick % 4] || TUFTS[0]) {
    ctx.moveTo(x + foot * side, y);
    ctx.quadraticCurveTo(x + bendX * side, y - bendY * s, x + tipX * side + lean, y - tipY * s);
  }
}

function daisy(ctx, x, y, r, petal) {
  ctx.fillStyle = `rgba(${INK.shadow},0.2)`;
  circle(ctx, x + r * 0.15, y + r * 0.4, r * 1.2);
  ctx.fill();
  ctx.fillStyle = petal;
  ctx.beginPath();
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * TAU - Math.PI / 2;
    const px = x + Math.cos(a) * r * 0.62;
    const py = y + Math.sin(a) * r * 0.62;
    ctx.moveTo(px + r * 0.56, py);
    ctx.arc(px, py, r * 0.56, 0, TAU);
  }
  ctx.fill();
  ctx.fillStyle = INK.heart;
  circle(ctx, x, y, r * 0.42);
  ctx.fill();
}

// A few flowers of one colour close together.
function flowerCluster(ctx, x, y, count, spread, petal, seed) {
  for (let k = 0; k < count; k++) {
    const a = rand(seed, k) * TAU;
    const d = spread * (0.35 + 0.65 * rand(seed, k + 10));
    daisy(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.7, 2.5 + rand(seed, k + 20) * 1.1, petal);
  }
}

function stonePath(ctx, x, y, rx, ry) {
  ctx.beginPath();
  ctx.moveTo(x - rx, y + ry * 0.3);
  ctx.bezierCurveTo(x - rx, y - ry * 1.15, x + rx * 0.8, y - ry * 1.3, x + rx, y + ry * 0.25);
  ctx.bezierCurveTo(x + rx * 0.96, y + ry, x - rx * 0.96, y + ry, x - rx, y + ry * 0.3);
  ctx.closePath();
}

function stone(ctx, x, y, size, inWater) {
  const rx = size;
  const ry = size * 0.74;
  ctx.fillStyle = inWater ? `rgba(${INK.waterShade},0.28)` : `rgba(${INK.shadow},0.2)`;
  oval(ctx, x + rx * 0.14, y + ry * 0.66, rx * 1.12, ry * 0.5);
  ctx.fill();
  ctx.save();
  stonePath(ctx, x, y, rx, ry);
  ctx.fillStyle = INK.stone;
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = INK.stoneShade;
  oval(ctx, x + rx * 0.3, y + ry * 0.95, rx * 1.2, ry * 0.75, -0.15);
  ctx.fill();
  ctx.fillStyle = INK.stoneLight;
  oval(ctx, x - rx * 0.3, y - ry * 0.5, rx * 0.5, ry * 0.3, -0.35);
  ctx.fill();
  ctx.restore();
  stonePath(ctx, x, y, rx, ry);
  ctx.lineWidth = Math.min(LINE * 0.8, 1.1 + size * 0.08);
  ctx.strokeStyle = INK.stoneLine;
  ctx.stroke();
  if (inWater) {
    // the water closes round the stone's foot
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(244,255,252,0.75)';
    ctx.beginPath();
    ctx.ellipse(x, y + ry * 0.62, rx * 1.12, ry * 0.5, 0, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();
  }
}

// A fan of long blades.
function grassClump(ctx, x, y, size, seed) {
  ctx.fillStyle = `rgba(${INK.shadow},0.16)`;
  oval(ctx, x + 1, y + 0.5, size * 0.55, size * 0.16);
  ctx.fill();
  ctx.beginPath();
  for (let k = 0; k < 5; k++) {
    const spread = (k - 2) / 2;
    const h = size * (1 - 0.28 * Math.abs(spread)) * (0.85 + 0.3 * rand(seed, k));
    const baseX = x + spread * size * 0.2;
    const tipX = x + spread * size * 0.78 + (rand(seed, k + 9) - 0.5) * 2;
    const half = size * 0.11;
    ctx.moveTo(baseX - half, y);
    ctx.quadraticCurveTo(baseX - half + spread * size * 0.1, y - h * 0.62, tipX, y - h);
    ctx.quadraticCurveTo(baseX + half + spread * size * 0.26, y - h * 0.5, baseX + half, y);
    ctx.closePath();
  }
  ctx.fillStyle = INK.clump;
  ctx.fill();
  ctx.lineWidth = LINE * 0.52;
  ctx.strokeStyle = INK.clumpLine;
  ctx.stroke();
}

// Circles [x, y, radius] in units of the bush size.
const BUSH_LOBES = [
  [-0.72, 0.08, 0.52],
  [0.72, 0.1, 0.5],
  [-0.3, -0.3, 0.6],
  [0.32, -0.34, 0.58],
  [0, 0.14, 0.66],
];

function bushPath(ctx, x, y, s) {
  ctx.beginPath();
  for (const [lx, ly, lr] of BUSH_LOBES) {
    ctx.moveTo(x + (lx + lr) * s, y + ly * s);
    ctx.arc(x + lx * s, y + ly * s, lr * s, 0, TAU);
  }
}

function bush(ctx, x, y, s, seed) {
  ctx.fillStyle = `rgba(${INK.shadow},0.2)`;
  oval(ctx, x + s * 0.12, y + s * 0.6, s * 1.3, s * 0.36);
  ctx.fill();
  bushPath(ctx, x, y, s);
  ctx.lineWidth = LINE * 1.6; // half of it is covered by the fill
  ctx.strokeStyle = INK.bushLine;
  ctx.stroke();
  ctx.fillStyle = INK.bush;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = INK.bushShade;
  oval(ctx, x + s * 0.15, y + s * 0.72, s * 1.4, s * 0.5);
  ctx.fill();
  ctx.fillStyle = INK.bushLight;
  for (const [lx, ly, lr] of BUSH_LOBES.slice(0, 4)) {
    oval(ctx, x + (lx - lr * 0.22) * s, y + (ly - lr * 0.36) * s, lr * 0.46 * s, lr * 0.3 * s, -0.4);
    ctx.fill();
  }
  ctx.restore();
  for (let k = 0; k < 4; k++) {
    const [lx, ly, lr] = BUSH_LOBES[(k + seed) % BUSH_LOBES.length];
    const a = rand(seed, k) * TAU;
    ctx.fillStyle = PETALS[(seed + k) % 2 === 0 ? 0 : 2];
    circle(ctx, x + (lx + Math.cos(a) * lr * 0.45) * s, y + (ly + Math.sin(a) * lr * 0.4) * s, 1.5);
    ctx.fill();
  }
}

// ---------------------------------------------------------------- base: bank

// SPEC 7.7: the UI columns are fixed on the stage, x 16 to 280 and 1000 to 1264 in stage coordinates: they
// start 16 wu inside the stage's left and right edges and are 264 wu wide. The stage (SPEC 1) is 1280 wu
// wide and centred on the arena, so in world coordinates the columns begin 360 wu either side of the centre.
const HUD = { inset: 16, width: 264 };
const STAGE_HALF_WIDTH = 640;

// Sand beaches [angle in degrees, extra width in wu, half-width in degrees]: the bank is not a perfect ring.
const BEACHES = [
  [133, 22, 30],
  [45, 16, 25],
  [224, 14, 23],
  [316, 12, 21],
];

// What grows and lies on the bank. Every entry starts [angle in degrees, distance beyond the water, …].
const BANK = {
  bushes: [[139, 72, 19], [147, 55, 11.5], [131.5, 81, 12], [41, 66, 15.5], [34.5, 55, 10], [220, 72, 12.5], [322.5, 68, 11], [327.5, 55, 8]],
  stones: [[127, 28, 9.5], [132, 35, 5.5], [123.5, 37, 4], [53, 25, 8], [48.5, 32, 5], [227, 37, 8.5], [231.5, 29, 5], [311, 33, 7], [306.5, 27, 4.2]],
  clumps: [[133.5, 50, 15], [152, 31, 12], [46, 46, 14], [58, 31, 11], [234.5, 46, 12], [214, 40, 10], [318, 42, 12], [303, 38, 10]],
  // [angle, distance, flowers, spread, colour index in PETALS]
  flowers: [[129, 56, 4, 9, 0], [144, 96, 3, 8, 1], [38, 90, 3, 8, 2], [55.5, 50, 3, 8, 0], [224.5, 54, 3, 8, 1], [315, 60, 4, 9, 0], [118, 30, 2, 6, 2], [62, 28, 2, 6, 1]],
};

function beachWidth(angle) {
  let extra = 0;
  for (const [at, amount, half] of BEACHES) {
    let d = Math.abs(angle / DEG - at) % 360;
    if (d > 180) d = 360 - d;
    if (d < half) extra += amount * (0.5 + 0.5 * Math.cos((d / half) * Math.PI));
  }
  return extra;
}

// Distance from the centre to the view edge in the direction of `angle`.
function viewReach(view, angle) {
  const cx = Math.cos(angle);
  const cy = Math.sin(angle);
  const rx = cx > 1e-6 ? view.right / cx : cx < -1e-6 ? view.left / cx : Infinity;
  const ry = cy > 1e-6 ? view.bottom / cy : cy < -1e-6 ? view.top / cy : Infinity;
  return Math.min(rx, ry);
}

// The outer edge of the sand as a function of the angle. It keeps clear of the view edge: the sand is as
// wide as it wants to be or as the room allows, whichever is less. The two are joined by a smooth minimum
// (softness 2 wu), because a plain one made the outline follow the view edge in a ruler-straight line
// with a corner at each end.
function sandRadius(g, view) {
  return (angle) => {
    const want = 9 + 2.4 * wobble(angle, 1.7) + beachWidth(angle);
    const room = viewReach(view, angle) - g.waterOut - 8;
    return g.waterOut + Math.max(3, -2 * Math.log(Math.exp(-want / 2) + Math.exp(-room / 2)));
  };
}

function drawBank(ctx, g, view) {
  ctx.fillStyle = PAL.meadow;
  ctx.fillRect(view.left, view.top, view.right - view.left, view.bottom - view.top);
  // Where the calm zone begins on either side. It is measured from the stage, not from the view: a view
  // wider than the stage must not push detail under the columns. Only a narrower view moves it inward.
  const calmX = Math.min(STAGE_HALF_WIDTH, view.right, -view.left) - HUD.inset - HUD.width;
  const inView = (x, y, pad) => x > view.left + pad && x < view.right - pad && y > view.top + pad && y < view.bottom - pad;
  // True in the open corners between the water and the UI columns: the only place for eye-catching detail.
  const open = (x, y, pad) => Math.abs(x) < calmX - pad && inView(x, y, pad);
  const edge = sandRadius(g, view);

  drawMeadowTone(ctx, g, view, open, inView);
  drawSand(ctx, g, edge);
  drawBankScatter(ctx, view, edge, open, inView);
  for (const [deg, beyond, size] of BANK.clumps) {
    const [x, y] = polar(g.waterOut + beyond, deg);
    if (open(x, y, size)) grassClump(ctx, x, y, size, Math.round(deg));
  }
  BANK.flowers.forEach(([deg, beyond, count, spread, colour], i) => {
    const [x, y] = polar(g.waterOut + beyond, deg);
    if (open(x, y, spread + 6)) flowerCluster(ctx, x, y, count, spread, PETALS[colour], 300 + i);
  });
  for (const [deg, beyond, size] of BANK.stones) {
    const [x, y] = polar(g.waterOut + beyond, deg);
    if (open(x, y, size + 4)) stone(ctx, x, y, size, false);
  }
  BANK.bushes.forEach(([deg, beyond, size], i) => {
    const [x, y] = polar(g.waterOut + beyond, deg);
    if (open(x, y, size * 1.4 + 4)) bush(ctx, x, y, size, i);
  });
}

// Soft clouds of lighter and darker meadow: clear in the open corners, barely there under the UI
// columns, and gone before the view edge (the page around the stage is the plain meadow colour).
function drawMeadowTone(ctx, g, view, open, inView) {
  for (let i = 0; i < 40; i++) {
    const a = rand(i, 81) * TAU;
    const r = g.waterOut + 30 + rand(i, 82) * 90;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    const size = 34 + rand(i, 83) * 38;
    if (!open(x, y, size + 4)) continue;
    const light = i % 3 !== 0;
    softBlob(ctx, x, y, size, size * 0.6, light ? INK.meadowLight : INK.meadowDark, light ? 0.3 : 0.16, rand(i, 84) * 3);
  }
  for (let i = 0; i < 70; i++) {
    const x = view.left + rand(i, 85) * (view.right - view.left);
    const y = view.top + rand(i, 86) * (view.bottom - view.top);
    const size = 46 + rand(i, 87) * 44;
    if (open(x, y, 0) || !inView(x, y, size + 10) || Math.hypot(x, y) < g.waterOut + size) continue;
    softBlob(ctx, x, y, size, size * 0.58, INK.meadowLight, 0.13, (rand(i, 88) - 0.5) * 1.2);
  }
}

function drawSand(ctx, g, edge) {
  // The meadow darkens a touch where it meets the sand, so the sand sits a little lower.
  ringPath(ctx, edge);
  ctx.lineWidth = 8;
  ctx.strokeStyle = `rgba(${INK.meadowDark},0.3)`;
  ctx.stroke();
  ctx.fillStyle = PAL.sand;
  ctx.fill();
  ctx.lineWidth = LINE * 0.8;
  ctx.strokeStyle = INK.sandLine;
  ctx.stroke();

  // Wet sand next to the water, and a few grains.
  circle(ctx, 0, 0, g.waterOut + 2.5);
  ctx.lineWidth = 5;
  ctx.strokeStyle = INK.sandWet;
  ctx.stroke();
  ctx.fillStyle = INK.sandSpeck;
  ctx.beginPath();
  for (let i = 0; i < 150; i++) {
    const a = rand(i, 91) * TAU;
    const width = edge(a) - g.waterOut;
    if (width < 9) continue;
    const r = g.waterOut + 5 + rand(i, 92) * (width - 8);
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    ctx.moveTo(x + 1, y);
    ctx.arc(x, y, 0.7 + rand(i, 93) * 0.6, 0, TAU);
  }
  ctx.fill();
}

// Small tufts and single flowers, thicker near the water. Under the UI columns only a few faint tufts.
function drawBankScatter(ctx, view, edge, open, inView) {
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = INK.meadowTuft;
  ctx.globalAlpha = 0.75;
  ctx.beginPath();
  for (let i = 0; i < 170; i++) {
    const a = rand(i, 11) * TAU;
    const r = edge(a) + 9 + rand(i, 12) * rand(i, 13) * 140;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (open(x, y, 10)) tuftPath(ctx, x, y, 3.2 + rand(i, 14) * 2.2, (rand(i, 15) - 0.5) * 2);
  }
  ctx.stroke();
  ctx.globalAlpha = 0.3;
  ctx.beginPath();
  for (let i = 0; i < 150; i++) {
    const x = view.left + rand(i, 16) * (view.right - view.left);
    const y = view.top + rand(i, 17) * (view.bottom - view.top);
    if (open(x, y, -8) || !inView(x, y, 26) || Math.hypot(x, y) < edge(Math.atan2(y, x)) + 9) continue;
    tuftPath(ctx, x, y, 3.2 + rand(i, 18) * 2, (rand(i, 19) - 0.5) * 2);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
  for (let i = 0; i < 22; i++) {
    const a = rand(i, 21) * TAU;
    const r = edge(a) + 12 + rand(i, 22) * 100;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (open(x, y, 14)) daisy(ctx, x, y, 2.3 + rand(i, 25), PETALS[i % 3]);
  }
}

// ---------------------------------------------------------------- base: water bed

// Seen from slightly above, a bank shows a sliver of its side: the far bank at the top of the water
// ring, the island at the bottom. LIP is the height of that sliver in wu.
const LIP = 3;

// The foam where the water meets its two banks: a broken white line just off each waterline. It never
// changes, so it is drawn once, in this layer; the water layer adds the wash that comes and goes beside it.
// gap: wu between a bank and its line; bankTurn, islandTurn: where each line's dash pattern starts;
// narrowest: a channel narrower than this has no room for foam lines.
const WATERLINE = { gap: 1.6, width: 1.7, alpha: 0.66, repeat: 3, bankTurn: 0, islandTurn: 0.37, narrowest: 10, dash: [0.3, 0.045, 0.19, 0.035, 0.27, 0.06, 0.07, 0.03] };

// A dashed line that follows a waterline, `out` wu further from the bank than the foam line.
// Both banks show a sliver of their side (LIP), so the waterlines are circles centred LIP / 2 lower.
function strokeWaterline(ctx, g, island, out, dash, repeat, turn) {
  const r = island ? g.fenceOut + LIP / 2 + WATERLINE.gap + out : g.waterOut - LIP / 2 - WATERLINE.gap - out;
  setDash(ctx, dash, (TAU * r) / repeat, turn);
  circle(ctx, 0, LIP / 2, r);
  ctx.stroke();
}

function drawWaterBed(ctx, g) {
  const depth = ctx.createRadialGradient(0, LIP, g.fenceOut, 0, LIP, g.waterOut);
  depth.addColorStop(0, INK.waterDeep);
  depth.addColorStop(0.28, PAL.water);
  depth.addColorStop(0.62, INK.waterSoft);
  depth.addColorStop(0.9, INK.waterShallow);
  depth.addColorStop(1, INK.waterEdge);

  ctx.save();
  circle(ctx, 0, 0, g.waterOut);
  ctx.clip();
  ctx.fillStyle = INK.bankFace;
  ctx.fillRect(-g.waterOut, -g.waterOut, g.waterOut * 2, g.waterOut * 2);
  ctx.fillStyle = depth;
  circle(ctx, 0, LIP, g.waterOut);
  ctx.fill();
  ctx.clip();
  // The far bank throws a soft shade on the water below it.
  ctx.fillStyle = `rgba(${INK.waterShade},0.14)`;
  ctx.beginPath();
  ctx.arc(0, LIP, g.waterOut, 0, TAU);
  ctx.arc(0, LIP + 9, g.waterOut, 0, TAU);
  ctx.fill('evenodd');
  // Slow changes of tone along the channel.
  for (let i = 0; i < 16; i++) {
    const a = ((i + rand(i, 101)) / 16) * TAU;
    const r = g.fenceOut + g.waterWidth * (0.3 + 0.45 * rand(i, 102));
    const light = i % 2 === 0;
    softBlob(ctx, Math.cos(a) * r, Math.sin(a) * r, 44 + rand(i, 103) * 30, 11 + rand(i, 104) * 7, light ? INK.waterTint : INK.waterDark, light ? 0.3 : 0.26, a + Math.PI / 2);
  }
  ctx.restore();

  // The island's near side: a shade on the water, then a sliver of earth under the fence.
  ctx.fillStyle = `rgba(${INK.waterShade},0.2)`;
  circle(ctx, 0, LIP + 7, g.fenceOut);
  ctx.fill();
  ctx.fillStyle = INK.footingFace;
  circle(ctx, 0, LIP, g.fenceOut);
  ctx.fill();

  // Foam along both waterlines.
  if (g.waterWidth >= WATERLINE.narrowest) {
    ctx.save();
    ctx.strokeStyle = INK.foam;
    ctx.lineWidth = WATERLINE.width;
    ctx.globalAlpha = WATERLINE.alpha;
    strokeWaterline(ctx, g, false, 0, WATERLINE.dash, WATERLINE.repeat, WATERLINE.bankTurn);
    strokeWaterline(ctx, g, true, 0, WATERLINE.dash, WATERLINE.repeat, WATERLINE.islandTurn);
    ctx.restore();
  }
}

// ---------------------------------------------------------------- base: island (fence footing and grass)

function drawIsland(ctx, g, arena) {
  drawFooting(ctx, g);

  const lawn = ctx.createRadialGradient(0, -g.grass * 0.05, g.grass * 0.04, 0, 0, g.grass);
  lawn.addColorStop(0, INK.lawnCore);
  lawn.addColorStop(0.45, INK.lawnMid);
  lawn.addColorStop(1, PAL.grass);
  ctx.fillStyle = lawn;
  circle(ctx, 0, 0, g.grass);
  ctx.fill();

  ctx.save();
  ctx.clip();
  drawGrassPatches(ctx, g);
  drawGrassDetails(ctx, g);
  // The lawn darkens toward the fence, which seats the fence and keeps the eye in the middle.
  const rim = ctx.createRadialGradient(0, 0, Math.max(0, g.grass - 26), 0, 0, g.grass);
  rim.addColorStop(0, `rgba(${INK.grassRim},0)`);
  rim.addColorStop(1, `rgba(${INK.grassRim},0.3)`);
  ctx.fillStyle = rim;
  circle(ctx, 0, 0, g.grass);
  ctx.fill();
  ctx.restore();

  ctx.lineWidth = LINE * 0.8;
  ctx.strokeStyle = INK.grassEdge;
  circle(ctx, 0, 0, g.grass - 1);
  ctx.stroke();

  drawFenceShadows(ctx, arena);
}

// The sandy strip the fence stands on: exactly the fence ring.
function drawFooting(ctx, g) {
  ctx.fillStyle = INK.footing;
  circle(ctx, 0, 0, g.fenceOut);
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = INK.footingLine;
  circle(ctx, 0, 0, g.fenceOut - 0.8);
  ctx.stroke();
  ctx.fillStyle = INK.footingLine;
  ctx.beginPath();
  for (let i = 0; i < 90; i++) {
    const a = rand(i, 111) * TAU;
    const r = g.grass + 3 + rand(i, 112) * (g.fenceOut - g.grass - 6);
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    ctx.moveTo(x + 1, y);
    ctx.arc(x, y, 0.6 + rand(i, 113) * 0.5, 0, TAU);
  }
  ctx.fill();
}

// Quiet variation in the lawn: large soft clouds and a few smaller sunlit patches, all close to the grass
// colour. Every one of them fades out at its rim: a patch with an edge reads as a stain, not as light.
function drawGrassPatches(ctx, g) {
  for (let i = 0; i < 10; i++) {
    const a = rand(i, 31) * TAU;
    const r = g.grass * (0.2 + 0.75 * Math.sqrt(rand(i, 32)));
    const size = 50 + rand(i, 33) * 50;
    const light = i % 3 !== 0;
    softBlob(ctx, Math.cos(a) * r, Math.sin(a) * r, size, size * (0.5 + rand(i, 34) * 0.3), light ? INK.grassPatchLight : INK.grassPatchDark, light ? 0.14 : 0.1);
  }
  for (let i = 0; i < 9; i++) {
    const a = ((i + rand(i, 35)) / 9) * TAU;
    const r = g.grass * (0.25 + 0.62 * rand(i, 36));
    const size = 22 + rand(i, 37) * 24;
    softBlob(ctx, Math.cos(a) * r, Math.sin(a) * r, size * 1.25, size * 0.52, INK.grassPatchLight, 0.2, (rand(i, 38) - 0.5) * 0.6);
  }
}

function drawGrassDetails(ctx, g) {
  // Tufts: fewer toward the middle, where the fighting happens.
  for (const [salt, colour, count] of [[41, INK.tuftDark, 64], [51, INK.tuftLight, 30]]) {
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = colour;
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const a = rand(i, salt) * TAU;
      const r = (g.grass - 9) * Math.pow(rand(i, salt + 1), 0.36);
      tuftPath(ctx, Math.cos(a) * r, Math.sin(a) * r, 3 + rand(i, salt + 2) * 2, (rand(i, salt + 3) - 0.5) * 2);
    }
    ctx.stroke();
  }
  // Longer grass where nobody treads, along the inside of the fence.
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = INK.tuftDark;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  for (let i = 0; i < 26; i++) {
    const a = ((i + 0.8 * rand(i, 71)) / 26) * TAU;
    const r = g.grass - 5 - rand(i, 72) * 9;
    tuftPath(ctx, Math.cos(a) * r, Math.sin(a) * r, 4.6 + rand(i, 73) * 2.2, (rand(i, 74) - 0.5) * 2.4);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
  // A few small flowers, kept to the outer part of the field.
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.15 + 0.7 * rand(i, 61)) / 8) * TAU;
    const r = g.grass * (0.72 + 0.2 * rand(i, 62));
    flowerCluster(ctx, Math.cos(a) * r, Math.sin(a) * r, 2 + (i % 2), 8, PETALS[i % 3], 600 + i);
  }
}

// ---------------------------------------------------------------- fence

const FENCE = {
  spacing: 36.3, // wu between posts along the ring (the count is rounded to fit)
  maxLevels: 24, // pairs of posts: 10 path operations each (see drawFenceLevel), 240 for the whole fence
  postWidth: 13,
  postHeight: 26,
  unevenness: 4.6, // wu between the shortest and the tallest post
  foot: 2.5, // the post's rounded base dips this far below its ground line
  postCorners: [4.5, 4.5, 3.5, 3.5], // a log seen from slightly above: a nearly flat top edge
  postLine: LINE,
  // The sawn top of a post: an ellipse that fills the top of its outline. drop: its centre below the top.
  cap: { drop: 4, rx: 4.6, ry: 2.6, line: 1.1 },
  railHeights: [7.5, 17], // wu above the ground
  railWidth: 4.6,
  railLine: LINE * 0.6, // outline on each side of a rail
};

let fenceMemo = null;

// One post of a level, at x on the level's ground line. `side` is 0 for the right post, 1 for its mirror.
// grain: a short curved mark on the face, as x and y of its start, bend and end, relative to the level.
function post(x, level, side) {
  const height = FENCE.postHeight + (rand(level, 5 + side) - 0.5) * FENCE.unevenness;
  const at = x + (rand(level, 7 + side) - 0.5) * 4.4;
  const bow = rand(level, 9 + side) < 0.5 ? -1 : 1;
  const from = 0.52 + 0.1 * rand(level, 11 + side);
  return { x, height, grain: [at, -height * from, at + bow, -height * (from - 0.16), at + bow * 0.25, -height * (from - 0.32)] };
}

// Posts come in mirrored pairs that share one ground y (a "level"); levels are sorted from far to near.
// Each level owns its two posts and the rails that climb from them to the level above (SPEC 6.3: a rail
// belongs to the larger ground y of its two posts), plus the link across the top or the bottom of the
// ring. `rails` is a flat list of x1, y1, x2, y2, relative to the level's ground y.
function fenceLayout(arena) {
  if (fenceMemo && fenceMemo.grassRadius === arena.grassRadius && fenceMemo.fenceWidth === arena.fenceWidth) return fenceMemo;
  // The posts stand against the inner edge of the fence ring, where fighters are stopped (in a ring
  // narrower than a post they stand in its middle).
  const radius = arena.grassRadius + Math.min(arena.fenceWidth, FENCE.postWidth + 1) / 2;
  const half = Math.min(FENCE.maxLevels, Math.max(3, Math.round((TAU * radius) / FENCE.spacing / 2)));
  const levels = [];
  for (let j = 0; j < half; j++) {
    const a = -Math.PI / 2 + ((j + 0.5) * Math.PI) / half;
    const level = { x: Math.cos(a) * radius, y: Math.sin(a) * radius, rails: [] };
    // Every post has its own height and its own grain mark: nothing on a hand-built fence repeats.
    level.posts = [post(level.x, j, 0), post(-level.x, j, 1)];
    levels.push(level);
  }
  levels.forEach((level, j) => {
    for (const h of FENCE.railHeights) {
      if (j === 0) level.rails.push(-level.x, -h, level.x, -h);
      else {
        const up = levels[j - 1];
        const [ex, ey] = railEnd(level.x, -h, up.x, up.y - level.y - h, up, level.y);
        level.rails.push(level.x, -h, ex, ey, -level.x, -h, -ex, ey);
      }
      if (j === half - 1) level.rails.push(-level.x, -h, level.x, -h);
    }
  });
  fenceMemo = { grassRadius: arena.grassRadius, fenceWidth: arena.fenceWidth, levels };
  return fenceMemo;
}

// Where a rail that climbs from (x1, y1) toward the post `up` must stop so that it touches the post's
// outline instead of lying across its face: that post belongs to an earlier level and is already drawn.
// Coordinates are relative to `baseY`.
function railEnd(x1, y1, x2, y2, up, baseY) {
  const left = up.x - FENCE.postWidth / 2;
  const right = up.x + FENCE.postWidth / 2;
  const top = up.y - baseY - up.posts[0].height;
  const bottom = up.y - baseY + FENCE.foot;
  const dx = x2 - x1;
  const dy = y2 - y1;
  let enter = 0;
  if (dx > 1e-9) enter = Math.max(enter, (left - x1) / dx);
  if (dx < -1e-9) enter = Math.max(enter, (right - x1) / dx);
  if (dy > 1e-9) enter = Math.max(enter, (top - y1) / dy);
  if (dy < -1e-9) enter = Math.max(enter, (bottom - y1) / dy);
  const t = Math.max(0.05, Math.min(1, enter) - (FENCE.railWidth / 2 + 0.3) / Math.hypot(dx, dy));
  return [x1 + dx * t, y1 + dy * t];
}

const postPaints = new WeakMap();

// The side of a post: a little light under the sawn top, then the wood colour, darker toward the ground.
// It is defined in a level's own coordinates, so one gradient serves every post, and it is made once for
// each canvas.
function postPaint(ctx) {
  let paint = postPaints.get(ctx);
  if (!paint) {
    paint = ctx.createLinearGradient(0, -FENCE.postHeight, 0, FENCE.foot);
    paint.addColorStop(0, INK.woodLight);
    paint.addColorStop(0.2, INK.woodFace);
    paint.addColorStop(0.6, INK.woodFace);
    paint.addColorStop(1, INK.woodShade);
    postPaints.set(ctx, paint);
  }
  return paint;
}

// One level: its rails first, then its two posts on top of the rail ends, then the posts' sawn tops and
// grain. Ten path operations (four beginPath, two fills, four strokes), the same whatever band the level
// is drawn in; the last one empties the path, so that the fence leaves none behind for the next drawer.
function drawFenceLevel(ctx, level, paint) {
  const rails = level.rails;
  const [right, left] = level.posts;
  const w = FENCE.postWidth;
  const cap = FENCE.cap;
  ctx.save();
  ctx.translate(0, level.y);

  ctx.beginPath();
  for (let i = 0; i < rails.length; i += 4) {
    ctx.moveTo(rails[i], rails[i + 1]);
    ctx.lineTo(rails[i + 2], rails[i + 3]);
  }
  ctx.lineWidth = FENCE.railWidth + FENCE.railLine * 2;
  ctx.strokeStyle = PAL.woodDark;
  ctx.stroke();
  ctx.lineWidth = FENCE.railWidth;
  ctx.strokeStyle = INK.woodRail;
  ctx.stroke();

  ctx.beginPath();
  ctx.roundRect(right.x - w / 2, -right.height, w, right.height + FENCE.foot, FENCE.postCorners);
  ctx.roundRect(left.x - w / 2, -left.height, w, left.height + FENCE.foot, FENCE.postCorners);
  ctx.fillStyle = paint;
  ctx.fill();
  ctx.lineWidth = FENCE.postLine;
  ctx.strokeStyle = PAL.woodDark;
  ctx.stroke();

  // The sawn tops are filled first; the grain marks then join the same path, so that one thin stroke
  // draws the rings round the tops and the grain.
  ctx.beginPath();
  ctx.ellipse(right.x, cap.drop - right.height, cap.rx, cap.ry, 0, 0, TAU);
  ctx.moveTo(left.x + cap.rx, cap.drop - left.height);
  ctx.ellipse(left.x, cap.drop - left.height, cap.rx, cap.ry, 0, 0, TAU);
  ctx.fillStyle = INK.woodCrown;
  ctx.fill();
  for (let i = 0; i < 2; i++) {
    const g = level.posts[i].grain;
    ctx.moveTo(g[0], g[1]);
    ctx.quadraticCurveTo(g[2], g[3], g[4], g[5]);
  }
  ctx.lineWidth = cap.line;
  ctx.strokeStyle = INK.woodShade;
  ctx.stroke();
  ctx.beginPath();
  ctx.restore();
}

// The fence never moves, so the shadows at the foot of its posts live in the static base layer.
function drawFenceShadows(ctx, arena) {
  const { levels } = fenceLayout(arena);
  ctx.fillStyle = `rgba(${INK.shadow},0.2)`;
  ctx.beginPath();
  for (const { x, y } of levels) {
    for (const px of [x, -x]) {
      ctx.moveTo(px + 3.5 + 9, y + 1.6);
      ctx.ellipse(px + 3.5, y + 1.6, 9, 3.8, 0, 0, TAU);
    }
  }
  ctx.fill();
}

// ---------------------------------------------------------------- water

const LOOP = 60; // s: every water motion repeats after this long, so the animation never jumps

// The water moves in three ways, all of which stay smooth however the canvas is rasterised: dashes slide
// along circles that never move themselves, lines fade in and out, and small shapes grow while they fade
// in. (Circles that slowly changed their radius were tried and dropped: a thin line that creeps a
// hundredth of a pixel per frame makes its anti-aliased edge crawl.)

// Ripple rings: dashed circles whose dashes drift round the channel, fastest in the middle of it.
// at: position across the water (0 fence … 1 bank); repeat: dash patterns per turn; drift: patterns per
// LOOP; sway: times per LOOP that the ring eases, nearly pauses and moves on again (each ring in its own
// time, so that the rings shift against each other and the water does not turn like a record); pulse: slow
// swells of brightness per LOOP; dash: on and off lengths as fractions of one pattern; shade: draw a
// darker twin just outside, which gives the ripple a little body.
// Every rate is a whole number, so the loop closes exactly.
const RIPPLES = [
  { at: 0.2, width: 2.4, alpha: 0.62, repeat: 5, drift: 1, sway: 4, pulse: 10, phase: 0.1, shade: true, dash: [0.06, 0.17, 0.025, 0.2, 0.09, 0.2, 0.04, 0.215] },
  { at: 0.36, width: 2, alpha: 0.5, repeat: 4, drift: 1, sway: 5, pulse: 8, phase: 0.63, shade: false, dash: [0.04, 0.21, 0.075, 0.15, 0.02, 0.25, 0.06, 0.195] },
  { at: 0.52, width: 2.6, alpha: 0.66, repeat: 6, drift: 2, sway: 3, pulse: 12, phase: 0.31, shade: true, dash: [0.09, 0.25, 0.03, 0.21, 0.07, 0.35] },
  { at: 0.68, width: 2, alpha: 0.5, repeat: 5, drift: 1, sway: 4, pulse: 10, phase: 0.87, shade: false, dash: [0.05, 0.18, 0.1, 0.26, 0.03, 0.38] },
  { at: 0.83, width: 2.4, alpha: 0.6, repeat: 4, drift: 1, sway: 5, pulse: 14, phase: 0.45, shade: true, dash: [0.035, 0.135, 0.07, 0.21, 0.045, 0.165, 0.085, 0.255] },
];
// Wide, faint bands of light that slide the same way.
const BANDS = [
  { at: 0.3, width: 10, alpha: 0.13, repeat: 3, drift: 1, sway: 3, pulse: 6, phase: 0.2, dash: [0.2, 0.16, 0.11, 0.22, 0.15, 0.16] },
  { at: 0.66, width: 9, alpha: 0.12, repeat: 4, drift: 1, sway: 5, pulse: 8, phase: 0.7, dash: [0.17, 0.2, 0.24, 0.39] },
];
// How far a ring swings either side of its steady drift, as a fraction of one dash pattern. With 5 sways
// per LOOP the speed swings between 0.37 and 1.63 times the steady one, so no dash ever runs backwards
// (that needs SWAY * sway * TAU < drift).
const SWAY = 0.02;
const OFF_CENTRE = 1.8; // wu: every ring sits this far off the middle, so the ripples are not perfectly concentric
// The wash: a second, sparser line of foam a little way out from each waterline (the foam on the
// waterlines themselves never changes and is part of the base layer). The two fade in and out in turn,
// as if the water rose against one bank while it fell back from the other. Neither line moves.
// reach: wu between the foam line and the wash line; rate: times per LOOP; alpha: at its strongest.
const WASH = { reach: 3.2, rate: 8, alpha: 0.6, repeat: 5, bankTurn: 0.13, islandTurn: 0.5, dash: [0.14, 0.1, 0.07, 0.16, 0.19, 0.11, 0.05, 0.18] };
// Glints: [angle in degrees, position across the water, size, twinkles per LOOP, phase]
const GLINTS = [
  [18, 0.44, 5, 15, 0.1],
  [66, 0.3, 4.4, 20, 2.3],
  [109, 0.64, 5.4, 12, 4.4],
  [158, 0.4, 4.6, 15, 1.2],
  [203, 0.7, 5, 20, 3.5],
  [247, 0.52, 4.4, 12, 5.6],
  [289, 0.72, 5.2, 15, 0.9],
  [334, 0.5, 4.6, 20, 2.9],
].map(([deg, across, size, rate, phase]) => ({ cos: Math.cos(deg * DEG), sin: Math.sin(deg * DEG), across, size, rate, phase }));
// Rings that open and fade on the surface: [angle in degrees, position across the water].
// Three groups of three take turns.
const PLOPS = [
  [82, 0.34], [171, 0.74], [300, 0.56],
  [136, 0.5], [231, 0.42], [352, 0.7],
  [40, 0.6], [196, 0.3], [271, 0.8],
].map(([deg, across]) => ({ cos: Math.cos(deg * DEG), sin: Math.sin(deg * DEG), across }));
const PLOP_PERIOD = 6; // s, divides LOOP
const TUNED_WIDTH = 60; // wu: the channel width the sizes were tuned for; a narrower channel gets smaller ones
const WATER_TINT = `rgb(${INK.waterTint})`;
const WATER_SHADE = `rgb(${INK.waterShade})`;
const NO_DASH = []; // reused: the water runs every frame, so it allocates nothing

function fraction(v) {
  return v - Math.floor(v);
}

// One dashed circle. `width` is its line width, `grow` widens the circle (for the darker twin) and
// `fade` scales the alpha. Only the dash offset and the alpha depend on the time.
function strokeRing(ctx, g, ring, time, cycle, scale, width, grow, fade) {
  const r = g.fenceOut + g.waterWidth * ring.at + grow;
  const turn = (ring.drift * time) / LOOP + ring.phase + SWAY * Math.sin(ring.sway * cycle + ring.phase * 20);
  setDash(ctx, ring.dash, (TAU * r) / ring.repeat, fraction(turn));
  ctx.lineWidth = width;
  ctx.globalAlpha = ring.alpha * fade * (0.8 + 0.2 * Math.sin(ring.pulse * cycle + ring.phase * 9));
  circle(ctx, scale * OFF_CENTRE * Math.cos(ring.phase * 7), scale * OFF_CENTRE * Math.sin(ring.phase * 11), r);
  ctx.stroke();
}

// The water rises against the island while it falls back from the outer bank, and the reverse.
// A line that has faded out completely is not drawn.
function strokeWash(ctx, g, cycle, scale) {
  if (g.waterWidth < WATERLINE.narrowest) return;
  const wave = 0.5 + 0.5 * Math.sin(WASH.rate * cycle);
  const island = wave * wave * (3 - 2 * wave); // 1 when the water stands high against the island
  const reach = WASH.reach * scale;
  ctx.lineWidth = WATERLINE.width;
  if (island < 0.996) {
    ctx.globalAlpha = WASH.alpha * (1 - island);
    strokeWaterline(ctx, g, false, reach, WASH.dash, WASH.repeat, WASH.bankTurn);
  }
  if (island > 0.004) {
    ctx.globalAlpha = WASH.alpha * island;
    strokeWaterline(ctx, g, true, reach, WASH.dash, WASH.repeat, WASH.islandTurn);
  }
}

// A four-pointed sparkle, added to the current path.
function glintPath(ctx, x, y, s) {
  ctx.moveTo(x, y - s);
  ctx.quadraticCurveTo(x, y, x + s * 0.8, y);
  ctx.quadraticCurveTo(x, y, x, y + s);
  ctx.quadraticCurveTo(x, y, x - s * 0.8, y);
  ctx.quadraticCurveTo(x, y, x, y - s);
}

// Each glint fades in while it grows and fades out while it shrinks, so none of them pops.
function fillGlints(ctx, g, cycle, scale) {
  for (let i = 0; i < GLINTS.length; i++) {
    const glint = GLINTS[i];
    const wave = Math.sin(glint.rate * cycle + glint.phase);
    if (wave <= 0.45) continue;
    const e = (wave - 0.45) / 0.55;
    const ease = e * e * (3 - 2 * e);
    const r = g.fenceOut + g.waterWidth * glint.across;
    ctx.globalAlpha = 0.95 * ease;
    ctx.beginPath();
    glintPath(ctx, glint.cos * r, glint.sin * r, glint.size * scale * (0.45 + 0.55 * ease));
    ctx.fill();
  }
}

// Small rings that open and fade: their alpha starts and ends at nothing.
function strokePlops(ctx, g, time, scale) {
  ctx.lineWidth = 1.4;
  for (let group = 0; group < 3; group++) {
    const p = fraction(time / PLOP_PERIOD + group / 3);
    const radius = (2 + 10 * p) * scale;
    ctx.globalAlpha = 0.6 * Math.min(1, p * 8) * (1 - p) * (1 - p);
    ctx.beginPath();
    for (let k = group * 3; k < group * 3 + 3; k++) {
      const plop = PLOPS[k];
      const r = g.fenceOut + g.waterWidth * plop.across;
      ctx.moveTo(plop.cos * r + radius, plop.sin * r);
      ctx.ellipse(plop.cos * r, plop.sin * r, radius, radius * 0.62, 0, 0, TAU);
    }
    ctx.stroke();
  }
}

// 29 to 47 path operations a frame if beginPath, fill and stroke calls are counted, 58 to 117 if every
// path call is (the count depends on how many glints are lit), and nothing allocated. No fill covers the
// ring: the base layer shows through, and this only adds light on top.
export function drawArenaWater(ctx, arena, time = 0) {
  const g = rings(arena);
  const t = Number.isFinite(time) ? time : 0;
  const cycle = fraction(t / LOOP) * TAU;
  const scale = Math.min(1, g.waterWidth / TUNED_WIDTH);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = WATER_TINT;
  for (let i = 0; i < BANDS.length; i++) strokeRing(ctx, g, BANDS[i], t, cycle, scale, BANDS[i].width * scale, 0, 1);
  ctx.strokeStyle = WATER_SHADE;
  for (let i = 0; i < RIPPLES.length; i++) {
    if (RIPPLES[i].shade) strokeRing(ctx, g, RIPPLES[i], t, cycle, scale, RIPPLES[i].width, 2.6 * scale, 0.36);
  }
  ctx.strokeStyle = INK.foam;
  ctx.fillStyle = INK.foam;
  for (let i = 0; i < RIPPLES.length; i++) strokeRing(ctx, g, RIPPLES[i], t, cycle, scale, RIPPLES[i].width, 0, 1);
  strokeWash(ctx, g, cycle, scale);
  ctx.setLineDash(NO_DASH);
  strokePlops(ctx, g, t, scale);
  fillGlints(ctx, g, cycle, scale);
  ctx.restore();
  ctx.beginPath();
}

// ---------------------------------------------------------------- shore

// Lily pads: [angle in degrees, position across the water 0 … 1, radius, notch direction, flower]
const PADS = [
  [99, 0.5, 12.5, 0.6, 'pink'],
  [106, 0.78, 8.5, 2.4, null],
  [91, 0.8, 6.5, 4.1, null],
  [57, 0.5, 11, 3.5, 'white'],
  [63.5, 0.74, 7.5, 1.2, null],
  [151, 0.56, 10.5, 5.2, null],
  [144, 0.3, 7, 2.0, null],
  [206, 0.62, 10, 0.9, 'pink'],
  [262, 0.74, 9, 3.0, null],
  [269, 0.56, 6, 5.5, null],
  [318, 0.68, 11, 4.4, 'pink'],
  [326, 0.46, 7, 1.5, null],
  [14, 0.56, 9, 2.8, null],
];
// Reed clumps on the outer bank: [angle in degrees, position across the water, stems, height]
const REEDS = [
  [124, 0.96, 5, 38],
  [47, 0.97, 4, 34],
  [171, 0.98, 3, 28],
  [236, 1.0, 3, 24],
  [298, 1.0, 3, 22],
];
// Stones at the waterline and in the water: [angle in degrees, position across the water, size]
const SHORE_STONES = [
  [78, 0.97, 8.5],
  [84, 0.93, 5],
  [140, 0.97, 7],
  [30, 0.97, 6.5],
  [196, 0.97, 6.5],
  [252, 0.96, 7],
  [288, 0.97, 5.5],
  [338, 0.97, 7],
  [113, 0.09, 5],
  [70, 0.1, 4.5],
  [232, 0.5, 8],
  [228, 0.64, 4.5],
  [27, 0.4, 7],
  [178, 0.34, 6],
];
// Tufts of beach grass on the sand by the water: [angle in degrees, position across the water, size]
const SHORE_GRASS = [[20, 1.08, 9], [113, 1.09, 9], [158, 1.08, 9], [246, 1.08, 8], [329, 1.09, 8], [208, 1.09, 8], [66, 1.08, 8]];

function lilyPad(ctx, x, y, r, turn, flower, alt) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, 0.86);
  ctx.fillStyle = `rgba(${INK.waterShade},0.3)`;
  circle(ctx, 1.2, 3, r * 1.02);
  ctx.fill();
  ctx.rotate(turn);
  ctx.beginPath();
  ctx.moveTo(r * 0.12, 0);
  ctx.arc(0, 0, r, 0.26, TAU - 0.26);
  ctx.closePath();
  ctx.fillStyle = alt ? INK.padFillAlt : INK.padFill;
  ctx.fill();
  ctx.lineWidth = LINE * 0.72;
  ctx.strokeStyle = INK.padLine;
  ctx.stroke();
  // veins, then a rim of light on the upper left
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.45;
  ctx.beginPath();
  for (const a of [1.3, 2.4, 3.6, 4.8]) {
    ctx.moveTo(Math.cos(a) * r * 0.2, Math.sin(a) * r * 0.2);
    ctx.lineTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = INK.padLight;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.68, 3.5 - turn, 5.1 - turn);
  ctx.stroke();
  ctx.restore();
  if (flower) lotus(ctx, x - r * 0.12, y - r * 0.22, Math.max(4.2, r * 0.48), LOTUS[flower]);
}

function lotus(ctx, x, y, r, tone) {
  ctx.lineWidth = 1.1;
  ctx.strokeStyle = tone.line;
  ctx.fillStyle = tone.petal;
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU - Math.PI / 2;
    oval(ctx, x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, r * 0.62, r * 0.38, a);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = tone.heart;
  circle(ctx, x, y, r * 0.52);
  ctx.fill();
  ctx.fillStyle = INK.heart;
  circle(ctx, x, y, r * 0.25);
  ctx.fill();
}

// Strokes the current path twice: a dark line, then a narrower coloured one on top.
function outlined(ctx, width, colour, line) {
  ctx.lineWidth = width + LINE * 0.72;
  ctx.strokeStyle = line;
  ctx.stroke();
  ctx.lineWidth = width;
  ctx.strokeStyle = colour;
  ctx.stroke();
}

function reedClump(ctx, x, y, stems, height, seed) {
  ctx.strokeStyle = `rgba(${INK.waterShade},0.3)`;
  ctx.lineWidth = 1.4;
  oval(ctx, x, y + 1, stems * 2.8 + 4, 3.4);
  ctx.stroke();
  const parts = [];
  for (let k = 0; k < stems; k++) {
    const off = (k - (stems - 1) / 2) * 4.8 + (rand(seed, k) - 0.5) * 2;
    const lean = (rand(seed, k + 20) - 0.5) * 12 + off * 0.55;
    const h = height * (0.68 + 0.32 * rand(seed, k + 40));
    parts.push({ off, lean, h, tipX: x + off + lean, tipY: y - h, midX: x + off + lean * 0.25, midY: y - h * 0.55 });
  }
  // leaves behind
  ctx.beginPath();
  for (const p of parts) {
    ctx.moveTo(x + p.off * 0.8, y);
    ctx.quadraticCurveTo(x + p.off - p.lean * 0.6, y - p.h * 0.5, x + p.off - p.lean * 1.5, y - p.h * 0.7);
  }
  outlined(ctx, 2.4, INK.reedLeaf, INK.reedLine);
  // stems
  ctx.beginPath();
  for (const p of parts) {
    ctx.moveTo(x + p.off, y);
    ctx.quadraticCurveTo(p.midX, p.midY, p.tipX, p.tipY);
  }
  outlined(ctx, 1.7, INK.reedStem, INK.reedLine);
  // cattail heads on the upper part of each stem
  ctx.beginPath();
  for (const p of parts) {
    ctx.moveTo(p.midX + (p.tipX - p.midX) * 0.42, p.midY + (p.tipY - p.midY) * 0.42);
    ctx.lineTo(p.midX + (p.tipX - p.midX) * 0.84, p.midY + (p.tipY - p.midY) * 0.84);
  }
  outlined(ctx, 3.8, INK.reedHead, INK.reedHeadLine);
}

const NARROW = 40; // wu: in a channel narrower than this the shore details are drawn smaller

// Everything here stands in the water ring or on the bank beyond it: nothing reaches the grass.
export function drawArenaShore(ctx, arena) {
  const g = rings(arena);
  const shrink = Math.min(1, g.waterWidth / NARROW);
  // Calls draw(x, y) for a detail at `across` the water (0 fence … 1 bank), shrunk in a narrow channel.
  const put = (deg, across, draw) => {
    const [x, y] = polar(g.fenceOut + g.waterWidth * across, deg);
    if (shrink >= 1) {
      draw(x, y);
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(shrink, shrink);
    draw(0, 0);
    ctx.restore();
  };
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  PADS.forEach(([deg, across, r, turn, flower], i) => put(deg, across, (x, y) => lilyPad(ctx, x, y, r, turn, flower, i % 3 === 1)));
  for (const [deg, across, size] of SHORE_STONES) put(deg, across, (x, y) => stone(ctx, x, y, size, true));
  for (const [deg, across, size] of SHORE_GRASS) put(deg, across, (x, y) => grassClump(ctx, x, y, size, Math.round(deg) + 5));
  REEDS.forEach(([deg, across, stems, height], i) => put(deg, across, (x, y) => reedClump(ctx, x, y, stems, height, i + 70)));
  ctx.restore();
  ctx.beginPath();
}

// ---------------------------------------------------------------- base and fence entry points

export function drawArenaBase(ctx, arena, view) {
  const g = rings(arena);
  ctx.save();
  ctx.beginPath();
  ctx.rect(view.left, view.top, view.right - view.left, view.bottom - view.top);
  ctx.clip();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  drawBank(ctx, g, view);
  drawWaterBed(ctx, g);
  drawIsland(ctx, g, arena);
  ctx.restore();
  ctx.beginPath();
}

// Draws the levels whose ground y lies in [yFrom, yTo), far to near. A level is drawn whole or not at
// all, in the same way whatever the band, so consecutive bands add up to exactly one full fence.
export function drawFence(ctx, arena, yFrom, yTo) {
  const levels = fenceLayout(arena).levels;
  let paint = null;
  for (let i = 0; i < levels.length; i++) {
    const level = levels[i];
    if (level.y < yFrom) continue;
    if (level.y >= yTo) break; // the levels are sorted by y
    if (!paint) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      paint = postPaint(ctx);
    }
    drawFenceLevel(ctx, level, paint);
  }
  if (paint) ctx.restore();
}
