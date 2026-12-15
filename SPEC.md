# Capy Duel: specification

Capy Duel (capyduel.com) is a browser game: a 1v1 melee arena duel between two capybaras.
Every fighter is a capybara. No other animal species appear anywhere in the game. Players pick one
of two capybara classes, then fight in a small round arena.

This file is the design of the game: the rules, the constants, the module contracts, the network protocol and the acceptance tests. The code is built from it.

- **Precedence:** build brief > this file > code. Where this file and the code disagree, the code is wrong.
- **Locked:** the class stats in section 2.3 do not change without the owner's approval.
- **Tunable:** every other gameplay number lives in `CONFIG` (section 3) and may be tuned in playtest, as long as it stays identical for both classes.

| Phase | Scope | Status |
|---|---|---|
| 1 Spec | This file | Done |
| 2 Demo | `capy-duel-demo.html`: title screen, class select, Training Arena | Done. The owner approved it on 14 Dec 2026 |
| 3 PvAI | PvAI Arena | Dropped by the owner on 14 Dec 2026. Sections 4.5, 8.2 and 10.3 and `CONFIG.bot` are kept for reference only |
| 4 PvP | Online 1v1 on capyduel.com: friend arenas by invite link, Quick Match, authoritative server | Live on capyduel.com since 14 Dec 2026 |
| 5 Touch | Touch controls, so that phones and tablets can play every mode | Live on capyduel.com since 15 Dec 2026 |

**What the owner asked for on 14 Dec 2026** (after approving the demo): swap the two classes' damage and armor (2.3);
build online PvP into the next version of the same file, played by sending a friend a link; let players enter a name that
shows as a tag above their capybara; deploy it on the owner's personal Cloudflare account at capyduel.com. Section 8.3 and
section 9 are the confirmed design for that.

**Later on 14 Dec 2026**, with the game live, the owner asked for touch controls for phone players (2.2, the touch parts of 6.4 and 6.5, 7.8, 10.6), confirmed the 120 s fight limit, and said that no word filter for names and no PvAI Arena are needed.

---

## 1. Terms and units

- **wu** (world unit): the unit of all positions, distances and sizes. At stage scale 1, 1 wu = 1 CSS pixel.
- **Stage:** the logical view, 1280 × 720 wu, scaled uniformly to fit the window; its box is then rounded down to the pixel grid on each axis, so the x and y factors can differ slightly (5.2). The arena centre is the stage centre.
- **World coordinates:** origin at the arena centre, +x right, +y down (screen convention). **Stage coordinates:** origin at the stage's top left; `stage = world + (640, 360)`.
- **Angles:** radians, `angleTo(T) = atan2(T.y − from.y, T.x − from.x)`: 0 points right (+x), π/2 points down (+y). `wrap(a)` maps an angle into (−π, π]. Every angle stored in the state or in an event is wrapped.
- **Tick:** one simulation step. The simulation runs at a fixed `CONFIG.tickRate` = 60 ticks per second. All timers are whole ticks: `ticks(s) = max(1, round(s × tickRate))`.
- **Entity position:** the ground contact point under the body centre. Collision and hit geometry live on the ground plane. Art is drawn upward from that point.
- **Fighter:** a capybara controlled by a player or a bot. **Dummy:** the training target. Fighter ids are the numbers 0 and 1. The dummy's id is the string `'dummy'`.
- **Tolerance:** geometric rules hold within 1e-6 wu. Tests compare distances with that tolerance.

---

## 2. Rules

### 2.1 Arena

- Top-down 2D view. Characters are drawn in a slight three-quarter angle (section 7.2).
- **Grass:** a disc of radius `arena.grassRadius` (270 wu). This is the fighting area.
- **Fence:** a wooden ring of width `arena.fenceWidth` (14 wu) just outside the grass. It is a solid barrier. A living fighter of radius `r` always satisfies `|position| ≤ grassRadius − r`.
- **Water:** a ring of width `arena.waterWidth` (60 wu) outside the fence. Visual only. Nothing can reach it, because the fence is solid.
- Beyond the water is a decorative bank that fills the rest of the stage. Visual only.

### 2.2 Controls

| Action | Keyboard and mouse | Touch screen |
|---|---|---|
| Move | W A S D or arrow keys (eight directions; diagonals are normalised) | Left thumb: a stick that appears where the thumb lands on the left half of the arena (any direction, at full walking speed) |
| Aim | Mouse position | Automatic: the capybara faces its opponent (the dummy in Training) |
| Swing | Left mouse button or Space (holding repeats) | Right thumb: a touch on the right half of the arena (holding repeats) |
| Back | Esc | The Back, Menu and Leave buttons |
| Toggle dummy armor (Training) | T, or the side panel toggle | The side panel toggle |

The page is in one of two input modes, `keys` or `touch` (6.4). Both produce the same thing, an input frame (a move vector, an aim and an attack bit), and the simulation and the server treat every frame alike: the rules of a fight do not depend on the device. A phone plays in landscape; held upright it shows a prompt to turn it (6.4). "The arena" in the touch column means what 6.4 calls a game touch: the grass, the bank around it and the two touch controls, while a fight or Training is running. A touch on a panel or a button is a tap on that panel or button and nothing else.

### 2.3 Classes (locked)

|             | Knight Capybara | Barbarian Capybara |
|-------------|-----------------|--------------------|
| Weapon      | Sword           | Mace               |
| Health      | 100             | 100                |
| Base damage | 10              | 15                 |
| Armor       | 5               | 0                  |

Move speed, body size, reach, arc and swing timing are identical for both classes. The classes differ only in the numbers above and in their look.

The owner swapped the damage and armor rows on 14 Dec 2026 (the brief had Knight 15 and 0, Barbarian 10 and 5): the Knight is now the one with the armor and the Barbarian the one that hits harder.

### 2.4 Damage

`damage = max(0, attacker.baseDamage − defender.armor)`

| Attacker → Defender | Damage |
|---|---|
| Knight → Barbarian | 10 |
| Barbarian → Knight | 10 |
| Knight → Knight | 5 |
| Barbarian → Barbarian | 15 |

- Armor applies only to incoming attack hits. It never changes the wearer's outgoing damage, health or speed, and it never depletes.
- `health = max(0, health − damage)`. Health is never negative.
- The damage of a hit is always the rule value above, even when the target had less health left. The floating number, the `hit` event and the training statistics all use the rule value.
- The dummy takes damage by the same rule, with its `armor` 0 or 5. It never attacks.
- A blow whose damage is 0 (armor at least as high as the base damage, which only a changed config can produce) is still a full hit: the event, the number, the flash, the knockback, the reaction and the statistics all happen.
- `step` takes `baseDamage` and `armor` from the fighter and dummy records in the state (copied from the class at creation), not from `config.classes`.

### 2.5 Movement

Each tick a fighter receives an input frame (section 6.2). For a living fighter:

1. Take the sanitised move vector `(moveX, moveY)`, length ≤ 1.
2. `speed = fighter.moveSpeed × fighter.speedFactor × f`, where `f = fighter.swingMoveFactor` during the `windup` and `active` swing phases and 1 otherwise. `speedFactor` is 1 for players (the phase 3 bot uses a lower value).
3. Move by `move × speed / tickRate`. `fighter.moving` is true on a tick where the move vector is not zero.
4. Apply the knockback displacement for this tick, if any (2.7).
5. Resolve body overlaps and clamp to the arena (below).

Velocity is applied instantly (no acceleration) so movement feels crisp. Smoothing is a rendering concern. `vx, vy` record `(position after step 5 − position before step 3) × tickRate`.

**Bodies.** Fighters and the dummy are solid circles on the ground plane (`fighter.radius` 26 wu, dummy radius 22 wu). One overlap pass is:

1. each living fighter against the dummy: push the fighter out along the centre line (the dummy never moves; if the centres coincide, push the fighter toward −x),
2. living fighter against living fighter: push each one half of the overlap apart (if the centres coincide, the lower id moves toward −x and the higher id toward +x),
3. clamp every living fighter to `|position| ≤ grassRadius − radius`: a fighter outside the limit is moved back onto it along the line from the arena centre through its position.

The pass runs 4 times per tick. The fence clamp is exact after the last pass. When two fighters are pinned against the fence a small overlap between them (under 1 wu) may remain; that is accepted.

A defeated fighter is not solid and does not move.

### 2.6 Swing

A swing is one attack. Tick counts: `W = fighter.windupTicks` (for players `ticks(swing.windup)` = 9), `A = ticks(swing.active)` = 6, `C = ticks(swing.cooldown)` = 36, recover length `R = max(0, C − ticks(swing.windup) − A)` = 21, and the swing length `L = fighter.swingTicks = W + A + R` (36 for players). `R` never goes below 0: if a config makes `swing.cooldown` shorter than the player windup plus the hit window, a swing still runs its whole windup and its whole hit window and simply has no recover, so a swing can always hit. One function in the simulation, `swingLength(windupTicks, config)`, computes `W + A + R`, and `fighter.swingTicks` always comes from it.

| Phase | Ticks since swing start (`elapsed`) | Meaning |
|---|---|---|
| `ready` | n/a | A new swing may start |
| `windup` | 0 ≤ elapsed < W | Committed, no hit yet |
| `active` | W ≤ elapsed < W + A | The hit window: the arc is tested every tick |
| `recover` | W + A ≤ elapsed < L | Follow-through, no hit |

- **Cooldown.** For a player `L = max(C, W + A)`, which is `C` with the values of section 3: holding attack produces swing starts exactly 36 ticks (0.6 s) apart. The phase 3 bot has a longer windup (`ticks(bot.windup)` = 36), so its swing lasts 36 + 6 + 21 = 63 ticks; its hit window still opens and it still recovers for 21 ticks.
- **Press.** A press is the attack input going from false to true between two consecutive ticks (a single tick of `attack = true` counts). A press sets `bufferLeft = ticks(swing.inputBuffer)` = 9. The buffer counts down by the timer rule of 2.10, so a press on tick `P` can start a swing on ticks `P` to `P + 8`, not on `P + 9`.
- **Start.** A living fighter in `ready` starts a swing on a tick where `attack` is true or `bufferLeft > 0`. Starting sets `phase = 'windup'`, `elapsed = 0`, `swing.angle = aim`, `hitIds = []`, `count += 1`, `bufferLeft = 0`, and emits `swing`.
- **Advance.** On each later tick `elapsed` increases by 1 before the phase is read. When `elapsed` reaches `L` the fighter returns to `ready` (`elapsed = 0`, `hitIds = []`; `angle` and `count` keep their values) and may start a new swing on that same tick.
- **Aim lock.** `swing.angle` is the fighter's aim on the start tick. The fighter's `aim` stays equal to `swing.angle` through `windup` and `active`, and follows the input again from `recover`.
- **Arc.** A circular sector on the ground plane with its apex at the attacker's position, radius `swing.reach` (86 wu) and total width `swing.arcDegrees` (90°) centred on `swing.angle`.
- **Hit test** against a target circle (centre `T`, radius `tr`), with `d = |T − attacker|` and `half = arcDegrees / 2` in radians:
  - if `d > reach + tr`: miss,
  - else if `d ≤ tr`: hit,
  - else hit when `|wrap(angleTo(T) − swing.angle)| ≤ half + asin(min(1, tr / d))`.

  This formula is the definition of a hit and is what `arcHit` implements. It is slightly more generous than exact sector contact near the two far corners of the arc (by a few wu).
- **Once per target.** A swing records the ids it has hit in `hitIds`. One swing can hit a given target at most once.
- **Targets.** Every other living fighter, and the dummy when it is not broken.
- A fighter may move while swinging (at `swingMoveFactor` during `windup` and `active`).

### 2.7 Hit effects

When a swing hits a target on tick `T`:

1. Damage is computed (2.4) and subtracted from the target's health.
2. A `hit` event is emitted (6.2). The client shows a floating damage number at the target.
3. **Flash.** The target's `flashLeft` is set to `ticks(hit.flashTime)` = 7.
4. **Knockback (fighters).** The target is pushed `hit.knockbackDistance` (24 wu) along the direction attacker → target (or along `swing.angle` if the two positions coincide), spread over `N = ticks(hit.knockbackTime)` = 9 ticks with a linear ease-out. The hit sets `knockback = { dirX, dirY, k: 0, total: N, distance }` and moves nothing on tick `T`. The movement step of tick `T + 1` applies displacement `k = 0`, and so on; displacement `k` is `distance × 2(N − k) / (N(N + 1))`. After displacement `N − 1` (tick `T + N`) `knockback` is set to `null`. A new hit replaces any knockback in progress. Knockback is subject to body and fence collision.
5. **Knockback (dummy).** The dummy is stationary and is never displaced. Its knockback is shown as a wobble away from the blow. The hit sets `lastHitTick = T`.
6. **Hit reaction (fighters).** `hitReactLeft` is set to `ticks(hit.reactTime)` = 15. It drives an animation only: there is no stun, and a hit does not interrupt the target's own swing.
7. `lastHitAngle` of the target is set to the direction of the blow: attacker → target, or `swing.angle` if the two positions coincide (the knockback direction of item 4). The `hit` event carries the same angle. Like every stored angle it lies in (−π, π]: a direction of exactly −π is stored as π.

Hits are **simultaneous within a tick**: all hit tests of a tick are evaluated first, then all hits are applied in ascending attacker id. Two fighters can hit each other on the same tick.

### 2.8 Defeat

- A fighter whose health reaches 0 is defeated on that tick: `alive = false`, `defeatedAtTick = tick`, a `defeat` event is emitted, its swing is cancelled (`phase = 'ready'`, `elapsed = 0`, `hitIds = []`; `angle` and `count` keep their values), and `knockback = null`, `vx = vy = 0`, `bufferLeft = 0`, `attackHeld = false`, `moving = false`. It ignores input from then on. Its `flashLeft` and `hitReactLeft` keep counting down. Defeat is final: `step` never sets `alive` back to true, and a defeated fighter is never a target.
- In a duel, on the tick a fighter is defeated the simulation sets `state.result` and emits `result`: the other fighter wins (`reason: 'ko'`), or, if both are defeated on the same tick, it is a draw (`winnerId: null`, `reason: 'draw'`).
- Once `state.result` is set, no swing can start and no hit is applied. The survivor can still move, and bodies and the fence stay solid. The first result stands: a result that is set never changes.
- The client plays the defeat animation, waits `duel.resultDelay`, then shows the result screen with **Rematch** and **Back to Menu** (phases 3 and 4). A draw shows the same two buttons.

### 2.9 Dummy (Training)

- Stands at the `training.dummy` position (the arena centre). Never moves, never attacks.
- 100 health. Armor is 0 or 5, set by the player.
- On the tick its health reaches 0 it **breaks** (once): `broken = true`, `resetLeft = ticks(training.dummy.resetDelay)` = 72, `breakCount += 1`, and `dummyBroken` is emitted. It cannot be hit while broken. It stays solid.
- When `resetLeft` reaches 0 it **resets**: `health = maxHealth`, `broken = false`, `lastResetTick = tick`, and `dummyReset` is emitted. Nothing else changes. So a dummy that breaks on tick `B` is back at full health on tick `B + 72`, and can be hit again on that same tick.
- Changing the dummy's armor takes effect on the next hit. It does not change the dummy's health or the statistics, and it works while the dummy is broken.

