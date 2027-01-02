import { cache } from 'react';
// Removed sync initialJobs import to prevent worker bundle bloat
import {
  cleanJobId,
  fetchFirestoreJobsOnce,
  fetchFirestoreJobById,
  isJobsSummaryLoaded,
  hasJobInFirestoreSummary,
} from '../firebase.js';

export { cleanJobId };

const IGNORED_SLUG_EXT_RE = /\.(php|env|git|txt|xml|json|png|jpe?g|gif|webp|svg|ico|css|js|map|woff2?|ttf|zip|tar|gz|sql|bak|log|asp|aspx|cgi|jsp|ya?ml|ini|conf)$/i;
const IGNORED_SLUG_PREFIX_RE = /^(wp-|xmlrpc|phpmyadmin|cgi-bin|\.well-known|autodiscover|apple-touch-icon|favicon)/i;

export function isIgnoredBotOrAssetSlug(slug) {
  if (!slug || typeof slug !== 'string') return true;
  const trimmed = slug.trim();
  if (!trimmed || trimmed.length > 300) return true;
  return IGNORED_SLUG_EXT_RE.test(trimmed) || IGNORED_SLUG_PREFIX_RE.test(trimmed);
}

// Returns the full absolute URL for OpenGraph / WhatsApp / Telegram sharing preview
export function getSocialImageUrl(job, slug = '') {
  if (!job) return 'https://careerdiary.in/image.png';
  const img = job.faqImage || job.postImage || job.bannerImage || job.image || job.thumbnail;
  if (!img) return 'https://careerdiary.in/image.png';

  const trimmed = String(img).trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }

  if (trimmed.startsWith('/')) {
    return `https://careerdiary.in${trimmed}`;
  }

  if (trimmed.startsWith('data:image/')) {
    const safeSlug = job.slug || job.id || slug;
    return `https://careerdiary.in/api/post-image/${encodeURIComponent(cleanJobId(safeSlug))}`;
  }

  return 'https://careerdiary.in/image.png';
}

// Lightweight summarizer for lists, grids, tickers, and related post links.
// Strips massive full-HTML tables and paragraphs (reduces payload by >96%, preventing Cloudflare Worker Error 1102).
export function summarizeJobForList(job) {
  if (!job) return null;
  return {
    id: job.id,
    slug: job.slug || job.id,
    title: job.title,
    postName: job.postName || job.title,
    organization: job.organization || '',
    category: job.category || '',
    badge: job.badge || '',
    postDate: job.postDate || '',
    postUpdateDate: job.postUpdateDate || job.updateDate || '',
    updatedAt: job.updatedAt || '',
    lastDate: job.lastDate || job.appLast || job.importantDates?.lastDate || '',
    appLast: job.appLast || job.lastDate || '',
    appStart: job.appStart || '',
    featured: !!(job.featured || job.isFeatured),
    isFeatured: !!(job.featured || job.isFeatured),
    isTopCard: !!job.isTopCard,
    isLatest: !!job.isLatest,
    isLatestUpdate: !!job.isLatestUpdate,
    isBreakingNews: !!job.isBreakingNews,
    isTopForm: !!job.isTopForm,
    bannerColor: job.bannerColor || '',
    pinned: !!job.pinned,
    displayOrder: job.displayOrder || 0,
    latestOrder: job.latestOrder || 0,
    featuredOrder: Number.isFinite(Number(job.featuredOrder)) && job.featuredOrder !== null && job.featuredOrder !== '' ? Number(job.featuredOrder) : 0,
    featuredSlot: typeof job.featuredSlot === 'number' && Number.isFinite(job.featuredSlot) ? job.featuredSlot : null,
    order: job.order || 0,
    link: job.link || '',
    url: job.url || '',
    permalink: job.permalink || '',
    isExternal: !!job.isExternal,
    directLink: job.directLink || '',
    state: job.state || 'All India',
    status: job.status || 'Active Notification',
    shortInfo: job.shortInfo || '',
    importantDates: job.importantDates || null,
    secondaryCategories: job.secondaryCategories || [],
  };
}

