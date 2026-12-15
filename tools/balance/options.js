import { parseArgs } from 'node:util';
import { availableParallelism } from 'node:os';
import { CONFIG } from '../../src/config.js';
import { skills } from './player.js';

function integer(text, min = 0) {
  const n = Number(text);
  if (!text.trim() || !Number.isSafeInteger(n) || n < min || n > 0xffffffff) {
    throw new Error(`Expected an integer in [${min}, 4294967295], got "${text}"`);
  }
  return n;
}

export function settings(sets, base = CONFIG) {
  const config = structuredClone(base);
  for (const assignment of sets) {
    const [path, value, extra] = assignment.split('=');
    const keys = path.split('.');
    const last = keys.pop();
    let obj = config;
    for (const key of keys) {
      if (obj == null || !Object.hasOwn(obj, key)) throw new Error('Unknown path ' + path);
      obj = obj[key];
    }
    const number = Number(value);
    if (keys[0] === 'classes' || last === 'classes') throw new Error('Class stats are locked');
    if (!value?.trim() || extra !== undefined || !obj || !Object.hasOwn(obj, last) || last === 'length') {
      throw new Error('Invalid assignment ' + assignment);
    }
    if (last === 'combo' && value === 'null') obj[last] = null;
    else if (typeof obj[last] === 'number' && Number.isFinite(number)) {
      if (number < 0 && !['x', 'y', 'aim'].includes(last)) throw new Error('Negative value ' + assignment);
      if (last === 'moveFactor' && number > 1) throw new Error('Expected moveFactor in [0, 1] at ' + assignment);
      if (['tickRate', 'hits'].includes(last) && (!Number.isSafeInteger(number) || !number)) {
        throw new Error('Expected positive integer ' + assignment);
      }
      obj[last] = number;
    } else throw new Error('Expected a numeric config field or combo=null at ' + assignment);
  }
  return config;
}

export function options(args) {
  const string = { type: 'string' };
  const flag = { type: 'boolean' };
  const many = { ...string, multiple: true, default: [] };
  const { values: v } = parseArgs({ args, options: {
    set: many, sweep: many, name: string, seed: string, workers: string, level: string,
    fights: string, policies: string, save: string, quick: flag, research: flag,
    fight: string, match: string, help: flag,
    crowd: flag, pool: flag, styles: string, 'with-runs': flag,
  } });
  if (v.crowd && v.pool) throw new Error('Choose either --crowd or --pool');
  if (v.styles !== undefined && !v.crowd) throw new Error('--styles requires --crowd');
  if (v['with-runs'] && !v.pool) throw new Error('--with-runs requires --pool');
  if (v.crowd || v.pool) {
    const mode = v.crowd ? '--crowd' : '--pool';
    for (const option of ['sweep', 'fight', 'policies', 'research', 'match', 'save']) {
      if (option === 'sweep' ? v.sweep.length : v[option] !== undefined) {
        throw new Error(`${mode} cannot be used with --${option}`);
      }
    }
    if (v.crowd) v.styles = integer(v.styles ?? '20', 1);
  }
  const name = v.name ?? 'default';
  if (!/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(name)) throw new Error('Invalid report name');
  if (v.level !== undefined && !Object.hasOwn(skills, v.level)) throw new Error('Unknown skill level');
  if (v.sweep.length > 2) throw new Error('Use at most two sweep paths');
  if (v.research && v.policies) throw new Error('Choose either --research or --policies');
  if (v.fight !== undefined && v.sweep.length) throw new Error('Replay one config at a time');
  let cells = [[]];
  const paths = new Set();
  for (const sweep of v.sweep) {
    const [path, values, extra] = sweep.split('=');
    if (!values || extra !== undefined || paths.has(path)) throw new Error('Invalid sweep ' + sweep);
    paths.add(path);
    cells = cells.flatMap(cell => values.split(',').map(n => [...cell, path + '=' + n]));
  }
  const defaults = v.crowd ? 64 : v.pool ? 128 : 4000;
  return {
    ...v, name, cells: cells.map(changes => ({ changes, config: settings([...v.set, ...changes]) })),
    levels: v.level ? [v.level] : Object.keys(skills),
    seed: integer(v.seed ?? '1'), fight: v.fight === undefined ? undefined : integer(v.fight),
    workers: integer(v.workers ?? String(availableParallelism()), 1),
    fights: integer(v.fights ?? String(v.quick ? defaults / 2 : defaults), v.crowd || v.pool ? 2 : 1),
  };
}
