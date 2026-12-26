// The arenas a player can choose (SPEC.md 7.9). A scene is only how the arena looks: the island, the water ring
// and every rule are the same in all of them. The choice is the player's own and is never sent to the server.
import { STYLE } from './style.js';
import * as meadow from './arena.js';
import * as bridge from './scenes/bridge.js';
import * as garden from './scenes/garden.js';
import * as walls from './scenes/walls.js';

// `edge` is the colour the picture ends in at the rim of the stage: the page around the stage takes it.
// `life` is drawn every frame after the shore, outside the water ring; the meadow has none.
function scene(id, name, place, art, edge = art.EDGE) {
  return Object.freeze({
    id, name, place, edge,
    base: art.drawArenaBase, water: art.drawArenaWater, shore: art.drawArenaShore, life: art.drawArenaLife ?? null,
  });
}

export const SCENES = Object.freeze([
  scene('meadow', 'Open Field Arena', 'The open meadow', meadow, STYLE.palette.arena.meadow),
  scene('bridge', 'Golden Gate Bridge Arena', 'San Francisco', bridge),
  scene('garden', 'Shahzadeh Mahan Garden Arena', 'Kerman, Iran', garden),
  scene('walls', "Xi'an Walled City Arena", "Xi'an, China", walls),
]);
export const DEFAULT_SCENE = SCENES[0].id;

// Anything that is not the id of a scene (a stale or edited saved value) gives the default.
export const sceneOf = id => SCENES.find(entry => entry.id === id) ?? SCENES[0];

// How far in from the rim of the stage a scene's picture fades into its edge colour (wu).
export const EDGE_FADE = 24;

// The part of the stage a small picture of a scene shows: the right of the island and the landmark beside it.
const CROP = Object.freeze({ left: -56, top: -205, right: 640, bottom: 205 });

// Draws a small still picture of a scene into a canvas of width x height pixels (the arena picker).
export function drawScenePicture(ctx, entry, width, height, arena, view, time = 0) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.clip();
  const scale = Math.max(width / (CROP.right - CROP.left), height / (CROP.bottom - CROP.top));
  ctx.setTransform(scale, 0, 0, scale,
    width / 2 - scale * (CROP.left + CROP.right) / 2, height / 2 - scale * (CROP.top + CROP.bottom) / 2);
  entry.base(ctx, arena, view);
  entry.water(ctx, arena, time);
  entry.shore(ctx, arena);
  entry.life?.(ctx, arena, time, view);
  ctx.restore();
}
