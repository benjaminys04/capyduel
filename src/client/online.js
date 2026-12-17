import { CONFIG } from '../config.js';
import { createDuel, ticks } from '../core/sim.js';
import { PATHS, PROTOCOL_VERSION, inviteLink } from '../net/protocol.js';
import { createPredictor } from '../net/predictor.js';
import { createAnimation } from './anim.js';
import { createEffects } from './fx.js';
import { connect } from './net.js';

const versions = { v: PROTOCOL_VERSION, cv: CONFIG.version };
const reasons = {
  noRoom: 'This arena has closed.', full: 'This arena is full.', badVersion: 'Please reload the page.',
  idle: 'The arena closed because nothing happened for a while.', lost: 'Connection lost.',
  noMatch: 'Nobody else is looking for a match right now',
  rateLimited: 'Too many messages. Please try again.', badMessage: 'Please reload the page.',
};

export function createOnline({ input, debug, show, banner, notify, inviteOrigin, config = CONFIG, openSocket = connect,
  visible = () => document.visibilityState === 'visible', blocked = () => false, now = () => performance.now() }) {
  let socket, screen, invitation, inviteStatus, watching, joining, profile, kind;
  let room, you, paired, readySent, owed, friendLeft, lastError;
  let predictor, animation, result, effects = createEffects();
  let round, q, timeLeft, revealAt, confirmUntil, resuming;
  let batch, lastAttack, lastRoll;
  let latency = 0;

  function clearFight() {
    predictor = animation = result = null;
    effects = createEffects();
    q = confirmUntil = 0;
    timeLeft = ticks(CONFIG.duel.timeLimit);
    resuming = lastAttack = lastRoll = false;
    batch = null;
    debug.clearEvents();
  }

  function close() {
    if (socket?.status === 'open' && you != null && !lastError) socket.send({ t: 'leave' });
    socket?.close();
    notify(false);
  }

  function begin(nextKind, player) {
    close();
    clearFight();
    kind = nextKind;
    profile = player;
    lastError = room = you = invitation = null;
    round = 0;
    paired = readySent = owed = friendLeft = watching = joining = false;
  }

  function enter(id) {
    screen = id;
    show(id);
  }

  function setInvite(status, host) {
    inviteStatus = status;
    banner(status, host);
  }

  function opensNew() {
    return inviteStatus === 'full' || inviteStatus === 'closed';
  }

  function fail(code = 'lost', message) {
    owed = false;
    lastError = { code, message: reasons[code] || message || reasons.lost };
    input.release();
    socket.close();
    notify(false);
    if (watching && (code === 'noRoom' || code === 'full' || code === 'idle')) {
      setInvite(code === 'full' ? 'full' : 'closed');
    } else if (watching && code !== 'lost') {
      watching = false;
      enter('duel');
    } else if (watching) {
      // Enter arena can reconnect a watcher whose connection dropped while picking a class.
      setInvite('checking');
    }
  }

  function open(path) {
    socket?.close();
    lastError = null;
    const current = openSocket(path, {
      open() {
        if (socket === current && path === PATHS.queue) current.send({ t: 'queue', ...versions });
      },
      message(msg) {
        if (socket === current && !lastError) receive(msg);
      },
      close() { if (socket === current && !lastError) fail(); },
      error() { if (socket === current && !lastError) fail(); },
    }, () => latency);
    socket = current;
  }

  function watch(code) {
    begin('friend');
    invitation = code;
    screen = 'classSelect';
    watching = true;
    setInvite('checking');
    open(PATHS.room + code);
  }

  function join() {
    if (joining || you != null || !room || socket.status !== 'open') return;
    joining = true;
    socket.send({ t: 'join', ...versions, ...profile });
  }

  function start(mode, player) {
    if (mode === 'invited' && watching && !opensNew()) {
      profile = player;
      watching = false;
      if (socket.status === 'closed') {
        room = null;
        open(PATHS.room + invitation);
      } else join();
      enter('duel');
      return;
    }
    if (mode === 'quick') {
      begin('quick', player);
      open(PATHS.queue);
      enter('queue');
    } else {
      begin('friend', player);
      open(PATHS.newRoom);
      enter('duel');
    }
  }

  function ready() {
    if (readySent || you == null || !room.seats[1 - you] || room.phase !== 'open') return;
    readySent = true;
    socket.send({ t: 'ready' });
  }

  function checkReady() {
    const foe = you != null && room?.seats[1 - you];
    notify(Boolean(!visible() && foe && (!paired || (result && foe.ready && !readySent))));
    const wanted = Boolean(visible() && foe && !paired && !predictor);
    owed = wanted && blocked();
    if (wanted && !owed) ready();
  }

  function updateRoom(msg) {
    const hadFoe = you != null && room?.seats[1 - you];
    room = msg;
    kind = room.kind;
    round = room.round;
    you = room.you;
    if (watching) {
      const host = room.seats.find(Boolean);
      if (room.seats.every(Boolean)) setInvite('full');
      else if (host) setInvite('open', host.name);
      else setInvite('closed');
      return;
    }
    if (you == null) return join();
    const foe = room.seats[1 - you];
    if (!foe && hadFoe) {
      paired = readySent = owed = false;
      friendLeft = true;
    }
    if (foe && !hadFoe && !paired) {
      friendLeft = false;
      if (result) clearFight();
    }
    if (!predictor) {
      // Build only the idle draw records for occupied spawns. No waiting simulation runs.
      const idle = createDuel({ fighters: room.seats.map(seat => seat ?? room.seats[you]) }, config);
      idle.fighters = idle.fighters.filter(fighter => room.seats[fighter.id]);
      animation = createAnimation(idle, { you });
    }
    checkReady();
  }

  function beginRound(msg) {
    clearFight();
    paired = true;
    readySent = owed = false;
    round = msg.round;
    you = msg.you;
    input.reset();
    notify(false);
    animation = createAnimation(createDuel({ fighters: msg.players }, config), { you });
  }

  function snapshot(msg) {
    timeLeft = msg.tl;
    q = msg.q;
    if (!predictor || resuming || !visible()) {
      predictor ??= createPredictor({ you, config });
      predictor.reset(msg);
      animation = createAnimation(predictor.state, { you });
      resuming = false;
    } else {
      predictor.snapshot(msg);
    }
    animation.reconcile(predictor.state, predictor.offsets, msg);
    // Effects age in the frame loop, which stands still while the page is hidden: start none then (SPEC 9.3).
    if (visible()) effects.emit(msg.ev, msg.f);
    debug.record(msg.ev);
    if (visible() && predictor.wantsExtraTick()) sendInput(true);
  }

  function end(msg) {
    predictor.finish({ winnerId: msg.winner, reason: msg.reason });
    const foe = 1 - you;
    const opponent = predictor.state.fighters[foe];
    const outcome = msg.winner == null ? 'draw' : msg.winner === you ? 'victory' : 'defeat';
    const explanations = {
      ko: 'Knockout', ringout: 'Knocked into the water', time: 'Time is up', forfeit: 'Your opponent left',
      draw: opponent.alive ? 'Level when time ran out' : 'Both fell at once',
    };
    result = { outcome, reason: msg.reason, explanation: explanations[msg.reason],
      score: `You ${msg.wins[you]} – ${msg.wins[foe]} ${opponent.name}` };
    revealAt = now() + (msg.reason === 'forfeit' ? 0 : CONFIG.duel.resultDelay * 1000);
    batch = null;
    confirmUntil = 0;
    readySent = owed = false;
    input.release();
  }

  function receive(msg) {
    switch (msg.t) {
      case 'matched':
        open(PATHS.room + msg.code);
        enter('duel');
        break;
      case 'room': updateRoom(msg); break;
      case 'start': beginRound(msg); break;
      case 'snap': snapshot(msg); break;
      case 'end': end(msg); break;
      case 'error': fail(msg.code, msg.message); break;
    }
  }

  function sendInput(flush = false, neutral = false) {
    const me = predictor.state.fighters[you];
    const frame = neutral ? { moveX: 0, moveY: 0, aim: me.aim, attack: false, roll: false }
      : input.frame(me.x, me.y, me.aim, predictor.state.fighters[1 - you]);
    const { s, packed } = predictor.tick(frame);
    batch ??= { t: 'in', s, f: [] };
    batch.f.push(packed);
    if (flush || batch.f.length >= config.net.inputBatch || frame.attack !== lastAttack || frame.roll !== lastRoll) {
      socket.send(batch);
      batch = null;
    }
    lastAttack = frame.attack;
    lastRoll = frame.roll;
    animation.advance();
  }

  function recheck() {
    if (!owed || socket?.status !== 'open' || watching) return;
    checkReady();
  }

  function visibility() {
    if (socket?.status !== 'open' || watching) return;
    if (predictor && !result) {
      if (!visible()) sendInput(true, true);
      else resuming = true;
    }
    checkReady();
  }

  function advance() {
    if (!predictor || lastError) return;
    if (result) {
      predictor.tick(null);
      animation.advance();
    } else if (!resuming) sendInput();
    effects.advance([]);
  }

  function phase() {
    if (!predictor) return 'waiting';
    if (result && now() >= revealAt) return 'result';
    return predictor.state.countdownLeft > 0 ? 'countdown' : 'fight';
  }

  function seat(id) {
    const player = room?.seats[id];
    if (!player) return null;
    const fighter = predictor?.state.fighters[id];
    const { maxHealth, armor } = config.classes[player.classId];
    // After a fight a player may pick another class for the next one (SPEC 8.3). The armor of the finished fight
    // belongs to the class that fought, so it is shown only while that is still the class of the seat.
    const worn = fighter?.classId === player.classId;
    return {
      ...player, health: fighter?.health ?? maxHealth, maxHealth: fighter?.maxHealth ?? maxHealth,
      armor: fighter ? (worn ? fighter.armor : 0) : armor, maxArmor: fighter ? (worn ? fighter.maxArmor : 0) : armor,
    };
  }

  function view() {
    const me = seat(you);
    const foe = you == null ? null : seat(1 - you);
    const waiting = !me ? 'Connecting…' : foe ? `Waiting for ${foe.name} to come back…`
      : friendLeft ? 'Your friend left. The link still works.' : 'Waiting for your friend…';
    const rematch = readySent ? `Waiting for ${foe?.name}…` : foe?.ready ? `${foe.name} wants a rematch` : '';
    const cd = predictor?.state.countdownLeft;
    const current = phase();
    const fight = current === 'fight' && !result && predictor.state.tick < ticks(CONFIG.duel.countdown) + ticks(0.8);
    return {
      kind, phase: current, me, foe, classId: profile?.classId, rtt: socket.rtt, ended: Boolean(result),
      notice: kind === 'quick' && me && !foe ? (friendLeft ? 'Your opponent left.' : 'Waiting for your opponent…') : waiting,
      link: kind === 'friend' && me && !foe ? inviteLink(inviteOrigin, room.code) : null,
      countdown: result ? '' : cd ? String(Math.ceil(cd / CONFIG.tickRate)) : fight ? 'Fight!' : '',
      seconds: Math.ceil(timeLeft / CONFIG.tickRate), confirm: confirmUntil > now(),
      result: current === 'result' ? result : null, rematch, readySent,
      findNew: kind === 'quick' && (current === 'result' || friendLeft),
      error: lastError, retry: lastError?.code === 'noMatch',
    };
  }

  function inspect() {
    if (!socket) return null;
    return {
      status: socket.status, code: room?.code ?? invitation, kind, phase: screen === 'duel' ? phase() : screen,
      round, you, seats: room?.seats ?? [null, null],
      link: room && kind === 'friend' ? inviteLink(inviteOrigin, room.code) : null,
      rtt: socket.rtt, q, pending: predictor?.pending ?? 0, errors: predictor?.errors ?? [], lastError,
    };
  }

  function leave() {
    if (!lastError && !result && (predictor || room?.phase === 'fight' && you != null) && now() >= confirmUntil) {
      confirmUntil = now() + 3000;
      return;
    }
    show('title');
  }

  function pick(classId) {
    if (!result || lastError) return;
    profile.classId = classId;
    socket.send({ t: 'class', classId });
  }

  return {
    watch, opensNew, start, close, leave, visibility, recheck, advance, view, inspect, pick,
    rematch() { if (result && !lastError) ready(); },
    queue() { start('quick', profile); },
    lag(ms) { latency = Number.isFinite(ms) ? Math.max(0, ms) : 0; },
    sample(time, alpha) { return animation?.sample(time, alpha) ?? []; },
    get playing() { return Boolean(predictor && !result && !lastError); },
    get state() { return predictor?.state ?? null; },
    get effects() { return effects; },
  };
}