export const TOP_ONLINE_FORM_CARD = {
  id: 'top-online-forms',
  slug: 'top-online-forms',
  title: 'Top Online Form\nJob List 2026',
  link: '/top-online-form-list',
  url: '/top-online-form-list',
  isStatic: true,
};

// Exact 8 card colors matching src/index.css (.bg-box-*) so Admin and Live always match
export const TOP_CARD_COLORS = [
  { className: 'bg-box-redorange', name: 'Pink (Slot 1)', bg: '#e31e5c', text: '#ffffff' },
  { className: 'bg-box-forestgreen', name: 'Blue (Slot 2)', bg: '#0056b3', text: '#ffffff' },
  { className: 'bg-box-magentapink', name: 'Green (Slot 3)', bg: '#147f2c', text: '#ffffff' },
  { className: 'bg-box-purple', name: 'Purple (Slot 4)', bg: '#d600ff', text: '#ffffff' },
  { className: 'bg-box-vividblue', name: 'Orange (Slot 5)', bg: '#f2471c', text: '#ffffff' },
  { className: 'bg-box-olive', name: 'Teal (Slot 6)', bg: '#007a75', text: '#ffffff' },
  { className: 'bg-box-deepblue', name: 'Dark-Red (Slot 7)', bg: '#a9000b', text: '#ffffff' },
  { className: 'bg-box-orange', name: 'Crimson (Slot 8)', bg: '#cc0052', text: '#ffffff' },
];

export const TOP_FORM_SLOT_INDEX = 3;

/**
 * Shared 8-slot Top Cards resolver used by BOTH Admin Dashboard and Live Homepage (HighlightsGrid)
 * so both always display the exact same 8 posts in the exact same slot positions without duplicates.
 * Slot #4 (index 3) is permanently reserved for "Top Online Form Job List 2026".
 */
