// Shared by the game server and the client (SPEC.md section 9). No DOM and no Node APIs in here.
import { CONFIG } from '../config.js';

export const PROTOCOL_VERSION = 2;

// Arena codes avoid the look-alikes I, L, O, 0 and 1.
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const PATHS = Object.freeze({
  newRoom: '/api/room/new', // WebSocket: open a new arena
  room: '/api/room/', // WebSocket: + code, connect to an arena
  queue: '/api/queue', // WebSocket: Quick Match queue
  health: '/api/health', // GET: { ok, v, cv }
  invite: '/r/', // page: + code, the invite link
});

// Close codes the server uses after an `error` message.
export const CLOSE = Object.freeze({ error: 4000, replaced: 4001, done: 4002 });

export function makeCode(random = Math.random, config = CONFIG) {
  let code = '';
  for (let i = 0; i < config.net.codeLength; i++) {
    code += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length) % CODE_ALPHABET.length];
  }
  return code;
}

// The code in canonical form (upper case), or null when the text is not a code.
export function normalizeCode(text, config = CONFIG) {
  if (typeof text !== 'string') return null;
  const code = text.trim().toUpperCase();
  if (code.length !== config.net.codeLength) return null;
  for (const char of code) if (!CODE_ALPHABET.includes(char)) return null;
  return code;
}

// A display name: letters and digits of any script, plus space _ . ' and -; at most maxNameLength characters.
// Returns '' when nothing usable is left; the caller picks the default.
export function cleanName(raw, config = CONFIG) {
  if (typeof raw !== 'string') return '';
  const kept = raw.normalize('NFC').replace(/[^\p{L}\p{N} _.'-]/gu, '').replace(/ +/g, ' ').trim();
  return Array.from(kept).slice(0, config.net.maxNameLength).join('').trim();
}

// The name given to a player who entered none.
export function guestName(random = Math.random) {
  return 'Capy-' + String(Math.floor(random() * 10000) % 10000).padStart(4, '0');
}

// The arena code of an invite address: /r/CODE, or ?room=CODE (which also works for a page opened from a file).
// A code is plain letters and digits, so nothing is percent-decoded: an escaped text is simply not a code.
export function parseInvite({ pathname = '', search = '' } = {}, config = CONFIG) {
  const path = /^\/r\/([^/?#]+)\/?$/i.exec(pathname);
  if (path) return normalizeCode(path[1], config);
  const query = /[?&]room=([^&#]+)/i.exec(search);
  return query ? normalizeCode(query[1], config) : null;
}

export function inviteLink(origin, code) {
  return `${origin}${PATHS.invite}${code}`;
}

// Input frames travel as [moveX, moveY, aim, attack 0 | 1, roll 0 | 1].
export function packFrame({ moveX, moveY, aim, attack, roll }) {
  return [moveX, moveY, aim, attack === true ? 1 : 0, roll === true ? 1 : 0];
}

export function unpackFrame(packed) {
  return { moveX: packed[0], moveY: packed[1], aim: packed[2], attack: packed[3] === 1, roll: packed[4] === 1 };
}
