// Safe Firebase Configuration & Firestore REST/Client Service
// Avoids top-level Firebase JS SDK imports on the server to prevent Cloudflare Worker EvalError (protobufjs)
import { sanitizeMetadataMap, sanitizeImportantLinksMap } from './utils/linkUtils.js';

const firebaseConfig = {
  apiKey: "AIzaSyAMHGJCN8vrmPWZxD2zw-KsXr89DwZBKdM",
  authDomain: "careerdiary-f2e0a.firebaseapp.com",
  projectId: "careerdiary-f2e0a",
  storageBucket: "careerdiary-f2e0a.firebasestorage.app",
  messagingSenderId: "979268861335",
  appId: "1:979268861335:web:d49589be2bbb82e31798d2",
  measurementId: "G-H3WLGYXSW0"
};

// Client-side Firestore instance getter (loaded dynamically in browser)
let _dbInstance = null;
async function getClientDb() {
  if (typeof window === 'undefined') return null;
  if (_dbInstance) return _dbInstance;
  const { initializeApp, getApps, getApp } = await import('firebase/app');
  const { getFirestore } = await import('firebase/firestore');
  const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  _dbInstance = getFirestore(app);
  return _dbInstance;
}

// Helper to sanitize Firestore document IDs (no forward slashes, no spaces, retains underscores for ts_ prefixes and chunks)
// Caps document ID safely well under Firestore's 1500-byte document ID limit.
export function cleanJobId(id) {
  if (!id) return '';
  const cleaned = String(id)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned.length > 400 ? cleaned.slice(0, 400).replace(/-+$/g, '') : cleaned;
}

const MAX_FIRESTORE_PATH_BYTES = 1200; // Safe margin under Firestore's 1500-byte property path hard limit
const MAX_FIRESTORE_KEY_BYTES = 600;
const MAX_FIRESTORE_DEPTH = 15; // Safe margin under Firestore's 20-level nesting limit

function utf8ByteLength(str) {
  const s = String(str || '');
  let bytes = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < s.length) {
      bytes += 4;
      i++;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function estimateFirestoreEncodedKeyBytes(key) {
  const s = String(key || '');
  const rawBytes = utf8ByteLength(s);
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(s)) return rawBytes;
  let escapes = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '`' || s[i] === '\\') escapes += 1;
  }
  return rawBytes + 2 + escapes;
}

function buildSafeFirestoreKey(rawKey, maxEncodedBytes, existingObj) {
  const normalized = String(rawKey ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized || /^__.*__$/.test(normalized)) return '';

  const budget = Math.max(16, maxEncodedBytes);
  let candidate = normalized;

  if (estimateFirestoreEncodedKeyBytes(candidate) > budget) {
    const target = Math.max(8, budget - 16);
    let out = '';
    let used = 2; // conservative backtick wrapping
    for (const ch of candidate) {
      const chBytes = utf8ByteLength(ch) + (ch === '`' || ch === '\\' ? 1 : 0);
      if (used + chBytes > target) break;
      out += ch;
      used += chBytes;
    }
    candidate = (out.trim() || candidate.slice(0, 8)) + '...';
  }

  let unique = candidate;
  let suffix = 2;
  while (existingObj && Object.prototype.hasOwnProperty.call(existingObj, unique)) {
    const tag = ` (${suffix++})`;
    const base = candidate.endsWith('...') ? candidate.slice(0, -3) : candidate;
    const tagBytes = utf8ByteLength(tag) + 3;
    let trimmed = '';
    let used = 2;
    for (const ch of base) {
      const chBytes = utf8ByteLength(ch) + (ch === '`' || ch === '\\' ? 1 : 0);
      if (used + chBytes + tagBytes > budget) break;
      trimmed += ch;
      used += chBytes;
    }
    unique = `${trimmed.trim() || 'item'}${tag}`;
  }
  return unique;
}

// Recursively strips undefined/non-serializable values, flattens direct nested arrays,
// and guarantees every field name and dot-joined property path stays safely under Firestore limits (1500 bytes / depth 20).
export function sanitizeFirestoreData(obj, pathBytes = 0, depth = 0) {
  if (obj === undefined || obj === null) return null;
  if (typeof obj === 'function' || typeof obj === 'symbol') return null;
  if (typeof obj === 'number') return Number.isFinite(obj) ? obj : null;
  if (typeof obj !== 'object') return obj;
  if (obj instanceof Date) return obj.toISOString();

  if (depth >= MAX_FIRESTORE_DEPTH) {
    try {
      const serialized = JSON.stringify(obj);
      return serialized && serialized.length > 50000 ? serialized.slice(0, 50000) : (serialized || null);
    } catch (_) {
      return null;
    }
  }

  if (Array.isArray(obj)) {
    return obj
      .filter(item => item !== undefined && typeof item !== 'function' && typeof item !== 'symbol')
      .map(item => {
        if (Array.isArray(item)) {
          return { items: sanitizeFirestoreData(item, pathBytes + 6, depth + 1) };
        }
        return sanitizeFirestoreData(item, pathBytes, depth + 1);
      });
  }

  const sepBytes = pathBytes > 0 ? 1 : 0;
  const remainingBudget = MAX_FIRESTORE_PATH_BYTES - pathBytes - sepBytes;
  if (remainingBudget < 24) {
    try {
      const serialized = JSON.stringify(obj);
      return serialized && serialized.length > 50000 ? serialized.slice(0, 50000) : (serialized || null);
    } catch (_) {
      return null;
    }
  }

  const maxKeyBudget = Math.min(remainingBudget, MAX_FIRESTORE_KEY_BYTES);
  const cleaned = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined && typeof value !== 'function' && typeof value !== 'symbol') {
      const safeKey = buildSafeFirestoreKey(key, maxKeyBudget, cleaned);
      if (!safeKey) continue;
      const nextPathBytes = pathBytes + sepBytes + estimateFirestoreEncodedKeyBytes(safeKey);
      const sanitized = sanitizeFirestoreData(value, nextPathBytes, depth + 1);
      if (sanitized !== undefined) {
        cleaned[safeKey] = sanitized;
      }
    }
  }
  return cleaned;
}

// ─── localStorage pending queue for failed Firestore saves ───
const PENDING_SAVES_KEY = 'career_diary_pending_firestore_saves';

function getPendingSaves() {
  try {
    return JSON.parse(localStorage.getItem(PENDING_SAVES_KEY) || '[]');
  } catch (_) { return []; }
}

export function getPendingSavesCount() {
  if (typeof window === 'undefined') return 0;
  return getPendingSaves().length;
}

function addPendingSave(job) {
  try {
    const pending = getPendingSaves().filter(j => j.id !== job.id);
    pending.push(job);
    localStorage.setItem(PENDING_SAVES_KEY, JSON.stringify(pending));
  } catch (_) {}
}

function removePendingSave(jobId) {
  try {
    const cleanTarget = cleanJobId(jobId);
    const pending = getPendingSaves().filter(j => {
      if (!j) return false;
      const jSafe = cleanJobId(j.id || j.slug || '');
      return j.id !== jobId && j.slug !== jobId && (!cleanTarget || jSafe !== cleanTarget);
    });
    localStorage.setItem(PENDING_SAVES_KEY, JSON.stringify(pending));
  } catch (_) {}
}

function isTransientFirestoreError(err) {
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || err || '').toLowerCase();
  if (['unavailable', 'deadline-exceeded', 'aborted', 'resource-exhausted', 'internal', 'cancelled'].includes(code)) {
    return true;
  }
  return /unavailable|deadline|timeout|abort|network|fetch|offline|resource-exhausted|429|503/.test(msg);
}

async function withFirestoreRetry(fn, retries = 2, baseDelayMs = 600) {
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt >= retries || !isTransientFirestoreError(err)) {
        throw err;
      }
      await new Promise(r => setTimeout(r, baseDelayMs * (attempt + 1)));
    }
  }
  throw lastErr;
}

export function clearLiveJobsBrowserCache() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('careerdiary_live_jobs_ts');
    localStorage.removeItem('careerdiary_live_jobs');
    localStorage.removeItem('careerdiary_top_forms_ts');
    localStorage.removeItem('careerdiary_top_forms');
    localStorage.removeItem('careerdiary_featured_cards');
    localStorage.removeItem('careerdiary_featured_cards_ts');
    localStorage.removeItem('careerdiary_pyq');
    localStorage.removeItem('careerdiary_pyq_ts');
    localStorage.removeItem('careerdiary_ca');
    localStorage.removeItem('careerdiary_ca_ts');
    localStorage.removeItem('careerdiary_test_series');
    localStorage.removeItem('careerdiary_test_series_ts');
  } catch (_) {}
  try {
    sessionStorage.removeItem('careerdiary_live_jobs');
    sessionStorage.removeItem('careerdiary_top_forms');
    sessionStorage.removeItem('careerdiary_featured_cards');
    sessionStorage.removeItem('careerdiary_pyq');
    sessionStorage.removeItem('careerdiary_ca');
    sessionStorage.removeItem('careerdiary_test_series');
  } catch (_) {}
}

// Retry pending Firestore saves (called on app load / after successful save)
export async function retryPendingSaves() {
  if (typeof window === 'undefined') return;
  const pending = getPendingSaves();
  if (pending.length === 0) return;
  console.log(`[Firestore] Retrying ${pending.length} pending saves...`);
  let anySucceeded = false;
  for (const job of pending) {
    const res = await publishJobToFirestore(job, /* skipQueue */ true);
    if (res.success) {
      anySucceeded = true;
      console.log(`[Firestore] ✅ Pending save succeeded for: ${job.id}`);
    }
  }
  if (anySucceeded) {
    clearLiveJobsBrowserCache();
  }
}

// Save or publish a job to Firestore (client-side only) — with retry & backoff
export async function publishJobToFirestore(job, skipQueue = false) {
  const rawId = job.id || job.slug || job.title || '';
  const safeId = cleanJobId(rawId);
  if (!safeId) {
    return { success: false, error: new Error('Invalid Job ID: Post title or slug must contain letters or numbers.') };
  }
  const { _ts, _safeId, _normTitle, ...cleanData } = job;

  // Strip any corrupted prose/CSS/boilerplate map keys before saving to Firestore
  const preSanitized = { ...cleanData };
  const dirtyMapsToReplace = {};
  for (const linkField of ['importantLinks', 'important_links']) {
    if (preSanitized[linkField] && typeof preSanitized[linkField] === 'object' && !Array.isArray(preSanitized[linkField])) {
      const cleanedLinks = sanitizeImportantLinksMap(preSanitized[linkField]);
      if (Object.keys(cleanedLinks).length !== Object.keys(preSanitized[linkField]).length) {
        dirtyMapsToReplace[linkField] = sanitizeFirestoreData(cleanedLinks);
      }
      preSanitized[linkField] = cleanedLinks;
    }
  }
  for (const metaField of ['importantDates', 'important_dates', 'applicationFee', 'application_fee', 'ageLimit', 'age_limit', 'age_limits']) {
    if (preSanitized[metaField] && typeof preSanitized[metaField] === 'object' && !Array.isArray(preSanitized[metaField])) {
      const cleanedMeta = sanitizeMetadataMap(preSanitized[metaField]);
      if (Object.keys(cleanedMeta).length !== Object.keys(preSanitized[metaField]).length) {
        dirtyMapsToReplace[metaField] = sanitizeFirestoreData(cleanedMeta);
      }
      preSanitized[metaField] = cleanedMeta;
    }
  }

  const nowIso = new Date().toISOString();
  const safeJob = sanitizeFirestoreData({
    ...preSanitized,
    id: safeId,
    slug: safeId,
    updatedAt: nowIso
  });

  const MAX_RETRIES = 3;
  let lastError = null;

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      const db = await getClientDb();
      if (!db) throw new Error('Firestore is only available in browser');
      const { doc, setDoc, updateDoc } = await import('firebase/firestore');
      const jobRef = doc(db, 'jobs', safeId);
      await setDoc(jobRef, safeJob, { merge: true });
      if (Object.keys(dirtyMapsToReplace).length > 0) {
        await updateDoc(jobRef, dirtyMapsToReplace);
      }
      // Invalidate memory caches & browser storage so next fetch immediately returns fresh data
      memoryCache.data = null;
      memoryCache.timestamp = 0;
      topFormsCache = { data: [], timestamp: 0 };
      DOC_MEM_CACHE.delete(`jobs/${safeId}`);
      clearLiveJobsBrowserCache();
      // Keep jobs/settings_jobsSummary synchronized (1-read listing cache doc)
      bumpListMutation('settings_jobsSummary');
      unmarkKeyDeleted('settings_jobsSummary', safeId);
      await upsertJobInSummaryDoc(db, safeJob).catch(() => {});
      // Success — remove from pending queue if it was there
      removePendingSave(safeId);
      return { success: true, cleanId: safeId };
    } catch (error) {
      lastError = error;
      const errMsg = String(error?.message || error?.code || '').toLowerCase();
      const isQuotaError = errMsg.includes('quota') || errMsg.includes('resource-exhausted') || errMsg.includes('429') || errMsg.includes('unavailable');
      if (isQuotaError && attempt < MAX_RETRIES - 1) {
        const delay = Math.pow(2, attempt + 1) * 1000; // 2s, 4s, 8s
        console.warn(`[Firestore] Quota error on attempt ${attempt + 1}, retrying in ${delay / 1000}s...`);
        await new Promise(r => setTimeout(r, delay));
      } else {
        break;
      }
    }
  }

  // All retries failed — queue for later retry
  console.error('Error publishing job to Firestore after retries:', lastError);
  if (!skipQueue) {
    addPendingSave(safeJob);
    console.log(`[Firestore] 📋 Queued "${safeId}" for later retry (${getPendingSaves().length} pending)`);
  }
  return { success: false, error: lastError, queued: !skipQueue };
}

