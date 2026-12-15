// The single gameplay config object (SPEC.md section 3).
// Every gameplay number lives here. Class stats are LOCKED: do not change them without the owner's approval.

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

export const CONFIG = deepFreeze({
  version: 2,
  tickRate: 60, // simulation ticks per second

  arena: {
    grassRadius: 270, // wu, fighting area radius = inner edge of the fence
    fenceWidth: 14, // wu, solid ring outside the grass
    waterWidth: 60, // wu, visual-only ring outside the fence
  },

  classes: {
    // LOCKED (swapped on the owner's word, 14 Dec 2026: the Knight has the armor, the Barbarian the damage)
    knight: { id: 'knight', name: 'Knight Capybara', weapon: 'Sword', maxHealth: 100, baseDamage: 10, armor: 5 },
    barbarian: { id: 'barbarian', name: 'Barbarian Capybara', weapon: 'Mace', maxHealth: 100, baseDamage: 15, armor: 0 },
  },

  fighter: {
    // identical for both classes
    radius: 26, // wu, body circle on the ground plane
    moveSpeed: 210, // wu per second
    swingMoveFactor: 0.5, // speed multiplier during windup and active
  },

  swing: {
    // identical for both classes
    windup: 0.15, // s before the hit window opens
    active: 0.1, // s the hit window stays open
    cooldown: 0.6, // s from a swing start to the next possible swing start
    reach: 86, // wu from the attacker's position
    arcDegrees: 90, // total arc width, centred on the aim
    inputBuffer: 0.15, // s an early attack press is remembered
  },

  hit: {
    knockbackDistance: 24, // wu
    knockbackTime: 0.15, // s
    flashTime: 0.12, // s
    reactTime: 0.25, // s, animation only
  },

  training: {
    playerSpawn: { x: -130, y: 0, aim: 0 },
    dummy: { x: 0, y: 0, radius: 22, maxHealth: 100, armorOptions: [0, 5], defaultArmor: 0, resetDelay: 1.2 },
  },

  duel: {
    // online fights (and the phase 3 bot fights)
    spawns: [
      { x: -150, y: 0, aim: 0 },
      { x: 150, y: 0, aim: Math.PI },
    ],
    countdown: 3.0, // s before "Fight!"
    resultDelay: 1.5, // s the client waits between the result and the result panel
    timeLimit: 120, // s of fighting before an online fight is decided on health
  },

  bot: {
    // phase 3, identical whatever class the bot plays
    moveSpeedFactor: 0.45, // the bot walks slowly
    swingInterval: 2.0, // s from one bot swing start to the next
    swingIntervalJitter: 0.2, // plus or minus s, from the seeded generator
    windup: 0.6, // s, telegraphed windup (replaces swing.windup for the bot)
    engageDistance: 70, // wu centre to centre: the bot stops walking inside this
    swingDistance: 100, // wu centre to centre: the bot may start a swing inside this
  },

  net: {
    // online play (SPEC section 9)
    host: 'capyduel.com', // the game server a page opened from a file talks to; also the host of invite links
    codeLength: 5, // characters in an arena code
    snapshotRate: 30, // snapshots per second
    inputQueueTarget: 2, // frames kept after each consume
    inputQueueMax: 6, // hard cap of buffered input frames per player
    repeatMax: 12, // ticks the last frame is repeated when the queue is empty
    extrapolationMax: 12, // ticks the client assumes the opponent keeps its last input
    snapDistance: 80, // wu: a larger correction is shown at once instead of being smoothed
    smoothTime: 0.1, // s over which a smaller correction is blended away
    pingInterval: 1.0, // s between client pings
    timeout: 5.0, // s of silence during a fight before the player forfeits
    idleTimeout: 150, // s of silence outside a fight before a connection is closed
    roomIdleTimeout: 900, // s an arena stays open without a fight
    queueTimeout: 180, // s a player may wait in the Quick Match queue
    rateLimit: 120, // messages per second (token bucket refill)
    rateBurst: 600, // token bucket capacity
    maxMessageBytes: 512, // a larger message is refused
    maxNameLength: 16,
  },
});
