export const PROFANITY_ALERT_MESSAGE =
  'Ehi, sei in un museo! Linguaggio da ufficio stampa, per favore 🐮';

export const MAX_CHAT_LENGTH = 100;
export const CHAT_RATE_LIMIT_MS = 2000;

export const QUICK_EMOTES = [
  'Muu!',
  'Ciao!',
  'Sali al Museo!',
  'Sfida a Go-Kart?',
  'Bowling?',
  'Che brief assurdo!',
] as const;

export type QuickEmote = (typeof QUICK_EMOTES)[number];

/**
 * Long / unambiguous profanity, slurs, insults and Italian/English blasphemies.
 * Safe to check as substrings on collapsed/normalized text (no false positives on common Italian words).
 */
const SUBSTRING_BANNED_TERMS: readonly string[] = [
  // Italian profanity & compounds
  'vaffanculo',
  'fanculo',
  'cazzo',
  'cazzi',
  'cazzata',
  'cazzate',
  'cazzone',
  'cazzuto',
  'testadicazzo',
  'coglione',
  'coglioni',
  'coglionata',
  'rincoglionito',
  'scoglionato',
  'stronzo',
  'stronza',
  'stronzi',
  'stronzata',
  'stronzate',
  'puttana',
  'puttane',
  'puttanata',
  'figliodiputtana',
  'figliadiputtana',
  'troia',
  'troie',
  'troiata',
  'zoccola',
  'zoccole',
  'mignotta',
  'mignotte',
  'bagascia',
  'merda',
  'merde',
  'merdoso',
  'merdosa',
  'pezzodimerda',
  'minchia',
  'minchione',
  'minchiata',
  'bastardo',
  'bastarda',
  'bastardi',
  'frocio',
  'froci',
  'ricchione',
  'ricchioni',
  'finocchio',
  'pompino',
  'pompini',
  'sborra',
  'sborrare',
  'segaiolo',
  'inculare',
  'inculato',
  'inculata',
  'rottinculo',
  'culattone',
  'cornuto',
  'cornuta',
  'deficiente',
  'imbecille',
  'idiota',
  'ritardato',
  'handicappato',
  'mongoloide',
  'spastico',
  // Italian blasphemies (bestemmie) & variants
  'porcodio',
  'dioporco',
  'diocane',
  'canedio',
  'porcamadonna',
  'madonnaputtana',
  'madonnatroia',
  'madonnacagna',
  'madonnaladra',
  'diomaledetto',
  'dioboia',
  'diomerda',
  'dioinfame',
  'diobastardo',
  'diobestia',
  'diocoglione',
  'diocristo',
  'porcocristo',
  'cristoporco',
  'cristomadonna',
  'porcozio',
  'porcoallah',
  'diofa',
  'dioserpe',
  'mannaggiaildio',
  'mannaggiadio',
  'mannaggiacristo',
  'orcobio',
  'orcodio',
  // English profanity & slurs
  'fuck',
  'fucker',
  'fucking',
  'motherfucker',
  'bullshit',
  'horseshit',
  'asshole',
  'bitch',
  'bitches',
  'sonofabitch',
  'dickhead',
  'cocksucker',
  'nigger',
  'nigga',
  'faggot',
  'whore',
  'retard',
  'retarded',
  'dumbass',
  'jackass',
  'shithead',
  'wanker',
  'twat',
  'bellend',
];

/**
 * Short terms that could appear inside innocent words ("assolutamente", "classico", "audio", "fatica")
 * -> matched strictly as standalone tokens after space/symbol normalization.
 */
const EXACT_TOKEN_BANNED_TERMS: ReadonlySet<string> = new Set([
  'culo',
  'culi',
  'figa',
  'fighe',
  'fica',
  'fiche',
  'fregna',
  'mona',
  'pippa',
  'sega',
  'shit',
  'cunt',
  'dick',
  'cock',
  'piss',
  'slut',
  'fag',
  'ass',
  'wtf',
  'stfu',
  'kys',
]);

const EXACT_PHRASE_BANNED_TERMS: readonly string[] = [
  'porco dio',
  'dio porco',
  'dio cane',
  'cane dio',
  'porca madonna',
  'madonna puttana',
  'madonna troia',
  'porco cristo',
  'dio boia',
  'dio bestia',
  'dio bastardo',
  'dio merda',
  'dio infame',
  'testa di cazzo',
  'pezzo di merda',
  'figlio di puttana',
  'figlia di puttana',
  'va fa nculo',
  'vaffa nculo',
  'son of a bitch',
  'suck my dick',
];

function mapLeetspeak(raw: string): string {
  return raw
    .replace(/0/g, 'o')
    .replace(/3/g, 'e')
    .replace(/1/g, 'i')
    .replace(/!/g, 'i')
    .replace(/\|/g, 'i')
    .replace(/@/g, 'a')
    .replace(/4/g, 'a')
    .replace(/\$/g, 's')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/€/g, 'e');
}

