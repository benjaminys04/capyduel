import { CONFIG } from '../config.js';
import { clamp } from '../core/math.js';
import { computeDamage, ticks } from '../core/sim.js';
import { STYLE } from '../render/style.js';
import { FIGHTER_METRICS } from '../render/capybara.js';
import { DUMMY_METRICS } from '../render/dummy.js';
import { STAGE } from './stage.js';

const { ui, damage, armor } = STYLE.palette;
const chipColors = [STYLE.palette.arena.wood ?? ui.accent, STYLE.palette.arena.sand ?? ui.warn];
const damages = Object.values(CONFIG.classes).map(fighter => computeDamage(fighter.baseDamage));
const armorLift = 8; // wu: the armor bar sits on the health bar (renderer.js), so a number over it starts that much higher
const largest = Math.max(...damages);
// The pale colour is for the smallest of three or more values: with two, the smaller keeps the middle colour.
const smallest = new Set(damages).size > 2 ? Math.min(...damages) : null;
const numberLife = 0.9;
const numberRise = 46;
const numberFont = `700 30px ${STYLE.font}`;
let scratch;

function prepareArc(ctx, { reach, arcDegrees }) {
  const halfArc = arcDegrees * Math.PI / 360;
  const sector = new Path2D();
  sector.moveTo(0, 0);
  sector.arc(0, 0, reach, -halfArc, halfArc);
  sector.closePath();
  const rim = new Path2D();
  rim.arc(0, 0, reach - 1, -halfArc, halfArc);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, reach);
  glow.addColorStop(0, STYLE.flash + '08');
  glow.addColorStop(0.65, damage.small + '36');
  glow.addColorStop(0.94, damage.small + 'A8');
  glow.addColorStop(1, STYLE.flash);
  return { sector, rim, glow };
}

// At the north shore leave the face visible and make room for the clock above the tag.
export function taggedBar(x, y, id) {
  const top = -STAGE.height / 2;
  const crowded = clamp((top + 184 - y) / 58);
  const side = Math.sign(x) || (id === 0 ? -1 : 1);
  return {
    x: x + side * crowded * 86,
    y: Math.max(y + FIGHTER_METRICS.barY, top + 94),
  };
}

function drawArc(ctx, item, arcs, kits) {
  const { x, y, body: { classId }, pose: { swing } } = item;
  if (swing.phase !== 'active' && swing.phase !== 'windup') return;
  ctx.save();
  arcs[classId] ??= prepareArc(ctx, kits[classId].swing);
  const { sector, rim, glow } = arcs[classId];
  ctx.translate(x, y);
  ctx.rotate(swing.angle);
  ctx.globalAlpha = swing.phase === 'active' ? 0.95 - 0.35 * swing.t : 0.1 + 0.18 * swing.t;
  ctx.fillStyle = glow;
  ctx.fill(sector);
  ctx.strokeStyle = STYLE.flash;
  ctx.lineWidth = 2;
  ctx.stroke(rim);
  ctx.restore();
}

function paintNumber(ctx, number, size) {
  ctx.translate(number.x, number.y);
  ctx.scale(size, size);
  ctx.font = numberFont;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = ui.ink;
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.fillStyle = number.color;
  ctx.strokeText(number.text, 0, 0);
  ctx.fillText(number.text, 0, 0);
}

function drawNumber(ctx, number, t) {
  const pop = clamp(t / 0.18);
  const size = number.power > 1
    ? 1.6 * (0.9 + 0.1 * pop + 0.42 * Math.sin(Math.PI * pop))
    : 0.68 + 0.32 * pop + 0.31 * Math.sin(Math.PI * pop);
  number.y = number.startY - number.rise * (1 - (1 - t) ** 2);
  const alpha = clamp((1 - t) / 0.36);
  ctx.save();
  if (alpha === 1) {
    paintNumber(ctx, number, size);
  } else {
    // Keep the fractional text position and copy the combined fill and outline 1:1.
    const m = ctx.getTransform();
    ctx.font = numberFont;
    const halfW = Math.ceil((ctx.measureText(number.text).width / 2 + 8) * size * m.a);
    const halfH = Math.ceil(26 * size * m.d);
    const left = Math.floor(m.a * number.x + m.e) - halfW;
    const top = Math.floor(m.d * number.y + m.f) - halfH;
    scratch ??= document.createElement('canvas');
    if (scratch.width < 2 * halfW) scratch.width = 2 * halfW;
    if (scratch.height < 2 * halfH) scratch.height = 2 * halfH;
    const layer = scratch.getContext('2d');
    layer.resetTransform();
    layer.clearRect(0, 0, scratch.width, scratch.height);
    layer.setTransform(m.a, 0, 0, m.d, m.e - left, m.f - top);
    paintNumber(layer, number, size);
    ctx.resetTransform();
    ctx.globalAlpha = alpha;
    ctx.drawImage(scratch, 0, 0, 2 * halfW, 2 * halfH, left, top, 2 * halfW, 2 * halfH);
  }
  ctx.restore();
}