// Delete a job from Firestore (client-side only) — fast direct batch delete with retries & persistent tombstones
export async function deleteJobFromFirestore(jobId, itemMeta = null) {
  try {
    const rawValues = [
      jobId,
      itemMeta?.id,
      itemMeta?.slug,
    ]
      .map(v => String(v || '').trim())
      .filter(Boolean);

    const candidateDocIds = new Set();
    const deletedKeys = new Set();

    const isUnsafeSystemOrPrefixed = (val) => {
      const low = val.toLowerCase();
      return (
        !val ||
        val.includes('/') ||
        low.startsWith('settings_') ||
        low.startsWith('ca_') ||
        low.startsWith('pyq_') ||
        low.startsWith('ts_')
      );
    };

    for (const raw of rawValues) {
      if (!isUnsafeSystemOrPrefixed(raw)) candidateDocIds.add(raw);
      const safe = cleanJobId(raw);
      if (safe && !isUnsafeSystemOrPrefixed(safe)) {
        candidateDocIds.add(safe);
        deletedKeys.add(safe);
      }
    }

    if (candidateDocIds.size === 0 && deletedKeys.size === 0) {
      return { success: false, error: new Error('Invalid Job ID') };
    }

    // Cancel any queued offline saves for this post so retryPendingSaves() can NEVER resurrect it
    for (const k of [...deletedKeys, ...candidateDocIds]) {
      removePendingSave(k);
    }

    const db = await getClientDb();
    if (!db) throw new Error('Firestore is only available in browser');
    const { doc, writeBatch } = await import('firebase/firestore');

    bumpListMutation('settings_jobsSummary');
    markKeyDeleted('settings_jobsSummary', Array.from(deletedKeys));

    // Direct batch delete skips extra getDoc round-trips (Firestore delete on non-existent docs succeeds cleanly)
    const refsToDelete = Array.from(candidateDocIds).map(docId => doc(db, 'jobs', docId));
    if (refsToDelete.length > 0) {
      await withFirestoreRetry(async () => {
        const batch = writeBatch(db);
        refsToDelete.forEach((r) => batch.delete(r));
        await batch.commit();
      }, 2, 700);
    }

    // Best-effort summary doc removal + persistent tombstone update (retried; never fails delete if doc is already gone)
    try {
      await removeJobFromSummaryDoc(db, Array.from(deletedKeys), String(jobId || '').trim());
    } catch (sumErr) {
      console.warn('Could not update settings_jobsSummary after delete (will self-heal on next sync):', sumErr);
    }

    markKeyDeleted('settings_jobsSummary', Array.from(deletedKeys));
    bumpListMutation('settings_jobsSummary');

    memoryCache.data = Array.isArray(memoryCache.data)
      ? memoryCache.data.filter(j => !deletedKeys.has(cleanJobId(j?.id || j?.slug || '')))
      : null;
    memoryCache.timestamp = memoryCache.data ? Date.now() : 0;
    topFormsCache = { data: [], timestamp: 0 };
    candidateDocIds.forEach((docId) => DOC_MEM_CACHE.delete(`jobs/${docId}`));
    clearLiveJobsBrowserCache();
    return { success: true, deletedDocsCount: refsToDelete.length, deletedKeys: Array.from(deletedKeys) };
  } catch (error) {
    console.error('Error deleting job from Firestore:', error);
    return { success: false, error };
  }
}

// Fetch ONLY Draft posts (usually 0-5 tiny docs) for fast Admin loading on slow networks
export async function fetchFirestoreDraftsOnly() {
  if (typeof window === 'undefined') return [];
  try {
    const db = await getClientDb();
    if (!db) return [];
    const { collection, query, where, getDocs } = await import('firebase/firestore');
    const q = query(collection(db, 'jobs'), where('status', 'in', ['Draft', 'draft']));
    const snap = await withFirestoreRetry(() => getDocs(q), 1, 600);
    const drafts = [];
    snap.forEach((d) => {
      const data = d.data() || {};
      const docId = String(d.id || data.id || '');
      if (
        docId &&
        !docId.startsWith('settings_') &&
        !docId.startsWith('ca_') &&
        !docId.startsWith('ts_') &&
        !docId.startsWith('pyq_') &&
        !data.isTestSeries &&
        !data.isChunk &&
        !data.isPyq &&
        !data.isCurrentAffairs &&
        data.title &&
        !isKeyRecentlyDeleted('settings_jobsSummary', cleanJobId(docId))
      ) {
        drafts.push({ id: docId, slug: data.slug || docId, ...data });
      }
    });
    return drafts;
  } catch (e) {
    console.warn('Could not fetch Draft posts:', e);
    return [];
  }
}

// Real-time listener for Firestore Breaking News Settings (client-side only)
export function subscribeToBreakingNews(onUpdate) {
  if (typeof window === 'undefined') return () => {};
  let unsubPublic = null;

  getClientDb().then(async (db) => {
    if (!db) return;
    try {
      const { doc, onSnapshot } = await import('firebase/firestore');

      // Listen to public doc in jobs collection (accessible to all visitors & admin)
      const publicRef = doc(db, 'jobs', 'settings_breakingNews');
      unsubPublic = onSnapshot(publicRef, (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data();
          if (Array.isArray(data.items) && data.items.length > 0) {
            onUpdate(data.items);
          }
        }
      }, () => {});
    } catch (e) {
      console.warn('Could not subscribe to breaking news:', e);
    }
  });

  return () => {
    if (typeof unsubPublic === 'function') unsubPublic();
  };
}

// Save breaking news array to Firestore (client-side only)
export async function saveBreakingNewsToFirestore(items) {
  try {
    const db = await getClientDb();
    if (!db) throw new Error('Firestore is only available in browser');
    const { doc, setDoc } = await import('firebase/firestore');

    // Save to public jobs/settings_breakingNews so ALL visitors, APIs and admin can read it
    const publicRef = doc(db, 'jobs', 'settings_breakingNews');
    await setDoc(publicRef, sanitizeFirestoreData({ 
      id: 'settings_breakingNews',
      items, 
      updatedAt: new Date().toISOString(),
      isSystemDoc: true 
    }), { merge: true });

    breakingNewsCache.data = [];
    breakingNewsCache.timestamp = 0;
    try {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('careerdiary_breaking_news');
        sessionStorage.removeItem('careerdiary_breaking_news');
      }
    } catch (_) {}
    return { success: true };
  } catch (error) {
    console.error('Error saving breaking news:', error);
    return { success: false, error };
  }
}

// Real-time listener for Firestore Featured Top Cards (8 slots) (client-side only)
export function subscribeToFeaturedCards(onUpdate) {
  if (typeof window === 'undefined') return () => {};
  let unsubPublic = null;
  let active = true;

  getClientDb().then(async (db) => {
    if (!db || !active) return;
    try {
      const { doc, onSnapshot } = await import('firebase/firestore');
      const publicRef = doc(db, 'jobs', 'settings_featuredCards');
      unsubPublic = onSnapshot(publicRef, (snapshot) => {
        if (!active) return;
        if (snapshot.exists()) {
          const data = snapshot.data();
          if (Array.isArray(data.slots) && data.slots.length > 0) {
            onUpdate(data.slots);
            return;
          }
        }
        onUpdate(null);
      }, () => {});
    } catch (e) {
      console.warn('Could not subscribe to featured cards:', e);
    }
  });

  return () => {
    active = false;
    if (typeof unsubPublic === 'function') unsubPublic();
  };
}

// Save Featured Top Cards 8-slot array to Firestore (client-side only)
export async function saveFeaturedCardsToFirestore(slots) {
  try {
    const db = await getClientDb();
    if (!db) throw new Error('Firestore is only available in browser');
    const { doc, setDoc } = await import('firebase/firestore');

    const publicRef = doc(db, 'jobs', 'settings_featuredCards');
    const safeSlots = Array.isArray(slots) ? slots : [];
    await setDoc(publicRef, sanitizeFirestoreData({
      id: 'settings_featuredCards',
      slots: safeSlots,
      updatedAt: new Date().toISOString(),
      isSystemDoc: true,
    }));

    featuredCardsCache = {
      data: safeSlots.length > 0 ? safeSlots : null,
      timestamp: Date.now(),
      hasLoaded: true,
    };
    memoryCache.data = null;
    memoryCache.timestamp = 0;
    clearLiveJobsBrowserCache();
    return { success: true };
  } catch (error) {
    console.error('Error saving featured cards:', error);
    return { success: false, error };
  }
}

// Real-time listener for Firestore jobs (client-side only)
export function subscribeToFirestoreJobs(onUpdate, onError, maxJobs = 150, includeDrafts = false) {
  if (typeof window === 'undefined') return () => {};
  let unsubscribe = null;
  let active = true;

  getClientDb().then(async (db) => {
    if (!db || !active) return;
    try {
      const { collection, onSnapshot, query, orderBy, limit } = await import('firebase/firestore');
      const jobsCol = collection(db, 'jobs');
      const q = maxJobs
        ? query(jobsCol, orderBy('updatedAt', 'desc'), limit(maxJobs))
        : query(jobsCol, orderBy('updatedAt', 'desc'));
      unsubscribe = onSnapshot(q, (snapshot) => {
        const posts = [];
        snapshot.forEach((d) => {
          const data = d.data();
          const docId = String(d.id || data.id || '');
          if (
            docId &&
            !docId.startsWith('settings_') &&
            !docId.startsWith('ca_') &&
            !docId.startsWith('ts_') &&
            !docId.startsWith('pyq_') &&
            !data.isTestSeries &&
            !data.isChunk &&
            !data.isPyq &&
            !data.isCurrentAffairs &&
            data.title &&
            (includeDrafts || (data.status !== 'Draft' && data.status !== 'draft'))
          ) {
            posts.push({ id: docId, slug: data.slug || docId, ...data });
          }
        });
        onUpdate(posts);
      }, (err) => {
        console.warn('Firestore subscription error (fallback to local data):', err);
        if (onError) onError(err);
      });
    } catch (e) {
      console.warn('Could not subscribe to Firestore:', e);
      if (onError) onError(e);
    }
  });

  return () => {
    active = false;
    if (typeof unsubscribe === 'function') unsubscribe();
  };
}

function parseFirestoreValue(val) {
  if (!val) return null;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return val.booleanValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) return (val.arrayValue.values || []).map(parseFirestoreValue);
  if ('mapValue' in val) {
    const res = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
      res[k] = parseFirestoreValue(v);
    }
    return res;
  }
  if ('nullValue' in val) return null;
  return null;
}

function parseFirestoreDoc(doc) {
  const data = {};
  for (const [key, value] of Object.entries(doc.fields || {})) {
    data[key] = parseFirestoreValue(value);
  }
  const id = doc.name.split('/').pop();
  return { id, ...data };
}

let memoryCache = {
  data: null,
  timestamp: 0,
  quotaExceededUntil: 0,
  summaryDocAvailable: false,
  idMap: null,
};

let breakingNewsCache = {
  data: [],
  timestamp: 0,
};

let featuredCardsCache = {
  data: null,
  timestamp: 0,
  hasLoaded: false,
};

let topFormsCache = {
  data: [],
  timestamp: 0,
};

const EDGE_CACHE_ORIGIN = 'https://careerdiary.in/__cf_cache/';
const IN_FLIGHT_REQUESTS = new Map();

function getEdgeCache() {
  try {
    if (typeof window === 'undefined' && typeof caches !== 'undefined' && caches && caches.default) {
      return caches.default;
    }
  } catch (_) {}
  return null;
}

async function readEdgeCacheJson(cacheKey) {
  const edgeCache = getEdgeCache();
  if (!edgeCache) return null;
  try {
    const match = await edgeCache.match(`${EDGE_CACHE_ORIGIN}${cacheKey}`);
    if (match && match.ok) {
      return await match.json();
    }
  } catch (_) {}
  return null;
}

async function writeEdgeCacheJson(cacheKey, payload, ttlSeconds) {
  const edgeCache = getEdgeCache();
  if (!edgeCache || ttlSeconds <= 0) return;
  try {
    const serialized = JSON.stringify(payload);
    // Avoid spending CPU/RAM caching oversized responses (> 1.5 MB)
    if (!serialized || serialized.length > 1500000) return;
    const res = new Response(serialized, {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': `public, max-age=${ttlSeconds}`,
      },
    });
    const putPromise = edgeCache.put(`${EDGE_CACHE_ORIGIN}${cacheKey}`, res).catch(() => {});
    const cfCtx = globalThis[Symbol.for('__cloudflare-context__')];
    if (cfCtx?.ctx && typeof cfCtx.ctx.waitUntil === 'function') {
      cfCtx.ctx.waitUntil(putPromise);
    } else {
      await putPromise;
    }
  } catch (_) {}
}

function withInFlightDedup(key, factory) {
  const existing = IN_FLIGHT_REQUESTS.get(key);
  if (existing) return existing;
  const promise = Promise.resolve()
    .then(factory)
    .finally(() => {
      IN_FLIGHT_REQUESTS.delete(key);
    });
  IN_FLIGHT_REQUESTS.set(key, promise);
  return promise;
}

const FIRESTORE_LIST_FIELDS = [
  'id', 'slug', 'title', 'category', 'secondaryCategories', 'badge', 'postDate', 'updatedAt',
  'displayOrder', 'order', 'pinned', 'state', 'qualification', 'vacancies',
  'totalPosts', 'appStart', 'lastDate', 'examDate', 'feeGen', 'feeSc', 'minAge', 'maxAge',
  'shortInfo', 'description', 'uniqueDescription', 'officialUrl', 'notificationUrl',
  'applyUrl', 'importantDates', 'important_dates', 'applicationFee', 'ageLimit',
  'vacancyDetails', 'importantLinks', 'important_links', 'isLatest', 'isLatestUpdate', 'latestOrder',
  'isFeatured', 'isTopCard', 'featured', 'featuredOrder', 'featuredSlot',
  'link', 'url', 'permalink', 'isExternal', 'directLink',
  'bannerColor', 'status', 'isBreakingNews', 'isTopForm',
  'aliases', 'howToFill', 'faqImage', 'faqImageLink', 'postImage', 'bannerImage'
];

let pendingFetch = null;

function isValidJobListDoc(doc) {
  return Boolean(
    doc &&
    doc.id &&
    !doc.id.startsWith('settings_') &&
    !doc.id.startsWith('ca_') &&
    !doc.id.startsWith('ts_') &&
    !doc.id.startsWith('pyq_') &&
    !doc.isTestSeries &&
    !doc.isChunk &&
    !doc.isPyq &&
    !doc.isCurrentAffairs &&
    doc.title &&
    doc.status !== 'Draft' &&
    doc.status !== 'draft'
  );
}

function keepSafeImageRef(val) {
  if (!val || typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.length > 500) return '';
  return trimmed;
}

