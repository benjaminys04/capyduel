import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { buildPage, findExternalReferences, ROOT } from '../../tools/build.mjs';
import { iconLinks, logoBackground } from '../../tools/site.mjs';
import { CONFIG } from '../../src/config.js';
import { CONFIG as ALT } from '../fixtures/alt-config.js';

const home = 'https://capyduel.com/';
const dir = path.join(ROOT, 'out', 'test-site');
const read = (name, encoding = 'utf8') => readFile(path.join(dir, name), encoding);
const date = new Date().toISOString().slice(0, 10);
let html, guide;

before(async () => {
  await mkdir(dir, { recursive: true });
  await buildPage({ out: path.join(dir, 'demo.html'), siteDir: dir });
  await buildPage({ config: 'tests/fixtures/alt-config.js', out: path.join(dir, 'alt.html'), siteDir: path.join(dir, 'alt') });
  html = await read('index.html');
  guide = await read('about.html');
});

function tags(page) {
  return Object.fromEntries([...page.matchAll(/<meta (?:property|name)="([^"]+)" content="([^"]+)">/g)].map(m => m.slice(1)));
}

function entities(page) {
  const blocks = [...page.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.equal(blocks.length, 1);
  const data = JSON.parse(blocks[0][1]);
  assert.equal(data['@context'], 'https://schema.org');
  return Object.fromEntries(data['@graph'].map(entity => [entity['@type'], entity]));
}

test('page titles, descriptions, canonical links and social previews', () => {
  const title = 'Capy Duel | Capybara Fight Game, 1v1 Online in Your Browser';
  for (const [page, expected, url] of [[html, title, home], [guide, 'How to Play Capy Duel, the Capybara Fight Game', home + 'about']]) {
    assert.ok(page.includes(`<title>${expected}</title>`));
    assert.ok(page.includes(`<link rel="canonical" href="${url}">`));
    const m = tags(page);
    assert.ok(m.description.length >= 135 && m.description.length <= 165);
    assert.equal(m.robots, 'index, follow, max-image-preview:large');
    assert.equal(m['application-name'], 'Capy Duel');
    assert.equal(m['apple-mobile-web-app-title'], 'Capy Duel');
    assert.equal(m['og:url'], url);
    assert.equal(m['og:locale'], 'en_US');
    assert.equal(m['og:site_name'], 'Capy Duel');
    assert.equal(m['og:type'], 'website');
    assert.equal(m['og:image:width'], '1200');
    assert.equal(m['og:image:height'], '630');
    assert.equal(m['twitter:card'], 'summary_large_image');
    for (const prefix of ['og:', 'twitter:']) {
      assert.equal(m[prefix + 'title'], expected);
      assert.equal(m[prefix + 'description'], m.description);
      assert.equal(m[prefix + 'image'], home + 'og.jpg');
      assert.match(m[prefix + 'image:alt'], /capybaras/);
    }
  }
  assert.match(tags(html).description, /free.*capybara fight.*browser.*Knight.*Barbarian.*friend.*link.*matched.*water.*download.*account/i);
  assert.match(html, /<noscript>.*<a href="\/about">How to play<\/a><\/noscript>/);
  assert.match(guide, /<a href="\/" class="play">Play now<\/a>/);
  assert.equal(guide.match(/<script\b/g).length, 1);
});

test('structured game, website, breadcrumbs and all visible questions and answers agree', () => {
  const index = entities(html);
  const about = entities(guide);
  assert.deepEqual(index.WebSite, { '@type': 'WebSite', name: 'Capy Duel', alternateName: 'CapyDuel', url: home });
  assert.deepEqual(index.VideoGame, about.VideoGame);
  assert.deepEqual(index.VideoGame, {
    '@type': 'VideoGame', name: 'Capy Duel', url: home, description: tags(html).description, image: home + 'og.jpg',
    genre: 'Fighting', gamePlatform: 'Web browser', applicationCategory: 'Game', operatingSystem: 'Any',
    playMode: 'https://schema.org/MultiPlayer', numberOfPlayers: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 2 },
    offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' }, inLanguage: 'en', isAccessibleForFree: true,
  });
  assert.deepEqual(about.BreadcrumbList.itemListElement.map(i => [i['@type'], i.position, i.name, i.item['@id']]),
    [['ListItem', 1, 'Capy Duel', home], ['ListItem', 2, 'How to play', home + 'about']]);
  const visible = [...guide.matchAll(/<h3>([^<]+)<\/h3><p>([^<]+)<\/p>/g)];
  assert.ok(visible.length >= 8 && visible.length <= 10);
  assert.deepEqual(about.FAQPage.mainEntity, visible.map(([, name, text]) =>
    ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } })));
});

