import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

(async () => {
  const { jobsData } = await import('../src/data/jobsData.js');
  const { admitCardsData } = await import('../src/data/admitCardsData.js');
  const { resultsData } = await import('../src/data/resultsData.js');
  const { admissionsData } = await import('../src/data/admissionsData.js');
  const { syllabusData } = await import('../src/data/syllabusData.js');
  const { importantData } = await import('../src/data/importantData.js');
  const { getJobUrl } = await import('../src/data/categoryHelpers.js');

  function cleanJobId(id) {
    if (!id) return '';
    return String(id)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function cleanDocIdKeepUnderscore(id) {
    if (!id) return '';
    const cleaned = String(id)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return cleaned.length > 400 ? cleaned.slice(0, 400).replace(/-+$/g, '') : cleaned;
  }

  function stripQuizListItem(item) {
    if (!item || typeof item !== 'object') return null;
    const copy = { ...item };
    const qs = Array.isArray(copy.questions) ? copy.questions : null;
    if (qs && (!copy.totalQuestions || Number(copy.totalQuestions) < qs.length)) {
      copy.totalQuestions = qs.length;
    }
    if (qs && qs.length > 0 && !copy.optionCount) {
      const hasFifth = qs.some((q) => {
        if (!q || !q.options || typeof q.options !== 'object') return false;
        return Object.keys(q.options).some((k) => String(k).trim().toUpperCase() === 'E' && String(q.options[k] || '').trim() !== '');
      });
      if (hasFifth) copy.optionCount = 5;
    }
    delete copy.content;
    delete copy.htmlContent;
    delete copy.questions;
    return copy;
  }

  function summarizeJobForList(job) {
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
      ...(Array.isArray(job.aliases) && job.aliases.length > 0 ? { aliases: job.aliases } : {}),
    };
  }

  function compactJobForStaticAsset(job) {
    if (!job || typeof job !== 'object') return null;
    const copy = { ...job };
    // Deduplicate identical htmlContent vs content (~4.7 MiB saved)
    if (copy.htmlContent && copy.content && copy.htmlContent === copy.content) {
      delete copy.htmlContent;
    } else if (!copy.content && copy.htmlContent) {
      copy.content = copy.htmlContent;
      delete copy.htmlContent;
    }
    // Deduplicate identical base64 image copies (~3.6 MiB saved)
    const primaryImg = copy.faqImage || copy.postImage || copy.bannerImage || '';
    if (primaryImg) {
      copy.faqImage = primaryImg;
      if (copy.postImage === primaryImg) delete copy.postImage;
      if (copy.bannerImage === primaryImg) delete copy.bannerImage;
    }
    // Deduplicate snake_case mirrors (hydrated back on read in jobsService.js)
    if (copy.importantLinks && copy.important_links) delete copy.important_links;
    if (copy.importantDates && copy.important_dates) delete copy.important_dates;
    if (copy.applicationFee && copy.application_fee) delete copy.application_fee;
    if (copy.ageLimit && copy.age_limits) delete copy.age_limits;
    if (copy.vacancyDetails && copy.vacancy_details) delete copy.vacancy_details;
    if (copy.postName && copy.title && copy.postName === copy.title) delete copy.postName;
    return copy;
  }

  function mergeAndSortJobs(primaryPosts = [], fallbackPosts = []) {
    const normalize = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const seenIds = new Set();
    const seenTitles = new Set();
    const merged = [];

    for (const post of primaryPosts) {
      if (!post || !post.title) continue;
      const safeId = post._safeId || post.id || post.slug || cleanJobId(post.title);
      const normTitle = post._normTitle || normalize(post.title);
      seenIds.add(safeId);
      if (normTitle) seenTitles.add(normTitle);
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
      merged.push({ ...post, id: safeId, slug: safeId, _safeId: safeId, _normTitle: normTitle, _ts });
    }

    for (const post of fallbackPosts) {
      if (!post || !post.title) continue;
      const safeId = post._safeId || post.id || post.slug || cleanJobId(post.title);
      const normTitle = post._normTitle || normalize(post.title);
      if (seenIds.has(safeId) || (normTitle && seenTitles.has(normTitle))) continue;
      seenIds.add(safeId);
      if (normTitle) seenTitles.add(normTitle);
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
      merged.push({ ...post, _ts, _safeId: safeId, _normTitle: normTitle });
    }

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
      if (timeA !== timeB) return timeB - timeA;
      return 0;
    });
  }

  let firestoreJobs = [];
  try {
    function parseVal(val) {
      if (!val) return null;
      if ('stringValue' in val) return val.stringValue;
      if ('integerValue' in val) return Number(val.integerValue);
      if ('doubleValue' in val) return Number(val.doubleValue);
      if ('booleanValue' in val) return val.booleanValue;
      if ('timestampValue' in val) return val.timestampValue;
      if ('arrayValue' in val) return (val.arrayValue.values || []).map(parseVal);
      if ('mapValue' in val) {
        const r = {};
        for (const [k, v] of Object.entries(val.mapValue.fields || {})) r[k] = parseVal(v);
        return r;
      }
      return null;
    }

    const parseQueryDocs = async (structuredQuery) => {
      const res = await fetch('https://firestore.googleapis.com/v1/projects/careerdiary-f2e0a/databases/(default)/documents:runQuery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ structuredQuery })
      });
      if (!res.ok) return [];
      const data = await res.json();
      if (!Array.isArray(data)) return [];
      return data
        .filter(item => item && item.document && item.document.fields)
        .map(item => {
          const doc = item.document;
          const fields = {};
          for (const [k, v] of Object.entries(doc.fields || {})) fields[k] = parseVal(v);
          const id = doc.name.split('/').pop();
          return { id, ...fields };
        })
        .filter(doc =>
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
          doc.title
        );
    };

    const [recentDocs, featuredDocs] = await Promise.all([
      parseQueryDocs({
        from: [{ collectionId: 'jobs' }],
        orderBy: [{ field: { fieldPath: 'updatedAt' }, direction: 'DESCENDING' }],
        limit: 500
      }),
      parseQueryDocs({
        from: [{ collectionId: 'jobs' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'isFeatured' },
            op: 'EQUAL',
            value: { booleanValue: true }
          }
        },
        limit: 50
      })
    ]);

    const byId = new Map();
    for (const doc of [...recentDocs, ...featuredDocs]) {
      if (!byId.has(doc.id)) byId.set(doc.id, doc);
    }
    firestoreJobs = Array.from(byId.values());
    console.log(`Fetched ${firestoreJobs.length} full live jobs from Firestore for precomputation.`);
  } catch (err) {
    console.warn("Could not fetch full Firestore jobs, falling back to fetchFirestoreJobsOnce:", err?.message || err);
    try {
      const { fetchFirestoreJobsOnce } = await import('../src/firebase.js');
      firestoreJobs = await fetchFirestoreJobsOnce();
    } catch (_) {}
  }

  let existingPrecomputedJobs = [];
  const staticJobsDir = path.join(__dirname, '../public/precomputed/jobs');
  try {
    if (fs.existsSync(staticJobsDir)) {
      const files = fs.readdirSync(staticJobsDir).filter(f => f.endsWith('.json'));
      for (const f of files) {
        try {
          const parsed = JSON.parse(fs.readFileSync(path.join(staticJobsDir, f), 'utf8'));
          if (parsed && parsed.title) existingPrecomputedJobs.push(parsed);
        } catch (_) {}
      }
    }
  } catch (_) {}
  try {
    const { precomputedFullJobs } = await import('../src/data/precomputed_full.js');
    if (Array.isArray(precomputedFullJobs) && precomputedFullJobs.length > 0) {
      existingPrecomputedJobs = [...existingPrecomputedJobs, ...precomputedFullJobs];
    }
  } catch (_) {}

  let backupJobs = [];
  try {
    const { firestoreBackupJobs } = await import('../src/data/firestoreBackupJobs.js');
    if (Array.isArray(firestoreBackupJobs)) {
      backupJobs = firestoreBackupJobs;
    }
  } catch (_) {}

  const initialJobs = [
    ...jobsData, ...admitCardsData, ...resultsData, ...admissionsData, ...syllabusData, ...importantData, ...backupJobs
  ];

  // Merge live firestore jobs with existing precomputed jobs and base backup jobs (so 429 quota exhaustion never loses posts)
  const combinedPrimary = mergeAndSortJobs(firestoreJobs, existingPrecomputedJobs);
  const SORTED_STATIC_JOBS = mergeAndSortJobs(combinedPrimary, initialJobs);
  const SORTED_STATIC_SUMMARY = SORTED_STATIC_JOBS.map(summarizeJobForList);

  fs.writeFileSync(
    path.join(__dirname, '../src/data/precomputed_summary.js'),
    `export const precomputedSummary = ${JSON.stringify(SORTED_STATIC_SUMMARY)};`
  );

  // Keep precomputed_full.js empty so Cloudflare Worker handler.mjs stays well below the 63.9 MiB limit.
  // Full per-post JSONs are written as static Cloudflare Assets under public/precomputed/jobs/<id>.json.
  fs.mkdirSync(staticJobsDir, { recursive: true });
  const writtenKeys = new Set();
  for (const job of SORTED_STATIC_JOBS) {
    if (!job) continue;
    const key = cleanJobId(job._safeId || job.id || job.slug || job.title);
    if (!key || writtenKeys.has(key)) continue;
    writtenKeys.add(key);
    const compact = compactJobForStaticAsset(job);
    if (!compact) continue;
    fs.writeFileSync(path.join(staticJobsDir, `${key}.json`), JSON.stringify(compact));
  }

  fs.writeFileSync(
    path.join(__dirname, '../src/data/precomputed_full.js'),
    `export const precomputedFullJobs = [];\n`
  );

  // Generate fresh, comprehensive sitemap files for Google Search Console
  const todayIso = new Date().toISOString();
  const staticRoutes = [
    { loc: 'https://careerdiary.in/', priority: '1.00', changefreq: 'daily' },
    { loc: 'https://careerdiary.in/latest-jobs', priority: '0.90', changefreq: 'daily' },
    { loc: 'https://careerdiary.in/admit-card', priority: '0.90', changefreq: 'daily' },
    { loc: 'https://careerdiary.in/results', priority: '0.90', changefreq: 'daily' },
    { loc: 'https://careerdiary.in/answer-key', priority: '0.90', changefreq: 'daily' },
    { loc: 'https://careerdiary.in/admission', priority: '0.85', changefreq: 'daily' },
    { loc: 'https://careerdiary.in/syllabus', priority: '0.80', changefreq: 'weekly' },
    { loc: 'https://careerdiary.in/important', priority: '0.80', changefreq: 'weekly' },
    { loc: 'https://careerdiary.in/top-online-forms', priority: '0.85', changefreq: 'daily' },
    { loc: 'https://careerdiary.in/last-date', priority: '0.85', changefreq: 'daily' },
  ];

  const staticXmlEntries = staticRoutes.map(
    r => `  <url>\n    <loc>${r.loc}</loc>\n    <lastmod>${todayIso}</lastmod>\n    <changefreq>${r.changefreq}</changefreq>\n    <priority>${r.priority}</priority>\n  </url>`
  );

  const seenSlugs = new Set();
  const jobXmlEntries = [];
  for (const j of SORTED_STATIC_JOBS) {
    if (!j || !j.id || j.isExternal) continue;
    const slug = (j.slug || j.id).trim();
    if (seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);

    let lastmod = todayIso;
    if (j.updatedAt && !isNaN(Date.parse(j.updatedAt))) {
      lastmod = new Date(j.updatedAt).toISOString();
    } else if (j.postDate && !isNaN(Date.parse(j.postDate))) {
      lastmod = new Date(j.postDate).toISOString();
    }

    jobXmlEntries.push(
      `  <url>\n    <loc>https://careerdiary.in/${slug}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.85</priority>\n  </url>`
    );
  }

  const postSitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...staticXmlEntries, ...jobXmlEntries].join('\n')}\n</urlset>\n`;
  fs.writeFileSync(path.join(__dirname, '../public/post-sitemap.xml'), postSitemapXml);

  const sitemapIndexXml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n\t<sitemap>\n\t\t<loc>https://careerdiary.in/post-sitemap.xml</loc>\n\t\t<lastmod>${todayIso}</lastmod>\n\t</sitemap>\n</sitemapindex>\n`;
  fs.writeFileSync(path.join(__dirname, '../public/sitemap.xml'), sitemapIndexXml);

  // Write canonical root-slug redirect map so scripts/copy_static_assets.js emits 0ms Cloudflare _redirects
  const jobRedirects = {};
  for (const j of SORTED_STATIC_JOBS) {
    if (!j || j.isExternal) continue;
    const rawId = String(j.id || j.slug || '').trim();
    if (!rawId || rawId.includes('/') || rawId.includes('.')) continue;
    if (j.status === 'Draft' || j.status === 'draft') continue;
    const targetUrl = getJobUrl(j);
    if (targetUrl && targetUrl !== '/' && targetUrl !== `/${rawId}` && /^\/(job|result|admitcard|answerkey|admission|syllabus|important)\/[a-zA-Z0-9_-]+$/.test(targetUrl)) {
      jobRedirects[rawId] = targetUrl;
    }
  }
  fs.writeFileSync(
    path.join(__dirname, '../public/precomputed/jobs-redirects.json'),
    JSON.stringify(jobRedirects)
  );

  // ─── Precompute Current Affairs, PYQ & Test Series (slim index + full per-item JSONs) ───
  function parseFsVal(val) {
    if (!val) return null;
    if ('stringValue' in val) return val.stringValue;
    if ('integerValue' in val) return Number(val.integerValue);
    if ('doubleValue' in val) return Number(val.doubleValue);
    if ('booleanValue' in val) return val.booleanValue;
    if ('timestampValue' in val) return val.timestampValue;
    if ('arrayValue' in val) return (val.arrayValue.values || []).map(parseFsVal);
    if ('mapValue' in val) {
      const r = {};
      for (const [k, v] of Object.entries(val.mapValue.fields || {})) r[k] = parseFsVal(v);
      return r;
    }
    return null;
  }

  async function fetchFsDoc(docId) {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(
        `https://firestore.googleapis.com/v1/projects/careerdiary-f2e0a/databases/(default)/documents/jobs/${encodeURIComponent(docId)}`,
        { signal: controller.signal }
      );
      clearTimeout(t);
      if (!res.ok) return null;
      const raw = await res.json();
      if (!raw || !raw.fields) return null;
      const parsed = {};
      for (const [k, v] of Object.entries(raw.fields)) parsed[k] = parseFsVal(v);
      const id = raw.name ? raw.name.split('/').pop() : docId;
      return { id, ...parsed };
    } catch (_) {
      return null;
    }
  }

  async function mapWithConcurrency(items, limit, fn) {
    let idx = 0;
    const results = new Array(items.length);
    const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (idx < items.length) {
        const cur = idx++;
        results[cur] = await fn(items[cur], cur);
      }
    });
    await Promise.all(workers);
    return results;
  }

  async function precomputeQuizCollection({ listDocId, prefix, dirName }) {
    const outDir = path.join(__dirname, '../public/precomputed', dirName);
    fs.mkdirSync(outDir, { recursive: true });
    const indexPath = path.join(outDir, 'index.json');

    let existingIndex = [];
    try {
      if (fs.existsSync(indexPath)) {
        const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
        if (Array.isArray(parsed)) existingIndex = parsed;
      }
    } catch (_) {}

    const listDoc = await fetchFsDoc(listDocId);
    const rawItems = Array.isArray(listDoc?.items) ? listDoc.items : existingIndex;

    const seen = new Set();
    const fullCandidates = [];
    for (const item of rawItems) {
      if (!item) continue;
      if (item.status === 'Draft' || item.status === 'draft') continue;
      const baseKey = cleanDocIdKeepUnderscore(item.slug || item.id || item.title).replace(new RegExp(`^${prefix}`), '');
      if (!baseKey || seen.has(baseKey)) continue;
      seen.add(baseKey);
      fullCandidates.push({ baseKey, item });
    }

    const slimItems = [];
    await mapWithConcurrency(fullCandidates, 6, async ({ baseKey, item }) => {
      const itemPath = path.join(outDir, `${baseKey}.json`);
      let existingDisk = null;
      try {
        if (fs.existsSync(itemPath)) {
          existingDisk = JSON.parse(fs.readFileSync(itemPath, 'utf8'));
        }
      } catch (_) {}

      // Prefer live Firestore full doc when listDoc succeeded, or reuse existing disk JSON if unchanged / offline
      const isUnchangedOnDisk =
        existingDisk &&
        existingDisk.updatedAt &&
        item.updatedAt &&
        String(existingDisk.updatedAt) === String(item.updatedAt) &&
        ((Array.isArray(existingDisk.questions) && existingDisk.questions.length > 0) || Boolean(existingDisk.content));

      let fullDoc = isUnchangedOnDisk ? existingDisk : null;
      if (!fullDoc && listDoc) {
        const fetched = await fetchFsDoc(`${prefix}${baseKey}`);
        if (fetched) {
          if (fetched.isChunked && Number(fetched.chunkCount) >= 1) {
            const chunks = [];
            for (let c = 0; c < Number(fetched.chunkCount); c++) {
              const ch = await fetchFsDoc(`${prefix}${baseKey}_c${c}`);
              if (ch && Array.isArray(ch.questions)) chunks.push(...ch.questions);
            }
            if (chunks.length > 0) fetched.questions = chunks;
          }
          // Avoid saving duplicate huge raw HTML content when structured questions are present
          const hasQuestions = Array.isArray(fetched.questions) && fetched.questions.length > 0;
          if (hasQuestions && typeof fetched.content === 'string' && fetched.content.length > 5000) {
            fetched.content = '';
          }
          fullDoc = {
            ...item,
            ...fetched,
            id: cleanDocIdKeepUnderscore(fetched.id || baseKey).replace(new RegExp(`^${prefix}`), '') || baseKey,
            slug: cleanDocIdKeepUnderscore(fetched.slug || baseKey).replace(new RegExp(`^${prefix}`), '') || baseKey,
          };
        }
      }
      if (!fullDoc) {
        fullDoc = existingDisk || { ...item, id: baseKey, slug: baseKey };
      }
      if (fullDoc && (fullDoc.title || (Array.isArray(fullDoc.questions) && fullDoc.questions.length > 0) || fullDoc.content)) {
        // Compute accurate totalQuestions/optionCount from fullDoc before slimming index entry
        const slim = stripQuizListItem({ ...item, ...fullDoc, id: baseKey, slug: baseKey });
        if (slim) slimItems.push(slim);
        fs.writeFileSync(itemPath, JSON.stringify(fullDoc));
      }
    });

    // Preserve original ordering from rawItems
    const orderMap = new Map(fullCandidates.map((c, i) => [c.baseKey, i]));
    slimItems.sort((a, b) => (orderMap.get(a.slug) ?? 9999) - (orderMap.get(b.slug) ?? 9999));

    if (slimItems.length > 0 || !fs.existsSync(indexPath)) {
      fs.writeFileSync(indexPath, JSON.stringify(slimItems));
    }
    console.log(`Precomputed ${slimItems.length} ${dirName} items (${fs.existsSync(indexPath) ? (fs.statSync(indexPath).size / 1024).toFixed(1) : '0.0'} KB index).`);
  }

  await precomputeQuizCollection({ listDocId: 'settings_currentAffairs', prefix: 'ca_', dirName: 'current-affairs' });
  await precomputeQuizCollection({ listDocId: 'settings_pyq', prefix: 'pyq_', dirName: 'pyq' });
  await precomputeQuizCollection({ listDocId: 'settings_testSeries', prefix: 'ts_', dirName: 'test-series' });

  console.log(`Precomputed ${SORTED_STATIC_JOBS.length} jobs, ${Object.keys(jobRedirects).length} root redirects, and generated sitemap with ${staticRoutes.length + jobXmlEntries.length} URLs.`);
})();
