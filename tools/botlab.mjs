// Simulated fights of the computer opponent (SPEC 8.4) against the scripted players of the balance tool (SPEC 2.14),
// against itself and against a few fixed habits. It measures how often the computer wins and how it behaves.
//
//   node tools/botlab.mjs                 the table: every level against the scripted crowd of every skill
//   node tools/botlab.mjs --fixed         every level against the fixed habits (stand, mash, run, guard)
//   node tools/botlab.mjs --mirror        the computer against itself, level by level
//   node tools/botlab.mjs --trace 7 --level 2 --match knight,barbarian --against crowd:novice:3
//                                         one fight, event by event
//   --live-self uses the current fighter for comparison, still seeing the opponent late
// Options: --fights N (per pair, default 40), --seed N, --levels 1,2,3, --styles N (scripts in the crowd, default 12)
import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { CONFIG } from '../src/config.js';
import { createDuel, neutralInput, step, ticks, timeResult } from '../src/core/sim.js';
import { EPSILON, magnitude, wrap } from '../src/core/math.js';
import { createBrain, createController, drawStyle, mix, observe, random, skillOf } from '../src/bot/bot.js';
import { player, skills } from './balance/player.js';
import { styles } from './balance/crowd.js';

const overrides = {}; // habits fixed from the command line (--set press=0,read=1), for experiments
export const scriptSkills = { slower: { reaction: 27, distance: 22, aim: 0.3, lapse: 0.18 }, ...skills };
const classIds = Object.keys(CONFIG.classes);

// A fixed habit: no reaction time and no errors, so that what is measured is the computer and not the habit's luck.
function fixed(kind, me, config) {
  const frame = neutralInput();
  const reach = config.kits[me.classId].swing.reach + me.radius;
  return {
    purpose: null,
    input(tick, limit, foe) {
      const dx = foe.x - me.x, dy = foe.y - me.y;
      const d = magnitude(dx, dy) || 1;
      frame.aim = Math.atan2(dy, dx);
      frame.moveX = frame.moveY = 0;
      frame.attack = false;
      if (kind === 'mash') { // walks straight in and never stops swinging
        frame.moveX = dx / d;
        frame.moveY = dy / d;
        frame.attack = true;
      } else if (kind === 'guard') { // stands, and swings at whatever comes into reach
        frame.attack = d < reach;
      } else if (kind === 'run') { // keeps away along the shore and never swings
        const r = magnitude(me.x, me.y) || 1;
        const out = r < config.arena.grassRadius - 3 * me.radius ? 1 : 0;
        const side = (me.x * dy - me.y * dx) > 0 ? -1 : 1;
        frame.moveX = -dx / d * 0.6 + out * me.x / r * 0.4 + side * -me.y / r * 0.7;
        frame.moveY = -dy / d * 0.6 + out * me.y / r * 0.4 + side * me.x / r * 0.7;
      }
      return frame;
    },
  };
}

// seat: { bot: level, style? } | { script: policy, skill: name } | { fixed: 'stand' | 'mash' | 'run' | 'guard' }
function controller(seat, state, id, config, seed) {
  if (seat.bot !== undefined) {
    const skill = skillOf(seat.bot, config);
    const style = { ...(seat.style ?? drawStyle(random(mix(seed ^ 0xa511e9b3)), config)), ...overrides };
    if (!seat.liveSelf) {
      const brain = createController(state, id, style, skill, config, seed);
      return { brain, frame: brain.frame, style };
    }
    // Only this tool pairs a live fighter with the delayed view.
    const brain = createBrain(state.fighters[id], state.fighters[1 - id].classId, style, skill, config, seed);
    return { ...delayed(brain, state.fighters[1 - id], skill), style };
  }
  const me = state.fighters[id], foe = state.fighters[1 - id];
  if (!seat.script) {
    const brain = fixed(seat.fixed, me, config);
    const view = {};
    return { brain, frame: (tick, limit) => brain.input(tick, limit, observe(foe, view)) };
  }
  const skill = scriptSkills[seat.skill];
  const brain = player(me, foe.classId, seat.script, skill, config, seed);
  return delayed(brain, foe, skill);
}

function delayed(brain, foe, skill) {
  const history = Array.from({ length: skill.reaction }, () => ({}));
  const first = observe(foe);
  function frame(tick, limit) {
    const view = history[tick % history.length];
    const input = brain.input(tick, limit, tick < history.length ? first : view);
    observe(foe, view);
    return input;
  }
  return { brain, frame };
}

function counters() {
  return {
    swings: 0, hits: 0, wild: 0, damage: 0, powered: 0, rolls: 0, through: 0, side: 0, away: 0, close: 0,
    unsafe: 0, within: 0, shore: 0, still: 0, turns: 0, ticks: 0, gap: 0, press: 0, spar: 0, reset: 0, rest: 0,
  };
}

