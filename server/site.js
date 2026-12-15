import { CONFIG } from '../src/config.js';
import { PATHS, PROTOCOL_VERSION } from '../src/net/protocol.js';

const day = new Set(['/og.jpg', '/favicon.svg', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png', '/site.webmanifest']);
const hour = new Set(['/robots.txt', '/sitemap.xml', '/llms.txt']);
const aliases = { '/index.html': '/', '/about/': '/about', '/about.html': '/about' };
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

async function page(request, env, url, hashes) {
  const path = url.pathname;
  const invite = path.startsWith(PATHS.invite);
  const game = invite || path === '/';
  const guide = path === '/about';
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (invite) {
    url.pathname = '/';
    request = new Request(url, request);
  }
  // Only serve public build outputs. In particular, site.json is a Worker input.
  if (game || guide || day.has(path) || hour.has(path)) {
    const asset = await env.ASSETS.fetch(request);
    if (asset.status !== 404) {
      const response = new Response(asset.body, asset);
      if (invite) response.headers.set('X-Robots-Tag', 'noindex, follow');
      if (game || guide) {
        response.headers.set('Content-Security-Policy', policy(game ? hashes.game : hashes.about, local, game));
        // no-transform: the page must arrive byte for byte. Its policy allows scripts and styles by hash, and an
        // edge that rewrites HTML (to add an analytics script, say) would otherwise change what a browser gets.
        response.headers.set('Cache-Control', 'no-cache, no-transform');
      } else {
        response.headers.set('Cache-Control', day.has(path) ? 'public, max-age=86400' : 'public, max-age=3600');
      }
      return response;
    }
  }
  return new Response(missing, { status: 404, headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache, no-transform',
    'X-Robots-Tag': 'noindex', 'Content-Security-Policy': policy(),
  } });
}

async function route(request, env, url, real, hashes, socket) {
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
    return socket(request, env, path);
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  if (path === PATHS.health) return Response.json({ ok: true, v: PROTOCOL_VERSION, cv: CONFIG.version });
  return page(request, env, url, hashes);
}

export function createSite(hashes, socket) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      const real = url.hostname === CONFIG.net.host || url.hostname === 'www.' + CONFIG.net.host;
      const result = await route(request, env, url, real, hashes, socket);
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
