// San Francisco Bay. World units, noon light from the upper left.
export const EDGE = '#439fc0';

const turn = 2 * Math.PI;
const { sin, cos, sqrt } = Math;

function seed(i) {
  const n = sin(i * 78.233 + 1.53) * 43758.5453;
  return n - Math.floor(n);
}

function start(c) {
  c.save();
  c.lineCap = c.lineJoin = 'round';
}

function paint(c, fill, ink, width = 2) {
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (ink) {
    c.strokeStyle = ink;
    c.lineWidth = width;
    c.stroke();
  }
}

function oval(c, x, y, rx, ry, fill, ink, w) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, turn);
  paint(c, fill, ink, w);
}

function box(c, x, y, width, height, r, fill, ink, w) {
  c.beginPath();
  c.roundRect(x, y, width, height, r);
  paint(c, fill, ink, w);
}

function path(c, x, y) {
  c.beginPath();
  c.moveTo(x, y);
}

function poly(c, points, fill, ink, w) {
  path(c, points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i+1]);
  if (fill) c.closePath();
  paint(c, fill, ink, w);
}

function line(c, x, y, X, Y, ink, w) {
  path(c, x, y);
  c.lineTo(X, Y);
  paint(c, null, ink, w);
}

function palette(g, colors) {
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}

function vertical(c, y1, y2, ...colors) {
  return palette(c.createLinearGradient(0, y1, 0, y2), colors);
}

function glow(c, x, y, a, b, color) {
  c.save();
  c.translate(x, y);
  c.scale(a, b);
  oval(c, 0, 0, 1, 1, palette(c.createRadialGradient(0, 0, 0, 0, 0, 1), [color, color.slice(0, 7)+'00']));
  c.restore();
}

function bay(c, view, r, width) {
  const sea = vertical(c, view.top, view.bottom, '#7bcfd8', '#399abb', '#368fb4', '#50b3cb');
  c.fillStyle = sea;
  c.fillRect(view.left, view.top, view.right-view.left, view.bottom-view.top);
  const shoal = c.createRadialGradient(0, 0, r, 0, 0, r + width * 1.35);
  shoal.addColorStop(0, '#419fba');
  shoal.addColorStop(.18, '#87e7df');
  shoal.addColorStop(.48, '#64d2da');
  shoal.addColorStop(.75, '#51bcd2');
  shoal.addColorStop(1, '#49aeca00');
  oval(c, 0, 0, r + width*1.4, r + width*1.4, shoal);
  for (let i = 0; i < 76; i++) {
    const x = seed(i)*1300-650, y = seed(i+100)*740-370;
    glow(c, x, y, 54 + seed(i+300)*138, 16+seed(i+201)*34, i%3 ? '#bcffff38' : '#1768932d');
  }

  // Long, wind-combed facets, with an occasional whitecap on a darker swell.
  for (let i = 0; i < 460; i++) {
    const x = (seed(i+40)-.5)*1320, y = (seed(i+822)-.5)*760;
    if (Math.abs(x+484)<26 && y<-319) continue;
    const d = Math.hypot(x, y);
    if (d < r-20) continue;
    const s = .3 + seed(i+519);
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    if (d < r+width) c.globalAlpha = .44;
    path(c, -35, 0);
    c.bezierCurveTo(-19, 0, -15, -6, 0, -4);
    c.bezierCurveTo(15, -2, 23, -1, 39, 0);
    c.quadraticCurveTo(0, 7, -35, 0);
    paint(c, i%3 ? '#affafb42' : '#16659635');
    if (i%4 === 1) {
      path(c, -23, -2);
      c.quadraticCurveTo(-12, -5, 0, -4);
      paint(c, null, '#eaffff96', 2);
      line(c, 5, -3, 10, -2.4, '#eaffff80', 1.8);
    }
    c.restore();
  }
}

function turf(c, r) {
  oval(c, 0, 5, r+9, r+9, '#155a7b42');
  c.setLineDash([42, 8, 7, 13, 24, 4, 56, 2]);
  oval(c, 0, 2, r+8, r+8, null, '#e0ffffcb', 2.5);
  c.setLineDash([]);
  oval(c, 0, 2, r+5, r+5, vertical(c, -r, r, '#ffe39a', '#edb467', '#c9874d'), '#986140', 1.7);
  for (let i = 0; i < 124; i++) {
    c.save();
    c.translate(0, 2);
    c.rotate(turn * (i+seed(i)) / 124);
    oval(c, r+2.7, 0, .8, 1+seed(i+24)*2.8, i%3?'#ffe8a8ad':'#ae623d7a');
    if (i%4===0) oval(c, r+11, 0, 1, 1.5, '#ffffffab');
    c.restore();
  }
  c.save();
  const lawn = palette(c.createRadialGradient(0, -r*.11, 0, 0, 0, r), ['#afe277', '#94d263', '#73be55']);
  oval(c, 0, 0, r, r, lawn);
  c.clip();
  const band = r / 4.8;
  c.save();
  c.rotate(Math.PI / 4);
  for (let j=0; j<2; j++) {
    for (let i=-6; i<6; i+=2) {
      c.fillStyle = '#e2f97925';
      c.fillRect((i-.5)*band, -r, band, 2*r);
    }
    c.rotate(Math.PI/2);
  }
  c.restore();
  for (let i = 0; i < 156; i++) {
    const a = i * 2.4, d = (r-10)*Math.pow(seed(56+i), .35);
    const x = d*cos(a), y = d*sin(a);
    const tint = i%2 ? '#458d404d' : '#f4ffb066';
    const h = 2 + seed(i)*2.5;
    line(c, x-1, y, x-3, y-h*.7, tint, 1.4);
    line(c, x+1, y, x+2, y-h, tint, 1.5);
    if (i%3) line(c, x+3, y, x+5, y-h*.55, tint, 1.3);
  }
  oval(c, 0, 0, r-4, r-4, null, '#e0fb9659', 3);
  oval(c, 0, 0, r, r, null, '#4d963d', 5);
  c.restore();
}

