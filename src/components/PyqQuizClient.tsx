'use client';

import React, { useState, useEffect, useRef, useSyncExternalStore } from 'react';
import Link from 'next/link';
import Header from './Header';
import Navbar from './Navbar';
import Footer from './Footer';
import { DisplayAd, Dis2Ad, SquareAd } from './AdSenseBanner';
import { CAQuestion } from '../data/currentAffairs50Questions';
import { extractQuestionsFromContent } from '../data/questionExtractor';
import { fetchPyqBySlug } from '../firebase';
import {
  useQuizBilingual,
  VisibleQuestionTranslator,
  QuizLanguageToggle,
  LocalizedQuizText,
  renderLocalizedQuizOption,
  QuizResultReviewSection,
  QuizResultReviewTab
} from './QuizBilingualSupport';
import {
  DEFAULT_FIFTH_OPTION_KEY,
  resolveQuizPattern,
  normalizeOptionKey,
  normalizeOptionsMapWithFifth,
  ensureFifthOptionOnQuestion,
  evaluateQuestionAttempt,
  calculateQuizScoreBreakdown,
  parseQuizMarkValue,
  formatQuizMarkRule,
  isOptionSafeSkip
} from '../utils/quizPattern';
import { getCurrentYearIST } from '../utils/year';
import {
  Clock, CheckCircle2, XCircle, Award, RotateCcw, ArrowRight, ArrowLeft,
  Bookmark, Flag, HelpCircle, Check, Eye, EyeOff, Trophy, AlertTriangle,
  Flame, BookOpen, Share2, MessageCircle, Send, Copy, Calendar, Tag, User, GraduationCap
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
  content?: string;
  questions?: CAQuestion[];
  durationMinutes?: number;
  marksPerQuestion?: number;
  negativeMarks?: number;
  optionCount?: number;
  requireFifthOptionForSkip?: boolean;
  unattemptedOption?: string;
  unattemptedOptionLabel?: string;
  unattemptedNegativeMarks?: number;
  totalQuestions?: number;
  isChunked?: boolean;
  chunkCount?: number;
  topicsSummary?: { [topic: string]: number };
}

function getQuestionImages(q: CAQuestion): string[] {
  if (Array.isArray(q.images) && q.images.length > 0) return q.images.filter(Boolean);
  if (q.image && String(q.image).trim()) return [String(q.image).trim()];
  return [];
}

function getSolutionImages(q: CAQuestion): string[] {
  if (Array.isArray(q.explanation_images) && q.explanation_images.length > 0) return q.explanation_images.filter(Boolean);
  if (q.explanation_image && String(q.explanation_image).trim()) return [String(q.explanation_image).trim()];
  return [];
}

function renderOptionContent(text: string) {
  if (!text) return '';
  const trimmed = String(text).trim();
  const imgTagMatch = trimmed.match(/<img[^>]+src=["']([^"']+)["'][^>]*>/i);
  if (imgTagMatch) {
    const remainingText = trimmed.replace(/<img[^>]*>/gi, '').trim();
    return (
      <span style={{ display: 'inline-flex', flexDirection: 'column', gap: '4px' }}>
        <img src={imgTagMatch[1]} alt="Option" style={{ maxHeight: '110px', maxWidth: '100%', objectFit: 'contain', borderRadius: '4px' }} />
        {remainingText && <span>{remainingText}</span>}
      </span>
    );
  }
  if (/^data:image\//i.test(trimmed) || /^https?:\/\/.*\.(?:png|jpg|jpeg|gif|webp|svg)(\?.*)?$/i.test(trimmed)) {
    return <img src={trimmed} alt="Option" style={{ maxHeight: '110px', maxWidth: '100%', objectFit: 'contain', borderRadius: '4px' }} />;
  }
  return text;
}

function formatMark(n: number): string {
  return Number.isInteger(n) ? `${n}.00` : String(Number(n.toFixed(2)));
}

const subscribeToHistory = (callback: () => void) => {
  window.addEventListener('popstate', callback);
  return () => window.removeEventListener('popstate', callback);
};
const getPyqUrlModeSnapshot = (): 'test' | 'study' | null => {
  const m = new URLSearchParams(window.location.search).get('mode');
  return m === 'study' || m === 'test' ? m : null;
};
const getServerModeSnapshot = () => null;

