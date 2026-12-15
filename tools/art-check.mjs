// Checks the fighter art against the drawing contract (SPEC.md 6.3) and renders review pictures.
//
//   node tools/art-check.mjs [--dir src/render] [--out out/art-check]
//
// Numbers (printed, and saved as report.json):
//   - the four exports, and FIGHTER_METRICS.bounds inside the box the spec allows,
//   - no pose draws outside FIGHTER_METRICS.bounds (a wide grid of poses), with the margin left on each side,
//   - the canvas state is the same after a draw as before it,
//   - no jump of the weapon while the aim turns: the aim is swept through the whole circle in steps of one degree
//     with the client's facing rule (the facing flips when |cos(aim)| passes 0.1), and the largest change between
//     two steps that is not the facing flip is compared with the median change.
// Pictures (PNG): close-ups, the fighters at game size, upward aims, the swing, the defeat, the hit, the telegraph, rolls, water and mace heat.
// The exit code is 1 when a numeric check fails.
import { CONFIG } from '../src/config.js';
import { STYLE } from '../src/render/style.js';
import { createCanvas } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIR = path.resolve(ROOT, flag('dir', 'src/render'));
const OUT = path.resolve(ROOT, flag('out', 'out/art-check'));
mkdirSync(OUT, { recursive: true });