export function drawArenaShore(c, arena) {
  start(c);
  const r = arena.grassRadius + arena.waterWidth + 5;
  c.beginPath();
  c.rect(-360, -360, 720, 720);
  c.clip();
  oval(c, 0, 2, r, r, null, '#20648259', 4);
  oval(c, 0, 0, r, r, null, '#337990', 3);
  oval(c, 0, 0, r, r, null, '#f6e2ae', 1.6);
  for (let i=0; i<40; i++) {
    const a = (i+.5)*turn/40;
    const x = r*cos(a), y = r*sin(a);
    oval(c, x+1, y+3, 9, 4, '#14517564');
    oval(c, x, y+2, 11, 3, null, '#cafbff8a', 1.3);
    c.save();
    c.translate(x, y);
    c.rotate(a + Math.PI/2);
    box(c, -7.5, -4.6, 15, 9.2, 4.5, '#ef5843', '#9e4433', 1.5);
    box(c, -2.6, -4.6, 5.2, 9.2, .6, '#fff4d6');
    c.restore();
    oval(c, x-1.6, y-1.9, 2.4, 1, '#ffffffb5');
  }
  c.restore();
  c.beginPath();
}

function sparkle(c, x, y, s) {
  c.moveTo(x-s, y);
  c.quadraticCurveTo(x, y, x, y-s*1.2);
  c.quadraticCurveTo(x, y, x+s, y);
  c.quadraticCurveTo(x, y, x, y+s*1.2);
  c.quadraticCurveTo(x, y, x-s, y);
}

export function drawArenaWater(c, arena, time = 0) {
  start(c);
  const g = arena.grassRadius, w = arena.waterWidth;
  const t = time % (turn*40);
  for (let i=0; i<5; i++) {
    const r = g+w*(.16+i*.18);
    const u = i*3.21+t*(i%2 ? 1.4 : 1.05);
    const unit = turn*r / (381 * Math.round(turn*r/381));
    c.setLineDash([33, 41, 8, 84, 17, 9, 9, 65, 46, 69].map(n=>n*unit));
    c.lineDashOffset = 13*sin(u) + 67*i;
    c.globalAlpha = .36+.20*sin(u);
    oval(c, 0, 1, r, r, null, '#e6ffff', 2);
  }
  c.setLineDash([]);
  c.globalAlpha = 1;
  c.beginPath();
  for (let i=0; i<86; i++) {
    const a = i*2.4, p = sin(i*3.61+t*1.6);
    const d = g + w*(.25+.18*(i%4));
    const x = cos(a)*d + p*3, y = sin(a)*d + 1.8*sin(t+i);
    const h = 4+2.2*p+sin(i);
    c.moveTo(x-h, y);
    c.quadraticCurveTo(x, y-2, x+h, y);
  }
  paint(c, null, '#e1ffff70', 1.6);
  c.beginPath();
  for (let i=0; i<28; i++) {
    const d = g + w*(.24+.51*seed(i+16));
    sparkle(c, cos(i*2.4)*d, sin(i*2.4)*d, 4.6*Math.max(0, sin(t*2+i*3.7)));
  }
  paint(c, '#fffde8');
  c.restore();
  c.beginPath();
}

// Golden Gate. The towers face the viewer, and the spans turn away on either side.
const rust = '#903328', red = '#db4930', sun = '#ff9760', shade = '#ad3328';
const towerX = 494;

function footing(c) {
  glow(c, 5, 192, 132, 38, '#155673b0');
  oval(c, 4, 187, 94, 18, '#205a7952');
  oval(c, 0, 185, 87, 15, null, '#bcf5f5', 2.6);
  box(c, -77, 165, 154, 30, 14, '#52667a', '#354e63', 3);
  for (let x=-62; x<=62; x+=12) box(c, x, 180, 5, 13, 2, '#344f64');
  box(c, -77, 158, 154, 24, 12, '#c8d2cc', '#465e6e', 2.5);
  box(c, -69, 157, 138, 22, 9, '#e3cba7', '#887664', 2);
  box(c, -69, 151, 138, 19, 9, '#fff0cf', '#96836c', 2);
  line(c, -60, 166, 57, 166, '#ffffed', 2);
  for (const x of [-41, 41]) {
    box(c, x-22, 141, 44, 21, 4, '#cdbda1', '#917c6d', 2.5);
    box(c, x-22, 138, 44, 14, 4, '#f9e5be', '#917c6d', 2);
    box(c, x-18, 134, 36, 13, 3, shade, rust, 2);
  }
  for (let x=-47; x<=47; x+=47) {
    box(c, x-3, 170, 6, 8, 1, '#b59d7d');
    line(c, x-2, 172, x+2, 172, '#fff1ce', 1.2);
  }
  line(c, -55, 194, -24, 194, '#cef9f8', 2.5);
  line(c, 11, 196, 40, 196, '#cef9f8', 2.5);
}