### 2.10 Order of one simulation tick

`step(state, inputs)` advances exactly one tick, in this order:

1. `state.tick += 1`.
2. **Timers.** Decrement `flashLeft`, `hitReactLeft` and `bufferLeft` on every fighter and `flashLeft` on the dummy (never below 0). If the dummy is broken, decrement `resetLeft`; when it reaches 0 the dummy resets (2.9).
3. **Countdown (duel only).** If `countdownLeft > 0`, decrement it; when it reaches 0 emit `fight`. While `countdownLeft > 0` after this decrement, each living fighter only updates its `aim` and `attackHeld` from its input, and steps 4 to 8 are skipped.
4. **Fighters, ascending id, living only:** (a) sanitise the input; (b) detect a press and set `bufferLeft`, then set `attackHeld`; (c) advance the swing (`elapsed`, phase, return to `ready`); (d) set `aim` (the locked `swing.angle` during `windup` and `active`, otherwise the input aim); (e) start a swing if allowed (2.6, 2.8).
5. **Movement.** Apply own movement and then knockback (2.5, 2.7) to each living fighter.
6. **Collisions.** Four overlap passes (2.5).
7. **Hits.** Unless `state.result` is set: evaluate all hit tests using the positions after step 6, then apply all hits (emit `hit`).
8. **Defeats.** Mark living fighters at 0 health as defeated, ascending id (emit `defeat`); then break the dummy if its health is 0 and it is not already broken (emit `dummyBroken`); in a duel, if a fighter was defeated on this tick and no result is set yet, set `state.result` and emit `result`.

**Timer rule.** A timer set to `N` on tick `T` reads `N` after tick `T`, `N − 1` after tick `T + 1`, and 0 after tick `T + N`.

`step` returns the events of that tick in emission order. The simulation is deterministic: in one JavaScript engine the same state and inputs always produce the same next state and events. It uses no wall clock and no `Math.random` (the phase 3 bot uses a seeded generator stored in the state). Between two engines (Node and Chrome against Safari or Firefox) the results agree only to the last bits of a number, because the language does not fix the last bit of `Math.atan2`, `Math.asin`, `Math.sin` and `Math.cos`. To keep the difference that small the simulation computes every length as `Math.sqrt(x × x + y × y)` and never calls `Math.hypot`. Nothing in the game needs two engines to agree bit for bit: online the server's state is the truth and every snapshot corrects the client (9.2), and a bot fight replays from its seed in the engine it ran in.

**Worked example.** A Barbarian stands in range of the armor 0 dummy and holds attack from tick 1. The swing starts on tick 1. The phase is `active` on ticks 10 to 15 and the hit lands on tick 10 for 15. Swings start on ticks 1, 37, 73 and so on, and hits land on ticks 10, 46, 82, 118, 154, 190 and 226. The seventh hit breaks the dummy on tick 226 (105 total damage, 3.75 s after the first swing started). The dummy resets on tick 298.

---

## 3. Constants

All gameplay numbers live in one object, `CONFIG`, in `src/config.js`. No other file may contain a gameplay number (a damage, health, armor, speed, distance, radius, angle or duration that affects the simulation). Presentation numbers are not gameplay: art colours and animation lengths live in `src/render/style.js`; effect timings and particle counts live in the client file that uses them.

```js
export const CONFIG = deepFreeze({
  version: 2,
  tickRate: 60,                       // simulation ticks per second

  arena: {
    grassRadius: 270,                 // wu, fighting area radius = inner edge of the fence
    fenceWidth: 14,                   // wu, solid ring outside the grass
    waterWidth: 60,                   // wu, visual-only ring outside the fence
  },

  classes: {                          // LOCKED: do not change without the owner's approval
    knight:    { id: 'knight',    name: 'Knight Capybara',    weapon: 'Sword', maxHealth: 100, baseDamage: 10, armor: 5 },
    barbarian: { id: 'barbarian', name: 'Barbarian Capybara', weapon: 'Mace',  maxHealth: 100, baseDamage: 15, armor: 0 },
  },

  fighter: {                          // identical for both classes
    radius: 26,                       // wu, body circle on the ground plane
    moveSpeed: 210,                   // wu per second
    swingMoveFactor: 0.5,             // speed multiplier during windup and active
  },

  swing: {                            // identical for both classes
    windup: 0.15,                     // s before the hit window opens
    active: 0.10,                     // s the hit window stays open
    cooldown: 0.60,                   // s from a swing start to the next possible swing start
    reach: 86,                        // wu from the attacker's position
    arcDegrees: 90,                   // total arc width, centred on the aim
    inputBuffer: 0.15,                // s an early attack press is remembered
  },

  hit: {
    knockbackDistance: 24,            // wu
    knockbackTime: 0.15,              // s
    flashTime: 0.12,                  // s
    reactTime: 0.25,                  // s, animation only
  },

  training: {
    playerSpawn: { x: -130, y: 0, aim: 0 },
    dummy: { x: 0, y: 0, radius: 22, maxHealth: 100, armorOptions: [0, 5], defaultArmor: 0, resetDelay: 1.2 },
  },

  duel: {                             // online fights (and the phase 3 bot fights)
    spawns: [{ x: -150, y: 0, aim: 0 }, { x: 150, y: 0, aim: Math.PI }],
    countdown: 3.0,                   // s before "Fight!"
    resultDelay: 1.5,                 // s the client waits between the result and the result panel
    timeLimit: 120,                   // s of fighting before an online fight is decided on health
  },

  bot: {                              // phase 3, identical whatever class the bot plays
    moveSpeedFactor: 0.45,            // the bot walks slowly
    swingInterval: 2.0,               // s from one bot swing start to the next
    swingIntervalJitter: 0.2,         // ± s, from the seeded generator
    windup: 0.6,                      // s, telegraphed windup (replaces swing.windup for the bot)
    engageDistance: 70,               // wu centre to centre: the bot stops walking inside this
    swingDistance: 100,               // wu centre to centre: the bot may start a swing inside this
  },

  net: {                              // online play (section 9)
    host: 'capyduel.com',             // the game server a page opened from a file talks to; also the host of invite links
    codeLength: 5,                    // characters in an arena code
    snapshotRate: 30,                 // snapshots per second
    inputQueueTarget: 2,              // frames kept after each consume
    inputQueueMax: 6,                 // hard cap of buffered input frames per player
    repeatMax: 12,                    // ticks the last frame is repeated when the queue is empty
    extrapolationMax: 12,             // ticks the client assumes the opponent keeps its last input
    snapDistance: 80,                 // wu: a larger correction is shown at once instead of being smoothed
    smoothTime: 0.1,                  // s over which a smaller correction is blended away
    pingInterval: 1.0,                // s between client pings
    timeout: 5.0,                     // s of silence during a fight before the player forfeits
    idleTimeout: 150,                 // s of silence outside a fight before a connection is closed
    roomIdleTimeout: 900,             // s an arena stays open without a fight
    queueTimeout: 180,                // s a player may wait in the Quick Match queue
    rateLimit: 120,                   // messages per second (token bucket refill)
    rateBurst: 600,                   // token bucket capacity
    maxMessageBytes: 512,             // a larger message is refused
    maxNameLength: 16,
  },
});
```

Derived tick counts at 60 ticks per second: windup 9, active 6, cooldown 36, recover 21, input buffer 9, knockback 9, flash 7, hit reaction 15, dummy reset 72, bot windup 36, countdown 180, time limit 7200.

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

