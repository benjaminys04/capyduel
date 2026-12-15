# Capy Duel

A 1v1 melee duel between two capybaras, in the browser. Play it at **[capyduel.com](https://capyduel.com)**.

[![Capy Duel: a Knight capybara and a Barbarian capybara duel in a fenced arena](https://capyduel.com/og.jpg)](https://capyduel.com)

## Play

- **Play a Friend.** Open an arena, send your friend the link, and duel. Your friend picks a class and a name and lands in your arena. Rematch as often as you like; the arena keeps the score.
- **Quick Match.** Get paired with the next player who is waiting.
- **Training Arena.** Practice on a wooden dummy and watch your damage numbers. Works offline.

**On a computer:** move with `W` `A` `S` `D` or the arrow keys, aim with the mouse, swing with a left click or `Space`.

**On a phone or tablet:** hold the phone sideways. The left thumb moves (a stick appears wherever it lands), the right thumb swings (tap, or hold to keep swinging), and your capybara faces its opponent by itself. A phone and a computer can duel each other.

| Class | Weapon | Health | Base damage | Armor |
|---|---|---|---|---|
| Knight Capybara | Sword | 100 | 10 | 5 |
| Barbarian Capybara | Mace | 100 | 15 | 0 |

Damage dealt = the attacker's base damage minus the defender's armor. Reach, speed and swing timing are the same for both classes.

## How it works

- **One page, no assets.** The whole game is a single self-contained HTML file. Every capybara, weapon, fence post and lily pad is drawn in code on Canvas 2D; there are no image files. The same file runs from capyduel.com or from a double click.
- **One simulation, two homes.** A deterministic 60 Hz simulation (`src/core/`) has no DOM and no clock. The browser runs it for Training and for prediction; the server runs it for the real fight.
- **Authoritative server.** Online fights run on Cloudflare Workers, one Durable Object per arena (`server/`). Clients send input frames only. The server owns positions, hits, health and the result, and sends snapshots 30 times a second.
- **Prediction.** The client redraws the fight from each snapshot forward with its own unacknowledged inputs, so your capybara answers your keys at once, and blends corrections away over a tenth of a second. Hits and health are never predicted: a damage number on screen is always one the server sent.
- **Nothing stored.** No accounts, no cookies, no database. A display name lives only in the arena it is used in.
- **One config object.** Every gameplay number lives in `src/config.js`.

`SPEC.md` is the full design: rules, constants, module contracts, the network protocol and the acceptance tests.

## Layout

```
src/config.js      every gameplay number
src/core/          the simulation: movement, swings, hits, damage (shared by client and server)
src/net/           protocol helpers and the client-side predictor (no DOM)
src/render/        the art: pure Canvas drawing code
src/client/        screens, keyboard, mouse and touch input, the frame loop, the WebSocket connection
server/            arena rules, the Quick Match queue, the Cloudflare Worker
tests/unit/        simulation, protocol and predictor tests
tests/server/      arena and queue rules; whole fights through a simulated network with lag
tests/e2e/         Playwright playtests: real browsers, real keyboard, mouse and multi-touch, two players
tools/             the build (one HTML file), the link preview picture, art review sheets
```

## Run it

Needs Node 22 or newer. The local server and the deployment use [Wrangler](https://developers.cloudflare.com/workers/wrangler/) (`npm install -g wrangler`).

```sh
npm install
npm run build         # capy-duel-demo.html (double-click it) and dist/ (the site)
npm test              # simulation, protocol, predictor
npm run test:server   # arena and queue rules, fights with simulated lag
npm run dev           # the game and its server on http://127.0.0.1:8787
npm run e2e           # browser playtest of Training (Chrome, WebKit, Firefox)
npm run e2e:online    # two browsers duel through the local server
npm run e2e:touch     # an emulated phone plays by touch, alone and against the local server
npm run deploy        # build and publish to Cloudflare
```

## License

[MIT](LICENSE). The embedded UI font is Fredoka, under the SIL Open Font License 1.1.