function cable(c, d) {
  c.save();
  c.scale(d, 1);
  // One parabola gives both the cable and the height of each hanger.
  const rise = x => -148 + 1.94*x - .0064*x*x;
  for (let x=20; x<130; x+=15) {
    const y = rise(x);
    line(c, 41+x, y, 41+x, 28, '#a53728', 2.8);
    line(c, 41+x-.45, y, 41+x-.45, 26, '#ff8854', 1.2);
    box(c, 38+x, y-3, 6, 7, 1.5, rust);
  }
  for (const [dx, dy, col, w] of [[7, -4, '#b8432e', 4], [0, 0, rust, 10], [0, 0, red, 6], [0, -1.7, sun, 2]]) {
    path(c, 41+dx, -148+dy);
    c.quadraticCurveTo(41+dx+65, -148+dy+1.94*65, 41+dx+130, rise(130)+dy);
    paint(c, null, col, w);
  }
  c.restore();
}

function strut(c, y, h) {
  const half = 33;
  poly(c, [-half, y-9, -20, y, 20, y, half, y-9, half, y+h+9, 20, y+h, -20, y+h, -half, y+h+9],
    shade, rust, 2.8);
  box(c, -30, y, 60, h-3, 1, red);
  line(c, -30, y+1, 30, y+1, sun, 2.1);
  line(c, -24, y+h-4, 24, y+h-4, '#bd392a', 1.7);
  for (const x of [-22, 22]) oval(c, x, y+5, 1.45, 1.45, '#ff9261');
}

function leg(c, x) {
  c.save();
  c.translate(x, 0);
  const face = vertical(c, -135, 141, '#fa6841', '#d74129', '#c53c28');
  box(c, -11, -149, 22, 289, 2, face, rust, 3);
  for (const [y, w] of [[-94, 12.5], [-5, 14], [89, 15.5]]) {
    box(c, -w, y, w*2, 141-y, 2, face, rust, 2.8);
    box(c, -w+1.5, y+1.5, 3.4, 138-y, 1, sun);
    box(c, w-6, y+1.5, 4.6, 138-y, 1, shade);
  }
  box(c, -9.5, -145, 3.3, 279, 1, '#ffa068');
  box(c, 5, -145, 4.4, 283, 1, '#bb3728');
  box(c, -3.5, -136, 6, 272, 2.8, '#be3526');
  line(c, -4, -133, -4, 135, '#ff754b', 1.7);
  for (const y of [-83, -42, -1, 82, 119]) {
    oval(c, -1, y, 1.6, 1.6, '#963126');
    oval(c, -1.3, y-.6, 1.15, 1.15, '#ff8152');
  }
  box(c, -7, -157, 14, 11, 3, '#f05b3b', rust, 2.7);
  box(c, -12, -151, 24, 10, 2, red, rust, 2.8);
  line(c, -10, -149, 9, -149, sun, 2.4);
  line(c, -4, -155, 3, -155, '#ffb075', 1.8);
  box(c, -3, -161, 6, 4, 2, '#ffd574', rust, 1.6);
  line(c, -1.5, -160, 0, -160, '#fffddf', 1.2);
  c.restore();
}

function road(c) {
  box(c, -158, 26, 316, 20, 1, '#942f27', '#7d3129', 2.5);
  c.beginPath();
  for (let x=-158; x<158; x+=18) {
    c.moveTo(x, 44);
    c.lineTo(x+9, 33);
    c.lineTo(x+18, 44);
  }
  paint(c, null, '#f26540', 3.2);
  line(c, -158, 45, 158, 45, red, 2.8);
  box(c, -158, 22, 316, 10, 1, '#62606a', '#863128', 2);
  c.setLineDash([8, 9]);
  line(c, -158, 26, 158, 26, '#ffe3ad', 1.3);
  c.setLineDash([]);
  line(c, -158, 31, 158, 31, '#ff8e53', 3);
  line(c, -158, 20, 158, 20, shade, 2);
  for (let x=-156; x<158; x+=12) line(c, x, 20, x, 23, shade, 1.6);
}

function bridge(c, side) {
  c.save();
  c.translate(side*towerX, 0);
  // Reflected shade breaks up the bright water seen through the portals.
  glow(c, 12, 65, 194, 24, '#1e587346');
  glow(c, -31, 133, 32, 79, '#16658744');
  glow(c, 53, 133, 33, 79, '#16658744');
  footing(c);
  cable(c, -1);
  cable(c, 1);
  for (const y of [-136, -94, -52, -10]) strut(c, y, 13);
  strut(c, 72, 15);
  strut(c, 116, 19);
  for (const x of [-41, 41]) leg(c, x);
  road(c);
  for (const x of [-41, 41]) {
    box(c, x-13.5, 47, 27, 5, 1, shade);
    box(c, x-15, 47, 30, 3, 1, rust);
    box(c, x-15, 15, 30, 4, 1.5, red, rust, 1.8);
    line(c, x-13, 16, x+13, 16, sun, 1.5);
  }
  c.restore();
}

