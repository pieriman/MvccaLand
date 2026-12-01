export interface MuseumCategory {
  id: number;
  name: string;
  slug: string;
  count: number;
}

export interface MuseumArtwork {
  id: number;
  title: string;
  excerpt: string;
  content: string;
  contentHtml: string;
  featuredImageUrl: string | null;
  img3d: string | null;
  imgFull: string | null;
  ratio: number;
  categoryIds: number[];
  categoryNames: string[];
  tags: string[];
  authors: string[];
  acfEntries: { key: string; value: string }[];
  link: string;
  date: string;
  accentHex: string;
}

export interface MuseumExhibitionData {
  categories: MuseumCategory[];
  artworks: MuseumArtwork[];
  source: 'wordpress' | 'empty' | 'error';
  errorMessage?: string;
}

const ACCENT_PALETTE = ['#FF48B0', '#0078BF', '#FFB511', '#E85D4A', '#4DB870'];

export function stripHtmlEntities(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&rsquo;|&lsquo;/gi, "'")
    .replace(/&rdquo;|&ldquo;/gi, '"')
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
    .replace(/&hellip;/gi, '...')
    .replace(/&agrave;/gi, 'à')
    .replace(/&egrave;/gi, 'è')
    .replace(/&eacute;/gi, 'é')
    .replace(/&igrave;/gi, 'ì')
    .replace(/&ograve;/gi, 'ò')
    .replace(/&ugrave;/gi, 'ù')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractAcfEntries(acfRaw: unknown): { key: string; value: string }[] {
  if (!acfRaw || typeof acfRaw !== 'object' || Array.isArray(acfRaw)) return [];
  const entries: { key: string; value: string }[] = [];
  for (const [key, val] of Object.entries(acfRaw as Record<string, unknown>)) {
    if (val === null || val === undefined || val === '') continue;
    if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
      entries.push({ key, value: String(val) });
    } else if (Array.isArray(val)) {
      const flat = val
        .map((item) => {
          if (typeof item === 'string' || typeof item === 'number') return String(item);
          if (item && typeof item === 'object' && 'name' in item) {
            return String((item as { name: unknown }).name);
          }
          return '';
        })
        .filter(Boolean);
      if (flat.length > 0) entries.push({ key, value: flat.join(', ') });
    }
  }
  return entries;
}

function normalizeStringList(raw: unknown): string[] {
  if (!raw) return [];
  if (typeof raw === 'string') {
    const clean = stripHtmlEntities(raw);
    return clean ? [clean] : [];
  }
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const clean = stripHtmlEntities(item);
      if (clean) out.push(clean);
    } else if (item && typeof item === 'object' && 'name' in item) {
      const clean = stripHtmlEntities(String((item as { name: unknown }).name));
      if (clean) out.push(clean);
    }
  }
  return out;
}

function extractAuthors(postRaw: Record<string, unknown>, embedded: Record<string, unknown>): string[] {
  const out = new Set<string>();

  for (const directKey of ['authors', 'autori', 'autori-opera']) {
    normalizeStringList(postRaw[directKey]).forEach((a) => out.add(a));
  }

  const acf = postRaw.acf as Record<string, unknown> | undefined;
  if (acf && typeof acf === 'object') {
    for (const k of ['autori-opera', 'autori_opera', 'autore', 'autori']) {
      normalizeStringList(acf[k]).forEach((a) => out.add(a));
    }
  }

  const wpTerms = embedded['wp:term'];
  if (Array.isArray(wpTerms)) {
    for (const group of wpTerms) {
      if (!Array.isArray(group)) continue;
      for (const term of group) {
        if (!term || typeof term !== 'object') continue;
        const t = term as { taxonomy?: string; name?: string };
        if (
          (t.taxonomy === 'autori-opera' || t.taxonomy === 'autore' || t.taxonomy === 'autori') &&
          t.name
        ) {
          out.add(stripHtmlEntities(t.name));
        }
      }
    }
  }

  if (out.size === 0 && Array.isArray(embedded.author) && embedded.author[0]) {
    const a0 = embedded.author[0] as { name?: string };
    if (a0.name) out.add(a0.name);
  }

  return out.size > 0 ? Array.from(out) : ['Collettivo MVCCA'];
}

function parseRatio(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? parseFloat(raw) : NaN;
  if (!Number.isFinite(n) || n <= 0.25 || n >= 4.5) return 1.33;
  return n;
}

/**
 * Parses the custom CORS-enabled endpoint:
 * https://mvcca.altervista.org/wp-json/mvcca/v1/museum-data
 * Expected shape: { categories: [...], posts: [...] }
 */
