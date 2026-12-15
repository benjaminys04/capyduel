import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { buildPage, ROOT } from '../../tools/build.mjs';

test('two site builds produce identical HTML, Brotli and gzip files that decode to the original pages', async t => {
  const scratch = path.join(ROOT, 'out', 'latA');
  await mkdir(scratch, { recursive: true });
  const dir = await mkdtemp(path.join(scratch, 'build-'));
  t.after(() => rm(dir, { recursive: true }));

  async function build(name) {
    const siteDir = path.join(dir, name);
    await buildPage({ siteDir, out: path.join(dir, name + '.html') });
    const files = {};
    for (const page of ['index.html', 'about.html']) {
      for (const suffix of ['', '.br', '.gz']) {
        files[page + suffix] = await readFile(path.join(siteDir, page + suffix));
      }
      assert.deepEqual(brotliDecompressSync(files[page + '.br']), files[page]);
      assert.deepEqual(gunzipSync(files[page + '.gz']), files[page]);
    }
    assert.ok(files['index.html.br'].length < 110_000, 'Brotli game page must be under 110,000 bytes');
    return files;
  }

  assert.deepEqual(await build('first'), await build('second'));
});