function rock(c, x, y, r) {
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  oval(c, 0, .16, 1.21, .44, '#2058778a', '#adf2ec', .11);
  path(c, -1, 0);
  c.quadraticCurveTo(-.8, -.96, -.29, -.92);
  c.quadraticCurveTo(.62, -1, .99, -.02);
  c.quadraticCurveTo(.7, .46, -.8, .27);
  c.closePath();
  paint(c, '#81818a', '#515c70', .17);
  poly(c, [-.85, -.14, -.52, -.73, -.2, -.83, .4, -.6, -.3, -.5], '#cdbead');
  c.restore();
}

function bridgeFoot(c, side) {
  const x = towerX*side;
  for (let i=0; i<13; i++) {
    const y = 196+i*3.1+1.4*sin(i*2.45);
    for (const j of [-1, 1]) {
      const w = 10+seed(i)*35;
      const u = x+j*(29+12*sin(i));
      line(c, u-w/2, y, u+w/2, y, i%3?'#ff9f7047':'#d3fcf863', 2.3);
    }
  }
  const bank = x + side*77;
  rock(c, bank+3, 182, 18);
  rock(c, bank-15, 191, 12);
  rock(c, bank+16, 189, 8);
  if (side<0) {
    rock(c, bank-27, 184, 7);
    rock(c, bank+7, 197, 5);
  } else {
    rock(c, x-78, 190, 9);
    rock(c, x-66, 193, 6);
  }
}

// The silver west spans and a few downtown silhouettes beyond them.
function skyline(c) {
  const ink = '#608ea2';
  oval(c, -476, -248, 147, 17, '#6da8b1', ink, 2);
  for (let i=0; i<13; i++) {
    const x = -609+i*20, h = 19+seed(i)*41;
    box(c, x, -249-h, 22, h, 2, '#bfdbd7', ink, 1.6);
    box(c, x+14, -248-h, 6, h-2, 1, '#94bdc6');
    for (let j=6; j<h-5; j+=6) line(c, x+4, j-249-h, x+10, j-249-h, '#85afba', 2);
  }
  glow(c, -484, -331, 41, 19, '#80cbd8ff');
  poly(c, [-504, -250, -484, -340, -465, -250], '#fff5dc', ink, 2);
  poly(c, [-484, -334, -466, -251, -485, -251], '#95b8bf');
  box(c, -498, -297, 5, 36, 1, '#e0ede4', ink, 1.3);
  box(c, -476, -297, 5, 36, 1, '#aacad0', ink, 1.3);
  box(c, -459, -326, 33, 92, 17, '#a4d4d8', ink, 2);
  box(c, -453, -320, 10, 80, 6, '#d4eeea');
  for (let y=-313; y<-250; y+=5) line(c, -456, y, -429, y, '#7dabbc', 1.1);
  for (let i=0; i<9; i++) {
    const x=-590+i*31;
    box(c, x, -269+8*cos(i), 23, 29, 2, '#d6d9c8', ink, 1.3);
  }
  for (let i=0; i<38; i++) {
    const x=-614+i*7.4;
    oval(c, x, -245, 8, 5+seed(i)*8, '#80b3a0', '#629e95', 1.4);
  }
  box(c, -625, -246, 298, 9, 4, '#badad0', ink, 1.6);
  line(c, -613, -244, -337, -244, '#fff7da', 1.8);
}

function bayBridge(c) {
  skyline(c);
  const ink = '#577e95', enamel = '#fff8df';
  const startX=-566, span=174;
  for (let j=-1; j<2; j++) {
    const x=startX+j*span;
    path(c, x, -297);
    if (j === 1) c.quadraticCurveTo(x+span/4, -238.5, x+span/2, -238.5);
    else c.quadraticCurveTo(x+span/2, -180, x+span, -297);
    paint(c, null, ink, 5.5);
    paint(c, null, enamel, 2.7);
    for (let i=1; i<(j===1 ? 8 : 14); i++) {
      const f=i/14, X=x+span*f;
      line(c, X, -297+234*f*(1-f), X, -224, '#f1f2e1', 1.8);
    }
  }
  for (const x of [startX, startX+span]) {
    oval(c, x, -197, 33, 6, '#427c9b80', '#bef4f3', 2);
    box(c, x-20, -208, 40, 11, 3, '#c1cdd0', ink);
    for (let y=-295; y<-223; y+=24) {
      line(c, x-10, y, x+10, y+24, ink, 5);
      line(c, x+10, y, x-10, y+24, ink, 5);
      line(c, x-10, y, x+10, y+24, '#c3d9df', 2.7);
      line(c, x+10, y, x-10, y+24, enamel, 2.7);
    }
    for (const dx of [-12, 12]) {
      box(c, x+dx-3.5, -302, 7, 96, 2, '#c6d5da', ink, 1.8);
      line(c, x+dx-1.3, -300, x+dx-1.3, -208, enamel, 2.2);
    }
    box(c, x-15, -299, 30, 5, 1, '#f4f3e3', ink, 1.4);
  }
  for (const y of [-225, -215]) box(c, -660, y, 392, 6, 1, '#dbdfd7', ink, 1.8);
  for (let x=-638; x<-269; x+=11) line(c, x, -219, x+5, -215, '#7398ae', 2);
  for (let i=0; i<6; i++) glow(c, -650+i*75, -241, 101, 53, '#dcfafa56');
  glow(c, -302, -243, 106, 104, '#caf3f6ee');
  cloud(c, -300, -248, 66, 37, '#e5fafaea');
  cloud(c, -318, -219, 54, 33, '#f3fffdf5');
  cloud(c, -304, -202, 72, 24, '#d6f1f6df');
}

