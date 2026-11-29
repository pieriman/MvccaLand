import { GameId, MvccaConfig, ThemeStyle, TimeMode } from '../types/config';

export const RISO_PALETTE = {
  paper: '#FAF7F0',
  ink: '#181818',
  pink: '#FF48B0',
  blue: '#0078BF',
  yellow: '#FFB511',
  terracotta: '#E85D4A',
  green: '#4DB870',
  greenLight: '#63CC7E',
  greenDark: '#3B9E62',
  sand: '#EFE0BE',
  sea: '#5BA7C7',
} as const;

export const VEHICLE_COLORS: { id: string; name: string; hex: string }[] = [
  { id: 'pink', name: 'Rosa Fluo', hex: '#FF48B0' },
  { id: 'blue', name: 'Blu Cobalto', hex: '#0078BF' },
  { id: 'yellow', name: 'Giallo Sole', hex: '#FFB511' },
  { id: 'terracotta', name: 'Terracotta', hex: '#E85D4A' },
  { id: 'green', name: 'Verde Menta', hex: '#4DB870' },
];

export const DEFAULT_CONFIG: MvccaConfig = {
  gamesEnabled: {
    bowling: true,
    cans: true,
    ghigliottina: true,
    ruota: true,
    chianine: true,
    slot: true,
    enigma: true,
    omnichord: true,
  },
  driveSpeed: 1.0,
  trailsEnabled: true,
  timeMode: 'auto',
  defaultTheme: 'riso',
  museumInkUrl: 'https://mvcca.altervista.org/museo/',
  museumRallyUrl: '',
  ghigliottinaRounds: [
    {
      id: 'round-1',
      pairs: [
        ['STAMPA', 'DIGITALE'],
        ['ROSA', 'BLU'],
        ['INDEPENDENT', 'MAGAZINE'],
        ['CARTA', 'AVIORA'],
        ['DUPLICATORE', 'INCHIOSTRO'],
      ],
      solution: 'RISOGRAPH',
      hint: 'La macchina stampa preferita del laboratorio MVCCA',
    },
    {
      id: 'round-2',
      pairs: [
        ['CAPPELLO', 'CLOWN'],
        ['VALDICHIANA', 'BISTECCA'],
        ['OCCHI', 'CAMALEONTE'],
        ['PRATO', 'PASCOLO'],
        ['SUONO', 'MUU'],
      ],
      solution: 'CHIANINA',
      hint: 'Non chiamatela mucca o vacca davanti a una MVCCA',
    },
    {
      id: 'round-3',
      pairs: [
        ['ULTIMO', 'PIANO'],
        ['TAVOLETTA', 'GRAFICA'],
        ['CAFFÈ', 'OCCHIAIE'],
        ['BRIEF', 'AGENZIA'],
        ['CHIUSI', 'SCUOLA'],
      ],
      solution: 'LABORATORIO',
      hint: 'Il luogo di culto laico in fondo al corridoio',
    },
  ],
  ruotaPhrases: [
    {
      category: 'MANIFESTO MVCCA',
      phrase: 'COLLEZIONIAMO PIXEL NON POLVERE',
    },
    {
      category: 'IDENTITÀ VISIVA',
      phrase: 'SI SCRIVE MVCCA SI LEGGE MUU',
    },
    {
      category: 'VITA DI AGENZIA',
      phrase: 'SIAMO UN AGENZIA TRAVESTITA DA SCUOLA',
    },
  ],
  enigmaClues: [
    'Cristallo 1 · Riva del Laghetto Est: "Non è Accademia, né Arte, né Anarchia..."',
    'Cristallo 2 · Campo di Grano Sud-Ovest: "La A guarda in tutte le direzioni come un camaleonte."',
    'Cristallo 3 · Belvedere della Scuola: "Dietro la Risograph gigante, il terminale aspetta i 3 cristalli."',
  ],
  signs: [
    'VIA DELLE FONTANELLE · SALITA PER CREATIVI CON CAFFÈ',
    'ATTENZIONE: CHIANINE CON CAPPELLO DA CLOWN IN LIBERTÀ',
    'ZONA RISOGRAPH · NON TOCCARE IL TAMBURO ROSA',
    'LUNA PARK CHIUSI · VIETATO INVIARE PDF SENZA MARGINI',
    'IIS VALDICHIANA · LABORATORIO ALL ULTIMO PIANO',
  ],
  logoUrl: 'https://mvcca.altervista.org/wp-content/uploads/2025/logo-mvcca.png',
};

// Monthly average sunrise/sunset minutes from midnight (Chiusi, Siena, 43°N local Italy CET/CEST)
const CHIUSI_SOLAR_BY_MONTH: { sunriseMin: number; sunsetMin: number }[] = [
  { sunriseMin: 7 * 60 + 40, sunsetMin: 17 * 60 + 0 }, // Gennaio
  { sunriseMin: 7 * 60 + 8, sunsetMin: 17 * 60 + 40 }, // Febbraio
  { sunriseMin: 6 * 60 + 22, sunsetMin: 18 * 60 + 20 }, // Marzo
  { sunriseMin: 6 * 60 + 28, sunsetMin: 19 * 60 + 55 }, // Aprile (CEST)
  { sunriseMin: 5 * 60 + 45, sunsetMin: 20 * 60 + 30 }, // Maggio
  { sunriseMin: 5 * 60 + 28, sunsetMin: 20 * 60 + 54 }, // Giugno
  { sunriseMin: 5 * 60 + 44, sunsetMin: 20 * 60 + 46 }, // Luglio
  { sunriseMin: 6 * 60 + 16, sunsetMin: 20 * 60 + 10 }, // Agosto
  { sunriseMin: 6 * 60 + 50, sunsetMin: 19 * 60 + 18 }, // Settembre
  { sunriseMin: 7 * 60 + 25, sunsetMin: 18 * 60 + 24 }, // Ottobre
  { sunriseMin: 7 * 60 + 5, sunsetMin: 16 * 60 + 45 }, // Novembre (CET)
  { sunriseMin: 7 * 60 + 38, sunsetMin: 16 * 60 + 36 }, // Dicembre
];

