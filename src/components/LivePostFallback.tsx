'use client';

import React, { useEffect, useState } from 'react';
import Header from './Header';
import Navbar from './Navbar';
import Footer from './Footer';
import JobDetailWrapper from './JobDetailWrapper';
import CurrentAffairsQuizClient from './CurrentAffairsQuizClient';
import PyqQuizClient from './PyqQuizClient';
import StudyQuizPage from '../views/StudyQuizPage';
import {
  cleanJobId,
  fetchFirestoreJobById,
  fetchCurrentAffairsBySlug,
  fetchCurrentAffairsOnce,
  fetchPyqBySlug,
  fetchPyqOnce,
  fetchTestSeriesBySlug,
  fetchTestSeriesOnce,
} from '../firebase';

type FallbackKind = 'job' | 'current-affairs' | 'pyq' | 'test-series';

function compactClientJob(job: any, slug: string) {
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
  if (out.notificationPdfData || out.pdfData || out.officialPdfData) {
    out.hasPdfData = true;
    delete out.notificationPdfData;
    delete out.pdfData;
    delete out.officialPdfData;
  }
  if (typeof out.faqImage === 'string' && out.faqImage.startsWith('data:image/') && out.faqImage.length > 4096) {
    const safeSlug = cleanJobId(out.slug || out.id || slug);
    if (safeSlug) out.faqImage = `/api/post-image/${encodeURIComponent(safeSlug)}`;
  }
  return out;
}

