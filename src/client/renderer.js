import { CONFIG } from '../config.js';
import { STYLE } from '../render/style.js';
import { drawArenaBase, drawArenaWater, drawArenaShore } from '../render/arena.js';
import { drawFighterShadow, drawFighter, FIGHTER_METRICS } from '../render/capybara.js';
import { drawDummyShadow, drawDummy, DUMMY_METRICS } from '../render/dummy.js';
import { taggedBar } from './fx.js';
import { STAGE } from './stage.js';

const view = {
  left: -STAGE.width / 2, right: STAGE.width / 2,
  top: -STAGE.height / 2, bottom: STAGE.height / 2,
};
const arena = CONFIG.arena;
const noShadow = { shadow: false };
const empty = [];
const { ui, armor } = STYLE.palette;
export const ARMOR_BAR_LIFT = 8; // wu that the armor bar adds above the health bar: the name tag moves up by it

function depth(a, b) {
  if (a.y !== b.y) return a.y - b.y;
  if (a.dummy || b.dummy) return Number(a.dummy) - Number(b.dummy);
  return a.body.id - b.body.id;
}

function drawBody(ctx, item, shadow) {
  const { x, y, dummy, body, pose } = item;
  ctx.save();
  ctx.translate(x, y);
  if (shadow) {
    if (dummy) drawDummyShadow(ctx, pose);
    else drawFighterShadow(ctx, pose);
  } else if (dummy) {
    drawDummy(ctx, pose, noShadow);
  } else {
    drawFighter(ctx, body.classId, pose, noShadow);
  }
  ctx.restore();
}

// The armor that is left, as a steel bar that sits on the health bar. It is drawn only while there is armor.
function armorBar(ctx, fraction) {
  const width = 42 * Math.min(1, fraction);
  ctx.save();
  ctx.fillStyle = ui.ink;
  ctx.beginPath();
  ctx.roundRect(-23, -5 - ARMOR_BAR_LIFT, 46, ARMOR_BAR_LIFT + 4, 4.5);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(-21, -3 - ARMOR_BAR_LIFT, 42, 5, 2.5);
  ctx.clip();
  ctx.fillStyle = armor.empty;
  ctx.fillRect(-21, -3 - ARMOR_BAR_LIFT, 42, 5);
  ctx.fillStyle = armor.fill;
  ctx.fillRect(-21, -3 - ARMOR_BAR_LIFT, width, 5);
  ctx.fillStyle = armor.light;
  ctx.fillRect(-21, -3 - ARMOR_BAR_LIFT, width, 2);
  ctx.restore();
}