export function resolveFeaturedSlots(jobs = [], featuredSlotsConfig = null, slotCount = 8) {
  const safeList = Array.isArray(jobs) ? jobs : [];
  const draftIds = new Set();
  const validJobs = [];
  const jobsById = new Map();

  for (const job of safeList) {
    if (!job || !job.title) continue;
    if (shouldSkipNonJobPost(job)) continue;
    const sid = cleanJobId(job.id || job.slug || job.title);
    const slugId = job.slug ? cleanJobId(job.slug) : '';
    if (job.status === 'Draft' || job.status === 'draft') {
      if (sid) draftIds.add(sid);
      if (slugId) draftIds.add(slugId);
      continue;
    }
    const titleLower = String(job.title).toLowerCase().trim();
    if (titleLower === 'test' || titleLower.startsWith('test')) continue;

    validJobs.push(job);
    if (sid && !jobsById.has(sid)) jobsById.set(sid, job);
    if (slugId && !jobsById.has(slugId)) jobsById.set(slugId, job);
  }

  const slots = new Array(slotCount).fill(null);
  const usedIds = new Set();

  const getKey = (item) => {
    if (!item) return '';
    if (item.isStatic || item.id === 'top-online-forms') return 'top-online-forms';
    return cleanJobId(item.id || item.slug || item.title);
  };

  const placeInSlot = (idx, item) => {
    const key = getKey(item);
    if (!key || usedIds.has(key)) return false;
    slots[idx] = item;
    usedIds.add(key);
    return true;
  };

  // Always reserve Slot #4 (index 3) for "Top Online Form Job List 2026"
  if (slotCount > TOP_FORM_SLOT_INDEX) {
    placeInSlot(TOP_FORM_SLOT_INDEX, { ...TOP_ONLINE_FORM_CARD });
  }

  // 1. Honor explicit 8-slot configuration from settings_featuredCards if present (for editable slots)
  if (Array.isArray(featuredSlotsConfig) && featuredSlotsConfig.length > 0) {
    for (let idx = 0; idx < slotCount; idx++) {
      if (idx === TOP_FORM_SLOT_INDEX) continue;
      const entry = featuredSlotsConfig.find(s => s && Number(s.slotIndex) === idx) ?? featuredSlotsConfig[idx];
      if (!entry || (!entry.id && !entry.title)) continue;
      if (entry.id === 'top-online-forms' || entry.isStatic) continue;

      const sid = cleanJobId(entry.id || entry.slug || entry.title);
      if (!sid || usedIds.has(sid) || draftIds.has(sid)) continue;

      const liveMatch = jobsById.get(sid);
      if (liveMatch) {
        placeInSlot(idx, {
          ...liveMatch,
          link: liveMatch.link || entry.link || '',
          url: liveMatch.url || entry.url || '',
        });
      } else {
        placeInSlot(idx, {
          ...entry,
          id: entry.id || sid,
          slug: entry.slug || sid,
        });
      }
    }
  }

  // 2. Deterministic fallback for unset slots (or before settings_featuredCards is saved)
  const explicitFeatured = validJobs.filter(j => Boolean(j.isFeatured || j.isTopCard || j.featured));
  const hasExplicitConfig = Array.isArray(featuredSlotsConfig) && featuredSlotsConfig.length > 0;

  if (!hasExplicitConfig) {
    // First place posts explicitly assigned to editable slots #2, #3, #5, #6, #7, #8
    for (let idx = 1; idx < slotCount; idx++) {
      if (idx === TOP_FORM_SLOT_INDEX || slots[idx]) continue;
      const match = explicitFeatured.find(j => {
        const key = getKey(j);
        if (!key || usedIds.has(key)) return false;
        const explicitSlot = (typeof j.featuredSlot === 'number' && Number.isFinite(j.featuredSlot))
          ? j.featuredSlot
          : Number(j.featuredOrder);
        return explicitSlot === idx;
      });
      if (match) placeInSlot(idx, match);
    }

    // Place slot #1 (prefer explicit featuredSlot === 0, else newest unassigned featuredOrder === 0)
    if (!slots[0]) {
      const explicitZero = explicitFeatured.find(j => {
        const key = getKey(j);
        return key && !usedIds.has(key) && j.featuredSlot === 0;
      });
      const defaultZero = explicitZero || explicitFeatured.find(j => {
        const key = getKey(j);
        if (!key || usedIds.has(key)) return false;
        const ord = Number(j.featuredOrder);
        return !ord || ord === 0;
      });
      if (defaultZero) placeInSlot(0, defaultZero);
    }
  }

  // 3. Fill any remaining empty slots: prioritize featured posts previously assigned to slot #4 (index 3),
  //    then remaining featured jobs (newest first), then published jobs
  for (let idx = 0; idx < slotCount; idx++) {
    if (slots[idx]) continue;
    const displacedFromReserved = explicitFeatured.find(j => {
      const key = getKey(j);
      if (!key || usedIds.has(key)) return false;
      const explicitSlot = (typeof j.featuredSlot === 'number' && Number.isFinite(j.featuredSlot))
        ? j.featuredSlot
        : Number(j.featuredOrder);
      return explicitSlot === TOP_FORM_SLOT_INDEX;
    });
    if (displacedFromReserved) {
      placeInSlot(idx, displacedFromReserved);
      continue;
    }
    const nextFeatured = explicitFeatured.find(j => {
      const key = getKey(j);
      return key && !usedIds.has(key);
    });
    if (nextFeatured) {
      placeInSlot(idx, nextFeatured);
      continue;
    }
    const nextPublished = validJobs.find(j => {
      const key = getKey(j);
      return key && !usedIds.has(key);
    });
    if (nextPublished) placeInSlot(idx, nextPublished);
  }

  return slots.filter(Boolean);
}

