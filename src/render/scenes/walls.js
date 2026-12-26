// Xi'an at blue hour. All dimensions are in world units.
export const EDGE = '#14264b';
const TAU = Math.PI * 2;
const { sin, cos, PI } = Math;
const ink = '#101d3a', wood = '#552338', gold = '#ffbd51', cream = '#fff4b2';

function noise(i, salt = 1) {
  const v = sin(153.24 * i + 87.431 * salt) * 7524.36;
  return v - Math.floor(v);
}

function start(c) {
  c.save();
  c.lineJoin = c.lineCap = 'round';
}

function finish(c) {
  c.restore();
  c.beginPath();
}

function paint(c, fill, edge, width = 2) {
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (edge) {
    c.lineWidth = width;
    c.strokeStyle = edge;
    c.stroke();
  }
}

function oval(c, x, y, rx, ry, fill, edge, line, turn = 0) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, TAU);
  paint(c, fill, edge, line);
}

function disc(c, r, fill, edge, line) {
  oval(c, 0, 0, r, r, fill, edge, line);
}

function box(c, x, y, w, h, r, fill, edge, line) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  paint(c, fill, edge, line);
}

// Subsequent pairs are line ends, groups of four and six include curve controls.
function trace(c, points, fill, edge, width) {
  c.beginPath();
  c.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    if (p.length === 2) c.lineTo(...p);
    else if (p.length === 4) c.quadraticCurveTo(...p);
    else c.bezierCurveTo(...p);
  }
  if (fill) c.closePath();
  paint(c, fill, edge, width);
}

function line(c, color, width, ...points) {
  trace(c, points, null, color, width);
}

function stops(g, colors) {
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}

function vertical(c, y, h, ...colors) {
  return stops(c.createLinearGradient(0, y, 0, y + h), colors);
}

function light(c, x, y, rx, ry, color) {
  c.save();
  c.translate(x, y);
  c.scale(1, ry / rx);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + '00');
  c.fillStyle = g;
  c.fillRect(-rx, -rx, 2 * rx, 2 * rx);
  c.restore();
}

function spoke(c, r1, r2, a, color, width) {
  line(c, color, width, [r1 * cos(a), r1 * sin(a)], [r2 * cos(a), r2 * sin(a)]);
}

// Low-relief lotus and cloud inlays cut into the paving.
function carving(c, r) {
  c.save();
  c.scale(r/200,r/200);
  for (let i=0; i<8; i++) {
    c.rotate(TAU/8);
    const petal = [[0,5],[-13,16,-8,27,0,36],[8,27,13,16,0,5]];
    trace(c,petal,'#fff6dc21','#59668829',1.6);
    line(c,'#ffffff45',1.6,[-2,11],[-8,19,-3,29]);
    line(c,'#827c8929',1.8,[0,14],[0,26]);
    c.rotate(PI/8);
    trace(c,[[0,19],[-5,31,0,38],[5,31,0,19]],'#6e77911f');
    c.rotate(-PI/8);
  }
  disc(c,7,'#ddd9cd','#b8b7ba',1.5);
  disc(c,3,'#f0e5d3');
  for (let j=0;j<16;j++) {
    c.rotate(TAU/16);
    const cloud = [[-26,-182],[-12,-182,-16,-190,-9,-188],
      [-7,-196,7,-196,9,-188],[16,-190,12,-182,26,-182],
      [7,-182,8,-179,0,-179],[-8,-179,-7,-182,-26,-182]];
    trace(c,cloud,'#f1e2be30','#36497025',1.3);
    line(c,'#43578030',1.7,[0,-185],[4,-185,2,-190,-1,-189],[-7,-188,-5,-181,3,-182]);
  }
  c.restore();
}

