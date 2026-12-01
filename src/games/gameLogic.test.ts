import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOWLING_BET_COST,
  CANS_BET_COST,
  CHIANINA_COWS,
  GHIGLIOTTINA_START_PRIZE,
  RUOTA_SEGMENTS,
  RUOTA_VOWEL_COST,
  SLOT_SPIN_COST,
  buildGhigliottinaPairChoice,
  calculateBowlingBallLaunch,
  calculateBowlingPayout,
  calculateCansBallLaunch,
  calculateCansPayout,
  calculateChianinePayout,
  calculateRuotaWinCoins,
  checkGhigliottinaSolution,
  computeBowlingScoreboard,
  countLetterInPhrase,
  evaluateChianinaThrow,
  evaluateSlotOutcome,
  formatBowlingRollMarks,
  ghigliottinaPrizeToCoins,
  halveGhigliottinaPrize,
  isBowlingFrameComplete,
  isRuotaConsonant,
  isRuotaSolved,
  isRuotaVowel,
  pickRandomChianine,
  resolveWheelPegIndex,
  resolveWheelSegment,
  shouldResetBowlingPinsForNextRoll,
} from './gameLogic';
import {
  OMNICHORD_EFFECT_PRESETS,
  buildOmnichordBank,
  buildWaveShaperCurve,
} from './omnichordChords';
import { DEFAULT_CONFIG } from '../services/configService';

test('Ghigliottina validates solution, randomizes pairs, and halves prize', () => {
  const round = DEFAULT_CONFIG.ghigliottinaRounds[0];
  assert.equal(checkGhigliottinaSolution(round, '  risograph  '), true);
  assert.equal(checkGhigliottinaSolution(round, 'Sbagliato'), false);

  assert.equal(halveGhigliottinaPrize(GHIGLIOTTINA_START_PRIZE), 5000);
  assert.equal(halveGhigliottinaPrize(5000), 2500);
  assert.equal(ghigliottinaPrizeToCoins(10000), 100);
  assert.equal(ghigliottinaPrizeToCoins(5000), 50);

  const leftFirst = buildGhigliottinaPairChoice(['CARTA', 'PIETRA'], () => 0.2);
  assert.deepEqual(leftFirst.options, ['CARTA', 'PIETRA']);
  assert.equal(leftFirst.correctIndex, 0);

  const rightFirst = buildGhigliottinaPairChoice(['CARTA', 'PIETRA'], () => 0.8);
  assert.deepEqual(rightFirst.options, ['PIETRA', 'CARTA']);
  assert.equal(rightFirst.correctIndex, 1);
});

test('Ruota del Brief has 16 slices, rim pegs, consonant/vowel distinction, and coin payout', () => {
  assert.equal(RUOTA_SEGMENTS.length, 16);
  assert.equal(RUOTA_VOWEL_COST, 15);
  assert.equal(isRuotaVowel('A'), true);
  assert.equal(isRuotaVowel('R'), false);
  assert.equal(isRuotaConsonant('R'), true);
  assert.equal(isRuotaConsonant('E'), false);

  const phrase = { category: 'TEST', phrase: 'MUU CIAO' };
  assert.equal(countLetterInPhrase(phrase, 'u'), 2);
  assert.equal(countLetterInPhrase(phrase, 'z'), 0);
  const revealed = new Set(['M', 'U', 'C', 'I', 'A', 'O']);
  assert.equal(isRuotaSolved(phrase, revealed), true);
  assert.equal(isRuotaSolved(phrase, new Set(['M', 'U'])), false);

  const seg = resolveWheelSegment(0);
  assert.ok(seg.label.length > 0);
  assert.notEqual(resolveWheelPegIndex(0), resolveWheelPegIndex(0.5));
  assert.equal(calculateRuotaWinCoins(1000), 50);
});

