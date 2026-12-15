// Barbarian Capybara: fur pelt mantle, horned leather cap, war paint, bone necklace, mace.
// Body parts are drawn in body space, head parts in head space, the mace in weapon space
// (grip at the origin, +x toward the head). `g` is the brush from capybara.js.
import { STYLE } from './style.js';

const C = STYLE.palette.barbarian;
const TAU = Math.PI * 2;
const ramp = (a, b, v) => Math.min(1, Math.max(0, (v - a) / (b - a)));

// The hem of the mantle, back to front: shaggy locks of uneven length, each
// [x and y of the notch where it starts, x and y of its end]. No two neighbours alike; every
// lock leans back a little and ends round.
const LOCKS = [
  [-28.4, -43, -25.8, -33],
  [-20.4, -41, -17.6, -35.6],
  [-12.4, -44, -9.4, -29.8],
  [-3, -39.6, -0.4, -32.8],
  [6, -43.2, 8.6, -35.2],
  [14.6, -40.6, 17.8, -31],
];
const HEM_END = [22.8, -42.5];

// Rolled onto the side the mantle is seen edge-on, so every height is pressed toward the back
// line (`Y`).
function mantleShape(rig) {
  const flat = 1 - 0.64 * rig.lying;
  return { nape: rig.neck.nape, Y: (y) => -58 + (y + 58) * flat, sway: rig.cloth.lift * 0.5 * flat, drift: -rig.cloth.drift * 0.35 };
}

// Its upper edge: from the collar along the shoulders and down behind them.
function traceMantleTop(ctx, k) {
  const { nape, Y } = k;
  ctx.moveTo(nape.x + 5, nape.y + 7);
  ctx.bezierCurveTo(nape.x - 3, nape.y + 1, 2, Y(-62), -9, Y(-61.5));
  ctx.bezierCurveTo(-19, Y(-61.5), -26, Y(-58.5), -27.8, Y(-50));
}

function traceMantle(ctx, k) {
  const { nape, Y, sway, drift } = k;
  ctx.beginPath();
  traceMantleTop(ctx, k);
  ctx.lineTo(LOCKS[0][0], Y(LOCKS[0][1]));
  LOCKS.forEach(([, , ex, ey], i) => {
    const [bx, by] = LOCKS[i + 1] || HEM_END;
    const tx = ex + drift * (i % 2 ? 1 : 0.6);
    const ty = Y(ey) - sway * (i % 2 ? 0.5 : 1);
    ctx.arcTo(tx, ty, bx, Y(by), 1.9); // the rounded end of the lock
    if (i < LOCKS.length - 1) ctx.arcTo(bx, Y(by), LOCKS[i + 1][2], Y(LOCKS[i + 1][3]), 0.9); // the notch before the next
  });
  ctx.lineTo(HEM_END[0], Y(HEM_END[1]));
  ctx.bezierCurveTo(25, Y(-46.5), nape.x + 10, nape.y + 15, nape.x + 5, nape.y + 7);
  ctx.closePath();
}

// A plain shaggy fur cloak over the shoulders: no head, paws or tail.
function mantle(g, rig) {
  const { ctx } = g;
  ctx.save();
  ctx.translate(4, 0);
  ctx.scale(0.78, 1);
  const k = mantleShape(rig);
  const { Y } = k;
  traceMantle(ctx, k);
  ctx.fillStyle = g.grad(0, Y(-62), 0, Y(-32), [[0, C.peltLight], [0.5, C.pelt], [1, C.peltShadow]]);
  ctx.fill();
  ctx.save();
  ctx.clip();
  // Seen from slightly above: beyond the spine the far side of the pelt falls away in shade, and
  // the fur on the spine catches the light.
  const top = 1 - ramp(0.1, 0.4, rig.lying);
  if (top > 0) {
    ctx.beginPath();
    traceMantleTop(ctx, k);
    ctx.strokeStyle = g.ink(C.peltShadow, 0.6 * top);
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(7, Y(-55.2));
    ctx.bezierCurveTo(-4, Y(-56.6), -15, Y(-56.4), -24.5, Y(-52.2));
    ctx.strokeStyle = g.ink(C.peltLight, 0.85 * top);
    ctx.lineWidth = 2.8;
    ctx.stroke();
  }
  // coarse fur strokes
  ctx.beginPath();
  for (const [x, y] of [[-19, -51.5], [-11, -47], [-3, -52.5], [5, -46], [12, -51], [-23, -45.5], [15, -43]]) {
    ctx.moveTo(x, Y(y));
    ctx.quadraticCurveTo(x - 1.5, Y(y + 3), x - 3.5, Y(y + 5.5));
  }
  ctx.strokeStyle = g.ink(C.peltShadow, 0.75);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
  traceMantle(ctx, k);
  g.stroke(C.peltLine);
  // two low wisps along the collar
  ctx.beginPath();
  g.lock(-16, Y(-61), -5.8, -1.9);
  g.lock(0, Y(-61.6), -5, -1.5);
  g.shape(C.pelt, C.peltLine, 2);
  ctx.restore();
  // A leather tie through a turquoise clasp at the shoulder.
  ctx.beginPath();
  ctx.moveTo(-5, Y(-57));
  ctx.quadraticCurveTo(-5, Y(-41), 12, Y(-41));
  g.stroke(C.leatherLine, 4);
  g.stroke(C.leatherLight, 2);
  g.oval(3, Y(-43), 4.3, 4.3);
  g.shape(C.boneShade, C.leatherLine, 1.7);
  g.oval(3, Y(-43), 2.6, 2.6);
  g.fill(C.paint);
  g.oval(2.3, Y(-44), 1, 0.8);
  g.fill(C.paintLight);
}

