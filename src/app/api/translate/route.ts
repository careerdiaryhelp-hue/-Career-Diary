import {
  extractClients5Text,
  hasDevanagari,
  isNonTranslatableText,
  splitTextIntoChunks
} from '../../../utils/bilingualQuiz';

export const dynamic = 'force-dynamic';

const MAX_BATCH_SIZE = 20;
const MAX_CACHE_SIZE = 2000;
const TRANSLATE_TIMEOUT_MS = 6000;

const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const serverTranslationCache = new Map<string, string>();

function setServerCache(key: string, val: string) {
  if (serverTranslationCache.size >= MAX_CACHE_SIZE) {
    const firstKey = serverTranslationCache.keys().next().value;
    if (firstKey) serverTranslationCache.delete(firstKey);
  }
  serverTranslationCache.set(key, val);
}

function shouldTranslateChunk(chunk: string, targetLang: 'en' | 'hi'): boolean {
  const hasHi = hasDevanagari(chunk);
  if (targetLang === 'en' && !hasHi) return false;
  if (targetLang === 'hi' && hasHi && !/[A-Za-z]{3,}/.test(chunk)) return false;
  return true;
}

async function fetchWithTimeout(url: string, headers?: Record<string, string>): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TRANSLATE_TIMEOUT_MS);
  try {
    return await fetch(url, { signal: controller.signal, headers });
  } finally {
    clearTimeout(timeout);
  }
}

async function tryClients5(chunk: string, sourceLang: 'en' | 'hi', targetLang: 'en' | 'hi'): Promise<string | null> {
  try {
    const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${sourceLang}&tl=${targetLang}&q=${encodeURIComponent(chunk)}`;
    const res = await fetchWithTimeout(url, { 'User-Agent': BROWSER_UA, Accept: 'application/json' });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    const out = extractClients5Text(data);
    return out && out !== chunk.trim() ? out : null;
  } catch {
    return null;
  }
}

async function tryGtx(chunk: string, sourceLang: 'en' | 'hi', targetLang: 'en' | 'hi'): Promise<string | null> {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sourceLang}&tl=${targetLang}&dt=t&q=${encodeURIComponent(chunk)}`;
    const res = await fetchWithTimeout(url, { 'User-Agent': BROWSER_UA, Accept: 'application/json' });
    if (!res.ok) return null;
    const data: any = await res.json();
    if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
    const out = data[0]
      .map((seg: unknown) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
      .join('')
      .trim();
    return out && out !== chunk.trim() ? out : null;
  } catch {
    return null;
  }
}

async function tryMyMemory(chunk: string, sourceLang: 'en' | 'hi', targetLang: 'en' | 'hi'): Promise<string | null> {
  try {
    const subChunks = splitTextIntoChunks(chunk, 420);
    const outParts: string[] = [];
    for (const sub of subChunks) {
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(sub)}&langpair=${sourceLang}|${targetLang}`;
      const res = await fetchWithTimeout(url, { Accept: 'application/json' });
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
      outParts.push(translated);
    }
    const joined = outParts.join('\n').trim();
    return joined && joined !== chunk.trim() ? joined : null;
  } catch {
    return null;
  }
}

async function translateSingleChunk(
  chunk: string,
  targetLang: 'en' | 'hi'
): Promise<{ text: string; failed: boolean }> {
  const sourceLang: 'en' | 'hi' = targetLang === 'en' ? 'hi' : 'en';
  if (!shouldTranslateChunk(chunk, targetLang)) {
    return { text: chunk, failed: false };
  }

  const cacheKey = `${sourceLang}:${targetLang}:${chunk}`;
  const cached = serverTranslationCache.get(cacheKey);
  if (cached) return { text: cached, failed: false };

  const translated =
    (await tryClients5(chunk, sourceLang, targetLang)) ||
    (await tryGtx(chunk, sourceLang, targetLang)) ||
    (await tryMyMemory(chunk, sourceLang, targetLang));

  if (!translated) {
    return { text: chunk, failed: true };
  }

  setServerCache(cacheKey, translated);
  return { text: translated, failed: false };
}

async function translateText(text: string, targetLang: 'en' | 'hi'): Promise<{ text: string; failed: boolean }> {
  const clean = (text || '').trim();
  if (!clean || isNonTranslatableText(clean)) {
    return { text: clean, failed: false };
  }

  const fullKey = `full:${targetLang}:${clean}`;
  const cachedFull = serverTranslationCache.get(fullKey);
  if (cachedFull) return { text: cachedFull, failed: false };

  const chunks = splitTextIntoChunks(clean, 1200);
  const translatedChunks: string[] = [];
  let anyFailed = false;

  for (const chunk of chunks) {
    const res = await translateSingleChunk(chunk, targetLang);
    if (res.failed) anyFailed = true;
    translatedChunks.push(res.text);
  }

  const joined = translatedChunks.join('\n').trim();
  if (!anyFailed && joined) {
    setServerCache(fullKey, joined);
  }
  return { text: joined || clean, failed: anyFailed };
}

export async function POST(request: Request) {
  try {
    const body: any = await request.json();
    const targetLang = body?.targetLang === 'hi' ? 'hi' : body?.targetLang === 'en' ? 'en' : null;
    const rawTexts = Array.isArray(body?.texts) ? body.texts : null;

    if (!targetLang || !rawTexts) {
      return Response.json({ error: 'Invalid request payload' }, { status: 400 });
    }

    const texts = rawTexts.slice(0, MAX_BATCH_SIZE).map((t: unknown) => String(t ?? ''));
    const results: string[] = new Array(texts.length);
    let fallbackCount = 0;

    const CONCURRENCY = 4;
    for (let i = 0; i < texts.length; i += CONCURRENCY) {
      const slice = texts.slice(i, i + CONCURRENCY);
      const batchRes = await Promise.all(slice.map((item: string) => translateText(item, targetLang)));
      batchRes.forEach((r, offset) => {
        results[i + offset] = r.text;
        if (r.failed) fallbackCount++;
      });
    }

    return Response.json({
      ok: fallbackCount === 0,
      fallbackCount,
      translations: results
    });
  } catch {
    return Response.json({ ok: false, error: 'Translation request failed' }, { status: 500 });
  }
}
