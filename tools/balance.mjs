import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { existsSync } from 'node:fs';
import { options } from './balance/options.js';
import { pool } from './balance/worker.js';
import { search } from './balance/search.js';
import { crowd } from './balance/crowd.js';
import { poolMeasure } from './balance/pool.js';
import { measureReport, replay, report, sweep } from './balance/report.js';
import { isDeepStrictEqual } from 'node:util';

async function save(path, value) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(value, null, 2) + '\n');
}

function select(saved, config) {
  if (!saved) return;
  if (saved.groups) return saved;
  if (saved.policies?.groups) return saved.policies;
  const matches = Array.isArray(saved) ? saved : saved.rows?.map(r => r.policies);
  const selected = matches?.find(p => isDeepStrictEqual(p.config, config));
  if (selected) return selected;
  throw new Error('Supply a policies.json file or a sweep containing the selected configuration');
}

async function measure(root, opts, run) {
  const mode = opts.crowd ? 'crowd' : 'pool';
  const evaluate = opts.crowd ? crowd : poolMeasure;
  const { seed, fights, set: sets, cells: [{ config }] } = opts;
  const result = await evaluate({ ...opts, config, run });
  const data = { mode, sets, seed, fights, config, withRuns: !!opts['with-runs'], ...result };
  data.markdown = measureReport(data);
  await save(`${root}/${mode}.json`, data);
  await writeFile(`${root}/${mode}.md`, data.markdown);
  console.log(data.markdown);
}

async function main(opts) {
  const root = 'out/balance/' + opts.name;
  if (opts.sweep.length && !opts.research && !opts.policies) {
    opts.policies = [root, 'out/balance/default', 'out/balance/first']
      .map(dir => dir + '/policies.json').find(path => existsSync(path));
    if (!opts.policies) throw new Error('No saved policies found. Supply --policies or --research');
  }
  const saved = opts.policies && JSON.parse(await readFile(opts.policies, 'utf8'));
  if (opts.fight !== undefined) {
    return replay(opts, select(saved, opts.cells[0].config));
  }
  const workers = pool(opts.workers);
  const rows = [];
  try {
    if (opts.crowd || opts.pool) return await measure(root, opts, workers.run);
    for (const [i, cell] of opts.cells.entries()) {
      const dir = opts.sweep.length ? root + '/cell-' + (i + 1) : root;
      console.log(`${dir} · ${opts.workers} workers · seed ${opts.seed} · ${cell.changes.join(' ')}`);
      const policies = select(saved, cell.config) ?? await search({ ...opts, ...cell, run: workers.run });
      await save(dir + '/policies.json', policies);
      if (opts.save && !opts.sweep.length) await save(opts.save, policies);
      const row = await report(opts, cell, policies, workers.run, dir);
      await save(dir + '/report.json', row);
      await writeFile(dir + '/report.md', row.markdown);
      if (!opts.sweep.length) console.log(row.markdown);
      rows.push(row);
    }
    if (opts.sweep.length) {
      const markdown = sweep(opts, rows);
      await writeFile(root + '/report.md', markdown);
      await save(root + '/report.json', { markdown, rows });
      if (opts.save) await save(opts.save, opts.research ? rows.map(r => r.policies) : rows[0].policies);
      console.log(markdown);
    }
  } finally {
    await workers.close();
  }
}

const opts = options(process.argv.slice(2));
if (opts.help) console.log(`node tools/balance.mjs [--quick] [--name ID] [--seed N] [--workers N] [--fights N]
  [--level novice|average|expert] [--set path=value ...] [--save file.json]
  [--policies file.json] [--sweep path=a,b,c ...] [--research]
  [--fight seed] [--match knight,barbarian]
N fights per ordered row. Sweeps reuse --policies unless --research is set.
Without a path, sweeps look in the named run, then default and first.
Replay defaults to average, Knight first, and the starting policy without --policies.

node tools/balance.mjs --crowd [--styles N]   All pairs of N styles including baseline (20 styles, 64 fights per pair)
node tools/balance.mjs --pool [--with-runs]  Baseline and champions (128 fights per pair)
  --with-runs adds the top two cross scripts per class from each local policies.json.
Both modes accept --name ID, --seed N, --workers N, --level novice|average|expert,
  --set path=value (repeatable), --quick (halve default fights), --fights N (override).
Fights per pair include both seat orders. Use an even N for equal seats (minimum 2).`);
else await main(opts);