function bone(g, x, y, rot) {
  const { ctx } = g;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, 1.5);
  ctx.lineTo(0, 7);
  g.stroke(C.boneLine, 4.6);
  for (const [bx, by] of [[-1.5, 0.8], [1.5, 0.8], [-1.5, 7.6], [1.5, 7.6]]) {
    g.oval(bx, by, 1.7, 1.7);
    g.shape(C.bone, C.boneLine, 1.2);
  }
  ctx.beginPath();
  ctx.moveTo(0, 1);
  ctx.lineTo(0, 7.4);
  ctx.strokeStyle = g.ink(C.bone);
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.restore();
}

// A cord round the neck with bone beads and one bone pendant. Drawn last, so it lies over the arm.
function necklace(g, rig) {
  const { ctx } = g;
  const a = rig.headPoint(-14, 10.5);
  const b = rig.headPoint(7, 12.5);
  const swing = rig.cloth.swing;
  const low = { x: (a.x + b.x) / 2 - 2 - swing * 14, y: Math.max(a.y, b.y) + 9.5 };
  const at = (t) => ({
    x: (1 - t) * (1 - t) * a.x + 2 * t * (1 - t) * low.x + t * t * b.x,
    y: (1 - t) * (1 - t) * a.y + 2 * t * (1 - t) * low.y + t * t * b.y,
  });
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.quadraticCurveTo(low.x, low.y, b.x, b.y);
  g.stroke(C.cord, 1.8);
  for (const t of [0.2, 0.36, 0.68, 0.84]) {
    const p = at(t);
    g.oval(p.x, p.y + 1.2, 2, 2.6, (t - 0.5) * -0.8);
    g.shape(C.bone, C.boneLine, 1.2);
  }
  const mid = at(0.52);
  bone(g, mid.x, mid.y, -swing * 2);
}

function warPaint(g, rig) {
  const { ctx } = g;
  // one scrappy front tooth (hidden while the mouth is open in a yelp or the tongue hangs out)
  if (rig.eye === 'open' || rig.eye === 'closed') {
    ctx.beginPath();
    ctx.moveTo(17.2, 3.6);
    ctx.lineTo(17.4, 6.2);
    ctx.quadraticCurveTo(18.5, 7, 19.4, 6);
    ctx.lineTo(19.5, 3);
    g.shape(C.bone, C.boneLine, 1);
  }
  ctx.beginPath();
  ctx.moveTo(-9, -1.6);
  ctx.lineTo(-11.2, 6.4);
  ctx.moveTo(-4.5, 0.1);
  ctx.lineTo(-6.6, 7.2);
  ctx.moveTo(7, -15.6);
  ctx.lineTo(8.2, -8.2);
  ctx.strokeStyle = g.ink(C.paint);
  ctx.lineWidth = 2.6;
  ctx.stroke();
}

// A curved horn in a leather ring. The near one stands on the hide band at the temple, in front
// of the cap; the far one sits higher on the crown, darker and leaning the other way.
function horn(g, x, y, flip, size = 1, lean = 0) {
  const { ctx } = g;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(lean);
  ctx.scale(flip ? -size : size, size);
  ctx.beginPath();
  ctx.moveTo(-4.4, 0.8);
  ctx.quadraticCurveTo(-7.6, -11, 6.8, -17.5);
  ctx.quadraticCurveTo(1.4, -9.6, 4.2, 1);
  ctx.closePath();
  g.shape(flip ? C.boneShade : C.bone, C.hornLine, 2);
  // the shaded underside of the curve
  ctx.beginPath();
  ctx.moveTo(2.2, -2.6);
  ctx.quadraticCurveTo(0.6, -9, 3.6, -14);
  g.stroke(flip ? C.hornLine : C.boneShade, 1.5, flip ? 0.5 : 0.9);
  ctx.beginPath();
  ctx.moveTo(-5.2, -0.8);
  ctx.quadraticCurveTo(0, 1, 5.2, -0.8);
  g.stroke(C.leatherLine, 6);
  g.stroke(C.ironDark, 3.2);
  g.stroke(C.ironLight, 1.2);
  ctx.restore();
}