function terrace(c, r) {
  oval(c, 0, 5, r + 9, r + 9, '#081d41a6');
  oval(c, 0, 2.5, r + 6, r + 6, vertical(c, -r, 2*r, '#526989', '#41537b', '#394b70'), ink, 2.5);
  for (let i = 0; i < 48; i++) spoke(c, r, r+5+2.5*sin(i*TAU/48), i*TAU/48, '#202c4c', 1.8);
  disc(c, r+2, '#62779c', '#293759', 2);
  disc(c, r, stops(c.createRadialGradient(0, -12, 0, 0, 0, r),
    ['#dad8d1', '#c7cfd7', '#b2c2d4', '#9aaccc']));
  const seams = '#41587c40';
  const rings = [0.22, 0.39, 0.56, 0.73, 0.87, 0.979, 1];
  const counts = [8, 12, 16, 24, 16, 48];
  const offsets = [0, 0.5, 0, 0.5, 0.5, 0];
  for (let k = 0; k < counts.length; k++) {
    const inner = rings[k] * r, outer = rings[k+1] * r;
    const step = TAU / counts[k];
    for (let j = 0; j < counts[k]; j++) {
      const a = (j + offsets[k]) * step;
      c.beginPath();
      c.arc(0, 0, inner, a, a+step);
      c.arc(0, 0, outer, a+step, a, true);
      paint(c, ['#ffecbe10','#ffffff09','#28396209','#54669c0c'][(j*7+k*3)%4]);
      spoke(c, inner, outer, a+0.006, '#ffffff35', 1.1);
      spoke(c, inner, outer, a, seams, 1.4);
    }
    disc(c, inner-1.3, null, '#ffffff42', 1.5);
    disc(c, inner, null, seams, 1.6);
  }
  for (let k = 0; k < 65; k++) {
    const a = noise(k, 13)*TAU, d = r * (0.2 + 0.75*noise(k, 2));
    oval(c, d*cos(a), d*sin(a), 1+noise(k,5)*3, 1.1, '#50648515', null, 0, a);
  }
  carving(c,r);
  disc(c, r-1.6, null, '#e6eff6', 3.2);
  disc(c, r+0.8, null, '#384f76', 1.8);
}

// Each light has a narrow reflection broken across the wavelets below it.
const lamps = Array.from({length: 20}, (_, i) => {
  const a = (i + 0.5 + 0.12*sin(i*2)) * TAU / 20;
  return {a, x: cos(a), y: sin(a), length:0.55+0.54*noise(i,61)};
});

function moat(c, r, w) {
  const out = r+w;
  disc(c, out, stops(c.createRadialGradient(0, 0, r, 0, 0, out),
    ['#0a1e47', '#175688', '#124680', '#10376f', '#0c2354', '#081a44']));
  c.save();
  c.clip();
  for (let i = 0; i < 92; i++) {
    const a = noise(i,4)*TAU, d = r + w*noise(i);
    oval(c, d*cos(a), d*sin(a), 12 + noise(i,2)*25, noise(i,3)*5,
      i%2 ? '#5edcf20d' : '#0d285016', null, 0, a+PI/2);
  }
  for (const {a,length} of lamps) {
    c.save();
    c.rotate(a);
    c.translate(out,0);
    c.scale(length,1);
    c.translate(-out,0);
    light(c, out-3, 0, w*0.52, 22, '#ffa24083');
    light(c, out-2, 0, w*0.36, 11, '#ffb238ad');
    for (let j = 0; j < 17; j++) {
      const t = j/17, d = out-2-t*w*0.55;
      c.globalAlpha = (1-t)**1.6 * (0.4 + 0.5*noise(j,a));
      oval(c, d, (noise(j+1,a)-0.5)*(10+t*26), 1.1+noise(j,4), 2+noise(j,a+5)*13,
        j%3 ? '#ffc560' : '#ffeb9d');
    }
    c.restore();
  }
  for (let j = 0; j < 180; j++) {
    const a = noise(j, 7)*TAU, d = r + 12 + (w-15)*noise(j, 6);
    oval(c, d*cos(a), d*sin(a), 2+noise(j,8)*14, 0.6+noise(j,5)*0.9,
      j%3 ? '#93edff30' : '#0e255141', null, 0, a+1.5);
  }
  c.setLineDash([30, 8, 5, 8, 16, 21, 62, 10]);
  oval(c, 0, 3, r+9, r+9, null, '#8ddcffad', 1.8);
  disc(c, out-2, null, '#83bded96', 1.6);
  c.restore();
}

function bank(c, out) {
  disc(c, out+36, '#273a5d', ink, 3);
  disc(c, out+32, '#526385', '#91a1ae', 2);
  disc(c, out+27, '#334369', '#182c50', 2);
  disc(c, out+18, '#233658', '#14274a', 1.5);
  for (let i=0; i<96; i++) {
    const a = TAU*i/96;
    spoke(c, out+18, out+26, a, '#1c2e4f', 1.6);
    spoke(c, out+7, out+17, a+PI/96, '#182a4a', 1.6);
    spoke(c, out+28, out+35, a+0.03, '#1c3151', 1.4);
  }
  disc(c, out+8, '#b28160', ink, 2);
  disc(c, out+5, '#583e46', '#ffcf74', 1.7);
  for (const {a} of lamps) {
    c.save();
    c.rotate(a);
    light(c, out+10, 0, 33, 37, '#ff9f36c4');
    light(c, out+19, 0, 22, 14, '#ffdc7b7a');
    c.restore();
  }
}