export function parseMvccaMuseumData(raw: unknown): MuseumExhibitionData {
  if (!raw || typeof raw !== 'object') {
    return {
      categories: [],
      artworks: [],
      source: 'error',
      errorMessage: 'Formato dati Museo WordPress non valido.',
    };
  }
  const obj = raw as Record<string, unknown>;
  const categoriesRaw = Array.isArray(obj.categories) ? obj.categories : [];
  const postsRaw = Array.isArray(obj.posts) ? obj.posts : [];

  const mainCatByKey = new Map<string, MuseumCategory>();
  const allRawCatsById = new Map<number, { id: number; name: string; slug: string; parent: number; count: number }>();

  categoriesRaw.forEach((c, idx) => {
    if (typeof c === 'string') {
      const name = stripHtmlEntities(c);
      if (name && name.toLowerCase() !== 'senza categoria' && name.toLowerCase() !== 'uncategorized') {
        const entry = { id: idx + 1, name, slug: name.toLowerCase(), count: 0 };
        mainCatByKey.set(name.toLowerCase(), entry);
        allRawCatsById.set(entry.id, { ...entry, parent: 0 });
      }
      return;
    }
    if (!c || typeof c !== 'object') return;
    const rec = c as Record<string, unknown>;
    const id = Number(rec.id) || idx + 1;
    const name = typeof rec.name === 'string' ? stripHtmlEntities(rec.name) : '';
    const slug = typeof rec.slug === 'string' ? rec.slug : name.toLowerCase();
    const count = typeof rec.count === 'number' ? rec.count : 0;
    const parent = Number(rec.parent) || 0;
    if (!name || slug === 'uncategorized' || name.toLowerCase() === 'senza categoria') return;
    allRawCatsById.set(id, { id, name, slug, parent, count });
    if (parent === 0) {
      mainCatByKey.set(name.toLowerCase(), { id, name, slug, count });
    }
  });

  const resolveRootCategoryById = (catId: number): MuseumCategory | null => {
    let cur = allRawCatsById.get(catId);
    let guard = 0;
    while (cur && cur.parent > 0 && guard < 8) {
      cur = allRawCatsById.get(cur.parent);
      guard++;
    }
    if (!cur || cur.parent > 0) return null;
    return mainCatByKey.get(cur.name.toLowerCase()) ?? { id: cur.id, name: cur.name, slug: cur.slug, count: cur.count };
  };

  const rawByName = new Map<string, number>();
  allRawCatsById.forEach((v) => rawByName.set(v.name.toLowerCase(), v.id));

  const hasExplicitMainCats = mainCatByKey.size > 0;
  const archiveCategory: MuseumCategory = {
    id: 999999,
    name: 'Archivio Generale',
    slug: 'archivio-generale',
    count: 0,
  };
  let usedArchive = false;

  const artworks: MuseumArtwork[] = [];
  postsRaw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const p = item as Record<string, unknown>;
    const embedded = (p._embedded && typeof p._embedded === 'object' ? p._embedded : {}) as Record<
      string,
      unknown
    >;

    const rawTitle =
      typeof p.title === 'string'
        ? p.title
        : (p.title as { rendered?: string } | undefined)?.rendered || '';
    const title = stripHtmlEntities(rawTitle);
    if (!title) return;

    const rawContent =
      typeof p.content === 'string'
        ? p.content
        : (p.content as { rendered?: string } | undefined)?.rendered || '';
    const rawExcerpt =
      typeof p.excerpt === 'string'
        ? p.excerpt
        : (p.excerpt as { rendered?: string } | undefined)?.rendered || '';

    const content = stripHtmlEntities(rawContent || rawExcerpt);
    const excerpt = stripHtmlEntities(rawExcerpt || content.slice(0, 140));

    const img3d = typeof p.img3d === 'string' && p.img3d.trim() ? p.img3d.trim() : null;
    const imgFull = typeof p.imgFull === 'string' && p.imgFull.trim() ? p.imgFull.trim() : null;
    const featuredImageUrl =
      imgFull ||
      img3d ||
      (typeof p.featuredImageUrl === 'string' && p.featuredImageUrl.trim() ? p.featuredImageUrl.trim() : null);

    const resolvedNames: string[] = [];
    const resolvedIds: number[] = [];

    const addMainEntry = (entry: MuseumCategory) => {
      if (!resolvedNames.some((n) => n.toLowerCase() === entry.name.toLowerCase())) {
        resolvedNames.push(entry.name);
        resolvedIds.push(entry.id);
      }
    };

    if (Array.isArray(p.categoryIds)) {
      for (const rawId of p.categoryIds) {
        const root = resolveRootCategoryById(Number(rawId));
        if (root) addMainEntry(root);
      }
    }

    const catList = normalizeStringList(p.categories).filter(
      (c) => c.toLowerCase() !== 'senza categoria' && c.toLowerCase() !== 'uncategorized'
    );
    for (const cn of catList) {
      const key = cn.toLowerCase();
      const existingMain = mainCatByKey.get(key);
      if (existingMain) {
        addMainEntry(existingMain);
        continue;
      }
      const rawId = rawByName.get(key);
      if (rawId !== undefined) {
        const root = resolveRootCategoryById(rawId);
        if (root) addMainEntry(root);
        continue;
      }
      if (!hasExplicitMainCats) {
        const entry = { id: mainCatByKey.size + 100, name: cn, slug: key, count: 0 };
        mainCatByKey.set(key, entry);
        addMainEntry(entry);
      }
    }

    if (resolvedNames.length === 0) {
      usedArchive = true;
      archiveCategory.count += 1;
      addMainEntry(archiveCategory);
    }

    const tags = normalizeStringList(p.tags);
    const authors = extractAuthors(p, embedded);
    const acfEntries = extractAcfEntries(p.acf);
    const ratio = parseRatio(p.ratio);

    artworks.push({
      id: Number(p.id) || idx + 1,
      title,
      excerpt: excerpt || content.slice(0, 140),
      content: content || excerpt || '',
      contentHtml: rawContent || '',
      featuredImageUrl,
      img3d,
      imgFull,
      ratio,
      categoryIds: resolvedIds,
      categoryNames: resolvedNames,
      tags,
      authors,
      acfEntries,
      link: typeof p.link === 'string' && p.link ? p.link : 'https://mvcca.altervista.org/museo-3/',
      date: typeof p.date === 'string' ? p.date.slice(0, 10) : '2025-26',
      accentHex: ACCENT_PALETTE[idx % ACCENT_PALETTE.length],
    });
  });

  if (artworks.length === 0) {
    return {
      categories: [],
      artworks: [],
      source: 'empty',
      errorMessage: 'Nessuna opera pubblicata presente nel database Museo MVCCA.',
    };
  }

  // Create 1 separate room for every Main Category in `categories`, plus Archivio Generale if needed
  const categories: MuseumCategory[] = Array.from(mainCatByKey.values());
  if (usedArchive) {
    categories.push(archiveCategory);
  }

  return {
    categories,
    artworks,
    source: 'wordpress',
  };
}

