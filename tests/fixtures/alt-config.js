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
copy.classes.knight = { ...copy.classes.knight, maxHealth: 120, baseDamage: 17, armor: 1 };
copy.classes.barbarian = { ...copy.classes.barbarian, maxHealth: 90, baseDamage: 12, armor: 3 };
copy.fighter.moveSpeed = 240;
copy.swing.cooldown = 0.9; // 54 ticks between swing starts
copy.swing.reach = 100;
copy.training.dummy.maxHealth = 80;
copy.training.dummy.armorOptions = [1, 4];
copy.training.dummy.defaultArmor = 1;
copy.training.dummy.resetDelay = 2.0; // 120 ticks

export const CONFIG = freeze(copy);