for (const [prefix, config] of [['', CONFIG], ['alt/', ALT]]) {
  test(`${prefix || 'default/'} guide and llms.txt use the configured stats, combo and damage`, async () => {
    const page = await read(prefix + 'about.html');
    const brief = await read(prefix + 'llms.txt');
    const rows = [...page.matchAll(/<tr><th scope="row">([^<]+)<\/th><td>([^<]+)<\/td><td>([^<]+)<\/td><\/tr>/g)].map(m => m.slice(1));
    assert.deepEqual(rows.map(r => r[0]), ['Health', 'Base damage', 'Armor', 'Time between swings', 'Speed while swinging', 'Knockback', 'Roll time', 'Wait between rolls', 'Combo']);
    for (const row of rows) assert.ok(brief.includes(row.join(' | ')));
    for (const [col, id] of [[1, 'knight'], [2, 'barbarian']]) {
      const c = config.classes[id];
      const k = config.kits[id];
      assert.deepEqual(rows.slice(0, 8).map(row => row[col]), [
        String(c.maxHealth), String(c.baseDamage), String(c.armor), k.swing.cooldown + ' s',
        k.swing.moveFactor === 1 ? 'Full' : Math.round(k.swing.moveFactor * 100) + '%',
        k.knockback.distance + ' units', k.roll.time + ' s', k.roll.cooldown + ' s',
      ]);
      const combo = rows[8][col];
      if (k.combo) {
        assert.deepEqual(combo.match(/\d+(\.\d+)?/g).map(Number), [k.combo.hits, k.combo.damageFactor, k.combo.knockbackFactor]);
      } else assert.equal(combo, 'None');
    }

    const section = page.split('<h2>How much damage does a hit do?</h2>')[1].split('<h2>Common questions</h2>')[0];
    assert.ok(section.includes('<p>Multiply base damage by the hit’s power. Armor sits on top of health: a hit uses up the defender’s armor first, and only what the armor can’t take reaches their health. Armor never comes back during a fight. Once it is used up, it is gone.</p>'));
    const examples = [];
    const pools = [];
    for (const { id, name, baseDamage, armor, maxHealth } of Object.values(config.classes)) {
      const cls = name.split(' ')[0];
      const factor = config.kits[id].combo?.damageFactor;
      const combo = factor ? ` (${baseDamage} × ${factor} = ${Math.max(0, baseDamage * factor)} on a combo)` : '';
      examples.push(`A ${cls} hit deals ${baseDamage}${combo}`);
      if (armor > 0) pools.push(`The ${cls} starts with ${armor} armor on top of ${maxHealth} health, so the first ${armor} damage it takes never reaches its health`);
    }
    assert.deepEqual([...section.matchAll(/<li>(.*?)<\/li>/g)].map(m => m[1]), [...examples, ...pools]);
    assert.match(page, /Give it armor and watch your hits use the armor up before they reach its health/);
    assert.match(page, /your armor takes the first hits for you. Armor does not come back/);
    const questions = [...page.matchAll(/<h3>([^<]+)<\/h3><p>([^<]+)<\/p>/g)];
    assert.deepEqual(entities(page).FAQPage.mainEntity, questions.map(([, name, text]) =>
      ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } })));
    const answers = Object.fromEntries(questions.map(m => m.slice(1)));
    assert.match(answers['Which capybara is better, Knight or Barbarian?'], /The Knight has fast swings, a layer of armor on top of its health and a very quick roll/);
    assert.equal(answers['How do I win a duel?'], 'Knock your opponent out or knock them into the water, even if they still have health. If time runs out, the player with the larger share of their health and armor left wins. It’s a draw if the two are level then or if both players fall at once.');
    assert.ok(brief.includes('When time runs out, the player with the larger share of health and armor left wins. Equal shares mean a draw.'));
    assert.ok(brief.includes('A hit deals base damage times hit power. Armor is a pool of points on top of health: a hit uses the armor up first, what the armor cannot take goes to health, and armor never comes back during a fight.'));
  });
}

