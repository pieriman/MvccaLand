import { GhigliottinaRound, RuotaPhrase } from '../types/config';

// ============================================================================
// 1. LA GHIGLIOTTINA MVCCA
// ============================================================================
export const GHIGLIOTTINA_START_PRIZE = 10000;

export function halveGhigliottinaPrize(currentPrize: number): number {
  return Math.max(100, Math.round(currentPrize / 2));
}

export function ghigliottinaPrizeToCoins(prize: number): number {
  return Math.max(5, Math.round(prize / 100));
}

export interface GhigliottinaPairChoice {
  options: [string, string];
  correctWord: string;
  correctIndex: 0 | 1;
}

export function buildGhigliottinaPairChoice(
  pair: [string, string],
  rng: () => number = Math.random
): GhigliottinaPairChoice {
  const [correct, wrong] = pair;
  if (rng() < 0.5) {
    return { options: [correct, wrong], correctWord: correct, correctIndex: 0 };
  }
  return { options: [wrong, correct], correctWord: correct, correctIndex: 1 };
}

export function checkGhigliottinaSolution(round: GhigliottinaRound, guess: string): boolean {
  const cleanGuess = guess.trim().toUpperCase().replace(/[^A-Z0-9ÀÈÉÌÒÙ]/g, '');
  const cleanSol = round.solution.trim().toUpperCase().replace(/[^A-Z0-9ÀÈÉÌÒÙ]/g, '');
  return cleanGuess.length > 0 && cleanGuess === cleanSol;
}

// ============================================================================
// 2. LA RUOTA DEL BRIEF (16 Spicchi, Pioli, Vocali a pagamento, 2 Giocatori)
// ============================================================================
export const RUOTA_VOWEL_COST = 15;

export interface WheelSegment {
  label: string;
  value: number | 'PASSA' | 'BANCAROTTA' | 'RADDOPPIA';
  color: string;
}

export const RUOTA_SEGMENTS: WheelSegment[] = [
  { label: '500', value: 500, color: '#FFB511' },
  { label: '150', value: 150, color: '#0078BF' },
  { label: 'PASSA', value: 'PASSA', color: '#272B38' },
  { label: '300', value: 300, color: '#FF48B0' },
  { label: '250', value: 250, color: '#4DB870' },
  { label: '800', value: 800, color: '#E85D4A' },
  { label: '100', value: 100, color: '#0078BF' },
  { label: 'x2', value: 'RADDOPPIA', color: '#FF48B0' },
  { label: '400', value: 400, color: '#4DB870' },
  { label: 'BANCAROTTA', value: 'BANCAROTTA', color: '#181818' },
  { label: '600', value: 600, color: '#FFB511' },
  { label: '200', value: 200, color: '#0078BF' },
  { label: '1000', value: 1000, color: '#E85D4A' },
  { label: 'PASSA', value: 'PASSA', color: '#272B38' },
  { label: '350', value: 350, color: '#4DB870' },
  { label: '450', value: 450, color: '#FF48B0' },
];