function buildJobSummaryItem(job) {
  if (!job || !job.title) return null;
  const safeId = cleanJobId(job.id || job.slug || job.title);
  if (!safeId) return null;
  const shortInfoRaw = typeof job.shortInfo === 'string' ? job.shortInfo.trim() : '';
  const importantDates = job.importantDates && typeof job.importantDates === 'object'
    ? (() => {
        try {
          return JSON.stringify(job.importantDates).length <= 600 ? job.importantDates : null;
        } catch (_) { return null; }
      })()
    : null;

  return {
    id: safeId,
    slug: cleanJobId(job.slug || safeId) || safeId,
    title: String(job.title).slice(0, 240),
    postName: String(job.postName || job.title).slice(0, 240),
    organization: String(job.organization || '').slice(0, 140),
    category: job.category || '',
    secondaryCategories: Array.isArray(job.secondaryCategories) ? job.secondaryCategories.slice(0, 8) : [],
    badge: job.badge || '',
    postDate: job.postDate || '',
    postUpdateDate: job.postUpdateDate || job.updateDate || '',
    updatedAt: job.updatedAt || '',
    lastDate: job.lastDate || job.appLast || job.importantDates?.lastDate || '',
    appLast: job.appLast || job.lastDate || '',
    appStart: job.appStart || '',
    examDate: job.examDate || '',
    featured: Boolean(job.featured || job.isFeatured),
    isFeatured: Boolean(job.featured || job.isFeatured),
    isTopCard: Boolean(job.isTopCard),
    isLatest: Boolean(job.isLatest),
    isLatestUpdate: Boolean(job.isLatestUpdate),
    isBreakingNews: Boolean(job.isBreakingNews),
    isTopForm: Boolean(job.isTopForm),
    bannerColor: job.bannerColor || '',
    pinned: Boolean(job.pinned),
    displayOrder: Number(job.displayOrder) || 0,
    latestOrder: Number(job.latestOrder) || 0,
    featuredOrder: Number.isFinite(Number(job.featuredOrder)) && job.featuredOrder !== null && job.featuredOrder !== '' ? Number(job.featuredOrder) : 0,
    featuredSlot: typeof job.featuredSlot === 'number' && Number.isFinite(job.featuredSlot) ? job.featuredSlot : null,
    order: Number(job.order) || 0,
    link: typeof job.link === 'string' ? job.link.slice(0, 400) : '',
    url: typeof job.url === 'string' ? job.url.slice(0, 400) : '',
    permalink: typeof job.permalink === 'string' ? job.permalink.slice(0, 400) : '',
    isExternal: Boolean(job.isExternal),
    directLink: typeof job.directLink === 'string' ? job.directLink.slice(0, 400) : '',
    state: job.state || 'All India',
    status: job.status || 'Active Notification',
    shortInfo: shortInfoRaw.length > 280 ? `${shortInfoRaw.slice(0, 277)}...` : shortInfoRaw,
    importantDates,
    faqImage: keepSafeImageRef(job.faqImage),
    postImage: keepSafeImageRef(job.postImage),
    bannerImage: keepSafeImageRef(job.bannerImage),
    faqImageLink: keepSafeImageRef(job.faqImageLink),
    aliases: Array.isArray(job.aliases) ? job.aliases.slice(0, 5) : [],
  };
}

function buildJobsSummaryPayload(jobsList, existingIdMap = null) {
  const valid = (Array.isArray(jobsList) ? jobsList : []).filter(isValidJobListDoc);
  const idMap = { ...(existingIdMap && typeof existingIdMap === 'object' ? existingIdMap : {}) };

  const deduped = new Map();
  for (const j of valid) {
    const item = buildJobSummaryItem(j);
    if (!item) continue;
    idMap[item.id] = item.updatedAt || j.updatedAt || '';
    const existing = deduped.get(item.id);
    if (!existing || String(item.updatedAt || '') > String(existing.updatedAt || '')) {
      deduped.set(item.id, item);
    }
  }

  const allItems = Array.from(deduped.values()).sort((a, b) => {
    const aSpecial = a.isFeatured || a.isTopCard || a.isTopForm || a.pinned ? 1 : 0;
    const bSpecial = b.isFeatured || b.isTopCard || b.isTopForm || b.pinned ? 1 : 0;
    if (aSpecial !== bSpecial) return bSpecial - aSpecial;
    return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
  });

  // Cap at 220 items and < 750KB to stay safely under Firestore's 1 MiB document limit
  let items = allItems.slice(0, 220);
  while (items.length > 20 && JSON.stringify({ items, idMap }).length > 750000) {
    items = items.slice(0, Math.floor(items.length * 0.85));
  }

  return {
    id: 'settings_jobsSummary',
    items,
    idMap,
    totalCount: items.length,
    updatedAt: new Date().toISOString(),
    isSystemDoc: true,
  };
}

async function upsertJobInSummaryDoc(db, jobDoc) {
  if (!db || !jobDoc) return;
  const { doc, getDoc, setDoc } = await import('firebase/firestore');
  const summaryRef = doc(db, 'jobs', 'settings_jobsSummary');
  let existingItems = [];
  let existingIdMap = {};
  let existingDeletedIds = [];
  let loadedSummary = false;
  try {
    const snap = await getDoc(summaryRef);
    loadedSummary = true;
    if (snap.exists()) {
      const d = snap.data();
      if (Array.isArray(d.items)) existingItems = d.items;
      if (d.idMap && typeof d.idMap === 'object') existingIdMap = d.idMap;
      if (Array.isArray(d.deletedIds)) existingDeletedIds = d.deletedIds;
    }
  } catch (_) {
    // Abort summary overwrite on transient read failure so existing items & deletedIds are never wiped
    return;
  }
  if (!loadedSummary) return;

  const safeId = cleanJobId(jobDoc.id || jobDoc.slug || jobDoc.title);
  if (!safeId) return;

  unmarkKeyDeleted('settings_jobsSummary', safeId);
  const nextDeletedIds = existingDeletedIds.filter(k => cleanJobId(k) !== safeId).slice(0, 300);

  const isDraft = jobDoc.status === 'Draft' || jobDoc.status === 'draft';
  const filteredItems = existingItems.filter(p => cleanJobId(p?.id || p?.slug || '') !== safeId);
  if (isDraft) {
    delete existingIdMap[safeId];
  }

  const nextList = isDraft ? filteredItems : [jobDoc, ...filteredItems];
  const payload = {
    ...buildJobsSummaryPayload(nextList, existingIdMap),
    deletedIds: nextDeletedIds,
  };
  await withFirestoreRetry(() => setDoc(summaryRef, sanitizeFirestoreData(payload)), 1, 600);
}

async function removeJobFromSummaryDoc(db, targetSafeIds, rawId = '') {
  const keys = new Set((Array.isArray(targetSafeIds) ? targetSafeIds : [targetSafeIds]).filter(Boolean));
  const rawLower = String(rawId || '').trim().toLowerCase();
  if (keys.size === 0 && !rawLower) return;
  const { doc, getDoc, setDoc, runTransaction } = await import('firebase/firestore');
  const summaryRef = doc(db, 'jobs', 'settings_jobsSummary');

  const buildNextFromData = (d = {}) => {
    const existingItems = Array.isArray(d.items) ? d.items : [];
    const existingIdMap = d.idMap && typeof d.idMap === 'object' ? { ...d.idMap } : {};
    const existingDeleted = Array.isArray(d.deletedIds) ? d.deletedIds : [];
    keys.forEach((k) => delete existingIdMap[k]);
    const filteredItems = existingItems.filter((p) => {
      if (!p) return false;
      const pSafe = cleanJobId(p.id || p.slug || '');
      const pRawId = String(p.id || '').trim().toLowerCase();
      const pRawSlug = String(p.slug || '').trim().toLowerCase();
      if (pSafe && keys.has(pSafe)) return false;
      if (rawLower && (pRawId === rawLower || pRawSlug === rawLower)) return false;
      return true;
    });
    const mergedDeleted = Array.from(new Set([...Array.from(keys), ...existingDeleted])).slice(0, 300);
    return {
      ...buildJobsSummaryPayload(filteredItems, existingIdMap),
      deletedIds: mergedDeleted,
    };
  };

  try {
    await withFirestoreRetry(() => runTransaction(db, async (tx) => {
      const snap = await tx.get(summaryRef);
      const nextPayload = buildNextFromData(snap.exists() ? snap.data() : {});
      tx.set(summaryRef, sanitizeFirestoreData(nextPayload));
    }), 1, 700);
  } catch (txErr) {
    console.warn('Summary transaction failed on slow network, falling back to direct update:', txErr);
    const snap = await getDoc(summaryRef);
    const nextPayload = buildNextFromData(snap.exists() ? snap.data() : {});
    await setDoc(summaryRef, sanitizeFirestoreData(nextPayload), { merge: true });
  }
}

// Syncs jobs/settings_jobsSummary from Admin Dashboard (writes only if stale or missing)
let _hasSyncedSummaryThisSession = false;
export async function syncJobsSummaryDoc(firestorePosts, force = false) {
  if (typeof window === 'undefined') return { synced: false };
  if (!force && _hasSyncedSummaryThisSession) return { synced: false, skipped: true };
  const seqBefore = _listMutationSeq.get('settings_jobsSummary') || 0;
  const valid = (Array.isArray(firestorePosts) ? firestorePosts : []).filter((p) => {
    if (!isValidJobListDoc(p)) return false;
    const safe = cleanJobId(p.id || p.slug || '');
    return !isKeyRecentlyDeleted('settings_jobsSummary', safe);
  });
  if (valid.length === 0) return { synced: false };

  try {
    const db = await getClientDb();
    if (!db) return { synced: false };
    if ((_listMutationSeq.get('settings_jobsSummary') || 0) !== seqBefore) {
      return { synced: false, aborted: true };
    }
    const { doc, getDoc, setDoc } = await import('firebase/firestore');
    const summaryRef = doc(db, 'jobs', 'settings_jobsSummary');
    const snap = await getDoc(summaryRef);
    if ((_listMutationSeq.get('settings_jobsSummary') || 0) !== seqBefore) {
      return { synced: false, aborted: true };
    }

    const existingDeletedIds = snap.exists() && Array.isArray(snap.data()?.deletedIds)
      ? snap.data().deletedIds
      : [];
    const localDeleted = Array.from(getLocalDeletedKeysSet('settings_jobsSummary'));
    const mergedDeletedIds = Array.from(new Set([...localDeleted, ...existingDeletedIds])).slice(0, 300);
    const mergedDeletedSet = new Set(mergedDeletedIds);

    const nextPayload = {
      ...buildJobsSummaryPayload(valid.filter(p => !mergedDeletedSet.has(cleanJobId(p?.id || p?.slug || '')))),
      deletedIds: mergedDeletedIds,
    };
    if (!force && snap.exists()) {
      const cur = snap.data();
      const curMap = cur?.idMap && typeof cur.idMap === 'object' ? cur.idMap : {};
      const nextMap = nextPayload.idMap;
      const curKeys = Object.keys(curMap);
      const nextKeys = Object.keys(nextMap);
      const isSame =
        curKeys.length === nextKeys.length &&
        Array.isArray(cur?.items) &&
        cur.items.length === nextPayload.items.length &&
        nextKeys.every(k => curMap[k] === nextMap[k]);
      if (isSame) {
        _hasSyncedSummaryThisSession = true;
        return { synced: false, upToDate: true };
      }
    }

    await setDoc(summaryRef, sanitizeFirestoreData(nextPayload));
    _hasSyncedSummaryThisSession = true;
    memoryCache.data = null;
    memoryCache.timestamp = 0;
    return { synced: true, count: nextPayload.items.length };
  } catch (e) {
    console.warn('Could not sync settings_jobsSummary:', e);
    return { synced: false, error: e };
  }
}

export function isJobsSummaryLoaded() {
  return Boolean(memoryCache.summaryDocAvailable);
}

export function hasJobInFirestoreSummary(docId) {
  if (!docId || !memoryCache.summaryDocAvailable) return true; // conservative if summary doc not yet active
  const clean = cleanJobId(docId);
  if (memoryCache.idMap && Object.prototype.hasOwnProperty.call(memoryCache.idMap, clean)) {
    return true;
  }
  if (Array.isArray(memoryCache.data)) {
    return memoryCache.data.some(j => cleanJobId(j?.id || j?.slug || '') === clean);
  }
  return false;
}

async function runFirestoreJobsQuery(structuredQuery, forceFresh = false) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);
  const url = `https://firestore.googleapis.com/v1/projects/careerdiary-f2e0a/databases/(default)/documents:runQuery`;

  const fetchOpts = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ structuredQuery }),
    signal: controller.signal,
  };
  if (forceFresh) {
    fetchOpts.cache = 'no-store';
  } else {
    fetchOpts.cf = { cacheTtl: 120, cacheEverything: true };
  }

  try {
    const res = await fetch(url, fetchOpts);
    clearTimeout(timeoutId);

    if (res.status === 429 || res.status === 403) {
      return { quotaExceeded: true, docs: [] };
    }
    if (!res.ok) {
      throw new Error(`Firestore REST error: ${res.statusText}`);
    }
    const data = await res.json();
    if (!Array.isArray(data)) {
      return { quotaExceeded: false, docs: [] };
    }
    const docs = data
      .filter(item => item && item.document)
      .map(item => parseFirestoreDoc(item.document))
      .filter(isValidJobListDoc);
    return { quotaExceeded: false, docs };
  } catch (err) {
    clearTimeout(timeoutId);
    throw err;
  }
}

// Fetch all jobs once (1-read settings_jobsSummary with 5-minute memory + Cloudflare PoP edge cache)
export async function fetchFirestoreJobsOnce(forceFresh = false) {
  const now = Date.now();
  if (now < memoryCache.quotaExceededUntil) {
    return memoryCache.data || [];
  }
  // 5-minute in-memory cache matches CDN cacheTtl while protecting Firestore free tier
  if (!forceFresh && memoryCache.data && (now - memoryCache.timestamp < 300000)) {
    return memoryCache.data;
  }

  const runFetch = async () => {
    try {
      if (!forceFresh) {
        const edgeHit = await readEdgeCacheJson('jobs_summary_v1');
        if (edgeHit && Array.isArray(edgeHit.items)) {
          memoryCache = {
            data: edgeHit.items,
            timestamp: Date.now(),
            quotaExceededUntil: 0,
            summaryDocAvailable: Boolean(edgeHit.summaryDocAvailable),
            idMap: edgeHit.idMap || null,
          };
          return edgeHit.items;
        }
      }

      // 1. Primary path: single GET read of jobs/settings_jobsSummary (1 read instead of 150!)
      const summaryController = new AbortController();
      const summaryTimeout = setTimeout(() => summaryController.abort(), 8000);
      const summaryRes = await fetch(
        `https://firestore.googleapis.com/v1/projects/careerdiary-f2e0a/databases/(default)/documents/jobs/settings_jobsSummary`,
        {
          signal: summaryController.signal,
          ...(forceFresh ? { cache: 'no-store' } : { cf: { cacheTtl: 300, cacheEverything: true } }),
        }
      );
      clearTimeout(summaryTimeout);

      if (summaryRes.status === 429 || summaryRes.status === 403) {
        memoryCache.quotaExceededUntil = Date.now() + (60 * 60 * 1000);
        console.warn('Firebase Firestore quota exceeded (429). Using static data fallback for 60m.');
        return memoryCache.data || [];
      }

      if (summaryRes.ok) {
        const raw = await summaryRes.json();
        const doc = parseFirestoreDoc(raw);
        if (Array.isArray(doc?.items)) {
          const isBrowser = typeof window !== 'undefined';
          const remoteDeletedSet = new Set(Array.isArray(doc.deletedIds) ? doc.deletedIds.map(cleanJobId).filter(Boolean) : []);
          if (isBrowser && remoteDeletedSet.size > 0) {
            markKeyDeleted('settings_jobsSummary', Array.from(remoteDeletedSet));
          }
          const validItems = doc.items.filter((j) => {
            if (!isValidJobListDoc(j)) return false;
            const safe = cleanJobId(j?.id || j?.slug || '');
            if (remoteDeletedSet.has(safe)) return false;
            return !isBrowser || !isKeyRecentlyDeleted('settings_jobsSummary', safe);
          });
          const idMap = doc.idMap && typeof doc.idMap === 'object' ? doc.idMap : null;
          memoryCache = {
            data: validItems,
            timestamp: Date.now(),
            quotaExceededUntil: 0,
            summaryDocAvailable: true,
            idMap,
          };
          await writeEdgeCacheJson('jobs_summary_v1', {
            items: validItems,
            idMap,
            summaryDocAvailable: true,
          }, 300);
          return validItems;
        }
      }

      // 2. Bootstrap fallback ONLY if settings_jobsSummary doesn't exist yet (404)
      const selectFields = { fields: FIRESTORE_LIST_FIELDS.map(f => ({ fieldPath: f })) };
      const recentQuery = {
        from: [{ collectionId: 'jobs' }],
        orderBy: [{ field: { fieldPath: 'updatedAt' }, direction: 'DESCENDING' }],
        limit: 100,
        select: selectFields,
      };
      const featuredQuery = {
        from: [{ collectionId: 'jobs' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'isFeatured' },
            op: 'EQUAL',
            value: { booleanValue: true },
          },
        },
        limit: 50,
        select: selectFields,
      };

      const [recentResult, featuredResult] = await Promise.all([
        runFirestoreJobsQuery(recentQuery, forceFresh),
        runFirestoreJobsQuery(featuredQuery, forceFresh).catch(() => ({ quotaExceeded: false, docs: [] })),
      ]);

      if (recentResult.quotaExceeded || featuredResult.quotaExceeded) {
        memoryCache.quotaExceededUntil = Date.now() + (60 * 60 * 1000);
        console.warn('Firebase Firestore quota exceeded (429). Using static data fallback for 60m.');
        return memoryCache.data || [];
      }

      const byId = new Map();
      for (const doc of [...recentResult.docs, ...featuredResult.docs]) {
        if (doc && doc.id && !byId.has(doc.id)) {
          byId.set(doc.id, doc);
        }
      }
      const parsed = Array.from(byId.values());

      memoryCache = {
        data: parsed,
        timestamp: Date.now(),
        quotaExceededUntil: 0,
        summaryDocAvailable: false,
        idMap: null,
      };
      await writeEdgeCacheJson('jobs_summary_v1', {
        items: parsed,
        idMap: null,
        summaryDocAvailable: false,
      }, 300);
      return parsed;
    } catch (e) {
      const isRateLimit = String(e?.message || '').includes('429') || String(e?.message || '').includes('Too Many');
      if (isRateLimit) {
        memoryCache.quotaExceededUntil = Date.now() + (60 * 60 * 1000);
      }
      if (memoryCache.data) return memoryCache.data;
      return [];
    }
  };

  if (forceFresh) {
    return runFetch();
  }
  return withInFlightDedup('jobs_summary_v1', runFetch);
}