export function parseWpMuseumData(
  categoriesRaw: unknown[],
  postsRaw: unknown[]
): MuseumExhibitionData {
  const catMap = new Map<number, MuseumCategory>();
  const allCatsById = new Map<number, { id: number; name: string; slug: string; parent: number; count: number }>();

  if (Array.isArray(categoriesRaw)) {
    for (const c of categoriesRaw) {
      if (!c || typeof c !== 'object') continue;
      const rec = c as Record<string, unknown>;
      const id = Number(rec.id);
      const name = typeof rec.name === 'string' ? stripHtmlEntities(rec.name) : '';
      const slug = typeof rec.slug === 'string' ? rec.slug : '';
      const count = typeof rec.count === 'number' ? rec.count : 0;
      const parent = Number(rec.parent) || 0;
      if (!id || !name || slug === 'uncategorized' || name.toLowerCase() === 'senza categoria') {
        continue;
      }
      allCatsById.set(id, { id, name, slug, parent, count });
      if (parent === 0) {
        catMap.set(id, { id, name, slug, count });
      }
    }
  }

  const resolveRootCat = (cid: number): MuseumCategory | null => {
    let cur = allCatsById.get(cid);
    let guard = 0;
    while (cur && cur.parent > 0 && guard < 8) {
      cur = allCatsById.get(cur.parent);
      guard++;
    }
    if (!cur || cur.parent > 0) return catMap.get(cid) ?? null;
    return catMap.get(cur.id) ?? { id: cur.id, name: cur.name, slug: cur.slug, count: cur.count };
  };

  const artworks: MuseumArtwork[] = [];
  if (Array.isArray(postsRaw)) {
    postsRaw.forEach((rawItem, idx) => {
      if (!rawItem || typeof rawItem !== 'object') return;
      const p = rawItem as Record<string, unknown>;
      const embedded = (p._embedded && typeof p._embedded === 'object' ? p._embedded : {}) as Record<
        string,
        unknown
      >;

      const titleObj = p.title as { rendered?: string } | undefined;
      const excerptObj = p.excerpt as { rendered?: string } | undefined;
      const contentObj = p.content as { rendered?: string } | undefined;

      const title = stripHtmlEntities(titleObj?.rendered || `Opera MVCCA #${idx + 1}`);
      const excerpt = stripHtmlEntities(excerptObj?.rendered || '');
      const content = stripHtmlEntities(contentObj?.rendered || excerpt);

      let featuredImageUrl: string | null = null;
      const media = embedded['wp:featuredmedia'];
      if (Array.isArray(media) && media[0] && typeof media[0] === 'object') {
        const m0 = media[0] as {
          source_url?: string;
          media_details?: { sizes?: { medium_large?: { source_url?: string }; large?: { source_url?: string } } };
        };
        featuredImageUrl =
          m0.media_details?.sizes?.medium_large?.source_url ||
          m0.media_details?.sizes?.large?.source_url ||
          m0.source_url ||
          null;
      }

      const rawCatIds: number[] = Array.isArray(p.categories)
        ? p.categories.map((n) => Number(n)).filter((n) => !Number.isNaN(n))
        : [];
      const categoryIds: number[] = [];
      const categoryNames: string[] = [];
      const tags: string[] = [];

      const pushMainCat = (entry: MuseumCategory) => {
        if (!categoryIds.includes(entry.id)) categoryIds.push(entry.id);
        if (!categoryNames.includes(entry.name)) categoryNames.push(entry.name);
      };

      rawCatIds.forEach((cid) => {
        const root = resolveRootCat(cid);
        if (root) pushMainCat(root);
      });

      const wpTerms = embedded['wp:term'];
      if (Array.isArray(wpTerms)) {
        for (const group of wpTerms) {
          if (!Array.isArray(group)) continue;
          for (const term of group) {
            if (!term || typeof term !== 'object') continue;
            const t = term as { id?: number; parent?: number; taxonomy?: string; name?: string; slug?: string };
            if (!t.name) continue;
            const cleanName = stripHtmlEntities(t.name);
            if (t.taxonomy === 'category') {
              if (t.slug !== 'uncategorized' && cleanName.toLowerCase() !== 'senza categoria') {
                if (t.id) {
                  const root = resolveRootCat(t.id);
                  if (root) {
                    pushMainCat(root);
                    continue;
                  }
                }
                if ((Number(t.parent) || 0) === 0 && categoriesRaw.length === 0) {
                  const id = t.id || catMap.size + 1;
                  const entry = { id, name: cleanName, slug: t.slug || cleanName.toLowerCase(), count: 1 };
                  catMap.set(id, entry);
                  pushMainCat(entry);
                }
              }
            } else if (t.taxonomy === 'post_tag') {
              tags.push(cleanName);
            }
          }
        }
      }

      const archiveEntry: MuseumCategory = {
        id: 999999,
        name: 'Archivio Generale',
        slug: 'archivio-generale',
        count: 0,
      };
      if (categoryNames.length === 0) {
        pushMainCat(archiveEntry);
      }

      artworks.push({
        id: Number(p.id) || idx + 1,
        title,
        excerpt: excerpt || content.slice(0, 140),
        content: content || excerpt || '',
        contentHtml: contentObj?.rendered || '',
        featuredImageUrl,
        img3d: null,
        imgFull: featuredImageUrl,
        ratio: 1.33,
        categoryIds,
        categoryNames,
        tags,
        authors: extractAuthors(p, embedded),
        acfEntries: extractAcfEntries(p.acf),
        link: typeof p.link === 'string' ? p.link : 'https://mvcca.altervista.org/museo-3/',
        date: typeof p.date === 'string' ? p.date.slice(0, 10) : '2025-26',
        accentHex: ACCENT_PALETTE[idx % ACCENT_PALETTE.length],
      });
    });
  }

  if (artworks.length === 0) {
    return {
      categories: [],
      artworks: [],
      source: 'empty',
      errorMessage: 'Nessuna opera pubblicata presente nel database Museo MVCCA.',
    };
  }

  const usedCategories = Array.from(catMap.values());
  if (artworks.some((a) => a.categoryNames.includes('Archivio Generale'))) {
    usedCategories.push({
      id: 999999,
      name: 'Archivio Generale',
      slug: 'archivio-generale',
      count: artworks.filter((a) => a.categoryNames.includes('Archivio Generale')).length,
    });
  }

  return {
    categories: usedCategories,
    artworks,
    source: 'wordpress',
  };
}

export async function fetchMuseumExhibition(): Promise<MuseumExhibitionData> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(
      `https://mvcca.altervista.org/wp-json/mvcca/v1/museum-data?t=${Date.now()}`,
      {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      }
    );
    window.clearTimeout(timeout);
    if (!res.ok) {
      return {
        categories: [],
        artworks: [],
        source: 'error',
        errorMessage: `Impossibile caricare le opere dal Museo WordPress (HTTP ${res.status}).`,
      };
    }
    const json = (await res.json()) as unknown;
    return parseMvccaMuseumData(json);
  } catch {
    window.clearTimeout(timeout);
    return {
      categories: [],
      artworks: [],
      source: 'error',
      errorMessage: 'Connessione al Museo WordPress non riuscita. Verifica la rete o riprova.',
    };
  }
}