/**
 * Serializes an 8-slot array into a lightweight payload suitable for jobs/settings_featuredCards.
 */
export function buildFeaturedSlotsPayload(slots = [], slotCount = 8) {
  return Array.from({ length: slotCount }).map((_, idx) => {
    if (idx === TOP_FORM_SLOT_INDEX) {
      return {
        slotIndex: idx,
        id: 'top-online-forms',
        slug: 'top-online-forms',
        title: TOP_ONLINE_FORM_CARD.title,
        link: TOP_ONLINE_FORM_CARD.link,
        url: TOP_ONLINE_FORM_CARD.url,
        isStatic: true,
      };
    }
    const item = slots[idx];
    if (!item || item.id === 'top-online-forms' || item.isStatic) {
      return { slotIndex: idx, id: '', title: '' };
    }
    const safeId = cleanJobId(item.id || item.slug || item.title);
    return {
      slotIndex: idx,
      id: safeId || item.id,
      slug: safeId || item.slug || item.id,
      title: item.title || '',
      category: item.category || 'LATEST JOB',
      link: item.link || '',
      url: item.url || '',
      permalink: item.permalink || '',
      isExternal: !!item.isExternal,
      directLink: item.directLink || '',
      isCustomFeatured: Boolean(item.link || item.url),
    };
  });
}

function shouldSkipNonJobPost(post) {
  if (!post || !post.title) return true;
  const rawId = String(post.id || post.slug || '');
  return Boolean(
    post.isTestSeries ||
    post.isChunk ||
    post.isPyq ||
    rawId.startsWith('ts_') ||
    rawId.startsWith('pyq_') ||
    rawId.startsWith('settings_') ||
    rawId.startsWith('ca_')
  );
}

function resolvePostTimestamp(post) {
  let _ts = 0;
  if (post.updatedAt) {
    const parsed = new Date(post.updatedAt).getTime();
    if (!isNaN(parsed) && parsed > 0) _ts = parsed;
  }
  if (_ts === 0 && post.postDate) {
    const parsed = new Date(post.postDate).getTime();
    if (!isNaN(parsed) && parsed > 0) _ts = parsed;
  }
  if (_ts === 0 && post._ts) {
    const parsed = Number(post._ts);
    if (!isNaN(parsed) && parsed > 0) _ts = parsed;
  }
  return _ts;
}

export function mergeAndSortJobs(primaryPosts = [], fallbackPosts = []) {
  const normalize = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const seenIds = new Set();
  const seenIdToIndex = new Map();
  const seenTitles = new Set();
  const merged = [];

  // 1. Process primary posts first (user edits & Firestore take highest priority)
  for (const post of primaryPosts) {
    if (shouldSkipNonJobPost(post)) continue;
    const safeId = post._safeId || (post.id && cleanJobId(post.id)) || (post.slug && cleanJobId(post.slug)) || cleanJobId(post.title);
    const normTitle = post._normTitle || normalize(post.title);
    const _ts = resolvePostTimestamp(post);

    const normalizedPost = {
      ...post,
      id: safeId || post.id,
      slug: safeId || post.slug || post.id,
      _safeId: safeId,
      _normTitle: normTitle,
      _ts
    };

    // Deduplicate overlapping primary sources (e.g., localStorage drafts + Firestore snapshot)
    if (safeId && seenIdToIndex.has(safeId)) {
      const existingIdx = seenIdToIndex.get(safeId);
      const existing = merged[existingIdx];
      if (_ts > (existing?._ts || 0)) {
        merged[existingIdx] = normalizedPost;
      }
      if (normTitle) seenTitles.add(normTitle);
      continue;
    }

    if (safeId) {
      seenIds.add(safeId);
      seenIdToIndex.set(safeId, merged.length);
    }
    if (normTitle) seenTitles.add(normTitle);
    merged.push(normalizedPost);
  }

  // 2. Add fallback posts if not already present by ID or normalized title
  for (const post of fallbackPosts) {
    if (shouldSkipNonJobPost(post)) continue;
    const safeId = post._safeId || (post.id && cleanJobId(post.id)) || (post.slug && cleanJobId(post.slug)) || cleanJobId(post.title);
    const normTitle = post._normTitle || normalize(post.title);

    if ((safeId && seenIds.has(safeId)) || (normTitle && seenTitles.has(normTitle))) {
      continue;
    }

    if (safeId) seenIds.add(safeId);
    if (normTitle) seenTitles.add(normTitle);

    const _ts = resolvePostTimestamp(post);
    merged.push({ ...post, _ts, _safeId: safeId, _normTitle: normTitle });
  }

  // 3. Sort merged posts using precomputed timestamps
  return merged.sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;

    const orderA = Number(a.displayOrder) || Number(a.order) || 0;
    const orderB = Number(b.displayOrder) || Number(b.order) || 0;

    if (orderA > 0 && orderB > 0) {
      if (orderA !== orderB) return orderA - orderB;
    } else if (orderA > 0 && orderB === 0) {
      return -1;
    } else if (orderA === 0 && orderB > 0) {
      return 1;
    }

    const timeA = a._ts || 0;
    const timeB = b._ts || 0;
    if (timeA !== timeB) {
      return timeB - timeA;
    }
    return 0;
  });
}

