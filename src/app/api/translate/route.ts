import { isNonTranslatableText } from '../../../utils/bilingualQuiz';

export const dynamic = 'force-dynamic';

const MAX_CHUNK_CHARS = 420;
const MAX_BATCH_SIZE = 20;
const MAX_CACHE_SIZE = 2000;
const TRANSLATE_TIMEOUT_MS = 6000;

const serverTranslationCache = new Map<string, string>();

function setServerCache(key: string, val: string) {
  if (serverTranslationCache.size >= MAX_CACHE_SIZE) {
    const firstKey = serverTranslationCache.keys().next().value;
    if (firstKey) serverTranslationCache.delete(firstKey);
  }
  serverTranslationCache.set(key, val);
}

function splitIntoChunks(text: string): string[] {
  const clean = text.trim();
  if (clean.length <= MAX_CHUNK_CHARS) return [clean];

  const lines = clean.split('\n');
  const chunks: string[] = [];
  let current = '';

  const pushPiece = (piece: string) => {
    const p = piece.trim();
    if (!p) return;
    if (p.length <= MAX_CHUNK_CHARS) {
      if (current && current.length + p.length + 1 <= MAX_CHUNK_CHARS) {
        current += '\n' + p;
      } else {
        if (current) chunks.push(current);
        current = p;
      }
      return;
    }

    // Split long line by sentence delimiters or spaces
    const sentences = p.split(/(?<=[।.?!])\s+/);
    for (const s of sentences) {
      if (s.length <= MAX_CHUNK_CHARS) {
        if (current && current.length + s.length + 1 <= MAX_CHUNK_CHARS) {
          current += ' ' + s;
        } else {
          if (current) chunks.push(current);
          current = s;
        }
      } else {
        let idx = 0;
        while (idx < s.length) {
          let end = Math.min(idx + MAX_CHUNK_CHARS, s.length);
          if (end < s.length) {
            const lastSpace = s.lastIndexOf(' ', end);
            if (lastSpace > idx + 100) end = lastSpace;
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

async function translateSingleChunk(
  chunk: string,
  targetLang: 'en' | 'hi'
): Promise<{ text: string; failed: boolean }> {
  const sourceLang: 'en' | 'hi' = targetLang === 'en' ? 'hi' : 'en';
  const cacheKey = `${sourceLang}:${targetLang}:${chunk}`;
  const cached = serverTranslationCache.get(cacheKey);
  if (cached) return { text: cached, failed: false };

  const hasDevanagari = /[\u0900-\u097F]/.test(chunk);
  if (targetLang === 'en' && !hasDevanagari) {
    return { text: chunk, failed: false };
  }
  if (targetLang === 'hi' && hasDevanagari && !/[A-Za-z]{3,}/.test(chunk)) {
    return { text: chunk, failed: false };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TRANSLATE_TIMEOUT_MS);

  try {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=${sourceLang}|${targetLang}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return { text: chunk, failed: true };

    const data: any = await res.json();
    const translated = String(data?.responseData?.translatedText || '').trim();
    if (
      data?.responseStatus !== 200 ||
      !translated ||
      translated.includes('MYMEMORY WARNING') ||
      translated.includes('QUERY LENGTH LIMIT')
    ) {
      return { text: chunk, failed: true };
    }

    setServerCache(cacheKey, translated);
    return { text: translated, failed: false };
  } catch {
    return { text: chunk, failed: true };
  } finally {
    clearTimeout(timeout);
  }
}

async function translateText(text: string, targetLang: 'en' | 'hi'): Promise<{ text: string; failed: boolean }> {
  const clean = (text || '').trim();
  if (!clean || isNonTranslatableText(clean)) {
    return { text: clean, failed: false };
  }

  const fullKey = `full:${targetLang}:${clean}`;
  const cachedFull = serverTranslationCache.get(fullKey);
  if (cachedFull) return { text: cachedFull, failed: false };

  const chunks = splitIntoChunks(clean);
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

    // Process with bounded concurrency (4 at a time)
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
