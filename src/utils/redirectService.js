import { cache } from 'react';
import { getQuizSetBySlug, QUIZ_SETS } from '../data/quizRegistry';
import { fetchTestSeriesBySlug, fetchTestSeriesOnce, fetchPyqBySlug, fetchPyqOnce, cleanJobId } from '../firebase';
import { getJobBySlug, isIgnoredBotOrAssetSlug } from './jobsService';
import { getJobUrl } from '../data/categoryHelpers';

/**
 * Resolves the target URL for a given slug.
 * Checks Test Series, PYQ, and Jobs database using edge-cached summary lists
 * to avoid per-request Firestore document misses.
 */
export const resolveDestinationUrl = cache(async (slug, currentPrefix = 'job') => {
  if (!slug || isIgnoredBotOrAssetSlug(slug)) return null;
  const clean = cleanJobId(slug);
  if (!clean) return null;
  const lowerSlug = String(slug).toLowerCase().trim();

  // 1. Check if it matches a static Quiz / Test Series (0 Firestore reads)
  const staticQuiz = getQuizSetBySlug(slug) || QUIZ_SETS.find(s => {
    const sId = s.id.toLowerCase();
    const sSlug = s.slug.toLowerCase();
    return sId === clean || sSlug === clean || sId === lowerSlug || sSlug === lowerSlug ||
           sId.replace(/[-_]/g, '') === clean.replace(/[-_]/g, '');
  });
  if (staticQuiz) {
    return staticQuiz.urlPath || `/test-series/${staticQuiz.examSlug}/${staticQuiz.setSlug}`;
  }

  // 2. Check cached master list of dynamic Test Series first (1 edge-cached read, no 404 doc probes)
  try {
    const allTs = await fetchTestSeriesOnce();
    const foundTs = (allTs || []).find((t) => {
      if (!t) return false;
      const tId = cleanJobId(t.id || '').replace(/^ts_/, '');
      const tSlug = cleanJobId(t.slug || '').replace(/^ts_/, '');
      const tSet = cleanJobId(t.setSlug || t.set || '');
      const cleanNoTs = clean.replace(/^ts_/, '');
      return (
        tId === cleanNoTs ||
        tSlug === cleanNoTs ||
        tSet === cleanNoTs ||
        cleanNoTs === cleanJobId(t.title || '') ||
        (t.urlPath && t.urlPath.endsWith('/' + cleanNoTs))
      );
    });
    if (foundTs) {
      if (foundTs.permalink && typeof foundTs.permalink === 'string') return foundTs.permalink;
      const examSlug = foundTs.examSlug || cleanJobId(foundTs.exam || 'bssc-cgl');
      const setSlug = foundTs.setSlug || cleanJobId(foundTs.set || clean.replace(/^ts_/, '') || 'set1');
      return `/test-series/${examSlug}/${setSlug}`;
    }
    if (clean.startsWith('ts_')) {
      const dynamicTs = await fetchTestSeriesBySlug(slug);
      if (dynamicTs) {
        if (dynamicTs.permalink && typeof dynamicTs.permalink === 'string') return dynamicTs.permalink;
        const examSlug = dynamicTs.examSlug || cleanJobId(dynamicTs.exam || 'bssc-cgl');
        const setSlug = dynamicTs.setSlug || cleanJobId(dynamicTs.set || clean.replace(/^ts_/, '') || 'set1');
        return `/test-series/${examSlug}/${setSlug}`;
      }
    }
  } catch (_) {}

  // 3. Check cached master list of PYQ posts first (1 edge-cached read, no 404 doc probes)
  try {
    const allPyq = await fetchPyqOnce();
    const cleanNoPyq = clean.replace(/^pyq_/, '');
    const foundPyq = (allPyq || []).find((p) => {
      if (!p) return false;
      const pId = cleanJobId(p.id || '').replace(/^pyq_/, '');
      const pSlug = cleanJobId(p.slug || '').replace(/^pyq_/, '');
      return pId === cleanNoPyq || pSlug === cleanNoPyq || cleanNoPyq === cleanJobId(p.title || '');
    });
    if (foundPyq) {
      return `/pyq/${cleanJobId(foundPyq.slug || foundPyq.id || slug).replace(/^pyq_/, '')}`;
    }
    if (clean.startsWith('pyq_')) {
      const pyq = await fetchPyqBySlug(slug);
      if (pyq) {
        return `/pyq/${cleanJobId(pyq.slug || pyq.id || slug).replace(/^pyq_/, '')}`;
      }
    }
  } catch (_) {}

  // 4. Check if it matches a Job/Notification and verify category prefix
  try {
    const job = await getJobBySlug(slug);
    if (job) {
      const canonicalUrl = getJobUrl(job);
      const curPrefixNorm = currentPrefix.replace(/^\/+|\/+$/g, '').toLowerCase();
      const canonicalPrefix = canonicalUrl.split('/')[1] || '';
      if (curPrefixNorm !== canonicalPrefix) {
        return canonicalUrl;
      }
    }
  } catch (_) {}

  return null;
});
