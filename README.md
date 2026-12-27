# Capy Duel

A 1v1 melee duel between two capybaras on a small island, in the browser. Knock your opponent out or knock them into the water. Play it at **[capyduel.com](https://capyduel.com)** ([how to play](https://capyduel.com/about)).

[![Capy Duel: a Knight capybara and a Barbarian capybara duel on a small island](https://capyduel.com/og.jpg)](https://capyduel.com)

## Play

- **Play a Friend.** Open an arena, send your friend the link, and duel. Your friend picks a class and a name and lands in your arena. Rematch as often as you like; the arena keeps the score.
- **Quick Match.** Get paired with the next player who is waiting. If nobody joins within 5 seconds, a computer opponent steps in, as a Knight or a Barbarian, so there is always a fight.
- **Training Arena.** Practice on a wooden dummy and watch your damage numbers and your damage per second. Works offline.
- **Four arenas.** Fight in the Open Field, under the Golden Gate Bridge, in the Shahzadeh Mahan Garden or at the Xi'an Walled City. The pick is yours alone and holds in every mode, the Training Arena included: your opponent sees the arena they picked.

**On a computer:** move with `W` `A` `S` `D` or the arrow keys, aim with the mouse, swing with a left click or `Space`, roll toward the pointer with `Shift` or a right click.

**On a phone or tablet:** hold the phone sideways. The left thumb moves (a stick appears wherever it lands), the right thumb swings (tap, or hold to keep swinging) and rolls (a second button; the roll goes where the stick points), and your capybara faces its opponent by itself. A phone and a computer can duel each other.

| Class | Weapon | Health | Base damage | Armor |
|---|---|---|---|---|
| Knight Capybara | Sword | 100 | 12 | 25 |
| Barbarian Capybara | Mace | 100 | 15 | 0 |

Damage dealt = the attacker's base damage (times 3 on the Barbarian's third hit in a row). Armor is a second bar on top of the health bar: hits use it up first, what a hit has left over goes on to health, and armor does not come back. Once it is used up, the bar is gone.

The two classes are tuned to be an even match that plays differently:

| | Knight | Barbarian |
|---|---|---|
| Swing | one every 0.45 s | one every 0.68 s, swung without slowing down |
| Third hit in a row | no bonus | 3 × damage (45) and a longer push |
| Knockback dealt | 30 | 55 |
| Roll | 0.25 s | 0.45 s |

There is no fence: a hit that pushes a fighter across the shore puts them in the water, and that ends the duel at once. A roll gets you out of trouble (it even passes through your opponent), but you can still be hit while you roll, and the next roll has to wait (3 s for the Knight, 2.5 s for the Barbarian).

## How it works

- **One page, no assets.** The whole game is a single self-contained HTML file. Every capybara, weapon, ripple and lily pad is drawn in code on Canvas 2D; there are no image files. The same file runs from capyduel.com or from a double click.
- **One simulation, two homes.** A deterministic 60 Hz simulation (`src/core/`) has no DOM and no clock. The browser runs it for Training and for prediction; the server runs it for the real fight.
- **Authoritative server.** Online fights run on Cloudflare Workers, one Durable Object per arena (`server/`). Clients send input frames only. The server owns positions, hits, health and the result, and sends a snapshot after every tick. Quick Match pairs players from the same part of the world first and creates their arena there.
- **Prediction.** The client redraws the fight from each snapshot forward with its own unacknowledged inputs, so your capybara answers your keys at once, and blends corrections away over a tenth of a second. Hits, health and armor are never predicted: a damage number on screen is always one the server sent.
- **A computer that plays by the rules.** The opponent of an empty queue (`src/bot/`) is shown only what a player sees, a reaction time late, its own fighter included: it knows nothing sooner than a player could have seen it. It misjudges like a person and can only press the keys a player has. The fight runs in the browser on the same simulation.
- **Nothing stored.** No accounts, no cookies, no database. A display name lives only in the arena it is used in.
- **Locked down.** Every page is served with a strict Content-Security-Policy (scripts and styles by hash only), no framing, HSTS, and per-address limits on new connections.
- **Balance by simulation.** `tools/balance.mjs` plays hundreds of thousands of fights between scripted players of equal skill to check that neither class is the better pick (`SPEC.md`, section 2.14).
- **One config object.** Every gameplay number lives in `src/config.js`: the class table, each class's kit, the size of the island.

`SPEC.md` is the full design: rules, constants, module contracts, the network protocol and the acceptance tests.

## Layout

```
src/config.js      every gameplay number
src/core/          the simulation: movement, swings, hits, knockback, rolls, the water (shared by client and server)
src/net/           protocol helpers and the client-side predictor (no DOM)
src/bot/           the computer opponent of Quick Match (no DOM)
src/render/        the art: pure Canvas drawing code
src/client/        screens, keyboard, mouse and touch input, the frame loop, the WebSocket connection
server/            arena rules, the Quick Match queue, the site (redirects, headers, limits), the Cloudflare Worker
tests/unit/        simulation, protocol and predictor tests
tests/server/      arena and queue rules; whole fights through a simulated network with lag
tests/e2e/         Playwright playtests: real browsers, real keyboard, mouse and multi-touch, two players
tools/             the build (one HTML file and the site files), the link preview picture, art review sheets,
                   the balance tool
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
node tools/balance.mjs --crowd   # who wins between mixed play styles (also: --pool, or no flag for a full search)
npm run deploy        # build and publish to Cloudflare
```

## License

[MIT](LICENSE). The embedded UI font is Fredoka, under the SIL Open Font License 1.1.
