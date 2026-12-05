import {
  GameId,
  GarageConfig,
  GhigliottinaRound,
  HatId,
  MvccaConfig,
  RewardItem,
  RewardType,
  RuotaPhrase,
  ThemeStyle,
  TimeMode,
  VehicleId,
} from '../types/config';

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

export const RANDOMIZABLE_VEHICLES: readonly VehicleId[] = [
  'rally80',
  'apecar',
  'wacom',
  'muukart',
  'applemouse',
];

/** Unlocked roof accessories available for random first-visit assignment (excludes reward-locked crown). */
export const RANDOMIZABLE_HATS: readonly HatId[] = [
  'none',
  'apple',
  'chameleon',
  'clown',
  'horns',
  'stylus',
  'beret',
  'antenna',
];

/**
 * Generates a unique randomized vehicle, body color, and roof accessory for every brand-new visitor.
 */
export function generateRandomGarageConfig(rng: () => number = Math.random): GarageConfig {
  const pick = <T,>(arr: readonly T[]): T => {
    const raw = rng();
    const clamped = Number.isFinite(raw) ? Math.max(0, Math.min(0.9999999, raw)) : 0;
    return arr[Math.floor(clamped * arr.length)] ?? arr[0];
  };
  return {
    vehicle: pick(RANDOMIZABLE_VEHICLES),
    color: pick(VEHICLE_COLORS).hex,
    hat: pick(RANDOMIZABLE_HATS),
  };
}

export const DEFAULT_REWARDS_LIST: RewardItem[] = [
  {
    id: 'boost-turbo',
    name: '⚡ Turbo Creativo',
    cost: 35,
    type: 'boost',
    description: 'Sblocca il pulsante ⚡ Turbo (o tasto Shift) per scattare sulle salite di Chiusi.',
  },
  {
    id: 'trail-confetti',
    name: '🎊 Scia Coriandoli Multicolore',
    cost: 45,
    type: 'trail',
    description: 'Trasforma le tracce dietro alle ruote in coriandoli Risograph multicolore.',
  },
  {
    id: 'hat-crown',
    name: '👑 Corona da Art Director',
    cost: 60,
    type: 'hat',
    description: 'Sblocca la Corona da Art Director equipaggiabile sul tetto nel Garage.',
  },
  {
    id: 'heli-gold',
    name: '🚁 Elicottero Dorato MVCCA',
    cost: 90,
    type: 'heli',
    description: 'Vernicia l’elicottero di salvataggio e volo rapido in oro lucente.',
  },
  {
    id: 'badge-attestato',
    name: '📜 Attestato Creativo MVCCA',
    cost: 75,
    type: 'badge',
    description: 'Personalizza col tuo nome e scarica il diploma ufficiale PNG di MVCCA Land.',
  },
];

const FALLBACK_DISTRACTORS = [
  'PIETRA',
  'VETRO',
  'NEBBIA',
  'SABBIA',
  'FERRO',
  'NUVOLA',
  'SETA',
  'OMBRA',
  'VENTO',
  'CENERE',
];

function pickDistractor(correctWord: string, seedIdx: number): string {
  const upper = correctWord.trim().toUpperCase();
  for (let i = 0; i < FALLBACK_DISTRACTORS.length; i++) {
    const candidate = FALLBACK_DISTRACTORS[(seedIdx + i) % FALLBACK_DISTRACTORS.length];
    if (candidate !== upper) return candidate;
  }
  return 'ALTRO';
}

function normalizeRewardType(raw: string): RewardType {
  const t = raw.trim().toLowerCase();
  if (t === 'boost' || t === 'turbo') return 'boost';
  if (t === 'trail' || t === 'confetti' || t === 'scia') return 'trail';
  if (t === 'heli' || t === 'helicopter' || t === 'elicottero') return 'heli';
  if (t === 'hat' || t === 'crown' || t === 'corona' || t === 'cappello') return 'hat';
  return 'badge';
}

export function parseRewardsList(raw: unknown): RewardItem[] {
  const items: RewardItem[] = [];
  const lines: unknown[] = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
      : [];

  for (let i = 0; i < lines.length; i++) {
    const entry = lines[i];
    if (typeof entry === 'string') {
      const parts = entry.split('|').map((s) => s.trim());
      if (parts.length >= 4) {
        const id = parts[0] || `reward-${i + 1}`;
        const name = parts[1] || `Premio ${i + 1}`;
        const cost = Math.max(0, Number.parseInt(parts[2], 10) || 30);
        const type = normalizeRewardType(parts[3]);
        const description = parts[4];
        items.push({ id, name, cost, type, description });
      }
    } else if (entry && typeof entry === 'object') {
      const obj = entry as Record<string, unknown>;
      const id = String(obj.id ?? `reward-${i + 1}`).trim();
      const name = String(obj.name ?? obj.nome ?? `Premio ${i + 1}`).trim();
      const cost = Math.max(0, Number(obj.cost ?? obj.costo ?? 30) || 0);
      const type = normalizeRewardType(String(obj.type ?? obj.tipo ?? 'badge'));
      const description = typeof obj.description === 'string' ? obj.description : undefined;
      if (id && name) {
        items.push({ id, name, cost, type, description });
      }
    }
  }

  return items.length > 0 ? items : DEFAULT_REWARDS_LIST;
}

