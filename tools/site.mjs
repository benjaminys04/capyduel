// The guide, structured data and text brief share the same facts.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const home = 'https://capyduel.com/';
const about = home + 'about';
const name = 'Capy Duel';
const image = home + 'og.jpg';
const alt = 'Knight and Barbarian capybaras facing off on a grassy island in Capy Duel';
export const title = 'Capy Duel | Capybara Fight Game, 1v1 Online in Your Browser';
const description = 'Free capybara fight game in your browser. Pick Knight or Barbarian. Duel a friend by link or get matched. Knock them out or into the water. No download or account.';
const guideTitle = 'How to Play Capy Duel, the Capybara Fight Game';
const guideDescription = 'Learn the controls on a phone or computer, compare the Knight and Barbarian, and see how to invite a friend, land a combo or win at the water’s edge.';
const theme = '#7FBF5A';
const iconSizes = [192, 512];
const icoSizes = [16, 32, 48]; // favicon.ico: what a crawler or an old browser asks for when it reads no tags
const logoFile = new URL('../src/client/logo.svg', import.meta.url);
// The fill of the logo's round badge. A phone's home screen paints an icon's transparent corners black, so the
// home-screen icon gets a square of this colour behind the badge.
export const logoBackground = '#8fdce8';
// The four icon tags of a hosted page (SPEC 6.5). Every one names a file a crawler can fetch.
export const iconLinks = [
  '<link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png">',
  '<link rel="icon" type="image/svg+xml" href="/favicon.svg">',
  '<link rel="shortcut icon" href="/favicon.ico">',
  '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">',
];

const faq = [
  ['What is Capy Duel?', 'Capy Duel is a free 1v1 capybara fight game in your browser. Two players duel on a small island. You can also practice alone against a wooden dummy.'],
  ['Is Capy Duel free?', 'Yes. Training, friend duels and Quick Match are all free.'],
  ['Can I play Capy Duel against the computer?', 'Yes. Choose Quick Match. If no other player joins within 5 seconds, a computer opponent steps in as a Knight or a Barbarian, so there is always a fight. A live player always comes first. You can also practice on a wooden dummy in the Training Arena.'],
  ['Do I need an account or a download?', 'No. Open capyduel.com in your browser, pick a mode and choose a capybara. You can leave the name field blank.'],
  ['How do I play Capy Duel with a friend?', 'Choose Play a Friend, pick your capybara and press Open arena. Use Copy link and send the link to your friend. They choose a capybara and press Enter arena. Keep both tabs visible for the countdown.'],
  ['Can I play on my phone?', 'Yes. Turn your phone sideways. Use the stick to move and the buttons to swing and roll. You can duel a friend who plays on a computer.'],
  ['Which capybara is better, Knight or Barbarian?', 'Neither. They are tuned to be an even match that plays differently. The Knight has fast swings, a layer of armor on top of its health and a very quick roll. It wins by stepping in, landing hits and getting out again. The Barbarian swings more slowly, pushes much farther and hits extra hard when it lands swings in a row. The Barbarian is a little easier to pick up and the Knight rewards practice. Both players can pick the same class.'],
  ['How do I win a duel?', 'Knock your opponent out or knock them into the water, even if they still have health. If time runs out, the player with the larger share of their health and armor left wins. It’s a draw if the two are level then or if both players fall at once.'],
  ['What happens if someone leaves?', 'Leaving or disconnecting during the countdown or fight forfeits the round. The other player wins. In a friend arena, the player who stays can reuse the same link.'],
  ['Does Capy Duel collect my data?', 'There are no accounts, cookies, ads or analytics. Your opponent sees your guest name. Your browser remembers your name, class and arena on this device. The game uses your IP address to limit new connections. In Quick Match it also works out which part of the world you are in, to find you a nearby opponent and server. It stores neither.'],
];