export default function LivePostFallback({ kind }: { kind: FallbackKind }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'not-found'>('loading');
  const [slug, setSlug] = useState('');
  const [jobData, setJobData] = useState<any>(null);
  const [allJobs, setAllJobs] = useState<any[]>([]);
  const [quizPost, setQuizPost] = useState<any>(null);
  const [relatedPosts, setRelatedPosts] = useState<any[]>([]);
  const [initialMode, setInitialMode] = useState<'hub' | 'study' | 'test'>('study');
  const [search, setSearch] = useState('');

  useEffect(() => {
    let active = true;
    const rawPath = window.location.pathname.replace(/\/+$/, '');
    const parts = rawPath.split('/').filter(Boolean);
    const params = new URLSearchParams(window.location.search);
    const modeParam = params.get('mode');

    const load = async () => {
      try {
        if (kind === 'job') {
          const rawSlug = decodeURIComponent(parts[parts.length - 1] || '');
          const clean = cleanJobId(rawSlug);
          if (!clean) {
            if (active) setStatus('not-found');
            return;
          }
          if (active) setSlug(rawSlug);

          const [doc, recent] = await Promise.all([
            fetchFirestoreJobById(clean, 'jobs', false),
            fetch('/api/jobs')
              .then((r) => (r.ok ? r.json() : []))
              .catch(() => []),
          ]);
          if (!active) return;
          if (!doc || doc.status === 'Draft' || doc.status === 'draft') {
            setStatus('not-found');
            return;
          }
          setJobData(compactClientJob(doc, rawSlug));
          setAllJobs(Array.isArray(recent) ? recent.slice(0, 15) : []);
          setStatus('ready');
          return;
        }

        if (kind === 'current-affairs') {
          const rawSlug = decodeURIComponent(parts[parts.length - 1] || '');
          if (!rawSlug) {
            if (active) setStatus('not-found');
            return;
          }
          if (active) setSlug(rawSlug);
          const [post, list] = await Promise.all([
            fetchCurrentAffairsBySlug(rawSlug),
            fetch('/api/current-affairs')
              .then((r) => (r.ok ? r.json() : []))
              .catch(() => fetchCurrentAffairsOnce(false).catch(() => [])),
          ]);
          if (!active) return;
          if (!post || post.status === 'Draft' || post.status === 'draft') {
            setStatus('not-found');
            return;
          }
          const safeSlug = post.slug || post.id;
          const related = (Array.isArray(list) ? list : [])
            .filter((p: any) => p && (p.slug || p.id) !== safeSlug && p.status !== 'Draft')
            .slice(0, 4);
          setQuizPost(post);
          setRelatedPosts(related);
          setStatus('ready');
          return;
        }

        if (kind === 'pyq') {
          const rawSlug = decodeURIComponent(parts[parts.length - 1] || '');
          if (!rawSlug) {
            if (active) setStatus('not-found');
            return;
          }
          if (active) setSlug(rawSlug);
          const [post, list] = await Promise.all([
            fetchPyqBySlug(rawSlug),
            fetch('/api/pyq')
              .then((r) => (r.ok ? r.json() : []))
              .catch(() => fetchPyqOnce(false).catch(() => [])),
          ]);
          if (!active) return;
          if (!post || post.status === 'Draft' || post.status === 'draft') {
            setStatus('not-found');
            return;
          }
          const safeSlug = post.slug || post.id;
          const related = (Array.isArray(list) ? list : [])
            .filter((p: any) => p && (p.slug || p.id) !== safeSlug && p.status !== 'Draft')
            .slice(0, 4);
          setQuizPost(post);
          setRelatedPosts(related);
          setStatus('ready');
          return;
        }

        if (kind === 'test-series') {
          const exam = decodeURIComponent(parts[1] || '');
          const setParam = decodeURIComponent(parts[2] || '');
          if (!exam) {
            if (active) setStatus('not-found');
            return;
          }
          const cleanExam = exam.toLowerCase().trim().replace(/_/g, '-');
          const cleanSet = setParam.toLowerCase().trim().replace(/[-_]/g, '');
          const resolvedMode: 'hub' | 'study' | 'test' = setParam
            ? (modeParam === 'test' ? 'test' : 'study')
            : (modeParam === 'test' ? 'test' : modeParam === 'study' ? 'study' : 'hub');
          if (active) {
            setSlug(setParam || exam);
            setInitialMode(resolvedMode);
          }

          const allDynamic = await fetchTestSeriesOnce(false).catch(() => []);
          let match: any = null;
          if (setParam) {
            match = (allDynamic || []).find((s: any) => {
              const sExam = String(s.examSlug || s.exam || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');
              const sSet = String(s.setSlug || s.set || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');
              const sSlug = String(s.slug || s.id || '').toLowerCase().trim();
              return (
                (sExam === cleanExam && sSet === cleanSet) ||
                (sExam === cleanExam && (cleanSet.endsWith(sSet) || sSet.endsWith(cleanSet))) ||
                ((sExam.includes(cleanExam) || cleanExam.includes(sExam)) && (sSet === cleanSet || cleanSet.includes(sSet))) ||
                sSlug === cleanSet ||
                sSlug === `${cleanExam}-${cleanSet}` ||
                sSlug === setParam.toLowerCase().trim()
              );
            });
            if (!match) {
              match =
                (await fetchTestSeriesBySlug(setParam)) ||
                (await fetchTestSeriesBySlug(`${cleanExam}-${cleanSet}`)) ||
                (await fetchTestSeriesBySlug(exam));
            }
            if (match && (!Array.isArray(match.questions) || match.questions.length <= 3 || match.isChunked)) {
              const full =
                (await fetchTestSeriesBySlug(match.slug || match.id)) ||
                (await fetchTestSeriesBySlug(setParam)) ||
                (await fetchTestSeriesBySlug(`${cleanExam}-${cleanSet}`));
              if (full && Array.isArray(full.questions) && full.questions.length > 0) {
                match = { ...match, ...full };
              }
            }
          } else {
            match = (allDynamic || []).find((s: any) => {
              const sExam = String(s.examSlug || s.exam || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');
              return sExam === cleanExam;
            });
          }

          if (!active) return;
          if (!match) {
            setStatus('not-found');
            return;
          }
          setQuizPost(match);
          setStatus('ready');
        }
      } catch {
        if (active) setStatus('not-found');
      }
    };

    load();
    return () => {
      active = false;
    };
  }, [kind]);

  if (status === 'ready') {
    if (kind === 'job' && jobData) {
      return <JobDetailWrapper job={jobData} allJobs={allJobs} slug={slug} />;
    }
    if (kind === 'current-affairs' && quizPost) {
      return <CurrentAffairsQuizClient post={quizPost} relatedPosts={relatedPosts} />;
    }
    if (kind === 'pyq' && quizPost) {
      return <PyqQuizClient post={quizPost} relatedPosts={relatedPosts} />;
    }
    if (kind === 'test-series' && quizPost) {
      return (
        <StudyQuizPage
          initialSlug={quizPost.slug || quizPost.id || slug}
          initialSet={quizPost}
          initialMode={initialMode}
        />
      );
    }
  }

  return (
    <div className="app-root">
      <Header
        searchQuery={search}
        setSearchQuery={setSearch}
        onResetFilters={() => {
          window.location.href = '/';
        }}
      />
      <Navbar
        onNavigate={(path: string) => {
          window.location.href = path;
        }}
      />
      <main className="main-content container" style={{ minHeight: '520px', padding: '56px 20px', textAlign: 'center' }}>
        {status === 'loading' ? (
          <div style={{ maxWidth: '520px', margin: '0 auto', background: '#fff', borderRadius: '12px', padding: '40px 24px', border: '1px solid #e2e8f0', boxShadow: '0 4px 16px rgba(0,0,0,0.05)' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                border: '4px solid #e2e8f0',
                borderTopColor: '#d81b60',
                borderRadius: '50%',
                margin: '0 auto 16px',
                animation: 'cdSpin 0.8s linear infinite',
              }}
            />
            <p style={{ color: '#475569', fontSize: '1rem', fontWeight: 600, margin: 0 }}>
              Loading latest update...
            </p>
            <style>{`@keyframes cdSpin { to { transform: rotate(360deg); } }`}</style>
          </div>
        ) : (
          <div style={{ maxWidth: '560px', margin: '0 auto', background: '#fff', borderRadius: '12px', padding: '40px 24px', border: '1px solid #e2e8f0', boxShadow: '0 4px 16px rgba(0,0,0,0.05)' }}>
            <h1 style={{ fontFamily: 'Outfit, sans-serif', color: '#1e293b', fontSize: '1.8rem', fontWeight: 800, marginBottom: '10px' }}>
              Post Not Found
            </h1>
            <p style={{ color: '#64748b', lineHeight: 1.6, marginBottom: '22px' }}>
              Yeh notification abhi available nahi hai ya remove kar diya gaya hai.
            </p>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
              <a href="/" style={{ background: '#d81b60', color: '#fff', padding: '10px 20px', borderRadius: '8px', textDecoration: 'none', fontWeight: 600 }}>
                Back to Home
              </a>
              <a href="/latest-jobs" style={{ background: '#f1f5f9', color: '#334155', padding: '10px 20px', borderRadius: '8px', textDecoration: 'none', fontWeight: 600 }}>
                Latest Jobs
              </a>
            </div>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