const MAX_DOC_MEM_CACHE = 20;
const DOC_MEM_CACHE = new Map();

function setDocMemCache(key, entry) {
  // Skip pinning oversized (>250 KB) raw documents in Worker isolate RAM; edge cache handles them
  if (entry?.data) {
    const est =
      (entry.data.content?.length || 0) +
      (entry.data.htmlContent?.length || 0) +
      (entry.data.faqImage?.length || 0) +
      (entry.data.notificationPdfData?.length || 0);
    if (est > 250000) return;
  }
  if (DOC_MEM_CACHE.has(key)) DOC_MEM_CACHE.delete(key);
  DOC_MEM_CACHE.set(key, entry);
  while (DOC_MEM_CACHE.size > MAX_DOC_MEM_CACHE) {
    const oldestKey = DOC_MEM_CACHE.keys().next().value;
    DOC_MEM_CACHE.delete(oldestKey);
  }
}

// Fetch a single document by ID from Firestore (includes full HTML content, ~30KB)
export function isFirestoreQuotaExceeded() {
  return Date.now() < memoryCache.quotaExceededUntil;
}

// Caches both hits (30m) and misses (negative caching 30m) in bounded LRU memory & Cloudflare Edge Cache
export async function fetchFirestoreJobById(docId, collection = 'jobs', forceFresh = false) {
  if (!docId) return null;
  const clean = cleanJobId(docId);
  if (!clean) return null;
  const cacheKey = `${collection}/${clean}`;
  const edgeKey = `doc_${encodeURIComponent(collection)}_${encodeURIComponent(clean)}`;
  const now = Date.now();
  const cached = DOC_MEM_CACHE.get(cacheKey);

  const tryBrowserSdkFallback = async () => {
    if (typeof window === 'undefined') return null;
    try {
      const clientDb = await getClientDb();
      if (!clientDb) return null;
      const { doc: fsDoc, getDoc } = await import('firebase/firestore');
      const snap = await getDoc(fsDoc(clientDb, collection, clean));
      if (snap.exists()) {
        const sdkData = snap.data();
        setDocMemCache(cacheKey, { time: Date.now(), data: sdkData });
        return sdkData;
      }
    } catch (_) {}
    return null;
  };

  if (now < memoryCache.quotaExceededUntil) {
    if (cached?.data) return cached.data;
    return tryBrowserSdkFallback();
  }

  if (!forceFresh && cached && (now - cached.time < 1800000)) {
    setDocMemCache(cacheKey, cached); // refresh LRU order
    return cached.data;
  }

  const runFetch = async () => {
    try {
      if (!forceFresh) {
        const edgeHit = await readEdgeCacheJson(edgeKey);
        if (edgeHit && typeof edgeHit.found === 'boolean') {
          const val = edgeHit.found ? edgeHit.doc : null;
          setDocMemCache(cacheKey, { time: Date.now(), data: val });
          return val;
        }
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(
        `https://firestore.googleapis.com/v1/projects/careerdiary-f2e0a/databases/(default)/documents/${collection}/${clean}?key=${firebaseConfig.apiKey}`,
        {
          signal: controller.signal,
          ...(forceFresh ? { cache: 'no-store' } : { cf: { cacheTtl: 1800, cacheEverything: true } }),
        }
      );
      clearTimeout(timeoutId);

      if (res.status === 429 || res.status === 403) {
        memoryCache.quotaExceededUntil = Date.now() + (5 * 60 * 1000);
        if (cached?.data) return cached.data;
        return tryBrowserSdkFallback();
      }
      if (!res.ok) {
        if (cached?.data) return cached.data;
        // Negative-cache 404 lookups for 30m in both bounded isolate memory and Cloudflare PoP edge cache
        setDocMemCache(cacheKey, { time: Date.now(), data: null });
        if (res.status === 404) {
          await writeEdgeCacheJson(edgeKey, { found: false, doc: null }, 1800);
        }
        return null;
      }
      const data = await res.json();
      const parsed = parseFirestoreDoc(data);
      setDocMemCache(cacheKey, { time: Date.now(), data: parsed });
      await writeEdgeCacheJson(edgeKey, { found: true, doc: parsed }, 1800);
      return parsed;
    } catch (e) {
      if (cached?.data) return cached.data;
      setDocMemCache(cacheKey, { time: Date.now(), data: null });
      return null;
    }
  };

  if (forceFresh) {
    return runFetch();
  }
  return withInFlightDedup(edgeKey, runFetch);
}

// Fetch Breaking News array from Firestore REST (5-minute memory & Cloudflare edge cache)
export async function fetchBreakingNewsServer(forceFresh = false) {
  const now = Date.now();
  if (!forceFresh && breakingNewsCache.data.length > 0 && (now - breakingNewsCache.timestamp < 300000)) {
    return breakingNewsCache.data;
  }
  if (now < memoryCache.quotaExceededUntil) {
    return breakingNewsCache.data;
  }

  const runFetch = async () => {
    try {
      if (!forceFresh) {
        const edgeHit = await readEdgeCacheJson('breaking_news_v1');
        if (edgeHit && Array.isArray(edgeHit.items)) {
          breakingNewsCache = { data: edgeHit.items, timestamp: Date.now() };
          return edgeHit.items;
        }
      }

      const res = await fetch(
        `https://firestore.googleapis.com/v1/projects/careerdiary-f2e0a/databases/(default)/documents/jobs/settings_breakingNews`,
        forceFresh ? { cache: 'no-store' } : { cf: { cacheTtl: 300, cacheEverything: true } }
      );
      if (res.status === 429 || res.status === 403) {
        memoryCache.quotaExceededUntil = Date.now() + (60 * 60 * 1000);
        return breakingNewsCache.data;
      }
      if (res.ok) {
        const data = await res.json();
        const doc = parseFirestoreDoc(data);
        if (Array.isArray(doc.items) && doc.items.length > 0) {
          breakingNewsCache = { data: doc.items, timestamp: Date.now() };
          await writeEdgeCacheJson('breaking_news_v1', { items: doc.items }, 300);
          return doc.items;
        }
      }
    } catch (e) {}
    return breakingNewsCache.data;
  };

  if (forceFresh) return runFetch();
  return withInFlightDedup('breaking_news_v1', runFetch);
}

// Fetch Featured Top Cards 8-slot configuration from Firestore REST (1 read, 5-minute edge & memory cache)
export async function fetchFeaturedCardsServer(forceFresh = false) {
  const now = Date.now();
  if (!forceFresh && featuredCardsCache.hasLoaded && (now - featuredCardsCache.timestamp < 300000)) {
    return featuredCardsCache.data;
  }
  if (now < memoryCache.quotaExceededUntil) {
    return featuredCardsCache.data;
  }

  const runFetch = async () => {
    try {
      if (!forceFresh) {
        const edgeHit = await readEdgeCacheJson('featured_cards_v1');
        if (edgeHit && 'slots' in edgeHit) {
          featuredCardsCache = { data: edgeHit.slots, timestamp: Date.now(), hasLoaded: true };
          return edgeHit.slots;
        }
      }

      const fetchOpts = forceFresh
        ? { cache: 'no-store' }
        : { cf: { cacheTtl: 300, cacheEverything: true } };
      const res = await fetch(
        `https://firestore.googleapis.com/v1/projects/careerdiary-f2e0a/databases/(default)/documents/jobs/settings_featuredCards`,
        fetchOpts
      );
      if (res.status === 429 || res.status === 403) {
        memoryCache.quotaExceededUntil = Date.now() + (60 * 60 * 1000);
        return featuredCardsCache.data;
      }
      if (res.status === 404) {
        featuredCardsCache = { data: null, timestamp: Date.now(), hasLoaded: true };
        await writeEdgeCacheJson('featured_cards_v1', { slots: null }, 300);
        return null;
      }
      if (res.ok) {
        const data = await res.json();
        const doc = parseFirestoreDoc(data);
        const slots = Array.isArray(doc.slots) && doc.slots.length > 0 ? doc.slots : null;
        featuredCardsCache = { data: slots, timestamp: Date.now(), hasLoaded: true };
        await writeEdgeCacheJson('featured_cards_v1', { slots }, 300);
        return slots;
      }
    } catch (e) {}
    return featuredCardsCache.data;
  };

  if (forceFresh) return runFetch();
  return withInFlightDedup('featured_cards_v1', runFetch);
}

// Fetch jobs marked with isTopForm: true (0 extra reads when settings_jobsSummary is active)
export async function fetchTopOnlineFormsServer(forceFresh = false) {
  const now = Date.now();
  if (!forceFresh && topFormsCache.data.length > 0 && (now - topFormsCache.timestamp < 300000)) {
    return topFormsCache.data;
  }
  if (now < memoryCache.quotaExceededUntil) {
    return topFormsCache.data;
  }

  try {
    const allLive = await fetchFirestoreJobsOnce(forceFresh);
    const fromSummary = (allLive || []).filter(doc =>
      doc && doc.id && doc.title && doc.isTopForm && doc.status !== 'Draft' && doc.status !== 'draft'
    );
    if (memoryCache.summaryDocAvailable || fromSummary.length > 0) {
      topFormsCache = { data: fromSummary, timestamp: Date.now() };
      return fromSummary;
    }

    if (!forceFresh) {
      const edgeHit = await readEdgeCacheJson('top_forms_v1');
      if (edgeHit && Array.isArray(edgeHit.items)) {
        topFormsCache = { data: edgeHit.items, timestamp: Date.now() };
        return edgeHit.items;
      }
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    const url = `https://firestore.googleapis.com/v1/projects/careerdiary-f2e0a/databases/(default)/documents:runQuery`;
    const query = {
      structuredQuery: {
        from: [{ collectionId: 'jobs' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'isTopForm' },
            op: 'EQUAL',
            value: { booleanValue: true }
          }
        },
        limit: 20
      }
    };
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(query),
      signal: controller.signal,
      ...(forceFresh ? { cache: 'no-store' } : {}),
    });
    clearTimeout(timeoutId);
    if (res.status === 429 || res.status === 403) {
      memoryCache.quotaExceededUntil = Date.now() + (60 * 60 * 1000);
      return topFormsCache.data;
    }
    if (!res.ok) return topFormsCache.data;
    const data = await res.json();
    if (!Array.isArray(data)) return topFormsCache.data;
    const parsed = data
      .filter(item => item && item.document)
      .map(item => parseFirestoreDoc(item.document))
      .filter(doc => doc && doc.id && doc.title && doc.status !== 'Draft' && doc.status !== 'draft');
    if (parsed.length > 0) {
      topFormsCache = { data: parsed, timestamp: Date.now() };
      await writeEdgeCacheJson('top_forms_v1', { items: parsed }, 300);
    }
    return parsed;
  } catch (e) {
    return topFormsCache.data;
  }
}

// Real-time listener for Top Online Forms (client-side only)
export function subscribeToTopForms(onUpdate) {
  if (typeof window === 'undefined') return () => {};
  let unsubscribe = null;
  let active = true;

  getClientDb().then(async (db) => {
    if (!db || !active) return;
    try {
      const { collection, onSnapshot, query, where, limit } = await import('firebase/firestore');
      const jobsCol = collection(db, 'jobs');
      const q = query(jobsCol, where('isTopForm', '==', true), limit(50));
      unsubscribe = onSnapshot(q, (snapshot) => {
        const posts = [];
        snapshot.forEach((d) => {
          const data = d.data();
          const docId = String(d.id || data.id || '');
          if (
            docId &&
            !docId.startsWith('settings_') &&
            !docId.startsWith('ca_') &&
            !docId.startsWith('ts_') &&
            !docId.startsWith('pyq_') &&
            !data.isTestSeries &&
            !data.isChunk &&
            !data.isPyq &&
            !data.isCurrentAffairs &&
            data.title &&
            data.status !== 'Draft' &&
            data.status !== 'draft'
          ) {
            posts.push({ id: docId, slug: data.slug || docId, ...data });
          }
        });
        onUpdate(posts);
      }, (err) => {
        console.warn('Top forms snapshot error:', err);
      });
    } catch (e) {
      console.warn('Could not subscribe to top forms:', e);
    }
  });

  return () => {
    active = false;
    if (typeof unsubscribe === 'function') unsubscribe();
  };
}

// Mutation tracking to prevent mount-time summary syncs from resurrecting just-deleted items
// Persisted in localStorage so slow networks / reloads / static backup merges NEVER resurrect deleted posts
const _listMutationSeq = new Map();
const _recentlyDeletedKeys = new Map();
const DELETED_KEYS_STORAGE_KEY = 'career_diary_deleted_keys_v1';
const RECENT_DELETE_TTL_MS = 2 * 60 * 1000;
const JOB_DELETE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days for deleted posts/static backups