function stripDiacritics(raw: string): string {
  return raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Collapses sequences of 3+ identical characters down to 2 (or 1) to defeat
 * elongation obfuscations like "caaaazzzoooo" -> "caazzoo" / "cazo".
 */
function collapseRepeats(text: string, maxRun: number): string {
  if (maxRun <= 1) {
    return text.replace(/(.)\1+/g, '$1');
  }
  return text.replace(/(.)\1{2,}/g, '$1$1');
}

/**
 * Joins runs of single-letter space-separated tokens ("c a z z o" -> "cazzo")
 * while keeping real multi-letter word boundaries intact.
 */
function joinSpacedSingleLetters(tokens: string[]): string[] {
  const out: string[] = [];
  let buf = '';
  for (const tok of tokens) {
    if (tok.length === 1) {
      buf += tok;
    } else {
      if (buf.length > 0) {
        out.push(buf);
        buf = '';
      }
      out.push(tok);
    }
  }
  if (buf.length > 0) out.push(buf);
  return out;
}

export function normalizeForProfanityCheck(input: string): {
  spaced: string;
  squashed: string;
  collapsed: string;
  tokens: string[];
} {
  const ascii = stripDiacritics(input).toLowerCase();
  const leet = mapLeetspeak(ascii);
  // Treat punctuation/symbols between letters cleanly so "c.a.z.z.o" becomes single-letter tokens ["c","a","z","z","o"]
  const rawTokens = leet
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const joinedTokens = joinSpacedSingleLetters(rawTokens);
  const spaced = joinedTokens.join(' ');
  const squashed = rawTokens.join('');
  const collapsed = collapseRepeats(squashed, 1);
  return { spaced, squashed, collapsed, tokens: joinedTokens };
}

export function containsProfanity(input: string): boolean {
  if (!input || !input.trim()) return false;
  const { spaced, squashed, collapsed, tokens } = normalizeForProfanityCheck(input);
  const spacedCollapsed2 = collapseRepeats(spaced, 2);
  const squashedCollapsed2 = collapseRepeats(squashed, 2);

  for (const phrase of EXACT_PHRASE_BANNED_TERMS) {
    if (spaced.includes(phrase) || spacedCollapsed2.includes(phrase)) {
      return true;
    }
  }

  for (const tok of tokens) {
    const t1 = collapseRepeats(tok, 1);
    const t2 = collapseRepeats(tok, 2);
    if (
      EXACT_TOKEN_BANNED_TERMS.has(tok) ||
      EXACT_TOKEN_BANNED_TERMS.has(t1) ||
      EXACT_TOKEN_BANNED_TERMS.has(t2)
    ) {
      return true;
    }
  }

  for (const term of SUBSTRING_BANNED_TERMS) {
    const term1 = collapseRepeats(term, 1);
    if (
      squashed.includes(term) ||
      squashedCollapsed2.includes(term) ||
      collapsed.includes(term1)
    ) {
      return true;
    }
  }

  return false;
}

export function validateChatMessage(
  input: string
):
  | { ok: true; text: string }
  | { ok: false; reason: 'empty' | 'too_long' | 'profanity'; message: string } {
  const cleaned = input.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return { ok: false, reason: 'empty', message: 'Scrivi un messaggio prima di inviare.' };
  }
  if (cleaned.length > MAX_CHAT_LENGTH) {
    return {
      ok: false,
      reason: 'too_long',
      message: `Massimo ${MAX_CHAT_LENGTH} caratteri per messaggio.`,
    };
  }
  if (containsProfanity(cleaned)) {
    return {
      ok: false,
      reason: 'profanity',
      message: PROFANITY_ALERT_MESSAGE,
    };
  }
  return { ok: true, text: cleaned };
}

export function filterIncomingChatText(input: string): string {
  const safe = String(input ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CHAT_LENGTH);
  if (!safe) return '';
  if (containsProfanity(safe)) {
    return '🐮 [Linguaggio moderato dall’ufficio stampa]';
  }
  return safe;
}

export function generateFallbackNickname(seedNum?: number): string {
  const num =
    typeof seedNum === 'number' && Number.isFinite(seedNum)
      ? Math.max(10, Math.min(99, Math.round(seedNum)))
      : 10 + Math.floor(Math.random() * 89);
  return `Creativo #${num}`;
}

export function validateNickname(
  input: string,
  fallback = generateFallbackNickname()
): { ok: true; nickname: string } | { ok: false; nickname: string; message: string } {
  const trimmed = input.replace(/\s+/g, ' ').trim().slice(0, 22);
  if (!trimmed) {
    return { ok: true, nickname: fallback };
  }
  if (containsProfanity(trimmed)) {
    return {
      ok: false,
      nickname: fallback,
      message: PROFANITY_ALERT_MESSAGE,
    };
  }
  return { ok: true, nickname: trimmed };
}

export function canSendChatNow(
  lastSentAtMs: number,
  nowMs = Date.now(),
  cooldownMs = CHAT_RATE_LIMIT_MS
): { allowed: boolean; waitMs: number } {
  const elapsed = nowMs - lastSentAtMs;
  if (elapsed >= cooldownMs) {
    return { allowed: true, waitMs: 0 };
  }
  return { allowed: false, waitMs: Math.max(0, cooldownMs - elapsed) };
}