function pathLamp(c, x, y, s) {
  c.save();
  c.translate(x,y);
  c.scale(s,s);
  oval(c, 0, 1, 10, 3, '#09162b80');
  box(c, -6, -7, 12, 8, 2, '#735055', '#312338', 1.8);
  box(c, -6, -18, 12, 12, 2, '#ffcc62', '#7b3e27', 1.8);
  box(c, -3.5, -16, 7, 9, 1, '#ffffca');
  trace(c, [[-9,-17], [0,-25], [9,-17]], '#38405b', ink, 2);
  line(c, '#fdb448', 1.5, [-8,-17], [8,-17]);
  light(c, 0, -12, 22, 22, '#ffb33399');
  c.restore();
}

export function drawArenaShore(c, arena) {
  const out = arena.grassRadius+arena.waterWidth;
  start(c);
  c.beginPath();
  c.rect(-360, -360, 720, 720);
  c.clip();
  for (const {x,y} of lamps) {
    const d = out+9+Math.max(0,y)*8;
    pathLamp(c,x*d,y*d,0.74);
  }
  finish(c);
}

// The roofs are seen just over the eaves. Curved ribs fan out from the
// ridge, with the front hip projecting over the corner of the wall.
function roof(c, x, y, sx, sy, hip, ridge) {
  c.save();
  c.translate(x,y);
  c.scale(sx,sy);
  const underside = [[-117,-24],[-81,-5,hip,1],[89,-6,117,-24]];
  trace(c, [...underside,[83,0,hip,10],[-81,4,-117,-24]], '#942f27', wood, 3);
  line(c, '#fd8a32', 3, [-100,-12],[-74,0,hip,6],[85,-2,100,-12]);
  const skirt = [[-119,-26],[-90,-8,-54,-8,hip,-4],[75,-8,100,-10,119,-26]];
  const shape = [...skirt,[86,-21,58,-36,43,-54],[-42,-54],[-64,-34,-83,-23,-119,-26]];
  trace(c, shape, vertical(c,-55,51,'#101e40','#314e72','#203354'), ink, 4);
  c.save();
  c.clip();
  for (let i=-18; i<=18; i++) {
    const top=i*2.45, end=i*7;
    const p=[[top,-54], [top*1.2,-37,end*0.87,-21,end,-2-18*(i/18)**4]];
    line(c, '#12203a', 3, ...p);
    line(c, '#577594', 1, ...p);
  }
  c.restore();
  for (const side of [-1,1]) {
    const path = [[side*43,-54],[side*65,-30,side*99,-20,side*117,-26]];
    line(c, ink,7,...path);
    line(c, '#b06438',4.3,...path);
    line(c, '#ffcf61',2,...path);
    for (let i=1; i<=3; i++) {
      const t = i/4;
      oval(c, side*(53+61*t), -48+37*t-13*t*t, 2, 2.6, gold, wood, 1.3);
    }
  }
  if (hip) {
    const ridgeLine = [[34,-52],[30,-30,hip+10,-18,hip,-4]];
    line(c, ink, 8,...ridgeLine);
    line(c, '#ca6433',5,...ridgeLine);
    line(c, gold,2,...ridgeLine);
  }
  line(c, '#703627',9,...skirt);
  line(c, '#fa8620',5,...skirt);
  line(c, cream,2.4,...skirt);
  for (const side of [-1,1]) {
    c.save();
    c.scale(side,1);
    line(c, wood,6,[99,-16],[116,-23,120,-33]);
    line(c, '#ffbb43',3,[100,-16],[116,-23,120,-33]);
    oval(c, 120,-33,2,2,cream);
    if (ridge) {
      trace(c, [[29,-51],[42,-59,42,-69],[54,-65,52,-57,48,-50],[62,-40],[46,-42,38,-51]],
        '#304766',ink,3);
      line(c,'#ffc049',2,[32,-53],[44,-57,43,-68],[52,-63,48,-53],[57,-43]);
    }
    c.restore();
  }
  if (ridge) {
    const top = [[-39,-57],[-29,-52,29,-52,39,-57]];
    line(c,ink,9,...top);
    line(c,'#a65631',5,...top);
    line(c,gold,2.4,...top);
    oval(c,0,-58,5,5,gold,wood,2);
    oval(c,-1,-60,2,2,cream);
  }
  light(c,hip,-1,107,14,'#ff922b66');
  c.restore();
}

