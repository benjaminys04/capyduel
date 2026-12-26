// Shahzadeh Mahan Garden Arena (Kerman, Iran) for Capy Duel.
// World origin at island centre, +x right, +y down. Plain ES module with no imports.

export const EDGE = '#DED1B5';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

const PAL = {
  // Warm limestone / travertine paving
  paveBase: '#DED1B5',
  paveLight: '#EBE1CA',
  paveMid: '#E3D7BC',
  paveWarm: '#D6C6A6',
  paveShade: '#C8B695',
  paveGrout: '#B8A584',
  paveEdgeLine: '#9E8B6C',

  // Dressed stone curbs
  curbTop: '#F2E9D6',
  curbMid: '#E1D4B9',
  curbFace: '#C2B193',
  curbShade: '#A69374',
  curbLine: '#8A775B',

  // Persian garden lawn (island & parterres)
  lawnCore: '#B2E17D',
  lawnMid: '#9CD56A',
  lawnEdge: '#85C456',
  lawnMowLight: '198,238,140',
  lawnMowDark: '112,182,74',
  lawnRim: '68,136,48',
  lawnOutline: '#558F3B',
  tuftDark: '#6EAD48',
  tuftLight: '#BBE68A',

  // Clear Persian turquoise pool & water stairs
  waterDeep: '#21889E',
  waterMid: '#33A6B8',
  waterSoft: '#4DC0CC',
  waterShallow: '#74D5DB',
  waterEdge: '#A4E8E7',
  waterTile: '152,238,238',
  waterShade: '18,84,104',
  waterTint: '176,244,242',
  foam: '#F4FFFD',

  // Foliage: plane trees (chinar), cypresses (sarv), clipped boxwood hedges
  hedgeBase: '#4D9440',
  hedgeLight: '#72B758',
  hedgeBright: '#8FD06A',
  hedgeShade: '#367230',
  hedgeLine: '#295725',

  cypressBase: '#2E6A3E',
  cypressLight: '#498C53',
  cypressShade: '#204E2E',
  cypressLine: '#1A3C25',

  planeBase: '#60A143',
  planeLight: '#88C75B',
  planeBright: '#A6DC72',
  planeShade: '#427832',
  planeLine: '#2F5A25',
  bark: '#8E7357',
  barkLight: '#AE9375',
  barkLine: '#5C4733',

  // Soil & terracotta pots
  soil: '#5A4130',
  soilDark: '#442F21',
  soilLine: '#3B281C',
  pot: '#C26C44',
  potLight: '#DC895F',
  potShade: '#974E2E',
  potLine: '#6D361F',
  agave: '#4B9746',
  agaveLight: '#7CC366',
  agaveLine: '#2D622A',

  // Shahzadeh Pavilion: cream/buff plaster, turquoise Qajar tiles, walnut wood
  plasterLight: '#FBF2DE',
  plaster: '#EEDBB9',
  plasterWarm: '#DFC498',
  plasterShade: '#C7A576',
  plasterCornice: '#B99162',
  plasterRoof: '#A57C50',
  plasterLine: '#765537',

  interiorSun: '#F6DCAA',
  interiorGlow: '#FBF0D6',
  interiorMid: '#D8AE76',
  interiorDeep: '#987048',
  interiorDark: '#553A26',

  tileTurq: '#34A49C',
  tileAqua: '#78CFC7',
  tileBlue: '#26678A',
  tileCream: '#FAF2DF',
  tileOchre: '#DBA956',
  tileLine: '#215562',

  wood: '#7E4E2D',
  woodLight: '#A86E42',
  woodDark: '#4E2D19',
  woodLine: '#3E2313',

  // Garden wall (warm desert-oasis ochre brick)
  wallTop: '#E1C89E',
  wallFace: '#CCA878',
  wallRecess: '#AC865A',
  wallLine: '#785A3A',

  // Shadow tints (rgb strings)
  shadowGround: '76,62,42',
  sunDapple: '255,248,214',
};

// The colours of the flower rows in the garden's beds.
const FLOWER_ROWS = {
  redOrange: ['#E04528', '#F27924', '#C82D1C', '#F69A2D', '#F8CC3E'],
  yellow: ['#F9D54A', '#F1B22A', '#FFE87C', '#EA9E24'],
  purple: ['#8C389C', '#B65BC5', '#D996E6', '#6C287C', '#C774D6'],
  white: ['#FFFDF6', '#F6EFDB', '#FFF7DF', '#ECE2C8'],
};

// ---------------------------------------------------------------- helpers

