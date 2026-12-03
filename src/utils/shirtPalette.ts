export const PLAYER_SHIRT_PALETTE: readonly string[] = [
  '#FF48B0', // Rosa Fluo
  '#0078BF', // Blu Cobalto
  '#FFB511', // Giallo Sole
  '#10B981', // Verde Smeraldo
  '#F97316', // Arancio Vivo
  '#8B5CF6', // Viola Elettrico
  '#06B6D4', // Turchese
  '#EF4444', // Rosso Corsa
  '#EC4899', // Magenta Pop
  '#84CC16', // Lime Acceso
];

export function pickRandomShirtColor(): string {
  const idx = Math.floor(Math.random() * PLAYER_SHIRT_PALETTE.length);
  return PLAYER_SHIRT_PALETTE[idx] ?? '#FF48B0';
}

export function normalizeShirtColor(color?: string | null): string {
  if (typeof color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(color.trim())) {
    return color.trim();
  }
  return '#FF48B0';
}