function lantern(c, x, y, s, cord = 21) {
  c.save();
  c.translate(x,y);
  c.scale(s,s);
  line(c,wood,2,[0,-cord],[0,-9]);
  line(c,'#bd3137',4,[0,11],[0,21]);
  line(c,'#ff8934',1.4,[-1,12],[-1,21]);
  oval(c,0,0,12,10.5,'#de2834','#642037',2.4);
  oval(c,0,0,8.2,10,'#ff4531','#b41e30',1.3);
  oval(c,0,0,4.2,10,'#ff812b');
  for (const yy of [-11,9]) box(c,-5,yy,10,3,1.4,gold,'#832931',1.2);
  light(c,0,1,25,22,'#ff521d75');
  oval(c,-3,-4,2,2,'#ffcf78');
  c.restore();
}

function hallFace(c, x, y, width, slope, bays, h, shade) {
  c.save();
  c.translate(x,y);
  c.transform(1,slope,0,1,0,0);
  const span = width/bays;
  box(c,0,0,width,h,1,'#762839',wood,3);
  for (let i=0;i<bays;i++) {
    const u = span*i;
    box(c,u+3,7,span-6,h-13,1,vertical(c,7,h-13,'#eb5721','#ffab21','#ffef8c'),wood,2);
    for (let j=1; j<4; j++) {
      const xx=u+3+(span-6)*j/4;
      line(c,'#a73621',j===2?2:1.1,[xx,9],[xx,h-6]);
    }
    for (const yy of [15,h-12]) line(c,'#b34420',1.5,[u+2,yy],[u+span-2,yy]);
  }
  for (let i=0; i<=bays; i++) {
    const u = span*i;
    box(c,u-4,1,8,h,2,'#bd3032',wood,2);
    line(c,'#fc6331',2,[u-1,6],[u-1,h-5]);
    box(c,u-6,h-6,12,5,1,gold,wood,1.6);
    box(c,u-7,5,14,5,1,'#298d87',ink,1.8);
    box(c,u-10,0,20,6,2,'#d88431',wood,2);
  }
  box(c,-7,h-1,width+14,6,1,'#ad3930',wood,2);
  line(c,gold,2,[-6,h],[width+5,h]);
  if (shade) box(c,0,0,width,h,1,'#61183540');
  c.restore();
}

function watchtower(c) {
  c.save();
  c.translate(9,0);
  light(c,491,-51,150,156,'#477de497');
  light(c,492,1,131,95,'#ff83275e');
  hallFace(c,415,-13,93,0.096,3,48,false);
  hallFace(c,508,-4,62,-0.15,2,48,true);
  roof(c,491,-8,0.91,0.88,17,false);
  hallFace(c,431,-78,77,0.1,3,41,false);
  hallFace(c,508,-70.3,44,-0.18,2,41,true);
  roof(c,491,-75,0.80,1.03,20,true);
  for (const x of [398,584]) lantern(c,x,0,0.89,23);
  for (const x of [414,568]) lantern(c,x,-65,0.73,33);
  c.restore();
}

function bricks(c, x, y, w, h, rowHeight, brickWidth) {
  c.save();
  c.beginPath();
  c.rect(x,y,w,h);
  c.clip();
  for (let j=0; j<h/rowHeight; j++) {
    const yy = y+j*rowHeight;
    for (let i=-1; i<w/brickWidth; i++) {
      const xx = x+(i+0.5*(j%2))*brickWidth;
      const n = noise(i,j);
      box(c,xx+0.7,yy+0.6,brickWidth-1.4,rowHeight-1.2,1.7,
        n<0.2 ? '#19244925' : n>0.9 ? '#ebd6bb26' : '#abb4d01a');
      if (n>0.72) line(c,'#ffe3c033',1.1,[xx+3,yy+1],[xx+brickWidth-4,yy+1]);
    }
  }
  c.restore();
}

