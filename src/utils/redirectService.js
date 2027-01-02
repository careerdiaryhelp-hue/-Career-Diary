import { cache } from 'react';
import { matchStaticQuizRedirect } from '../data/quizMeta';
import { fetchTestSeriesBySlug, fetchTestSeriesOnce, fetchPyqBySlug, fetchPyqOnce, cleanJobId } from '../firebase';
import { findJobSummaryBySlug, getJobBySlug, isIgnoredBotOrAssetSlug } from './jobsService';
import { getJobUrl } from '../data/categoryHelpers';

/**
 * Resolves the target URL for a given slug.
 * Fast-paths static quiz slugs and known precomputed jobs (0 Firestore reads / 0 quiz JSON bloat)
 * before falling back to edge-cached dynamic Test Series / PYQ lists.
 */
export const resolveDestinationUrl = cache(async (slug, currentPrefix = 'job') => {
  if (!slug || isIgnoredBotOrAssetSlug(slug)) return null;
  const clean = cleanJobId(slug);
  if (!clean) return null;

  // 1. Check if it matches a static Quiz / Test Series (0 Firestore reads, <2 KB metadata)
  const staticQuizUrl = matchStaticQuizRedirect(slug, clean);
  if (staticQuizUrl) {
    return staticQuizUrl;
  }

  const curPrefixNorm = currentPrefix.replace(/^\/+|\/+$/g, '').toLowerCase();
  const isExplicitTestSeries = clean.startsWith('ts_');
  const isExplicitPyq = clean.startsWith('pyq_');

  // 2. Fast-path known precomputed jobs BEFORE any Firestore calls (O(1), 0 network)
  if (!isExplicitTestSeries && !isExplicitPyq) {
    const knownJob = findJobSummaryBySlug(slug);
    if (knownJob) {
      const canonicalUrl = getJobUrl(knownJob);
      const canonicalPrefix = canonicalUrl.split('/')[1] || '';
      return curPrefixNorm !== canonicalPrefix ? canonicalUrl : null;
    }

    // 2b. Fast-path newly published live Firestore jobs BEFORE fetching settings_testSeries / settings_pyq.
    //     React cache() shares this result with the page's own getJobBySlug(slug) call (0 wasted reads!).
    try {
      const liveJob = await getJobBySlug(slug);
      if (liveJob) {
        const canonicalUrl = getJobUrl(liveJob);
        const canonicalPrefix = canonicalUrl.split('/')[1] || '';
        return curPrefixNorm !== canonicalPrefix ? canonicalUrl : null;
      }
    } catch (_) {}
  }

  // 3. Check cached master list of dynamic Test Series (only for non-job slugs or ts_* prefixes)
  if (!isExplicitPyq) {
    try {
      const allTs = await fetchTestSeriesOnce();
      const cleanNoTs = clean.replace(/^ts_/, '');
      const foundTs = (allTs || []).find((t) => {
        if (!t) return false;
        const tId = cleanJobId(t.id || '').replace(/^ts_/, '');
        const tSlug = cleanJobId(t.slug || '').replace(/^ts_/, '');
        const tSet = cleanJobId(t.setSlug || t.set || '');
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
        const setSlug = foundTs.setSlug || cleanJobId(foundTs.set || cleanNoTs || 'set1');
        return `/test-series/${examSlug}/${setSlug}`;
      }
      if (isExplicitTestSeries) {
        const dynamicTs = await fetchTestSeriesBySlug(slug);
        if (dynamicTs) {
          if (dynamicTs.permalink && typeof dynamicTs.permalink === 'string') return dynamicTs.permalink;
          const examSlug = dynamicTs.examSlug || cleanJobId(dynamicTs.exam || 'bssc-cgl');
          const setSlug = dynamicTs.setSlug || cleanJobId(dynamicTs.set || cleanNoTs || 'set1');
          return `/test-series/${examSlug}/${setSlug}`;
        }
      }
    } catch (_) {}
  }

  // 4. Check cached master list of PYQ posts (only for non-job slugs or pyq_* prefixes)
  if (!isExplicitTestSeries) {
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
      if (isExplicitPyq) {
        const pyq = await fetchPyqBySlug(slug);
        if (pyq) {
          return `/pyq/${cleanJobId(pyq.slug || pyq.id || slug).replace(/^pyq_/, '')}`;
        }
      }
    } catch (_) {}
  }

  return null;
});
