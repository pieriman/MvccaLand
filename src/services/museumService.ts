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
  source: 'wordpress' | 'fallback';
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
    return FALLBACK_MUSEUM_DATA;
  }
  const obj = raw as Record<string, unknown>;
  const categoriesRaw = Array.isArray(obj.categories) ? obj.categories : [];
  const postsRaw = Array.isArray(obj.posts) ? obj.posts : [];

  const mainCatByKey = new Map<string, MuseumCategory>();
  const allRawCatsById = new Map<number, { id: number; name: string; slug: string; parent: number; count: number }>();

  categoriesRaw.forEach((c, idx) => {
    if (typeof c === 'string') {
      const name = stripHtmlEntities(c);
      if (name && name.toLowerCase() !== 'senza categoria') {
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
        : (p.title as { rendered?: string } | undefined)?.rendered || `Opera MVCCA #${idx + 1}`;
    const rawContent =
      typeof p.content === 'string'
        ? p.content
        : (p.content as { rendered?: string } | undefined)?.rendered || '';
    const rawExcerpt =
      typeof p.excerpt === 'string'
        ? p.excerpt
        : (p.excerpt as { rendered?: string } | undefined)?.rendered || '';

    const title = stripHtmlEntities(rawTitle);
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

    const fallbackMain = Array.from(mainCatByKey.values())[0];
    if (resolvedNames.length === 0) {
      if (fallbackMain) {
        addMainEntry(fallbackMain);
      } else {
        const entry = { id: 100, name: 'Progetti', slug: 'progetti', count: 0 };
        mainCatByKey.set('progetti', entry);
        addMainEntry(entry);
      }
    }

    const tags = normalizeStringList(p.tags);
    const authors = extractAuthors(p, embedded);
    const acfEntries = extractAcfEntries(p.acf);
    const ratio = parseRatio(p.ratio);

    artworks.push({
      id: Number(p.id) || idx + 1,
      title,
      excerpt: excerpt || content.slice(0, 140),
      content: content || excerpt || 'Opera sperimentale realizzata nel laboratorio MVCCA.',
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

  const usedCategories = Array.from(mainCatByKey.values()).filter((c) =>
    artworks.some((a) => a.categoryNames.some((n) => n.toLowerCase() === c.name.toLowerCase()))
  );

  return {
    categories: usedCategories,
    artworks,
    source: artworks.length > 0 ? 'wordpress' : 'fallback',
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

      if (categoryNames.length === 0) {
        const firstMain = Array.from(catMap.values())[0];
        if (firstMain) {
          pushMainCat(firstMain);
        } else {
          categoryNames.push('Progetti');
        }
      }

      artworks.push({
        id: Number(p.id) || idx + 1,
        title,
        excerpt: excerpt || content.slice(0, 140),
        content: content || excerpt || 'Opera sperimentale realizzata nel laboratorio MVCCA.',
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

  const usedCategories = Array.from(catMap.values()).filter((c) =>
    artworks.some((a) => a.categoryIds.includes(c.id) || a.categoryNames.includes(c.name))
  );

  if (usedCategories.length === 0 && artworks.length > 0) {
    const names = Array.from(new Set(artworks.flatMap((a) => a.categoryNames)));
    names.forEach((n, i) => {
      usedCategories.push({ id: i + 1, name: n, slug: n.toLowerCase(), count: 1 });
    });
  }

  return {
    categories: usedCategories,
    artworks,
    source: artworks.length > 0 ? 'wordpress' : 'fallback',
  };
}

export const FALLBACK_MUSEUM_DATA: MuseumExhibitionData = {
  source: 'fallback',
  categories: [
    { id: 1, name: 'POSTER', slug: 'poster', count: 3 },
    { id: 2, name: 'FOTO', slug: 'foto', count: 3 },
    { id: 3, name: 'TIPOGRAFIA', slug: 'tipografia', count: 3 },
    { id: 4, name: 'VIDEO', slug: 'video', count: 2 },
  ],
  artworks: [
    {
      id: 101,
      title: 'Manifesto Chianina Fuori-Registro',
      excerpt: 'Serigrafia e stampa Risograph a due inchiostri per il brand MVCCA.',
      content:
        'Studio di identità visiva realizzato in laboratorio: la mucca Chianina con cappello da clown diventa emblema della comunicazione sperimentale a Chiusi.',
      featuredImageUrl: null,
      contentHtml: '',
      img3d: null,
      imgFull: null,
      ratio: 0.72,
      categoryIds: [1],
      categoryNames: ['POSTER'],
      tags: ['Risograph', 'Identità', 'Rosa Fluo'],
      authors: ['Quinta 25-26'],
      acfEntries: [
        { key: 'tecnica', value: 'Stampa Risograph 2 colori' },
        { key: 'formato', value: 'A3 · Carta Avorio 240g' },
      ],
      link: 'https://mvcca.altervista.org/museo-3/',
      date: '2026-03-14',
      accentHex: '#FF48B0',
    },
    {
      id: 102,
      title: 'Via delle Fontanelle · Geometrie',
      excerpt: 'Manifesto architettonico dedicato alla salita verso l IIS Valdichiana.',
      content:
        'Un omaggio grafico alle linee essenziali del palazzo a chiostro e della torre panoramica di Chiusi, tra curve di livello e caratteri grotteschi.',
      featuredImageUrl: null,
      contentHtml: '',
      img3d: null,
      imgFull: null,
      ratio: 1.4,
      categoryIds: [1],
      categoryNames: ['POSTER'],
      tags: ['Architettura', 'Chiusi', 'Poster'],
      authors: ['Quarta 25-26'],
      acfEntries: [{ key: 'tecnica', value: 'Vettoriale + Retino Halftone' }],
      link: 'https://mvcca.altervista.org/museo-3/',
      date: '2026-02-22',
      accentHex: '#0078BF',
    },
    {
      id: 103,
      title: 'Ogni Progetto È Un Esperimento',
      excerpt: 'Locandina manifesto per la mostra di fine anno del dipartimento.',
      content:
        'Composizione tipografica ad alto contrasto che celebra l errore creativo come punto di partenza di ogni brief d agenzia.',
      featuredImageUrl: null,
      contentHtml: '',
      img3d: null,
      imgFull: null,
      ratio: 0.75,
      categoryIds: [1],
      categoryNames: ['POSTER'],
      tags: ['Brief', 'Esperimento', 'Mostra'],
      authors: ['Terza 25-26'],
      acfEntries: [{ key: 'anno', value: '2025/26' }],
      link: 'https://mvcca.altervista.org/museo-3/',
      date: '2026-04-02',
      accentHex: '#FFB511',
    },
    {
      id: 201,
      title: 'Mattina in Valdichiana · Luce Calda',
      excerpt: 'Reportage fotografico sulle colline dorate tra Chiusi e il lago.',
      content:
        'Serie di scatti dedicati alla luce radente dell alba toscana, usata come riferimento cromatico per le palette naturali del territorio.',
      featuredImageUrl: null,
      contentHtml: '',
      img3d: null,
      imgFull: null,
      ratio: 1.5,
      categoryIds: [2],
      categoryNames: ['FOTO'],
      tags: ['Paesaggio', 'Toscana', 'Luce'],
      authors: ['Quinta 25-26'],
      acfEntries: [{ key: 'camera', value: 'Mirrorless 35mm f/2' }],
      link: 'https://mvcca.altervista.org/museo-3/',
      date: '2026-01-19',
      accentHex: '#E85D4A',
    },
    {
      id: 202,
      title: 'Dietro le Quinte del Lab',
      excerpt: 'Ritratti in bianco e nero e inchiostro rosa tra tavolette e caffè.',
      content:
        'Documentazione ironica della vita quotidiana all ultimo piano dell IIS Valdichiana: deadline, prove colore e scadenze improvvisate.',
      featuredImageUrl: null,
      contentHtml: '',
      img3d: null,
      imgFull: null,
      ratio: 1.33,
      categoryIds: [2],
      categoryNames: ['FOTO'],
      tags: ['Backstage', 'Laboratorio', 'Reportage'],
      authors: ['Marzio Rospi'],
      acfEntries: [{ key: 'luogo', value: 'Ultimo Piano · Chiusi' }],
      link: 'https://mvcca.altervista.org/museo-3/',
      date: '2026-02-08',
      accentHex: '#4DB870',
    },
    {
      id: 203,
      title: 'Oggetti Trovati in Archivio',
      excerpt: 'Still life di vecchi caratteri mobili e bozzetti su carta.',
      content:
        'Esplorazione macro di texture tipografiche, carte usurate e macchie d inchiostro recuperate dagli armadi del laboratorio.',
      featuredImageUrl: null,
      contentHtml: '',
      img3d: null,
      imgFull: null,
      ratio: 1.0,
      categoryIds: [2],
      categoryNames: ['FOTO'],
      tags: ['Still Life', 'Macro', 'Archivio'],
      authors: ['Quarta 25-26'],
      acfEntries: [{ key: 'serie', value: 'Archivio Vivo #04' }],
      link: 'https://mvcca.altervista.org/museo-3/',
      date: '2026-03-01',
      accentHex: '#0078BF',
    },
    {
      id: 301,
      title: 'Specimen Grotesk MVCCA',
      excerpt: 'Tavola tipografica sperimentale su griglia modulare.',
      content:
        'Studio su pesi, crenature e leggibilità estrema per titoli da manifesto e segnaletica museale.',
      featuredImageUrl: null,
      contentHtml: '',
      img3d: null,
      imgFull: null,
      ratio: 1.33,
      categoryIds: [3],
      categoryNames: ['TIPOGRAFIA'],
      tags: ['Type', 'Griglia', 'Specimen'],
      authors: ['Quinta 25-26'],
      acfEntries: [{ key: 'font', value: 'Manrope + Display Custom' }],
      link: 'https://mvcca.altervista.org/museo-3/',
      date: '2026-01-28',
      accentHex: '#FF48B0',
    },
    {
      id: 302,
      title: 'Si Scrive MVCCA, Si Legge Muu',
      excerpt: 'Fanzine pieghevole sulla fonetica immaginaria dell agenzia.',
      content:
        'Sedici pagine rilegate a punto metallico rosa, tra onomatopee rurali e riflessioni di semiotica visiva.',
      featuredImageUrl: null,
      contentHtml: '',
      img3d: null,
      imgFull: null,
      ratio: 1.4,
      categoryIds: [3],
      categoryNames: ['TIPOGRAFIA'],
      tags: ['Zine', 'Editoria', 'Ironia'],
      authors: ['Zia Marica'],
      acfEntries: [{ key: 'tiratura', value: '120 copie numerate' }],
      link: 'https://mvcca.altervista.org/museo-3/',
      date: '2026-02-11',
      accentHex: '#FFB511',
    },
    {
      id: 303,
      title: 'La Lettera A Segreta',
      excerpt: 'Glifo decostruito e ricomposto in quattro varianti cromatiche.',
      content:
        'Qual è il vero significato della A finale? Un indagine tipografica tra geometria, mistero e leggenda scolastica.',
      featuredImageUrl: null,
      contentHtml: '',
      img3d: null,
      imgFull: null,
      ratio: 0.85,
      categoryIds: [3],
      categoryNames: ['TIPOGRAFIA'],
      tags: ['Glifo', 'Enigma', 'Lettera A'],
      authors: ['Terza 25-26'],
      acfEntries: [{ key: 'livello', value: 'Top Secret' }],
      link: 'https://mvcca.altervista.org/museo-3/',
      date: '2026-03-20',
      accentHex: '#0078BF',
    },
    {
      id: 401,
      title: 'Rally su Via delle Fontanelle (Teaser)',
      excerpt: 'Motion graphic 24fps ispirato ai tornanti verso la scuola.',
      content:
        'Animazione frame-by-frame che mescola linee vettoriali nette, scie di polvere toscana e titoli cinetici.',
      featuredImageUrl: null,
      contentHtml: '',
      img3d: null,
      imgFull: null,
      ratio: 1.77,
      categoryIds: [4],
      categoryNames: ['VIDEO'],
      tags: ['Motion', 'Rally', 'Animazione'],
      authors: ['Quinta 25-26'],
      acfEntries: [{ key: 'durata', value: '01:18 min' }],
      link: 'https://mvcca.altervista.org/museo-3/',
      date: '2026-04-05',
      accentHex: '#E85D4A',
    },
    {
      id: 402,
      title: 'Pixel, Non Polvere · Spot Agenzia',
      excerpt: 'Corto ironico girato interamente tra i banchi di grafica.',
      content:
        'Uno sguardo brillante sul mestiere del grafico tra brief impossibili dell ultimo minuto e render che scaldano la stanza.',
      featuredImageUrl: null,
      contentHtml: '',
      img3d: null,
      imgFull: null,
      ratio: 1.77,
      categoryIds: [4],
      categoryNames: ['VIDEO'],
      tags: ['Spot', 'Regia', 'Agenzia'],
      authors: ['Quarta 25-26'],
      acfEntries: [{ key: 'durata', value: '02:04 min' }],
      link: 'https://mvcca.altervista.org/museo-3/',
      date: '2026-03-29',
      accentHex: '#4DB870',
    },
  ],
};

export async function fetchMuseumExhibition(): Promise<MuseumExhibitionData> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch('https://mvcca.altervista.org/wp-json/mvcca/v1/museum-data', {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    window.clearTimeout(timeout);
    if (res.ok) {
      const json = (await res.json()) as unknown;
      const parsed = parseMvccaMuseumData(json);
      if (parsed.artworks.length > 0) return parsed;
    }
  } catch {
    window.clearTimeout(timeout);
  }
  return FALLBACK_MUSEUM_DATA;
}