const art = await import(pathToFileURL(path.join(DIR, 'capybara.js')).href);
const CLASSES = ['knight', 'barbarian'];
const DEG = Math.PI / 180;
const GRASS = '#8CCB5E';
const LIMIT = { left: -140, top: -170, right: 140, bottom: 60 }; // SPEC 6.3
const JUMP_LIMIT = 3.5; // largest one-degree step, as a multiple of the median step
const NEUTRAL = { time: 0.6, facing: 1, aim: 0, move: 0, walkCycle: 0, swing: null, hit: 0, hitAngle: 0, flash: 0, defeat: 0, telegraph: 0 };
const pose = (o = {}) => ({ ...NEUTRAL, ...o });
const facingOf = (aim) => (Math.cos(aim) < 0 ? -1 : 1);
const failures = [];
const report = { dir: path.relative(ROOT, DIR), checks: {} };
const check = (name, ok, detail) => {
  report.checks[name] = { ok, detail };
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${detail}`);
  if (!ok) failures.push(name);
};

// ---------------------------------------------------------------------------------------------- exports
const names = Object.keys(art).sort().join(', ');
check('exports', names === 'FIGHTER_METRICS, demoPose, drawFighter, drawFighterShadow', names);
const B = art.FIGHTER_METRICS.bounds;
check('bounds inside the allowed box',
  B.left >= LIMIT.left && B.top >= LIMIT.top && B.right <= LIMIT.right && B.bottom <= LIMIT.bottom,
  `bounds ${JSON.stringify(B)}, barY ${art.FIGHTER_METRICS.barY}`);

// ---------------------------------------------------------------------------------------------- poses
function poseGrid(classId) {
  const list = [];
  const aims = [];
  for (let d = -180; d < 180; d += 15) aims.push(d * DEG);
  for (const aim of aims) {
    for (const facing of Math.abs(Math.cos(aim)) < 0.1 ? [1, -1] : [facingOf(aim)]) {
      const base = { aim, facing };
      for (const charge of [0, 0.5, 1]) list.push(pose({ ...base, charge }));
      for (let i = 0; i <= 32; i++) {
        const t = i / 32;
        list.push(pose({ ...base, roll: { t, angle: aim }, charge: 1, time: 1 + t }));
      }
      for (let i = 1; i <= 20; i++) {
        const water = i / 20;
        list.push(pose({ ...base, water, time: 2 + water, defeat: 1, hit: 1 - water, charge: 1,
          swing: { phase: 'active', t: water, angle: aim }, roll: { t: 0.3, angle: aim } }));
      }
      for (const walkCycle of [0, 0.25, 0.5, 0.75]) list.push(pose({ ...base, move: 1, walkCycle, time: 0.6 + walkCycle }));
      for (const phase of ['windup', 'active', 'recover']) {
        for (const t of [0, 0.25, 0.5, 0.75, 1]) {
          for (const charge of [0, 0.5, 1]) {
            list.push(pose({ ...base, swing: { phase, t, angle: aim }, charge }));
          }
          if (phase === 'windup') list.push(pose({ ...base, swing: { phase, t, angle: aim }, telegraph: t }));
          if (phase === 'active') list.push(pose({ ...base, move: 1, walkCycle: 0.3, swing: { phase, t, angle: aim } }));
        }
      }
      for (const hitAngle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        for (const hit of [1, 0.5]) list.push(pose({ ...base, hit, flash: hit, hitAngle }));
      }
      for (const defeat of [0.1, 0.3, 0.5, 0.7, 0.9, 1]) list.push(pose({ ...base, defeat, time: 0.6 + defeat, hitAngle: aim + Math.PI }));
    }
  }
  for (const anim of ['idle', 'walk', 'swing', 'hit', 'defeat', 'roll', 'water']) {
    for (let i = 0; i < 90; i++) list.push(pose(art.demoPose(anim, i / 15, {}, classId)));
  }
  return list;
}

// ---------------------------------------------------------------------------------------------- bounds + state
{
  const S = 2;
  const VIEW = { left: -190, top: -220, right: 190, bottom: 110 };
  const W = (VIEW.right - VIEW.left) * S;
  const H = (VIEW.bottom - VIEW.top) * S;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  let total = 0;
  let outside = 0;
  let leaks = 0;
  let worst = null;
  const margin = { left: Infinity, top: Infinity, right: Infinity, bottom: Infinity };
  for (const classId of CLASSES) {
    for (const p of poseGrid(classId)) {
      total++;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.setTransform(S, 0, 0, S, -VIEW.left * S, -VIEW.top * S);
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1;
      const before = JSON.stringify([ctx.getTransform(), ctx.globalAlpha, ctx.lineWidth, ctx.globalCompositeOperation]);
      art.drawFighterShadow(ctx, p);
      art.drawFighter(ctx, classId, p, { shadow: false });
      const after = JSON.stringify([ctx.getTransform(), ctx.globalAlpha, ctx.lineWidth, ctx.globalCompositeOperation]);
      if (before !== after) leaks++;
      const data = ctx.getImageData(0, 0, W, H).data;
      let x0 = W, y0 = H, x1 = -1, y1 = -1;
      for (let y = 0; y < H; y++) {
        const row = y * W * 4;
        for (let x = 0; x < W; x++) {
          if (data[row + x * 4 + 3] >= 8) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
      if (x1 < 0) continue;
      const e = { left: VIEW.left + x0 / S, right: VIEW.left + (x1 + 1) / S, top: VIEW.top + y0 / S, bottom: VIEW.top + (y1 + 1) / S };
      const m = { left: e.left - B.left, top: e.top - B.top, right: B.right - e.right, bottom: B.bottom - e.bottom };
      for (const side of Object.keys(m)) margin[side] = Math.min(margin[side], m[side]);
      if (Math.min(m.left, m.top, m.right, m.bottom) < 0) {
        outside++;
        worst ??= { classId, pose: p, extent: e };
      }
    }
  }
  report.margin = margin;
  check('no pose outside FIGHTER_METRICS.bounds', outside === 0,
    `${outside} of ${total} poses outside; smallest margin left ${margin.left}, top ${margin.top}, right ${margin.right}, bottom ${margin.bottom} wu` +
    (worst ? `; first: ${worst.classId} ${JSON.stringify(worst.pose)} drew ${JSON.stringify(worst.extent)}` : ''));
  check('canvas state unchanged by a draw', leaks === 0, `${leaks} draws changed the transform, alpha, line width or composite mode`);
}

// Check shadow pixels separately so the body cannot hide a stray shadow.
{
  const ctx = createCanvas(240, 240).getContext('2d');
  ctx.translate(120, 120);
  const visible = (p) => {
    ctx.clearRect(-120, -120, 240, 240);
    art.drawFighterShadow(ctx, p);
    return ctx.getImageData(0, 0, 240, 240).data.some(value => value !== 0);
  };
  const dry = visible(pose());
  const wet = Array.from({ length: 51 }, (_, i) => 0.5 + i / 100);
  const stray = wet.filter(water => visible(pose({ water, defeat: 1, roll: { t: 0.5, angle: 0 } })));
  check('shadow vanishes from water 0.5', dry && !stray.length,
    `dry shadow visible ${dry}, ${stray.length} of ${wet.length} wet shadows visible`);
}

// ---------------------------------------------------------------------------------------------- aim continuity
{
  const W = 240, H = 200, OX = 120, OY = 140;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const render = (classId, p) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = GRASS;
    ctx.fillRect(0, 0, W, H);
    ctx.setTransform(1, 0, 0, 1, OX, OY);
    art.drawFighter(ctx, classId, p, { shadow: false });
    return Buffer.from(ctx.getImageData(0, 0, W, H).data);
  };
  const delta = (a, b) => {
    let n = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 48) n++;
    }
    return n;
  };
  report.aim = {};
  for (const classId of CLASSES) {
    const steps = [];
    for (const dir of [1, -1]) {
      let facing = dir === 1 ? -1 : 1;
      let prev = null;
      for (let step = 0; step <= 360; step++) {
        const deg = dir === 1 ? -180 + step : 180 - step;
        const c = Math.cos(deg * DEG);
        const was = facing;
        if (c > 0.1) facing = 1;
        if (c < -0.1) facing = -1;
        const img = render(classId, pose({ aim: deg * DEG, facing }));
        if (prev) steps.push({ d: delta(prev.img, img), from: prev.deg, to: deg, flip: was !== facing });
        prev = { img, deg };
      }
    }
    const plain = steps.filter((s) => !s.flip);
    const sorted = plain.map((s) => s.d).sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const top = [...plain].sort((a, b) => b.d - a.d).slice(0, 3);
    const ratio = top[0].d / Math.max(1, median);
    report.aim[classId] = { median, top, ratio };
    check(`no weapon jump while aiming (${classId})`, ratio <= JUMP_LIMIT,
      `largest one-degree step ${top[0].d} px at ${top[0].from}° → ${top[0].to}°, median ${median} px, ratio ${ratio.toFixed(1)} (limit ${JUMP_LIMIT}); next: ${top.slice(1).map((s) => `${s.d} px at ${s.from}°`).join(', ')}`);
  }
}

// ---------------------------------------------------------------------------------------------- pictures
function save(canvas, name) {
  const file = path.join(OUT, name);
  writeFileSync(file, canvas.toBuffer('image/png'));
  console.log('wrote', path.relative(ROOT, file), `${canvas.width}x${canvas.height}`);
}

function wedge(ctx, angle, classId) {
  const { reach, arcDegrees: arc } = CONFIG.kits[classId].swing;
  ctx.save();
  ctx.setLineDash([4, 3]);
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, reach, angle - (arc / 2) * DEG, angle + (arc / 2) * DEG);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

// cells: [{ label, classId, pose, wedge?, scale?, ox?, oy? }]
function sheet(name, cells, { cols = 4, cellW = 320, cellH = 280, ox = 0.5, oy = 0.8, scale = 2, title = '' } = {}) {
  const rows = Math.ceil(cells.length / cols);
  const head = title ? 28 : 0;
  const canvas = createCanvas(cols * cellW, rows * cellH + head);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = GRASS;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (title) {
    ctx.fillStyle = '#2f2112';
    ctx.font = '600 15px sans-serif';
    ctx.fillText(title, 8, 19);
  }
  cells.forEach((cell, i) => {
    const x = (i % cols) * cellW;
    const y = head + Math.floor(i / cols) * cellH;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, cellW, cellH);
    ctx.clip();
    if (cell.pose.water) {
      ctx.fillStyle = STYLE.palette.arena.water;
      ctx.fillRect(x, y, cellW, cellH);
    }
    if ((i + Math.floor(i / cols)) % 2) {
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.fillRect(x, y, cellW, cellH);
    }
    ctx.translate(x + cellW * (cell.ox ?? ox), y + cellH * (cell.oy ?? oy));
    ctx.scale(cell.scale ?? scale, cell.scale ?? scale);
    if (cell.wedge !== undefined) wedge(ctx, cell.wedge, cell.classId);
    art.drawFighterShadow(ctx, cell.pose);
    art.drawFighter(ctx, cell.classId, cell.pose, { shadow: false });
    ctx.restore();
    ctx.fillStyle = '#2f2112';
    ctx.font = '500 12px sans-serif';
    ctx.fillText(cell.label, x + 6, y + cellH - 7);
  });
  save(canvas, name);
}

const both = (make) => CLASSES.flatMap((classId) => make(classId));
const swing = (phase, t, angle = 0) => ({ phase, t, angle });

// 1. Close-ups at scale 6: joins, limbs, cloth, the face.
for (const classId of CLASSES) {
  sheet(`closeups-${classId}.png`, [
    { label: 'idle', pose: pose() },
    { label: 'aim -45°', pose: pose({ aim: -45 * DEG }) },
    { label: 'aim -90° (up)', pose: pose({ aim: -90 * DEG }) },
    { label: 'aim 90° (down)', pose: pose({ aim: 90 * DEG }), oy: 0.7 },
    { label: 'windup t = 1', pose: pose({ swing: swing('windup', 1) }) },
    { label: 'walk 0.3', pose: pose({ move: 1, walkCycle: 0.3 }) },
    { label: 'facing left, aim 180°', pose: pose({ facing: -1, aim: Math.PI }), ox: 0.62 },
    { label: 'hit 1 (no flash)', pose: pose({ hit: 1, hitAngle: Math.PI }) },
  ].map((c) => ({ classId, ...c })), { cols: 4, cellW: 700, cellH: 640, ox: 0.4, oy: 0.86, scale: 6, title: `${classId}: close-ups at scale 6` });
}

// 2. Game size: scale 1 and 0.5, drawn at their true size and then enlarged 3 times without smoothing
//    (the same picture follows below at its true size).
{
  const cells = [];
  for (const scale of [1, 0.5]) {
    for (const classId of CLASSES) {
      for (const [label, p] of [
        ['rest, facing right', pose()],
        ['rest, facing left', pose({ facing: -1, aim: Math.PI })],
        ['aim up-right', pose({ aim: -60 * DEG })],
        ['walk', pose({ move: 1, walkCycle: 0.3 })],
        ['swing', pose({ swing: swing('active', 0.5) })],
      ]) cells.push({ scale, classId, label: `${classId} ${label}, scale ${scale}`, pose: p });
    }
  }
  const cw = 168, ch = 124, cols = 5, zoom = 3; // one cell in true pixels, and the enlargement
  const rows = cells.length / cols;
  const small = createCanvas(cols * cw, rows * ch);
  const sctx = small.getContext('2d');
  sctx.fillStyle = GRASS;
  sctx.fillRect(0, 0, small.width, small.height);
  cells.forEach((cell, i) => {
    const x = (i % cols) * cw;
    const y = Math.floor(i / cols) * ch;
    sctx.save();
    sctx.beginPath();
    sctx.rect(x, y, cw, ch);
    sctx.clip();
    sctx.translate(x + Math.round(cw * 0.4), y + Math.round(ch * 0.86));
    sctx.scale(cell.scale, cell.scale);
    art.drawFighterShadow(sctx, cell.pose);
    art.drawFighter(sctx, cell.classId, cell.pose, { shadow: false });
    sctx.restore();
  });
  const big = createCanvas(small.width * zoom, small.height * zoom + small.height + 8);
  const bctx = big.getContext('2d');
  bctx.fillStyle = GRASS;
  bctx.fillRect(0, 0, big.width, big.height);
  bctx.imageSmoothingEnabled = false;
  bctx.drawImage(small, 0, 0, small.width * zoom, small.height * zoom);
  bctx.drawImage(small, 0, small.height * zoom + 8); // the same picture at its true size
  bctx.fillStyle = '#2f2112';
  bctx.font = '500 13px sans-serif';
  cells.forEach((cell, i) => bctx.fillText(cell.label, (i % cols) * cw * zoom + 8, Math.floor(i / cols) * ch * zoom + ch * zoom - 8));
  save(big, 'game-size.png');
}

// 3. Upward aims at scale 2: the hold must turn smoothly and keep the weapon off the face.
sheet('aim-up.png', both((classId) => [-30, -55, -65, -72, -76, -80, -85, -90, -95].map((deg) => ({
  classId, label: `${classId} aim ${deg}°`, pose: pose({ aim: deg * DEG }),
}))), { cols: 9, cellW: 210, cellH: 250, scale: 2, oy: 0.84, title: 'idle, facing right, aim turning upward' });

// Centre the whole wedge, including the part below the fighter's drawing box.
function wedgeGrid(scale, labels = true) {
  const extent = Math.max(B.right, -B.top, ...CLASSES.map(id => CONFIG.kits[id].swing.reach));
  const cellW = Math.ceil((2 * extent + 8) * scale);
  const cellH = cellW + (labels ? 28 : 0);
  return { scale, cellW, cellH, oy: cellW / (2 * cellH) };
}

// 4. The swing with the true hit wedge as a guide, at scale 1.6 and at game size.
{
  const steps = [['windup', 0.5], ['windup', 1], ['active', 0], ['active', 0.33], ['active', 0.66], ['active', 1], ['recover', 0.3]];
  const cells = both((classId) => [
    ...steps.map(([phase, t]) => ({ classId, label: `${classId} aim 0° ${phase} ${t}`, pose: pose({ swing: swing(phase, t) }), wedge: 0 })),
    { classId, label: `${classId} aim -90° active 0.5`, pose: pose({ aim: -90 * DEG, swing: swing('active', 0.5, -90 * DEG) }), wedge: -90 * DEG },
    { classId, label: `${classId} aim 90° active 0.5`, pose: pose({ aim: 90 * DEG, swing: swing('active', 0.5, 90 * DEG) }), wedge: 90 * DEG },
    { classId, label: `${classId} aim 180° active 0.5`, pose: pose({ facing: -1, aim: Math.PI, swing: swing('active', 0.5, Math.PI) }), wedge: Math.PI },
  ]);
  sheet('swing.png', cells, { cols: 10, ...wedgeGrid(1.6), title: 'swing with each class’s hit wedge as a guide, scale 1.6' });
  sheet('swing-game-size.png', cells.map((c) => ({ ...c, label: '' })), { cols: 10, ...wedgeGrid(1, false), title: 'the same at scale 1 (game size at 1280 × 720)' });
}

// 5. The defeat, the hit and the telegraph.
sheet('defeat.png', both((classId) => [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1].map((defeat) => ({
  classId, label: `${classId} defeat ${defeat}`, pose: pose({ defeat, time: 0.6 + defeat * 0.9, hitAngle: 0 }),
}))), { cols: 8, cellW: 300, cellH: 280, scale: 2.4, oy: 0.8, title: 'defeat 0 → 1 (0.9 s), then it holds' });
sheet('defeat-game-size.png', both((classId) => [0, 0.3, 0.6, 0.8, 1].map((defeat) => ({
  classId, label: '', pose: pose({ defeat, time: 0.6 + defeat * 0.9, hitAngle: 0 }),
}))), { cols: 10, cellW: 190, cellH: 170, scale: 1, oy: 0.8, title: 'defeat at scale 1 (game size)' });
sheet('hit.png', both((classId) => [[1, 1], [0.8, 0.6], [0.5, 0.2], [0.2, 0]].map(([hit, flash]) => ({
  classId, label: `${classId} hit ${hit} flash ${flash}`, pose: pose({ hit, flash, hitAngle: Math.PI }),
}))), { cols: 8, cellW: 300, cellH: 280, scale: 2.4, oy: 0.8, title: 'hit reaction (the blow travels left)' });
sheet('telegraph.png', [2, 1, 0.5].flatMap((scale) => both((classId) => [0.3, 0.65, 1].map((t) => ({
  classId, scale, label: `${classId} telegraph ${t}, scale ${scale}`, pose: pose({ facing: -1, aim: Math.PI, swing: swing('windup', t, Math.PI), telegraph: t }),
})))), { cols: 6, cellW: 4 * B.right + 8, cellH: 280, oy: 0.8, title: 'bot windup with telegraph (phase 3), facing left' });

// 6. The end of the windup at every aim, with the hit wedge as a guide: the weapon must stay in view (never hidden
//    behind the head, never across the face). Facing right for aims -90° to 90°, facing left for three more.
{
  const right = [-90, -60, -30, 0, 25, 50, 75, 90];
  const left = [180, 130, -130];
  const cells = both((classId) => [0.6, 1].flatMap((t) => [
    ...right.map((deg) => ({ classId, label: `${classId} aim ${deg}° windup ${t}`, pose: pose({ aim: deg * DEG, swing: swing('windup', t, deg * DEG) }), wedge: deg * DEG })),
    ...left.map((deg) => ({ classId, label: `${classId} left, aim ${deg}° windup ${t}`, pose: pose({ facing: -1, aim: deg * DEG, swing: swing('windup', t, deg * DEG) }), wedge: deg * DEG })),
  ]));
  sheet('windup.png', cells, { cols: 11, ...wedgeGrid(1.5), title: 'windup at 0.6 and at its end, every aim, with the hit wedge as a guide, scale 1.5' });
}

// 7. Every tick of the defeat (0.9 s = 54 ticks): no part may appear or vanish between two neighbouring tiles.
sheet('defeat-ticks.png', both((classId) => Array.from({ length: 55 }, (_, k) => ({
  classId, label: `${classId} tick ${k}`, pose: pose({ defeat: k / 54, time: 0.6 + (k / 54) * 0.9, hitAngle: 0 }),
}))), { cols: 11, cellW: 230, cellH: 200, scale: 1.5, oy: 0.82, title: 'defeat, every tick (0 to 54), scale 1.5' });

// 8. Compare directions and class silhouettes at game size, including the transitions.
sheet('roll.png', both(classId => [0, 180, -90, 90, -45, 135].flatMap(deg =>
  Array.from({ length: 11 }, (_, i) => {
    const aim = deg * DEG;
    const t = i / 10;
    return { classId, label: `${classId} ${deg}°  ${t}`,
      pose: pose({ aim, facing: facingOf(aim), roll: { t, angle: aim }, time: t * CONFIG.kits[classId].roll.time }) };
  }))), { cols: 11, cellW: 192, cellH: 172, oy: 0.6, scale: 1 });
sheet('water.png', both(classId => [1, -1].flatMap(facing =>
  [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.9, 1, 1, 1].map((water, i) => ({
    classId, label: `${classId} water ${water}`, pose: pose({ water, facing, aim: facing < 0 ? Math.PI : 0,
      defeat: 1, hit: 1, time: water * CONFIG.water.plungeTime + Math.max(0, i - 7) * 0.8 }),
  })))), { cols: 10, cellW: 205, cellH: 156, oy: 0.72, scale: 1.1 });
sheet('charge.png', [0, 0.5, 1].flatMap(charge => [0, -45, -90, 90, 135, 180].flatMap(deg =>
  [null, 'windup', 'active', 'recover'].map(phase => {
    const aim = deg * DEG;
    return { classId: 'barbarian', label: `${charge}  ${deg}°  ${phase ?? 'walk'}`,
      pose: pose({ charge, aim, facing: facingOf(aim), move: phase ? 0 : 1, swing: phase && swing(phase, 0.5, aim) }) };
  }))), { cols: 8, ...wedgeGrid(1) });

writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
console.log(failures.length ? `\n${failures.length} check(s) failed: ${failures.join('; ')}` : '\nall numeric checks passed');
process.exit(failures.length ? 1 : 0);