export function fight({ config = CONFIG, classes = ['knight', 'barbarian'], seats, seed = 1, log, frames } = {}) {
  const state = createDuel({ fighters: classes.map(classId => ({ classId })) }, config);
  const { fighters, countdownLeft } = state;
  const limit = ticks(config.duel.timeLimit, config);
  const inputs = [neutralInput(), neutralInput()];
  const stats = [counters(), counters()];
  const players = seats.map((seat, i) => controller(seat, state, i, config, mix(seed ^ (i ? 0x9e3779b9 : 0))));
  const near = config.arena.grassRadius - 2 * config.fighter.radius;
  const wild = config.fighter.radius + 45;
  const heading = [null, null];
  const startX = [0, 0], startY = [0, 0];
  while (state.countdownLeft > 1) step(state, inputs, config);
  let tick = 0;
  while (!state.result && state.tick < countdownLeft + limit) {
    const d = magnitude(fighters[1].x - fighters[0].x, fighters[1].y - fighters[0].y);
    for (let i = 0; i < 2; i++) {
      const f = fighters[i];
      startX[i] = f.x;
      startY[i] = f.y;
      inputs[i] = players[i].frame(tick, limit);
      const s = stats[i];
      s.ticks++;
      s.gap += d;
      if (d <= config.kits[f.classId].swing.reach + 2 * f.radius) s.within++;
      if (magnitude(f.x, f.y) >= near) s.shore++;
      const { moveX, moveY } = inputs[i];
      if (!moveX && !moveY) s.still++;
      else {
        // A turn: the walking direction swings by more than a right angle from one tick to the next.
        const angle = Math.atan2(moveY, moveX);
        if (heading[i] !== null && Math.abs(wrap(angle - heading[i])) > Math.PI / 2) s.turns++;
        heading[i] = angle;
      }
      const plan = players[i].brain.plan;
      if (plan) s[plan]++;
    }
    frames?.(state, inputs, tick, players);
    const events = step(state, inputs, config);
    for (const e of events) {
      if (e.type === 'result' || e.type === 'fight') continue;
      const id = e.id ?? e.attackerId;
      const f = fighters[id], s = stats[id];
      const line = log && (message => log(`${(tick / config.tickRate).toFixed(2).padStart(6)} s  ${id} ${f.classId.padEnd(9)} ${message}`));
      if (e.type === 'swing') {
        s.swings++;
        const reach = config.kits[f.classId].swing.reach;
        if (d > reach + wild) s.wild++;
        line?.(`swings (the other is ${d.toFixed(0)} wu away)${players[id].brain.plan ? ' [' + players[id].brain.plan + ']' : ''}`);
      } else if (e.type === 'roll') {
        s.rolls++;
        // Use the start before this step moved the fighter, without clamping the landing to the shore.
        const distance = config.kits[f.classId].roll.distance;
        const end = magnitude(startX[id] + Math.cos(e.angle) * distance, startY[id] + Math.sin(e.angle) * distance);
        if (end > config.arena.grassRadius - config.computer.spacing.dry * f.radius + EPSILON) s.unsafe++;
        const purpose = players[id].brain.purpose;
        if (purpose) s[purpose]++;
        line?.(`rolls ${purpose ?? ''}`);
      } else if (e.type === 'hit') {
        s.hits++;
        s.damage += e.damage;
        if (e.power > 1) s.powered++;
        line?.(`hits for ${e.damage}: the other has ${e.targetHealth} health and ${e.targetArmor} armor left`);
      } else if (e.type === 'defeat') line?.(f.inWater ? 'falls into the water' : 'is knocked out');
    }
    tick++;
  }
  const { winnerId, reason } = state.result ?? timeResult(fighters);
  const seconds = (state.tick - countdownLeft) / config.tickRate;
  log?.(`${seconds.toFixed(2)} s: ${reason}, winner ${winnerId ?? 'none'}`);
  return { winnerId, reason, seconds, stats, styles: players.map(p => p.style) };
}

function total() {
  return { fights: 0, wins: 0, draws: 0, seconds: 0, water: 0, drowned: 0, timeouts: 0, bot: counters(), foe: counters() };
}

// The computer is `a`; every fight is played in both seats.
export function measure({ a, b, classA, classB, fights, seed, config = CONFIG, into = total() }) {
  for (let i = 0; i < fights; i++) {
    const swap = Boolean(i % 2);
    const result = fight({
      config, seed: mix(seed + Math.floor(i / 2)) ^ (swap ? 0x55555555 : 0),
      classes: swap ? [classB, classA] : [classA, classB], seats: swap ? [b, a] : [a, b],
    });
    const mine = Number(swap);
    into.fights++;
    into.seconds += result.seconds;
    if (result.winnerId === mine) into.wins++;
    else if (result.winnerId === null) into.draws++;
    if (result.reason === 'ringout') {
      if (result.winnerId === mine) into.water++;
      else into.drowned++;
    }
    if (result.reason === 'time' || (result.reason === 'draw' && result.seconds >= config.duel.timeLimit)) into.timeouts++;
    for (const key in into.bot) {
      into.bot[key] += result.stats[mine][key];
      into.foe[key] += result.stats[1 - mine][key];
    }
  }
  return into;
}