function rand(index, salt = 0) {
  let h = Math.imul(index + 1, 0x27d4eb2d) ^ Math.imul(salt + 1, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

let ringsMemo = null;
function rings({ grassRadius: grass, waterWidth }) {
  if (!ringsMemo || ringsMemo.grass !== grass || ringsMemo.waterWidth !== waterWidth) {
    ringsMemo = { grass, waterWidth, waterOut: grass + waterWidth, floatR: grass + waterWidth / 2 };
  }
  return ringsMemo;
}

function fraction(v) {
  return v - Math.floor(v);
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

function rrect(ctx, x, y, w, h, r = 4) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function octagonPath(ctx, cx, cy, rx, ry) {
  const kx = rx * 0.44;
  const ky = ry * 0.44;
  ctx.beginPath();
  ctx.moveTo(cx - kx, cy - ry);
  ctx.lineTo(cx + kx, cy - ry);
  ctx.lineTo(cx + rx, cy - ky);
  ctx.lineTo(cx + rx, cy + ky);
  ctx.lineTo(cx + kx, cy + ry);
  ctx.lineTo(cx - kx, cy + ry);
  ctx.lineTo(cx - rx, cy + ky);
  ctx.lineTo(cx - rx, cy - ky);
  ctx.closePath();
}

function softBlob(ctx, x, y, rx, ry, rgb, alpha, turn = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, `rgba(${rgb},${alpha})`);
  g.addColorStop(0.55, `rgba(${rgb},${alpha * 0.55})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  circle(ctx, 0, 0, rx);
  ctx.fill();
  ctx.restore();
}

const dashScratch = [];
const NO_DASH = [];
function setDash(ctx, dash, pattern, offset) {
  dashScratch.length = dash.length;
  for (let i = 0; i < dash.length; i++) dashScratch[i] = dash[i] * pattern;
  ctx.setLineDash(dashScratch);
  ctx.lineDashOffset = -pattern * offset;
}

// Graceful Qajar / Persian arch: fuller rounded crown with a gentle peak.
function qajarArchPath(ctx, x, y, w, h, archH) {
  const cx = x + w / 2;
  const sy = y + Math.min(h * 0.65, archH ?? w * 0.62);
  const ah = sy - y;
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, sy);
  ctx.bezierCurveTo(x, y + ah * 0.36, cx - w * 0.34, y + ah * 0.04, cx, y);
  ctx.bezierCurveTo(cx + w * 0.34, y + ah * 0.04, x + w, y + ah * 0.36, x + w, sy);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}

// ---------------------------------------------------------------- botanical & garden elements

const TUFTS = [
  [[-0.5, -0.55, 0.6, -0.95, 1], [0, 0.05, 0.8, 0, 1.35], [0.5, 0.55, 0.6, 0.95, 1]],
  [[-0.3, -0.4, 0.7, -0.7, 1.2], [0.3, 0.4, 0.65, 0.75, 1.05]],
  [[-0.55, -0.7, 0.45, -1.15, 0.7], [-0.05, -0.1, 0.85, 0.15, 1.5], [0.45, 0.6, 0.65, 1.05, 1.1]],
];

function tuftPath(ctx, x, y, s, lean) {
  const pick = Math.abs(Math.round(x * 7 + y * 13));
  const side = (pick >> 2) % 2 ? -s : s;
  for (const [foot, bx, by, tx, ty] of TUFTS[pick % 3]) {
    ctx.moveTo(x + foot * side, y);
    ctx.quadraticCurveTo(x + bx * side, y - by * s, x + tx * side + lean, y - ty * s);
  }
}

function petalledBloom(ctx, x, y, r, color, heart = '#F2B63D') {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * TAU - Math.PI / 2;
    const px = x + Math.cos(a) * r * 0.54;
    const py = y + Math.sin(a) * r * 0.54;
    ctx.moveTo(px + r * 0.5, py);
    ctx.arc(px, py, r * 0.5, 0, TAU);
  }
  ctx.fill();
  ctx.fillStyle = heart;
  circle(ctx, x, y, r * 0.34);
  ctx.fill();
}

// Terracotta pot with spiky green Persian garden plant (agave/yucca/palm).
function terracottaPot(ctx, x, y, scale = 1, seed = 1) {
  const s = scale;
  ctx.fillStyle = `rgba(${PAL.shadowGround},0.22)`;
  oval(ctx, x + 2.4 * s, y + 3.2 * s, 10.2 * s, 4.3 * s);
  ctx.fill();

  const topW = 7.6 * s;
  const botW = 5.0 * s;
  const h = 11.4 * s;
  const topY = y - h;

  ctx.beginPath();
  ctx.moveTo(x - topW, topY + 2 * s);
  ctx.lineTo(x - botW, y + 1.5 * s);
  ctx.quadraticCurveTo(x, y + 3.6 * s, x + botW, y + 1.5 * s);
  ctx.lineTo(x + topW, topY + 2 * s);
  ctx.closePath();
  ctx.fillStyle = PAL.pot;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = PAL.potLight;
  ctx.fillRect(x - topW, topY, topW * 0.82, h + 4 * s);
  ctx.fillStyle = PAL.potShade;
  ctx.fillRect(x + topW * 0.25, topY, topW * 0.9, h + 4 * s);
  ctx.restore();
  ctx.lineWidth = Math.max(1.4, 1.8 * s);
  ctx.strokeStyle = PAL.potLine;
  ctx.stroke();

  rrect(ctx, x - topW - 1.3 * s, topY - 0.5 * s, (topW + 1.3 * s) * 2, 3.4 * s, 1.6 * s);
  ctx.fillStyle = PAL.potLight;
  ctx.fill();
  ctx.strokeStyle = PAL.potLine;
  ctx.stroke();

  ctx.fillStyle = PAL.soilDark;
  oval(ctx, x, topY + 0.3 * s, topW * 0.82, 1.8 * s);
  ctx.fill();

  const fronds = [
    [-1.05, -0.52, -1.35, -0.74],
    [-0.72, -0.96, -0.94, -1.35],
    [-0.32, -1.22, -0.4, -1.68],
    [0.06, -1.3, 0.08, -1.76],
    [0.44, -1.12, 0.62, -1.52],
    [0.82, -0.82, 1.12, -1.1],
    [1.04, -0.45, 1.34, -0.66],
    [-0.5, -0.62, -0.66, -0.92],
    [0.46, -0.64, 0.65, -0.94],
  ];
  const fSize = 11 * s;
  const baseY = topY + 0.4 * s;
  for (let i = 0; i < fronds.length; i++) {
    const [cx, cy, tx, ty] = fronds[i];
    const jitter = (rand(seed, i) - 0.5) * 0.12;
    const len = fSize * (0.9 + 0.2 * rand(seed, i + 10));
    const isLight = i % 2 === 1;
    ctx.beginPath();
    ctx.moveTo(x - 1.5 * s + cx * 2 * s, baseY);
    ctx.quadraticCurveTo(x + cx * len * 0.64, baseY + cy * len * 0.64, x + (tx + jitter) * len, baseY + ty * len);
    ctx.quadraticCurveTo(x + cx * len * 0.54 + 2.2 * s, baseY + cy * len * 0.54 + 1.4 * s, x + 1.5 * s + cx * 2 * s, baseY);
    ctx.closePath();
    ctx.fillStyle = isLight ? PAL.agaveLight : PAL.agave;
    ctx.fill();
    ctx.lineWidth = Math.max(1.1, 1.3 * s);
    ctx.strokeStyle = PAL.agaveLine;
    ctx.stroke();
  }
}

// Storybook scalloped Persian boxwood hedge.
function clippedHedge(ctx, x, y, w, h, seed = 1) {
  ctx.fillStyle = `rgba(${PAL.shadowGround},0.22)`;
  rrect(ctx, x + 3, y + h - 4, w + 3, 8, 4);
  ctx.fill();

  const trace = () => {
    const step = 16;
    const count = Math.max(3, Math.round(w / step));
    const sw = w / count;
    ctx.beginPath();
    ctx.moveTo(x + 4, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - 4);
    ctx.lineTo(x, y + 7);
    for (let i = 0; i < count; i++) {
      const lx = x + i * sw;
      const bump = 2.5 + rand(seed, i) * 2.2;
      ctx.quadraticCurveTo(lx + sw * 0.5, y - bump, lx + sw, y + 6);
    }
    ctx.lineTo(x + w, y + h - 4);
    ctx.quadraticCurveTo(x + w, y + h, x + w - 4, y + h);
    ctx.closePath();
  };

  trace();
  ctx.fillStyle = PAL.hedgeBase;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = PAL.hedgeShade;
  ctx.fillRect(x - 2, y + h * 0.56, w + 4, h * 0.5);
  const count = Math.max(3, Math.round(w / 16));
  const sw = w / count;
  for (let i = 0; i < count; i++) {
    const cx = x + (i + 0.5) * sw;
    ctx.fillStyle = PAL.hedgeLight;
    oval(ctx, cx, y + h * 0.28, sw * 0.62, h * 0.34);
    ctx.fill();
    ctx.fillStyle = PAL.hedgeBright;
    oval(ctx, cx - sw * 0.14, y + h * 0.16, sw * 0.32, h * 0.17, -0.2);
    ctx.fill();
  }
  ctx.restore();

  trace();
  ctx.lineWidth = 2.3;
  ctx.strokeStyle = PAL.hedgeLine;
  ctx.stroke();
}

// Tall dark Persian cypress (sarv).
function cypressTree(ctx, x, baseY, width, height, seed = 1) {
  const hw = width * 0.5;
  ctx.fillStyle = `rgba(${PAL.shadowGround},0.2)`;
  oval(ctx, x + hw * 0.35, baseY + 2, hw * 1.1, hw * 0.42);
  ctx.fill();

  ctx.fillStyle = PAL.bark;
  ctx.strokeStyle = PAL.barkLine;
  ctx.lineWidth = 1.8;
  rrect(ctx, x - hw * 0.2, baseY - 12, hw * 0.4, 14, 2);
  ctx.fill();
  ctx.stroke();

  const topY = baseY - height;
  const crownPath = () => {
    ctx.beginPath();
    ctx.moveTo(x, topY);
    ctx.bezierCurveTo(x + hw * 0.5, topY + height * 0.22, x + hw * 1.12, topY + height * 0.68, x + hw * 0.78, baseY - 11);
    ctx.quadraticCurveTo(x, baseY - 3, x - hw * 0.78, baseY - 11);
    ctx.bezierCurveTo(x - hw * 1.12, topY + height * 0.68, x - hw * 0.5, topY + height * 0.22, x, topY);
    ctx.closePath();
  };

  crownPath();
  ctx.fillStyle = PAL.cypressBase;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = PAL.cypressShade;
  oval(ctx, x + hw * 0.52, topY + height * 0.58, hw * 0.85, height * 0.48, 0.1);
  ctx.fill();
  ctx.fillStyle = PAL.cypressLight;
  for (let i = 0; i < 6; i++) {
    const f = 0.18 + i * 0.13;
    const tx = x - hw * (0.22 + 0.24 * Math.sin(f * Math.PI)) + (rand(seed, i) - 0.5) * 2.5;
    const ty = topY + height * f;
    oval(ctx, tx, ty, hw * (0.34 + 0.18 * Math.sin(f * Math.PI)), height * 0.08, -0.25);
    ctx.fill();
  }
  ctx.restore();

  crownPath();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = PAL.cypressLine;
  ctx.stroke();
}

// Big leafy plane tree (chinar).
const PLANE_LOBES = [
  [-0.64, 0.12, 0.48],
  [0.64, 0.1, 0.46],
  [-0.38, -0.34, 0.54],
  [0.36, -0.36, 0.52],
  [0, -0.52, 0.48],
  [0, 0.06, 0.62],
];

function planeTree(ctx, x, baseY, crownR, trunkH, seed = 1, tint = 0) {
  const cy = baseY - trunkH - crownR * 0.62;
  ctx.fillStyle = `rgba(${PAL.shadowGround},0.19)`;
  oval(ctx, x + crownR * 0.18, baseY + 3, crownR * 0.95, crownR * 0.34);
  ctx.fill();

  if (trunkH > 4) {
    const tw = Math.max(5, crownR * 0.2);
    ctx.beginPath();
    ctx.moveTo(x - tw * 0.68, baseY + 1);
    ctx.quadraticCurveTo(x - tw * 0.42, baseY - trunkH * 0.5, x - tw * 0.55, cy + crownR * 0.45);
    ctx.lineTo(x + tw * 0.55, cy + crownR * 0.45);
    ctx.quadraticCurveTo(x + tw * 0.42, baseY - trunkH * 0.5, x + tw * 0.68, baseY + 1);
    ctx.closePath();
    ctx.fillStyle = PAL.bark;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = PAL.barkLight;
    ctx.fillRect(x - tw, cy, tw * 0.72, trunkH + crownR);
    ctx.restore();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = PAL.barkLine;
    ctx.stroke();
  }

  const trace = () => {
    ctx.beginPath();
    for (let i = 0; i < PLANE_LOBES.length; i++) {
      const [lx, ly, lr] = PLANE_LOBES[i];
      const jx = (rand(seed, i) - 0.5) * 0.08;
      const jy = (rand(seed, i + 10) - 0.5) * 0.08;
      const cx = x + (lx + jx) * crownR;
      const cyL = cy + (ly + jy) * crownR;
      const r = lr * crownR;
      ctx.moveTo(cx + r, cyL);
      ctx.arc(cx, cyL, r, 0, TAU);
    }
  };

  trace();
  ctx.lineWidth = 5.2;
  ctx.strokeStyle = PAL.planeLine;
  ctx.stroke();
  ctx.fillStyle = tint === 1 ? '#70B34A' : PAL.planeBase;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = PAL.planeShade;
  oval(ctx, x + crownR * 0.28, cy + crownR * 0.52, crownR * 1.15, crownR * 0.65, -0.15);
  ctx.fill();
  ctx.fillStyle = tint === 1 ? PAL.planeBright : PAL.planeLight;
  for (let i = 0; i < 5; i++) {
    const [lx, ly, lr] = PLANE_LOBES[i];
    oval(ctx, x + (lx - lr * 0.24) * crownR, cy + (ly - lr * 0.3) * crownR, lr * 0.56 * crownR, lr * 0.38 * crownR, -0.38);
    ctx.fill();
  }
  ctx.fillStyle = PAL.planeBright;
  ctx.globalAlpha = 0.7;
  oval(ctx, x - crownR * 0.28, cy - crownR * 0.62, crownR * 0.34, crownR * 0.2, -0.35);
  ctx.fill();
  oval(ctx, x + crownR * 0.16, cy - crownR * 0.68, crownR * 0.26, crownR * 0.16, -0.2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();
}

// Stone-curbed Persian flower bed filled with petalled storybook blossoms in vibrant color rows.
function flowerBed(ctx, x, y, w, h, bands, seed = 1) {
  const pad = 4.5;
  ctx.fillStyle = `rgba(${PAL.shadowGround},0.18)`;
  rrect(ctx, x + 2.5, y + 3, w + 1, h + 1, 6);
  ctx.fill();

  rrect(ctx, x, y, w, h, 5);
  ctx.fillStyle = PAL.curbTop;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = PAL.curbLine;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(138,119,91,0.42)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = x + 22; gx < x + w - 12; gx += 24) {
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + pad);
    ctx.moveTo(gx, y + h - pad);
    ctx.lineTo(gx, y + h);
  }
  ctx.stroke();

  const ix = x + pad;
  const iy = y + pad;
  const iw = w - pad * 2;
  const ih = h - pad * 2;
  rrect(ctx, ix, iy, iw, ih, 2.5);
  ctx.fillStyle = PAL.soil;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = PAL.soilLine;
  ctx.stroke();

  ctx.save();
  rrect(ctx, ix, iy, iw, ih, 2.5);
  ctx.clip();

  const bandH = ih / bands.length;
  for (let b = 0; b < bands.length; b++) {
    const by = iy + b * bandH;
    const rowName = bands[b];
    const palette = FLOWER_ROWS[rowName];

    const leafCount = Math.max(10, Math.floor((iw * bandH) / 110));
    for (let k = 0; k < leafCount; k++) {
      const lx = ix + 3 + rand(seed + b * 97, k) * (iw - 6);
      const ly = by + 2 + rand(seed + b * 97, k + 200) * (bandH - 4);
      ctx.fillStyle = k % 3 === 0 ? '#366E2E' : k % 3 === 1 ? '#4B8E3B' : '#64AB4A';
      oval(ctx, lx, ly, 4.6 + rand(seed + b, k + 400) * 3.2, 2.8 + rand(seed + b, k + 500) * 1.8, rand(seed, k) * 3);
      ctx.fill();
    }

    const flowerCount = Math.max(14, Math.floor((iw * bandH) / 68));
    const heartCol = rowName === 'white' ? '#F1BC3C' : rowName === 'purple' ? '#F8DE88' : rowName === 'yellow' ? '#D66D1E' : '#FFE06E';
    for (let k = 0; k < flowerCount; k++) {
      const fx = ix + 4 + rand(seed + b * 131, k) * (iw - 8);
      const wave = Math.sin((fx - ix) * 0.045 + b) * 1.8;
      const fy = by + 3 + rand(seed + b * 131, k + 300) * (bandH - 6) + wave;
      const fr = 2.6 + rand(seed + b * 131, k + 600) * 1.9;
      const col = palette[Math.floor(rand(seed + b * 131, k + 900) * palette.length)];
      ctx.fillStyle = 'rgba(46,30,18,0.42)';
      circle(ctx, fx + 0.6, fy + 1.1, fr * 1.05);
      ctx.fill();
      petalledBloom(ctx, fx, fy, fr, col, heartCol);
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------- Shahzadeh Pavilion (Hero in showcase)

// Rich turquoise, aqua, cobalt-blue & cream Qajar geometric mosaic tile spandrel panel.
function drawTileSpandrel(ctx, x, y, w, h) {
  ctx.fillStyle = PAL.tileTurq;
  ctx.fillRect(x, y, w, h);

  ctx.strokeStyle = PAL.tileCream;
  ctx.lineWidth = 1.25;
  ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);

  const step = 8;
  for (let gy = y + 4.5; gy < y + h - 2; gy += step) {
    for (let gx = x + 4.5; gx < x + w - 2; gx += step) {
      const alt = ((Math.round((gx - x) / step) + Math.round((gy - y) / step)) & 1) === 0;
      ctx.beginPath();
      ctx.moveTo(gx, gy - 3.2);
      ctx.lineTo(gx + 3.2, gy);
      ctx.lineTo(gx, gy + 3.2);
      ctx.lineTo(gx - 3.2, gy);
      ctx.closePath();
      ctx.fillStyle = alt ? PAL.tileCream : PAL.tileAqua;
      ctx.fill();
      ctx.fillStyle = alt ? PAL.tileBlue : PAL.tileOchre;
      circle(ctx, gx, gy, 1.3);
      ctx.fill();
    }
  }

  ctx.strokeStyle = PAL.tileLine;
  ctx.lineWidth = 0.85;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}

// One ground-floor Qajar tiled bay with broad graceful arch opening.
function drawLowerArchBay(ctx, x, y, w, h, opts) {
  const {
    wallFill,
    archInset = 5,
    archTop = 22,
    doorType = 'dark',
    tile = true,
    facetShade = 0, // -1 sunlit left facet, 0 front, +1 shaded right facet
  } = opts;

  ctx.fillStyle = wallFill;
  ctx.fillRect(x, y, w, h);

  if (tile) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 1, y + 1, w - 2, h - 2);
    ctx.clip();
    drawTileSpandrel(ctx, x + 1, y + 1, w - 2, h - 2);
    ctx.restore();
  }

  const ax = x + archInset;
  const ay = y + archTop;
  const aw = w - archInset * 2;
  const ah = h - archTop;
  const archCrown = Math.min(ah * 0.46, aw * 0.58);

  // Cream plaster arch trim
  qajarArchPath(ctx, ax - 2, ay - 2, aw + 4, ah + 2, archCrown + 2);
  ctx.fillStyle = PAL.plasterLight;
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = PAL.plasterLine;
  ctx.stroke();

  // Inner vaulted recess
  qajarArchPath(ctx, ax, ay, aw, ah, archCrown);
  ctx.fillStyle = doorType === 'niche' ? PAL.plaster : PAL.interiorSun;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(136,98,60,0.28)';
  ctx.fillRect(ax + aw * 0.58, ay, aw * 0.42, ah);

  if (doorType === 'double') {
    const dy = ay + archCrown + 4;
    ctx.fillStyle = PAL.plasterLight;
    ctx.fillRect(ax, ay, aw, dy - ay);
    // Decorative scalloped plaster arch moulding inside lunette
    ctx.strokeStyle = 'rgba(118,85,55,0.35)';
    ctx.lineWidth = 1;
    qajarArchPath(ctx, ax + 4, ay + 4, aw - 8, dy - ay, archCrown * 0.82);
    ctx.stroke();

    ctx.fillStyle = PAL.interiorDark;
    ctx.fillRect(ax + 3, dy, aw - 6, ah - (dy - ay));
    ctx.strokeStyle = PAL.woodLine;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(ax + 3, dy, aw - 6, ah - (dy - ay));
    ctx.beginPath();
    ctx.moveTo(ax + aw / 2, dy);
    ctx.lineTo(ax + aw / 2, ay + ah);
    ctx.stroke();
    ctx.fillStyle = PAL.woodDark;
    ctx.fillRect(ax + 5.5, dy + 4, aw / 2 - 7.5, ah - (dy - ay) - 8);
    ctx.fillRect(ax + aw / 2 + 2, dy + 4, aw / 2 - 7.5, ah - (dy - ay) - 8);
    // Tiny warm brass door-ring accents
    ctx.fillStyle = PAL.tileOchre;
    circle(ctx, ax + aw / 2 - 3, dy + (ah - (dy - ay)) * 0.52, 1.15);
    ctx.fill();
    circle(ctx, ax + aw / 2 + 3, dy + (ah - (dy - ay)) * 0.52, 1.15);
    ctx.fill();
  } else if (doorType === 'amberWindow') {
    const wy = ay + archCrown * 0.55;
    const ww = aw * 0.68;
    const wx = ax + (aw - ww) / 2;
    const wh = ah - (wy - ay) - 2;
    qajarArchPath(ctx, wx, wy, ww, wh, ww * 0.5);
    ctx.fillStyle = PAL.woodLight;
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = PAL.woodLine;
    ctx.stroke();
    // Traditional Persian orosi arched fanlight & wooden mullions
    const fanY = wy + ww * 0.48;
    ctx.strokeStyle = PAL.woodDark;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(wx + ww / 2, wy + 2);
    ctx.lineTo(wx + ww / 2, wy + wh);
    ctx.moveTo(wx + 2, fanY);
    ctx.lineTo(wx + ww - 2, fanY);
    ctx.moveTo(wx + ww / 2, fanY);
    ctx.lineTo(wx + ww * 0.18, wy + ww * 0.18);
    ctx.moveTo(wx + ww / 2, fanY);
    ctx.lineTo(wx + ww * 0.82, wy + ww * 0.18);
    ctx.moveTo(wx + 2, wy + wh * 0.64);
    ctx.lineTo(wx + ww - 2, wy + wh * 0.64);
    ctx.moveTo(wx + 2, wy + wh * 0.82);
    ctx.lineTo(wx + ww - 2, wy + wh * 0.82);
    ctx.stroke();
  } else if (doorType === 'dark') {
    const dy = ay + archCrown * 0.85;
    const dw = aw * 0.68;
    const dx = ax + (aw - dw) / 2;
    ctx.fillStyle = PAL.wood;
    rrect(ctx, dx, dy, dw, ah - (dy - ay), 2);
    ctx.fill();
    ctx.fillStyle = PAL.interiorDark;
    ctx.fillRect(dx + 2, dy + 2, dw - 4, ah - (dy - ay) - 2);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = PAL.woodLine;
    ctx.stroke();
  } else if (doorType === 'niche') {
    ctx.fillStyle = PAL.plasterWarm;
    ctx.fillRect(ax + 2.2, ay + archCrown * 0.78, aw - 4.4, ah - archCrown * 0.78 - 2);
    ctx.strokeStyle = PAL.plasterLine;
    ctx.lineWidth = 1;
    ctx.strokeRect(ax + 2.2, ay + archCrown * 0.78, aw - 4.4, ah - archCrown * 0.78 - 2);
  }
  ctx.restore();

  qajarArchPath(ctx, ax, ay, aw, ah, archCrown);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = PAL.plasterLine;
  ctx.stroke();

  // Warm cast shadow from upper projecting balcony deck onto the lower tiles
  ctx.fillStyle = 'rgba(78,52,28,0.2)';
  ctx.fillRect(x, y, w, 5.5);

  // Subtle 3D directional lighting on canted octagonal facets
  if (facetShade > 0) {
    ctx.fillStyle = 'rgba(110,76,44,0.14)';
    ctx.fillRect(x, y, w, h);
  } else if (facetShade < 0) {
    ctx.fillStyle = 'rgba(255,248,224,0.12)';
    ctx.fillRect(x, y, w, h);
  }
}

// One upper-storey open loggia arch on slender white columns with glowing sunlit interior.
function drawUpperArcadeBay(ctx, x, y, w, h, opts) {
  const {
    wallFill,
    archInset = 3.5,
    archTop = 18,
    backBright = false,
    oculus = true,
    facetShade = 0,
  } = opts;

  const ax = x + archInset;
  const ay = y + archTop;
  const aw = w - archInset * 2;
  const ah = h - archTop;
  const archCrown = Math.min(ah * 0.45, aw * 0.56);

  ctx.fillStyle = wallFill;
  ctx.fillRect(x, y, w, h);

  qajarArchPath(ctx, ax, ay, aw, ah, archCrown);
  ctx.fillStyle = backBright ? PAL.interiorGlow : PAL.interiorSun;
  ctx.fill();

  ctx.save();
  ctx.clip();
  const vg = ctx.createLinearGradient(ax, ay, ax + aw, ay + ah);
  vg.addColorStop(0, backBright ? '#FDF5E2' : PAL.interiorSun);
  vg.addColorStop(0.58, backBright ? '#EDD09D' : PAL.interiorMid);
  vg.addColorStop(1, PAL.interiorDeep);
  ctx.fillStyle = vg;
  ctx.fillRect(ax, ay, aw, ah);

  // Airy sunlit back-gallery opening (warm desert daylight, never stark paper-white)
  qajarArchPath(ctx, ax + aw * 0.16, ay + ah * 0.2, aw * 0.68, ah * 0.82, archCrown * 0.84);
  ctx.fillStyle = backBright ? '#FCF2DA' : 'rgba(116,80,48,0.22)';
  ctx.fill();
  if (backBright) {
    ctx.strokeStyle = 'rgba(176,136,88,0.45)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }
  ctx.restore();

  qajarArchPath(ctx, ax, ay, aw, ah, archCrown);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = PAL.plasterLine;
  ctx.stroke();

  if (oculus && aw >= 18) {
    circle(ctx, x + w / 2, y + archTop * 0.5, Math.min(3.8, aw * 0.13));
    ctx.fillStyle = PAL.interiorDeep;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = PAL.plasterLine;
    ctx.stroke();
  }

  // Slender pale-cream Persian columns with flared capitals & plinth bases
  const colW = Math.max(3, Math.min(4.6, w * 0.14));
  const colY = ay + archCrown;
  const colH = ah - archCrown;
  for (const cx of [ax - colW * 0.3, ax + aw - colW * 0.7]) {
    ctx.fillStyle = PAL.plasterLight;
    ctx.fillRect(cx, colY, colW, colH);
    ctx.fillRect(cx - 1.1, colY - 1, colW + 2.2, 3.2);
    ctx.strokeStyle = PAL.plasterLine;
    ctx.lineWidth = 1.05;
    ctx.strokeRect(cx, colY, colW, colH);
  }

  if (facetShade > 0) {
    ctx.fillStyle = 'rgba(110,76,44,0.12)';
    ctx.fillRect(x, y, w, h);
  } else if (facetShade < 0) {
    ctx.fillStyle = 'rgba(255,248,224,0.1)';
    ctx.fillRect(x, y, w, h);
  }
}

function drawBalconyRail(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(120,86,56,0.2)';
  ctx.fillRect(x, y + 2, w, h - 2);
  ctx.strokeStyle = PAL.plasterLight;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  for (let bx = x + 3; bx < x + w - 1; bx += 4.6) {
    ctx.moveTo(bx, y + 1);
    ctx.lineTo(bx, y + h);
  }
  ctx.stroke();
  rrect(ctx, x - 1, y - 1, w + 2, 3.2, 1.4);
  ctx.fillStyle = PAL.plasterLight;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = PAL.plasterLine;
  ctx.stroke();
}

function drawSteppedCornice(ctx, x, y, w, h, angled = false) {
  ctx.fillStyle = 'rgba(88,60,34,0.26)';
  ctx.fillRect(x + 2, y + h, w - 4, 4.5);

  const overhang = angled ? 6 : 3;
  ctx.beginPath();
  if (angled) {
    ctx.moveTo(x - overhang, y + h);
    ctx.lineTo(x - overhang + 11, y + 3);
    ctx.lineTo(x + w + overhang - 11, y + 3);
    ctx.lineTo(x + w + overhang, y + h);
    ctx.closePath();
  } else {
    ctx.rect(x - overhang, y + 4, w + overhang * 2, h - 4);
  }
  ctx.fillStyle = PAL.plasterCornice;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = PAL.plasterLine;
  ctx.stroke();

  if (angled) {
    ctx.beginPath();
    ctx.moveTo(x - overhang + 5, y + h - 5);
    ctx.lineTo(x - overhang + 12, y + 4);
    ctx.lineTo(x + w + overhang - 12, y + 4);
    ctx.lineTo(x + w + overhang - 5, y + h - 5);
    ctx.closePath();
    ctx.fillStyle = PAL.plasterRoof;
    ctx.fill();
  }

  rrect(ctx, x - overhang + (angled ? 9 : 0), y, w + overhang * 2 - (angled ? 18 : 0), 5.2, 2);
  ctx.fillStyle = PAL.plasterLight;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = PAL.plasterLine;
  ctx.stroke();

  // Warm soft dentil corbel ticks
  ctx.fillStyle = 'rgba(251,242,222,0.85)';
  for (let dx = x - overhang + 5.5; dx < x + w + overhang - 5.5; dx += 6.5) {
    rrect(ctx, dx, y + h - 4.2, 2.8, 3.1, 0.7);
    ctx.fill();
  }
}

// Complete Shahzadeh Mahan Pavilion, centred at px, ground foot at py.
function drawShahzadehPavilion(ctx, px, py) {
  const leftX = px - 130;
  const wingW = 24;
  const octSideW = 17;
  const octMidW = 36;
  const octW = octSideW * 2 + octMidW; // 70
  const centerW = 72;

  const xWingL = leftX;
  const xOctL = xWingL + wingW;
  const xCenter = xOctL + octW;
  const xOctR = xCenter + centerW;
  const xWingR = xOctR + octW;

  const gFoot = py;
  const gOctFoot = py + 5;
  const gTop = py - 98;
  const beltH = 11;
  const uBot = gTop - beltH;
  const uTopCenter = uBot - 88;
  const uTopOct = uBot - 98;
  const uTopWing = uBot - 84;

  // 0. Warm low Persian arched garden wall extending cleanly on the far right (ends cleanly inside x <= 626!)
  const wallX = xWingR + wingW - 2;
  const wallY = gFoot - 56;
  const wallW = 8;
  const wallH = 56;
  ctx.fillStyle = PAL.wallFace;
  ctx.fillRect(wallX, wallY, wallW, wallH);
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = PAL.wallLine;
  ctx.strokeRect(wallX, wallY, wallW, wallH);
  ctx.fillStyle = PAL.wallTop;
  rrect(ctx, wallX - 1, wallY - 3, wallW + 2, 5, 1.5);
  ctx.fill();
  ctx.stroke();

  // 1. Soft ground shadow on the sunlit courtyard
  ctx.fillStyle = `rgba(${PAL.shadowGround},0.23)`;
  rrect(ctx, leftX - 4, gFoot - 2, 268, 22, 10);
  ctx.fill();
  oval(ctx, xOctL + octW / 2, gOctFoot + 4, octW * 0.54, 7.5);
  ctx.fill();
  oval(ctx, xOctR + octW / 2, gOctFoot + 4, octW * 0.54, 7.5);
  ctx.fill();

  // 2. Travertine plinth & 3 wide shallow courtyard steps
  rrect(ctx, leftX - 6, gFoot - 2, 272, 11, 3);
  ctx.fillStyle = PAL.curbMid;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = PAL.curbLine;
  ctx.stroke();
  for (let s = 0; s < 3; s++) {
    const sw = 110 + s * 10;
    const sy = gFoot + 5 + s * 4.2;
    rrect(ctx, px - sw / 2, sy, sw, 4.6, 1.5);
    ctx.fillStyle = s === 0 ? PAL.curbTop : s === 1 ? PAL.curbMid : PAL.curbFace;
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = PAL.curbLine;
    ctx.stroke();
  }

  // 3. RECESSED BAYS FIRST
  drawLowerArchBay(ctx, xWingL, gTop, wingW, gFoot - gTop, {
    wallFill: PAL.plaster,
    archInset: 3.5,
    archTop: 24,
    doorType: 'dark',
    tile: true,
  });
  drawUpperArcadeBay(ctx, xWingL, uTopWing, wingW, uBot - uTopWing, {
    wallFill: PAL.plaster,
    archInset: 3.5,
    archTop: 18,
    oculus: false,
  });
  drawBalconyRail(ctx, xWingL + 2, uBot - 15, wingW - 4, 15);
  ctx.fillStyle = PAL.plasterLight;
  ctx.fillRect(xWingL - 2, uBot, wingW + 4, beltH);
  ctx.strokeStyle = PAL.plasterLine;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(xWingL - 2, uBot, wingW + 4, beltH);
  drawSteppedCornice(ctx, xWingL, uTopWing - 13, wingW, 13, false);

  drawLowerArchBay(ctx, xWingR, gTop, wingW, gFoot - gTop, {
    wallFill: PAL.plasterWarm,
    archInset: 3.5,
    archTop: 24,
    doorType: 'dark',
    tile: true,
  });
  drawUpperArcadeBay(ctx, xWingR, uTopWing, wingW, uBot - uTopWing, {
    wallFill: PAL.plasterWarm,
    archInset: 3.5,
    archTop: 18,
    backBright: true,
    oculus: false,
  });
  drawBalconyRail(ctx, xWingR + 2, uBot - 15, wingW - 4, 15);
  ctx.fillStyle = PAL.plaster;
  ctx.fillRect(xWingR - 2, uBot, wingW + 4, beltH);
  ctx.strokeStyle = PAL.plasterLine;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(xWingR - 2, uBot, wingW + 4, beltH);
  drawSteppedCornice(ctx, xWingR, uTopWing - 13, wingW, 13, false);

  // Central Recessed Iwan
  drawLowerArchBay(ctx, xCenter, gTop, 15, gFoot - gTop, {
    wallFill: PAL.plasterWarm,
    archInset: 2.5,
    archTop: 32,
    doorType: 'niche',
    tile: true,
  });
  drawLowerArchBay(ctx, xCenter + 15, gTop, 42, gFoot - gTop, {
    wallFill: PAL.plaster,
    archInset: 3.5,
    archTop: 14,
    doorType: 'double',
    tile: true,
  });
  drawLowerArchBay(ctx, xCenter + 57, gTop, 15, gFoot - gTop, {
    wallFill: PAL.plasterShade,
    archInset: 2.5,
    archTop: 32,
    doorType: 'niche',
    tile: true,
  });

  drawUpperArcadeBay(ctx, xCenter, uTopCenter, 15, uBot - uTopCenter, {
    wallFill: PAL.plasterWarm,
    archInset: 2.5,
    archTop: 26,
    oculus: false,
  });
  drawUpperArcadeBay(ctx, xCenter + 15, uTopCenter, 42, uBot - uTopCenter, {
    wallFill: PAL.plaster,
    archInset: 3,
    archTop: 12,
    backBright: true,
    oculus: false,
  });
  drawUpperArcadeBay(ctx, xCenter + 57, uTopCenter, 15, uBot - uTopCenter, {
    wallFill: PAL.plasterWarm,
    archInset: 2.5,
    archTop: 26,
    oculus: false,
  });
  drawBalconyRail(ctx, xCenter + 1, uBot - 15, centerW - 2, 15);
  ctx.fillStyle = PAL.plaster;
  ctx.fillRect(xCenter - 2, uBot, centerW + 4, beltH);
  ctx.strokeStyle = PAL.plasterLine;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(xCenter - 2, uBot, centerW + 4, beltH);
  drawSteppedCornice(ctx, xCenter, uTopCenter - 14, centerW, 14, false);
  // Subtle central stepped parapet crown accent with cream coping
  rrect(ctx, xCenter + 16, uTopCenter - 19, centerW - 32, 6, 2);
  ctx.fillStyle = PAL.plasterCornice;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = PAL.plasterLine;
  ctx.stroke();
  rrect(ctx, xCenter + 15, uTopCenter - 21, centerW - 30, 3.4, 1.4);
  ctx.fillStyle = PAL.plasterLight;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = PAL.plasterLine;
  ctx.stroke();

  // 4. PROTRUDING OCTAGONAL BAYS
  for (const [bx, isRight] of [[xOctL, false], [xOctR, true]]) {
    const f1x = bx;
    const f2x = bx + octSideW;
    const f3x = f2x + octMidW;
    const lowH = gOctFoot - gTop;
    const upH = uBot - uTopOct;

    ctx.fillStyle = 'rgba(88,60,36,0.18)';
    ctx.fillRect(bx - 3.5, uTopOct, 3.5, gOctFoot - uTopOct);
    ctx.fillRect(bx + octW, uTopOct, 3.5, gOctFoot - uTopOct);

    drawLowerArchBay(ctx, f1x, gTop, octSideW, lowH - 2, {
      wallFill: PAL.plasterLight,
      archInset: 2.5,
      archTop: 30,
      doorType: 'niche',
      tile: true,
      facetShade: -1,
    });
    drawLowerArchBay(ctx, f2x, gTop, octMidW, lowH, {
      wallFill: PAL.plasterLight,
      archInset: 4,
      archTop: 20,
      doorType: isRight ? 'amberWindow' : 'dark',
      tile: true,
      facetShade: 0,
    });
    drawLowerArchBay(ctx, f3x, gTop, octSideW, lowH - 2, {
      wallFill: PAL.plasterWarm,
      archInset: 2.5,
      archTop: 30,
      doorType: 'niche',
      tile: true,
      facetShade: 1,
    });

    drawUpperArcadeBay(ctx, f1x, uTopOct, octSideW, upH, {
      wallFill: PAL.plasterLight,
      archInset: 2.5,
      archTop: 26,
      oculus: false,
      facetShade: -1,
    });
    drawUpperArcadeBay(ctx, f2x, uTopOct, octMidW, upH, {
      wallFill: PAL.plasterLight,
      archInset: 4,
      archTop: 18,
      oculus: true,
      facetShade: 0,
    });
    drawUpperArcadeBay(ctx, f3x, uTopOct, octSideW, upH, {
      wallFill: PAL.plasterWarm,
      archInset: 2.5,
      archTop: 26,
      oculus: false,
      facetShade: 1,
    });

    drawBalconyRail(ctx, bx + 1, uBot - 15, octW - 2, 15);

    ctx.beginPath();
    ctx.moveTo(bx - 3, uBot + 1);
    ctx.lineTo(f2x, uBot + 3.5);
    ctx.lineTo(f3x, uBot + 3.5);
    ctx.lineTo(bx + octW + 3, uBot + 1);
    ctx.lineTo(bx + octW + 3, uBot + beltH);
    ctx.lineTo(f3x, uBot + beltH + 2.5);
    ctx.lineTo(f2x, uBot + beltH + 2.5);
    ctx.lineTo(bx - 3, uBot + beltH);
    ctx.closePath();
    ctx.fillStyle = PAL.plasterLight;
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = PAL.plasterLine;
    ctx.stroke();

    ctx.strokeStyle = PAL.plasterLine;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(f2x, uTopOct);
    ctx.lineTo(f2x, gOctFoot);
    ctx.moveTo(f3x, uTopOct);
    ctx.lineTo(f3x, gOctFoot);
    ctx.stroke();

    ctx.lineWidth = 2.4;
    ctx.strokeStyle = PAL.plasterLine;
    ctx.strokeRect(bx, uTopOct, octW, gOctFoot - uTopOct);

    drawSteppedCornice(ctx, bx, uTopOct - 17, octW, 17, true);
  }

  // Crisp outer storybook contour on wing sides
  ctx.strokeStyle = PAL.plasterLine;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(xWingL, gFoot);
  ctx.lineTo(xWingL, uTopWing);
  ctx.moveTo(xWingR + wingW, gFoot);
  ctx.lineTo(xWingR + wingW, uTopWing);
  ctx.stroke();
}

// ---------------------------------------------------------------- Courtyard Octagonal Fountain Basin (Showcase)

const FORECOURT_POOL = { cx: 490, cy: 147, rx: 32, ry: 17 };

function drawForecourtFountainBasin(ctx) {
  const { cx, cy, rx, ry } = FORECOURT_POOL;
  ctx.fillStyle = `rgba(${PAL.shadowGround},0.2)`;
  octagonPath(ctx, cx + 2, cy + 3, rx + 5, ry + 5);
  ctx.fill();

  octagonPath(ctx, cx, cy, rx + 4.5, ry + 4.5);
  ctx.fillStyle = PAL.curbTop;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = PAL.curbLine;
  ctx.stroke();

  octagonPath(ctx, cx, cy, rx, ry);
  const g = ctx.createRadialGradient(cx, cy - 2, 2, cx, cy, rx);
  g.addColorStop(0, PAL.waterShallow);
  g.addColorStop(0.55, PAL.waterSoft);
  g.addColorStop(1, PAL.waterDeep);
  ctx.fillStyle = g;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = `rgba(${PAL.waterShade},0.22)`;
  ctx.fillRect(cx - rx, cy - ry, rx * 2, 4.5);
  ctx.strokeStyle = `rgba(${PAL.waterTile},0.28)`;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (let tx = cx - rx + 10; tx < cx + rx; tx += 10) {
    ctx.moveTo(tx, cy - ry);
    ctx.lineTo(tx, cy + ry);
  }
  ctx.moveTo(cx - rx, cy);
  ctx.lineTo(cx + rx, cy);
  ctx.stroke();
  ctx.restore();

  octagonPath(ctx, cx, cy, rx, ry);
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = PAL.curbLine;
  ctx.stroke();

  ctx.fillStyle = `rgba(${PAL.waterShade},0.28)`;
  oval(ctx, cx + 1, cy + 1.5, 6.2, 4.2);
  ctx.fill();
  ctx.fillStyle = PAL.curbMid;
  oval(ctx, cx, cy, 5.2, 3.6);
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = PAL.curbLine;
  ctx.stroke();
  ctx.fillStyle = PAL.waterDeep;
  circle(ctx, cx, cy, 1.8);
  ctx.fill();
}

// ---------------------------------------------------------------- Stepped Water Channel (Left Window)

const CHANNEL = {
  x: -612,
  y: -24,
  w: 250,
  h: 48,
  curb: 6,
  steps: [-545, -480, -415],
  nozzles: [-578, -512, -448, -386],
};

function drawWaterChannel(ctx) {
  const { x, y, w, h, curb, steps, nozzles } = CHANNEL;
  const wy = y + curb;
  const wh = h - curb * 2;

  ctx.fillStyle = `rgba(${PAL.shadowGround},0.2)`;
  rrect(ctx, x + 2, y + 3, w + 2, h + 1, 5);
  ctx.fill();

  rrect(ctx, x, y, w, h, 4);
  ctx.fillStyle = PAL.curbTop;
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = PAL.curbLine;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(138,119,91,0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = x + 20; gx < x + w - 10; gx += 22) {
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, wy);
    ctx.moveTo(gx, y + h - curb);
    ctx.lineTo(gx, y + h);
  }
  ctx.stroke();

  const ix = x + curb;
  const iw = w - curb * 2;
  const grad = ctx.createLinearGradient(ix, wy, ix, wy + wh);
  grad.addColorStop(0, PAL.waterDeep);
  grad.addColorStop(0.28, PAL.waterMid);
  grad.addColorStop(0.68, PAL.waterSoft);
  grad.addColorStop(1, PAL.waterShallow);
  rrect(ctx, ix, wy, iw, wh, 2);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.strokeStyle = `rgba(${PAL.waterTile},0.24)`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let tx = ix + 12; tx < ix + iw; tx += 12) {
    ctx.moveTo(tx, wy);
    ctx.lineTo(tx, wy + wh);
  }
  ctx.moveTo(ix, wy + wh * 0.5);
  ctx.lineTo(ix + iw, wy + wh * 0.5);
  ctx.stroke();

  ctx.fillStyle = `rgba(${PAL.waterShade},0.26)`;
  ctx.fillRect(ix, wy, iw, 5.5);

  for (const sx of steps) {
    ctx.fillStyle = PAL.curbMid;
    ctx.fillRect(sx - 3, wy, 5.5, wh);
    ctx.fillStyle = PAL.curbTop;
    ctx.fillRect(sx - 3, wy, 2.5, wh);
    ctx.strokeStyle = PAL.curbLine;
    ctx.lineWidth = 1;
    ctx.strokeRect(sx - 3, wy, 5.5, wh);
    ctx.fillStyle = 'rgba(244,255,253,0.68)';
    ctx.fillRect(sx + 2.5, wy + 1.5, 5, wh - 3);
    ctx.fillStyle = 'rgba(164,232,231,0.44)';
    ctx.fillRect(sx + 7.5, wy + 2.5, 5.5, wh - 5);
  }

  const cy = wy + wh / 2;
  for (const nx of nozzles) {
    ctx.fillStyle = `rgba(${PAL.waterShade},0.3)`;
    circle(ctx, nx + 1, cy + 1.5, 4.6);
    ctx.fill();
    ctx.fillStyle = PAL.curbMid;
    circle(ctx, nx, cy, 4);
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = PAL.curbLine;
    ctx.stroke();
    ctx.fillStyle = PAL.waterDeep;
    circle(ctx, nx, cy, 1.6);
    ctx.fill();
  }
  ctx.restore();

  rrect(ctx, ix, wy, iw, wh, 2);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = PAL.curbLine;
  ctx.stroke();
}

// Stone spillway runnel visually connecting the right end of the water stairs into the circular pool curb.
function drawChannelSpillway(ctx, g) {
  const sy = CHANNEL.y + CHANNEL.h / 2;
  const sx = CHANNEL.x + CHANNEL.w - 3;
  const ex = -g.waterOut + 1;
  const sw = ex - sx;
  if (sw < 4) return;
  ctx.fillStyle = PAL.curbTop;
  ctx.fillRect(sx, sy - 10, sw, 20);
  ctx.strokeStyle = PAL.curbLine;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(sx, sy - 10, sw, 20);
  // Sparkling turquoise spillway flow
  ctx.fillStyle = PAL.waterSoft;
  ctx.fillRect(sx - 1, sy - 6, sw + 2, 12);
  ctx.fillStyle = 'rgba(244,255,253,0.72)';
  ctx.fillRect(sx + 2, sy - 4.5, sw - 2, 2.5);
  ctx.fillRect(sx + 4, sy + 1, sw - 4, 2.2);
}

// ---------------------------------------------------------------- Base: Surroundings

function drawFlagstones(ctx, g, view) {
  ctx.fillStyle = PAL.paveBase;
  ctx.fillRect(view.left, view.top, view.right - view.left, view.bottom - view.top);

  for (let i = 0; i < 28; i++) {
    const x = view.left + 44 + rand(i, 11) * (view.right - view.left - 88);
    const y = view.top + 44 + rand(i, 12) * (view.bottom - view.top - 88);
    if (Math.hypot(x, y) < g.waterOut - 20) continue;
    const size = 54 + rand(i, 13) * 58;
    const light = i % 3 !== 0;
    softBlob(ctx, x, y, size, size * 0.68, light ? '248,240,218' : '188,168,132', light ? 0.28 : 0.14, rand(i, 14) * 3);
  }

  const tileW = 42;
  const tileH = 26;
  const tones = [PAL.paveLight, PAL.paveMid, PAL.paveBase, PAL.paveWarm];

  ctx.globalAlpha = 0.36;
  for (let row = Math.floor(view.top / tileH); row <= Math.ceil(view.bottom / tileH); row++) {
    const offset = (row & 1) ? tileW * 0.5 : 0;
    const ty = row * tileH;
    for (let col = Math.floor(view.left / tileW) - 1; col <= Math.ceil(view.right / tileW); col++) {
      const tx = col * tileW + offset;
      if (Math.hypot(tx + tileW * 0.5, ty + tileH * 0.5) < g.waterOut - 12) continue;
      const pick = Math.floor(rand(row * 73 + col * 19, 31) * tones.length);
      ctx.fillStyle = tones[pick];
      ctx.fillRect(tx + 0.8, ty + 0.8, tileW - 1.6, tileH - 1.6);
    }
  }
  ctx.globalAlpha = 1;

  ctx.strokeStyle = PAL.paveGrout;
  ctx.lineWidth = 1.05;
  ctx.globalAlpha = 0.38;
  ctx.beginPath();
  for (let row = Math.floor(view.top / tileH); row <= Math.ceil(view.bottom / tileH); row++) {
    const ty = row * tileH;
    ctx.moveTo(view.left, ty);
    ctx.lineTo(view.right, ty);
    const offset = (row & 1) ? tileW * 0.5 : 0;
    for (let col = Math.floor(view.left / tileW) - 1; col <= Math.ceil(view.right / tileW); col++) {
      const tx = col * tileW + offset;
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx, ty + tileH);
    }
  }
  ctx.stroke();
  ctx.globalAlpha = 1;

  const apronOut = g.waterOut + 25;
  circle(ctx, 0, 0, apronOut);
  ctx.fillStyle = PAL.paveLight;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = PAL.paveEdgeLine;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(158,139,108,0.42)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  const spokes = 48;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * TAU;
    ctx.moveTo(Math.cos(a) * (g.waterOut + 10), Math.sin(a) * (g.waterOut + 10));
    ctx.lineTo(Math.cos(a) * apronOut, Math.sin(a) * apronOut);
  }
  ctx.stroke();
}

function drawTopGardenWall(ctx, x, y, w, h) {
  ctx.fillStyle = `rgba(${PAL.shadowGround},0.18)`;
  ctx.fillRect(x, y + h, w, 6);
  ctx.fillStyle = PAL.wallFace;
  ctx.fillRect(x, y, w, h);
  const bay = 32;
  const count = Math.floor((w - 12) / bay);
  const startX = x + (w - count * bay) / 2;
  for (let i = 0; i < count; i++) {
    qajarArchPath(ctx, startX + i * bay + 5, y + 6, bay - 10, h - 8, 9);
    ctx.fillStyle = PAL.wallRecess;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = PAL.wallLine;
    ctx.stroke();
  }
  ctx.fillStyle = PAL.wallTop;
  ctx.fillRect(x - 2, y - 3, w + 4, 6);
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = PAL.wallLine;
  ctx.strokeRect(x - 2, y - 3, w + 4, 6);
}

function drawLawnParterre(ctx, x, y, w, h, seed = 1) {
  rrect(ctx, x, y, w, h, 7);
  ctx.fillStyle = PAL.curbTop;
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = PAL.curbLine;
  ctx.stroke();

  rrect(ctx, x + 4, y + 4, w - 8, h - 8, 4);
  ctx.fillStyle = PAL.lawnEdge;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = PAL.lawnMid;
  oval(ctx, x + w * 0.46, y + h * 0.44, w * 0.44, h * 0.44);
  ctx.fill();
  ctx.strokeStyle = PAL.tuftDark;
  ctx.lineWidth = 1.2;
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const tx = x + 10 + rand(seed, i) * (w - 20);
    const ty = y + 10 + rand(seed, i + 40) * (h - 20);
    tuftPath(ctx, tx, ty, 3, (rand(seed, i + 80) - 0.5) * 2);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.restore();
  rrect(ctx, x + 4, y + 4, w - 8, h - 8, 4);
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = PAL.lawnOutline;
  ctx.stroke();
}

function cornerPlanter(ctx, cx, cy, rx, ry, rowName, seed) {
  ctx.fillStyle = `rgba(${PAL.shadowGround},0.18)`;
  octagonPath(ctx, cx + 2, cy + 3, rx + 4, ry + 4);
  ctx.fill();
  octagonPath(ctx, cx, cy, rx + 4, ry + 4);
  ctx.fillStyle = PAL.curbTop;
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = PAL.curbLine;
  ctx.stroke();

  octagonPath(ctx, cx, cy, rx, ry);
  ctx.fillStyle = PAL.soil;
  ctx.fill();
  ctx.save();
  ctx.clip();
  const palette = FLOWER_ROWS[rowName];
  for (let i = 0; i < 14; i++) {
    const a = rand(seed, i) * TAU;
    const d = Math.sqrt(rand(seed, i + 20));
    const lx = cx + Math.cos(a) * rx * 0.8 * d;
    const ly = cy + Math.sin(a) * ry * 0.8 * d;
    ctx.fillStyle = i % 2 === 0 ? '#407D34' : '#5AA044';
    oval(ctx, lx, ly, 5, 3.4, a);
    ctx.fill();
  }
  for (let i = 0; i < 16; i++) {
    const a = rand(seed + 50, i) * TAU;
    const d = Math.sqrt(rand(seed + 50, i + 20));
    const fx = cx + Math.cos(a) * rx * 0.78 * d;
    const fy = cy + Math.sin(a) * ry * 0.78 * d;
    petalledBloom(ctx, fx, fy, 3 + rand(seed, i + 70) * 1.4, palette[i % palette.length]);
  }
  ctx.restore();
  octagonPath(ctx, cx, cy, rx, ry);
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = PAL.soilLine;
  ctx.stroke();
}

function drawSurroundings(ctx, g, view) {
  drawFlagstones(ctx, g, view);

  // Far-top Persian garden enclosure walls
  drawTopGardenWall(ctx, -616, -340, 324, 24);
  drawTopGardenWall(ctx, 292, -340, 324, 24);

  // ---- FOUR DIAGONAL GARDEN SPANDRELS (cleanly inside the stage!) ----
  cornerPlanter(ctx, -318, -264, 24, 17, 'purple', 301);
  cornerPlanter(ctx, 318, -264, 24, 17, 'purple', 302);
  cornerPlanter(ctx, -320, 266, 25, 18, 'redOrange', 303);
  cornerPlanter(ctx, 320, 266, 25, 18, 'redOrange', 304);

  // Clean cypresses behind upper planters (tops stay cleanly inside y = -350!)
  cypressTree(ctx, -322, -274, 25, 76, 41);
  cypressTree(ctx, 322, -274, 25, 76, 71);
  terracottaPot(ctx, -320, 306, 0.88, 86);
  terracottaPot(ctx, 320, 306, 0.88, 85);

  // ---- TOP-LEFT GROVE & LEFT WINDOW (x: -640..-350, y: -108..96) ----
  drawLawnParterre(ctx, -616, -308, 258, 246, 11);

  // Low pale-stone retaining wall & lush scalloped boxwood hedge
  rrect(ctx, -616, -59, 250, 10, 2);
  ctx.fillStyle = PAL.curbTop;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = PAL.curbLine;
  ctx.stroke();
  clippedHedge(ctx, -616, -79, 248, 23, 21);

  // Staggered Persian grove behind the hedge (kept cleanly inside x >= -622!)
  planeTree(ctx, -558, -194, 46, 22, 38, 1);
  planeTree(ctx, -474, -208, 50, 24, 39, 0);
  planeTree(ctx, -398, -202, 42, 22, 40, 1);

  cypressTree(ctx, -562, -76, 31, 148, 31);
  cypressTree(ctx, -478, -78, 29, 134, 32);
  cypressTree(ctx, -396, -76, 30, 142, 33);

  planeTree(ctx, -582, -75, 37, 26, 34, 0);
  planeTree(ctx, -514, -73, 47, 30, 35, 1);
  planeTree(ctx, -438, -75, 42, 26, 36, 0);
  planeTree(ctx, -378, -77, 30, 22, 37, 1);

  // Iconic Shahzadeh stepped water channel (water stairs)
  drawWaterChannel(ctx);

  // Terracotta pots spaced neatly along the sunlit stone path beside the water stairs
  terracottaPot(ctx, -592, -33, 0.84, 51);
  terracottaPot(ctx, -480, -33, 0.84, 52);
  terracottaPot(ctx, -380, -33, 0.84, 53);

  // Long vibrant flower bed right below the water channel (visible in left window!)
  flowerBed(ctx, -612, 34, 246, 58, ['yellow', 'white', 'purple', 'redOrange'], 61);

  // ---- BOTTOM-LEFT CHAHAR-BAGH PARTERRE ----
  drawLawnParterre(ctx, -612, 110, 234, 122, 13);
  // Subtle paved Chahar-Bagh cross paths leading to the central rose medallion
  ctx.fillStyle = PAL.paveMid;
  ctx.fillRect(-608, 166, 226, 10);
  ctx.fillRect(-500, 114, 10, 114);
  ctx.strokeStyle = 'rgba(138,119,91,0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(-608, 166, 226, 10);
  ctx.strokeRect(-500, 114, 10, 114);
  clippedHedge(ctx, -598, 121, 74, 15, 22);
  clippedHedge(ctx, -466, 121, 74, 15, 28);
  clippedHedge(ctx, -598, 206, 74, 15, 29);
  clippedHedge(ctx, -466, 206, 74, 15, 30);
  cornerPlanter(ctx, -495, 171, 27, 19, 'purple', 305);
  terracottaPot(ctx, -578, 194, 0.82, 54);
  terracottaPot(ctx, -412, 194, 0.82, 55);
  flowerBed(ctx, -612, 244, 234, 86, ['purple', 'white', 'redOrange'], 44);

  // ---- TOP-RIGHT GROVE (cleanly above y = -172, inside x <= 622) ----
  drawLawnParterre(ctx, 368, -308, 246, 132, 12);
  clippedHedge(ctx, 372, -196, 238, 20, 23);
  cypressTree(ctx, 408, -192, 28, 112, 72);
  cypressTree(ctx, 578, -190, 30, 116, 73);
  planeTree(ctx, 466, -194, 44, 24, 74, 1);
  planeTree(ctx, 528, -196, 46, 26, 75, 0);
  planeTree(ctx, 588, -204, 33, 20, 76, 1);

  // ---- RIGHT SHOWCASE (x: 350..640, y: -165..200) — THE HERO PAVILION & FORECOURT ----
  drawShahzadehPavilion(ctx, 490, 96);
  drawForecourtFountainBasin(ctx);

  terracottaPot(ctx, 380, 122, 0.94, 81);
  terracottaPot(ctx, 430, 152, 0.9, 82);
  terracottaPot(ctx, 550, 152, 0.9, 83);
  terracottaPot(ctx, 600, 122, 0.94, 84);

  flowerBed(ctx, 370, 176, 240, 158, ['yellow', 'white', 'purple', 'purple', 'redOrange', 'redOrange'], 91);
}

// ---------------------------------------------------------------- Base: Pool & Curbs

const LIP = 3.2;
const INNER_CURB = 7.5;
const OUTER_CURB = 11;
const WATERLINE = {
  gap: 2.2,
  width: 1.6,
  alpha: 0.65,
  repeat: 4,
  bankTurn: 0.1,
  islandTurn: 0.42,
  dash: [0.28, 0.05, 0.18, 0.04, 0.24, 0.07, 0.09, 0.05],
};

function strokeWaterline(ctx, g, island, out, dash, repeat, turn) {
  const r = island ? g.grass + INNER_CURB + WATERLINE.gap + out : g.waterOut - WATERLINE.gap - out;
  setDash(ctx, dash, (TAU * r) / repeat, turn);
  circle(ctx, 0, LIP / 2, r);
  ctx.stroke();
}

function drawPoolBed(ctx, g) {
  const outerR = g.waterOut + OUTER_CURB;
  ctx.fillStyle = `rgba(${PAL.shadowGround},0.2)`;
  circle(ctx, 1.5, 3, outerR + 2.5);
  ctx.fill();

  const curbGrad = ctx.createLinearGradient(-outerR * 0.4, -outerR, outerR * 0.4, outerR);
  curbGrad.addColorStop(0, PAL.curbTop);
  curbGrad.addColorStop(0.55, PAL.curbMid);
  curbGrad.addColorStop(1, PAL.curbFace);
  ctx.fillStyle = curbGrad;
  circle(ctx, 0, 0, outerR);
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = PAL.curbLine;
  ctx.stroke();

  // Radial dressed-stone mortar joints + subtle limestone grain speckles on outer curb
  ctx.strokeStyle = 'rgba(138,119,91,0.5)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  const outerJoints = 60;
  for (let i = 0; i < outerJoints; i++) {
    const a = (i / outerJoints) * TAU;
    ctx.moveTo(Math.cos(a) * g.waterOut, Math.sin(a) * g.waterOut);
    ctx.lineTo(Math.cos(a) * outerR, Math.sin(a) * outerR);
  }
  ctx.stroke();

  // Subtle top-left bevel highlight on outer curb
  ctx.strokeStyle = 'rgba(255,252,240,0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, outerR - 2.4, Math.PI * 0.85, Math.PI * 1.75);
  ctx.stroke();

  // Clear Persian turquoise pool water
  const waterGrad = ctx.createRadialGradient(0, LIP, g.grass + INNER_CURB, 0, LIP, g.waterOut);
  waterGrad.addColorStop(0, PAL.waterDeep);
  waterGrad.addColorStop(0.24, PAL.waterMid);
  waterGrad.addColorStop(0.6, PAL.waterSoft);
  waterGrad.addColorStop(0.88, PAL.waterShallow);
  waterGrad.addColorStop(1, PAL.waterEdge);

  ctx.save();
  circle(ctx, 0, 0, g.waterOut);
  ctx.clip();
  ctx.fillStyle = PAL.curbShade;
  ctx.fillRect(-g.waterOut, -g.waterOut, g.waterOut * 2, g.waterOut * 2);
  ctx.fillStyle = waterGrad;
  circle(ctx, 0, LIP, g.waterOut);
  ctx.fill();
  ctx.clip();

  // Cast shadow of far stone curb onto the water
  ctx.fillStyle = `rgba(${PAL.waterShade},0.2)`;
  ctx.beginPath();
  ctx.arc(0, LIP, g.waterOut, 0, TAU);
  ctx.arc(0, LIP + 10, g.waterOut, 0, TAU);
  ctx.fill('evenodd');

  // Subtle submerged Persian turquoise mosaic tile rim gleaming faintly along outer & inner pool shelf
  ctx.strokeStyle = `rgba(${PAL.waterTile},0.22)`;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  const rOuterShelf = g.waterOut - 10;
  const rInnerShelf = g.grass + INNER_CURB + 9;
  ctx.arc(0, LIP, rOuterShelf, 0, TAU);
  ctx.moveTo(rInnerShelf, LIP);
  ctx.arc(0, LIP, rInnerShelf, 0, TAU);
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * TAU;
    ctx.moveTo(Math.cos(a) * rOuterShelf, Math.sin(a) * rOuterShelf + LIP);
    ctx.lineTo(Math.cos(a) * g.waterOut, Math.sin(a) * g.waterOut + LIP);
  }
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * TAU;
    ctx.moveTo(Math.cos(a) * (g.grass + INNER_CURB), Math.sin(a) * (g.grass + INNER_CURB) + LIP);
    ctx.lineTo(Math.cos(a) * rInnerShelf, Math.sin(a) * rInnerShelf + LIP);
  }
  ctx.stroke();

  // Soft water tone clouds
  for (let i = 0; i < 18; i++) {
    const a = ((i + rand(i, 101)) / 18) * TAU;
    const r = g.grass + g.waterWidth * (0.28 + 0.48 * rand(i, 102));
    const light = i % 2 === 0;
    softBlob(ctx, Math.cos(a) * r, Math.sin(a) * r, 46 + rand(i, 103) * 28, 12 + rand(i, 104) * 8,
      light ? PAL.waterTint : PAL.waterShade, light ? 0.28 : 0.18, a + Math.PI / 2);
  }
  ctx.restore();

  circle(ctx, 0, 0, g.waterOut);
  ctx.lineWidth = 2;
  ctx.strokeStyle = PAL.curbLine;
  ctx.stroke();

  // Stone spillway connecting the left water stairs cleanly into the outer pool curb!
  drawChannelSpillway(ctx, g);

  // ---- ISLAND STONE CURB LIP (just outside r = grassRadius!) ----
  const curbR = g.grass + INNER_CURB;
  ctx.fillStyle = `rgba(${PAL.waterShade},0.24)`;
  circle(ctx, 0, LIP + 1.5, curbR + 5.5);
  ctx.fill();

  ctx.fillStyle = PAL.curbShade;
  circle(ctx, 0, LIP * 0.72, curbR);
  ctx.fill();

  const icGrad = ctx.createLinearGradient(-curbR * 0.35, -curbR, curbR * 0.35, curbR);
  icGrad.addColorStop(0, PAL.curbTop);
  icGrad.addColorStop(0.55, PAL.curbMid);
  icGrad.addColorStop(1, PAL.curbFace);
  ctx.fillStyle = icGrad;
  circle(ctx, 0, 0, curbR);
  ctx.fill();

  ctx.strokeStyle = 'rgba(138,119,91,0.52)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  const innerJoints = 40;
  for (let i = 0; i < innerJoints; i++) {
    const a = (i / innerJoints) * TAU;
    ctx.moveTo(Math.cos(a) * g.grass, Math.sin(a) * g.grass);
    ctx.lineTo(Math.cos(a) * curbR, Math.sin(a) * curbR);
  }
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,252,240,0.65)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, curbR - 2.2, Math.PI * 0.85, Math.PI * 1.75);
  ctx.stroke();

  circle(ctx, 0, 0, curbR);
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = PAL.curbLine;
  ctx.stroke();

  // Small foam beads hugging the island curb + crisp waterline foam rings
  ctx.save();
  ctx.fillStyle = PAL.foam;
  for (let i = 0; i < 48; i++) {
    if (rand(i, 114) < 0.52) continue;
    const a = (i + rand(i, 111)) * TAU / 48;
    const foamR = curbR + WATERLINE.gap + 0.5;
    ctx.globalAlpha = 0.68;
    oval(ctx, Math.cos(a) * foamR, Math.sin(a) * foamR + LIP / 2, 1.4, 2.8 + rand(i, 115) * 3.5, a);
    ctx.fill();
  }
  ctx.strokeStyle = PAL.foam;
  ctx.lineWidth = WATERLINE.width;
  ctx.globalAlpha = WATERLINE.alpha;
  strokeWaterline(ctx, g, false, 0, WATERLINE.dash, WATERLINE.repeat, WATERLINE.bankTurn);
  strokeWaterline(ctx, g, true, 0, WATERLINE.dash, WATERLINE.repeat, WATERLINE.islandTurn);
  ctx.restore();
}

// ---------------------------------------------------------------- Base: Island Lawn

function drawIsland(ctx, g) {
  const lawn = ctx.createRadialGradient(0, -g.grass * 0.06, g.grass * 0.05, 0, 0, g.grass);
  lawn.addColorStop(0, PAL.lawnCore);
  lawn.addColorStop(0.5, PAL.lawnMid);
  lawn.addColorStop(1, PAL.lawnEdge);
  ctx.fillStyle = lawn;
  circle(ctx, 0, 0, g.grass);
  ctx.fill();

  ctx.save();
  ctx.clip();

  const ringStep = 28;
  for (let r = ringStep; r < g.grass; r += ringStep * 2) {
    ctx.strokeStyle = `rgba(${PAL.lawnMowLight},0.14)`;
    ctx.lineWidth = ringStep;
    circle(ctx, 0, 0, r + ringStep * 0.5);
    ctx.stroke();
  }

  for (let i = 0; i < 9; i++) {
    const a = rand(i, 31) * TAU;
    const r = g.grass * (0.22 + 0.68 * Math.sqrt(rand(i, 32)));
    const size = 44 + rand(i, 33) * 44;
    const light = i % 3 !== 0;
    softBlob(ctx, Math.cos(a) * r, Math.sin(a) * r, size, size * 0.62,
      light ? PAL.lawnMowLight : PAL.lawnMowDark, light ? 0.13 : 0.09);
  }

  for (const [salt, color, count] of [[41, PAL.tuftDark, 56], [51, PAL.tuftLight, 26]]) {
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.52;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const a = rand(i, salt) * TAU;
      const r = (g.grass - 10) * Math.pow(rand(i, salt + 1), 0.36);
      tuftPath(ctx, Math.cos(a) * r, Math.sin(a) * r, 2.8 + rand(i, salt + 2) * 1.8, (rand(i, salt + 3) - 0.5) * 1.8);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const lawnPetals = ['#FFFDF2', '#F8C4CE', '#FFE488'];
  for (let i = 0; i < 7; i++) {
    const a = ((i + 0.25 + 0.5 * rand(i, 61)) / 7) * TAU;
    const r = g.grass * (0.74 + 0.16 * rand(i, 62));
    petalledBloom(ctx, Math.cos(a) * r, Math.sin(a) * r, 2.8, lawnPetals[i % 3]);
    if (i % 2 === 0) {
      petalledBloom(ctx, Math.cos(a) * r + 7, Math.sin(a) * r + 4, 2.2, lawnPetals[(i + 1) % 3]);
    }
  }

  const rim = ctx.createRadialGradient(0, 0, g.grass - 14, 0, 0, g.grass);
  rim.addColorStop(0, `rgba(${PAL.lawnRim},0)`);
  rim.addColorStop(1, `rgba(${PAL.lawnRim},0.22)`);
  ctx.fillStyle = rim;
  circle(ctx, 0, 0, g.grass);
  ctx.fill();
  ctx.lineWidth = 3.6;
  ctx.strokeStyle = PAL.lawnOutline;
  ctx.stroke();
  ctx.restore();
}

export function drawArenaBase(ctx, arena, view) {
  const g = rings(arena);
  ctx.save();
  ctx.beginPath();
  ctx.rect(view.left, view.top, view.right - view.left, view.bottom - view.top);
  ctx.clip();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  drawSurroundings(ctx, g, view);
  drawPoolBed(ctx, g);
  drawIsland(ctx, g);
  ctx.restore();
  ctx.beginPath();
}

// ---------------------------------------------------------------- Animated Water Ring

const LOOP = 60;
const SWAY = 0.02;
const RIPPLES = [
  { at: 0.2, width: 2.2, alpha: 0.56, repeat: 5, drift: 1, sway: 4, pulse: 10, phase: 0.12, shade: true, dash: [0.06, 0.18, 0.03, 0.2, 0.08, 0.22, 0.04, 0.19] },
  { at: 0.37, width: 1.9, alpha: 0.46, repeat: 4, drift: 1, sway: 5, pulse: 8, phase: 0.61, shade: false, dash: [0.045, 0.22, 0.07, 0.16, 0.025, 0.24, 0.06, 0.18] },
  { at: 0.53, width: 2.4, alpha: 0.6, repeat: 6, drift: 2, sway: 3, pulse: 12, phase: 0.34, shade: true, dash: [0.08, 0.25, 0.03, 0.21, 0.07, 0.36] },
  { at: 0.7, width: 1.9, alpha: 0.46, repeat: 5, drift: 1, sway: 4, pulse: 10, phase: 0.84, shade: false, dash: [0.05, 0.19, 0.09, 0.26, 0.03, 0.38] },
  { at: 0.85, width: 2.1, alpha: 0.54, repeat: 4, drift: 1, sway: 5, pulse: 14, phase: 0.47, shade: true, dash: [0.035, 0.15, 0.07, 0.22, 0.04, 0.18, 0.08, 0.225] },
];
const BANDS = [
  { at: 0.32, width: 9, alpha: 0.14, repeat: 3, drift: 1, sway: 3, pulse: 6, phase: 0.22, dash: [0.18, 0.18, 0.12, 0.22, 0.14, 0.16] },
  { at: 0.68, width: 8, alpha: 0.13, repeat: 4, drift: 1, sway: 5, pulse: 8, phase: 0.72, dash: [0.16, 0.22, 0.22, 0.4] },
];
const WASH = { reach: 3.0, rate: 8, alpha: 0.54, repeat: 5, bankTurn: 0.17, islandTurn: 0.53, dash: [0.13, 0.11, 0.07, 0.17, 0.18, 0.12, 0.05, 0.17] };
const GLINTS = [
  [14, 0.42, 5.2, 15, 0.1], [58, 0.3, 4.6, 20, 2.2], [104, 0.65, 5.5, 12, 4.3],
  [154, 0.4, 4.8, 15, 1.3], [198, 0.72, 5.2, 20, 3.6], [244, 0.5, 4.5, 12, 5.5],
  [288, 0.74, 5.4, 15, 0.8], [332, 0.48, 4.7, 20, 2.8], [42, 0.7, 4.9, 12, 1.9],
  [224, 0.34, 4.5, 15, 4.1], [130, 0.28, 5.2, 20, 0.5], [312, 0.36, 5.0, 12, 3.2],
].map(([deg, across, size, rate, phase]) => ({ cos: Math.cos(deg * DEG), sin: Math.sin(deg * DEG), across, size, rate, phase }));

const PLOPS = [
  [76, 0.35], [166, 0.72], [298, 0.56],
  [132, 0.52], [228, 0.4], [348, 0.68],
  [36, 0.6], [192, 0.32], [268, 0.78],
].map(([deg, across]) => ({ cos: Math.cos(deg * DEG), sin: Math.sin(deg * DEG), across }));
const PLOP_PERIOD = 6;
const WATER_TINT = `rgb(${PAL.waterTint})`;
const WATER_SHADE = `rgb(${PAL.waterShade})`;

function strokeRing(ctx, g, ring, time, cycle, width, grow, fade) {
  const usable = g.waterWidth - INNER_CURB - 4;
  const r = g.grass + INNER_CURB + 2 + usable * ring.at + grow;
  const turn = (ring.drift * time) / LOOP + ring.phase + SWAY * Math.sin(ring.sway * cycle + ring.phase * 20);
  setDash(ctx, ring.dash, (TAU * r) / ring.repeat, fraction(turn));
  ctx.lineWidth = width;
  ctx.globalAlpha = ring.alpha * fade * (0.8 + 0.2 * Math.sin(ring.pulse * cycle + ring.phase * 9));
  circle(ctx, 2.5 * Math.cos(ring.phase * 7), 2.5 * Math.sin(ring.phase * 11), r);
  ctx.stroke();
}

function glintPath(ctx, x, y, s) {
  ctx.moveTo(x, y - s);
  ctx.quadraticCurveTo(x, y, x + s * 0.78, y);
  ctx.quadraticCurveTo(x, y, x, y + s);
  ctx.quadraticCurveTo(x, y, x - s * 0.78, y);
  ctx.quadraticCurveTo(x, y, x, y - s);
}

export function drawArenaWater(ctx, arena, time = 0) {
  const g = rings(arena);
  const t = Number.isFinite(time) ? time : 0;
  const cycle = fraction(t / LOOP) * TAU;
  ctx.save();
  ctx.lineCap = 'round';

  ctx.strokeStyle = WATER_TINT;
  for (let i = 0; i < BANDS.length; i++) strokeRing(ctx, g, BANDS[i], t, cycle, BANDS[i].width, 0, 1);

  ctx.strokeStyle = WATER_SHADE;
  for (let i = 0; i < RIPPLES.length; i++) {
    if (RIPPLES[i].shade) strokeRing(ctx, g, RIPPLES[i], t, cycle, RIPPLES[i].width, 2.4, 0.34);
  }

  ctx.strokeStyle = PAL.foam;
  ctx.fillStyle = PAL.foam;
  for (let i = 0; i < RIPPLES.length; i++) strokeRing(ctx, g, RIPPLES[i], t, cycle, RIPPLES[i].width, 0, 1);

  const wave = 0.5 + 0.5 * Math.sin(WASH.rate * cycle);
  const islandW = wave * wave * (3 - 2 * wave);
  ctx.lineWidth = WATERLINE.width;
  if (islandW < 0.995) {
    ctx.globalAlpha = WASH.alpha * (1 - islandW);
    strokeWaterline(ctx, g, false, WASH.reach, WASH.dash, WASH.repeat, WASH.bankTurn);
  }
  if (islandW > 0.005) {
    ctx.globalAlpha = WASH.alpha * islandW;
    strokeWaterline(ctx, g, true, WASH.reach, WASH.dash, WASH.repeat, WASH.islandTurn);
  }

  ctx.setLineDash(NO_DASH);
  ctx.lineWidth = 1.4;
  const usable = g.waterWidth - INNER_CURB - 4;
  for (let group = 0; group < 3; group++) {
    const p = fraction(t / PLOP_PERIOD + group / 3);
    const radius = 2 + 10.5 * p;
    ctx.globalAlpha = 0.58 * Math.min(1, p * 8) * (1 - p) * (1 - p);
    ctx.beginPath();
    for (let k = group * 3; k < group * 3 + 3; k++) {
      const plop = PLOPS[k];
      const r = g.grass + INNER_CURB + 2 + usable * plop.across;
      const px = plop.cos * r;
      const py = plop.sin * r;
      ctx.moveTo(px + radius, py);
      ctx.ellipse(px, py, radius, radius * 0.64, 0, 0, TAU);
    }
    ctx.stroke();
  }

  for (let i = 0; i < GLINTS.length; i++) {
    const gl = GLINTS[i];
    const w = Math.sin(gl.rate * cycle + gl.phase);
    if (w <= 0.45) continue;
    const e = (w - 0.45) / 0.55;
    const ease = e * e * (3 - 2 * e);
    const r = g.grass + INNER_CURB + usable * gl.across;
    ctx.globalAlpha = 0.92 * ease;
    ctx.beginPath();
    glintPath(ctx, gl.cos * r, gl.sin * r, gl.size * (0.45 + 0.55 * ease));
    ctx.fill();
  }

  ctx.restore();
  ctx.beginPath();
}

// ---------------------------------------------------------------- Shore Layer (outer pool curb pots & petals)

const CURB_POTS = [
  [30, 0.9],
  [58, 0.92],
  [122, 0.92],
  [150, 0.9],
  [210, 0.9],
  [238, 0.92],
  [302, 0.92],
  [330, 0.9],
];

const WATER_PETALS = [
  [44, 14, '#F9C4D0', 0.4],
  [47, 10, '#FFF7E4', 1.8],
  [136, 13, '#F6B8C6', 2.5],
  [139, 9, '#FFE082', 0.9],
  [226, 12, '#F9C4D0', 1.2],
  [316, 11, '#FFF7E4', 2.1],
  [319, 15, '#F6B8C6', 0.6],
];

export function drawArenaShore(ctx, arena) {
  const g = rings(arena);
  ctx.save();
  ctx.beginPath();
  ctx.rect(-360, -360, 720, 720);
  ctx.clip();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 0; i < WATER_PETALS.length; i++) {
    const [deg, inset, color, rot] = WATER_PETALS[i];
    const r = g.waterOut - inset;
    if (r < g.floatR + 40) continue;
    const [px, py] = polar(r, deg);
    ctx.fillStyle = `rgba(${PAL.waterShade},0.22)`;
    oval(ctx, px + 0.8, py + 1.4, 3.2, 2.0, rot);
    ctx.fill();
    ctx.fillStyle = color;
    oval(ctx, px, py, 2.8, 1.7, rot);
    ctx.fill();
  }

  for (let i = 0; i < CURB_POTS.length; i++) {
    const [deg, scale] = CURB_POTS[i];
    const r = g.waterOut + OUTER_CURB * 0.48;
    const [px, py] = polar(r, deg);
    if (Math.abs(px) > 344) continue;
    terracottaPot(ctx, px, py + 2, scale, 200 + i);
  }

  ctx.restore();
  ctx.beginPath();
}

// ---------------------------------------------------------------- Live Surroundings (drawArenaLife)

const DRIFT_PETALS = [
  // Showcase courtyard petals
  { x0: 376, y0: -136, dx: 112, dy: 88, amp: 14, period: 8.4, phase: 0.08, color: '#F9A9BE', size: 3.4 },
  { x0: 444, y0: -102, dx: 122, dy: 102, amp: 16, period: 9.8, phase: 0.36, color: '#FFF6DC', size: 3.2 },
  { x0: 508, y0: -142, dx: 96, dy: 110, amp: 13, period: 7.8, phase: 0.68, color: '#FFD668', size: 3.1 },
  { x0: 388, y0: 26, dx: 132, dy: 84, amp: 15, period: 9.0, phase: 0.22, color: '#F79CB4', size: 3.4 },
  { x0: 468, y0: 82, dx: 116, dy: 72, amp: 14, period: 8.2, phase: 0.54, color: '#FFF7E4', size: 3.2 },
  { x0: 526, y0: -12, dx: 82, dy: 96, amp: 12, period: 9.6, phase: 0.84, color: '#DF98EC', size: 3.1 },
  // Left window petals
  { x0: -608, y0: -88, dx: 124, dy: 76, amp: 12, period: 8.6, phase: 0.14, color: '#FFF7E4', size: 3.2 },
  { x0: -540, y0: -62, dx: 132, dy: 84, amp: 14, period: 9.4, phase: 0.48, color: '#F9A9BE', size: 3.3 },
  { x0: -486, y0: -92, dx: 108, dy: 80, amp: 11, period: 7.9, phase: 0.78, color: '#FFD668', size: 3.0 },
  { x0: -592, y0: 24, dx: 136, dy: 56, amp: 10, period: 9.1, phase: 0.31, color: '#DF98EC', size: 3.1 },
  { x0: -504, y0: 12, dx: 122, dy: 64, amp: 12, period: 10.2, phase: 0.64, color: '#FFF6DC', size: 3.2 },
];

const TREE_SWAY = [
  { x: -586, y: -102, rx: 13, ry: 7.5, color: '#9BD766', phase: 0.2, rate: 0.9, amp: 2.5 },
  { x: -516, y: -104, rx: 17, ry: 9.5, color: '#A8E074', phase: 1.4, rate: 0.85, amp: 2.8 },
  { x: -440, y: -100, rx: 15, ry: 8.5, color: '#94D15F', phase: 2.7, rate: 0.95, amp: 2.5 },
  { x: -380, y: -96, rx: 11, ry: 6.5, color: '#A6DC72', phase: 3.9, rate: 1.0, amp: 2.1 },
];

const DAPPLES = [
  { x: 404, y: 128, rx: 22, ry: 10, phase: 0.3, amp: 5.5 },
  { x: 576, y: 132, rx: 20, ry: 9, phase: 1.9, amp: 5.0 },
  { x: 490, y: 114, rx: 26, ry: 10, phase: 3.1, amp: 4.5 },
  { x: -548, y: 26, rx: 20, ry: 8, phase: 0.8, amp: 5.0 },
  { x: -432, y: 27, rx: 22, ry: 8, phase: 2.5, amp: 4.8 },
];

// Basin sun glints inside the showcase forecourt pool & left water stairs
const BASIN_GLINTS = [
  { x: 474, y: 151, size: 4.4, rate: 2.2, phase: 0.4 },
  { x: 507, y: 143, size: 4.0, rate: 2.6, phase: 2.8 },
  { x: -562, y: -6, size: 3.8, rate: 2.4, phase: 1.1 },
  { x: -496, y: 6, size: 3.6, rate: 2.8, phase: 3.5 },
  { x: -430, y: -5, size: 3.8, rate: 2.1, phase: 4.9 },
];

// Gentle wind-breeze glint on the top-right grove crowns (rooted directly on existing trees)
const TOP_RIGHT_SWAY = [
  { x: 462, y: -232, rx: 16, ry: 9, color: '#A8E074', phase: 0.8, rate: 0.85, amp: 2.4 },
  { x: 524, y: -236, rx: 18, ry: 10, color: '#9BD766', phase: 2.1, rate: 0.9, amp: 2.6 },
  { x: 584, y: -234, rx: 12, ry: 7, color: '#A6DC72', phase: 3.3, rate: 0.95, amp: 2.2 },
];

function drawFountainPlumes(ctx, jets, t) {
  ctx.strokeStyle = PAL.foam;
  ctx.lineWidth = 1.3;
  for (let ringPass = 0; ringPass < 2; ringPass++) {
    for (let i = 0; i < jets.length; i++) {
      const jt = jets[i];
      const p = fraction(t * 1.0 + i * 0.23 + ringPass * 0.5);
      const rx = 3.2 + p * jt.ringRx;
      const ry = 2.0 + p * jt.ringRy;
      ctx.globalAlpha = 0.74 * (1 - p) * Math.min(1, p * 6);
      oval(ctx, jt.x, jt.y, rx, ry);
      ctx.stroke();
    }
  }

  ctx.globalAlpha = 0.94;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let i = 0; i < jets.length; i++) {
    const jt = jets[i];
    const pulse = 1 + 0.16 * Math.sin(t * 4.4 + i * 1.7);
    const jetH = jt.h * pulse;
    const sway = Math.sin(t * 2.2 + i * 1.3) * 1.7;
    const spread = jt.spread;
    ctx.moveTo(jt.x, jt.y);
    ctx.quadraticCurveTo(jt.x + sway * 0.5, jt.y - jetH * 0.6, jt.x + sway, jt.y - jetH);
    ctx.moveTo(jt.x + sway, jt.y - jetH * 0.92);
    ctx.quadraticCurveTo(jt.x - spread * 0.62, jt.y - jetH * 1.08, jt.x - spread, jt.y - jetH * 0.22);
    ctx.moveTo(jt.x + sway, jt.y - jetH * 0.92);
    ctx.quadraticCurveTo(jt.x + spread * 0.62, jt.y - jetH * 1.08, jt.x + spread, jt.y - jetH * 0.22);
  }
  ctx.stroke();

  ctx.fillStyle = PAL.foam;
  ctx.beginPath();
  for (let i = 0; i < jets.length; i++) {
    const jt = jets[i];
    const pulse = 1 + 0.16 * Math.sin(t * 4.4 + i * 1.7);
    const jetH = jt.h * pulse;
    const sway = Math.sin(t * 2.2 + i * 1.3) * 1.7;
    const capR = 3.2 + 0.8 * Math.sin(t * 5.8 + i);
    ctx.moveTo(jt.x + sway + capR, jt.y - jetH);
    ctx.arc(jt.x + sway, jt.y - jetH, capR, 0, TAU);
    for (let d = -1; d <= 1; d += 2) {
      const dp = fraction(t * 1.6 + i * 0.29 + (d > 0 ? 0.5 : 0));
      const dx = jt.x + d * (3.5 + dp * jt.spread);
      const dy = jt.y - jetH * (0.95 - dp * dp * 0.95);
      ctx.moveTo(dx + 1.45, dy);
      ctx.arc(dx, dy, 1.45, 0, TAU);
    }
  }
  ctx.fill();
  ctx.globalAlpha = 1;
}

const ALL_JETS = [
  ...CHANNEL.nozzles.map((nx) => ({ x: nx, y: CHANNEL.y + CHANNEL.h / 2, h: 19, spread: 10.5, ringRx: 14, ringRy: 8 })),
  { x: FORECOURT_POOL.cx, y: FORECOURT_POOL.cy, h: 21, spread: 13.5, ringRx: 21, ringRy: 11 },
];

export function drawArenaLife(ctx, arena, time = 0, view = { left: -640, top: -360, right: 640, bottom: 360 }) {
  const g = rings(arena);
  const t = Number.isFinite(time) ? time : 0;

  ctx.save();
  ctx.beginPath();
  ctx.rect(view.left, view.top, view.right - view.left, view.bottom - view.top);
  ctx.arc(0, 0, g.waterOut + 1, 0, TAU, true);
  ctx.clip('evenodd');
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1. Gently shifting warm dappled sunlight on the flagstones
  ctx.fillStyle = `rgb(${PAL.sunDapple})`;
  for (let i = 0; i < DAPPLES.length; i++) {
    const d = DAPPLES[i];
    const sw = Math.sin(t * 0.8 + d.phase);
    ctx.globalAlpha = 0.16 + 0.08 * Math.sin(t * 1.2 + d.phase);
    oval(ctx, d.x + sw * d.amp, d.y + Math.cos(t * 0.65 + d.phase) * 2, d.rx, d.ry, -0.15);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 2. Shimmering white cascade streaks over the 3 water-stair weirs & spillway flow into pool
  const { y: cy0, h: ch, curb, steps } = CHANNEL;
  const wy = cy0 + curb;
  const wh = ch - curb * 2;
  ctx.strokeStyle = PAL.foam;
  ctx.lineWidth = 1.7;
  ctx.globalAlpha = 0.82;
  ctx.beginPath();
  for (let s = 0; s < steps.length; s++) {
    const sx = steps[s];
    for (let k = 0; k < 5; k++) {
      const p = fraction(t * 1.45 + k * 0.21 + s * 0.33);
      const ly = wy + 4 + (k / 4) * (wh - 8);
      const lx = sx + 1.5 + p * 9.5;
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx + 4.5, ly);
    }
  }
  // Sparkling flow dashes along the spillway bridge feeding the central pool
  const spillY = cy0 + ch / 2;
  const spillStart = CHANNEL.x + CHANNEL.w - 2;
  for (let k = 0; k < 3; k++) {
    const p = fraction(t * 1.6 + k * 0.34);
    const lx = spillStart + p * 11;
    const ly = spillY - 3.5 + k * 3.5;
    ctx.moveTo(lx, ly);
    ctx.lineTo(lx + 4.2, ly);
  }
  ctx.stroke();

  // 3. Fountain jets (4 in left water-stairs channel + 1 sparkling in the showcase forecourt basin!)
  drawFountainPlumes(ctx, ALL_JETS, t);

  // 4. Sparkling sun glints on the forecourt basin & water stairs
  ctx.fillStyle = PAL.foam;
  for (let i = 0; i < BASIN_GLINTS.length; i++) {
    const bg = BASIN_GLINTS[i];
    const w = Math.sin(t * bg.rate + bg.phase);
    if (w <= 0.35) continue;
    const e = (w - 0.35) / 0.65;
    const ease = e * e * (3 - 2 * e);
    ctx.globalAlpha = 0.9 * ease;
    ctx.beginPath();
    glintPath(ctx, bg.x, bg.y, bg.size * (0.4 + 0.6 * ease));
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 5. Subtle sunlit foliage sway on the plane-tree crowns (left window & top-right grove)
  for (const list of [TREE_SWAY, TOP_RIGHT_SWAY]) {
    for (let i = 0; i < list.length; i++) {
      const lf = list[i];
      const dx = Math.sin(t * lf.rate + lf.phase) * lf.amp;
      const dy = Math.cos(t * lf.rate * 0.8 + lf.phase) * (lf.amp * 0.32);
      ctx.globalAlpha = 0.65;
      ctx.fillStyle = lf.color;
      oval(ctx, lf.x + dx, lf.y + dy, lf.rx, lf.ry, -0.25);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // 6. Slow drifting blossom petals across the showcase courtyard & left garden
  for (let i = 0; i < DRIFT_PETALS.length; i++) {
    const p = DRIFT_PETALS[i];
    const u = fraction(t / p.period + p.phase);
    const fade = Math.sin(u * Math.PI);
    const px = p.x0 + p.dx * u + Math.sin(u * TAU * 2 + p.phase * 7) * p.amp * 0.35;
    const py = p.y0 + p.dy * u + Math.cos(u * TAU + p.phase * 5) * p.amp * 0.45;
    const rot = u * TAU * 1.5 + p.phase * 4;
    ctx.globalAlpha = 0.9 * fade;
    ctx.fillStyle = p.color;
    oval(ctx, px, py, p.size, p.size * 0.56, rot);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.restore();
  ctx.beginPath();
}