- The title screen lists only the modes that exist in the current build: Training Arena, Play a Friend and Quick Match. No disabled or "coming soon" controls.
- Class select opens with a class already selected (the player's last choice, remembered across visits; the Knight on first use) and with the name field filled with the last name used. Start creates a fresh simulation state: statistics and dummy armor start from their defaults.
- The Start button's label follows the mode: `Start` (Training), `Open arena` (Play a Friend), `Enter arena` (invited by a link), `Find match` (Quick Match).
- Esc: on class select it goes back to the title (an invitation is dropped); in Training it acts as Change class; in the queue it cancels; in an arena it acts as the Leave button (8.3).

### 4.2 Fighter swing

```
ready ──(alive, and attack held or press buffered)──▶ windup ──(elapsed = W)──▶ active ──(elapsed = W + A)──▶ recover ──(elapsed = L)──▶ ready
any phase ──(defeated)──▶ ready (swing cancelled, no further hits)
```

### 4.3 Fighter life and animation

Life is `alive` → `defeated` (one way, until a new state is created). The client passes every pose field truthfully (6.4) and the art layers them: `defeat` overrides everything; the swing drives the arms, weapon and torso; the walk drives the legs and body bob (so a fighter can walk under a swing); idle fills in the rest. The **hit reaction** is an overlay (recoil, squash and flash) on top of whatever is playing, so a hit never hides a swing.

### 4.4 Dummy

```
standing ──(health = 0)──▶ broken ──(resetDelay elapsed)──▶ standing (health = max)
```

### 4.5 Bot (phase 3)

```
approach ──(distance ≤ swingDistance and tick ≥ nextSwingTick)──▶ telegraph (windup, stands still, aim locked)
telegraph ──▶ strike (active) ──▶ recover (stands still) ──▶ approach
approach: walk straight toward the player until distance ≤ engageDistance, then stand and keep aiming at the player
```

- The simulation owns the bot. In a duel with a bot, `step` builds the bot's input frame itself with `botInput(state, id, config)` from `src/core/bot.js` (a pure function of the state), so the bot obeys every rule of section 2 and a fight can be replayed from its seed.
- The bot fighter has `isBot = true`, `speedFactor = bot.moveSpeedFactor`, `windupTicks = ticks(bot.windup)` (36) and `swingTicks = swingLength(windupTicks, config)` (63, see 2.6). A fighter whose `swingTicks` were left at the player's 36 would return to ready on the tick its hit window should open and could never hit.
- `state.bot = { id, nextSwingTick }` and `state.rng` (the 32-bit state of a mulberry32 generator seeded from `seed`). `nextSwingTick` starts at the `fight` tick, so the bot's first swing comes as soon as the player is inside `swingDistance`. When a bot swing starts, `nextSwingTick = tick + n`, with `n` an integer drawn uniformly from `[ticks(swingInterval − jitter), ticks(swingInterval + jitter)]` = [108, 132].
- The bot never retreats, strafes or dodges. (Knockback and body pushes can still move it.)

### 4.6 Online (phase 4)

```
Client:          offline ─▶ connecting ─▶ in an arena: waiting ─▶ fight (countdown ─▶ fighting) ─▶ result ─▶ fight | waiting
                 any state ──(socket closed or `error`)──▶ closed (shows the reason and Back to Menu)
Arena (server):  open (no fight running; waits for two ready players) ─▶ fight ─▶ open ─▶ …
                 open or fight ──(last connection gone, or idle too long)──▶ closed
Fight (server):  countdown ─▶ live ─▶ ended (ko | draw | time | forfeit)
```

---

## 5. Architecture and file layout

- **Source of truth:** ES modules under `src/` (`package.json` has `"type": "module"`). The simulation (`src/config.js`, `src/core/`) and the shared network code (`src/net/`) are free of DOM and browser APIs, so the game server imports the same files.
- **One page.** `tools/build.mjs` bundles `src/` into one self-contained HTML file and writes it twice with identical bytes: `capy-duel-demo.html` in the project root (it opens with a double click) and `dist/index.html` (what capyduel.com serves). The file needs no build step. Training makes no network request at all. The online modes open one WebSocket to the game server: the page's own host when the page was loaded over http or https, `CONFIG.net.host` when it was opened from a file (9.1).
- **No external assets:** all art is drawn in code on Canvas 2D (plus inline SVG icons in the UI). There are no image files in the game. The one embedded asset is the UI font, Fredoka (SIL Open Font License 1.1), inlined as base64 so the page stays one file and looks the same on every system. The link preview picture (`dist/og.jpg`) is not part of the game: `tools/og.mjs` renders it from the game's own drawing code at build time.
- **Game server:** a Cloudflare Worker (`server/worker.js`) with two Durable Object classes, `Room` (one instance per arena) and `Lobby` (the Quick Match queue). The rules of an arena and of the queue live in two platform-neutral modules (`server/room.js`, `server/lobby.js`) that the tests drive directly; the Worker file only adapts sockets and timers to them.

```
capyduel/
  SPEC.md                        this file
  capy-duel-demo.html            built page (double-click copy)
  dist/                          what capyduel.com serves: index.html (the same page), og.jpg, robots.txt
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
    render/                      pure drawing: (ctx, data) in, pixels out, no DOM
      style.js, capybara.js, knight.js, barbarian.js, dummy.js, arena.js
    client/
      index.template.html        page shell (6.5)
      ui.css                     all UI styles
      screens.js                 DOM screens: title, class select, Training HUD, queue, arena HUD
      main.js                    boot, screen flow, key shortcuts, fixed-step loop
      stage.js                   stage scaling, client ↔ world coordinates
      input.js                   keyboard and mouse → input frames; hands over to touch.js in touch mode
      touch.js                   touch mode: the move stick, the swing touch, auto-aim, the rotate prompt
      touch.css                  the touch layer (sizes in CSS px, not scaled with the stage)
      training.js                Training Arena controller
      net.js                     the WebSocket connection: addresses, messages, ping
      online.js                  arena controller for the online modes
      anim.js                    simulation state → poses (keeps per-entity memory)
      renderer.js                layers, caching, draw order, world health bars, name tags
      fx.js                      damage numbers, swing arcs, sparks
      debug.js                   window.__capy test hook
  server/
    room.js                      one arena: seats, ready rule, the fight loop, forfeits
    lobby.js                     the Quick Match queue
    worker.js                    Cloudflare Worker and the two Durable Object classes
  tests/
    unit/*.test.js               node --test: simulation rules, protocol, predictor
    server/*.test.js             node --test: arena and queue rules with fake sockets
    e2e/demo.e2e.mjs             Playwright playtest of the built file (Training)
    e2e/online.e2e.mjs           Playwright: two pages against a local or the live server
    e2e/touch.e2e.mjs            Playwright: an emulated phone plays Training and an online fight by touch
    fixtures/alt-config.js       an alternate CONFIG for test D14c
  tools/
    build.mjs                    bundle + inline → capy-duel-demo.html and dist/index.html
    og.mjs                       renders dist/og.jpg from the game art
    sheet.mjs, frames.mjs, art-check.mjs, art-cost.mjs      art review tools
```

### 5.1 Game loop

`requestAnimationFrame` drives a fixed-timestep accumulator with `dt = 1 / CONFIG.tickRate`: `acc += min(frameTime, 0.1 s)`; while `acc ≥ dt` step the simulation, at most 5 steps per frame (if more are due, the remainder is dropped: `acc = dt / 4`); render once per frame, interpolating entity positions between the previous and current tick by `alpha = acc / dt` (always below 1). `acc` starts at `dt / 4`, and returns to it on every screen change: a quarter tick away from the step boundary, so a display that runs at the tick rate or at twice the tick rate gets an even cadence (one tick per frame at 60 Hz, one every second frame at 120 Hz) instead of timestamp rounding deciding between 0, 1 and 2 ticks. The loop pauses while the page is hidden and restarts its clock when the page is shown again. The next frame is requested before the frame's work runs, so an error thrown in one frame cannot stop the loop.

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
computeDamage(baseDamage, armor)                     // → max(0, baseDamage − armor)
swingLength(windupTicks, config = CONFIG)            // → W + A + R of 2.6: 36 for a player, 63 for the phase 3 bot
neutralInput()                                       // → { moveX: 0, moveY: 0, aim: null, attack: false }; a null aim keeps the facing
arcHit(attacker, target, config = CONFIG)            // → boolean; the hit test of 2.6 for attacker.swing.angle;
                                                     //   attacker and target are anything with x, y (target also radius)
createTraining({ classId, dummyArmor, name }, config = CONFIG)
                                                     // → state. dummyArmor defaults to training.dummy.defaultArmor, name to 'You'
createDuel({ fighters: [{ classId, name }, { classId, name }], countdown }, config = CONFIG)
                                                     // → state. countdown in seconds, default duel.countdown; 0 starts live;
                                                     //   a missing name defaults to the class name
setDummyArmor(state, armor, config = CONFIG)         // armor must be in training.dummy.armorOptions
step(state, inputs, config = CONFIG)                 // → events[]; advances one tick; mutates state
predictStep(state, inputs, config = CONFIG)          // → nothing; one tick of step() without steps 7 and 8 of 2.10 (9.3)
```

- `createTraining`, `createDuel` and `setDummyArmor` throw `RangeError` for an unknown `classId` or an armor value that is not in `armorOptions`. `createDuel` also throws `RangeError` when `fighters` is not an array of exactly two entries or when `countdown` is given and is not a finite number of at least 0. A `name` that is missing, `null` or not a string becomes the default name (`'You'` in training, the class name in a duel), so a state never holds anything that is not plain JSON; any string is kept, the empty one too.
- **Exact values only.** A `classId` is known only if it is a string naming a class of `config.classes`; an armor value is in `armorOptions` only if it is a number equal to one of the entries (`'5'`, `true` and `[5]` are not). An option that is `undefined` or `null` counts as not given and takes its default (`dummyArmor`, `countdown`, `name`); the `armor` argument of `setDummyArmor` is required, so `null` throws there.
- **Fresh values.** `neutralInput()` returns a new object and `step` a new array on every call; the caller may keep or change them.
- **Initial values.** A new fighter has `vx = vy = 0`, `health = maxHealth`, and its spawn's aim wrapped into (−π, π].
- `predictStep` runs steps 1 to 6 of 2.10 exactly as `step` does and then stops: no hit is tested or applied, nobody is defeated, the dummy does not break, no result is set, and nothing is returned. The online client uses it to simulate ahead of the server (9.3).
- Phase 3 adds `bot` (per fighter) and `seed` to `createDuel`, the state fields `bot` and `rng`, and `src/core/bot.js` (4.5).
- **A state belongs to the config it was created with.** Pass that same config to every later call on the state. `step` reads `radius`, `moveSpeed`, `swingMoveFactor`, `speedFactor`, `windupTicks`, `swingTicks`, `baseDamage`, `armor` and `maxHealth` from the fighter or dummy record (they were copied or derived from the config at creation) and every other number from `config`.

**Input frame** (one per fighter per tick): `{ moveX, moveY, aim, attack }`. `inputs` is an object keyed by fighter id; it is read as `inputs[fighter.id]`, so an array works too. A missing or `null` frame, and a missing or `null` `inputs`, mean "no movement, keep the aim, attack released". Other keys and other fields are ignored.

**Sanitising** (done by `step`): a `moveX` or `moveY` that is not a finite number becomes 0; if the move vector is longer than 1 it is divided by its length (no per-component clamp, and without overflow: a vector with a component larger than 1 in size is first divided by its larger component size, so `(1e308, 1e308)` still means a full diagonal step); an `aim` that is not a finite number keeps the fighter's previous aim, otherwise `aim = wrap(aim)`; `attack` is true only for `true` or `1`. `step` reads each field of a frame once.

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
  result: null | { winnerId: 0 | 1 | null, reason: 'ko' | 'draw' | 'time' | 'forfeit' },   // duel only; `step` sets ko and draw, the game server sets time and forfeit
}

Fighter = {
  id, classId, name,
  x, y,                                // position, wu
  vx, vy,                              // displacement of the last tick × tickRate, including knockback
  moving: false,                       // true on a tick with a non-zero own move vector
  aim,                                 // facing angle; equals swing.angle while the aim is locked
  health, maxHealth, baseDamage, armor,       // copied from the class at creation
  radius, moveSpeed, swingMoveFactor,         // copied from CONFIG.fighter at creation
  speedFactor: 1, windupTicks, swingTicks,    // 1, ticks(swing.windup), W + A + R for a player (2.6)
  isBot: false,
  alive: true,
  swing: { phase: 'ready', elapsed: 0, angle: 0, hitIds: [], count: 0 },   // count = swings started so far
  attackHeld: false,                   // attack value of the previous tick (for press detection)
  bufferLeft: 0,                       // ticks a buffered press remains
  knockback: null | { dirX, dirY, k, total, distance },   // k = index of the next displacement to apply
  flashLeft: 0, hitReactLeft: 0,
  lastHitAngle: 0,                     // direction of the last blow received (attacker → this fighter)
  defeatedAtTick: null,
}

Dummy = {
  id: 'dummy', x, y, radius,
  health, maxHealth, armor,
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
| `hit` | `attackerId`, `targetId`, `damage`, `targetHealth` (after the hit), `x`, `y` (the target's position), `angle` (direction attacker → target) |
| `defeat` | `id` |
| `dummyBroken` | none |
| `dummyReset` | none |
| `fight` (duel) | none: the countdown ended |
| `result` (duel) | `winnerId`, `reason` |

Within a tick, events are emitted in the order of 2.10: `dummyReset`, `fight`, `swing` (ascending id), `hit` (ascending attacker id), `defeat` (ascending id), `dummyBroken`, `result`.

### 6.3 `src/render/`: drawing contracts

All draw functions take a `CanvasRenderingContext2D` and draw in the current transform. They use only widely supported Canvas 2D calls (no `ctx.filter`), no DOM, no globals, no images, no text, no offscreen canvases, and no `Math.random` (use `Math.sin` of time or a hash of an index for stable detail). They must run unchanged in Node under `@napi-rs/canvas` (that is how pose sheets are rendered).

**`style.js`.** `export const STYLE`: the file itself is the contract. `STYLE.flash`, `STYLE.font`, `STYLE.palette.ui`, `STYLE.palette.damage`, `STYLE.palette.arena.meadow` (the page background) and `STYLE.anim` are fixed. The art may refine the other palette entries.

`STYLE.anim = { walkCycleDistance: 56, defeatTime: 0.9, dummyWobbleTime: 0.5, dummyBreakTime: 0.45, dummySpawnTime: 0.35 }` (wu and seconds), shared by the art and the client.

**`capybara.js`**

```js
drawFighter(ctx, classId, pose, opts = {})   // classId: 'knight' | 'barbarian'; opts = { shadow: true }
drawFighterShadow(ctx, pose)                 // only the soft ground shadow (the renderer draws all shadows first)
demoPose(anim, time, overrides = {})         // anim: 'idle' | 'walk' | 'swing' | 'hit' | 'defeat' → a looping pose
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
  defeat,          // 0 = standing … 1 = fully collapsed
  telegraph,       // 0 … 1 emphasis of a bot windup (phase 3); 0 for players
}
```

During the `active` phase the weapon visibly sweeps across the 90° arc centred on `swing.angle`; during `recover` it eases back to `aim`. Because `bounds.bottom` cannot exceed 60, the weapon of a swing aimed toward the bottom of the screen is drawn short of the rim of the hit arc (about two thirds of the reach); the swing arc on the ground (7.7) shows the true reach in every direction. While the aim turns, the hold of the weapon changes smoothly: no one-degree step of the aim moves the weapon by a jump (`tools/art-check.mjs` measures it), and the weapon is never drawn across the face. Missing pose fields default to a neutral idle (`facing` 1, `aim` 0, everything else 0 or null).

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
  armor,          // 0 or 5; 5 shows the armor props (7.4)
}
```

**`arena.js`** (world coordinates, origin at the arena centre)

```js
drawArenaBase(ctx, arena, view)      // static: the bank filling `view`, the water bed, the grass disc and its details
drawArenaWater(ctx, arena, time)     // animated: the water ring only; must be cheap (it runs every frame)
drawArenaShore(ctx, arena)           // static: details that overlap the water's edges (reeds, stones, lily pads);
                                     //   draws only inside the centre square of the stage (|x| ≤ 360 wu)
drawFence(ctx, arena, yFrom, yTo)    // fence parts whose ground y lies in [yFrom, yTo); must be cheap
```

`arena` is `CONFIG.arena`. `view` is `{ left, top, right, bottom }` in world coordinates. Each post and each rail has one ground y (a rail uses the larger ground y of its two posts). Consecutive bands draw exactly what `drawFence(ctx, arena, -Infinity, Infinity)` draws: no part twice, none missing.

**Draw order of a frame** (`renderer.js`):

1. the base layer (cached `drawArenaBase`),
2. `drawArenaWater` (live),
3. the shore layer (a separate cached `drawArenaShore`),
4. the ground pass: all shadows, then swing arcs,
5. entities (fighters and the dummy) sorted by interpolated ground y (ties: lower fighter id first, the dummy last), each drawn with `shadow: false` and interleaved with fence bands: `drawFence(−∞, y1)`, entity 1, `drawFence(y1, y2)`, entity 2, …, `drawFence(yLast, +∞)`,
6. world health bars,
7. sparks and floating damage numbers.

The base and shore layers are painted when the renderer is created, when the backing size changes, and when the browser restores a lost canvas (`contextrestored` on the game canvas or on a layer: after a GPU process restart every canvas comes back blank). The base layer's canvas is opaque (`alpha: false`), and the shore layer's canvas is only as wide as the centre square of the stage; both keep the copy cheap where the canvas is rasterised on the CPU.

### 6.4 `src/client/`: client contracts

**`stage.js`:** `STAGE = { width: 1280, height: 720 }`; `createStage(stageEl, canvas, uiRoot)` handles resizing and returns `{ scale, dpr, toWorld(clientX, clientY) → { x, y }, toClient(x, y) → { x, y }, applyWorldTransform(ctx), onResize(fn), checkSize() }` (`scale` and `dpr` are live values; `checkSize` is the window-size check described with the touch controls below).

**`input.js`:** `createInput(stage, canvas, playing)` → `{ frame(originX, originY, fallbackAim, target) → InputFrame, reset(), release(), destroy(), touch }`. `target` is `{ x, y }` in world units, the thing the fighter is fighting (the opponent online, the dummy in Training), or `null`; only touch mode uses it. `touch` is the touch controller of **`touch.js`** below. In touch mode `frame`, `reset` and `release` act on the touch controls; everything in the list below describes keys mode. `playing()` is true in Training, and online from the first snapshot of a round (the countdown included) until its `end` message or a connection error. It is false on the title, the class select and the queue, while an arena waits for its second player, and while a result or error panel is up.