import { precomputedSummary } from '../data/precomputed_summary.js';

const MAX_STATIC_JOB_CACHE = 16;
const STATIC_JOB_CACHE = new Map();
let SUMMARY_INDEX = null;

function stripFillerSlug(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/-(notice|recruitment|online-form|form|out|now|download|check)/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function getSummaryIndex() {
  if (SUMMARY_INDEX) return SUMMARY_INDEX;
  const list = Array.isArray(precomputedSummary) ? precomputedSummary : [];
  const byExact = new Map();
  const byTitle = new Map();
  const byAlias = new Map();
  const byNormSlug = new Map();

  for (const j of list) {
    if (!j) continue;
    const safeId = j._safeId ? String(j._safeId).toLowerCase().trim() : '';
    const jId = String(j.id || '').toLowerCase().trim();
    const jSlug = String(j.slug || '').toLowerCase().trim();
    const jTitle = String(j.title || '').toLowerCase().trim();

    if (safeId && !byExact.has(safeId)) byExact.set(safeId, j);
    if (jId && !byExact.has(jId)) byExact.set(jId, j);
    if (jSlug && !byExact.has(jSlug)) byExact.set(jSlug, j);
    if (jTitle && !byTitle.has(jTitle)) byTitle.set(jTitle, j);

    const norm = stripFillerSlug(j.slug || j.id);
    if (norm && !byNormSlug.has(norm)) byNormSlug.set(norm, j);

    if (Array.isArray(j.aliases)) {
      for (const a of j.aliases) {
        const ca = cleanJobId(a);
        const la = String(a || '').toLowerCase().trim();
        if (ca && !byAlias.has(ca)) byAlias.set(ca, j);
        if (la && !byAlias.has(la)) byAlias.set(la, j);
      }
    }
  }

  SUMMARY_INDEX = { list, byExact, byTitle, byAlias, byNormSlug };
  return SUMMARY_INDEX;
}

// Fast O(1) lookup against in-memory precomputed summary (0 network calls)
export function findJobSummaryBySlug(slug) {
  if (!slug || isIgnoredBotOrAssetSlug(slug)) return null;
  const clean = cleanJobId(slug);
  if (!clean) return null;
  const lowerSlug = String(slug).toLowerCase().trim();
  const { list, byExact, byTitle, byAlias, byNormSlug } = getSummaryIndex();

  const exact =
    byExact.get(clean) ||
    byExact.get(lowerSlug) ||
    byTitle.get(lowerSlug) ||
    byAlias.get(clean) ||
    byAlias.get(lowerSlug);
  if (exact) return exact;

  const normClean = stripFillerSlug(clean);
  if (normClean) {
    const normMatch = byNormSlug.get(normClean);
    if (normMatch) return normMatch;
  }

  // Fallback fuzzy match only when exact & normalized lookups miss
  return (
    list.find((j) => {
      if (!j) return false;
      const jId = String(j.id || '').toLowerCase().trim();
      const jSlug = String(j.slug || '').toLowerCase().trim();
      return (
        (jId && (jId.includes(clean) || clean.includes(jId))) ||
        (jSlug && (jSlug.includes(clean) || clean.includes(jSlug)))
      );
    }) || null
  );
}

// Keep a single canonical copy of HTML, image, and metadata maps (avoids 2x-3x RAM & RSC payload bloat)
function compactSingleJob(job) {
  if (!job || typeof job !== 'object') return job;
  const out = { ...job };
  const content = out.content || out.htmlContent || '';
  if (content) {
    out.content = content;
    delete out.htmlContent;
  }
  const img = out.faqImage || out.postImage || out.bannerImage || '';
  if (img) {
    out.faqImage = img;
    delete out.postImage;
    delete out.bannerImage;
  }
  if (out.important_links) {
    if (!out.importantLinks) out.importantLinks = out.important_links;
    delete out.important_links;
  }
  if (out.important_dates) {
    if (!out.importantDates) out.importantDates = out.important_dates;
    delete out.important_dates;
  }
  if (out.application_fee) {
    if (!out.applicationFee) out.applicationFee = out.application_fee;
    delete out.application_fee;
  }
  if (out.age_limits) {
    if (!out.ageLimit) out.ageLimit = out.age_limits;
    delete out.age_limits;
  }
  if (out.vacancy_details) {
    if (!out.vacancyDetails) out.vacancyDetails = out.vacancy_details;
    delete out.vacancy_details;
  }
  return out;
}

// Prepares job props for Client Components (strips huge base64 PDFs & swaps large base64 images to cached API route)
export function toClientJobProp(job, slug = '') {
  if (!job || typeof job !== 'object') return job;
  const out = compactSingleJob(job);
  if (out.notificationPdfData || out.pdfData || out.officialPdfData) {
    out.hasPdfData = true;
    delete out.notificationPdfData;
    delete out.pdfData;
    delete out.officialPdfData;
  }
  if (typeof out.faqImage === 'string' && out.faqImage.startsWith('data:image/') && out.faqImage.length > 4096) {
    const safeSlug = cleanJobId(out.slug || out.id || slug);
    if (safeSlug) {
      out.faqImage = `/api/post-image/${encodeURIComponent(safeSlug)}`;
    }
  }
  return out;
}

function setStaticJobCache(key, value) {
  if (STATIC_JOB_CACHE.has(key)) STATIC_JOB_CACHE.delete(key);
  STATIC_JOB_CACHE.set(key, value);
  while (STATIC_JOB_CACHE.size > MAX_STATIC_JOB_CACHE) {
    const oldestKey = STATIC_JOB_CACHE.keys().next().value;
    STATIC_JOB_CACHE.delete(oldestKey);
  }
}

// Loads a single deduplicated job JSON from Cloudflare Static Assets (0 bytes inside Worker bundle!)
async function loadStaticFullJobById(rawKey) {
  const key = cleanJobId(rawKey);
  if (!key || isIgnoredBotOrAssetSlug(key)) return null;
  if (STATIC_JOB_CACHE.has(key)) {
    const hit = STATIC_JOB_CACHE.get(key);
    setStaticJobCache(key, hit); // refresh LRU order
    return hit;
  }

  const remember = (job) => {
    const compacted = compactSingleJob(job);
    // Avoid pinning oversized (>300 KB) job JSONs in Worker isolate RAM
    const estSize = (compacted?.content?.length || 0) + (compacted?.faqImage?.length || 0) + (compacted?.notificationPdfData?.length || 0);
    if (estSize <= 300000) {
      setStaticJobCache(key, compacted);
    }
    return compacted;
  };

  // 1. Cloudflare Workers runtime: read directly from ASSETS binding (zero external HTTP)
  try {
    const cfCtx = globalThis[Symbol.for('__cloudflare-context__')];
    const assets = cfCtx?.env?.ASSETS;
    if (assets && typeof assets.fetch === 'function') {
      const assetRes = await assets.fetch(new Request(`https://assets.local/precomputed/jobs/${encodeURIComponent(key)}.json`));
      if (assetRes && assetRes.ok) {
        return remember(await assetRes.json());
      }
    }
  } catch (_) {}

  // 2. Node.js build/preview fallback without bundling node:fs into client or Worker chunks
  try {
    if (typeof process !== 'undefined' && typeof process.getBuiltinModule === 'function') {
      const fsMod = process.getBuiltinModule('node:fs/promises');
      const pathMod = process.getBuiltinModule('node:path');
      if (fsMod && pathMod) {
        const filePath = pathMod.join(process.cwd(), 'public', 'precomputed', 'jobs', `${key}.json`);
        const raw = await fsMod.readFile(filePath, 'utf8');
        return remember(JSON.parse(raw));
      }
    }
  } catch (_) {}

  // 3. Edge-cached HTTP fallback
  try {
    const res = await fetch(`https://careerdiary.in/precomputed/jobs/${encodeURIComponent(key)}.json`, {
      cf: { cacheTtl: 86400, cacheEverything: true }
    });
    if (res.ok) {
      return remember(await res.json());
    }
  } catch (_) {}

  return null;
}

// Server-side fetching helper for Next.js SSR / Static Generation
// Returns lightweight precomputed summary instantly (<0.01ms CPU time, 0 network, no Cloudflare 1102 errors)
export async function getAllJobsServer() {
  return precomputedSummary;
}

// Fast helper for detail pages to get only the top N recent jobs for related posts sidebar (3KB payload!)
export async function getTopRecentJobsSummary(limit = 15) {
  const jobs = await getAllJobsServer();
  return (Array.isArray(jobs) ? jobs : [])
    .filter(j => j && j.title && j.status !== 'Draft' && j.status !== 'draft' &&
      !j.isTestSeries && !j.isChunk && !j.isPyq &&
      !String(j.id || '').startsWith('ts_') && !String(j.id || '').startsWith('pyq_'))
    .slice(0, limit);
}

// Helper for generateStaticParams() across the 7 canonical detail routes (job/result/admitcard/etc.)
export function getStaticJobParamsForPrefix(prefix, getJobUrlFn) {
  const target = `/${String(prefix || '').replace(/^\/+|\/+$/g, '').toLowerCase()}/`;
  const seen = new Set();
  const params = [];
  for (const j of Array.isArray(precomputedSummary) ? precomputedSummary : []) {
    if (!j || j.isExternal) continue;
    if (j.status === 'Draft' || j.status === 'draft') continue;
    if (j.isTestSeries || j.isChunk || j.isPyq || j.isCurrentAffairs) continue;
    const rawId = String(j.id || j.slug || '').trim();
    if (!rawId || seen.has(rawId) || isIgnoredBotOrAssetSlug(rawId) || !/^[a-zA-Z0-9_-]+$/.test(rawId)) continue;
    if (rawId.startsWith('ts_') || rawId.startsWith('pyq_') || rawId.startsWith('ca_') || rawId.startsWith('settings_')) continue;
    const url = typeof getJobUrlFn === 'function' ? getJobUrlFn(j) : '';
    if (url && url.startsWith(target)) {
      seen.add(rawId);
      params.push({ slug: rawId });
    }
  }
  return params;
}

// React cache deduplicates calls within the same request lifecycle (e.g. generateMetadata + Page)
export const getJobBySlug = cache(async (slug) => {
  if (!slug || isIgnoredBotOrAssetSlug(slug)) return null;
  const clean = cleanJobId(slug);
  if (!clean) return null;

  const isDraft = (j) => j && (j.status === 'Draft' || j.status === 'draft');

  // O(1) lookup against lightweight in-memory precomputed summary (zero 18 MiB bundle!)
  const match = findJobSummaryBySlug(slug);

  // During `next build`, scripts/precompute.js already fetched live Firestore and wrote static JSONs.
  // Serve directly from disk so SSG over 430+ pages triggers 0 redundant Firestore HTTP calls / 429s.
  const isBuildPhase = typeof process !== 'undefined' && process.env?.NEXT_PHASE === 'phase-production-build';
  if (isBuildPhase && match) {
    const matchClean = cleanJobId(match._safeId || match.id || match.slug || clean);
    const staticFull = await loadStaticFullJobById(matchClean || clean);
    const baseJob = staticFull || match;
    return isDraft(baseJob) ? null : compactSingleJob(baseJob);
  }

  // Load 1-read edge-cached summary doc so we know which jobs exist in Firestore
  let liveJobs = [];
  try {
    liveJobs = await fetchFirestoreJobsOnce();
  } catch (_) {}

  // 4. If matched in static index: fetch its compact static JSON asset + check live Firestore if updated
  if (match) {
    const matchClean = cleanJobId(match._safeId || match.id || match.slug || clean);
    const shouldCheckLive = !isJobsSummaryLoaded() || hasJobInFirestoreSummary(clean) || (matchClean && hasJobInFirestoreSummary(matchClean));
    const staticFull = await loadStaticFullJobById(matchClean || clean);
    const baseJob = staticFull || match;
    if (shouldCheckLive) {
      try {
        const liveDoc = await fetchFirestoreJobById(matchClean || clean);
        if (liveDoc) {
          if (isDraft(liveDoc)) return null;
          return compactSingleJob({
            ...baseJob,
            ...liveDoc,
            content: liveDoc.content || liveDoc.htmlContent || baseJob.content,
            faqImage: liveDoc.faqImage || liveDoc.postImage || liveDoc.bannerImage || baseJob.faqImage || '',
            faqImageLink: liveDoc.faqImageLink || baseJob.faqImageLink || '',
            faqImageCaption: liveDoc.faqImageCaption || baseJob.faqImageCaption || '',
          });
        }
      } catch (_) {}
    }
    return isDraft(baseJob) ? null : compactSingleJob(baseJob);
  }

  // 5. Check edge-cached live jobs summary (covers custom slugs & newly published posts without extra queries)
  const liveMatch = (liveJobs || []).find(j => {
    if (!j) return false;
    const jId = cleanJobId(j.id || '');
    const jSlug = cleanJobId(j.slug || '');
    const jTitle = cleanJobId(j.title || '');
    return jId === clean || jSlug === clean || (jTitle && jTitle === clean);
  });

  if (liveMatch && !isDraft(liveMatch)) {
    try {
      const targetId = cleanJobId(liveMatch.id || liveMatch.slug || clean);
      const fullDoc = await fetchFirestoreJobById(targetId);
      if (fullDoc) {
        if (isDraft(fullDoc)) return null;
        return compactSingleJob({ ...liveMatch, ...fullDoc });
      }
    } catch (_) {}
    return compactSingleJob(liveMatch);
  }

  // 6. Single-doc edge-cached lookup (covers posts published in the last 5m before summary cache refresh; 404s cached 30m)
  try {
    const directDoc = await fetchFirestoreJobById(clean);
    if (directDoc && (directDoc.content || directDoc.htmlContent || directDoc.title)) {
      return isDraft(directDoc) ? null : compactSingleJob(directDoc);
    }
  } catch (_) {}

  return null;
});
