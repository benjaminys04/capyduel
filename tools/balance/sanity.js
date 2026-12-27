// Independent controls for the player model, with a common policy and alternating seats.
// Run directly with node tools/balance/sanity.js.
import { CONFIG } from '../../src/config.js';
import { fight } from './fight.js';
import { settings } from './options.js';
import { interval } from './report.js';

const n = 4000;
const classes = ['knight', 'barbarian'];
const disabled = settings(['kits.barbarian.combo=null']);
// Two controls with the Knight's kit on both sides. With the locked stats that row is only reported: what the two
// classes are worth in plain hits follows from those stats (nine hits each way with the Knight at 12 damage and 25
// armor on top of its health; ten against nine while it dealt 10).
// With the Knight's stats on both sides as well, the class is a name and nothing else: that row must read 50%.
const sameKit = structuredClone(CONFIG);
sameKit.kits.barbarian = structuredClone(sameKit.kits.knight);
const identical = structuredClone(sameKit);
const { maxHealth, baseDamage, armor } = identical.classes.knight;
Object.assign(identical.classes.barbarian, { maxHealth, baseDamage, armor });
const percent = v => (100 * v).toFixed(2) + '%';

function check(label, ids, config = CONFIG, levels = ['average', 'average'], quiet = false) {
  let wins = 0, draws = 0;
  for (let i = 0; i < n; i++) {
    const swap = Boolean(i % 2);
    const first = Number(swap);
    const f = fight({
      classes: swap ? ids.toReversed() : ids, config, swap, seed: 500000 + i,
      levels: swap ? levels.toReversed() : levels,
      frames: quiet ? inputs => { inputs[first].attack = false; } : undefined,
    });
    if (f.winnerId === first) wins++;
    if (f.winnerId === null) draws++;
    if (quiet && f.stats[first].swings !== 0) throw new Error('Unexpected swing');
  }
  const result = interval(wins, n);
  console.log(`| ${label} | ${wins}/${n} | ${draws} | ${percent(result.rate)} [${percent(result.low)}, ${percent(result.high)}] |`);
  return result;
}

console.log('| Starting policies, first side measured | Wins | Draws | Win rate [95% Wilson] |');
console.log('|---|---|---|---|');
const passive = check('Knight never attacks vs Knight', ['knight', 'knight'], CONFIG, undefined, true);
const experts = classes.map(id => check(`Expert vs novice, ${id}`, [id, id], CONFIG, ['expert', 'novice']));
const normal = check('Knight vs Barbarian', classes);
const plain = check('Knight vs Barbarian without combo', classes, disabled);
check('Both use Knight kit, locked stats (reported only)', classes, sameKit);
const same = check('Both use Knight kit and Knight stats', classes, identical);
if (passive.high >= 0.5 || experts.some(e => e.low <= 0.5) ||
    plain.rate <= normal.rate || same.low > 0.5 || same.high < 0.5) process.exitCode = 1;
