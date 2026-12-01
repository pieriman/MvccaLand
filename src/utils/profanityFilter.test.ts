import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHAT_RATE_LIMIT_MS,
  MAX_CHAT_LENGTH,
  PROFANITY_ALERT_MESSAGE,
  canSendChatNow,
  containsProfanity,
  filterIncomingChatText,
  generateFallbackNickname,
  validateChatMessage,
  validateNickname,
} from './profanityFilter';

test('profanityFilter blocks Italian/English profanity, leetspeak, symbols and spaced letters', () => {
  assert.equal(containsProfanity('cazzo'), true);
  assert.equal(containsProfanity('c a z z o'), true);
  assert.equal(containsProfanity('c.a.z.z.o'), true);
  assert.equal(containsProfanity('v@ff@ncul0'), true);
  assert.equal(containsProfanity('p0rc0 d10'), true);
  assert.equal(containsProfanity('m3rd4'), true);
  assert.equal(containsProfanity('5tr0nz0'), true);
  assert.equal(containsProfanity('caaaazzzoooo'), true);
  assert.equal(containsProfanity('f u c k'), true);
  assert.equal(containsProfanity('b1tch'), true);
});

test('profanityFilter allows clean Italian & museum/island messages without false positives', () => {
  assert.equal(containsProfanity('Ciao a tutti! Che bello il Museo!'), false);
  assert.equal(containsProfanity('Sfida a Go-Kart sulla pista di Chiusi?'), false);
  assert.equal(containsProfanity('Grafica tipografica risograph classica'), false);
  assert.equal(containsProfanity('Ascolta audio studio assai bello'), false);
  assert.equal(containsProfanity('Muu! Che brief assurdo!'), false);
});

test('validateChatMessage enforces length, empty check and humorous museum warning', () => {
  const blocked = validateChatMessage('v@ff@ncul0');
  assert.equal(blocked.ok, false);
  if (!blocked.ok) {
    assert.equal(blocked.reason, 'profanity');
    assert.equal(blocked.message, PROFANITY_ALERT_MESSAGE);
  }

  const tooLong = validateChatMessage('a'.repeat(MAX_CHAT_LENGTH + 1));
  assert.equal(tooLong.ok, false);
  if (!tooLong.ok) {
    assert.equal(tooLong.reason, 'too_long');
  }

  const clean = validateChatMessage('  Ciao!   Sali al Museo!  ');
  assert.deepEqual(clean, { ok: true, text: 'Ciao! Sali al Museo!' });
});

test('filterIncomingChatText moderates bad words received from remote clients', () => {
  assert.equal(filterIncomingChatText('p0rc0 d10').includes('moderato'), true);
  assert.equal(filterIncomingChatText('Sfida a Go-Kart?'), 'Sfida a Go-Kart?');
});

test('validateNickname blocks bad names and supports Creativo fallback', () => {
  assert.equal(generateFallbackNickname(42), 'Creativo #42');
  const emptyRes = validateNickname('   ', 'Creativo #42');
  assert.deepEqual(emptyRes, { ok: true, nickname: 'Creativo #42' });

  const badRes = validateNickname('Str0nz0', 'Creativo #42');
  assert.equal(badRes.ok, false);
  assert.equal(badRes.nickname, 'Creativo #42');

  const okRes = validateNickname('Giulia Riso');
  assert.deepEqual(okRes, { ok: true, nickname: 'Giulia Riso' });
});

test('canSendChatNow enforces 2 second rate limit', () => {
  assert.deepEqual(canSendChatNow(1000, 1500, CHAT_RATE_LIMIT_MS), {
    allowed: false,
    waitMs: 1500,
  });
  assert.deepEqual(canSendChatNow(1000, 3000, CHAT_RATE_LIMIT_MS), {
    allowed: true,
    waitMs: 0,
  });
});