function readPersistedDeletedStore() {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(DELETED_KEYS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writePersistedDeletedStore(store) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DELETED_KEYS_STORAGE_KEY, JSON.stringify(store));
  } catch {}
}

function getLocalDeletedKeysSet(listDocId) {
  const out = new Set();
  const ttl = listDocId === 'settings_jobsSummary' ? JOB_DELETE_TTL_MS : RECENT_DELETE_TTL_MS;
  const now = Date.now();
  const memMap = _recentlyDeletedKeys.get(listDocId);
  if (memMap) {
    for (const [k, ts] of memMap.entries()) {
      if (now - ts <= ttl) out.add(k);
    }
  }
  const store = readPersistedDeletedStore();
  const savedMap = store[listDocId];
  if (savedMap && typeof savedMap === 'object') {
    for (const [k, ts] of Object.entries(savedMap)) {
      if (now - Number(ts) <= ttl) out.add(k);
    }
  }
  return out;
}

export function getDeletedJobIds() {
  return Array.from(getLocalDeletedKeysSet('settings_jobsSummary'));
}

function bumpListMutation(listDocId) {
  _listMutationSeq.set(listDocId, (_listMutationSeq.get(listDocId) || 0) + 1);
}

function markKeyDeleted(listDocId, keys) {
  if (!listDocId || !keys || keys.length === 0) return;
  let map = _recentlyDeletedKeys.get(listDocId);
  if (!map) {
    map = new Map();
    _recentlyDeletedKeys.set(listDocId, map);
  }
  const now = Date.now();
  const store = readPersistedDeletedStore();
  const savedMap = store[listDocId] && typeof store[listDocId] === 'object' ? { ...store[listDocId] } : {};
  for (const rawKey of keys) {
    const k = cleanJobId(rawKey);
    if (!k) continue;
    map.set(k, now);
    savedMap[k] = now;
  }
  // Keep persisted list compact (max 400 newest entries per list)
  const entries = Object.entries(savedMap).sort((a, b) => Number(b[1]) - Number(a[1])).slice(0, 400);
  store[listDocId] = Object.fromEntries(entries);
  writePersistedDeletedStore(store);
}

function unmarkKeyDeleted(listDocId, baseKey) {
  const k = cleanJobId(baseKey);
  if (!k) return;
  const map = _recentlyDeletedKeys.get(listDocId);
  if (map) map.delete(k);
  const store = readPersistedDeletedStore();
  if (store[listDocId] && Object.prototype.hasOwnProperty.call(store[listDocId], k)) {
    delete store[listDocId][k];
    writePersistedDeletedStore(store);
  }
}

function isKeyRecentlyDeleted(listDocId, baseKey) {
  const k = cleanJobId(baseKey);
  if (!listDocId || !k) return false;
  const ttl = listDocId === 'settings_jobsSummary' ? JOB_DELETE_TTL_MS : RECENT_DELETE_TTL_MS;
  const now = Date.now();
  const map = _recentlyDeletedKeys.get(listDocId);
  if (map && map.has(k)) {
    if (now - map.get(k) <= ttl) return true;
    map.delete(k);
  }
  const store = readPersistedDeletedStore();
  const savedTs = store[listDocId]?.[k];
  if (savedTs && now - Number(savedTs) <= ttl) {
    return true;
  }
  return false;
}

function stripDocPrefix(val, prefix) {
  const s = String(val || '').trim();
  if (!prefix) return s;
  return s.toLowerCase().startsWith(prefix.toLowerCase()) ? s.slice(prefix.length) : s;
}

function normalizePrefixedBaseKey(val, prefix) {
  return cleanJobId(stripDocPrefix(val, prefix));
}

// Shared atomic list-doc updater (prevents wiping existing items if read fails or concurrent publishes occur)
async function upsertIntoSettingsListDoc(db, listDocId, summaryItem, safeId, prefix = '') {
  const { doc, runTransaction } = await import('firebase/firestore');
  const listRef = doc(db, 'jobs', listDocId);
  const cleanTarget = normalizePrefixedBaseKey(safeId, prefix);
  const nowIso = new Date().toISOString();

  bumpListMutation(listDocId);
  unmarkKeyDeleted(listDocId, cleanTarget);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(listRef);
    const existingItems = snap.exists() && Array.isArray(snap.data()?.items) ? snap.data().items : [];
    const updatedItems = [
      summaryItem,
      ...existingItems.filter(p => {
        const pKey = normalizePrefixedBaseKey(p?.id || p?.slug || '', prefix);
        return pKey !== cleanTarget && (p?.id || p?.slug) !== safeId;
      })
    ];
    tx.set(listRef, sanitizeFirestoreData({
      id: listDocId,
      items: updatedItems,
      updatedAt: nowIso,
      isSystemDoc: true
    }), { merge: true });
  });
}

// Shared fast, atomic deleter for CA / PYQ / Test Series posts (deletes actual docs + exact chunks via writeBatch,
// surfaces real Firestore errors instead of swallowing them, and updates settings_* inside a transaction)
async function deletePrefixedPostFromFirestore({ prefix, flagField, listDocId, cacheRef, id, itemMeta = null }) {
  const isPathLike = (v) => v.includes('/') || v.includes('://');
  const rawValues = [
    id,
    itemMeta?.id,
    itemMeta?.slug,
    itemMeta?.permalink && !isPathLike(String(itemMeta.permalink)) ? itemMeta.permalink : ''
  ]
    .map(v => String(v || '').trim())
    .filter(Boolean);

  const baseKeys = new Set();
  const rawLowerSet = new Set();
  const candidateDocIds = new Set();

  for (const rawVal of rawValues) {
    if (rawVal.startsWith('settings_')) continue;
    rawLowerSet.add(rawVal.toLowerCase());
    const stripped = stripDocPrefix(rawVal, prefix);
    const base = cleanJobId(stripped);
    if (base && !base.startsWith('settings_')) baseKeys.add(base);
    if (stripped) rawLowerSet.add(stripped.toLowerCase());

    if (!rawVal.includes('/')) {
      candidateDocIds.add(rawVal.toLowerCase().startsWith(prefix.toLowerCase()) ? rawVal : `${prefix}${rawVal}`);
    }
    if (stripped && !stripped.includes('/')) {
      candidateDocIds.add(`${prefix}${stripped}`);
    }
    if (base && !base.startsWith('settings_')) {
      candidateDocIds.add(`${prefix}${base}`);
    }
  }

  if (baseKeys.size === 0 && candidateDocIds.size === 0) {
    return { success: false, error: new Error('Invalid ID') };
  }

  try {
    const db = await getClientDb();
    if (!db) throw new Error('Firestore is only available in browser');
    const { doc, getDoc, setDoc, getDocs, collection, query, where, writeBatch, runTransaction } = await import('firebase/firestore');

    // Immediately invalidate any in-flight mount-time sync before reading/deleting
    bumpListMutation(listDocId);

    const docsToDeleteMap = new Map();
    const chunkParents = new Map(); // parentDocId -> chunkCount

    const recordParentSnap = (docId, ref, data) => {
      docsToDeleteMap.set(docId, ref);
      const dIdBase = normalizePrefixedBaseKey(data.id, prefix);
      const dSlugBase = normalizePrefixedBaseKey(data.slug, prefix);
      const docBase = normalizePrefixedBaseKey(docId, prefix);
      if (dIdBase) baseKeys.add(dIdBase);
      if (dSlugBase) baseKeys.add(dSlugBase);
      if (docBase) baseKeys.add(docBase);

      if (data.isChunked || Number(data.chunkCount) > 1) {
        const count = Math.max(Number(data.chunkCount) || 0, 1);
        const prev = chunkParents.get(docId) || 0;
        if (count > prev) chunkParents.set(docId, count);
      }
    };

    // 1. Direct parallel lookups for candidate prefixed doc IDs (usually 1-2 reads)
    const directResults = await Promise.all(
      Array.from(candidateDocIds).map(async (docId) => {
        const ref = doc(db, 'jobs', docId);
        const snap = await getDoc(ref);
        return { docId, ref, snap };
      })
    );

    for (const { docId, ref, snap } of directResults) {
      if (!snap.exists()) continue;
      const data = snap.data() || {};
      if (data.isSystemDoc) continue;
      recordParentSnap(docId, ref, data);
    }

    // 2. Fallback query only if no direct doc matched (catches mismatched case/prefix/slug doc IDs)
    if (docsToDeleteMap.size === 0) {
      const colSnap = await getDocs(query(collection(db, 'jobs'), where(flagField, '==', true)));
      colSnap.forEach((d) => {
        const data = d.data() || {};
        if (data.isSystemDoc || data.isChunk || /_c\d+$/.test(String(d.id || ''))) return;
        const docKeys = [
          normalizePrefixedBaseKey(d.id, prefix),
          normalizePrefixedBaseKey(data.id, prefix),
          normalizePrefixedBaseKey(data.slug, prefix),
        ].filter(Boolean);
        const docRawIds = [
          String(d.id || '').trim().toLowerCase(),
          stripDocPrefix(d.id, prefix).toLowerCase(),
          String(data.id || '').trim().toLowerCase(),
          String(data.slug || '').trim().toLowerCase(),
        ].filter(Boolean);
        const matched = docKeys.some(k => baseKeys.has(k)) || docRawIds.some(r => rawLowerSet.has(r));
        if (matched) {
          recordParentSnap(d.id, d.ref, data);
        }
      });
    }

    // 3. Collect exact chunk doc refs from parent metadata (no blind 30-call loop!)
    for (const [parentDocId, chunkCount] of chunkParents.entries()) {
      for (let i = 0; i < chunkCount; i++) {
        const chunkId = `${parentDocId}_c${i}`;
        docsToDeleteMap.set(chunkId, doc(db, 'jobs', chunkId));
      }
    }

    // Best-effort check for any extra orphan chunks from prior larger uploads
    if (chunkParents.size > 0) {
      await Promise.all(
        Array.from(baseKeys).map(async (bKey) => {
          try {
            const chunkSnap = await getDocs(query(collection(db, 'jobs'), where('parentId', '==', bKey)));
            chunkSnap.forEach((cd) => {
              const cData = cd.data() || {};
              if (cData.isChunk && String(cd.id || '').toLowerCase().startsWith(prefix.toLowerCase())) {
                docsToDeleteMap.set(cd.id, cd.ref);
              }
            });
          } catch (chunkErr) {
            console.warn(`Could not query orphan chunks for ${prefix}${bKey}:`, chunkErr);
          }
        })
      );
    }

    // 4. Atomic batch delete with retry (1 RPC for up to 450 docs; throws real Firestore error on failure)
    const refsToDelete = Array.from(docsToDeleteMap.values());
    if (refsToDelete.length === 0) {
      // Fallback: directly delete candidate prefixed refs even if initial getDoc missed or timed out
      for (const docId of candidateDocIds) {
        refsToDelete.push(doc(db, 'jobs', docId));
      }
    }
    for (let i = 0; i < refsToDelete.length; i += 450) {
      const slice = refsToDelete.slice(i, i + 450);
      await withFirestoreRetry(async () => {
        const batch = writeBatch(db);
        slice.forEach((r) => batch.delete(r));
        await batch.commit();
      }, 2, 700);
    }

    // 5. Transactionally remove matching entry from master settings_* list doc (with slow-network fallback)
    const listRef = doc(db, 'jobs', listDocId);
    const filterItems = (items) => (Array.isArray(items) ? items : []).filter((p) => {
      if (!p) return false;
      const pKeys = [
        normalizePrefixedBaseKey(p.id, prefix),
        normalizePrefixedBaseKey(p.slug, prefix),
        normalizePrefixedBaseKey(p.permalink, prefix),
      ].filter(Boolean);
      const pRawIds = [
        String(p.id || '').trim().toLowerCase(),
        stripDocPrefix(p.id, prefix).toLowerCase(),
        String(p.slug || '').trim().toLowerCase(),
        stripDocPrefix(p.slug, prefix).toLowerCase(),
        String(p.permalink || '').trim().toLowerCase(),
      ].filter(Boolean);
      if (pKeys.some(k => baseKeys.has(k))) return false;
      if (pRawIds.some(r => rawLowerSet.has(r))) return false;
      return true;
    });

    try {
      await withFirestoreRetry(() => runTransaction(db, async (tx) => {
        const snap = await tx.get(listRef);
        if (!snap.exists()) return;
        const d = snap.data();
        if (!Array.isArray(d.items)) return;
        const filtered = filterItems(d.items);
        if (filtered.length === d.items.length) return;
        tx.set(listRef, sanitizeFirestoreData({
          id: listDocId,
          items: filtered,
          updatedAt: new Date().toISOString(),
          isSystemDoc: true
        }), { merge: true });
      }), 1, 700);
    } catch (txErr) {
      console.warn(`Transaction failed for ${listDocId} delete, using direct fallback:`, txErr);
      try {
        const snap = await getDoc(listRef);
        if (snap.exists() && Array.isArray(snap.data()?.items)) {
          const filtered = filterItems(snap.data().items);
          await setDoc(listRef, sanitizeFirestoreData({
            id: listDocId,
            items: filtered,
            updatedAt: new Date().toISOString(),
            isSystemDoc: true
          }), { merge: true });
        }
      } catch (fbErr) {
        console.warn(`Direct fallback failed for ${listDocId} delete:`, fbErr);
      }
    }

    markKeyDeleted(listDocId, Array.from(baseKeys));
    bumpListMutation(listDocId);

    clearDocMemCache(prefix, [...Array.from(baseKeys), ...Array.from(docsToDeleteMap.keys())]);
    if (cacheRef) {
      cacheRef.data = null;
      cacheRef.timestamp = 0;
    }
    clearLiveJobsBrowserCache();
    return { success: true, deletedDocsCount: refsToDelete.length };
  } catch (error) {
    console.error(`Error deleting ${listDocId} item:`, error);
    return { success: false, error };
  }
}