// The Rock, seen across the bay. Sunlit cell house, lighthouse and water tank.
function alcatraz(c) {
  c.save();
  c.translate(388, -253);
  const ink = '#667d84';
  glow(c, 0, 0, 150, 42, '#3083a688');
  oval(c, 0, 1, 113, 11, '#609cac', '#bbf5ef', 2);
  for (let j=0; j<6; j++) {
    const x=seed(j)*102-51;
    line(c, x-20, 9+3*j, x+20, 9+3*j, '#edffff5e', 2);
  }
  poly(c, [-108, 2, -88, -10, -65, -14, -34, -31, 41, -32, 66, -18, 89, -11, 104, 1, 53, 6, -51, 7],
    '#b7b5a3', ink, 2);
  poly(c, [-90, -6, -30, -27, 38, -30, 70, -12, 95, -5, 64, -4, 16, -11, -42, -6], '#e9d2a3');
  for (const x of [-79, -73, -67, 37, 42, 49, 61, 67, 71]) {
    const h=10+seed(x)*15;
    oval(c, x, -12-h/2, 5, h/2, '#5c9281', '#517c78', 1.5);
  }
  for (const x of [43, 53]) line(c, x, -48, x, -22, '#65787a', 2.9);
  line(c, 43, -42, 53, -28, ink, 1.6);
  line(c, 53, -42, 43, -28, ink, 1.6);
  box(c, 39, -63, 18, 19, 4, '#b4b8aa', ink);
  line(c, 43, -58, 43, -49, '#f7eaca', 3);
  line(c, 38, -46, 58, -46, ink, 2);
  box(c, -43, -47, 79, 28, 2, '#ffeac2', ink);
  box(c, -46, -50, 85, 6, 2, '#b4b8a4', ink, 1.8);
  for (let i=-37; i<=33; i+=7) for (let y=-40; y<=-26; y+=7) box(c, i, y, 3.7, 4, 1, '#789197');
  box(c, -31, -26, 38, 13, 1, '#e6c592', ink, 1.6);
  box(c, -34, -28, 44, 4, 1, '#c57a55', '#935e4e', 1.2);
  for (let i=-25; i<5; i+=6) box(c, i, -22, 3, 6, .6, '#698688');
  poly(c, [-64, -11, -60, -67, -51, -67, -47, -11], '#fff6d9', ink, 2);
  box(c, -62, -78, 13, 11, 3, '#fff4a8', ink, 2);
  poly(c, [-64, -76, -56, -84, -47, -76], '#cc7457', ink, 1.8);
  line(c, -64, -67, -47, -67, ink, 4);
  for (let j=0; j<3; j++) box(c, -57, -57+13*j, 3, 6, 1, ink);
  for (let i=0; i<18; i++) {
    const x=-82+i*9.5;
    oval(c, x, -6-8*seed(i), 7, 4+seed(i+1)*4, '#82ac75', '#678967', 1.5);
  }
  line(c, -88, 3, 73, 3, '#eee4c4', 3.5);
  line(c, 27, -4, 90, -4, '#8e8175', 4);
  for (let x=32; x<92; x+=11) line(c, x, -4, x, 4, ink, 2.5);
  glow(c, 0, 0, 174, 68, '#d6f7f649');
  c.restore();
}

// A miniature waterfront grandstand with a cutaway view of the diamond.
const parkX = 393;
const parkY = 295;
const flags = [[-89, -34], [-35, -40], [27, -41], [84, -35]];

function floodlights(c, x, y) {
  line(c, x, y, x, y+46, '#486373', 4.5);
  line(c, x-1, y, x-1, y+46, '#f7edcc', 1.6);
  box(c, x-12, y-6, 24, 13, 2, '#62828b', '#485d6b', 1.7);
  for (let i=-8; i<=8; i+=5.4) for (const dy of [-2.6, 2.6]) oval(c, x+i, y+dy, 2, 2, '#fff9ce');
}

// Oversized ball and leather mitt above the bleachers.
function mitt(c) {
  const leather = '#865138';
  c.save();
  c.translate(2, -41);
  c.rotate(-.21);
  oval(c, -1, 0, 16, 14, '#c98454', leather, 2.5);
  for (let i=-2; i<=1; i++) {
    const dx = 7*i+1;
    const y = -17+1.7*i*i;
    line(c, dx*.76, -4, dx, y, leather, 8.6);
    line(c, dx*.76, -4, dx, y, '#dd925b', 5.7);
    line(c, dx-1, y+3, dx+1, y+3, '#ffcd81', 1.4);
  }
  line(c, 10, 6, 17, -6, leather, 10);
  line(c, 10, 6, 17, -6, '#e59a5c', 6);
  oval(c, -1, 0, 10, 9, '#a6603e');
  oval(c, 2, -2, 7.5, 7.5, '#fff5d7', '#9f6144', 1.5);
  for (const side of [-1, 1]) {
    path(c, 2+side*5, -7);
    c.quadraticCurveTo(2+side*1.5, -2, 2+side*5, 3);
    paint(c, null, '#e17559', 1.4);
  }
  box(c, -11, 9, 20, 6, 3, '#ce8048', leather, 2);
  c.restore();
}

