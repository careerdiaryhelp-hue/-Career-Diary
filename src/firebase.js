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

function addPendingSave(job) {
  try {
    const pending = getPendingSaves().filter(j => j.id !== job.id);
    pending.push(job);
    localStorage.setItem(PENDING_SAVES_KEY, JSON.stringify(pending));
  } catch (_) {}
}

function removePendingSave(jobId) {
  try {
    const pending = getPendingSaves().filter(j => j.id !== jobId && cleanJobId(j.id) !== jobId);
    localStorage.setItem(PENDING_SAVES_KEY, JSON.stringify(pending));
  } catch (_) {}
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
  } catch (_) {}
  try {
    sessionStorage.removeItem('careerdiary_live_jobs');
    sessionStorage.removeItem('careerdiary_top_forms');
    sessionStorage.removeItem('careerdiary_featured_cards');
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

// Delete a job from Firestore (client-side only)
export async function deleteJobFromFirestore(jobId) {
  try {
    const safeId = cleanJobId(jobId);
    if (!safeId) return { success: false, error: 'Invalid Job ID' };
    const db = await getClientDb();
    if (!db) throw new Error('Firestore is only available in browser');
    const { doc, deleteDoc } = await import('firebase/firestore');
    const jobRef = doc(db, 'jobs', safeId);
    await deleteDoc(jobRef);
    memoryCache.data = null;
    memoryCache.timestamp = 0;
    topFormsCache = { data: [], timestamp: 0 };
    DOC_MEM_CACHE.delete(`jobs/${safeId}`);
    clearLiveJobsBrowserCache();
    return { success: true };
  } catch (error) {
    console.error('Error deleting job from Firestore:', error);
    return { success: false, error };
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
const MASK_QUERY = FIRESTORE_LIST_FIELDS.map(f => `mask.fieldPaths=${encodeURIComponent(f)}`).join('&');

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

// Fetch all jobs once (fast REST fetch with 2-minute memory cache, quota backoff, and concurrency lock)
export async function fetchFirestoreJobsOnce(forceFresh = false) {
  const now = Date.now();
  if (now < memoryCache.quotaExceededUntil) {
    return memoryCache.data || [];
  }
  // 2-minute in-memory cache matches CDN cacheTtl while protecting Firestore free tier
  if (!forceFresh && memoryCache.data && (now - memoryCache.timestamp < 120000)) {
    return memoryCache.data;
  }
  if (!forceFresh && pendingFetch) {
    return pendingFetch;
  }

  pendingFetch = (async () => {
    try {
      const selectFields = { fields: FIRESTORE_LIST_FIELDS.map(f => ({ fieldPath: f })) };

      // Run recent jobs query (limit 200 so ts_*/ca_* chunks do not crowd out real jobs)
      // plus dedicated featured jobs query (ensures all featured posts always stay synced).
      const recentQuery = {
        from: [{ collectionId: 'jobs' }],
        orderBy: [{ field: { fieldPath: 'updatedAt' }, direction: 'DESCENDING' }],
        limit: 200,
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
      };
      return parsed;
    } catch (e) {
      const isRateLimit = String(e.message || '').includes('429') || String(e.message || '').includes('Too Many');
      if (isRateLimit) {
        memoryCache.quotaExceededUntil = Date.now() + (60 * 60 * 1000);
      }
      if (memoryCache.data) return memoryCache.data;
      return [];
    } finally {
      pendingFetch = null;
    }
  })();

  return pendingFetch;
}

const DOC_MEM_CACHE = new Map();

// Fetch a single document by ID from Firestore (includes full HTML content, ~30KB)
export function isFirestoreQuotaExceeded() {
  return Date.now() < memoryCache.quotaExceededUntil;
}

// Caches both hits (10m) and misses (negative caching 10m) to eliminate repetitive 404 queries
export async function fetchFirestoreJobById(docId, collection = 'jobs') {
  if (!docId) return null;
  const clean = cleanJobId(docId);
  const cacheKey = `${collection}/${clean}`;
  const now = Date.now();
  const cached = DOC_MEM_CACHE.get(cacheKey);
  if (now < memoryCache.quotaExceededUntil) {
    if (cached?.data) return cached.data;
    if (typeof window !== 'undefined' && db) {
      try {
        const snap = await getDoc(doc(db, collection, clean));
        if (snap.exists()) {
          const sdkData = snap.data();
          DOC_MEM_CACHE.set(cacheKey, { time: now, data: sdkData });
          return sdkData;
        }
      } catch (_) {}
    }
    return null;
  }
  if (cached && (now - cached.time < 1800000)) {
    return cached.data;
  }
  try {
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/careerdiary-f2e0a/databases/(default)/documents/${collection}/${clean}?key=${firebaseConfig.apiKey}`,
      { 
        cf: { cacheTtl: 3600, cacheEverything: true }
      }
    );
    if (res.status === 429 || res.status === 403) {
      memoryCache.quotaExceededUntil = Date.now() + (5 * 60 * 1000);
      if (cached?.data) return cached.data;
      if (typeof window !== 'undefined' && db) {
        try {
          const snap = await getDoc(doc(db, collection, clean));
          if (snap.exists()) {
            const sdkData = snap.data();
            DOC_MEM_CACHE.set(cacheKey, { time: now, data: sdkData });
            return sdkData;
          }
        } catch (_) {}
      }
      return null;
    }
    if (!res.ok) {
      if (cached?.data) return cached.data;
      // Cache negative lookup for 10 minutes so non-existent URLs don't burn Firestore quota
      DOC_MEM_CACHE.set(cacheKey, { time: now, data: null });
      return null;
    }
    const data = await res.json();
    const parsed = parseFirestoreDoc(data);
    DOC_MEM_CACHE.set(cacheKey, { time: now, data: parsed });
    return parsed;
  } catch (e) {
    if (cached?.data) return cached.data;
    DOC_MEM_CACHE.set(cacheKey, { time: now, data: null });
    return null;
  }
}

// Fetch Breaking News array from Firestore REST (server-side support with 120s memory cache)
export async function fetchBreakingNewsServer() {
  const now = Date.now();
  if (breakingNewsCache.data.length > 0 && (now - breakingNewsCache.timestamp < 120000)) {
    return breakingNewsCache.data;
  }
  if (now < memoryCache.quotaExceededUntil) {
    return breakingNewsCache.data;
  }
  try {
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/careerdiary-f2e0a/databases/(default)/documents/jobs/settings_breakingNews`,
      { 
        cf: { cacheTtl: 120, cacheEverything: true }
      }
    );
    if (res.status === 429) {
      memoryCache.quotaExceededUntil = Date.now() + (60 * 60 * 1000);
      return breakingNewsCache.data;
    }
    if (res.ok) {
      const data = await res.json();
      const doc = parseFirestoreDoc(data);
      if (Array.isArray(doc.items) && doc.items.length > 0) {
        breakingNewsCache = { data: doc.items, timestamp: now };
        return doc.items;
      }
    }
  } catch (e) {}

  return breakingNewsCache.data;
}

// Fetch Featured Top Cards 8-slot configuration from Firestore REST (1 read, 30s cache)
export async function fetchFeaturedCardsServer(forceFresh = false) {
  const now = Date.now();
  if (!forceFresh && featuredCardsCache.hasLoaded && (now - featuredCardsCache.timestamp < 30000)) {
    return featuredCardsCache.data;
  }
  if (now < memoryCache.quotaExceededUntil) {
    return featuredCardsCache.data;
  }
  try {
    const fetchOpts = forceFresh
      ? { cache: 'no-store' }
      : { cf: { cacheTtl: 30, cacheEverything: true } };
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/careerdiary-f2e0a/databases/(default)/documents/jobs/settings_featuredCards`,
      fetchOpts
    );
    if (res.status === 429) {
      memoryCache.quotaExceededUntil = Date.now() + (60 * 60 * 1000);
      return featuredCardsCache.data;
    }
    if (res.status === 404) {
      featuredCardsCache = { data: null, timestamp: now, hasLoaded: true };
      return null;
    }
    if (res.ok) {
      const data = await res.json();
      const doc = parseFirestoreDoc(data);
      const slots = Array.isArray(doc.slots) && doc.slots.length > 0 ? doc.slots : null;
      featuredCardsCache = { data: slots, timestamp: now, hasLoaded: true };
      return slots;
    }
  } catch (e) {}

  return featuredCardsCache.data;
}

// Fetch jobs marked with isTopForm: true directly from Firestore REST (with 2-minute memory cache)
export async function fetchTopOnlineFormsServer() {
  const now = Date.now();
  if (topFormsCache.data.length > 0 && (now - topFormsCache.timestamp < 120000)) {
    return topFormsCache.data;
  }
  if (now < memoryCache.quotaExceededUntil) {
    return topFormsCache.data;
  }
  try {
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
      cf: { cacheTtl: 120, cacheEverything: true }
    });
    clearTimeout(timeoutId);
    if (res.status === 429) {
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
      topFormsCache = { data: parsed, timestamp: now };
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

    // 2. Update master settings_currentAffairs list doc (strip heavy content & questions to avoid 1MB limit)
    const listRef = doc(db, 'jobs', 'settings_currentAffairs');
    let existingItems = [];
    try {
      const snap = await getDoc(listRef);
      if (snap.exists()) {
        const d = snap.data();
        if (Array.isArray(d.items)) existingItems = d.items;
      }
    } catch (_) {}

    const summaryItem = { ...sanitizedDoc };
    delete summaryItem.content;
    delete summaryItem.questions;
    if (!summaryItem.totalQuestions && rawQuestions.length > 0) {
      summaryItem.totalQuestions = rawQuestions.length;
    }

    const updatedItems = [
      summaryItem,
      ...existingItems.filter(p => (p.id || p.slug) !== safeId)
    ];

    await setDoc(listRef, sanitizeFirestoreData({
      id: 'settings_currentAffairs',
      items: updatedItems,
      updatedAt: nowIso,
      isSystemDoc: true
    }), { merge: true });

    clearDocMemCache('ca_', [safeId]);
    caCache.data = null;
    caCache.timestamp = 0;
    return { success: true, cleanId: safeId };
  } catch (error) {
    console.error('Error publishing Current Affairs:', error);
    return { success: false, error };
  }
}

export async function deleteCurrentAffairsFromFirestore(id, itemMeta = null) {
  const rawId = String(id || itemMeta?.id || itemMeta?.slug || '').trim();
  const safeId = cleanJobId(rawId);
  if (!safeId && !rawId) return { success: false, error: new Error('Invalid ID') };
  try {
    const db = await getClientDb();
    if (!db) throw new Error('Firestore is only available in browser');
    const { doc, deleteDoc, getDoc, setDoc } = await import('firebase/firestore');

    const candidateKeys = new Set();
    [rawId, safeId, itemMeta?.id, itemMeta?.slug].forEach(val => {
      if (val) {
        candidateKeys.add(String(val).trim().toLowerCase());
        const cleaned = cleanJobId(val);
        if (cleaned) candidateKeys.add(cleaned.toLowerCase());
      }
    });

    // 1. Delete individual ca_${id} docs & potential chunks
    for (const cand of candidateKeys) {
      if (!cand) continue;
      const docKey = cand.startsWith('ca_') ? cand : `ca_${cand}`;
      try {
        await deleteDoc(doc(db, 'jobs', docKey));
      } catch (_) {}

      for (let i = 0; i < 30; i++) {
        try {
          await deleteDoc(doc(db, 'jobs', `${docKey}_c${i}`));
        } catch (_) {}
      }
    }

    // 2. Update settings_currentAffairs list
    const listRef = doc(db, 'jobs', 'settings_currentAffairs');
    try {
      const snap = await getDoc(listRef);
      if (snap.exists()) {
        const d = snap.data();
        if (Array.isArray(d.items)) {
          const filtered = d.items.filter(p => {
            const pId = String(p.id || '').trim().toLowerCase();
            const pSlug = String(p.slug || '').trim().toLowerCase();
            const pTitle = String(p.title || '').trim().toLowerCase();
            const pSafeId = cleanJobId(pId);
            const pSafeSlug = cleanJobId(pSlug);

            for (const cand of candidateKeys) {
              if (
                cand === pId ||
                cand === pSlug ||
                cand === pSafeId ||
                cand === pSafeSlug ||
                (itemMeta?.title && pTitle === String(itemMeta.title).trim().toLowerCase())
              ) {
                return false;
              }
            }
            return true;
          });

          await setDoc(listRef, sanitizeFirestoreData({
            id: 'settings_currentAffairs',
            items: filtered,
            updatedAt: new Date().toISOString(),
            isSystemDoc: true
          }), { merge: true });
        }
      }
    } catch (_) {}

    clearDocMemCache('ca_', Array.from(candidateKeys));
    caCache.data = null;
    caCache.timestamp = 0;
    return { success: true };
  } catch (error) {
    console.error('Error deleting Current Affairs:', error);
    return { success: false, error };
  }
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

export async function fetchCurrentAffairsOnce() {
  const now = Date.now();
  if (caCache.data && now - caCache.timestamp < 1800000) {
    return caCache.data;
  }
  if (now < memoryCache.quotaExceededUntil && caCache.data) {
    return caCache.data;
  }

  const { initialCurrentAffairs } = await import('./data/initialCurrentAffairs.js');

  try {
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/careerdiary-f2e0a/databases/(default)/documents/jobs/settings_currentAffairs`,
      {
        cf: { cacheTtl: 3600, cacheEverything: true }
      }
    );

    if (res.status === 429 || res.status === 403) {
      memoryCache.quotaExceededUntil = Date.now() + (5 * 60 * 1000);
      if (caCache.data) return caCache.data;
    } else if (res.ok) {
      const data = await res.json();
      const parsed = parseFirestoreDoc(data);
      if (Array.isArray(parsed?.items) && parsed.items.length > 0) {
        const merged = [...parsed.items];
        const seen = new Set(parsed.items.map(p => p.id || p.slug));
        (initialCurrentAffairs || []).forEach(p => {
          const key = p.id || p.slug;
          if (!seen.has(key)) merged.push(p);
        });
        caCache = { data: merged, timestamp: now };
        return merged;
      }
    }
  } catch (e) {
    console.warn('Could not fetch settings_currentAffairs REST:', e);
  }

  return caCache.data || initialCurrentAffairs || [];
}

export async function fetchCurrentAffairsBySlug(slug) {
  if (!slug) return null;
  const rawClean = cleanJobId(slug).replace(/^ca_/, '');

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

    // 2. Update master settings_pyq array doc (strip heavy content & questions to prevent 1MB limit)
    const listRef = doc(db, 'jobs', 'settings_pyq');
    let existingItems = [];
    try {
      const snap = await getDoc(listRef);
      if (snap.exists()) {
        const d = snap.data();
        if (Array.isArray(d.items)) existingItems = d.items;
      }
    } catch (_) {}

    const summaryItem = { ...sanitizedDoc };
    delete summaryItem.content;
    delete summaryItem.questions;
    if (!summaryItem.totalQuestions && rawQuestions.length > 0) {
      summaryItem.totalQuestions = rawQuestions.length;
    }

    const updatedItems = [
      summaryItem,
      ...existingItems.filter(p => (p.id || p.slug) !== safeId)
    ];

    await setDoc(listRef, sanitizeFirestoreData({
      id: 'settings_pyq',
      items: updatedItems,
      updatedAt: nowIso,
      isSystemDoc: true
    }), { merge: true });

    clearDocMemCache('pyq_', [safeId]);
    pyqCache.data = null;
    pyqCache.timestamp = 0;
    return { success: true, cleanId: safeId };
  } catch (error) {
    console.error('Error publishing PYQ post:', error);
    return { success: false, error };
  }
}