// The cap is knocked askew when the barbarian is down.
function askew(g, rig, draw) {
  const { ctx } = g;
  ctx.save();
  ctx.translate(-6, -12);
  ctx.rotate(rig.gearTilt);
  ctx.translate(6, 12);
  draw();
  ctx.restore();
}

// The cap's upper outline, back to front.
function traceCrown(ctx) {
  ctx.moveTo(-21.5, -5.4);
  ctx.bezierCurveTo(-23.5, -17, -17, -29, -6, -29);
  ctx.bezierCurveTo(4, -29, 9.5, -21, 10, -15.2);
}

function traceCap(ctx) {
  ctx.beginPath();
  traceCrown(ctx);
  ctx.bezierCurveTo(2.5, -14.2, -8.5, -12, -14.5, -8.4);
  ctx.bezierCurveTo(-17.5, -6.8, -19.8, -5.9, -21.5, -5.4);
  ctx.closePath();
}

function cap(g) {
  const { ctx } = g;
  traceCap(ctx);
  ctx.fillStyle = g.grad(0, -26, -8, -6, [[0, C.leatherLight], [1, C.leather]]);
  ctx.fill();
  ctx.save();
  ctx.clip();
  // seen from slightly above: the far side of the crown, in shade beyond the seam
  ctx.beginPath();
  traceCrown(ctx);
  ctx.strokeStyle = g.ink(C.leatherLine, 0.5);
  ctx.lineWidth = 5.6;
  ctx.stroke();
  g.oval(-15, -16, 3.9, 3.8); // the ear pokes out through a slit
  g.fill(C.leatherLine, 0.9);
  ctx.restore();
  traceCap(ctx);
  g.stroke(C.leatherLine);
  // Stitched leather under a riveted iron brim.
  ctx.beginPath();
  ctx.moveTo(-11, -25);
  ctx.quadraticCurveTo(-7, -26, -5, -17);
  g.stroke(C.leatherLine, 1.5);
  ctx.beginPath();
  ctx.moveTo(-10, -22.5);
  ctx.lineTo(-7, -24);
  ctx.moveTo(-8.5, -19.2);
  ctx.lineTo(-5.5, -20.7);
  g.stroke(C.boneShade, 1.3);
  ctx.beginPath();
  ctx.moveTo(9, -16.9);
  ctx.bezierCurveTo(-4, -16.3, -13, -12, -21, -7);
  g.stroke(C.ironLine, 7.4);
  ctx.strokeStyle = g.grad(-19, -9, 9, -17, [[0, C.iron], [0.68, C.ironLight], [1, C.iron]]);
  ctx.lineWidth = 4.6;
  ctx.stroke();
  for (const [x,y] of [[-19,-8.3],[-9,-13.4],[-1,-15.7],[7,-16.7]]) {
    g.oval(x, y, 1.25, 1.25);
    g.shape(C.boneShade, C.ironLine, 0.95);
  }
}

// Work in the mace's own coordinates so the heat follows even a foreshortened swing.
function heat(g, x) {
  const { ctx, charge, time } = g;
  const hot = Math.max(0, 2 * charge - 1);
  const pulse = hot * (0.5 + 0.5 * Math.sin(time * 11));
  const radius = 16 + hot + 1.7 * pulse;
  const glow = ctx.createRadialGradient(x - 2, -2, 2, x, 0, radius);
  glow.addColorStop(0, g.ink(C.flame, charge));
  glow.addColorStop(0.55, g.ink(C.ember, 0.76 * charge));
  glow.addColorStop(0.74, g.ink(C.ember, 0.85 * charge));
  glow.addColorStop(1, g.ink(C.ember, 0));
  g.oval(x, 0, radius, radius);
  ctx.fillStyle = glow;
  ctx.fill();
  g.oval(x, 0, 10.6, 10.6);
  g.stroke(C.coal, 2.6, Math.min(1, 2 * charge));
  g.oval(x, 0, 8.7, 8.7);
  g.stroke(C.ember, 3.3, Math.min(1, 2 * charge));
  g.stroke(C.flame, 2.2 + pulse, hot);
  g.fill(C.flame, (0.4 + 0.38 * pulse) * hot);
  ctx.beginPath();
  ctx.arc(x, 0, 7.5, -2.7, -1);
  g.stroke(C.spark, 1.6, charge);
  g.oval(x, 0, 3.4 + pulse, 3.4 + pulse);
  g.fill(C.ember, Math.min(1, 2 * charge));
  if (!hot) return;
  g.fill(C.spark, hot);
  g.sparkle(x, 0, 5.8 + pulse);
  g.fill(C.spark, hot);
  for (let i = 0; i < 3; i++) {
    const phase = (time * 1.8 + i / 3) % 1;
    const a = i * TAU / 3 + time * 1.4;
    const r = 13 + 3 * phase;
    const light = Math.sin(phase * Math.PI) * hot;
    g.sparkle(x + Math.cos(a) * r, Math.sin(a) * r, 3.5 * light);
    g.stroke(C.ember, 1.6, light);
    g.fill(C.spark, light);
  }
}