test('Corsa Chianine draws 5 distinct cows from 15 font names and scores 10/20/30 holes & bets', () => {
  assert.equal(CHIANINA_COWS.length, 15);
  const picked = pickRandomChianine(5);
  assert.equal(picked.length, 5);
  const uniqueIds = new Set(picked.map((c) => c.id));
  assert.equal(uniqueIds.size, 5);

  const peak = evaluateChianinaThrow(0.8);
  assert.equal(peak.points, 30);
  assert.equal(peak.advance, 24);
  const mid = evaluateChianinaThrow(0.68);
  assert.equal(mid.points, 20);
  const low = evaluateChianinaThrow(0.55);
  assert.equal(low.points, 10);
  const miss = evaluateChianinaThrow(0.1);
  assert.equal(miss.points, 0);

  assert.equal(calculateChianinePayout(true, false), 20);
  assert.equal(calculateChianinePayout(true, true), 40);
  assert.equal(calculateChianinePayout(false, true), 0);
});

test('Slot Machine enforces 5-coin cost and tiered payouts up to +150 jackpot', () => {
  assert.equal(SLOT_SPIN_COST, 5);
  assert.equal(evaluateSlotOutcome(['MUU', 'MUU', 'MUU']).coinsWon, 150);
  assert.equal(evaluateSlotOutcome(['A', 'A', 'A']).jackpot, true);
  assert.equal(evaluateSlotOutcome(['RISO', 'RISO', 'RISO']).coinsWon, 45);
  assert.equal(evaluateSlotOutcome(['A', 'A', 'CMYK']).coinsWon, 12);
  assert.equal(evaluateSlotOutcome(['RISO', 'RISO', 'A']).coinsWon, 12);
  assert.equal(evaluateSlotOutcome(['RISO', 'RISO', 'CMYK']).coinsWon, 5);
  assert.equal(evaluateSlotOutcome(['RISO', 'CMYK', 'MUU']).won, false);
  assert.equal(evaluateSlotOutcome(['RISO', 'CMYK', 'MUU']).coinsWon, 0);
});

test('buildOmnichordBank builds 36 chords (12 roots x Major/Minor/7th) with accurate intervals and 14 ascending harp notes', () => {
  const bank = buildOmnichordBank(14);
  assert.equal(bank.length, 36);
  const cMaj = bank.find((c) => c.name === 'C');
  const aMin = bank.find((c) => c.name === 'Am');
  const g7 = bank.find((c) => c.name === 'G7');
  assert.ok(cMaj && aMin && g7);
  assert.equal(cMaj.chordFreqs.length, 3);
  assert.equal(aMin.chordFreqs.length, 3);
  assert.equal(g7.chordFreqs.length, 4);
  assert.equal(cMaj.harpFreqs.length, 14);

  // Verify exact semitone ratios on every single one of the 36 chords
  for (const ch of bank) {
    const [r, t, f, s] = ch.chordFreqs;
    const expectedThirdRatio = Math.pow(2, (ch.quality === 'minor' ? 3 : 4) / 12);
    const expectedFifthRatio = Math.pow(2, 7 / 12);
    assert.ok(Math.abs(t / r - expectedThirdRatio) < 0.002, `${ch.name} 3rd ratio`);
    assert.ok(Math.abs(f / r - expectedFifthRatio) < 0.002, `${ch.name} 5th ratio`);
    if (ch.quality === '7th') {
      assert.ok(Math.abs(s / r - Math.pow(2, 10 / 12)) < 0.002, `${ch.name} 7th ratio`);
    }
    for (let i = 1; i < ch.harpFreqs.length; i++) {
      assert.ok(ch.harpFreqs[i] > ch.harpFreqs[i - 1], `${ch.name} harp not ascending`);
    }
  }

  // Verify all 5 Distortion/FX presets & WaveShaper curves
  assert.equal(OMNICHORD_EFFECT_PRESETS.length, 5);
  const clean = buildWaveShaperCurve('clean', 0.8, 257);
  const od = buildWaveShaperCurve('overdrive', 0.8, 257);
  const fuzz = buildWaveShaperCurve('fuzz', 0.8, 257);
  const crush = buildWaveShaperCurve('bitcrush', 0.9, 257);
  assert.ok(Math.abs(clean[128]) < 1e-5);
  assert.ok(od[192] > 0.5 && od[192] < 1.0); // soft-clipped lift at +0.5 input
  assert.ok(Math.abs(fuzz[192] - fuzz[256]) < 0.12); // heavy saturation plateau
  const uniqueLevels = new Set(Array.from(crush).map((v) => Math.round(v * 1000)));
  assert.ok(uniqueLevels.size <= 16, `Expected stepped bitcrush curve, got ${uniqueLevels.size}`);
});