function park(c) {
  c.save();
  c.translate(parkX, parkY);
  oval(c, 0, 26, 151, 22, '#21517773');
  oval(c, 0, 25, 145, 18, null, '#b3f1ea', 2);
  for (const [x, y] of [[-115, -50], [-64, -65], [55, -65], [116, -50]]) floodlights(c, x, y);
  for (const [x, y] of flags) line(c, x, y, x, y+21, '#654d43', 1.9);
  mitt(c);
  const green = '#356d60';
  oval(c, 0, 0, 138, 34, '#f2ce9a', '#755744', 2.5);
  for (let i=0; i<5; i++) {
    oval(c, 0, 2+i*3, 133-i*6, 32-i*3, i%2?'#a2c994':'#68a582', green, 1.8);
  }
  for (let i=-4; i<=4; i++) {
    const a=i*.32;
    line(c, 132*sin(a), 4-33*cos(a), 87*sin(a), 12-18*cos(a), '#e9d5ab', 4);
  }
  oval(c, 0, 13, 101, 22, '#80bd65', green, 2);
  oval(c, 0, 10, 44, 14, '#e4b477');
  poly(c, [-26, 9, 0, 0, 26, 9, 0, 18], '#91c36b', '#fff7d5', 1.5);
  oval(c, 0, 9, 4, 2, '#e4b477');
  line(c, 0, 18, -77, -7, '#fff1cf', 1.3);
  line(c, 0, 18, 77, -7, '#fff1cf', 1.3);
  for (const x of [-26, 0, 26]) {
    poly(c, [x-3, 9, x, 7, x+3, 9, x, 11], '#fff3d5');
  }
  poly(c, [-3, 0, 0, -2, 3, 0, 0, 2], '#fff3d5');
  const wall = '#874b38';
  path(c, -137, -3);
  c.quadraticCurveTo(0, 40, 137, -3);
  c.lineTo(137, 23);
  c.quadraticCurveTo(0, 64, -137, 23);
  c.closePath();
  paint(c, '#c9744e', wall, 2.6);
  for (let i=-6; i<6; i++) {
    const x=i*20+10, y=39-.0011*x*x;
    line(c, x-1, y-16, x-1, y+1, '#e28f5f', 2);
    line(c, x+1, y-16, x+1, y+1, '#aa583e', 1.5);
  }
  for (let i=-6; i<=6; i++) {
    const x=i*20, y=39-.0011*x*x;
    path(c, x-6.5, y);
    c.lineTo(x-6.5, y-8);
    c.bezierCurveTo(x-6.5, y-17, x+6.5, y-17, x+6.5, y-8);
    c.lineTo(x+6.5, y);
    c.closePath();
    paint(c, '#315d5a', '#743f34', 2);
    line(c, x, y-13, x, y-1, '#b98159', 1.4);
    line(c, x-5, y-8, x+5, y-8, '#b98159', 1.4);
    box(c, x-1.8, y-17, 3.6, 4, 1, '#f6d196');
  }
  for (const [y, col, w] of [[-3, wall, 6], [-4, '#ffda9a', 3], [22, '#86513c', 5], [21, '#e6ac77', 2]]) {
    path(c, -137, y);
    c.quadraticCurveTo(0, 42+y, 137, y);
    paint(c, null, col, w);
  }
  c.restore();
}

// Piled fog curving around the ends of the two spans.
function cloud(c, x, y, w, h, fill) {
  c.save();
  c.translate(x, y);
  c.scale(w, h);
  path(c, -1, 0);
  c.bezierCurveTo(-1, -.41, -.77, -.62, -.52, -.54);
  c.bezierCurveTo(-.36, -1.22, .22, -1.13, .34, -.6);
  c.bezierCurveTo(.55, -.72, .75, -.53, .76, -.31);
  c.bezierCurveTo(1, -.34, 1.15, .16, .79, .21);
  c.bezierCurveTo(.34, .26, -1, .46, -1, 0);
  paint(c, fill);
  c.restore();
}

function fogBank(c, side) {
  c.save();
  c.scale(side, 1);
  const dy = side*9;
  glow(c, 369, -6, 93, 162, '#e7ffffcb');
  glow(c, 371, 26, 90, 150, '#e6ffffee');
  cloud(c, 349, -76+dy, 54, 29, '#d9f2f79c');
  cloud(c, 352, -43+dy, 54, 49, '#effffbd9');
  cloud(c, 371, 0, 54, 58, '#f2f9f7e6');
  cloud(c, 366, 40, 49, 54, '#d4eaf5');
  cloud(c, 369, 72, 60, 62, '#e7f5fa');
  cloud(c, 347, 99+dy, 79, 39, '#ceebf4df');
  cloud(c, 337, 123+dy, 59, 37, '#d6f0f59d');
  glow(c, 376, 31, 61, 103, '#fbfffcdd');
  c.restore();
}

function outside(c, arena, view, extra) {
  const r = arena.grassRadius+arena.waterWidth+extra;
  c.beginPath();
  c.rect(view.left, view.top, view.right-view.left, view.bottom-view.top);
  c.moveTo(r, 0);
  c.arc(0, 0, r, 0, turn, true);
  c.clip('evenodd');
}

