// Knight Capybara: polished steel helmet with a plume, short cape, tabard with a crest, sword.
// Body parts are drawn in body space, head parts in head space, the sword in weapon space
// (grip at the origin, +x toward the tip). `g` is the brush from capybara.js.
import { STYLE } from './style.js';

const C = STYLE.palette.knight;

// A short cape, pinned at the throat. The free corner lags behind the shoulders.
function cape(g, rig) {
  const { ctx } = g;
  const n = rig.neck.nape;
  const flat = 1 - 0.69 * rig.lying;
  const Y = y => -58 + (y + 58) * flat;
  const x = -20 - rig.cloth.drift * 0.78;
  const y = Y(-38 - rig.cloth.lift);
  const hem = () => {
    ctx.bezierCurveTo(x + 8, y - flat * 4, -3, Y(-42), 6, Y(-46));
    ctx.quadraticCurveTo(n.x + 3, n.y + 14, n.x + 4, n.y + 5);
  };
  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(n.x + 4, n.y + 5);
    ctx.bezierCurveTo(4, Y(-63), x + 5, Y(-64), x + 3, Y(-57));
    ctx.bezierCurveTo(x + 1, Y(-51), x, y - flat * 7, x - 1, y - flat * 3);
    ctx.quadraticCurveTo(x - 2, y + flat, x + 1, y);
    hem();
    ctx.closePath();
  };
  trace();
  ctx.fillStyle = g.grad(0, Y(-63), 0, Y(-38), [[0, C.redDark], [0.35, C.redLight], [0.55, C.red], [1, C.redDark]]);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.beginPath();
  ctx.moveTo(7, Y(-56.2));
  ctx.quadraticCurveTo(-6, Y(-59), x + 5, Y(-54));
  ctx.strokeStyle = g.ink(C.redLight);
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(2, Y(-54));
  ctx.quadraticCurveTo(-7, Y(-52), x + 6, y - 5 * flat);
  ctx.moveTo(7, Y(-53));
  ctx.lineTo(-1, Y(-47.5));
  g.stroke(C.redDark, 1.8, 0.62);
  ctx.beginPath();
  ctx.moveTo(x - 3, y + 2 * flat);
  ctx.lineTo(x + 1, y);
  hem();
  ctx.lineWidth = 7;
  ctx.strokeStyle = g.ink(C.gold);
  ctx.stroke();
  ctx.restore();
  trace();
  g.stroke(C.redLine);
  g.oval(5.2, Y(-47.2), 3.1, 3.1);
  g.shape(C.gold, C.goldLine, 1.3);
  g.oval(4.5, Y(-47.9), 1, 1);
  g.fill(C.goldLight);
}

function traceTabard(ctx, rig) {
  const { throat } = rig.neck;
  ctx.beginPath();
  ctx.moveTo(-2, -46.5);
  ctx.quadraticCurveTo(8, -50, throat.x - 1, throat.y + 1);
  ctx.bezierCurveTo(throat.x + 4, throat.y + 7, 34.5, -38, 33, -29);
  ctx.quadraticCurveTo(32, -22.5, 28, -18.5);
  ctx.quadraticCurveTo(15, -14.5, 0, -18);
  ctx.quadraticCurveTo(-3.5, -31, -2, -46.5);
  ctx.closePath();
}

function tabard(g, rig) {
  const { ctx } = g;
  traceTabard(ctx, rig);
  g.fill(C.cream);
  ctx.save();
  ctx.clip();
  g.oval(4, -19, 22, 8);
  g.fill(C.creamShade, 0.7);
  ctx.beginPath();
  ctx.moveTo(20, -44);
  ctx.quadraticCurveTo(23, -31, 21, -16);
  ctx.strokeStyle = g.ink(C.creamShade, 0.9);
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // gold band above the hem
  ctx.beginPath();
  ctx.moveTo(30, -21.5);
  ctx.quadraticCurveTo(15, -17.5, -3, -21.5);
  ctx.strokeStyle = g.ink(C.gold);
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.restore();
  traceTabard(ctx, rig);
  g.stroke(C.creamLine);
  crest(g, 7, -34.5);
}

// The crest: a red shield with a gold border and a gold star.
function crest(g, x, y) {
  const { ctx } = g;
  ctx.beginPath();
  ctx.moveTo(x - 5.4, y - 6.4);
  ctx.lineTo(x + 5.4, y - 6.4);
  ctx.quadraticCurveTo(x + 6.2, y + 2.6, x, y + 7.4);
  ctx.quadraticCurveTo(x - 6.2, y + 2.6, x - 5.4, y - 6.4);
  ctx.closePath();
  g.shape(C.red, C.goldLine, 3.4);
  g.stroke(C.gold, 1.7);
  g.sparkle(x, y - 0.4, 3.6);
  g.fill(C.goldLight);
}