// A wall panel in its own local coordinates, sloping outwards at the foot.
function rampart(c,x,y,w,h,slope,batter,lit) {
  c.save();
  c.translate(x,y);
  c.transform(1,slope,0,1,0,0);
  const silhouette = [[0,0],[w,0],[w+Math.max(0,batter),h],[Math.min(0,batter),h]];
  trace(c,silhouette,vertical(c,0,h,'#202846','#445172','#665466','#b27844'),ink,3);
  c.save();
  c.clip();
  bricks(c,-20,0,w+40,h,10,28);
  line(c,'#202849b5',4,[0,11],[w,11]);
  line(c,'#9091aa70',1.5,[0,14],[w,14]);
  for (let u=24; u<w; u+=47) {
    box(c,u-4,31,8,5,1.5,'#20263e','#56546b',1);
    line(c,'#dba57178',1.2,[u-3,36],[u+3,36]);
  }
  const count = Math.round(w/48);
  for (let i=0; i<count; i++) {
    const u = w*(i+0.5)/count;
    light(c,u,h,52,h*0.93,lit ? '#ffbf53cf' : '#f99c4299');
    light(c,u,h-6,25,54,'#fff59ce5');
    box(c,u-5,h-9,10,5,2,cream,'#99542e',1.4);
  }
  line(c,'#492e38',9,[-20,h],[w+20,h]);
  line(c,'#ffba54',2,[-20,h-5],[w+20,h-5]);
  c.restore();
  box(c,-2,-8,w+4,13,2,'#485574',ink,2);
  line(c,'#ffae51',1.6,[0,6],[w,6]);
  line(c,gold,2,[0,-6],[w,-6]);
  const n = Math.round(w/25), step=w/n;
  for (let k=0;k<n;k++) {
    const u=step*k+step*0.14;
    box(c,u,-21,step*0.72,16,2,'#4b5472',ink,2.2);
    box(c,u-1,-23,step*0.72+2,5,1.5,'#b8804a','#36273c',1.5);
    line(c,cream,1.5,[u,-22],[u+step*0.72,-22]);
    box(c,u+step*0.36-2,-16,4,8,1,ink);
  }
  line(c,'#964329',6,[0,1],[w,1]);
  line(c,'#ffbd48',3,[0,1],[w,1]);
  for (let i=0;i<n*2;i++) oval(c,step*(i+0.5)/2,1,2,2,cream);
  light(c,w/2,0,w*0.65,20,'#ff9f3459');
  c.restore();
}

function gate(c) {
  c.save();
  c.translate(-496,0);
  hallFace(c,-62,-54,124,0,5,42,false);
  roof(c,0,-49,0.86,0.73,0,true);
  rampart(c,-164,8,328,104,0,0,true);
  const arch = [[-44,109],[-44,69],[-44,10,44,10,44,69],[44,109]];
  trace(c,arch,'#432336','#272439',7);
  line(c,'#fdd678',3,...arch);
  trace(c,[[-35,110],[-35,71],[-35,23,35,23,35,71],[35,110]],
    vertical(c,48,62,'#7d2830','#bb3828','#632335'),ink,2);
  line(c,wood,3,[0,38],[0,108]);
  for (const sign of [-1,1]) {
    for(let j=0;j<3;j++) for(let i=0;i<4;i++) {
      oval(c,sign*(7+10*j),62+i*13,1.9,1.9,gold,'#833423',1);
    }
    oval(c,sign*9,82,4,5,wood,gold,1.8);
  }
  for (const u of [-143,143]) {
    box(c,u-2,-35,4,35,1,'#c24832',wood,1.7);
    oval(c,u,-36,4,4,gold,wood,1.7);
  }
  line(c,wood,2.5,[-143,-31],[-71,27,0,9],[71,27,143,-31]);
  for (const side of [-1,1]) {
    for (const [u,v] of [[29,34],[69,30],[108,13],[140,-8]]) {
      const t = u/143;
      const cordY = 9+36*t-76*t*t;
      lantern(c,u*side,v,0.94,(v-cordY)/0.94);
    }
  }
  for(let i=0; i<4; i++) {
    const w=44+i*4;
    box(c,-w,109+i*6,w*2,7,1,'#47435a',ink,1.7);
    line(c,'#e9a451',1.6,[-w+1,110+i*6],[w-1,110+i*6]);
  }
  c.restore();
}

const trees = [
  [396,182,0.86], [463,198,-0.73], [591,188,-1.05],
  [-596,127,0.92], [-404,133,-0.89],
  [-330,-229,0.92], [344,-229,-1.1], [411,340,1.03], [-329,326,-0.81]
];