export async function deletePyqFromFirestore(id, itemMeta = null) {
  const rawId = String(id || itemMeta?.id || itemMeta?.slug || '').trim();
  const safeId = cleanJobId(rawId);
  if (!safeId && !rawId) return { success: false, error: new Error('Invalid ID') };
  try {
    const db = await getClientDb();
    if (!db) throw new Error('Firestore is only available in browser');
    const { doc, deleteDoc, getDoc, setDoc } = await import('firebase/firestore');

    const candidateKeys = new Set();
    [rawId, safeId, itemMeta?.id, itemMeta?.slug].forEach(val => {
      if (val) {
        candidateKeys.add(String(val).trim().toLowerCase());
        const cleaned = cleanJobId(val);
        if (cleaned) candidateKeys.add(cleaned.toLowerCase());
      }
    });

    // 1. Delete individual pyq_${id} docs & potential chunks
    for (const cand of candidateKeys) {
      if (!cand) continue;
      const docKey = cand.startsWith('pyq_') ? cand : `pyq_${cand}`;
      try {
        await deleteDoc(doc(db, 'jobs', docKey));
      } catch (_) {}

      for (let i = 0; i < 30; i++) {
        try {
          await deleteDoc(doc(db, 'jobs', `${docKey}_c${i}`));
        } catch (_) {}
      }
    }

    // 2. Update settings_pyq list
    const listRef = doc(db, 'jobs', 'settings_pyq');
    try {
      const snap = await getDoc(listRef);
      if (snap.exists()) {
        const d = snap.data();
        if (Array.isArray(d.items)) {
          const filtered = d.items.filter(p => {
            const pId = String(p.id || '').trim().toLowerCase();
            const pSlug = String(p.slug || '').trim().toLowerCase();
            const pTitle = String(p.title || '').trim().toLowerCase();
            const pSafeId = cleanJobId(pId);
            const pSafeSlug = cleanJobId(pSlug);

            for (const cand of candidateKeys) {
              if (
                cand === pId ||
                cand === pSlug ||
                cand === pSafeId ||
                cand === pSafeSlug ||
                (itemMeta?.title && pTitle === String(itemMeta.title).trim().toLowerCase())
              ) {
                return false;
              }
            }
            return true;
          });

          await setDoc(listRef, sanitizeFirestoreData({
            id: 'settings_pyq',
            items: filtered,
            updatedAt: new Date().toISOString(),
            isSystemDoc: true
          }), { merge: true });
        }
      }
    } catch (_) {}

    clearDocMemCache('pyq_', Array.from(candidateKeys));
    pyqCache.data = null;
    pyqCache.timestamp = 0;
    return { success: true };
  } catch (error) {
    console.error('Error deleting PYQ:', error);
    return { success: false, error };
  }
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

export async function fetchPyqOnce() {
  const now = Date.now();
  if (pyqCache.data && now - pyqCache.timestamp < 1800000) {
    return pyqCache.data;
  }
  if (now < memoryCache.quotaExceededUntil && pyqCache.data) {
    return pyqCache.data;
  }

  const { initialPyq } = await import('./data/initialPyq.js');

  try {
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/careerdiary-f2e0a/databases/(default)/documents/jobs/settings_pyq`,
      {
        cf: { cacheTtl: 3600, cacheEverything: true }
      }
    );

    if (res.status === 429 || res.status === 403) {
      memoryCache.quotaExceededUntil = Date.now() + (5 * 60 * 1000);
      if (pyqCache.data) return pyqCache.data;
    } else if (res.ok) {
      const data = await res.json();
      const parsed = parseFirestoreDoc(data);
      if (Array.isArray(parsed?.items) && parsed.items.length > 0) {
        const merged = [...parsed.items];
        const seen = new Set(parsed.items.map(p => p.id || p.slug));
        (initialPyq || []).forEach(p => {
          const key = p.id || p.slug;
          if (!seen.has(key)) merged.push(p);
        });
        pyqCache = { data: merged, timestamp: now };
        return merged;
      }
    }
  } catch (e) {
    console.warn('Could not fetch settings_pyq REST:', e);
  }

  return pyqCache.data || initialPyq || [];
}

export async function fetchPyqBySlug(slug) {
  if (!slug) return null;
  const rawClean = cleanJobId(slug).replace(/^pyq_/, '');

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

    // 4. Update master settings_testSeries array doc in 'jobs' collection
    // IMPORTANT: Strip heavy questions & content from master settings doc to prevent 1MB limit
    const listRef = doc(db, 'jobs', 'settings_testSeries');
    let existingItems = [];
    try {
      const snap = await getDoc(listRef);
      if (snap.exists()) {
        const d = snap.data();
        if (Array.isArray(d.items)) existingItems = d.items;
      }
    } catch (_) {}

    const summaryItem = { ...sanitizedDoc };
    delete summaryItem.content;
    // Only strip questions from master list if it is huge (> 300KB) to prevent 1MB limit; otherwise retain questions directly
    if (JSON.stringify(rawQuestions).length > 300000) {
      delete summaryItem.questions;
    }

    const updatedItems = [
      summaryItem,
      ...existingItems.filter(p => (p.id || p.slug) !== safeId)
    ];

    await setDoc(listRef, sanitizeFirestoreData({
      id: 'settings_testSeries',
      items: updatedItems,
      updatedAt: nowIso,
      isSystemDoc: true
    }), { merge: true });

    clearDocMemCache('ts_', [safeId]);
    testSeriesCache.data = null;
    testSeriesCache.timestamp = 0;
    return { success: true, cleanId: safeId };
  } catch (error) {
    console.error('Error publishing Test Series:', error);
    return { success: false, error };
  }
}

export async function deleteTestSeriesFromFirestore(id, itemMeta = null) {
  const rawId = String(id || itemMeta?.id || itemMeta?.slug || '').trim();
  const safeId = cleanJobId(rawId);
  if (!safeId && !rawId) return { success: false, error: new Error('Invalid ID') };
  try {
    const db = await getClientDb();
    if (!db) throw new Error('Firestore is only available in browser');
    const { doc, deleteDoc, getDoc, setDoc } = await import('firebase/firestore');

    // Collect all candidate keys for matching docs and array items
    const candidateKeys = new Set();
    [rawId, safeId, itemMeta?.id, itemMeta?.slug, itemMeta?.permalink].forEach(val => {
      if (val) {
        candidateKeys.add(String(val).trim().toLowerCase());
        const cleaned = cleanJobId(val);
        if (cleaned) candidateKeys.add(cleaned.toLowerCase());
      }
    });

    // 1. Delete individual ts_${id} docs & potential chunks
    for (const cand of candidateKeys) {
      if (!cand) continue;
      const docKey = cand.startsWith('ts_') ? cand : `ts_${cand}`;
      try {
        await deleteDoc(doc(db, 'jobs', docKey));
      } catch (e) {
        console.warn(`Could not delete doc jobs/${docKey}:`, e);
      }

      for (let i = 0; i < 30; i++) {
        try {
          await deleteDoc(doc(db, 'jobs', `${docKey}_c${i}`));
        } catch (_) {}
      }
    }

    // 2. Update settings_testSeries list
    const listRef = doc(db, 'jobs', 'settings_testSeries');
    const snap = await getDoc(listRef);
    if (snap.exists()) {
      const d = snap.data();
      if (Array.isArray(d.items)) {
        const filtered = d.items.filter(p => {
          const pId = String(p.id || '').trim().toLowerCase();
          const pSlug = String(p.slug || '').trim().toLowerCase();
          const pPermalink = String(p.permalink || '').trim().toLowerCase();
          const pTitle = String(p.title || '').trim().toLowerCase();
          const pSafeId = cleanJobId(pId);
          const pSafeSlug = cleanJobId(pSlug);
          const pSafePerm = cleanJobId(pPermalink);

          for (const cand of candidateKeys) {
            if (
              cand === pId ||
              cand === pSlug ||
              cand === pPermalink ||
              cand === pSafeId ||
              cand === pSafeSlug ||
              cand === pSafePerm ||
              (itemMeta?.title && pTitle === String(itemMeta.title).trim().toLowerCase())
            ) {
              return false; // Match found -> delete from list
            }
          }
          return true; // Keep
        });

        await setDoc(listRef, sanitizeFirestoreData({
          id: 'settings_testSeries',
          items: filtered,
          updatedAt: new Date().toISOString(),
          isSystemDoc: true
        }), { merge: true });
      }
    }

    clearDocMemCache('ts_', Array.from(candidateKeys));
    testSeriesCache.data = null;
    testSeriesCache.timestamp = 0;
    return { success: true };
  } catch (error) {
    console.error('Error deleting Test Series:', error);
    return { success: false, error };
  }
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

export async function fetchTestSeriesOnce() {
  const now = Date.now();
  if (testSeriesCache.data && now - testSeriesCache.timestamp < 60000) {
    return testSeriesCache.data;
  }

  const { initialTestSeries } = await import('./data/initialTestSeries.js');

  try {
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/careerdiary-f2e0a/databases/(default)/documents/jobs/settings_testSeries`,
      {
        cf: { cacheTtl: 120, cacheEverything: true }
      }
    );

    if (res.ok) {
      const data = await res.json();
      const parsed = parseFirestoreDoc(data);
      if (Array.isArray(parsed?.items) && parsed.items.length > 0) {
        const merged = [...parsed.items];
        const seen = new Set(parsed.items.map(p => p.id || p.slug));
        (initialTestSeries || []).forEach(p => {
          const key = p.id || p.slug;
          if (!seen.has(key)) merged.push(p);
        });
        testSeriesCache = { data: merged, timestamp: now };
        return merged;
      }
    }
  } catch (e) {
    console.warn('Could not fetch settings_testSeries REST:', e);
  }

  return initialTestSeries || [];
}

export async function fetchTestSeriesBySlug(slug) {
  if (!slug) return null;
  const rawClean = cleanJobId(slug).replace(/^ts_/, '');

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