/**
 * Seasonal Live lighting calculation from local date/time & month of year for Chiusi (SI).
 * Differentiates crisp dawn, full day, warm golden sunset, and starry night.
 */
export function resolveSeasonalLightingFromDate(date: Date): TimeMode {
  const month = Math.max(0, Math.min(11, date.getMonth()));
  const mins = date.getHours() * 60 + date.getMinutes();
  const { sunriseMin, sunsetMin } = CHIUSI_SOLAR_BY_MONTH[month];

  if (mins >= sunriseMin - 35 && mins < sunriseMin + 55) return 'dawn';
  if (mins >= sunriseMin + 55 && mins < sunsetMin - 50) return 'day';
  if (mins >= sunsetMin - 50 && mins < sunsetMin + 40) return 'sunset';
  return 'night';
}

export function resolveTimeModeFromClock(hour: number): TimeMode {
  if (hour >= 7 && hour < 17) return 'day';
  if ((hour >= 17 && hour < 20) || (hour >= 5 && hour < 7)) return hour >= 5 && hour < 7 ? 'dawn' : 'sunset';
  return 'night';
}

export function parseMvccaConfig(raw: Record<string, unknown>): MvccaConfig {
  const gamesRaw = (raw.games || raw.gamesEnabled || {}) as Partial<Record<GameId, boolean>>;
  const timeRaw = typeof raw.timeMode === 'string' ? raw.timeMode : 'auto';
  const validTime: TimeMode | 'auto' =
    timeRaw === 'dawn' || timeRaw === 'day' || timeRaw === 'sunset' || timeRaw === 'night' || timeRaw === 'auto'
      ? timeRaw
      : 'auto';

  const themeRaw = raw.default_theme ?? raw.defaultTheme;
  const defaultTheme: ThemeStyle = themeRaw === 'rally' ? 'rally' : 'riso';

  const inkUrlRaw = raw.museum_ink_url ?? raw.museumInkUrl;
  const rallyUrlRaw = raw.museum_rally_url ?? raw.museumRallyUrl;

  return {
    gamesEnabled: {
      ...DEFAULT_CONFIG.gamesEnabled,
      ...gamesRaw,
    },
    driveSpeed:
      typeof raw.driveSpeed === 'number' && raw.driveSpeed > 0.3 && raw.driveSpeed <= 2.5
        ? raw.driveSpeed
        : DEFAULT_CONFIG.driveSpeed,
    trailsEnabled:
      typeof raw.trailsEnabled === 'boolean' ? raw.trailsEnabled : DEFAULT_CONFIG.trailsEnabled,
    timeMode: validTime,
    defaultTheme,
    museumInkUrl:
      typeof inkUrlRaw === 'string' && inkUrlRaw.trim().length > 0
        ? inkUrlRaw.trim()
        : DEFAULT_CONFIG.museumInkUrl,
    museumRallyUrl: typeof rallyUrlRaw === 'string' ? rallyUrlRaw.trim() : DEFAULT_CONFIG.museumRallyUrl,
    ghigliottinaRounds:
      Array.isArray(raw.ghigliottinaRounds) && raw.ghigliottinaRounds.length > 0
        ? (raw.ghigliottinaRounds as MvccaConfig['ghigliottinaRounds'])
        : DEFAULT_CONFIG.ghigliottinaRounds,
    ruotaPhrases:
      Array.isArray(raw.ruotaPhrases) && raw.ruotaPhrases.length > 0
        ? (raw.ruotaPhrases as MvccaConfig['ruotaPhrases'])
        : DEFAULT_CONFIG.ruotaPhrases,
    enigmaClues:
      Array.isArray(raw.enigmaClues) && raw.enigmaClues.length >= 3
        ? (raw.enigmaClues as string[])
        : DEFAULT_CONFIG.enigmaClues,
    signs:
      Array.isArray(raw.signs) && raw.signs.length > 0
        ? (raw.signs as string[])
        : DEFAULT_CONFIG.signs,
    logoUrl:
      typeof raw.logoUrl === 'string' && raw.logoUrl.length > 0
        ? raw.logoUrl
        : DEFAULT_CONFIG.logoUrl,
  };
}

export async function fetchMvccaConfig(): Promise<MvccaConfig> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 3200);
  try {
    const res = await fetch('https://mvcca.altervista.org/wp-json/mvcca/v1/config', {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    window.clearTimeout(timeout);
    if (!res.ok) return DEFAULT_CONFIG;
    const raw = (await res.json()) as Record<string, unknown>;
    return parseMvccaConfig(raw);
  } catch {
    window.clearTimeout(timeout);
    return DEFAULT_CONFIG;
  }
}