// Admin-only self-heal: recovers any individual ca_*/pyq_*/ts_* docs missing from their master settings_* list
async function syncSettingsListFromCollection(flagField, listDocId, prefix, cacheRef = null) {
  if (typeof window === 'undefined') return null;
  const seqBefore = _listMutationSeq.get(listDocId) || 0;
  try {
    const db = await getClientDb();
    if (!db) return null;
    const { collection, query, where, getDocs, doc, runTransaction } = await import('firebase/firestore');

    const colSnap = await getDocs(query(collection(db, 'jobs'), where(flagField, '==', true)));
    // Abort if a publish or delete happened while this query was in flight
    if ((_listMutationSeq.get(listDocId) || 0) !== seqBefore) return null;

    const recoveredDocs = [];
    colSnap.forEach((d) => {
      const data = d.data();
      if (!data || data.isChunk || /_c\d+$/.test(String(d.id || ''))) return;
      const cleanKey = normalizePrefixedBaseKey(data.id || data.slug || d.id || '', prefix);
      if (!cleanKey || isKeyRecentlyDeleted(listDocId, cleanKey)) return;

      const summary = {
        ...data,
        id: cleanKey,
        slug: normalizePrefixedBaseKey(data.slug || cleanKey, prefix) || cleanKey
      };
      const qCount = Array.isArray(data.questions) ? data.questions.length : 0;
      if (!summary.totalQuestions && qCount > 0) summary.totalQuestions = qCount;
      delete summary.content;
      delete summary.questions;
      recoveredDocs.push({ cleanKey, summary });
    });

    let finalItems = null;
    const listRef = doc(db, 'jobs', listDocId);

    await runTransaction(db, async (tx) => {
      if ((_listMutationSeq.get(listDocId) || 0) !== seqBefore) return;
      const listSnap = await tx.get(listRef);
      const existingItems = listSnap.exists() && Array.isArray(listSnap.data()?.items)
        ? listSnap.data().items
        : [];

      const byKey = new Map();
      const orderKeys = [];
      for (const item of existingItems) {
        const k = normalizePrefixedBaseKey(item?.id || item?.slug || '', prefix);
        if (!k || isKeyRecentlyDeleted(listDocId, k) || byKey.has(k)) continue;
        byKey.set(k, item);
        orderKeys.push(k);
      }

      let changed = false;
      const recoveredItems = [];
      for (const { cleanKey, summary } of recoveredDocs) {
        if (isKeyRecentlyDeleted(listDocId, cleanKey)) continue;
        if (!byKey.has(cleanKey)) {
          changed = true;
          recoveredItems.push(summary);
        } else {
          const cur = byKey.get(cleanKey);
          if (String(summary.updatedAt || '') > String(cur?.updatedAt || '')) {
            byKey.set(cleanKey, { ...cur, ...summary });
            changed = true;
          }
        }
      }

      if (!changed && existingItems.length === orderKeys.length) {
        finalItems = orderKeys.map(k => byKey.get(k));
        return;
      }

      recoveredItems.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      const mergedItems = [
        ...recoveredItems,
        ...orderKeys.map(k => byKey.get(k))
      ];

      tx.set(listRef, sanitizeFirestoreData({
        id: listDocId,
        items: mergedItems,
        updatedAt: new Date().toISOString(),
        isSystemDoc: true
      }), { merge: true });
      finalItems = mergedItems;
    });

    if ((_listMutationSeq.get(listDocId) || 0) !== seqBefore) return null;
    if (finalItems && cacheRef) {
      cacheRef.data = null;
      cacheRef.timestamp = 0;
    }
    return finalItems;
  } catch (e) {
    console.warn(`Could not sync ${listDocId}:`, e);
    return null;
  }
}

export function syncCurrentAffairsSummaryFromDocs() {
  return syncSettingsListFromCollection('isCurrentAffairs', 'settings_currentAffairs', 'ca_', caCache);
}

export function syncPyqSummaryFromDocs() {
  return syncSettingsListFromCollection('isPyq', 'settings_pyq', 'pyq_', pyqCache);
}

export function syncTestSeriesSummaryFromDocs() {
  return syncSettingsListFromCollection('isTestSeries', 'settings_testSeries', 'ts_', testSeriesCache);
}

// Helper to invalidate DOC_MEM_CACHE entries for a post and its chunks
function clearDocMemCache(prefix, keyList) {
  if (!DOC_MEM_CACHE || DOC_MEM_CACHE.size === 0) return;
  keyList.forEach(k => {
    const clean = cleanJobId(k);
    if (!clean) return;
    const base = clean.startsWith(prefix) ? clean : `${prefix}${clean}`;
    DOC_MEM_CACHE.delete(`jobs/${base}`);
    for (let i = 0; i < 30; i++) {
      DOC_MEM_CACHE.delete(`jobs/${base}_c${i}`);
    }
  });
}

// ─── Current Affairs & Quiz Service ──────────────────────────
let caCache = { data: null, timestamp: 0 };

export async function publishCurrentAffairsToFirestore(caPost) {
  const rawId = caPost.id || caPost.slug || caPost.title || '';
  const safeId = cleanJobId(rawId);
  if (!safeId) {
    return { success: false, error: new Error('Post title or slug must contain valid text.') };
  }

  const nowIso = new Date().toISOString();
  const rawQuestions = Array.isArray(caPost.questions) ? caPost.questions : [];
  const rawContentStr = typeof caPost.content === 'string' ? caPost.content.trim() : '';

  const safeDoc = {
    ...caPost,
    id: safeId,
    slug: safeId,
    isCurrentAffairs: true,
    updatedAt: nowIso,
    status: caPost.status || 'Published'
  };

  // Never store massive stringified JSON or status comments in 'content'; preserve HTML notes under 400KB
  if (
    rawQuestions.length > 0 &&
    (!rawContentStr || rawContentStr.startsWith('// ✅') || rawContentStr.startsWith('{') || rawContentStr.startsWith('['))
  ) {
    safeDoc.content = '';
  } else if (typeof safeDoc.content === 'string' && safeDoc.content.length > 400000) {
    safeDoc.content = safeDoc.content.slice(0, 400000);
  }

  try {
    const db = await getClientDb();
    if (!db) throw new Error('Firestore is only available in browser');
    const { doc, setDoc, getDoc } = await import('firebase/firestore');

    // Determine chunking for questions so every Firestore document stays well below 1 MiB
    const questionsJson = JSON.stringify(rawQuestions);
    const needsChunking = questionsJson.length > 400000;

    if (needsChunking) {
      const chunks = [];
      let cur = [];
      let curBytes = 0;
      const MAX_CHUNK_BYTES = 300000;

      for (const q of rawQuestions) {
        const qBytes = JSON.stringify(q).length;
        if (cur.length > 0 && curBytes + qBytes > MAX_CHUNK_BYTES) {
          chunks.push(cur);
          cur = [q];
          curBytes = qBytes;
        } else {
          cur.push(q);
          curBytes += qBytes;
        }
      }
      if (cur.length > 0) chunks.push(cur);

      const chunkCount = chunks.length;
      safeDoc.isChunked = true;
      safeDoc.chunkCount = chunkCount;
      safeDoc.questions = rawQuestions.slice(0, 3);

      for (let i = 0; i < chunkCount; i++) {
        const chunkRef = doc(db, 'jobs', `ca_${safeId}_c${i}`);
        await setDoc(chunkRef, sanitizeFirestoreData({
          id: `ca_${safeId}_c${i}`,
          parentId: safeId,
          chunkIndex: i,
          questions: chunks[i],
          isChunk: true,
          updatedAt: nowIso
        }), { merge: true });
      }
    } else {
      safeDoc.isChunked = false;
      safeDoc.chunkCount = 1;
      safeDoc.questions = rawQuestions;
    }

    // 1. Save individual full post in permitted 'jobs' collection as ca_${safeId}
    const caRef = doc(db, 'jobs', `ca_${safeId}`);
    const sanitizedDoc = sanitizeFirestoreData(safeDoc);
    await setDoc(caRef, sanitizedDoc, { merge: true });

    // 2. Atomically update master settings_currentAffairs list doc (strip heavy content & questions)
    const summaryItem = { ...sanitizedDoc };
    delete summaryItem.content;
    delete summaryItem.questions;
    if (!summaryItem.totalQuestions && rawQuestions.length > 0) {
      summaryItem.totalQuestions = rawQuestions.length;
    }
    await upsertIntoSettingsListDoc(db, 'settings_currentAffairs', summaryItem, safeId, 'ca_');

    clearDocMemCache('ca_', [safeId]);
    caCache.data = null;
    caCache.timestamp = 0;
    clearLiveJobsBrowserCache();
    return { success: true, cleanId: safeId };
  } catch (error) {
    console.error('Error publishing Current Affairs:', error);
    return { success: false, error };
  }
}

export async function deleteCurrentAffairsFromFirestore(id, itemMeta = null) {
  return deletePrefixedPostFromFirestore({
    prefix: 'ca_',
    flagField: 'isCurrentAffairs',
    listDocId: 'settings_currentAffairs',
    cacheRef: caCache,
    id,
    itemMeta
  });
}

export function subscribeToCurrentAffairs(onUpdate, onError) {
  if (typeof window === 'undefined') return () => {};
  let unsubscribe = null;
  let active = true;

  getClientDb().then(async (db) => {
    if (!db || !active) return;
    try {
      const { doc, onSnapshot } = await import('firebase/firestore');
      const listRef = doc(db, 'jobs', 'settings_currentAffairs');
      unsubscribe = onSnapshot(listRef, (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data();
          if (Array.isArray(data.items)) {
            onUpdate(data.items);
          }
        }
      }, (err) => {
        console.warn('Current Affairs subscription error (fallback to local):', err);
        if (onError) onError(err);
      });
    } catch (e) {
      console.warn('Could not subscribe to Current Affairs:', e);
      if (onError) onError(e);
    }
  });

  return () => {
    active = false;
    if (typeof unsubscribe === 'function') unsubscribe();
  };
}

function isBuildPhase() {
  return typeof process !== 'undefined' && process.env?.NEXT_PHASE === 'phase-production-build';
}

async function loadPrecomputedJson(relPath) {
  try {
    if (typeof process !== 'undefined' && typeof process.getBuiltinModule === 'function') {
      const fsMod = process.getBuiltinModule('node:fs/promises');
      const pathMod = process.getBuiltinModule('node:path');
      if (fsMod && pathMod) {
        const fullPath = pathMod.join(process.cwd(), 'public', 'precomputed', relPath);
        const raw = await fsMod.readFile(fullPath, 'utf8');
        return JSON.parse(raw);
      }
    }
  } catch (_) {}
  return null;
}

export function stripHeavyListItemFields(item) {
  if (!item || typeof item !== 'object') return item;
  const copy = { ...item };
  const qs = Array.isArray(copy.questions) ? copy.questions : null;
  if (qs && (!copy.totalQuestions || Number(copy.totalQuestions) < qs.length)) {
    copy.totalQuestions = qs.length;
  }
  if (qs && qs.length > 0 && !copy.optionCount) {
    const hasFifth = qs.some((q) => {
      if (!q || !q.options || typeof q.options !== 'object') return false;
      return Object.keys(q.options).some(
        (k) => String(k).trim().toUpperCase() === 'E' && String(q.options[k] || '').trim() !== ''
      );
    });
    if (hasFifth) copy.optionCount = 5;
  }
  delete copy.content;
  delete copy.htmlContent;
  delete copy.questions;
  return copy;
}

export async function fetchCurrentAffairsOnce(forceFresh = false) {
  if (!forceFresh && isBuildPhase()) {
    const pre = await loadPrecomputedJson('current-affairs/index.json');
    if (Array.isArray(pre) && pre.length > 0) {
      return pre.map(stripHeavyListItemFields);
    }
  }
  const now = Date.now();
  if (!forceFresh && caCache.data && now - caCache.timestamp < 300000) {
    return caCache.data;
  }
  if (now < memoryCache.quotaExceededUntil && caCache.data) {
    return caCache.data;
  }

  const runFetch = async () => {
    try {
      if (!forceFresh) {
        const edgeHit = await readEdgeCacheJson('current_affairs_v2');
        if (edgeHit && Array.isArray(edgeHit.items)) {
          const slim = edgeHit.items.map(stripHeavyListItemFields);
          caCache = { data: slim, timestamp: Date.now() };
          return slim;
        }
      }

      const res = await fetch(
        `https://firestore.googleapis.com/v1/projects/careerdiary-f2e0a/databases/(default)/documents/jobs/settings_currentAffairs`,
        forceFresh ? { cache: 'no-store' } : { cf: { cacheTtl: 300, cacheEverything: true } }
      );

      if (res.status === 429 || res.status === 403) {
        memoryCache.quotaExceededUntil = Date.now() + (5 * 60 * 1000);
        if (caCache.data) return caCache.data;
      } else if (res.ok) {
        const data = await res.json();
        const parsed = parseFirestoreDoc(data);
        if (Array.isArray(parsed?.items) && parsed.items.length > 0) {
          const { initialCurrentAffairs } = await import('./data/initialCurrentAffairs.js');
          const merged = parsed.items.map(stripHeavyListItemFields);
          const seen = new Set(merged.map(p => p.id || p.slug));
          (initialCurrentAffairs || []).forEach(p => {
            const key = p.id || p.slug;
            if (!seen.has(key)) merged.push(stripHeavyListItemFields(p));
          });
          caCache = { data: merged, timestamp: Date.now() };
          await writeEdgeCacheJson('current_affairs_v2', { items: merged }, 300);
          return merged;
        }
      }
    } catch (e) {
      console.warn('Could not fetch settings_currentAffairs REST:', e);
    }

    if (caCache.data) return caCache.data;
    const { initialCurrentAffairs } = await import('./data/initialCurrentAffairs.js');
    return (initialCurrentAffairs || []).map(stripHeavyListItemFields);
  };

  if (forceFresh) return runFetch();
  return withInFlightDedup('current_affairs_v2', runFetch);
}

export async function fetchCurrentAffairsBySlug(slug) {
  if (!slug) return null;
  const rawClean = cleanJobId(slug).replace(/^ca_/, '');

  if (isBuildPhase()) {
    const pre = await loadPrecomputedJson(`current-affairs/${rawClean}.json`);
    if (pre && (pre.title || pre.content || (Array.isArray(pre.questions) && pre.questions.length > 0))) {
      return pre;
    }
  }

  const reassembleChunksIfNeeded = async (targetDoc) => {
    if (!targetDoc) return targetDoc;
    if (targetDoc.isChunked && targetDoc.chunkCount >= 1) {
      const parentSafeId = cleanJobId(targetDoc.slug || targetDoc.id || '').replace(/^ca_/, '');
      const chunkPromises = [];
      for (let i = 0; i < targetDoc.chunkCount; i++) {
        chunkPromises.push(fetchFirestoreJobById(`ca_${parentSafeId}_c${i}`, 'jobs'));
      }
      try {
        const chunkResults = await Promise.all(chunkPromises);
        let assembled = [];
        chunkResults.forEach(c => {
          if (c && Array.isArray(c.questions)) {
            assembled = assembled.concat(c.questions);
          }
        });
        if (assembled.length > 0) {
          targetDoc.questions = assembled;
        }
      } catch (err) {
        console.warn('Error fetching current affairs chunks:', err);
      }
    }
    return targetDoc;
  };

  // 1. Try single document fetch ca_${rawClean} from permitted jobs collection
  try {
    let doc = await fetchFirestoreJobById(`ca_${rawClean}`, 'jobs');
    if (doc) {
      doc = await reassembleChunksIfNeeded(doc);
      if (doc.title || doc.content || (doc.questions && doc.questions.length > 0)) {
        return doc;
      }
    }
  } catch (_) {}

  // 2. Direct lookup from settings_currentAffairs / initial
  try {
    const all = await fetchCurrentAffairsOnce();
    const found = all.find(item => item.id === rawClean || item.slug === rawClean || cleanJobId(item.title) === rawClean);
    if (found) {
      if (!found.questions || found.questions.length <= 3 || found.isChunked || !found.content) {
        try {
          const targetParent = cleanJobId(found.slug || found.id || rawClean).replace(/^ca_/, '');
          let fullDoc = await fetchFirestoreJobById(`ca_${targetParent}`, 'jobs');
          if (fullDoc) {
            fullDoc = await reassembleChunksIfNeeded(fullDoc);
            return { ...found, ...fullDoc };
          }
        } catch (_) {}
      }
      return found;
    }
  } catch (_) {}

  return null;
}