function drawParticle(ctx, p, age) {
  const t = age / p.life;
  ctx.save();
  ctx.translate(p.x + p.vx * age, p.y + p.vy * age + 295 * age * age);
  ctx.rotate(p.angle + p.spin * age);
  ctx.globalAlpha = clamp((1 - t) * 3);
  ctx.fillStyle = p.color;
  ctx.beginPath();
  if (p.wood) {
    ctx.moveTo(-p.size, -1.8);
    ctx.lineTo(p.size * 0.75, -1.3);
    ctx.lineTo(p.size, 1.3);
    ctx.lineTo(-p.size * 0.6, 1.8);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = ui.ink;
    ctx.lineWidth = 2;
    ctx.stroke();
  } else {
    ctx.ellipse(0, 0, p.size, 1.5, 0, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.restore();
}

const turn = 2 * Math.PI;
const shakeTime = 0.2;
const splashTime = 0.7;
const dustTime = 0.38;
const impactTime = 0.32;
const { water, waterLight, sand } = STYLE.palette.arena;

function oval(ctx, x, y, rx, ry, color) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, turn);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawSplash(ctx, { x, y }, t) {
  const { grassRadius, waterWidth } = CONFIG.arena;
  // Ripples stay on the water. The airborne spray can pass over either bank.
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, grassRadius + waterWidth, 0, turn);
  ctx.arc(0, 0, grassRadius, 0, turn, true);
  ctx.clip('evenodd');
  for (let i = 0; i < 3; i++) {
    const phase = t - i * 0.13;
    if (phase < 0) break;
    const radius = 22 + 72 * (1 - (1 - phase) ** 2);
    ctx.globalAlpha = clamp((1 - t) * 1.6);
    ctx.beginPath();
    ctx.ellipse(x, y, radius, radius * 0.56, 0, 0, turn);
    ctx.lineWidth = 6 - phase * 4;
    ctx.strokeStyle = '#309DB9';
    ctx.stroke();
    ctx.lineWidth *= 0.6;
    ctx.strokeStyle = '#F1FFFF';
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  for (let i = 0; i < 18; i++) {
    const a = i * turn / 18;
    const p = clamp(t * (1.15 + (i % 4) * 0.12));
    if (p === 1) continue;
    const r = 21 + p * (58 + (i % 3) * 16);
    const h = 34 + 49 * Math.sin(7 * i) ** 2;
    const size = (1 - p * p) * (4 + i % 4);
    ctx.save();
    ctx.translate(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.48 - h * 4 * p * (1 - p));
    ctx.rotate(Math.cos(a) * (1 - 2 * p));
    oval(ctx, 0, 0, size, size * 1.55, '#309DB9');
    oval(ctx, 0, -size * 0.15, size * 0.86, size * 1.24, waterLight);
    oval(ctx, -size * 0.19, -size * 0.62, size * 0.48, size * 0.64, '#F1FFFF');
    ctx.restore();
  }
  ctx.restore();
}

function drawDust(ctx, puff, t) {
  ctx.save();
  ctx.translate(puff.x, puff.y);
  ctx.rotate(puff.angle);
  for (let i = 0; i < 8; i++) {
    const p = (t - i * 0.035) / 0.75;
    if (p < 0 || p >= 1) continue;
    const size = (6 + i % 3) * (0.6 + p);
    ctx.globalAlpha = 0.78 * (1 - p);
    const x = i * 7 - 18 * p;
    const y = (i % 2 ? -1 : 1) * (7 + 25 * p);
    oval(ctx, x, y, size * 1.25, size, sand);
    oval(ctx, x - 2, y - 2, size, size * 0.8, STYLE.flash);
  }
  ctx.restore();
}

function drawTrail(ctx, { x, y, pose }) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(pose.roll.angle);
  ctx.globalAlpha = Math.sin(Math.PI * pose.roll.t) * 0.48;
  const streak = ctx.createLinearGradient(-82, 0, 0, 0);
  streak.addColorStop(0, STYLE.flash + '00');
  streak.addColorStop(1, STYLE.flash);
  oval(ctx, -40, 0, 42, 13, streak);
  oval(ctx, -32, -18, 32, 2, streak);
  oval(ctx, -41, 17, 34, 2, streak);
  ctx.restore();
}

