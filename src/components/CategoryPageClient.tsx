'use client';

import React, { useState, useEffect } from 'react';
import Header from './Header';
import Navbar from './Navbar';
import Footer from './Footer';
import JobColumnsGrid from './JobColumnsGrid';
import { Dis2Ad, Ds3Ad, SidebarAd } from './AdSenseBanner';
import { getJobUrl, getJobsForCategory } from '../data/categoryHelpers';
import { fetchFirestoreJobsOnce } from '../firebase';
import { mergeAndSortJobs } from '../utils/jobsService';

export default function CategoryPageClient({ categoryKey, title, subtitle, initialJobs = [] }) {
  const [jobs, setJobs] = useState(initialJobs);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    let active = true;

    // 1. Instant hydration from localStorage/sessionStorage if previously cached
    try {
      const cached = localStorage.getItem('careerdiary_live_jobs') || sessionStorage.getItem('careerdiary_live_jobs');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const catPosts = getJobsForCategory(parsed, categoryKey);
          setJobs(prev => mergeAndSortJobs(catPosts, prev));
        }
      }
    } catch (_) {}

    const isAdminUser = typeof window !== 'undefined' && (
      localStorage.getItem('career_diary_admin') === 'true' ||
      window.location.search.includes('admin')
    );

    // 5-minute client throttle: matches edge cache TTL while protecting Firebase quota
    const lastFetch = Number(localStorage.getItem('careerdiary_live_jobs_ts') || 0);
    const isCacheFresh = (Date.now() - lastFetch) < 300000;

    if (isAdminUser) {
      fetchFirestoreJobsOnce(true).then(freshPosts => {
        if (active && Array.isArray(freshPosts) && freshPosts.length > 0) {
          try {
            localStorage.setItem('careerdiary_live_jobs', JSON.stringify(freshPosts));
            localStorage.setItem('careerdiary_live_jobs_ts', String(Date.now()));
            sessionStorage.setItem('careerdiary_live_jobs', JSON.stringify(freshPosts));
          } catch (_) {}
          const catPosts = getJobsForCategory(freshPosts, categoryKey);
          setJobs(prev => mergeAndSortJobs(catPosts, prev));
        }
      }).catch(() => {});
    } else if (!isCacheFresh) {
      // 2. Fetch fresh live jobs from /api/jobs for ALL browsers
      fetch('/api/jobs')
        .then(res => res.ok ? res.json() : Promise.reject())
        .then(freshPosts => {
          if (active && Array.isArray(freshPosts) && freshPosts.length > 0) {
            try {
              localStorage.setItem('careerdiary_live_jobs', JSON.stringify(freshPosts));
              localStorage.setItem('careerdiary_live_jobs_ts', String(Date.now()));
              sessionStorage.setItem('careerdiary_live_jobs', JSON.stringify(freshPosts));
            } catch (_) {}
            const catPosts = getJobsForCategory(freshPosts, categoryKey);
            setJobs(prev => mergeAndSortJobs(catPosts, prev));
          }
        })
        .catch(() => {
          fetchFirestoreJobsOnce(false).then(freshPosts => {
            if (active && Array.isArray(freshPosts) && freshPosts.length > 0) {
              try {
                localStorage.setItem('careerdiary_live_jobs', JSON.stringify(freshPosts));
                localStorage.setItem('careerdiary_live_jobs_ts', String(Date.now()));
                sessionStorage.setItem('careerdiary_live_jobs', JSON.stringify(freshPosts));
              } catch (_) {}
              const catPosts = getJobsForCategory(freshPosts, categoryKey);
              setJobs(prev => mergeAndSortJobs(catPosts, prev));
            }
          }).catch(() => {});
        });
    }

    return () => {
      active = false;
    };
  }, [categoryKey]);

  const filteredJobs = jobs.filter((job) => {
    if (!job || !job.title) return false;
    if (job.status === 'Draft' || job.status === 'draft') return false;
    if (searchQuery.trim()) {
      return job.title.toLowerCase().includes(searchQuery.trim().toLowerCase());
    }
    return true;
  });

  return (
    <div className="app-root">
      {/* Sidebar Ads for Desktop */}
      <div className="side-ad-container side-ad-left">
        <SidebarAd
          slot="1202522135"
          format="vertical"
          responsive="false"
          eager={true}
          style={{ maxWidth: '160px', margin: 0 }}
          insStyle={{ width: '160px', height: '600px', minHeight: '600px' }}
        />
      </div>
      <div className="side-ad-container side-ad-right">
        <SidebarAd
          slot="7208581106"
          format="vertical"
          responsive="false"
          eager={true}
          style={{ maxWidth: '160px', margin: 0 }}
          insStyle={{ width: '160px', height: '600px', minHeight: '600px' }}
        />
      </div>

      <Header
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        onResetFilters={() => setSearchQuery('')}
      />
      <Navbar
        currentCategory={categoryKey}
        onNavigate={(path) => {
          window.location.href = path;
        }}
      />
      <main className="main-content container" style={{ minHeight: '650px', paddingTop: '16px' }}>
        <div style={{ textAlign: 'center', marginBottom: '16px' }}>
          <h1 style={{ fontFamily: 'Outfit, sans-serif', color: '#1e293b', fontSize: '1.6rem', fontWeight: 800 }}>
            {title}
          </h1>
          {subtitle && (
            <p style={{ color: '#64748b', fontSize: '0.9rem', marginTop: '4px' }}>{subtitle}</p>
          )}
        </div>

        <div style={{ margin: '12px 0' }}>
          <Dis2Ad label="ADVERTISEMENT" eager={true} />
        </div>

        <JobColumnsGrid
          jobs={filteredJobs}
          currentCategory={categoryKey}
          searchQuery={searchQuery}
          onSelectJob={(id) => {
            const j = jobs.find(x => x.id === id) || initialJobs.find(x => x.id === id);
            if (j) window.location.href = getJobUrl(j);
          }}
          onNavigateCategory={(cat, slug) => {
            if (slug) window.location.href = slug;
          }}
        />

        {/* Single Clean AdSense Bottom Display Ad (Ds3) */}
        <div style={{ margin: '24px 0' }}>
          <Ds3Ad label="ADVERTISEMENT" />
        </div>
      </main>
      <Footer />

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
