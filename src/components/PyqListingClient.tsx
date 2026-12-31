'use client';

import React, { useState, useEffect } from 'react';
import Header from './Header';
import Navbar from './Navbar';
import Footer from './Footer';
import { DisplayAd, SquareAd } from './AdSenseBanner';
import { fetchPyqOnce, fetchExamFiltersOnce, cleanJobId } from '../firebase';
import { formatQuizMark, resolveQuizPattern } from '../utils/quizPattern';
import ExamFilterBar from './ExamFilterBar';
import {
  DEFAULT_EXAM_FILTERS,
  buildExamFilterOptions,
  matchesExamFilter,
  loadCachedExamFilters,
  saveCachedExamFilters,
  parseExamFilterList,
  EXAM_FILTERS_TS_KEY
} from '../utils/examFilters';
import {
  Calendar, BookOpen, ArrowRight, Sparkles,
  CheckCircle2, Clock, Flame, Tag, HelpCircle, Award, Send, GraduationCap
} from 'lucide-react';

interface PyqPost {
  id: string;
  slug: string;
  title: string;
  exam?: string;
  year?: string;
  shift?: string;
  date?: string;
  postDate?: string;
  category?: string;
  description?: string;
  status?: string;
  views?: number;
  totalQuestions?: number;
  durationMinutes?: number;
  tags?: string[];
  questions?: any[];
  content?: string;
  updatedAt?: string;
  marksPerQuestion?: number;
  negativeMarks?: number;
  optionCount?: number;
  requireFifthOptionForSkip?: boolean;
  unattemptedOption?: string;
  unattemptedOptionLabel?: string;
  unattemptedNegativeMarks?: number;
}