function drawImpact(ctx, impact, t) {
  ctx.save();
  ctx.globalAlpha = (1 - t) ** 1.4;
  ctx.beginPath();
  ctx.arc(impact.x, impact.y - 40, 32 + 55 * (1 - (1 - t) ** 2), 0, turn);
  ctx.lineWidth = 12 * (1 - t);
  ctx.strokeStyle = ui.accent;
  ctx.stroke();
  ctx.lineWidth *= 0.56;
  ctx.strokeStyle = STYLE.flash;
  ctx.stroke();
  ctx.restore();
}

function drawPips(ctx, filled, total, side, time) {
  const pulse = filled === total ? (1 + Math.sin(time * 9)) / 2 : 0;
  for (let i = 0; i < total; i++) {
    const x = side * (32 + i * 13);
    const r = 5.8 + pulse * 0.9;
    if (filled === total) oval(ctx, x, 0, r + 2, r + 2, damage.small);
    oval(ctx, x, 0, r, r, ui.ink);
    oval(ctx, x, 0, r - 1.7, r - 1.7, i < filled ? ui.accent : ui.panel);
    if (i < filled) oval(ctx, x - 1, -1, 2, 1.5, damage.small);
  }
}

function drawMeter(ctx, value) {
  ctx.fillStyle = ui.ink;
  ctx.beginPath();
  ctx.roundRect(-22, 6, 44, 6, 3);
  ctx.fill();
  if (!value) return;
  ctx.fillStyle = value === 1 ? waterLight : water;
  ctx.beginPath();
  ctx.roundRect(-20.5, 7.5, 41 * value, 3, 1.5);
  ctx.fill();
}