const limbs = [
  [[-2,0],[4,-29,-6,-47],[0,-68,-7,-90]],
  [[-1,-24],[-20,-34,-24,-62],[-33,-74]],
  [[-3,-42],[14,-53,17,-70],[30,-87]],
  [[-23,-56],[-12,-68,-17,-83]],
  [[-2,-66],[-11,-75,-9,-91],[-19,-99]],
  [[-1,-73],[8,-85,6,-101]],
  [[10,-55],[26,-57,36,-69]],
  [[-15,-39],[-33,-46,-38,-61]],
  [[-3,-51],[-17,-59,-14,-69]],
  [[17,-69],[12,-79,17,-91]],
  [[-23,-59],[-30,-59,-42,-69]],
  [[-26,-65],[-24,-78]],
  [[-8,-81],[-22,-90,-24,-95]],
  [[-29,-49],[-39,-47]],
  [[25,-61],[36,-59]],
  [[-3,-36],[5,-44,6,-50]],
  [[23,-78],[33,-77]]
];
const bulbs = [[-2,-23],[-4,-43],[1,-70],[-7,-86],[7,-96],[-19,-99],[-15,-77],[-24,-60],
  [-34,-74],[-36,-54],[-9,-34],[8,-55],[14,-81],[16,-67],[29,-86],[35,-68],[24,-61],[-23,-45],[-13,-59],[-8,-49]];

function tree(c,x,y,s) {
  c.save();
  c.translate(x,y);
  c.scale(s,Math.abs(s));
  oval(c,0,1,20,5,'#0d142e7d');
  trace(c,[[-10,0],[-2,-8,-4,-36],[2,-38],[1,-7,9,0]],'#432e40',ink,2);
  limbs.forEach((p,i) => {
    const w = i===0 ? 6 : i<3 ? 4.6 : i<9 ? 3 : 2.1;
    line(c,ink,w,...p);
    line(c,'#754145',w*0.5,...p);
  });
  for (const [u,v] of bulbs) {
    light(c,u,v,9,9,'#ff8b22bc');
    oval(c,u,v,1.7,1.7,cream);
  }
  c.restore();
}

function walk(c,x,y,slope,w) {
  c.save();
  c.translate(x,y);
  c.transform(1,slope,0,1,0,0);
  box(c,0,-3,w,43,1,'#41405a',ink,3);
  bricks(c,0,0,w,34,12,27);
  for (const offset of [0,36]) {
    line(c,'#1d203c',7,[0,offset],[w,offset]);
    line(c,'#dd8543',2,[0,offset],[w,offset]);
  }
  for (let i=22; i<w; i+=62) light(c,i,22,42,28,'#ffaf4099');
  c.restore();
}

// Small evergreen crowns along the promenade, in shade behind the lights.
function shrub(c,x,y,r,seed) {
  c.save();
  c.translate(x,y);
  c.scale(r,r);
  oval(c,0,0,1.45,0.39,'#0c19399e');
  const lobes = [[-0.78,-0.42,0.58],[-0.38,-0.78,0.68],[0.41,-0.69,0.63],[0.85,-0.4,0.54],[0,-0.35,0.7]];
  c.beginPath();
  for (const [u,v,w] of lobes) {
    c.moveTo(u+w,v);
    c.arc(u,v,w,0,TAU);
  }
  paint(c,null,ink,0.23);
  paint(c,seed%2 ? '#18506a' : '#19435d');
  c.clip();
  oval(c,0.1,0.62,1.7,1.2,'#122d50');
  for (const [u,v,w] of lobes) {
    oval(c,u-0.15,v-0.45*w,w*0.58,w*0.32,'#317187',null,0,-0.4);
    oval(c,u+0.17,v-0.55*w,0.08,0.065,'#72a7a7');
  }
  for(let j=0;j<4;j++) {
    oval(c,noise(seed,j)*1.85-0.9,-noise(j,seed)*0.77-0.22,0.068,0.068,'#e1ad5c');
  }
  c.restore();
}

function borders(c,sign) {
  const rows = [[237,329,-0.20,7], [283,-186,-0.19,6],
    [467,-226,-0.19,7], [293,236,-0.33,sign===1?4:7]];
  for (const [x,y,dy,n] of rows) {
    for (let i=0; i<n; i++) {
      const u=x+34*i;
      shrub(c,u,y+34*i*dy+noise(i,x)*10,12+noise(i,sign*y)*11,i);
    }
  }
}

