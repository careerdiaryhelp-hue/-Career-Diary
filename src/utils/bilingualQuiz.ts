export type QuizLanguage = 'both' | 'hi' | 'en';

export interface BilingualResolution {
  hi: string;
  en: string;
  needsTranslationFor: 'en' | 'hi' | null;
}

export interface BilingualQuestionLike {
  id: string | number;
  topic?: string;
  subtopic?: string;
  difficulty?: string;
  question: string;
  question_en?: string;
  question_hi?: string;
  options: { [key: string]: string };
  options_en?: { [key: string]: string };
  options_hi?: { [key: string]: string };
  correct_answer: string;
  solution: string;
  solution_en?: string;
  solution_hi?: string;
  image?: string;
  images?: string[];
  explanation_image?: string;
  explanation_images?: string[];
}

const DEVANAGARI_RE = /[\u0900-\u097F]/;
const LATIN_WORD_RE = /[A-Za-z]{2,}/;
const LOWER_LATIN_RE = /[a-z]{2,}/;

const SHORT_CODE_RE = /^[A-Da-d0-9ivxIVX?.,\-\s]{1,5}$/;
const ACRONYM_RE =
  /^(?:e\.g\.|i\.e\.|etc\.|approx\.|pH|DNA|RNA|ATP|GDP|GNP|RBI|SSC|BSSC|UPSC|CPU|RAM|ROM|HTML|HTTP|URL|ISRO|DRDO|NATO|UNESCO|WHO|IMF|WTO|IUPAC|CGS|SI|BSO|ASO|MIG-21)$/i;

export function hasDevanagari(text: string): boolean {
  return DEVANAGARI_RE.test(text);
}

