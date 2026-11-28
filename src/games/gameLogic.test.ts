import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkGhigliottinaSolution,
  resolveWheelSegment,
  countLetterInPhrase,
  isRuotaSolved,
  evaluateChianinaThrow,
  evaluateSlotOutcome,
} from './gameLogic';
import { DEFAULT_CONFIG } from '../services/configService';

test('Ghigliottina validates solution case-insensitively and trimmed', () => {
  const round = DEFAULT_CONFIG.ghigliottinaRounds[0];
  assert.equal(checkGhigliottinaSolution(round, '  risograph  '), true);
  assert.equal(checkGhigliottinaSolution(round, 'Sbagliato'), false);
});

test('Ruota del Brief counts letters and detects solved phrase', () => {
  const phrase = { category: 'TEST', phrase: 'MUU CIAO' };
  assert.equal(countLetterInPhrase(phrase, 'u'), 2);
  assert.equal(countLetterInPhrase(phrase, 'z'), 0);
  const revealed = new Set(['M', 'U', 'C', 'I', 'A', 'O']);
  assert.equal(isRuotaSolved(phrase, revealed), true);
  assert.equal(isRuotaSolved(phrase, new Set(['M', 'U'])), false);
  const seg = resolveWheelSegment(0);
  assert.ok(seg.label.length > 0);
});

test('Corsa Chianine awards 3x boost on sweet spot', () => {
  const peak = evaluateChianinaThrow(0.8);
  assert.equal(peak.advance, 24);
  const miss = evaluateChianinaThrow(0.1);
  assert.equal(miss.advance, 2);
});

test('Slot Machine detects jackpot and pair', () => {
  assert.equal(evaluateSlotOutcome(['RISO', 'RISO', 'RISO']).won, true);
  assert.equal(evaluateSlotOutcome(['RISO', 'RISO', 'CMYK']).won, true);
  assert.equal(evaluateSlotOutcome(['RISO', 'CMYK', 'MUU']).won, false);
});