function plume(g, rig) {
  const { ctx } = g;
  const dx = -rig.cloth.drift * 0.9;
  const dy = -rig.cloth.lift * 0.8;
  ctx.beginPath();
  ctx.moveTo(-3.5, -27.5);
  ctx.bezierCurveTo(-2, -35.5, -9, -41, -18 + dx * 0.5, -40 + dy * 0.5);
  ctx.bezierCurveTo(-26 + dx * 0.8, -39 + dy, -32 + dx, -32.5 + dy, -32.5 + dx, -25.5 + dy);
  ctx.bezierCurveTo(-29 + dx * 0.8, -29.5 + dy * 0.8, -24 + dx * 0.5, -32 + dy * 0.5, -18, -31);
  ctx.bezierCurveTo(-14, -30, -11, -29, -9, -27.5);
  ctx.closePath();
  ctx.fillStyle = g.grad(0, -40.5, 0, -26.5, [[0, C.redLight], [0.5, C.red], [0.8, C.redDark]]);
  ctx.fill();
  g.stroke(C.redLine);
  ctx.beginPath();
  ctx.moveTo(-7, -31.5);
  ctx.quadraticCurveTo(-11, -36.5, -20 + dx * 0.5, -36 + dy * 0.5);
  ctx.moveTo(-15, -34);
  ctx.quadraticCurveTo(-22 + dx * 0.6, -35.5 + dy * 0.6, -28 + dx * 0.9, -31.5 + dy);
  ctx.strokeStyle = g.ink(C.redDark, 0.7);
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

// The helmet is knocked askew when the knight is down.
function askew(g, rig, draw) {
  const { ctx } = g;
  ctx.save();
  ctx.translate(-6, -12);
  ctx.rotate(rig.gearTilt);
  ctx.translate(6, 12);
  draw();
  ctx.restore();
}

// The foot of the plume and its gold socket. They stand on the ridge of the dome, in front of
// its far side: the helmet is seen from slightly above.
function plumeFoot(g) {
  const { ctx } = g;
  ctx.beginPath();
  ctx.moveTo(-2.9, -30.8);
  ctx.quadraticCurveTo(-3.3, -28, -3.9, -25.6);
  ctx.lineTo(-8.5, -25.6);
  ctx.quadraticCurveTo(-9.3, -27.4, -10.8, -28.6);
  g.fill(C.redDark);
  ctx.beginPath();
  ctx.moveTo(-2.9, -30.8);
  ctx.quadraticCurveTo(-3.3, -28, -3.9, -25.6);
  ctx.moveTo(-10.8, -28.6);
  ctx.quadraticCurveTo(-9.3, -27.4, -8.5, -25.6);
  g.stroke(C.redLine);
  g.oval(-6.2, -25.7, 3.8, 2.3);
  g.shape(C.gold, C.goldLine, 1.6);
}

// The dome's upper outline, back to front.
function traceDome(ctx) {
  ctx.moveTo(-22, -5);
  ctx.bezierCurveTo(-24.5, -18.5, -17, -29, -5.5, -29);
  ctx.bezierCurveTo(4.5, -29, 10.5, -23, 10.5, -15.2);
}

function traceHelmet(ctx) {
  ctx.beginPath();
  traceDome(ctx);
  ctx.bezierCurveTo(2.5, -14.2, -8.5, -12, -14.5, -8.4);
  ctx.bezierCurveTo(-17.5, -6.8, -20, -5.6, -22, -5);
  ctx.closePath();
}

function helmet(g) {
  const { ctx } = g;
  traceHelmet(ctx);
  ctx.fillStyle = g.grad(1, -29, -13, -5, [[0, C.steelLight], [0.5, C.steel], [1, C.steelShadow]]);
  ctx.fill();
  ctx.save();
  ctx.clip();
  // the far side of the dome, in shade beyond the ridge
  ctx.beginPath();
  traceDome(ctx);
  ctx.strokeStyle = g.ink(C.steelShadow, 0.7);
  ctx.lineWidth = 6.4;
  ctx.stroke();
  // a gentle sheen and the shaded back of the dome
  g.oval(-0.5, -21, 4.6, 2.1, -0.35);
  g.fill('#FFFFFF', 0.85);
  g.oval(-22, -13, 6, 12, 0.2);
  g.fill(C.steelShadow, 0.55);
  // the ear pokes out through a round opening
  g.oval(-15, -16, 3.9, 3.8);
  g.fill(C.steelLine, 0.9);
  ctx.restore();
  traceHelmet(ctx);
  g.stroke(C.steelLine);
  // the ridge along the top of the dome
  ctx.beginPath();
  ctx.moveTo(-20.6, -9.6);
  ctx.bezierCurveTo(-21.6, -19, -15, -25.9, -5.6, -25.9);
  ctx.bezierCurveTo(2.6, -25.9, 7.8, -22, 8.9, -18.2);
  g.stroke(C.steelLine, 1.2, 0.75);
  // gold brow band
  ctx.beginPath();
  ctx.moveTo(9.6, -16.6);
  ctx.bezierCurveTo(2.5, -15.6, -8.5, -13.4, -14.5, -9.8);
  ctx.bezierCurveTo(-17.5, -8.2, -19.6, -7.2, -21, -6.7);
  g.stroke(C.goldLine, 4.6);
  ctx.strokeStyle = g.ink(C.gold);
  ctx.lineWidth = 2.4;
  ctx.stroke();
}

// Small domed pauldron with a rolled brass edge.
function shoulder(g, { ax, ay }) {
  const { ctx } = g;
  ctx.save();
  ctx.translate(ax + 1, ay);
  ctx.rotate(-0.25);
  ctx.beginPath();
  ctx.moveTo(-6.8, 2);
  ctx.bezierCurveTo(-7.2, -10.5, 6.4, -10, 7, 1);
  ctx.quadraticCurveTo(7.4, 4.2, 4, 5);
  ctx.quadraticCurveTo(-6.5, 7.4, -6.8, 2);
  ctx.fillStyle = g.grad(0, -7, 1, 5, [[0, C.steelLight], [0.52, C.steel], [1, C.steelShadow]]);
  ctx.fill();
  g.stroke(C.steelLine, 2);
  ctx.beginPath();
  ctx.moveTo(-5.8, 2);
  ctx.quadraticCurveTo(0, 4, 6, 1.7);
  g.stroke(C.goldLine, 2.6);
  g.stroke(C.gold, 1.5);
  g.oval(-2, -3.5, 2.2, 1, -0.45);
  g.fill('#FFFFFF', 0.9);
  ctx.restore();
}

function sword(g, reach) {
  const { ctx } = g;
  const tip = reach;
  // grip and pommel
  ctx.beginPath();
  ctx.moveTo(-5.5, 0);
  ctx.lineTo(4, 0);
  ctx.lineCap = 'butt';
  g.stroke(C.gripLine, 6);
  ctx.strokeStyle = g.ink(C.grip);
  ctx.lineWidth = 3.6;
  ctx.stroke();
  ctx.lineCap = 'round';
  g.oval(-8, 0, 3.2, 3.2);
  g.shape(C.gold, C.goldLine, 1.6);
  // blade
  ctx.beginPath();
  ctx.moveTo(6, -4.6);
  ctx.lineTo(tip - 11, -4);
  ctx.quadraticCurveTo(tip - 3, -2.8, tip, 0);
  ctx.quadraticCurveTo(tip - 3, 2.8, tip - 11, 4);
  ctx.lineTo(6, 4.6);
  ctx.closePath();
  ctx.fillStyle = g.grad(0, -4.6, 0, 4.6, [[0, C.steelLight], [0.55, C.steel], [1, C.steelShadow]]);
  ctx.fill();
  g.stroke(C.bladeLine, 2.6);
  ctx.beginPath();
  ctx.moveTo(9, 0.2);
  ctx.lineTo(tip - 12, 0.2);
  g.stroke(C.steelShadow, 1.1, 0.8);
  ctx.beginPath();
  ctx.moveTo(10, -1.7);
  ctx.lineTo(tip - 14, -1.5);
  ctx.strokeStyle = g.ink('#FFFFFF', 0.8);
  ctx.lineWidth = 1.1;
  ctx.stroke();
  // crossguard
  ctx.beginPath();
  ctx.moveTo(5.2, -7.2);
  ctx.lineTo(5.2, 7.2);
  g.stroke(C.goldLine, 5.6);
  ctx.strokeStyle = g.ink(C.gold);
  ctx.lineWidth = 3;
  ctx.stroke();
}

export const KNIGHT = {
  // upright: head carried high, chest up, legs close together
  build: { headX: 27.6, headY: -54.5, headRot: -0.05, headDrop: 28, pitch: -0.1, rise: -1, stance: 0, scruff: 1 },
  weaponLength: 50,
  weaponGirth: 4,
  weaponHead: { back: 0, r: 2.5 }, // the widest part near the tip: the point itself
  smear: C.steelLight,
  dropped: { x: 26, y: 18, angle: 0.09 },
  behindBody() {},
  overBody(g, rig) {
    g.ctx.save();
    g.ctx.translate(0, -50 * 0.79 * rig.lying);
    g.ctx.scale(1, 1 - 0.79 * rig.lying);
    if (rig.tuck) g.ctx.scale(1 - 0.28 * rig.tuck, 1);
    tabard(g, rig);
    g.ctx.restore();
    cape(g, rig);
  },
  behindHead(g, rig) {
    askew(g, rig, () => plume(g, rig));
  },
  face() {},
  headgear(g, rig) {
    askew(g, rig, () => helmet(g));
  },
  overHead(g, rig) {
    askew(g, rig, () => plumeFoot(g));
  },
  front() {},
  shoulder,
  weapon: sword,
};