// Receding stretches of the wall, muted by the blue-hour haze.
function returnWall(c,x,y,slope,scale) {
  c.save();
  c.translate(x,y);
  c.scale(scale,scale);
  rampart(c,0,0,290,86,slope,0,false);
  c.beginPath();
  c.moveTo(0,-26);
  c.lineTo(290,-26+slope*290);
  c.lineTo(290,89+slope*290);
  c.lineTo(0,89);
  c.closePath();
  paint(c,'#14285870');
  c.restore();
}

function courtyard(c,view) {
  const {left,top,right,bottom}=view;
  c.fillStyle = vertical(c,top,bottom-top,'#182f5a','#233e70','#18294b','#21375b');
  c.fillRect(left,top,right-left,bottom-top);
  c.save();
  c.globalAlpha = 0.5;
  bricks(c,left,top,right-left,bottom-top,16,38);
  c.restore();
  for (const sign of [-1,1]) {
    c.save();
    c.scale(sign,1);
    for (const y of [-298,296]) {
      walk(c,92,y+70,-0.2,600);
    }
    borders(c,sign);
    for (const y of [-298,296]) {
      for(let i=0;i<7;i++) pathLamp(c,259+66*i,y+66-13.2*i,0.9);
    }
    for (const [x,y] of [[426,-286],[570,-305],[577,335]]) {
      c.save();
      c.translate(x,y);
      c.scale(0.61,0.61);
      oval(c,1,39,102,19,'#0d1c3a96');
      hallFace(c,-78,-2,156,0,5,41,true);
      roof(c,0,0,0.99,0.97,0,true);
      c.restore();
    }
    light(c,478,-242,318,168,'#213e73cc');
    light(c,455,352,293,116,'#19386896');
    c.restore();
  }
  returnWall(c,538,-7,-0.50,0.61);
  c.save();
  c.scale(-1,1);
  returnWall(c,530,-42,-0.45,0.59);
  c.restore();
  light(c,496,198,245,60,'#091731d9');
  light(c,-498,122,238,70,'#091731d9');
  walk(c,326,164,0.14,184);
  walk(c,510,190,-0.19,178);
  walk(c,-665,112,0,350);
  for (const [x,y,r] of [[385,214,16],[598,209,11],[-420,156,12],[-602,155,15]]) shrub(c,x,y,r,x);
  watchtower(c);
  rampart(c,373,47,137,123,0.145,-22,true);
  rampart(c,510,67,153,123,-0.19,18,false);
  gate(c);
  for (const t of trees) tree(c,...t);
  for (const [x,y] of [[423,208],[514,222],[566,212],[623,203],[-556,147],[-436,147],[-618,147]]) {
    pathLamp(c,x,y,1.17);
  }
}

export function drawArenaBase(c, arena, view) {
  const {grassRadius:r, waterWidth:w}=arena;
  start(c);
  courtyard(c,view);
  bank(c,r+w);
  moat(c,r,w);
  terrace(c,r);
  finish(c);
}

function sparkle(c,x,y,size) {
  c.moveTo(x,y-size);
  c.quadraticCurveTo(x,y,x+size*0.8,y);
  c.quadraticCurveTo(x,y,x,y+size);
  c.quadraticCurveTo(x,y,x-size*0.8,y);
  c.quadraticCurveTo(x,y,x,y-size);
}

export function drawArenaWater(c,arena,time=0) {
  const {grassRadius:r, waterWidth:w}=arena;
  const out=r+w;
  start(c);
  for (let k=0;k<3;k++) {
    c.beginPath();
    for (let i=k;i<100;i+=3) {
      const a = i*2.4+0.042*sin(time*0.74+i);
      const d = r+w*(0.15+0.8*noise(i,3));
      const l = 0.031+0.024*sin(time+i);
      c.moveTo(d*cos(a),d*sin(a));
      c.arc(0,0,d,a,a+l);
    }
    paint(c,null,['#6fcaff52','#70dbff72','#c7fdff70'][k],2);
    c.beginPath();
    for (let i=0;i<lamps.length;i++) {
      const {x,y,length}=lamps[i];
      for (let j=k;j<9;j+=3) {
        const f = time*2.25+j*2.3+i;
        const d = out-w*length*(0.035+j*0.041+0.012*sin(f));
        const shift = (3+j*0.9)*cos(f*0.78);
        const size = (6+4*sin(f))*(1-j*0.065);
        c.moveTo(d*x-y*(shift-size),d*y+x*(shift-size));
        c.lineTo(d*x-y*(shift+size),d*y+x*(shift+size));
      }
    }
    paint(c,null,['#ffd9758c','#ffb13565','#fff4ac64'][k],1.7);
  }
  c.beginPath();
  for (let i=0;i<28;i++) {
    const a = i*2.36, d = r+w*(0.22+0.58*noise(i,1));
    const s = 5.5*Math.max(0,sin(time*1.75+i*1.8))**3;
    if (s>0.1) sparkle(c,d*cos(a),d*sin(a),s);
  }
  paint(c,'#cdfeffcd');
  // Open rings in the quiet reaches, fading to nothing before they restart.
  for(let k=0;k<3;k++) {
    const phase=time/5+k/3;
    const t=phase-Math.floor(phase);
    c.globalAlpha=0.44*sin(t*PI)**2;
    c.beginPath();
    for(let j=k; j<9; j+=3) {
      const a=TAU*(j+0.33)/9;
      const d=r+w*(0.28+0.36*noise(j,23));
      const size=3+10*t;
      c.moveTo(d*cos(a)+size,d*sin(a));
      c.ellipse(d*cos(a),d*sin(a),size,0.53*size,0,0,TAU);
    }
    paint(c,null,'#76c8f1',1.5);
  }
  finish(c);
}