- `frame` returns the current move vector, attack state and the aim from `(originX, originY)` to the mouse. If the mouse position is not known (the mouse has not moved since the last `reset()`), or is on the origin, the aim is `fallbackAim` (the fighter's current aim).
- **Press latch:** if a left mouse press or a Space keydown happened since the previous `frame()` call, that call returns `attack = true` even if the button was already released. A quick click is never lost.
- A swing starts only from a `mousedown` with button 0 on the arena, or from Space. The arena is the game canvas and the page background around the stage (the letterbox bands look like the bank and the aim follows the mouse there, so a click there must work too); a press on a UI panel or control is not on the arena. Mouse movement and release are tracked on `window`. If a mouse move arrives with the left button up while the game holds it down, the button is released (a lost `mouseup` heals itself).
- Space and arrow keys never scroll the page (`preventDefault`). While `playing()` is false a Space keydown on a focused control is left to the browser, so menu buttons keep their keyboard activation. Key repeat is ignored.
- **Nothing sticks.** Losing window focus, or the page becoming hidden, calls `release()`: it releases all keys, the button and the latch, and keeps the mouse position (it is still true). `reset()`, called on every screen change, does the same and also forgets the mouse position, so after Start the fighter keeps its spawn facing until the mouse moves. macOS sends no `keyup` for a key that is released while Cmd is down: a keydown or keyup of the Meta key therefore releases every key, and a key pressed while Meta is down is ignored.
- **No browser interference.** `contextmenu`, `selectstart` and `dragstart` are cancelled on `window`: no browser menu opens over the game (a menu would swallow the mouse release), nothing can be selected, and no native drag starts (a drag delivers no mouse move and no release). Two exceptions, in both input modes: none of the three is cancelled in the name field (it is edited like any text), and `contextmenu` and `selectstart` are not cancelled on the invite link, so that a player can always copy the link by hand (a long press on a phone, a selection or a right click on a computer) when the Copy button cannot reach the clipboard. The link is only on screen while an arena waits for its second player, when nothing is played. The page shell also sets `user-select: none` on `html` and `body`, with the `-webkit-` prefix that Safari needs.
- **Made-up mouse events.** After a tap a browser sends mouse events of its own making (`mousemove`, `mousedown`, `mouseup`, `click`). The three mouse handlers ignore, in either mode, a mouse event that the browser marks as made from a touch (`event.sourceCapabilities.firesTouchEvents`, where the browser says so) and every mouse event that arrives less than `TOUCH.ghostMouse` (1 s) after the last touch event. Such an event never moves the aim, never swings, never releases a held button and never changes the mode.
- **Double clicks.** After a `reset()`, a press on the arena that continues a click sequence (`event.detail > 1`) is the tail of the double click on the button that opened the screen, and must not swing: the first such press is always dropped, and later ones are dropped while less than 0.5 s have passed since the `reset()`. The first press that is accepted ends the rule until the next `reset()`, so a player who keeps clicking in place after Start swings from 0.5 s on. For the same reason `main.js` swallows, in the capture phase, a `click` with `detail > 1` that arrives within 0.5 s of a screen change, so a double click on a menu button never acts on the screen it opened.

**`touch.js`** (touch mode). The page is always in exactly one input mode, written to `document.documentElement.dataset.input` as `keys` or `touch`.

- **Mode.** The page starts in `touch` when `matchMedia('(hover: none) and (pointer: coarse)')` matches, else in `keys`. A switch releases everything the mode being left was holding: keys, the mouse button and the latch, or every tracked touch.
  - **To touch.** Every `touchstart` leads to touch mode. An arena touch switches at once. A touch that lands on a panel or a control switches as that tap ends: in the capture phase of the first `click` after it, or 400 ms after the finger lifts or is cancelled, whichever comes first (and at once if an arena touch starts in the meantime). The HUD is laid out differently in touch mode, and a control must not move away under the finger that is pressing it: the tap would land on something else.
  - **To keys.** A fresh `keydown` of a game key (W, A, S, D, an arrow or Space) outside the name field: not a repeat of a held key and not with Meta held, the two cases that the key rules above ignore. Or a `mousedown` on the arena that is not a made-up one (see "Made-up mouse events" above), with any button.
- **Arena touch.** A touch whose `touchstart` target is the game canvas, `document.body`, `document.documentElement` (the same places as the mouse rule) or an element of the touch layer (the stick or the swing button). A touch on a UI panel or control is never an arena touch; it is left alone and gives its normal click.
- **Game touch.** An arena touch that starts while `playing()` is true and the rotate prompt is not shown. `touchstart` is listened to with `{ passive: false }`, and `preventDefault()` is called on the `touchstart` of every game touch and on the later `touchmove` and `touchend` of the touches it tracks, so the browser neither scrolls nor zooms and sends no made-up mouse events or click for them. It is called only on an event that is cancelable (a `touchcancel` never is, and Chrome delivers a `touchstart` as not cancelable while the page is busy); the game handles such a touch all the same, and the made-up mouse events that may follow it are ignored by the mode rule above. No other touch is prevented.
- **The two halves.** A game touch with `clientX < innerWidth / 2` is a stick touch; any other game touch is a swing touch.
- **Move stick.** One touch at a time: the first stick touch while none is tracked. Further touches on the left half are ignored until it ends.
  - The stick's **origin** is the point where the thumb came down. It is never moved to fit the window: a thumb that lands at the very edge of the screen must not walk before it moves.
  - `offset` = finger − origin. When `|offset|` is larger than `travel`, the origin is dragged along by the excess, so `|offset|` never stays above `travel` and a thumb that drifts keeps control.
  - Drawing: the ring is drawn centred on the origin, pushed inside the window where ring or knob would stick out (its drawn centre at least `travel + knob / 2 + 8` px, 78 px, from every edge; in a window too small for that, in the middle), and the knob is drawn at the ring's drawn centre plus `offset`. The knob therefore sits in the middle of its ring until the thumb moves, wherever the thumb landed, and never leaves the window. The drawing is worked out from the origin and the current window size every time it is read, so it stays inside a window that changes size under a thumb that is down; the origin, the offset and the movement do not change with the window.
  - `|offset| < deadZone`: no movement (`moveX = moveY = 0`). Otherwise `(moveX, moveY) = offset / |offset|`: a unit vector in any direction, so the fighter always walks at full speed. Screen down is world +y, as for the keys.
  - `touchend` or `touchcancel` of that touch stops the movement and puts the ring back at its rest place.
- **Swing.** `attack` is true while at least one swing touch is down. Every swing `touchstart` also sets the press latch of the mouse rule: a tap that begins and ends between two frames still gives one frame with `attack = true`.
- **Tap guard.** A swing touch that starts less than 0.4 s after a `reset()` is ignored: it is the second tap of a double tap on the button that opened the screen.
- **Second-finger taps.** Browsers send no `click` for a tap made while another finger is on the screen, so a player who keeps a thumb on the stick could not tap the armor toggle, Menu or Leave. In touch mode `touch.js` completes such a tap itself. A touch qualifies when it is not a game touch, its `touchstart` target is inside a `button` that is not disabled, another finger was on the screen at some moment between its start and its end, it never moved more than `tapSlop` (10 px) from where it started, it was not cancelled, and it ends over the same button (`document.elementFromPoint`) with the button still enabled and connected. Then `preventDefault()` is called on that `touchend` (when cancelable) and the button's `click()` is called once. A trusted `click` that still arrives within 700 ms and 30 px of such a tap is swallowed in the capture phase, so no tap acts twice. A tap with one finger alone is left to the browser as before.
- **Aim.** In touch mode the aim is the direction from `(originX, originY)` to `target`. Without a target, or with the target on the origin, it is `fallbackAim`. The mouse position is not used.
- **Nothing sticks.** `release()` (window blur, page hidden, the rotate prompt appearing, leaving touch mode, the end of a fight, a connection error) and `reset()` (every screen change and every round start) forget every tracked touch: the stick stops, the swing ends, the latch clears. A finger that is still down afterwards does nothing until it is lifted and put down again, exactly as a held key does nothing after `reset()`.
- **Rotate prompt.** Shown in touch mode while `innerHeight > innerWidth` and `innerWidth < 600` (a phone held upright; a tablet is wide enough to play either way). It covers the whole window on every screen, takes every tap, and reads "Turn your phone sideways to play" and, smaller, below it: "Screen not turning? Switch off rotation lock, or open this page in Safari or Chrome." (a phone with rotation lock on, or an app's built-in browser that never turns, would otherwise be stuck). It is re-evaluated on `resize` and `orientationchange`, on every mode switch and by the window-size check below. While it is shown the client does not send the automatic `ready` of 9.2 (`controls.rotate` is true). Browsers do not agree on the order in which they report a turn of the phone and a return to the page, so this rule is built from states and not from events. First, the check that decides about `ready` runs the window-size check below before it reads the prompt: it sees the window as it is now, not as the last `resize` left it. Second, a `ready` that the prompt held back stays owed: the online module remembers it, and `main.js` asks it on every frame drawn without the prompt to send what is owed (`online.recheck()`, which does nothing when nothing is owed). No order of `resize`, `visibilitychange`, `room` messages and frames can therefore start a countdown behind the prompt that the window size already calls for, or leave both players waiting.
- **Window size.** Some phone browsers report the old size in the `resize` event that follows a rotation and send no second event. While the page is visible, `stage.js` therefore compares `innerWidth` and `innerHeight` every 500 ms, and on `orientationchange` and `pageshow`, with the size it last fitted the stage to; when they differ it dispatches a `resize` event on `window`, so the stage, the touch layer and the mouse position are all brought up to date by the code that already handles a resize. The same check is `stage.checkSize()`; the event is dispatched synchronously, so a caller reads the new layout as soon as it returns.
- **Page behaviour in touch mode.** A `gesturestart` event is cancelled (Safari's page pinch). When the name field loses the focus the window is scrolled back to `(0, 0)`, at once and again 350 ms later (iOS can leave the page shifted after the on-screen keyboard has closed). A `resize` scrolls it back too, except while the name field has the focus: the browser may have moved the page to keep the field in view above the keyboard.
- **Pure parts.** The arithmetic and the bookkeeping have no DOM, so they run under `node --test`:

```js
TOUCH = { ring: 112, knob: 52, travel: 44, deadZone: 10, stickInset: 84, button: 96, buttonInset: 76,
          phoneWidth: 600, tapGuard: 0.4, ghostMouse: 1.0, tapSlop: 10 }   // CSS px and seconds; UI numbers, not gameplay numbers
stickVector(dx, dy, deadZone = TOUCH.deadZone) → { moveX, moveY }        // zeros inside the dead zone, else a unit vector
dragRing(origin, finger, travel = TOUCH.travel) → { x, y }               // the origin after it has followed the finger
clampRing(point, width, height, inset = TOUCH.travel + TOUCH.knob / 2 + 8) → { x, y }   // where a ring centred on `point` is drawn: at least `inset` from every edge
wantsRotate(mode, width, height) → boolean
createTouchTracker({ width, height, now = () => performance.now() }) → tracker
tracker.start(id, x, y) → 'stick' | 'swing' | null     // what the touch became; null = not taken (second stick touch, tap guard)
tracker.move(id, x, y), tracker.end(id)                // unknown ids are ignored
tracker.release(), tracker.reset()                     // reset = release + start of the tap guard
tracker.resize(width, height)
tracker.frame(originX, originY, fallbackAim, target) → InputFrame        // consumes the press latch
tracker.stick → { active, x, y, knobX, knobY, moveX, moveY }             // the ring's and the knob's centres as drawn, client px; null positions while not active
tracker.swing → { held }
```

- **The layer.** `touch.js` builds its elements once and appends them to `document.body` after `#stage`: `#touch` (`data-testid="touch-layer"`, `aria-hidden="true"`, `position: fixed`, the whole window, itself `pointer-events: none`) holding the stick (`touch-stick`, with the knob `touch-knob` inside) and the swing button (`touch-swing`, with `data-weapon` `sword` or `mace` for the class in play and `data-held` `true` or `false`), both `pointer-events: auto` so that a thumb on the picture always plays, whatever lies under it; and beside the layer the rotate prompt (`touch-rotate`, `role="status"`). `touch-layer` lacks the `hidden` attribute exactly when the mode is `touch`, `playing()` is true and the rotate prompt is not shown (it follows `playing()` within one rendered frame); `touch-rotate` lacks it exactly when the rotate rule holds. `touch.css` styles these elements and nothing else; their sizes are CSS px from `TOUCH` and do not scale with the stage (a thumb does not shrink with the window). Rest places: the stick's centre is `stickInset` (84 px) from the left and the bottom edge of the window, the swing button's centre `buttonInset` (76 px) from the right and the bottom edge. A safe-area inset (`env(safe-area-inset-*)`: a notch, the home bar) is not added to these distances; it only pushes a control in as far as is needed for the whole control to sit 8 px inside the safe edge: the distances are `max(stickInset, inset + ring / 2 + 8px)` and `max(buttonInset, inset + button / 2 + 8px)`. Adding the insets would lift the controls into the side panel on a short phone. The controller also has `rotate` (true while the rotate prompt is shown). Look: 7.8.
- **HUD in touch mode** (`ui.css`, every rule under `html[data-input="touch"] #ui`; nothing changes in keys mode):
  - The two controls hints (`controls-hint`, `duel-controls`) and the "Press T" hint are not displayed. That leaves the lower part of the left column free for the thumb.
  - The arena buttons `btn-change-class`, `btn-menu` and `btn-leave` are at least 72 px tall with text of 18 px or more.
  - The Training side panel is compact: smaller last-hit box and tiles, armor toggles at least 56 px tall, and its bottom edge at or above stage y 408. With that, in every landscape window at least 600 px wide and 300 px tall, with a bottom inset up to 24 px and side insets up to 24 px (44 px from 640 px of width, 62 px from 800 px), the stick and the swing button at rest overlap no panel and stay outside the arena circle. A smaller window still plays; where a control lies over a panel there, the control takes the touch.

**Pointer rule:** `#ui` and every screen container have `pointer-events: none`; only panels and controls have `pointer-events: auto`. A click on a UI control therefore never reaches the canvas and never swings. UI buttons give up focus after a click (`blur()`), so Space never re-activates them.

**Keys:** `screens.js` registers no keyboard listeners (buttons keep their native Enter and Space activation on menu screens). `main.js` owns one `keydown` listener that ignores `event.repeat`: Esc as in 4.1, and T in Training sets the dummy armor to the other option. T is matched by key position (`KeyT`) or by the letter t (other keyboard layouts), and never while Cmd, Ctrl or Alt is held.

**`screens.js`** (DOM, styled by `ui.css`):

```js
createUI(root, handlers) → ui      // root is the #ui element
ui.show(screen, params)            // 'title'       { modes: [{ id, label, blurb }] }      id: 'training' (later 'pvai', 'pvp')
                                   // 'classSelect' { modeId, classId }                     classId = the preselected class
                                   // 'training'    { classId }
ui.setTraining(view)               // view: { classId, playerName, playerHealth, playerMaxHealth,
                                   //         dummyName, dummyHealth, dummyMaxHealth, dummyArmor, dummyBroken,
                                   //         lastHit, totalDamage, hitCount }
ui.tick(timeSeconds)               // animates the canvases the UI owns (title art, class previews); called every frame
handlers = { onMode(modeId), onClass(classId), onStart(), onBack(), onDummyArmor(armor), onChangeClass(), onMenu() }
```

- `screens.js` may import `CONFIG` (class names, weapons, stats, armor options) and the art modules (for previews). It never reads the simulation state; the controller passes view data.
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
| `defeat` | `clamp((tick + alpha − defeatedAtTick) / ticks(STYLE.anim.defeatTime))`, 0 while alive |
| `telegraph` | the windup progress while `isBot` and the phase is `windup`, else 0 |
| Dummy `hit` | `clamp(1 − (tick + alpha − lastHitTick) / ticks(STYLE.anim.dummyWobbleTime))`, 0 if never hit |
| Dummy `broken` | while `broken`: `clamp((ticks(resetDelay) − resetLeft + alpha) / ticks(STYLE.anim.dummyBreakTime))`; else 0 |
| Dummy `spawn` | `clamp((tick + alpha − lastResetTick) / ticks(STYLE.anim.dummySpawnTime))`, 1 if never reset |
| Dummy `armor`, `flash`, `hitAngle` | `dummy.armor`, `clamp((flashLeft − alpha) / ticks(hit.flashTime))`, `lastHitAngle` |

Every progress value follows the render interpolation (`tick + alpha`, or a countdown minus `alpha`), like the swing pose, so these animations advance on every rendered frame and run smoothly on a 120 Hz display. `clamp` keeps a value in 0 … 1.

**`debug.js`:** exposes a read-only hook for tests and review:

```js
window.__capy = {
  version,               // string
  config,                // CONFIG
  screen(),              // 'title' | 'classSelect' | 'training' (the id last passed to ui.show)
  state(),               // deep copy of the simulation state, or null outside an arena
  events(),              // copies of the simulation events since the current state was created (the last 500)
  fx(),                  // { numbers: [{ value, x, y }] }: the floating damage numbers now on screen, world coordinates
  toWorld(clientX, clientY), toClient(x, y),
  perf(),                // { frames, fps, frameMsAvg, frameMsP95, workMsAvg, workMsP95 } since the last perfReset();
                         //   frames counts every frame, the other values cover at most the last 36,000 frames
  perfReset(),
}
```

`workMs` is the time of the whole frame callback: simulation steps, rendering, the HUD update and `ui.tick` (`performance.now()` around them). The hook keeps at most 36,000 samples, so its memory stays bounded however long the page is open.

**Online client** (`net.js`, `online.js`, and additions to the files above):

- `net.js` owns the one `new WebSocket(` of the page: the addresses of 9.1, sending and parsing messages, the ping timer (`net.pingInterval`, from `setInterval`, not from the frame loop), the round-trip time (the median of the last 5 pongs), and a test delay (`lag`, below). It knows nothing about screens.
- `online.js` is the arena controller: it owns a `net.js` connection and a predictor (9.3), turns `room`, `start`, `snap` and `end` into what is drawn, and gives `main.js` the same shape as the Training controller (`advance()`, `sample(time, alpha)`, `effects`, `view()`), so the frame loop treats both alike.
- **Name and class memory.** The name field and the chosen class are kept in `localStorage` (`capyduel.name`, `capyduel.class`), read at boot and written when they change. Storage that throws (private windows, some file pages) is ignored. The name is cleaned with `cleanName` as it is typed (the field never holds a character the server would drop) and limited to `net.maxNameLength`.
- **Typing a name must not play the game:** while the name field has the focus, key presses go to the field only (W, A, S, D, T, Space and the arrows type or move the caret, Esc leaves the field).
- **While waiting in an arena** the client draws the seated players from the `room` message: each at its spawn, idle, facing the centre, with its name tag. There is no simulation state yet and no movement.
- **Ready.** For the first fight of a pairing the client sends `ready` by itself, once three things hold together: it has a seat, the other seat is taken, and the player can see the arena: the page is visible (`document.visibilityState`) and the rotate prompt of 6.4 is not shown. If one of the two fails when the other player arrives, it sends `ready` as soon as both hold. A pairing ends when the other seat empties; the next player to take it starts a new pairing. For every later fight of the same pairing only the Rematch button sends `ready`.
- **Page title.** While the page is hidden and the other seat becomes taken, or a fight is waiting for this player, the document title changes to `Your friend is here! · Capy Duel`; it returns to `Capy Duel` when the page is visible.
- **Copy link** writes the invite link with `navigator.clipboard.writeText`, falling back to selecting the link text; the button reads "Copied!" for 2 s.
- **Errors.** A closed socket or an `error` message shows a panel with the reason in plain words and **Back to Menu**: `noRoom` "This arena has closed.", `full` "This arena is full.", `badVersion` "Please reload the page.", `idle` "The arena closed because nothing happened for a while.", a dropped connection "Connection lost."
- **Local player marker:** the local fighter stands on an accent-orange ring, and its name tag uses the accent colour (7.7).

**Test ids of the online screens** (in addition to 10.2):

- title: `btn-mode-friend`, `btn-mode-quick`.
- class select: `input-name` (the text field); `invite-banner` (present only for an invited player, with `data-status` `checking`, `open`, `full` or `closed`; its text names the host when the status is `open`).
- queue: `screen-queue`, `queue-status`, `btn-cancel-queue`, and after a timeout `btn-queue-retry`.
- arena: `screen-duel` (with `data-phase` `waiting`, `countdown`, `fight` or `result`); `hud-you-name`, `hud-you-health`, `hud-you-wins`, `hud-foe-name`, `hud-foe-health`, `hud-foe-wins` (health and wins are bare integers; the opponent's three read `–` while the seat is empty); `invite-panel`, `invite-link` (its text is the link), `btn-copy-link`; `duel-notice` (the waiting texts); `countdown` (text `3`, `2`, `1`, then `Fight!` for 0.8 s; hidden otherwise); `fight-clock` (`m:ss`); `ping` (for example `34 ms`); `btn-leave`.
- result: `result-panel`; `result-title` with `data-value` `victory`, `defeat` or `draw`; `result-reason` with `data-value` `ko`, `draw`, `time` or `forfeit`; `next-class-knight`, `next-class-barbarian` (each with `aria-pressed`); `btn-rematch`; `rematch-status` (for example "Biscuit wants a rematch"); `btn-find-new` (Quick Match only); `btn-back-to-menu`.
- errors: `online-error` with `data-code`.

Exactly one of `screen-title`, `screen-class-select`, `screen-training`, `screen-queue` and `screen-duel` lacks the `hidden` attribute at any time. The result panel and the invite panel are parts of `screen-duel`.

**Debug hook additions** (`window.__capy`):

```js
screen()               // also 'queue' and 'duel'
state()                // in an online fight: a copy of the predicted state (what is drawn); null while waiting
events()               // in an online fight: the server's events since `start` (the last 500)
net()                  // null when no connection was ever opened, else
                       //   { status: 'connecting' | 'open' | 'closed', code, kind, phase, round, you, seats, link,
                       //     rtt, q, pending, errors: [the predictor's last 600 prediction errors],
                       //     lastError: null | { code, message } }
tags()                 // [{ id, text, x, y, local }]: the name tags drawn in the last frame, world coordinates
lag(ms)                // tests only: delays every message this page sends and receives by ms (0 turns it off)
touch()                // { mode: 'keys' | 'touch', visible, rotate,
                       //   stick: { active, x, y, knobX, knobY, moveX, moveY },   x, y: centre of the ring as drawn, client px (its rest place while not active)
                       //   swing: { held, x, y } }                                x, y: centre of the swing button, client px
                       //   The four positions are null while the layer is hidden. active, held, moveX and moveY are the tracker's values now;
                       //   the positions are those of the last rendered frame.
```

### 6.5 Page shell and build

- `index.template.html` body: `<div id="stage"><canvas id="world" data-testid="game-canvas"></canvas><div id="ui"></div></div>`. Its own `<style>` sets the page margin, overflow and background, `user-select: none` on `html` and `body` (with the `-webkit-` prefix), and the base positioning of `#stage`, `#world` and `#ui`. `main.js` calls `createStage(#stage, #world, #ui)` and `createUI(#ui, handlers)`.
- `tools/build.mjs` writes the page twice with identical bytes, `capy-duel-demo.html` and `dist/index.html`. The page shell carries a description and link-preview tags (`og:title`, `og:description`, `og:image` = `https://capyduel.com/og.jpg`, `og:url`, `twitter:card`); these are addresses for other sites to read, and the page itself loads none of them.
- `tools/build.mjs` bundles `src/client/main.js` with esbuild (`bundle`, `format: 'iife'`, `target: 'es2020'`, not minified) and fills four markers in the template: `%TITLE%`, `/*%FONT%*/` (an `@font-face` rule with the base64 font), `/*%CSS%*/` (the style sheets) and `/*%JS%*/` (the bundle). The font bytes come from the devDependency `@fontsource-variable/fredoka` (`files/fredoka-latin-wght-normal.woff2`, weights 300 to 700); a one-line credit goes into an HTML comment and the licence text travels inside the font data.
- `node tools/build.mjs --config <file> --out <file>` builds with a different config module in place of `src/config.js` (test D14c).
- At boot `main.js` waits for `document.fonts.load('600 16px Fredoka')` (at most 1 s) before the first canvas text is drawn.
- **Touch screens.** The viewport tag is `width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover` (no zoom when the name field takes the focus; the meadow reaches under a phone's notch). `html` and `body` carry `touch-action: none`, `overscroll-behavior: none`, `-webkit-touch-callout: none` and a transparent `-webkit-tap-highlight-color`, so the page never pans, zooms, bounces or shows a callout; taps on buttons and typing are not affected. The rest places of the touch controls keep clear of `env(safe-area-inset-*)` (6.4, "The layer"). The page needs `Object.hasOwn`, `structuredClone` and the canvas `roundRect` (Safari 16.4, Chrome 99, Firefox 112 or newer): a small script of its own, placed before the game's script and written in old syntax, shows the line "Capy Duel needs a newer browser. Please update this one, or open capyduel.com on another phone or computer." (`data-testid="old-browser"`) in place of the game when one of them is missing, hides `#stage` and sets `window.__capyOld`; `main.js` then does not boot.
- The `/*%CSS%*/` marker receives `ui.css` followed by `touch.css`.

---

## 7. Art direction

The game must look cute and beautiful: rounded shapes, warm colours, soft outlines, readable at small sizes.

### 7.1 Style rules

- **Shapes:** built from ellipses, rounded rectangles and smooth curves. No sharp corners except weapon tips and horn tips (slightly blunted).
- **Outlines:** every major shape has an outline in a darker shade of its own fill, never pure black. About 3 wu wide at scale 1 (`STYLE.outline`, one value for the fighters, the dummy and the fence), round joins and caps.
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
| Damage numbers (fixed) | 15 `#FF6B4A`, 10 `#FFB23E`, 5 `#FFE27A` |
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

A stationary wooden stick figure: a post planted in the ground, a crossbar for arms, a round head with a simple painted face. It must not look like an animal. With armor 5 it visibly wears armor props (for example a pot-lid shield on the crossbar and a small pot helmet), so the armor setting can be read in the arena.

### 7.5 Animation

| Animation | Who | Guidance |
|---|---|---|
| Idle | fighters | Slow breathing, an occasional ear flick and blink, cloth and plume sway. Loop about 2.4 s |
| Walk | fighters | Four short legs: the near forepaw carries the weapon and bobs with the stride, the other three step in an alternating gait. Body bob, secondary motion on cape, plume, pelt and necklace. One cycle per `STYLE.anim.walkCycleDistance` (56 wu) walked |
| Swing | fighters | Windup: weapon cocks back and the body leans away. The cocked weapon stays in view at every aim and never lies across the face: behind the head for level and upward swings, raised over the head or held forward for downward ones. Active: a fast sweep across the arc with a smear trail and a small lunge; the bright part of the trail stays inside the hit arc. Recover: an eased follow-through |
| Hit reaction | fighters | Recoil away from the blow with a squash, eyes squeezed shut, flash. Lasts `hit.reactTime` |
| Defeat | fighters | A wobble, then a topple onto the side or the back (belly and paws showing), weapon dropped, dazed spiral eyes. No part appears or vanishes between two ticks. `STYLE.anim.defeatTime` (0.9 s), then it holds |
| Dummy | dummy | Idle (still), hit wobble (damped, `dummyWobbleTime`), break (falls apart, `dummyBreakTime`), reset (pops back up, `dummySpawnTime`) |

### 7.6 Arena art

- Grass with soft patches, tufts and a few flowers, lighter in the middle. A quiet, low-contrast floor: fighters, the dummy and effects must stand out.
- A wooden fence of posts and rails around the grass, with a little height so it sits in the three-quarter world.
- A water ring with gentle animated ripples and highlights, and a few lily pads.
- A bank beyond the water (sand edge, meadow), fading toward the stage edges, and calm under the HUD regions of 7.7.

### 7.7 Effects and HUD

- **Floating damage number:** the damage as a number above the target, in the game font with a dark outline. It pops in, rises about 46 wu over 0.9 s and fades as one shape: outline and fill fade together, and the outline never shows through the fill (while it fades it is painted opaque into a scratch canvas on the same pixel grid and copied with the fade alpha; while it is opaque it is drawn directly, so it stays crisp). Its whole rise stays on the stage (near the top of the arena the start point is lowered). Colours as in 7.1.
- **Swing arc:** a soft crescent on the ground covering the hit arc: a faint preview during the windup (the aim is already locked) and full strength during the active phase, so the player sees where the swing hits. It is a ground effect: it is clipped to the grass disc and never tints the water or the shore.
- **Impact:** a small spark burst at the target (wood chips for the dummy).
- **World health bars:** above each fighter and above the dummy. Fill colour good above 50%, warn above 25%, bad below.
- **Top bars:** at the top of the screen, the local player on the left and the opponent or dummy on the right, each with a name and a numeric health value. The dummy's bar also shows its armor. In an arena each bar also shows the class and the fights won.
- **Name tag:** every fighter that has a name carries it as a small rounded plate just above its world health bar: the game font at weight 600, about 13 wu tall letters at scale 1, readable at game size. The opponent's plate is the panel colour with ink text; the local player's plate uses the accent colour, so a mirror match is never confusing. The tag follows the fighter and is drawn above every fighter and the fence. Near the top of the arena the tag and the bar slide down together so the tag stays on the stage. A floating damage number starts above the tag, not on it. In Training the tag appears only if the player entered a name.
- **Player marker (online):** the local player's fighter stands on an accent-orange ring on the ground.
- **Countdown:** large numerals `3`, `2`, `1` and then `Fight!` in the middle of the arena.
- **Fight clock:** the time left as `m:ss` in a small pill at the top centre of the stage. It is the one HUD element allowed inside the arena's x range, and it stays above y 48, over the water ring.
- **HUD regions** (stage coordinates): apart from the fight clock, the countdown and the result, invite and error panels (which sit in the middle on purpose), no UI element overlaps the arena circle, x 296 to 984. The left column is x 16 to 280 and the right column is x 1000 to 1264. The player's top bar is at the top of the left column; the opponent's or dummy's top bar is at the top of the right column; the Training side panel sits under it; buttons, the ping readout and the controls hint are in the left column. Title and class select are full-stage overlays above the live arena.
- No sound unless the owner asks for it.

### 7.8 Touch controls

Drawn in code (CSS and inline SVG), in the same warm style as the buttons. They sit in the corners, over the bank and the lower ends of the HUD columns, and at their rest places they cover neither a panel nor the arena circle in the windows that 6.4 names ("HUD in touch mode").

- **Move stick:** a round ring, 112 px across: the panel colour at about a third opacity with a 3 px outline in the line colour, and four small chevrons (up, right, down, left) as the hint. The knob, 52 px across, is a small orange button (the accent colour with its lighter top and darker rim) that follows the thumb up to 44 px from the centre. At rest the stick waits in the lower left corner (its centre 84 px from the left and the bottom edge; farther in where a notch or the home bar needs it, 6.4) at about half opacity; while a thumb is on it, it sits under the thumb at full strength (at a window edge the ring stays inside the window, 6.4).
- **Swing button:** a round orange button, 96 px across, in the lower right corner (its centre 76 px from the right and the bottom edge; farther in where a notch or the home bar needs it), with the weapon icon of the class in play (the sword or the mace of the HUD badges) at about 44 px. It is a picture of where to tap, not the only place: the whole right half swings. While a swing touch is down it looks pressed (`data-held="true"`: sunk by 3 px and a shade darker).
- **Rotate prompt:** the whole window in the meadow colour; in the middle a panel card with a small phone outline that turns from upright to sideways in a slow loop (no loop when the system asks for reduced motion) the line "Turn your phone sideways to play" at 20 px, and under it at 14 px, in a softer ink, "Screen not turning? Switch off rotation lock, or open this page in Safari or Chrome."
- The touch layer never shows in keys mode, on the menus, or while a result or waiting panel is up (`playing()` is false).

---

## 8. Modes

### 8.1 Training Arena (phase 2)

- Flow: Title → Training Arena → class select → arena. The class select screen shows both classes with their look, name, weapon and the three stats, and lets the player preview the five animations of each.
- The player's fighter spawns at `training.playerSpawn` facing the dummy.
- The dummy follows 2.9.
- **Side panel:** Last hit, Total damage, Hit count, and the dummy armor toggle (0 or 5). Before the first hit, Last hit shows a dash.
- **Top bars:** the player's health (always full in Training: nothing attacks the player) and the dummy's health and armor.
- Buttons: Change class (back to class select), Menu (back to title). Esc acts as Change class.
- A controls hint is always visible in keys mode (touch mode hides it, 6.4).
- The class select has a name field. A player who entered a name sees it on the top bar and as a name tag above their capybara (7.7); otherwise the top bar says `You` and there is no tag.
- All three damage numbers of the game are visible here: Knight against armor 0 shows 10, Knight against armor 5 shows 5, Barbarian against armor 0 shows 15, Barbarian against armor 5 shows 10.

### 8.2 PvAI Arena (phase 3)

- Flow: Title → PvAI Arena → class select (the player's class, and the bot's class: Random by default, or either class) → countdown → fight → result.
- The player is fighter 0 (the left spawn) and the bot is fighter 1. The controller picks a new seed for each fight.
- The bot follows 4.5 and the `bot` constants: slow walk, one swing about every 2 seconds, a 0.6 s windup that is clearly telegraphed (raised weapon, a warning mark, and the hit arc drawn on the ground while it winds up, clearly stronger than the faint preview of a player's swing), no dodging.
- Easy by design: a new player should win most first attempts.
- Result screen: Victory, Defeat or Draw, with Rematch (same classes) and Back to Menu.

### 8.3 Online PvP (phase 4)

Two ways into an online fight. Both end in the same arena and the same fight.

**Play a Friend**

1. Title → Play a Friend → class select (class and name) → **Open arena**.
2. The client opens a new arena on the game server and enters it. The player's capybara stands at the left spawn. An invite panel shows the arena's link (`https://capyduel.com/r/CODE`), a **Copy link** button and "Waiting for your friend…".
3. The friend opens the link. The page goes straight to the class select with an invitation banner that names the host ("Hazel invites you to a duel"). The friend picks a class, enters a name and presses **Enter arena**. If the arena is full or no longer exists, the banner says so and the Start button becomes **Open arena** (a new arena of the friend's own).
4. When both players are in the arena and both are ready (see the ready rule), the fight starts: a 3 s countdown, then "Fight!".
5. When the fight ends, a result panel shows Victory, Defeat or Draw, how it ended, the score between the two players, a class picker for the next fight, **Rematch** and **Back to Menu**. The next fight starts when both have pressed Rematch.
6. If a player leaves, the one who stays keeps the arena and its link: the invite panel comes back ("Your friend left. The link still works.") and a new guest can join.

**Quick Match**

1. Title → Quick Match → class select → **Find match** → the queue screen ("Looking for an opponent…", **Cancel**).
2. The player is paired with the next waiting player, first come first served. Mirror matches are allowed. Both enter a fresh arena, are ready at once, and the countdown starts.
3. Result panel as above, plus **Find new opponent** (leaves the arena and queues again).
4. A wait longer than `net.queueTimeout` ends with "Nobody else is looking for a match right now", **Try again** and **Back to Menu**.

**Rules of every online fight**

- The server is authoritative for positions, hits, health and the result. Clients send input frames only.
- A disconnect or a Leave during the countdown or the fight is a forfeit: the other player wins.
- **Time limit.** `duel.timeLimit` seconds after "Fight!" the fighter with more health wins (reason `time`); equal health is a draw.
- **Ready rule.** A player is ready for the first fight against a new opponent as soon as both are in the arena *and the player can see it* (the page is visible, and a phone is not showing the prompt to turn it sideways); for every later fight against the same opponent, when they press Rematch. A host who is in another tab sending the link is therefore not thrown into a countdown: the fight starts when they come back, and the guest sees "Waiting for Hazel to come back…" until then. The same holds for a phone that came back from the messages app still upright: the countdown waits until it is turned. A fight that is already running does not wait for anybody.
- **Leave.** The Leave button (and Esc) asks once more during the countdown and the fight ("Leave and forfeit?"); otherwise it leaves at once. Leaving returns to the title.
- **Names.** Guest display names only: no accounts, and the server stores nothing (no database, no cookie, no file). A player who entered no name is called `Capy-` and four digits. Every fighter carries its name as a tag (7.7).
- The game never fills a seat with a bot and never presents a local simulation as an online fight.
- Online fights are for two players; a third visitor to an arena's link is told the arena is full.

---

## 9. Network (phase 4)

The confirmed design. It replaces the proposal of phase 1 (one Node.js process with random matchmaking only) after the
owner chose Cloudflare and asked for link play.

### 9.1 Stack and addresses

- **Hosting:** one Cloudflare Worker, `capyduel`, on the owner's personal Cloudflare account, with the custom domains `capyduel.com` and `www.capyduel.com`. Static files come from `dist/`. `wrangler.jsonc` holds the whole configuration; `npx wrangler deploy` publishes it.
- **Durable Objects:** `Room`, one instance per arena code (`idFromName(code)`), and `Lobby`, a single instance (`idFromName('lobby')`). Both keep everything in memory, use the standard WebSocket API (`accept()`), and store nothing. Both classes are SQLite-backed in the migration (the Free plan requires it) although neither uses storage.
- **Requests:**

| Request | Handling |
|---|---|
| `GET /api/room/new` (WebSocket) | The Worker draws a random arena code (`makeCode`), and hands the socket to that code's `Room` as the opening connection. If the code is in use it draws again (up to 5 times) |
| `GET /api/room/<CODE>` (WebSocket) | Hands the socket to that code's `Room`. The code is normalised first (`normalizeCode`); a text that is no code is treated like an arena that does not exist |
| `GET /api/queue` (WebSocket) | Hands the socket to the `Lobby` |
| `GET /api/health` | `200`, JSON `{ "ok": true, "v": 1, "cv": 2 }` (`v` = protocol version, `cv` = `CONFIG.version`) |
| `GET /r/<anything>` | The game page: the same document as `/` |
| anything else | The static file of that path from `dist/`, or `404` |

  A request to one of the three WebSocket paths without `Upgrade: websocket` gets `426`.
- **Origins.** A WebSocket request is accepted when its `Origin` header is absent (tests and other non-browser clients), is `null` or starts with `file://` (the page opened from a file), is `capyduel.com` or `www.capyduel.com` (under `https`, and under `http`, which is how the local development server presents its own pages), or is an `http://localhost` or `http://127.0.0.1` origin on any port. Any other origin gets `403`.
- **Where the client connects.** `wss://` + the page's host when the page was loaded over https, `ws://` + host under http, and `wss://` + `CONFIG.net.host` when it was opened from a file. A `?server=<host[:port]>` parameter in the page address overrides the host (for tests; `ws://` for `localhost` and `127.0.0.1`, `wss://` otherwise).
- **Invite links** are `https://` + `CONFIG.net.host` + `/r/CODE` when the page runs from a file or on capyduel.com, and the page's own origin + `/r/CODE` anywhere else (a local test server). `parseInvite` reads the code from `/r/CODE` and also from `?room=CODE`.
- `src/net/protocol.js` holds what both sides share: `PROTOCOL_VERSION`, `PATHS`, `CLOSE`, `makeCode`, `normalizeCode`, `cleanName`, `guestName`, `parseInvite`, `inviteLink`, `packFrame`, `unpackFrame`.

### 9.2 The arena

An arena has a code, a kind (`friend` or `quick`), two seats (0 = the left spawn, 1 = the right), a phase (`open` or `fight`) and a count of fights started (`round`).

- **Connections.** A connection first only watches: on connect the server sends it the arena's `room` message, so the page can show who is waiting before the player joins. It takes a seat with `join`. An arena holds at most 4 connections; a fifth gets `error full`.
- **Seats.** `join` takes the lowest free seat. With both seats taken, `join` gets `error full`. A seat is freed when its connection closes or sends `leave`. Each seat has `name`, `classId`, `ready` and `wins`. When a seat is freed or taken, both seats' `wins` return to 0 and both `ready` flags are cleared.
- **Ready and start.** `ready` sets the sender's flag. When the phase is `open`, both seats are taken and both flags are set, the server starts a fight: it creates the state with `createDuel({ fighters: [seat 0, seat 1] as { classId, name }, countdown: duel.countdown })`, sets the phase to `fight`, clears both flags, adds 1 to `round`, sends `start` to both players and then the snapshot of tick 0.
- **Class.** `class` changes the sender's class for the next fight. It is ignored during a fight.
- **Every change** of a seat, a flag, a class or the phase sends a fresh `room` message to every connection of the arena.
- **Closing.** When its last connection is gone the arena closes at once and its code is free again. An arena in which no fight has run for `net.roomIdleTimeout` closes too: every connection gets `error idle`. An arena reserved by the queue that nobody has connected to after 15 s closes.

### 9.3 The fight

- **Server clock.** While a fight runs the server calls the arena's `tick(now)` at least once per 1/60 s. `tick` adds the time since the previous call (capped at 0.25 s) to an accumulator and runs one simulation step per 1/60 s accumulated. A late call catches up; no tick is skipped. The countdown lives in the simulation (2.10 step 3).
- **Inputs.** From `start` on, each client sends one input frame per client tick, numbered from 1 within the fight (9.4 `in`). The server keeps a queue per player of at most `net.inputQueueMax` frames (frames beyond that are dropped on arrival, oldest first) and consumes one per tick. If more than `net.inputQueueTarget` frames remain after consuming, it discards the oldest until that many remain; when a discarded frame had attack set, the next consumed frame is applied with `attack = true`, so a tap is never lost. When the queue is empty the server repeats the last consumed frame for at most `net.repeatMax` ticks, then passes no frame (the missing-frame rule of 6.2). Before the first frame it passes no frame.
- **Snapshots.** After every second tick (`tickRate / net.snapshotRate`), and always after the tick on which the fight ends, the server sends each player a `snap`: the two complete fighter records, the countdown, the time left, the events since the previous snapshot, and for the receiver the highest input number it has consumed or discarded (`ack`) and how many of the receiver's frames are still queued (`q`). It also carries the frame the server applied to each fighter on that tick (`in`).
- **Time limit.** The server counts `ticks(duel.timeLimit)` ticks from the tick of the `fight` event. When they are used up and no result is set, it sets `state.result` itself: `{ winnerId, reason: 'time' }` for the fighter with more health, or `{ winnerId: null, reason: 'draw' }`.
- **Forfeit.** From `start` until the fight has ended, a closed socket, a `leave`, or `net.timeout` seconds without any message from a seated player ends the fight: `state.result = { winnerId: the other seat, reason: 'forfeit' }`. If both go at once the fight just ends.
- **End.** On the tick that sets `state.result` (by the simulation, the time limit or a forfeit) the server adds 1 to the winner's `wins`, sends the final `snap`, then `end`, stops stepping and sets the phase to `open`. The first cause is final.

**Client prediction** (`src/net/predictor.js`, no DOM, so tests can run it against the arena rules without a browser). The client shows the fight at the moment its own newest input will take effect on the server. It does that by taking the newest snapshot and simulating forward with `predictStep` (6.2): its own fighter with the inputs the server has not consumed yet, the opponent with the last input the server reported for it.

- Each client tick: read the input frame, number it, remember it as pending, send it, and advance the predicted state by one `predictStep` with `{ [you]: frame, [foe]: foeFrame }`.
- `foeFrame` is the opponent's frame from the newest snapshot (`in[foe]`) for the first `net.extrapolationMax` predicted ticks after that snapshot, and after that a frame with no movement, attack released and the same aim.
- On each snapshot: (1) record the prediction error (below); (2) drop the pending frames numbered up to `ack`; (3) note where both fighters are drawn right now; (4) rebuild the predicted state from the snapshot and replay the remaining pending frames in order; (5) set each fighter's correction offset to "where it was drawn" minus "where it is predicted now", or to zero when that distance is more than `net.snapDistance`.
- A fighter is drawn at its predicted position plus its correction offset. Every client tick each offset is multiplied by `0.1 ** (1 / ticks(net.smoothTime))`, so a correction is blended away in about `net.smoothTime` instead of showing as a jump.
- **Never predicted:** hits, health, defeat and the result. `predictStep` applies none of them. Damage numbers, sparks and the health bars change only on what the server sent. The flash, the hit reaction and the knockback of a hit start when the snapshot that contains it arrives, and then run forward predicted like everything else.
- **Queue feedback.** The client keeps the last 10 values of `q`. When all 10 are 0 the server is consuming this player's frames as fast as they arrive and the next late frame would be missed: the client then runs one extra client tick at once (one more frame is read and sent) and clears the list.
- **Prediction error** of a snapshot: the distance between the snapshot's position of the client's own fighter and the position the client had predicted for that same tick. The predictor keeps the last 600 values for the debug hook.
- **The opponent's swing.** A swing of the opponent is first seen when it is already a few ticks old. The client does not jump the pose into the middle of the windup: it starts the windup pose at 0 and plays it faster, so that pose and truth meet when the windup ends. From the hit window on, the pose is the true one.
- **After `end`:** the client stops sending frames, sets the predicted state's `result` from `end`, and keeps calling `predictStep` with no frames, so the flash, the hit reaction and the defeat animation play out. The result panel shows `duel.resultDelay` after `end` (at once for a forfeit).
- **Hidden page.** `requestAnimationFrame` stops while the page is hidden. On hiding during a fight the client sends one frame with no movement and attack released, so its fighter stands still; when the page is visible again it drops its pending frames and rebuilds from the next snapshot. Pings come from a timer, not from the frame loop.

```js
// src/net/predictor.js
createPredictor({ you, config = CONFIG }) → p     // you = the client's seat, 0 or 1
p.reset(snap)          // the first snapshot of a fight, or the first after the page was hidden: no pending frames
p.snapshot(snap)       // a later snapshot: steps (1) to (5) above
p.tick(frame) → { s, packed } | null
                       // one client tick. frame = { moveX, moveY, aim, attack }: numbered, remembered and predicted;
                       //   returns its number and its packed form to send. frame = null (after finish): advances only
p.finish(result)       // after `end`: result = { winnerId, reason }
p.wantsExtraTick() → boolean                       // the queue feedback rule; true at most once per rule firing
p.state                // the predicted state, in the shape of 6.2 (mode 'duel')
p.offsets              // [{ x, y }, { x, y }], by seat
p.pending              // number of pending frames
p.errors               // the last 600 prediction errors, wu
```

### 9.4 Messages

JSON text frames, one object per frame, with the type in `t`. `PROTOCOL_VERSION` is 1.

**Arena socket, client → server**

| `t` | Fields | Meaning |
|---|---|---|
| `join` | `v` (protocol version), `cv` (`CONFIG.version`), `name`, `classId` | Take a seat. `name` may be empty |
| `ready` | none | Ready for the next fight |
| `class` | `classId` | Play the next fight as this class |
| `in` | `s` (number of the first frame), `f` (1 to 4 packed frames `[mx, my, aim, attack 0 or 1]`, numbered `s`, `s + 1`, …) | Input frames |
| `ping` | `c` (any number; the client's clock) | Liveness and latency |
| `leave` | none | Give up the seat (a forfeit during a fight). The client then closes the socket |

**Arena socket, server → client**

| `t` | Fields | Meaning |
|---|---|---|
| `room` | `code`, `kind` (`friend` or `quick`), `phase` (`open` or `fight`), `round`, `you` (the receiver's seat, or `null` while it only watches), `seats` (two entries, each `null` or `{ name, classId, ready, wins }`) | The arena as it is now. Sent on connect and after every change |
| `start` | `round`, `you`, `players` [{ `name`, `classId` } × 2] | A fight starts. Input numbers start again at 1. The snapshot of tick 0 follows |
| `snap` | `k` (tick), `ack`, `q`, `cd` (`countdownLeft`), `tl` (ticks of fighting left), `f` (the two complete `Fighter` records of 6.2, by seat), `in` (two entries: the packed frame applied to each fighter on tick `k`, or `null`), `ev` (the events of 6.2 for every tick since the previous snapshot, in order) | Authoritative state |
| `end` | `winner` (0, 1 or `null`), `reason` (`ko`, `draw`, `time`, `forfeit`), `wins` [seat 0, seat 1] | The fight is over |
| `pong` | `c` | Reply to `ping`, same `c` |
| `error` | `code`, `message` | Always followed by a close with code `CLOSE.error`. Codes: `badMessage`, `badVersion`, `rateLimited`, `full`, `noRoom`, `idle` |

A client builds its simulation state from a snapshot as `{ mode: 'duel', tick: k, fighters: f, dummy: null, stats: null, countdownLeft: cd, result: null }`.
Events ride inside snapshots; WebSocket delivery is ordered and reliable, so each event arrives exactly once.

**Queue socket.** Client → server: `queue` { `v`, `cv` } (first message), `ping` { `c` }. Closing the socket leaves the queue. Server → client: `queued` {}, `matched` { `code` } (the client then connects to that arena, joins and is ready), `pong`, `error` (codes `badMessage`, `badVersion`, `rateLimited`, `noMatch`). After `matched` the server closes the socket with code `CLOSE.done`.

### 9.5 Server rules

- **Validation.** A frame that is not text, is larger than `net.maxMessageBytes` bytes, is not a JSON object, has an unknown `t`, lacks a field or has a field of the wrong type gets `error badMessage` and the connection is closed. `classId` must be a key of `CONFIG.classes`. In `in`, `s` must be a whole number of at least 1 and every packed frame four finite numbers; the simulation's own sanitising (6.2) then clamps the values. Frames numbered at or below the last accepted number are ignored. A `join` whose `v` or `cv` differs from the server's gets `error badVersion` (the client shows "Please reload the page").
- **What is ignored, not punished:** `join` from a seated connection; `ready`, `class`, `in` and `leave` from a connection without a seat; `in` and `ready` outside the phase they belong to; `class` during a fight.
- **Rate limit.** A token bucket per connection, refilled at `net.rateLimit` messages per second with capacity `net.rateBurst`. A message that finds the bucket empty gets `error rateLimited` and the connection is closed.
- **Names.** `cleanName(name)`; an empty result becomes `guestName()`. If both seats would show the same name, the server leaves them as they are (the tags are told apart by the local player's marker).
- **Silence.** A seated player who sends nothing for `net.timeout` during a fight forfeits and is disconnected with `error idle`. Outside a fight any connection that sends nothing for `net.idleTimeout` is closed with `error idle`. (Browsers slow a hidden page's timers down to one wake-up a minute, so the limit outside a fight is long.)
- **Queue.** First in, first out. When a second player queues, the lobby reserves a fresh arena of kind `quick`, sends both `matched` with its code and closes both sockets. A player who is gone by then is skipped: the other one keeps waiting. A wait of `net.queueTimeout` ends with `error noMatch`.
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
room.tick(now)                 // at least every 1/60 s while room.fighting, at least twice a second otherwise
room.fighting                  // boolean
room.closed                    // true once the arena is closed for good
room.size                      // open connections

// server/lobby.js
createLobby({ config = CONFIG, send, close, openRoom }) → lobby      // openRoom(): Promise<code | null>
lobby.connect(id, now); lobby.message(id, text, now); lobby.disconnect(id, now); lobby.tick(now)
```

`now` is a millisecond clock that the caller passes in; the modules never read a clock or a timer themselves, so tests are deterministic.

---

## 10. Acceptance tests

A phase is done when every test of that phase passes on the build that is delivered.

- **unit:** `npm test` (Node, `node --test`), the simulation.
- **e2e:** `npm run e2e` (Playwright driving the built file in a real browser with real keyboard and mouse events, reading the DOM through `data-testid` and the game through `window.__capy`).
- **e2e, online** (phase 4): `npm run e2e:online` (two real browser pages duel through the local server of `npm run dev`; `--live` runs it against capyduel.com).
- **e2e, touch** (phase 5): `npm run e2e:touch` (an emulated phone, 874 × 402 CSS px with a touch screen, plays with real multi-touch input sent through the browser's input pipeline; its online tests use the same local server).
- **server** (phase 4): `npm run test:server` (`node --test "tests/server/*.test.js"`: the arena and queue rules with fake connections and a clock the test advances).
- **look:** the look review of 10.5.

E2e runs keep the page visible. The viewport is 1280 × 720, except in two checks of D18 that need another window: the letterbox check (a window that is not 16:9) and the pixel-grid check (several window sizes), and in the touch tests of 10.6, which name their own sizes. The touch rules that are defined in milliseconds (the tap guard, the made-up mouse window, the deferred mode switch) are tested in wall-clock time. Every timing assertion in an e2e test is made in simulation ticks read from the hook (`state().tick` and the `tick` of events), never in wall-clock time, except the work-time, frame-rate and frame-time limits of the performance test (D13, repeated in A9), which can only be wall-clock; waits are "until the tick reaches n", with a wall-clock timeout only as a failure guard.

### 10.1 Phase 1: Spec

| # | Test |
|---|---|
| S1 | `SPEC.md` covers rules, constants, state machines, file layout, network protocol, and acceptance tests per phase |
| S2 | The class table and the four damage values match the brief, with the two rows swapped as section 2.3 records |
| S3 | An independent review finds no contradiction between sections and no rule an implementer would have to guess |

### 10.2 Phase 2: Demo

**Test ids.** The UI provides these `data-testid` values:

- screens: `screen-title`, `screen-class-select`, `screen-training`. Exactly one of them lacks the `hidden` attribute at any time.
- title: `btn-mode-training` (one `btn-mode-<id>` per listed mode).
- class select: `card-knight`, `card-barbarian` (each with `aria-pressed="true|false"` for the selection), `btn-start`, `btn-back`. Inside each card: `class-name`, `class-weapon`, `class-health`, `class-damage`, `class-armor` (the text is the bare value, for example `Knight Capybara`, `Sword`, `100`, `10`, `5`), and the animation chips `preview-idle`, `preview-walk`, `preview-swing`, `preview-hit`, `preview-defeat` (the active chip has `aria-pressed="true"`). Chip ids are unique only inside their card.
- training: `stat-last-hit`, `stat-total-damage`, `stat-hit-count`, `hud-player-health`, `hud-dummy-health`, `hud-dummy-armor` (the text of each is the bare integer; labels and maximum values sit in sibling elements; `stat-last-hit` is `–`, U+2013, before the first hit), `hud-player-name`, `hud-dummy-name`, `toggle-armor-0`, `toggle-armor-5` (each with `aria-pressed`), `btn-change-class`, `btn-menu`, `controls-hint`.
- the game canvas: `game-canvas`.

| # | Kind | Test |
|---|---|---|
| D1 | e2e | `capy-duel-demo.html` is one file. Opened by its `file://` URL with the browser offline, and played through the title, the class select and Training, the only request during the whole run is the document itself (`data:` URLs aside); there is no failed request, no console message of type error and no page error |
| D2 | e2e | Title → Training Arena → class select → arena works with the mouse. Change class, Menu, Back and Esc navigate as in 4.1. The title lists exactly the modes built so far (Training Arena, Play a Friend, Quick Match) |
| D3 | e2e | The class cards show name, weapon, Health 100, Base damage 10 (Knight) or 15 (Barbarian), Armor 5 (Knight) or 0 (Barbarian), exactly as in 2.3. Clicking a card selects it; the selection survives Change class |
| D4 | e2e | W, A, S, D and the arrow keys move the fighter: `hypot(vx, vy)` is 210 ± 0.01 in each of the 8 directions. Held toward the fence for 3 s, the fighter ends at `hypot(x, y) ≤ 244 + 1e-6`. Its distance to the dummy is never below `48 − 1e-6` |
| D5 | e2e | After a mouse move the fighter's `aim` is within 0.02 rad of the angle from the fighter to the mouse (except during windup and active). A quick left click starts one swing; so does a tap of Space. With either held for 3 s, consecutive `swing` events are exactly 36 ticks apart. A swing aimed away from the dummy produces no `hit`. No swing hits twice: there is at most one `hit` between two consecutive `swing` events, and `hitCount` never exceeds `swing.count` |
| D6 | e2e | Damage: Knight vs armor 0 = 10, Knight vs armor 5 = 5, Barbarian vs armor 0 = 15, Barbarian vs armor 5 = 10, read from `stat-last-hit` and from the `hit` events |
| D7 | e2e + look | Within 2 frames of each `hit` event `fx().numbers` holds an entry with the hit's damage near the dummy; the dummy's `flashLeft` is 7 after the hit tick and `lastHitTick` is the hit tick. The screenshot taken just after a hit shows the number, the flash and the wobble |
| D8 | e2e | Side panel: Last hit, Total damage and Hit count match the events after a scripted sequence of hits across both armor settings and across a dummy reset |
| D9 | e2e | The dummy starts at 100, breaks at 0, takes no hit while broken, and is back at 100 exactly 72 ticks after it broke. Its position never changes |
| D10 | e2e + look | `hud-dummy-health` tracks the dummy's health and `hud-player-health` stays 100. The screenshots show health bars above the fighter and the dummy and at the top of the screen |
| D11 | look | Both classes read as capybaras (7.2) and carry every element of 7.3. The dummy is a wooden stick figure (7.4). The arena shows grass, fence and water ring (7.6). No animal other than a capybara appears on any screen |
| D12 | look | Idle, walk, swing, hit reaction and defeat are animated for both classes (class select previews and pose sheets) |
| D13 | e2e | Performance in Chrome at 1280 × 720, device pixel ratio 2, over 600 frames of scripted play (moving and holding attack on the dummy): `workMsAvg ≤ 5` and `workMsP95 ≤ 10`, at least 55 frames per second and `frameMsP95 ≤ 25` (the work time is only the script side of a frame; the frame rate is what a player sees) |
| D14a | unit | Unit tests exist and pass for each rule: the four damage values (dummy and fighter pairs); the arc and reach limits; the first hit 9 ticks after the swing start; swing starts 36 ticks apart when held; the press buffer limit (8 ticks early works, 9 does not); aim lock; knockback total and curve; simultaneous hits and a draw; dummy break and reset 72 ticks apart; fence and body limits; input sanitising; determinism; plain JSON state |
| D14b | unit | For every tunable number used in phase 2, a test runs the simulation with a modified copy of the config and sees the behaviour follow it |
| D14c | e2e | A second bundle built with `tests/fixtures/alt-config.js` (different class stats, cooldown, dummy health and armor options) shows the altered values on the class cards, in the damage and swing spacing, and in the dummy's health: nothing in the client is a hard-coded copy |
| D15 | static | In the built file no `src`, `href`, `url()` or `@import` points at anything but a `data:` URI, and its two inline scripts (the old-browser check of 6.5 and the game) contain no `fetch(`, `XMLHttpRequest`, `EventSource`, `sendBeacon` or `import(`, and exactly one `new WebSocket(` (the online modes' connection, 9.1). (The SVG namespace string and the link-preview addresses in `<meta>` tags are not resource references) |
| D16 | e2e | On entering Training the fighter is at `training.playerSpawn` and `stat-last-hit` shows the dash. `controls-hint` is visible. T flips the dummy armor, as does each toggle, and neither changes the dummy's health, the statistics or `swing.count`. Clicking any UI control does not start a swing. No `hit` ever targets the player. Space and the arrow keys do not scroll the page |
| D17 | e2e | The navigation, one hit of each damage value, and D1 also pass in WebKit and Firefox |
| D18 | e2e | Input edge cases, in Chrome, WebKit and Firefox: a double click on a mode button keeps the preselected class, a double click on Start does not swing, and clicks that follow in place swing once half a second has passed; with the cursor resting after Start the fighter keeps its spawn aim until the mouse moves; a right click opens no browser menu and the next left click still swings; a key that was down when Cmd was pressed, or pressed under Cmd, does not stay held; T works by letter and by key position, and not with Cmd, Ctrl or Alt; Select All selects nothing, and a held press that is then dragged still releases; after the window loses focus the aim still follows the resting cursor; a click in a letterbox band swings and a click on a HUD control does not; the stage box and the backing store sit on the pixel grid at several window sizes |

### 10.3 Phase 3: PvAI

New test ids: `btn-mode-pvai`, `opponent-random`, `opponent-knight`, `opponent-barbarian`, `screen-duel`, `hud-opponent-health`, `hud-opponent-name`, `countdown`, `screen-result`, `result-title` (with `data-value` `victory`, `defeat` or `draw`), `btn-rematch`, `btn-back-to-menu`.

| # | Kind | Test |
|---|---|---|
| A1 | e2e | The title lists Training Arena and PvAI Arena. Class select → countdown → fight → result works. Rematch and Back to Menu work |
| A2 | e2e | All four damage values are observed in real fights played with real keyboard and mouse events in the built file: player hits on the bot and bot hits on the player, one fight per pairing with the bot's class chosen explicitly |
| A3 | unit | Beyond `engageDistance` and outside its swing, the bot's move vector has length 1 and points at the player, and it moves `210 × 0.45 / 60` wu per tick; inside `engageDistance` its move vector is zero; it never has a component away from the player. While the player stays inside `swingDistance`, consecutive bot `swing` events are 108 to 132 ticks apart, and each bot `hit` comes 36 to 41 ticks after its `swing` |
| A4 | look | The bot's windup is clearly telegraphed and the telegraphed arc is where the hit lands |
| A5 | unit | For seeds 1 to 200 in each of the four pairings, a scripted naive player (each tick: move toward the bot, aim at the bot, attack held) wins by `ko` within 3600 ticks in at least 190 fights, with a mean of at least 50 health left. A player sending neutral input is defeated within 5400 ticks in all 200 |
| A6 | unit | Simultaneous defeat gives a draw. A defeated fighter cannot hit. No position changes and no swing starts before `fight`, which comes 180 ticks after `createDuel`. Two fighters walking into each other never come closer than 52 wu (away from the fence) |
| A7 | unit | A hit on a fighter away from the fence moves it 24 wu (± 0.01) along attacker → target over the next 9 ticks, sets `flashLeft` 7 and `hitReactLeft` 15, and leaves its swing phase unchanged |
| A8 | e2e + look | In a duel every hit shows a floating number (`fx().numbers`), the target flashes and is knocked back, health bars are shown above both fighters and at the top, and the defeat animation plays before the result screen. In a mirror match the player's fighter is marked (7.7) |
| A9 | e2e | Phase 2 tests still pass. Performance as D13 during a fight |

### 10.4 Phase 4: online PvP

Server tests (`npm run test:server`) drive `server/room.js` and `server/lobby.js` with fake connections and a clock that the test advances.

| # | Kind | Test |
|---|---|---|
| N1 | server | Arena: the opening connection gets `room` with two empty seats; `join` seats it in seat 0; a second connection sees that player in `room` before joining and gets seat 1; a third `join` gets `error full`; when the last connection closes, `room.closed` is true |
| N2 | server | Start rule: no fight starts until both seats are taken and both are ready; then `start`, the snapshot of tick 0, 180 ticks of countdown and `fight`. The flags are cleared by `start`. `class` changes the class of the next fight only, and is ignored during a fight |
| N3 | server | Authority: a client sending `mx = my = 1000`, extra fields and 240 frames per second for 2 s never moves more than `2 × 210 / 60` wu between two snapshots (knockback aside), and its `swing` events are at least 36 ticks apart |
| N4 | server | Full fights between two scripted clients, one per pairing, end with the right winner and show only the damage of 2.4 (Knight → Barbarian 10, Barbarian → Knight 10, Knight → Knight 5, Barbarian → Barbarian 15). The final `hit` and `defeat` arrive before `end`. `wins` counts up, and a rematch starts only when both are ready again |
| N5 | server | Forfeit: a close, a `leave`, and `net.timeout` of silence, each during the countdown and during the fight, give the other player `end` with `forfeit`; the seat is free again and the arena stays open for the one who stayed. Outside a fight a silent connection is closed only after `net.idleTimeout` |
| N6 | server | Time limit: two idle players get `end` with `draw` exactly `ticks(duel.timeLimit)` ticks after `fight`; with unequal health the healthier one wins with reason `time` |
| N7 | server | Malformed, oversized and unknown messages and a flood beyond `net.rateBurst` close only the offending connection, with the right `error`. A wrong `v` or `cv` gets `badVersion`. Names are cleaned, and an empty one becomes `Capy-` and four digits |
| N8 | server | Queue: two queued clients get `matched` with the same code, in order of arrival; a third waits; a client that closes while waiting is never matched; a wait of `net.queueTimeout` ends with `error noMatch` |
| N9 | server | Input queue: frames that arrive in bursts are each applied at most once and in order; a tap of attack inside a discarded frame still starts a swing; with no frames for more than `net.repeatMax` ticks the fighter stands still |
| N10 | unit | Protocol helpers: `makeCode`, `normalizeCode`, `cleanName`, `parseInvite`, frame packing |
| N11 | unit | Prediction without a browser: two predictors against `server/room.js` through a simulated network with 0, 60 and 150 ms of delay each way and 20 ms of jitter, scripted play (both walk to the centre and trade blows) through a whole fight. After `fight`, the prediction error is at most 30 wu in at least 95% of the snapshots; the predicted state never shows a health, a defeat or a result the server did not send |
| N12 | e2e | Local server (`npx wrangler dev`), two browser pages, real mouse and keyboard. Page A enters a name, opens an arena and reads the invite link. Page B opens the link, sees A's name in the banner, picks the other class, enters a name and enters the arena. Both pages show both name tags. The countdown runs and `Fight!` shows. Scripted play ends in a knockout. Both pages show the result with the same winner (Victory on one, Defeat on the other), and every floating number is a damage value of 2.4. Rematch on both starts a new countdown; a class picked on the result panel is the class of the next fight. Closing page B during a fight gives page A a win by forfeit and the invite panel again |
| N13 | e2e | Damage online: fights of Knight against Barbarian, Knight against Knight and Barbarian against Barbarian show 10 and 10, 5, and 15 in the server's `hit` events and as floating numbers |
| N14 | e2e | Quick Match: two pages press Find match and meet in the same arena and fight; a lone page can cancel the queue |
| N15 | e2e | The page opened from a file and pointed at the local server with `?server=` can open an arena and can join one |
| N16 | e2e | With 100 ms of test delay each way on both pages (`lag`), the fight of N12 completes and the prediction error is at most 30 wu in at least 95% of the snapshots after `fight` on each page |
| N17 | e2e | Typing a name with W, A, S, D, T and Space in it types those characters and does not move, swing or toggle anything. A hidden host page is not thrown into a countdown: the fight starts only when it is visible again |
| N18 | live | After deployment: `https://capyduel.com/` and `https://www.capyduel.com/` serve the page; `/api/health` answers; N12's flow passes against the live server with two fresh browser contexts; an invite link opens the class select with the banner |
| N18-quick | live | N14's flow passes against the live server |
| N18-file | live | The page opened from a file with no setting reaches `wss://capyduel.com`, opens an arena, shows the `https://capyduel.com/r/CODE` link, and a second file page joins and fights |
| N19 | e2e | Every phase 2 test still passes on the new build (D15 as revised) |
| N20 | e2e | Arena errors in plain words: the link of a closed arena and the link of a full arena lead to the class select with a banner that says so; Leave during a fight asks once ("Leave and forfeit?") and the second press forfeits |

### 10.5 Look review

**Inputs.** Pose sheets from `node tools/sheet.mjs all`: for each class the idle and walk frames, ten swing frames with the true hit arc drawn as a guide, the hit, flash and defeat frames, twelve aim directions, and a size sheet (scales 3.2, 1 and 0.5); the dummy in all states for armor 0 and 5; the arena empty, with the training set-up, and with fighters at the fence. Screenshots from the e2e run at 1280 × 720: the title, the class select (each animation chip), Training at rest, just after a hit, and with the dummy broken. Contract numbers, close-ups, a game-size sheet, the end of the windup at every aim and every tick of the defeat from `node tools/art-check.mjs`. Frame strips of the built game from `node tools/frames.mjs` (the browser clock is stepped one display frame at a time): idle, walk, a swing in four directions, the break and reset of the dummy, and the hit and defeat previews of the class cards, for both classes.

**Reviewers.** At least one reviewer that did not write the art.

**Pass rule.** A yes or no checklist: one line per element of 7.2 (five), 7.3 (five Knight and seven Barbarian elements), 7.4 (wood, stick figure, face, armor props), 7.6 (grass, fence, water, bank), one line per animation per class ("the frames differ visibly and show the motion of 7.5"), and "no animal other than a capybara". Every line must be yes. The filled checklist goes in the phase report.

---

### 10.6 Touch controls

Unit tests run the pure parts of `touch.js` under `node --test`. The e2e tests run in Chrome with phone emulation (a touch screen, `(hover: none) and (pointer: coarse)`, 874 × 402 CSS px unless stated) and send real multi-touch input through the browser's own input pipeline; one smoke test repeats the basics in WebKit with an iPhone profile.

| # | Kind | Test |
|---|---|---|
| U-T1 | unit | `stickVector`: zeros inside the dead zone; outside it a vector of length 1 (within 1e-12) in the finger's direction for 360 directions; the four axes are exact |
| U-T2 | unit | `dragRing`: the origin follows by exactly the excess over `travel`, never moves inside it and the argument is not changed (out to (200,100) from (100,100) → (156,100); back to (140,100) → no change; on to (100,100) → (144,100)). `clampRing`: a ring centred on any point is drawn at least 78 px from every edge, and in the middle of an axis shorter than 156 px |
| U-T3 | unit | `wantsRotate`: true only in touch mode, upright and narrower than 600 px |
| U-T4 | unit | Tracker halves: a touch left of the centre line becomes the stick, any other the swing; a second left touch is not taken while the first is down and is taken after it ended |
| U-T5 | unit | Tracker stick: movement is zero in the dead zone, a unit vector outside it, zero again after `end`; a far drag moves the origin; unknown ids are ignored. A thumb that lands at an edge or in a corner of the window gives no movement until it moves, its ring is drawn inside the window and its knob in the middle of the ring; after it moves, the knob is drawn at the ring's drawn centre plus the offset. A window that shrinks under a held stick keeps the movement and draws ring and knob inside the new window |
| U-T6 | unit | Tracker swing: `attack` is true while a swing touch is down; a tap that starts and ends between two `frame()` calls gives exactly one frame with `attack = true`; two fingers hold it until the last one lifts |
| U-T7 | unit | Tracker aim: toward the target; `fallbackAim` without a target or with the target on the origin |
| U-T8 | unit | `release()` and `reset()` forget every touch, and later moves and ends of those ids do nothing; a swing touch inside the tap guard after `reset()` is not taken, one after it is; a stick touch is taken at once |
| M1 | e2e | An upright phone (402 × 874) shows the rotate prompt, with both lines, on the title and in an arena, and a tap on the place of a button below it does nothing; turned sideways the prompt is gone and the page is in touch mode. Turning the phone upright with both thumbs down stops the fighter and the swing, and turning it back does not start them again until the thumbs are lifted and put down |
| M2 | e2e | The whole path by taps: title → Training Arena → class → Start. In the arena the touch layer is visible, the stick and the swing button are inside the window in their corners, and the two controls hints are not displayed. At 874 × 402, 844 × 390, 667 × 375, 667 × 325 and 640 × 304, and with safe-area insets at 874 × 350 (62 px each side, 21 px bottom), 640 × 328 (44 px, 21 px) and 640 × 304 (bottom 24 px), neither control overlaps a panel or the arena circle, and each sits at least 8 px inside the safe edges |
| M3 | e2e | The stick: dragging in 16 directions moves the fighter in that direction at `fighter.moveSpeed` (within 2%), the knob follows, and lifting the thumb or a cancelled touch stops the fighter within one tick. A thumb that lands at the edge of the window does not walk until it moves |
| M4 | e2e | The swing: one tap gives exactly one swing whose angle is the direction to the dummy; holding gives swings exactly one cooldown apart; next to the dummy every swing hits with the damage of 2.4, and the side panel counts it |
| M5 | e2e | Two thumbs: with the stick held, a tap on the right swings while the fighter keeps walking: tick by tick at `moveSpeed × swingMoveFactor` during the windup and the hit window and at `moveSpeed` before and after. With the stick still held, a tap of the other thumb on an armor toggle sets the armor, and one on Menu leaves the arena, each exactly once |
| M6 | e2e | Taps on the HUD work and play nothing: the armor toggles, Change class and Menu do their job; none of them swings or moves the fighter; a double tap on Start does not swing. No console error in the whole run (a touch that the browser reports as not cancelable must not be prevented) |
| M7 | e2e | Online, against the local server: a phone page opens an arena by taps, a second phone page joins through the link, and the host walks to the guest with the stick and wins by tapping; every hit is the damage of 2.4 for its attacker and target; both pages show the same hits and the same result; the result panel and Rematch work by taps. A host whose phone is upright when the guest arrives gets no countdown until it is turned sideways |
| M8 | e2e | A phone against a computer page (keyboard and mouse) in the same arena: both fight, both see the same result |
| M9 | e2e | Mode switches on a computer with a touch screen: a touch on the arena gives touch mode and its layer, a game key gives keys mode back and hides it; the made-up mouse events after a tap on a button do not leave touch mode. The first touch of a page in keys mode, on an armor toggle, sets the armor (the toggle does not move away under the finger). A repeat of a held key does not leave touch mode; a fresh key press does. A real mouse press on the arena is ignored less than 1 s after a touch and switches to keys mode after that |
| M10 | e2e | WebKit with an iPhone profile: the path of M2, the stick and a tap on the right work, and the run has no page error |
| M12 | e2e | A browser without `roundRect` (removed before the page loads) shows the old-browser line and no page error; an ordinary browser never shows it |
| M13 | e2e | Online, against the local server, the two orders in which a browser may report a host's return from another app (visibility and, where the order matters, the window size are simulated in the page). "Visible" before the new size: the window is already upright when the page becomes visible and no `resize` has said so: no countdown starts, the guest reads the waiting line, and the countdown starts once the window is sideways again, found by the size check alone. The sideways size between "visible" and the first frame, after the window had turned upright while the page was hidden: the countdown starts (nobody is left waiting) |
| M11 | e2e | Every test of 10.2 and 10.4 still passes on the new build: on a computer the page is in keys mode, the touch layer is hidden and nothing looks different |

What these tests cannot show, and what a person with a real phone must check: the stage size inside Safari's and Chrome's own bars, the on-screen keyboard over the name field, the notch side, the feel of the stick, and the frame rate on the phone.

## 11. Verification and reporting

Before a phase is reported as done:

1. Build the deliverable and run every automated test of the phase.
2. Play every mode of the phase in a real browser, with real keyboard and mouse events.
3. Confirm the damage values of 2.4 by hitting the dummy (Training), the other player (online, all four pairings) and the bot (phase 3).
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
| 4 | A hit's damage is the rule value even when the target has less health left | Keeps the four damage values visible on every hit, including the one that breaks the dummy |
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
| 21 | An online fight is decided on health after 120 s | Without a limit two idle players would hold an arena open. One number in the config. The owner confirmed it on 14 Dec 2026 |
| 22 | The first fight in an arena waits until both pages are visible | The host is usually in another tab or app sending the link when the guest arrives |
| 23 | Names are optional and show as a tag above the fighter | The owner asked for name tags on 14 Dec 2026 |
| 24 | Online PvP is built before the PvAI Arena | The owner's direction on 14 Dec 2026. The owner then dropped the PvAI Arena the same day |
| 25 | Touch controls are a move stick for the left thumb and a swing touch for the right, and the capybara faces its opponent by itself | The owner asked for touch controls on 14 Dec 2026. Two thumbs cannot move, aim and swing at once without a third control; facing the one opponent is what a player wants to aim at anyway, and the swing still has to be timed and in reach |
| 26 | The stick moves in any direction at full speed; the keys keep their eight directions | A stick that snaps to eight directions feels stuck under a thumb. The simulation and the server always took any direction; speed is the same for everyone |
| 27 | A phone plays in landscape and is asked to turn when upright; tablets play either way | The stage is 16:9: upright on a phone it would be a strip 226 px tall |
| 28 | The stick appears where the thumb lands and the whole right half swings | Nobody looks at their thumbs while fighting; fixed small targets get missed |
| 29 | The countdown of a first fight waits for a phone that is still upright | A host shares the link from the messages app, which is upright, and comes back to the prompt to turn the phone; the fight must not start behind it |
| 30 | A tap made while the other thumb rests on the stick is completed by the game | Browsers send no click for it, and a thumb on the stick is how the game is held |

**Notes carried to phase 3 and phase 4** (found by the phase 2 reviews; none can be reached in phase 2):

- `createDuel`: a countdown so long that `ticks(countdown)` is not a finite number (about 3 × 10^306 s) must be a `RangeError`; give the countdown an upper limit when the duel screen is specified.
- `createTraining()` and `createTraining(null)` (no options object at all) throw a `TypeError` while `createDuel()` throws a `RangeError`; name one error for both when the 6.2 contract is next opened.
- The bot's windup signal (`pose.telegraph`) is drawn but not yet shown by any screen: judge it in the phase 3 look review, at game size.

**Answered by the owner on 14 Dec 2026:** the 120 s limit stays (decision 21); no word filter for names in Quick Match; no PvAI Arena; touch controls are wanted (decisions 25 to 28).

**Open questions for the owner:**

1. **Sound:** should the game get sound effects?
2. **Cloudflare plan:** the personal account is on the Free plan, which allows about 8 hours of fighting a day across all players (100,000 Durable Object requests a day, incoming messages counted 20 to 1) and about 28 hours of open arenas a day. Beyond that the arenas stop until midnight UTC; the Workers Paid plan (5 USD a month) lifts it.