// ─── PYQ (Previous Year Questions) Service ───────────────────
let pyqCache = { data: null, timestamp: 0 };

export async function publishPyqToFirestore(pyqPost) {
  const rawId = pyqPost.id || pyqPost.slug || pyqPost.title || '';
  const safeId = cleanJobId(rawId);
  if (!safeId) {
    return { success: false, error: new Error('Post title or slug must contain valid text.') };
  }

  const nowIso = new Date().toISOString();
  const rawQuestions = Array.isArray(pyqPost.questions) ? pyqPost.questions : [];
  const rawContentStr = typeof pyqPost.content === 'string' ? pyqPost.content.trim() : '';

  const safeDoc = {
    ...pyqPost,
    id: safeId,
    slug: safeId,
    isPyq: true,
    updatedAt: nowIso,
    status: pyqPost.status || 'Published'
  };

  // Never store massive stringified JSON or status comments in 'content'; preserve HTML under 400KB
  if (
    rawQuestions.length > 0 &&
    (!rawContentStr || rawContentStr.startsWith('// ✅') || rawContentStr.startsWith('{') || rawContentStr.startsWith('['))
  ) {
    safeDoc.content = '';
  } else if (typeof safeDoc.content === 'string' && safeDoc.content.length > 400000) {
    safeDoc.content = safeDoc.content.slice(0, 400000);
  }

  try {
    const db = await getClientDb();
    if (!db) throw new Error('Firestore is only available in browser');
    const { doc, setDoc, getDoc } = await import('firebase/firestore');

    // Determine chunking for questions so every Firestore document stays well below 1 MiB
    const questionsJson = JSON.stringify(rawQuestions);
    const needsChunking = questionsJson.length > 400000;

    if (needsChunking) {
      const chunks = [];
      let cur = [];
      let curBytes = 0;
      const MAX_CHUNK_BYTES = 300000;

      for (const q of rawQuestions) {
        const qBytes = JSON.stringify(q).length;
        if (cur.length > 0 && curBytes + qBytes > MAX_CHUNK_BYTES) {
          chunks.push(cur);
          cur = [q];
          curBytes = qBytes;
        } else {
          cur.push(q);
          curBytes += qBytes;
        }
      }
      if (cur.length > 0) chunks.push(cur);

      const chunkCount = chunks.length;
      safeDoc.isChunked = true;
      safeDoc.chunkCount = chunkCount;
      safeDoc.questions = rawQuestions.slice(0, 3);

      for (let i = 0; i < chunkCount; i++) {
        const chunkRef = doc(db, 'jobs', `pyq_${safeId}_c${i}`);
        await setDoc(chunkRef, sanitizeFirestoreData({
          id: `pyq_${safeId}_c${i}`,
          parentId: safeId,
          chunkIndex: i,
          questions: chunks[i],
          isChunk: true,
          updatedAt: nowIso
        }), { merge: true });
      }
    } else {
      safeDoc.isChunked = false;
      safeDoc.chunkCount = 1;
      safeDoc.questions = rawQuestions;
    }

    // 1. Save individual full post in permitted 'jobs' collection as pyq_${safeId}
    const pyqRef = doc(db, 'jobs', `pyq_${safeId}`);
    const sanitizedDoc = sanitizeFirestoreData(safeDoc);
    await setDoc(pyqRef, sanitizedDoc, { merge: true });

    // 2. Atomically update master settings_pyq array doc (strip heavy content & questions)
    const summaryItem = { ...sanitizedDoc };
    delete summaryItem.content;
    delete summaryItem.questions;
    if (!summaryItem.totalQuestions && rawQuestions.length > 0) {
      summaryItem.totalQuestions = rawQuestions.length;
    }
    await upsertIntoSettingsListDoc(db, 'settings_pyq', summaryItem, safeId, 'pyq_');

    clearDocMemCache('pyq_', [safeId]);
    pyqCache.data = null;
    pyqCache.timestamp = 0;
    clearLiveJobsBrowserCache();
    return { success: true, cleanId: safeId };
  } catch (error) {
    console.error('Error publishing PYQ post:', error);
    return { success: false, error };
  }
}

export async function deletePyqFromFirestore(id, itemMeta = null) {
  return deletePrefixedPostFromFirestore({
    prefix: 'pyq_',
    flagField: 'isPyq',
    listDocId: 'settings_pyq',
    cacheRef: pyqCache,
    id,
    itemMeta
  });
}

export function subscribeToPyq(onUpdate, onError) {
  if (typeof window === 'undefined') return () => {};
  let unsubscribe = null;
  let active = true;

  getClientDb().then(async (db) => {
    if (!db || !active) return;
    try {
      const { doc, onSnapshot } = await import('firebase/firestore');
      const listRef = doc(db, 'jobs', 'settings_pyq');
      unsubscribe = onSnapshot(listRef, (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data();
          if (Array.isArray(data.items)) {
            onUpdate(data.items);
          }
        }
      }, (err) => {
        console.warn('PYQ subscription error (fallback to local):', err);
        if (onError) onError(err);
      });
    } catch (e) {
      console.warn('Could not subscribe to PYQ:', e);
      if (onError) onError(e);
    }
  });

  return () => {
    active = false;
    if (typeof unsubscribe === 'function') unsubscribe();
  };
}

export async function fetchPyqOnce(forceFresh = false) {
  if (!forceFresh && isBuildPhase()) {
    const pre = await loadPrecomputedJson('pyq/index.json');
    if (Array.isArray(pre) && pre.length > 0) {
      return pre.map(stripHeavyListItemFields);
    }
  }
  const now = Date.now();
  if (!forceFresh && pyqCache.data && now - pyqCache.timestamp < 300000) {
    return pyqCache.data;
  }
  if (now < memoryCache.quotaExceededUntil && pyqCache.data) {
    return pyqCache.data;
  }

  const runFetch = async () => {
    try {
      if (!forceFresh) {
        const edgeHit = await readEdgeCacheJson('pyq_v2');
        if (edgeHit && Array.isArray(edgeHit.items)) {
          const slim = edgeHit.items.map(stripHeavyListItemFields);
          pyqCache = { data: slim, timestamp: Date.now() };
          return slim;
        }
      }

      const res = await fetch(
        `https://firestore.googleapis.com/v1/projects/careerdiary-f2e0a/databases/(default)/documents/jobs/settings_pyq`,
        forceFresh ? { cache: 'no-store' } : { cf: { cacheTtl: 300, cacheEverything: true } }
      );

      if (res.status === 429 || res.status === 403) {
        memoryCache.quotaExceededUntil = Date.now() + (5 * 60 * 1000);
        if (pyqCache.data) return pyqCache.data;
      } else if (res.ok) {
        const data = await res.json();
        const parsed = parseFirestoreDoc(data);
        if (Array.isArray(parsed?.items) && parsed.items.length > 0) {
          const { initialPyq } = await import('./data/initialPyq.js');
          const merged = parsed.items.map(stripHeavyListItemFields);
          const seen = new Set(merged.map(p => p.id || p.slug));
          (initialPyq || []).forEach(p => {
            const key = p.id || p.slug;
            if (!seen.has(key)) merged.push(stripHeavyListItemFields(p));
          });
          pyqCache = { data: merged, timestamp: Date.now() };
          await writeEdgeCacheJson('pyq_v2', { items: merged }, 300);
          return merged;
        }
      }
    } catch (e) {
      console.warn('Could not fetch settings_pyq REST:', e);
    }

    if (pyqCache.data) return pyqCache.data;
    const { initialPyq } = await import('./data/initialPyq.js');
    return (initialPyq || []).map(stripHeavyListItemFields);
  };

  if (forceFresh) return runFetch();
  return withInFlightDedup('pyq_v2', runFetch);
}

export async function fetchPyqBySlug(slug) {
  if (!slug) return null;
  const rawClean = cleanJobId(slug).replace(/^pyq_/, '');

  if (isBuildPhase()) {
    const pre = await loadPrecomputedJson(`pyq/${rawClean}.json`);
    if (pre && (pre.title || pre.content || (Array.isArray(pre.questions) && pre.questions.length > 0))) {
      return pre;
    }
  }

  const reassembleChunksIfNeeded = async (targetDoc) => {
    if (!targetDoc) return targetDoc;
    if (targetDoc.isChunked && targetDoc.chunkCount >= 1) {
      const parentSafeId = cleanJobId(targetDoc.slug || targetDoc.id || '').replace(/^pyq_/, '');
      const chunkPromises = [];
      for (let i = 0; i < targetDoc.chunkCount; i++) {
        chunkPromises.push(fetchFirestoreJobById(`pyq_${parentSafeId}_c${i}`, 'jobs'));
      }
      try {
        const chunkResults = await Promise.all(chunkPromises);
        let assembled = [];
        chunkResults.forEach(c => {
          if (c && Array.isArray(c.questions)) {
            assembled = assembled.concat(c.questions);
          }
        });
        if (assembled.length > 0) {
          targetDoc.questions = assembled;
        }
      } catch (err) {
        console.warn('Error fetching PYQ chunks:', err);
      }
    }
    return targetDoc;
  };

  // 1. Try single document fetch pyq_${rawClean} from permitted jobs collection
  try {
    let doc = await fetchFirestoreJobById(`pyq_${rawClean}`, 'jobs');
    if (doc) {
      doc = await reassembleChunksIfNeeded(doc);
      if (doc.title || doc.content || (doc.questions && doc.questions.length > 0)) {
        return doc;
      }
    }
  } catch (_) {}

  // 2. Direct lookup from settings_pyq / initial
  try {
    const all = await fetchPyqOnce();
    const found = all.find(item => item.id === rawClean || item.slug === rawClean || cleanJobId(item.title) === rawClean);
    if (found) {
      if (!found.questions || found.questions.length <= 3 || found.isChunked || !found.content) {
        try {
          const targetParent = cleanJobId(found.slug || found.id || rawClean).replace(/^pyq_/, '');
          let fullDoc = await fetchFirestoreJobById(`pyq_${targetParent}`, 'jobs');
          if (fullDoc) {
            fullDoc = await reassembleChunksIfNeeded(fullDoc);
            return { ...found, ...fullDoc };
          }
        } catch (_) {}
      }
      return found;
    }
  } catch (_) {}

  return null;
}

// ─── Test Series & Mock Tests Service ────────────────────────
let testSeriesCache = { data: null, timestamp: 0 };
let examFiltersCache = { data: null, timestamp: 0 };
let examCategoriesCache = { data: null, timestamp: 0 };

export async function publishTestSeriesToFirestore(testSeriesPost) {
  const rawId = testSeriesPost.id || testSeriesPost.slug || testSeriesPost.title || '';
  const safeId = cleanJobId(rawId);
  if (!safeId) {
    return { success: false, error: new Error('Test series title or slug must contain valid text.') };
  }

  const nowIso = new Date().toISOString();
  const rawQuestions = Array.isArray(testSeriesPost.questions) ? testSeriesPost.questions : [];

  const safeDoc = {
    ...testSeriesPost,
    id: safeId,
    slug: safeId,
    isTestSeries: true,
    updatedAt: nowIso,
    status: testSeriesPost.status || 'Published'
  };

  // 1. Never store massive stringified JSON in 'content' to avoid Firestore property size limits
  if (rawQuestions.length > 0) {
    safeDoc.content = '';
  } else if (typeof safeDoc.content === 'string' && safeDoc.content.length > 400000) {
    safeDoc.content = safeDoc.content.slice(0, 400000);
  }

  try {
    const db = await getClientDb();
    if (!db) throw new Error('Firestore is only available in browser');
    const { doc, setDoc, getDoc, deleteDoc } = await import('firebase/firestore');

    // 2. Determine chunking for questions to guarantee each Firestore doc stays well below 1 MiB limit
    const questionsJson = JSON.stringify(rawQuestions);
    const needsChunking = questionsJson.length > 400000;

    let chunkCount = 1;
    if (needsChunking) {
      const chunks = [];
      let cur = [];
      let curBytes = 0;
      const MAX_CHUNK_BYTES = 300000; // 300 KB safe ceiling per document

      for (const q of rawQuestions) {
        const qBytes = JSON.stringify(q).length;
        if (cur.length > 0 && curBytes + qBytes > MAX_CHUNK_BYTES) {
          chunks.push(cur);
          cur = [q];
          curBytes = qBytes;
        } else {
          cur.push(q);
          curBytes += qBytes;
        }
      }
      if (cur.length > 0) chunks.push(cur);

      chunkCount = chunks.length;
      safeDoc.isChunked = true;
      safeDoc.chunkCount = chunkCount;
      // Main doc stores preview only so main doc is lightweight (< 50KB)
      safeDoc.questions = rawQuestions.slice(0, 3);

      // Save each chunk document in permitted 'jobs' collection
      for (let i = 0; i < chunkCount; i++) {
        const chunkRef = doc(db, 'jobs', `ts_${safeId}_c${i}`);
        await setDoc(chunkRef, sanitizeFirestoreData({
          id: `ts_${safeId}_c${i}`,
          parentId: safeId,
          chunkIndex: i,
          questions: chunks[i],
          isChunk: true,
          updatedAt: nowIso
        }), { merge: true });
      }
    } else {
      safeDoc.isChunked = false;
      safeDoc.chunkCount = 1;
      safeDoc.questions = rawQuestions;
    }

    // 3. Save main test series doc in permitted 'jobs' collection as ts_${safeId}
    const tsRef = doc(db, 'jobs', `ts_${safeId}`);
    const sanitizedDoc = sanitizeFirestoreData(safeDoc);
    await setDoc(tsRef, sanitizedDoc, { merge: true });

    // 4. Atomically update master settings_testSeries array doc (strip heavy content & questions)
    const summaryItem = { ...sanitizedDoc };
    delete summaryItem.content;
    if (JSON.stringify(rawQuestions).length > 50000) {
      delete summaryItem.questions;
    }
    if (!summaryItem.totalQuestions && rawQuestions.length > 0) {
      summaryItem.totalQuestions = rawQuestions.length;
    }
    await upsertIntoSettingsListDoc(db, 'settings_testSeries', summaryItem, safeId, 'ts_');

    clearDocMemCache('ts_', [safeId]);
    testSeriesCache.data = null;
    testSeriesCache.timestamp = 0;
    clearLiveJobsBrowserCache();
    return { success: true, cleanId: safeId };
  } catch (error) {
    console.error('Error publishing Test Series:', error);
    return { success: false, error };
  }
}

export async function deleteTestSeriesFromFirestore(id, itemMeta = null) {
  return deletePrefixedPostFromFirestore({
    prefix: 'ts_',
    flagField: 'isTestSeries',
    listDocId: 'settings_testSeries',
    cacheRef: testSeriesCache,
    id,
    itemMeta
  });
}