const floating = [[379,-62,174,0.86],[604,-44,268,1.04],[-609,-18,238,0.87],[-382,-52,203,0.82],
  [489,358,128,0.85],[-483,340,152,1]];

function skyLantern(c,x,y,s,fade) {
  c.save();
  c.globalAlpha=fade;
  c.translate(x,y);
  c.scale(s,s);
  c.rotate(0.11*sin(y/24));
  oval(c,0,0,20,20,'#ff922022');
  oval(c,0,0,15,15,'#ff94162e');
  trace(c,[[-7,10],[-13,-10,-9,-12],[0,-16,9,-12],[13,-10,7,10],[0,14,-7,10]],'#ff7337','#a63a2b',1.8);
  trace(c,[[-4,9],[-7,-11],[3,-13,6,-11],[4,9]],'#ffbd42');
  oval(c,0,9,7,3,cream,'#bb4920',1.4);
  oval(c,0,6,2.6,5,'#ffffc8');
  c.restore();
}

export function drawArenaLife(c,arena,time=0,view) {
  start(c);
  const out=arena.grassRadius+arena.waterWidth;
  // The drifting sprites and mist stay in the side strips. Larger moats need a mask.
  if (out>350) {
    c.beginPath();
    c.rect(view.left,view.top,view.right-view.left,view.bottom-view.top);
    c.moveTo(out+1,0);
    c.arc(0,0,out+1,0,TAU);
    c.clip('evenodd');
  }
  for (let i=0;i<4;i++) {
    const x=(i%2 ? -1 : 1)*(506+28*sin(time*0.28+i));
    const y=[-157,-147,237,191][i]+6*sin(time*0.5+i);
    light(c,x,y,124,23,'#a1d9ff37');
  }
  c.beginPath();
  for (let i=0;i<trees.length;i++) {
    const [x,y,s]=trees[i];
    for(let j=0;j<bulbs.length;j+=2) {
      const [u,v]=bulbs[j];
      const f=Math.max(0,sin(time*1.8+i*7+j))**3;
      if (f>0.04 && Math.hypot(x+s*u,y+Math.abs(s)*v)>out+7) sparkle(c,x+s*u,y+Math.abs(s)*v,6*f);
    }
  }
  for (let i=0;i<32;i++) {
    const x=i<16 ? -644+i*17 : 385+(i-16)*16;
    const y=i<16 ? 9 : 68+(x-510)*(x<510?0.145:-0.19);
    if (Math.abs(x)>out+7) sparkle(c,x,y,2+4*Math.max(0,sin(time*2+i*5))**4);
  }
  paint(c,'#fffad4');
  c.beginPath();
  for (const [x,y] of [[407,0],[593,0],[423,-65],[577,-65],[-525,34],[-467,34],[-565,30],[-427,30],
    [-604,13],[-388,13],[-636,-8]]) {
    const s=11+3*sin(time*2+x);
    c.moveTo(x+s,y);
    c.arc(x,y,s,0,TAU);
  }
  paint(c,'#ff8d2a3d');
  for (let i=0;i<floating.length;i++) {
    const [x,y,h,s]=floating[i];
    const phase=time/(h/14)+i*0.27+0.21;
    const f=phase-Math.floor(phase);
    skyLantern(c,x+13*sin(f*6+i),y-h*f,s,Math.max(0,Math.min(1,f*6,(1-f)*6)));
  }
  finish(c);
}
