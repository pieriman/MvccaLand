import test from 'node:test';
import assert from 'node:assert/strict';
import { RISO_HEX } from './materials';
import { AI_KART_SPECS } from './gokartAi';
import { getAiKartRisoColors } from './gokartBuilder';
import { FOOTBALL_BALL_COLORS, mapBallColorForTheme } from './footballPitch';

const CORE_RISO_PALETTE = new Set<number>([
  RISO_HEX.paper,  // #FAF7F0
  RISO_HEX.ink,    // #181818
  RISO_HEX.pink,   // #FF48B0
  RISO_HEX.blue,   // #0078BF
  RISO_HEX.yellow, // #FFB511
  RISO_HEX.teal,   // #2E8B78
]);

test('RISO_HEX defines exact pure Risograph 6-ink palette', () => {
  assert.equal(RISO_HEX.paper, 0xfaf7f0);
  assert.equal(RISO_HEX.ink, 0x181818);
  assert.equal(RISO_HEX.pink, 0xff48b0);
  assert.equal(RISO_HEX.blue, 0x0078bf);
  assert.equal(RISO_HEX.yellow, 0xffb511);
  assert.equal(RISO_HEX.teal, 0x2e8b78);
});

test('all 4 AI Go-Karts map cleanly into the pure RISO 6-ink palette', () => {
  assert.equal(AI_KART_SPECS.length, 4);
  for (const spec of AI_KART_SPECS) {
    const mapped = getAiKartRisoColors(spec);
    assert.ok(CORE_RISO_PALETTE.has(mapped.bodyHex), `${spec.id} bodyHex not in RISO palette`);
    assert.ok(CORE_RISO_PALETTE.has(mapped.noseHex), `${spec.id} noseHex not in RISO palette`);
    assert.ok(CORE_RISO_PALETTE.has(mapped.helmetHex), `${spec.id} helmetHex not in RISO palette`);
  }
});

test('all 6 football colors map cleanly to RISO inks and preserve Rally hexes', () => {
  assert.equal(FOOTBALL_BALL_COLORS.length, 6);
  for (const rallyHex of FOOTBALL_BALL_COLORS) {
    const risoHex = mapBallColorForTheme(rallyHex, 'riso');
    assert.ok(CORE_RISO_PALETTE.has(risoHex), `0x${risoHex.toString(16)} not in core RISO palette`);
    assert.equal(mapBallColorForTheme(rallyHex, 'rally'), rallyHex);
  }
});