export function drawArenaBase(c, arena, view) {
  start(c);
  bay(c, view, arena.grassRadius, arena.waterWidth);
  turf(c, arena.grassRadius);
  outside(c, arena, view, 7);
  bayBridge(c);
  alcatraz(c);
  for (const side of [-1, 1]) {
    bridge(c, side);
    bridgeFoot(c, side);
    fogBank(c, side);
  }
  park(c);
  c.restore();
  c.beginPath();
}

function sail(c, x, y, size, t, col) {
  c.save();
  c.translate(x+4*sin(t*.55), y+2*sin(t*1.8));
  c.scale(size, size);
  oval(c, 0, 4, 30, 5, '#175a7d75', '#b2f4f2', 1.6);
  line(c, -31, 8, -15, 9, '#eefaf6', 1.6);
  line(c, -21, 12, 7, 12, '#baf6f3ab', 1.4);
  line(c, -12, 16, 12+4*sin(t*1.8), 16, col+'80', 2.4);
  line(c, -6, 20, 7, 20, '#baf6f3ab', 1.5);
  c.rotate(.055*sin(t*1.8+.5));
  const ink='#385d73';
  line(c, -2, -51, -2, 0, ink, 2.3);
  poly(c, [-2, -50, -15, -47, -2, -44], col, ink, 1.4);
  path(c, 2, -43);
  c.quadraticCurveTo(20, -28, 22, -8);
  c.quadraticCurveTo(10, -11, 2, -8);
  c.closePath();
  paint(c, '#fff7d9', ink, 2);
  poly(c, [3, -21, 17, -21, 19, -15, 3, -15], col);
  path(c, -5, -38);
  c.quadraticCurveTo(-21, -19, -21, -7);
  c.quadraticCurveTo(-14, -11, -5, -9);
  c.closePath();
  paint(c, '#fffdf0', ink, 2);
  path(c, -24, -4);
  c.quadraticCurveTo(0, -2, 26, -5);
  c.quadraticCurveTo(22, 6, 14, 6);
  c.lineTo(-14, 6);
  c.quadraticCurveTo(-21, 6, -24, -4);
  paint(c, col, ink, 2.3);
  line(c, -20, -1, 22, -2, '#fff5e5', 2.6);
  for (const x of [-12, -6, 0]) oval(c, x, 2, 1.3, 1.3, ink);
  c.restore();
}

// A gaff-rigged schooner in the lower cove.
function schooner(c, t) {
  c.save();
  c.translate(-505+6*sin(t*.47), 310+2*sin(t*1.6));
  oval(c, 0, 6, 62, 8, '#185a7477', '#c2fbf8', 2);
  for (let i=0; i<4; i++) {
    const x=sin(t+i*3.8)*13;
    line(c, x-29+i*6, 17+i*4, x+29-i*6, 17+i*4, i%2?'#fedfaf90':'#fffbf1a0', 2.5);
  }
  c.rotate(.04*sin(t*1.6));
  const ink = '#385467';
  for (const [x, y] of [[-14, -63], [17, -54]]) {
    line(c, x, y, x, 1, ink, 3);
    poly(c, [x, y, -15+x, y+4, x, y+7], '#ed7754', ink, 1.6);
    path(c, x-3, y+13);
    c.lineTo(x-24, y+19);
    c.quadraticCurveTo(x-31, -21, x-23, -9);
    c.lineTo(x-3, -12);
    c.closePath();
    paint(c, '#ffedc2', ink, 2.3);
    poly(c, [x-5, y+16, x-9, y+18, x-11, -13, x-5, -14], '#efd09e');
    poly(c, [x-25, -21, x-4, -25, x-4, -20, x-24, -16], '#f38056');
  }
  path(c, 21, -43);
  c.quadraticCurveTo(42, -26, 47, -11);
  c.lineTo(21, -9);
  c.closePath();
  paint(c, '#fff6d7', ink, 2.2);
  box(c, -27, -10, 43, 10, 3, '#f2b068', ink);
  path(c, -50, -5);
  c.quadraticCurveTo(14, -1, 54, -7);
  c.lineTo(40, 6);
  c.quadraticCurveTo(9, 10, -38, 7);
  c.closePath();
  paint(c, '#dd5b40', ink, 2.6);
  line(c, -44, -2, 47, -4, '#fff4d6', 3);
  for (let i=-3; i<=3; i++) oval(c, i*9, 2, 1.7, 1.7, ink);
  c.restore();
}

function marker(c, x, y, t) {
  c.save();
  c.translate(x+2*sin(t*1.5), y+2.3*sin(t*2));
  oval(c, 0, 2, 19+3*sin(t*2), 6, null, '#d2ffffa3', 1.4);
  line(c, -7, 11, 5+4*sin(t*2), 11, '#f78d667d', 2.1);
  oval(c, 0, 2, 14, 3, '#175a7d60', '#b2f4f2', 1.5);
  c.rotate(.085*sin(t*2));
  poly(c, [-7, 0, -3, -17, 3, -17, 7, 0], red, rust, 2);
  line(c, -3.5, -7, 3.5, -7, '#fffbe1', 4);
  oval(c, 0, 0, 9, 3, '#e9563a', rust, 1.7);
  oval(c, 0, -18, 3, 3, '#ffcf64', rust, 1.5);
  c.restore();
}