export function createEffects(kits = CONFIG.kits) {
  const particles = [];
  const numbers = [];
  const splashes = [];
  const impacts = [];
  const dust = [];
  const pips = [];
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  let meter = null;
  let shake = 0;
  const arcs = {};
  const maxReach = Math.max(...Object.values(kits).map(kit => kit.swing.reach));

  function burst(x, y, wood, breaking, powered = false) {
    const count = powered ? 26 : breaking ? 19 : 7;
    for (let i = 0; i < count; i++) {
      const angle = (i + Math.random()) * turn / count;
      const speed = (powered ? 245 : breaking ? 175 : 125) * (0.55 + Math.random() * 0.6);
      const chip = wood && (!powered || i % 3 === 0);
      const offset = powered ? 26 : 12;
      particles.push({
        x: x + offset * Math.cos(angle), y: y - 40 + offset * Math.sin(angle),
        vx: speed * Math.cos(angle), vy: speed * Math.sin(angle) - 85,
        angle, spin: (Math.random() - 0.5) * 22,
        size: (powered ? 6 : breaking ? 4 : 2) + Math.random() * 3,
        wood: chip, color: chip ? chipColors[i % chipColors.length] : powered && i % 2 ? damage.small : STYLE.flash,
        life: (breaking || powered ? 0.42 : 0.25) + Math.random() * 0.13,
        age: 0,
      });
    }
  }

  // The armor is used up: its last pieces fly off.
  function shatter(x, y) {
    for (let i = 0; i < 14; i++) {
      const angle = (i + Math.random()) * turn / 14;
      const speed = 190 * (0.55 + Math.random() * 0.6);
      particles.push({
        x: x + 14 * Math.cos(angle), y: y - 52 + 10 * Math.sin(angle),
        vx: speed * Math.cos(angle), vy: speed * Math.sin(angle) - 110,
        angle, spin: (Math.random() - 0.5) * 24, size: 4 + Math.random() * 3,
        wood: true, color: i % 2 ? armor.fill : armor.light,
        life: 0.45 + Math.random() * 0.15, age: 0,
      });
    }
  }

  function hit(event) {
    const { x, y, damage: value, power = 1, absorbed = 0, targetArmor = 0 } = event;
    const powered = power > 1;
    const wood = event.targetId === 'dummy';
    const bar = wood ? null : taggedBar(x, y, event.targetId);
    const top = -STAGE.height / 2;
    const margin = powered ? 36 : 24;
    let numberX = bar?.x ?? x;
    let startY = bar ? bar.y - 50 : y + DUMMY_METRICS.barY - 22;
    if (powered) startY -= 15;
    if (targetArmor > 0) startY -= armorLift;
    // At the top edge keep the number beside the name, clear of the fight clock.
    if (startY < top + margin + numberRise) {
      if (bar) numberX += (Math.sign(numberX) || 1) * (powered ? 122 : 110);
      startY = top + margin + numberRise;
    }
    if (bar && startY - numberRise < top + 48 + margin) {
      const clearance = powered ? 94 : 76;
      if (Math.abs(numberX) < clearance) numberX = (Math.sign(numberX) || 1) * clearance;
    }
    // A hit that the armor took whole is shown in the armor's colour.
    const blocked = value > 0 && absorbed === value;
    const color = blocked ? armor.light
      : powered || value === largest ? damage.big : value === smallest ? damage.small : damage.mid;
    numbers.push({ x: numberX, y: startY, startY, rise: numberRise, value, power, absorbed, text: String(value), color, age: 0 });
    burst(x, y, wood, false, powered);
    if (absorbed > 0 && targetArmor === 0) shatter(x, y);
    if (powered) impacts.push({ x, y, age: 0 });
  }

  function advance(events, fighters, dummy) {
    for (const list of [particles, numbers, splashes, dust, impacts]) {
      for (const effect of list) effect.age += 1 / CONFIG.tickRate;
    }
    emit(events, fighters, dummy);
  }

  function emit(events, fighters, dummy) {
    for (const event of events) {
      if (event.type === 'hit') hit(event);
      if (event.type === 'dummyBroken') burst(dummy.x, dummy.y, true, true);
      if (event.type === 'splash') {
        // The event marks shore crossing. Centre the spray where the plunge ends.
        const { grassRadius, waterWidth } = CONFIG.arena;
        const scale = (grassRadius + waterWidth / 2) / Math.hypot(event.x, event.y);
        splashes.push({ x: event.x * scale, y: event.y * scale, age: 0 });
      }
      if (event.type === 'roll') {
        // Roll events carry only an angle. Use the start of the reported step, before prediction.
        const body = fighters[event.id];
        dust.push({ x: body.x - body.vx / CONFIG.tickRate, y: body.y - body.vy / CONFIG.tickRate,
          angle: event.angle, age: 0 });
      }
    }
  }

  function begin(alpha) {
    pips.length = 0;
    meter = null;
    shake = 0;
    if (!impacts.length || reduced?.matches) return;
    const t = (impacts.at(-1).age + alpha / CONFIG.tickRate) / shakeTime;
    if (t >= 1) return;
    shake = 5 * (1 - t);
    return { x: shake * Math.cos(23 * t), y: shake * Math.sin(23 * t) };
  }

  function hud(ctx, item, side) {
    const { body, pose, local } = item;
    const { combo, roll } = kits[body.classId];
    if (combo) {
      const total = combo.hits - 1;
      drawPips(ctx, body.streak, total, side, pose.time);
      pips.push({ id: body.id, filled: body.streak, total });
    }
    if (local) {
      const value = body.roll.active ? 0 : clamp(1 - body.rollCooldownLeft / ticks(roll.cooldown));
      drawMeter(ctx, value);
      meter = { id: body.id, value };
    }
  }

  function ground(ctx, items, alpha) {
    const fraction = alpha / CONFIG.tickRate;
    while (splashes.length && splashes[0].age + fraction >= splashTime) splashes.shift();
    for (const s of splashes) drawSplash(ctx, s, (s.age + fraction) / splashTime);
    while (dust.length && dust[0].age + fraction >= dustTime) dust.shift();
    ctx.save();
    if (dust.length || items.some(item => Math.hypot(item.x, item.y) + maxReach > CONFIG.arena.grassRadius)) {
      ctx.beginPath();
      ctx.arc(0, 0, CONFIG.arena.grassRadius, 0, turn);
      ctx.clip();
    }
    for (const puff of dust) drawDust(ctx, puff, (puff.age + fraction) / dustTime);
    for (const item of items) {
      if (item.dummy || item.body.inWater) continue;
      if (item.pose.roll) drawTrail(ctx, item);
      if (item.ring) {
        ctx.beginPath();
        ctx.ellipse(item.x, item.y, item.body.radius * 1.38, item.body.radius * 0.65, 0, 0, turn);
        ctx.strokeStyle = ui.ink;
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.strokeStyle = ui.accent;
        ctx.lineWidth = 4;
        ctx.stroke();
      }
      if (item.pose.swing) drawArc(ctx, item, arcs, kits);
    }
    ctx.restore();
  }

  function foreground(ctx, alpha) {
    const fraction = alpha / CONFIG.tickRate;
    while (impacts.length && impacts[0].age + fraction >= impactTime) impacts.shift();
    for (const p of impacts) drawImpact(ctx, p, (p.age + fraction) / impactTime);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      const age = p.age + fraction;
      if (age < p.life) drawParticle(ctx, p, age);
      else particles.splice(i, 1);
    }
    while (numbers.length && numbers[0].age + fraction >= numberLife) numbers.shift();
    for (const n of numbers) drawNumber(ctx, n, (n.age + fraction) / numberLife);
  }

  function snapshot() {
    return {
      numbers: numbers.map(({ value, x, y, power, absorbed }) => ({ value, x, y, power, absorbed })),
      splashes: splashes.map(({ x, y }) => ({ x, y })),
      shake, pips: pips.map(entry => ({ ...entry })), meter: meter && { ...meter },
    };
  }

  return { advance, emit, begin, hud, ground, foreground, snapshot };
}