export default function PyqQuizClient({
  post,
  relatedPosts = []
}: {
  post: PyqPost;
  relatedPosts?: any[];
}) {
  const [fetchedDoc, setFetchedDoc] = useState<{ key: string; data: PyqPost } | null>(null);
  const postKey = `${post?.id || ''}:${post?.slug || ''}:${Array.isArray(post?.questions) ? post.questions.length : 0}:${post?.isChunked ? 1 : 0}`;
  const hasFetchedFull = fetchedDoc?.key === postKey;
  const slugOrId = post?.slug || post?.id;
  const needsFullFetch =
    !hasFetchedFull &&
    Boolean(slugOrId) &&
    (Boolean(post?.isChunked) ||
      (typeof post?.totalQuestions === 'number' &&
        post.totalQuestions > 3 &&
        Array.isArray(post.questions) &&
        post.questions.length <= 3));

  const activePost: PyqPost =
    hasFetchedFull && fetchedDoc
      ? {
          ...post,
          ...fetchedDoc.data,
          questions:
            Array.isArray(fetchedDoc.data.questions) && fetchedDoc.data.questions.length > 0
              ? fetchedDoc.data.questions
              : post.questions
        }
      : post;

  // Safety net: if post was chunked or only preview slice arrived, reassemble full paper from Firestore
  useEffect(() => {
    if (!needsFullFetch || !slugOrId) return;

    let cancelled = false;
    fetchPyqBySlug(slugOrId)
      .then((fullDoc) => {
        if (!cancelled && fullDoc) {
          setFetchedDoc({ key: postKey, data: fullDoc });
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [needsFullFetch, slugOrId, postKey]);

  const baseQuestions: CAQuestion[] = React.useMemo(() => {
    if (Array.isArray(activePost.questions) && activePost.questions.length > 0) {
      return activePost.questions.map((q: any, idx: number) => {
        const normOpts = normalizeOptionsMapWithFifth(q.options);
        const correctAns = normalizeOptionKey(q.correct_answer ?? q.correct_option ?? q.correct ?? 'A', 'A');

        const qItem: CAQuestion = {
          ...q,
          id: q.id !== undefined && q.id !== null && String(q.id).trim() !== '' ? String(q.id) : String(idx + 1),
          options: normOpts,
          correct_answer: correctAns,
          solution: q.solution || q.explanation || ''
        };
        if (q.question_en || q.questionEn) qItem.question_en = String(q.question_en || q.questionEn);
        if (q.question_hi || q.questionHi) qItem.question_hi = String(q.question_hi || q.questionHi);
        if (q.options_en || q.optionsEn) qItem.options_en = q.options_en || q.optionsEn;
        if (q.options_hi || q.optionsHi) qItem.options_hi = q.options_hi || q.optionsHi;
        if (q.solution_en || q.explanation_en || q.solutionEn || q.explanationEn) {
          qItem.solution_en = String(q.solution_en || q.explanation_en || q.solutionEn || q.explanationEn);
        }
        if (q.solution_hi || q.explanation_hi || q.solutionHi || q.explanationHi) {
          qItem.solution_hi = String(q.solution_hi || q.explanation_hi || q.solutionHi || q.explanationHi);
        }
        return qItem;
      });
    }
    if (activePost.content) {
      const extracted = extractQuestionsFromContent(activePost.content);
      if (extracted && extracted.length > 0) {
        return extracted.map((q, idx) => ({
          ...q,
          id: q.id !== undefined && q.id !== null && String(q.id).trim() !== '' ? String(q.id) : String(idx + 1),
          correct_answer: normalizeOptionKey(q.correct_answer || 'A', 'A')
        }));
      }
    }
    return [];
  }, [activePost.questions, activePost.content]);

  const marksPerQuestion =
    activePost.marksPerQuestion !== undefined &&
    activePost.marksPerQuestion !== null &&
    !Number.isNaN(Number(activePost.marksPerQuestion))
      ? Number(activePost.marksPerQuestion)
      : 1;
  const negativeMarks =
    activePost.negativeMarks !== undefined && activePost.negativeMarks !== null && activePost.negativeMarks !== ''
      ? parseQuizMarkValue(activePost.negativeMarks, 0.25)
      : 0.25;

  const quizPattern = React.useMemo(
    () => resolveQuizPattern({ ...activePost, negativeMarks }, baseQuestions),
    [activePost, negativeMarks, baseQuestions]
  );
  const skipOptionKey = quizPattern.unattemptedOption || DEFAULT_FIFTH_OPTION_KEY;
  const blankNegMarkLabel = formatMark(quizPattern.unattemptedNegativeMarks);

  const questions: CAQuestion[] = React.useMemo(
    () => (quizPattern.requireFifthOptionForSkip ? baseQuestions.map(q => ensureFifthOptionOnQuestion(q, quizPattern)) : baseQuestions),
    [baseQuestions, quizPattern]
  );

  const totalQuestions = questions.length;
  const durationMinutes =
    activePost.durationMinutes && Number(activePost.durationMinutes) > 0
      ? Number(activePost.durationMinutes)
      : (totalQuestions > 50 ? 120 : 30);
  const durationSeconds = durationMinutes * 60;

  const maxScore = Number((totalQuestions * marksPerQuestion).toFixed(2));
  const posMarkLabel = formatMark(marksPerQuestion);
  const negMarkLabel = formatMark(negativeMarks);

  const urlMode = useSyncExternalStore(subscribeToHistory, getPyqUrlModeSnapshot, getServerModeSnapshot);
  const [userMode, setMode] = useState<'test' | 'study' | 'result' | null>(null);
  const mode: 'test' | 'study' | 'result' = userMode ?? urlMode ?? 'test';
  const [currentIdx, setCurrentIdx] = useState(0);

  // Test mode states
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const timeLeft = Math.max(0, durationSeconds - elapsedSeconds);
  const [isTimerRunning, setIsTimerRunning] = useState(true);
  const [selectedAnswers, setSelectedAnswers] = useState<{ [qId: string]: string }>({});
  const [markedForReview, setMarkedForReview] = useState<{ [qId: string]: boolean }>({});
  const [visitedQuestions, setVisitedQuestions] = useState<{ [qId: string]: boolean }>({});
  const [showSubmitModal, setShowSubmitModal] = useState(false);

  // Study mode states
  const [studyAnswers, setStudyAnswers] = useState<{ [qId: string]: string }>({});
  const [revealedSolutions, setRevealedSolutions] = useState<{ [qId: string]: boolean }>({});
  const [hasSubmittedTest, setHasSubmittedTest] = useState(false);
  const [studyStatusFilter, setStudyStatusFilter] = useState<'all' | 'correct' | 'incorrect' | 'skipped' | 'blank_penalty'>('all');

  // Result states
  const [timeTakenSeconds, setTimeTakenSeconds] = useState(0);
  const [resultReviewTab, setResultReviewTab] = useState<QuizResultReviewTab | null>(null);
  const [resultSubjectFilter, setResultSubjectFilter] = useState<string>('All');
  const resultReviewRef = useRef<HTMLDivElement | null>(null);
  const elapsedRef = useRef(0);

  const {
    quizLanguage,
    changeQuizLanguage,
    translatedTexts,
    isTranslating,
    translationWarning,
    queueQuestionTranslation
  } = useQuizBilingual();

  const effectiveVisitedQuestions = React.useMemo(
    () => (questions[0] ? { [String(questions[0].id)]: true, ...visitedQuestions } : visitedQuestions),
    [questions, visitedQuestions]
  );

  // Format mm:ss or hh:mm:ss
  const formatTimer = (seconds: number) => {
    const safeSecs = Math.max(0, seconds);
    const hrs = Math.floor(safeSecs / 3600);
    const mins = Math.floor((safeSecs % 3600) / 60);
    const secs = safeSecs % 60;
    if (hrs > 0) {
      return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const currentQ = questions[currentIdx] || null;
  const nextQ = questions[currentIdx + 1] || null;
  const currentQId = currentQ ? String(currentQ.id) : '';

  useEffect(() => {
    if (mode !== 'test' || !currentQ) return;
    queueQuestionTranslation(currentQ, false);
    if (nextQ) queueQuestionTranslation(nextQ, false);
  }, [mode, currentQ, nextQ, quizLanguage, queueQuestionTranslation]);

  const openResultReview = (tab: QuizResultReviewTab, subject: string = 'All') => {
    setResultReviewTab(tab);
    setResultSubjectFilter(subject);
    if (typeof window !== 'undefined' && resultReviewRef.current) {
      resultReviewRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Jump to Question
  const handleJumpToQuestion = (idx: number) => {
    if (idx < 0 || idx >= totalQuestions) return;
    setCurrentIdx(idx);
    const targetQ = questions[idx];
    if (targetQ) {
      setVisitedQuestions(prev => ({ ...prev, [String(targetQ.id)]: true }));
    }
  };

  // Option selection in Test Mode
  const handleSelectOptionInTest = (qId: string | number, optKey: string) => {
    const key = String(qId);
    setSelectedAnswers(prev => ({
      ...prev,
      [key]: optKey
    }));
  };

  // Clear current response
  const handleClearResponse = (qId: string | number) => {
    const key = String(qId);
    setSelectedAnswers(prev => {
      const updated = { ...prev };
      delete updated[key];
      return updated;
    });
  };

  // Mark for review toggle
  const handleToggleMarkReview = (qId: string | number) => {
    const key = String(qId);
    setMarkedForReview(prev => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  // Save & Next
  const handleSaveAndNext = () => {
    if (currentIdx < totalQuestions - 1) {
      handleJumpToQuestion(currentIdx + 1);
    } else {
      setShowSubmitModal(true);
    }
  };

  // Submit test and transition to result mode
  const handleSubmitTest = () => {
    setIsTimerRunning(false);
    setTimeTakenSeconds(Math.min(durationSeconds, Math.max(0, elapsedRef.current)));
    setShowSubmitModal(false);
    setHasSubmittedTest(true);
    setResultReviewTab(null);
    setResultSubjectFilter('All');
    setMode('result');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Timer Countdown & auto-submit in Test Mode
  useEffect(() => {
    if (mode !== 'test' || !isTimerRunning || totalQuestions === 0) return;

    const timer = setInterval(() => {
      const next = elapsedRef.current + 1;
      elapsedRef.current = next;
      setElapsedSeconds(next);
      if (next >= durationSeconds) {
        clearInterval(timer);
        setIsTimerRunning(false);
        setTimeTakenSeconds(durationSeconds);
        setShowSubmitModal(false);
        setHasSubmittedTest(true);
        setResultReviewTab(null);
        setResultSubjectFilter('All');
        setMode('result');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [mode, isTimerRunning, totalQuestions, durationSeconds]);

  // Restart Test
  const handleRestartTest = () => {
    setSelectedAnswers({});
    setMarkedForReview({});
    setVisitedQuestions(questions[0] ? { [String(questions[0].id)]: true } : {});
    setHasSubmittedTest(false);
    setStudyStatusFilter('all');
    setResultReviewTab(null);
    setResultSubjectFilter('All');
    elapsedRef.current = 0;
    setElapsedSeconds(0);
    setIsTimerRunning(true);
    setCurrentIdx(0);
    setMode('test');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Study mode option selection
  const handleSelectOptionInStudy = (qId: string | number, optKey: string) => {
    const key = String(qId);
    setStudyAnswers(prev => ({
      ...prev,
      [key]: optKey
    }));
    setRevealedSolutions(prev => ({
      ...prev,
      [key]: true
    }));
  };

  // Share handlers
  const pageUrl = typeof window !== 'undefined' ? window.location.href : `https://careerdiary.in/pyq/${activePost.slug || activePost.id}`;
  const shareTitle = `${activePost.title} – Free Online PYQ Mock Test on Career Diary!`;

  const copyToClipboard = () => {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(pageUrl);
      alert('Link copied to clipboard!');
    }
  };

  // Derive counts & score reactively from selectedAnswers & questions (supports BPSC 5th-option blank penalty)
  let correctCount = 0;
  let incorrectCount = 0;
  let safeSkippedCount = 0;
  let blankPenaltyCount = 0;
  let plainSkippedCount = 0;
  questions.forEach(q => {
    const evalRes = evaluateQuestionAttempt(selectedAnswers[String(q.id)], q.correct_answer, marksPerQuestion, negativeMarks, quizPattern);
    if (evalRes.status === 'correct') correctCount++;
    else if (evalRes.status === 'incorrect') incorrectCount++;
    else if (evalRes.status === 'blank_penalty') blankPenaltyCount++;
    else if (evalRes.isSafeSkipOption) safeSkippedCount++;
    else plainSkippedCount++;
  });
  const totalSelectedCount = Object.keys(selectedAnswers).length;
  const answeredCount = correctCount + incorrectCount;
  const scoreBreakdown = calculateQuizScoreBreakdown({
    correctCount,
    incorrectCount,
    blankPenaltyCount,
    marksPerQuestion,
    negativeMarks,
    unattemptedNegativeMarks: quizPattern.unattemptedNegativeMarks,
    requireFifthOptionForSkip: quizPattern.requireFifthOptionForSkip
  });
  const { positiveTotal, incorrectPenaltyTotal, blankPenaltyTotal, rawScore, score } = scoreBreakdown;
  const markedCount = Object.values(markedForReview).filter(Boolean).length;
  const unvisitedCount = Math.max(0, totalQuestions - Object.keys(effectiveVisitedQuestions).length);
  const percentage = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', backgroundColor: '#f8fafc' }}>
      <Header />
      <Navbar currentCategory="PYQ" />

      {/* Main Content Area */}
      <main style={{ flex: 1, maxWidth: '1280px', width: '100%', margin: '0 auto', padding: '16px 14px 40px' }}>
        {/* Top Breadcrumb & Ad */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem', color: '#64748b', marginBottom: '14px', flexWrap: 'wrap' }}>
          <Link href="/" style={{ color: '#2563eb', textDecoration: 'none' }}>Home</Link>
          <span>/</span>
          <Link href="/pyq" style={{ color: '#047857', textDecoration: 'none', fontWeight: 600 }}>Previous Year Questions (PYQ)</Link>
          <span>/</span>
          <span style={{ color: '#0f172a', fontWeight: 600 }}>{activePost.title}</span>
        </div>

        <div style={{ marginBottom: '16px' }}>
          <DisplayAd label="ADVERTISEMENT" />
        </div>

        {/* Top Hero / Title Bar */}
        <div
          style={{
            background: 'linear-gradient(135deg, #064e3b 0%, #047857 50%, #059669 100%)',
            borderRadius: '16px',
            padding: '22px 24px',
            color: '#ffffff',
            boxShadow: '0 6px 20px rgba(4, 120, 87, 0.25)',
            marginBottom: '20px'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(255, 255, 255, 0.15)', backdropFilter: 'blur(8px)', padding: '3px 12px', borderRadius: '14px', fontSize: '0.78rem', fontWeight: 700, color: '#fef08a', marginBottom: '8px', textTransform: 'uppercase' }}>
                <Flame size={13} color="#f59e0b" /> {activePost.exam || 'Official Exam PYQ'} {activePost.year ? `• ${activePost.year}` : ''} {activePost.shift ? `• ${activePost.shift}` : ''}
              </div>
              <h1 style={{ fontFamily: 'Outfit, sans-serif', fontSize: 'clamp(1.25rem, 3.5vw, 1.75rem)', fontWeight: 800, margin: '0 0 6px 0', lineHeight: 1.3 }}>
                {activePost.title}
              </h1>
              <div style={{ fontSize: '0.85rem', color: '#d1fae5', display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                <span>📅 Date: <span suppressHydrationWarning>{activePost.date || (activePost.postDate ? activePost.postDate.split('|')[0].trim() : getCurrentYearIST())}</span></span>
                <span>⏱️ Time: {durationMinutes} Mins</span>
                <span>
                  📊 {totalQuestions} MCQs • +{posMarkLabel} / -{negMarkLabel}
                  {quizPattern.requireFifthOptionForSkip
                    ? ` • 5 Options (बिना ${skipOptionKey}: -${blankNegMarkLabel})`
                    : quizPattern.hasFifthOption
                      ? ' • 5 Options (A–E)'
                      : ''}
                </span>
              </div>
            </div>

            {/* Mode Switcher Tabs */}
            <div style={{ display: 'flex', gap: '8px', background: 'rgba(0,0,0,0.25)', padding: '5px', borderRadius: '10px', flexWrap: 'wrap' }}>
              {hasSubmittedTest && (
                <button
                  type="button"
                  onClick={() => setMode('result')}
                  style={{
                    background: mode === 'result' ? '#ffffff' : 'rgba(255,255,255,0.12)',
                    color: mode === 'result' ? '#064e3b' : '#ffffff',
                    border: 'none',
                    padding: '8px 14px',
                    borderRadius: '7px',
                    fontWeight: 800,
                    fontSize: '0.84rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <Trophy size={15} /> Scorecard
                </button>
              )}
              <button
                onClick={() => setMode('test')}
                style={{
                  background: mode === 'test' ? '#ffffff' : 'transparent',
                  color: mode === 'test' ? '#064e3b' : '#ffffff',
                  border: 'none',
                  padding: '8px 16px',
                  borderRadius: '7px',
                  fontWeight: 800,
                  fontSize: '0.86rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  transition: 'all 0.15s ease'
                }}
              >
                <Clock size={15} /> Live CBT Test
              </button>
              <button
                onClick={() => setMode('study')}
                style={{
                  background: mode === 'study' ? '#ffffff' : 'transparent',
                  color: mode === 'study' ? '#064e3b' : '#ffffff',
                  border: 'none',
                  padding: '8px 16px',
                  borderRadius: '7px',
                  fontWeight: 800,
                  fontSize: '0.86rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  transition: 'all 0.15s ease'
                }}
              >
                <BookOpen size={15} /> Instant Study Mode
              </button>
            </div>
          </div>
        </div>

        {/* ───────── 1. LIVE CBT TEST MODE ───────── */}
        {mode === 'test' && totalQuestions > 0 && currentQ && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr minmax(0, 340px)', gap: '20px' }} className="pyq-cbt-grid">
            {/* Left: Active Question Card */}
            <div>
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: '14px',
                  border: '1.5px solid #cbd5e1',
                  padding: '22px 24px',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.04)'
                }}
              >
                {/* Question Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', paddingBottom: '12px', borderBottom: '1px solid #f1f5f9', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ background: '#047857', color: '#ffffff', fontWeight: 800, fontSize: '0.9rem', padding: '4px 12px', borderRadius: '6px' }}>
                      Question {currentIdx + 1} of {totalQuestions}
                    </span>
                    {currentQ.topic && (
                      <span style={{ background: '#ecfdf5', color: '#047857', fontSize: '0.78rem', fontWeight: 700, padding: '3px 8px', borderRadius: '4px' }}>
                        {currentQ.topic}
                      </span>
                    )}
                    {markedForReview[currentQId] && (
                      <span style={{ background: '#f3e8ff', color: '#7e22ce', fontSize: '0.78rem', fontWeight: 700, padding: '3px 8px', borderRadius: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <Flag size={12} /> Marked for Review
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <QuizLanguageToggle quizLanguage={quizLanguage} onChange={changeQuizLanguage} compact={true} accentColor="#047857" />
                    <div style={{ fontSize: '0.82rem', color: '#64748b' }}>
                      Marks: <strong style={{ color: '#16a34a' }}>+{posMarkLabel}</strong> / <strong style={{ color: '#dc2626' }}>-{negMarkLabel}</strong>
                      {quizPattern.requireFifthOptionForSkip && (
                        <span> | <strong style={{ color: '#ea580c' }}>बिना {skipOptionKey}: -{blankNegMarkLabel}</strong></span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Question Statement */}
                <div style={{ fontSize: '1.12rem', fontWeight: 700, color: '#0f172a', lineHeight: 1.6, marginBottom: '22px', whiteSpace: 'pre-line' }}>
                  <LocalizedQuizText
                    rawText={currentQ.question}
                    explicitHi={currentQ.question_hi}
                    explicitEn={currentQ.question_en}
                    quizLanguage={quizLanguage}
                    translatedTexts={translatedTexts}
                    isTranslating={isTranslating}
                    variant="block"
                  />
                  {translationWarning && (
                    <div style={{ fontSize: '0.76rem', color: '#b45309', marginTop: '6px', fontWeight: 600 }}>
                      {translationWarning}
                    </div>
                  )}
                </div>

                {/* Optional Question Images (Single or Multiple Diagrams) */}
                {getQuestionImages(currentQ).map((imgSrc, imgIdx) => (
                  <div key={imgIdx} style={{ marginBottom: '18px', textAlign: 'center' }}>
                    <img
                      src={imgSrc}
                      alt={`Question ${currentQ.id} diagram ${imgIdx + 1}`}
                      style={{ maxWidth: '100%', maxHeight: '300px', borderRadius: '8px', border: '1px solid #e2e8f0', objectFit: 'contain' }}
                      onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                    />
                  </div>
                ))}

                {/* Options List */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {Object.entries(currentQ.options).map(([optKey, optVal]) => {
                    if (!optVal) return null;
                    const isSelected = selectedAnswers[currentQId] === optKey;
                    const isSkipOpt = isOptionSafeSkip(optKey, quizPattern);

                    return (
                      <div
                        key={optKey}
                        onClick={() => handleSelectOptionInTest(currentQId, optKey)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '12px',
                          padding: '16px 18px',
                          border: isSelected
                            ? (isSkipOpt ? '2px solid #0284c7' : '2px solid #047857')
                            : (isSkipOpt ? '1.5px dashed #38bdf8' : '1.5px solid #cbd5e1'),
                          borderRadius: '12px',
                          background: isSelected
                            ? (isSkipOpt ? '#f0f9ff' : '#ecfdf5')
                            : (isSkipOpt ? '#f8fafc' : '#ffffff'),
                          cursor: 'pointer',
                          boxShadow: isSelected ? (isSkipOpt ? '0 4px 12px rgba(2, 132, 199, 0.14)' : '0 4px 12px rgba(4, 120, 87, 0.12)') : '0 1px 3px rgba(0,0,0,0.04)',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <div
                          className="notranslate"
                          translate="no"
                          style={{
                            width: '32px',
                            height: '32px',
                            borderRadius: '8px',
                            background: isSelected ? (isSkipOpt ? '#0284c7' : '#047857') : (isSkipOpt ? '#e0f2fe' : '#f1f5f9'),
                            color: isSelected ? '#ffffff' : (isSkipOpt ? '#0369a1' : '#475569'),
                            fontWeight: 800,
                            fontSize: '0.92rem',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                          }}
                        >
                          {optKey}
                        </div>
                        <div
                          style={{
                            flex: 1,
                            fontSize: '1rem',
                            color: isSelected ? (isSkipOpt ? '#075985' : '#064e3b') : '#1e293b',
                            fontWeight: isSelected ? 700 : 500,
                            lineHeight: 1.5,
                            whiteSpace: 'pre-line'
                          }}
                        >
                          {renderLocalizedQuizOption(currentQ, optKey, optVal, quizLanguage, translatedTexts, isTranslating, renderOptionContent)}
                        </div>
                        {isSkipOpt && (
                          <span
                            className="notranslate"
                            translate="no"
                            style={{
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              padding: '3px 9px',
                              borderRadius: '999px',
                              background: '#e0f2fe',
                              color: '#0369a1',
                              whiteSpace: 'nowrap',
                              flexShrink: 0
                            }}
                          >
                            0 अंक • सेफ़ स्किप
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
                {quizPattern.requireFifthOptionForSkip && (
                  <div
                    style={{
                      marginTop: '12px',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      background: '#fff7ed',
                      border: '1px solid #fdba74',
                      color: '#9a3412',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      lineHeight: 1.45
                    }}
                  >
                    ⚠️ नियम: यदि आप उत्तर नहीं जानते हैं, तो बिना नेगेटिव मार्किंग के छोड़ने के लिए विकल्प <strong>({skipOptionKey})</strong> अवश्य चुनें (0 अंक)। बिना {skipOptionKey} चुने प्रश्न खाली छोड़ने पर <strong>-{blankNegMarkLabel}</strong> नेगेटिव मार्क कटेगा।
                  </div>
                )}

                {/* Bottom Navigation Buttons */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginTop: '26px', paddingTop: '18px', borderTop: '1px solid #f1f5f9' }}>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      onClick={() => handleClearResponse(currentQId)}
                      disabled={!selectedAnswers[currentQId]}
                      style={{
                        padding: '8px 14px',
                        borderRadius: '7px',
                        border: '1px solid #cbd5e1',
                        background: selectedAnswers[currentQId] ? '#ffffff' : '#f8fafc',
                        color: selectedAnswers[currentQId] ? '#64748b' : '#cbd5e1',
                        fontSize: '0.84rem',
                        fontWeight: 600,
                        cursor: selectedAnswers[currentQId] ? 'pointer' : 'not-allowed'
                      }}
                    >
                      Clear Response
                    </button>
                    <button
                      onClick={() => handleToggleMarkReview(currentQId)}
                      style={{
                        padding: '8px 14px',
                        borderRadius: '7px',
                        border: '1px solid #d8b4fe',
                        background: markedForReview[currentQId] ? '#f3e8ff' : '#ffffff',
                        color: '#7e22ce',
                        fontSize: '0.84rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      <Flag size={14} /> {markedForReview[currentQId] ? 'Unmark Review' : 'Mark for Review'}
                    </button>
                  </div>

                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      onClick={() => handleJumpToQuestion(currentIdx - 1)}
                      disabled={currentIdx === 0}
                      style={{
                        padding: '9px 18px',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        background: '#ffffff',
                        color: currentIdx === 0 ? '#cbd5e1' : '#334155',
                        fontSize: '0.9rem',
                        fontWeight: 700,
                        cursor: currentIdx === 0 ? 'not-allowed' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px'
                      }}
                    >
                      <ArrowLeft size={16} /> Previous
                    </button>
                    <button
                      onClick={handleSaveAndNext}
                      style={{
                        padding: '9px 22px',
                        borderRadius: '8px',
                        border: 'none',
                        background: '#047857',
                        color: '#ffffff',
                        fontSize: '0.9rem',
                        fontWeight: 800,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        boxShadow: '0 2px 6px rgba(4, 120, 87, 0.3)'
                      }}
                    >
                      {currentIdx === totalQuestions - 1 ? 'Save & Review' : 'Save & Next'} <ArrowRight size={16} />
                    </button>
                  </div>
                </div>
              </div>

              {/* Under-Question Ad (auto-collapses cleanly when unfilled) */}
              <SquareAd slot="7208581106" label="ADVERTISEMENT" style={{ margin: '18px auto 0 auto' }} />
            </div>

            {/* Right: Timer & Question Palette */}
            <aside style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Countdown Timer Card */}
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: '14px',
                  padding: '18px 20px',
                  border: '1.5px solid #cbd5e1',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                  textAlign: 'center'
                }}
              >
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '6px' }}>
                  Time Remaining
                </div>
                <div
                  style={{
                    fontFamily: 'Outfit, monospace',
                    fontSize: '2.2rem',
                    fontWeight: 900,
                    color: timeLeft < 300 ? '#dc2626' : '#047857',
                    letterSpacing: '1px'
                  }}
                >
                  {formatTimer(timeLeft)}
                </div>
              </div>

              {/* Question Palette Card */}
              <div
                style={{
                  background: '#ffffff',
                  borderRadius: '14px',
                  padding: '18px',
                  border: '1.5px solid #cbd5e1',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.04)'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                  <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: '#0f172a' }}>
                    Question Palette ({totalQuestions})
                  </h3>
                </div>

                {/* Status Legend */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '0.76rem', marginBottom: '16px', background: '#f8fafc', padding: '10px', borderRadius: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ width: '12px', height: '12px', borderRadius: '3px', background: '#16a34a', display: 'inline-block' }}></span>
                    <span>Answered ({answeredCount})</span>
                  </div>
                  {quizPattern.requireFifthOptionForSkip && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ width: '12px', height: '12px', borderRadius: '3px', background: '#0284c7', display: 'inline-block' }}></span>
                      <span>Option {skipOptionKey} ({safeSkippedCount})</span>
                    </div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ width: '12px', height: '12px', borderRadius: '3px', background: '#dc2626', display: 'inline-block' }}></span>
                    <span>{quizPattern.requireFifthOptionForSkip ? `No ${skipOptionKey} (${blankPenaltyCount})` : 'Unanswered'}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ width: '12px', height: '12px', borderRadius: '3px', background: '#7e22ce', display: 'inline-block' }}></span>
                    <span>Marked ({markedCount})</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ width: '12px', height: '12px', borderRadius: '3px', background: '#94a3b8', display: 'inline-block' }}></span>
                    <span>Not Visited</span>
                  </div>
                </div>

                {/* Question Palette Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '8px', maxHeight: '300px', overflowY: 'auto', paddingRight: '4px' }}>
                  {questions.map((q, idx) => {
                    const qKey = String(q.id);
                    const picked = selectedAnswers[qKey];
                    const isSafeSkipPicked = Boolean(picked && isOptionSafeSkip(picked, quizPattern) && String(q.correct_answer || '').trim().toUpperCase() !== skipOptionKey);
                    const isAnswered = Boolean(picked && !isSafeSkipPicked);
                    const isMarked = Boolean(markedForReview[qKey]);
                    const isCurrent = currentIdx === idx;
                    const isVisited = Boolean(effectiveVisitedQuestions[qKey]);

                    let bg = '#ffffff';
                    let col = '#334155';
                    let border = '1px solid #cbd5e1';

                    if (isAnswered) {
                      bg = '#16a34a';
                      col = '#ffffff';
                      border = '1px solid #15803d';
                    } else if (isSafeSkipPicked) {
                      bg = '#0284c7';
                      col = '#ffffff';
                      border = '1px solid #0369a1';
                    } else if (isMarked) {
                      bg = '#7e22ce';
                      col = '#ffffff';
                      border = '1px solid #6b21a8';
                    } else if (isVisited) {
                      bg = '#dc2626';
                      col = '#ffffff';
                      border = '1px solid #b91c1c';
                    } else {
                      bg = '#f1f5f9';
                      col = '#64748b';
                      border = '1px solid #e2e8f0';
                    }

                    if (isCurrent) {
                      border = '2.5px solid #0f172a';
                    }

                    return (
                      <button
                        key={qKey}
                        onClick={() => handleJumpToQuestion(idx)}
                        style={{
                          height: '36px',
                          borderRadius: '8px',
                          border,
                          background: bg,
                          color: col,
                          fontWeight: 700,
                          fontSize: '0.85rem',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          transition: 'all 0.1s ease'
                        }}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>

                {/* Submit Test Button */}
                <button
                  onClick={() => setShowSubmitModal(true)}
                  style={{
                    width: '100%',
                    marginTop: '20px',
                    padding: '12px',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#047857',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '1rem',
                    cursor: 'pointer',
                    boxShadow: '0 3px 10px rgba(4, 120, 87, 0.3)',
                    transition: 'background 0.15s'
                  }}
                >
                  🚀 Submit PYQ Test Now
                </button>
              </div>

              {/* Sidebar Square Ad (auto-collapses cleanly when unfilled) */}
              <SquareAd slot="6233897431" label="ADVERTISEMENT" style={{ margin: '0 auto' }} />
            </aside>
          </div>
        )}

        {/* ───────── 2. INSTANT STUDY MODE ───────── */}
        {mode === 'study' && totalQuestions > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            <div style={{ background: '#ecfdf5', border: '1.5px solid #a7f3d0', borderRadius: '12px', padding: '14px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <div style={{ fontWeight: 700, color: '#064e3b', fontSize: '0.95rem' }}>
                💡 Instant Practice Mode: Click any option to test yourself, correct answer and detailed explanation will appear instantly!
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <QuizLanguageToggle quizLanguage={quizLanguage} onChange={changeQuizLanguage} compact={true} accentColor="#047857" />
                <button
                  onClick={() => setMode('test')}
                  style={{
                    background: '#047857',
                    color: '#ffffff',
                    border: 'none',
                    padding: '7px 16px',
                    borderRadius: '6px',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    cursor: 'pointer'
                  }}
                >
                  Switch to Timed CBT Test
                </button>
              </div>
            </div>

            {translationWarning && (
              <div style={{ fontSize: '0.8rem', color: '#b45309', fontWeight: 600 }}>
                {translationWarning}
              </div>
            )}

            {hasSubmittedTest && (
              <div style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '10px', padding: '12px 16px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#475569' }}>टेस्ट परिणाम फ़िल्टर:</span>
                {[
                  { id: 'all' as const, label: `All (${totalQuestions})`, bg: '#047857' },
                  { id: 'correct' as const, label: `✅ Correct (${correctCount})`, bg: '#16a34a' },
                  { id: 'incorrect' as const, label: `❌ Wrong (${incorrectCount})`, bg: '#dc2626' },
                  ...(quizPattern.requireFifthOptionForSkip
                    ? [
                        { id: 'blank_penalty' as const, label: `⚠️ No ${skipOptionKey} (${blankPenaltyCount})`, bg: '#ea580c' },
                        { id: 'skipped' as const, label: `⏭️ Option ${skipOptionKey} (${safeSkippedCount})`, bg: '#0284c7' }
                      ]
                    : [{ id: 'skipped' as const, label: `⏭️ Skipped (${plainSkippedCount + safeSkippedCount})`, bg: '#475569' }])
                ].map(item => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setStudyStatusFilter(item.id)}
                    style={{
                      padding: '4px 12px',
                      borderRadius: '20px',
                      border: 'none',
                      backgroundColor: studyStatusFilter === item.id ? item.bg : '#f1f5f9',
                      color: studyStatusFilter === item.id ? '#ffffff' : '#334155',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}

            {questions.map((q, idx) => {
              const qKey = String(q.id);
              const testAns = hasSubmittedTest ? selectedAnswers[qKey] : '';
              const normCorrect = String(q.correct_answer || '').trim().toUpperCase();
              const testEval = evaluateQuestionAttempt(testAns, normCorrect, marksPerQuestion, negativeMarks, quizPattern);
              const isTestCorrect = testEval.status === 'correct';
              const isTestBlankPenalty = testEval.status === 'blank_penalty';
              const isTestSafeSkip = testEval.status === 'skipped' && testEval.isSafeSkipOption;
              if (hasSubmittedTest && studyStatusFilter !== 'all') {
                if (studyStatusFilter === 'correct' && testEval.status !== 'correct') return null;
                if (studyStatusFilter === 'incorrect' && testEval.status !== 'incorrect') return null;
                if (studyStatusFilter === 'blank_penalty' && testEval.status !== 'blank_penalty') return null;
                if (studyStatusFilter === 'skipped' && testEval.status !== 'skipped') return null;
              }
              const userAns = studyAnswers[qKey];
              const isUserSafeSkip = Boolean(userAns && isOptionSafeSkip(userAns, quizPattern) && normCorrect !== skipOptionKey);
              const isRevealed = Boolean(revealedSolutions[qKey]);
              const qImgs = getQuestionImages(q);
              const solImgs = getSolutionImages(q);

              return (
                <React.Fragment key={qKey}>
                  <div
                    style={{
                      background: '#ffffff',
                      borderRadius: '14px',
                      border: hasSubmittedTest
                        ? `1.5px solid ${isTestCorrect ? '#86efac' : testEval.status === 'incorrect' ? '#fca5a5' : isTestBlankPenalty ? '#fdba74' : isTestSafeSkip ? '#7dd3fc' : '#cbd5e1'}`
                        : '1.5px solid #cbd5e1',
                      padding: '22px 24px',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.03)'
                    }}
                  >
                    <VisibleQuestionTranslator
                      question={q}
                      quizLanguage={quizLanguage}
                      includeSolution={isRevealed}
                      onNeedTranslation={queueQuestionTranslation}
                    />
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ background: '#f0fdf4', color: '#047857', fontWeight: 800, fontSize: '0.85rem', padding: '4px 10px', borderRadius: '6px', border: '1px solid #a7f3d0' }}>
                          Question {idx + 1}
                        </span>
                        {hasSubmittedTest && (
                          <span
                            style={{
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              padding: '3px 9px',
                              borderRadius: '6px',
                              backgroundColor: isTestCorrect ? '#dcfce7' : testEval.status === 'incorrect' ? '#fee2e2' : isTestBlankPenalty ? '#ffedd5' : isTestSafeSkip ? '#e0f2fe' : '#f1f5f9',
                              color: isTestCorrect ? '#166534' : testEval.status === 'incorrect' ? '#991b1b' : isTestBlankPenalty ? '#9a3412' : isTestSafeSkip ? '#075985' : '#475569'
                            }}
                          >
                            {isTestCorrect
                              ? `✅ Correct (+${posMarkLabel})`
                              : testEval.status === 'incorrect'
                                ? `❌ Wrong (-${negMarkLabel})`
                                : isTestBlankPenalty
                                  ? `⚠️ No ${skipOptionKey} (-${blankNegMarkLabel})`
                                  : isTestSafeSkip
                                    ? `⏭️ Option ${skipOptionKey} (0)`
                                    : '⏭️ Skipped'}
                          </span>
                        )}
                      </div>
                      {q.topic && (
                        <span style={{ background: '#f8fafc', color: '#475569', fontSize: '0.78rem', fontWeight: 700, padding: '3px 9px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                          {q.topic}
                        </span>
                      )}
                    </div>

                    <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0f172a', lineHeight: 1.6, marginBottom: '18px', whiteSpace: 'pre-line' }}>
                      <LocalizedQuizText
                        rawText={q.question}
                        explicitHi={q.question_hi}
                        explicitEn={q.question_en}
                        quizLanguage={quizLanguage}
                        translatedTexts={translatedTexts}
                        isTranslating={isTranslating}
                        variant="block"
                      />
                    </div>

                    {/* Optional Question Images */}
                    {qImgs.map((imgSrc, imgIdx) => (
                      <div key={imgIdx} style={{ marginBottom: '16px', textAlign: 'center' }}>
                        <img
                          src={imgSrc}
                          alt={`Question ${q.id} diagram ${imgIdx + 1}`}
                          style={{ maxWidth: '100%', maxHeight: '300px', borderRadius: '8px', border: '1px solid #e2e8f0', objectFit: 'contain' }}
                          onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                        />
                      </div>
                    ))}

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '10px', marginBottom: '16px' }}>
                      {Object.entries(q.options).map(([optKey, optVal]) => {
                        if (!optVal) return null;
                        const isSelected = userAns === optKey;
                        const isCorrect = normCorrect === optKey.trim().toUpperCase();
                        const isSkipOpt = isOptionSafeSkip(optKey, quizPattern);

                        let optBg = '#ffffff';
                        let optBorder = isSkipOpt ? '1.5px dashed #38bdf8' : '1.5px solid #cbd5e1';
                        let optColor = '#1e293b';

                        if (isRevealed) {
                          if (isCorrect) {
                            optBg = '#f0fdf4';
                            optBorder = '2px solid #16a34a';
                            optColor = '#15803d';
                          } else if (isSelected && isSkipOpt && isUserSafeSkip) {
                            optBg = '#f0f9ff';
                            optBorder = '2px solid #0284c7';
                            optColor = '#075985';
                          } else if (isSelected && !isCorrect) {
                            optBg = '#fef2f2';
                            optBorder = '2px solid #dc2626';
                            optColor = '#b91c1c';
                          }
                        }

                        return (
                          <div
                            key={optKey}
                            onClick={() => handleSelectOptionInStudy(qKey, optKey)}
                            style={{
                              padding: '12px 16px',
                              borderRadius: '8px',
                              border: optBorder,
                              background: optBg,
                              color: optColor,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '10px',
                              fontSize: '0.95rem',
                              fontWeight: isSelected || (isRevealed && isCorrect) ? 700 : 500
                            }}
                          >
                            <span
                              className="notranslate"
                              translate="no"
                              style={{
                                width: '26px',
                                height: '26px',
                                borderRadius: '6px',
                                background: isRevealed && isCorrect ? '#16a34a' : (isRevealed && isSelected && isSkipOpt && isUserSafeSkip ? '#0284c7' : isSkipOpt ? '#e0f2fe' : '#f1f5f9'),
                                color: isRevealed && (isCorrect || (isSelected && isSkipOpt && isUserSafeSkip)) ? '#ffffff' : (isSkipOpt ? '#0369a1' : '#475569'),
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '0.82rem',
                                fontWeight: 800,
                                flexShrink: 0
                              }}
                            >
                              {optKey}
                            </span>
                            <span style={{ whiteSpace: 'pre-line', flex: 1 }}>
                              {renderLocalizedQuizOption(q, optKey, optVal, quizLanguage, translatedTexts, isTranslating, renderOptionContent)}
                            </span>
                            {isSkipOpt && (
                              <span className="notranslate" translate="no" style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 7px', borderRadius: '999px', background: '#e0f2fe', color: '#0369a1', whiteSpace: 'nowrap' }}>
                                0 अंक
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Explanation Box */}
                    {isRevealed && (
                      <div
                        style={{
                          background: '#f8fafc',
                          borderLeft: '4px solid #047857',
                          padding: '14px 16px',
                          borderRadius: '6px',
                          marginTop: '12px'
                        }}
                      >
                        {isUserSafeSkip && (
                          <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0369a1', background: '#e0f2fe', padding: '5px 10px', borderRadius: '6px', marginBottom: '8px', display: 'inline-block' }}>
                            ⏭️ आपने विकल्प ({skipOptionKey}) अनुत्तरित चुना — 0 अंक (कोई नेगेटिव मार्किंग नहीं)
                          </div>
                        )}
                        <div style={{ fontWeight: 800, color: '#064e3b', marginBottom: '6px', fontSize: '0.92rem' }}>
                          ✅ Correct Answer: Option ({q.correct_answer})
                        </div>
                        <div style={{ color: '#334155', fontSize: '0.92rem', lineHeight: 1.6, whiteSpace: 'pre-line' }}>
                          {q.solution && q.solution.trim() ? (
                            <LocalizedQuizText
                              rawText={q.solution}
                              explicitHi={q.solution_hi}
                              explicitEn={q.solution_en}
                              quizLanguage={quizLanguage}
                              translatedTexts={translatedTexts}
                              isTranslating={isTranslating}
                              variant="block"
                            />
                          ) : (
                            <span>
                              सही उत्तर विकल्प <strong>({q.correct_answer})</strong>
                              {q.options && q.options[q.correct_answer] ? ` : ${q.options[q.correct_answer]}` : ''} है।
                            </span>
                          )}
                        </div>
                        {solImgs.map((imgSrc, imgIdx) => (
                          <div key={imgIdx} style={{ marginTop: '12px', textAlign: 'center' }}>
                            <img
                              src={imgSrc}
                              alt={`Solution diagram ${q.id} (${imgIdx + 1})`}
                              style={{ maxWidth: '100%', maxHeight: '320px', borderRadius: '8px', border: '1px solid #e2e8f0', objectFit: 'contain' }}
                              onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Clean Square Display Ad every 5 questions (auto-collapses cleanly when unfilled) */}
                  {(idx + 1) % 5 === 0 && idx !== questions.length - 1 && (
                    <SquareAd
                      slot={['1202522135', '7208581106', '6233897431'][Math.floor(idx / 5) % 3]}
                      label="ADVERTISEMENT"
                      style={{ margin: '10px auto' }}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        )}

        {/* ───────── 3. SCORECARD & DETAILED TEST RESULT ───────── */}
        {mode === 'result' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            {/* Score Trophy Card */}
            <div
              style={{
                background: 'linear-gradient(135deg, #064e3b 0%, #047857 50%, #059669 100%)',
                color: '#ffffff',
                borderRadius: '16px',
                padding: '30px 24px',
                textAlign: 'center',
                boxShadow: '0 8px 24px rgba(4, 120, 87, 0.25)'
              }}
            >
              <Trophy size={48} style={{ margin: '0 auto 12px', color: '#fbbf24' }} />
              <h2 style={{ fontFamily: 'Outfit, sans-serif', fontSize: '2rem', fontWeight: 900, margin: '0 0 6px 0' }}>
                PYQ Mock Test Completed!
              </h2>
              <p style={{ margin: '0 0 20px 0', fontSize: '1rem', color: '#d1fae5' }}>
                Here is your detailed performance report for {activePost.title}:
              </p>

              {/* Interactive Stats Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '14px', maxWidth: '820px', margin: '0 auto' }}>
                <button
                  type="button"
                  onClick={() => openResultReview('attempted')}
                  style={{ background: 'rgba(255, 255, 255, 0.15)', backdropFilter: 'blur(8px)', borderRadius: '12px', padding: '16px 12px', border: '1px solid rgba(255,255,255,0.2)', color: '#ffffff', cursor: 'pointer', textAlign: 'center' }}
                >
                  <div style={{ fontSize: '0.8rem', color: '#cbd5e1', fontWeight: 700 }}>TOTAL SCORE</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#fef08a', marginTop: '4px' }}>{score} / {maxScore}</div>
                  <div style={{ fontSize: '0.68rem', color: '#d1fae5', marginTop: '3px' }}>
                    {incorrectPenaltyTotal > 0 || blankPenaltyTotal > 0
                      ? `${formatMark(positiveTotal)} − ${formatMark(incorrectPenaltyTotal)}${blankPenaltyTotal > 0 ? ` − ${formatMark(blankPenaltyTotal)}` : ''} = ${formatMark(rawScore)}`
                      : 'सही + गलत देखें ↓'}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => openResultReview('attempted')}
                  style={{ background: 'rgba(255, 255, 255, 0.15)', backdropFilter: 'blur(8px)', borderRadius: '12px', padding: '16px 12px', border: '1px solid rgba(255,255,255,0.2)', color: '#ffffff', cursor: 'pointer', textAlign: 'center' }}
                >
                  <div style={{ fontSize: '0.8rem', color: '#cbd5e1', fontWeight: 700 }}>ACCURACY</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#86efac', marginTop: '4px' }}>{percentage}%</div>
                  <div style={{ fontSize: '0.68rem', color: '#d1fae5', marginTop: '3px' }}>Attempted: {answeredCount} ↓</div>
                </button>
                <button
                  type="button"
                  onClick={() => openResultReview('correct')}
                  style={{ background: 'rgba(34, 197, 94, 0.25)', backdropFilter: 'blur(8px)', borderRadius: '12px', padding: '16px 12px', border: '1.5px solid rgba(134, 239, 172, 0.5)', color: '#ffffff', cursor: 'pointer', textAlign: 'center' }}
                >
                  <div style={{ fontSize: '0.8rem', color: '#d1fae5', fontWeight: 700 }}>CORRECT</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#4ade80', marginTop: '4px' }}>{correctCount}</div>
                  <div style={{ fontSize: '0.68rem', color: '#86efac', marginTop: '3px' }}>सभी सही देखें ↓</div>
                </button>
                <button
                  type="button"
                  onClick={() => openResultReview('incorrect')}
                  style={{ background: 'rgba(239, 68, 68, 0.25)', backdropFilter: 'blur(8px)', borderRadius: '12px', padding: '16px 12px', border: '1.5px solid rgba(252, 165, 165, 0.5)', color: '#ffffff', cursor: 'pointer', textAlign: 'center' }}
                >
                  <div style={{ fontSize: '0.8rem', color: '#fee2e2', fontWeight: 700 }}>INCORRECT (-{formatQuizMarkRule(negativeMarks)})</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#f87171', marginTop: '4px' }}>{incorrectCount}</div>
                  <div style={{ fontSize: '0.68rem', color: '#fca5a5', marginTop: '3px' }}>Penalty: -{formatMark(incorrectPenaltyTotal)} ↓</div>
                </button>
                {quizPattern.requireFifthOptionForSkip ? (
                  <>
                    <button
                      type="button"
                      onClick={() => openResultReview('blank_penalty')}
                      style={{ background: 'rgba(249, 115, 22, 0.28)', backdropFilter: 'blur(8px)', borderRadius: '12px', padding: '16px 12px', border: '1.5px solid rgba(253, 186, 116, 0.65)', color: '#ffffff', cursor: 'pointer', textAlign: 'center' }}
                    >
                      <div style={{ fontSize: '0.78rem', color: '#ffedd5', fontWeight: 700 }}>NO {skipOptionKey} (-{blankNegMarkLabel})</div>
                      <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#fdba74', marginTop: '4px' }}>{blankPenaltyCount}</div>
                      <div style={{ fontSize: '0.68rem', color: '#ffedd5', marginTop: '3px' }}>Penalty: -{formatMark(blankPenaltyTotal)} ↓</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => openResultReview('skipped')}
                      style={{ background: 'rgba(14, 165, 233, 0.22)', backdropFilter: 'blur(8px)', borderRadius: '12px', padding: '16px 12px', border: '1px solid rgba(125, 211, 252, 0.5)', color: '#ffffff', cursor: 'pointer', textAlign: 'center' }}
                    >
                      <div style={{ fontSize: '0.78rem', color: '#e0f2fe', fontWeight: 700 }}>OPTION {skipOptionKey} (0)</div>
                      <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#7dd3fc', marginTop: '4px' }}>{safeSkippedCount}</div>
                      <div style={{ fontSize: '0.68rem', color: '#e0f2fe', marginTop: '3px' }}>Safe Skip • {formatTimer(timeTakenSeconds)}</div>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => openResultReview('skipped')}
                    style={{ background: 'rgba(255, 255, 255, 0.15)', backdropFilter: 'blur(8px)', borderRadius: '12px', padding: '16px 12px', border: '1px solid rgba(255,255,255,0.2)', color: '#ffffff', cursor: 'pointer', textAlign: 'center' }}
                  >
                    <div style={{ fontSize: '0.8rem', color: '#cbd5e1', fontWeight: 700 }}>SKIPPED</div>
                    <div style={{ fontSize: '1.8rem', fontWeight: 900, color: '#93c5fd', marginTop: '4px' }}>{Math.max(0, totalQuestions - totalSelectedCount)}</div>
                    <div style={{ fontSize: '0.68rem', color: '#e2e8f0', marginTop: '3px' }}>Time: {formatTimer(timeTakenSeconds)}</div>
                  </button>
                )}
              </div>

              <div style={{ marginTop: '24px', display: 'flex', flexWrap: 'wrap', gap: '12px', justifyContent: 'center' }}>
                <button
                  type="button"
                  onClick={handleRestartTest}
                  style={{
                    background: '#ffffff',
                    color: '#064e3b',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '12px 26px',
                    fontWeight: 800,
                    fontSize: '0.95rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.15)'
                  }}
                >
                  <RotateCcw size={16} /> Retake PYQ Mock Test
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStudyAnswers({ ...selectedAnswers });
                    const allOpen: { [qId: string]: boolean } = {};
                    questions.forEach(q => {
                      allOpen[String(q.id)] = true;
                    });
                    setRevealedSolutions(allOpen);
                    setStudyStatusFilter('all');
                    setMode('study');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  style={{
                    background: 'rgba(255, 255, 255, 0.15)',
                    color: '#ffffff',
                    border: '1.5px solid rgba(255, 255, 255, 0.45)',
                    borderRadius: '8px',
                    padding: '12px 24px',
                    fontWeight: 800,
                    fontSize: '0.95rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px'
                  }}
                >
                  <BookOpen size={16} /> Detailed Answer Key &amp; Study (सभी प्रश्नों का हल)
                </button>
              </div>
            </div>

            {/* In-Between Ad (Dis2) */}
            <Dis2Ad label="ADVERTISEMENT" />

            {/* Open Correct & Incorrect Review Section */}
            <QuizResultReviewSection
              questions={questions}
              selectedAnswers={selectedAnswers}
              marksPerQuestion={marksPerQuestion}
              negativeMarks={negativeMarks}
              quizLanguage={quizLanguage}
              onChangeLanguage={changeQuizLanguage}
              translatedTexts={translatedTexts}
              isTranslating={isTranslating}
              translationWarning={translationWarning}
              onNeedTranslation={queueQuestionTranslation}
              activeTab={resultReviewTab}
              onTabChange={tab => setResultReviewTab(tab)}
              subjectFilter={resultSubjectFilter}
              onSubjectFilterChange={subj => setResultSubjectFilter(subj)}
              reviewRef={resultReviewRef}
              renderMediaOption={renderOptionContent}
              getQuestionImages={getQuestionImages}
              getSolutionImages={getSolutionImages}
              accentColor="#047857"
              optionCount={quizPattern.optionCount}
              requireFifthOptionForSkip={quizPattern.requireFifthOptionForSkip}
              unattemptedOption={skipOptionKey}
              unattemptedNegativeMarks={quizPattern.unattemptedNegativeMarks}
            />
          </div>
        )}

        {/* ───────── 4. FALLBACK RAW HTML / EMBEDDED CONTENT (If no extracted questions) ───────── */}
        {totalQuestions === 0 && activePost.content && (() => {
          const trimmed = activePost.content.trim();
          return !trimmed.startsWith('{') && !trimmed.startsWith('[') && !trimmed.startsWith('// ✅');
        })() && (
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              border: '1.5px solid #cbd5e1',
              padding: '24px 28px',
              boxShadow: '0 2px 10px rgba(0,0,0,0.03)'
            }}
          >
            {(() => {
              const lower = activePost.content.toLowerCase();
              const isFullDoc = lower.includes('<!doctype') || lower.includes('<html') || lower.includes('<script');

              if (isFullDoc) {
                return (
                  <iframe
                    srcDoc={activePost.content}
                    title={activePost.title}
                    sandbox="allow-same-origin allow-scripts"
                    style={{
                      width: '100%',
                      minHeight: '800px',
                      border: 'none',
                      display: 'block',
                      background: '#ffffff'
                    }}
                  />
                );
              }

              return (
                <div
                  className="pyq-rich-html-content"
                  dangerouslySetInnerHTML={{ __html: activePost.content }}
                  style={{ fontSize: '1rem', lineHeight: 1.7, color: '#1e293b' }}
                />
              );
            })()}
          </div>
        )}

        {/* Submit Confirmation Modal */}
        {showSubmitModal && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.6)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 9999,
              padding: '16px'
            }}
          >
            <div
              style={{
                background: '#ffffff',
                borderRadius: '16px',
                padding: '28px',
                maxWidth: '460px',
                width: '100%',
                boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)',
                textAlign: 'center'
              }}
            >
              <AlertTriangle size={48} style={{ color: '#f59e0b', margin: '0 auto 12px' }} />
              <h3 style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a', margin: '0 0 10px 0' }}>
                Submit PYQ Mock Test?
              </h3>
              <p style={{ color: '#64748b', fontSize: '0.92rem', margin: '0 0 20px 0' }}>
                Are you sure you want to finish this test? Once submitted, your score and detailed solutions will be displayed.
              </p>

              <div style={{ background: '#f8fafc', padding: '14px', borderRadius: '10px', marginBottom: quizPattern.requireFifthOptionForSkip && blankPenaltyCount > 0 ? '12px' : '22px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '0.88rem' }}>
                <div>{quizPattern.requireFifthOptionForSkip ? 'Answered (A–D)' : (quizPattern.hasFifthOption ? 'Answered (A–E)' : 'Answered')}: <strong style={{ color: '#16a34a' }}>{answeredCount}</strong></div>
                {quizPattern.requireFifthOptionForSkip ? (
                  <>
                    <div>Option {skipOptionKey} (0 Marks): <strong style={{ color: '#0284c7' }}>{safeSkippedCount}</strong></div>
                    <div>Blank / No {skipOptionKey}: <strong style={{ color: '#ea580c' }}>{blankPenaltyCount} (-{blankNegMarkLabel} each)</strong></div>
                  </>
                ) : (
                  <div>Unanswered: <strong style={{ color: '#dc2626' }}>{totalQuestions - totalSelectedCount}</strong></div>
                )}
                <div>Marked: <strong style={{ color: '#7e22ce' }}>{markedCount}</strong></div>
                <div>Time Left: <strong>{formatTimer(timeLeft)}</strong></div>
              </div>
              {quizPattern.requireFifthOptionForSkip && blankPenaltyCount > 0 && (
                <div style={{ background: '#fff7ed', border: '1.5px solid #fdba74', color: '#9a3412', borderRadius: '8px', padding: '10px 12px', fontSize: '0.82rem', fontWeight: 700, marginBottom: '18px', lineHeight: 1.45 }}>
                  ⚠️ चेतावनी: {blankPenaltyCount} प्रश्न बिना विकल्प ({skipOptionKey}) चुने खाली हैं! अभी सबमिट करने पर -{formatMark(blankPenaltyTotal)} अंक कटेंगे।
                </div>
              )}

              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  onClick={() => setShowSubmitModal(false)}
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '8px',
                    border: '1.5px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#334155',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  onClick={handleSubmitTest}
                  style={{
                    flex: 1,
                    padding: '11px',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#047857',
                    color: '#ffffff',
                    fontWeight: 800,
                    cursor: 'pointer'
                  }}
                >
                  Confirm & Submit
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