test('robots, build date, canonical sitemap entries and answer-engine links', async () => {
  assert.equal(await read('robots.txt'), `User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${home}sitemap.xml\n`);
  const sitemap = await read('sitemap.xml');
  assert.deepEqual([...sitemap.matchAll(/<loc>(.*?)<\/loc><lastmod>(.*?)<\/lastmod>/g)].map(m => m.slice(1)), [[home, date], [home + 'about', date]]);
  const brief = await read('llms.txt');
  for (const term of ['Capy Duel', 'free', 'phones', 'computers', 'browser', 'without an account or download', 'Training Arena', 'Play a Friend', 'Quick Match', 'WASD', 'Shift', 'Knight', 'Barbarian', `(${home})`, `(${home}about)`]) {
    assert.ok(brief.includes(term), term);
  }
});

// The size of a PNG and the colour of one of its pixels, as [r, g, b, a].
async function picture(png, x = 0, y = 0) {
  assert.equal(png.toString('ascii', 1, 4), 'PNG');
  const image = await loadImage(png);
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  return { size: `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, pixel: [...ctx.getImageData(x, y, 1, 1).data] };
}

test('the logo is one small plain SVG, and the page carries it only for the file it is opened from', async () => {
  const source = await readFile(path.join(ROOT, 'src/client/logo.svg'), 'utf8');
  const svg = await read('favicon.svg');
  assert.equal(svg, source.replace(/>\s+</g, '><').trim());
  assert.ok(Buffer.byteLength(source) <= 4500, 'the logo is embedded in the page: 4,500 bytes at most');
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 (\d+) \1">/);
  assert.doesNotMatch(svg, /<(?:script|style|image|text|use|foreignObject|filter|mask|clipPath|animate|set)\b|\bstyle=|\bhref=|\bon\w+=|['&]|<!--/);
  assert.ok(svg.includes(`fill="${logoBackground}"`), 'the home-screen icon is filled with the badge colour');
  const carried = html.match(/<template id="offline-icon"><link rel="icon" href="data:image\/svg\+xml,([^"]+)"><\/template>/);
  assert.equal(decodeURIComponent(carried[1]), svg.replaceAll('"', "'"));
  // Outside that template every icon is a file a crawler can fetch: no data: icon among the page's tags.
  for (const page of [html, guide]) {
    const links = page.replace(/<template\b[\s\S]*?<\/template>/g, '').match(/<link rel="[^"]*icon"[^>]*>/g);
    assert.deepEqual(links, iconLinks);
  }
  assert.doesNotMatch(guide, /offline-icon/);
  assert.match(html, /querySelectorAll\('link\[rel~="icon"\], link\[rel="apple-touch-icon"\]'\)/);
});

test('favicon.ico holds the logo at 16, 32 and 48 px; the PNG icons have their sizes and corners', async () => {
  const file = await read('favicon.ico', null);
  assert.deepEqual([file.readUInt16LE(0), file.readUInt16LE(2), file.readUInt16LE(4)], [0, 1, 3]);
  let end = 6 + 16 * 3;
  for (const [i, size] of [16, 32, 48].entries()) {
    const at = 6 + 16 * i;
    assert.deepEqual([file.readUInt8(at), file.readUInt8(at + 1), file.readUInt16LE(at + 4), file.readUInt16LE(at + 6)], [size, size, 1, 32]);
    const [length, offset] = [file.readUInt32LE(at + 8), file.readUInt32LE(at + 12)];
    assert.equal(offset, end);
    end += length;
    const { size: found, pixel } = await picture(file.subarray(offset, offset + length));
    assert.equal(found, `${size}x${size}`);
    assert.equal(pixel[3], 0, 'outside the round badge the icon is transparent');
  }
  assert.equal(end, file.length);
  const small = await picture(await read('favicon-96x96.png', null));
  assert.deepEqual([small.size, small.pixel[3]], ['96x96', 0]);
  assert.notEqual((await picture(await read('favicon-96x96.png', null), 48, 48)).pixel[3], 0, 'the logo is drawn');
  // A phone's home screen paints transparent corners black: that icon is filled to its edges with the badge colour.
  const phone = await picture(await read('apple-touch-icon.png', null));
  const rgb = [1, 3, 5].map(i => parseInt(logoBackground.slice(i, i + 2), 16));
  assert.deepEqual([phone.size, phone.pixel], ['180x180', [...rgb, 255]]);
});

test('real icons match the PNG dimensions and manifest', async () => {
  const manifest = JSON.parse(await read('site.webmanifest'));
  assert.equal(manifest.name, 'Capy Duel');
  assert.equal(manifest.short_name, 'Capy Duel');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.display, 'fullscreen');
  assert.equal(manifest.orientation, 'landscape');
  assert.equal(manifest.theme_color, tags(html)['theme-color']);
  assert.ok(manifest.background_color);
  assert.deepEqual(manifest.icons.map(i => i.sizes), ['192x192', '512x512']);
  for (const { src, sizes } of [...manifest.icons, { src: '/apple-touch-icon.png', sizes: '180x180' }]) {
    const png = await read(src, null);
    assert.equal(png.toString('ascii', 1, 4), 'PNG');
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes);
  }
  for (const url of ['/favicon.svg', '/favicon.ico', '/favicon-96x96.png', '/apple-touch-icon.png', '/site.webmanifest']) {
    assert.ok(html.includes(`href="${url}"`));
    await read(url.slice(1), null); // the file exists
  }
});

test('CSP hashes cover every final script and style byte on both pages', async () => {
  const hashes = JSON.parse(await read('site.json'));
  for (const [key, source] of [['game', html], ['about', guide]]) {
    for (const tag of ['script', 'style']) {
      const blocks = source.split('<' + tag).slice(1).map(s => s.slice(s.indexOf('>') + 1, s.indexOf('</' + tag + '>')));
      assert.ok(blocks.length);
      assert.deepEqual(hashes[key][tag], blocks.map(s => 'sha256-' + createHash('sha256').update(s).digest('base64')));
    }
    assert.doesNotMatch(source, /<[a-z][\w-]*\s[^<>]*\bstyle\s*=["\x27]/i);
  }
});

test('identical file build, narrow resource exceptions and no third-party links', async () => {
  assert.equal(html, await read('demo.html'));
  assert.deepEqual(findExternalReferences(html), []);
  for (const tag of ['<link rel="icon" href="/x.svg">', '<link rel="stylesheet" href="/favicon.svg">', '<script src="/game.js">', '<img src="https://example.org/">']) {
    assert.ok(findExternalReferences(tag).length);
  }
  for (const page of [html, guide, await read('llms.txt'), await read('site.webmanifest'), await read('robots.txt'), await read('sitemap.xml')]) {
    const text = page.replaceAll('http://www.w3.org/2000/svg', '').replace('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"', '');
    for (const [url] of text.matchAll(/(?:https?|wss?):\/\/[^\s"'<>)]+/g)) {
      assert.ok(url.startsWith(home) || ['https://schema.org', 'https://schema.org/MultiPlayer'].includes(url), url);
    }
    assert.doesNotMatch(page, /github\.com/i);
  }
});
