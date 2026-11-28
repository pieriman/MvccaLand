import { GhigliottinaRound, RuotaPhrase } from '../types/config';

export function checkGhigliottinaSolution(round: GhigliottinaRound, guess: string): boolean {
  const cleanGuess = guess.trim().toUpperCase().replace(/[^A-Z0-9ÀÈÉÌÒÙ]/g, '');
  const cleanSol = round.solution.trim().toUpperCase().replace(/[^A-Z0-9ÀÈÉÌÒÙ]/g, '');
  return cleanGuess.length > 0 && cleanGuess === cleanSol;
}

export interface WheelSegment {
  label: string;
  value: number | 'PASSA' | 'RADDOPPIA';
  color: string;
}

export const RUOTA_SEGMENTS: WheelSegment[] = [
  { label: '100', value: 100, color: '#FF48B0' },
  { label: '250', value: 250, color: '#0078BF' },
  { label: 'PASSA', value: 'PASSA', color: '#181818' },
  { label: '500', value: 500, color: '#FFB511' },
  { label: '150', value: 150, color: '#4DB870' },
  { label: 'x2', value: 'RADDOPPIA', color: '#E85D4A' },
  { label: '300', value: 300, color: '#0078BF' },
  { label: '400', value: 400, color: '#FF48B0' },
];

export function resolveWheelSegment(rotationRad: number): WheelSegment {
  const n = RUOTA_SEGMENTS.length;
  const slice = (Math.PI * 2) / n;
  // Pointer is at top (-PI/2), wheel rotates clockwise (+angle)
  const normalized = (((-rotationRad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2));
  const idx = Math.floor(normalized / slice) % n;
  return RUOTA_SEGMENTS[idx];
}

export function countLetterInPhrase(phraseObj: RuotaPhrase, letter: string): number {
  const upper = letter.toUpperCase();
  let count = 0;
  for (const ch of phraseObj.phrase.toUpperCase()) {
    if (ch === upper) count++;
  }
  return count;
}

export function isRuotaSolved(phraseObj: RuotaPhrase, revealedLetters: Set<string>): boolean {
  for (const ch of phraseObj.phrase.toUpperCase()) {
    if (/[A-ZÀÈÉÌÒÙ]/.test(ch) && !revealedLetters.has(ch)) {
      return false;
    }
  }
  return true;
}

export function evaluateChianinaThrow(power01: number): {
  holeLabel: string;
  advance: number;
} {
  // Ideal sweet spot around 0.72 - 0.88
  const distFromPeak = Math.abs(power01 - 0.8);
  if (distFromPeak < 0.08) {
    return { holeLabel: 'BUCA ROSA FLUO (3x)', advance: 24 };
  }
  if (distFromPeak < 0.18) {
    return { holeLabel: 'BUCA BLU COBALTO (2x)', advance: 15 };
  }
  if (distFromPeak < 0.32) {
    return { holeLabel: 'BUCA GIALLA (1x)', advance: 8 };
  }
  return { holeLabel: 'FUORI BERSAGLIO!', advance: 2 };
}

export interface SlotSymbol {
  id: string;
  label: string;
  color: string;
}

export const SLOT_SYMBOLS: SlotSymbol[] = [
  { id: 'riso', label: 'RISO', color: '#FF48B0' },
  { id: 'cmyk', label: 'CMYK', color: '#0078BF' },
  { id: 'clown', label: 'CLOWN', color: '#E85D4A' },
  { id: 'coffee', label: 'CAFFÈ', color: '#FFB511' },
  { id: 'muu', label: 'MUU', color: '#4DB870' },
];

export function evaluateSlotOutcome(reels: [string, string, string]): {
  won: boolean;
  title: string;
  prize: string;
} {
  const [a, b, c] = reels;
  if (a === b && b === c) {
    return {
      won: true,
      title: `JACKPOT CREATIVO (${a})!`,
      prize: 'Hai vinto 1000 font Comic Sans da bruciare in cortile e zero revisioni dal cliente!',
    };
  }
  if (a === b || b === c || a === c) {
    return {
      won: true,
      title: 'DOPPIA ACCOPPIATA RISOGRAPH!',
      prize: 'Hai vinto un caffè pagato alle macchinette del terzo piano (forse).',
    };
  }
  return {
    won: false,
    title: 'STAMPA FUORI REGISTRO',
    prize: 'Il file era in RGB invece che in CMYK. Riprova!',
  };
}