export function parseGhigliottinaRounds(raw: unknown): GhigliottinaRound[] {
  const out: GhigliottinaRound[] = [];
  const entries: unknown[] = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
      : [];

  entries.forEach((entry, idx) => {
    if (typeof entry === 'string') {
      const eqIdx = entry.indexOf('=');
      if (eqIdx === -1) return;
      const leftPart = entry.slice(0, eqIdx).trim();
      const rightPart = entry.slice(eqIdx + 1).trim();
      const [solRaw, hintRaw] = rightPart.split('|').map((s) => s.trim());
      const solution = (solRaw || '').toUpperCase();
      if (!solution) return;

      const tokens = leftPart
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 5);
      if (tokens.length === 0) return;

      const pairs: [string, string][] = tokens.map((tok, pIdx) => {
        if (tok.includes('/')) {
          const [good, bad] = tok.split('/').map((s) => s.trim().toUpperCase());
          return [good || 'CARTA', bad || pickDistractor(good || 'CARTA', pIdx)];
        }
        const good = tok.toUpperCase();
        return [good, pickDistractor(good, pIdx + idx)];
      });

      out.push({
        id: `wp-round-${idx + 1}`,
        pairs,
        solution,
        hint: hintRaw || 'Trova il filo conduttore creativo tra i 5 indizi.',
      });
    } else if (entry && typeof entry === 'object') {
      const obj = entry as Record<string, unknown>;
      if (Array.isArray(obj.pairs) && typeof obj.solution === 'string') {
        const pairs: [string, string][] = (obj.pairs as unknown[])
          .slice(0, 5)
          .map((p, pIdx) => {
            if (Array.isArray(p) && p.length >= 2) {
              return [String(p[0]).toUpperCase(), String(p[1]).toUpperCase()];
            }
            const word = String(p).toUpperCase();
            return [word, pickDistractor(word, pIdx)];
          });
        if (pairs.length > 0) {
          out.push({
            id: typeof obj.id === 'string' ? obj.id : `round-${idx + 1}`,
            pairs,
            solution: obj.solution.trim().toUpperCase(),
            hint:
              typeof obj.hint === 'string' && obj.hint.trim().length > 0
                ? obj.hint.trim()
                : 'Trova il concetto che lega le 5 parole.',
          });
        }
      }
    }
  });

  return out.length > 0 ? out : DEFAULT_CONFIG.ghigliottinaRounds;
}

export function parseRuotaPhrases(raw: unknown): RuotaPhrase[] {
  const out: RuotaPhrase[] = [];
  const entries: unknown[] = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
      : [];

  for (const entry of entries) {
    if (typeof entry === 'string') {
      if (entry.includes('|')) {
        const [cat, phr] = entry.split('|').map((s) => s.trim());
        if (phr) {
          out.push({
            category: (cat || 'MANIFESTO MVCCA').toUpperCase(),
            phrase: phr.toUpperCase(),
          });
        }
      } else if (entry.trim().length > 2) {
        out.push({
          category: 'MANIFESTO MVCCA',
          phrase: entry.trim().toUpperCase(),
        });
      }
    } else if (entry && typeof entry === 'object') {
      const obj = entry as Record<string, unknown>;
      const phrase = String(obj.phrase ?? obj.frase ?? '').trim().toUpperCase();
      if (phrase.length > 1) {
        const category = String(obj.category ?? obj.categoria ?? 'MANIFESTO MVCCA')
          .trim()
          .toUpperCase();
        out.push({ category, phrase });
      }
    }
  }

  return out.length > 0 ? out : DEFAULT_CONFIG.ruotaPhrases;
}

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
  startCoins: 50,
  rewardsList: DEFAULT_REWARDS_LIST,
  ghigliottinaRounds: [
    {
      id: 'round-1',
      pairs: [
        ['STAMPA', 'DIGITALE'],
        ['ROSA', 'VIOLA'],
        ['CARTA', 'PIETRA'],
        ['INCHIOSTRO', 'SABBIA'],
        ['DUPLICATORE', 'STAMPANTE'],
      ],
      solution: 'RISOGRAPH',
      hint: 'La macchina stampa preferita del laboratorio MVCCA',
    },
    {
      id: 'round-2',
      pairs: [
        ['CAPPELLO', 'SCIARPA'],
        ['VALDICHIANA', 'MAREMMA'],
        ['CAMALEONTE', 'VOLPE'],
        ['PASCOLO', 'DESERTO'],
        ['MUU', 'BAU'],
      ],
      solution: 'CHIANINA',
      hint: 'Non chiamatela vacca davanti a una MVCCA',
    },
    {
      id: 'round-3',
      pairs: [
        ['ULTIMO', 'PRIMO'],
        ['TAVOLETTA', 'PIETRA'],
        ['CAFFÈ', 'CAMOMILLA'],
        ['BRIEF', 'ROMANZO'],
        ['CHIUSI', 'MILANO'],
      ],
      solution: 'LABORATORIO',
      hint: 'Il luogo creativo in fondo al corridoio',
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

  const startCoinsRaw = raw.start_coins ?? raw.startCoins;
  const parsedStartCoins =
    typeof startCoinsRaw === 'number'
      ? Math.max(0, Math.round(startCoinsRaw))
      : typeof startCoinsRaw === 'string' && !Number.isNaN(Number(startCoinsRaw))
        ? Math.max(0, Math.round(Number(startCoinsRaw)))
        : DEFAULT_CONFIG.startCoins;

  const rewardsRaw = raw.rewards_list ?? raw.rewardsList;
  const ghigliottinaRaw = raw.ghigliottina_rounds ?? raw.ghigliottinaRounds;
  const ruotaRaw = raw.ruota_phrases ?? raw.ruotaPhrases;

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
    startCoins: parsedStartCoins,
    rewardsList: parseRewardsList(rewardsRaw),
    ghigliottinaRounds: parseGhigliottinaRounds(ghigliottinaRaw),
    ruotaPhrases: parseRuotaPhrases(ruotaRaw),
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
    const res = await fetch(`https://mvcca.altervista.org/wp-json/mvcca/v1/config?t=${Date.now()}`, {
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