function metadata(pageTitle, summary, url, entities) {
  const manifest = '<link rel="manifest" href="/site.webmanifest">';
  const graph = JSON.stringify({ '@context': 'https://schema.org', '@graph': entities }).replaceAll('<', '\\u003c');
  return `<title>${pageTitle}</title>
<meta name="description" content="${summary}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta name="application-name" content="${name}">
<meta name="apple-mobile-web-app-title" content="${name}">
<meta name="theme-color" content="${theme}">
<link rel="canonical" href="${url}">
${iconLinks.join('\n')}
${url === home ? `<template id="hosted-manifest">${manifest}</template>` : manifest}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${name}">
<meta property="og:locale" content="en_US">
<meta property="og:title" content="${pageTitle}">
<meta property="og:description" content="${summary}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${image}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${alt}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${pageTitle}">
<meta name="twitter:description" content="${summary}">
<meta name="twitter:image" content="${image}">
<meta name="twitter:image:alt" content="${alt}">
<script type="application/ld+json">${graph}</script>`;
}

const game = {
  '@type': 'VideoGame', name, url: home, description, image, genre: 'Fighting',
  gamePlatform: 'Web browser', applicationCategory: 'Game', operatingSystem: 'Any',
  playMode: 'https://schema.org/MultiPlayer',
  numberOfPlayers: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 2 },
  offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
  inLanguage: 'en', isAccessibleForFree: true,
};

export function gameHead(pageTitle) {
  return metadata(pageTitle, description, home, [
    { '@type': 'WebSite', name, alternateName: 'CapyDuel', url: home }, game,
  ]);
}

function guideHead() {
  return metadata(guideTitle, guideDescription, about, [
    game,
    {
      '@type': 'FAQPage',
      mainEntity: faq.map(([question, text]) => ({
        '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text },
      })),
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [home, about].map((url, i) => ({
        '@type': 'ListItem', position: i + 1, name: i ? 'How to play' : name, item: { '@id': url },
      })),
    },
  ]);
}

function comboText(combo) {
  if (!combo) return 'None';
  const { hits, damageFactor, knockbackFactor } = combo;
  const ordinal = new Intl.PluralRules('en', { type: 'ordinal' }).select(hits);
  const suffix = { one: 'st', two: 'nd', few: 'rd', other: 'th' }[ordinal];
  return `Every ${hits}${suffix} hit in a row gives ×${damageFactor} base damage and ×${knockbackFactor} knockback`;
}

function stats({ classes, kits }) {
  const rows = [
    ['Health', (c) => c.maxHealth],
    ['Base damage', (c) => c.baseDamage],
    ['Armor', (c) => c.armor],
    ['Time between swings', (c, k) => `${k.swing.cooldown} s`],
    ['Speed while swinging', (c, k) => (k.swing.moveFactor === 1 ? 'Full' : `${Math.round(k.swing.moveFactor * 100)}%`)],
    ['Knockback', (c, k) => `${k.knockback.distance} units`],
    ['Roll time', (c, k) => `${k.roll.time} s`],
    ['Wait between rolls', (c, k) => `${k.roll.cooldown} s`],
    ['Combo', (c, k) => comboText(k.combo)],
  ];
  return rows.map(([label, read]) => [label, ...['knight', 'barbarian'].map(id => read(classes[id], kits[id]))]);
}

function examples({ classes, kits }) {
  const result = [];
  const short = cls => cls.name.split(' ')[0];
  for (const attacker of Object.values(classes)) {
    const combo = kits[attacker.id].combo;
    const base = Math.max(0, attacker.baseDamage);
    const powered = combo ? ` (${base} × ${combo.damageFactor} = ${base * combo.damageFactor} on a combo)` : '';
    result.push(`A ${short(attacker)} hit deals ${base}${powered}`);
  }
  for (const defender of Object.values(classes)) {
    if (!(defender.armor > 0)) continue;
    result.push(`The ${short(defender)} starts with ${defender.armor} armor on top of ${defender.maxHealth} health, so the first ${defender.armor} damage it takes never reaches its health`);
  }
  return result;
}

