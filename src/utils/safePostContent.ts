export interface SafeTextSegment {
  text: string;
  bold?: boolean;
  italic?: boolean;
  href?: string;
}

export type SafeContentBlock =
  | { type: 'paragraph'; segments: SafeTextSegment[] }
  | { type: 'heading'; level: 1 | 2 | 3 | 4; segments: SafeTextSegment[] }
  | { type: 'blockquote'; segments: SafeTextSegment[] }
  | { type: 'list'; ordered: boolean; items: SafeTextSegment[][] }
  | { type: 'image'; src: string; alt: string; caption?: string }
  | { type: 'gallery'; images: { src: string; alt: string; caption?: string }[] }
  | { type: 'video'; src: string; poster?: string }
  | { type: 'iframe'; src: string; title: string; height: number };

const HTML_ENTITY_MAP: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  quot: '"',
  apos: "'",
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
  ndash: '–',
  mdash: '—',
  hellip: '...',
  lt: '<',
  gt: '>',
  agrave: 'à',
  egrave: 'è',
  eacute: 'é',
  igrave: 'ì',
  ograve: 'ò',
  ugrave: 'ù',
};

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&([a-z]+);/gi, (full, name: string) => HTML_ENTITY_MAP[name.toLowerCase()] ?? full);
}

export function validateSafeUrl(rawUrl: string | undefined, requireHttps = false): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = decodeHtmlEntities(rawUrl).trim();
  if (!trimmed) return null;
  // Normalize protocol-relative URLs to https:
  const normalized = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
  try {
    const parsed = new URL(normalized, 'https://mvcca.altervista.org');
    if (requireHttps) {
      return parsed.protocol === 'https:' ? parsed.toString() : null;
    }
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function normalizeYouTubeOrVimeoEmbedUrl(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (id) return `https://www.youtube-nocookie.com/embed/${id}`;
    }
    if ((host === 'youtube.com' || host === 'm.youtube.com') && u.pathname === '/watch') {
      const id = u.searchParams.get('v');
      if (id) return `https://www.youtube-nocookie.com/embed/${id}`;
    }
    if (host === 'vimeo.com') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (/^\d+$/.test(id)) return `https://player.vimeo.com/video/${id}`;
    }
  } catch {
    // ignore
  }
  return url;
}