export function resolveWheelSegment(rotationRad: number): WheelSegment {
  const n = RUOTA_SEGMENTS.length;
  const slice = (Math.PI * 2) / n;
  const normalized = ((-rotationRad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const idx = Math.floor(normalized / slice) % n;
  return RUOTA_SEGMENTS[idx];
}

export function resolveWheelPegIndex(rotationRad: number): number {
  const n = RUOTA_SEGMENTS.length;
  const slice = (Math.PI * 2) / n;
  const normalized = ((rotationRad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  return Math.floor(normalized / slice) % n;
}

const VOWELS_SET = new Set(['A', 'E', 'I', 'O', 'U', 'À', 'È', 'É', 'Ì', 'Ò', 'Ù']);

export function isRuotaVowel(letter: string): boolean {
  return VOWELS_SET.has(letter.trim().toUpperCase());
}

export function isRuotaConsonant(letter: string): boolean {
  const ch = letter.trim().toUpperCase();
  return /^[A-Z]$/.test(ch) && !VOWELS_SET.has(ch);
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

export function calculateRuotaWinCoins(winnerScore: number): number {
  return Math.max(20, Math.round(winnerScore / 20));
}

// ============================================================================
// 3. CORSA DELLE CHIANINE (15 Mucche coi nomi dei Font, estrazione 5 per gara)
// ============================================================================
export interface ChianinaCow {
  id: string;
  name: string;
  fontStyle: string;
  color: string;
  number: number;
}

export const CHIANINA_COWS: ChianinaCow[] = [
  { id: 'verdana', name: 'Verdana', fontStyle: 'sans-serif', color: '#FF48B0', number: 1 },
  { id: 'futura', name: 'Futura', fontStyle: 'geometric', color: '#0078BF', number: 2 },
  { id: 'helvetica', name: 'Helvetica', fontStyle: 'swiss', color: '#FFB511', number: 3 },
  { id: 'bebas', name: 'Bebas', fontStyle: 'display', color: '#E85D4A', number: 4 },
  { id: 'georgia', name: 'Georgia', fontStyle: 'serif', color: '#4DB870', number: 5 },
  { id: 'optima', name: 'Optima', fontStyle: 'humanist', color: '#9B51E0', number: 6 },
  { id: 'bodoni', name: 'Bodoni', fontStyle: 'didone', color: '#181818', number: 7 },
  { id: 'garamond', name: 'Garamond', fontStyle: 'oldstyle', color: '#D97706', number: 8 },
  { id: 'sabon', name: 'Sabon', fontStyle: 'serif', color: '#0D9488', number: 9 },
  { id: 'didot', name: 'Didot', fontStyle: 'fashion', color: '#E11D48', number: 10 },
  { id: 'frutiger', name: 'Frutiger', fontStyle: 'signage', color: '#2563EB', number: 11 },
  { id: 'palatino', name: 'Palatino', fontStyle: 'calligraphic', color: '#7C3AED', number: 12 },
  { id: 'cambria', name: 'Cambria', fontStyle: 'slab', color: '#059669', number: 13 },
  { id: 'clarendon', name: 'Clarendon', fontStyle: 'woodtype', color: '#EA580C', number: 14 },
  { id: 'joanna', name: 'Joanna', fontStyle: 'book', color: '#DB2777', number: 15 },
];

export const CHIANINA_BET_COST = 10;

export function pickRandomChianine(count = 5, rng: () => number = Math.random): ChianinaCow[] {
  const pool = [...CHIANINA_COWS];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, Math.min(count, pool.length));
}

export function evaluateChianinaThrow(power01: number): {
  holeLabel: string;
  points: 30 | 20 | 10 | 0;
  advance: number;
} {
  // Sweet spot centered at 0.80
  const distFromPeak = Math.abs(power01 - 0.8);
  if (distFromPeak < 0.08) {
    return { holeLabel: 'BUCA 30 PT (ROSA FLUO)', points: 30, advance: 24 };
  }
  if (distFromPeak < 0.18) {
    return { holeLabel: 'BUCA 20 PT (BLU COBALTO)', points: 20, advance: 16 };
  }
  if (distFromPeak < 0.32) {
    return { holeLabel: 'BUCA 10 PT (GIALLA)', points: 10, advance: 9 };
  }
  return { holeLabel: 'FUORI BERSAGLIO!', points: 0, advance: 2 };
}

export function calculateChianinePayout(won: boolean, hasBet: boolean): number {
  if (!won) return 0;
  return hasBet ? 40 : 20;
}

// ============================================================================
// 4. SLOT MACHINE CREATIVA (5 🪙 per tiro, leva interattiva, jackpot +150 🪙)
// ============================================================================
export const SLOT_SPIN_COST = 5;

export interface SlotSymbol {
  id: 'A' | 'MUU' | 'RISO' | 'CMYK' | 'CAFFE' | 'CLOWN';
  emoji: string;
  label: string;
  color: string;
}

export const SLOT_SYMBOLS: SlotSymbol[] = [
  { id: 'A', emoji: '🅰️', label: 'A', color: '#FF48B0' },
  { id: 'MUU', emoji: '🐮', label: 'MUU', color: '#4DB870' },
  { id: 'RISO', emoji: '🎨', label: 'RISO', color: '#0078BF' },
  { id: 'CMYK', emoji: '🖨️', label: 'CMYK', color: '#242938' },
  { id: 'CAFFE', emoji: '☕', label: 'CAFFÈ', color: '#FFB511' },
  { id: 'CLOWN', emoji: '🤡', label: 'CLOWN', color: '#E85D4A' },
];

export interface SlotOutcome {
  won: boolean;
  jackpot: boolean;
  coinsWon: number;
  title: string;
  prize: string;
}

export function evaluateSlotOutcome(reels: [string, string, string]): SlotOutcome {
  const [a, b, c] = reels.map((s) => s.toUpperCase());

  if (a === b && b === c) {
    if (a === 'MUU' || a === 'A') {
      return {
        won: true,
        jackpot: true,
        coinsWon: 150,
        title: `JACKPOT LEGGENDARIO ${a === 'MUU' ? '🐮🐮🐮' : '🅰️🅰️🅰️'}!`,
        prize: 'Pioggia di monete d’oro MVCCA! (+150 🪙)',
      };
    }
    return {
      won: true,
      jackpot: false,
      coinsWon: 45,
      title: `TRIS CREATIVO (${a})!`,
      prize: 'Stampa perfetta al primo colpo, zero revisioni del cliente! (+45 🪙)',
    };
  }

  if (a === b || b === c || a === c) {
    const matched = a === b ? a : b === c ? b : a;
    const hasLetterA = matched === 'A' || a === 'A' || b === 'A' || c === 'A';
    if (hasLetterA) {
      return {
        won: true,
        jackpot: false,
        coinsWon: 12,
        title: 'COPPIA BONUS CON 🅰️!',
        prize: 'La A camaleonte moltiplica il premio del brief! (+12 🪙)',
      };
    }
    return {
      won: true,
      jackpot: false,
      coinsWon: 5,
      title: 'DOPPIA ACCOPPIATA!',
      prize: 'Giro ripagato alle macchinette dell’ultimo piano! (+5 🪙)',
    };
  }

  return {
    won: false,
    jackpot: false,
    coinsWon: 0,
    title: 'STAMPA FUORI REGISTRO',
    prize: 'Il file era in RGB invece che in CMYK. Tira di nuovo la leva!',
  };
}

// ============================================================================
// 5. BOWLING TIPOGRAFICO (3 Frame completi, Strike/Spare, 1v1 o Bot AI)
// ============================================================================
export const BOWLING_TOTAL_FRAMES = 3;
export const BOWLING_BET_COST = 15;

export function isBowlingFrameComplete(rolls: number[], frameIndex: number): boolean {
  if (frameIndex < BOWLING_TOTAL_FRAMES - 1) {
    if (rolls.length >= 2) return true;
    return rolls.length === 1 && rolls[0] >= 10;
  }
  // Final frame (index 2): allows 3rd roll on Strike or Spare
  if (rolls.length < 2) return false;
  if (rolls.length >= 3) return true;
  return rolls[0] + rolls[1] < 10;
}

export function shouldResetBowlingPinsForNextRoll(rolls: number[], frameIndex: number): boolean {
  if (isBowlingFrameComplete(rolls, frameIndex)) return true;
  if (frameIndex === BOWLING_TOTAL_FRAMES - 1) {
    if (rolls.length === 1 && rolls[0] === 10) return true;
    if (rolls.length === 2 && (rolls[0] + rolls[1] === 10 || (rolls[0] === 10 && rolls[1] === 10))) {
      return true;
    }
  }
  return false;
}

export function formatBowlingRollMarks(rolls: number[], frameIndex: number): string[] {
  const fmt = (n: number) => (n === 0 ? '-' : n === 10 ? 'X' : String(n));
  if (frameIndex < BOWLING_TOTAL_FRAMES - 1) {
    if (rolls.length === 0) return [];
    if (rolls[0] === 10) return ['X'];
    if (rolls.length === 1) return [fmt(rolls[0])];
    return [fmt(rolls[0]), rolls[0] + rolls[1] === 10 ? '/' : fmt(rolls[1])];
  }
  const marks: string[] = [];
  for (let i = 0; i < rolls.length; i++) {
    const r = rolls[i];
    if (i === 0) {
      marks.push(fmt(r));
    } else if (i === 1) {
      if (rolls[0] < 10 && rolls[0] + r === 10) marks.push('/');
      else marks.push(fmt(r));
    } else {
      if (rolls[1] < 10 && rolls[0] === 10 && rolls[1] + r === 10) marks.push('/');
      else marks.push(fmt(r));
    }
  }
  return marks;
}

export function computeBowlingScoreboard(frames: number[][]): {
  frameTotals: (number | null)[];
  total: number;
  strikes: number;
  spares: number;
} {
  const flatRolls: number[] = [];
  const frameStartIdx: number[] = [];
  for (let f = 0; f < BOWLING_TOTAL_FRAMES; f++) {
    frameStartIdx.push(flatRolls.length);
    const rolls = frames[f] ?? [];
    for (const r of rolls) flatRolls.push(r);
  }

  let running = 0;
  let strikes = 0;
  let spares = 0;
  const frameTotals: (number | null)[] = [];

  for (let f = 0; f < BOWLING_TOTAL_FRAMES; f++) {
    const rolls = frames[f] ?? [];
    const idx = frameStartIdx[f];
    if (f < BOWLING_TOTAL_FRAMES - 1) {
      if (rolls.length === 0) {
        frameTotals.push(null);
        continue;
      }
      if (rolls[0] === 10) {
        strikes++;
        if (idx + 2 < flatRolls.length) {
          running += 10 + flatRolls[idx + 1] + flatRolls[idx + 2];
          frameTotals.push(running);
        } else {
          frameTotals.push(null);
        }
      } else if (rolls.length >= 2) {
        if (rolls[0] + rolls[1] === 10) {
          spares++;
          if (idx + 2 < flatRolls.length) {
            running += 10 + flatRolls[idx + 2];
            frameTotals.push(running);
          } else {
            frameTotals.push(null);
          }
        } else {
          running += rolls[0] + rolls[1];
          frameTotals.push(running);
        }
      } else {
        frameTotals.push(null);
      }
    } else {
      // Final frame
      for (let i = 0; i < rolls.length; i++) {
        if (rolls[i] === 10 && (i === 0 || (i === 1 && rolls[0] === 10) || (i === 2 && (rolls[1] === 10 || rolls[0] + rolls[1] === 10)))) {
          strikes++;
        } else if (i === 1 && rolls[0] < 10 && rolls[0] + rolls[1] === 10) {
          spares++;
        } else if (i === 2 && rolls[0] === 10 && rolls[1] < 10 && rolls[1] + rolls[2] === 10) {
          spares++;
        }
      }
      if (isBowlingFrameComplete(rolls, f)) {
        running += rolls.reduce((a, b) => a + b, 0);
        frameTotals.push(running);
      } else {
        frameTotals.push(null);
      }
    }
  }

  return { frameTotals, total: running, strikes, spares };
}

export function calculateBowlingBallLaunch(aimNorm: number, power01: number): {
  startX: number;
  vx: number;
  vz: number;
  curveAccelX: number;
  spinZ: number;
} {
  const clampedAim = Math.max(-1, Math.min(1, aimNorm));
  const clampedPow = Math.max(0.15, Math.min(1, power01));
  const startX = clampedAim * 1.15;
  const speedZ = 13.5 + clampedPow * 12.5;
  // Slight hook curve toward pocket when aiming slightly wide
  const curveAccelX = -clampedAim * (1.1 + clampedPow * 0.9);
  const vx = clampedAim * 0.85;
  return {
    startX,
    vx,
    vz: -speedZ,
    curveAccelX,
    spinZ: clampedAim * 9,
  };
}

export function calculateBowlingPayout(
  p1Score: number,
  p2Score: number,
  mode: 'bot' | '2p',
  betActive: boolean
): { winner: 'p1' | 'p2' | 'draw'; coinsAwarded: number } {
  if (p1Score > p2Score) {
    return { winner: 'p1', coinsAwarded: betActive ? 45 : 25 };
  }
  if (p2Score > p1Score) {
    return {
      winner: 'p2',
      coinsAwarded: mode === '2p' ? (betActive ? 45 : 25) : 0,
    };
  }
  return { winner: 'draw', coinsAwarded: betActive ? BOWLING_BET_COST : 8 };
}

// ============================================================================
// 6. TIRO AI BARATTOLI RISOGRAPH (3 Lanci a testa, Mira X/Y + Potenza, 6 Barattoli)
// ============================================================================
export const CANS_TOTAL_THROWS = 3;
export const CANS_PYRAMID_COUNT = 6;
export const CANS_BET_COST = 10;

export function calculateCansBallLaunch(
  aimXNorm: number,
  aimYNorm: number,
  power01: number
): { vx: number; vy: number; vz: number } {
  const ax = Math.max(-1, Math.min(1, aimXNorm));
  const ay = Math.max(-1, Math.min(1, aimYNorm));
  const p = Math.max(0.15, Math.min(1, power01));

  // Booth thrower at z=+5.6 aiming at cans pyramid at z=0, table top y=1.25
  const speed = 12.5 + p * 10.5;
  const targetX = ax * 1.35;
  const targetY = 1.45 + (ay + 1) * 0.95; // spans from table top (~1.45m) to top can (~3.35m)
  const dx = targetX;
  const dz = -5.6;
  const flightTime = Math.abs(dz) / speed;
  // Compensate partially for gravity (0.5 * g * t^2) weighted by power
  const gravityComp = 0.5 * 9.81 * flightTime * flightTime * (0.65 + p * 0.5);
  const dy = targetY - 1.55 + gravityComp;

  return {
    vx: dx / flightTime,
    vy: dy / flightTime,
    vz: -speed,
  };
}

export function calculateCansPayout(
  p1Total: number,
  p2Total: number,
  mode: 'bot' | '2p',
  betActive: boolean
): { winner: 'p1' | 'p2' | 'draw'; coinsAwarded: number } {
  if (p1Total > p2Total) {
    return { winner: 'p1', coinsAwarded: betActive ? 35 : 20 };
  }
  if (p2Total > p1Total) {
    return {
      winner: 'p2',
      coinsAwarded: mode === '2p' ? (betActive ? 35 : 20) : 0,
    };
  }
  return { winner: 'draw', coinsAwarded: betActive ? CANS_BET_COST : 6 };
}

