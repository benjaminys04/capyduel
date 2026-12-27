# Capy Duel: specification

Capy Duel (capyduel.com) is a browser game: a 1v1 melee arena duel between two capybaras.
Every fighter is a capybara. No other animal species appear anywhere in the game. Players pick one
of two capybara classes, then fight in a small round arena.

This file is the design of the game: the rules, the constants, the module contracts, the network protocol and the acceptance tests. The code is built from it.

- **Precedence:** build brief > this file > code. Where this file and the code disagree, the code is wrong.
- **Locked:** the class stats in section 2.3 (health, base damage, armor) do not change without the owner's approval.
- **Tunable:** every other gameplay number lives in `CONFIG` (section 3) and may be tuned in playtest. The numbers under `CONFIG.kits` are the ones that differ between the two classes; they are tuned together so that the classes stay even (2.14). Every other number is identical for both classes.

| Phase | Scope | Status |
|---|---|---|
| 1 Spec | This file | Done |
| 2 Demo | `capy-duel-demo.html`: title screen, class select, Training Arena | Done. The owner approved it on 14 Dec 2026 |
| 3 PvAI | PvAI Arena | Dropped by the owner on 14 Dec 2026. Its draft design (a bot) was taken out of this file on 15 Dec 2026 |
| 4 PvP | Online 1v1 on capyduel.com: friend arenas by invite link, Quick Match, authoritative server | Live on capyduel.com since 14 Dec 2026 |
| 5 Touch | Touch controls, so that phones and tablets can play every mode | Live on capyduel.com since 15 Dec 2026 |
| 6 Kits | The two classes fight differently: swing speed, the Barbarian's third hit, knockback into the water (no fence), the roll; the two are balanced (2.14) | Done on 15 Dec 2026 |
| 7 Site | The site is made to be found (search engines, link previews, answer engines) and hardened: a guide page, structured data, one address per page, security headers, connection limits | Done on 15 Dec 2026 |
| 8 Latency | Less delay between a press and the server's answer (9.9), arenas near their players (9.8), the pages sent compressed (9.7), and what many players cost (9.10) | Done on 15 Dec 2026 |
| 9 Armor | Armor is a pool of points on top of health that hits use up first (2.4), with a bar of its own (7.7); the guide link sits in the top-left corner (the link was taken out again on 25 Dec 2026, decision 64) | Done on 17 Dec 2026 |
| 10 Readout and logo | The game without its "How to play" link; damage per second in the Training Arena (8.1); a logo, and the icon files a search engine reads (6.5) | Done on 25 Dec 2026 |
| 11 Computer and arenas | Quick Match no longer waits without end: if no live player joins within 5 to 10 s, a computer opponent steps in (8.4); four arenas to pick from, each player's own choice for their own screen (7.9); menus that move (7.10) | Built and tested on 26 Dec 2026. Live on capyduel.com since 27 Dec 2026 |
| 12 Knight 12, a shorter wait, arenas in Training | The Knight does 12 damage instead of 10, and the Barbarian swings every 0.68 s instead of 0.75 s so that the classes stay even (2.3, 2.14); the computer steps in after 5 s (8.4); the Training Arena wears the chosen arena too (7.9) | Done on 27 Dec 2026 |
| 13 The title's order | The title lists Quick Match first, Play a Friend second and the Training Arena third (4.1); the arena picker stands 5 px higher (7.9) | Done on 27 Dec 2026 |

**What the owner asked for on 14 Dec 2026** (after approving the demo): swap the two classes' damage and armor (2.3);
build online PvP into the next version of the same file, played by sending a friend a link; let players enter a name that
shows as a tag above their capybara; deploy it on the owner's personal Cloudflare account at capyduel.com. Section 8.3 and
section 9 are the confirmed design for that.

**Later on 14 Dec 2026**, with the game live, the owner asked for touch controls for phone players (2.2, the touch parts of 6.4 and 6.5, 7.8, 10.6), confirmed the 120 s fight limit, and said that no word filter for names and no PvAI Arena are needed.

**On 15 Dec 2026** the owner asked for phase 6: a slower swing for the Barbarian and a faster one for the Knight; triple damage on the Barbarian's third hit in a row (45 instead of 15); no fence around the water; knockback, more from the Barbarian and less from the Knight, with which each can knock the other into the water; a roll on Shift in the direction the fighter aims, quick for the Knight and slow for the Barbarian, during which a fighter can still be hit; and two classes that are balanced, both good to play, each with a slightly different way of playing. Sections 2.11 to 2.14 and the kit numbers of section 3 are the design for that.

**Also on 15 Dec 2026** the owner asked for phase 7: that capyduel.com be the first result for "capyduel" and "capybara fight", in search engines and in answer engines, and that its security be strengthened. The head of the page and the site files (6.5) and section 9.7 are the design for that. What the site says about itself is the part this file controls; where a search engine ranks it is not.

**On 16 Dec 2026** the owner changed what armor is (phase 9). It is no longer 5 taken off every hit on a Knight: the Knight now has 25 points of armor on top of its health, hits use the armor up first, and once it is gone it is gone and its bar disappears. Damage dealt stays what it was (10 for the Knight, 15 for the Barbarian). The owner also asked for the "How to play" link in the top-left corner of the screen. Sections 2.3, 2.4 and 2.9, the armor parts of 6.2, 6.4, 7.4 and 7.7, and the time-limit rule of 8.3 and 9.3 are the design for that.

**On 25 Dec 2026** the owner asked for the "How to play" link to be taken out of the game, so that it does not clutter the game. The guide itself stays where it is, at `/about` (9.7). No screen of the game links to it (8.1, decision 64).

**Also on 25 Dec 2026** the owner asked for two more things (phase 10). The Training Arena shows damage per second, not only total damage, "because damage per second is significantly more informative" (8.1, decisions 65 and 66). And the site gets a logo, because a Google search showed none beside capyduel.com: "the capybara holding two weapons in his hands, a very cute little cartoonish animated image" (6.5, decision 67).

**On 26 Dec 2026** the owner registered capyduel.com in Google Search Console, to ask Google to read the home page again so that the logo shows beside the result. Google proves ownership by one line of text at an address it names, and the site answers that address (9.7, decision 68).

**Also on 26 Dec 2026** the owner asked for phase 11, in three parts. *Quick Match:* "instead of waiting indefinitely for an opponent, if no one joins within 5 to 10 seconds, start a fight against a high-quality computer opponent. It should move and attack, with a randomly selected knight or barbarian, not a real human or a stationary dummy. Preserve live matchmaking when a human joins in time." The opponent "should pursue or reposition, attack at appropriate range, react to the player and use the existing movement, roll, combat and cooldown rules", and be "varied and fair rather than a stationary or repetitive target". A live player always comes first, and the Training Arena stays as it is: "Training Arena is already perfect; leave it as it is" (8.3, 8.4, decisions 69 to 75). *Arenas:* "an arena selection too, so it's extra special", four of them, named by the owner: Open Field Arena, Golden Gate Bridge Arena (San Francisco), Shahzadeh Mahan Garden Arena (Kerman, Iran) and Xi'an Walled City Arena (Xi'an, China). The choice is each player's own: "the multiplayer does not have an effect, but you can still toggle the arena to your own personal liking" (7.9, decisions 76 to 80). *And* "a quick website refresh so that the game looks more lively" (7.10, decision 81). This takes back "no PvAI Arena" of 14 Dec 2026 for one case only, the empty queue of Quick Match: there is still no mode for playing the computer by choice.

**On 27 Dec 2026** the owner asked for three changes (phase 12). *The Knight:* "the knight does 12 damage instead of 10 damage". Shown that 12 by itself makes the Knight the stronger class, the owner chose 12 together with a faster Barbarian swing, every 0.68 s instead of 0.75 s (2.3, 2.14, decision 89). *The wait:* the computer opponent of Quick Match comes after "5 seconds vs 10 seconds" (8.4, decision 90). *Arenas:* "you can also change the park location for the training arena as well. That should have a direct impact, so if you choose the garden, it should have the garden background", and "changing map applies for all game modes" (7.9, decision 91). This takes back "Training Arena is already perfect; leave it as it is" for the look of the arena only: nothing else in the Training Arena changed.

**Later on 27 Dec 2026** the owner asked for two changes to the title screen (phase 13). *The order of the modes:* "Switch Quick Match and Training Arena. I want Quick Match to be the first option, Play Friend to be the second option, and Training Arena to be the third option" (4.1, decision 93). *The arena picker:* "Lift up the map selection page by 5 pixels" (7.9, decision 94).

---

## 1. Terms and units

- **wu** (world unit): the unit of all positions, distances and sizes. At stage scale 1, 1 wu = 1 CSS pixel.
- **Stage:** the logical view, 1280 × 720 wu, scaled uniformly to fit the window; its box is then rounded down to the pixel grid on each axis, so the x and y factors can differ slightly (5.2). The arena centre is the stage centre.
- **World coordinates:** origin at the arena centre, +x right, +y down (screen convention). **Stage coordinates:** origin at the stage's top left; `stage = world + (640, 360)`.
- **Angles:** radians, `angleTo(T) = atan2(T.y − from.y, T.x − from.x)`: 0 points right (+x), π/2 points down (+y). `wrap(a)` maps an angle into (−π, π]. Every angle stored in the state or in an event is wrapped.
- **Tick:** one simulation step. The simulation runs at a fixed `CONFIG.tickRate` = 60 ticks per second. All timers are whole ticks: `ticks(s) = max(1, round(s × tickRate))`.
- **Entity position:** the ground contact point under the body centre. Collision and hit geometry live on the ground plane. Art is drawn upward from that point.
- **Fighter:** a capybara controlled by a player or a bot. **Dummy:** the training target. Fighter ids are the numbers 0 and 1. The dummy's id is the string `'dummy'`.
- **Tolerance:** geometric rules hold within 1e-6 wu. Tests compare distances with that tolerance. The simulation uses the same number itself (`EPSILON` in `math.js`) in two places, so that rounding in the last digit never decides a fight: two centres closer together than it count as coinciding (2.5, 2.7), and a fighter has fallen into the water only when it is more than `grassRadius + EPSILON` from the centre (2.12). It is a numerical tolerance, not a gameplay number, so it is not in the config.

---

## 2. Rules

### 2.1 Arena

- Top-down 2D view. Characters are drawn in a slight three-quarter angle (section 7.2).
- **Grass:** a disc of radius `arena.grassRadius` (210 wu), an island. It is small on purpose: nobody is ever far from the shore (2.14). This is the fighting area. Its rim is the **shore line**.
- **Water:** a ring of width `arena.waterWidth` (134 wu) around the island. There is no fence. A fighter that a blow sends across the shore line lands in the water and loses the fight (2.12). Nothing else puts a fighter in the water: walking, rolling and being pushed by the other fighter all stop short of the shore (2.5).
- Beyond the water is a decorative bank that fills the rest of the stage. Visual only.

### 2.2 Controls

| Action | Keyboard and mouse | Touch screen |
|---|---|---|
| Move | W A S D or arrow keys (eight directions; diagonals are normalised) | Left thumb: a stick that appears where the thumb lands on the left half of the arena (any direction, at full walking speed) |
| Aim | Mouse position | Automatic: the capybara faces its opponent (the dummy in Training) |
| Swing | Left mouse button or Space (holding repeats) | Right thumb: a touch on the right half of the arena (holding repeats) |
| Roll | Shift (either one) or the right mouse button: one roll per press, toward the aim | Right thumb: the roll button beside the swing button: one roll per tap, the way the stick points, or toward the opponent while the stick is at rest |
| Back | Esc | The Back, Menu and Leave buttons |
| Toggle dummy armor (Training) | T, or the side panel toggle | The side panel toggle |

The page is in one of two input modes, `keys` or `touch` (6.4). Both produce the same thing, an input frame (a move vector, an aim, an attack bit and a roll bit), and the simulation and the server treat every frame alike: the rules of a fight do not depend on the device. A phone plays in landscape; held upright it shows a prompt to turn it (6.4). "The arena" in the touch column means what 6.4 calls a game touch: the grass, the bank around it and the two touch controls, while a fight or Training is running. A touch on a panel or a button is a tap on that panel or button and nothing else.

### 2.3 Classes (locked)

|             | Knight Capybara | Barbarian Capybara |
|-------------|-----------------|--------------------|
| Weapon      | Sword           | Mace               |
| Health      | 100             | 100                |
| Base damage | 12              | 15                 |
| Armor       | 25              | 0                  |

The owner swapped the damage and armor rows on 14 Dec 2026 (the brief had Knight 15 and 0, Barbarian 10 and 5): the Knight is now the one with the armor and the Barbarian the one that hits harder. On 16 Dec 2026 the owner changed what the armor is: 25 points on top of the Knight's health (2.4), where it had been 5 taken off every hit. On 27 Dec 2026 the owner raised the Knight's base damage from 10 to 12 ("the knight does 12 damage instead of 10 damage"), together with a faster Barbarian swing that keeps the two classes even (2.14).

**Kits.** Since phase 6 the classes also fight differently. How a class fights is its kit, `CONFIG.kits[classId]`. The kit numbers are not locked: they are the balance of the game (2.14).

| Kit | Knight Capybara | Barbarian Capybara |
|---|---|---|
| Swing: windup, hit window, time from one swing start to the next | 0.12 s, 0.10 s, 0.45 s | 0.20 s, 0.10 s, 0.68 s (41 ticks; 0.75 s until 27 Dec 2026) |
| Swing: reach, arc | 86 wu, 90° | 86 wu, 90° |
| Walking speed while a swing winds up and hits | half | full (the mace is swung on the run) |
| Knockback dealt by a hit | 30 wu in 0.15 s | 55 wu in 0.20 s |
| Roll: distance, time, pause before the next roll | 120 wu, 0.25 s, 3.0 s | 120 wu, 0.45 s, 2.5 s |
| Combo | none | every third hit in a row: 3 × base damage and 1.5 × knockback (2.13) |

In one line each: the Knight is quick (fast sword, fast roll, a light push, and armor), the Barbarian is heavy (a slow mace that it swings without slowing down, a slow roll that is ready again a little sooner, a hard push, and a third hit that lands like three).

Move speed and body size are identical for both classes. Reach and arc are kit numbers too; today they are the same for both.

### 2.4 Damage and armor

`damage = max(0, attacker.baseDamage × power)`, where `power` is 1 for an ordinary hit and the kit's `combo.damageFactor` (3) for a powered hit (2.13). The target does not change the damage of a hit.

| Attacker | Damage | Powered hit |
|---|---|---|
| Knight | 12 | none: the Knight has no combo |
| Barbarian | 15 | 45 |

**Armor** is a pool of points on top of health. A fighter starts with the `armor` of its class (Knight 25, Barbarian 0) in two fields: `armor`, the points it has left, and `maxArmor`, the points it started with.

- **A hit lands on the armor first.** `absorbed = min(target.armor, damage)`; then `target.armor −= absorbed` and `target.health = max(0, target.health − (damage − absorbed))`. What the armor cannot take goes through to health on the same hit: a hit of 15 on a Knight with 10 armor left takes the 10 armor and 5 health.
- **Armor never comes back.** Nothing in a fight raises `armor`. At 0 it is gone, and its bar disappears (7.7).
- Armor protects health and nothing else. It does not change the wearer's own damage, speed or knockback, and it does not keep anybody out of the water (2.12).
- Health is never negative. A fighter is knocked out when its health reaches 0 (2.8).
- The damage of a hit is always the rule value above, even when the target had less health or armor left. The floating number, the `hit` event and the training statistics all use the rule value.
- The dummy takes damage by the same rule, with 0 or 25 points of armor (2.9). It never attacks.
- A blow whose damage is 0 (a base damage of 0, which only a changed config can produce) is still a full hit: the event, the number, the flash, the knockback, the reaction and the statistics all happen.
- `step` takes `baseDamage`, `armor` and `maxArmor` from the fighter and dummy records in the state (copied from the class at creation), not from `config.classes`.

What it takes to knock a fighter out, when every swing lands:

| Attacker → Defender | The defender has | Knocked out by |
|---|---|---|
| Knight → Barbarian | 100 health | the 9th hit |
| Barbarian → Knight | 25 armor and 100 health | the 6th hit (15, 15, 45, 15, 15, 45); the 9th when no hit is powered |
| Knight → Knight | 25 armor and 100 health | the 11th hit |
| Barbarian → Barbarian | 100 health | the 5th hit (15, 15, 45, 15, 15) |

Until 16 Dec 2026 armor was a number taken off every hit (`damage = max(0, baseDamage × power − armor)`, with 5 for the Knight: a Barbarian's hit on a Knight was 10, or 40 powered, and a Knight's hit on a Knight 5). The owner replaced that rule with the pool.

### 2.5 Movement

Each tick a fighter receives an input frame (section 6.2). A living fighter moves in exactly one of three ways on a tick, the first that applies:

1. **Knocked back** (`knockback` is not null): its own input moves nothing. It is displaced by this tick's knockback step (2.7).
2. **Rolling** (`roll.active`): its move vector is ignored. It is displaced by this tick's roll step (2.11).
3. **Walking:** take the sanitised move vector `(moveX, moveY)`, length ≤ 1, and move by `move × speed / tickRate`, with `speed = fighter.moveSpeed × fighter.speedFactor × f`, where `f = fighter.swingMoveFactor` (the kit's `swing.moveFactor`: 0.5 for a Knight, 1 for a Barbarian) during the `windup` and `active` swing phases and 1 otherwise. `speedFactor` is always 1 (a spare field).

`fighter.moving` is true only on a tick where the fighter walked with a move vector that is not zero. After the movement, body overlaps are resolved and the shore hold is applied (below).

Velocity is applied instantly (no acceleration) so movement feels crisp. Smoothing is a rendering concern. `vx, vy` record `(position after the collision passes − position before the movement) × tickRate`.

**Bodies and the shore.** Fighters and the dummy are solid circles on the ground plane (`fighter.radius` 26 wu, dummy radius 22 wu). One pass is:

1. each living fighter against the dummy: push the fighter out along the centre line (the dummy never moves; if the centres coincide, that is, lie closer together than the tolerance of section 1, push the fighter toward −x),
2. living fighter against living fighter, unless one of the two is rolling (a roll passes through the other fighter): push each one half of the overlap apart (if the centres coincide, in the same sense, the lower id moves toward −x and the higher id toward +x),
3. **the shore hold:** every living fighter that was not knocked back on this tick (and, once `state.result` is set, every living fighter) is held to `|position| ≤ hold`, with `hold = max(grassRadius − radius, r0)` and `r0` its distance from the arena centre before this tick's movement. A fighter beyond its hold is moved back onto it along the line from the arena centre through its position. "Knocked back on this tick" means that `knockback` was not null when the movement step began.

The pass runs 4 times per tick. The hold is exact after the last pass. When two fighters are pinned against their holds a small overlap between them (under 1 wu) may remain; that is accepted. One case is larger: on the tick a roll ends inside the other fighter right at the hold line, up to 3.25 wu of overlap can remain, about 0.2 wu one tick later, and nothing (within the tolerance of section 1) six ticks later.

What the hold means: walking, rolling and a push from the other fighter never take a fighter closer to the water than `grassRadius − radius` (184 wu from the centre: its whole body is on the grass). A fighter that a knockback left between that line and the shore line stays where it stopped, and from there it can only move inward. A fighter that is being knocked back is not held at all: that is the one way into the water (2.12).

A defeated fighter is not solid. It does not move, except that a fighter in the water finishes its plunge (2.12).

### 2.6 Swing

A swing is one attack. Its timing comes from the fighter's kit (`kit = config.kits[fighter.classId]`). Tick counts: `W = fighter.windupTicks = ticks(kit.swing.windup)`, `A = fighter.activeTicks = ticks(kit.swing.active)`, `C = ticks(kit.swing.cooldown)`, recover length `R = max(0, C − W − A)`, and the swing length `L = fighter.swingTicks = W + A + R`. `R` never goes below 0: if a config makes the cooldown shorter than the windup plus the hit window, a swing still runs its whole windup and its whole hit window and simply has no recover, so a swing can always hit. One function in the simulation, `swingTiming(classId, config)`, returns `{ windup: W, active: A, length: L }`, and the three fighter fields always come from it.

| | W | A | C | R | L |
|---|---|---|---|---|---|
| Knight | 7 | 6 | 27 | 14 | 27 |
| Barbarian | 12 | 6 | 45 | 27 | 45 |

| Phase | Ticks since swing start (`elapsed`) | Meaning |
|---|---|---|
| `ready` | n/a | A new swing may start |
| `windup` | 0 ≤ elapsed < W | Committed, no hit yet |
| `active` | W ≤ elapsed < W + A | The hit window: the arc is tested every tick |
| `recover` | W + A ≤ elapsed < L | Follow-through, no hit |

- **Cooldown.** `L = max(C, W + A)`, which is `C` with the values of section 3: holding attack produces swing starts exactly 27 ticks (0.45 s) apart for a Knight and 41 ticks apart for a Barbarian (0.68 s is 40.8 ticks, and a time becomes the nearest whole number of ticks).
- **Press.** A press is the attack input going from false to true between two consecutive ticks (a single tick of `attack = true` counts). A press sets `bufferLeft = ticks(swing.inputBuffer)` = 9. The buffer counts down by the timer rule of 2.10, so a press on tick `P` can start a swing on ticks `P` to `P + 8`, not on `P + 9`.
- **Start.** A living fighter in `ready` that is not rolling starts a swing on a tick where `attack` is true or `bufferLeft > 0`. Starting sets `phase = 'windup'`, `elapsed = 0`, `swing.angle = aim`, `hitIds = []`, `count += 1`, `bufferLeft = 0`, and emits `swing`. A fighter that is being knocked back can start a swing.
- **Advance.** On each later tick `elapsed` increases by 1 before the phase is read. When `elapsed` reaches `L` the fighter returns to `ready` (`elapsed = 0`, `hitIds = []`; `angle` and `count` keep their values) and may start a new swing on that same tick. A swing runs on while its fighter is knocked back or rolls (a roll can only start in `recover`, 2.11).
- **Miss.** On the tick `elapsed` reaches `W + A` (the hit window has closed) a swing that hit nothing (`hitIds` is empty) sets the fighter's `streak` to 0 (2.13).
- **Aim lock.** `swing.angle` is the fighter's aim on the start tick. The fighter's `aim` stays equal to `swing.angle` through `windup` and `active`, and follows the input again from `recover` (unless a roll then locks it, 2.11).
- **Arc.** A circular sector on the ground plane with its apex at the attacker's position, radius `kit.swing.reach` and total width `kit.swing.arcDegrees` of the attacker's kit (86 wu and 90° for both classes today), centred on `swing.angle`.
- **Hit test** against a target circle (centre `T`, radius `tr`), with `d = |T − attacker|` and `half = arcDegrees / 2` in radians:
  - if `d > reach + tr`: miss,
  - else if `d ≤ tr`: hit,
  - else hit when `|wrap(angleTo(T) − swing.angle)| ≤ half + asin(min(1, tr / d))`.

  This formula is the definition of a hit and is what `arcHit` implements. It is slightly more generous than exact sector contact near the two far corners of the arc (by a few wu).
- **Once per target.** A swing records the ids it has hit in `hitIds`. One swing can hit a given target at most once.
- **Targets.** Every other living fighter, and the dummy when it is not broken.
- A fighter may move while swinging, at its kit's `swing.moveFactor` during `windup` and `active`: a Knight at half speed, a Barbarian at full speed. So a mace swing begun at the edge of reach still lands on a target that walks straight away, and a sword swing begun there does not (2.14).

### 2.7 Hit effects

When a swing hits a target on tick `T`:

1. The attacker's streak and the power of the hit are worked out (2.13), then the damage is computed and lands on the target: on its armor first, and what the armor cannot take on its health (2.4).
2. A `hit` event is emitted (6.2). The client shows a floating damage number at the target.
3. **Flash.** The target's `flashLeft` is set to `ticks(hit.flashTime)` = 7.
4. **Knockback (fighters).** The numbers come from the attacker's kit: `distance = kit.knockback.distance`, times `kit.combo.knockbackFactor` for a powered hit (Knight 30 wu; Barbarian 55 wu, powered 82.5 wu), and `N = ticks(kit.knockback.time)` (Knight 9, Barbarian 12). The target is pushed that distance along the direction attacker → target (or along `swing.angle` if the two positions coincide), spread over `N` ticks with a linear ease-out. The hit sets `knockback = { dirX, dirY, k: 0, total: N, distance }` and moves nothing on tick `T`. The movement step of tick `T + 1` applies displacement `k = 0`, and so on; displacement `k` is `distance × 2(N − k) / (N(N + 1))`. After displacement `N − 1` (tick `T + N`) `knockback` is set to `null`. A new hit replaces any knockback in progress. While `knockback` is not null the target's own input moves nothing (2.5) and it cannot start a roll (2.11); it can still aim and swing. A knockback is subject to body collision but not to the shore hold (2.5), so it can carry the target into the water (2.12). If the target was rolling, the hit ends its roll (2.11).
5. **Knockback (dummy).** The dummy is stationary and is never displaced. Its knockback is shown as a wobble away from the blow. The hit sets `lastHitTick = T`.
6. **Hit reaction (fighters).** `hitReactLeft` is set to `ticks(hit.reactTime)` = 15. It drives an animation only: apart from the slide of the knockback itself there is no stun, and a hit does not interrupt the target's own swing.
7. `lastHitAngle` of the target is set to the direction of the blow: attacker → target, or `swing.angle` if the two positions coincide (closer together than the tolerance of section 1; the knockback direction of item 4). The `hit` event carries the same angle. Like every stored angle it lies in (−π, π]: a direction of exactly −π is stored as π.

Hits are **simultaneous within a tick**: all hit tests of a tick are evaluated first, then all hits are applied in ascending attacker id. Two fighters can hit each other on the same tick.

### 2.8 Defeat

A fighter is defeated in one of two ways: its health reaches 0 (a knockout), or it falls into the water (a ring-out, 2.12).

- **Defeat.** On the tick a fighter is defeated: `alive = false`, `defeatedAtTick = tick`, a `defeat` event is emitted, its swing is cancelled (`phase = 'ready'`, `elapsed = 0`, `hitIds = []`; `angle` and `count` keep their values), its roll is cancelled (`roll.active = false`, `roll.elapsed = 0`), and `knockback = null`, `vx = vy = 0`, `bufferLeft = 0`, `rollBufferLeft = 0`, `attackHeld = false`, `rollHeld = false`, `moving = false`. It ignores input from then on. Its `flashLeft`, `hitReactLeft` and `rollCooldownLeft` keep counting down. Defeat is final: `step` never sets `alive` back to true, and a defeated fighter is never a target. A fighter that falls into the water differs in one point: its `knockback` is not cleared but replaced by its plunge (2.12).
- In a duel, on the tick a fighter is defeated the simulation sets `state.result` and emits `result`: the other fighter wins, with `reason: 'ko'` when the loser's health reached 0 and `reason: 'ringout'` when the loser fell into the water; if both are defeated on the same tick, in whichever ways, it is a draw (`winnerId: null`, `reason: 'draw'`).
- Once `state.result` is set, no swing and no roll can start and no hit is applied. The survivor can still move (a roll or a knockback that was under way finishes) and bodies stay solid. From then on the shore hold of 2.5 applies to every living fighter, knocked back or not, so nobody ends up in the water after the fight is decided. The first result stands: a result that is set never changes.
- The client plays the defeat animation, waits `duel.resultDelay`, then shows the result screen with **Rematch** and **Back to Menu** (phases 3 and 4). A draw shows the same two buttons.

### 2.9 Dummy (Training)

- Stands at the `training.dummy` position (the arena centre). Never moves, never attacks.
- 100 health, and 0 or 25 points of armor (2.4), set by the player: `armor` is what it has left, `maxArmor` the setting.
- On the tick its health reaches 0 it **breaks** (once): `broken = true`, `resetLeft = ticks(training.dummy.resetDelay)` = 72, `breakCount += 1`, and `dummyBroken` is emitted. It cannot be hit while broken. It stays solid.
- When `resetLeft` reaches 0 it **resets**: `health = maxHealth`, `armor = maxArmor`, `broken = false`, `lastResetTick = tick`, and `dummyReset` is emitted. Nothing else changes. So a dummy that breaks on tick `B` is back at full health, with its armor, on tick `B + 72`, and can be hit again on that same tick.
- Setting the dummy's armor (`setDummyArmor`) gives it that much armor, whole: `maxArmor` and `armor` both take the value, also when the value is the one it already had (so the second press of a toggle mends the armor). It does not change the dummy's health or the statistics, and it works while the dummy is broken.

### 2.10 Order of one simulation tick

`step(state, inputs)` advances exactly one tick, in this order:

1. `state.tick += 1`.
2. **Timers.** Decrement `flashLeft`, `hitReactLeft`, `bufferLeft`, `rollBufferLeft` and `rollCooldownLeft` on every fighter and `flashLeft` on the dummy (never below 0). If the dummy is broken, decrement `resetLeft`; when it reaches 0 the dummy resets (2.9).
3. **Countdown (duel only).** If `countdownLeft > 0`, decrement it; when it reaches 0 emit `fight`. While `countdownLeft > 0` after this decrement, each living fighter only updates its `aim`, `attackHeld` and `rollHeld` from its input, and steps 4 to 8 are skipped.
4. **Fighters, ascending id, living only:** (a) sanitise the input; (b) detect an attack press and a roll press and set `bufferLeft` and `rollBufferLeft`, then set `attackHeld` and `rollHeld`; (c) advance the swing (`elapsed`, phase, the miss rule, return to `ready`) and then the roll (`elapsed`, the end of the roll); (d) set `aim` (`roll.angle` while rolling, else the locked `swing.angle` during `windup` and `active`, otherwise the input aim); (e) start a roll if allowed (2.11); (f) start a swing if allowed (2.6, 2.8). A roll is tried before a swing, so a fighter that could start either starts the roll; it emits at most one of `roll` and `swing` on a tick.
5. **Movement.** Each living fighter moves in one of the three ways of 2.5 (knocked back, rolling or walking). A fighter in the water moves by its plunge (2.12).
6. **Collisions.** Four passes of body overlaps and the shore hold (2.5).
7. **Hits.** Unless `state.result` is set: evaluate all hit tests using the positions after step 6, then apply all hits (emit `hit`).
8. **Defeats.** Unless `state.result` is set, each living fighter is checked once, in ascending id: one whose position after step 6 is beyond the shore line falls into the water (2.12; emit `splash`, then `defeat`); otherwise one at 0 health is knocked out (emit `defeat`). Then break the dummy if its health is 0 and it is not already broken (emit `dummyBroken`); in a duel, if a fighter was defeated on this tick and no result is set yet, set `state.result` and emit `result` (2.8).

**Timer rule.** A timer set to `N` on tick `T` reads `N` after tick `T`, `N − 1` after tick `T + 1`, and 0 after tick `T + N`.

`step` returns the events of that tick in emission order. The simulation is deterministic: in one JavaScript engine the same state and inputs always produce the same next state and events. It uses no wall clock and no `Math.random`. Between two engines (Node and Chrome against Safari or Firefox) the results agree only to the last bits of a number, because the language does not fix the last bit of `Math.atan2`, `Math.asin`, `Math.sin` and `Math.cos`. To keep the difference that small the simulation computes every length as `Math.sqrt(x × x + y × y)` and never calls `Math.hypot`. Nothing in the game needs two engines to agree bit for bit: online the server's state is the truth and every snapshot corrects the client (9.2).

**Worked example.** A Barbarian stands in range of the armor 0 dummy and holds attack from tick 1. The swing starts on tick 1. The phase is `active` on ticks 13 to 18 and the hit lands on tick 13 for 15. Swings start on ticks 1, 42, 83, 124 and 165, and hits land on ticks 13, 54, 95, 136 and 177 for 15, 15, 45, 15 and 15: the third is the powered hit (2.13). The fifth hit breaks the dummy on tick 177 (105 total damage, 2.9 s after the first swing started). The dummy resets on tick 249. A Knight in the same place hits on ticks 8, 35, 62 and so on, every 27 ticks, for 12 each, and breaks the dummy with its ninth hit on tick 224 (108 total damage). Against the dummy with 25 armor the Barbarian's hits are the same numbers, landing as 15 (armor 10 left), 15 (armor 0, health 95), 45 (health 50), 15, 15 and 45: the dummy breaks with the sixth hit on tick 218. The Knight's hits take the armor to 13, 1 and 0 (the third also takes 11 health), and its eleventh hit breaks the dummy on tick 278.

### 2.11 Roll

A roll is a quick tumble in a straight line. It is fast for the Knight and slow for the Barbarian, and it gives no protection: a rolling fighter is hit like any other.

Tick counts and numbers come from the kit: `N = fighter.rollTicks = ticks(kit.roll.time)` (Knight 15, Barbarian 27), `kit.roll.distance` (120 wu for both) and `ticks(kit.roll.cooldown)` (Knight 180, a pause of 3 s; Barbarian 150, 2.5 s).

- **Press.** A press is the roll input going from false to true between two consecutive ticks. A press sets `rollBufferLeft = ticks(roll.inputBuffer)` = 21, which counts down by the timer rule of 2.10. Holding the input does not repeat: every roll needs its own press. The buffer is longer than the attack's on purpose: it outlasts the windup and hit window of either class (13 and 18 ticks) and any knockback (9 and 12 ticks), so a press made while a roll cannot start yet is not lost: the roll starts on the first tick it may, as long as its cooldown is over by then. (Two locks one after the other can still outlast it: a hit's knockback that begins as a hit window closes, for example.)
- **Start.** A living fighter starts a roll on a tick where all of these hold: `rollBufferLeft > 0`; no roll is under way; `rollCooldownLeft` is 0; `knockback` is null; its swing phase is `ready` or `recover` (after step 4c); the countdown is over and `state.result` is not set. Starting sets `roll.active = true`, `roll.elapsed = 0`, `roll.angle = aim` (this tick's aim, step 4d), `roll.count += 1`, `rollBufferLeft = 0`, and emits `roll`.
- **Movement.** A roll moves the fighter `kit.roll.distance` along `(cos roll.angle, sin roll.angle)`, spread over `N` ticks with the linear ease-out of the knockback: the movement step of the start tick applies displacement 0, and the displacement on a tick is `distance × 2(N − e) / (N(N + 1))` with `e = roll.elapsed`. The fighter's own move vector is ignored while it rolls.
- **Advance and end.** On each later tick `roll.elapsed` increases by 1 in step 4c. When it reaches `N` the roll ends: `roll.active = false`, `roll.elapsed = 0`, `rollCooldownLeft = ticks(kit.roll.cooldown)` (`roll.angle` and `roll.count` keep their values). On that tick the fighter walks again and may start a swing. Roll starts of one fighter are therefore at least `N + ticks(kit.roll.cooldown)` ticks apart when the roll runs its full time: 195 for a Knight, 177 for a Barbarian. The pause is long on purpose: a roll answers one swing, not every swing (2.14). A roll that a hit cuts short starts its cooldown at the hit (below), so the next one can come that much sooner.
- **Aim lock.** While it rolls, the fighter's `aim` equals `roll.angle`.
- **No swing starts during a roll.** A swing in its `recover` phase runs on while the fighter rolls. An attack press made during the roll waits in its buffer as always, and a held attack starts a swing on the tick the roll ends.
- **Through the other fighter.** While either fighter rolls, the two do not push each other apart (2.5): a roll passes through the opponent. When the roll ends inside the opponent, the ordinary body pass separates the two on that tick. The dummy stays solid for a rolling fighter, and so does the shore hold: a roll toward the water stops at the hold.
- **Still a target.** A rolling fighter is hit like any other. A hit ends the roll at once (`roll.active = false`, `roll.elapsed = 0`, the cooldown starts) and its knockback starts on the next tick as usual. A roll never cancels a knockback: while `knockback` is not null no roll can start.

### 2.12 The water

- **Falling in.** In step 8 of a tick, a living fighter whose position is beyond the shore line (`|position| > grassRadius`) falls into the water. "Beyond" means by more than the tolerance of section 1: a push that ends exactly on the line is safe, whatever the rounding of its steps. Only a knockback can carry it there (2.5). The check is not made once `state.result` is set.
- A fighter that falls in is defeated (2.8) whatever health it has left; its health is not changed. In addition `inWater = true`, a `splash` event is emitted before its `defeat` event, with the fighter's position on that tick, and its `knockback` is replaced by the **plunge**: `{ dirX: x / r, dirY: y / r, k: 0, total: ticks(water.plungeTime), distance: max(0, grassRadius + waterWidth / 2 − r) }` with `r = |position|` (18 ticks; it drifts straight out to the middle of the water ring). In the movement step of the following ticks the plunge moves it like a knockback, with no collision and no hold, until `knockback` is null again. It then stays where it is: floating in the middle of the ring.
- **Result.** The other fighter wins with `reason: 'ringout'`. If both fall on the same tick, or one falls on the tick the other is knocked out, it is a draw (2.8).
- A fighter in the water is never a target, is not solid, and ignores input.
- In Training nothing ever hits the player, so the player cannot reach the water.

### 2.13 Combo (the Barbarian's third hit)

A kit may have a combo: `kit.combo = { hits, damageFactor, knockbackFactor }`. The Barbarian's is `{ hits: 3, damageFactor: 3, knockbackFactor: 1.5 }`; the Knight's is `null`.

- Every fighter has a `streak`, the number of its swings in a row that have hit. For a kit without a combo it stays 0.
- **A hit counts.** When a swing of a fighter with a combo hits (2.7 item 1), `streak += 1`. If `streak` now equals `combo.hits`, the hit is **powered**: its damage uses `power = combo.damageFactor` (2.4), its knockback distance is multiplied by `combo.knockbackFactor` (2.7), and `streak` returns to 0. The `hit` event carries `power` (1, or the damage factor) and `streak` (the attacker's streak after the hit: 1, 2, 0, 1, …).
- **A miss resets.** A swing whose hit window closes without a hit sets `streak` to 0 (2.6).
- Nothing else changes the streak: not being hit, not rolling, not time. A Barbarian who has landed two hits keeps the powered hit ready until the next swing lands or misses.
- In every mode a swing has at most one possible target (the other fighter, or the dummy), so a swing hits at most once and adds at most 1.
- Hits on the dummy count like hits on a fighter.
- The streak is visible to both players (7.7).

### 2.14 Balance

The owner asked for two classes that are both good to play and that differ in how they are played, not in how strong they are. The kit numbers and the size of the island (section 3) are chosen for that, and they are checked with simulated fights, not by feel.

**How the two classes differ**

- **The trade.** The Knight deals 12 a hit and has 100 health to get through. The Barbarian deals 15, and 45 with every third hit in a row, and has 125 to get through: the Knight's 25 armor and its 100 health (2.4). In a plain exchange of blows the Knight lands one every 0.45 s and the Barbarian one every 0.68 s. With every swing landing, the Knight takes 27% of what the Barbarian has a second, and the Barbarian 29% of what the Knight has; when two swings in ten miss the two are level; below that the Knight is ahead. (Until 27 Dec 2026, with 10 a hit for the Knight and a mace swing every 0.75 s, the two figures were 22% and 27% and the level point nearly four misses in ten. Under the armor rule of before 16 Dec 2026 they were also 22% and 27%, and the level point three misses in ten.) The Barbarian is the stronger the better its swings connect, and the Knight wins by making them miss.
- **Swinging on the run.** A Knight slows to half speed while its sword winds up and hits; a Barbarian keeps its full speed. The mace needs 0.20 s to arrive, the sword 0.12 s. If the Barbarian slowed down too, a Knight could walk out of every mace swing, and between good players the big third hit would almost never land: that is what the first kit numbers did. Now a mace swing that starts in reach lands on a fighter who only walks away. Getting out of it takes a roll.
- **The roll.** The Knight's roll is over in a quarter of a second and takes it out of reach or away from the shore; the Barbarian's takes almost twice as long for the same distance. The quicker roll comes back more slowly: after 3 s, against 2.5 s. A Barbarian's three swings take 2.05 s (2.25 s until 27 Dec 2026), so a roll takes a Knight away from one swing of a streak and not from every one. (With the first value, 1 s for both, it took the Knight away from all of them.)
- **The shore.** A Barbarian's hit pushes almost twice as far as a Knight's (55 wu against 30), and a powered hit almost three times as far (82.5 wu). The island is small: its shore is 210 wu from the centre and the fighters start 75 wu from it. A Barbarian's three hits in a row carry a fighter 192.5 wu, so a fighter who takes all three a few steps out from the centre ends in the water. A fighter with its back to the water and less than a push from the shore line is one hit from losing. The Knight's push wins at the very edge only, or with two hits in a row on a fighter that cannot get away. The push does more than threaten the water: every hit also puts the Knight out of its own reach for a moment, so the length of the Barbarian's push is the strongest single number for the balance between the two (below).

**The check.** `node tools/balance.mjs` plays fights between scripted players. A script is a set of nineteen habits: how close to stand, when to swing, when to back off, what to spend the roll on, how to use the shore, and so on. Both players of a fight always have the same skill: the same reaction time, the same errors in judging distance and in aiming, the same share of lapses.

| Skill | Reaction time | Distance error | Aim error | Lapses |
|---|---|---|---|---|
| novice | 0.33 s | 16 wu | 0.25 rad | 12% |
| average | 0.25 s | 9 wu | 0.12 rad | 6% |
| expert | 0.18 s | 4 wu | 0.05 rad | 2% |

The tool has three measures. Each gives the Knight's share of the fights against the Barbarian, a draw counted as half, so 50% is even.

- **Crowd** (`--crowd`): twenty scripts whose habits are drawn at random, the same twenty for both classes; every Knight script fights every Barbarian script. This is play that has not been thought through.
- **Pool** (`--pool`): the best scripts that the tool's searches have found for each class (`tools/balance/champions.json`), every Knight script against every Barbarian script, with each side free to choose its best mix of them. This is play that has been thought through.
- **Search** (no flag): a new search for the best script of each class against the other, under the current numbers. It can find a way of playing that the pool does not hold yet. Its result moves by about ten points from one run to the next, so it is the third measure and not the only one.

Results on 15 Dec 2026. "First numbers" are the kits as first built: half speed for both classes while swinging, 1 s between rolls for both, an island of 270 wu, a Barbarian push of 60 wu. The first numbers were measured with one crowd, the final ones with three.

| Measure | Skill | First numbers | Final numbers |
|---|---|---|---|
| Crowd | novice | 58% | 50%, 46% and 46% in three crowds |
| | average | 58% | 48%, 44% and 42% |
| | expert | 65% | 51%, 50% and 43% |
| Pool | novice | 72% | 47% |
| | average | 90% | 58% |
| | expert | 97% | 64% |
| Search | novice | not run | 51% |
| | average | not run | 65% |
| | expert | not run | 68% |

How the final numbers were reached:

1. With the first numbers the Knight won in every measure, and seven to nine fights in ten between the best scripts. A Knight could walk out of every mace swing and roll away from every third one.
2. The Barbarian got its full speed while swinging, the Knight a longer wait between rolls (3 s), and the island became smaller (210 wu). The pool then read 50%, 51% and 64%, and the crowds 44% to 47% at the novice level.
3. A new search under those numbers found a better way to play the Barbarian at the novice level: stay in the middle and push. A third of its wins were falls into the water. Its table read 40%, 54% and 58%, and with its scripts in the pool the pool read 39%, 52% and 60%.
4. The Barbarian's push was then measured at 60, 55 and 50 wu. Five wu less moves the pool by about seven points towards the Knight at every level, and the crowds by about two and a half. At 55 wu the novice level, the nearest to how people play, is nearest to even, and 55 wu is the value in section 3.
5. A search under the final numbers read 51%, 65% and 68%. With its scripts in the pool the pool did not move (47%, 58% and 64%): Barbarian scripts that were already in it hold the new Knight scripts.

What the numbers say:

- **At the novice level all three measures are within four points of even:** 46% to 50% in the crowds, 47% in the pool, 51% in the search. A third of a second to react is the level nearest to how people play online, where the network adds to a person's own reaction time. With the first numbers the Knight won seven to nine fights in ten between the best scripts.
- **Between players who have not thought their play through, the Barbarian is a little ahead at every level:** it wins 52 to 55 fights in a hundred on average. Its plan is simple (get close, keep swinging) and its mistakes cost less.
- **The faster both players react, the better the Knight does when both play their class as well as the tool can:** 58% in the pool and 65% in the search at a quarter of a second, 64% and 68% at the expert level. Players that fast keep a Knight away from the shore (one such fight in a hundred ends in the water, against one in five at the novice level) and get it out of more mace swings, and then the sword wins the exchange of blows. The Knight gains more from practice. No single number brings these levels to even without making the Barbarian the better class for everybody slower; it is left as it is and stated here. If play between people shows the same, the next change to try is one that gives the Barbarian less from the water and more in the exchange of blows (a shorter push with a faster or longer swing).
- **A slower level than novice,** run once and not part of the tool (0.45 s to react, errors of 22 wu and 0.3 rad, 18% lapses): 46% in three crowds and 56% in the pool.
- Between one in thirteen and one in five of the crowds' fights end in the water, one in five in the novice pool, and one in a hundred between the best scripts of the higher levels.
- Fights between scripts last 6 to 10 s, because scripts do not hesitate. The measure is the share, not the length.

**How exact the numbers are.** A crowd depends on which twenty scripts were drawn: three crowds differ by up to eight points at one level. The pool moves by several points when scripts are added to it and by two or three with the number of fights. A search moves by about ten points between runs. A difference of a few points is not a finding.

**What the check is not.** No person played these fights. They have no network delay. A script's habits are a model of play, and a model can miss a way of playing. The numbers are the reason for the kit values; they are not a promise about any two people.

**Measured again on 16 Dec 2026, under the armor rule of 2.4** (25 points on top of health instead of 5 off every hit; no kit number was changed): the three crowds read 49%, 46% and 46% at the novice level, 48%, 44% and 41% at the average level and 51%, 50% and 43% at the expert level; the pool read 48%, 58% and 64%. Every figure is within a point of the final numbers in the table above, so the change of the rule did not move the balance. The reason is in the hit counts: a Barbarian that lands its third hits needs six blows for a Knight under either rule (10, 10, 40, 10, 10, 40 for 100 health before; 15, 15, 45, 15, 15, 45 for 25 armor and 100 health now), and seven when only one of its hits is a powered one, under either rule; only a Barbarian that never lands three in a row gains a blow (nine instead of ten). The tool's own control fights (`node tools/balance/sanity.js`, one fixed way of playing for both classes) gave the Knight 1,304 of 4,000 fights before the change and 1,305 after it. The scripted players now read who is ahead from the share of health and armor each fighter has left, as the time limit does (9.3). No new search was run under the new rule.

**Changed and measured again on 27 Dec 2026.** The owner asked for a Knight that does 12 damage instead of 10. By itself that makes the Knight the stronger class. It needs nine hits for a Barbarian instead of ten, and eleven for another Knight instead of thirteen. In a plain exchange of blows its ninth hit lands 3.72 s after the first swings began, before the Barbarian's sixth blow (3.95 s); at 10 damage its tenth hit came 0.22 s after that blow. A counterweight for the Barbarian was looked for with the same three crowds and the same pool as on 16 Dec 2026 (crowds: the mean of the three):

| Knight's base damage | Barbarian | Crowds: novice, average, expert | Pool: novice, average, expert |
|---|---|---|---|
| 10 | push 55 wu, a swing every 45 ticks (0.75 s): the numbers until this day | 47.2%, 44.4%, 48.1% | 48.0%, 58.0%, 63.8% |
| 11 | the same | 47.2%, 44.2%, 47.7% | 47.6%, 58.6%, 62.8% |
| 12 | the same | 54.5%, 52.2%, 56.1% | 59.8%, 72.9%, 74.7% |
| 12 | push 60 wu | 51.4%, 49.1%, 52.7% | 51.5%, 65.6%, 71.1% |
| 12 | push 65 wu | 48.8%, 46.0%, 48.8% | 43.4%, 58.3%, 63.6% |
| 12 | a swing every 43 ticks | 50.8%, 47.1%, 51.7% | 50.4%, 65.5%, 73.6% |
| 12 | a swing every 42 ticks (0.70 s) | 48.8%, 44.6%, 49.4% | 49.8%, 61.3%, 71.8% |
| 12 | **a swing every 41 ticks (0.68 s)** | 46.8%, 42.6%, 46.8% | 48.7%, 59.9%, 65.9% |
| 12 | a swing every 40 ticks | 44.8%, 40.4%, 44.0% | 41.5%, 56.7%, 66.1% |

A Knight with 11 changes nothing, because it needs the same ten and thirteen hits. With 12 and no counterweight the Knight wins 55 fights in 100 in the crowds and 60 to 75 between the best scripts. The owner chose the faster swing, every 0.68 s, which the simulation plays as 41 ticks. It is the change the notes of 15 Dec named as the next to try ("more in the exchange of blows"), it leaves the shore as it was, and it brings every measure back to within about two points of where it stood: the three crowds read 49%, 45% and 46% at the novice level, 46%, 42% and 40% at the average level and 50%, 48% and 43% at the expert level; the pool reads 49%, 60% and 66%. A longer push does the same for the crowds but takes the pool's novice level to 43% (65 wu), and it would decide more fights in the water. With every swing landing the plain exchange is the Barbarian's again, by a tenth of a second: its sixth blow lands after 3.62 s, the Knight's ninth hit after 3.72 s. The tool's control fights gave the Knight 1,437 of 4,000 fights (1,305 before). For a player the fights are a little shorter and both weapons count for more: a Knight's hit takes 12 instead of 10, and a Barbarian's three swings take 2.05 s instead of 2.25 s. The pool's scripts are the ones found under the earlier numbers; no new search was run.

Mirror fights are even by construction: both fighters have the same kit, the simulation treats the two seats alike, and simultaneous hits and falls are draws.

---

## 3. Constants

All gameplay numbers live in one object, `CONFIG`, in `src/config.js`. No other file may contain a gameplay number (a damage, health, armor, speed, distance, radius, angle or duration that affects the simulation). Presentation numbers are not gameplay: art colours and animation lengths live in `src/render/style.js`; effect timings and particle counts live in the client file that uses them.

```js
export const CONFIG = deepFreeze({
  version: 6,
  tickRate: 60, // simulation ticks per second

  arena: {
    grassRadius: 210, // wu, the island: grass up to the shore line
    waterWidth: 134, // wu, the water ring around the island
  },

  classes: {
    // LOCKED (swapped on the owner's word, 14 Dec 2026: the Knight has the armor, the Barbarian the damage;
    // on 16 Dec 2026 the owner made the armor 25 points on top of the health instead of 5 off every hit)
    knight: { id: 'knight', name: 'Knight Capybara', weapon: 'Sword', maxHealth: 100, baseDamage: 12, armor: 25 },
    barbarian: { id: 'barbarian', name: 'Barbarian Capybara', weapon: 'Mace', maxHealth: 100, baseDamage: 15, armor: 0 },
  },

  kits: {
    // How each class fights (asked for by the owner on 15 Dec 2026). Times in s, distances in wu.
    knight: {
      // cooldown: from a swing start to the next possible one; reach: wu from the attacker's position;
      // arcDegrees: total arc width, centred on the aim; moveFactor: speed multiplier during windup and active
      swing: { windup: 0.12, active: 0.1, cooldown: 0.45, reach: 86, arcDegrees: 90, moveFactor: 0.5 },
      knockback: { distance: 30, time: 0.15 }, // dealt to the fighter it hits
      roll: { distance: 120, time: 0.25, cooldown: 3.0 }, // cooldown: from the end of a roll to the next possible one
      combo: null,
    },
    barbarian: {
      swing: { windup: 0.2, active: 0.1, cooldown: 0.68, reach: 86, arcDegrees: 90, moveFactor: 1 },
      knockback: { distance: 55, time: 0.2 },
      roll: { distance: 120, time: 0.45, cooldown: 2.5 },
      combo: { hits: 3, damageFactor: 3, knockbackFactor: 1.5 }, // every third hit in a row
    },
  },

  fighter: {
    // identical for both classes
    radius: 26, // wu, body circle on the ground plane
    moveSpeed: 210, // wu per second
  },

  swing: {
    // identical for both classes (reach and arc are part of each kit)
    inputBuffer: 0.15, // s an early attack press is remembered
  },

  roll: {
    inputBuffer: 0.35, // s an early roll press is remembered: longer than any windup + hit window and any knockback
  },

  hit: {
    flashTime: 0.12, // s
    reactTime: 0.25, // s, animation only
  },

  water: {
    plungeTime: 0.3, // s a fighter that fell in takes to drift to the middle of the water ring
  },

  training: {
    playerSpawn: { x: -130, y: 0, aim: 0 },
    dummy: { x: 0, y: 0, radius: 22, maxHealth: 100, armorOptions: [0, 25], defaultArmor: 0, resetDelay: 1.2 },
    dps: { gap: 3.0 }, // s the dummy stands without being hit before a string of hits ends (8.1 "Damage per second")
  },

  duel: {
    // online fights
    spawns: [
      { x: -135, y: 0, aim: 0 },
      { x: 135, y: 0, aim: Math.PI },
    ],
    countdown: 3.0, // s before "Fight!"
    resultDelay: 1.5, // s the client waits between the result and the result panel
    timeLimit: 120, // s of fighting before an online fight is decided on what each fighter has left
  },

  computer: {
    // The computer opponent that Quick Match brings in when no player turns up (SPEC 8.4). Times in s, distances in wu.
    wait: { min: 5, max: 5 }, // a search lasts this long before the computer steps in (drawn evenly between the two)
    grace: 2, // s the page gives the server to answer once that wait is over: no search lasts longer than max + grace
    name: 'Computer',
    // How well it plays, from the easiest level to the hardest. reaction: how late it sees the other fighter;
    // distance, aim and timing: the size of its errors in judging how far the other is, where it is and how far along
    // its swing is (wu, rad, s); lapse: the share of its decisions that are slips; rhythm: how often it reads the beat
    // of a fighter that swings without a pause, and steps in between two swings
    levels: [
      { reaction: 0.45, distance: 22, aim: 0.3, timing: 0.12, lapse: 0.22, rhythm: 0 },
      { reaction: 0.4, distance: 16, aim: 0.26, timing: 0.07, lapse: 0.14, rhythm: 0.25 },
      { reaction: 0.25, distance: 9, aim: 0.12, timing: 0.05, lapse: 0.06, rhythm: 0.6 },
      { reaction: 0.21, distance: 6, aim: 0.08, timing: 0.035, lapse: 0.04, rhythm: 0.85 },
      { reaction: 0.18, distance: 4, aim: 0.05, timing: 0.02, lapse: 0.02, rhythm: 1 },
    ],
    level: { start: 2, min: 1, max: 5 }, // one level up after the player wins a fight against it, one down after a loss
    // How long it keeps one plan, shortest and longest
    plans: { press: [0.6, 1.5], spar: [0.7, 1.9], reset: [0.35, 0.8], rest: [0.12, 0.35] },
    approach: {
      swordLead: 35, maceLead: 34, // wu beyond reach to commit against a closing target
      rush: 0.85, // chance to roll in on a passive opponent
      pressure: 0.55, // fraction of recent observations spent swinging
      patience: 0.55, // below this rhythm, allow extra room for mistakes
      confidence: 0.6, // beginner's fraction of normal lead on a moving fighter
      caution: 30, // wu of extra clearance a beginner wants before attacking
      chaseLead: 24, // shorter lead against fighters moving away
      recoil: 0.7, // fraction of the remaining push to allow for when attacking
      flank: 0.9, // rad off the line to end a long roll outside the guard
      evade: 0.17, // s before the expected hit to roll
      turnPause: 0.35, // s between reversals
    },
    // Spacing in body radii, except close (fraction of spare reach).
    spacing: {
      edge: 0.5, close: 0.25, far: 2, dry: 1.5, punish: 2, opening: 1, retreat: 1, rest: 1,
      sparScale: 2, sparOffset: 1.2, hoverScale: 0.6, hoverOffset: 0.2,
      eager: 0.5, careful: 0.9, charged: 0.25, stop: 0.3, start: 0.7,
    },
    decisions: {
      minTicks: 2, perReaction: 3, recent: 0.2, freeze: 0.25, blindSwing: 0.2,
      minPlanFactor: 0.75, planSpread: 0.5, switchSide: 0.35, clockPower: 4, defendLead: 0.3,
      minPress: 0.05, maxPress: 0.95,
    },
    footwork: {
      drift: 0.3, press: 0.35, circle: 0.45, deadZone: 0.3,
      minClosing: 1, minEscape: 0.5, // wu/tick
      follow: 4, enter: 8, // wu inside reach
      entrySlack: 1, hitBuffer: 3, // ticks
    },
    memory: 0.7, // how much of its misjudgement of distance and aim carries over from one decision to the next
    rollPause: 0.6, // s between one thought of rolling and the next
    // Its habits. Each fight draws every habit between the two ends, so no two computers play quite alike.
    habits: {
      press: [0.3, 0.7], stay: [0, 1], range: [0.2, 0.9], eager: [0.3, 0.8], lead: [0.4, 0.9],
      bait: [0.2, 0.8], respect: [0.5, 0.95], punish: [0.6, 0.95], flinch: [0.15, 0.6], guard: [0.5, 0.85],
      turn: [0.35, 1], push: [0.6, 0.95], commit: [0.4, 0.8], fight: [0.3, 0.8], away: [0.1, 0.3],
      through: [0.5, 0.95], close: [0.1, 0.5], side: [0.1, 0.4], health: [0.2, 0.6], clock: [0.4, 0.9],
      rest: [0.03, 0.12], read: [0.5, 1],
    },
  },

  net: {
    // online play (SPEC section 9)
    host: 'capyduel.com', // the game server a page opened from a file talks to; also the host of invite links
    codeLength: 5, // characters in an arena code
    snapshotRate: 60, // snapshots per second (one after every tick)
    inputBatch: 1, // input frames a client sends in one message
    inputQueueTarget: 1, // frames kept after each consume
    pressAhead: true, // a press takes effect on the server's next tick, ahead of the frames queued before it
    inputQueueMax: 6, // hard cap of buffered input frames per player
    repeatMax: 12, // ticks the last frame is repeated when the queue is empty
    dryTime: 0.33, // s the server's queue for a player stays empty before that client sends one extra frame
    extrapolationMax: 12, // ticks the client assumes the opponent keeps its last input
    snapDistance: 80, // wu: a larger correction is shown at once instead of being smoothed
    smoothTime: 0.1, // s over which a smaller correction is blended away
    pingInterval: 1.0, // s between client pings
    timeout: 5.0, // s of silence during a fight before the player forfeits
    idleTimeout: 150, // s of silence outside a fight before a connection is closed
    roomIdleTimeout: 900, // s an arena stays open without a fight
    queueTimeout: 180, // s a player may wait in the Quick Match queue
    regionWait: 3, // s a Quick Match player waits for an opponent from their own region before taking any
    spotWait: 0.6, // s a pair of one region waits for the spot of the player who connected first
    // Cloudflare's placement regions, each with [latitude, longitude] of one city in it. A player belongs to the nearest.
    regions: {
      wnam: [37, -122], enam: [39, -77], weur: [50, 9], eeur: [50, 20], 'apac-ne': [36, 140], 'apac-se': [1, 104],
      oc: [-34, 151], sam: [-23, -47], afr: [-26, 28], me: [25, 55],
    },
    regionHubs: ['wnam', 'enam', 'weur', 'eeur', 'apac-ne', 'apac-se', 'oc'], // the regions that host arenas today
    arenaCandidates: 4, // objects tried for a new arena (a friend arena, a queued player's spot); the nearest is kept
    probeTimeout: 0.5, // s that choice waits for a slow candidate
    probeNear: 0.004, // s: a candidate that answers this soon is in the caller's own data center and ends the choice
    rateLimit: 120, // messages per second (token bucket refill)
    rateBurst: 600, // token bucket capacity
    maxMessageBytes: 512, // a larger message is refused
    maxNameLength: 16,
  },
});
```

Derived tick counts at 60 ticks per second: Knight windup 7, hit window 6, swing 27, recover 14, knockback dealt 9, roll 15; Barbarian windup 12, hit window 6, swing 41, recover 23, knockback dealt 12, roll 27; roll cooldown 180 (Knight) and 150 (Barbarian), attack buffer 9, roll buffer 21, flash 7, hit reaction 15, plunge 18, dummy reset 72, countdown 180, time limit 7200.

---

## 4. State machines

### 4.1 Screens

```
BOOT ──▶ TITLE ──(Training Arena)──▶ CLASS_SELECT ──(Start)──▶ TRAINING
           │                                   Esc / "Change class" ──▶ CLASS_SELECT      "Menu" ──▶ TITLE
           ├──(Play a Friend)──▶ CLASS_SELECT ──(Open arena)──▶ ARENA: waiting (invite link) ─▶ countdown ─▶ fight ─▶ result
           │                                        result: Rematch ─▶ countdown …      Back to Menu ─▶ TITLE
           └──(Quick Match)────▶ CLASS_SELECT ──(Find match)──▶ QUEUE ─▶ ARENA: countdown ─▶ fight ─▶ result
                                                    result: Rematch, Find new opponent ─▶ QUEUE, Back to Menu ─▶ TITLE
BOOT at an invite address (/r/CODE) ──▶ CLASS_SELECT (invited) ──(Enter arena)──▶ ARENA …
```

- The title screen lists only the modes that exist in the current build, in this order from the top: Quick Match, Play a Friend and Training Arena (the owner's order since 27 Dec 2026; until then the Training Arena stood first and Quick Match third). No disabled or "coming soon" controls. Under the wordmark a ribbon says what the page is, in words a search engine can read once the page has run: "A free 1v1 capybara fight in your browser". The title screen has no "How to play" link, and neither has any other screen: the owner asked on 25 Dec 2026 for the game to be free of it. The guide is its own page (`/about`, 9.7), reached by its address, from search results, from the site map and `llms.txt`, and from the line a browser without JavaScript shows.
- Class select opens with a class already selected (the player's last choice, remembered across visits; the Knight on first use) and with the name field filled with the last name used. Start creates a fresh simulation state: statistics and dummy armor start from their defaults.
- The Start button's label follows the mode: `Start` (Training), `Open arena` (Play a Friend), `Enter arena` (invited by a link), `Find match` (Quick Match).
- Esc: on class select it goes back to the title (an invitation is dropped); in Training it acts as Change class; in the queue it cancels; in an arena it acts as the Leave button (8.3).

### 4.2 Fighter swing

```
ready ──(alive, not rolling, and attack held or press buffered)──▶ windup ──(elapsed = W)──▶ active ──(elapsed = W + A)──▶ recover ──(elapsed = L)──▶ ready
any phase ──(defeated)──▶ ready (swing cancelled, no further hits)
```

**Fighter roll** (2.11):

```
not rolling ──(alive, roll press buffered, cooldown over, not knocked back, swing ready or recover)──▶ rolling ──(elapsed = N, or a hit)──▶ not rolling (cooldown starts)
rolling ──(defeated)──▶ not rolling
```

### 4.3 Fighter life and animation

Life is `alive` → `defeated` (one way, until a new state is created), by a knockout or by a fall into the water (`inWater`). The client passes every pose field truthfully (6.4) and the art layers them: `water` overrides everything, then `defeat`, then `roll` (a rolling fighter shows only its tumble); the swing drives the arms, weapon and torso; the walk drives the legs and body bob (so a fighter can walk under a swing); idle fills in the rest. The **hit reaction** is an overlay (recoil, squash and flash) on top of whatever is playing, so a hit never hides a swing.

### 4.4 Dummy

```
standing ──(health = 0)──▶ broken ──(resetDelay elapsed)──▶ standing (health = max)
```

### 4.5 The computer opponent (phase 11)

The PvAI Arena and its bot were removed in phase 3. Since phase 11 there is a computer opponent again, for Quick Match only (8.4). What it means to do is one of four plans, kept for a moment each:

```
press: go in and hit      spar: keep its distance and pick its moments      reset: back off      rest: a short pause

any plan ──(its time is up)──▶ press | spar, or now and then rest (only when nothing threatens)
any plan ──(newly hit, not cornered, and it flinches)──▶ reset
spar | reset | rest ──(a swing that missed, an opponent at the water's edge, its own charged hit,
                       being cornered, or pressure it decides to answer)──▶ press
rest ──(danger)──▶ press | spar
```

A plan lasts between the two times that `computer.plans` names for it, stretched by the opponent's habit of staying with a plan. Under the plan, once per tick, its feet and hands follow what it sees (8.4).

### 4.6 Online (phase 4)

```
Client:          offline ─▶ connecting ─▶ in an arena: waiting ─▶ fight (countdown ─▶ fighting) ─▶ result ─▶ fight | waiting
                 any state ──(socket closed or `error`)──▶ closed (shows the reason and Back to Menu)
Arena (server):  open (no fight running; waits for two ready players) ─▶ fight ─▶ open ─▶ …
                 open or fight ──(last connection gone, or idle too long)──▶ closed
Fight (server):  countdown ─▶ live ─▶ ended (ko | ringout | draw | time | forfeit)
Quick Match:     queue ──(`matched` within the player's wait)──▶ in an arena (as above)
                 queue ──(nobody within the wait: `noMatch`, or the queue cannot be reached)──▶ computer fight (8.4):
                          countdown ─▶ fighting ─▶ result ─▶ computer fight (Rematch) | queue (Find new opponent) | title
```

---

## 5. Architecture and file layout

- **Source of truth:** ES modules under `src/` (`package.json` has `"type": "module"`). The simulation (`src/config.js`, `src/core/`) and the shared network code (`src/net/`) are free of DOM and browser APIs, so the game server imports the same files.
- **One page.** `tools/build.mjs` bundles `src/` into one self-contained HTML file and writes it twice with identical bytes: `capy-duel-demo.html` in the project root (it opens with a double click) and `dist/index.html` (what capyduel.com serves). The file needs no build step. Training makes no network request at all. The online modes open one WebSocket to the game server: the page's own host when the page was loaded over http or https, `CONFIG.net.host` when it was opened from a file (9.1).
- **No external assets:** all art is drawn in code on Canvas 2D (plus inline SVG icons in the UI). There are no image files in the game. The one embedded asset is the UI font, Fredoka (SIL Open Font License 1.1), inlined as base64 so the page stays one file and looks the same on every system. The link preview picture (`dist/og.jpg`) is not part of the game: `tools/og.mjs` renders it from the game's own drawing code at build time.
- **Game server:** a Cloudflare Worker (`server/worker.js`) with two Durable Object classes, `Room` (one instance per arena) and `Lobby` (the Quick Match queue). The rules of an arena and of the queue live in platform-neutral modules (`server/room.js`, `server/lobby.js`, with `server/region.js` and `server/ticker.js`) that the tests drive directly; the Worker file only adapts sockets and timers to them.

```
capyduel/
  SPEC.md                        this file
  capy-duel-demo.html            built page (double-click copy)
  dist/                          what capyduel.com serves: index.html (the same page), about.html, og.jpg, the icons,
                                 robots.txt, sitemap.xml, llms.txt, site.webmanifest; and site.json for the Worker (6.5)
  wrangler.jsonc                 Worker, Durable Objects, static assets, custom domains
  package.json                   scripts: build, test, test:server, e2e, dev, deploy
  src/
    config.js                    CONFIG: the single gameplay config object
    core/
      math.js                    wrap, clamp, distance helpers
      sim.js                     state creation, step(), predictStep(), damage rule, events
    net/
      protocol.js                codes, names, paths, frame packing (server and client)
      predictor.js               client-side prediction and correction, no DOM (9.3)
    bot/
      bot.js                     the computer opponent of Quick Match: what it sees, decides and presses; no DOM (8.4)
    render/                      pure drawing: (ctx, data) in, pixels out, no DOM
      style.js, capybara.js, knight.js, barbarian.js, dummy.js, arena.js
      scenes.js                  the four arenas: names, places and the art of each (7.9)
      scenes/                    bridge.js, garden.js, walls.js: the art of one arena each (arena.js is the Open Field)
    client/
      index.template.html        page shell (6.5)
      ui.css                     all UI styles
      lively.css                 the motion of the menus (7.10)
      about.css                  the styles of the guide page (9.7)
      screens.js                 DOM screens: title, class select, Training HUD, queue, arena HUD
      main.js                    boot, screen flow, key shortcuts, fixed-step loop
      stage.js                   stage scaling, client ↔ world coordinates
      input.js                   keyboard and mouse → input frames; hands over to touch.js in touch mode
      touch.js                   touch mode: the move stick, the swing touch, the roll button, auto-aim, the rotate prompt
      touch.css                  the touch layer (sizes in CSS px, not scaled with the stage)
      training.js                Training Arena controller
      dps.js                     the damage per second reading of the Training Arena (8.1)
      logo.svg                   the logo: the source of every icon (6.5)
      net.js                     the WebSocket connection: addresses, messages, ping
      online.js                  arena controller for the online modes, and the search of Quick Match
      solo.js                    the fight against the computer: the same simulation, run in this browser (8.4)
      anim.js                    simulation state → poses (keeps per-entity memory)
      renderer.js                layers, caching, draw order, world health bars, name tags
      fx.js                      damage numbers, swing arcs, sparks, splashes, roll dust, streak pips, the roll meter
      debug.js                   window.__capy test hook
  server/
    room.js                      one arena: seats, ready rule, the fight loop, forfeits
    lobby.js                     the Quick Match queue: pairing by region, reservations
    region.js                    a player's region, and where an arena for two players goes (9.8)
    ticker.js                    calls aimed at the 1/60 s grid (9.3)
    arenas.js                    opens a new arena: in the nearest of several objects, in a queued player's spot, or in the lobby's region (9.8)
    site.js                      every request: redirects, pages, headers, limits (9.7), no platform API
    worker.js                    Cloudflare Worker and the two Durable Object classes
  tests/
    unit/*.test.js               node --test: simulation rules, protocol, predictor, the search and the computer opponent
    server/*.test.js             node --test: arena and queue rules with fake sockets
    e2e/demo.e2e.mjs             Playwright playtest of the built file (Training)
    e2e/online.e2e.mjs           Playwright: two pages against a local or the live server
    e2e/touch.e2e.mjs            Playwright: an emulated phone plays Training and an online fight by touch
    e2e/armor-checks.mjs         checks the three playtests share: a hit under the armor rule, the armor chips and strips, no guide link in the game, damage per second from the event log
    fixtures/alt-config.js       an alternate CONFIG for test D14c
  tools/
    build.mjs                    bundle + inline → capy-duel-demo.html and dist/index.html, and the site files
    site.mjs                     the head tags, the guide page, robots.txt, sitemap.xml, llms.txt, icons, hashes
    og.mjs                       renders dist/og.jpg from the game art
    balance.mjs                  simulated fights between scripted players: the balance check of 2.14
    balance/                     its parts: the scripted player, the search, the crowd and pool measures, the reports,
                                 and champions.json, the best scripts found so far
    botlab.mjs                   simulated fights of the computer opponent: against fixed habits, the scripted
                                 players of the balance check, and itself (8.4)
    scene.mjs                    preview pictures and the checks of one arena (7.9)
    sheet.mjs, frames.mjs, art-check.mjs, art-cost.mjs      art review tools
```

### 5.1 Game loop

`requestAnimationFrame` drives a fixed-timestep accumulator with `dt = 1 / CONFIG.tickRate`: `acc += min(frameTime, 0.1 s)`; while `acc ≥ dt` step the simulation, at most 5 steps per frame (if more are due, the remainder is dropped: `acc = dt / 4`); render once per frame, interpolating entity positions between the previous and current tick by `alpha = acc / dt` (never below 0 and always below 1). A step that changes the screen ends the frame's stepping (the computer's fight begins inside a step of the queue screen, and the steps still due belonged to the screen that is gone). `acc` starts at `dt / 4`, and returns to it on every screen change: a quarter tick away from the step boundary, so a display that runs at the tick rate or at twice the tick rate gets an even cadence (one tick per frame at 60 Hz, one every second frame at 120 Hz) instead of timestamp rounding deciding between 0, 1 and 2 ticks. The loop pauses while the page is hidden and restarts its clock when the page is shown again. The next frame is requested before the frame's work runs, so an error thrown in one frame cannot stop the loop.

### 5.2 Stage scaling

`scale = min(windowWidth / 1280, windowHeight / 720)`. `stage.js` sizes and centres `#stage` in the window **on the pixel grid**: each side of the box and each offset is a whole number of CSS pixels that is also a whole number of device pixels, rounded down, each axis on its own. The step is the smallest whole number of CSS pixels that is a whole number of device pixels: 1 at 100% and 200% scaling, 2 at 150%, 4 at 125% (`devicePixelRatio` is compared with a tolerance of 0.001, because browsers report values such as 1.100000023841858). Up to a device pixel ratio of 2, every engine then shows the canvas one to one and does not resample it; above 2 the backing store stays at 2 pixels per CSS pixel and the browser scales it up. The box is at most one step short of the fit on each axis. The canvas backing store is `round(boxWidth × dpr)` by `round(boxHeight × dpr)` (dpr capped at 2), and `#ui` is scaled by `boxWidth / 1280` and `boxHeight / 720`, so UI coordinates and world coordinates stay aligned. `stage.scale` is `boxWidth / 1280`. Because the two axes are rounded separately, the world transform uses its own factor for x and for y (`canvas.width / 1280` and `canvas.height / 720`); the two differ by well under 1%. Mouse positions are converted with the canvas's bounding rectangle, so letterbox offsets are handled. The page background is the bank colour, so letterbox bands are not noticeable.

---

## 6. Module contracts

Modules are ES modules with relative imports that end in `.js`. Drawing functions never leak canvas state (every `save` has a `restore`).

### 6.1 `src/config.js`

`export const CONFIG` exactly as in section 3, deep-frozen. Any module may import it read-only.

### 6.2 `src/core/sim.js`

```js
ticks(seconds, config = CONFIG)                      // → max(1, round(seconds × tickRate))
computeDamage(baseDamage, power = 1)                 // → max(0, baseDamage × power): the damage of a hit (2.4)
splitDamage(armor, damage)                           // → { absorbed, through }: absorbed = min(max(0, armor), damage), through = damage − absorbed
timeResult([a, b])                                   // → the result of a fight that ran out of time (9.3): { winnerId, reason: 'time' },
                                                     //   or { winnerId: null, reason: 'draw' }; a and b are fighter records
swingTiming(classId, config = CONFIG)                // → { windup: W, active: A, length: L } of 2.6: 7, 6, 27 for the Knight; 12, 6, 45 for the Barbarian
neutralInput()                                       // → { moveX: 0, moveY: 0, aim: null, attack: false, roll: false }; a null aim keeps the facing
arcHit(attacker, target, config = CONFIG)            // → boolean; the hit test of 2.6 for attacker.swing.angle, with the reach
                                                     //   and arc of the kit of attacker.classId; attacker is anything with x, y,
                                                     //   classId and swing.angle, target anything with x, y and radius
createTraining({ classId, dummyArmor, name }, config = CONFIG)
                                                     // → state. dummyArmor defaults to training.dummy.defaultArmor, name to 'You'
createDuel({ fighters: [{ classId, name }, { classId, name }], countdown }, config = CONFIG)
                                                     // → state. countdown in seconds, default duel.countdown; 0 starts live;
                                                     //   a missing name defaults to the class name
setDummyArmor(state, armor, config = CONFIG)         // gives the dummy that much armor, whole (2.9); armor must be in training.dummy.armorOptions
step(state, inputs, config = CONFIG)                 // → events[]; advances one tick; mutates state
predictStep(state, inputs, config = CONFIG)          // → nothing; one tick of step() without steps 7 and 8 of 2.10 (9.3)
```

- `createTraining`, `createDuel` and `setDummyArmor` throw `RangeError` for an unknown `classId` or an armor value that is not in `armorOptions`. Creating a fighter throws `RangeError` when its kit has no finite `swing.reach` and `swing.arcDegrees`, or a `swing.moveFactor` that is not a number from 0 to 1 (`arcHit` throws for the first of these too). `createDuel` also throws `RangeError` when a countdown, a swing length or a roll time comes to a tick count that is not a safe integer, and when `fighters` is not an array of exactly two entries or when `countdown` is given and is not a finite number of at least 0. A `name` that is missing, `null` or not a string becomes the default name (`'You'` in training, the class name in a duel), so a state never holds anything that is not plain JSON; any string is kept, the empty one too.
- **Exact values only.** A `classId` is known only if it is a string naming a class of `config.classes`; an armor value is in `armorOptions` only if it is a number equal to one of the entries (`'25'`, `true` and `[25]` are not). An option that is `undefined` or `null` counts as not given and takes its default (`dummyArmor`, `countdown`, `name`); the `armor` argument of `setDummyArmor` is required, so `null` throws there.
- **Fresh values.** `neutralInput()` returns a new object and `step` a new array on every call; the caller may keep or change them.
- **Initial values.** A new fighter has `vx = vy = 0`, `health = maxHealth`, `armor = maxArmor` (its class's armor), and its spawn's aim wrapped into (−π, π].
- `predictStep` runs steps 1 to 6 of 2.10 exactly as `step` does and then stops: no hit is tested or applied, nobody is defeated, nobody falls into the water (a fighter that the server already put there finishes its plunge, which is movement), the dummy does not break, no result is set, and nothing is returned. The online client uses it to simulate ahead of the server (9.3).
- **A state belongs to the config it was created with.** Pass that same config to every later call on the state. `step` reads `radius`, `moveSpeed`, `swingMoveFactor`, `speedFactor`, `windupTicks`, `activeTicks`, `swingTicks`, `rollTicks`, `baseDamage`, `armor`, `maxArmor` and `maxHealth` from the fighter or dummy record (they were copied or derived from the config at creation) and every other number from `config`: the arena, the buffers, and from the kit of the fighter's `classId` the reach and the arc, the knockback, the roll distance and cooldown, and the combo.

**Input frame** (one per fighter per tick): `{ moveX, moveY, aim, attack, roll }`. `inputs` is an object keyed by fighter id; it is read as `inputs[fighter.id]`, so an array works too. A missing or `null` frame, and a missing or `null` `inputs`, mean "no movement, keep the aim, attack and roll released". Other keys and other fields are ignored.

**Sanitising** (done by `step`): a `moveX` or `moveY` that is not a finite number becomes 0; if the move vector is longer than 1 it is divided by its length (no per-component clamp, and without overflow: a vector with a component larger than 1 in size is first divided by its larger component size, so `(1e308, 1e308)` still means a full diagonal step); an `aim` that is not a finite number keeps the fighter's previous aim, otherwise `aim = wrap(aim)`; `attack` is true only for `true` or `1`, and so is `roll` (a frame without a `roll` field has it released). `step` reads each field of a frame once.

**State** is plain JSON data (no functions, no class instances, no `undefined`, and never a negative zero, which JSON would turn into 0), so it can be copied, compared and sent over the network, and a state always deep-equals its JSON copy:

```js
state = {
  mode: 'training' | 'duel',
  tick: 0,
  fighters: [Fighter],                 // training: one fighter (id 0); duel: two (ids 0 and 1, in spawn order)
  dummy: Dummy | null,                 // training only
  stats: { lastHit: null, totalDamage: 0, hitCount: 0 } | null,     // training only
  countdownLeft: 0,                    // duel: ticks(countdown) at creation, or 0 when countdown is 0 (the fight is
                                       //   live from tick 1 and no `fight` event is emitted); training: 0
  result: null | { winnerId: 0 | 1 | null, reason: 'ko' | 'ringout' | 'draw' | 'time' | 'forfeit' },   // duel only; `step` sets ko, ringout and draw, the game server sets time and forfeit
}

Fighter = {
  id, classId, name,
  x, y,                                // position, wu
  vx, vy,                              // displacement of the last tick × tickRate, including knockback and roll
  moving: false,                       // true on a tick on which the fighter walked with a non-zero move vector
  aim,                                 // facing angle; equals swing.angle or roll.angle while the aim is locked
  health, maxHealth, baseDamage,              // copied from the class at creation
  armor, maxArmor,                            // armor = the points left (2.4); maxArmor = the class's armor, copied at creation
  radius, moveSpeed, swingMoveFactor,         // copied at creation: the first two from CONFIG.fighter, the third from the kit's swing.moveFactor
  speedFactor: 1, isBot: false,               // spare fields left from the dropped phase 3: always 1 and false
  windupTicks, activeTicks, swingTicks,       // W, A and L of the fighter's kit (2.6)
  rollTicks,                                  // N of the fighter's kit (2.11)
  alive: true,
  swing: { phase: 'ready', elapsed: 0, angle: 0, hitIds: [], count: 0 },   // count = swings started so far
  attackHeld: false,                   // attack value of the previous tick (for press detection)
  bufferLeft: 0,                       // ticks a buffered attack press remains
  roll: { active: false, elapsed: 0, angle: 0, count: 0 },   // count = rolls started so far
  rollHeld: false,                     // roll value of the previous tick (for press detection)
  rollBufferLeft: 0,                   // ticks a buffered roll press remains
  rollCooldownLeft: 0,                 // ticks until the next roll may start
  streak: 0,                           // swings in a row that hit, for a kit with a combo (2.13)
  knockback: null | { dirX, dirY, k, total, distance },   // k = index of the next displacement to apply; also the plunge of 2.12
  flashLeft: 0, hitReactLeft: 0,
  lastHitAngle: 0,                     // direction of the last blow received (attacker → this fighter)
  defeatedAtTick: null,
  inWater: false,                      // true from the tick the fighter fell into the water (2.12)
}

Dummy = {
  id: 'dummy', x, y, radius,
  health, maxHealth,
  armor, maxArmor,                     // armor = the points left; maxArmor = the option that was chosen (2.9)
  broken: false, resetLeft: 0, breakCount: 0,
  flashLeft: 0,
  lastHitTick: null, lastHitAngle: 0,  // for the wobble animation
  lastResetTick: null,                 // for the pop-up animation
}
```

**Training statistics** are updated by the simulation on every hit on the dummy: `lastHit = damage`, `totalDamage += damage`, `hitCount += 1`. They persist across dummy resets and armor changes for the lifetime of the state.

**Events** (every event has `type` and `tick`):

| Event | Other fields |
|---|---|
| `swing` | `id`, `angle` |
| `roll` | `id`, `angle` |
| `hit` | `attackerId`, `targetId`, `damage` (the rule value of 2.4), `absorbed` (the part of it the target's armor took), `targetArmor` and `targetHealth` (both after the hit), `x`, `y` (the target's position), `angle` (direction attacker → target), `power` (1, or the combo's damage factor for a powered hit), `streak` (the attacker's streak after the hit) |
| `splash` | `id`, `x`, `y` (where the fighter was when it fell into the water) |
| `defeat` | `id` |
| `dummyBroken` | none |
| `dummyReset` | none |
| `fight` (duel) | none: the countdown ended |
| `result` (duel) | `winnerId`, `reason` |

Within a tick, events are emitted in the order of 2.10: `dummyReset`, `fight`, `roll` or `swing` (ascending id; one fighter emits at most one of the two on a tick), `hit` (ascending attacker id), then per fighter in ascending id `splash` and `defeat`, or `defeat` alone, then `dummyBroken`, `result`.

### 6.3 `src/render/`: drawing contracts

All draw functions take a `CanvasRenderingContext2D` and draw in the current transform. They use only widely supported Canvas 2D calls (no `ctx.filter`), no DOM, no globals, no images, no text, no offscreen canvases, and no `Math.random` (use `Math.sin` of time or a hash of an index for stable detail). They must run unchanged in Node under `@napi-rs/canvas` (that is how pose sheets are rendered).

**`style.js`.** `export const STYLE`: the file itself is the contract. `STYLE.flash`, `STYLE.font`, `STYLE.palette.ui`, `STYLE.palette.damage`, `STYLE.palette.arena.meadow` (the page background) and `STYLE.anim` are fixed. The art may refine the other palette entries.

`STYLE.anim = { walkCycleDistance: 56, defeatTime: 0.9, dummyWobbleTime: 0.5, dummyBreakTime: 0.45, dummySpawnTime: 0.35 }` (wu and seconds), shared by the art and the client.

**`capybara.js`**

```js
drawFighter(ctx, classId, pose, opts = {})   // classId: 'knight' | 'barbarian'; opts = { shadow: true }
drawFighterShadow(ctx, pose)                 // only the soft ground shadow (the renderer draws all shadows first)
demoPose(anim, time, overrides = {}, classId = 'knight')
                                             // anim: 'idle' | 'walk' | 'swing' | 'hit' | 'defeat' | 'roll' | 'water' → a looping pose,
                                             //   with the swing and roll timing of that class's kit
FIGHTER_METRICS                              // { barY, bounds: { left, top, right, bottom } }
```

The fighter is drawn at the local origin = its ground contact point, at 1 wu per unit; the caller translates and scales. At rest the body fits inside x ∈ [−48, 48], y ∈ [−88, 12] (the weapon and plume may extend further). The collision circle of radius 26 around the origin should match the visual footprint of the body on the ground. `FIGHTER_METRICS.barY` is the y (negative) where a health bar sits above the head. No pose of any class draws outside `FIGHTER_METRICS.bounds`, which must lie inside x ∈ [−140, 140], y ∈ [−170, 60]; previews are sized from it.

```js
pose = {
  time,            // seconds, a steadily increasing animation clock
  facing,          // 1 = faces right, −1 = faces left (the drawing is mirrored)
  aim,             // world aim angle in radians; the weapon points along it and the head tilts toward it
  move,            // 0 … 1 blend from idle to walk
  walkCycle,       // 0 … 1 repeating phase of the walk cycle
  swing,           // null, or { phase: 'windup' | 'active' | 'recover', t, angle }:
                   //   t = 0 … 1 progress inside the phase, angle = the locked swing direction
  hit,             // 0 = none; 1 at the moment of impact, decaying to 0 (recoil and squash)
  hitAngle,        // radians, direction the blow travelled, for the recoil direction
  flash,           // 0 … 1; colours are mixed toward STYLE.flash by this amount (outlines may take a
                   //   smaller share, at least half, so the shape stays readable)
  defeat,          // 0 = standing … 1 = fully collapsed (a knockout)
  roll,            // null, or { t, angle }: t = 0 … 1 progress of the roll, angle = its direction (a world angle)
  water,           // 0 = on land; 0 … 1 while the fighter plunges into the water; 1 = floating (the art bobs it with `time`)
  charge,          // 0 … 1: how far the fighter's combo is charged; 1 = its next hit is powered. 0 for a kit without a combo
  telegraph,       // spare (left from the dropped phase 3): always 0
}
```

During the `active` phase the weapon visibly sweeps across the kit's arc (90°) centred on `swing.angle`; during `recover` it eases back to `aim`. Because `bounds.bottom` cannot exceed 60, the weapon of a swing aimed toward the bottom of the screen is drawn short of the rim of the hit arc (about two thirds of the reach); the swing arc on the ground (7.7) shows the true reach in every direction. While the aim turns, the hold of the weapon changes smoothly: no one-degree step of the aim moves the weapon by a jump (`tools/art-check.mjs` measures it), and the weapon is never drawn across the face. Missing pose fields default to a neutral idle (`facing` 1, `aim` 0, everything else 0 or null).

**Roll, water, charge.** `roll` replaces the swing, walk and idle motion while it is set: the fighter is drawn as a tumbling ball that turns once, forward, in the direction of `roll.angle` (7.5). `water` above 0 overrides everything else, `defeat` included: the fighter is drawn in the water, and `drawFighterShadow` draws nothing once `water` reaches 0.5 (its ground shadow fades out before that). `charge` adds a glow to the Barbarian's mace and nothing to the Knight. All three stay inside `FIGHTER_METRICS.bounds`; the splash of a fall is an effect of the client (7.7), not part of the fighter drawing.

**`dummy.js`**

```js
drawDummy(ctx, pose, opts = {})              // opts = { shadow: true }
drawDummyShadow(ctx, pose)
demoDummyPose(anim, time)                    // anim: 'idle' | 'hit' | 'break' | 'reset'
DUMMY_METRICS                                // { barY, bounds }
pose = {
  time,
  hit,            // 1 at impact decaying linearly to 0 over STYLE.anim.dummyWobbleTime (the art shapes the wobble)
  hitAngle,       // direction the blow travelled
  flash,          // 0 … 1
  broken,         // 0 intact … 1 fully broken (stays 1 until the reset)
  spawn,          // 0 … 1 pop-up after a reset (1 = settled; default 1)
  armor,          // the dummy's armor left (2.9); above 0 it shows the armor props (7.4)
}
```

**`arena.js`** (world coordinates, origin at the arena centre)

```js
drawArenaBase(ctx, arena, view)      // static: the bank filling `view`, the water bed, the island (the grass disc, its details and its shore)
drawArenaWater(ctx, arena, time)     // animated: the water ring only; must be cheap (it runs every frame)
drawArenaShore(ctx, arena)           // static: details that overlap the water's edges (reeds, stones, lily pads);
                                     //   draws only inside the centre square of the stage (|x| ≤ 360 wu)
```

`arena` is `CONFIG.arena` = `{ grassRadius, waterWidth }`: the island is the disc of radius `grassRadius`, and the water ring runs from there to `grassRadius + waterWidth`. `view` is `{ left, top, right, bottom }` in world coordinates. There is no fence and no `drawFence`. Two things the rules need from the picture (7.6): the shore line must be a clean circle that reads at a glance, and the circle of radius `grassRadius + waterWidth / 2`, where a fighter that fell in floats, must be free of anything that would hide or clutter it.

**Scenes** (`scenes.js` and `scenes/`, phase 11). The arena is drawn in one of four scenes (7.9). A scene is a module with the three functions of `arena.js`, a colour and one more layer:

```js
EDGE                                  // '#rrggbb': what the scene fades to at the rim of the stage; the page around the stage takes this colour
drawArenaBase(ctx, arena, view)       // as above: the surroundings filling `view`, the water bed, the island
drawArenaWater(ctx, arena, time)      // as above
drawArenaShore(ctx, arena)            // as above
drawArenaLife(ctx, arena, time, view) // animated: what moves in the surroundings (traffic, boats, fog, fountains, lanterns);
                                      //   never inside the water ring or on the island; must be cheap (it runs every frame)
```

A scene module imports nothing and uses no DOM, no clock and no random source: the same `time` gives the same picture. `scenes.js` lists the four: `SCENES` (each `{ id, name, place, edge, base, water, shore, life }`; the Open Field is the first, its art is `arena.js`, its `life` is null and its `edge` is the meadow colour of the palette), `DEFAULT_SCENE`, `sceneOf(id)` (an unknown or missing id gives the first), and `drawScenePicture(ctx, scene, width, height, arena, view, time)`, the small picture of a scene that the menus show. The island and the water ring are the same in every scene: `arena` is all a scene is told about them.

The renderer holds one scene at a time. `renderer.setScene(id)` switches (it repaints the two cached layers and returns the scene), and `renderer.scene` reads it.

**Draw order of a frame** (`renderer.js`):

1. the base layer (cached `drawArenaBase` of the scene),
2. `drawArenaWater` (live),
3. the shore layer (a separate cached `drawArenaShore`),
3a. in a scene that has a life layer: `drawArenaLife` (live), then four strips, `EDGE_FADE` (24) wu wide, along the rim of the stage that fade to the scene's `edge` colour, so that the picture meets the page around it without a seam. The Open Field has neither: a frame of it is what it was before phase 11,
4. the ground pass: all shadows, then swing arcs,
5. entities (fighters and the dummy) sorted by interpolated ground y (ties: lower fighter id first, the dummy last), each drawn with `shadow: false`; a fighter in the water is drawn in this pass like any other,
6. world health bars, with the streak pips and the roll meter (7.7),
7. sparks and floating damage numbers. (Splashes and roll dust are ground effects: they are drawn in the ground pass, under the fighters, as 7.7 says.)

The base and shore layers are painted when the renderer is created, when the backing size changes, and when the browser restores a lost canvas (`contextrestored` on the game canvas or on a layer: after a GPU process restart every canvas comes back blank). The base layer's canvas is opaque (`alpha: false`), and the shore layer's canvas is only as wide as the centre square of the stage; both keep the copy cheap where the canvas is rasterised on the CPU.

### 6.4 `src/client/`: client contracts

**`stage.js`:** `STAGE = { width: 1280, height: 720 }`; `createStage(stageEl, canvas, uiRoot)` handles resizing and returns `{ scale, dpr, toWorld(clientX, clientY) → { x, y }, toClient(x, y) → { x, y }, applyWorldTransform(ctx), onResize(fn), checkSize() }` (`scale` and `dpr` are live values; `checkSize` is the window-size check described with the touch controls below).

**`input.js`:** `createInput(stage, canvas, playing)` → `{ frame(originX, originY, fallbackAim, target) → InputFrame, reset(), release(), destroy(), touch }`. `target` is `{ x, y }` in world units, the thing the fighter is fighting (the opponent online, the dummy in Training), or `null`; only touch mode uses it. `touch` is the touch controller of **`touch.js`** below. In touch mode `frame`, `reset` and `release` act on the touch controls; everything in the list below describes keys mode. `playing()` is true in Training, and online from the first snapshot of a round (the countdown included) until its `end` message or a connection error. It is false on the title, the class select and the queue, while an arena waits for its second player, and while a result or error panel is up.

- `frame` returns the current move vector, the attack and roll states and the aim from `(originX, originY)` to the mouse. If the mouse position is not known (the mouse has not moved since the last `reset()`), or is on the origin, the aim is `fallbackAim` (the fighter's current aim).
- **Press latch:** if a left mouse press or a Space keydown happened since the previous `frame()` call, that call returns `attack = true` even if the button was already released. A quick click is never lost.
- **Roll.** `roll` is true while a Shift key (`ShiftLeft` or `ShiftRight`) is down, or while the right mouse button (button 2) is down after a press on the arena. It has its own press latch, exactly like the attack: a quick tap between two frames still gives one frame with `roll = true`. The simulation rolls once per press (2.11), so holding either does not repeat. The right button is the second binding because pressing Shift five times in a row opens the Sticky Keys dialog on Windows. Movement keys are matched by `event.code`, so a held Shift never changes how W, A, S and D are read. The lost-`mouseup` healing below covers the right button too (`event.buttons`).
- A swing starts only from a `mousedown` with button 0 on the arena, or from Space. The arena is the game canvas and the page background around the stage (the letterbox bands look like the bank and the aim follows the mouse there, so a click there must work too); a press on a UI panel or control is not on the arena. Mouse movement and release are tracked on `window`. If a mouse move arrives with the left button up while the game holds it down, the button is released (a lost `mouseup` heals itself).
- Space and arrow keys never scroll the page (`preventDefault`). While `playing()` is false a Space keydown on a focused control is left to the browser, so menu buttons keep their keyboard activation, and Shift and the right button do nothing. Key repeat is ignored.
- **Nothing sticks.** Losing window focus, or the page becoming hidden, calls `release()`: it releases all keys, both buttons and both latches, and keeps the mouse position (it is still true). `reset()`, called on every screen change, does the same and also forgets the mouse position, so after Start the fighter keeps its spawn facing until the mouse moves. macOS sends no `keyup` for a key that is released while Cmd is down: a keydown or keyup of the Meta key therefore releases every key, and a key pressed while Meta is down is ignored.
- **No browser interference.** `contextmenu`, `selectstart` and `dragstart` are cancelled on `window`: no browser menu opens over the game (a menu would swallow the mouse release), nothing can be selected, and no native drag starts (a drag delivers no mouse move and no release). Two exceptions, in both input modes: none of the three is cancelled in the name field (it is edited like any text), and `contextmenu` and `selectstart` are not cancelled on the invite link, so that a player can always copy the link by hand (a long press on a phone, a selection or a right click on a computer) when the Copy button cannot reach the clipboard. The link is only on screen while an arena waits for its second player, when nothing is played. The page shell also sets `user-select: none` on `html` and `body`, with the `-webkit-` prefix that Safari needs.
- **Made-up mouse events.** After a tap a browser sends mouse events of its own making (`mousemove`, `mousedown`, `mouseup`, `click`). The three mouse handlers ignore, in either mode, a mouse event that the browser marks as made from a touch (`event.sourceCapabilities.firesTouchEvents`, where the browser says so) and every mouse event that arrives less than `TOUCH.ghostMouse` (1 s) after the last touch event. Such an event never moves the aim, never swings, never releases a held button and never changes the mode.
- **Double clicks.** After a `reset()`, a left press on the arena that continues a click sequence (`event.detail > 1`) is the tail of the double click on the button that opened the screen, and must not swing: the first such press is always dropped, and later ones are dropped while less than 0.5 s have passed since the `reset()`. The first press that is accepted ends the rule until the next `reset()`, so a player who keeps clicking in place after Start swings from 0.5 s on. For the same reason `main.js` swallows, in the capture phase, a `click` with `detail > 1` that arrives within 0.5 s of a screen change, so a double click on a menu button never acts on the screen it opened.

**`touch.js`** (touch mode). The page is always in exactly one input mode, written to `document.documentElement.dataset.input` as `keys` or `touch`.

- **Mode.** The page starts in `touch` when `matchMedia('(hover: none) and (pointer: coarse)')` matches, else in `keys`. A switch releases everything the mode being left was holding: keys, the mouse button and the latch, or every tracked touch.
  - **To touch.** Every `touchstart` leads to touch mode. An arena touch switches at once. A touch that lands on a panel or a control switches as that tap ends: in the capture phase of the first `click` after it, or 400 ms after the finger lifts or is cancelled, whichever comes first (and at once if an arena touch starts in the meantime). The HUD is laid out differently in touch mode, and a control must not move away under the finger that is pressing it: the tap would land on something else.
  - **To keys.** A fresh `keydown` of a game key (W, A, S, D, an arrow, Space or Shift) outside the name field: not a repeat of a held key and not with Meta held, the two cases that the key rules above ignore. Or a `mousedown` on the arena that is not a made-up one (see "Made-up mouse events" above), with any button.
- **Arena touch.** A touch whose `touchstart` target is the game canvas, `document.body`, `document.documentElement` (the same places as the mouse rule) or an element of the touch layer (the stick, the swing button or the roll button). A touch on a UI panel or control is never an arena touch; it is left alone and gives its normal click.
- **Game touch.** An arena touch that starts while `playing()` is true and the rotate prompt is not shown. `touchstart` is listened to with `{ passive: false }`, and `preventDefault()` is called on the `touchstart` of every game touch and on the later `touchmove` and `touchend` of the touches it tracks, so the browser neither scrolls nor zooms and sends no made-up mouse events or click for them. It is called only on an event that is cancelable (a `touchcancel` never is, and Chrome delivers a `touchstart` as not cancelable while the page is busy); the game handles such a touch all the same, and the made-up mouse events that may follow it are ignored by the mode rule above. No other touch is prevented.
- **The two halves and the roll button.** A game touch that starts on the roll button is a roll touch, wherever the button lies. Any other game touch with `clientX < innerWidth / 2` is a stick touch, and any other is a swing touch.
- **Move stick.** One touch at a time: the first stick touch while none is tracked. Further touches on the left half are ignored until it ends.
  - The stick's **origin** is the point where the thumb came down. It is never moved to fit the window: a thumb that lands at the very edge of the screen must not walk before it moves.
  - `offset` = finger − origin. When `|offset|` is larger than `travel`, the origin is dragged along by the excess, so `|offset|` never stays above `travel` and a thumb that drifts keeps control.
  - Drawing: the ring is drawn centred on the origin, pushed inside the window where ring or knob would stick out (its drawn centre at least `travel + knob / 2 + 8` px, 78 px, from every edge; in a window too small for that, in the middle), and the knob is drawn at the ring's drawn centre plus `offset`. The knob therefore sits in the middle of its ring until the thumb moves, wherever the thumb landed, and never leaves the window. The drawing is worked out from the origin and the current window size every time it is read, so it stays inside a window that changes size under a thumb that is down; the origin, the offset and the movement do not change with the window.
  - `|offset| < deadZone`: no movement (`moveX = moveY = 0`). Otherwise `(moveX, moveY) = offset / |offset|`: a unit vector in any direction, so the fighter always walks at full speed. Screen down is world +y, as for the keys.
  - `touchend` or `touchcancel` of that touch stops the movement and puts the ring back at its rest place.
- **Swing.** `attack` is true while at least one swing touch is down. Every swing `touchstart` also sets the press latch of the mouse rule: a tap that begins and ends between two frames still gives one frame with `attack = true`.
- **Roll.** `roll` is true while at least one roll touch is down, and every roll `touchstart` sets the roll press latch, so a tap that begins and ends between two frames still gives one frame with `roll = true`. One tap is one roll (2.11).
- **Where a touch roll goes.** The simulation rolls along the aim, and in touch mode the aim points at the opponent. A thumb must be able to roll away as well, so: from a roll `touchstart` until `roll.inputBuffer` seconds after it (as long as the simulation remembers the press), every frame whose stick is outside the dead zone carries the stick's direction as its aim, `atan2(moveY, moveX)`. With the stick at rest the roll goes toward the opponent. Once the roll has started the simulation holds its direction itself.
- **Tap guard.** A swing or roll touch that starts less than 0.4 s after a `reset()` is ignored: it is the second tap of a double tap on the button that opened the screen.
- **Second-finger taps.** Browsers send no `click` for a tap made while another finger is on the screen, so a player who keeps a thumb on the stick could not tap the armor toggle, Menu or Leave. In touch mode `touch.js` completes such a tap itself. A touch qualifies when it is not a game touch, its `touchstart` target is inside a `button` that is not disabled, another finger was on the screen at some moment between its start and its end, it never moved more than `tapSlop` (10 px) from where it started, it was not cancelled, and it ends over the same button (`document.elementFromPoint`) with the button still enabled and connected. Then `preventDefault()` is called on that `touchend` (when cancelable) and the button's `click()` is called once. A trusted `click` that still arrives within 700 ms and 30 px of such a tap is swallowed in the capture phase, so no tap acts twice. A tap with one finger alone is left to the browser as before.
- **Aim.** In touch mode the aim is the direction from `(originX, originY)` to `target`. Without a target, or with the target on the origin, it is `fallbackAim`. The mouse position is not used.
- **Nothing sticks.** `release()` (window blur, page hidden, the rotate prompt appearing, leaving touch mode, the end of a fight, a connection error) and `reset()` (every screen change and every round start) forget every tracked touch: the stick stops, the swing and the roll end, both latches clear and the roll's aim rule ends. A finger that is still down afterwards does nothing until it is lifted and put down again, exactly as a held key does nothing after `reset()`.
- **Rotate prompt.** Shown in touch mode while `innerHeight > innerWidth` and `innerWidth < 600` (a phone held upright; a tablet is wide enough to play either way). It covers the whole window on every screen, takes every tap, and reads "Turn your phone sideways to play" and, smaller, below it: "Screen not turning? Switch off rotation lock, or open this page in Safari or Chrome." (a phone with rotation lock on, or an app's built-in browser that never turns, would otherwise be stuck). It is re-evaluated on `resize` and `orientationchange`, on every mode switch and by the window-size check below. While it is shown the client does not send the automatic `ready` of 9.2 (`controls.rotate` is true). Browsers do not agree on the order in which they report a turn of the phone and a return to the page, so this rule is built from states and not from events. First, the check that decides about `ready` runs the window-size check below before it reads the prompt: it sees the window as it is now, not as the last `resize` left it. Second, a `ready` that the prompt held back stays owed: the online module remembers it, and `main.js` asks it on every frame drawn without the prompt to send what is owed (`online.recheck()`, which does nothing when nothing is owed). No order of `resize`, `visibilitychange`, `room` messages and frames can therefore start a countdown behind the prompt that the window size already calls for, or leave both players waiting.
- **Window size.** Some phone browsers report the old size in the `resize` event that follows a rotation and send no second event. While the page is visible, `stage.js` therefore compares `innerWidth` and `innerHeight` every 500 ms, and on `orientationchange` and `pageshow`, with the size it last fitted the stage to; when they differ it dispatches a `resize` event on `window`, so the stage, the touch layer and the mouse position are all brought up to date by the code that already handles a resize. The same check is `stage.checkSize()`; the event is dispatched synchronously, so a caller reads the new layout as soon as it returns.
- **Page behaviour in touch mode.** A `gesturestart` event is cancelled (Safari's page pinch). When the name field loses the focus the window is scrolled back to `(0, 0)`, at once and again 350 ms later (iOS can leave the page shifted after the on-screen keyboard has closed). A `resize` scrolls it back too, except while the name field has the focus: the browser may have moved the page to keep the field in view above the keyboard.
- **Pure parts.** The arithmetic and the bookkeeping have no DOM, so they run under `node --test`:

```js
TOUCH = { ring: 112, knob: 52, travel: 44, deadZone: 10, stickInset: 84, button: 96, buttonInset: 76,
          roll: 64, rollGap: 92, rollDrop: 24,
          phoneWidth: 600, tapGuard: 0.4, ghostMouse: 1.0, tapSlop: 10 }   // CSS px and seconds; UI numbers, not gameplay numbers
stickVector(dx, dy, deadZone = TOUCH.deadZone) → { moveX, moveY }        // zeros inside the dead zone, else a unit vector
dragRing(origin, finger, travel = TOUCH.travel) → { x, y }               // the origin after it has followed the finger
clampRing(point, width, height, inset = TOUCH.travel + TOUCH.knob / 2 + 8) → { x, y }   // where a ring centred on `point` is drawn: at least `inset` from every edge
wantsRotate(mode, width, height) → boolean
createTouchTracker({ width, height, now = () => performance.now(), rollAim = CONFIG.roll.inputBuffer }) → tracker
tracker.start(id, x, y, part) → 'stick' | 'swing' | 'roll' | null
                                                       // what the touch became; null = not taken (second stick touch, tap guard).
                                                       //   part = 'roll' when the touch started on the roll button (the DOM layer says so)
tracker.move(id, x, y), tracker.end(id)                // unknown ids are ignored
tracker.release(), tracker.reset()                     // reset = release + start of the tap guard
tracker.resize(width, height)
tracker.frame(originX, originY, fallbackAim, target) → InputFrame        // consumes both press latches
tracker.stick → { active, x, y, knobX, knobY, moveX, moveY }             // the ring's and the knob's centres as drawn, client px; null positions while not active
tracker.swing → { held }
tracker.roll → { held }
```

- **The layer.** `touch.js` builds its elements once and appends them to `document.body` after `#stage`: `#touch` (`data-testid="touch-layer"`, `aria-hidden="true"`, `position: fixed`, the whole window, itself `pointer-events: none`) holding the stick (`touch-stick`, with the knob `touch-knob` inside), the swing button (`touch-swing`, with `data-weapon` `sword` or `mace` for the class in play and `data-held` `true` or `false`) and the roll button (`touch-roll`, with `data-held` `true` or `false`), all three `pointer-events: auto` so that a thumb on the picture always plays, whatever lies under it; and beside the layer the rotate prompt (`touch-rotate`, `role="status"`). `touch-layer` lacks the `hidden` attribute exactly when the mode is `touch`, `playing()` is true and the rotate prompt is not shown (it follows `playing()` within one rendered frame); `touch-rotate` lacks it exactly when the rotate rule holds. `touch.css` styles these elements and nothing else; their sizes are CSS px from `TOUCH` and do not scale with the stage (a thumb does not shrink with the window). Rest places: the stick's centre is `stickInset` (84 px) from the left and the bottom edge of the window, the swing button's centre `buttonInset` (76 px) from the right and the bottom edge. A safe-area inset (`env(safe-area-inset-*)`: a notch, the home bar) is not added to these distances; it only pushes a control in as far as is needed for the whole control to sit 8 px inside the safe edge: the distances are `max(stickInset, inset + ring / 2 + 8px)` and `max(buttonInset, inset + button / 2 + 8px)`. Adding the insets would lift the controls into the side panel on a short phone. The roll button sits beside the swing button, on the side of the arena: its centre is `rollGap` (92 px) further from the right edge than the swing button's centre and `rollDrop` (24 px) nearer the bottom edge (168 px and 52 px from the edges without insets), and never nearer the bottom than `inset + roll / 2 + 8px`. The controller also has `rotate` (true while the rotate prompt is shown). Look: 7.8.
- **HUD in touch mode** (`ui.css`, every rule under `html[data-input="touch"] #ui`; nothing changes in keys mode):
  - The two controls hints (`controls-hint`, `duel-controls`) and the "Press T" hint are not displayed. That leaves the lower part of the left column free for the thumb.
  - The arena buttons `btn-change-class`, `btn-menu` and `btn-leave` are at least 72 px tall with text of 18 px or more.
  - The Training side panel is compact: smaller last-hit box and tiles, the damage per second tile beside the last-hit box instead of under it (8.1), armor toggles at least 56 px tall, and its bottom edge at or above stage y 408. With that, in every landscape window at least 600 px wide and 300 px tall, with a bottom inset up to 24 px and side insets up to 24 px (44 px from 640 px of width, 62 px from 800 px), the stick, the swing button and the roll button at rest overlap no panel, the stick and the swing button stay outside the arena circle, and the roll button stays off the island (outside the shore line). The roll button may lie over the outer edge of the water ring in the narrower of these windows (by 8 px at 720 × 405 with 44 px side insets, for example); from about 780 px of width it is outside the arena circle too. A smaller window still plays; where a control lies over a panel there, the control takes the touch.

**Pointer rule:** `#ui` and every screen container have `pointer-events: none`; only panels and controls have `pointer-events: auto`. A click on a UI control therefore never reaches the canvas and never swings. UI buttons give up focus after a click (`blur()`), so Space never re-activates them.

**Keys:** `screens.js` registers no keyboard listeners (buttons keep their native Enter and Space activation on menu screens). `main.js` owns one `keydown` listener that ignores `event.repeat`: Esc as in 4.1, and T in Training sets the dummy armor to the other option. T is matched by key position (`KeyT`) or by the letter t (other keyboard layouts), and never while Cmd, Ctrl or Alt is held.

**`screens.js`** (DOM, styled by `ui.css`):

```js
createUI(root, handlers) → ui      // root is the #ui element
ui.show(screen, params)            // 'title'       { modes: [{ id, label, blurb }] }      id: 'training' (later 'pvai', 'pvp')
                                   // 'classSelect' { modeId, classId }                     classId = the preselected class
                                   // 'training'    { classId }
ui.setTraining(view)               // view: { classId, playerName, playerHealth, playerMaxHealth, playerArmor, playerMaxArmor,
                                   //         dummyName, dummyHealth, dummyMaxHealth, dummyArmor (left), dummyMaxArmor (the setting),
                                   //         dummyBroken, lastHit, totalDamage, hitCount }
ui.tick(timeSeconds)               // animates the canvases the UI owns (title art, class previews); called every frame
handlers = { onMode(modeId), onClass(classId), onStart(), onBack(), onDummyArmor(armor), onChangeClass(), onMenu() }
```

- `screens.js` may import `CONFIG` (class names, weapons, stats, kits, armor options) and the art modules (for previews). Every number it shows about a class is computed from `CONFIG` (8.1 "Class cards"); none is written into the markup. It never reads the simulation state; the controller passes view data.
- The UI highlights the clicked class card itself and calls `onClass(classId)`. The controller keeps the selection and uses it on `onStart()`.
- In Training the controller passes the name the player entered as `playerName`, or `'You'` when the field was left empty, and `dummyName: 'Training Dummy'`.
- `main.js` calls `ui.setTraining(view)` once right after `ui.show('training')` and then once per rendered frame. The UI builds its elements once, keeps the last view, and writes to the DOM only for values that changed. It never recreates an element (a button replaced between mouse down and mouse up would lose its click). `ui.tick` is called every frame on every screen.
- `ui.css` styles only descendants of `#ui`. It never sets position, size or transform on `#ui`, `#stage` or the canvas. UI colours are CSS custom properties defined in `ui.css` with the fixed values of 7.1.
- The online screens (`queue`, `duel`) add their own `show` ids, handlers and view setters. What the tests can see of them is listed under "Online client" below; the rest is the client's own business.

**`anim.js`:** turns the simulation state (and the render interpolation `alpha`) into poses. It keeps a little memory per entity (walk cycle, facing). Sources:

| Pose field | Source |
|---|---|
| `time` | the client's animation clock (seconds) |
| `facing` | 1 if `cos(aim) > 0.1`, −1 if `cos(aim) < −0.1`, otherwise unchanged; starts from the spawn aim |
| `aim` | `fighter.aim` |
| `move` | eased toward 1 while `fighter.moving`, toward 0 otherwise (about 0.1 s) |
| `walkCycle` | advances by distance walked `/ STYLE.anim.walkCycleDistance` while `fighter.moving` |
| `swing` | `null` in `ready`; else `{ phase, t, angle: swing.angle }` with `t = (ticks into the phase + alpha) / phase length`, clamped to 0 … 1, from `elapsed`, `windupTicks`, `A` and `swingTicks` |
| `hit` | `clamp((hitReactLeft − alpha) / ticks(hit.reactTime))` |
| `hitAngle` | `lastHitAngle` |
| `flash` | `clamp((flashLeft − alpha) / ticks(hit.flashTime))` |
| `defeat` | `clamp((tick + alpha − defeatedAtTick) / ticks(STYLE.anim.defeatTime))`; 0 while alive and 0 for a fighter in the water |
| `roll` | `null` unless `roll.active`; else `{ t: clamp((roll.elapsed + alpha) / rollTicks), angle: roll.angle }` |
| `water` | 0 unless `inWater`; else `clamp((tick + alpha − defeatedAtTick) / ticks(water.plungeTime))` |
| `charge` | for a class whose kit has a combo: `clamp(streak / (combo.hits − 1))` (0, 0.5, 1 for the Barbarian); else 0 |
| `telegraph` | 0 |
| Dummy `hit` | `clamp(1 − (tick + alpha − lastHitTick) / ticks(STYLE.anim.dummyWobbleTime))`, 0 if never hit |
| Dummy `broken` | while `broken`: `clamp((ticks(resetDelay) − resetLeft + alpha) / ticks(STYLE.anim.dummyBreakTime))`; else 0 |
| Dummy `spawn` | `clamp((tick + alpha − lastResetTick) / ticks(STYLE.anim.dummySpawnTime))`, 1 if never reset |
| Dummy `armor`, `flash`, `hitAngle` | `dummy.armor`, `clamp((flashLeft − alpha) / ticks(hit.flashTime))`, `lastHitAngle` |

`anim.js` also keeps `armorLift` for every entity: 1 while its `armor` is above 0, and eased to 0 over about 0.15 s once the armor is gone. The renderer raises the name tag by `ARMOR_BAR_LIFT` (8 wu) times that value, so the tag stands clear of the armor bar and settles back when the bar goes (7.7).

Every progress value follows the render interpolation (`tick + alpha`, or a countdown minus `alpha`), like the swing pose, so these animations advance on every rendered frame and run smoothly on a 120 Hz display. `clamp` keeps a value in 0 … 1.

**`debug.js`:** exposes a read-only hook for tests and review:

```js
window.__capy = {
  version,               // string
  config,                // CONFIG
  screen(),              // 'title' | 'classSelect' | 'training' (the id last passed to ui.show)
  state(),               // deep copy of the simulation state, or null outside an arena
  events(),              // copies of the simulation events since the current state was created (the last 500)
  fx(),                  // { numbers: [{ value, x, y, power }], splashes: [{ x, y }], shake, pips: [{ id, filled, total }],
                         //   meter: null | { id, value } }: the floating damage numbers and the splashes now on screen (world
                         //   coordinates; power is 1, or the combo factor of a powered hit), the stage shake of this frame in
                         //   stage px (0 when still), the streak pips drawn in the last frame (one entry per fighter that has
                         //   pips) and the roll meter drawn in the last frame (value 0 … 1, 1 = ready)
  toWorld(clientX, clientY), toClient(x, y),
  perf(),                // { frames, fps, frameMsAvg, frameMsP95, workMsAvg, workMsP95, blendMin, blendMax } since the last
                         //   perfReset(); frames counts every frame, the timing values cover at most the last 36,000 frames;
                         //   blendMin and blendMax are the smallest and largest `alpha` (5.1) a game frame was drawn with (null
                         //   when none was): they must stay inside 0 ≤ alpha < 1
  perfReset(),
}
```

`workMs` is the time of the whole frame callback: simulation steps, rendering, the HUD update and `ui.tick` (`performance.now()` around them). The hook keeps at most 36,000 samples, so its memory stays bounded however long the page is open.

**Online client** (`net.js`, `online.js`, and additions to the files above):

- `net.js` owns the one `new WebSocket(` of the page: the addresses of 9.1, sending and parsing messages, the ping timer (`net.pingInterval`, from `setInterval`, not from the frame loop), the round-trip time (the median of the last 5 pongs), and a test delay (`lag`, below). It knows nothing about screens.
- `online.js` is the arena controller: it owns a `net.js` connection and a predictor (9.3), turns `room`, `start`, `snap` and `end` into what is drawn, and gives `main.js` the same shape as the Training controller (`advance()`, `sample(time, alpha)`, `effects`, `view()`), so the frame loop treats both alike.
- **The search of Quick Match** (phase 11, 8.4). `online.js` draws the search's wait from `computer.wait`, sends it with `queue` (9.4) and counts it on the page's own clock from the moment the search began. While the search runs, an `error noMatch` or a lost connection is not an error: it is the queue's "nobody came", and it is remembered until the wait is over. The fight against the computer starts when the wait is over and the queue has said so, or when `computer.grace` more has passed in silence; never while the page is hidden or the rotate prompt shows; and `matched` before that moment gives the live match. Once the computer fight has begun the queue's socket is closed and nothing it still delivers is acted on. Leaving the search (Cancel, Esc, any way to the menu) ends the wait with it.
- **The fight against the computer** is `solo.js`: `createSolo({ input, debug, show, config, random, now, blocked })` gives `start(player)`, `close()`, `advance()`, `view()`, `inspect()`, `leave()`, `rematch()`, `pick(classId)`, `sample(time, alpha)`, `active`, `level`, `playing`, `state` and `effects`. It steps the simulation of 6.2 with the player's input frame for fighter 0 and the computer's (`createOpponent` of `src/bot/bot.js`) for fighter 1, applies the time limit as the server does (9.3), and gives `view()` in the shape of an online fight plus `computer: true`, so the arena screen shows it without a branch of its own. While it is active, `online.js` hands every call to it. It uses the page's random source for three things only: the computer's class, the seed of each fight, and a guest name for a player who entered none.
- **Arena memory** (7.9). The chosen arena is kept in `localStorage` (`capyduel.arena`), read at boot (an unknown value gives the Open Field) and written when it changes. `main.js` dresses the stage for every screen in the chosen arena, the Training Arena included (until 27 Dec 2026 the Training Arena was always the Open Field). With the arena it sets the page colour around the stage and the browser's `theme-color` to the scene's edge colour. The choice is never part of a message to the server.
- **Name and class memory.** The name field and the chosen class are kept in `localStorage` (`capyduel.name`, `capyduel.class`), read at boot and written when they change. Storage that throws (private windows, some file pages) is ignored. The name is cleaned with `cleanName` as it is typed (the field never holds a character the server would drop) and limited to `net.maxNameLength`.
- **Typing a name must not play the game:** while the name field has the focus, key presses go to the field only (W, A, S, D, T, Space and the arrows type or move the caret, Esc leaves the field).
- **While waiting in an arena** the client draws the seated players from the `room` message: each at its spawn, idle, facing the centre, with its name tag. There is no simulation state yet and no movement.
- **Ready.** For the first fight of a pairing the client sends `ready` by itself, once three things hold together: it has a seat, the other seat is taken, and the player can see the arena: the page is visible (`document.visibilityState`) and the rotate prompt of 6.4 is not shown. If one of the two fails when the other player arrives, it sends `ready` as soon as both hold. A pairing ends when the other seat empties; the next player to take it starts a new pairing. For every later fight of the same pairing only the Rematch button sends `ready`.
- **Page title.** While the page is hidden and the other seat becomes taken, or a fight is waiting for this player, the document title changes to `Your friend is here! · Capy Duel`; it returns to the title the page was loaded with (6.5) when the page is visible.
- **Copy link** writes the invite link with `navigator.clipboard.writeText`, falling back to selecting the link text; the button reads "Copied!" for 2 s.
- **Errors.** A closed socket or an `error` message shows a panel with the reason in plain words and **Back to Menu**: `noRoom` "This arena has closed.", `full` "This arena is full.", `badVersion` "Please reload the page.", `idle` "The arena closed because nothing happened for a while.", a dropped connection "Connection lost."
- **Local player marker:** the local fighter stands on an accent-orange ring, and its name tag uses the accent colour (7.7).

**Test ids of the online screens** (in addition to 10.2):

- title: `btn-mode-friend`, `btn-mode-quick`; the arena picker (7.9): `arena-picker`, one button per arena `arena-meadow`, `arena-bridge`, `arena-garden`, `arena-walls` (each with `aria-pressed`), `arena-name` and `arena-place` (the chosen arena's name and place).
- class select: `arena-switch` (a button: it shows the chosen arena and goes to the next one) with `arena-switch-name`; `input-name` (the text field); `invite-banner` (present only for an invited player, with `data-status` `checking`, `open`, `full` or `closed`; its text names the host when the status is `open`).
- queue: `screen-queue`, `queue-status` ("Looking for another player…"), `queue-hint` (the line that says the computer steps in), `btn-cancel-queue`. (Until phase 11 a timeout showed `btn-queue-retry`; with the computer there is no such timeout, 8.4.)
- arena: `screen-duel` (with `data-phase` `waiting`, `countdown`, `fight` or `result`, and `data-foe` `player` or `computer`); in a fight against the computer `ping` is hidden; `hud-you-name`, `hud-you-health`, `hud-you-wins`, `hud-foe-name`, `hud-foe-health`, `hud-foe-wins` (health and wins are bare integers; the opponent's three read `–` while the seat is empty); `hud-you-armor`, `hud-foe-armor` (the armor points left, a bare integer, in a chip that shows only while that fighter has armor: its health block, the `.health` element, carries `data-armor` `on` or `none`); `invite-panel`, `invite-link` (its text is the link), `btn-copy-link`; `duel-notice` (the waiting texts); `countdown` (text `3`, `2`, `1`, then `Fight!` for 0.8 s; hidden otherwise); `fight-clock` (`m:ss`); `ping` (for example `34 ms`); `btn-leave`.
- result: `result-panel`; `result-title` with `data-value` `victory`, `defeat` or `draw`; `result-reason` with `data-value` `ko`, `ringout`, `draw`, `time` or `forfeit`; `next-class-knight`, `next-class-barbarian` (each with `aria-pressed`); `btn-rematch`; `rematch-status` (for example "Biscuit wants a rematch"); `btn-find-new` (Quick Match only); `btn-back-to-menu`.
- errors: `online-error` with `data-code`.

Exactly one of `screen-title`, `screen-class-select`, `screen-training`, `screen-queue` and `screen-duel` lacks the `hidden` attribute at any time. The result panel and the invite panel are parts of `screen-duel`.

**Debug hook additions** (`window.__capy`):

```js
screen()               // also 'queue' and 'duel'
scene()                // the id of the arena the stage is drawn in now: 'meadow' | 'bridge' | 'garden' | 'walls' (7.9)
state()                // in an online fight: a copy of the predicted state (what is drawn); null while waiting.
                       //   In a fight against the computer: a copy of its state (the player is fighter 0)
events()               // in an online fight: the server's events since `start` (the last 500); against the computer: its events
net()                  // null when no connection was ever opened, else
                       //   { status: 'connecting' | 'open' | 'closed', code, kind, phase, round, you, seats, link,
                       //     rtt, q, pending, errors: [the predictor's last 600 prediction errors],
                       //     lastError: null | { code, message },
                       //     computer: false, wait: null | the seconds this search waits for a live player (8.4) }
                       //   In a fight against the computer: { status: 'computer', computer: true, level, code: null,
                       //     kind: 'quick', phase, round, you: 0, seats, link: null, rtt: null, q: 0, pending: 0, errors: [], lastError: null }
tags()                 // [{ id, text, x, y, local }]: the name tags drawn in the last frame, world coordinates
lag(ms)                // tests only: delays every message this page sends and receives by ms (0 turns it off)
touch()                // { mode: 'keys' | 'touch', visible, rotate,
                       //   stick: { active, x, y, knobX, knobY, moveX, moveY },   x, y: centre of the ring as drawn, client px (its rest place while not active)
                       //   swing: { held, x, y },                                 x, y: centre of the swing button, client px
                       //   roll: { held, ready, x, y } }                          x, y: centre of the roll button, client px; ready: its data-ready
                       //   The six positions are null while the layer is hidden. active, held, moveX and moveY are the tracker's values now;
                       //   the positions are those of the last rendered frame.
```

### 6.5 Page shell and build

- `index.template.html` body: `<div id="stage"><canvas id="world" data-testid="game-canvas"></canvas><div id="ui"></div></div>`. Its own `<style>` sets the page margin, overflow and background, `user-select: none` on `html` and `body` (with the `-webkit-` prefix), and the base positioning of `#stage`, `#world` and `#ui`. `main.js` calls `createStage(#stage, #world, #ui)` and `createUI(#ui, handlers)`.
- `tools/build.mjs` writes the page twice with identical bytes, `capy-duel-demo.html` and `dist/index.html`.
- **The head** is written by `tools/site.mjs` into the template's `<!--%HEAD%-->` marker. It is what search engines, link previews and answer engines read: the title `Capy Duel | Capybara Fight Game, 1v1 Online in Your Browser`, a description, `robots` (`index, follow, max-image-preview:large`), the canonical address `https://capyduel.com/`, Open Graph and Twitter tags (image `https://capyduel.com/og.jpg`, 1200 × 630, with alt text), and one JSON-LD block with a `WebSite` and a `VideoGame` (name, address, genre, platform, play mode, 1 to 2 players, free). Every statement in it is true of the game; it names no author and carries no rating. The page itself loads none of these addresses.
- **Logo and icons.** The logo is one hand-written SVG, `src/client/logo.svg`: a capybara in a round badge with the Knight's sword in one paw and the Barbarian's spiked mace in the other (the owner asked for it on 25 Dec 2026). It is square, at most 4,500 bytes, plain shapes only (no script, style, text, image or reference), and transparent outside the badge. Every icon is drawn from it at build time.
  - The head of both pages links four files, in this order: `/favicon-96x96.png` (`rel="icon"`, `sizes="96x96"`), `/favicon.svg` (`rel="icon"`), `/favicon.ico` (`rel="shortcut icon"`; it holds the logo at 16, 32 and 48 px) and `/apple-touch-icon.png` (180 px; filled to its edges with the badge's colour, because a phone's home screen paints transparent corners black). These are the files a search engine asks for: a 404 at `/favicon.ico`, an icon that exists only as SVG, and a `data:` icon among the page's tags are each a known reason for a search result without an icon.
  - The game page also carries the logo for the case that it is opened from a file, as a `data:` icon inside an inert `<template id="offline-icon">`, next to the link to `/site.webmanifest` in a template of its own. The first inline script, when the page runs from a file, removes the four icon links and attaches the carried icon; otherwise it attaches the manifest link. So the same bytes work in both places, a page on a disk requests nothing, and a crawler that reads the hosted page's tags finds only icons it can fetch.
- **Site files.** `npm run build` also writes, into `dist/`: `about.html` (the guide, 9.7), `robots.txt`, `sitemap.xml` (the two pages, dated with the build day), `llms.txt` (a short brief for language models), `favicon.svg` (the logo, on one line), `favicon.ico`, `favicon-96x96.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png` (drawn from that SVG in code; the logo's SVG is the only picture kept in the repository), `site.webmanifest`, and `site.json`: the SHA-256 hash of every inline script and style block of the two pages. The Worker imports `site.json` for its Content-Security-Policy (9.7), so a deploy always follows a build. Every class and kit number on the guide and in `llms.txt` is read from the config at build time.
- `node tools/build.mjs --config <file> --out <file>` builds with a different config module in place of `src/config.js` (test D14c).
- At boot `main.js` waits for `document.fonts.load('600 16px Fredoka')` (at most 1 s) before the first canvas text is drawn.
- **Touch screens.** The viewport tag is `width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover` (no zoom when the name field takes the focus; the meadow reaches under a phone's notch). `html` and `body` carry `touch-action: none`, `overscroll-behavior: none`, `-webkit-touch-callout: none` and a transparent `-webkit-tap-highlight-color`, so the page never pans, zooms, bounces or shows a callout; taps on buttons and typing are not affected. The rest places of the touch controls keep clear of `env(safe-area-inset-*)` (6.4, "The layer"). The page needs `Object.hasOwn`, `structuredClone` and the canvas `roundRect` (Safari 16.4, Chrome 99, Firefox 112 or newer): a small script of its own, placed before the game's script and written in old syntax, shows the line "Capy Duel needs a newer browser. Please update this one, or open capyduel.com on another phone or computer." (`data-testid="old-browser"`) in place of the game when one of them is missing, hides `#stage` and sets `window.__capyOld`; `main.js` then does not boot.
- The `/*%CSS%*/` marker receives `ui.css` followed by `touch.css`.

---

## 7. Art direction

The game must look cute and beautiful: rounded shapes, warm colours, soft outlines, readable at small sizes.

### 7.1 Style rules

- **Shapes:** built from ellipses, rounded rectangles and smooth curves. No sharp corners except weapon tips and horn tips (slightly blunted).
- **Outlines:** every major shape has an outline in a darker shade of its own fill, never pure black. About 3 wu wide at scale 1 (`STYLE.outline`, one value for the fighters and the dummy), round joins and caps.
- **Shading:** flat fill, one soft highlight and one soft shadow tone per shape. Gradients are allowed where they are cheap.
- **No other animals.** No animal of any kind is drawn anywhere in the arena, the effects or the UI (no fish, frogs, birds or insects). The only animals in the game are the capybara fighters.
- **Palette** (the starting point; the art may refine the non-fixed entries and records the final values in `STYLE`):

| Use | Colours |
|---|---|
| Capybara fur | base `#B98455`, light `#D9A873`, shadow `#8A5A36`, outline `#6B4226`, nose `#5B3A29`, inner ear `#E6A6A0`, eye `#2E1E16` |
| Knight | steel `#C9D3DC` / `#EEF3F7` / `#8E9BA8`, plume and cape red `#D8473D`, tabard cream `#F3E7C9`, gold `#E9B84A` |
| Barbarian | leather `#7A4B2A`, horn and bone `#F1E3C6`, pelt `#C9A27A` / `#8F6B4A`, war paint teal `#3FA7A0`, mace iron `#7C8794` |
| Arena | grass `#8CCB5E` / `#A6DB74` / `#6FB04A`, wood `#B7814A` / `#8C5A2F`, water `#5EC2D6` / `#8FDCE8`, sand `#E9D29A`, meadow (bank and page background, fixed) `#7FBF5A` |
| UI (fixed) | panel cream `#FFF6E3`, ink brown `#5A3A22`, accent orange `#F08A3C`, good green `#6CC24A`, warn `#F2B33D`, bad `#E5533D` |
| Damage numbers (fixed) | the largest hit of the config (15) `#FF6B4A`; the smallest, when the config has three or more different hits, `#FFE27A`; any other (10) `#FFB23E`; a hit that armor took whole `#EEF3F7` |
| Armor (bars and chips) | steel `#C9D3DC`, its shine `#EEF3F7`, the used-up part of the bar `#66717E` |
| Flash (fixed) | `#FFF6E0` |

- **Font:** Fredoka (embedded), weights 500 to 700, for UI text and damage numbers. Stack: `"Fredoka", ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif`.

### 7.2 Capybara (both classes)

Both classes must read clearly as capybaras:

- **barrel body:** a long, heavy, rounded body, wider than tall, with no visible tail,
- **blunt snout:** a big squared-off muzzle with a dark nose patch at the front,
- **small ears:** rounded, set far back on the head,
- **calm half-closed eyes:** small dark eyes under a drooping lid,
- short sturdy legs with dark toes.

**Three-quarter view.** The fighter is seen from slightly above and to one side: the back and the top of the head show a little, the far-side legs show behind the near ones, and the body faces left or right (`pose.facing`). It is not a flat side profile and not a straight top-down view. The weapon is held in the front paw and points along the true aim angle, and the head tilts a little toward the aim, so aiming up or down still reads. The ground shadow sits on the collision circle.

### 7.3 Class looks

Every listed element must be present and identifiable at scale 1, and the two classes must be told apart at a glance at scale 0.5.

| | Knight Capybara | Barbarian Capybara |
|---|---|---|
| Character | Noble and composed | Wild and scrappy |
| Head | Polished steel helmet with a plume | Horned leather cap, war paint on the face |
| Body | Short cape, tabard with a crest | Fur pelt mantle, bone necklace, scruffier fur |
| Posture | Upright | Wide stance |
| Weapon | Sword | Mace |

The face stays visible under both headpieces (open-faced helmet, cap above the eyes).

### 7.4 Dummy

A stationary wooden stick figure: a post planted in the ground, a crossbar for arms, a round head with a simple painted face. It must not look like an animal. While it has armor left it visibly wears armor props (a pot-lid shield on the crossbar and a small pot helmet), so its armor can be read in the arena. When the armor is used up the props are gone, and they are back when the armor is (a reset, or the toggle).

### 7.5 Animation

| Animation | Who | Guidance |
|---|---|---|
| Idle | fighters | Slow breathing, an occasional ear flick and blink, cloth and plume sway. Loop about 2.4 s |
| Walk | fighters | Four short legs: the near forepaw carries the weapon and bobs with the stride, the other three step in an alternating gait. Body bob, secondary motion on cape, plume, pelt and necklace. One cycle per `STYLE.anim.walkCycleDistance` (56 wu) walked |
| Swing | fighters | Windup: weapon cocks back and the body leans away. The cocked weapon stays in view at every aim and never lies across the face: behind the head for level and upward swings, raised over the head or held forward for downward ones. Active: a fast sweep across the arc with a smear trail and a small lunge; the bright part of the trail stays inside the hit arc. Recover: an eased follow-through |
| Hit reaction | fighters | Recoil away from the blow with a squash, eyes squeezed shut, flash. Lasts `hit.reactTime` |
| Defeat | fighters | A wobble, then a topple onto the side or the back (belly and paws showing), weapon dropped, dazed spiral eyes. No part appears or vanishes between two ticks. `STYLE.anim.defeatTime` (0.9 s), then it holds |
| Roll | fighters | The capybara tucks into a ball and tumbles once, forward, along the roll direction: a squash as it tucks, one full turn of the body with the weapon held close, and it lands back on its feet as the roll ends. It reads as a roll at game size in all directions, and the class still shows (plume and cape, horns and pelt). The Knight's turn is quick and tidy, the Barbarian's heavier |
| Into the water | fighters | Plunge (`water` 0 to 1): it tips over the shore and drops in, sinking to about half its height while the water rises around it. Floating (`water` = 1): half under the surface, head up, bobbing slowly, small rings spreading from the body; a calm, content face (capybaras like water), the weapon gone. The class still shows. No part appears or vanishes between two frames |
| Charge | Barbarian | The mace head glows as the combo builds: a warm ember after one hit in a row (`charge` 0.5), a bright pulsing glow with a few sparks when the next hit is powered (`charge` 1). Readable at game size, on the opponent's screen too |
| Dummy | dummy | Idle (still), hit wobble (damped, `dummyWobbleTime`), break (falls apart, `dummyBreakTime`), reset (pops back up, `dummySpawnTime`) |

### 7.6 Arena art

This section describes the Open Field, the first of the four arenas (7.9), and the island, shore and water ring that all four share.

- Grass with soft patches, tufts and a few flowers, lighter in the middle. A quiet, low-contrast floor: fighters, the dummy and effects must stand out.
- **The shore.** No fence. The island ends at a clean circle of radius `grassRadius`: there the grass drops into the water over a narrow lip of earth or sand, drawn just outside the circle, so that everything inside the circle is ground and everything outside is water. The edge must read at a glance as "the ground ends here", all the way round, and nothing on the island's rim may look like a barrier or a hiding place: no posts, no rails, no reeds, bushes or large stones standing on the rim.
- A water ring with gentle animated ripples and highlights, and a few lily pads, reeds and stones. Reeds and stones belong to the outer bank side of the ring; lily pads float near the outer bank too. The circle in the middle of the ring (radius `grassRadius + waterWidth / 2`), where a fighter that fell in floats, stays clear of them: a floating capybara is never drawn over a pad or behind a reed.
- A bank beyond the water (sand edge, meadow), fading toward the stage edges, and calm under the HUD regions of 7.7.

### 7.7 Effects and HUD

- **Floating damage number:** the damage as a number above the target, in the game font with a dark outline. It pops in, rises about 46 wu over 0.9 s and fades as one shape: outline and fill fade together, and the outline never shows through the fill (while it fades it is painted opaque into a scratch canvas on the same pixel grid and copied with the fade alpha; while it is opaque it is drawn directly, so it stays crisp). Its whole rise stays on the stage (near the top of the arena the start point is lowered). Colours as in 7.1.
- **Swing arc:** a soft crescent on the ground covering the hit arc: a faint preview during the windup (the aim is already locked) and full strength during the active phase, so the player sees where the swing hits. It is a ground effect: it is clipped to the grass disc and never tints the water or the shore.
- **Impact:** a small spark burst at the target (wood chips for the dummy).
- **Powered hit** (2.13): it must feel three times as big. The damage number is about 1.6 times the usual size, in the `damage.big` colour, and pops harder; the spark burst is larger, with a bright ring that expands from the target; and the stage shakes for about 0.2 s (a few px, decaying; no shake when the system asks for reduced motion). Nothing else in the game shakes the stage.
- **Streak pips:** a fighter whose kit has a combo carries `combo.hits − 1` small pips (two for the Barbarian) beside its world health bar. A pip is filled for each hit in a row; when all are filled (the next hit is powered) they pulse in the accent colour. Both players see them, and the mace glows with them (7.5 "Charge").
- **Roll:** a few puffs of dust where the roll starts and along its first steps, and a short soft streak behind the fighter while it rolls. Ground effects, drawn under the fighters.
- **Roll meter:** under the local player's world health bar (in Training: the player's), a thin bar that is full while the roll is ready and refills while its cooldown runs. The opponent's roll has no meter.
- **Splash:** where a fighter lands in the water, which is the middle of the water ring on the line of its fall (the place its plunge ends, 2.12; the `splash` event itself carries the place where it crossed the shore): a crown of droplets and two or three rings that spread on the water for about 0.7 s. It is drawn over the water and under the fighters, and it must read at game size: this is the moment a fight is won.
- **In the water:** a fighter in the water keeps its name tag and shows no world health bar, no pips and no meter. The swing arc and other ground effects never show on the water.
- **World health bars:** above each fighter and above the dummy. Fill colour good above 50%, warn above 25%, bad below.
- **Armor:** while a fighter or the dummy has armor left, a steel bar sits directly on top of its world health bar, joined to it: as wide as the health bar, a little thinner, bright steel for the armor that is left and dark for the part that is used up. At 0 armor it is not drawn. In the top bars the same thing is a steel strip lying on the top edge of the health bar, with a chip beside the word Health that shows the points; both show only while armor is left. A hit that the armor takes whole floats its number in the armor colour (7.1); the hit that uses the armor up throws a few steel chips from the target. The Knight's own look does not change when its armor is gone.
- **Top bars:** at the top of the screen, the local player on the left and the opponent or dummy on the right, each with a name, a numeric health value and, while there is armor left, the armor (above). The dummy's bar also shows its armor as a number under its name, 0 included. In an arena each bar also shows the class and the fights won.
- **Name tag:** every fighter that has a name carries it as a small rounded plate just above its world health bar (above the armor bar while that shows: the plate then sits 8 wu higher, and settles back in about 0.15 s when the armor is gone): the game font at weight 600, about 13 wu tall letters at scale 1, readable at game size. The opponent's plate is the panel colour with ink text; the local player's plate uses the accent colour, so a mirror match is never confusing. The tag follows the fighter and is drawn above every fighter. Near the top of the arena the tag and the bar slide down together so the tag stays on the stage. A floating damage number starts above the tag, not on it. In Training the tag appears only if the player entered a name.
- **Player marker (online):** the local player's fighter stands on an accent-orange ring on the ground.
- **Countdown:** large numerals `3`, `2`, `1` and then `Fight!` in the middle of the arena.
- **Fight clock:** the time left as `m:ss` in a small pill at the top centre of the stage. It is the one HUD element allowed inside the arena's x range, and it stays above y 48, over the water ring.
- **Controls hint** (keys mode; left column): three rows, Move (W A S D), Aim and swing (mouse, hold the left button or Space) and Roll (Shift or the right button), and one line with the goal: in a duel "Knock them out, or into the water.", in Training "Hit the dummy. Every third Barbarian hit in a row is a big one." for the Barbarian and "Hit the dummy. The Knight swings fast." for the Knight.
- **HUD regions** (stage coordinates): apart from the fight clock, the countdown and the result, invite and error panels (which sit in the middle on purpose), no UI element overlaps the arena circle, x 296 to 984 (the island and its water ring: radius `grassRadius + waterWidth` = 344 wu). The left column is x 16 to 280 and the right column is x 1000 to 1264. The player's top bar is at the top of the left column; the opponent's or dummy's top bar is at the top of the right column; the Training side panel sits under it; buttons, the ping readout and the controls hint are in the left column. Title and class select are full-stage overlays above the live arena.
- No sound unless the owner asks for it.

### 7.8 Touch controls

Drawn in code (CSS and inline SVG), in the same warm style as the buttons. They sit in the corners, over the bank and the lower ends of the HUD columns, and at their rest places they cover neither a panel nor the arena circle in the windows that 6.4 names ("HUD in touch mode").

- **Move stick:** a round ring, 112 px across: the panel colour at about a third opacity with a 3 px outline in the line colour, and four small chevrons (up, right, down, left) as the hint. The knob, 52 px across, is a small orange button (the accent colour with its lighter top and darker rim) that follows the thumb up to 44 px from the centre. At rest the stick waits in the lower left corner (its centre 84 px from the left and the bottom edge; farther in where a notch or the home bar needs it, 6.4) at about half opacity; while a thumb is on it, it sits under the thumb at full strength (at a window edge the ring stays inside the window, 6.4).
- **Swing button:** a round orange button, 96 px across, in the lower right corner (its centre 76 px from the right and the bottom edge; farther in where a notch or the home bar needs it), with the weapon icon of the class in play (the sword or the mace of the HUD badges) at about 44 px. It is a picture of where to tap, not the only place: the whole right half swings. While a swing touch is down it looks pressed (`data-held="true"`: sunk by 3 px and a shade darker).
- **Roll button:** a round button, 64 px across, beside the swing button on the arena's side and a little lower (6.4), in the panel colour with the line-colour outline and a small tumbling-arrow icon (a curved arrow going round once) at about 30 px; clearly the smaller, second button. A tap anywhere else on the right half still swings, so the roll button is the only place that rolls. While a roll touch is down it looks pressed (`data-held="true"`). While the roll's cooldown runs the button is dimmed (about half opacity) and comes back when the roll is ready (`data-ready` `true` or `false`), so a thumb knows without looking at the meter.
- **Rotate prompt:** the whole window in the meadow colour; in the middle a panel card with a small phone outline that turns from upright to sideways in a slow loop (no loop when the system asks for reduced motion) the line "Turn your phone sideways to play" at 20 px, and under it at 14 px, in a softer ink, "Screen not turning? Switch off rotation lock, or open this page in Safari or Chrome."
- The touch layer never shows in keys mode, on the menus, or while a result or waiting panel is up (`playing()` is false).


### 7.9 Arenas (phase 11)

The duel can be fought in one of four arenas. The island, the shore line and the water ring are the same in all four, to the wu: the same sizes in the same place. What differs is the look: what surrounds the water, the colour of the water, and the floor of the island. The choice is a look and nothing else.

| Id | Name | Place | What surrounds the water |
|---|---|---|---|
| `meadow` | Open Field Arena | The open meadow | The arena of phases 2 to 10, unchanged (7.6): a sand bank, bushes, reeds and flowers in a meadow |
| `bridge` | Golden Gate Bridge Arena | San Francisco | The bay at the foot of the Golden Gate Bridge: the red bridge with its two towers, cables and traffic, a ballpark by the water, the city's skyline with the Bay Bridge behind it, an island with a lighthouse, sailing boats, and banks of fog that drift across. The water ring is a cove of the bay |
| `garden` | Shahzadeh Mahan Garden Arena | Kerman, Iran | A walled Persian garden after the Shahzadeh Mahan garden: the pavilion with its arches, its open upper floor and its band of turquoise tiles, a channel of fountains that feeds the pool, cypresses and shade trees, potted plants and beds of flowers. The water ring is the garden's round pool |
| `walls` | Xi'an Walled City Arena | Xi'an, China | The city wall at dusk: the grey brick wall with its battlements, lit along its length, a gate with red doors and lanterns, a tower with tiered roofs, blossom trees, and sky lanterns rising. The water ring is the moat |

Rules for every arena:

- **Each player's own.** A player picks the arena on their own screen and sees every fight in it: Play a Friend, Quick Match and the fight against the computer, and the Training Arena too (below). The opponent sees the arena they picked themselves. The choice is kept on the device (6.4) and is never sent to the server: the protocol knows no arenas, and the two players of one fight may each be looking at a different one. A first visit shows the Open Field.
- **Where it is picked.** On the title screen: four small pictures under the mode buttons, the chosen one marked with a check in the corner of its picture (below the line that names the arena, never on it), with its name and place above them. The picker stands 23 px under the last mode button and 33 px above the foot of the stage: 5 px higher than until 27 Dec 2026, when the owner asked for it to be lifted (the mode buttons kept their place). On the class select screen, where an invited friend arrives without passing the title: one button in the top-right corner that shows the current arena's picture and name and goes to the next one. The button is at most 264 px wide and the name takes up to two lines, so the longest name fits beside the heading; an invitation banner ends at 648 px and cuts only the host's name short ("WWWWWWWWWWWW… invites you to a duel"), so the two never meet. Both menus are drawn over the chosen arena, so a choice shows at once.
- **Keyboard and touch.** The pictures and the button are ordinary buttons: Tab reaches them, Enter and Space press them, and a press from the keyboard keeps the focus where it is, so the next press goes on (a click with the mouse gives the focus up, as every button of the game does, because Space is the swing in a fight; no fight starts with a control still focused). On a phone the pictures are about 53 by 31 CSS px and the button 29 px high, so each has an invisible area around it that also takes the tap: for a picture the name line above it, the strip below it and half of the gap to its neighbours; for the button 42 px of height. No other control's area is taken.
- **A picture that was lost.** A browser may take a canvas's picture back to save memory and return the canvas empty. The small arena pictures are drawn again when that happens (`contextrestored`).
- **The Training Arena wears the chosen arena too.** The owner, on 27 Dec 2026: "changing map applies for all game modes". Until then it was always the Open Field. Only the look changes: the island, the dummy, the panels and every rule of the Training Arena are the same in each arena (8.1).
- **The same fight in every arena.** The island keeps its size and its clean shore circle, the ring stays water, and the circle where a fallen fighter floats stays clear (7.6). The island's floor takes the place's look and stays flat, quiet and light: the meadow's grass, mown turf under the bridge, the garden's lawn, and a round terrace of pale stone at the walls, where a lawn would not belong at dusk. The floor and the water stay apart in colour: at least 0.7 of the distance they have in the Open Field. Fighters, bars, name tags and effects must stand out against every surrounding, and the surroundings stay calm under the HUD regions of 7.7.
- **Style.** The rules of 7.1 hold: no animal but the capybaras, no people, no lettering, no logos and no names of teams, sponsors or brands. The ballpark is empty, the bridge carries cars, and the garden and the wall are places, not crowds.
- **Motion.** What moves in the surroundings lives in the scene's life layer, outside the water ring. It is slow, it loops, and the same time gives the same picture.
- **Cost.** The two functions that run every frame cost at most three times what the Open Field's water costs.
- **The page around the stage** (the bands of a window that is not 16:9, the browser's theme colour) takes the arena's edge colour, and the picture fades to it at the rim of the stage.

`node tools/scene.mjs <id>` draws an arena's preview pictures and runs its 16 checks: the base fills the whole view and paints the same picture every time; the water leaves the island alone, stays inside the ring, moves, and is the same for the same time; the shore layer stays inside the centre square, leaves the island and its rim alone and keeps the floating circle clear; the life layer stays outside the water ring, draws something, moves, and is the same for the same time; the edge colour is a colour; the floor and the water are far enough apart; the per-frame cost is within its limit.

### 7.10 Menus in motion (phase 11)

The owner asked that the game look more lively. The menus breathe; the fight itself does not change.

- **The arena behind the menus.** The title and the class select are sheets of pale glass over the live arena of the player's choice: its water moves behind them, and in the three new arenas so do the traffic and the fog, the fountains, or the lanterns.
- **Title.** The letters of the wordmark ride a slow wave (5 px, 3.6 s, one letter after the other, the three layers of a letter as one). Its three sparkles twinkle, each on its own beat. Five small petals and sparkles drift across the board, behind the buttons. The two capybaras do something short every few seconds (a swing, a few steps on the spot, a roll), never both at once and not on a fixed beat: ten actions in a cycle of about 40 s, with pauses of 2.4 to 4.2 s.
- **Class select.** The two sparkles of the heading twinkle, the rays behind the chosen capybara turn (once a minute), and the Start button has a soft glow that comes and goes.
- **Answers to the pointer.** On hover the icon of a mode button wiggles once and its arrow nudges forward; the arrows of Start, Back and the arena button nudge too. A button's own box does not move for this.
- **Arrival.** When either menu appears, its parts settle in over at most 300 ms (5 px, from 65% of their opacity).
- **The queue.** Three dots take turns while the search runs.
- **Limits.** Only `transform` and `opacity` are animated. Once the arrival is over no control moves, grows or hides without the pointer. None of it runs in the Training Arena, in a fight, or on a screen that is not shown. With `prefers-reduced-motion: reduce` everything stands still in its resting state: the arena behind the two menus and the queue is drawn at one moment and does not move, the drifting petals are hidden, the two capybaras only breathe, the arena pictures change without a transition and nothing answers the pointer by moving. A fight and the Training Arena are not menus: their water and surroundings move as always, because the water is part of the game. The styles are `src/client/lively.css`; the page's policy allows no `style` attribute (9.7), so the few values set from code go through the CSSOM.

---

## 8. Modes

### 8.1 Training Arena (phase 2)

- Flow: Title → Training Arena → class select → arena. The class select screen shows both classes with their look, name, weapon, the three stats and their kit, and lets the player preview the animations of each (idle, walk, swing, hit, defeat and roll).
- **Class cards.** Under the three locked stats (health, damage, armor) each card has a line that says how the class plays, and five kit tiles. Knight: "Fast sword. Quick roll. Wins by landing more hits and not getting hit." Barbarian: "Heavy mace, swung on the run. Every third hit in a row is a big one. Knocks you far." (the words "swung on the run" appear for a class whose `swing.moveFactor` is 1, and only then). The tiles show, from `CONFIG`: **Swing** (one every `swing.cooldown` s, as "0.45 s"), **Reach** (`swing.reach`, as a word and the number: "Medium 86" when the two classes are equal, otherwise "Long" for the larger and "Short" for the smaller), **Knockback** (`knockback.distance`, shown as a word and the number: the larger of the two classes reads "Far", the smaller "Short"), **Roll** (`roll.time`, as "0.25 s": the shorter reads "Quick", the longer "Slow") and **Third hit** ("× 3" for a combo with `damageFactor` 3 and `hits` 3; a dash for a kit without one). The cards must not suggest that one class is the stronger: same layout, same number of tiles, neutral wording. Test ids, per class: `class-style-<id>`, `class-swing-<id>`, `class-reach-<id>`, `class-knockback-<id>`, `class-roll-<id>`, `class-combo-<id>`; the roll preview chip is `preview-roll-<id>` in the pattern of the existing chips.
- The player's fighter spawns at `training.playerSpawn` facing the dummy.
- The dummy follows 2.9.
- **Side panel:** Last hit, Damage per second, Total damage, Hit count, and the dummy armor toggle (0 or 25). The pressed toggle is the setting, not what is left; pressing it again mends the armor (2.9). Before the first hit, Last hit shows a dash.
- **Damage per second** (`stat-dps`, `src/client/dps.js`; the owner asked for it on 25 Dec 2026). It is the damage of the current **string** of hits on the dummy, divided by the time the string took, shown with one decimal (`0` before the first hit of a Training game). The reading changes only when a hit lands, like Last hit, so it can be read between swings.
  - Every hit adds its damage, and adds to the time the ticks since the hit before it.
  - The first hit of a string adds one swing of the class instead (`kits.<class>.swing.cooldown`, the time from a swing's start to the next possible one). So one hit already reads a rate, and a player who holds the attack button reads damage ÷ (hits × one swing): 26.7 on every Knight hit (12 every 0.45 s); 22.0, 22.0, 36.6 on a Barbarian's first three (15, 15, then 45, one every 41 ticks). One swing is counted as the simulation plays it, in whole ticks.
  - While the dummy lies broken it cannot be hit, so that time is not counted: the first hit after it stands up again also adds one swing instead of the wait.
  - A string ends when the dummy has stood for more than `training.dps.gap` (3 s) without being hit. The reading stays on the panel; the next hit starts a new string from zero. Pauses of 3 s or less are part of the string and lower the reading, which is the point: it measures the way the player actually fights, misses, rolls and steps included.
  - The reading is kept by the Training controller from the hit events; the simulation's statistics (6.2) keep their three fields. A new Training game (Start, or Change class and Start) begins with no reading.
  - On the dummy the two classes do not read the same and are not meant to: a held Barbarian reads about 31 (its dummy breaks on the fifth hit, and the swings into the broken dummy are misses that reset its streak) against the Knight's 26.7. Damage per second is one side of a class; the Knight's armor, quicker swing and faster roll are the other (2.14).
  - Layout: in the mouse layout one tile across the panel between the Last hit box and the two small tiles, the name on the left and the number on the right. In the touch layout the panel may not grow (6.4), so the tile stands beside the Last hit box, each half the panel's width, the number above the name.
- **Top bars:** the player's health and armor (always full in Training: nothing attacks the player) and the dummy's health and the armor it has left.
- Buttons: Change class (back to class select), Menu (back to title). Esc acts as Change class.
- A controls hint is always visible in keys mode (touch mode hides it, 6.4).
- The class select has a name field. A player who entered a name sees it on the top bar and as a name tag above their capybara (7.7); otherwise the top bar says `You` and there is no tag.
- Every damage number of the game is visible here: a Knight's hit shows 10, a Barbarian's 15, and the Barbarian's third hit in a row 45, whatever armor the dummy has. With the armor at 25 the first hits take the armor down before the health moves: 25, 15, 5, 0 under a Knight (its third hit also takes 5 health) and 25, 10, 0 under a Barbarian (its second also takes 5 health).
- The player can roll here as in a fight. Nothing hits the player, so the player cannot fall into the water in Training; walking and rolling stop at the shore.

### 8.2 PvAI Arena

Removed: the owner dropped this mode on 14 Dec 2026. The number is kept so that later section numbers do not move. The computer opponent of phase 11 is not this mode and not a mode at all: it belongs to Quick Match (8.4).

### 8.3 Online PvP (phase 4)

Two ways into an online fight. Both end in the same arena and the same fight.

**Play a Friend**

1. Title → Play a Friend → class select (class and name) → **Open arena**.
2. The client opens a new arena on the game server and enters it. The player's capybara stands at the left spawn. An invite panel shows the arena's link (`https://capyduel.com/r/CODE`), a **Copy link** button and "Waiting for your friend…".
3. The friend opens the link. The page goes straight to the class select with an invitation banner that names the host ("Hazel invites you to a duel"). The friend picks a class, enters a name and presses **Enter arena**. If the arena is full or no longer exists, the banner says so and the Start button becomes **Open arena** (a new arena of the friend's own).
4. When both players are in the arena and both are ready (see the ready rule), the fight starts: a 3 s countdown, then "Fight!".
5. When the fight ends, a result panel shows Victory, Defeat or Draw, how it ended ("Knockout", "Knocked into the water", "Time is up", "Your opponent left"; for a draw "Both fell at once" or "Level when time ran out"), the score between the two players, a class picker for the next fight, **Rematch** and **Back to Menu**. The next fight starts when both have pressed Rematch. A top bar names the class its player has picked; the health in it stays that of the finished fight until the next one starts, and the armor of the finished fight is shown only while the picked class is the one that fought.
6. If a player leaves, the one who stays keeps the arena and its link: the invite panel comes back ("Your friend left. The link still works.") and a new guest can join.

**Quick Match**

1. Title → Quick Match → class select → **Find match** → the queue screen: "Looking for another player…", "If nobody joins in 5 seconds, the computer steps in." (the number is `computer.wait.max`), **Cancel**.
2. A live player comes first. The player is paired with the longest-waiting player from the same part of the world, or, after `net.regionWait` without one, with the nearest waiting player anywhere (9.8). Mirror matches are allowed. Both enter a fresh arena, are ready at once, and the countdown starts.
3. Result panel as above, plus **Find new opponent** (leaves the arena and searches again).
4. If no live player joins within the player's wait, 5 s (5 to 10 s until 27 Dec 2026), the fight is against the computer (8.4). Nobody waits longer than 7 s (8.4), and nobody is told any more that nobody is there (until phase 11 a wait of `net.queueTimeout` ended with "Nobody else is looking for a match right now" and **Try again**). **Cancel** and Esc leave the search at any moment, and a search that was left never starts a fight.

**Rules of every online fight**

- The server is authoritative for positions, hits, health and the result. Clients send input frames only.
- **Two ways to win.** Bring the opponent's health to 0 (reason `ko`), or knock them into the water (reason `ringout`, 2.12). Both at once is a draw.
- A disconnect or a Leave during the countdown or the fight is a forfeit: the other player wins.
- **Time limit.** `duel.timeLimit` seconds after "Fight!" the fighter with the larger share of its health and armor left wins (reason `time`); equal shares are a draw (9.3).
- **Ready rule.** A player is ready for the first fight against a new opponent as soon as both are in the arena *and the player can see it* (the page is visible, and a phone is not showing the prompt to turn it sideways); for every later fight against the same opponent, when they press Rematch. A host who is in another tab sending the link is therefore not thrown into a countdown: the fight starts when they come back, and the guest sees "Waiting for Hazel to come back…" until then. The same holds for a phone that came back from the messages app still upright: the countdown waits until it is turned. A fight that is already running does not wait for anybody.
- **Leave.** The Leave button (and Esc) asks once more during the countdown and the fight ("Leave and forfeit?"); otherwise it leaves at once. Leaving returns to the title.
- **Names.** Guest display names only: no accounts, and the server stores nothing (no database, no cookie, no file). A player who entered no name is called `Capy-` and four digits. Every fighter carries its name as a tag (7.7).
- The computer is never passed off as a player (8.4): its name is "Computer" on its bar and on its tag, the queue screen says beforehand that it steps in, and its fight shows no ping. No seat of an online arena is ever filled by it: a fight against the computer has no arena on the server at all.
- Online fights are for two players; a third visitor to an arena's link is told the arena is full.


### 8.4 The computer opponent (phase 11)

Quick Match brings in a computer opponent when no live player joins in time. It exists nowhere else: not in the Training Arena, not in a friend arena, and not as a mode of its own.

**When it comes**

- Every search has its own wait, drawn evenly between `computer.wait.min` and `computer.wait.max`, and tells the queue (9.4). Both are 5 s since 27 Dec 2026, when the owner asked for 5 seconds: every search waits 5 s (5 to 8 s until then). The wait runs from the moment the search starts on the page: a connection that took a moment to open asks the queue for what is left of it.
- **A live player comes first.** If one is there within the wait, the queue pairs the two (step 2 of 8.3) and both go to a fresh arena. The search is over when the fight with that player *begins* (the arena's `start`, 9.4), and not before: neither the queue's `matched` nor an opponent who has taken the other seat ends it. Until then the player's clock keeps running, so nobody is left in an arena for an opponent who never arrives, who leaves again, or whose page is in another tab (a fight starts only in front of players who can see it, 8.3).
- If nobody is there, the queue answers `noMatch` at its first look after the wait is over (9.5), and the fight against the computer starts at once.
- If there is no live opponent to be had for another reason, the computer steps in when the wait is over, not before: the queue cannot be reached, the connection to it is lost, or the arena it named cannot be used (it does not exist, is full, has closed, or the connection to it is lost: `noRoom`, `full`, `idle`, a lost connection). Quick Match therefore works without a server, and the page opened from a file can play it.
- If nothing has settled it by then (the queue is silent, the arena is still opening, the other player has not sat down or is not looking), the page waits `computer.grace` (2 s) past the wait and then starts the fight itself. If it sits in an arena at that moment it gives the seat up first (`leave`, 9.4), so the seat is free at once; a player who arrives there later, or comes back to the page later, finds no opponent, and their own page does the same when their own time is up. No search lasts longer than `wait.max + grace`, 7 s (10 s until 27 Dec 2026), counted from the moment the player pressed **Find match**, for a player who is looking at the page. The grace is what a live pairing that is under way gets to finish; with nobody there the computer comes at 5 s.
- A fight with a live player that begins before the fight against the computer has begun, even inside the grace, wins: the player meets the live player. The same holds once both players have asked for the fight (both are ready): it is starting, and a player who comes back to the page after their own time has run out and finds the opponent still waiting for them gets that fight. An opponent who sits down and leaves again before any fight is reported ("Your opponent left.", with **Find new opponent**), and the computer steps in when the player's time is up. After the first fight has begun the search is long over: an opponent who leaves then is reported as always (8.3), and no computer comes.
- The fight starts only in front of a player who can see it: not while the page is hidden, and not while a phone asks to be turned sideways. It then starts, with its countdown, as soon as the player is back.
- The other answers of the queue stay what they were: `badVersion` and `badMessage` ask for a reload, `rateLimited` says so. They do not bring the computer.

**What it is**

- The same duel. The fight runs in the browser on the simulation of section 2, the very code the server runs: the same countdown, movement, swings, rolls, cooldowns, knockback, water, combo, time limit and results. The player is in the left seat, the computer in the right one. No arena is opened on the server and nothing is sent anywhere.
- A Knight or a Barbarian, drawn at random for every new opponent and kept for the rematches against it.
- Its name is `computer.name`, "Computer", on its bar and on its tag. Its fight shows no ping.
- The result panel is the one of an online fight: Victory, Defeat or Draw, how it ended, the score ("You 1 – 0 Computer"), the class picker, **Rematch** (the next fight starts at once: the computer is always ready), **Find new opponent** (a new search, a live player first again) and **Back to Menu**. **Leave** and Esc ask once more during the fight, as online.

**How it plays**

It plays the way a player does: it turns what it sees into the input frames of 2.2 (move, aim, attack, roll), one per tick, and the simulation applies its ordinary rules to them. It has no other way to act. It cannot walk faster, swing sooner, roll during its cooldown or step off the island unharmed, because the simulation lets no input do that.

- **It sees what a player sees, and late.** Of the other fighter it is shown the position and speed, the health and armor, how far along a swing is, whether it rolls, the glow of a combo that is building, and whether it is being pushed: what is on the screen and nothing else (no inputs, no buffered presses, no cooldowns). It is shown this one reaction time late (`reaction`: 0.45 s at the easiest level, 0.18 s at the hardest). How far along a swing is stays visible while the fighter rolls: no swing can begin during a roll, so that number is what anybody who saw the swing begin can count.
- **It knows nothing sooner than it could have seen it.** Its own fighter it does not read fresh either: a hit moves it and costs it health at once, and reading that would tell it of the other player's swing within a tick. It takes its own fighter as it really stood one reaction time ago and carries it forward with what it has pressed itself since; that is where it believes it stands. So everything it acts on is at least one reaction time old, except its own presses. In two fights that are the same up to a tick and differ only in what the player does from that tick on, the computer's inputs are identical through the whole reaction time that follows.
- **It draws conclusions, as a player does.** A swing it has seen begin lands at a time anybody can count, with the reach, arc, damage and push of its class. From the moment it sees the swing start it reckons with that hit, if it believes it stands in the arc: it does not wait to see itself pushed. What it then really sees, one reaction time later, replaces the guess.
- **It misjudges.** Its sense of the distance, of the direction and of how far along a swing is carries an error that drifts (`distance`, `aim`, `timing`), so it is wrong the same way for a moment, as a person is. A share of its decisions are slips (`lapse`): it freezes for a moment, or swings without looking.
- **It decides a few times a second and acts every tick.** What it means to do is one of four plans (4.5): go in and hit, keep its distance and pick its moments, back off after being hit, pause. Under the plan, every tick, it walks to the distance it wants, circles, keeps away from the shore, and swings when the other fighter will be inside its reach by the time the swing lands.
- **It reacts.** To a swing on its way it gives one answer per threat: stand and trade blows, step out of reach, roll to the side, or roll away. It punishes a swing that missed, presses a fighter that stands with its back to the water, respects a Barbarian's charged third hit, throws its own charged hit only when it will land, fights its way out when it is cornered, and presses harder when it is behind or the clock runs down. At the higher levels it reads the beat of a fighter that swings without a pause and steps in between two swings (`rhythm`).
- **It rolls** for four purposes: to close the distance, through the other fighter, to the side of a swing, and away; never when the roll would end at the water's edge.
- **No two play alike.** Every fight draws a style, 22 habits each between the two ends that `computer.habits` names (how often it presses, how long it stays with a plan, the distance it likes, how eagerly it swings, how much it respects the charged hit, how it likes to roll, and so on), and a seed of its own. It uses no clock and no other random source: the same seed and the same inputs give the same fight, which is what its tests rely on.

**Levels**

| Level | Sees the other | Distance error | Aim error | Timing error | Slips | Reads the beat |
|---|---|---|---|---|---|---|
| 1 | 0.45 s late | 22 wu | 0.30 rad | 0.12 s | 22% | never |
| 2 | 0.40 s | 16 wu | 0.26 rad | 0.07 s | 14% | 25% of its plans |
| 3 | 0.25 s | 9 wu | 0.12 rad | 0.05 s | 6% | 60% |
| 4 | 0.21 s | 6 wu | 0.08 rad | 0.035 s | 4% | 85% |
| 5 | 0.18 s | 4 wu | 0.05 rad | 0.02 s | 2% | always |

The first computer a player meets plays at level `computer.level.start` (2). After a fight the player wins, the next fight is one level harder; after a loss, one level easier; a draw changes nothing (between `level.min` and `level.max`). The level is kept while the page is open, from one opponent to the next. It is not stored and not shown.

**Measured** on 27 Dec 2026, under the class numbers of that day (2.14), with `node tools/botlab.mjs` (25,600 simulated fights: every level, both classes on both sides, the same seeds throughout). Shares are the fights the computer wins, a draw counting half:

| Level | Stands still, or only runs | Only guards its spot | Walks in and never stops swinging (computer as Knight / as Barbarian) | Novice scripts (K / B) | Expert scripts (K / B) | Swings begun far out of reach | Knocked into the water, of 5,120 fights |
|---|---|---|---|---|---|---|---|
| 1 | 100% | 98% | 9% / 22% | 63% / 61% | 38% / 37% | 6.2% | 104 |
| 2 | 100% | 99% | 27% / 51% | 79% / 72% | 57% / 48% | 5.2% | 51 |
| 3 | 100% | 99% | 73% / 96% | 89% / 85% | 78% / 59% | 1.9% | 9 |
| 4 | 100% | 100% | 83% / 100% | 88% / 86% | 77% / 63% | 1.6% | 6 |
| 5 | 100% | 100% | 95% / 98% | 92% / 85% | 78% / 63% | 1.4% | 5 |

- **The bottom can be beaten by simply attacking, the top cannot.** A fighter that walks in and never stops swinging, the plainest way to play, beats level 1 in 84 fights of 100 and level 2, where every player starts, in 61; it loses 84 of 100 to level 3 and 96 of 100 to level 5. Each cell of that column is 80 fights and strays a few points from the long run; with ten times the fights the column reads 11% / 20%, 29% / 43%, 68% / 94%, 86% / 96% and 97% / 97%.
- **The ladder is ordered.** No level scores more than 2.5 points below the level under it, in any column and with either class; the largest step down is two fights of 80, at the top of the column of nonstop attacking, where every level wins nearly all.
- **Both classes are an opponent.** Against the same scripts the Knight computer and the Barbarian computer are within 8 points of each other against the novices and within 20 against the experts. The Barbarian is the weaker one against good players, as it was before; nothing was taken from the Knight to bring them together.
- **It comes to fight.** It begins 83 (level 1) to 105 (level 5) swings a minute and stands within its reach and a body of the other fighter for 74 to 82% of a fight. No measured fight ran out of time.
- **It stays on the island.** Against a fighter that never attacks (one that stands still, one that only runs) it never fell into the water: it does not walk or roll in by itself. Of 29,696 rolls it began, 10 began where the roll's end lay nearer the shore than it means to keep (`spacing.dry`), eight at level 1 and one each at levels 2 and 5: a push it has not yet seen can move it between the press and the roll's start.
- The rule that it knows nothing sooner than it could have seen it costs it strength, and that is the point of the rule: the version that read its own fighter fresh won 87 of 100 fights at level 5 against the expert scripts as a Knight, against 82 with the rule (both measured on 26 Dec 2026, under the class numbers of that day).
- The computer against itself (Knight's share against the Barbarian, by level: 37 to 79%) is not a goal: no player ever sees that fight.
- **Before and after the class numbers of 27 Dec 2026.** The opponent's code and its level numbers were not changed; the table was measured again. On 26 Dec 2026, with the Knight at 10 damage and a mace swing every 0.75 s, the same 25,600 fights read: nonstop attacking 8% / 23%, 34% / 49%, 65% / 97%, 81% / 98% and 93% / 98%; novice scripts 61% / 58%, 76% / 67%, 88% / 79%, 88% / 81% and 91% / 82%; expert scripts 35% / 35%, 57% / 47%, 79% / 59%, 80% / 62% and 82% / 63%. The top level as a Knight wins 78 of 100 fights against the expert scripts where it won 82: a Barbarian that swings sooner leaves a Knight less room between two swings. Against the scripts every other cell moved by six points or less, most of them up. Against nonstop attacking the Knight computer lost at level 2 (34% to 27%) and gained from level 3 up (65% to 73% at level 3).

---

## 9. Network (phase 4)

The confirmed design. It replaces the proposal of phase 1 (one Node.js process with random matchmaking only) after the
owner chose Cloudflare and asked for link play.

### 9.1 Stack and addresses

- **Hosting:** one Cloudflare Worker, `capyduel`, on the owner's personal Cloudflare account, with the custom domains `capyduel.com` and `www.capyduel.com`. Static files come from `dist/`, and every request passes through the Worker first (`assets.run_worker_first`, 9.7). `wrangler.jsonc` holds the whole configuration; `npx wrangler deploy` publishes it.
- **Durable Objects:** `Room`, one instance per arena code (`idFromName(code)`), and `Lobby`, a single instance (`idFromName('lobby')`). Both keep everything in memory, use the standard WebSocket API (`accept()`), and store nothing. Both classes are SQLite-backed in the migration (the Free plan requires it) although neither uses storage. An object runs where it was first created: a friend arena in the nearest of a few places tried next to its host, a Quick Match arena in such a place next to one of its two players, or in the region the lobby names (9.8).
- **Requests:**

| Request | Handling |
|---|---|
| `GET /api/room/new` (WebSocket) | The Worker draws `net.arenaCandidates` random arena codes (`makeCode`), finds the object among them that answers soonest (9.8), and hands the socket to that code's `Room` as the opening connection. A code in use is passed over; if none of them can be used it draws single codes instead (up to 5 times) |
| `GET /api/room/<CODE>` (WebSocket) | Hands the socket to that code's `Room`. The code is normalised first (`normalizeCode`); a text that is no code is treated like an arena that does not exist |
| `GET /api/queue` (WebSocket) | Hands the socket to the `Lobby` with the player's region and a ticket, and beside that finds a spot for an arena near the player, which it sends to the lobby under that ticket (9.8) |
| `GET /api/health` | `200`, JSON `{ "ok": true, "v": 2, "cv": 6, "region": "wnam" }` (`v` = protocol version, `cv` = `CONFIG.version`, `region` = the caller's region as the server sees it, or `null`: 9.8) |
| `GET /r/<anything>` | The game page: the same document as `/`, marked `noindex` (9.7) |
| anything else | The pages and files of 9.7, or `404` |

  A request to one of the three WebSocket paths without `Upgrade: websocket` gets `426`.
- **Origins.** A WebSocket request is accepted when its `Origin` header is absent (tests and other non-browser clients), is `null` or starts with `file://` (the page opened from a file), is `capyduel.com` or `www.capyduel.com` (under `https`, and under `http`, which is how the local development server presents its own pages), or is an `http://localhost` or `http://127.0.0.1` origin on any port. Any other origin gets `403`.
- **Where the client connects.** `wss://` + the page's host when the page was loaded over https, `ws://` + host under http, and `wss://` + `CONFIG.net.host` when it was opened from a file. A `?server=<host[:port]>` parameter in the page address overrides the host (for tests; `ws://` for `localhost` and `127.0.0.1`, `wss://` otherwise).
- **Invite links** are `https://` + `CONFIG.net.host` + `/r/CODE` when the page runs from a file or on capyduel.com, and the page's own origin + `/r/CODE` anywhere else (a local test server). `parseInvite` reads the code from `/r/CODE` and also from `?room=CODE`.
- `src/net/protocol.js` holds what both sides share: `PROTOCOL_VERSION`, `PATHS`, `CLOSE`, `makeCode`, `normalizeCode`, `cleanName`, `guestName`, `parseInvite`, `inviteLink`, `packFrame`, `unpackFrame` (a frame travels as five numbers, 9.4; `packFrame` writes 1 only for `attack === true` and `roll === true`, and `unpackFrame` reads only 1 as true).

### 9.2 The arena

An arena has a code, a kind (`friend` or `quick`), two seats (0 = the left spawn, 1 = the right), a phase (`open` or `fight`) and a count of fights started (`round`).

- **Connections.** A connection first only watches: on connect the server sends it the arena's `room` message, so the page can show who is waiting before the player joins. It takes a seat with `join`. An arena holds at most 4 connections; a fifth gets `error full`.
- **Seats.** `join` takes the lowest free seat. With both seats taken, `join` gets `error full`. A seat is freed when its connection closes or sends `leave`. Each seat has `name`, `classId`, `ready` and `wins`. When a seat is freed or taken, both seats' `wins` return to 0 and both `ready` flags are cleared.
- **Ready and start.** `ready` sets the sender's flag. When the phase is `open`, both seats are taken and both flags are set, the server starts a fight: it creates the state with `createDuel({ fighters: [seat 0, seat 1] as { classId, name }, countdown: duel.countdown })`, sets the phase to `fight`, clears both flags, adds 1 to `round`, sends `start` to both players and then the snapshot of tick 0.
- **Class.** `class` changes the sender's class for the next fight. It is ignored during a fight.
- **Every change** of a seat, a flag, a class or the phase sends a fresh `room` message to every connection of the arena.
- **Closing.** When its last connection is gone the arena closes at once and its code is free again. An arena in which no fight has run for `net.roomIdleTimeout` closes too: every connection gets `error idle`. An arena reserved by the queue that nobody has connected to after 15 s closes.

### 9.3 The fight

- **Server clock.** While a fight runs the server calls the arena's `tick(now)` once per 1/60 s. A timer can only wait a whole number of milliseconds, and 1/60 s is 16.67: a fixed interval of 16 or 17 ms drifts against the tick grid, so that every so often a call runs no simulation step and a later one runs two, and the input queues have to absorb that. `server/ticker.js` therefore aims call number n at `start + n / 60 s`: each wait is the time left to the next grid point, rounded up to a whole millisecond. That gives exactly one step per call. A late call does not shift the grid, and after a stall the next call is the first grid point still ahead (one call, and the arena catches up by itself). `tick` adds the time since the previous call (capped at 0.25 s) to an accumulator and runs one simulation step per 1/60 s accumulated. A late call catches up; no tick is skipped. The countdown lives in the simulation (2.10 step 3).
- **Inputs.** From `start` on, each client sends one input frame per client tick, numbered from 1 within the fight (9.4 `in`), `net.inputBatch` frames to a message: with 1, every frame leaves at once. (With more, a message also leaves at once when attack or roll changes.) The server keeps a queue per player of at most `net.inputQueueMax` frames (frames beyond that are dropped on arrival, oldest first) and consumes one per tick. If more than `net.inputQueueTarget` frames remain after consuming, it discards the oldest until that many remain; when a discarded frame had attack set, the next consumed frame is applied with `attack = true`, and likewise for roll, so a tap is not lost. (One corner is accepted: a roll needs a new press, so if the frame consumed just before the discarded ones already had roll set, the carried bit is not seen as a new press. It takes a release and a new press inside the discarded frames, a few hundredths of a second, to get there.) When the queue is empty the server repeats the last consumed frame for at most `net.repeatMax` ticks, then passes no frame (the missing-frame rule of 6.2). Before the first frame it passes no frame.
- **Presses go first** (`net.pressAhead`). The spare frame in the queue is there for movement, which has to be applied frame by frame; a press does not need it. So when the server consumes a frame, and attack is set neither in it nor in what was applied on the tick before (a repeated frame counts as applied; no frame counts as nothing set), and a later frame in the queue has attack set, the press is brought forward: the consumed frame and every queued frame before the first one with attack set get `attack = true` and that frame's `aim`. The swing then begins on the first tick after the press arrived, in the direction the player was aiming when pressing, and the simulation sees one press, held from that tick on just as the frames say. Roll is handled the same way, after attack (if both are brought forward on one tick, the roll's aim stands). A release is never passed over: when attack was set on the tick before, the consumed frame is applied as it is, and a press behind it waits its turn. This runs after the carried bits of discarded frames are put in, and before the surplus is discarded. With `pressAhead` off, nothing is brought forward. The client does not predict it (below).
- **Snapshots.** After every tick (every `tickRate / net.snapshotRate` ticks, which is 1), and always after the tick on which the fight ends, the server sends each player a `snap`: the two complete fighter records, the countdown, the time left, the events since the previous snapshot, and for the receiver the highest input number it has consumed or discarded (`ack`) and how many of the receiver's frames are still queued (`q`). It also carries the frame the server applied to each fighter on that tick (`in`).
- **Time limit.** The server counts `ticks(duel.timeLimit)` ticks from the tick of the `fight` event. When they are used up and no result is set, it sets `state.result` itself with `timeResult` (6.2): each fighter's share is `(health + armor) / (maxHealth + maxArmor)`, what it has left of what it started with; `{ winnerId, reason: 'time' }` for the fighter with the larger share, or `{ winnerId: null, reason: 'draw' }` when the shares are equal. The two are compared by cross-multiplying, so equal shares are exactly equal. Health alone would leave the Knight's first 25 points of damage out of the count, and health plus armor in points would put a Knight 25 ahead before the first blow: two fighters that nobody has touched draw, and a Knight that lost 15 armor to a Barbarian it never hit loses.
- **Forfeit.** From `start` until the fight has ended, a closed socket, a `leave`, or `net.timeout` seconds without any message from a seated player ends the fight: `state.result = { winnerId: the other seat, reason: 'forfeit' }`. If both go at once the fight just ends.
- **End.** On the tick that sets `state.result` (by the simulation, the time limit or a forfeit) the server adds 1 to the winner's `wins`, sends the final `snap`, then `end`, stops stepping and sets the phase to `open`. The first cause is final.

**Client prediction** (`src/net/predictor.js`, no DOM, so tests can run it against the arena rules without a browser). The client shows the fight at the moment its own newest input will take effect on the server. It does that by taking the newest snapshot and simulating forward with `predictStep` (6.2): its own fighter with the inputs the server has not consumed yet, the opponent with the last input the server reported for it.

- Each client tick: read the input frame, number it, remember it as pending, send it, and advance the predicted state by one `predictStep` with `{ [you]: frame, [foe]: foeFrame }`.
- `foeFrame` is the opponent's frame from the newest snapshot (`in[foe]`) for the first `net.extrapolationMax` predicted ticks after that snapshot, and after that a frame with no movement, attack and roll released and the same aim.
- On each snapshot: (1) record the prediction error (below); (2) drop the pending frames numbered up to `ack`; (3) note where both fighters are drawn right now; (4) rebuild the predicted state from the snapshot and replay the remaining pending frames in order; (5) set each fighter's correction offset to "where it was drawn" minus "where it is predicted now", or to zero when that distance is more than `net.snapDistance`.
- A fighter is drawn at its predicted position plus its correction offset. Every client tick each offset is multiplied by `0.1 ** (1 / ticks(net.smoothTime))`, so a correction is blended away in about `net.smoothTime` instead of showing as a jump.
- **Never predicted:** hits, health, defeat (a fall into the water included) and the result. `predictStep` applies none of them. A fighter that a knockback carries over the shore line is simply drawn sliding on, until the snapshot arrives in which the server has put it in the water. Damage numbers, sparks and the health bars change only on what the server sent. The flash, the hit reaction and the knockback of a hit start when the snapshot that contains it arrives, and then run forward predicted like everything else.
- **Queue feedback.** The client keeps the last `round(net.dryTime × net.snapshotRate)` values of `q` (20). When all of them are 0 the server is consuming this player's frames as fast as they arrive and the next late frame would be missed: the client then runs one extra client tick at once (one more frame is read and sent) and clears the list.
- **Prediction error** of a snapshot: the distance between the snapshot's position of the client's own fighter and the position the client had predicted for that same tick. The predictor keeps the last 600 values for the debug hook. A snapshot in which the client's own fighter is being knocked back (`knockback` not null) or is no longer alive is not counted: a hit is never predicted, so the slide it causes is a correction by design, and it is as large as the push.
- **Rolls and swings of one's own.** The client's own roll is predicted like its walking: it starts on the tick the press is read. The server may have begun it a tick or two sooner ("Presses go first" above), which the client cannot know when the key goes down: the first snapshot after the press then puts the roll or the windup that much further along, and the correction offset blends the step in position away. The opponent's roll comes with a snapshot (its `roll` record) and then runs forward predicted; the opponent's held roll bit starts nothing new while its last frame is repeated, because a roll needs a press.
- **The opponent's swing.** A swing of the opponent is first seen when it is already a few ticks old. The client does not jump the pose into the middle of the windup: it starts the windup pose at 0 and plays it faster, so that pose and truth meet when the windup ends. From the hit window on, the pose is the true one.
- **After `end`:** the client stops sending frames, sets the predicted state's `result` from `end`, and keeps calling `predictStep` with no frames, so the flash, the hit reaction and the defeat animation play out. The result panel shows `duel.resultDelay` after `end` (at once for a forfeit).
- **Hidden page.** `requestAnimationFrame` stops while the page is hidden. On hiding during a fight the client sends one frame with no movement and attack released, so its fighter stands still; when the page is visible again it drops its pending frames and rebuilds from the next snapshot. While the page is hidden the client starts no effects (numbers, sparks, splashes): they age in the frame loop, so the hits of that time would otherwise all float at once on the return. Health and armor are right from the next snapshot. Pings come from a timer, not from the frame loop.

```js
// src/net/predictor.js
createPredictor({ you, config = CONFIG }) → p     // you = the client's seat, 0 or 1
p.reset(snap)          // the first snapshot of a fight, or the first after the page was hidden: no pending frames
p.snapshot(snap)       // a later snapshot: steps (1) to (5) above
p.tick(frame) → { s, packed } | null
                       // one client tick. frame = { moveX, moveY, aim, attack, roll }: numbered, remembered and predicted;
                       //   returns its number and its packed form to send. A frame whose aim is not a finite number is
                       //   stored, predicted and sent with the local fighter's current aim (the simulation's "keep facing").
                       //   frame = null (after finish): advances only
p.finish(result)       // after `end`: result = { winnerId, reason }. Rebuilds the state from the last snapshot it was given, with the
                       //   result in force, and advances it by as many ticks as the prediction was ahead (no inputs): a winner who
                       //   was still being pushed stops at the hold line as on the server, a fighter in the water finishes its
                       //   plunge. The offsets absorb the correction as for a snapshot.
p.wantsExtraTick() → boolean                       // the queue feedback rule; true at most once per rule firing
p.state                // the predicted state, in the shape of 6.2 (mode 'duel')
p.offsets              // [{ x, y }, { x, y }], by seat
p.pending              // number of pending frames
p.errors               // the last 600 prediction errors, wu
```

### 9.4 Messages

JSON text frames, one object per frame, with the type in `t`. `PROTOCOL_VERSION` is 2 (version 1 had no roll in its input frames).

**Arena socket, client → server**

| `t` | Fields | Meaning |
|---|---|---|
| `join` | `v` (protocol version), `cv` (`CONFIG.version`), `name`, `classId` | Take a seat. `name` may be empty |
| `ready` | none | Ready for the next fight |
| `class` | `classId` | Play the next fight as this class |
| `in` | `s` (number of the first frame), `f` (1 to 4 packed frames `[mx, my, aim, attack 0 or 1, roll 0 or 1]`, numbered `s`, `s + 1`, …) | Input frames |
| `ping` | `c` (any number; the client's clock) | Liveness and latency |
| `leave` | none | Give up the seat (a forfeit during a fight). The client then closes the socket |

**Arena socket, server → client**

| `t` | Fields | Meaning |
|---|---|---|
| `room` | `code`, `kind` (`friend` or `quick`), `phase` (`open` or `fight`), `round`, `you` (the receiver's seat, or `null` while it only watches), `seats` (two entries, each `null` or `{ name, classId, ready, wins }`) | The arena as it is now. Sent on connect and after every change |
| `start` | `round`, `you`, `players` [{ `name`, `classId` } × 2] | A fight starts. Input numbers start again at 1. The snapshot of tick 0 follows |
| `snap` | `k` (tick), `ack`, `q`, `cd` (`countdownLeft`), `tl` (ticks of fighting left), `f` (the two complete `Fighter` records of 6.2, by seat), `in` (two entries: the packed frame applied to each fighter on tick `k`, or `null`), `ev` (the events of 6.2 for every tick since the previous snapshot, in order) | Authoritative state |
| `end` | `winner` (0, 1 or `null`), `reason` (`ko`, `ringout`, `draw`, `time`, `forfeit`), `wins` [seat 0, seat 1] | The fight is over |
| `pong` | `c` | Reply to `ping`, same `c` |
| `error` | `code`, `message` | Always followed by a close with code `CLOSE.error`. Codes: `badMessage`, `badVersion`, `rateLimited`, `full`, `noRoom`, `idle` |

A client builds its simulation state from a snapshot as `{ mode: 'duel', tick: k, fighters: f, dummy: null, stats: null, countdownLeft: cd, result: null }`.
Events ride inside snapshots; WebSocket delivery is ordered and reliable, so each event arrives exactly once.

**Queue socket.** Client → server: `queue` { `v`, `cv`, `wait`? } (first message; `wait` is how many seconds this player waits for a live opponent, a finite number of 0 or more: anything else is `badMessage`. Left out, the queue's own limit holds. The page of phase 11 always sends it, 8.4), `ping` { `c` }. Closing the socket leaves the queue. Server → client: `queued` {}, `matched` { `code` } (the client then connects to that arena, joins and is ready), `pong`, `error` (codes `badMessage`, `badVersion`, `rateLimited`, `noMatch`). After `matched` the server closes the socket with code `CLOSE.done`.

### 9.5 Server rules

- **Validation.** A frame that is not text, is larger than `net.maxMessageBytes` bytes, is not a JSON object, has an unknown `t`, lacks a field or has a field of the wrong type gets `error badMessage` and the connection is closed. `classId` must be a key of `CONFIG.classes`. In `in`, `s` must be a whole number of at least 1, with `s` and the number of the last frame in the message both safe integers, and every packed frame five finite numbers; the simulation's own sanitising (6.2) then clamps the values. Frames numbered at or below the last accepted number are ignored. A `join` whose `v` or `cv` differs from the server's gets `error badVersion` (the client shows "Please reload the page").
- **What is ignored, not punished:** `join` from a seated connection; `ready`, `class`, `in` and `leave` from a connection without a seat; `in` and `ready` outside the phase they belong to; `class` during a fight.
- **Rate limit.** A token bucket per connection, refilled at `net.rateLimit` messages per second with capacity `net.rateBurst`. A message that finds the bucket empty gets `error rateLimited` and the connection is closed.
- **Names.** `cleanName(name)`; an empty result becomes `guestName()`. If both seats would show the same name, the server leaves them as they are (the tags are told apart by the local player's marker).
- **Silence.** A seated player who sends nothing for `net.timeout` during a fight forfeits and is disconnected with `error idle`. The silence is measured when the server ticks: a message that arrives before the tick that would end the fight counts. Outside a fight any connection that sends nothing for `net.idleTimeout` is closed with `error idle`. (Browsers slow a hidden page's timers down to one wake-up a minute, so the limit outside a fight is long.)
- **Queue.** Players of one region are paired first, the longest-waiting first; a player waits `net.regionWait` for one before being paired with anybody (9.8). For each pair the lobby reserves a fresh arena of kind `quick`, sends both `matched` with its code and closes both sockets. If one of the two is gone by then, the other goes back to their place in the line. A failed reservation ends with `error noMatch` for both, and so does a wait that has run out: each player's own `wait` (9.4), which is at most `net.queueTimeout` and is `net.queueTimeout` for a page that names none. The wait counts from the moment the player queued, and pings do not prolong it. Only a player who is still waiting can run out of time: while an arena is being reserved for a pair, neither of the two is told `noMatch`. One who goes back to the line afterwards is back with the wait they came with; if that wait ran out during the reservation they are told `noMatch` at once and are not paired again (their page has stopped waiting by then, 8.4). The lobby looks at its line every 250 ms, so `noMatch` follows the end of a wait by at most that, and until that look the player is still in the line: somebody who arrives in the quarter second after the end of a wait is still paired with that player, because a live player comes first.
- **Nothing is stored.** No response sets a cookie; the server writes no file and uses no database; names live only in the memory of the arena they are used in.

### 9.6 The platform-neutral modules

```js
// server/room.js
createRoom({ code, kind, config = CONFIG, send, close, random = Math.random }) → room
        // send(id, object): deliver one message to connection id; close(id, code, reason): close that connection.
        // After calling close(id, …) the room has already forgotten the connection.
room.connect(id, now)          // a socket was accepted. Sends `room` to it
room.message(id, text, now)    // a frame arrived (text is a string; anything else counts as badMessage)
room.disconnect(id, now)       // the socket closed. Unknown ids are ignored
room.tick(now)                 // every 1/60 s while room.fighting (9.3), at least twice a second otherwise
room.fighting                  // boolean
room.closed                    // true once the arena is closed for good
room.size                      // open connections

// server/lobby.js
createLobby({ config = CONFIG, send, close, openRoom }) → lobby
        // openRoom(region, spot): Promise<code | null>; region = where the arena should run: a key of net.regions, or null;
        //   spot = the code of an object to open it in, or null (9.8)
lobby.connect(id, now, region, ticket)            // region: a key of net.regions; anything else counts as no region.
                                                  //   ticket: a text of 1 to 64 characters under which this connection's spot
                                                  //   may arrive later; anything else counts as no ticket
lobby.spot(ticket, code)                          // the connection that came with this ticket, if it is still there and has
                                                  //   no spot, gets this one: an arena code (normalizeCode). Anything else,
                                                  //   an unknown ticket and a ticket that is no text are ignored. A spot that
                                                  //   was taken starts a pairing pass; returns that pass's promise, if any
lobby.message(id, text, now); lobby.tick(now)     // each returns a promise while reservations it started are open, else undefined
lobby.disconnect(id, now)

// server/region.js (9.8)
isRegion(value, config = CONFIG) → boolean        // an own key of config.net.regions
regionOf(cf, config = CONFIG) → key | null        // from cf.latitude and cf.longitude of a request; null when either is missing or no number
regionDistance(a, b, config = CONFIG) → km        // between the two regions' points on the globe
arenaRegion(first, second, config = CONFIG) → key | null    // first = the region of the player who waited longer

// server/arenas.js (9.8). Not platform-neutral: it calls the Worker's object binding (env.ROOM); tests give it a fake one
roomStub(env, code, region) → stub                // the object of that code; region, when given, is the locationHint of this get
freshRoom(env, request, region, drawCode = makeCode, { now, sleep, config = CONFIG, spot } = {}) → Promise
        // request given (a friend arena, GET /api/room/new): the nearest of net.arenaCandidates objects takes the socket;
        //   resolves with that object's Response, or with 503 when no arena could be opened
        // request null (the queue): the spot's object first when a spot is given, then single new objects, each with the
        //   region as its hint; resolves with the reserved code, or null
        // now() is a millisecond clock (default Date.now), sleep(ms) a promise that resolves after ms (default: a timer)
findSpot(env, drawCode = makeCode, { now, sleep, config = CONFIG } = {}) → Promise<code | null>
        // the code of the nearest of net.arenaCandidates new objects, as for a friend arena, with nothing opened;
        //   null when none could be used or with arenaCandidates at 1. Never rejects
        // In both, a candidate whose second request took net.probeNear or less ends the choice at once

// server/ticker.js (9.3)
createTicker({ now, set, clear }) → ticker        // defaults: Date.now, setTimeout, clearTimeout
ticker.run(period, fn)         // period in ms (may be a fraction) or null to stop. The same period keeps the schedule and takes
                               //   the new fn; another period starts counting at now(). fn(now()) may call run itself
ticker.period                  // the running period, or null
```

`now` is a millisecond clock that the caller passes in; the modules never read a clock or a timer themselves, so tests are deterministic.

---

### 9.7 The site: pages, headers and limits

`server/site.js` answers every request (it uses only `Request`, `Response` and `URL`, so it is tested without a platform). `server/worker.js` gives it the hashes from `dist/site.json` and the function that hands a WebSocket to a `Room` or the `Lobby`.

**One address.** On the two real hosts a request over `http`, or to `www.capyduel.com`, is answered `301` to the same path and query on `https://capyduel.com`. `/index.html`, `/about/` and `/about.html` go to `/` and `/about`. A request needs one hop at most. Two exceptions: a WebSocket upgrade under `/api/` is never redirected (a tab that was open on `www` before this rule keeps playing), and a local host (`localhost`, `127.0.0.1`) is left alone.

**Pages and files.** Only these are served; anything else is a `404` page (`noindex`, with a link home). In particular `site.json` is not served.

| Path | Answer | `Cache-Control` |
|---|---|---|
| `/`, `/r/<anything>` | the game page; under `/r/` with `X-Robots-Tag: noindex, follow` | `no-cache, no-transform` |
| `/about` | the guide | `no-cache, no-transform` |
| `/og.jpg`, `/favicon.svg`, `/favicon.ico`, `/favicon-96x96.png`, `/apple-touch-icon.png`, `/icon-192.png`, `/icon-512.png`, `/site.webmanifest` | the file | one day |
| `/robots.txt`, `/sitemap.xml`, `/llms.txt` | the file | one hour |
| `/google31e2bfc716e8017b.html` | the ownership proof for Google Search Console: the one line `google-site-verification: google31e2bfc716e8017b.html`, written in `server/site.js` (there is no such file in `dist/`) | `no-cache` |

Pages answer `GET` and `HEAD`; another method gets `405` with `Allow: GET, HEAD`. `no-cache` on the pages means a browser asks before it reuses its copy (the ETag makes that cheap), so a new version reaches players at once. `no-transform` means that nothing between the Worker and the browser may rewrite the page: it must arrive byte for byte, because its policy (below) allows scripts and styles by their hashes. Without it Cloudflare's edge adds its own analytics script to every page of a zone that has Web Analytics switched on; the policy then refuses that script, with an error in the console on every visit. The 404 page carries both directives too.

**Compression.** `no-transform` also stops the edge from compressing a page, so the Worker sends the two pages compressed itself. The build writes each page three times (`index.html`, `index.html.br`, `index.html.gz`, and the same for `about.html`; Brotli at quality 11, gzip at level 9, the same bytes on every build). The Worker picks one by what the browser itself accepts (`request.cf.clientAcceptEncoding` on Cloudflare, where the `Accept-Encoding` header has been rewritten on the way in; the header anywhere else): Brotli if it is accepted, else gzip, else the plain page. The answer carries `Content-Encoding`, the chosen file's own `ETag`, and `Vary: Accept-Encoding` (the plain form carries `Vary` too); the Worker marks the body as already encoded (`encodeBody: 'manual'`), so the runtime does not compress it a second time. The compressed files are Worker inputs like `site.json`: asked for by name, they are a `404`. Sizes on 15 Dec 2026: the game page is 344,330 bytes plain, 99,295 as Brotli and 112,964 as gzip; the guide 52,882, 33,187 and 35,920. (Between the first deployment of `no-transform` and this rule, a few hours on 15 Dec 2026, the game page travelled plain.) The other files are compressed by the edge as before.

**The guide (`/about`)** is a static page with no script: what the game is, the three modes, the controls on a computer and on a phone, the two classes with a table of their numbers and the damage examples (all read from the config at build time), and nine questions with their answers. The same questions and answers are in the page's JSON-LD (`FAQPage`), next to a `VideoGame` and a `BreadcrumbList`. `robots.txt` allows everything except `/api/` and names the sitemap; no crawler is blocked, answer engines included.

**Headers on every answer:** `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin`, a `Permissions-Policy` that switches off camera, microphone, geolocation, payment, USB, motion sensors and topics, and, over `https` on the real hosts, `Strict-Transport-Security: max-age=31536000; includeSubDomains`. No cookie is ever set.

**Content-Security-Policy** on every page: `default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`, then for the game page and the guide `script-src` and `style-src` with nothing but the hashes of that page's own inline blocks (no `unsafe-inline`, no `unsafe-eval`, no nonce), `img-src 'self' data:`, `font-src data:`, `manifest-src 'self'`, and for the game page `connect-src 'self' wss://capyduel.com` (plus `ws://localhost:*` and `ws://127.0.0.1:*` when the page itself was served from a local host). The game sets styles only through the style object of an element, never through a `style` attribute in markup, so no exception is needed. The page opened from a file has no policy (no header reaches it), which is why the policy is a header and not a `<meta>` tag.

**Limits.** Before a WebSocket is handed on, the Worker counts it against its sender's address (`CF-Connecting-IP`) with Cloudflare's rate limiting binding: 20 new arenas, 30 queue entries and 60 arena joins a minute; one more gets `429`. The three counters are the `ratelimits` block of `wrangler.jsonc`; without the block, or without the header (a local server, tests), nothing is limited. The counters are per Cloudflare location and approximate, by Cloudflare's design: they slow one address that opens arenas in a loop; they are not hard caps and they do not stop a spread-out flood. Measured on the live site on 15 Dec 2026 from one address: 50 new arenas within five seconds were all accepted; under a steady 25 attempts a second, about three in four were refused with `429` within seconds. A refused attempt still counts as a request to the Worker, so the limits protect the arenas, not the daily request allowance of the plan (open question 4). A hard limit in front of the Worker would be a rate limiting rule of the Cloudflare zone, which is a setting of the owner's account and not part of this repository. Inside an arena the limits of 9.5 apply as before.

### 9.8 Quick Match by region

A Durable Object runs where it was first created and stays there. Until 15 Dec 2026 every Quick Match arena was created by the lobby, so it ran next to the lobby (western North America, where the lobby was first used), and the lobby paired the two players who had waited longest wherever they were: two players in Europe fought on a server in California.

- **A player's region.** When a queue socket arrives, the Worker takes the latitude and longitude that Cloudflare gives for the request (`request.cf`) and `regionOf` turns them into the nearest of the ten regions of `net.regions` (Cloudflare's own placement regions, each stood for by one city). The lobby gets that one word, and later the code of a spot (below): nothing else about the player. The Worker builds the lobby's address itself, so a page cannot name a region, a ticket or a spot. A request without coordinates has no region. The lobby keeps both while the player waits and forgets them with the connection; nothing is stored or logged.
- **A player's spot.** The Worker hands a queue socket to the lobby at once, with a ticket: a random UUID made for this one connection. Beside that (`waitUntil`) it looks for a good place for an arena near this player: it draws `net.arenaCandidates` codes and finds the nearest object among them, exactly as for a friend arena ("The nearest of several" below), without opening anything (`findSpot`). The code of that object is the player's spot, and the Worker sends it to the lobby under the ticket (`POST /spot/<ticket>/<code>` to the lobby object, a request only the Worker can make). The lobby notes it on the connection that came with the ticket, if that connection is still there. A spot is only an object that now exists in a known place; it holds no arena, and it costs nothing while it waits. Joining the queue does not wait for the search, which takes about a third of a second (for an hour on 15 Dec 2026 it did wait, and that is what joining cost). A player for whom the search finds nothing has no spot.
- **Waiting for a spot.** Two players who press Quick Match in the same moment would be paired before either spot is there. So a pair of one region in which neither player has a spot is left in the line while the one of the two who connected first came with a ticket and connected less than `net.spotWait` ago. The next pass takes them: the lobby's tick, or the arrival of a spot, which starts a pass at once. The two wait a few tenths of a second longer for their match, once, and fight in the near arena. Pairs of two regions never wait (they use no spot), and neither does a pair in which one player has a spot.
- **Pairing.** After every `queue` message and on every lobby tick (four a second) the lobby goes through the waiting players from the longest-waiting on. A player is paired at once with the longest-waiting other player of the same region (players without a region form a group of their own, which is every player on a local server). A player who has waited `net.regionWait` without one is paired with the nearest other waiting player (by the distance between the two regions' cities; a player without a region counts as farthest; a tie goes to the longer-waiting), whoever that is and however long that one has waited. Otherwise the player keeps waiting, for `net.queueTimeout` at most, as before.
- **Where the arena goes** (`arenaRegion`). Two players of one region: that region, and in it the spot of the player who waited longer (the other player's when that one has none): `openRoom(region, spot)`. The Worker reserves the arena in the spot's object, which it asks for with the region as hint as always (the hint does nothing for an object that exists; it places the arena in the region should Cloudflare no longer know the object). A spot that cannot be reserved (it answers `409` or fails) is given up, and a new object in the region takes its place, as before. So two players near each other get an arena as near as a friend arena would be, and of two players in different cities of one region the arena is next to one of them, where a hint alone leaves the place within the region to chance. Two players of different regions get no spot: their arena goes to the hub (`net.regionHubs`: the regions that host objects today) from which the farther of the two players is nearest, the fair middle: western North America with western Europe gives eastern North America. A tie goes to the side of the player who waited longer. The lobby passes the region to `openRoom`, and the Worker creates the arena with it as the `locationHint` of the object's first `get`. If creating an arena with a hint fails, the Worker tries once more without one.
- **Reservations** do not queue behind each other: every pair of a pass reserves at once. While their arena is being reserved the two players are held: pings are answered, no timeout runs, a second `queue` is `badMessage`. If one of them leaves meanwhile, the other goes back to the old place in the line (the wait already served counts) and the reserved arena is left to close by itself (9.2).
- **Friend arenas** are created by the host's own request and so run near the host. Two friends far apart play near the one who opened the arena.
- **The nearest of several.** Cloudflare does not create every new object in the same data center, even for the same caller. Measured from one desk in California on 15 Dec 2026 (`tools/net-probe.mjs`), the ping of a new arena was anywhere between 20 and 70 ms, and it stayed what it was for as long as the arena lived. So for a friend arena the Worker does not take the first object it is given. It draws `net.arenaCandidates` codes and, for all of them at once: sends the object a first request (`/probe/<code>`), which creates it, and then times a second one. The Worker runs in the data center where the player's connection arrived, so that time is exactly the part of the way that differs between the candidates. The arena is opened in the object whose second request took the shortest time (the earlier-drawn on a tie). A candidate whose second request took `net.probeNear` or less runs in the Worker's own data center, and nothing is nearer: the choice is made the moment one such answer is in, among the candidates done by then, without waiting for the rest (creating an object is what takes the time, a quarter of a second and more, and the slowest of four is slower than the first). Left out are a candidate that answers `409` (the code of a live arena), one that fails, and one that has not answered both requests `net.probeTimeout` after the choice began. If the chosen object turns out to be taken after all (`409` to the opening request), the next one is tried. If none is left, the Worker opens an arena as before: one code and one object at a time, up to 5 tries. With `arenaCandidates` at 1 it does only that. An object that was not chosen holds no arena, no connection and no timer: it has answered two requests and is forgotten.
- **`/probe/<code>`** is a request only the Worker can make to an arena object. It answers `204` when the object holds no arena and `409` when it holds one, and it never creates one.
- **Limits.** A hint is best effort, by Cloudflare's description. Three of the ten regions (South America, Africa, the Middle East) host no objects today: an arena asked for there runs in a neighbouring region (South America's in eastern North America). An arena code that was used before keeps the place of its first arena whatever the hint; codes are drawn at random from 28.6 million, so that is rare (and among several candidates a far one loses). An arena for two players of different regions is still the one object its hint gives. A spot is measured from one of the two players only: for two players in different cities it is next to one of them, not in the place that is best for both, which would need a measurement from each (not built). Whether Cloudflare keeps an idle object's place for as long as a player may wait in the queue is not stated anywhere; the hint that goes with every reservation covers the case that it does not. Not touched either: the route of the connection itself. A new connection from that desk arrives at one or the other of two Cloudflare data centers, by chance (8 and 4 of 12), and four connections to one arena, opened at the same moment, differed by 3 to 59 ms, by 20 in the middle of 23 arenas. An arena is placed for the data center its player's measuring connection arrived at: for the host of a friend arena that is the arena connection itself, for a Quick Match player it is the queue's, and the arena connection that follows may arrive elsewhere. A page could open a few connections and keep the quickest (not built). None of the placement can be observed from one desk: it was checked that every region name is accepted when an arena is reserved, that the live server sees the right region for a caller in California (`/api/health`), and that Quick Match on the live site still pairs two players and plays; not where an arena for players elsewhere lands.

### 9.9 Where the time goes

A player's own capybara answers a key at once: it is predicted in the page (9.3). What a player waits for is the server's word on everything that is not predicted: that a swing began, a hit, the health bars, what the opponent just did. Between a press and that word lie the way up and the way down, which belong to the network (9.8 shortens them), and the waits of the game's own:

| Wait | Until 15 Dec 2026 | Now |
|---|---|---|
| The press waits for the next client tick | 0 to 17 ms | the same: the simulation runs in ticks of 1/60 s |
| The frame waits for a second frame to share its message | 0 or 17 ms | none (`net.inputBatch` 1) |
| The frame waits in the server's queue, the slack that covers a late frame | about 2 ticks | about 1 tick (`net.inputQueueTarget` 1, and the ticker of 9.3 takes away the server's own share of the lateness) |
| The answer waits for the next snapshot | 0 or 17 ms | none (`net.snapshotRate` 60) |
| A press waits behind the spare frame like any other frame | yes | no: a press is applied on the first tick after it arrives (`net.pressAhead`, 9.3) |

Measured both ways:

- **In a model:** the real arena and the real predictor joined by a simulated network (`tests/server/latency.test.js`). The time from a client making an input frame to the server applying it, less the way there: 33.5, 34.8 and 35.8 ms with the old numbers at one-way delays of 10, 20 and 35 ms; 22.4, 20.9 and 21.4 ms now. The prediction limits of N11 hold unchanged. A press, which no longer waits behind the spare frame: 22.8, 20.1 and 21.5 ms without the rule of 9.3, 8.7, 7.9 and 8.4 ms with it (half a tick, the wait for the server's next tick, is what remains).
- **In a browser:** two headless Chrome pages fighting on a local server, so with no network delay (`tools/press-latency.mjs`). From a mouse press on one page to the arrival, on that page, of the snapshot that says its swing began, 60 presses each: 52 ms on average before (median 53, longest 80), 31 ms with the first four rows of the table (median 31, longest 38), 13 ms with the fifth (11, 13 and 13 ms in three runs, longest 21).
- **On the live site,** the same measure from one desk in California, 45 to 60 presses a run: 116 ms in the one run before any of this; 103, 106 and 82 ms in three runs after the first four rows of the table (the page's own ping was 50 and 63 ms in the two runs that recorded it); 60 and 63 ms in two runs with the fifth row and the nearer arenas of 9.8 (ping 39 and 42 ms). The network's share is the larger part of these and is not steady: a new arena and a new route each time. The browser measure above is the clean one.
- **The network's share by itself** (`tools/net-probe.mjs`: no browser, two scripted players; the same desk on 15 Dec 2026, before and after the fifth row and the placement of 9.8). A press waited for the server, beyond the ping, 20 and 18 ms on average for the two players of one fight before (19 presses each), and 11 and 10, 11 and 9, 12 and 7 ms in three fights after. The ping of a new friend arena, by the best of four connections opened to it, was 12 to 47 ms before (16 arenas, 5 of them above 35 ms) and 11 to 34 ms after (24 arenas, none above 35 ms). The ping of a Quick Match arena was 13 to 56 ms before (7 arenas, 4 of them above 40 ms) and 16 to 47 ms after (12 arenas, one of them above 27 ms). What the search for a near object costs: a friend arena opened in 0.24 to 0.36 s before and opens in 0.29 to 0.70 s now (0.34 and 0.39 s in the middle); joining the queue takes what it took (0.09 to 0.18 s before, 0.14 to 0.22 s now), and a pair is matched in 0.06 to 0.13 s where it took 0.14 to 0.30 s, because the object for its arena already exists. Short gaps between snapshots (60 to 120 ms, about one in a 30 s fight) were on one player's connection and not on the other's after the same tick in the two fights where that was recorded: the connection's, not the server's.

**The price** is twice the messages: per player a fight now sends 60 input messages a second up (53 bytes each; before, 31 of 79 bytes) and 60 snapshots a second down (about 1.6 KB each before the connection compresses them; before, 30). Cloudflare counts the incoming ones (9.10). Both rates are config numbers.

**Tried in the model and not kept:** a server queue that waits a few ticks before it drops surplus frames (half the dropped frames on a very good connection, but 6 to 12 ms more delay on a poor one); a queue target of 0 (10 ms less on a very good connection and nothing on an average one, with several times the dropped frames); frames in pairs with a target of 1 (about 5 ms more than single frames, and many times the repeated frames on a good connection, because a pair is late every time the page's own frame timing wobbles).

**Not touched:** half a tick of display smoothing (the page draws between the last two simulation states); a transport that does not stall on a lost packet (the platform offers WebSockets only); the press's wait for the next client tick (a press could be sent the moment the key goes down, ahead of its frame: 8 ms on average, and a second path for every kind of input); the route of the connection (9.8, Limits).

### 9.10 Capacity and cost

Every arena is its own small object, created on demand, so nothing has to be made bigger for more players: 500 fights at once are 500 objects. The one shared part is the lobby, which only sees a player for the moment of pairing. What grows with play is what Cloudflare counts. Prices and limits as published on 15 Dec 2026:

| What | Use | Free plan | Paid plan (5 USD a month) |
|---|---|---|---|
| Durable Object requests | 6.1 a second per fight: each player sends 61 messages a second (60 frames and a ping), and 20 incoming messages count as one request | 100,000 a day: about 4.5 hours of fighting a day, all arenas together | 1 million a month included, then 0.15 USD a million |
| Durable Object duration | 0.128 GB-s for every second an arena (or the lobby) has a connection open | 13,000 GB-s a day: about 28 hours of open arenas a day | 400,000 GB-s a month included, then 12.50 USD a million |
| Worker requests | about 3 a visit, and 1 for each connection to an arena or the queue | 100,000 a day | 10 million a month included, then 0.30 USD a million |
| Bandwidth | about 100 KB a second down per player before compression (the connection compresses each message) and 3 KB a second up | not counted | not counted |

- **Which plan:** the site has been on the Paid plan since 15 Dec 2026 (the owner's decision), so the daily allowances of the Free plan no longer apply to it. The owner's account has a spending limit for Workers and one for Durable Objects: when one is reached, Cloudflare stops that product's use until the next billing period or until the limit is raised. For Durable Objects that stops the arenas and the queue; for Workers it stops the whole site, because every page passes through the Worker. Cloudflare states that such a limit is not an exact cap, because use is metered with a delay.
- **On the Free plan** the first limit is the requests: about 270 one-minute fights a day, which is some 55 players who play ten fights each. When a day's allowance is used up, arenas and the queue stop working until midnight UTC; the pages still load. (With the netcode numbers of before 15 Dec 2026 it was twice that, 9 hours.)
- **On the Paid plan** an hour of one fight costs about 0.009 USD (0.0033 for its requests, 0.0058 for its duration). 1,000 players a day who each play ten one-minute fights are 83 hours of fighting a day: about 40 USD a month, if arenas stay open twice as long as they fight. 1,000 players at the same moment are 500 fights: about 4.50 USD for every hour that lasts.
- **Finding the nearest object** (9.8) costs 2 requests for each of the `net.arenaCandidates` objects: at most 9 requests for a new friend arena (with the one that opens it) and 18 for a Quick Match fight (for each player who joins the queue 8, and one that tells the lobby the spot), which is what one and a half and three seconds of a fight cost. The objects that were only asked add no memory time: Cloudflare does not bill an idle object that holds no connection and no timer.
- **Logs:** every request to the Worker and every call of an object writes one log entry (Workers Logs, `observability` in `wrangler.jsonc`); a message on an open connection writes none (4,300 entries of 3.7 KB on average on 15 Dec 2026, a day of tests with dozens of fights of thousands of messages each). A Quick Match fight is about 27 entries. The Paid plan includes 50 GB of logs a month, then 0.25 USD a GB: 1,000 players a day who play ten fights each are about 16 GB a month. The account's spending limits do not cover logs.
- **Limits per object** (1,000 requests a second, 128 MB) are far away: an arena gets 122 messages a second and holds two fighters.
- **If it ever matters:** arenas that sleep while nobody fights (Cloudflare's WebSocket Hibernation API) would end the duration charge for open, idle arenas; several arenas in one object would divide the duration charge of the fights themselves.

---

## 10. Acceptance tests

A phase is done when every test of that phase passes on the build that is delivered.

- **unit:** `npm test` (Node, `node --test`), the simulation.
- **e2e:** `npm run e2e` (Playwright driving the built file in a real browser with real keyboard and mouse events, reading the DOM through `data-testid` and the game through `window.__capy`).
- **e2e, online** (phase 4): `npm run e2e:online` (two real browser pages duel through the local server of `npm run dev`; `--live` runs it against capyduel.com).
- **e2e, touch** (phase 5): `npm run e2e:touch` (an emulated phone, 874 × 402 CSS px with a touch screen, plays with real multi-touch input sent through the browser's input pipeline; its online tests use the same local server).
- **server** (phase 4): `npm run test:server` (`node --test "tests/server/*.test.js"`: the arena and queue rules with fake connections and a clock the test advances).
- **look:** the look review of 10.5.
- **balance** (phase 6): `node tools/balance.mjs`, with `--crowd`, with `--pool`, and with no flag for a search (simulated fights between scripted players, 2.14 and 10.7).
- **tool** (phase 11): `node tools/botlab.mjs` (simulated fights of the computer opponent, 8.4) and `node tools/scene.mjs <id>` (the checks of one arena, 7.9).

E2e runs keep the page visible. The viewport is 1280 × 720, except in two checks of D18 that need another window: the letterbox check (a window that is not 16:9) and the pixel-grid check (several window sizes), and in the touch tests of 10.6, which name their own sizes. The touch rules that are defined in milliseconds (the tap guard, the made-up mouse window, the deferred mode switch) are tested in wall-clock time. Every timing assertion in an e2e test is made in simulation ticks read from the hook (`state().tick` and the `tick` of events), never in wall-clock time, except the work-time, frame-rate and frame-time limits of the performance test (D13, repeated in A9), which can only be wall-clock; waits are "until the tick reaches n", with a wall-clock timeout only as a failure guard.

### 10.1 Phase 1: Spec

| # | Test |
|---|---|
| S1 | `SPEC.md` covers rules, constants, state machines, file layout, network protocol, and acceptance tests per phase |
| S2 | The class table matches the brief, with the two rows swapped as section 2.3 records and the armor as the owner set it on 16 Dec 2026; the damage values and the armor rule are those of 2.4; the powered values follow the owner's rule of 15 Dec 2026 |
| S3 | An independent review finds no contradiction between sections and no rule an implementer would have to guess |

### 10.2 Phase 2: Demo

**Test ids.** The UI provides these `data-testid` values:

- screens: `screen-title`, `screen-class-select`, `screen-training`. Exactly one of them lacks the `hidden` attribute at any time.
- title: `btn-mode-training` (one `btn-mode-<id>` per listed mode).
- class select: `card-knight`, `card-barbarian` (each with `aria-pressed="true|false"` for the selection), `btn-start`, `btn-back`. Inside each card: `class-name`, `class-weapon`, `class-health`, `class-damage`, `class-armor` (the text is the bare value, for example `Knight Capybara`, `Sword`, `100`, `10`, `25`), and the kit elements `class-style`, `class-swing`, `class-knockback`, `class-roll`, `class-combo` (8.1), and the animation chips `preview-idle`, `preview-walk`, `preview-swing`, `preview-hit`, `preview-defeat`, `preview-roll` (the active chip has `aria-pressed="true"`). These ids are unique only inside their card.
- training: `stat-last-hit`, `stat-dps` (damage per second: one decimal, or `0` before the first hit), `stat-total-damage`, `stat-hit-count`, `hud-player-health`, `hud-dummy-health`, `hud-dummy-armor` (the armor the dummy has left), `hud-player-armor` (the player's armor, in a chip that shows only while there is armor: the `.health` block carries `data-armor` `on` or `none`) (the text of each is the bare integer; labels and maximum values sit in sibling elements; `stat-last-hit` is `–`, U+2013, before the first hit), `hud-player-name`, `hud-dummy-name`, `toggle-armor-0`, `toggle-armor-25` (one per armor option, each with `aria-pressed`: the pressed one is the setting), `btn-change-class`, `btn-menu`, `controls-hint`.
- the game canvas: `game-canvas`.

| # | Kind | Test |
|---|---|---|
| D1 | e2e | `capy-duel-demo.html` is one file. Opened by its `file://` URL with the browser offline, and played through the title, the class select and Training, the only request during the whole run is the document itself (`data:` URLs aside); there is no failed request, no console message of type error and no page error |
| D2 | e2e | Title → Training Arena → class select → arena works with the mouse. Change class, Menu, Back and Esc navigate as in 4.1. The title lists exactly the modes built so far, in the order of 4.1 (Quick Match, Play a Friend, Training Arena), by their test ids, by their labels and by where they stand; the arena picker stands 23 px under the last of them and 33 px above the foot of the stage (7.9) |
| D3 | e2e | The class cards show name, weapon, Health 100, Base damage 12 (Knight) or 15 (Barbarian), Armor 25 (Knight) or 0 (Barbarian), exactly as in 2.3, and the kit of 8.1: the style line, and five tiles whose numbers equal the config's (swing interval, reach, knockback, roll time, the combo factor for the Barbarian and a dash for the Knight); the Barbarian's style line says "swung on the run" and the Knight's does not. Clicking a card selects it; the selection survives Change class |
| D4 | e2e | W, A, S, D and the arrow keys move the fighter: `hypot(vx, vy)` is 210 ± 0.01 in each of the 8 directions. Held toward the water for 3 s, the fighter ends on the hold line, `hypot(x, y)` within 1e-6 of the hold line (184), and never beyond it. Its distance to the dummy is never below `48 − 1e-6` |
| D5 | e2e | After a mouse move the fighter's `aim` is within 0.02 rad of the angle from the fighter to the mouse (except during windup and active). A quick left click starts one swing; so does a tap of Space. With either held for 3 s, consecutive `swing` events are exactly the class's swing length apart (27 ticks for the Knight, 41 for the Barbarian, read from the config). A swing aimed away from the dummy produces no `hit`. No swing hits twice: there is at most one `hit` between two consecutive `swing` events, and `hitCount` never exceeds `swing.count` |
| D6 | e2e | Damage and armor: a Knight's hit is 12 and a Barbarian's 15, with the third in a row 45, on the dummy with armor 0 and with armor 25, read from `stat-last-hit` and from the `hit` events. With armor 25 the dummy's armor reads 25, 13, 1, 0 under a Knight and 25, 10, 0 under a Barbarian (`hud-dummy-armor`, the state and `targetArmor`), its health starts to fall on the hit that uses the armor up (to 89 under a Knight, to 95 under a Barbarian), and `absorbed` is the part the armor took |
| D7 | e2e + look | Within 2 frames of each `hit` event `fx().numbers` holds an entry with the hit's damage near the dummy; the dummy's `flashLeft` is 7 after the hit tick and `lastHitTick` is the hit tick. The screenshot taken just after a hit shows the number, the flash and the wobble |
| D8 | e2e | Side panel: Last hit, Total damage and Hit count match the events after a scripted sequence of hits across both armor settings and across a dummy reset |
| D9 | e2e | The dummy starts at 100, breaks at 0, takes no hit while broken, and is back at 100 exactly 72 ticks after it broke. Its position never changes |
| D10 | e2e + look | `hud-dummy-health` tracks the dummy's health and `hud-player-health` stays 100. The screenshots show health bars above the fighter and the dummy and at the top of the screen |
| D11 | look | Both classes read as capybaras (7.2) and carry every element of 7.3. The dummy is a wooden stick figure (7.4). The arena shows the island with a shore that reads at a glance, the water ring and the bank, and no fence (7.6). No animal other than a capybara appears on any screen |
| D12 | look | Idle, walk, swing, hit reaction, defeat, roll and the fall into the water are animated for both classes, and the Barbarian's mace shows its charge (class select previews, pose sheets and frames of the running game) |
| D13 | e2e | Performance in Chrome at 1280 × 720, device pixel ratio 2, over 600 frames of scripted play (moving and holding attack on the dummy): `workMsAvg ≤ 5` and `workMsP95 ≤ 10`, at least 55 frames per second and `frameMsP95 ≤ 25` (the work time is only the script side of a frame; the frame rate is what a player sees) |
| D14a | unit | Unit tests exist and pass for each rule: the damage values and the armor pool (dummy and fighter pairs; the armor has its own list, 10.10); the arc and reach limits; the first hit `W` ticks after the swing start and swing starts `L` ticks apart when held, for each class; the press buffer limit (8 ticks early works, 9 does not); aim lock; knockback total and curve; simultaneous hits and a draw; dummy break and reset 72 ticks apart; the shore hold and body limits; input sanitising; determinism; plain JSON state. The rules of phase 6 have their own list (10.7) |
| D14b | unit | For every tunable number used in phase 2, a test runs the simulation with a modified copy of the config and sees the behaviour follow it |
| D14c | e2e | A second bundle built with `tests/fixtures/alt-config.js` (different class stats, kit numbers, dummy health and armor options) shows the altered values on the class cards, in the damage, the swing spacing and the roll, and in the dummy's health: nothing in the client is a hard-coded copy |
| D15 | static | In the built file no `src`, `href`, `url()` or `@import` points at anything but a `data:` URI, and its two inline scripts (the first one, with the old-browser check and the icon links of 6.5, and the game) contain no `fetch(`, `XMLHttpRequest`, `EventSource`, `sendBeacon` or `import(`, and exactly one `new WebSocket(` (the online modes' connection, 9.1). The only other addresses are the canonical link, the two icon links and the manifest link of 6.5 (none is requested by a page on a disk), the link-preview addresses in `<meta>` tags, the JSON-LD block (data, not a script) and the SVG namespace string |
| D16 | e2e | On entering Training the fighter is at `training.playerSpawn` and `stat-last-hit` shows the dash. `controls-hint` is visible. T flips the dummy armor, as does each toggle, and neither changes the dummy's health, the statistics or `swing.count`. Clicking any UI control does not start a swing. No `hit` ever targets the player. Space and the arrow keys do not scroll the page |
| D17 | e2e | The navigation, one hit of each damage value, and D1 also pass in WebKit and Firefox |
| D18 | e2e | Input edge cases, in Chrome, WebKit and Firefox: a double click on a mode button keeps the preselected class, a double click on Start does not swing, and clicks that follow in place swing once half a second has passed; with the cursor resting after Start the fighter keeps its spawn aim until the mouse moves; a right click opens no browser menu, rolls once, and the next left click still swings; a key that was down when Cmd was pressed, or pressed under Cmd, does not stay held; T works by letter and by key position, and not with Cmd, Ctrl or Alt; Select All selects nothing, and a held press that is then dragged still releases; after the window loses focus the aim still follows the resting cursor; a click in a letterbox band swings and a click on a HUD control does not; the stage box and the backing store sit on the pixel grid at several window sizes |

### 10.3 Phase 3: PvAI

Removed with the PvAI Arena. Two of its unit tests are about duels in general; they stay, revised for phase 6:

| # | Kind | Test |
|---|---|---|
| A6 | unit | Simultaneous defeat gives a draw. A defeated fighter cannot hit. No position changes, no swing and no roll starts before `fight`, which comes 180 ticks after `createDuel`. Two fighters walking into each other never come closer than 52 wu |
| A7 | unit | A hit on a fighter in the middle of the island moves it by the attacker's knockback (2.7; Knight 30 wu in 9 ticks, Barbarian 55 wu in 12, within 0.01) along attacker → target, sets `flashLeft` 7 and `hitReactLeft` 15, and leaves its swing phase unchanged |

### 10.4 Phase 4: online PvP

Server tests (`npm run test:server`) drive `server/room.js` and `server/lobby.js` with fake connections and a clock that the test advances.

| # | Kind | Test |
|---|---|---|
| N1 | server | Arena: the opening connection gets `room` with two empty seats; `join` seats it in seat 0; a second connection sees that player in `room` before joining and gets seat 1; a third `join` gets `error full`; when the last connection closes, `room.closed` is true |
| N2 | server | Start rule: no fight starts until both seats are taken and both are ready; then `start`, the snapshot of tick 0, 180 ticks of countdown and `fight`. The flags are cleared by `start`. `class` changes the class of the next fight only, and is ignored during a fight |
| N3 | server | Authority: a client sending `mx = my = 1000`, extra fields, 240 frames per second and the roll bit on every frame for 2 s never moves more per tick than the rules allow (walking, or the largest step of its roll; knockback aside), its `swing` events are at least its class's swing length apart and its `roll` events at least `rollTicks + ticks(roll cooldown)` apart |
| N4 | server | Full fights between two scripted clients, one per pairing, end with the right winner and show only the damage of 2.4 (a Knight's hit 10, a Barbarian's 15 and powered 45, on either class), a Knight's armor going down before its health, with at least one powered hit in every fight that has a Barbarian attacker. Per pairing one fight ends by `ko` (the attacker's blows push the victim across the island, not into the water), and at least one fight ends by `ringout`. The final `hit` or `splash`, and `defeat`, arrive before `end`. `wins` counts up, and a rematch starts only when both are ready again |
| N5 | server | Forfeit: a close, a `leave`, and `net.timeout` of silence, each during the countdown and during the fight, give the other player `end` with `forfeit`; the seat is free again and the arena stays open for the one who stayed. Outside a fight a silent connection is closed only after `net.idleTimeout` |
| N6 | server | Time limit: two idle players get `end` with `draw` exactly `ticks(duel.timeLimit)` ticks after `fight`, a Knight against a Barbarian included; otherwise the fighter with the larger share of its health and armor left wins with reason `time` (a Knight that lost only armor loses to an untouched Barbarian) |
| N7 | server | Malformed, oversized and unknown messages and a flood beyond `net.rateBurst` close only the offending connection, with the right `error`. A wrong `v` or `cv` gets `badVersion` (the page of protocol 1 among them), and a packed frame of four numbers gets `badMessage`. Names are cleaned, and an empty one becomes `Capy-` and four digits |
| N8 | server | Queue: two queued clients get `matched` with the same code, in order of arrival; a third waits; a client that closes while waiting is never matched; a wait of `net.queueTimeout` ends with `error noMatch` |
| N9 | server | Input queue: frames that arrive in bursts are each applied at most once and in order; a tap of attack inside a discarded frame still starts a swing, and a tap of roll a roll; with no frames for more than `net.repeatMax` ticks the fighter stands still |
| N10 | unit | Protocol helpers: `makeCode`, `normalizeCode`, `cleanName`, `parseInvite`, frame packing |
| N11 | unit | Prediction without a browser: two predictors against `server/room.js` through a simulated network with 0, 60 and 150 ms of delay each way and 20 ms of jitter, scripted play (both walk to the centre, trade blows and roll) through a whole fight. After `fight`, the prediction error is at most 30 wu in at least 95% of the snapshots that count (9.3); the predicted state never shows a health, a defeat, a fall into the water or a result the server did not send |
| N12 | e2e | Local server (`npx wrangler dev`), two browser pages, real mouse and keyboard. Page A enters a name, opens an arena and reads the invite link. Page B opens the link, sees A's name in the banner, picks the other class, enters a name and enters the arena. Both pages show both name tags. The countdown runs and `Fight!` shows. Scripted play ends in a knockout (the script keeps the attacker between its opponent and the nearest shore, so that its blows push the opponent across the island). Both pages show the result with the same winner (Victory on one, Defeat on the other), and every floating number is a damage value of 2.4. Rematch on both starts a new countdown; a class picked on the result panel is the class of the next fight. Closing page B during a fight gives page A a win by forfeit and the invite panel again |
| N13 | e2e | Damage online: fights of Knight against Barbarian, Knight against Knight and Barbarian against Barbarian show 12 for a Knight's hit and 15 for a Barbarian's in the server's `hit` events and as floating numbers, and a Barbarian's third hit in a row shows 45 on either class |
| N14 | e2e | Quick Match: two pages press Find match and meet in the same arena and fight, each naming the other as its opponent, and neither is given the computer; a lone page can cancel the queue, whose screen reads "If nobody joins in 5 seconds, the computer steps in." |
| N15 | e2e | The page opened from a file and pointed at the local server with `?server=` can open an arena and can join one |
| N16 | e2e | With 100 ms of test delay each way on both pages (`lag`), the fight of N12 completes and the prediction error is at most 30 wu in at least 95% of the snapshots that count (9.3) after `fight` on each page |
| N17 | e2e | Typing a name with W, A, S, D, T and Space in it types those characters and does not move, swing or toggle anything. A hidden host page is not thrown into a countdown: the fight starts only when it is visible again; while it is hidden its title reads `Your friend is here! · Capy Duel`, and afterwards the title of 6.5 again |
| N18 | live | After deployment: `https://capyduel.com/` serves the page with the headers of 9.7; `www` and plain `http` end on `https://capyduel.com`; `/r/CODE` is `noindex`; the guide, `robots.txt`, `sitemap.xml`, `llms.txt` and the icons are served and `site.json` is not; `/api/health` answers; N12's flow passes against the live server with two fresh browser contexts; an invite link opens the class select with the banner |
| N18-quick | live | N14's flow passes against the live server |
| N18-file | live | The page opened from a file with no setting reaches `wss://capyduel.com`, opens an arena, shows the `https://capyduel.com/r/CODE` link, and a second file page joins and fights |
| N19 | e2e | Every phase 2 test still passes on the new build (D15 as revised) |
| N21 | server | A ring-out through the server: both clients get the snapshot with the loser `alive: false` and `inWater: true`, the `splash` and `defeat` events, then `end` with `reason: 'ringout'` and the right `wins` |
| N20 | e2e | Arena errors in plain words: the link of a closed arena and the link of a full arena lead to the class select with a banner that says so; Leave during a fight asks once ("Leave and forfeit?") and the second press forfeits |

### 10.5 Look review

**Inputs.** Pose sheets from `node tools/sheet.mjs all`: for each class the idle and walk frames, ten swing frames with the true hit arc drawn as a guide, the hit, flash and defeat frames, twelve aim directions, the roll in eight steps and in other directions, the plunge and the float, the charge, and two size sheets (scales 3.2, 1 and 0.5; the new poses at game size); the dummy in all states with and without its armor props; the arena empty, with the training set-up, with fighters on the hold line, at the shore line and floating in the water. Screenshots from the e2e run at 1280 × 720: the title, the class select (each animation chip), Training at rest, just after a hit, and with the dummy broken. Contract numbers, close-ups, a game-size sheet, the end of the windup at every aim and every tick of the defeat from `node tools/art-check.mjs`. Frame strips of the built game from `node tools/frames.mjs` (the browser clock is stepped one display frame at a time): idle, walk, a swing in four directions, the break and reset of the dummy, and the hit and defeat previews of the class cards, for both classes.

**Reviewers.** At least one reviewer that did not write the art.

**Pass rule.** A yes or no checklist: one line per element of 7.2 (five), 7.3 (five Knight and seven Barbarian elements), 7.4 (wood, stick figure, face, armor props), 7.6 (grass, a shore that reads as the edge, water, bank, no fence), one line per animation per class (the roll, the fall into the water and, for the Barbarian, the charge included) ("the frames differ visibly and show the motion of 7.5"), and "no animal other than a capybara". Every line must be yes. The filled checklist goes in the phase report.

---

### 10.6 Touch controls

Unit tests run the pure parts of `touch.js` under `node --test`. The e2e tests run in Chrome with phone emulation (a touch screen, `(hover: none) and (pointer: coarse)`, 874 × 402 CSS px unless stated) and send real multi-touch input through the browser's own input pipeline; one smoke test repeats the basics in WebKit with an iPhone profile.

| # | Kind | Test |
|---|---|---|
| U-T1 | unit | `stickVector`: zeros inside the dead zone; outside it a vector of length 1 (within 1e-12) in the finger's direction for 360 directions; the four axes are exact |
| U-T2 | unit | `dragRing`: the origin follows by exactly the excess over `travel`, never moves inside it and the argument is not changed (out to (200,100) from (100,100) → (156,100); back to (140,100) → no change; on to (100,100) → (144,100)). `clampRing`: a ring centred on any point is drawn at least 78 px from every edge, and in the middle of an axis shorter than 156 px |
| U-T3 | unit | `wantsRotate`: true only in touch mode, upright and narrower than 600 px |
| U-T4 | unit | Tracker halves: a touch left of the centre line becomes the stick, any other the swing; a touch that starts on the roll button becomes a roll touch whichever half it is on; a second left touch is not taken while the first is down and is taken after it ended |
| U-T5 | unit | Tracker stick: movement is zero in the dead zone, a unit vector outside it, zero again after `end`; a far drag moves the origin; unknown ids are ignored. A thumb that lands at an edge or in a corner of the window gives no movement until it moves, its ring is drawn inside the window and its knob in the middle of the ring; after it moves, the knob is drawn at the ring's drawn centre plus the offset. A window that shrinks under a held stick keeps the movement and draws ring and knob inside the new window |
| U-T6 | unit | Tracker swing: `attack` is true while a swing touch is down; a tap that starts and ends between two `frame()` calls gives exactly one frame with `attack = true`; two fingers hold it until the last one lifts |
| U-T7 | unit | Tracker aim: toward the target; `fallbackAim` without a target or with the target on the origin |
| U-T8 | unit | `release()` and `reset()` forget every touch, and later moves and ends of those ids do nothing; a swing touch inside the tap guard after `reset()` is not taken, one after it is; a stick touch is taken at once |
| U-T9 | unit | Tracker roll: `roll` is true while a roll touch is down; a tap that starts and ends between two `frame()` calls gives exactly one frame with `roll = true`; a roll touch inside the tap guard after `reset()` is not taken. From a roll touch's start until `rollAim` seconds later, a frame with the stick outside the dead zone carries the stick's direction as its aim, and a frame with the stick at rest the direction to the target; after that time the aim is the direction to the target again. A roll touch does not set `attack`, and a swing touch does not set `roll` |
| M1 | e2e | An upright phone (402 × 874) shows the rotate prompt, with both lines, on the title and in an arena, and a tap on the place of a button below it does nothing; turned sideways the prompt is gone and the page is in touch mode. Turning the phone upright with both thumbs down stops the fighter and the swing, and turning it back does not start them again until the thumbs are lifted and put down |
| M2 | e2e | The whole path by taps: title → Training Arena → class → Start. In the arena the touch layer is visible, the stick, the swing button and the roll button are inside the window (the stick and the swing button in their corners, the roll button beside the swing button), and the two controls hints are not displayed. At 874 × 402, 844 × 390, 667 × 375, 667 × 325 and 640 × 304, and with safe-area insets at 874 × 350 (62 px each side, 21 px bottom), 640 × 328 (44 px, 21 px) and 640 × 304 (bottom 24 px), no control overlaps a panel or another control, the stick and the swing button are outside the arena circle, the roll button is off the island (and outside the arena circle where the window is at least 720 px wide), and each sits at least 8 px inside the safe edges |
| M3 | e2e | The stick: dragging in 16 directions moves the fighter in that direction at `fighter.moveSpeed` (within 2%), the knob follows, and lifting the thumb or a cancelled touch stops the fighter within one tick. A thumb that lands at the edge of the window does not walk until it moves |
| M4 | e2e | The swing: one tap gives exactly one swing whose angle is the direction to the dummy; holding gives swings exactly one cooldown apart; next to the dummy every swing hits with the damage of 2.4, and the side panel counts it |
| M5 | e2e | Two thumbs: with the stick held, a tap on the right swings while the fighter keeps walking: tick by tick at `moveSpeed` times the class's `swing.moveFactor` during the windup and the hit window and at `moveSpeed` before and after. With the stick still held, a tap of the other thumb on an armor toggle sets the armor, and one on Menu leaves the arena, each exactly once |
| M6 | e2e | Taps on the HUD work and play nothing: the armor toggles, Change class and Menu do their job; none of them swings or moves the fighter; a double tap on Start does not swing. No console error in the whole run (a touch that the browser reports as not cancelable must not be prevented) |
| M7 | e2e | Online, against the local server: a phone page opens an arena by taps, a second phone page joins through the link, and the host walks to the guest with the stick and wins by tapping; every hit is the damage of 2.4 for its attacker and target; both pages show the same hits and the same result; the result panel and Rematch work by taps. A host whose phone is upright when the guest arrives gets no countdown until it is turned sideways |
| M8 | e2e | A phone against a computer page (keyboard and mouse) in the same arena: both fight, both see the same result |
| M9 | e2e | Mode switches on a computer with a touch screen: a touch on the arena gives touch mode and its layer, a game key gives keys mode back and hides it; the made-up mouse events after a tap on a button do not leave touch mode. The first touch of a page in keys mode, on an armor toggle, sets the armor (the toggle does not move away under the finger). A repeat of a held key does not leave touch mode; a fresh key press does. A real mouse press on the arena is ignored less than 1 s after a touch and switches to keys mode after that |
| M10 | e2e | WebKit with an iPhone profile: the path of M2, the stick and a tap on the right work, and the run has no page error |
| M12 | e2e | A browser without `roundRect` (removed before the page loads) shows the old-browser line and no page error; an ordinary browser never shows it |
| M13 | e2e | Online, against the local server, the two orders in which a browser may report a host's return from another app (visibility and, where the order matters, the window size are simulated in the page). "Visible" before the new size: the window is already upright when the page becomes visible and no `resize` has said so: no countdown starts, the guest reads the waiting line, and the countdown starts once the window is sideways again, found by the size check alone. The sideways size between "visible" and the first frame, after the window had turned upright while the page was hidden: the countdown starts (nobody is left waiting) |
| M14 | e2e | The roll button: with the stick at rest a tap rolls once, toward the dummy; with the stick held in a direction a tap rolls that way (within 0.05 rad) and the fighter faces its target again when the roll is over; a held roll button rolls once; a tap during the cooldown does nothing after the buffer has passed, and `data-ready` follows the cooldown. A tap on the roll button never swings, and a tap elsewhere on the right half never rolls |
| M11 | e2e | Every test of 10.2 and 10.4 still passes on the new build: on a computer the page is in keys mode, the touch layer is hidden and nothing looks different |

What these tests cannot show, and what a person with a real phone must check: the stage size inside Safari's and Chrome's own bars, the on-screen keyboard over the name field, the notch side, the feel of the stick, whether the roll button is where a thumb expects it, and the frame rate on the phone.

### 10.7 Phase 6: kits

Unit and server tests read every kit number from `CONFIG` (the numbers are tuned, 2.14); only the config test pins the table itself.

| # | Kind | Test |
|---|---|---|
| K1 | unit | Swing timing per class: `windupTicks`, `activeTicks` and `swingTicks` equal `swingTiming`; with attack held, swing starts are exactly `L` ticks apart and the first hit lands `W` ticks after the swing start; the worked example of 2.10 for both classes |
| K2 | unit | Combo (2.13): the Barbarian's hits are 15, 15, 45 on the dummy with armor 0, on the dummy with armor 25 and on a Knight; `hit.power` and `hit.streak` follow; a miss resets the streak; being hit, rolling and waiting do not; the Knight's streak stays 0; a modified combo in the config is followed |
| K3 | unit | Knockback by kit (2.7): distance, ticks and curve for each attacker and for a powered hit; the target's own input moves nothing while it lasts; the target can still swing; a new hit replaces it |
| K4 | unit | The shore hold (2.5): walking ends exactly on the hold line in 16 directions; a fighter between the hold line and the shore line can walk in and not out; body pushes and rolls are held |
| K5 | unit | Falling in (2.12): the tick, the events and their order, `ringout`, health unchanged, the plunge and where it ends; no fall inside the island; the draws; no fall after a result |
| K6 | unit | Roll (2.11): one press, one roll; angle, distance, curve and ticks per class; aim lock; the press buffer; every start condition; the cooldown; no swing during a roll and the held attack after it; a roll before a swing when both are pressed |
| K7 | unit | A roll and bodies: it passes through the other fighter; the two are separated when it ends; the dummy stays solid; a hit on a rolling fighter deals full damage and ends the roll |
| K8 | unit | Input and state: `roll` in `neutralInput` and in the sanitising; the state stays plain JSON with every new field; determinism |
| K9 | unit | Random play with attack and roll in all four pairings: no living fighter beyond the shore line at the end of a tick, no walking beyond the hold, only the events and the damage values the rules allow, a streak always inside its range, a result that never changes |
| K10 | unit | Protocol 2: five numbers per frame, the roll bit restored as a boolean |
| K11 | unit | Prediction: the client's own roll is predicted exactly with no network delay; `predictStep` never defeats a fighter or puts one in the water; a fighter the server put in the water finishes its plunge |
| K12 | unit | Every kit number, `roll.inputBuffer`, `water.plungeTime` and the two arena numbers are followed when changed in a copy of the config |
| K13 | unit | Reach and arc by kit (`28-kit-reach`): each class hits by its own reach and arc when the two differ; a kit without them is refused |
| K14 | unit | Swing movement by kit (`29-kit-move`): each class walks at its own factor through windup and hit window and at full speed in recover; a target that walks straight away from a swing begun at the edge of reach is hit by a class with factor 1 and missed by one with factor 0.5; a second roll starts exactly `rollTicks + ticks(roll.cooldown)` ticks after the first; a factor outside 0 to 1 is refused; the predictor reproduces a Barbarian that swings while walking with no correction |
| K20 | e2e | Training, keyboard and mouse, both classes: one press of Shift rolls once toward the mouse, `roll.distance` in `rollTicks` ticks; the right mouse button does the same; holding either does not roll again; a roll toward the water ends on the hold line; a roll into the dummy stops at it; the roll meter empties and refills; Shift never scrolls or selects anything |
| K21 | e2e | Training, Barbarian: next to the dummy the floating numbers and `stat-last-hit` read 15, 15, 45 at armor 0 and at armor 25; the third number is shown as a powered hit (`fx().numbers[].power`, the stage shake); a swing in the air between two hits resets the count; the dummy with armor 0 breaks with the fifth hit and the one with armor 25 with the sixth. Knight: ten hits of 10, none powered (thirteen against armor 25) |
| K22 | e2e | Online, two pages: a fighter standing at the shore is knocked into the water. Both pages show the splash, the loser floating in the middle of the water ring with its health above 0, and the result with `result-reason` `ringout` (Victory on one page, Defeat on the other) |
| K23 | e2e | Online, two pages: a hit pushes a standing opponent by the attacker's knockback distance (Knight, Barbarian and the powered hit), and the opponent's held move key does nothing until the push is over |
| K24 | e2e | Online, two pages: a roll aimed at the opponent passes through and ends on the other side; the opponent is not moved by it; a hit on the rolling fighter still lands |
| K25 | look | Frames of the running game: both classes rolling in four directions, the plunge and the float at four places round the island, the charged mace, a powered hit, the splash. Each reads at game size (10.5) |
| B1 | balance | The tool is fair: in mirror fights between two copies of the same scripted player each seat wins 50% (within 3 points); in a crowd run on a config whose two classes are identical, the pairs with the same script on both sides give exactly 50% (unit) |
| B2 | balance | Pool (`--pool`): with both classes played by their best mix of the scripts in `champions.json`, the Knight's share against the Barbarian is between 40% and 60% at the novice and average skill levels. A narrower band would be narrower than the measure is exact (2.14). The expert level is reported, with no pass mark |
| B3 | balance | Crowd (`--crowd`, seeds 1, 2 and 3): the Knight's share, averaged over the three crowds, is between 40% and 60% at each skill level |
| B4 | balance | Search (no flag): the table of a search under the final numbers is reported, with no pass mark of its own (it moves by about ten points between runs); if it finds a level more than ten points from even, its best scripts are added to `champions.json` and B2 is run again |
| B5 | unit | The measures themselves (`40-balance-tool`): the solver of the pool on games with known values; the crowd's scripts are fixed by the seed and the same for both classes; small crowd and pool runs repeat exactly; the options that do not go together are refused |

### 10.8 Phase 7: the site

| # | Kind | Test |
|---|---|---|
| W1 | server | `server/site.js` without a platform (`tests/server/site.test.js`): the redirects of 9.7 on both hosts and both schemes in one hop, with the query kept, and none on a local host; the other spellings of a page; the exact policy, cache rule and index rule of the game page, an invite page and the guide, `HEAD` and revalidation by ETag included; the cache rules of the files; the ownership proof at its exact address and nowhere else; a real `noindex` 404 for anything else; `405` for other methods; WebSocket upgrades are not redirected, and a page from a file or a local host may still connect; the three limits per address come before a socket is handed on, and no binding or no address means no limit |
| W2 | unit | The built site (`tests/unit/30-site.test.js`): title, description, canonical link and preview tags of both pages; the JSON-LD parses and its questions and answers are the visible ones; the guide's table, the damage examples and `llms.txt` equal the config's numbers, for the default and for the alternate config; `robots.txt`, the sitemap with the build date; the icons are the embedded drawing at the right sizes; the hashes in `site.json` cover every inline script and style byte of both pages; the file build is the same bytes and links to no third party |
| W3 | e2e | The game under its policy: the online and touch playtests (10.4, 10.6) run against the local server with the headers of 9.7 on, in Chrome, Firefox and WebKit, and a console error fails them (a refused script, style or connection is one). One exception: Playwright's WebKit adds a style element of its own for each screenshot, which the policy refuses; exactly one such message per WebKit screenshot is discounted |
| W4 | live | The site checks of N18 |

### 10.9 Phase 8: latency

| # | Kind | Test |
|---|---|---|
| L1 | server | The ticker (`tests/server/ticker.test.js`), with a clock in whole milliseconds: 600 calls at 1/60 s land within 1 ms after their grid points and never before; a late timer does not move later calls; a stall gives one call, then the grid; the period can change or stop from inside a call. Driving the real arena for 10 s of fight, every call runs exactly one simulation step, where calls every 16 ms or every 17 ms run none or two now and then |
| L2 | server | The wait of 9.9 in the model (`tests/server/latency.test.js`): at one-way delays of 10, 20 and 35 ms the mean time from making a frame to its use by the server, less the way there, is at most 1.5 ticks; with the old numbers given as a config override it is at least 1.9 ticks; the new is lower by at least half a tick at every delay |
| L3 | server, unit | One input message a tick with one frame (and the old pairs under `inputBatch: 2`); a hit is in the snapshot of its own tick; the queue feedback fires after `round(dryTime × snapshotRate)` snapshots and follows the config; N11's prediction limits hold as they were |
| L4 | server | Regions (`tests/server/region.test.js`): `regionOf` for a dozen cities, as strings and numbers, and `null` for every bad input; distances; `arenaRegion` for every case of 9.8; nothing depends on a number outside the config |
| L5 | server | The queue (`tests/server/lobby.test.js`): the rules of 9.8, case by case, with a clock the test moves |
| L6 | server, unit | Compression (`tests/server/site.test.js`, `tests/unit/31-build-compress.test.js`): the form sent for each `Accept-Encoding`, with `cf.clientAcceptEncoding` first; headers, `ETag` and `304` on every form; the fallback without the files; the files themselves are `404`; the build writes them, they decode to the pages, and a second build gives the same bytes |
| L7 | e2e | All of 10.2, 10.4 and 10.6 pass on the new build; `tools/press-latency.mjs` reports the browser measure of 9.9 (a report, with no pass mark) |
| L9 | server | Presses go first (`tests/server/network.test.js`, `tests/server/latency.test.js`): the cases of 9.3 one by one for attack and for roll (a queued press starts on the first tick while movement keeps its order; the press frame's aim on every earlier frame; a release is not passed over, after a repeated frame either; after a tick without a frame nothing counts as set; both presses on one tick; together with discarded frames), and the old order under `pressAhead: false`. In the model, at one-way delays of 10, 20 and 35 ms, a press waits at most 0.8 ticks with the rule and at least 1.1 without, at least half a tick less at every delay, and every tap shows as exactly one press. N11 holds unchanged |
| L10 | server | The nearest of several (`tests/server/arenas.test.js`), with a fake object binding and a clock the test moves: the object with the quickest second request is opened and the earlier-drawn wins a tie; the first request's time does not count; a candidate that answers `409` or anything but `204`, throws or is late is left out; the choice does not wait for the deadline when all are done; the next best is tried when the chosen one is taken; a candidate that answers within `net.probeNear` ends the choice at once, among those done by then, and one just above it does not; with nothing left, and with one candidate, the old path runs unchanged. `findSpot` gives the nearest code and opens nothing, or `null`, and never rejects. The queue path tries the spot first, with the region as hint, and goes on to new objects when the spot fails |
| L11 | server | Spots in the queue (`tests/server/lobby.test.js`): a spot arrives under the connection's ticket before the player queues, while waiting or while held, and is ignored for an unknown ticket, a player who has left, a text that is no code and a second time; the longer-waiting player's spot for two players of one region, the other's when that one has none yet, none for two regions; a player returned to the line keeps theirs; two players of one region who arrive together wait for a spot or for `net.spotWait`, whichever comes first, and nobody else waits (no ticket, an older connection, a spot already there, two regions, `spotWait` 0) |
| L12 | live | `tools/net-probe.mjs` against the live site, before and after (a report, with no pass mark): the ping of new friend arenas and of Quick Match arenas, each over four connections, and in a scripted fight how long a press waits for its answer beyond the ping |
| L8 | live | After deployment: a browser gets the game page as Brotli (`Content-Encoding: br`, under 150,000 bytes; until phase 11 the limit was 110,000, decision 82), a client that names no encoding gets it plain, one that names gzip gets gzip, and each decodes to the built page; `/api/health` reports the current `cv` (6 since phase 12, 5 since phase 9) and the caller's region; the live playtests N18, N18-quick and N18-file pass, Quick Match included |

### 10.10 Phase 9: armor

| # | Kind | Test |
|---|---|---|
| AR1 | unit | The armor rule of 2.4, point by point (`tests/unit/32-armor.test.js`): `computeDamage` and `splitDamage` over a grid of values; every pairing hit by hit until the knockout (`damage`, `absorbed`, `targetArmor`, `targetHealth`, the records); a powered hit that goes from armor into health; the attacker's own armor untouched; over random play armor never rises, is never negative and never above `maxArmor`; the dummy's two options, the toggle as a refill, the reset, the statistics and the break tick of each class against each option; a ring-out with armor left; a changed config is followed; `predictStep` never changes armor |
| AR2 | unit, server | The time limit (9.3): the three examples of the rule, the same result with the seats swapped, equal shares of different totals as an exact draw, and through `server/room.js` at the limit |
| AR3 | e2e | Training: D6, and what is shown: the armor bar above the dummy and the strip and number in the top bars follow the state; they are gone at 0; the toggle and T give the armor back whole and change neither health nor statistics; the reset brings it back; a Barbarian's bar never shows armor |
| AR4 | e2e | Online, two pages: a Knight's armor reads 25, 10, 0 under a Barbarian's first two hits on both pages (`hud-you-armor` on one, `hud-foe-armor` on the other), its health starts to fall with the second, the armor stays gone for the rest of the fight and is 25 again in the rematch; only the damage values of 2.4 are shown |
| AR5 | look | Screenshots at game size: a Knight with full, part and no armor, in Training and online from both pages, a Knight against a Knight, the dummy with and without its props, the hit that breaks the armor. The armor bar reads at a glance as a second bar on the health bar, and no number, tag or bar overlaps another |
| AR6 | balance | The crowd (seeds 1, 2 and 3) and the pool under the new rule, against the marks of B2 and B3; the result is in 2.14 |
| AR7 | e2e | No screen of the game shows a "How to play" link or any link to `/about`, in the mouse layout and in the touch layout (the three playtests check it on every screen they reach) |
| AR8 | unit | What the review of the change found (`tests/unit/33-armor-review-fixes.test.js`): a player who picks another class on the result screen is not shown with the armor of the finished fight, and is again when the first class is picked back (8.3); a config given to the online controller is the one its waiting bars and idle fighters use; a hidden page starts no effects and the first visible snapshot starts its own (9.3); the dummy wears its props at every armor value above 0 under the default and the alternate config (7.4) |
| AR9 | e2e | Online, two pages: a Knight and a Barbarian that never touch each other draw when the time is up, with the text "Level when time ran out" |

### 10.11 Phase 10: readout and logo

| # | Kind | Test |
|---|---|---|
| R1 | unit | Damage per second (`tests/unit/34-dps.test.js`): nothing before the first hit; the first hit of a string is charged one swing; a hit adds the time since the hit before; the reading stands still between hits; a pause of exactly the gap keeps the string and one tick more starts a new one; the time the dummy lies broken is not counted; the gap and the swing time follow the config; a Knight and a Barbarian who hold the button read damage ÷ (hits × one swing) across dummy breaks; the simulation's statistics keep their three fields |
| R2 | e2e | Training in a browser (D6, D8) and on an emulated phone (the touch playtest's series): after every hit `stat-dps` shows what the rule gives when it is worked out from the event log alone, by code that shares nothing with the client's meter (`dpsOf` in `armor-checks.mjs`) |
| R3 | e2e | Touch layout: with the tile in place the Training side panel still ends at or above stage y 408 (10.6), and the tile lies inside the panel beside the Last hit box |
| R4 | unit | The logo and the icons (`tests/unit/30-site.test.js`): the logo is one square plain SVG of at most 4,500 bytes; `favicon.svg` is that file; both pages link the four icon files and nothing else as an icon outside the template; `favicon.ico` holds PNG pictures of 16, 32 and 48 px; the PNG icons have their sizes, transparent corners, and the home-screen icon is filled to its corners |
| R5 | server, live | Every icon file is served with a one-day cache (`tests/server/site.test.js`), and after deployment each answers 200 on capyduel.com (N18) |
| R6 | look | The logo at 16, 32, 48, 96, 192 and 512 px on white and on dark, and at 28 px cut to a circle beside the site's name, as a search result shows it |

### 10.12 Phase 11: the computer and the arenas

| # | Kind | Test |
|---|---|---|
| C1 | unit | The search (`tests/unit/41-computer-match.test.js`): the page tells the queue its wait, drawn between the two ends of `computer.wait`, and a connection that opens late asks for what is left of it; `noMatch` at the end of the wait starts the fight against the computer; an early `noMatch` does not shorten the search; a queue that cannot be reached brings the computer at the end of the wait and not at once; a silent queue brings it once the grace has passed, and the queue's socket is closed; a live match is one whose fight begins: `matched`, a seated opponent and the arena's `start` in time give the live fight and no computer however long it lasts, also inside the grace and in the last moment before the cutoff; `matched` without an opponent who sits ends at wait + grace with `leave`, a closed arena socket and the computer, and so do a player who never got a seat and one whose seated opponent never asks for the fight; once both have asked for it the fight wins although the player's time is up, and if the opponent has gone by then the computer steps in at once; an arena that cannot be used (`noRoom`, `full`, `idle`, a lost connection) brings the computer at the end of the wait, early or late; an opponent who sits and leaves again before any fight is reported ("Your opponent left.") and the computer steps in at the cutoff; one who leaves after a fight has begun brings no computer; nothing the queue or the arena still delivers changes a computer fight that has begun; a search left with Cancel starts no fight afterwards; `badVersion`, `rateLimited` and `badMessage` stay errors; the fight waits for a visible page and an upright phone; a friend arena never brings the computer |
| C2 | unit | The fight against the computer (same file): the countdown 3, 2, 1, Fight!, and the clock; the computer walks, swings and lands a hit on a player who stands still; the result panel waits its moment and shows outcome, reason and score; the level goes up after a win and down after a loss, stays inside its range, and carries over to the next opponent; Rematch starts at once with the class picked for it, against the same computer; Rematch and a class pick do nothing during a fight; Find new opponent searches again with a new wait and the picked class; the time limit decides as online, on the exact tick and in both directions (the larger share left wins, equal shares draw); the level stops at its lowest however often the player loses; Leave asks once more during a fight; nothing moves while the phone is upright; the same draws give the same fight and another seed another one; a player without a name gets a guest name |
| C3 | unit | The opponent (`tests/unit/42-computer-opponent.test.js`): it is shown exactly the eleven things a player can see of the other fighter; in two fights whose human inputs differ from tick h on, its inputs are identical through tick h + R (R: its reaction time in ticks) and differ after that, for five kinds of difference (a hit on the computer, a body walked into it, a roll through it, attack held in place of tapped, a roll pressed during the cooldown, which changes only what cannot be seen), with both classes in both seats at levels 1, 2 and 5 (120 pairs of fights); a guard that lets the computer read only the fields it is shown throws on any other field of the player's fighter, is proven on a stand-in that peeks at the roll cooldown, and stays silent through fights with rolls, held attacks, shoves and buffered presses; no swing begins during a roll, and the progress shown during a roll equals the count from the swing's visible start; a roll that was pressed is steered while it waits and begins with room to land, in every roll against the four fixed habits; both classes lose most fights at level 1 to nonstop attacking, beat a fighter that stands still every time, and win more at every level up against nonstop attacking and guarding (on the lab's 80 fights a level, decision 92); the starting level beats the novice scripts and the top level the expert scripts with both classes; it presses nothing during the countdown, after a result and when defeated; the same seed gives the same inputs and the same end state, another seed another fight; a fight replayed from its recorded inputs alone ends in the same state; every frame is well formed; against a fighter that stands still it wins at least 90% of the fights and never walks or rolls into the water; a roll starts only when the cooldown allows; under 10% of its swings start far out of reach; level 5 beats a fighter that never stops swinging more often than level 1 does |
| C4 | unit | The numbers a player is promised (`42-computer-opponent`, `01-config`): the wait is 5 s, the wait and the grace together at most 7 s, five levels whose reaction time never grows, the starting level inside its range, every habit drawn inside its range |
| C5 | server | The queue's wait (`tests/server/lobby.test.js`): a lone player who asked for 6 s gets `noMatch` at 6 s and not a tick before, and pings do not prolong it; a wait above `net.queueTimeout` is clamped to it; a wait of 0 ends on the next tick; two players whose waits overlap are matched and neither gets `noMatch` later; a player who arrives after another's wait ran out waits alone for their own time; waits in different regions are independent; a reservation that is pending when both waits run out still ends in `matched`; the survivor of a reservation is back in line with its original deadline, is paired with the next player if that deadline still holds, and is told `noMatch` at once and not paired again if it passed during the reservation; a player who arrives in the quarter second after the end of another's wait is still matched with them; a negative, non-numeric, null or infinite `wait` is `badMessage` |
| C6 | tool | Every arena passes the 16 checks of `node tools/scene.mjs <id>` (7.9) |
| C7 | tool | The measures of 8.4 with `node tools/botlab.mjs`: against the four fixed habits, against the scripted players of the balance check, and Knight against Barbarian in its own hands |
| C8 | unit | The size of the page (`tests/unit/31-build-compress.test.js`): two builds are identical, and the game page as Brotli stays under 150,000 bytes |
| C10 | e2e | Quick Match alone against the local server: the queue screen, then after this player's wait (5 s) the arena screen with "Computer" on the opponent's bar and tag, no ping, no invite panel and no arena opened on the server; the page sent the queue one message, its wait, and the queue answered `queued` and then `noMatch` before the page's own cutoff; every frame around the start of the fight was drawn between two ticks (`perf().blendMin` and `blendMax`, 6.4); the computer walks over and swings at a player who stands still; a whole fight to its result panel (Rematch, Find new opponent, Back to Menu), with the level following the result; Rematch starts the next fight at once against the same computer; Leave asks once more and then goes to the title |
| C11 | e2e | A search left with Cancel, and one left with Esc, goes to the title and no fight begins in the 8.5 s after it (the wait, the grace and 1.5 s more) |
| C12 | e2e | Arenas, two pages in one friend arena: the host picks the garden on the title, the guest goes round the four with the button on the class select and stops at the walls; in the fight each page is drawn in its own arena, and the fight is one fight (same arena code, the checks of N12); nothing either page sent to the server names an arena, in any frame, the input frames and the pings included, and every frame is of a kind the protocol knows with exactly the fields of 9.4 (over a thousand frames are checked); the Training Arena is drawn in the garden that was picked, and the choice is still there on the menu and after a reload |
| C13 | e2e | The built file with no server to reach: the search shows no error, ends after this player's wait in a fight against the computer, and the fight is played to its result |
| C14 | e2e | Human match late in the wait: the first page's search draws the longest wait (5 s); a second page presses Find match a second before its end, 4 s into it; both are in one arena, each names the other, neither is given the computer and no search still runs; after both pages' waits and graces have passed, both pages still show the same arena with both seats taken, a running fight and no result, and each opened the queue once |
| C17 | e2e | The menus after the review: Tab, Enter and Space on the arena pictures and on the arena button pick and keep the focus, a mouse click gives it up, and a fight begins with nothing focused; the check of the chosen picture is not black and lies below the name line; an arena picture whose canvas was emptied and restored is drawn again; the invitation of a host with the longest name there is (16 letters W) ends before the arena button for all four arena names with only the name cut short, and an ordinary name is shown whole; with reduced motion the arena behind the title and the class select stands still, no hovered control moves, and the Training Arena still moves; without it the arena behind a menu moves |
| C18 | server | Two whole pages, the real lobby and real arenas over a simulated network with its own delays (`tests/server/quick-match-race.test.js`): two players who search together meet in one arena; a player alone gets the computer and no arena is reserved; a match announced after one page stopped waiting (the arena took 2.09 s to open) leaves nobody alone: the second player sits, leaves at their own wait + grace and gets the computer too, and the arena is empty; an arena that opens inside the grace still gives a live fight; a player who leaves right after `matched` does not strand the other; an opponent who is matched while his page is in another tab keeps nobody waiting (the player gets the computer at their own cutoff, and he gets it when he comes back); a player who comes back in time to an opponent who waits for them gets the live fight although their own time is up; an opponent who sits and leaves again before any fight is reported, and the computer steps in at the cutoff |
| C19 | e2e | A matched opponent who is not looking, in two real pages against the local server (a page's visibility is simulated; both pages have 100 ms of delay each way, because without delay the server's `start` is back before the page's next frame and a page that gives up too early would not be caught): both searches draw the shortest wait (5 s); the second page presses Find match and is hidden in the same instant; 3 s in, both sit in one arena, the one who looks has asked for the fight and the other has not, no fight has begun, the waiting page names its opponent and the hidden page's tab title calls its player back; the waiting page gives up its seat (one `leave`) and fights the computer 7 s after its own Find match (wait + grace); behind the hidden page nothing begins, however long ago its own search ran out; when it is shown again it gives up its seat and fights the computer within 1.5 s, with the countdown; each page opened the queue once. Then the opposite: the hidden page's search (5 s and its grace) runs out while a second player, whose search began 3.5 s later and so lasts that much longer, sits and waits for it; shown again 8.5 s after its own Find match it gets the live fight; after both searches have run out both pages still show the same arena with both seats taken, a running fight, no result and no search, and neither has sent `leave` |
| C20 | e2e | Arenas in Training (`tests/e2e/demo.e2e.mjs`): for each of the four arenas, a click on its picture on the title and then Training: the Training Arena is drawn in that arena (`scene()`), a Knight's hit does 12 and leaves the dummy at 88 as in every arena, the corners of the picture have a colour of their own in each arena, and the pick is still there back on the menu; after a reload the Training Arena is drawn in the arena picked last |
| C16 | e2e, touch | A phone alone in Quick Match against the local server: a tap picks an arena on the title (the pictures are about 53 × 31 CSS px there), also a tap on the name line above a picture, on the strip below it and in the gap beside it, while the Quick Match button above keeps its own bottom edge; the arena button of the class select can be hit over at least 40 CSS px of height; the queue; the computer steps in after this player's wait and the fight is drawn in the picked arena; the touch layer shows; one tap swings once and the stick walks; Leave by taps asks once more and goes to the title |
| C15 | look | The four arenas in a fight, behind the two menus and as the small pictures of the picker; the queue screen; the fight against the computer (does it look like somebody playing, does anything jitter); the menus in motion and with reduced motion |

## 11. Verification and reporting

Before a phase is reported as done:

1. Build the deliverable and run every automated test of the phase.
2. Play every mode of the phase in a real browser, with real keyboard and mouse events.
3. Confirm the damage values of 2.4 (10, 15 and the powered 45) and the armor pool (25 points that hits use up before health, and that do not come back) by hitting the dummy (Training) and the other player (online, all four pairings).
3a. Phase 6: run the three measures of 2.14 (crowd, pool, search) under the final numbers and put their tables in the report, with every miss of a target stated.
4. Run the look review of 10.5.
5. Report what was tested, what could not be tested, and any open questions.

---

## 12. Decisions and open questions

**Decisions made in this spec (the brief left them open). Any of them can be changed on the owner's word:**

| # | Decision | Reason |
|---|---|---|
| 1 | The 0.6 s cooldown runs from one swing start to the next | The brief's "cooldown of about 0.6 seconds" read as the time between swings |
| 2 | Windup 0.15 s, hit window 0.10 s, reach 86 wu, move speed 210 wu/s, half speed during windup and the hit window | Starting values for "tune these in playtest" |
| 3 | Holding attack repeats, and an early press is remembered for 0.15 s | Swinging feels responsive |
| 4 | A hit's damage is the rule value even when the target has less health left | Keeps the damage values visible on every hit, including the one that breaks the dummy |
| 5 | No stun and no swing interrupt on hit | The brief asks only for a number, a flash and a small knockback |
| 6 | Aim is locked during windup and the hit window | Makes a swing a commitment and makes the bot's telegraph fair |
| 7 | Two fighters who defeat each other on the same tick draw | Hits within a tick are simultaneous, so neither is favoured |
| 8 | The dummy resets 1.2 s after it breaks | Long enough to see it break, short enough to keep training |
| 9 | Fighters are drawn in a three-quarter view facing left or right, with the weapon and head following the true aim | Keeps the capybara silhouette readable while aiming in any direction |
| 10 | The source is ES modules and the single HTML file is built from it | Lets the phase 4 server reuse the simulation files unchanged |
| 11 | One embedded font, no sound | A consistent look in one file; sound is not in the brief |
| 12 | The bot's slow walk and long windup are bot settings, the same whatever class it plays | Keeps the two classes identical in speed and timing |
| 13 | Phase 3: a 3 s countdown before each duel, and a bot class picker (Random by default) | A clear start, and both matchups can be tried on purpose |
| 14 | Duels mark the local player (ground ring and "You" tag) | Mirror matches are allowed, and the classes differ only in look |
| 15 | One page for everything: the double-click file and capyduel.com are the same build. Training stays offline; the online modes talk to capyduel.com | The owner asked on 14 Dec 2026 for PvP "in the next file", played by sending a friend a link. (This replaces the earlier decision to keep the demo file offline) |
| 16 | The fighters use the "storybook" look | Three finished looks were drawn and compared side by side in the running game; this one is the closest to a real capybara and to the art direction of section 7 |
| 17 | The weapon of a swing aimed toward the bottom of the screen is drawn short of the arc's rim | Fighter drawings stay inside a fixed box so the previews can be sized from it; the arc on the ground shows the true reach |
| 18 | The game server is a Cloudflare Worker with one Durable Object per arena | The owner named Cloudflare and the domain is there. A Durable Object gives each arena one authoritative simulation in memory, with nothing to keep running between fights |
| 19 | Two online modes: friend arenas by invite link, and a Quick Match queue | The owner asked for link play; the brief asked for random matchmaking |
| 20 | The client predicts the whole fight forward from each snapshot (its own inputs, the opponent's last input held for at most 12 ticks) instead of drawing the opponent in the past | What a player sees when swinging is then what the server will test, so hits land as seen. Corrections are blended over 0.1 s |
| 21 | An online fight is decided after 120 s on what each fighter has left (on health alone until 16 Dec 2026; see decision 59) | Without a limit two idle players would hold an arena open. One number in the config. The owner confirmed it on 14 Dec 2026 |
| 22 | The first fight in an arena waits until both pages are visible | The host is usually in another tab or app sending the link when the guest arrives |
| 23 | Names are optional and show as a tag above the fighter | The owner asked for name tags on 14 Dec 2026 |
| 24 | Online PvP is built before the PvAI Arena | The owner's direction on 14 Dec 2026. The owner then dropped the PvAI Arena the same day |
| 25 | Touch controls are a move stick for the left thumb and a swing touch for the right, and the capybara faces its opponent by itself | The owner asked for touch controls on 14 Dec 2026. Two thumbs cannot move, aim and swing at once without a third control; facing the one opponent is what a player wants to aim at anyway, and the swing still has to be timed and in reach |
| 26 | The stick moves in any direction at full speed; the keys keep their eight directions | A stick that snaps to eight directions feels stuck under a thumb. The simulation and the server always took any direction; speed is the same for everyone |
| 27 | A phone plays in landscape and is asked to turn when upright; tablets play either way | The stage is 16:9: upright on a phone it would be a strip 226 px tall |
| 28 | The stick appears where the thumb lands and the whole right half swings | Nobody looks at their thumbs while fighting; fixed small targets get missed |
| 29 | The countdown of a first fight waits for a phone that is still upright | A host shares the link from the messages app, which is upright, and comes back to the prompt to turn the phone; the fight must not start behind it |
| 30 | A tap made while the other thumb rests on the stick is completed by the game | Browsers send no click for it, and a thumb on the stick is how the game is held |

| 31 | The water is a ring-out: a fighter knocked into it loses the fight, whatever its health | The owner asked on 15 Dec 2026 for the fence to go so that fighters "can knock each other into the water". Losing there is what makes the shore matter; a mere swim back would make knockback a nuisance |
| 32 | Only a blow puts a fighter in the water: walking, rolling and body pushes stop at the shore | Nobody should lose a fight to a slip of the hand; the water is something an opponent does to you |
| 33 | A blow's push cannot be walked against, and no roll can start during it; the pushed fighter can still aim and swing | A push that is cancelled by holding a key would mean no knockback at all. Trading blows at the shore stays possible |
| 34 | The Barbarian's third hit in a row deals 3 × its base damage: 45 | The owner's rule ("45 instead of 15"). While armor was taken off every hit (until 16 Dec 2026) it was taken off once, after the factor: 40 on a Knight |
| 35 | The count is of swings that hit: a swing that hits nothing resets it; being hit, rolling or waiting does not | "Three hits in a row." The Knight's answer is to make a swing miss, which is what its quick roll is for |
| 36 | The powered hit also pushes 1.5 times as far | The big hit should feel big, and near the shore it is a second way to win |
| 37 | The roll goes along the aim (the mouse), covers the same distance for both classes, gives no protection, and passes through the other fighter | The owner's rule: Shift, "in whatever direction they're aiming towards", "they can still be hit". Passing through lets a cornered fighter get away from the shore, which the ring-out rule needs |
| 38 | One roll per press, then a wait: 3 s for the Knight, 2.5 s for the Barbarian (1 s for both at first) | A roll held down forever would be a second way to walk. The longer waits came out of the balance check (2.14): with 1 s a Knight could roll away from every charged swing. The quicker roll is the stronger one, so it is the one that takes longer to come back |
| 39 | The right mouse button rolls too | Five quick presses of Shift open the Sticky Keys dialog on Windows |
| 40 | On a phone the roll is a second button, and it rolls the way the stick points (toward the opponent when the stick is at rest) | In touch mode the capybara aims by itself, so the stick is the only way a thumb can say "away" |
| 41 | The two classes keep the same health, move speed, reach and arc (reach and arc are kit numbers, equal today); they differ in swing speed, speed while swinging, knockback, roll speed and the combo | The owner wants both to be good choices that play differently. The numbers are checked with simulated fights (2.14) |
| 42 | Protocol 2: a page from before 15 Dec 2026 is told to reload | An old page would send frames without the roll bit and predict with the old rules |
| 43 | The Barbarian keeps its full walking speed while it swings; the Knight slows to half | Found by the balance check (2.14): with both at half speed a Knight could walk out of every mace swing, and between strong players the big third hit almost never landed. The mace is slow to arrive, so it is the one that may be swung on the run |
| 44 | The island is small (210 wu) with a wide ring of water (134 wu); the outer edge of the water stayed where it was | The owner wants fighters knocked into the water. On a small island nobody is far from the shore, and backing away for ever is not a plan |
| 45 | Balance target: within about ten points of even in two measures (a crowd of mixed play styles, and the best scripts found), instead of 45 to 55 in one | The two measures pull in opposite directions (the Barbarian is the easier one to play, the Knight gains more from practice), so no kit puts both at 50. The numbers are in 2.14 |
| 46 | One address per page: `www` and `http` are redirected to `https://capyduel.com`; invite pages (`/r/CODE`) are `noindex` | Search engines then see one site, and arena codes never show up in search results |
| 47 | A strict Content-Security-Policy by hash, no framing (`X-Frame-Options: DENY`), no cookies, connection limits per address | The owner asked for stronger security. No framing also means that no other site (a games portal, say) can embed the game: one header to change if that is ever wanted |
| 48 | A guide page (`/about`) with the rules, the class numbers and common questions, a `llms.txt`, and no crawler blocked | Search engines and answer engines need text, and the game itself is a canvas. Every number on the guide is read from the config |
| 49 | The page title says what the game is: "Capy Duel \| Capybara Fight Game, 1v1 Online in Your Browser" | The owner wants the site found for "capybara fight" |
| 50 | Every input frame is sent at once, the server keeps one spare frame instead of two, a snapshot follows every tick, and the server's ticks are aimed at the 1/60 s grid | The owner asked on 15 Dec 2026 for less latency. Together about 21 ms less between a press and the server's answer, measured in a browser (9.9). The price is twice the messages, which halves how far the Free plan reaches (9.10) |
| 51 | Quick Match pairs players of one region first, waits 3 s before pairing across regions, and creates the arena in the players' region or in the fair middle | An arena next to the lobby was a continent away from most of the world |
| 52 | The Worker turns a player's location into one of ten regions and passes on only that word | It is the least that placing an arena needs. Nothing is stored |
| 53 | The Worker sends the two pages compressed itself | The rule that keeps the edge from rewriting the page had switched the edge's compression off as well |
| 54 | A press is applied on the first server tick after it arrives; only movement waits behind the spare frame | The spare frame smooths movement, which is applied frame by frame. A press gains nothing from waiting, and the wait was 13 of the 21 ms the server added to every press (9.9). The client is not changed: its own swing starts on the press as before, and the snapshot moves it a tick or two along |
| 55 | A new friend arena opens in the nearest of 4 objects, measured from the data center the host's connection arrived at | Cloudflare creates each new object in one of several data centers; from one desk the ping of an arena was 20 to 70 ms by that alone, for as long as the arena lived. Two cheap requests to each of 4 objects find a near one almost every time |
| 56 | A Quick Match arena for two players of one region opens in a spot found the same way for the player who waited longer, beside that player's connection to the queue | A region hint alone leaves the place within the region to chance: of 7 such arenas, four were 45 to 56 ms from the measuring desk and three 13 to 16 ms. The spot is measured at the player's own data center, at no cost to the page, with no extra step at match time and without making a player wait for it (the search takes a third of a second; the first version ran it before the connection and was replaced within the hour). Only two players who arrive in the same half second wait for it, once, because the near arena lasts the whole fight; the hint still goes with every reservation |

| 57 | Armor is a pool of points on top of health: 25 for the Knight; hits use it up first; it does not come back; damage dealt is not made smaller by it | The owner's rule of 16 Dec 2026: armor as an additional stat of 25 on top of the health bar, gone for good once it is used up, with the damage each class deals left as it was (10 and 15) |
| 58 | A hit that is larger than the armor left goes through to health with the rest | Every point of a hit lands somewhere, so damage dealt stays what the rule says. The other reading (the last point of armor swallows a whole hit) would make that point worth up to 45 health |
| 59 | The time limit is decided on the share of health and armor each fighter has left | On health alone the first 25 points of damage on a Knight would not count; on health plus armor in points a Knight would start 25 ahead and win every fight in which nothing happens. By the share, two untouched fighters draw and every point of damage counts for whoever dealt it |
| 60 | The dummy's armor toggle is 0 or 25 points, and choosing a value gives the dummy that armor whole | The brief's toggle, kept so that the player can see both cases, under the new rule; pressing the toggle again is how to see the armor once more without breaking the dummy first |
| 61 | Armor is shown as a steel bar of its own on top of the health bar, in the arena and in the top bars, and is not drawn at 0; the Knight's own look stays as it is | The owner's words ("on top of the health bar"; "once it is gone, the armor disappears"). The helmet and tabard are the Knight's look, not a counter |
| 62 | Config version 5: a page from before the armor change is told to reload | An old page would show bars without the armor and the old rule line |
| 63 | The "How to play" link sits in the top-left corner of the title screen | The owner asked for it on 16 Dec 2026. Replaced by decision 64 |
| 64 | The game has no "How to play" link on any screen; the guide stays at `/about` | The owner asked for it on 25 Dec 2026: the link cluttered the game |
| 65 | The Training Arena shows damage per second: the damage of the current string of hits divided by its time, updated on every hit | The owner asked for it on 25 Dec 2026. A number that changes only on a hit can be read; one that falls while the player stands still cannot |
| 66 | In that reading the first hit of a string is charged one swing of the class, the time the dummy lies broken is not counted, and a string ends after 3 s without a hit | Without the first rule a short string reads far too high (three Knight hits would read 33 instead of 22); without the second every broken dummy would drag the number down; the third lets a player start a fresh measurement by waiting |
| 67 | The site's logo is a capybara holding the sword and the mace in a round badge, and it is served as `favicon.ico`, a 96 px PNG, an SVG and a home-screen icon; the page's own `data:` icon moved into a template | The owner asked for a logo on 25 Dec 2026 because a Google search showed none. Which of the three gaps kept the old icon out of the result cannot be told from outside, so all three are closed |
| 68 | The proof of ownership for Google Search Console is answered by the Worker at `/google31e2bfc716e8017b.html`, from one line in `server/site.js`, and it is not marked `noindex` | The owner registered the site on 26 Dec 2026. Google names the address and the text and checks them again later, so the answer must stay. A file in `dist/` named `.html` would be one more page for the asset rules to get right; one line in the Worker is served exactly as written. Nothing links to the address, so it needs no index rule, and a rule might get in the way of the check |
| 69 | In Quick Match a computer opponent steps in when no live player joins within the player's wait. It exists only there | The owner asked for it on 26 Dec 2026. It takes back "no PvAI Arena" (14 Dec 2026) for the empty queue alone |
| 70 | The wait is drawn for every search between 5 and 8 s, and the page gives the queue 2 s more to answer: no search lasts longer than 10 s (until 27 Dec 2026: decision 90) | The owner's "5 to 10 seconds" is a range. Drawing inside its lower part leaves the rest of it for the server's answer, so the upper end holds even on a bad connection |
| 71 | The queue pairs players and says when nobody came (the page tells it the wait, and the lobby answers `noMatch` when it runs out); the page ends its own search, which is over when the fight with the live opponent begins and never later than wait + grace | The first version let the queue's `matched` end the search. The review of phase 11 found the race in it: two players paired in the last instant of one's wait, with an arena that took two seconds to open, and the one whose page had stopped waiting was already fighting the computer while the other sat alone in the arena for up to fifteen minutes. Now each page keeps its own clock until a fight begins and gives its seat up when it stops waiting, and the lobby does not pair a player whose wait ran out during a reservation. A seat taken does not end the search either: a matched player whose page is in another tab sits without asking for the fight, and would otherwise keep the other one waiting for as long as he stays away. The price: two players paired in the last instant of a wait may each get the computer. A page that names no wait (an older copy still open in a tab) keeps the old 180 s, so the protocol version does not change |
| 72 | The fight against the computer runs in the browser on the shared simulation, and no arena is opened for it | The rules are the same by construction; it costs the server nothing; Quick Match works when the server cannot be reached, also from the file |
| 73 | The computer is called "Computer", the queue screen announces it, and its fight shows no ping | It must never be taken for a live player: the rule that 8.3 always had, kept in spirit |
| 74 | Five levels; the first opponent plays at level 2; one level up after the player wins, one down after a loss; kept while the page is open, not stored, not shown | A newcomer can win and a strong player soon meets a strong opponent. Levels 1 and 2 lose most fights to plain nonstop attacking, on purpose; the upper levels do not |
| 75 | The computer sees only what is on the screen, one reaction time late, its own fighter included, and acts only through input frames | "Fair": it cannot do anything a player cannot, and it can be baited, outrun and hit. The first version read its own fighter fresh and so learned of a hit within a tick, where a player needs a reaction time (review of phase 11). It now works out where it stands from where it stood one reaction time ago and what it has pressed since, and reckons with a swing it saw begin. That cost it strength at first (level 5 lost four fights in ten to nonstop attacking); its decisions were then rewritten for late knowledge, not the rule loosened. The tests of C3 hold it to the rule |
| 76 | An arena is a look only: chosen on the player's own device, kept there, never sent to the server | The owner: each player sees the arena they picked, and multiplayer is not affected |
| 77 | The four arenas are the Open Field Arena, the Golden Gate Bridge Arena, the Shahzadeh Mahan Garden Arena and the Xi'an Walled City Arena, in this order; the Open Field is the default | The owner's names and order of 26 Dec 2026. "Walled" is how the owner wrote it first; the later dictation had "Wall" |
| 78 | The Training Arena is always drawn as the Open Field (until 27 Dec 2026: decision 91) | The owner: "Training Arena is already perfect; leave it as it is" |
| 79 | The arena is picked on the title (four pictures) and can be changed on the class select (one button) | An invited friend lands on the class select and never sees the title |
| 80 | The island and the water ring have the same size and place in every arena; the surroundings, the water's colour and the island's floor carry the place. No animals, people or lettering in them | No arena changes what a player has to read to fight, and 7.1 holds everywhere |
| 81 | The menus move (7.10): only `transform` and `opacity`, nothing in the Training Arena or in a fight, everything still under reduced motion | The owner asked for a livelier look; the fight itself was not to change |
| 82 | The game page as Brotli may weigh up to 150,000 bytes (110,000 until phase 11) | Three arenas drawn in code and the computer opponent add about 40,000 bytes. The limit exists to catch a page sent uncompressed or one that grows without anybody noticing, and 150,000 still does |
| 83 | The queue's "Try again" screen is gone | With the computer nobody is told any more that nobody is there |
| 84 | A player stays in the queue's line until the look that finds their wait over, up to a quarter second after it, and is paired until then | A live player comes first. The page's grace of 2 s covers the quarter second many times over |
| 85 | The arena button of the class select shows a picture, the name on up to two lines and an arrow, without a label, and the invitation banner cuts only the host's name | With a label the longest arena name met the heading, and a host name of 14 letters or more met the button (review). The name is what the button is for; the banner must still say who invites |
| 86 | On a phone the arena pictures and the arena button keep their size and get a larger invisible area for the finger | The title has no room for larger pictures at 874 × 402 without moving the three mode buttons, which were laid out for thumbs in phase 5 |
| 87 | With reduced motion the arena behind the menus is drawn at one moment; a fight and the Training Arena still move | A player who asked for less motion gets still menus. The water of a fight is part of what the player reads (a fallen fighter floats in it), and the Training Arena was to stay as it is |
| 88 | A control pressed from the keyboard keeps the focus; one clicked with the mouse gives it up | Every button gave the focus up since phase 2, so that Space, the swing, never presses a button in a fight. That made the arena controls unusable from the keyboard: the focus was gone after one press (review). A fight screen now clears the focus when it opens, which is what the old rule was for |
| 89 | The Knight's base damage is 12 (10 before), and the Barbarian swings every 0.68 s, which is 41 ticks (0.75 s and 45 ticks before). Config version 6: a page from before is told to reload | The owner asked for 12, a locked number. By itself it makes the Knight the stronger class in every measure (2.14); shown that, the owner chose the faster mace swing as the counterweight. An old page would predict by the old numbers and show the old damage per second |
| 90 | Every search of Quick Match waits 5 s: `computer.wait.min` and `max` are both 5. The grace stays 2 s | The owner: "5 seconds vs 10 seconds". The grace is not the wait: it is what a live pairing that is under way gets to finish, and a live player comes first. With nobody there the queue answers at 5 s |
| 91 | The Training Arena is drawn in the arena the player chose (takes back decision 78) | The owner: "changing map applies for all game modes" |
| 92 | The opponent's unit test of the ladder against nonstop attacking and guarding uses the lab's 80 fights a level (8 before), with five points of room around level 2 and three between two levels; the pinned scores against the scripts, and the floors under them, were measured again | Eight fights a level say little: the old bounds held on that sample by chance, and the new class numbers moved it. With 800 fights a level the ladder meets its goals, except that the Knight computer at level 2 wins 29% where the goal says 30%. The opponent's code was not changed |
| 93 | The title lists Quick Match first, Play a Friend second and the Training Arena third (Training Arena, Play a Friend, Quick Match before). The guide's list of the modes follows the same order | The owner: "I want Quick Match to be the first option, Play Friend to be the second option, and Training Arena to be the third option". The guide's list is headed "Choose a mode" and describes that menu |
| 94 | The arena picker of the title stands 5 px higher: 33 px above the foot of the stage (28 before) and 23 px under the last mode button (28 before). The mode buttons keep their place | The owner: "Lift up the map selection page by 5 pixels". Read as the arena picker of the title screen, the one place where the four arenas are picked. Moving only the picker keeps the buttons on whole pixels; giving the column 5 px less would have moved them up by 2.5 |

**Notes carried to phase 3 and phase 4** (found by the phase 2 reviews; none can be reached in phase 2):

- `createTraining()` and `createTraining(null)` (no options object at all) throw a `TypeError` while `createDuel()` throws a `RangeError`; name one error for both when the 6.2 contract is next opened.
- The bot's windup signal (`pose.telegraph`) is still drawn by the art but nothing sets it: the PvAI Arena was dropped.

**Answered by the owner on 14 Dec 2026:** the 120 s limit stays (decision 21); no word filter for names in Quick Match; no PvAI Arena; touch controls are wanted (decisions 25 to 28).

**Open questions for the owner:**

0. **Phase 6 calls** (decisions 31 to 45): the water as an instant loss, the miss rule of the combo, the roll passing through the opponent, the right mouse button, the roll button on phones, the Barbarian swinging on the run, the pause between rolls (3 s and 2.5 s), the Barbarian's push of 55 wu and the small island were decided without asking; each is one rule or one number to change.
1. **Sound:** should the game get sound effects?
2. **Cloudflare plan (answered on 15 Dec 2026):** the owner moved the account to the Workers Paid plan (5 USD a month, then by use: about 40 USD a month for 1,000 players a day who play ten one-minute fights each) and set spending limits (9.10). The Free plan's ceiling of about 4.5 hours of fighting a day is gone. Open: a load test, which the Free plan ruled out, has not been run.
3. **Search engines (phase 7):** the site now says what it is in every place a search engine or an answer engine reads. The steps that get it indexed sooner are in the owner's accounts. On 26 Dec 2026 the owner registered the site in Google Search Console (9.7, decision 68). Not taken: Bing Webmaster Tools, and linking to the game from the owner's other pages. First place for "capyduel" is likely once the site is indexed; first place for "capybara fight" cannot be promised by anything on the site itself.
4. **Page views and the plan:** since phase 7 every page view passes through the Worker (for the headers and redirects of 9.7) and counts as a Worker request, about three requests a visit (the Paid plan includes 10 million a month). A flood of requests from one address would be billed and, at the account's spending limit for Workers, would stop the site until the next billing period, because the Worker's own limits (9.7) act after a request is counted. A rate limiting rule of the Cloudflare zone (every plan includes one) stops such a flood before the Worker; it is a setting in the owner's account and was not made.
5. **Embedding:** should other sites (games portals) be allowed to show the game in a frame? Today none can (decision 47).
6. **Armor calls (decisions 58 to 61):** that a hit larger than the armor left goes through to health with the rest, that the time limit counts armor by share, that the dummy's toggle became 0 or 25 and mends the armor when pressed again, and that the Knight's look does not change when its armor is gone were decided without asking; each is one rule to change. The "How to play" link was put in the top-left corner of the title screen; it was taken out of the game on 25 Dec 2026 (decision 64).
7. **Phase 11 calls (decisions 70 to 83):** the wait of 5 to 8 s with 2 s of grace; that a lost connection to the queue also brings the computer; the starting level 2 and the ladder; that the two lowest levels lose to plain attacking; the spelling "Xi'an Walled City Arena"; that the Training Arena always shows the Open Field; the button on the class select; the page's weight (about 139,000 bytes compressed, 99,000 before). Phase 11 has been live since 27 Dec 2026. Two of these calls were changed by the owner that day: the wait (decision 90) and the Training Arena's look (decision 91).
8. **Phase 12 calls (decisions 89 to 92):** the exact swing time of the counterweight (the owner chose "a faster Barbarian" at 0.68 s; 0.70 s is the nearest other value, 2.14); that the grace stays 2 s, so that a search whose queue is silent lasts 7 s; that the opponent was measured again and not retuned (as a Knight its top level wins 78 of 100 fights against the expert scripts, 82 before).
9. **Phase 13 calls (decisions 93 and 94):** that "the map selection page" is the arena picker of the title screen; that only the picker moved and the mode buttons kept their place; that the guide's list of the modes follows the new order.
