import { CONFIG } from '../src/config.js';
import { PATHS, PROTOCOL_VERSION } from '../src/net/protocol.js';
import { regionOf } from './region.js';

const day = new Set(['/og.jpg', '/favicon.svg', '/favicon.ico', '/favicon-96x96.png', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png', '/site.webmanifest']);
const hour = new Set(['/robots.txt', '/sitemap.xml', '/llms.txt']);
const aliases = { '/index.html': '/', '/about/': '/about', '/about.html': '/about' };
// A search engine's proof that the owner controls the site. It names both the address and the text,
// and it checks them again from time to time, so the answer stays for as long as the site is listed.
const proofs = { '/google31e2bfc716e8017b.html': 'google-site-verification: google31e2bfc716e8017b.html' };
const missing = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Page not found | Capy Duel</title></head>
<body><h1>Page not found</h1><a href="/">Play Capy Duel</a></body></html>`;

const security = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), accelerometer=(), gyroscope=(), magnetometer=(), browsing-topics=()',
};

function policy(hashes, local, game) {
  const rules = ["default-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"];
  if (hashes) {
    for (const tag of ['script', 'style']) rules.push(`${tag}-src ` + hashes[tag].map(h => `'${h}'`).join(' '));
    rules.push("img-src 'self' data:", 'font-src data:', "manifest-src 'self'");
    if (game) {
      const dev = local ? ' ws://localhost:* ws://127.0.0.1:*' : '';
      rules.push(`connect-src 'self' wss://${CONFIG.net.host}${dev}`);
    }
  }
  return rules.join('; ');
}

// `wrangler dev` rewrites the origin of its own address to the first route's host with the scheme
// http, so the site's two hosts are accepted under both schemes.
function allowedOrigin(origin) {
  if (origin === null || origin === 'null' || origin.startsWith('file://')) return true;
  const site = /^https?:\/\/(?:www\.)?(.+)$/.exec(origin);
  if (site && site[1] === CONFIG.net.host) return true;
  const local = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::(\d+))?$/.exec(origin);
  return !!local && (local[1] === undefined || Number(local[1]) <= 65535);
}

async function rateLimited(request, env, path) {
  const ip = request.headers.get('CF-Connecting-IP');
  const limiter = path === PATHS.newRoom ? env.NEW_ARENA : path === PATHS.queue ? env.JOIN_QUEUE : env.JOIN_ARENA;
  return !!(ip && limiter && !(await limiter.limit({ key: ip })).success);
}

function pageEncoding(request) {
  // At the edge the header may have been rewritten. Prefer the browser's original list, even when empty.
  const accept = request.cf?.clientAcceptEncoding ?? request.headers.get('Accept-Encoding') ?? '';
  let gzip = false;
  for (const item of accept.toLowerCase().split(',')) {
    const match = /^(br|gzip|x-gzip)(?:\s*;\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?$/.exec(item.trim());
    if (!match || Number(match[2]) === 0) continue;
    if (match[1] === 'br') return 'br';
    gzip = true;
  }
  return gzip ? 'gzip' : null;
}

async function htmlAsset(request, env, url, game) {
  const encoding = pageEncoding(request);
  if (encoding) {
    url.pathname = (game ? '/index.html' : '/about.html') + (encoding === 'br' ? '.br' : '.gz');
    const asset = await env.ASSETS.fetch(new Request(url, request));
    if (asset.status !== 404) {
      // These bytes are already compressed. Keep the selected file's ETag and skip runtime compression.
      const response = new Response(asset.body, {
        status: asset.status, statusText: asset.statusText, headers: asset.headers, encodeBody: 'manual',
      });
      response.headers.set('Content-Encoding', encoding);
      return response;
    }
  }
  url.pathname = game ? '/' : '/about';
  const asset = await env.ASSETS.fetch(new Request(url, request));
  return new Response(asset.body, asset);
}

async function page(request, env, url, hashes) {
  const path = url.pathname;
  const invite = path.startsWith(PATHS.invite);
  const game = invite || path === '/';
  const guide = path === '/about';
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  // Only public paths may select the HTML files. Their compressed variants and site.json are private.
  if (game || guide) {
    const response = await htmlAsset(request, env, url, game);
    if (response.status !== 404) {
      if (invite) response.headers.set('X-Robots-Tag', 'noindex, follow');
      response.headers.set('Content-Type', 'text/html; charset=utf-8');
      response.headers.set('Vary', 'Accept-Encoding');
      response.headers.set('Content-Security-Policy', policy(game ? hashes.game : hashes.about, local, game));
      // no-transform: edge rewrites such as an analytics script would break the policy's hashes.
      response.headers.set('Cache-Control', 'no-cache, no-transform');
      return response;
    }
  } else if (day.has(path) || hour.has(path)) {
    const asset = await env.ASSETS.fetch(request);
    if (asset.status !== 404) {
      const response = new Response(asset.body, asset);
      response.headers.set('Cache-Control', day.has(path) ? 'public, max-age=86400' : 'public, max-age=3600');
      return response;
    }
  } else if (Object.hasOwn(proofs, path)) {
    return new Response(proofs[path], { headers: {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Security-Policy': policy(),
    } });
  }
  return new Response(missing, { status: 404, headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache, no-transform',
    'X-Robots-Tag': 'noindex', 'Content-Security-Policy': policy(),
  } });
}

async function route(request, env, url, real, hashes, socket, ctx) {
  const path = url.pathname;
  const upgrade = request.headers.get('Upgrade')?.toLowerCase() === 'websocket';
  // One address per page, reached in one hop: https, no www, and the canonical spelling of the path.
  const moved = real && (url.protocol === 'http:' || url.hostname !== CONFIG.net.host) && !(upgrade && path.startsWith('/api/'));
  const alias = Object.hasOwn(aliases, path) && (request.method === 'GET' || request.method === 'HEAD') ? aliases[path] : null;
  if (moved || alias) {
    const target = new URL(url);
    if (moved) {
      target.protocol = 'https:';
      target.host = CONFIG.net.host;
    }
    if (Object.hasOwn(aliases, path)) target.pathname = aliases[path];
    return new Response(null, { status: 301, headers: { Location: target.href } });
  }
  if (path === PATHS.queue || path.startsWith(PATHS.room)) {
    if (request.method !== 'GET' || !upgrade) return new Response('WebSocket required', { status: 426 });
    if (!allowedOrigin(request.headers.get('Origin'))) return new Response('Forbidden', { status: 403 });
    if (await rateLimited(request, env, path)) return new Response('Too many requests', { status: 429 });
    return socket(request, env, path, ctx);
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  if (path === PATHS.health) {
    return Response.json({ ok: true, v: PROTOCOL_VERSION, cv: CONFIG.version, region: regionOf(request.cf) });
  }
  return page(request, env, url, hashes);
}

export function createSite(hashes, socket) {
  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      const real = url.hostname === CONFIG.net.host || url.hostname === 'www.' + CONFIG.net.host;
      const result = await route(request, env, url, real, hashes, socket, ctx);
      // An upstream upgrade has immutable headers. Preserve the WebSocket in the response init.
      const response = request.method === 'HEAD' || result.webSocket
        ? new Response(null, result) : result;
      for (const [key, value] of Object.entries(security)) response.headers.set(key, value);
      if (real && url.protocol === 'https:') {
        response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      }
      return response;
    },
  };
}