function mace(g, reach) {
  const { ctx } = g;
  const hx = reach - 14;
  // handle with a leather wrap
  ctx.beginPath();
  ctx.moveTo(-7, 0);
  ctx.lineTo(hx - 6, 0);
  g.stroke(C.woodLine, 6.6);
  ctx.strokeStyle = g.ink(C.wood);
  ctx.lineWidth = 4.2;
  ctx.stroke();
  ctx.beginPath();
  for (const x of [7.5, 10.5, 13.5]) {
    ctx.moveTo(x, -2);
    ctx.lineTo(x + 1.2, 2);
  }
  g.stroke(C.leatherLine, 1.3);
  // studs round the iron head
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) * (TAU / 8);
    ctx.moveTo(hx + Math.cos(a - 0.3) * 8.5, Math.sin(a - 0.3) * 8.5);
    ctx.lineTo(hx + Math.cos(a) * 14.4, Math.sin(a) * 14.4);
    ctx.lineTo(hx + Math.cos(a + 0.3) * 8.5, Math.sin(a + 0.3) * 8.5);
  }
  g.shape(C.ironDark, C.ironLine, 2.6);
  g.oval(hx, 0, 10.6, 10.6);
  ctx.fillStyle = g.grad(hx - 5, -8, hx + 5, 8, [[0, C.ironLight], [0.5, C.iron], [1, C.ironDark]]);
  ctx.fill();
  g.stroke(C.ironLine, 2.5);
  // one boss and a soft highlight (three rivets made a face)
  ctx.beginPath();
  ctx.arc(hx, 0, 6.6, -2.5, -1.3);
  ctx.strokeStyle = g.ink(C.ironLight);
  ctx.lineWidth = 1.4;
  ctx.stroke();
  g.oval(hx, 0, 3, 3);
  g.shape(C.ironLight, C.ironLine, 1.2);
  // collar where the head meets the handle
  ctx.beginPath();
  ctx.moveTo(hx - 11.5, -2.8);
  ctx.lineTo(hx - 11.5, 2.8);
  g.stroke(C.ironLine, 4.4);
  ctx.strokeStyle = g.ink(C.iron);
  ctx.lineWidth = 2.2;
  ctx.stroke();
  if (g.charge) heat(g, hx);
}

export const BARBARIAN = {
  // wide stance: lower, legs spread, head thrust forward
  build: { headX: 25.9, headY: -48.8, headRot: 0.06, headDrop: 23, pitch: 0.05, rise: 3, stance: 6.5, scruff: 1.25, glare: 0.25 },
  weaponLength: 51,
  weaponGirth: 9,
  weaponHead: { back: 14, r: 16 }, // the widest part near the tip: the studded ball
  smear: C.bone,
  dropped: { x: 27, y: 18, angle: 0.09 },
  behindBody() {},
  overBody(g, rig) {
    const { ctx } = g;
    ctx.beginPath();
    ctx.moveTo(-28, -44);
    ctx.quadraticCurveTo(-32, -39, -33, -32);
    ctx.moveTo(-22, -41);
    ctx.quadraticCurveTo(-25, -35, -25, -28);
    g.stroke(C.paintLine, 5.6, 1 - rig.lying);
    g.stroke(C.paint, 4, 1 - rig.lying);
    mantle(g, rig);
  },
  behindHead() {},
  face: warPaint,
  headgear(g, rig) {
    askew(g, rig, () => {
      cap(g);
      horn(g, -15, -24, true, 0.84, -0.45);
    });
  },
  overHead(g, rig) {
    askew(g, rig, () => horn(g, 3.4, -22, false, 0.89, 0.45));
  },
  front: necklace,
  weapon: mace,
};