const pct = (x, digits = 0) => (100 * x).toFixed(digits).padStart(3) + '%';
const per = (x, n) => (x / n).toFixed(1);

export function line(label, t) {
  const b = t.bot;
  const seconds = b.ticks / CONFIG.tickRate;
  return `| ${label} | ${pct((t.wins + t.draws / 2) / t.fights, 2)} | ${(t.seconds / t.fights).toFixed(3)} s | ` +
    `${pct(b.swings ? b.hits / b.swings : 0)} | ${pct(b.swings ? b.wild / b.swings : 0, 2)} | ${per(b.swings * 60, seconds)} | ${pct(b.within / b.ticks, 2)} | ` +
    `${per(b.rolls, t.fights)} (${b.through}/${b.side}/${b.away}/${b.close}) | ${b.unsafe}/${b.rolls} | ${pct(b.shore / b.ticks)} | ` +
    `${pct(b.still / b.ticks)} | ${per(b.turns, seconds)} | ${(b.gap / b.ticks).toFixed(0)} | ` +
    `${pct(t.water / t.fights)} / ${pct(t.drowned / t.fights)} | ${t.timeouts}/${t.fights} | ` +
    `${pct(b.press / b.ticks)}/${pct(b.spar / b.ticks)}/${pct(b.reset / b.ticks)}/${pct(b.rest / b.ticks)} |`;
}

export const header = [
  '| Fights | Share | Length | Hits per swing | Wild swings | Swings a minute | Within reach + one body | Rolls a fight (through/side/away/close) | Unsafe rolls | At the shore | Standing | Turns a second | Mean gap | Wins / losses in the water | Timed out | Plans press/spar/reset/rest |',
  '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|',
].join('\n');

function crowdOf(count, seed) {
  return styles(count, seed);
}

function main() {
  const { values: v } = parseArgs({ options: {
    fights: { type: 'string' }, seed: { type: 'string' }, levels: { type: 'string' }, styles: { type: 'string' },
    fixed: { type: 'boolean' }, mirror: { type: 'boolean' }, champions: { type: 'boolean' },
    trace: { type: 'string' }, level: { type: 'string' }, match: { type: 'string' }, against: { type: 'string' },
    'live-self': { type: 'boolean' }, skills: { type: 'string' }, set: { type: 'string' },
  } });
  for (const pair of (v.set ?? '').split(',').filter(Boolean)) {
    const [habit, value] = pair.split('=');
    overrides[habit] = Number(value);
  }
  const bot = level => ({ bot: level, liveSelf: v['live-self'] });
  const seed = Number(v.seed ?? 1);
  const fights = Number(v.fights ?? 40);
  const levels = (v.levels ?? CONFIG.computer.levels.map((_, i) => i + 1).join(',')).split(',').map(Number);
  const crowd = crowdOf(Number(v.styles ?? 12), 7);
  const names = (v.skills ?? Object.keys(scriptSkills).join(',')).split(',');

  if (v.trace !== undefined) {
    const classes = (v.match ?? 'knight,barbarian').split(',');
    const [kind, skill = 'novice', index = '0'] = (v.against ?? 'crowd:novice:0').split(':');
    const other = kind === 'bot' ? bot(Number(skill)) : kind === 'crowd' ? { script: crowd[Number(index)], skill }
      : { fixed: kind };
    fight({ classes, seats: [bot(Number(v.level ?? 2)), other], seed: Number(v.trace), log: console.log });
    return;
  }
  console.log(header);
  if (v.fixed) {
    for (const level of levels) {
      for (const kind of ['stand', 'mash', 'run', 'guard']) {
        for (const classA of classIds) {
          const t = total();
          for (const classB of classIds) {
            measure({ a: bot(level), b: { fixed: kind }, classA, classB, fights, seed, into: t });
          }
          console.log(line(`level ${level} ${classA} against ${kind}`, t));
        }
      }
    }
    return;
  }
  if (v.mirror) {
    for (const level of levels) {
      for (const classA of classIds) for (const classB of classIds) {
        const t = measure({ a: bot(level), b: bot(level), classA, classB, fights: fights * 4, seed });
        console.log(line(`level ${level} ${classA} against itself as ${classB}`, t));
      }
    }
    return;
  }
  const champions = v.champions && JSON.parse(readFileSync(new URL('./balance/champions.json', import.meta.url), 'utf8'));
  for (const level of levels) {
    for (const skill of names) {
      for (const classA of classIds) {
        const t = total();
        for (const classB of classIds) {
          const scripts = champions ? champions.levels[skill === 'slower' ? 'novice' : skill][classB].slice(0, 12) : crowd;
          for (const script of scripts) {
            measure({ a: bot(level), b: { script, skill }, classA, classB, fights, seed, into: t });
          }
        }
        console.log(line(`level ${level} ${classA} against ${champions ? 'champions' : 'the crowd'} at ${skill}`, t));
      }
    }
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main();
