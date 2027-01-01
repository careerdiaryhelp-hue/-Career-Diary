'use client';

import React, { useState, useEffect, useRef } from 'react';
import AdminDashboardPage from '../../views/AdminDashboardPage';
import AdminLoginPage from '../../views/AdminLoginPage';
import { getInitialJobs } from '../../data/initialJobs';
import { mergeAndSortJobs, buildFeaturedSlotsPayload, TOP_FORM_SLOT_INDEX } from '../../utils/jobsService';
import { getCurrentYearIST } from '../../utils/year';
import {
  publishJobToFirestore,
  deleteJobFromFirestore,
  subscribeToFirestoreJobs,
  fetchFirestoreJobsOnce,
  fetchFirestoreDraftsOnly,
  getDeletedJobIds,
  getPendingSavesCount,
  cleanJobId,
  subscribeToBreakingNews,
  saveBreakingNewsToFirestore,
  subscribeToFeaturedCards,
  saveFeaturedCardsToFirestore,
  retryPendingSaves,
  clearLiveJobsBrowserCache,
  syncJobsSummaryDoc
} from '../../firebase';

const ADMIN_JOBS_CACHE_KEY = 'career_diary_admin_jobs_v1';
const ADMIN_SYNC_TS_KEY = 'career_diary_admin_sync_ts';

function toCompactAdminJob(job) {
  if (!job || typeof job !== 'object') return null;
  const { content, ...rest } = job;
  // Keep small HTML content in cache if tiny; strip bulky content to keep all 400+ posts fast in localStorage
  if (typeof content === 'string' && content.length > 0 && content.length <= 1500) {
    return { ...rest, content };
  }
  return rest;
}

function readAdminJobsCache() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(ADMIN_JOBS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(j => j && j.title) : [];
  } catch {
    return [];
  }
}

function writeAdminJobsCache(list) {
  if (typeof window === 'undefined' || !Array.isArray(list)) return;
  try {
    const compact = list.slice(0, 600).map(toCompactAdminJob).filter(Boolean);
    localStorage.setItem(ADMIN_JOBS_CACHE_KEY, JSON.stringify(compact));
    localStorage.setItem(ADMIN_SYNC_TS_KEY, String(Date.now()));
  } catch {
    try {
      const ultraCompact = list.slice(0, 350).map(j => {
        if (!j) return null;
        const { content, ...rest } = j;
        return rest;
      }).filter(Boolean);
      localStorage.setItem(ADMIN_JOBS_CACHE_KEY, JSON.stringify(ultraCompact));
    } catch {}
  }
}

const DEFAULT_CAT_YEAR = getCurrentYearIST();

const DEFAULT_CATEGORIES = [
  { id: '3', name: 'Latest Jobs', subtitle: `Latest Job ${DEFAULT_CAT_YEAR} @Careerdiary`, slug: '/latest-jobs', order: 1, seoTitle: `Latest Jobs ${DEFAULT_CAT_YEAR}`, seoDescription: 'Latest Government Jobs, Notifications, Apply Online...' },
  { id: '2', name: 'Admit Card', subtitle: `Latest Exams Admit Card ${DEFAULT_CAT_YEAR} - Download Admit Card ,Exam Date& Online | [Career Diary ${DEFAULT_CAT_YEAR}]`, slug: '/admit-card', order: 2, seoTitle: `Admit Cards ${DEFAULT_CAT_YEAR}`, seoDescription: 'Get the latest updates on admit cards and hall tickets. Download your exam call letters for SSC, Banking, Railways, and...' },
  { id: '1', name: 'Results', subtitle: `Latest Exam Results ${DEFAULT_CAT_YEAR} - Check Merit Lists & Cut-Off Marks Online | [Career Diary ${DEFAULT_CAT_YEAR}]`, slug: '/results', order: 3, seoTitle: `Results ${DEFAULT_CAT_YEAR}`, seoDescription: `Download the [Result Pdf] All Result ${DEFAULT_CAT_YEAR} here. Download," "Direct Link," "Live," "Official." Get the direct link, exam date,...` },
  { id: '4', name: 'Answer Key', subtitle: 'Official Answer Keys', slug: '/answer-key', order: 4, seoTitle: `Answer Key ${DEFAULT_CAT_YEAR}`, seoDescription: 'Download official answer keys and response sheets...' },
  { id: '5', name: 'Syllabus', subtitle: 'Exam Syllabus & Pattern', slug: '/syllabus', order: 5, seoTitle: `Exam Syllabus ${DEFAULT_CAT_YEAR}`, seoDescription: 'Detailed exam syllabus and selection process...' },
  { id: '6', name: 'Admission', subtitle: 'Admission Notices', slug: '/admission', order: 6, seoTitle: `Admissions ${DEFAULT_CAT_YEAR}`, seoDescription: `College, University, and School admissions ${DEFAULT_CAT_YEAR}...` },
];