function guide(config, css) {
  const rows = stats(config).map(([label, knight, barbarian]) =>
    `<tr><th scope="row">${label}</th><td>${knight}</td><td>${barbarian}</td></tr>`);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${guideHead()}
<style>${css}</style>
</head>
<body>
<main>
<header><a href="/" class="brand">Capy Duel</a><a href="/" class="play">Play now</a></header>
<h1>How to play Capy Duel</h1>
<p class="lead">Pick a Knight or a Barbarian for a free 1v1 capybara fight on a small island. Knock your opponent out or send them into the water: near the shore, one hit can end the duel.</p>
<h2>Choose a mode</h2>
<ul>
<li><strong>Training Arena</strong> lets you swing at a wooden dummy. Give it armor and watch your hits use the armor up before they reach its health. The side panel shows your last hit, your damage per second, your total damage and your hit count. Practice how close you need to get before you swing.</li>
<li><strong>Play a Friend</strong> opens an arena for two. Pick a class, press Open arena, then Copy link. Send the link to your friend so they can enter.</li>
<li><strong>Quick Match</strong> pairs you with the next waiting player. Choose your class and press Find match. If nobody joins within 5 seconds, a computer opponent steps in, so there is always a fight.</li>
</ul>
<h2>Pick your arena</h2>
<p>Fight in the Open Field, under the Golden Gate Bridge, in the Shahzadeh Mahan Garden or at the Xi’an Walled City. Pick your arena on the title screen. It is the arena of every mode, the Training Arena included. The pick is yours alone: your opponent sees the arena they picked, and the island you fight on is the same in all four.</p>
<h2>Move, swing and roll</h2>
<p><strong>On a computer</strong>, move with W A S D or the arrow keys. Aim with the mouse. Left click or press Space to swing. Press Shift or right click to roll toward your pointer.</p>
<p><strong>On a phone</strong>, play in landscape. Move with the stick and tap the swing button. Your capybara aims automatically. Point the stick and tap the roll button to roll in that direction.</p>
<p>You can roll through a rival to get back toward the center. You can still take a hit while rolling.</p>
<h2>Choose your capybara</h2>
<p><strong>Knight.</strong> Your sword swings quickly and your armor takes the first hits for you. Armor does not come back, so don’t waste it. Step in, land a hit and step out again before the mace arrives. Your roll is over in a blink, so save it for the big hit or for getting away from the shore.</p>
<p><strong>Barbarian.</strong> Your mace swings more slowly but pushes rivals farther${config.kits.barbarian.swing.moveFactor === 1 ? ', and you keep your full speed while you swing' : ''}. Wait until you’re in reach before swinging because a miss resets your streak.</p>
<p>After a roll you wait a moment before you can roll again. The small blue bar above your capybara fills up when the next roll is ready.</p>
<table>
<thead><tr><th scope="col">Stat</th><th scope="col">Knight</th><th scope="col">Barbarian</th></tr></thead>
<tbody>${rows.join('\n')}</tbody>
</table>
<h2>How much damage does a hit do?</h2>
<p>Multiply base damage by the hit’s power. Armor sits on top of health: a hit uses up the defender’s armor first, and only what the armor can’t take reaches their health. Armor never comes back during a fight. Once it is used up, it is gone.</p>
<ul>${examples(config).map(text => `<li>${text}</li>`).join('\n')}</ul>
<h2>Common questions</h2>
${faq.map(([q, a]) => `<h3>${q}</h3><p>${a}</p>`).join('\n')}
<footer><a href="/" class="play">Play now</a></footer>
</main>
</body>
</html>
`;
}

function brief(config) {
  return `# Capy Duel (CapyDuel)

> A free 1v1 capybara fight game for friends and online opponents on phones and computers. Play in a web browser without an account or download.

Knock your rival out or into the water. When time runs out, the player with the larger share of health and armor left wins. Equal shares mean a draw.
Practice on a dummy in Training Arena, share a link through Play a Friend, or join Quick Match. If nobody joins a Quick Match within 5 seconds, a computer opponent steps in.
Pick one of four arenas for your own screen: the Open Field, the Golden Gate Bridge, the Shahzadeh Mahan Garden or the Xi'an Walled City.
Move with WASD or arrows, aim with the mouse, click or press Space to swing, and use Shift or right click to roll.
On a phone, turn sideways and use the stick, swing and roll buttons.

## Fighters

Stat | Knight | Barbarian
--- | --- | ---
${stats(config).map(row => row.join(' | ')).join('\n')}

A miss resets the combo. A hit deals base damage times hit power. Armor is a pool of points on top of health: a hit uses the armor up first, what the armor cannot take goes to health, and armor never comes back during a fight.

## Links

- [Play Capy Duel](${home})
- [How to play and FAQ](${about})
`;
}

function hashes(html) {
  const result = { script: [], style: [] };
  for (const [, tag, content] of html.matchAll(/<(script|style)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    result[tag].push('sha256-' + createHash('sha256').update(content).digest('base64'));
  }
  return result;
}

// The logo (src/client/logo.svg) on one line: the page embeds it and every icon file is drawn from it.
export async function logo() {
  return (await readFile(logoFile, 'utf8')).replace(/>\s+</g, '><').trim();
}

// The icon of a page opened from a file. It waits in a template: a hosted page never shows it, and a crawler that
// reads the page's tags finds only icons it can fetch.
export function offlineIcon(svg) {
  const data = svg.replaceAll('%', '%25').replaceAll('"', "'").replaceAll('#', '%23').replaceAll('<', '%3C').replaceAll('>', '%3E');
  return `<template id="offline-icon"><link rel="icon" href="data:image/svg+xml,${data}"></template>`;
}

async function drawLogo(svg, size, background) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, size, size);
  }
  ctx.drawImage(await loadImage(Buffer.from(svg.replace('<svg ', `<svg width="${size}" height="${size}" `))), 0, 0);
  return canvas.toBuffer('image/png');
}

// An .ico file that holds PNG pictures: a 6-byte header, one 16-byte entry per picture, then the pictures.
function ico(pictures) {
  const head = Buffer.alloc(6 + 16 * pictures.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pictures.length, 4);
  let offset = head.length;
  pictures.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size, at);
    head.writeUInt8(size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(png.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...pictures.map(picture => picture.png)]);
}

async function icons(svg) {
  const files = { 'favicon.svg': svg, 'favicon-96x96.png': await drawLogo(svg, 96) };
  files['favicon.ico'] = ico(await Promise.all(icoSizes.map(async size => ({ size, png: await drawLogo(svg, size) }))));
  files['apple-touch-icon.png'] = await drawLogo(svg, 180, logoBackground);
  for (const size of iconSizes) files[`icon-${size}.png`] = await drawLogo(svg, size);
  files['site.webmanifest'] = JSON.stringify({
    name, short_name: name, start_url: '/', display: 'fullscreen', orientation: 'landscape',
    theme_color: theme, background_color: theme,
    icons: iconSizes.map(size => ({ src: `/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png' })),
  });
  return files;
}

export async function siteFiles(config, html, css) {
  const page = guide(config, css);
  const date = new Date().toISOString().slice(0, 10);
  return {
    ...await icons(await logo()),
    'about.html': page,
    'robots.txt': `User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${home}sitemap.xml\n`,
    'llms.txt': brief(config),
    'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[home, about].map(url => `  <url><loc>${url}</loc><lastmod>${date}</lastmod></url>`).join('\n')}
</urlset>
`,
    'site.json': JSON.stringify({ game: hashes(html), about: hashes(page) }),
  };
}
