import { CONFIG } from '../config.js';
import { clamp } from '../core/math.js';
import { computeDamage } from '../core/sim.js';
import { STYLE } from '../render/style.js';
import { FIGHTER_METRICS } from '../render/capybara.js';
import { DUMMY_METRICS } from '../render/dummy.js';
import { STAGE } from './stage.js';

const { ui, damage } = STYLE.palette;
const chipColors = [STYLE.palette.arena.wood ?? ui.accent, STYLE.palette.arena.sand ?? ui.warn];
const damages = Object.values(CONFIG.classes).flatMap(fighter =>
  CONFIG.training.dummy.armorOptions.map(armor => computeDamage(fighter.baseDamage, armor))
);
const largest = Math.max(...damages);
const smallest = Math.min(...damages);
const numberLife = 0.9;
const numberRise = 46;
const numberFont = `700 30px ${STYLE.font}`;
let scratch;

const halfArc = CONFIG.swing.arcDegrees * Math.PI / 360;
const radius = CONFIG.swing.reach;
let sector, rim;
function prepareArc() {
  sector = new Path2D();
  sector.moveTo(0, 0);
  sector.arc(0, 0, radius, -halfArc, halfArc);
  sector.closePath();
  rim = new Path2D();
  rim.arc(0, 0, radius - 1, -halfArc, halfArc);
}

// At the north fence leave the face visible and make room for the clock above the tag.
export function taggedBar(x, y, id) {
  const top = -STAGE.height / 2;
  const crowded = clamp((top + 184 - y) / 58);
  const side = Math.sign(x) || (id === 0 ? -1 : 1);
  return {
    x: x + side * crowded * 86,
    y: Math.max(y + FIGHTER_METRICS.barY, top + 94),
  };
}

function drawArc(ctx, x, y, swing, glow) {
  if (swing.phase !== 'active' && swing.phase !== 'windup') return;
  ctx.save();
  if (!sector) prepareArc();
  const { grassRadius } = CONFIG.arena;
  if (Math.hypot(x, y) + radius > grassRadius) {
    ctx.beginPath();
    ctx.arc(0, 0, grassRadius, 0, 2 * Math.PI);
    ctx.clip();
  }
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
  const size = 0.68 + 0.32 * pop + 0.31 * Math.sin(Math.PI * pop);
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

export function createEffects() {
  const particles = [];
  const numbers = [];
  let glow;

  function burst(x, y, wood, breaking) {
    const count = breaking ? 19 : 7;
    for (let i = 0; i < count; i++) {
      const angle = (i + Math.random()) * Math.PI * 2 / count;
      const speed = (breaking ? 175 : 125) * (0.55 + Math.random() * 0.6);
      particles.push({
        x: x + 12 * Math.cos(angle), y: y - 40 + 12 * Math.sin(angle),
        vx: speed * Math.cos(angle), vy: speed * Math.sin(angle) - 85,
        angle, spin: (Math.random() - 0.5) * 22,
        size: (breaking ? 4 : 2) + Math.random() * 3,
        wood, color: wood ? chipColors[i % chipColors.length] : STYLE.flash,
        life: (breaking ? 0.42 : 0.25) + Math.random() * 0.13,
        age: 0,
      });
    }
  }

  function hit(event) {
    const { x, y, damage: value } = event;
    const wood = event.targetId === 'dummy';
    const bar = wood ? null : taggedBar(x, y, event.targetId);
    const startY = wood
      ? Math.max(y + DUMMY_METRICS.barY - 22, -STAGE.height / 2 + numberRise + 24)
      : bar.y - 50;
    const rise = Math.min(numberRise, startY + STAGE.height / 2 - 24);
    let numberX = bar?.x ?? x;
    if (bar && startY - rise < -STAGE.height / 2 + 66 && Math.abs(numberX) < 76) {
      numberX = (Math.sign(numberX) || (event.targetId === 0 ? -1 : 1)) * 76;
    }
    const color = value === largest ? damage.big : value === smallest ? damage.small : damage.mid;
    numbers.push({ x: numberX, y: startY, startY, rise, value, text: String(value), color, age: 0 });
    burst(x, y, wood, false);
  }

  function advance(events, dummy) {
    for (const p of particles) p.age += 1 / CONFIG.tickRate;
    for (const n of numbers) n.age += 1 / CONFIG.tickRate;
    emit(events, dummy);
  }

  function emit(events, dummy) {
    for (const event of events) {
      if (event.type === 'hit') hit(event);
      if (event.type === 'dummyBroken') burst(dummy.x, dummy.y, true, true);
    }
  }

  function ground(ctx, items) {
    if (!glow) {
      glow = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
      glow.addColorStop(0, STYLE.flash + '08');
      glow.addColorStop(0.65, damage.small + '36');
      glow.addColorStop(0.94, damage.small + 'A8');
      glow.addColorStop(1, STYLE.flash);
    }
    for (const item of items) {
      if (item.ring) {
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(item.x, item.y, item.body.radius * 1.38, item.body.radius * 0.65, 0, 0, 2 * Math.PI);
        ctx.strokeStyle = ui.ink;
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.strokeStyle = ui.accent;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.restore();
      }
      if (item.pose.swing) drawArc(ctx, item.x, item.y, item.pose.swing, glow);
    }
  }

  function foreground(ctx, alpha) {
    const fraction = alpha / CONFIG.tickRate;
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
    return { numbers: numbers.map(({ value, x, y }) => ({ value, x, y })) };
  }

  return { advance, emit, ground, foreground, snapshot };
}
