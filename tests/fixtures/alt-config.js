// An alternate CONFIG for acceptance test D14c (SPEC 10.2). NOT the game's numbers.
// The demo built with this file must show these values everywhere: nothing in the client may be a hard-coded copy.
import { CONFIG as BASE } from '../../src/config.js';

function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) freeze(value[key]);
  }
  return value;
}

const copy = JSON.parse(JSON.stringify(BASE));
copy.classes.knight = { ...copy.classes.knight, maxHealth: 120, baseDamage: 17, armor: 30 };
copy.classes.barbarian = { ...copy.classes.barbarian, maxHealth: 90, baseDamage: 12, armor: 12 };
copy.fighter.moveSpeed = 240;
copy.arena = { grassRadius: 260, waterWidth: 84 };
copy.kits = {
  knight: {
    swing: { windup: 0.16, active: 0.15, cooldown: 0.9, reach: 100, arcDegrees: 120, moveFactor: 1 },
    knockback: { distance: 37, time: 0.25 },
    roll: { distance: 105, time: 0.3, cooldown: 0.8 },
    combo: null,
  },
  barbarian: {
    swing: { windup: 0.25, active: 0.12, cooldown: 1.1, reach: 82, arcDegrees: 80, moveFactor: 0.65 },
    knockback: { distance: 48, time: 0.3 },
    roll: { distance: 95, time: 0.5, cooldown: 1.2 },
    combo: { hits: 4, damageFactor: 2, knockbackFactor: 1.25 },
  },
};
copy.roll.inputBuffer = 0.2;
copy.water.plungeTime = 0.4;
copy.training.dummy.maxHealth = 80;
copy.training.dummy.armorOptions = [8, 40];
copy.training.dummy.defaultArmor = 8;
copy.training.dummy.resetDelay = 2.0; // 120 ticks

export const CONFIG = freeze(copy);
