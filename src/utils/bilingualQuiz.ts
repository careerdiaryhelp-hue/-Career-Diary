export type QuizLanguage = 'both' | 'hi' | 'en';

export interface BilingualResolution {
  hi: string;
  en: string;
  needsTranslationFor: 'en' | 'hi' | null;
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