export default function PyqListingClient({ initialPosts = [] }: { initialPosts: PyqPost[] }) {
  const [posts, setPosts] = useState<PyqPost[]>(initialPosts);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedExam, setSelectedExam] = useState('ALL');
  const [selectedYear, setSelectedYear] = useState('ALL');
  const [customExams, setCustomExams] = useState<string[]>(DEFAULT_EXAM_FILTERS);

  useEffect(() => {
    let active = true;

    const mergePyqLists = (incoming: PyqPost[], existing: PyqPost[]) => {
      const seen = new Set<string>();
      const out: PyqPost[] = [];
      for (const list of [incoming, existing]) {
        for (const item of list || []) {
          if (!item) continue;
          const key = cleanJobId(item.id || item.slug || item.title || '');
          if (!key || seen.has(key)) continue;
          seen.add(key);
          out.push(item);
        }
      }
      return out;
    };

    try {
      const cached = localStorage.getItem('careerdiary_pyq') || sessionStorage.getItem('careerdiary_pyq');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setPosts(prev => mergePyqLists(parsed, prev));
        }
      }
    } catch (_) {}

    const isAdminUser = typeof window !== 'undefined' && (
      localStorage.getItem('career_diary_admin') === 'true' ||
      window.location.search.includes('admin')
    );

    const lastFetch = Number(localStorage.getItem('careerdiary_pyq_ts') || 0);
    const isCacheFresh = (Date.now() - lastFetch) < 300000;

    const saveCache = (items: PyqPost[]) => {
      try {
        localStorage.setItem('careerdiary_pyq', JSON.stringify(items));
        localStorage.setItem('careerdiary_pyq_ts', String(Date.now()));
        sessionStorage.setItem('careerdiary_pyq', JSON.stringify(items));
      } catch (_) {}
    };

    if (isAdminUser) {
      fetchPyqOnce(true).then(fresh => {
        if (active && Array.isArray(fresh) && fresh.length > 0) {
          saveCache(fresh);
          setPosts(prev => mergePyqLists(fresh, prev));
        }
      }).catch(() => {});
    } else if (!isCacheFresh) {
      fetch('/api/pyq')
        .then(res => res.ok ? res.json() : Promise.reject())
        .then(fresh => {
          if (active && Array.isArray(fresh) && fresh.length > 0) {
            saveCache(fresh);
            setPosts(prev => mergePyqLists(fresh, prev));
          }
        })
        .catch(() => {
          fetchPyqOnce(false).then(fresh => {
            if (active && Array.isArray(fresh) && fresh.length > 0) {
              saveCache(fresh);
              setPosts(prev => mergePyqLists(fresh, prev));
            }
          }).catch(() => {});
        });
    }

    const cachedExams = loadCachedExamFilters();
    if (cachedExams && cachedExams.length > 0) {
      setCustomExams(cachedExams);
    }
    const lastExamFetch = Number(localStorage.getItem(EXAM_FILTERS_TS_KEY) || 0);
    if (isAdminUser) {
      fetchExamFiltersOnce(true).then(fresh => {
        const cleaned = parseExamFilterList(fresh);
        if (active && cleaned.length > 0) {
          saveCachedExamFilters(cleaned);
          setCustomExams(cleaned);
        }
      }).catch(() => {});
    } else if (Date.now() - lastExamFetch >= 300000 || !cachedExams) {
      fetch('/api/exam-filters')
        .then(res => res.ok ? res.json() : Promise.reject())
        .then(fresh => {
          const cleaned = parseExamFilterList(fresh);
          if (active && cleaned.length > 0) {
            saveCachedExamFilters(cleaned);
            setCustomExams(cleaned);
          }
        })
        .catch(() => {
          fetchExamFiltersOnce(false).then(fresh => {
            const cleaned = parseExamFilterList(fresh);
            if (active && cleaned.length > 0) {
              saveCachedExamFilters(cleaned);
              setCustomExams(cleaned);
            }
          }).catch(() => {});
        });
    }

    return () => {
      active = false;
    };
  }, []);

  const exams = React.useMemo(
    () => buildExamFilterOptions(customExams, posts),
    [customExams, posts]
  );
  const years = ['ALL', '2024', '2023', '2022', '2021'];

  const filteredPosts = posts.filter((post) => {
    if (!post || post.status === 'Draft') return false;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (post.title && post.title.toLowerCase().includes(q)) ||
      (post.description && post.description.toLowerCase().includes(q)) ||
      (post.exam && post.exam.toLowerCase().includes(q)) ||
      (post.category && post.category.toLowerCase().includes(q)) ||
      (post.date && post.date.toLowerCase().includes(q)) ||
      (post.year && String(post.year).toLowerCase().includes(q)) ||
      (Array.isArray(post.tags) && post.tags.some(t => String(t).toLowerCase().includes(q)));

    const matchesExam = matchesExamFilter(post, selectedExam);

    const matchesYear =
      selectedYear === 'ALL' ||
      (post.year && String(post.year) === selectedYear) ||
      (post.title && post.title.includes(selectedYear));

    return matchesSearch && matchesExam && matchesYear;
  });

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', backgroundColor: '#f8fafc' }}>
      <Header />
      <Navbar currentCategory="PYQ" />

      {/* Main Container */}
      <main style={{ flex: 1, maxWidth: '1240px', width: '100%', margin: '0 auto', padding: '16px 16px 40px' }}>
        {/* Breadcrumb Navigation */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem', color: '#64748b', marginBottom: '16px' }}>
          <a href="/" style={{ color: '#2563eb', textDecoration: 'none' }}>Home</a>
          <span>/</span>
          <span style={{ color: '#0f172a', fontWeight: 600 }}>Previous Year Questions (PYQ)</span>
        </div>

        {/* Top AdSense Display Ad */}
        <div style={{ marginBottom: '20px' }}>
          <DisplayAd label="ADVERTISEMENT" />
        </div>

        {/* Hero Section */}
        <div
          style={{
            background: 'linear-gradient(135deg, #064e3b 0%, #047857 50%, #059669 100%)',
            borderRadius: '16px',
            padding: '28px 24px',
            color: '#ffffff',
            boxShadow: '0 8px 24px rgba(4, 120, 87, 0.25)',
            marginBottom: '24px',
            position: 'relative',
            overflow: 'hidden'
          }}
        >
          <div style={{ position: 'relative', zIndex: 2 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(255, 255, 255, 0.15)', backdropFilter: 'blur(8px)', padding: '4px 12px', borderRadius: '20px', fontSize: '0.8rem', fontWeight: 700, color: '#fef08a', marginBottom: '12px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              <Flame size={14} color="#f59e0b" /> Official Solved Papers & Mock Tests
            </div>
            <h1 style={{ fontFamily: 'Outfit, sans-serif', fontSize: 'clamp(1.5rem, 4vw, 2.2rem)', fontWeight: 800, margin: '0 0 10px 0', lineHeight: 1.25 }}>
              Previous Year Question Papers (PYQ) – Real Exam Mock Tests
            </h1>
            <p style={{ margin: 0, fontSize: 'clamp(0.9rem, 2.5vw, 1.05rem)', color: '#d1fae5', maxWidth: '850px', lineHeight: 1.6 }}>
              BSSC CGL, SSC CGL, Railway RRB NTPC, Group D, Bihar Police, SSC GD तथा अन्य सरकारी भर्ती परीक्षाओं के पिछले वर्षों के वास्तविक प्रश्न पत्रों का ऑनलाइन मॉक टेस्ट हल सहित। टाइमर के साथ रियल एग्जाम जैसा अनुभव प्राप्त करें।
            </p>
          </div>
        </div>

        {/* Search & Exam Filter Bar */}
        <ExamFilterBar
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder="Search by exam name (e.g. BPSC, BSSC CGL, SSC CGL, RRB NTPC, Bihar Police, 2024)..."
          exams={exams}
          selectedExam={selectedExam}
          onSelectExam={setSelectedExam}
          accentColor="#059669"
          label="EXAM:"
        />

        {/* Content Layout: Posts Grid + Sidebar */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr minmax(0, 320px)', gap: '24px' }} className="pyq-layout-grid">
          {/* Left Column: Posts List */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                {selectedExam === 'ALL' ? 'All Previous Year Papers' : `${selectedExam} Solved Papers`} ({filteredPosts.length})
              </h2>
              <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
                Instant explanations & CBT test available
              </span>
            </div>

            {filteredPosts.length === 0 ? (
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: '14px',
                  padding: '40px 20px',
                  textAlign: 'center',
                  border: '1px solid #e2e8f0'
                }}
              >
                <GraduationCap size={48} style={{ color: '#94a3b8', margin: '0 auto 12px' }} />
                <h3 style={{ margin: '0 0 6px 0', fontSize: '1.1rem', color: '#1e293b' }}>No PYQ papers found</h3>
                <p style={{ margin: 0, color: '#64748b', fontSize: '0.9rem' }}>
                  Try adjusting your search terms or exam filter.
                </p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {filteredPosts.map((post, index) => {
                  const slug = post.slug || post.id;
                  const totalQ = post.totalQuestions || (Array.isArray(post.questions) ? post.questions.length : 50);
                  const duration = post.durationMinutes || 30;
                  const postMarks = post.marksPerQuestion !== undefined && post.marksPerQuestion !== null ? Number(post.marksPerQuestion) : 1;
                  const postNeg = post.negativeMarks !== undefined && post.negativeMarks !== null ? Math.abs(Number(post.negativeMarks)) : 0.25;
                  const postPattern = resolveQuizPattern({ ...post, negativeMarks: postNeg }, post.questions);

                  return (
                    <React.Fragment key={post.id || slug}>
                      <div
                        style={{
                          background: '#ffffff',
                          borderRadius: '14px',
                          border: '1.5px solid #e2e8f0',
                          padding: '20px 22px',
                          boxShadow: '0 2px 6px rgba(0,0,0,0.03)',
                          transition: 'all 0.2s ease',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '12px'
                        }}
                      >
                        {/* Header Badges */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span
                              style={{
                                background: '#ecfdf5',
                                color: '#047857',
                                fontSize: '0.75rem',
                                fontWeight: 800,
                                padding: '3px 10px',
                                borderRadius: '6px',
                                border: '1px solid #a7f3d0'
                              }}
                            >
                              {post.exam || post.category || 'PYQ Solved'}
                            </span>
                            {post.year && (
                              <span
                                style={{
                                  background: '#fef3c7',
                                  color: '#b45309',
                                  fontSize: '0.75rem',
                                  fontWeight: 800,
                                  padding: '3px 8px',
                                  borderRadius: '6px'
                                }}
                              >
                                {post.year} {post.shift ? `• ${post.shift}` : ''}
                              </span>
                            )}
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', color: '#64748b' }}>
                            <Calendar size={13} />
                            <span>{post.date || (post.postDate ? post.postDate.split('|')[0].trim() : '')}</span>
                          </div>
                        </div>

                        {/* Title */}
                        <a
                          href={`/pyq/${slug}`}
                          style={{
                            textDecoration: 'none',
                            color: '#0f172a',
                            fontSize: '1.18rem',
                            fontWeight: 800,
                            lineHeight: 1.4
                          }}
                        >
                          {post.title}
                        </a>

                        {/* Description */}
                        {post.description && (
                          <p style={{ margin: 0, color: '#475569', fontSize: '0.92rem', lineHeight: 1.55 }}>
                            {post.description}
                          </p>
                        )}

                        {/* Metadata row */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', fontSize: '0.82rem', color: '#64748b', flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                            <HelpCircle size={14} color="#059669" />
                            <span><strong>{totalQ}</strong> MCQs Questions</span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                            <Clock size={14} color="#0284c7" />
                            <span><strong>{duration}</strong> Minutes Timer</span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                            <Award size={14} color="#d97706" />
                            <span>+{formatQuizMark(postMarks)} / -{formatQuizMark(postNeg)}</span>
                          </div>
                          {postPattern.requireFifthOptionForSkip ? (
                            <span
                              style={{
                                background: '#fff7ed',
                                color: '#c2410c',
                                border: '1px solid #fdba74',
                                fontSize: '0.73rem',
                                fontWeight: 800,
                                padding: '2px 8px',
                                borderRadius: '6px'
                              }}
                            >
                              5 Options ({postPattern.unattemptedOption} = Not Attempted • Blank: -{formatQuizMark(postPattern.unattemptedNegativeMarks)})
                            </span>
                          ) : postPattern.hasFifthOption ? (
                            <span
                              style={{
                                background: '#eff6ff',
                                color: '#1d4ed8',
                                border: '1px solid #bfdbfe',
                                fontSize: '0.73rem',
                                fontWeight: 700,
                                padding: '2px 8px',
                                borderRadius: '6px'
                              }}
                            >
                              5 Options (A–E)
                            </span>
                          ) : null}
                        </div>

                        {/* Action Buttons */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', paddingTop: '10px', borderTop: '1px solid #f1f5f9' }}>
                          <a
                            href={`/pyq/${slug}?mode=test`}
                            style={{
                              background: '#047857',
                              color: '#ffffff',
                              padding: '9px 18px',
                              borderRadius: '8px',
                              fontSize: '0.88rem',
                              fontWeight: 800,
                              textDecoration: 'none',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              boxShadow: '0 2px 6px rgba(4, 120, 87, 0.25)'
                            }}
                          >
                            🚀 Start CBT Mock Test
                          </a>
                          <a
                            href={`/pyq/${slug}?mode=study`}
                            style={{
                              background: '#f0fdf4',
                              color: '#047857',
                              border: '1.5px solid #a7f3d0',
                              padding: '8px 16px',
                              borderRadius: '8px',
                              fontSize: '0.88rem',
                              fontWeight: 700,
                              textDecoration: 'none',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px'
                            }}
                          >
                            💡 Study Mode (Solutions)
                          </a>
                        </div>
                      </div>

                      {/* Clean In-feed Display Ad every 3 posts (Dis2 / Ds3) */}
                      {(index + 1) % 3 === 0 && index !== filteredPosts.length - 1 && (
                        <div style={{ margin: '6px 0' }}>
                          <DisplayAd
                            slot={Math.floor(index / 3) % 2 === 0 ? '7208581106' : '6233897431'}
                            label="ADVERTISEMENT"
                          />
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Column: Sidebar */}
          <aside style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {/* Telegram Channel CTA Box */}
            <div
              style={{
                background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 100%)',
                color: '#ffffff',
                borderRadius: '14px',
                padding: '20px',
                boxShadow: '0 4px 14px rgba(30, 27, 75, 0.25)',
                border: '1px solid #4338ca'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#fbbf24', fontSize: '0.8rem', fontWeight: 800, textTransform: 'uppercase', marginBottom: '8px' }}>
                <Flame size={16} /> Free PDF & Updates
              </div>
              <h3 style={{ margin: '0 0 8px 0', fontSize: '1.1rem', fontWeight: 700 }}>
                Join Career Diary Telegram
              </h3>
              <p style={{ margin: '0 0 16px 0', fontSize: '0.88rem', color: '#e0e7ff', lineHeight: 1.5 }}>
                Get daily solved previous year papers, Sarkari job notifications, and answer keys directly on Telegram.
              </p>
              <a
                href="https://telegram.me/careerdiary"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  width: '100%',
                  background: '#2563eb',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '0.88rem',
                  padding: '10px 16px',
                  borderRadius: '8px',
                  textDecoration: 'none',
                  boxSizing: 'border-box'
                }}
              >
                <Send size={15} /> Join Telegram Channel
              </a>
            </div>

            {/* Sidebar Square Ad (auto-collapses cleanly when unfilled) */}
            <SquareAd slot="6233897431" label="ADVERTISEMENT" style={{ margin: '0 auto' }} />

            {/* Quick Navigation Box */}
            <div
              style={{
                background: '#ffffff',
                borderRadius: '14px',
                border: '1px solid #e2e8f0',
                padding: '18px 20px',
                boxShadow: '0 2px 6px rgba(0,0,0,0.03)'
              }}
            >
              <h3 style={{ margin: '0 0 12px 0', fontSize: '0.95rem', fontWeight: 700, color: '#0f172a' }}>
                Popular Practice Sections
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <a
                  href="/test-series"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '9px 12px',
                    borderRadius: '8px',
                    background: '#f8fafc',
                    textDecoration: 'none',
                    color: '#334155',
                    fontSize: '0.88rem',
                    fontWeight: 600,
                    border: '1px solid #f1f5f9'
                  }}
                >
                  <span>📝 Full Mock Test Series</span>
                  <ArrowRight size={14} color="#94a3b8" />
                </a>
                <a
                  href="/current-affairs"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '9px 12px',
                    borderRadius: '8px',
                    background: '#f8fafc',
                    textDecoration: 'none',
                    color: '#334155',
                    fontSize: '0.88rem',
                    fontWeight: 600,
                    border: '1px solid #f1f5f9'
                  }}
                >
                  <span>🔥 Daily Current Affairs Quiz</span>
                  <ArrowRight size={14} color="#94a3b8" />
                </a>
              </div>
            </div>
          </aside>
        </div>
      </main>

      <Footer />
    </div>
  );
}
