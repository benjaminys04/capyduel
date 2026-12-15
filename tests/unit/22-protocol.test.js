// N10: shared wire and invite helpers (SPEC 9.1, 9.4, 9.5).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../../src/config.js';
import {
  PROTOCOL_VERSION, CODE_ALPHABET, cleanName, guestName, inviteLink, makeCode, normalizeCode, packFrame, parseInvite, unpackFrame,
} from '../../src/net/protocol.js';

test('N10 makeCode uses the supplied random source and unambiguous alphabet', () => {
  assert.equal(CODE_ALPHABET, 'ABCDEFGHJKMNPQRSTUVWXYZ23456789');
  const draws = [0, 1, 2, CODE_ALPHABET.length - 2, CODE_ALPHABET.length - 1];
  const code = makeCode(() => (draws.shift() + 0.5) / CODE_ALPHABET.length);
  assert.equal(code, 'ABC89');
  assert.equal(draws.length, 0);
  assert.equal(normalizeCode(code), code);
});

test('N10 normalizeCode trims and folds case, rejects lookalikes and wrong lengths', () => {
  assert.equal(normalizeCode(' abc23\n'), 'ABC23');
  for (const input of [null, 12345, ['ABCDE'], '', 'ABCD', 'ABCDEF', 'AB CD', 'ABCD!']) {
    assert.equal(normalizeCode(input), null);
  }
  for (const char of 'ilO01') assert.equal(normalizeCode('ABCD' + char), null);
});

test('N10 cleanName normalizes Unicode and retains only permitted characters', () => {
  assert.equal(cleanName("  🐾Jose\u0301    C._-O'Neil<>  "), "José C._-O'Neil");
  assert.equal(cleanName('  龙  山  ٢  '), '龙 山 ٢');
  assert.equal(cleanName(' 🌿 <>&/\n\t'), '');
  assert.equal(cleanName(123), '');
  const letter = '𐐀';
  assert.equal(cleanName(letter.repeat(20)), letter.repeat(CONFIG.net.maxNameLength));
});

test('N10 guestName produces four padded decimal digits', () => {
  assert.equal(guestName(() => 0), 'Capy-0000');
  assert.equal(guestName(() => 0.00019), 'Capy-0001');
  assert.equal(guestName(() => 0.99999), 'Capy-9999');
});

test('N10 invite links and parseInvite accept normalized paths and file query invites', () => {
  const link = inviteLink('https://capyduel.com', 'ABC23');
  assert.equal(link, 'https://capyduel.com/r/ABC23');
  assert.equal(parseInvite(new URL(link)), 'ABC23');
  assert.equal(parseInvite({ pathname: '/r/abc23/', search: '?room=XYZ45' }), 'ABC23');
  assert.equal(parseInvite({ search: '?test=1&room=xyZ45&other=2' }), 'XYZ45');
  // A code is plain letters and digits: an escaped text is not a code, and a broken escape must not throw.
  assert.equal(parseInvite({ pathname: '/r/%61bc23' }), null);
  assert.equal(parseInvite({ pathname: '/r/%' }), null);
  assert.equal(parseInvite({ search: '?room=%E0%A4%A' }), null);
  assert.equal(parseInvite({ pathname: '/r/ABC23/foo' }), null);
  assert.equal(parseInvite({ search: '?room=00000' }), null);
  assert.equal(parseInvite(), null);
});

test('N10 code, invite and name helpers respect a supplied config', () => {
  const config = structuredClone(CONFIG);
  config.net.codeLength = 3;
  config.net.maxNameLength = 4;
  assert.equal(makeCode(() => 0, config), 'AAA');
  assert.equal(normalizeCode('xyz', config), 'XYZ');
  assert.equal(parseInvite({ search: '?room=xyZ' }, config), 'XYZ');
  assert.equal(cleanName('Cal More', config), 'Cal');
});

test('K10 N10 frame packing preserves move and aim, sends numeric attack and decodes only 1 as true', () => {
  assert.equal(PROTOCOL_VERSION, 2);
  for (const attack of [true, false]) for (const roll of [true, false]) {
    const input = { moveX: -0.5, moveY: 1, aim: Math.PI, attack, roll };
    const packed = packFrame(input);
    assert.deepEqual(packed, [-0.5, 1, Math.PI, Number(attack), Number(roll)]);
    assert.deepEqual(unpackFrame(JSON.parse(JSON.stringify(packed))), input);
  }
  assert.deepEqual(unpackFrame([1000, 1000, 7, 2, -1]), { moveX: 1000, moveY: 1000, aim: 7, attack: false, roll: false });
});