// Rim light and short wakes moving out from the concrete.
function wash(c, side, t) {
  c.save();
  c.translate(side*towerX, 186);
  c.beginPath();
  for (let j=0; j<4; j++) {
    const wave = sin(1.5*t+j*2);
    const x = (j%2 ? -1 : 1)*(84+5*cos(t+j));
    const y = 2+7*j+2*wave;
    c.moveTo(x+17, y);
    c.quadraticCurveTo(x, y+4+wave, x-13-5*wave, y+1);
    c.moveTo(x+20, y-1);
    c.lineTo(x+24+wave, y-1);
  }
  paint(c, null, '#dbffffb3', 1.9);
  c.beginPath();
  for (let i=0; i<9; i++) {
    const x=(i%2 ? -32 : 32)+11*cos(t+i);
    const y=14+i*3.3+1.2*sin(t*2+i);
    const w=10+6*sin(i+2*t);
    c.moveTo(x-w, y);
    c.lineTo(x+w, y);
  }
  paint(c, null, '#ffe6b378', 1.8);
  c.restore();
}

const autos = ['#fadd78', '#83ddd5', '#ff9065', '#f9efe0', '#8fd1f5', '#f9c46b'];
function traffic(c, side, t) {
  for (let row=0; row<2; row++) {
    const dir = row ? -1 : 1;
    for (let i=0; i<6; i++) {
      const x = 391+(i*52+dir*(row ? 24 : 28)*t+312*32+row*13+side*9+7*sin(i*4))%312;
      if (x<396 || x>651) continue;
      c.globalAlpha = Math.min(1, (x-396)/36);
      const y=23.7+5*row;
      const col=autos[(i+row*2)%6];
      box(c, x*side-5, y-2.4, 10, 4.8, 2, col, '#77483d', .8);
      box(c, x*side-2.8, y-1.9, 5.6, 2.6, 1.3, '#527887');
      oval(c, (x+4*dir)*side, y+.6, 1.5, 1.2, '#ffffd4');
    }
  }
  c.globalAlpha=1;
}

function fog(c, side, t) {
  c.save();
  c.scale(side, 1);
  const y = side * 10;
  cloud(c, 392+10*sin(.58*t), -51+y+3*cos(t), 30, 30+4*cos(t), '#fffef4b3');
  cloud(c, 399+8*cos(.55*t), -15+y, 32, 27+4*cos(t), '#fcfff6ae');
  cloud(c, 392+6*sin(t*.66), 34, 29, 45+5*sin(.77*t), '#fffcf9cb');
  cloud(c, 407+11*cos(.71*t), 56+3*sin(t), 40, 33, '#fcfff8cf');
  cloud(c, 404+10*sin(.61*t), 89+y+3*sin(t), 40, 30, '#ebfaf8af');
  oval(c, 418+15*sin(.57*t), 103+y, 41, 3, '#ecfcfa8c');
  oval(c, 410+14*sin(.68*t), -39+y, 42, 2, '#ecfcfa8c');
  c.restore();
}

export function drawArenaLife(c, arena, time, view) {
  start(c);
  const t = time % (turn*100);
  // The moving fog stops short of the floats by construction. Only a larger
  // play area needs a full-view clip.
  const radius = arena.grassRadius+arena.waterWidth;
  if (radius > 350) outside(c, arena, view, 1);
  for (const side of [-1, 1]) {
    traffic(c, side, time % 312);
    fog(c, side, t+side);
    wash(c, side, t+side);
  }
  sail(c, 327, -194, .79, t, '#f49747');
  sail(c, 561, -223, 1.12, t+4, '#ee6552');
  sail(c, -335, 264, .97, t+3, '#ffc34f');
  sail(c, -379, 179, .69, t+1, '#ff934d');
  schooner(c, t+5);
  sail(c, 598, 300, .8, t+1, '#fca24e');
  marker(c, 591, 118, t);
  marker(c, -597, 119, t+1);
  marker(c, -268, 292, t+3);
  marker(c, 253, -298, t+5);
  for (let i=0; i<flags.length; i++) {
    const x = parkX+flags[i][0], y = parkY+flags[i][1];
    const dy = 2.2*sin(t*3+i);
    path(c, x, y);
    c.quadraticCurveTo(x+6, y+dy, x+15, y+3-dy);
    c.lineTo(x, y+7);
    c.closePath();
    paint(c, i%2?'#ffbf43':'#f2653c', '#924735', 1.3);
  }
  c.beginPath();
  for (const side of [-1, 1]) {
    for (let j=0; j<6; j++) {
      const x=side*(558+seed(j)*68), y=63+seed(j+18)*101;
      sparkle(c, x, y, (5+j%3)*Math.max(0, sin(j*4+side+t*1.9)));
    }
  }
  for (let i=0; i<108; i++) {
    const x=seed(i)*1260-630, y=seed(i+61)*700-350;
    if (x < -440 && y > 234) continue;
    if (Math.hypot(x, y)<radius+15 || (Math.abs(x)>423 && y<195 && y>-163) || (x>250 && y>225 && x<540) || (y<-205 && x<500)) continue;
    sparkle(c, x, y, 6*Math.max(0, sin(i*2.31+t*1.9)));
  }
  paint(c, '#fffad1');
  c.restore();
  c.beginPath();
}
