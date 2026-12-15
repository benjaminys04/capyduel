#!/usr/bin/env node
// Builds one self-contained HTML page from src/ (SPEC.md section 5).
//   node tools/build.mjs                         -> capy-duel-demo.html and dist/index.html (the same bytes)
//   import { buildPage } from './build.mjs'      -> build any entry (preview harnesses)
// The page needs no build step and no server. Training makes no network request; the online modes open one
// WebSocket to the game server (SPEC.md 9.1).
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FONT_FILE = 'node_modules/@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2';
const FONT_NOTICE =
  'Embedded font: Fredoka. Copyright 2016 The Fredoka Project Authors. ' +
  'Licensed under the SIL Open Font License, Version 1.1 (the licence text ships inside the font data).';

const abs = (p) => (path.isAbsolute(p) ? p : path.join(ROOT, p));

async function readOptional(file) {
  try {
    return await readFile(abs(file), 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return '';
    throw err;
  }
}

function replaceOnce(html, marker, value) {
  const count = html.split(marker).length - 1;
  if (count !== 1) throw new Error(`template marker ${marker} must appear exactly once (found ${count})`);
  return html.replace(marker, () => value);
}

// Anything that would make the page load a second file or reach the network.
export function findExternalReferences(html) {
  const problems = [];
  const patterns = [
    [/<(?:script|img|iframe|audio|video|source|embed|object)\b[^>]*\bsrc\s*=\s*["']?(?!data:)[^"'\s>]+/gi, 'src attribute'],
    [/<link\b[^>]*\bhref\s*=\s*["']?(?!data:)[^"'\s>]+/gi, 'link href'],
    [/url\(\s*["']?(?!data:|#)[^)"']+/gi, 'css url()'],
    [/@import\b/gi, 'css @import'],
  ];
  for (const [re, what] of patterns) {
    for (const m of html.matchAll(re)) problems.push(`${what}: ${m[0].slice(0, 100)}`);
  }
  return problems;
}

export async function buildPage({
  entry = 'src/client/main.js',
  template = 'src/client/index.template.html',
  css = ['src/client/ui.css', 'src/client/touch.css'], // one file or a list; a file that does not exist adds nothing
  out = 'capy-duel-demo.html',
  title = 'Capy Duel',
  define = {},
  config = null,
  alias = {},
  copies = [],
} = {}) {
  // Module redirects. `config` swaps src/config.js for another module that exports CONFIG (SPEC test D14c);
  // `alias` maps any other source file to a stand-in ({ 'src/client/screens.js': 'drafts/screens.js' }).
  // The stand-in itself may still import the file it replaces.
  const redirects = new Map();
  if (config) redirects.set(abs('src/config.js'), abs(config));
  for (const [from, to] of Object.entries(alias)) redirects.set(abs(from), abs(to));
  const plugins = redirects.size
    ? [
        {
          name: 'redirect-modules',
          setup(b) {
            b.onResolve({ filter: /\.js$/ }, (args) => {
              if (args.kind === 'entry-point' || !args.resolveDir) return null;
              const to = redirects.get(path.resolve(args.resolveDir, args.path));
              return to && args.importer !== to ? { path: to } : null;
            });
          },
        },
      ]
    : [];
  const result = await build({
    plugins,
    absWorkingDir: ROOT,
    entryPoints: [abs(entry)],
    bundle: true,
    format: 'iife',
    target: ['es2020'],
    charset: 'utf8',
    minify: false,
    legalComments: 'none',
    write: false,
    logLevel: 'warning',
    define,
  });
  // Keep the HTML parser from ending the inline script early.
  const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

  const [tpl, sheets, font] = await Promise.all([
    readFile(abs(template), 'utf8'),
    Promise.all([].concat(css).map(readOptional)),
    readFile(abs(FONT_FILE)),
  ]);
  const cssText = sheets.filter(Boolean).join('\n');
  const fontFace =
    '@font-face{font-family:"Fredoka";font-style:normal;font-weight:300 700;font-display:block;' +
    `src:url(data:font/woff2;base64,${font.toString('base64')}) format("woff2");}`;

  let html = tpl;
  html = replaceOnce(html, '%TITLE%', title);
  html = replaceOnce(html, '<!--%NOTICE%-->', `<!-- ${FONT_NOTICE} -->`);
  html = replaceOnce(html, '/*%FONT%*/', fontFace);
  html = replaceOnce(html, '/*%CSS%*/', cssText);
  html = replaceOnce(html, '/*%JS%*/', js);

  const external = findExternalReferences(html);
  if (external.length) throw new Error('the page references external resources:\n  ' + external.join('\n  '));

  await writeFile(abs(out), html);
  // `copies`: more places to write the same bytes (the site folder gets the page as index.html).
  for (const copy of copies) {
    await mkdir(path.dirname(abs(copy)), { recursive: true });
    await writeFile(abs(copy), html);
  }
  return {
    out: abs(out),
    bytes: Buffer.byteLength(html),
    sha256: createHash('sha256').update(html).digest('hex').slice(0, 16),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
  const options = {};
  if (flag('config')) options.config = flag('config');
  if (flag('out')) options.out = flag('out');
  // --alias src/render/capybara.js=drafts/capybara.js[,from=to ...]: build with stand-in source files
  if (flag('alias')) options.alias = Object.fromEntries(flag('alias').split(',').map((pair) => pair.split('=')));
  // The plain build is also what capyduel.com serves.
  const site = !flag('config') && !flag('out') && !flag('alias');
  if (site) options.copies = ['dist/index.html'];
  const info = await buildPage(options);
  if (site) await writeFile(abs('dist/robots.txt'), 'User-agent: *\nAllow: /\n');
  console.log(`built ${path.relative(ROOT, info.out)}${site ? ' and dist/index.html' : ''}  ${(info.bytes / 1024).toFixed(1)} KB  sha256 ${info.sha256}`);
}