export function isNonTranslatableText(text: string): boolean {
  const trimmed = (text || '').trim();
  if (!trimmed) return true;
  if (/<img\b/i.test(trimmed)) return true;
  if (/^(?:https?:\/\/|\/quiz\/|\/images\/|data:image\/)/i.test(trimmed)) return true;
  if (/^[\d\s.,:%+\-*/=()[\]{}<>×÷°'"!?—–|]+$/.test(trimmed)) return true;

  const hasHi = hasDevanagari(trimmed);
  if (hasHi) return false;

  // For non-Hindi strings, skip pure uppercase reasoning codes/series like "DMW, GPZ, JSC, MVF, ?"
  if (!LOWER_LATIN_RE.test(trimmed) && !/\b[A-Z]{4,}\b/.test(trimmed)) {
    return true;
  }
  return !LATIN_WORD_RE.test(trimmed);
}

/**
 * Extracts Hindi and English parts from inline bilingual text formatted like:
 * "Hindi text... (English text...)" while preserving math/chemistry codes and acronyms.
 */
export function splitInlineBilingual(rawText: string): { hi: string; en: string } {
  const text = (rawText || '').trim();
  if (!text) return { hi: '', en: '' };

  const hasHi = hasDevanagari(text);
  const hasEn = LATIN_WORD_RE.test(text);
  if (!hasHi || !hasEn) {
    return { hi: hasHi ? text : '', en: !hasHi && hasEn ? text : '' };
  }

  // Normalize accidental double opening paren like "((What will replace..."
  const normalized = text.replace(/\(\(([A-Za-z])/g, '($1');

  const spans: { start: number; end: number; inner: string }[] = [];
  let depth = 0;
  let start = -1;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (ch === '(') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === ')' && depth > 0) {
      depth--;
      if (depth === 0 && start !== -1) {
        const inner = normalized.slice(start + 1, i);
        const trimmed = inner.trim();
        const noHi = !hasDevanagari(inner);
        const hasRealEnglish =
          /[A-Za-z]{3,}/.test(trimmed) && (trimmed.includes(' ') || trimmed.length >= 4);
        if (noHi && !SHORT_CODE_RE.test(trimmed) && !ACRONYM_RE.test(trimmed) && hasRealEnglish) {
          spans.push({ start, end: i + 1, inner: trimmed });
        }
        start = -1;
      }
    }
  }

  if (spans.length === 0) {
    return { hi: text, en: '' };
  }

  let hiOut = '';
  let enOut = '';
  let cursor = 0;

  for (const sp of spans) {
    const before = normalized.slice(cursor, sp.start);
    hiOut += before;

    const beforeLines = before.split('\n');
    const keptBefore = beforeLines
      .map(line => {
        if (!hasDevanagari(line)) return line;
        const listPrefix = line.match(/^\s*(\d+\.|[A-D]\.|[ivx]+\.)\s*/i);
        return listPrefix ? listPrefix[0] : '';
      })
      .join('\n');

    if (keptBefore.trim()) {
      enOut += keptBefore;
    } else if (enOut && !enOut.endsWith('\n') && !enOut.endsWith(' ')) {
      enOut += '\n';
    }
    enOut += sp.inner;
    cursor = sp.end;
  }

  const tail = normalized.slice(cursor);
  hiOut += tail;
  const tailKept = tail
    .split('\n')
    .filter(line => !hasDevanagari(line))
    .join('\n');
  if (tailKept.trim()) {
    enOut += (enOut.endsWith('\n') ? '' : '\n') + tailKept;
  }

  hiOut = hiOut
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([?:।.,])/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  enOut = enOut
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // Guard against parenthetical single-term glosses inside long Hindi-only prose (e.g., "'अवहट्ठ' (Avahatta) भाषा में...")
  if (hiOut.length > 40 && enOut.length < hiOut.length * 0.25) {
    return { hi: text, en: '' };
  }

  return { hi: hiOut || text, en: enOut };
}

export function resolveBilingualText(
  rawText: string,
  explicitHi?: string,
  explicitEn?: string,
  translatedMap?: Record<string, string>
): BilingualResolution {
  const base = (rawText || '').trim();
  const hiGiven = (explicitHi || '').trim();
  const enGiven = (explicitEn || '').trim();

  if (hiGiven && enGiven) {
    return { hi: hiGiven, en: enGiven, needsTranslationFor: null };
  }

  if (!base && !hiGiven && !enGiven) {
    return { hi: '', en: '', needsTranslationFor: null };
  }

  if (isNonTranslatableText(base || hiGiven || enGiven)) {
    const val = base || hiGiven || enGiven;
    return { hi: val, en: val, needsTranslationFor: null };
  }

  // Try inline bilingual splitting on base text
  const split = splitInlineBilingual(base);
  const hiText = hiGiven || split.hi || (!hasDevanagari(base) ? '' : base);
  const enText = enGiven || split.en || (!hasDevanagari(base) && LATIN_WORD_RE.test(base) ? base : '');

  if (hiText && enText) {
    return { hi: hiText, en: enText, needsTranslationFor: null };
  }

  if (hiText && !enText) {
    const cacheKey = `en:${hiText}`;
    const cachedEn = translatedMap?.[cacheKey];
    if (cachedEn) {
      return { hi: hiText, en: cachedEn, needsTranslationFor: null };
    }
    return { hi: hiText, en: '', needsTranslationFor: 'en' };
  }

  if (enText && !hiText) {
    const cacheKey = `hi:${enText}`;
    const cachedHi = translatedMap?.[cacheKey];
    if (cachedHi) {
      return { hi: cachedHi, en: enText, needsTranslationFor: null };
    }
    return { hi: '', en: enText, needsTranslationFor: 'hi' };
  }

  return { hi: base, en: base, needsTranslationFor: null };
}

export function splitTextIntoChunks(text: string, maxChars: number): string[] {
  const clean = (text || '').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const lines = clean.split('\n');
  const chunks: string[] = [];
  let current = '';

  const pushPiece = (piece: string) => {
    const p = piece.trim();
    if (!p) return;
    if (p.length <= maxChars) {
      if (current && current.length + p.length + 1 <= maxChars) {
        current += '\n' + p;
      } else {
        if (current) chunks.push(current);
        current = p;
      }
      return;
    }

    const sentences = p.split(/(?<=[।.?!])\s+/);
    for (const s of sentences) {
      if (s.length <= maxChars) {
        if (current && current.length + s.length + 1 <= maxChars) {
          current += ' ' + s;
        } else {
          if (current) chunks.push(current);
          current = s;
        }
      } else {
        let idx = 0;
        while (idx < s.length) {
          let end = Math.min(idx + maxChars, s.length);
          if (end < s.length) {
            const lastSpace = s.lastIndexOf(' ', end);
            if (lastSpace > idx + Math.min(80, Math.floor(maxChars / 3))) end = lastSpace;
          }
          const slice = s.slice(idx, end).trim();
          if (slice) {
            if (current) chunks.push(current);
            current = slice;
          }
          idx = end;
        }
      }
    }
  };

  for (const line of lines) {
    pushPiece(line);
  }
  if (current) chunks.push(current);
  return chunks;
}

export function extractClients5Text(data: unknown): string {
  if (typeof data === 'string') return data.trim();
  if (!Array.isArray(data) || data.length === 0) return '';
  if (typeof data[0] === 'string') {
    return data.filter((item): item is string => typeof item === 'string').join('').trim();
  }
  if (Array.isArray(data[0])) {
    return data
      .map((item: unknown) => (Array.isArray(item) && typeof item[0] === 'string' ? item[0] : ''))
      .join('')
      .trim();
  }
  return '';
}

function needsTranslationCheck(text: string, targetLang: 'en' | 'hi'): boolean {
  const clean = (text || '').trim();
  if (!clean || isNonTranslatableText(clean)) return false;
  if (targetLang === 'en') return hasDevanagari(clean);
  return !hasDevanagari(clean) && LATIN_WORD_RE.test(clean);
}

async function translateChunkViaClients5(
  chunk: string,
  targetLang: 'en' | 'hi',
  timeoutMs: number = 6000
): Promise<string | null> {
  const sourceLang: 'en' | 'hi' = targetLang === 'en' ? 'hi' : 'en';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${sourceLang}&tl=${targetLang}&q=${encodeURIComponent(chunk)}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    const out = extractClients5Text(data);
    if (!out || out === chunk.trim()) return null;
    if (targetLang === 'en' && hasDevanagari(out) && out.length >= chunk.length * 0.8) {
      // Check if it translated almost nothing
      const origHiCount = (chunk.match(/[\u0900-\u097F]/g) || []).length;
      const outHiCount = (out.match(/[\u0900-\u097F]/g) || []).length;
      if (origHiCount > 4 && outHiCount >= origHiCount * 0.8) return null;
    }
    return out;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function translateChunkViaMyMemory(
  chunk: string,
  targetLang: 'en' | 'hi',
  timeoutMs: number = 6000
): Promise<string | null> {
  const sourceLang: 'en' | 'hi' = targetLang === 'en' ? 'hi' : 'en';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=${sourceLang}|${targetLang}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data: any = await res.json();
    const translated = String(data?.responseData?.translatedText || '').trim();
    if (
      data?.responseStatus !== 200 ||
      !translated ||
      translated.includes('MYMEMORY WARNING') ||
      translated.includes('QUERY LENGTH LIMIT')
    ) {
      return null;
    }
    return translated;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function translateTextDirectlyInBrowser(
  text: string,
  targetLang: 'en' | 'hi'
): Promise<{ text: string; ok: boolean }> {
  const clean = (text || '').trim();
  if (!needsTranslationCheck(clean, targetLang)) {
    return { text: clean, ok: true };
  }

  // 1. Try clients5 directly (supports CORS, up to ~1200 chars per chunk)
  const c5Chunks = splitTextIntoChunks(clean, 1200);
  const c5Out: string[] = [];
  let c5Ok = true;
  for (const ch of c5Chunks) {
    if (!needsTranslationCheck(ch, targetLang)) {
      c5Out.push(ch);
      continue;
    }
    const tr = await translateChunkViaClients5(ch, targetLang);
    if (!tr) {
      c5Ok = false;
      break;
    }
    c5Out.push(tr);
  }
  if (c5Ok && c5Out.length > 0) {
    return { text: c5Out.join('\n').trim(), ok: true };
  }

  // 2. Fallback to MyMemory directly (supports CORS, <= 420 chars per chunk)
  const mmChunks = splitTextIntoChunks(clean, 420);
  const mmOut: string[] = [];
  let mmOk = true;
  for (const ch of mmChunks) {
    if (!needsTranslationCheck(ch, targetLang)) {
      mmOut.push(ch);
      continue;
    }
    const tr = await translateChunkViaMyMemory(ch, targetLang);
    if (!tr) {
      mmOk = false;
      mmOut.push(ch);
    } else {
      mmOut.push(tr);
    }
  }
  return { text: mmOut.join('\n').trim() || clean, ok: mmOk };
}

/**
 * Translates a batch of strings reliably:
 * 1) Uses /api/translate (multi-provider + server cache)
 * 2) Automatically falls back to direct CORS browser translation for any failed/untranslated items
 *    (so shared Cloudflare Worker outbound IPs hitting external rate limits never block the user).
 */
export async function translateTextsSmart(
  texts: string[],
  targetLang: 'en' | 'hi'
): Promise<{ translations: string[]; fallbackCount: number }> {
  const results = texts.map(t => String(t ?? '').trim());
  const pendingIndices: number[] = [];

  results.forEach((txt, idx) => {
    if (needsTranslationCheck(txt, targetLang)) {
      pendingIndices.push(idx);
    }
  });

  if (pendingIndices.length === 0) {
    return { translations: results, fallbackCount: 0 };
  }

  // Step 1: Try /api/translate
  const remainingIndices: number[] = [];
  try {
    const res = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        texts: pendingIndices.map(i => results[i]),
        targetLang
      })
    });
    if (res.ok) {
      const data: any = await res.json();
      const serverTranslations: unknown[] = Array.isArray(data?.translations) ? data.translations : [];
      pendingIndices.forEach((origIdx, pos) => {
        const candidate = String(serverTranslations[pos] ?? '').trim();
        if (candidate && candidate !== results[origIdx]) {
          results[origIdx] = candidate;
        } else {
          remainingIndices.push(origIdx);
        }
      });
    } else {
      remainingIndices.push(...pendingIndices);
    }
  } catch {
    remainingIndices.push(...pendingIndices);
  }

  // Step 2: Direct CORS fallback from user browser for any item server could not translate
  let fallbackCount = 0;
  if (remainingIndices.length > 0) {
    const CONCURRENCY = 4;
    for (let i = 0; i < remainingIndices.length; i += CONCURRENCY) {
      const slice = remainingIndices.slice(i, i + CONCURRENCY);
      const settled = await Promise.all(
        slice.map(origIdx => translateTextDirectlyInBrowser(results[origIdx], targetLang))
      );
      settled.forEach((itemRes, offset) => {
        const idx = slice[offset];
        if (itemRes.ok && itemRes.text && itemRes.text !== results[idx]) {
          results[idx] = itemRes.text;
        } else if (!itemRes.ok) {
          fallbackCount++;
        }
      });
    }
  }

  return { translations: results, fallbackCount };
}

const STORAGE_CACHE_KEY = 'careerdiary_quiz_tr_v1';
const MAX_LOCAL_CACHE_ENTRIES = 600;

export function loadQuizTranslationCache(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STORAGE_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveQuizTranslationCache(cache: Record<string, string>) {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(cache);
    const trimmed =
      entries.length > MAX_LOCAL_CACHE_ENTRIES
        ? Object.fromEntries(entries.slice(entries.length - MAX_LOCAL_CACHE_ENTRIES))
        : cache;
    localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}
