import { CONFIG } from '../config.js';
import { createTraining, setDummyArmor, step } from '../core/sim.js';
import { createAnimation } from './anim.js';
import { createEffects } from './fx.js';

export function startTraining(classId, input, debug, name) {
  const state = createTraining({ classId, name: name || undefined });
  const player = state.fighters[0];
  const { dummy, stats } = state;
  const animation = createAnimation(state, { name });
  const effects = createEffects();
  let lastPower = 1;

  function advance() {
    const frame = input.frame(player.x, player.y, player.aim, dummy);
    const events = step(state, { 0: frame });
    animation.advance();
    for (const event of events) if (event.type === 'hit') lastPower = event.power;
    effects.advance(events, state.fighters, dummy);
    debug.record(events);
  }

  function setArmor(armor) {
    setDummyArmor(state, armor);
  }

  function toggleArmor() {
    const options = CONFIG.training.dummy.armorOptions;
    setArmor(options[(options.indexOf(dummy.maxArmor) + 1) % options.length]);
  }

  function view() {
    return {
      classId, playerName: player.name, playerHealth: player.health, playerMaxHealth: player.maxHealth,
      playerArmor: player.armor, playerMaxArmor: player.maxArmor,
      dummyName: 'Training Dummy', dummyHealth: dummy.health, dummyMaxHealth: dummy.maxHealth,
      dummyArmor: dummy.armor, dummyMaxArmor: dummy.maxArmor, dummyBroken: dummy.broken,
      lastHit: stats.lastHit, lastPower, totalDamage: stats.totalDamage, hitCount: stats.hitCount,
    };
  }

  return { state, effects, advance, setArmor, toggleArmor, view, sample: animation.sample };
}
