'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Header from './Header';
import Navbar from './Navbar';
import TopTicker from './TopTicker';
import HighlightsGrid from './HighlightsGrid';
import JobColumnsGrid from './JobColumnsGrid';
import Footer from './Footer';
import PostJobModal from './PostJobModal';
import AgeCalcModal from './AgeCalcModal';
import AdminLoginModal from './AdminLoginModal';
import { DisplayAd, Dis2Ad, SidebarAd } from './AdSenseBanner';
import { mergeAndSortJobs } from '../utils/jobsService';
import { getInitialJobs } from '../data/initialJobs';
import { subscribeToFirestoreJobs, subscribeToBreakingNews, subscribeToFeaturedCards, cleanJobId } from '../firebase';
import {
  isResult,
  isAnswerKey,
  isAdmitCard,
  isLatestJob,
  isAdmission,
  isSyllabus,
  isDocument,
  isImportant,
  getSecondaryCategories,
  getJobUrl
} from '../data/categoryHelpers';

export default function HomeClient({ initialJobs = [], initialNews = [], initialFeaturedCards = null }) {
  const [jobs, setJobs] = useState(initialJobs);

  const [currentCategory, setCurrentCategory] = useState('all');
  const [currentStateFilter, setCurrentStateFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isPostModalOpen, setIsPostModalOpen] = useState(false);
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const [breakingNews, setBreakingNews] = useState(initialNews);
  const [featuredCards, setFeaturedCards] = useState(initialFeaturedCards);

  useEffect(() => {
    let active = true;

    // 1. Instant hydration from localStorage/sessionStorage if previously cached
    try {
      const cached = localStorage.getItem('careerdiary_live_jobs') || sessionStorage.getItem('careerdiary_live_jobs');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setJobs(prev => mergeAndSortJobs(parsed, prev));
        }
      }
      const cachedNews = localStorage.getItem('careerdiary_breaking_news') || sessionStorage.getItem('careerdiary_breaking_news');
      if (cachedNews) {
        const parsedNews = JSON.parse(cachedNews);
        if (Array.isArray(parsedNews) && parsedNews.length > 0) {
          setBreakingNews(parsedNews);
        }
      }
      const cachedFeatured = localStorage.getItem('careerdiary_featured_cards') || sessionStorage.getItem('careerdiary_featured_cards');
      if (cachedFeatured) {
        const parsedFeatured = JSON.parse(cachedFeatured);
        if (Array.isArray(parsedFeatured) && parsedFeatured.length > 0) {
          setFeaturedCards(parsedFeatured);
        }
      }
    } catch (_) {}

    if (!initialJobs || initialJobs.length === 0) {
      getInitialJobs().then(staticJobs => {
        if (active) setJobs(prev => mergeAndSortJobs(prev, staticJobs));
      });
    }

    const isAdminUser = typeof window !== 'undefined' && (
      localStorage.getItem('career_diary_admin') === 'true' ||
      window.location.search.includes('admin')
    );

    // 1-minute client throttle: delivers rapid updates across browsers while protecting Firebase quota
    const lastFetch = Number(localStorage.getItem('careerdiary_live_jobs_ts') || 0);
    const isCacheFresh = (Date.now() - lastFetch) < 60000;

    if (!isCacheFresh || isAdminUser) {
      // 2. Fetch fresh live jobs from /api/jobs for ALL browsers (works in Chrome, Vivo, Samsung, Firefox, Safari)
      fetch('/api/jobs', isAdminUser ? { cache: 'no-store' } : undefined)
        .then(res => res.ok ? res.json() : Promise.reject())
        .then(freshPosts => {
          if (active && Array.isArray(freshPosts) && freshPosts.length > 0) {
            try {
              localStorage.setItem('careerdiary_live_jobs', JSON.stringify(freshPosts));
              localStorage.setItem('careerdiary_live_jobs_ts', String(Date.now()));
              sessionStorage.setItem('careerdiary_live_jobs', JSON.stringify(freshPosts));
            } catch (_) {}
            setJobs(prev => mergeAndSortJobs(freshPosts, prev));
          }
        })
        .catch(() => {
          // Fallback: direct REST query from Firestore if API route is unreachable
          import('../firebase').then(({ fetchFirestoreJobsOnce }) => {
            fetchFirestoreJobsOnce(isAdminUser).then(freshPosts => {
              if (active && Array.isArray(freshPosts) && freshPosts.length > 0) {
                try {
                  localStorage.setItem('careerdiary_live_jobs', JSON.stringify(freshPosts));
                  localStorage.setItem('careerdiary_live_jobs_ts', String(Date.now()));
                  sessionStorage.setItem('careerdiary_live_jobs', JSON.stringify(freshPosts));
                } catch (_) {}
                setJobs(prev => mergeAndSortJobs(freshPosts, prev));
              }
            }).catch(() => {});
          }).catch(() => {});
        });

      // 3. Fetch fresh breaking news from /api/news for ALL browsers
      fetch('/api/news', isAdminUser ? { cache: 'no-store' } : undefined)
        .then(res => res.ok ? res.json() : Promise.reject())
        .then(newsData => {
          if (active && Array.isArray(newsData) && newsData.length > 0) {
            try {
              localStorage.setItem('careerdiary_breaking_news', JSON.stringify(newsData));
              sessionStorage.setItem('careerdiary_breaking_news', JSON.stringify(newsData));
            } catch (_) {}
            setBreakingNews(newsData);
          }
        })
        .catch(() => {
          import('../firebase').then(({ fetchBreakingNewsServer }) => {
            fetchBreakingNewsServer().then(newsData => {
              if (active && Array.isArray(newsData) && newsData.length > 0) {
                setBreakingNews(newsData);
              }
            }).catch(() => {});
          }).catch(() => {});
        });

      // 4. Fetch fresh Featured Top Cards (8 slots) from /api/featured-cards
      fetch('/api/featured-cards', isAdminUser ? { cache: 'no-store' } : undefined)
        .then(res => res.ok ? res.json() : Promise.reject())
        .then(slotsData => {
          if (!active || !Array.isArray(slotsData)) return;
          if (slotsData.length > 0) {
            try {
              localStorage.setItem('careerdiary_featured_cards', JSON.stringify(slotsData));
              sessionStorage.setItem('careerdiary_featured_cards', JSON.stringify(slotsData));
            } catch (_) {}
            setFeaturedCards(slotsData);
          } else {
            try {
              localStorage.removeItem('careerdiary_featured_cards');
              sessionStorage.removeItem('careerdiary_featured_cards');
            } catch (_) {}
            setFeaturedCards(null);
          }
        })
        .catch(() => {
          import('../firebase').then(({ fetchFeaturedCardsServer }) => {
            fetchFeaturedCardsServer(isAdminUser).then(slotsData => {
              if (active) {
                setFeaturedCards(Array.isArray(slotsData) && slotsData.length > 0 ? slotsData : null);
              }
            }).catch(() => {});
          }).catch(() => {});
        });
    }

    // 5. Admin Real-time Listener (for live preview while editing in admin dashboard)
    let unsubNews = null;
    let unsubJobs = null;
    let unsubFeatured = null;
    if (isAdminUser) {
      unsubNews = subscribeToBreakingNews((newsData) => {
        if (active && Array.isArray(newsData) && newsData.length > 0) {
          setBreakingNews(newsData);
        }
      });

      unsubFeatured = subscribeToFeaturedCards((slotsData) => {
        if (active) {
          setFeaturedCards(Array.isArray(slotsData) && slotsData.length > 0 ? slotsData : null);
        }
      });

      unsubJobs = subscribeToFirestoreJobs((firestorePosts) => {
        if (active && Array.isArray(firestorePosts) && firestorePosts.length > 0) {
          try {
            localStorage.setItem('careerdiary_live_jobs', JSON.stringify(firestorePosts));
            localStorage.setItem('careerdiary_live_jobs_ts', String(Date.now()));
            sessionStorage.setItem('careerdiary_live_jobs', JSON.stringify(firestorePosts));
          } catch (_) {}
          setJobs(prev => mergeAndSortJobs(firestorePosts, prev));
        }
      }, (err) => console.warn(err), 1200);
    }

    return () => {
      active = false;
      if (typeof unsubNews === 'function') unsubNews();
      if (typeof unsubJobs === 'function') unsubJobs();
      if (typeof unsubFeatured === 'function') unsubFeatured();
    };
  }, [initialJobs]);

  const handleResetFilters = () => {
    setCurrentCategory('all');
    setCurrentStateFilter('all');
    setSearchQuery('');
  };

  // Filter jobs for display
  const filteredJobs = jobs.filter((job) => {
    if (!job || !job.title) return false;
    if (job.status === 'Draft' || job.status === 'draft') return false;
    const titleLower = job.title.toLowerCase().trim();
    if (titleLower.startsWith('test') || titleLower === 'test') return false;

    const jobCat = (job.category || '').toUpperCase();
    const curCat = currentCategory.toUpperCase();

    let matchCategory = currentCategory === 'all';
    if (!matchCategory) {
      if (curCat === 'RESULT') matchCategory = isResult(job);
      else if (curCat === 'ANSWER KEY' || curCat === 'ANSKEY') matchCategory = isAnswerKey(job);
      else if (curCat === 'ADMIT CARD' || curCat === 'ADMIT') matchCategory = isAdmitCard(job);
      else if (curCat === 'LATEST JOB' || curCat === 'JOB' || curCat === 'LATEST JOBS') matchCategory = isLatestJob(job);
      else if (curCat === 'ADMISSION') matchCategory = isAdmission(job);
      else if (curCat === 'SYLLABUS') matchCategory = isSyllabus(job);
      else if (curCat === 'DOCUMENTS' || curCat === 'DOCUMENT' || curCat === 'CERTIFICATE VERIFICATION') matchCategory = isDocument(job);
      else if (curCat === 'IMPORTANT') matchCategory = isImportant(job);
      else matchCategory = jobCat === curCat || jobCat.includes(curCat) || curCat.includes(jobCat) || getSecondaryCategories(job).some(s => s.includes(curCat) || curCat.includes(s));
    }

    const matchState =
      currentStateFilter === 'all' ||
      (job.state && job.state.toLowerCase() === currentStateFilter.toLowerCase());

    let matchQuery = true;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const titleMatch = job.title.toLowerCase().includes(q);
      const descMatch = job.description ? job.description.toLowerCase().includes(q) : false;
      const orgMatch = job.organization ? job.organization.toLowerCase().includes(q) : false;
      matchQuery = titleMatch || descMatch || orgMatch;
    }

    return matchCategory && matchState && matchQuery;
  });

  return (
    <div className="app-root">
      {/* Sidebar Ads for Desktop */}
      <div className="side-ad-container side-ad-left">
        <SidebarAd slot="1202522135" style={{ position: 'sticky', top: '150px' }} />
      </div>
      <div className="side-ad-container side-ad-right">
        <SidebarAd slot="7208581106" style={{ position: 'sticky', top: '150px' }} />
      </div>

      {/* 1. Main Header with Logo, Search & Language */}
      <Header
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        onResetFilters={handleResetFilters}
      />

      {/* 2. Navigation Bar */}
      <Navbar
        currentCategory={currentCategory}
        setCurrentCategory={setCurrentCategory}
        onNavigate={(path) => {
          if (path === '/') handleResetFilters();
          else window.location.href = path;
        }}
      />

      {/* 3. Top Tickers: Last Date Reminder, Latest Update, Current Affairs & Breaking News */}
      <TopTicker
        breakingNews={breakingNews}
        jobs={jobs}
        onSelectJob={(id) => {
          const j = jobs.find(x => x.id === id);
          if (j) window.location.href = getJobUrl(j);
        }}
      />

      {/* Main Content Area */}
      <main className="main-content" style={{ minHeight: '650px' }}>
        {currentCategory === 'all' && !searchQuery && currentStateFilter === 'all' && (
          <HighlightsGrid
            jobs={filteredJobs}
            featuredCards={featuredCards}
            currentStateFilter={currentStateFilter}
            setCurrentStateFilter={setCurrentStateFilter}
            onSelectJob={(id) => {
              const j = jobs.find(x => x.id === id);
              if (j) window.location.href = getJobUrl(j);
            }}
          />
        )}

        {/* Study With Career Diary Section */}
        {currentCategory === 'all' && !searchQuery && (
          <div className="container study-portal-container">
            <section className="study-portal-box" aria-label="Study With Career Diary">
              {/* Row 1: Blue Gradient Header (Centered staggered lockup: Row 2 starts where Row 1 ends) */}
              <div className="study-portal-header">
                <div className="study-portal-header-lockup">
                  <h2 className="study-portal-title">
                    Study With &ldquo;Career Diary&rdquo;
                  </h2>
                  <p className="study-portal-tagline">
                    and &ldquo;Practice More&rdquo;
                  </p>
                </div>
              </div>

              {/* Row 2: 3 Clean Columns (Click Here opens all tests/PYQs/quizzes) */}
              <div className="study-portal-grid">
                <Link href="/test-series" className="study-portal-cell">
                  <span className="study-portal-cell-title">Mock &amp; Test Series</span>
                  <span className="study-portal-click-here">Click Here &rarr;</span>
                </Link>
                <Link href="/pyq" className="study-portal-cell">
                  <span className="study-portal-cell-title">PYQ</span>
                  <span className="study-portal-click-here">Click Here &rarr;</span>
                </Link>
                <Link href="/current-affairs" className="study-portal-cell">
                  <span className="study-portal-cell-title">Quizzes &amp; Current Affairs</span>
                  <span className="study-portal-click-here">Click Here &rarr;</span>
                </Link>
              </div>

              {/* Row 3: Centered Bottom Footer Bar */}
              <div className="study-portal-footer">
                <span className="study-portal-footer-text">
                  Attempt All &amp; Boost Your Preparation
                </span>
              </div>
            </section>
          </div>
        )}

        {(searchQuery || currentStateFilter !== 'all') && (
          <div className="container" style={{ marginTop: '16px' }}>
            <div className="search-indicator">
              <span>
                Search results for "<strong>{searchQuery || currentStateFilter}</strong>" ({filteredJobs.length} matches)
              </span>
              <button className="btn btn-sm btn-outline" onClick={handleResetFilters}>
                Reset Search
              </button>
            </div>
          </div>
        )}

        {/* AdSense Block Ad #1: Display Ad */}
        <div className="container" style={{ marginTop: '12px' }}>
          <DisplayAd label="ADVERTISEMENT" />
        </div>

        {/* Multi-column Grid */}
        <JobColumnsGrid
          jobs={filteredJobs}
          currentCategory={currentCategory}
          searchQuery={searchQuery}
          onSelectJob={(id) => {
            const j = jobs.find(x => x.id === id);
            if (j) window.location.href = getJobUrl(j);
          }}
          onNavigateCategory={(cat, slug) => {
            if (slug) window.location.href = slug;
            else setCurrentCategory(cat);
          }}
        />

        {/* Single Clean AdSense Bottom Display Ad (Dis2) */}
        <div className="container" style={{ margin: '24px auto' }}>
          <Dis2Ad label="ADVERTISEMENT" />
        </div>
      </main>

      {/* Footer */}
      <Footer />

      {/* Admin Login Modal */}
      {showAdminLogin && (
        <AdminLoginModal
          onClose={() => setShowAdminLogin(false)}
          onSuccess={() => {
            setShowAdminLogin(false);
            window.location.href = '/admin';
          }}
        />
      )}

      {/* Floating Action Buttons */}
      <a href="https://whatsapp.com/channel/0029Va4bvoj6rsQxfA1Pzx2u" target="_blank" rel="noopener noreferrer" className="floating-btn float-whatsapp">
        Join WhatsApp
      </a>
      <a href="https://t.me/careerdiary" target="_blank" rel="noopener noreferrer" className="floating-btn float-telegram">
        Join Telegram
      </a>
    </div>
  );
}