// Removed DEFAULT_BREAKING_NEWS so it's fully dynamic

export default function AdminPage() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);

  const [jobs, setJobs] = useState([]);
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [breakingNews, setBreakingNews] = useState([]);
  const [featuredCards, setFeaturedCards] = useState(null);
  const featuredCardsRef = useRef(null);
  const staticJobsRef = useRef([]);
  const deepSyncUnsubRef = useRef(null);
  const [syncStatus, setSyncStatus] = useState('syncing'); // 'syncing' | 'synced' | 'offline' | 'error'
  const [lastSyncedAt, setLastSyncedAt] = useState('');
  const [syncError, setSyncError] = useState('');
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    document.body.classList.add('admin-active');

    const killAdOverlays = () => {
      const selectors = [
        '.fc-dialog-container',
        '.fc-dialog-overlay',
        '.fc-consent-root',
        '.fc-ab-root',
        'div[class*="google-revapi"]',
        'div[id*="google-rewarded"]',
        'iframe[id^="aswift_"]',
        'iframe[name^="google_ads_"]',
        'ins.adsbygoogle',
        'div[style*="z-index: 2147483647"]',
        'div[style*="z-index: 2147483646"]',
        'div[style*="z-index: 999999"]'
      ];
      document.querySelectorAll(selectors.join(', ')).forEach((el) => {
        try { el.remove(); } catch (_) {}
      });

      document.querySelectorAll('div').forEach((el) => {
        const text = el.innerText || '';
        if (text.includes('Unlock more content') || text.includes('View a short ad')) {
          if (el.classList.contains('fc-dialog') || el.style.position === 'fixed' || (el.style.zIndex && parseInt(el.style.zIndex, 10) > 1000)) {
            try { el.remove(); } catch (_) {}
          }
        }
      });

      if (document.body.style.overflow === 'hidden') {
        document.body.style.overflow = 'auto';
      }
      document.body.classList.remove('fc-dialog-open');
    };

    killAdOverlays();
    const interval = setInterval(killAdOverlays, 300);

    let observer = null;
    if (typeof MutationObserver !== 'undefined') {
      observer = new MutationObserver(() => {
        killAdOverlays();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }

    // Verify server-side HttpOnly session cookie (no URL bypass or client-only auth)
    let authActive = true;
    fetch('/api/admin-auth', { credentials: 'same-origin', cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { authenticated: false }))
      .then((data) => {
        if (!authActive) return;
        const ok = Boolean(data?.authenticated);
        setIsAdmin(ok);
        if (!ok) {
          try { localStorage.removeItem('career_diary_admin'); } catch (_) {}
        }
        setIsLoaded(true);
      })
      .catch(() => {
        if (!authActive) return;
        setIsAdmin(false);
        setIsLoaded(true);
      });

    return () => {
      authActive = false;
      clearInterval(interval);
      if (observer) observer.disconnect();
      document.body.classList.remove('admin-active');
    };
  }, []);

  useEffect(() => {
    if (!isAdmin) return;

    // Read stored categories & news
    try {
      const storedCats = localStorage.getItem('career_diary_categories');
      if (storedCats) {
        const parsed = JSON.parse(storedCats);
        if (Array.isArray(parsed) && parsed.length > 0) setCategories(parsed);
      }
    } catch (_) {}

    // Subscribe to Firestore jobs and load static jobs
    let active = true;

    const parseUpdatedTs = (item) => {
      if (!item) return 0;
      const rawTs = item.updatedAt || item.postDate || item._ts;
      const t = rawTs ? new Date(rawTs).getTime() : 0;
      return !isNaN(t) && t > 0 ? t : 0;
    };

    const filterDeletedJobs = (list) => {
      const deletedSet = new Set(getDeletedJobIds());
      if (deletedSet.size === 0) return list || [];
      return (list || []).filter((item) => {
        if (!item) return false;
        const sid = cleanJobId(item.id || item.slug || '');
        const raw = String(item.id || '').trim().toLowerCase();
        return !deletedSet.has(sid) && !deletedSet.has(raw);
      });
    };

    const getLocalDrafts = () => {
      try {
        const raw = localStorage.getItem('career_diary_admin_drafts');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const seen = new Map();
            for (const item of parsed) {
              if (!item || !item.title) continue;
              const sid = cleanJobId(item.id || item.slug || item.title);
              const existing = seen.get(sid);
              if (!existing || parseUpdatedTs(item) > parseUpdatedTs(existing)) {
                seen.set(sid, { ...item, id: sid || item.id, slug: sid || item.slug || item.id });
              }
            }
            return filterDeletedJobs(Array.from(seen.values()));
          }
        }
      } catch (_) {}
      return [];
    };

    // 1. INSTANT 0ms load from localStorage cache (works even on 20 KB/s or offline!)
    const cachedJobs = filterDeletedJobs(readAdminJobsCache());
    const initialDrafts = getLocalDrafts();
    try {
      const savedSyncTs = Number(localStorage.getItem(ADMIN_SYNC_TS_KEY) || 0);
      if (savedSyncTs > 0) {
        setLastSyncedAt(new Date(savedSyncTs).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }));
      }
    } catch (_) {}
    setPendingCount(getPendingSavesCount());

    if (cachedJobs.length > 0 || initialDrafts.length > 0) {
      setJobs(mergeAndSortJobs([...initialDrafts, ...cachedJobs], []));
    }

    getInitialJobs().then(staticJobs => {
      if (!active) return;
      staticJobsRef.current = Array.isArray(staticJobs) ? staticJobs : [];
      setJobs(prev => filterDeletedJobs(mergeAndSortJobs(prev, filterDeletedJobs(staticJobsRef.current))));
    }).catch(() => {});

    // 2. Fast lightweight sync (1 compact summary doc + Drafts only; avoids downloading 405 full HTML bodies!)
    const runFastSync = async () => {
      if (!active) return;
      setPendingCount(getPendingSavesCount());
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncStatus('offline');
        return;
      }
      setSyncStatus('syncing');
      setSyncError('');
      try {
        await retryPendingSaves().catch(() => {});
        const [summaryPosts, remoteDrafts, staticJobs] = await Promise.all([
          fetchFirestoreJobsOnce(true),
          fetchFirestoreDraftsOnly().catch(() => []),
          staticJobsRef.current.length > 0 ? Promise.resolve(staticJobsRef.current) : getInitialJobs().catch(() => [])
        ]);
        if (!active) return;
        staticJobsRef.current = Array.isArray(staticJobs) ? staticJobs : staticJobsRef.current;

        const currentDrafts = getLocalDrafts();
        const combinedPosts = [...(Array.isArray(remoteDrafts) ? remoteDrafts : []), ...(Array.isArray(summaryPosts) ? summaryPosts : [])];
        const fsBySafeId = new Map();
        combinedPosts.forEach((p) => {
          const sid = cleanJobId(p?.id || p?.slug || p?.title || '');
          if (sid) fsBySafeId.set(sid, p);
        });

        let draftsChanged = false;
        const reconciledDrafts = currentDrafts.filter((draft) => {
          const sid = cleanJobId(draft?.id || draft?.slug || draft?.title || '');
          const fsMatch = sid ? fsBySafeId.get(sid) : null;
          if (fsMatch && fsMatch.status !== 'Draft' && fsMatch.status !== 'draft') {
            if (parseUpdatedTs(fsMatch) >= parseUpdatedTs(draft)) {
              draftsChanged = true;
              return false;
            }
          }
          return true;
        });
        if (draftsChanged) {
          try {
            localStorage.setItem('career_diary_admin_drafts', JSON.stringify(reconciledDrafts));
          } catch (_) {}
        }

        const safeStatic = filterDeletedJobs(staticJobsRef.current);
        const safeIncoming = filterDeletedJobs([...reconciledDrafts, ...combinedPosts]);
        setJobs(prev => {
          const safePrev = filterDeletedJobs(prev);
          const merged = filterDeletedJobs(mergeAndSortJobs([...safeIncoming, ...safePrev], safeStatic));
          writeAdminJobsCache(merged);
          return merged;
        });
        setPendingCount(getPendingSavesCount());
        setLastSyncedAt(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }));
        setSyncStatus('synced');
      } catch (err) {
        if (!active) return;
        console.warn('Fast admin sync failed:', err);
        setSyncStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
        setSyncError(err?.message || 'Slow network — showing cached data');
      }
    };

    // Expose sync & deep-sync triggers cleanly via refs
    window.__careerDiaryAdminFastSync = runFastSync;
    window.__careerDiaryAdminDeepSync = () => new Promise((resolve) => {
      if (!active) return resolve({ success: false });
      setSyncStatus('syncing');
      setSyncError('');
      if (typeof deepSyncUnsubRef.current === 'function') {
        deepSyncUnsubRef.current();
        deepSyncUnsubRef.current = null;
      }
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        if (typeof deepSyncUnsubRef.current === 'function') {
          deepSyncUnsubRef.current();
          deepSyncUnsubRef.current = null;
        }
        resolve(result);
      };
      const timeoutId = setTimeout(() => {
        setSyncStatus('error');
        setSyncError('Deep sync timed out on slow network — cached posts retained.');
        finish({ success: false, timeout: true });
      }, 40000);

      deepSyncUnsubRef.current = subscribeToFirestoreJobs(
        (firestorePosts) => {
          if (!active) return finish({ success: false });
          if (Array.isArray(firestorePosts) && firestorePosts.length > 0) {
            const safeFs = filterDeletedJobs(firestorePosts);
            const currentDrafts = getLocalDrafts();
            const safeStatic = filterDeletedJobs(staticJobsRef.current);
            const merged = filterDeletedJobs(mergeAndSortJobs([...currentDrafts, ...safeFs], safeStatic));
            setJobs(merged);
            writeAdminJobsCache(merged);
            syncJobsSummaryDoc(safeFs, true).catch(() => {});
            setPendingCount(getPendingSavesCount());
            setLastSyncedAt(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }));
            setSyncStatus('synced');
            finish({ success: true, count: safeFs.length });
          }
        },
        (err) => {
          if (!active) return finish({ success: false });
          setSyncStatus('error');
          setSyncError(err?.message || 'Deep sync error');
          finish({ success: false, error: err });
        },
        1200,
        true
      );
    });

    runFastSync();

    const handleOnline = () => {
      if (active) runFastSync();
    };
    const handleOffline = () => {
      if (active) setSyncStatus('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const unsubNews = subscribeToBreakingNews((newsData) => {
      if (active && Array.isArray(newsData)) {
        setBreakingNews(newsData);
      }
    });

    const unsubFeatured = subscribeToFeaturedCards((slotsData) => {
      if (active) {
        const normalized = Array.isArray(slotsData) && slotsData.length > 0 ? slotsData : null;
        featuredCardsRef.current = normalized;
        setFeaturedCards(normalized);
      }
    });

    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (typeof deepSyncUnsubRef.current === 'function') deepSyncUnsubRef.current();
      if (typeof unsubNews === 'function') unsubNews();
      if (typeof unsubFeatured === 'function') unsubFeatured();
    };
  }, [isAdmin]);

  const handleLoginSuccess = () => {
    setIsAdmin(true);
    try { localStorage.setItem('career_diary_admin', 'true'); } catch (_) {}
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/admin-auth', { method: 'DELETE', credentials: 'same-origin' });
    } catch (_) {}
    setIsAdmin(false);
    try {
      localStorage.removeItem('career_diary_admin');
      sessionStorage.removeItem('career_diary_admin');
    } catch (_) {}
    window.location.href = '/';
  };

  const handleSaveFeaturedCards = async (slots) => {
    const normalized = Array.isArray(slots) && slots.length > 0 ? slots : null;
    featuredCardsRef.current = normalized;
    setFeaturedCards(normalized);
    try {
      return await saveFeaturedCardsToFirestore(slots || []);
    } catch (e) {
      console.error('Error saving featured cards:', e);
      return { success: false, error: e };
    }
  };

  const handleAddJob = async (newJob) => {
    const rawId = newJob.id || newJob.slug || newJob.title || '';
    const { _ts, _safeId, _normTitle, _previousId, _skipFeaturedSync, ...cleanJob } = newJob;
    const isDraft = cleanJob.status === 'Draft' || cleanJob.status === 'draft';
    const safeId = cleanJobId(rawId) || (isDraft ? `draft-${Date.now()}` : '');
    const prevSafeId = _previousId ? cleanJobId(_previousId) : '';
    const nowIso = new Date().toISOString();
    const sanitizedJob = {
      ...cleanJob,
      id: safeId,
      slug: safeId,
      updatedAt: nowIso
    };

    const matchesTargetId = (item) => {
      if (!item) return false;
      const itemSafeId = cleanJobId(item.id || item.slug || '');
      return (
        item.id === safeId ||
        item.id === newJob.id ||
        (safeId && itemSafeId === safeId) ||
        Boolean(prevSafeId && (item.id === _previousId || itemSafeId === prevSafeId))
      );
    };

    // Keep drafts synchronized in localStorage as reliable offline/persistent backup
    try {
      const storedDrafts = JSON.parse(localStorage.getItem('career_diary_admin_drafts') || '[]');
      const filteredDrafts = (Array.isArray(storedDrafts) ? storedDrafts : []).filter(d => !matchesTargetId(d));
      if (isDraft) {
        localStorage.setItem('career_diary_admin_drafts', JSON.stringify([sanitizedJob, ...filteredDrafts]));
      } else {
        localStorage.setItem('career_diary_admin_drafts', JSON.stringify(filteredDrafts));
      }
    } catch (e) {
      console.warn('Could not sync drafts to localStorage:', e);
    }

    setJobs((prevJobs) => {
      const filtered = prevJobs.filter(j => !matchesTargetId(j));
      const next = mergeAndSortJobs([sanitizedJob, ...filtered], []);
      writeAdminJobsCache(next);
      return next;
    });

    try {
      const res = await publishJobToFirestore(sanitizedJob);
      setPendingCount(getPendingSavesCount());
      if (!res?.success) {
        return {
          success: false,
          error: res?.error || new Error('Firestore publish failed'),
          queued: Boolean(res?.queued),
        };
      }
      if (prevSafeId && safeId && prevSafeId !== safeId) {
        await deleteJobFromFirestore(prevSafeId).catch(() => {});
      }

      // Keep settings_featuredCards synchronized when featured flags change outside Top Cards Manager
      if (!_skipFeaturedSync && Array.isArray(featuredCardsRef.current) && featuredCardsRef.current.length > 0) {
        const curSlots = Array.from({ length: 8 }).map((_, idx) => {
          const found = featuredCardsRef.current.find(s => s && Number(s.slotIndex) === idx) ?? featuredCardsRef.current[idx];
          return found ? { ...found, slotIndex: idx } : { slotIndex: idx, id: '', title: '' };
        });
        const existingIdx = curSlots.findIndex(s => {
          const sId = cleanJobId(s?.id || s?.slug || '');
          return Boolean(sId && (sId === safeId || (prevSafeId && sId === prevSafeId)));
        });
        const isPublishedFeatured = !isDraft && Boolean(sanitizedJob.featured || sanitizedJob.isFeatured || sanitizedJob.isTopCard);
        let changed = false;

        if (!isPublishedFeatured) {
          if (existingIdx !== -1) {
            curSlots[existingIdx] = { slotIndex: existingIdx, id: '', title: '' };
            changed = true;
          }
        } else {
          let requestedSlot =
            typeof sanitizedJob.featuredSlot === 'number' && sanitizedJob.featuredSlot >= 0 && sanitizedJob.featuredSlot < 8
              ? sanitizedJob.featuredSlot
              : (existingIdx !== -1
                  ? existingIdx
                  : (Number.isFinite(Number(sanitizedJob.featuredOrder)) && Number(sanitizedJob.featuredOrder) >= 0 && Number(sanitizedJob.featuredOrder) < 8
                      ? Number(sanitizedJob.featuredOrder)
                      : 0));
          if (requestedSlot === TOP_FORM_SLOT_INDEX) {
            requestedSlot = (existingIdx !== -1 && existingIdx !== TOP_FORM_SLOT_INDEX) ? existingIdx : 0;
          }
          if (existingIdx !== -1 && existingIdx !== requestedSlot) {
            curSlots[existingIdx] = { slotIndex: existingIdx, id: '', title: '' };
          }
          curSlots[requestedSlot] = sanitizedJob;
          changed = true;
        }

        if (changed) {
          await handleSaveFeaturedCards(buildFeaturedSlotsPayload(curSlots, 8)).catch(() => {});
        }
      }

      clearLiveJobsBrowserCache();
      return { success: true, cleanId: res.cleanId || safeId };
    } catch (err) {
      console.error('Firestore publish error:', err);
      return { success: false, error: err, queued: false };
    }
  };

  const handleDeleteJob = async (id, jobMeta = null) => {
    const safeId = cleanJobId(id);
    const metaSafeId = jobMeta?.slug ? cleanJobId(jobMeta.slug) : '';
    const isDeletedTarget = (item) => {
      if (!item) return false;
      const itemSafeId = cleanJobId(item.id || item.slug || '');
      return (
        item.id === id ||
        item.id === safeId ||
        (jobMeta?.slug && (item.id === jobMeta.slug || item.slug === jobMeta.slug)) ||
        Boolean(safeId && itemSafeId === safeId) ||
        Boolean(metaSafeId && itemSafeId === metaSafeId)
      );
    };
    const res = await deleteJobFromFirestore(safeId || id, jobMeta);
    if (!res || res.success === false) {
      const err = (res && res.error) || new Error('Failed to delete post from Firestore');
      console.error('Firestore delete error:', err);
      throw err;
    }

    try {
      const storedDrafts = JSON.parse(localStorage.getItem('career_diary_admin_drafts') || '[]');
      const filteredDrafts = (Array.isArray(storedDrafts) ? storedDrafts : []).filter(d => !isDeletedTarget(d));
      localStorage.setItem('career_diary_admin_drafts', JSON.stringify(filteredDrafts));
    } catch (_) {}
    setJobs(prevJobs => {
      const next = prevJobs.filter(j => !isDeletedTarget(j));
      writeAdminJobsCache(next);
      return next;
    });
    setPendingCount(getPendingSavesCount());

    if (Array.isArray(featuredCardsRef.current) && featuredCardsRef.current.length > 0) {
      const nextSlots = featuredCardsRef.current.map((s, idx) => {
        const sId = cleanJobId(s?.id || s?.slug || '');
        if (sId && (sId === safeId || s?.id === id || (metaSafeId && sId === metaSafeId))) {
          return { slotIndex: idx, id: '', title: '' };
        }
        return s;
      });
      const removedAny = nextSlots.some((s, idx) => s !== featuredCardsRef.current[idx]);
      if (removedAny) {
        await handleSaveFeaturedCards(nextSlots).catch(() => {});
      }
    }
    clearLiveJobsBrowserCache();
    setLastSyncedAt(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }));
    setSyncStatus('synced');
    return { success: true };
  };

  const handleSaveCategories = (newCats) => {
    setCategories(newCats);
    try {
      localStorage.setItem('career_diary_categories', JSON.stringify(newCats));
    } catch (_) {}
  };

  const handleSaveBreakingNews = async (newNews) => {
    setBreakingNews(newNews);
    try {
      await saveBreakingNewsToFirestore(newNews);
    } catch (_) {}
  };

  if (!isLoaded) return null;

  if (!isAdmin) {
    return (
      <AdminLoginPage
        onLoginSuccess={handleLoginSuccess}
        onLogin={handleLoginSuccess}
        onCancel={() => {
          window.location.href = '/';
        }}
      />
    );
  }

  return (
    <AdminDashboardPage
      jobs={jobs}
      onAddJob={handleAddJob}
      onDeleteJob={handleDeleteJob}
      onBack={() => {
        window.location.href = '/';
      }}
      onLogout={handleLogout}
      categories={categories}
      onSaveCategories={handleSaveCategories}
      breakingNews={breakingNews}
      onSaveBreakingNews={handleSaveBreakingNews}
      featuredCards={featuredCards}
      onSaveFeaturedCards={handleSaveFeaturedCards}
      syncStatus={syncStatus}
      lastSyncedAt={lastSyncedAt}
      syncError={syncError}
      pendingCount={pendingCount}
      onSyncNow={() => window.__careerDiaryAdminFastSync && window.__careerDiaryAdminFastSync()}
      onDeepSync={() => window.__careerDiaryAdminDeepSync && window.__careerDiaryAdminDeepSync()}
    />
  );
}