function healthBar(ctx, item, items, effects) {
  const { body, dummy, x, y, tag } = item;
  if (body.inWater || (dummy && body.broken)) return;
  const metrics = dummy ? DUMMY_METRICS : FIGHTER_METRICS;
  const fraction = body.health / body.maxHealth;
  const color = fraction > 0.5 ? ui.good : fraction > 0.25 ? ui.warn : ui.bad;
  ctx.save();
  const bar = tag && taggedBar(x, y, body.id);
  ctx.translate(bar ? bar.x : x, bar ? bar.y : y + metrics.barY);
  if (!dummy) {
    const other = items.find(entry => entry !== item);
    effects?.hud(ctx, item, x < (other?.x ?? 0) ? -1 : 1);
  }
  if (body.armor > 0) armorBar(ctx, body.armor / body.maxArmor);
  ctx.fillStyle = ui.ink;
  ctx.beginPath();
  ctx.roundRect(-23, -5, 46, 10, 5);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(-21, -3, 42, 6, 3);
  ctx.clip();
  ctx.fillStyle = ui.panel;
  ctx.fillRect(-21, -3, 42, 6);
  ctx.fillStyle = color;
  ctx.fillRect(-21, -3, 42 * fraction, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.fillRect(-21, -3, 42 * fraction, 2);
  ctx.restore();
}

function drawTags(ctx, items, tags) {
  tags.length = 0;
  ctx.save();
  ctx.font = `600 14px ${STYLE.font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 2;
  for (const item of items) {
    if (!item.tag) continue;
    const { tag: text, local, body } = item;
    const bar = taggedBar(item.x, item.y + item.pose.water * 53, body.id);
    tags.push({ id: body.id, text, x: bar.x, y: bar.y - 19 - ARMOR_BAR_LIFT * (item.armorLift ?? 0), local });
  }

  const widths = tags.map(tag => Math.ceil(ctx.measureText(tag.text).width) + 16);
  // Keep overlapping names readable when the fighters stand shoulder to shoulder.
  if (tags.length === 2 && Math.abs(tags[0].y - tags[1].y) < 24) {
    const gap = Math.abs(tags[0].x - tags[1].x);
    const shift = Math.max(0, ((widths[0] + widths[1]) / 2 + 4 - gap) / 2);
    const direction = tags[0].x < tags[1].x ? -1 : 1;
    tags[0].x += direction * shift;
    tags[1].x -= direction * shift;
  }
  for (const [i, tag] of tags.entries()) {
    const { text, x, y, local } = tag;
    ctx.beginPath();
    ctx.roundRect(x - widths[i] / 2, y - 10, widths[i], 20, 9);
    ctx.fillStyle = local ? ui.accent : ui.panel;
    ctx.fill();
    ctx.strokeStyle = ui.ink;
    ctx.stroke();
    ctx.fillStyle = ui.ink;
    ctx.fillText(text, x, y);
  }
  ctx.restore();
}

export function createRenderer(stage, canvas) {
  const tags = [];
  const ctx = canvas.getContext('2d', { alpha: false });
  const base = document.createElement('canvas');
  const shore = document.createElement('canvas');
  const baseCtx = base.getContext('2d', { alpha: false });
  const shoreCtx = shore.getContext('2d');
  let shoreX;

  function sizeLayer(layer, width) {
    if (layer.width !== width) layer.width = width;
    if (layer.height !== canvas.height) layer.height = canvas.height;
  }

  function cache() {
    sizeLayer(base, canvas.width);
    stage.applyWorldTransform(baseCtx);
    drawArenaBase(baseCtx, arena, view);

    // Crop both margins at whole backing pixels, keeping the game canvas's grid.
    shoreX = Math.floor(canvas.width * (STAGE.width - STAGE.height) / (2 * STAGE.width));
    sizeLayer(shore, canvas.width - 2 * shoreX);
    shoreCtx.resetTransform();
    shoreCtx.clearRect(0, 0, shore.width, shore.height);
    shoreCtx.setTransform(canvas.width / STAGE.width, 0, 0, canvas.height / STAGE.height,
      shore.width / 2, shore.height / 2);
    drawArenaShore(shoreCtx, arena);
  }
  cache();
  for (const layer of [canvas, base, shore]) layer.addEventListener('contextrestored', cache);
  stage.onResize(() => {
    if (base.width !== canvas.width || base.height !== canvas.height) cache();
  });

  function draw(time, items = empty, effects, alpha) {
    const shake = effects?.begin(alpha);
    // Move both cached layers and the live drawing by the same whole backing pixels.
    const dx = shake ? Math.round(shake.x * canvas.width / STAGE.width) : 0;
    const dy = shake ? Math.round(shake.y * canvas.height / STAGE.height) : 0;
    ctx.resetTransform();
    if (dx || dy) {
      ctx.fillStyle = STYLE.palette.arena.meadow;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(base, dx, dy);
    stage.applyWorldTransform(ctx);
    if (shake) ctx.translate(dx * STAGE.width / canvas.width, dy * STAGE.height / canvas.height);
    drawArenaWater(ctx, arena, time);
    ctx.save();
    ctx.resetTransform();
    ctx.drawImage(shore, shoreX + dx, dy);
    ctx.restore();

    for (const item of items) drawBody(ctx, item, true);
    effects?.ground(ctx, items, alpha);
    items.sort(depth);
    for (const item of items) drawBody(ctx, item, false);
    for (const item of items) healthBar(ctx, item, items, effects);
    if (items.some(item => item.tag)) drawTags(ctx, items, tags);
    else tags.length = 0;
    effects?.foreground(ctx, alpha);
  }

  return { draw, tags };
}
