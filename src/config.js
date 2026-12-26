// The single gameplay config object (SPEC.md section 3).
// Every gameplay number lives here. Health, base damage and armor are LOCKED: do not change them without the
// owner's approval. The numbers under `kits` are how the two classes differ; they are tuned together (SPEC 2.14).
// Armor is a pool of points in front of health (SPEC 2.4): a hit takes armor first, and armor never comes back.

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

export const CONFIG = deepFreeze({
  version: 5,
  tickRate: 60, // simulation ticks per second

  arena: {
    grassRadius: 210, // wu, the island: grass up to the shore line
    waterWidth: 134, // wu, the water ring around the island
  },

  classes: {
    // LOCKED (swapped on the owner's word, 14 Dec 2026: the Knight has the armor, the Barbarian the damage;
    // on 16 Dec 2026 the owner made the armor 25 points on top of the health instead of 5 off every hit)
    knight: { id: 'knight', name: 'Knight Capybara', weapon: 'Sword', maxHealth: 100, baseDamage: 10, armor: 25 },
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
      swing: { windup: 0.2, active: 0.1, cooldown: 0.75, reach: 86, arcDegrees: 90, moveFactor: 1 },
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
    dps: { gap: 3.0 }, // s the dummy stands without being hit before a string of hits ends (the damage per second reading)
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
    wait: { min: 5, max: 8 }, // a search lasts this long, drawn evenly between the two, before the computer steps in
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