function getAttr(attrStr: string, attrName: string): string | undefined {
  const re = new RegExp(`(?:^|\\s)${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = re.exec(attrStr);
  if (!m) return undefined;
  return m[1] ?? m[2] ?? m[3] ?? '';
}

function parseInlineSegments(
  fragment: string,
  state: { bold?: boolean; italic?: boolean; href?: string } = {}
): SafeTextSegment[] {
  const out: SafeTextSegment[] = [];
  const tokenRe = /<(\/?)(strong|b|em|i|a|br)\b([^>]*)>|([^<]+)/gi;
  let match: RegExpExecArray | null;
  const stack: typeof state[] = [{ ...state }];

  while ((match = tokenRe.exec(fragment)) !== null) {
    if (match[4] !== undefined) {
      const text = decodeHtmlEntities(match[4]).replace(/\s+/g, ' ');
      if (text) {
        const cur = stack[stack.length - 1];
        out.push({
          text,
          bold: cur.bold,
          italic: cur.italic,
          href: cur.href,
        });
      }
      continue;
    }

    const isClose = match[1] === '/';
    const tag = match[2].toLowerCase();
    const attrs = match[3] || '';

    if (tag === 'br') {
      out.push({ text: '\n' });
      continue;
    }

    if (isClose) {
      if (stack.length > 1) stack.pop();
    } else {
      const prev = stack[stack.length - 1];
      const next = { ...prev };
      if (tag === 'strong' || tag === 'b') next.bold = true;
      if (tag === 'em' || tag === 'i') next.italic = true;
      if (tag === 'a') {
        const href = validateSafeUrl(getAttr(attrs, 'href'), false);
        if (href) next.href = href;
      }
      stack.push(next);
    }
  }

  return out;
}

function stripScriptsAndStyles(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');
}

/**
 * Parses WordPress Gutenberg HTML (`post.content`) into structured, XSS-safe UI blocks:
 * supports paragraphs, headings, lists, blockquotes, extra images, multi-photo galleries,
 * HTML5 videos, and interactive https:// iframe embeds (Heyzine, Issuu, YouTube, Vimeo, etc.)
 * without ever injecting raw HTML via innerHTML or dangerouslySetInnerHTML.
 */
export function parseSafePostContent(rawHtml: string): SafeContentBlock[] {
  if (!rawHtml || typeof rawHtml !== 'string') return [];
  const cleaned = stripScriptsAndStyles(rawHtml).trim();
  if (!cleaned) return [];

  const blocks: SafeContentBlock[] = [];
  const standaloneImages: { src: string; alt: string; caption?: string }[] = [];

  const flushStandaloneImages = () => {
    if (standaloneImages.length === 1) {
      blocks.push({ type: 'image', ...standaloneImages[0] });
    } else if (standaloneImages.length > 1) {
      blocks.push({ type: 'gallery', images: [...standaloneImages] });
    }
    standaloneImages.length = 0;
  };

  // Extract media & block elements in document order
  const blockRe =
    /<(iframe|video)\b([^>]*)>([\s\S]*?)<\/\1>|<img\b([^>]*?)\/?>|<(h[1-4]|p|blockquote)\b([^>]*)>([\s\S]*?)<\/\5>|<(ul|ol)\b([^>]*)>([\s\S]*?)<\/\8>/gi;

  let m: RegExpExecArray | null;
  let matchedAny = false;

  while ((m = blockRe.exec(cleaned)) !== null) {
    matchedAny = true;

    if (m[1]) {
      flushStandaloneImages();
      const tag = m[1].toLowerCase();
      const attrs = m[2] || '';
      const inner = m[3] || '';

      if (tag === 'iframe') {
        const rawSrc = getAttr(attrs, 'src');
        const safeSrc = validateSafeUrl(rawSrc, true);
        if (safeSrc) {
          const embedSrc = normalizeYouTubeOrVimeoEmbedUrl(safeSrc);
          const title = decodeHtmlEntities(getAttr(attrs, 'title') || 'Contenuto incorporato MVCCA');
          const heightAttr = parseInt(getAttr(attrs, 'height') || '', 10);
          const height =
            Number.isFinite(heightAttr) && heightAttr >= 180 && heightAttr <= 900 ? heightAttr : 420;
          blocks.push({ type: 'iframe', src: embedSrc, title, height });
        }
      } else if (tag === 'video') {
        const directSrc = validateSafeUrl(getAttr(attrs, 'src'), false);
        const sourceMatch = /<source\b([^>]*)>/i.exec(inner);
        const childSrc = sourceMatch ? validateSafeUrl(getAttr(sourceMatch[1], 'src'), false) : null;
        const src = directSrc || childSrc;
        if (src) {
          const poster = validateSafeUrl(getAttr(attrs, 'poster'), false) || undefined;
          blocks.push({ type: 'video', src, poster });
        }
      }
      continue;
    }

    if (m[4] !== undefined) {
      const attrs = m[4];
      const src = validateSafeUrl(getAttr(attrs, 'src'), false);
      if (src) {
        const alt = decodeHtmlEntities(getAttr(attrs, 'alt') || 'Allegato opera MVCCA');
        standaloneImages.push({ src, alt });
      }
      continue;
    }

    if (m[5]) {
      flushStandaloneImages();
      const tag = m[5].toLowerCase();
      const inner = m[7] || '';
      // Check if paragraph/blockquote itself wraps an inline image, iframe, or video
      if (/<(iframe|img|video)\b/i.test(inner)) {
        const nested = parseSafePostContent(inner);
        blocks.push(...nested);
        continue;
      }
      const segments = parseInlineSegments(inner).filter((s) => s.text.trim().length > 0 || s.text === '\n');
      if (segments.length === 0) continue;

      if (tag.startsWith('h')) {
        const level = Number(tag.slice(1)) as 1 | 2 | 3 | 4;
        blocks.push({ type: 'heading', level, segments });
      } else if (tag === 'blockquote') {
        blocks.push({ type: 'blockquote', segments });
      } else {
        blocks.push({ type: 'paragraph', segments });
      }
      continue;
    }

    if (m[8]) {
      flushStandaloneImages();
      const ordered = m[8].toLowerCase() === 'ol';
      const inner = m[10] || '';
      const items: SafeTextSegment[][] = [];
      const liRe = /<li\b[^>]*>([\s\S]*?)<\/li>/gi;
      let liMatch: RegExpExecArray | null;
      while ((liMatch = liRe.exec(inner)) !== null) {
        const segs = parseInlineSegments(liMatch[1]).filter((s) => s.text.trim().length > 0);
        if (segs.length > 0) items.push(segs);
      }
      if (items.length > 0) {
        blocks.push({ type: 'list', ordered, items });
      }
    }
  }

  flushStandaloneImages();

  // Check for plain YouTube/Vimeo watch URLs in plain text paragraphs (WordPress oEmbed fallback)
  if (!matchedAny) {
    const text = decodeHtmlEntities(cleaned.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (text) {
      blocks.push({ type: 'paragraph', segments: [{ text }] });
    }
  }

  return blocks;
}
