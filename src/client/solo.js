// A Quick Match fight against the computer (SPEC.md 8.4). It is the same simulation as an online fight, run in
// this browser, and it answers to the same calls as the online controller, so the same screen shows it.
import { CONFIG } from '../config.js';
import { createDuel, step, ticks, timeResult } from '../core/sim.js';
import { cleanName, guestName } from '../net/protocol.js';
import { createOpponent } from '../bot/bot.js';
import { createAnimation } from './anim.js';
import { createEffects } from './fx.js';

const YOU = 0; // the player's seat; the computer has the other
const FOE = 1;
const explanations = {
  ko: 'Knockout', ringout: 'Knocked into the water', time: 'Time is up',
  level: 'Level when time ran out', both: 'Both fell at once',
};

export function createSolo({ input, debug, show, config = CONFIG, random = Math.random,
  now = () => performance.now(), blocked = () => false }) {
  const { computer, duel } = config;
  const classIds = Object.keys(config.classes);
  let level = computer.level.start; // how well the computer plays; it follows the player's results while the page is open
  let profile = null; // { classId, name }: null while no computer fight is on
  let seats, state, opponent, animation, limit, result, revealAt, confirmUntil, round;
  let effects = createEffects();

  function fight() {
    round++;
    result = null;
    confirmUntil = 0;
    // The class a player picked after the last fight is the class of this one.
    seats[YOU].classId = profile.classId;
    state = createDuel({ fighters: seats.map(({ name, classId }) => ({ name, classId })), countdown: duel.countdown }, config);
    limit = state.countdownLeft + ticks(duel.timeLimit, config);
    opponent = createOpponent(state, FOE, { level, seed: Math.floor(random() * 0x100000000), config });
    animation = createAnimation(state, { you: YOU });
    effects = createEffects();
    input.reset();
    debug.clearEvents();
  }

  // A new opponent: the computer takes one of the classes at random. `player` is the caller's own record of the
  // player: a class picked for the next fight is written into it.
  function start(player) {
    profile = player;
    round = 0;
    seats = [
      { name: cleanName(player.name, config) || guestName(random), classId: player.classId, wins: 0, ready: false },
      { name: computer.name, classId: classIds[Math.floor(random() * classIds.length) % classIds.length], wins: 0, ready: true },
    ];
    fight();
  }

  function close() {
    profile = state = opponent = animation = result = null;
  }

  function end() {
    const { winnerId, reason } = state.result;
    if (winnerId !== null) seats[winnerId].wins++;
    // The next fight is a little harder after a win and a little easier after a loss.
    const change = winnerId === YOU ? 1 : winnerId === FOE ? -1 : 0;
    level = Math.min(computer.level.max, Math.max(computer.level.min, level + change));
    const outcome = winnerId === null ? 'draw' : winnerId === YOU ? 'victory' : 'defeat';
    const draw = state.fighters[FOE].alive ? explanations.level : explanations.both;
    result = {
      outcome, reason, explanation: reason === 'draw' ? draw : explanations[reason],
      score: `You ${seats[YOU].wins} – ${seats[FOE].wins} ${seats[FOE].name}`,
    };
    revealAt = now() + duel.resultDelay * 1000;
    confirmUntil = 0;
    input.release();
  }

  // One tick. Nothing moves while the page asks the player to turn the phone.
  function advance() {
    if (!state || blocked()) return;
    let events;
    if (result) {
      events = step(state, null, config);
    } else {
      const me = state.fighters[YOU];
      const frame = input.frame(me.x, me.y, me.aim, state.fighters[FOE]);
      events = step(state, [frame, opponent.frame()], config);
      if (!state.result && state.tick >= limit) state.result = timeResult(state.fighters);
      if (state.result) end();
    }
    animation.advance();
    effects.advance(events, state.fighters);
    debug.record(events);
  }

  function phase() {
    if (result && now() >= revealAt) return 'result';
    return state.countdownLeft > 0 ? 'countdown' : 'fight';
  }

  function seat(id) {
    const player = seats[id];
    const fighter = state.fighters[id];
    // After a fight the player may pick another class for the next one. The armor of the finished fight belongs
    // to the class that fought, so it is shown only while that is still the class of the seat.
    const classId = id === YOU ? profile.classId : player.classId;
    const worn = fighter.classId === classId;
    return {
      ...player, classId, health: fighter.health, maxHealth: fighter.maxHealth,
      armor: worn ? fighter.armor : 0, maxArmor: worn ? fighter.maxArmor : 0,
    };
  }

  function view() {
    const current = phase();
    const cd = state.countdownLeft;
    const fresh = current === 'fight' && !result && state.tick < ticks(duel.countdown, config) + ticks(0.8, config);
    const left = Math.max(0, limit - state.tick - cd);
    return {
      kind: 'quick', computer: true, phase: current, me: seat(YOU), foe: seat(FOE), classId: profile.classId,
      rtt: null, ended: Boolean(result), notice: '', link: null,
      countdown: result ? '' : cd ? String(Math.ceil(cd / config.tickRate)) : fresh ? 'Fight!' : '',
      seconds: Math.ceil(left / config.tickRate), confirm: confirmUntil > now(),
      result: current === 'result' ? result : null, rematch: '', readySent: false,
      findNew: current === 'result', error: null,
    };
  }

  function inspect() {
    return {
      status: 'computer', computer: true, level, code: null, kind: 'quick', phase: phase(), round, you: YOU,
      seats: [seat(YOU), seat(FOE)], link: null, rtt: null, q: 0, pending: 0, errors: [], lastError: null,
    };
  }

  // Leaving in the middle of a fight asks once more, as it does online.
  function leave() {
    if (!result && now() >= confirmUntil) {
      confirmUntil = now() + 3000;
      return;
    }
    show('title');
  }

  return {
    start, close, advance, view, inspect, leave,
    rematch() { if (result) fight(); },
    pick(classId) { if (result && Object.hasOwn(config.classes, classId)) profile.classId = classId; },
    sample(time, alpha) { return animation?.sample(time, alpha) ?? []; },
    get active() { return Boolean(profile); },
    get level() { return level; },
    get playing() { return Boolean(state && !result); },
    get state() { return state; },
    get effects() { return effects; },
  };
}