export function subscribeToTestSeries(onUpdate, onError) {
  if (typeof window === 'undefined') return () => {};
  let unsubscribe = null;
  let active = true;

  getClientDb().then(async (db) => {
    if (!db || !active) return;
    try {
      const { doc, onSnapshot } = await import('firebase/firestore');
      const listRef = doc(db, 'jobs', 'settings_testSeries');
      unsubscribe = onSnapshot(listRef, (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data();
          if (Array.isArray(data.items)) {
            onUpdate(data.items);
          }
        }
      }, (err) => {
        console.warn('Test Series subscription error (fallback to local):', err);
        if (onError) onError(err);
      });
    } catch (e) {
      console.warn('Could not subscribe to Test Series:', e);
      if (onError) onError(e);
    }
  });

  return () => {
    active = false;
    if (typeof unsubscribe === 'function') unsubscribe();
  };
}

export async function fetchTestSeriesOnce(forceFresh = false) {
  if (!forceFresh && isBuildPhase()) {
    const pre = await loadPrecomputedJson('test-series/index.json');
    if (Array.isArray(pre) && pre.length > 0) {
      return pre.map(stripHeavyListItemFields);
    }
  }
  const now = Date.now();
  if (!forceFresh && testSeriesCache.data && now - testSeriesCache.timestamp < 300000) {
    return testSeriesCache.data;
  }
  if (now < memoryCache.quotaExceededUntil && testSeriesCache.data) {
    return testSeriesCache.data;
  }

  const runFetch = async () => {
    try {
      if (!forceFresh) {
        const edgeHit = await readEdgeCacheJson('test_series_v2');
        if (edgeHit && Array.isArray(edgeHit.items)) {
          const slim = edgeHit.items.map(stripHeavyListItemFields);
          testSeriesCache = { data: slim, timestamp: Date.now() };
          return slim;
        }
      }

      const res = await fetch(
        `https://firestore.googleapis.com/v1/projects/careerdiary-f2e0a/databases/(default)/documents/jobs/settings_testSeries`,
        forceFresh ? { cache: 'no-store' } : { cf: { cacheTtl: 300, cacheEverything: true } }
      );

      if (res.status === 429 || res.status === 403) {
        memoryCache.quotaExceededUntil = Date.now() + (5 * 60 * 1000);
        if (testSeriesCache.data) return testSeriesCache.data;
      } else if (res.ok) {
        const data = await res.json();
        const parsed = parseFirestoreDoc(data);
        if (Array.isArray(parsed?.items) && parsed.items.length > 0) {
          const { initialTestSeries } = await import('./data/initialTestSeries.js');
          const merged = parsed.items.map(stripHeavyListItemFields);
          const seen = new Set(merged.map(p => p.id || p.slug));
          (initialTestSeries || []).forEach(p => {
            const key = p.id || p.slug;
            if (!seen.has(key)) merged.push(stripHeavyListItemFields(p));
          });
          testSeriesCache = { data: merged, timestamp: Date.now() };
          await writeEdgeCacheJson('test_series_v2', { items: merged }, 300);
          return merged;
        }
      }
    } catch (e) {
      console.warn('Could not fetch settings_testSeries REST:', e);
    }

    if (testSeriesCache.data) return testSeriesCache.data;
    const { initialTestSeries } = await import('./data/initialTestSeries.js');
    return (initialTestSeries || []).map(stripHeavyListItemFields);
  };

  if (forceFresh) return runFetch();
  return withInFlightDedup('test_series_v2', runFetch);
}

export async function fetchTestSeriesBySlug(slug) {
  if (!slug) return null;
  const rawClean = cleanJobId(slug).replace(/^ts_/, '');

  if (isBuildPhase()) {
    const pre = await loadPrecomputedJson(`test-series/${rawClean}.json`);
    if (pre && (pre.title || pre.content || (Array.isArray(pre.questions) && pre.questions.length > 0))) {
      return pre;
    }
  }

  // Helper to reassemble chunks if doc was split
  const reassembleChunksIfNeeded = async (targetDoc) => {
    if (!targetDoc) return targetDoc;
    if (targetDoc.isChunked && targetDoc.chunkCount > 1) {
      const parentSafeId = cleanJobId(targetDoc.slug || targetDoc.id || '').replace(/^ts_/, '');
      const chunkPromises = [];
      for (let i = 0; i < targetDoc.chunkCount; i++) {
        chunkPromises.push(fetchFirestoreJobById(`ts_${parentSafeId}_c${i}`, 'jobs'));
      }
      try {
        const chunkResults = await Promise.all(chunkPromises);
        let assembled = [];
        chunkResults.forEach(c => {
          if (c && Array.isArray(c.questions)) {
            assembled = assembled.concat(c.questions);
          }
        });
        if (assembled.length > 0) {
          targetDoc.questions = assembled;
        }
      } catch (err) {
        console.warn('Error fetching test series chunks:', err);
      }
    }
    return targetDoc;
  };

  // 1. Try single document fetch ts_${rawClean} from permitted jobs collection
  try {
    let doc = await fetchFirestoreJobById(`ts_${rawClean}`, 'jobs');
    if (doc) {
      doc = await reassembleChunksIfNeeded(doc);
      if (doc.title || doc.content || (doc.questions && doc.questions.length > 0)) {
        return doc;
      }
    }
  } catch (_) {}

  // 2. Direct lookup from settings_testSeries / initial
  try {
    const all = await fetchTestSeriesOnce();
    const found = all.find(item => {
      const iId = cleanJobId(item.id || '').replace(/^ts_/, '');
      const iSlug = cleanJobId(item.slug || '').replace(/^ts_/, '');
      const iSet = cleanJobId(item.setSlug || item.set || '');
      return iId === rawClean || iSlug === rawClean || iSet === rawClean || cleanJobId(item.title || '') === rawClean || (item.urlPath && item.urlPath.endsWith('/' + rawClean));
    });
    if (found) {
      // If found in summary list but questions are empty or chunked, fetch full ts_${rawClean}
      if (!found.questions || found.questions.length <= 3 || found.isChunked) {
        try {
          const targetParent = cleanJobId(found.slug || found.id || rawClean).replace(/^ts_/, '');
          let fullDoc = await fetchFirestoreJobById(`ts_${targetParent}`, 'jobs');
          if (fullDoc) {
            fullDoc = await reassembleChunksIfNeeded(fullDoc);
            return { ...found, ...fullDoc };
          }
        } catch (_) {}
      }
      return found;
    }
  } catch (_) {}

  // 3. Fallback to initialTestSeries / static sets if Firestore is rate-limited (429)
  try {
    const { initialTestSeries } = await import('./data/initialTestSeries.js');
    const staticMatch = (initialTestSeries || []).find(item => {
      const iId = cleanJobId(item.id || '').replace(/^ts_/, '');
      const iSlug = cleanJobId(item.slug || '').replace(/^ts_/, '');
      const iSet = cleanJobId(item.setSlug || item.set || '');
      const iExam = cleanJobId(item.examSlug || item.exam || '');
      return (
        iId === rawClean ||
        iSlug === rawClean ||
        iSet === rawClean ||
        iExam === rawClean ||
        cleanJobId(item.title || '') === rawClean ||
        (item.urlPath && item.urlPath.endsWith('/' + rawClean)) ||
        (rawClean.includes('293') && (iId.includes('293') || iSlug.includes('293')))
      );
    });
    if (staticMatch && Array.isArray(staticMatch.questions) && staticMatch.questions.length > 0) {
      return staticMatch;
    }
  } catch (_) {}

  return null;
}

export async function fetchExamFiltersOnce(forceFresh = false) {
  const { DEFAULT_EXAM_FILTERS, parseExamFilterList } = await import('./utils/examFilters');
  const now = Date.now();
  if (!forceFresh && examFiltersCache.data && now - examFiltersCache.timestamp < 300000) {
    return examFiltersCache.data;
  }
  if (now < memoryCache.quotaExceededUntil && examFiltersCache.data) {
    return examFiltersCache.data;
  }

  const runFetch = async () => {
    try {
      if (!forceFresh) {
        const edgeHit = await readEdgeCacheJson('exam_filters_v1');
        const edgeItems = parseExamFilterList(edgeHit?.items);
        if (edgeItems.length > 0) {
          examFiltersCache = { data: edgeItems, timestamp: Date.now() };
          return edgeItems;
        }
      }

      const res = await fetch(
        `https://firestore.googleapis.com/v1/projects/careerdiary-f2e0a/databases/(default)/documents/jobs/settings_examFilters`,
        forceFresh ? { cache: 'no-store' } : { cf: { cacheTtl: 300, cacheEverything: true } }
      );

      if (res.status === 429 || res.status === 403) {
        memoryCache.quotaExceededUntil = Date.now() + (5 * 60 * 1000);
        if (examFiltersCache.data) return examFiltersCache.data;
      } else if (res.ok) {
        const data = await res.json();
        const parsed = parseFirestoreDoc(data);
        const items = parseExamFilterList(parsed?.items);
        if (items.length > 0) {
          examFiltersCache = { data: items, timestamp: Date.now() };
          await writeEdgeCacheJson('exam_filters_v1', { items }, 300);
          return items;
        }
      }
    } catch (e) {
      console.warn('Could not fetch settings_examFilters REST:', e);
    }

    return examFiltersCache.data || [...DEFAULT_EXAM_FILTERS];
  };

  if (forceFresh) return runFetch();
  return withInFlightDedup('exam_filters_v1', runFetch);
}

export async function saveExamFiltersToFirestore(items) {
  const { parseExamFilterList, saveCachedExamFilters } = await import('./utils/examFilters');
  const cleanItems = parseExamFilterList(items);
  if (cleanItems.length === 0) {
    return { success: false, error: new Error('At least one exam filter is required.') };
  }

  const nowIso = new Date().toISOString();
  try {
    const db = await getClientDb();
    if (!db) throw new Error('Firestore is only available in browser');
    const { doc, setDoc } = await import('firebase/firestore');

    const ref = doc(db, 'jobs', 'settings_examFilters');
    await setDoc(ref, sanitizeFirestoreData({
      id: 'settings_examFilters',
      items: cleanItems,
      updatedAt: nowIso,
      isSystemDoc: true
    }), { merge: false });

    examFiltersCache = { data: cleanItems, timestamp: Date.now() };
    saveCachedExamFilters(cleanItems);
    await writeEdgeCacheJson('exam_filters_v1', { items: cleanItems }, 300);
    return { success: true, items: cleanItems };
  } catch (error) {
    console.error('Error saving exam filters:', error);
    return { success: false, error };
  }
}

export function subscribeToExamFilters(onUpdate, onError) {
  if (typeof window === 'undefined') return () => {};
  let unsubscribe = null;
  let active = true;

  getClientDb().then(async (db) => {
    if (!db || !active) return;
    try {
      const { doc, onSnapshot } = await import('firebase/firestore');
      const { parseExamFilterList } = await import('./utils/examFilters');
      const ref = doc(db, 'jobs', 'settings_examFilters');
      unsubscribe = onSnapshot(ref, (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data();
          const items = parseExamFilterList(data?.items);
          if (items.length > 0) {
            examFiltersCache = { data: items, timestamp: Date.now() };
            onUpdate(items);
          }
        }
      }, (err) => {
        console.warn('Exam filters subscription error:', err);
        if (onError) onError(err);
      });
    } catch (e) {
      console.warn('Could not subscribe to exam filters:', e);
      if (onError) onError(e);
    }
  });

  return () => {
    active = false;
    if (typeof unsubscribe === 'function') unsubscribe();
  };
}

function normalizeCustomCategories(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const entry of raw) {
    const label = String(entry ?? '').trim().replace(/\s+/g, ' ');
    if (!label || label === '__ADD_CUSTOM__') continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(label);
  }
  return out;
}

export async function fetchExamCategoriesOnce(forceFresh = false) {
  const now = Date.now();
  if (!forceFresh && Array.isArray(examCategoriesCache.data) && now - examCategoriesCache.timestamp < 300000) {
    return examCategoriesCache.data;
  }
  if (now < memoryCache.quotaExceededUntil && Array.isArray(examCategoriesCache.data)) {
    return examCategoriesCache.data;
  }

  const runFetch = async () => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);
      const res = await fetch(
        `https://firestore.googleapis.com/v1/projects/careerdiary-f2e0a/databases/(default)/documents/jobs/settings_examCategories`,
        {
          ...(forceFresh ? { cache: 'no-store' } : { cf: { cacheTtl: 300, cacheEverything: true } }),
          signal: controller.signal
        }
      );
      clearTimeout(timeoutId);

      if (res.status === 429 || res.status === 403) {
        memoryCache.quotaExceededUntil = Date.now() + (5 * 60 * 1000);
        if (Array.isArray(examCategoriesCache.data)) return examCategoriesCache.data;
      } else if (res.ok) {
        const data = await res.json();
        const parsed = parseFirestoreDoc(data);
        const items = normalizeCustomCategories(parsed?.items);
        examCategoriesCache = { data: items, timestamp: Date.now() };
        return items;
      } else if (res.status === 404) {
        examCategoriesCache = { data: [], timestamp: Date.now() };
        return [];
      }
    } catch (e) {
      console.warn('Could not fetch settings_examCategories REST:', e);
    }
    return Array.isArray(examCategoriesCache.data) ? examCategoriesCache.data : [];
  };

  if (forceFresh) return runFetch();
  return withInFlightDedup('exam_categories_v1', runFetch);
}

export async function saveExamCategoriesToFirestore(items) {
  const cleanItems = normalizeCustomCategories(items);
  const nowIso = new Date().toISOString();
  try {
    const db = await getClientDb();
    if (!db) throw new Error('Firestore is only available in browser');
    const { doc, setDoc } = await import('firebase/firestore');

    const ref = doc(db, 'jobs', 'settings_examCategories');
    await withFirestoreRetry(() => setDoc(ref, sanitizeFirestoreData({
      id: 'settings_examCategories',
      items: cleanItems,
      updatedAt: nowIso,
      isSystemDoc: true
    }), { merge: false }), 2, 600);

    examCategoriesCache = { data: cleanItems, timestamp: Date.now() };
    return { success: true, items: cleanItems };
  } catch (error) {
    console.error('Error saving exam categories:', error);
    return { success: false, error };
  }
}

export function subscribeToExamCategories(onUpdate, onError) {
  if (typeof window === 'undefined') return () => {};
  let unsubscribe = null;
  let active = true;

  getClientDb().then(async (db) => {
    if (!db || !active) return;
    try {
      const { doc, onSnapshot } = await import('firebase/firestore');
      const ref = doc(db, 'jobs', 'settings_examCategories');
      unsubscribe = onSnapshot(ref, (snapshot) => {
        if (snapshot.exists()) {
          const items = normalizeCustomCategories(snapshot.data()?.items);
          examCategoriesCache = { data: items, timestamp: Date.now() };
          onUpdate(items);
        }
      }, (err) => {
        console.warn('Exam categories subscription error:', err);
        if (onError) onError(err);
      });
    } catch (e) {
      console.warn('Could not subscribe to exam categories:', e);
      if (onError) onError(e);
    }
  });

  return () => {
    active = false;
    if (typeof unsubscribe === 'function') unsubscribe();
  };
}






