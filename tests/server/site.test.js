import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONFIG } from '../../src/config.js';
import { PROTOCOL_VERSION } from '../../src/net/protocol.js';
import { createSite } from '../../server/site.js';

const config = JSON.parse(readFileSync(new URL('../../wrangler.jsonc', import.meta.url)));
const site = createSite({
  game: { script: ['sha256-ld', 'sha256-check', 'sha256-bundle'], style: ['sha256-main'] },
  about: { script: ['sha256-faq'], style: ['sha256-guide'] },
}, (req, env, path) => new Response('socket ' + path));

const ASSETS = {
  async fetch(request) {
    const path = new URL(request.url).pathname;
    const headers = { ETag: '"build"' };
    if (request.headers.get('If-None-Match') === headers.ETag) return new Response(null, { status: 304, headers });
    if (path === '/' || path === '/about') headers['Content-Type'] = 'text/html';
    return new Response(path, { headers });
  },
};
const root = 'https://capyduel.com';
const local = 'http://127.0.0.1:8799';
const socket = { Upgrade: 'websocket', 'CF-Connecting-IP': '192.0.2.4' };

async function check(url, status, init = {}, env = { ASSETS }) {
  const response = await site.fetch(new Request(url, init), env);
  assert.equal(response.status, status, url);
  const get = key => response.headers.get(key);
  assert.equal(get('Strict-Transport-Security'), /^https:\/\/(www\.)?capyduel\.com\//.test(url) ? 'max-age=31536000; includeSubDomains' : null);
  assert.equal(get('X-Content-Type-Options'), 'nosniff');
  assert.equal(get('Referrer-Policy'), 'strict-origin-when-cross-origin');
  assert.equal(get('X-Frame-Options'), 'DENY');
  assert.equal(get('Cross-Origin-Opener-Policy'), 'same-origin');
  assert.equal(get('Permissions-Policy'), 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), accelerometer=(), gyroscope=(), magnetometer=(), browsing-topics=()');
  assert.equal(get('Set-Cookie'), null);
  if (init.method === 'HEAD') assert.equal(response.body, null);
  if (!get('Content-Type')?.includes('text/html') && status !== 304) assert.equal(get('Content-Security-Policy'), null);
  return response;
}

test('Worker first, single-hop permanent redirects on both hosts and both schemes, local exceptions', async () => {
  assert.equal(config.assets.run_worker_first, true);
  for (const origin of ['http://capyduel.com', 'http://www.capyduel.com', 'https://www.capyduel.com']) {
    for (const path of ['/', '/about', '/r/ABCDE?x=a%20b&y=%2F', '/api/health', '//other.example/hi?q=42']) {
      const response = await check(origin + path, 301);
      assert.equal(response.headers.get('Location'), root + path);
    }
  }
  for (const origin of [local, 'http://localhost:8787', 'https://localhost:8787', root]) {
    assert.equal((await check(origin + '/', 200)).headers.get('Location'), null);
  }
});

test('other spellings of a page go to its one address, keeping the query, on the site and locally', async () => {
  for (const origin of [root, local]) {
    for (const [from, to] of [['/index.html', '/'], ['/about/', '/about'], ['/about.html', '/about']]) {
      const response = await check(origin + from + '?a=1', 301);
      assert.equal(response.headers.get('Location'), origin + to + '?a=1');
    }
  }
  // A wrong spelling on the wrong host or scheme still takes one hop.
  assert.equal((await check('http://www.capyduel.com/about/?a=1', 301)).headers.get('Location'), root + '/about?a=1');
  assert.equal((await check('https://www.capyduel.com/index.html', 301)).headers.get('Location'), root + '/');
  // Only GET and HEAD: another method is refused before any redirect.
  await check(root + '/about/', 405, { method: 'POST' });
});

const base = "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const resources = "img-src 'self' data:; font-src data:; manifest-src 'self'";
const game = `${base}; script-src 'sha256-ld' 'sha256-check' 'sha256-bundle'; style-src 'sha256-main'; ${resources}; connect-src 'self' wss://capyduel.com`;
const guide = `${base}; script-src 'sha256-faq'; style-src 'sha256-guide'; ${resources}`;

test('game, invitations and guide use their own exact CSP, cache and index settings, including HEAD and ETag revalidation', async () => {
  for (const origin of [root, local, 'http://localhost:8787']) {
    for (const path of ['/', '/r/ABCDE', '/r/bad/code?name=hi', '/about']) {
      for (const init of [{}, { method: 'HEAD' }, { headers: { 'If-None-Match': '"build"' } }]) {
        const response = await check(origin + path, init.headers ? 304 : 200, init);
        const csp = path === '/about' ? guide : game + (origin === root ? '' : ' ws://localhost:* ws://127.0.0.1:*');
        assert.equal(response.headers.get('Content-Security-Policy'), csp);
        assert.equal(response.headers.get('X-Robots-Tag'), path.startsWith('/r/') ? 'noindex, follow' : null);
        assert.equal(response.headers.get('Cache-Control'), 'no-cache, no-transform');
        assert.equal(response.headers.get('ETag'), '"build"');
        if (response.status === 200 && !init.method) assert.equal(await response.text(), path === '/about' ? path : '/');
      }
    }
  }
});

test('icons, preview and manifest cache for a day, crawler resources for an hour', async () => {
  const day = ['favicon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'og.jpg', 'site.webmanifest'];
  const hour = ['robots.txt', 'sitemap.xml', 'llms.txt'];
  for (const asset of [...day, ...hour]) {
    for (const method of ['GET', 'HEAD']) {
      const response = await check(root + '/' + asset, 200, { method });
      assert.equal(response.headers.get('Cache-Control'), 'public, max-age=' + (day.includes(asset) ? 86400 : 3600));
      assert.equal(response.headers.get('ETag'), '"build"');
    }
  }
});

test('unknown paths and missing assets get a real noindex 404 with a link home', async () => {
  for (const path of ['/missing', '/api/other', '/site.json', '/about']) {
    const env = path === '/about' ? { ASSETS: { fetch: () => new Response(null, { status: 404 }) } } : { ASSETS };
    const response = await check(root + path, 404, {}, env);
    assert.equal(response.headers.get('Content-Security-Policy'), base);
    assert.equal(response.headers.get('X-Robots-Tag'), 'noindex');
    assert.equal(response.headers.get('Cache-Control'), 'no-cache, no-transform');
    const html = await response.text();
    assert.match(html, /<meta name="robots" content="noindex">/);
    assert.match(html, /<a href="\/">/);
    await check(root + path, 404, { method: 'HEAD' }, env);
  }
});

test('health JSON and methods', async () => {
  const response = await check(root + '/api/health', 200);
  assert.equal(response.headers.get('Content-Type'), 'application/json');
  assert.deepEqual(await response.json(), { ok: true, v: PROTOCOL_VERSION, cv: CONFIG.version });
  await check(root + '/api/health', 200, { method: 'HEAD' });
  for (const path of ['/', '/about', '/r/ABCDE', '/og.jpg', '/missing', '/api/health']) {
    for (const method of ['POST', 'OPTIONS', 'PUT', 'DELETE']) {
      const error = await check(root + path, 405, { method });
      assert.equal(error.headers.get('Allow'), 'GET, HEAD');
    }
  }
});

const sockets = ['/api/room/new', '/api/queue', '/api/room/ABCDE'];
test('existing API upgrades skip redirects, file and local origins still work, non-upgrades and bad origins fail', async () => {
  for (const path of sockets) {
    for (const origin of ['http://capyduel.com', 'https://www.capyduel.com', 'http://www.capyduel.com', root, local]) {
      const response = await check(origin + path, 200, { headers: socket });
      assert.equal(await response.text(), 'socket ' + path);
    }
    for (const Origin of ['null', 'file:///demo.html', local, 'http://localhost:8787', root, 'https://www.capyduel.com']) {
      await check(root + path, 200, { headers: { ...socket, Origin } });
    }
    await check(root + path, 426);
    await check(root + path, 426, { method: 'POST', headers: socket });
    await check(root + path, 403, { headers: { ...socket, Origin: 'https://capyduel.com.example' } });
  }
  await check('http://www.capyduel.com/about', 301, { headers: socket });
});

test('distinct one-minute IP limits precede socket dispatch, optional binding and missing IP pass through', async () => {
  assert.equal(new Set(config.ratelimits.map(r => r.namespace_id)).size, 3);
  const env = {};
  for (const { name, simple } of config.ratelimits) {
    assert.equal(simple.period, 60);
    const counts = new Map();
    env[name] = { async limit({ key }) {
      assert.ok(['192.0.2.4', '192.0.2.5'].includes(key));
      counts.set(key, (counts.get(key) || 0) + 1);
      return { success: counts.get(key) <= simple.limit };
    } };
  }
  for (const [i, path] of sockets.entries()) {
    const url = root + path;
    const init = { headers: socket };
    await check(url, 403, { headers: { ...socket, Origin: 'https://example.org' } }, env);
    for (let n = 0; n < [20, 30, 60][i]; n++) await check(url, 200, init, env);
    await check(url, 429, init, env);
    await check(url, 200, { headers: { ...socket, 'CF-Connecting-IP': '192.0.2.5' } }, env);
    await check(url, 200, { headers: { Upgrade: 'websocket' } }, env);
    await check(url, 200, init, {});
  }
});