test('Bowling Tipografico 3-frame scoring handles strikes, spares, final bonus roll, and payouts', () => {
  assert.equal(BOWLING_BET_COST, 15);
  assert.equal(isBowlingFrameComplete([10], 0), true);
  assert.equal(isBowlingFrameComplete([6], 0), false);
  assert.equal(isBowlingFrameComplete([6, 4], 0), true);
  assert.equal(isBowlingFrameComplete([10], 2), false);
  assert.equal(isBowlingFrameComplete([6, 4], 2), false);
  assert.equal(isBowlingFrameComplete([6, 3], 2), true);
  assert.equal(isBowlingFrameComplete([10, 10, 10], 2), true);

  assert.equal(shouldResetBowlingPinsForNextRoll([10], 2), true);
  assert.equal(shouldResetBowlingPinsForNextRoll([6, 4], 2), true);
  assert.equal(shouldResetBowlingPinsForNextRoll([6], 0), false);

  assert.deepEqual(formatBowlingRollMarks([10], 0), ['X']);
  assert.deepEqual(formatBowlingRollMarks([0, 10], 1), ['-', '/']);
  assert.deepEqual(formatBowlingRollMarks([10, 7, 3], 2), ['X', '7', '/']);

  const perfect = computeBowlingScoreboard([[10], [10], [10, 10, 10]]);
  assert.deepEqual(perfect.frameTotals, [30, 60, 90]);
  assert.equal(perfect.total, 90);
  assert.equal(perfect.strikes, 5);

  const mixed = computeBowlingScoreboard([[7, 3], [5, 4], [6, 4, 8]]);
  assert.deepEqual(mixed.frameTotals, [15, 24, 42]);
  assert.equal(mixed.total, 42);
  assert.equal(mixed.spares, 2);

  const launch = calculateBowlingBallLaunch(0.4, 0.9);
  assert.ok(launch.vz < -18);
  assert.ok(launch.curveAccelX < 0); // curves back toward pocket

  assert.deepEqual(calculateBowlingPayout(60, 42, 'bot', false), { winner: 'p1', coinsAwarded: 25 });
  assert.deepEqual(calculateBowlingPayout(60, 42, 'bot', true), { winner: 'p1', coinsAwarded: 45 });
  assert.deepEqual(calculateBowlingPayout(30, 50, 'bot', true), { winner: 'p2', coinsAwarded: 0 });
  assert.deepEqual(calculateBowlingPayout(30, 50, '2p', false), { winner: 'p2', coinsAwarded: 25 });
  assert.deepEqual(calculateBowlingPayout(40, 40, 'bot', true), { winner: 'draw', coinsAwarded: 15 });
});

test('Tiro ai Barattoli Risograph computes 3D launch velocity and payouts', () => {
  assert.equal(CANS_BET_COST, 10);
  const centerThrow = calculateCansBallLaunch(0, 0, 0.85);
  assert.ok(centerThrow.vz < -15);
  assert.ok(Math.abs(centerThrow.vx) < 0.01);
  assert.ok(centerThrow.vy > 0);

  const rightHigh = calculateCansBallLaunch(0.8, 0.9, 1.0);
  assert.ok(rightHigh.vx > 1.5);
  assert.ok(rightHigh.vy > centerThrow.vy);

  assert.deepEqual(calculateCansPayout(15, 11, 'bot', false), { winner: 'p1', coinsAwarded: 20 });
  assert.deepEqual(calculateCansPayout(15, 11, 'bot', true), { winner: 'p1', coinsAwarded: 35 });
  assert.deepEqual(calculateCansPayout(9, 14, 'bot', true), { winner: 'p2', coinsAwarded: 0 });
  assert.deepEqual(calculateCansPayout(9, 14, '2p', true), { winner: 'p2', coinsAwarded: 35 });
});

