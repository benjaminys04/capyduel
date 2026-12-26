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
