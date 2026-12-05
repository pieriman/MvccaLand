import { ThemeStyle } from '../types/config';
import { RISO_HEX } from './materials';

export const FOOTBALL_PITCH = {
  centerX: -105,
  centerZ: -14,
  lengthX: 44, // x in [-127, -83]
  widthZ: 28, // z in [-28, 0]
  groundY: 2.8,
  ballRadius: 2.2,
  ballDiameter: 4.4,
  goalWidth: 13.0, // z in [-20.5, -7.5]
  goalHeight: 6.6, // strictly 1.5x ball diameter (1.5 * 4.4 = 6.6m)
  goalDepth: 3.2,
} as const;

/**
 * 6 primary + secondary colors for the football respawn cycle:
 * Rosso, Blu, Giallo, Verde, Arancione, Viola
 */
export const FOOTBALL_BALL_COLORS: readonly number[] = [
  0xe1392d, // Rosso
  0x0078bf, // Blu
  0xffb511, // Giallo
  0x4db870, // Verde
  0xff7a1a, // Arancione
  0x8b5cf6, // Viola
];

export const FOOTBALL_BALL_COLOR_NAMES: Readonly<Record<number, string>> = {
  0xe1392d: 'Rosso',
  0x0078bf: 'Blu',
  0xffb511: 'Giallo',
  0x4db870: 'Verde',
  0xff7a1a: 'Arancione',
  0x8b5cf6: 'Viola',
};

export const RISO_BALL_COLOR_MAP: Readonly<Record<number, number>> = {
  0xe1392d: RISO_HEX.pink,
  0x0078bf: RISO_HEX.blue,
  0xffb511: RISO_HEX.yellow,
  0x4db870: RISO_HEX.teal,
  0xff7a1a: RISO_HEX.pink,
  0x8b5cf6: RISO_HEX.blue,
};

export function mapBallColorForTheme(rallyHex: number, theme: ThemeStyle): number {
  if (theme === 'riso') {
    return RISO_BALL_COLOR_MAP[rallyHex] ?? RISO_HEX.pink;
  }
  return rallyHex;
}

export function pickNextBallColor(prevHex: number, rng: () => number = Math.random): number {
  const candidates = FOOTBALL_BALL_COLORS.filter((c) => c !== prevHex);
  const pool = candidates.length > 0 ? candidates : FOOTBALL_BALL_COLORS;
  const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * pool.length);
  return pool[idx];
}

export function isInsideFootballPitch(x: number, z: number, pad = 0): boolean {
  const halfL = FOOTBALL_PITCH.lengthX * 0.5 + pad;
  const halfW = FOOTBALL_PITCH.widthZ * 0.5 + pad;
  return (
    Math.abs(x - FOOTBALL_PITCH.centerX) <= halfL &&
    Math.abs(z - FOOTBALL_PITCH.centerZ) <= halfW
  );
}

export type FootballGoalSide = 'west' | 'east';

export function detectFootballGoal(
  x: number,
  y: number,
  z: number
): FootballGoalSide | null {
  const halfL = FOOTBALL_PITCH.lengthX * 0.5;
  const halfGoalZ = FOOTBALL_PITCH.goalWidth * 0.5 - 0.25;
  const inGoalZ = Math.abs(z - FOOTBALL_PITCH.centerZ) <= halfGoalZ;
  if (!inGoalZ) return null;

  const inGoalY =
    y >= FOOTBALL_PITCH.groundY - 0.6 &&
    y <= FOOTBALL_PITCH.groundY + FOOTBALL_PITCH.goalHeight;
  if (!inGoalY) return null;

  const westLineX = FOOTBALL_PITCH.centerX - halfL;
  const eastLineX = FOOTBALL_PITCH.centerX + halfL;

  if (x < westLineX - 0.35 && x >= westLineX - FOOTBALL_PITCH.goalDepth - 1.2) {
    return 'west';
  }
  if (x > eastLineX + 0.35 && x <= eastLineX + FOOTBALL_PITCH.goalDepth + 1.2) {
    return 'east';
  }
  return null;
}
