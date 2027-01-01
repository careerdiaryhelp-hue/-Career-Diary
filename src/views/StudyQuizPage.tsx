'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import Header from '../components/Header';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { DisplayAd, Dis2Ad, Ds3Ad } from '../components/AdSenseBanner';
import { QuizSet, Question, getAllQuizSets, getQuizSetBySlug, getQuizSetByExamAndSet } from '../data/quizRegistry';
import { subscribeToTestSeries, fetchTestSeriesOnce, fetchTestSeriesBySlug, fetchExamFiltersOnce } from '../firebase';
import ExamFilterBar from '../components/ExamFilterBar';
import {
  DEFAULT_EXAM_FILTERS,
  buildExamFilterOptions,
  matchesExamFilter,
  loadCachedExamFilters,
  saveCachedExamFilters,
  parseExamFilterList,
  EXAM_FILTERS_TS_KEY
} from '../utils/examFilters';
import { extractQuestionsFromContent } from '../data/questionExtractor';
import {
  QuizLanguage,
  resolveBilingualText,
  translateTextsSmart,
  loadQuizTranslationCache,
  saveQuizTranslationCache
} from '../utils/bilingualQuiz';
import {
  DEFAULT_FIFTH_OPTION_KEY,
  resolveQuizPattern,
  normalizeOptionKey,
  normalizeOptionsMapWithFifth,
  ensureFifthOptionOnQuestion,
  evaluateQuestionAttempt,
  calculateQuizScoreBreakdown,
  parseQuizMarkValue,
  formatQuizMark,
  formatQuizMarkRule,
  isOptionSafeSkip
} from '../utils/quizPattern';
import {
  BookOpen,
  HelpCircle,
  Clock,
  Award,
  CheckCircle2,
  XCircle,
  Bookmark,
  Share2,
  Search,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Flag,
  ArrowRight,
  Filter,
  Check,
  Eye,
  EyeOff,
  Trophy,
  AlertCircle,
  Sparkles,
  BarChart3,
  Layers,
  Languages,
  X
} from 'lucide-react';

interface StudyQuizPageProps {
  initialSlug?: string;
  initialMode?: 'hub' | 'study' | 'test';
  initialSet?: any;
}

type ResultReviewTab = 'attempted' | 'incorrect' | 'correct' | 'skipped' | 'blank_penalty' | 'all';

interface ReviewedQuestionItem {
  question: Question;
  qNumber: number;
  userAns: string;
  correctAns: string;
  status: 'correct' | 'incorrect' | 'skipped' | 'blank_penalty';
  isSafeSkipOption?: boolean;
}

function VisibleQuestionTranslator({
  question,
  quizLanguage,
  includeSolution,
  onNeedTranslation
}: {
  question: Question;
  quizLanguage: QuizLanguage;
  includeSolution: boolean;
  onNeedTranslation: (q: Question, includeSol: boolean) => void;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      onNeedTranslation(question, includeSolution);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          onNeedTranslation(question, includeSolution);
          obs.disconnect();
        }
      },
      { rootMargin: '300px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [question, quizLanguage, includeSolution, onNeedTranslation]);

  return <span ref={ref} aria-hidden="true" style={{ display: 'block', height: 0, width: 0 }} />;
}

function renderOptionContent(text: string) {
  if (!text) return '';
  const imgTagMatch = text.match(/<img[^>]+src=["']([^"']+)["'][^>]*>/i);
  if (imgTagMatch) {
    const remainingText = text.replace(/<img[^>]*>/gi, '').trim();
    return (
      <span style={{ display: 'inline-flex', flexDirection: 'column', gap: '4px' }}>
        <img src={imgTagMatch[1]} alt="Option" style={{ maxHeight: '120px', maxWidth: '100%', objectFit: 'contain', borderRadius: '4px' }} />
        {remainingText && <span>{remainingText}</span>}
      </span>
    );
  }
  if (/^https?:\/\/.*\.(?:png|jpg|jpeg|gif|webp|svg)(\?.*)?$/i.test(text.trim())) {
    return <img src={text.trim()} alt="Option" style={{ maxHeight: '120px', maxWidth: '100%', objectFit: 'contain', borderRadius: '4px' }} />;
  }
  return text;
}

function getDefaultDifficulty(idx: number): 'Easy' | 'Medium' | 'Hard' {
  const mod = idx % 10;
  if (mod === 4 || mod === 9) return 'Hard';
  if (mod % 2 === 0) return 'Easy';
  return 'Medium';
}

function normalizeQuizImageUrl(url: string | undefined, item?: any): string {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('data:') || trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (trimmed.startsWith('/')) {
    return trimmed;
  }
  if (trimmed.startsWith('images/')) {
    const metaStr = `${item?.id || ''} ${item?.slug || ''} ${item?.setSlug || ''} ${item?.set || ''} ${item?.examSlug || ''} ${item?.title || ''}`.toLowerCase();
    if (metaStr.includes('set2') || metaStr.includes('set-2') || metaStr.includes('set 2')) {
      return `/quiz/bssc-cgl-set2/${trimmed}`;
    }
    if (metaStr.includes('set1') || metaStr.includes('set-1') || metaStr.includes('set 01') || metaStr.includes('set 1')) {
      return `/quiz/bssc-cgl4-set1/${trimmed}`;
    }
    return `/${trimmed}`;
  }
  return `/${trimmed}`;
}

function normalizeToQuizSet(item: any): QuizSet {
  const cleanId = item.id || item.slug;
  const examSlug = item.examSlug || String(item.exam || 'bssc-cgl').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const setSlug = item.setSlug || String(item.set || item.slug || 'set1').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const urlPath = item.urlPath || `/test-series/${examSlug}/${setSlug}`;

  let parsedQuestions: Question[] = [];

  // 1. Prefer structured questions array if present
  if (Array.isArray(item.questions) && item.questions.length > 0) {
    parsedQuestions = item.questions.map((q: any, idx: number) => {
      const normOptions = normalizeOptionsMapWithFifth(q.options);

      let correctOpt = normalizeOptionKey(q.correct_option || q.correct_answer || 'A', 'A');
      if (!['A', 'B', 'C', 'D', 'E'].includes(correctOpt)) {
        const foundKey = Object.entries(normOptions).find(([_, val]) => val.trim() === String(q.correct_answer || '').trim());
        if (foundKey) {
          correctOpt = foundKey[0];
        } else {
          correctOpt = normalizeOptionKey(q.correct_option || 'A', 'A');
        }
      }

      const rawImg = q.image || q.question_image || (Array.isArray(q.images) && q.images[0]) || (Array.isArray(q.question_images) && q.question_images[0]) || '';
      const rawImgs = Array.isArray(q.images) && q.images.length > 0 ? q.images : (Array.isArray(q.question_images) && q.question_images.length > 0 ? q.question_images : (rawImg ? [rawImg] : []));
      const rawExpImg = q.explanation_image || q.solution_image || (Array.isArray(q.explanation_images) && q.explanation_images[0]) || (Array.isArray(q.solution_images) && q.solution_images[0]) || '';
      const rawExpImgs = Array.isArray(q.explanation_images) && q.explanation_images.length > 0 ? q.explanation_images : (Array.isArray(q.solution_images) && q.solution_images.length > 0 ? q.solution_images : (rawExpImg ? [rawExpImg] : []));

      const normQImg = normalizeQuizImageUrl(rawImg, item);
      const normQImgs = rawImgs.map((u: string) => normalizeQuizImageUrl(u, item)).filter(Boolean);
      const normSImg = normalizeQuizImageUrl(rawExpImg, item);
      const normSImgs = rawExpImgs.map((u: string) => normalizeQuizImageUrl(u, item)).filter(Boolean);

      const qItem: Question = {
        id: String(q.id || idx + 1),
        topic: q.topic || q.section_en || q.section || 'General Studies',
        subtopic: q.subtopic || '',
        difficulty: q.difficulty || getDefaultDifficulty(idx),
        question: q.question || '',
        options: normOptions,
        correct_answer: correctOpt,
        solution: q.solution || q.explanation || '',
        image: normQImg || (normQImgs[0] || ''),
        images: normQImgs,
        explanation_image: normSImg || (normSImgs[0] || ''),
        explanation_images: normSImgs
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

  // 2. Fallback to extracting from HTML/text content if questions array was empty
  if (parsedQuestions.length === 0 && item.content) {
    const raw = extractQuestionsFromContent(item.content);
    if (raw && raw.length > 0) {
      parsedQuestions = raw.map((q, idx) => {
        const qItem: Question = {
          id: String(q.id || idx + 1),
          topic: q.topic || 'General Studies',
          subtopic: '',
          difficulty: q.difficulty || getDefaultDifficulty(idx),
          question: q.question,
          options: {
            A: q.options?.A || '',
            B: q.options?.B || '',
            C: q.options?.C || '',
            D: q.options?.D || '',
            ...(q.options?.E ? { E: q.options.E } : {})
          },
          correct_answer: q.correct_answer,
          solution: q.solution || '',
          image: q.image || ''
        };
        if (q.question_en) qItem.question_en = q.question_en;
        if (q.question_hi) qItem.question_hi = q.question_hi;
        if (q.options_en) qItem.options_en = q.options_en;
        if (q.options_hi) qItem.options_hi = q.options_hi;
        if (q.solution_en) qItem.solution_en = q.solution_en;
        if (q.solution_hi) qItem.solution_hi = q.solution_hi;
        return qItem;
      });
    }
  }

  // Ensure solution is never empty for any question
  parsedQuestions.forEach(q => {
    if (!q.solution || !q.solution.trim()) {
      const optText = q.options && q.options[q.correct_answer] ? q.options[q.correct_answer] : '';
      q.solution = optText
        ? `इस प्रश्न का सही उत्तर विकल्प (${q.correct_answer}): "${optText}" है।`
        : `इस प्रश्न का सही उत्तर विकल्प (${q.correct_answer}) है।`;
    }
  });

  const marks =
    item.marksPerQuestion !== undefined && item.marksPerQuestion !== null && item.marksPerQuestion !== '' && !Number.isNaN(Number(item.marksPerQuestion))
      ? Number(item.marksPerQuestion)
      : 4;
  const neg =
    item.negativeMarks !== undefined && item.negativeMarks !== null && item.negativeMarks !== ''
      ? parseQuizMarkValue(item.negativeMarks, 1)
      : 1;
  const pattern = resolveQuizPattern({ ...item, negativeMarks: neg }, parsedQuestions);
  if (pattern.requireFifthOptionForSkip) {
    parsedQuestions = parsedQuestions.map(q => ensureFifthOptionOnQuestion(q, pattern));
  }
  const qCount = parsedQuestions.length > 0 ? parsedQuestions.length : (Number(item.totalQuestions) || 150);

  return {
    id: cleanId,
    slug: item.slug || cleanId,
    exam: item.exam || 'BSSC CGL',
    examSlug,
    setSlug,
    urlPath,
    subject: item.subject || `${item.exam || 'Exam'} ${item.set || 'Set'}`,
    title: item.title,
    subtitle: item.description || item.subtitle || `${qCount} Questions • Full Syllabus Mock Test`,
    description: item.description || item.subtitle || '',
    content: item.content || '',
    total_questions: qCount,
    durationMinutes: Number(item.durationMinutes) || 135,
    marksPerQuestion: marks,
    negativeMarks: neg,
    optionCount: pattern.optionCount,
    requireFifthOptionForSkip: pattern.requireFifthOptionForSkip,
    unattemptedOption: pattern.unattemptedOption,
    unattemptedOptionLabel: pattern.unattemptedOptionLabel,
    unattemptedNegativeMarks: pattern.unattemptedNegativeMarks,
    totalMarks: Number((qCount * marks).toFixed(2)),
    category: item.category || 'BIHAR GOVT EXAMS',
    badge: item.badge || 'Live CBT Mock',
    topicsSummary: item.topicsSummary || { 'General Studies': qCount },
    questions: parsedQuestions
  };
}

export default function StudyQuizPage({ initialSlug = 'bssc-cgl-set-1', initialMode = 'hub', initialSet }: StudyQuizPageProps) {
  const initialBaseSets = useMemo(() => {
    const staticSets = getAllQuizSets();
    if (initialSet) {
      const converted = normalizeToQuizSet(initialSet);
      return [converted, ...staticSets.filter(s => s.id !== converted.id && s.slug !== converted.slug)];
    }
    return staticSets;
  }, [initialSet]);

  const [allSets, setAllSets] = useState<QuizSet[]>(initialBaseSets);
  const [selectedSet, setSelectedSet] = useState<QuizSet>(() => {
    if (initialSet && Array.isArray(initialSet.questions) && initialSet.questions.length > 0) {
      return normalizeToQuizSet(initialSet);
    }
    const staticMatch = getQuizSetByExamAndSet(initialSet?.examSlug || '', initialSet?.setSlug || '') ||
                        getQuizSetBySlug(initialSlug) ||
                        getQuizSetBySlug(initialSet?.slug || '') ||
                        getQuizSetBySlug(initialSet?.id || '');
    if (staticMatch && Array.isArray(staticMatch.questions) && staticMatch.questions.length > 0) {
      return initialSet ? { ...normalizeToQuizSet(initialSet), questions: staticMatch.questions, total_questions: staticMatch.questions.length } : staticMatch;
    }
    if (initialSet) return normalizeToQuizSet(initialSet);
    return getQuizSetBySlug(initialSlug) || initialBaseSets[0];
  });

  const [mode, setMode] = useState<'hub' | 'study' | 'test' | 'result'>(initialMode);
  const [hubSearchQuery, setHubSearchQuery] = useState<string>('');
  const [hubSelectedExam, setHubSelectedExam] = useState<string>('ALL');
  const [customExamFilters, setCustomExamFilters] = useState<string[]>(DEFAULT_EXAM_FILTERS);

  // ───────── STUDY MODE STATE ─────────
  const [studyTopic, setStudyTopic] = useState<string>('All');
  const [studyDifficulty, setStudyDifficulty] = useState<string>('All');
  const [studySearch, setStudySearch] = useState<string>('');
  const [revealedAnswers, setRevealedAnswers] = useState<{ [qId: string]: boolean }>({});
  const [userSelectedOptions, setUserSelectedOptions] = useState<{ [qId: string]: string }>({});
  const [bookmarkedQuestions, setBookmarkedQuestions] = useState<string[]>([]);
  const [showOnlyBookmarked, setShowOnlyBookmarked] = useState<boolean>(false);
  const [studyStatusFilter, setStudyStatusFilter] = useState<'all' | 'correct' | 'incorrect' | 'skipped' | 'blank_penalty'>('all');

  // ───────── TEST MODE STATE ─────────
  const [testTimeRemaining, setTestTimeRemaining] = useState<number>(() => (selectedSet?.durationMinutes || 135) * 60);
  const [isTestRunning, setIsTestRunning] = useState<boolean>(() => initialMode === 'test');
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState<number>(0);
  const [testAnswers, setTestAnswers] = useState<{ [qId: string]: string }>({});
  const [markedForReview, setMarkedForReview] = useState<{ [qId: string]: boolean }>({});
  const [visitedQuestions, setVisitedQuestions] = useState<{ [qId: string]: boolean }>({});
  const [testSectionFilter, setTestSectionFilter] = useState<string>('All');
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState<boolean>(false);
  const [isResultReadyModalOpen, setIsResultReadyModalOpen] = useState<boolean>(false);
  const [showPaletteMobile, setShowPaletteMobile] = useState<boolean>(false);
  const [hasSubmittedTest, setHasSubmittedTest] = useState<boolean>(false);
  const [resultReviewTab, setResultReviewTab] = useState<ResultReviewTab | null>(null);
  const [resultSubjectFilter, setResultSubjectFilter] = useState<string>('All');
  const [wrongGroupOpen, setWrongGroupOpen] = useState<boolean>(true);
  const [correctGroupOpen, setCorrectGroupOpen] = useState<boolean>(true);
  const [quizLanguage, setQuizLanguage] = useState<QuizLanguage>('both');
  const [translatedTexts, setTranslatedTexts] = useState<Record<string, string>>({});
  const [translationWarning, setTranslationWarning] = useState<string>('');
  const [isTranslating, setIsTranslating] = useState<boolean>(false);
  const translatedTextsRef = useRef<Record<string, string>>({});
  const pendingTranslationQueueRef = useRef<{ text: string; targetLang: 'en' | 'hi' }[]>([]);
  const inFlightTranslationKeysRef = useRef<Set<string>>(new Set());
  const translationFlushTimerRef = useRef<NodeJS.Timeout | null>(null);
  const resultReviewRef = useRef<HTMLDivElement | null>(null);
  const resultTabRefs = useRef<{ [key in ResultReviewTab]?: HTMLButtonElement | null }>({});
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Restore saved quiz language & cached translations asynchronously
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled || typeof window === 'undefined') return;
      try {
        const savedLang = localStorage.getItem('careerdiary_quiz_lang');
        if (savedLang === 'both' || savedLang === 'hi' || savedLang === 'en') {
          setQuizLanguage(savedLang);
        }
      } catch (_) {}
      const cached = loadQuizTranslationCache();
      if (Object.keys(cached).length > 0) {
        translatedTextsRef.current = { ...cached, ...translatedTextsRef.current };
        setTranslatedTexts(prev => ({ ...cached, ...prev }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const changeQuizLanguage = (lang: QuizLanguage) => {
    setQuizLanguage(lang);
    setTranslationWarning('');
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('careerdiary_quiz_lang', lang);
      } catch (_) {}
    }
  };

  const isFlushingTranslationRef = useRef<boolean>(false);

  const flushTranslationQueue = useCallback(async () => {
    if (isFlushingTranslationRef.current) return;
    isFlushingTranslationRef.current = true;
    setIsTranslating(true);

    try {
      while (pendingTranslationQueueRef.current.length > 0) {
        const queue = pendingTranslationQueueRef.current;
        const batchByLang: { en: string[]; hi: string[] } = { en: [], hi: [] };
        const seen = new Set<string>();
        const remaining: { text: string; targetLang: 'en' | 'hi' }[] = [];

        for (const item of queue) {
          const key = `${item.targetLang}:${item.text}`;
          if (translatedTextsRef.current[key] || seen.has(key)) continue;
          seen.add(key);
          if (batchByLang[item.targetLang].length < 16) {
            batchByLang[item.targetLang].push(item.text);
            inFlightTranslationKeysRef.current.add(key);
          } else {
            remaining.push(item);
          }
        }

        pendingTranslationQueueRef.current = remaining;
        const targets: ('en' | 'hi')[] = (['en', 'hi'] as const).filter(l => batchByLang[l].length > 0);
        if (targets.length === 0) break;

        for (const targetLang of targets) {
          const texts = batchByLang[targetLang];
          try {
            const { translations, fallbackCount } = await translateTextsSmart(texts, targetLang);
            const updates: Record<string, string> = {};
            texts.forEach((orig, idx) => {
              const tr = translations[idx];
              if (tr && tr.trim() && tr.trim() !== orig.trim()) {
                updates[`${targetLang}:${orig}`] = tr.trim();
              }
            });
            if (Object.keys(updates).length > 0) {
              const merged = { ...translatedTextsRef.current, ...updates };
              translatedTextsRef.current = merged;
              setTranslatedTexts(merged);
              saveQuizTranslationCache(merged);
            }
            if (fallbackCount > 0) {
              setTranslationWarning('कुछ वाक्यों का अनुवाद अस्थायी रूप से उपलब्ध नहीं हो सका — मूल भाषा दिखाई जा रही है।');
            } else {
              setTranslationWarning('');
            }
          } catch (_) {
            setTranslationWarning('अनुवाद लोड करने में समस्या आई — मूल भाषा दिखाई जा रही है।');
          } finally {
            texts.forEach(orig => inFlightTranslationKeysRef.current.delete(`${targetLang}:${orig}`));
          }
        }
      }
    } finally {
      isFlushingTranslationRef.current = false;
      if (inFlightTranslationKeysRef.current.size === 0 && pendingTranslationQueueRef.current.length === 0) {
        setIsTranslating(false);
      }
    }
  }, []);

  const queueQuestionTranslation = useCallback(
    (q: Question | undefined, includeSolution: boolean) => {
      if (!q) return;
      const fields: { raw: string; hi?: string; en?: string }[] = [
        { raw: q.question, hi: q.question_hi, en: q.question_en },
        ...Object.entries(q.options || {}).map(([k, val]) => ({
          raw: val,
          hi: q.options_hi?.[k],
          en: q.options_en?.[k]
        }))
      ];
      if (includeSolution && q.solution) {
        fields.push({ raw: q.solution, hi: q.solution_hi, en: q.solution_en });
      }

      let added = false;
      for (const f of fields) {
        const res = resolveBilingualText(f.raw, f.hi, f.en, translatedTextsRef.current);
        const needed = res.needsTranslationFor;
        if (!needed) continue;
        if (quizLanguage !== 'both' && quizLanguage !== needed) continue;
        const cleanRaw = (f.raw || '').trim();
        const key = `${needed}:${cleanRaw}`;
        if (!cleanRaw || translatedTextsRef.current[key] || inFlightTranslationKeysRef.current.has(key)) continue;
        pendingTranslationQueueRef.current.push({ text: cleanRaw, targetLang: needed });
        added = true;
      }

      if (added) {
        if (translationFlushTimerRef.current) clearTimeout(translationFlushTimerRef.current);
        translationFlushTimerRef.current = setTimeout(() => {
          flushTranslationQueue();
        }, 40);
      }
    },
    [quizLanguage, flushTranslationQueue]
  );

  useEffect(() => {
    return () => {
      if (translationFlushTimerRef.current) clearTimeout(translationFlushTimerRef.current);
    };
  }, []);

  const mergeDynamicSets = (firestoreItems: any[]) => {
    const dynamicConverted = (firestoreItems || []).map(normalizeToQuizSet);
    const dynamicIds = new Set(dynamicConverted.map(s => s.id));
    const merged = [
      ...dynamicConverted,
      ...initialBaseSets.filter(b => !dynamicIds.has(b.id) && !dynamicIds.has(b.slug))
    ];
    setAllSets(merged);

    const match = merged.find(s => {
      const sExam = s.examSlug || '';
      const sSet = s.setSlug || '';
      const initialClean = initialSlug.toLowerCase().replace(/[-_]/g, '');
      return s.slug === initialSlug || s.id === initialSlug || s.setSlug === initialSlug || sSet === initialClean;
    });

    if (match) {
      const currentQuestions = selectedSet?.questions;
      const currentHasFull = Array.isArray(currentQuestions) && currentQuestions.length > 3;

      if (currentHasFull) {
        match.questions = currentQuestions;
        setSelectedSet(prev => ({ ...match, questions: prev.questions }));
      } else if (!match.questions || match.questions.length <= 3) {
        const staticMatch = getQuizSetByExamAndSet(match.examSlug || '', match.setSlug || '') ||
                            getQuizSetBySlug(match.slug) ||
                            getQuizSetBySlug(match.id);
        if (staticMatch && staticMatch.questions && staticMatch.questions.length > 3) {
          match.questions = staticMatch.questions;
          setSelectedSet(prev => ({ ...match, questions: staticMatch.questions }));
        } else {
          fetchTestSeriesBySlug(match.slug || match.id).then((fullDoc: any) => {
            if (fullDoc && Array.isArray(fullDoc.questions) && fullDoc.questions.length > 0) {
              const norm = normalizeToQuizSet(fullDoc);
              setSelectedSet(norm);
              setAllSets(prev => prev.map(s => (s.id === norm.id || s.slug === norm.slug ? norm : s)));
            }
          }).catch(() => {});
        }
      } else {
        setSelectedSet(match);
      }
      setTestTimeRemaining(match.durationMinutes * 60);
    }
  };

  // Load full questions if selectedSet is missing questions or is chunked (e.g. dynamic set from summary list)
  useEffect(() => {
    const isMissingFull = selectedSet && (
      !selectedSet.questions ||
      selectedSet.questions.length <= 3 ||
      (selectedSet as any).isChunked ||
      selectedSet.questions.length < (selectedSet.total_questions || 150)
    );
    if (isMissingFull) {
      const staticMatch = getQuizSetByExamAndSet(selectedSet.examSlug || '', selectedSet.setSlug || '') ||
                          getQuizSetBySlug(selectedSet.slug) ||
                          getQuizSetBySlug(selectedSet.id);
      if (staticMatch && staticMatch.questions && staticMatch.questions.length > 3) {
        setSelectedSet(prev => ({ ...prev, questions: staticMatch.questions, total_questions: staticMatch.questions.length }));
        return;
      }

      fetchTestSeriesBySlug(selectedSet.slug || selectedSet.id).then((fullDoc: any) => {
        if (fullDoc && Array.isArray(fullDoc.questions) && fullDoc.questions.length > 0) {
          const norm = normalizeToQuizSet(fullDoc);
          setSelectedSet(norm);
          setAllSets(prev => prev.map(s => (s.id === norm.id || s.slug === norm.slug ? norm : s)));
        }
      }).catch(err => {
        console.warn('Could not fetch full test series questions:', err);
      });
    }
  }, [selectedSet?.id, selectedSet?.slug]);

  // Subscribe to real-time Test Series updates from Firestore
  useEffect(() => {
    let active = true;
    let unsubscribe: any = null;
    fetchTestSeriesOnce().then((items: any[]) => {
      if (active && Array.isArray(items) && items.length > 0) {
        mergeDynamicSets(items);
      }
    }).catch(() => {});

    const cachedExams = loadCachedExamFilters();
    if (cachedExams && cachedExams.length > 0) {
      setCustomExamFilters(cachedExams);
    }
    const isAdminUser = typeof window !== 'undefined' && (
      localStorage.getItem('career_diary_admin') === 'true' ||
      window.location.search.includes('admin')
    );
    const lastExamFetch = typeof window !== 'undefined' ? Number(localStorage.getItem(EXAM_FILTERS_TS_KEY) || 0) : 0;
    if (isAdminUser) {
      fetchExamFiltersOnce(true).then((fresh: any) => {
        const cleaned = parseExamFilterList(fresh);
        if (active && cleaned.length > 0) {
          saveCachedExamFilters(cleaned);
          setCustomExamFilters(cleaned);
        }
      }).catch(() => {});
    } else if (Date.now() - lastExamFetch >= 300000 || !cachedExams) {
      fetch('/api/exam-filters')
        .then(res => res.ok ? res.json() : Promise.reject())
        .then(fresh => {
          const cleaned = parseExamFilterList(fresh);
          if (active && cleaned.length > 0) {
            saveCachedExamFilters(cleaned);
            setCustomExamFilters(cleaned);
          }
        })
        .catch(() => {
          fetchExamFiltersOnce(false).then((fresh: any) => {
            const cleaned = parseExamFilterList(fresh);
            if (active && cleaned.length > 0) {
              saveCachedExamFilters(cleaned);
              setCustomExamFilters(cleaned);
            }
          }).catch(() => {});
        });
    }

    return () => {
      active = false;
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [initialSlug]);

  const hubExams = useMemo(
    () => buildExamFilterOptions(customExamFilters, allSets),
    [customExamFilters, allSets]
  );

  const filteredHubSets = useMemo(() => {
    const q = hubSearchQuery.trim().toLowerCase();
    return allSets.filter((set) => {
      const matchesSearch =
        !q ||
        (set.title && set.title.toLowerCase().includes(q)) ||
        (set.exam && set.exam.toLowerCase().includes(q)) ||
        (set.subject && set.subject.toLowerCase().includes(q)) ||
        (set.subtitle && set.subtitle.toLowerCase().includes(q)) ||
        (set.description && set.description.toLowerCase().includes(q)) ||
        (set.category && set.category.toLowerCase().includes(q)) ||
        Object.keys(set.topicsSummary || {}).some(t => t.toLowerCase().includes(q));
      const matchesExam = matchesExamFilter(set, hubSelectedExam);
      return matchesSearch && matchesExam;
    });
  }, [allSets, hubSearchQuery, hubSelectedExam]);

  // ───────── TEST / STUDY NAVIGATION ACTIONS ─────────
  const startTest = () => {
    const totalSecs = (selectedSet?.durationMinutes || 135) * 60;
    setTestTimeRemaining(totalSecs);
    setTestAnswers({});
    setMarkedForReview({});
    setVisitedQuestions({});
    setCurrentQuestionIndex(0);
    setHasSubmittedTest(false);
    setResultReviewTab(null);
    setResultSubjectFilter('All');
    setWrongGroupOpen(true);
    setCorrectGroupOpen(true);
    setStudyStatusFilter('all');
    setIsTestRunning(true);
    setMode('test');
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('mode', 'test');
        window.history.pushState({}, '', url.toString());
      } catch (_) {}
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const startStudy = () => {
    setIsTestRunning(false);
    setMode('study');
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('mode', 'study');
        window.history.pushState({}, '', url.toString());
      } catch (_) {}
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleFinalSubmit = () => {
    setIsTestRunning(false);
    setIsSubmitModalOpen(false);
    setHasSubmittedTest(true);
    setResultReviewTab(null);
    setResultSubjectFilter('All');
    setWrongGroupOpen(true);
    setCorrectGroupOpen(true);
    setIsResultReadyModalOpen(true);
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('mode', 'result');
        window.history.pushState({}, '', url.toString());
      } catch (_) {}
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  // Sync mode with initialMode prop updates
  useEffect(() => {
    if (initialMode === 'test') {
      setIsTestRunning(true);
      setMode('test');
    } else if (initialMode === 'study') {
      setMode('study');
    }
  }, [initialMode]);

  // Load bookmarks and URL query params
  useEffect(() => {
    try {
      const saved = localStorage.getItem('careerdiary_quiz_bookmarks');
      if (saved) setBookmarkedQuestions(JSON.parse(saved));
    } catch (_) {}

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlMode = params.get('mode');
      if (urlMode === 'test') {
        startTest();
      } else if (urlMode === 'study') {
        setMode('study');
      }
    }
  }, []);

  const toggleBookmark = (qId: string) => {
    setBookmarkedQuestions(prev => {
      const next = prev.includes(qId) ? prev.filter(id => id !== qId) : [...prev, qId];
      try {
        localStorage.setItem('careerdiary_quiz_bookmarks', JSON.stringify(next));
      } catch (_) {}
      return next;
    });
  };

  // Test Timer countdown
  useEffect(() => {
    if (mode === 'test' && isTestRunning) {
      timerRef.current = setInterval(() => {
        setTestTimeRemaining(prev => {
          if (prev <= 1) {
            clearInterval(timerRef.current!);
            handleFinalSubmit();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [mode, isTestRunning]);

  // Mark visited question in test mode
  useEffect(() => {
    if (mode === 'test' && selectedSet.questions[currentQuestionIndex]) {
      const qId = selectedSet.questions[currentQuestionIndex].id;
      setVisitedQuestions(prev => ({ ...prev, [qId]: true }));
    }
  }, [currentQuestionIndex, mode, selectedSet]);

  // Format seconds to HH:MM:SS
  const formatTime = (secs: number) => {
    const hours = Math.floor(secs / 3600);
    const minutes = Math.floor((secs % 3600) / 60);
    const seconds = secs % 60;
    if (hours > 0) {
      return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    }
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  // ───────── STUDY MODE FILTERING ─────────
  const questionNumberById = useMemo(() => {
    const map: { [qId: string]: number } = {};
    selectedSet.questions.forEach((q, idx) => {
      if (!(q.id in map)) {
        map[q.id] = idx + 1;
      }
    });
    return map;
  }, [selectedSet]);

  const selectedPattern = useMemo(
    () => resolveQuizPattern(selectedSet, selectedSet?.questions),
    [selectedSet]
  );
  const skipOptionKey = selectedPattern.unattemptedOption || DEFAULT_FIFTH_OPTION_KEY;
  const blankNegLabel = formatQuizMark(selectedPattern.unattemptedNegativeMarks);

  const filteredStudyQuestions = useMemo(() => {
    return selectedSet.questions.filter(q => {
      if (studyTopic !== 'All' && q.topic !== studyTopic) return false;
      if (studyDifficulty !== 'All' && q.difficulty !== studyDifficulty) return false;
      if (showOnlyBookmarked && !bookmarkedQuestions.includes(q.id)) return false;
      if (hasSubmittedTest && studyStatusFilter !== 'all') {
        const evalRes = evaluateQuestionAttempt(testAnswers[q.id], q.correct_answer, selectedSet.marksPerQuestion, selectedSet.negativeMarks, selectedPattern);
        if (studyStatusFilter === 'correct' && evalRes.status !== 'correct') return false;
        if (studyStatusFilter === 'incorrect' && evalRes.status !== 'incorrect') return false;
        if (studyStatusFilter === 'blank_penalty' && evalRes.status !== 'blank_penalty') return false;
        if (studyStatusFilter === 'skipped' && evalRes.status !== 'skipped') return false;
      }
      if (studySearch.trim()) {
        const query = studySearch.toLowerCase().trim();
        const inQ =
          q.question.toLowerCase().includes(query) ||
          (q.question_en || '').toLowerCase().includes(query) ||
          (q.question_hi || '').toLowerCase().includes(query) ||
          (translatedTexts[`en:${q.question.trim()}`] || '').toLowerCase().includes(query) ||
          (translatedTexts[`hi:${q.question.trim()}`] || '').toLowerCase().includes(query);
        const inSol =
          (q.solution || '').toLowerCase().includes(query) ||
          (q.solution_en || '').toLowerCase().includes(query) ||
          (q.solution_hi || '').toLowerCase().includes(query);
        const inOpt = Object.entries(q.options).some(([k, o]) =>
          o.toLowerCase().includes(query) ||
          (q.options_en?.[k] || '').toLowerCase().includes(query) ||
          (q.options_hi?.[k] || '').toLowerCase().includes(query) ||
          (translatedTexts[`en:${o.trim()}`] || '').toLowerCase().includes(query) ||
          (translatedTexts[`hi:${o.trim()}`] || '').toLowerCase().includes(query)
        );
        if (!inQ && !inSol && !inOpt) return false;
      }
      return true;
    });
  }, [selectedSet, selectedPattern, studyTopic, studyDifficulty, showOnlyBookmarked, bookmarkedQuestions, studySearch, hasSubmittedTest, studyStatusFilter, testAnswers, translatedTexts]);

  const uniqueTopics = useMemo(() => {
    const topics = Array.from(new Set(selectedSet.questions.map(q => q.topic)));
    return ['All', ...topics];
  }, [selectedSet]);

  // ───────── TEST NAVIGATION & ACTIONS ─────────
  const handleSelectOptionInTest = (qId: string, optKey: string) => {
    setTestAnswers(prev => ({
      ...prev,
      [qId]: optKey
    }));
  };

  const clearCurrentResponse = () => {
    const currentQ = selectedSet.questions[currentQuestionIndex];
    if (!currentQ) return;
    setTestAnswers(prev => {
      const next = { ...prev };
      delete next[currentQ.id];
      return next;
    });
  };

  const toggleMarkForReview = () => {
    const currentQ = selectedSet.questions[currentQuestionIndex];
    if (!currentQ) return;
    setMarkedForReview(prev => ({
      ...prev,
      [currentQ.id]: !prev[currentQ.id]
    }));
  };

  // ───────── TEST SCORE CARD CALCULATION ─────────
  const testResults = useMemo(() => {
    let correct = 0;
    let incorrect = 0;
    let skipped = 0;
    let safeSkipped = 0;
    let blankPenalty = 0;
    const topicStats: { [t: string]: { total: number; correct: number; incorrect: number; skipped: number; blankPenalty: number } } = {};
    const reviewedQuestions: ReviewedQuestionItem[] = [];
    const correctList: ReviewedQuestionItem[] = [];
    const incorrectList: ReviewedQuestionItem[] = [];
    const skippedList: ReviewedQuestionItem[] = [];
    const blankPenaltyList: ReviewedQuestionItem[] = [];

    selectedSet.questions.forEach((q, idx) => {
      if (!topicStats[q.topic]) {
        topicStats[q.topic] = { total: 0, correct: 0, incorrect: 0, skipped: 0, blankPenalty: 0 };
      }
      topicStats[q.topic].total += 1;

      const rawUserAns = testAnswers[q.id];
      const userAns = rawUserAns ? rawUserAns.trim().toUpperCase() : '';
      const correctAns = (q.correct_answer || '').trim().toUpperCase();

      const evalRes = evaluateQuestionAttempt(userAns, correctAns, selectedSet.marksPerQuestion, selectedSet.negativeMarks, selectedPattern);

      if (evalRes.status === 'correct') {
        correct += 1;
        topicStats[q.topic].correct += 1;
      } else if (evalRes.status === 'incorrect') {
        incorrect += 1;
        topicStats[q.topic].incorrect += 1;
      } else if (evalRes.status === 'blank_penalty') {
        blankPenalty += 1;
        topicStats[q.topic].blankPenalty += 1;
      } else {
        skipped += 1;
        if (evalRes.isSafeSkipOption) safeSkipped += 1;
        topicStats[q.topic].skipped += 1;
      }

      const item: ReviewedQuestionItem = {
        question: q,
        qNumber: idx + 1,
        userAns,
        correctAns,
        status: evalRes.status,
        isSafeSkipOption: evalRes.isSafeSkipOption
      };
      reviewedQuestions.push(item);
      if (evalRes.status === 'correct') correctList.push(item);
      else if (evalRes.status === 'incorrect') incorrectList.push(item);
      else if (evalRes.status === 'blank_penalty') blankPenaltyList.push(item);
      else skippedList.push(item);
    });

    const totalQuestions = selectedSet.questions.length;
    const attempted = correct + incorrect;
    const breakdown = calculateQuizScoreBreakdown({
      correctCount: correct,
      incorrectCount: incorrect,
      blankPenaltyCount: blankPenalty,
      marksPerQuestion: selectedSet.marksPerQuestion,
      negativeMarks: selectedSet.negativeMarks,
      unattemptedNegativeMarks: selectedPattern.unattemptedNegativeMarks,
      requireFifthOptionForSkip: selectedPattern.requireFifthOptionForSkip
    });
    const { positiveTotal, incorrectPenaltyTotal, blankPenaltyTotal, rawScore, score } = breakdown;
    const percentage = selectedSet.totalMarks > 0 ? ((score / selectedSet.totalMarks) * 100).toFixed(1) : '0.0';
    const accuracy = attempted > 0 ? ((correct / attempted) * 100).toFixed(1) : '0';
    const timeSpentSecs = (selectedSet.durationMinutes * 60) - testTimeRemaining;

    return {
      totalQuestions,
      attempted,
      correct,
      incorrect,
      skipped,
      safeSkipped,
      blankPenalty,
      positiveTotal,
      incorrectPenaltyTotal,
      blankPenaltyTotal,
      score,
      rawScore,
      percentage,
      accuracy,
      timeSpentSecs,
      topicStats,
      reviewedQuestions,
      correctList,
      incorrectList,
      skippedList,
      blankPenaltyList
    };
  }, [selectedSet, selectedPattern, testAnswers, testTimeRemaining]);

  const activeResultTab: ResultReviewTab = resultReviewTab ?? (testResults.attempted > 0 ? 'attempted' : 'all');

  const openResultReview = (tab: ResultReviewTab, subject: string = 'All', scrollToReview: boolean = true) => {
    setResultReviewTab(tab);
    setResultSubjectFilter(subject);
    if (tab === 'attempted') {
      setWrongGroupOpen(true);
      setCorrectGroupOpen(true);
    } else if (tab === 'incorrect') {
      setWrongGroupOpen(true);
    } else if (tab === 'correct') {
      setCorrectGroupOpen(true);
    }
    if (scrollToReview && typeof window !== 'undefined' && resultReviewRef.current) {
      resultReviewRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const scrollToReviewedQuestion = (qNumber: number) => {
    if (typeof document === 'undefined') return;
    const el = document.getElementById(`result-q-${qNumber}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const renderLanguageToggle = (compact: boolean = false) => {
    const langOptions: { id: QuizLanguage; label: string; shortLabel: string }[] = [
      { id: 'both', label: 'दोनों (HI + EN)', shortLabel: 'दोनों' },
      { id: 'hi', label: 'हिंदी (Hindi)', shortLabel: 'हिंदी' },
      { id: 'en', label: 'English', shortLabel: 'English' }
    ];
    return (
      <div
        className="notranslate"
        translate="no"
        role="group"
        aria-label="Test language selection"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '3px',
          backgroundColor: '#f1f5f9',
          border: '1px solid #cbd5e1',
          borderRadius: '8px',
          padding: '3px',
          flexWrap: 'wrap'
        }}
      >
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: compact ? '0 6px' : '0 8px',
            fontSize: '0.76rem',
            fontWeight: 700,
            color: '#475569'
          }}
        >
          <Languages size={14} color="#2563eb" />
          {!compact && <span>भाषा:</span>}
        </span>
        {langOptions.map(opt => {
          const active = quizLanguage === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              onClick={() => changeQuizLanguage(opt.id)}
              style={{
                padding: compact ? '4px 9px' : '5px 11px',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: active ? '#2563eb' : 'transparent',
                color: active ? '#ffffff' : '#334155',
                fontSize: compact ? '0.76rem' : '0.8rem',
                fontWeight: 700,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                boxShadow: active ? '0 1px 3px rgba(37, 99, 235, 0.3)' : 'none',
                transition: 'all 0.15s ease'
              }}
            >
              {compact ? opt.shortLabel : opt.label}
            </button>
          );
        })}
      </div>
    );
  };

  const renderLocalizedText = (
    rawText: string,
    explicitHi?: string,
    explicitEn?: string,
    variant: 'block' | 'option' = 'block'
  ) => {
    const res = resolveBilingualText(rawText, explicitHi, explicitEn, translatedTexts);
    const hasBothDistinct = Boolean(res.hi && res.en && res.hi.trim() !== res.en.trim());

    if (quizLanguage === 'hi') {
      return (
        <>
          <span>{res.hi || res.en || rawText}</span>
          {res.needsTranslationFor === 'hi' && (
            <span style={{ display: 'block', fontSize: '0.74rem', color: '#64748b', marginTop: '4px', fontWeight: 500 }}>
              {isTranslating ? 'हिंदी में अनुवाद हो रहा है...' : ''}
            </span>
          )}
        </>
      );
    }

    if (quizLanguage === 'en') {
      return (
        <>
          <span>{res.en || res.hi || rawText}</span>
          {res.needsTranslationFor === 'en' && (
            <span style={{ display: 'block', fontSize: '0.74rem', color: '#64748b', marginTop: '4px', fontWeight: 500 }}>
              {isTranslating ? 'Translating to English...' : ''}
            </span>
          )}
        </>
      );
    }

    // quizLanguage === 'both'
    if (hasBothDistinct) {
      if (variant === 'option') {
        return (
          <span style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
            <span>{res.hi}</span>
            <span style={{ fontSize: '0.86em', opacity: 0.88, fontWeight: 500, borderTop: '1px dashed #cbd5e1', paddingTop: '2px' }}>
              {res.en}
            </span>
          </span>
        );
      }
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ whiteSpace: 'pre-line' }}>{res.hi}</div>
          <div
            style={{
              whiteSpace: 'pre-line',
              paddingTop: '8px',
              borderTop: '1px dashed #cbd5e1',
              color: '#334155',
              fontSize: '0.94em',
              fontWeight: 500
            }}
          >
            <span
              className="notranslate"
              translate="no"
              style={{
                display: 'inline-block',
                fontSize: '0.68rem',
                fontWeight: 800,
                backgroundColor: '#eff6ff',
                color: '#1d4ed8',
                padding: '1px 6px',
                borderRadius: '4px',
                marginRight: '6px',
                verticalAlign: 'middle'
              }}
            >
              EN
            </span>
            {res.en}
          </div>
        </div>
      );
    }

    return (
      <>
        <span>{res.hi || res.en || rawText}</span>
        {res.needsTranslationFor && isTranslating && (
          <span style={{ display: 'block', fontSize: '0.74rem', color: '#64748b', marginTop: '4px', fontWeight: 500 }}>
            {res.needsTranslationFor === 'en' ? 'Loading English translation...' : 'हिंदी अनुवाद लोड हो रहा है...'}
          </span>
        )}
      </>
    );
  };

  const renderLocalizedOptionContent = (q: Question, optKey: string, optText: string) => {
    const trimmed = (optText || '').trim();
    if (!trimmed && !q.options_en?.[optKey] && !q.options_hi?.[optKey]) {
      return `विकल्प (${optKey})`;
    }
    if (
      /<img\b/i.test(trimmed) ||
      /^https?:\/\/.*\.(?:png|jpg|jpeg|gif|webp|svg)(\?.*)?$/i.test(trimmed)
    ) {
      return renderOptionContent(optText);
    }
    return renderLocalizedText(optText, q.options_hi?.[optKey], q.options_en?.[optKey], 'option');
  };

  const renderResultQuestionCard = (item: ReviewedQuestionItem) => {
    const { question: q, qNumber, userAns, correctAns, status, isSafeSkipOption } = item;
    const isCorrect = status === 'correct';
    const isIncorrect = status === 'incorrect';
    const isBlankPenalty = status === 'blank_penalty';
    const isSafeSkip = status === 'skipped' && Boolean(isSafeSkipOption);
    const borderColor = isCorrect ? '#86efac' : isIncorrect ? '#fca5a5' : isBlankPenalty ? '#fdba74' : isSafeSkip ? '#bae6fd' : '#e2e8f0';
    const headerBg = isCorrect ? '#f0fdf4' : isIncorrect ? '#fef2f2' : isBlankPenalty ? '#fff7ed' : isSafeSkip ? '#f0f9ff' : '#f8fafc';
    const statusBadgeBg = isCorrect ? '#dcfce7' : isIncorrect ? '#fee2e2' : isBlankPenalty ? '#ffedd5' : isSafeSkip ? '#e0f2fe' : '#f1f5f9';
    const statusBadgeColor = isCorrect ? '#166534' : isIncorrect ? '#991b1b' : isBlankPenalty ? '#9a3412' : isSafeSkip ? '#075985' : '#475569';
    const statusBadgeText = isCorrect
      ? `सही उत्तर (+${selectedSet.marksPerQuestion})`
      : isIncorrect
        ? `गलत उत्तर (-${formatQuizMarkRule(selectedSet.negativeMarks)})`
        : isBlankPenalty
          ? `बिना ${skipOptionKey} छोड़ा (-${blankNegLabel})`
          : isSafeSkip
            ? `विकल्प ${skipOptionKey} — अनुत्तरित (0 अंक)`
            : 'छोड़ा गया (Skipped • 0)';

    return (
      <article
        key={`${q.id}-${qNumber}`}
        id={`result-q-${qNumber}`}
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '12px',
          border: `1.5px solid ${borderColor}`,
          overflow: 'hidden',
          boxShadow: '0 2px 6px rgba(15, 23, 42, 0.04)'
        }}
      >
        {/* Question Header Strip */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            padding: '12px 16px',
            backgroundColor: headerBg,
            borderBottom: `1px solid ${borderColor}`
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span
              style={{
                fontSize: '0.8rem',
                fontWeight: 800,
                backgroundColor: isCorrect ? '#15803d' : isIncorrect ? '#dc2626' : isBlankPenalty ? '#ea580c' : isSafeSkip ? '#0284c7' : '#334155',
                color: '#ffffff',
                padding: '3px 10px',
                borderRadius: '6px'
              }}
            >
              Q.{qNumber}
            </span>
            <span
              style={{
                fontSize: '0.76rem',
                fontWeight: 700,
                color: '#1e40af',
                backgroundColor: '#eff6ff',
                padding: '3px 9px',
                borderRadius: '6px',
                border: '1px solid #dbeafe'
              }}
            >
              {q.topic}{q.subtopic ? ` • ${q.subtopic}` : ''}
            </span>
          </div>

          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '0.78rem',
              fontWeight: 700,
              padding: '4px 10px',
              borderRadius: '20px',
              backgroundColor: statusBadgeBg,
              color: statusBadgeColor,
              border: `1px solid ${borderColor}`
            }}
          >
            {isCorrect ? <CheckCircle2 size={14} /> : isIncorrect ? <XCircle size={14} /> : <AlertCircle size={14} />}
            {statusBadgeText}
          </span>
        </div>

        <div style={{ padding: '16px' }}>
          <VisibleQuestionTranslator
            question={q}
            quizLanguage={quizLanguage}
            includeSolution={true}
            onNeedTranslation={queueQuestionTranslation}
          />
          {/* Question Text */}
          <div style={{ fontSize: '0.98rem', fontWeight: 600, lineHeight: 1.6, color: '#0f172a', whiteSpace: 'pre-line', marginBottom: '14px' }}>
            {renderLocalizedText(q.question, q.question_hi, q.question_en, 'block')}
          </div>

          {/* Optional Question Images */}
          {(q.images && q.images.length > 0 ? q.images : (q.image ? [q.image] : [])).map((imgSrc, iIdx) => (
            <div key={iIdx} style={{ marginBottom: '14px', textAlign: 'center' }}>
              <img
                src={imgSrc}
                alt={`Question ${qNumber} diagram ${iIdx + 1}`}
                style={{ maxWidth: '100%', maxHeight: '280px', borderRadius: '8px', border: '1px solid #e2e8f0' }}
                onError={(e) => {
                  (e.currentTarget as HTMLElement).style.display = 'none';
                }}
              />
            </div>
          ))}

          {/* Options Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '10px', marginBottom: '14px' }}>
            {Object.entries(q.options).map(([optKey, optText]) => {
              const normKey = optKey.trim().toUpperCase();
              const isUserPick = userAns === normKey;
              const isRightOpt = correctAns === normKey;
              const isSkipOpt = isOptionSafeSkip(normKey, selectedPattern);

              let optBg = '#f8fafc';
              let optBorder = '#e2e8f0';
              let optColor = '#334155';
              let circleBg = '#e2e8f0';
              let circleColor = '#475569';

              if (isRightOpt) {
                optBg = '#f0fdf4';
                optBorder = '#4ade80';
                optColor = '#166534';
                circleBg = '#16a34a';
                circleColor = '#ffffff';
              } else if (isUserPick && isSkipOpt && isSafeSkip) {
                optBg = '#f0f9ff';
                optBorder = '#38bdf8';
                optColor = '#075985';
                circleBg = '#0284c7';
                circleColor = '#ffffff';
              } else if (isUserPick && !isRightOpt) {
                optBg = '#fef2f2';
                optBorder = '#f87171';
                optColor = '#991b1b';
                circleBg = '#dc2626';
                circleColor = '#ffffff';
              }

              return (
                <div
                  key={optKey}
                  style={{
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: `1.5px solid ${optBorder}`,
                    backgroundColor: optBg,
                    color: optColor,
                    fontSize: '0.88rem',
                    fontWeight: isRightOpt || isUserPick ? 600 : 500,
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: '8px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '9px', flex: 1 }}>
                    <span
                      className="notranslate"
                      translate="no"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: '22px',
                        height: '22px',
                        borderRadius: '50%',
                        backgroundColor: circleBg,
                        color: circleColor,
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        flexShrink: 0,
                        marginTop: '1px'
                      }}
                    >
                      {optKey}
                    </span>
                    <span style={{ whiteSpace: 'pre-line', lineHeight: 1.45 }}>
                      {renderLocalizedOptionContent(q, optKey, optText)}
                    </span>
                  </div>
                  {(isRightOpt || isUserPick) && (
                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        whiteSpace: 'nowrap',
                        padding: '2px 7px',
                        borderRadius: '10px',
                        backgroundColor: isRightOpt ? '#dcfce7' : (isSkipOpt && isSafeSkip ? '#e0f2fe' : '#fee2e2'),
                        color: isRightOpt ? '#166534' : (isSkipOpt && isSafeSkip ? '#075985' : '#991b1b'),
                        alignSelf: 'center'
                      }}
                    >
                      {isRightOpt && isUserPick
                        ? '✓ आपका सही उत्तर'
                        : isRightOpt
                          ? '✓ सही उत्तर'
                          : isSkipOpt && isSafeSkip
                            ? '✓ अनुत्तरित (0 अंक)'
                            : '✗ आपका उत्तर'}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Your Answer vs Correct Answer Comparison Bar */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '12px',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 12px',
              borderRadius: '8px',
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              fontSize: '0.84rem',
              marginBottom: '12px'
            }}
          >
            <div>
              <span style={{ color: '#64748b', fontWeight: 600 }}>आपका उत्तर (Your Answer): </span>
              <strong style={{ color: isCorrect ? '#16a34a' : isIncorrect ? '#dc2626' : isBlankPenalty ? '#ea580c' : isSafeSkip ? '#0284c7' : '#64748b' }}>
                {isSafeSkip
                  ? `विकल्प (${userAns}) — अनुत्तरित (0 अंक)`
                  : userAns
                    ? `विकल्प (${userAns})`
                    : isBlankPenalty
                      ? `कुछ नहीं चुना — बिना ${skipOptionKey} (-${blankNegLabel} अंक)`
                      : 'छोड़ा गया (Not Attempted)'}
              </strong>
            </div>
            <div>
              <span style={{ color: '#64748b', fontWeight: 600 }}>सही उत्तर (Correct Answer): </span>
              <strong style={{ color: '#16a34a' }}>विकल्प ({correctAns})</strong>
            </div>
          </div>

          {/* Detailed Solution (Always Open by Default) */}
          <div
            style={{
              backgroundColor: '#f8fafc',
              borderLeft: `4px solid ${isIncorrect ? '#dc2626' : '#16a34a'}`,
              borderRadius: '0 8px 8px 0',
              padding: '12px 14px',
              fontSize: '0.88rem',
              lineHeight: 1.6,
              color: '#1e293b'
            }}
          >
            <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: '4px' }}>
              💡 विस्तृत व्याख्या एवं समाधान (Detailed Solution):
            </div>
            <div style={{ whiteSpace: 'pre-line' }}>
              {q.solution && q.solution.trim() ? (
                renderLocalizedText(q.solution, q.solution_hi, q.solution_en, 'block')
              ) : (
                <span>
                  सही उत्तर विकल्प <strong>({correctAns})</strong>
                  {q.options && q.options[correctAns] ? ` : ${q.options[correctAns]}` : ''} है।
                </span>
              )}
            </div>
            {(q.explanation_images && q.explanation_images.length > 0 ? q.explanation_images : (q.explanation_image ? [q.explanation_image] : [])).map((imgSrc, iIdx) => (
              <div key={iIdx} style={{ marginTop: '10px', textAlign: 'center' }}>
                <img
                  src={imgSrc}
                  alt={`Solution diagram for question ${qNumber} ${iIdx + 1}`}
                  style={{ maxWidth: '100%', maxHeight: '320px', borderRadius: '8px', border: '1px solid #e2e8f0' }}
                  onError={(e) => {
                    (e.currentTarget as HTMLElement).style.display = 'none';
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      </article>
    );
  };

  // Current question in test mode
  const currentTestQuestion = selectedSet.questions[currentQuestionIndex];
  const nextTestQuestion = selectedSet.questions[currentQuestionIndex + 1];

  // Auto-translate active & next CBT test question when user switches language
  useEffect(() => {
    if (mode !== 'test') return;
    queueQuestionTranslation(currentTestQuestion, false);
    if (nextTestQuestion) {
      queueQuestionTranslation(nextTestQuestion, false);
    }
  }, [mode, currentTestQuestion, nextTestQuestion, quizLanguage, queueQuestionTranslation]);

  return (
    <div className="study-quiz-wrapper" style={{ backgroundColor: '#f8fafc', minHeight: '100vh', color: '#1e293b' }}>
      {/* 1. Career Diary Header */}
      <Header />

      {/* 2. Navigation Bar */}
      <Navbar currentCategory="STUDY_QUIZ" onNavigate={(path: string) => (window.location.href = path)} />

      {/* Main Content Area */}
      <main className="container" style={{ maxWidth: '1200px', margin: '0 auto', padding: '16px 12px 60px' }}>

        {/* ─────────── 1. HUB / HOME VIEW ─────────── */}
        {mode === 'hub' && (
          <div className="hub-view">
            {/* Hero Header Card */}
            <div
              style={{
                background: 'linear-gradient(135deg, #1e3a8a 0%, #2563eb 50%, #4f46e5 100%)',
                color: '#ffffff',
                borderRadius: '16px',
                padding: '32px 24px',
                boxShadow: '0 10px 25px -5px rgba(37, 99, 235, 0.25)',
                marginBottom: '28px',
                position: 'relative',
                overflow: 'hidden'
              }}
            >
              <div style={{ maxWidth: '750px', position: 'relative', zIndex: 2 }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(255,255,255,0.15)', backdropFilter: 'blur(8px)', padding: '4px 12px', borderRadius: '20px', fontSize: '0.8rem', fontWeight: 600, letterSpacing: '0.5px', marginBottom: '12px' }}>
                  <Sparkles size={14} color="#fde047" /> FREE PRACTICE PORTAL • CAREER DIARY
                </div>
                <h1 style={{ fontSize: '1.9rem', fontWeight: 800, lineHeight: 1.25, margin: '0 0 10px 0' }}>
                  Study Material &amp; Free Mock Test Series
                </h1>
                <p style={{ fontSize: '0.98rem', opacity: 0.92, lineHeight: 1.5, margin: '0 0 20px 0' }}>
                  उच्च स्तरीय अभ्यास प्रश्न, विस्तृत द्विभाषी (Hindi/English) समाधान और रीयल-टाइम परीक्षा टाइमर के साथ अपनी तैयारी को दें नया मुकाम।
                </p>

                {/* Highlights Badge Bar */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', background: 'rgba(255,255,255,0.12)', padding: '6px 14px', borderRadius: '8px' }}>
                    <CheckCircle2 size={16} color="#86efac" /> 100% Free Access
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', background: 'rgba(255,255,255,0.12)', padding: '6px 14px', borderRadius: '8px' }}>
                    <Clock size={16} color="#93c5fd" /> Official Exam Timing
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', background: 'rgba(255,255,255,0.12)', padding: '6px 14px', borderRadius: '8px' }}>
                    <BookOpen size={16} color="#fde047" /> Detailed Step Solutions
                  </div>
                </div>
              </div>
            </div>

            {/* Search & Exam Filter Bar */}
            <ExamFilterBar
              searchQuery={hubSearchQuery}
              onSearchChange={setHubSearchQuery}
              searchPlaceholder="Search by exam name (e.g. BPSC, BSSC CGL, SSC CGL, RRB NTPC, Bihar Police)..."
              exams={hubExams}
              selectedExam={hubSelectedExam}
              onSelectExam={setHubSelectedExam}
              accentColor="#2563eb"
              label="EXAM:"
            />

            {/* Section Heading */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <h2 style={{ fontSize: '1.35rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
                  {hubSelectedExam === 'ALL'
                    ? `उपलब्ध मॉक टेस्ट और अध्ययन सेट (${filteredHubSets.length})`
                    : `${hubSelectedExam} Mock Tests (${filteredHubSets.length})`}
                </h2>
                <p style={{ margin: '4px 0 0', fontSize: '0.88rem', color: '#64748b' }}>
                  अपनी परीक्षा चुनें और अभ्यास या लाइव टेस्ट शुरू करें
                </p>
              </div>
              {(hubSelectedExam !== 'ALL' || hubSearchQuery.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    setHubSelectedExam('ALL');
                    setHubSearchQuery('');
                  }}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#475569',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  Reset Filters
                </button>
              )}
            </div>

            {/* Set Cards Grid */}
            {filteredHubSets.length === 0 ? (
              <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', border: '1px solid #e2e8f0', padding: '44px 20px', textAlign: 'center', color: '#64748b' }}>
                <HelpCircle size={42} style={{ margin: '0 auto 12px', color: '#94a3b8' }} />
                <h3 style={{ margin: '0 0 6px', fontSize: '1.1rem', color: '#0f172a' }}>No mock tests found</h3>
                <p style={{ margin: '0 0 14px', fontSize: '0.9rem' }}>
                  Try searching with a different keyword or select another exam filter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setHubSelectedExam('ALL');
                    setHubSearchQuery('');
                  }}
                  style={{
                    padding: '8px 18px',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#2563eb',
                    color: '#ffffff',
                    fontWeight: 700,
                    fontSize: '0.86rem',
                    cursor: 'pointer'
                  }}
                >
                  Show All Test Series
                </button>
              </div>
            ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '20px' }}>
              {filteredHubSets.map(set => {
                const setPat = resolveQuizPattern(set, set.questions);
                return (
                <div
                  key={set.id}
                  style={{
                    backgroundColor: '#ffffff',
                    borderRadius: '14px',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)',
                    padding: '22px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    transition: 'transform 0.2s, box-shadow 0.2s',
                    position: 'relative'
                  }}
                >
                  {/* Card Top */}
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px', gap: '6px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', color: '#2563eb', backgroundColor: '#eff6ff', padding: '3px 10px', borderRadius: '20px', letterSpacing: '0.5px' }}>
                        {set.exam}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#0369a1', backgroundColor: '#f0f9ff', padding: '3px 8px', borderRadius: '6px', border: '1px solid #bae6fd' }}>
                          🌐 Hindi &amp; English
                        </span>
                        {setPat.requireFifthOptionForSkip ? (
                          <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#c2410c', backgroundColor: '#fff7ed', padding: '3px 8px', borderRadius: '6px', border: '1px solid #fdba74' }}>
                            5 Options (No {setPat.unattemptedOption}: -{formatQuizMark(setPat.unattemptedNegativeMarks)})
                          </span>
                        ) : setPat.hasFifthOption ? (
                          <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#1d4ed8', backgroundColor: '#eff6ff', padding: '3px 8px', borderRadius: '6px', border: '1px solid #bfdbfe' }}>
                            5 Options (A–E)
                          </span>
                        ) : null}
                        {set.badge && (
                          <span style={{ fontSize: '0.72rem', fontWeight: 600, color: '#dc2626', backgroundColor: '#fef2f2', padding: '3px 8px', borderRadius: '6px', border: '1px solid #fecaca' }}>
                            ★ {set.badge}
                          </span>
                        )}
                      </div>
                    </div>

                    <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#1e293b', margin: '0 0 6px 0' }}>
                      <a href={set.urlPath} style={{ color: 'inherit', textDecoration: 'none' }}>
                        {set.title}
                      </a>
                    </h3>
                    <p style={{ fontSize: '0.85rem', color: '#64748b', lineHeight: 1.45, margin: '0 0 16px 0' }}>
                      {set.subtitle}
                    </p>

                    {/* Metadata Grid */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', background: '#f8fafc', padding: '12px', borderRadius: '10px', border: '1px solid #f1f5f9', marginBottom: '16px', textAlign: 'center' }}>
                      <div>
                        <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 500 }}>Questions</div>
                        <div style={{ fontSize: '0.96rem', fontWeight: 700, color: '#0f172a' }}>{set.total_questions}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 500 }}>Time</div>
                        <div style={{ fontSize: '0.96rem', fontWeight: 700, color: '#0f172a' }}>{set.durationMinutes}m</div>
                      </div>
                      <div>
                        <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 500 }}>Marking</div>
                        <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#059669' }}>+{formatQuizMark(set.marksPerQuestion)} / -{formatQuizMark(set.negativeMarks)}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 500 }}>Total Marks</div>
                        <div style={{ fontSize: '0.96rem', fontWeight: 700, color: '#0f172a' }}>{set.totalMarks}</div>
                      </div>
                    </div>

                    {/* Subjects included */}
                    <div style={{ marginBottom: '18px' }}>
                      <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', textTransform: 'uppercase', marginBottom: '6px' }}>
                        शामिल विषय (Syllabus Coverage):
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                        {Object.entries(set.topicsSummary).map(([topic, count]) => (
                          <span key={topic} style={{ fontSize: '0.75rem', color: '#334155', background: '#f1f5f9', padding: '3px 8px', borderRadius: '4px' }}>
                            {topic} ({count})
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Card Actions: Dual buttons (Study Mode vs Test Mode) */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', paddingTop: '14px', borderTop: '1px solid #f1f5f9' }}>
                    <a
                      href={`${set.urlPath}?mode=study`}
                      onClick={(e) => {
                        e.preventDefault();
                        if (set.id !== selectedSet?.id) {
                          setHasSubmittedTest(false);
                          setStudyStatusFilter('all');
                          setUserSelectedOptions({});
                          setRevealedAnswers({});
                        }
                        setSelectedSet(set);
                        setMode('study');
                        if (typeof window !== 'undefined') {
                          window.history.pushState({}, '', `${set.urlPath}?mode=study`);
                        }
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        padding: '10px 14px',
                        borderRadius: '8px',
                        border: '1.5px solid #cbd5e1',
                        backgroundColor: '#ffffff',
                        color: '#334155',
                        fontWeight: 600,
                        fontSize: '0.88rem',
                        cursor: 'pointer',
                        textDecoration: 'none',
                        transition: 'all 0.15s'
                      }}
                    >
                      <BookOpen size={16} /> Study Mode
                    </a>
                    <a
                      href={`${set.urlPath}?mode=test`}
                      onClick={(e) => {
                        e.preventDefault();
                        setSelectedSet(set);
                        if (typeof window !== 'undefined') {
                          window.history.pushState({}, '', `${set.urlPath}?mode=test`);
                        }
                        startTest();
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        padding: '10px 14px',
                        borderRadius: '8px',
                        border: 'none',
                        backgroundColor: '#2563eb',
                        color: '#ffffff',
                        fontWeight: 600,
                        fontSize: '0.88rem',
                        cursor: 'pointer',
                        textDecoration: 'none',
                        boxShadow: '0 2px 4px rgba(37,99,235,0.2)',
                        transition: 'all 0.15s'
                      }}
                    >
                      <Clock size={16} /> Take Quiz
                    </a>
                  </div>
                </div>
                );
              })}
            </div>
            )}

            {/* Display Ad Slot in Hub View */}
            <div style={{ marginTop: '36px' }}>
              <DisplayAd label="ADVERTISEMENT" />
            </div>
          </div>
        )}

        {/* ─────────── 2. STUDY MODE VIEW ─────────── */}
        {mode === 'study' && (
          <div className="study-view">
            {/* Breadcrumb & Switcher */}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '20px', paddingBottom: '14px', borderBottom: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.9rem' }}>
                <button
                  onClick={() => {
                    setMode('hub');
                    if (typeof window !== 'undefined') {
                      window.history.pushState({}, '', '/test-series');
                    }
                  }}
                  style={{ background: 'none', border: 'none', color: '#2563eb', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                >
                  ← All Sets
                </button>
                <span style={{ color: '#94a3b8' }}>/</span>
                <span style={{ fontWeight: 700, color: '#0f172a' }}>{selectedSet.title} (Study Mode)</span>
              </div>

              {/* Mode Toggle Pills */}
              <div style={{ display: 'inline-flex', background: '#e2e8f0', borderRadius: '8px', padding: '3px', gap: '3px', flexWrap: 'wrap' }}>
                {hasSubmittedTest && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('result');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    style={{
                      padding: '6px 14px',
                      borderRadius: '6px',
                      border: 'none',
                      fontWeight: 700,
                      fontSize: '0.82rem',
                      backgroundColor: '#059669',
                      color: '#ffffff',
                      cursor: 'pointer'
                    }}
                  >
                    📊 Scorecard (परिणाम)
                  </button>
                )}
                <button
                  type="button"
                  onClick={startStudy}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '6px',
                    border: 'none',
                    fontWeight: 700,
                    fontSize: '0.82rem',
                    backgroundColor: mode === 'study' ? '#ffffff' : 'transparent',
                    color: mode === 'study' ? '#2563eb' : '#475569',
                    boxShadow: mode === 'study' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                    cursor: mode === 'study' ? 'default' : 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  📖 Study (अध्ययन)
                </button>
                <a
                  href={`${selectedSet?.urlPath || `/test-series/${selectedSet?.examSlug || 'bssc-cgl'}/${selectedSet?.setSlug || 'set1'}`}?mode=test`}
                  onClick={(e) => {
                    e.preventDefault();
                    startTest();
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '6px 14px',
                    borderRadius: '6px',
                    border: 'none',
                    fontWeight: 700,
                    fontSize: '0.82rem',
                    backgroundColor: '#2563eb',
                    color: '#ffffff',
                    boxShadow: '0 2px 4px rgba(37,99,235,0.25)',
                    cursor: 'pointer',
                    textDecoration: 'none',
                    transition: 'all 0.15s ease'
                  }}
                >
                  ⏱️ Take Quiz (टेस्ट)
                </a>
              </div>
            </div>

            {/* Filters & Search Toolbar */}
            <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px', marginBottom: '24px', boxShadow: '0 2px 4px rgba(0,0,0,0.02)' }}>
              {/* Language Switcher Bar */}
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '12px' }}>
                {renderLanguageToggle(false)}
                {translationWarning && (
                  <span style={{ fontSize: '0.78rem', color: '#b45309', fontWeight: 600 }}>
                    {translationWarning}
                  </span>
                )}
              </div>
              {/* Search input */}
              <div style={{ position: 'relative', marginBottom: '14px' }}>
                <Search size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                <input
                  type="text"
                  placeholder="प्रश्न, विषय या कीवर्ड खोजें (Search questions, articles, formulas)..."
                  value={studySearch}
                  onChange={(e) => setStudySearch(e.target.value)}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '10px 14px 10px 38px',
                    fontSize: '0.9rem',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    outline: 'none'
                  }}
                />
              </div>

              {/* Topic Filters */}
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>विषय (Topic):</span>
                {uniqueTopics.map(t => (
                  <button
                    key={t}
                    onClick={() => setStudyTopic(t)}
                    style={{
                      padding: '4px 12px',
                      borderRadius: '20px',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      border: 'none',
                      backgroundColor: studyTopic === t ? '#2563eb' : '#f1f5f9',
                      color: studyTopic === t ? '#ffffff' : '#334155'
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>

              {/* Submitted Test Status Filter in Study Mode */}
              {hasSubmittedTest && (
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', marginBottom: '12px', paddingTop: '10px', borderTop: '1px solid #f1f5f9' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>टेस्ट परिणाम (Test Result):</span>
                  {[
                    { id: 'all' as const, label: `All (${testResults.totalQuestions})`, bg: '#2563eb' },
                    { id: 'correct' as const, label: `✅ Correct (${testResults.correct})`, bg: '#16a34a' },
                    { id: 'incorrect' as const, label: `❌ Wrong (${testResults.incorrect})`, bg: '#dc2626' },
                    ...(selectedPattern.requireFifthOptionForSkip
                      ? [
                          { id: 'blank_penalty' as const, label: `⚠️ No ${skipOptionKey} (${testResults.blankPenalty})`, bg: '#ea580c' },
                          { id: 'skipped' as const, label: `⏭️ Option ${skipOptionKey} (${testResults.safeSkipped})`, bg: '#0284c7' }
                        ]
                      : [{ id: 'skipped' as const, label: `⏭️ Skipped (${testResults.skipped})`, bg: '#475569' }]),
                  ].map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setStudyStatusFilter(item.id)}
                      style={{
                        padding: '4px 12px',
                        borderRadius: '20px',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: 'none',
                        backgroundColor: studyStatusFilter === item.id ? item.bg : '#f1f5f9',
                        color: studyStatusFilter === item.id ? '#ffffff' : '#334155'
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Difficulty & Quick Toggles */}
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px', fontSize: '0.82rem', paddingTop: '10px', borderTop: '1px solid #f1f5f9' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ color: '#475569', fontWeight: 500 }}>कठिनाई (Difficulty):</span>
                  {['All', 'Easy', 'Medium', 'Hard'].map(d => (
                    <button
                      key={d}
                      onClick={() => setStudyDifficulty(d)}
                      style={{
                        padding: '3px 8px',
                        borderRadius: '4px',
                        border: '1px solid',
                        borderColor: studyDifficulty === d ? '#2563eb' : '#e2e8f0',
                        backgroundColor: studyDifficulty === d ? '#eff6ff' : '#ffffff',
                        color: studyDifficulty === d ? '#2563eb' : '#64748b',
                        fontWeight: 600,
                        fontSize: '0.78rem',
                        cursor: 'pointer'
                      }}
                    >
                      {d}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', color: '#475569', fontWeight: 500 }}>
                    <input
                      type="checkbox"
                      checked={showOnlyBookmarked}
                      onChange={(e) => setShowOnlyBookmarked(e.target.checked)}
                      style={{ cursor: 'pointer' }}
                    />
                    ⭐ Bookmarks ({bookmarkedQuestions.length})
                  </label>

                  <button
                    onClick={() => {
                      const allRevealed = filteredStudyQuestions.every(q => revealedAnswers[q.id]);
                      const next: { [qId: string]: boolean } = {};
                      filteredStudyQuestions.forEach(q => {
                        next[q.id] = !allRevealed;
                      });
                      setRevealedAnswers(next);
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#2563eb',
                      fontWeight: 600,
                      cursor: 'pointer',
                      padding: 0
                    }}
                  >
                    {filteredStudyQuestions.every(q => revealedAnswers[q.id]) ? 'Hide All Answers' : 'Reveal All Answers'}
                  </button>
                </div>
              </div>
            </div>

            {/* Questions Counter Header */}
            <div style={{ marginBottom: '14px', fontSize: '0.88rem', color: '#64748b', fontWeight: 500 }}>
              Showing {filteredStudyQuestions.length} of {selectedSet.total_questions} Questions
            </div>

            {/* Questions List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {filteredStudyQuestions.map((q, idx) => {
                const isAnswerRevealed = !!revealedAnswers[q.id];
                const selectedOpt = userSelectedOptions[q.id];
                const isBookmarked = bookmarkedQuestions.includes(q.id);
                const trueQNum = questionNumberById[q.id] || idx + 1;
                const rawTestAns = hasSubmittedTest ? testAnswers[q.id] : '';
                const testEval = evaluateQuestionAttempt(rawTestAns, q.correct_answer, selectedSet.marksPerQuestion, selectedSet.negativeMarks, selectedPattern);
                const testIsCorrect = testEval.status === 'correct';
                const testIsBlankPenalty = testEval.status === 'blank_penalty';
                const testIsSafeSkip = testEval.status === 'skipped' && testEval.isSafeSkipOption;
                const studyIsSafeSkip = Boolean(selectedOpt && isOptionSafeSkip(selectedOpt, selectedPattern) && String(q.correct_answer || '').trim().toUpperCase() !== skipOptionKey);

                return (
                  <React.Fragment key={q.id}>
                    <div
                      id={q.id}
                      style={{
                        backgroundColor: '#ffffff',
                        borderRadius: '12px',
                        border: hasSubmittedTest
                          ? `1.5px solid ${testIsCorrect ? '#86efac' : testEval.status === 'incorrect' ? '#fca5a5' : testIsBlankPenalty ? '#fdba74' : testIsSafeSkip ? '#7dd3fc' : '#e2e8f0'}`
                          : '1px solid #e2e8f0',
                        padding: '20px',
                        boxShadow: '0 2px 5px rgba(0,0,0,0.03)'
                      }}
                    >
                    <VisibleQuestionTranslator
                      question={q}
                      quizLanguage={quizLanguage}
                      includeSolution={isAnswerRevealed}
                      onNeedTranslation={queueQuestionTranslation}
                    />
                    {/* Question Header */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '0.78rem', fontWeight: 700, background: '#1e3a8a', color: '#ffffff', padding: '2px 8px', borderRadius: '4px' }}>
                          Q{trueQNum} ({q.id})
                        </span>
                        {hasSubmittedTest && (
                          <span
                            style={{
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: '4px',
                              backgroundColor: testIsCorrect ? '#dcfce7' : testEval.status === 'incorrect' ? '#fee2e2' : testIsBlankPenalty ? '#ffedd5' : testIsSafeSkip ? '#e0f2fe' : '#f1f5f9',
                              color: testIsCorrect ? '#166534' : testEval.status === 'incorrect' ? '#991b1b' : testIsBlankPenalty ? '#9a3412' : testIsSafeSkip ? '#075985' : '#475569'
                            }}
                          >
                            {testIsCorrect
                              ? `✅ Correct (+${selectedSet.marksPerQuestion})`
                              : testEval.status === 'incorrect'
                                ? `❌ Wrong (-${formatQuizMarkRule(selectedSet.negativeMarks)})`
                                : testIsBlankPenalty
                                  ? `⚠️ No ${skipOptionKey} (-${blankNegLabel})`
                                  : testIsSafeSkip
                                    ? `⏭️ Option ${skipOptionKey} (0)`
                                    : '⏭️ Skipped'}
                          </span>
                        )}
                        <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#2563eb', background: '#eff6ff', padding: '2px 8px', borderRadius: '4px' }}>
                          {q.topic} {q.subtopic ? `• ${q.subtopic}` : ''}
                        </span>
                        <span
                          style={{
                            fontSize: '0.72rem',
                            fontWeight: 600,
                            padding: '2px 8px',
                            borderRadius: '4px',
                            backgroundColor: q.difficulty === 'Easy' ? '#f0fdf4' : q.difficulty === 'Medium' ? '#fefce8' : '#faf5ff',
                            color: q.difficulty === 'Easy' ? '#16a34a' : q.difficulty === 'Medium' ? '#ca8a04' : '#9333ea'
                          }}
                        >
                          {q.difficulty}
                        </span>
                      </div>

                      {/* Bookmark Button */}
                      <button
                        onClick={() => toggleBookmark(q.id)}
                        title={isBookmarked ? 'Remove Bookmark' : 'Save to Bookmark'}
                        style={{
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          color: isBookmarked ? '#eab308' : '#94a3b8',
                          padding: '4px'
                        }}
                      >
                        <Bookmark size={20} fill={isBookmarked ? '#eab308' : 'none'} />
                      </button>
                    </div>

                    {/* Question Text */}
                    <div style={{ fontSize: '1rem', fontWeight: 600, lineHeight: 1.6, color: '#0f172a', whiteSpace: 'pre-line', marginBottom: '16px' }}>
                      {renderLocalizedText(q.question, q.question_hi, q.question_en, 'block')}
                    </div>

                    {/* Optional Question Images */}
                    {(q.images && q.images.length > 0 ? q.images : (q.image ? [q.image] : [])).map((imgSrc, iIdx) => (
                      <div key={iIdx} style={{ marginBottom: '16px', textAlign: 'center' }}>
                        <img
                          src={imgSrc}
                          alt={`Question ${q.id} diagram ${iIdx + 1}`}
                          style={{ maxWidth: '100%', maxHeight: '320px', borderRadius: '8px', border: '1px solid #e2e8f0' }}
                          onError={(e) => {
                            (e.currentTarget as HTMLElement).style.display = 'none';
                          }}
                        />
                      </div>
                    ))}

                    {/* Options (A, B, C, D / E) */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '10px', marginBottom: '16px' }}>
                      {Object.entries(q.options).map(([optKey, optText]) => {
                        const isSelected = selectedOpt === optKey;
                        const isCorrect = q.correct_answer === optKey;
                        const isSkipOpt = isOptionSafeSkip(optKey, selectedPattern);
                        let optBg = '#f8fafc';
                        let optBorder = isSkipOpt ? '1.5px dashed #38bdf8' : '#e2e8f0';
                        let optColor = '#334155';

                        if (isAnswerRevealed) {
                          if (isCorrect) {
                            optBg = '#f0fdf4';
                            optBorder = '#86efac';
                            optColor = '#166534';
                          } else if (isSelected && isSkipOpt && studyIsSafeSkip) {
                            optBg = '#f0f9ff';
                            optBorder = '#38bdf8';
                            optColor = '#075985';
                          } else if (isSelected) {
                            optBg = '#fef2f2';
                            optBorder = '#fca5a5';
                            optColor = '#991b1b';
                          }
                        } else if (isSelected) {
                          optBg = isSkipOpt ? '#f0f9ff' : '#eff6ff';
                          optBorder = isSkipOpt ? '#38bdf8' : '#93c5fd';
                          optColor = isSkipOpt ? '#075985' : '#1d4ed8';
                        }

                        return (
                          <div
                            key={optKey}
                            onClick={() => {
                              setUserSelectedOptions(prev => ({
                                ...prev,
                                [q.id]: optKey
                              }));
                            }}
                            style={{
                              padding: '10px 14px',
                              borderRadius: '8px',
                              border: `1.5px solid ${optBorder}`,
                              backgroundColor: optBg,
                              color: optColor,
                              fontSize: '0.9rem',
                              fontWeight: isSelected || (isAnswerRevealed && isCorrect) ? 600 : 500,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'flex-start',
                              gap: '10px',
                              transition: 'all 0.15s'
                            }}
                          >
                            <span
                              className="notranslate"
                              translate="no"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                width: '22px',
                                height: '22px',
                                borderRadius: '50%',
                                backgroundColor: isAnswerRevealed && isCorrect ? '#22c55e' : isSelected ? (isSkipOpt ? '#0284c7' : '#2563eb') : (isSkipOpt ? '#e0f2fe' : '#e2e8f0'),
                                color: (isAnswerRevealed && isCorrect) || isSelected ? '#ffffff' : (isSkipOpt ? '#0369a1' : '#475569'),
                                fontSize: '0.78rem',
                                fontWeight: 700,
                                flexShrink: 0,
                                marginTop: '2px'
                              }}
                            >
                              {optKey}
                            </span>
                            <span style={{ flex: 1, whiteSpace: 'pre-line' }}>{renderLocalizedOptionContent(q, optKey, optText)}</span>
                            {isSkipOpt && (
                              <span className="notranslate" translate="no" style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 7px', borderRadius: '999px', background: '#e0f2fe', color: '#0369a1', whiteSpace: 'nowrap' }}>
                                0 अंक
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Bottom Action: Reveal / Hide Answer */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: '10px', borderTop: '1px solid #f1f5f9' }}>
                      <button
                        onClick={() => {
                          setRevealedAnswers(prev => ({
                            ...prev,
                            [q.id]: !prev[q.id]
                          }));
                        }}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          background: 'none',
                          border: 'none',
                          color: '#2563eb',
                          fontSize: '0.88rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          padding: '4px 0'
                        }}
                      >
                        {isAnswerRevealed ? <EyeOff size={16} /> : <Eye size={16} />}
                        {isAnswerRevealed ? 'Hide Solution (समाधान छिपाएँ)' : 'Show Answer & Explanation (उत्तर एवं व्याख्या)'}
                      </button>

                      {isAnswerRevealed && (
                        <span style={{ fontSize: '0.85rem', fontWeight: 700, color: studyIsSafeSkip ? '#0284c7' : '#16a34a', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <Check size={16} /> {studyIsSafeSkip ? `Option ${skipOptionKey} (0 Marks) • Correct: ${q.correct_answer}` : `Correct: ${q.correct_answer}`}
                        </span>
                      )}
                    </div>

                    {/* Solution Details Card */}
                    {isAnswerRevealed && (
                      <div
                        style={{
                          marginTop: '14px',
                          backgroundColor: '#f8fafc',
                          borderLeft: '4px solid #22c55e',
                          borderRadius: '0 8px 8px 0',
                          padding: '14px 16px',
                          fontSize: '0.9rem',
                          lineHeight: 1.6,
                          color: '#1e293b'
                        }}
                      >
                        {studyIsSafeSkip && (
                          <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0369a1', background: '#e0f2fe', padding: '5px 10px', borderRadius: '6px', marginBottom: '8px', display: 'inline-block' }}>
                            ⏭️ आपने विकल्प ({skipOptionKey}) अनुत्तरित चुना — 0 अंक (कोई नेगेटिव मार्किंग नहीं)
                          </div>
                        )}
                        <div style={{ fontWeight: 700, color: '#166534', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          💡 विस्तृत व्याख्या एवं समाधान (Detailed Solution):
                        </div>
                        <div style={{ whiteSpace: 'pre-line' }}>
                          {q.solution && q.solution.trim() ? (
                            renderLocalizedText(q.solution, q.solution_hi, q.solution_en, 'block')
                          ) : (
                            <span>
                              सही उत्तर विकल्प <strong>({q.correct_answer})</strong>
                              {q.options && q.options[q.correct_answer] ? ` : ${q.options[q.correct_answer]}` : ''} है।
                            </span>
                          )}
                        </div>

                        {/* Optional Solution Explanation Diagram / Image */}
                        {(q.explanation_images && q.explanation_images.length > 0 ? q.explanation_images : (q.explanation_image ? [q.explanation_image] : [])).map((imgSrc, iIdx) => (
                          <div key={iIdx} style={{ marginTop: '12px', textAlign: 'center' }}>
                            <img
                              src={imgSrc}
                              alt={`Solution diagram for question ${q.id} ${iIdx + 1}`}
                              style={{ maxWidth: '100%', maxHeight: '350px', borderRadius: '8px', border: '1px solid #e2e8f0' }}
                              onError={(e) => {
                                (e.currentTarget as HTMLElement).style.display = 'none';
                              }}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                    {/* Ad after every 5 questions in Study Mode */}
                    {(idx + 1) % 5 === 0 && (
                      <div key={`study-ad-${idx}`} style={{ margin: '14px 0', textAlign: 'center' }}>
                        <DisplayAd
                          slot={['1202522135', '7208581106', '6233897431'][Math.floor(idx / 5) % 3]}
                          label="ADVERTISEMENT"
                        />
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            {filteredStudyQuestions.length === 0 && (
              selectedSet.questions.length === 0 && selectedSet.content ? (
                <div style={{ background: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0', padding: '24px', overflow: 'hidden' }}>
                  {(() => {
                    const lower = selectedSet.content.toLowerCase();
                    const isFullDoc = lower.includes('<!doctype') || lower.includes('<html') || lower.includes('<script');
                    if (isFullDoc) {
                      return (
                        <iframe
                          srcDoc={selectedSet.content}
                          title={selectedSet.title}
                          sandbox="allow-same-origin allow-scripts"
                          style={{ width: '100%', minHeight: '850px', border: 'none', background: '#ffffff' }}
                        />
                      );
                    }
                    return (
                      <div className="sr-rich-html-content" dangerouslySetInnerHTML={{ __html: selectedSet.content }} />
                    );
                  })()}
                </div>
              ) : (
                <div style={{ textAlign: 'center', padding: '60px 20px', background: '#ffffff', borderRadius: '14px', border: '1px solid #e2e8f0' }}>
                  <HelpCircle size={40} style={{ margin: '0 auto 12px', color: '#94a3b8' }} />
                  <h3 style={{ margin: '0 0 6px', color: '#0f172a' }}>कोई प्रश्न नहीं मिला (No questions found)</h3>
                  <p style={{ margin: 0, fontSize: '0.9rem', color: '#64748b' }}>
                    चयनित फ़िल्टर के अनुसार कोई प्रश्न उपलब्ध नहीं है। कृपया दूसरा फ़िल्टर चुनें या &quot;All&quot; पर क्लिक करें।
                  </p>
                </div>
              )
            )}

            {/* Ad Banner after questions list (Ds3) */}
            <div style={{ marginTop: '36px' }}>
              <Ds3Ad label="ADVERTISEMENT" />
            </div>
          </div>
        )}

        {/* ─────────── 3. LIVE CBT TEST / QUIZ MODE ─────────── */}
        {mode === 'test' && (
          <div className="test-view">
            {/* Top Fixed Sticky Test Header */}
            <div
              style={{
                position: 'sticky',
                top: 0,
                zIndex: 50,
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                padding: '12px 18px',
                marginBottom: '20px',
                boxShadow: '0 4px 12px rgba(0,0,0,0.06)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px'
              }}
            >
              <div>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#2563eb', textTransform: 'uppercase' }}>
                  {selectedSet.exam} • CBT MOCK TEST
                </span>
                <h2 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>
                  Question {currentQuestionIndex + 1} of {selectedSet.total_questions}
                </h2>
              </div>

              {/* Timer Pill */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  backgroundColor: testTimeRemaining < 300 ? '#fef2f2' : '#f0fdf4',
                  border: `1.5px solid ${testTimeRemaining < 300 ? '#fca5a5' : '#86efac'}`,
                  color: testTimeRemaining < 300 ? '#dc2626' : '#166534',
                  padding: '6px 16px',
                  borderRadius: '30px',
                  fontWeight: 700,
                  fontSize: '1.05rem',
                  fontFamily: 'monospace'
                }}
              >
                <Clock size={18} />
                <span>{formatTime(testTimeRemaining)}</span>
              </div>

              {/* Action Buttons & Language Switcher */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {renderLanguageToggle(true)}
                <a
                  href={`${selectedSet?.urlPath || `/test-series/${selectedSet?.examSlug || 'bssc-cgl'}/${selectedSet?.setSlug || 'set1'}`}?mode=study`}
                  onClick={(e) => {
                    e.preventDefault();
                    startStudy();
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '8px 12px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    fontSize: '0.85rem',
                    fontWeight: 600,
                    color: '#2563eb',
                    textDecoration: 'none',
                    cursor: 'pointer'
                  }}
                  title="Switch to Study Mode"
                >
                  <BookOpen size={16} /> Study Mode
                </a>
                <button
                  onClick={() => setShowPaletteMobile(!showPaletteMobile)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '8px 12px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    fontSize: '0.85rem',
                    fontWeight: 600,
                    color: '#475569',
                    cursor: 'pointer'
                  }}
                >
                  <Layers size={16} /> Question Palette
                </button>
                <button
                  onClick={() => setIsSubmitModalOpen(true)}
                  style={{
                    backgroundColor: '#16a34a',
                    color: '#ffffff',
                    border: 'none',
                    padding: '8px 16px',
                    borderRadius: '6px',
                    fontWeight: 700,
                    fontSize: '0.88rem',
                    cursor: 'pointer',
                    boxShadow: '0 2px 4px rgba(22,163,74,0.2)'
                  }}
                >
                  Submit Test
                </button>
              </div>
            </div>

            {/* Test Body: Two Column layout (Question viewport + Palette) */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: '20px', alignItems: 'start' }}>

              {/* Left Column: Current Question */}
              {currentTestQuestion ? (
                <>
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    padding: '24px',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.03)'
                  }}
                >
                  {/* Subject Tag & Marking Info */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '12px', borderBottom: '1px solid #f1f5f9', marginBottom: '16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#1e3a8a', backgroundColor: '#eff6ff', padding: '3px 10px', borderRadius: '4px' }}>
                        {currentTestQuestion.topic}
                      </span>
                      {currentTestQuestion.subtopic && (
                        <span style={{ fontSize: '0.78rem', color: '#64748b' }}>• {currentTestQuestion.subtopic}</span>
                      )}
                    </div>
                    <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#16a34a' }}>
                      Mark: +{formatQuizMark(selectedSet.marksPerQuestion)} | Neg: -{formatQuizMarkRule(selectedSet.negativeMarks)}
                      {selectedPattern.requireFifthOptionForSkip && (
                        <span style={{ color: '#ea580c' }}> | No {skipOptionKey}: -{blankNegLabel}</span>
                      )}
                    </div>
                  </div>

                  {/* Question Text */}
                  <div style={{ fontSize: '1.05rem', fontWeight: 600, lineHeight: 1.65, color: '#0f172a', whiteSpace: 'pre-line', marginBottom: '22px' }}>
                    {renderLocalizedText(currentTestQuestion.question, currentTestQuestion.question_hi, currentTestQuestion.question_en, 'block')}
                    {translationWarning && (
                      <div style={{ fontSize: '0.76rem', color: '#b45309', marginTop: '6px', fontWeight: 600 }}>
                        {translationWarning}
                      </div>
                    )}
                  </div>

                  {/* Optional Question Images */}
                  {(currentTestQuestion.images && currentTestQuestion.images.length > 0 ? currentTestQuestion.images : (currentTestQuestion.image ? [currentTestQuestion.image] : [])).map((imgSrc, iIdx) => (
                    <div key={iIdx} style={{ marginBottom: '20px', textAlign: 'center' }}>
                      <img
                        src={imgSrc}
                        alt={`Question diagram ${iIdx + 1}`}
                        style={{ maxWidth: '100%', maxHeight: '280px', borderRadius: '8px' }}
                        onError={(e) => {
                          (e.currentTarget as HTMLElement).style.display = 'none';
                        }}
                      />
                    </div>
                  ))}

                  {/* Options */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: selectedPattern.requireFifthOptionForSkip ? '12px' : '24px' }}>
                    {Object.entries(currentTestQuestion.options).map(([optKey, optText]) => {
                      const isSelected = testAnswers[currentTestQuestion.id] === optKey;
                      const isSkipOpt = isOptionSafeSkip(optKey, selectedPattern);
                      return (
                        <div
                          key={optKey}
                          onClick={() => handleSelectOptionInTest(currentTestQuestion.id, optKey)}
                          style={{
                            padding: '12px 16px',
                            borderRadius: '10px',
                            border: isSelected
                              ? `2px solid ${isSkipOpt ? '#0284c7' : '#2563eb'}`
                              : (isSkipOpt ? '1.5px dashed #38bdf8' : '2px solid #e2e8f0'),
                            backgroundColor: isSelected
                              ? (isSkipOpt ? '#f0f9ff' : '#eff6ff')
                              : (isSkipOpt ? '#f8fafc' : '#ffffff'),
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '12px',
                            transition: 'all 0.15s'
                          }}
                        >
                          <span
                            className="notranslate"
                            translate="no"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              width: '24px',
                              height: '24px',
                              borderRadius: '50%',
                              backgroundColor: isSelected ? (isSkipOpt ? '#0284c7' : '#2563eb') : (isSkipOpt ? '#e0f2fe' : '#f1f5f9'),
                              color: isSelected ? '#ffffff' : (isSkipOpt ? '#0369a1' : '#475569'),
                              fontSize: '0.85rem',
                              fontWeight: 700,
                              flexShrink: 0
                            }}
                          >
                            {optKey}
                          </span>
                          <span style={{ flex: 1, fontSize: '0.95rem', color: isSelected ? (isSkipOpt ? '#075985' : '#1d4ed8') : '#334155', fontWeight: isSelected ? 600 : 500, lineHeight: 1.5, whiteSpace: 'pre-line' }}>
                            {renderLocalizedOptionContent(currentTestQuestion, optKey, optText)}
                          </span>
                          {isSkipOpt && (
                            <span
                              className="notranslate"
                              translate="no"
                              style={{ fontSize: '0.7rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: '#e0f2fe', color: '#0369a1', whiteSpace: 'nowrap', flexShrink: 0, alignSelf: 'center' }}
                            >
                              0 अंक • सेफ़ स्किप
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {selectedPattern.requireFifthOptionForSkip && (
                    <div style={{ marginBottom: '20px', padding: '10px 12px', borderRadius: '8px', background: '#fff7ed', border: '1px solid #fdba74', color: '#9a3412', fontSize: '0.8rem', fontWeight: 600, lineHeight: 1.45 }}>
                      ⚠️ नियम: उत्तर न जानने पर बिना नेगेटिव के छोड़ने हेतु विकल्प <strong>({skipOptionKey})</strong> चुनें (0 अंक)। बिना {skipOptionKey} खाली छोड़ने पर <strong>-{blankNegLabel}</strong> नेगेटिव मार्क कटेगा।
                    </div>
                  )}

                  {/* Bottom Navigation Toolbar */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px', paddingTop: '16px', borderTop: '1px solid #f1f5f9' }}>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        onClick={clearCurrentResponse}
                        style={{
                          padding: '8px 14px',
                          borderRadius: '6px',
                          border: '1px solid #cbd5e1',
                          background: '#ffffff',
                          color: '#64748b',
                          fontSize: '0.82rem',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        Clear Response
                      </button>
                      <button
                        onClick={toggleMarkForReview}
                        style={{
                          padding: '8px 14px',
                          borderRadius: '6px',
                          border: '1px solid #c084fc',
                          backgroundColor: markedForReview[currentTestQuestion.id] ? '#f3e8ff' : '#ffffff',
                          color: '#7e22ce',
                          fontSize: '0.82rem',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        {markedForReview[currentTestQuestion.id] ? '✓ Marked for Review' : 'Mark for Review'}
                      </button>
                    </div>

                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        disabled={currentQuestionIndex === 0}
                        onClick={() => setCurrentQuestionIndex(prev => Math.max(0, prev - 1))}
                        style={{
                          padding: '9px 16px',
                          borderRadius: '6px',
                          border: '1px solid #cbd5e1',
                          background: currentQuestionIndex === 0 ? '#f1f5f9' : '#ffffff',
                          color: currentQuestionIndex === 0 ? '#94a3b8' : '#334155',
                          fontSize: '0.88rem',
                          fontWeight: 600,
                          cursor: currentQuestionIndex === 0 ? 'not-allowed' : 'pointer'
                        }}
                      >
                        ← Prev
                      </button>
                      <button
                        onClick={() => {
                          if (currentQuestionIndex < selectedSet.questions.length - 1) {
                            setCurrentQuestionIndex(prev => prev + 1);
                          } else {
                            setIsSubmitModalOpen(true);
                          }
                        }}
                        style={{
                          padding: '9px 18px',
                          borderRadius: '6px',
                          border: 'none',
                          backgroundColor: '#2563eb',
                          color: '#ffffff',
                          fontSize: '0.88rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          boxShadow: '0 2px 4px rgba(37,99,235,0.2)'
                        }}
                      >
                        {currentQuestionIndex === selectedSet.questions.length - 1 ? 'Save & Review' : 'Save & Next →'}
                      </button>
                    </div>
                  </div>
                </div>
                <div
                  key={`cbt-bottom-ad-${currentTestQuestion.id}`}
                  style={{
                    margin: '16px 0 0 0',
                    textAlign: 'center'
                  }}
                >
                  <Ds3Ad label="ADVERTISEMENT" style={{ margin: '0 auto', minHeight: '90px' }} />
                </div>
              </>
              ) : (
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    padding: '36px 20px',
                    textAlign: 'center',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.03)'
                  }}
                >
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0f172a', marginBottom: '8px' }}>
                    प्रश्नों को लोड किया जा रहा है... (Loading Questions)
                  </h3>
                  <p style={{ color: '#64748b', fontSize: '0.88rem', marginBottom: '16px' }}>
                    कृपया कुछ क्षण प्रतीक्षा करें या नीचे दिए बटन से प्रश्न लोड करें।
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const fb = getQuizSetBySlug('bssc-cgl-4-bso-aso-293-set12') || getQuizSetBySlug('bssc-cgl-set-3') || getAllQuizSets()[0];
                      if (fb && fb.questions) {
                        setSelectedSet(prev => ({ ...prev, questions: fb.questions, total_questions: fb.questions.length }));
                      }
                    }}
                    style={{
                      padding: '9px 20px',
                      backgroundColor: '#2563eb',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '6px',
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    Load Questions / प्रश्न लोड करें
                  </button>
                </div>
              )}

              {/* Right Column: Question Palette Sidebar */}
              <div
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  padding: '18px',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.03)',
                  position: 'sticky',
                  top: '80px'
                }}
              >
                {/* Palette Summary Legend */}
                <h4 style={{ fontSize: '0.9rem', fontWeight: 700, margin: '0 0 12px 0', color: '#0f172a' }}>
                  Question Palette ({selectedSet.total_questions})
                </h4>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '0.75rem', marginBottom: '14px', background: '#f8fafc', padding: '10px', borderRadius: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: '#22c55e' }} />
                    Answered: {testResults.attempted}
                  </div>
                  {selectedPattern.requireFifthOptionForSkip && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: '#0284c7' }} />
                      Option {skipOptionKey}: {testResults.safeSkipped}
                    </div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: '#ef4444' }} />
                    {selectedPattern.requireFifthOptionForSkip
                      ? `No ${skipOptionKey}: ${testResults.blankPenalty}`
                      : `Unanswered: ${Math.max(0, Object.keys(visitedQuestions).length - Object.keys(testAnswers).length)}`}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: '#a855f7' }} />
                    Review: {Object.values(markedForReview).filter(Boolean).length}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: '#cbd5e1' }} />
                    Not Visited: {Math.max(0, selectedSet.total_questions - Object.keys(visitedQuestions).length)}
                  </div>
                </div>

                {/* Section filter in palette */}
                <div style={{ marginBottom: '12px' }}>
                  <select
                    value={testSectionFilter}
                    onChange={(e) => setTestSectionFilter(e.target.value)}
                    style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8rem', fontWeight: 600 }}
                  >
                    <option value="All">All Sections ({selectedSet.total_questions})</option>
                    {uniqueTopics.filter(t => t !== 'All').map(t => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                {/* Question Numbers Grid */}
                <div style={{ maxHeight: '360px', overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '6px', paddingRight: '4px' }}>
                  {selectedSet.questions.map((q, i) => {
                    if (testSectionFilter !== 'All' && q.topic !== testSectionFilter) return null;

                    const isCurrent = i === currentQuestionIndex;
                    const picked = testAnswers[q.id];
                    const isSafeSkipPicked = Boolean(picked && isOptionSafeSkip(picked, selectedPattern) && String(q.correct_answer || '').trim().toUpperCase() !== skipOptionKey);
                    const isAnswered = Boolean(picked && !isSafeSkipPicked);
                    const isMarked = !!markedForReview[q.id];
                    const isVisited = !!visitedQuestions[q.id];

                    let bg = '#f1f5f9';
                    let textCol = '#475569';
                    let border = '1px solid #e2e8f0';

                    if (isAnswered) {
                      bg = '#22c55e';
                      textCol = '#ffffff';
                      border = 'none';
                    } else if (isSafeSkipPicked) {
                      bg = '#0284c7';
                      textCol = '#ffffff';
                      border = 'none';
                    } else if (isMarked) {
                      bg = '#a855f7';
                      textCol = '#ffffff';
                      border = 'none';
                    } else if (isVisited) {
                      bg = '#ef4444';
                      textCol = '#ffffff';
                      border = 'none';
                    }

                    if (isCurrent) {
                      border = '2.5px solid #1e3a8a';
                    }

                    return (
                      <button
                        key={q.id}
                        onClick={() => setCurrentQuestionIndex(i)}
                        style={{
                          height: '34px',
                          borderRadius: '6px',
                          border,
                          backgroundColor: bg,
                          color: textCol,
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}
                      >
                        {i + 1}
                      </button>
                    );
                  })}
                </div>

                {/* Submit Button Under the Question Numbers Grid */}
                <div style={{ marginTop: '16px', paddingTop: '14px', borderTop: '1.5px solid #e2e8f0' }}>
                  <button
                    onClick={() => setIsSubmitModalOpen(true)}
                    style={{
                      width: '100%',
                      padding: '12px 16px',
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: '#16a34a',
                      color: '#ffffff',
                      fontSize: '0.96rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      boxShadow: '0 4px 6px -1px rgba(22, 163, 74, 0.35)',
                      transition: 'background-color 0.15s ease'
                    }}
                  >
                    <CheckCircle2 size={18} />
                    <span>Submit Test (टेस्ट सबमिट करें)</span>
                  </button>
                </div>

                {/* Question Palette Sticky Ad (Dis2) */}
                <div style={{ marginTop: '16px', paddingTop: '14px', borderTop: '1px solid #f1f5f9' }}>
                  <Dis2Ad label="ADVERTISEMENT" style={{ minHeight: '120px' }} />
                </div>
              </div>
            </div>

            {/* Mobile Question Palette Drawer */}
            {showPaletteMobile && (
              <div
                style={{
                  position: 'fixed',
                  inset: 0,
                  zIndex: 9998,
                  backgroundColor: 'rgba(15, 23, 42, 0.65)',
                  backdropFilter: 'blur(3px)',
                  display: 'flex',
                  justifyContent: 'flex-end'
                }}
                onClick={() => setShowPaletteMobile(false)}
              >
                <div
                  style={{
                    width: '320px',
                    maxWidth: '85vw',
                    height: '100%',
                    backgroundColor: '#ffffff',
                    padding: '20px',
                    boxShadow: '-4px 0 20px rgba(0,0,0,0.15)',
                    display: 'flex',
                    flexDirection: 'column',
                    overflowY: 'auto'
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                    <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>
                      Question Palette ({selectedSet.total_questions})
                    </h4>
                    <button
                      onClick={() => setShowPaletteMobile(false)}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px', color: '#64748b' }}
                    >
                      <X size={20} />
                    </button>
                  </div>

                  {/* Palette Summary Legend */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', fontSize: '0.72rem', marginBottom: '12px', background: '#f8fafc', padding: '8px', borderRadius: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#22c55e' }} />
                      Answered: {testResults.attempted}
                    </div>
                    {selectedPattern.requireFifthOptionForSkip && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#0284c7' }} />
                        Option {skipOptionKey}: {testResults.safeSkipped}
                      </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#ef4444' }} />
                      {selectedPattern.requireFifthOptionForSkip
                        ? `No ${skipOptionKey}: ${testResults.blankPenalty}`
                        : `Unanswered: ${Math.max(0, Object.keys(visitedQuestions).length - Object.keys(testAnswers).length)}`}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#a855f7' }} />
                      Review: {Object.values(markedForReview).filter(Boolean).length}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#cbd5e1' }} />
                      Not Visited: {Math.max(0, selectedSet.total_questions - Object.keys(visitedQuestions).length)}
                    </div>
                  </div>

                  {/* Section filter */}
                  <div style={{ marginBottom: '12px' }}>
                    <select
                      value={testSectionFilter}
                      onChange={(e) => setTestSectionFilter(e.target.value)}
                      style={{ width: '100%', padding: '6px 10px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.8rem', fontWeight: 600 }}
                    >
                      <option value="All">All Sections ({selectedSet.total_questions})</option>
                      {uniqueTopics.filter(t => t !== 'All').map(t => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>

                  {/* Question Numbers Grid */}
                  <div style={{ flex: 1, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '6px', paddingRight: '2px', marginBottom: '16px' }}>
                    {selectedSet.questions.map((q, i) => {
                      if (testSectionFilter !== 'All' && q.topic !== testSectionFilter) return null;
                      const isCurrent = i === currentQuestionIndex;
                      const picked = testAnswers[q.id];
                      const isSafeSkipPicked = Boolean(picked && isOptionSafeSkip(picked, selectedPattern) && String(q.correct_answer || '').trim().toUpperCase() !== skipOptionKey);
                      const isAnswered = Boolean(picked && !isSafeSkipPicked);
                      const isMarked = !!markedForReview[q.id];
                      const isVisited = !!visitedQuestions[q.id];

                      let bg = '#f1f5f9';
                      let textCol = '#475569';
                      let border = '1px solid #e2e8f0';

                      if (isAnswered) {
                        bg = '#22c55e';
                        textCol = '#ffffff';
                        border = 'none';
                      } else if (isSafeSkipPicked) {
                        bg = '#0284c7';
                        textCol = '#ffffff';
                        border = 'none';
                      } else if (isMarked) {
                        bg = '#a855f7';
                        textCol = '#ffffff';
                        border = 'none';
                      } else if (isVisited) {
                        bg = '#ef4444';
                        textCol = '#ffffff';
                        border = 'none';
                      }

                      if (isCurrent) {
                        border = '2.5px solid #1e3a8a';
                      }

                      return (
                        <button
                          key={q.id}
                          onClick={() => {
                            setCurrentQuestionIndex(i);
                            setShowPaletteMobile(false);
                          }}
                          style={{
                            height: '34px',
                            borderRadius: '6px',
                            border,
                            backgroundColor: bg,
                            color: textCol,
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                          }}
                        >
                          {i + 1}
                        </button>
                      );
                    })}
                  </div>

                  {/* Submit Button Under Numbers Grid (Mobile) */}
                  <button
                    onClick={() => {
                      setShowPaletteMobile(false);
                      setIsSubmitModalOpen(true);
                    }}
                    style={{
                      width: '100%',
                      padding: '12px',
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: '#16a34a',
                      color: '#ffffff',
                      fontSize: '0.96rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      boxShadow: '0 4px 6px -1px rgba(22, 163, 74, 0.35)'
                    }}
                  >
                    <CheckCircle2 size={18} />
                    <span>Submit Test (टेस्ट सबमिट करें)</span>
                  </button>
                </div>
              </div>
            )}

            {/* Submit Confirmation Modal */}
            {isSubmitModalOpen && (
              <div
                style={{
                  position: 'fixed',
                  inset: 0,
                  zIndex: 9999,
                  backgroundColor: 'rgba(15, 23, 42, 0.65)',
                  backdropFilter: 'blur(4px)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '16px'
                }}
              >
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    borderRadius: '16px',
                    maxWidth: '480px',
                    width: '100%',
                    padding: '24px 20px',
                    boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
                    textAlign: 'center',
                    maxHeight: '92vh',
                    overflowY: 'auto'
                  }}
                >
                  <AlertCircle size={44} color="#f59e0b" style={{ margin: '0 auto 12px' }} />
                  <h3 style={{ fontSize: '1.3rem', fontWeight: 700, color: '#0f172a', margin: '0 0 8px 0' }}>
                    क्या आप टेस्ट सबमिट करना चाहते हैं?
                  </h3>
                  <p style={{ fontSize: '0.9rem', color: '#64748b', margin: '0 0 16px 0', lineHeight: 1.5 }}>
                    Are you sure you want to submit? Once submitted, your scorecard and detailed answer key will be generated.
                  </p>

                  {/* Summary Table */}
                  <div style={{ display: 'grid', gridTemplateColumns: selectedPattern.requireFifthOptionForSkip ? 'repeat(2, 1fr)' : 'repeat(3, 1fr)', gap: '10px', background: '#f8fafc', padding: '12px', borderRadius: '10px', marginBottom: selectedPattern.requireFifthOptionForSkip && testResults.blankPenalty > 0 ? '12px' : '16px', textAlign: 'center' }}>
                    <div>
                      <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Total</div>
                      <div style={{ fontSize: '1.1rem', fontWeight: 700 }}>{selectedSet.total_questions}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.75rem', color: '#16a34a' }}>{selectedPattern.requireFifthOptionForSkip ? 'Answered (A–D)' : 'Answered'}</div>
                      <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#16a34a' }}>{testResults.attempted}</div>
                    </div>
                    {selectedPattern.requireFifthOptionForSkip ? (
                      <>
                        <div>
                          <div style={{ fontSize: '0.75rem', color: '#0284c7' }}>Option {skipOptionKey} (0 Marks)</div>
                          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0284c7' }}>{testResults.safeSkipped}</div>
                        </div>
                        <div>
                          <div style={{ fontSize: '0.75rem', color: '#ea580c' }}>Blank / No {skipOptionKey} (-{blankNegLabel})</div>
                          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#ea580c' }}>{testResults.blankPenalty}</div>
                        </div>
                      </>
                    ) : (
                      <div>
                        <div style={{ fontSize: '0.75rem', color: '#dc2626' }}>Left</div>
                        <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#dc2626' }}>{Math.max(0, selectedSet.total_questions - testResults.attempted)}</div>
                      </div>
                    )}
                  </div>
                  {selectedPattern.requireFifthOptionForSkip && testResults.blankPenalty > 0 && (
                    <div style={{ background: '#fff7ed', border: '1.5px solid #fdba74', color: '#9a3412', borderRadius: '8px', padding: '10px 12px', fontSize: '0.82rem', fontWeight: 700, marginBottom: '16px', lineHeight: 1.45 }}>
                      ⚠️ चेतावनी: {testResults.blankPenalty} प्रश्न बिना विकल्प ({skipOptionKey}) चुने खाली हैं! अभी सबमिट करने पर -{formatQuizMark(testResults.blankPenaltyTotal)} अंक कटेंगे।
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                    <button
                      onClick={() => setIsSubmitModalOpen(false)}
                      style={{
                        padding: '10px',
                        borderRadius: '8px',
                        border: '1.5px solid #cbd5e1',
                        backgroundColor: '#ffffff',
                        color: '#475569',
                        fontWeight: 600,
                        fontSize: '0.9rem',
                        cursor: 'pointer'
                      }}
                    >
                      वापस टेस्ट दें (Resume)
                    </button>
                    <button
                      onClick={handleFinalSubmit}
                      style={{
                        padding: '10px',
                        borderRadius: '8px',
                        border: 'none',
                        backgroundColor: '#16a34a',
                        color: '#ffffff',
                        fontWeight: 700,
                        fontSize: '0.9rem',
                        cursor: 'pointer'
                      }}
                    >
                      हाँ, सबमिट करें (Submit)
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Post-Submit Interstitial Ad Modal (Exact design match) */}
            {isResultReadyModalOpen && (
              <div
                style={{
                  position: 'fixed',
                  inset: 0,
                  zIndex: 10000,
                  backgroundColor: 'rgba(15, 23, 42, 0.72)',
                  backdropFilter: 'blur(6px)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '16px'
                }}
              >
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    borderRadius: '20px',
                    maxWidth: '480px',
                    width: '100%',
                    padding: '24px 22px',
                    boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
                    border: '1px solid #e2e8f0',
                    maxHeight: '94vh',
                    overflowY: 'auto',
                    textAlign: 'center'
                  }}
                >
                  {/* Top Bar Header */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: '18px',
                      paddingBottom: '4px'
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        color: '#2563eb',
                        fontWeight: 700,
                        fontSize: '0.92rem'
                      }}
                    >
                      <span style={{ fontSize: '1.1rem' }}>✨</span>
                      <span>परिणाम तैयार हो रहा है...</span>
                    </div>
                    <div
                      style={{
                        fontSize: '0.84rem',
                        color: '#64748b',
                        fontWeight: 600
                      }}
                    >
                      रिजल्ट तैयार है
                    </div>
                  </div>

                  {/* Main Headings */}
                  <h3
                    style={{
                      fontSize: '1.25rem',
                      fontWeight: 800,
                      color: '#0f172a',
                      margin: '0 0 8px 0',
                      lineHeight: 1.35
                    }}
                  >
                    आपका टेस्ट सफलतापूर्वक सबमिट हो गया है!
                  </h3>
                  <p
                    style={{
                      fontSize: '0.88rem',
                      color: '#64748b',
                      margin: '0 0 18px 0',
                      lineHeight: 1.5
                    }}
                  >
                    हम आपके स्कोर, नेगेटिव मार्किंग और रैंक का विश्लेषण कर रहे हैं...
                  </p>

                  {/* Advertisement Box (auto-collapses cleanly when unfilled) */}
                  <div style={{ marginBottom: '20px', display: 'flex', justifyContent: 'center' }}>
                    <Ds3Ad
                      label="ADVERTISEMENT"
                      style={{ margin: '0 auto', maxWidth: '300px' }}
                      insStyle={{ width: '300px', minHeight: '250px' }}
                    />
                  </div>

                  {/* Full Width View Scorecard Button */}
                  <button
                    onClick={() => {
                      setIsResultReadyModalOpen(false);
                      setMode('result');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    style={{
                      width: '100%',
                      padding: '14px 20px',
                      backgroundColor: '#059669',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '12px',
                      fontSize: '0.98rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      boxShadow: '0 4px 14px rgba(5, 150, 105, 0.35)'
                    }}
                  >
                    <span>स्कोरकार्ड और रैंक देखें (View Scorecard) →</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ─────────── 4. TEST RESULT & SCORECARD VIEW ─────────── */}
        {mode === 'result' && (
          <div className="result-view">
            {/* Scorecard Hero Banner */}
            <div
              style={{
                background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
                color: '#ffffff',
                borderRadius: '16px',
                padding: '32px 24px',
                textAlign: 'center',
                boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.25)',
                marginBottom: '28px'
              }}
            >
              <Trophy size={48} color="#facc15" style={{ margin: '0 auto 12px' }} />
              <h2 style={{ fontSize: '1.8rem', fontWeight: 800, margin: '0 0 6px 0' }}>
                मॉक टेस्ट परिणाम (Test Performance Scorecard)
              </h2>
              <p style={{ fontSize: '0.95rem', opacity: 0.9, margin: '0 0 24px 0' }}>
                {selectedSet.title} • Marking: +{formatQuizMark(selectedSet.marksPerQuestion)} / -{formatQuizMarkRule(selectedSet.negativeMarks)}
                {selectedPattern.requireFifthOptionForSkip
                  ? ` • बिना ${skipOptionKey}: -${blankNegLabel}`
                  : selectedPattern.hasFifthOption
                    ? ' • 5 Options (A–E)'
                    : ''}
              </p>

              {/* Major Score Circle */}
              <div
                style={{
                  display: 'inline-flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  background: 'rgba(255,255,255,0.1)',
                  backdropFilter: 'blur(8px)',
                  padding: '20px 40px',
                  borderRadius: '16px',
                  border: '1px solid rgba(255,255,255,0.2)',
                  marginBottom: '24px'
                }}
              >
                <div style={{ fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '1px', opacity: 0.85 }}>Your Score</div>
                <div style={{ fontSize: '2.8rem', fontWeight: 900, lineHeight: 1.1, color: '#fde047' }}>
                  {testResults.score} <span style={{ fontSize: '1.2rem', color: '#ffffff', opacity: 0.7 }}>/ {selectedSet.totalMarks}</span>
                </div>
                <div style={{ fontSize: '0.88rem', fontWeight: 600, marginTop: '4px', color: '#86efac' }}>
                  Percentage: {testResults.percentage}% | Accuracy: {testResults.accuracy}%
                </div>
                {(testResults.incorrectPenaltyTotal > 0 || testResults.blankPenaltyTotal > 0) && (
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, marginTop: '6px', color: '#e2e8f0', opacity: 0.92 }}>
                    {formatQuizMark(testResults.positiveTotal)} − {formatQuizMark(testResults.incorrectPenaltyTotal)}
                    {testResults.blankPenaltyTotal > 0 ? ` − ${formatQuizMark(testResults.blankPenaltyTotal)}` : ''}
                    {` = ${formatQuizMark(testResults.rawScore)}`}
                  </div>
                )}
              </div>

              {/* 4 Interactive Quick Stat Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '12px', maxWidth: '680px', margin: '0 auto' }}>
                <button
                  type="button"
                  onClick={() => openResultReview('attempted', 'All')}
                  aria-pressed={activeResultTab === 'attempted' && resultSubjectFilter === 'All'}
                  style={{
                    background: activeResultTab === 'attempted' && resultSubjectFilter === 'All' ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.08)',
                    padding: '12px',
                    borderRadius: '10px',
                    border: activeResultTab === 'attempted' && resultSubjectFilter === 'All' ? '2px solid #fde047' : '1px solid rgba(255,255,255,0.14)',
                    color: '#ffffff',
                    cursor: 'pointer',
                    textAlign: 'center',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ fontSize: '0.75rem', opacity: 0.85 }}>Attempted</div>
                  <div style={{ fontSize: '1.3rem', fontWeight: 700 }}>{testResults.attempted}</div>
                  <div style={{ fontSize: '0.68rem', marginTop: '3px', opacity: 0.85 }}>सही + गलत देखें ↓</div>
                </button>
                <button
                  type="button"
                  onClick={() => openResultReview('correct', 'All')}
                  aria-pressed={activeResultTab === 'correct' && resultSubjectFilter === 'All'}
                  style={{
                    background: activeResultTab === 'correct' && resultSubjectFilter === 'All' ? 'rgba(34, 197, 94, 0.34)' : 'rgba(34, 197, 94, 0.2)',
                    padding: '12px',
                    borderRadius: '10px',
                    border: activeResultTab === 'correct' && resultSubjectFilter === 'All' ? '2px solid #86efac' : '1px solid rgba(134, 239, 172, 0.3)',
                    color: '#86efac',
                    cursor: 'pointer',
                    textAlign: 'center',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ fontSize: '0.75rem' }}>Correct (+{selectedSet.marksPerQuestion})</div>
                  <div style={{ fontSize: '1.3rem', fontWeight: 700 }}>{testResults.correct}</div>
                  <div style={{ fontSize: '0.68rem', marginTop: '3px', opacity: 0.9 }}>सभी सही देखें ↓</div>
                </button>
                <button
                  type="button"
                  onClick={() => openResultReview('incorrect', 'All')}
                  aria-pressed={activeResultTab === 'incorrect' && resultSubjectFilter === 'All'}
                  style={{
                    background: activeResultTab === 'incorrect' && resultSubjectFilter === 'All' ? 'rgba(239, 68, 68, 0.34)' : 'rgba(239, 68, 68, 0.2)',
                    padding: '12px',
                    borderRadius: '10px',
                    border: activeResultTab === 'incorrect' && resultSubjectFilter === 'All' ? '2px solid #fca5a5' : '1px solid rgba(252, 165, 165, 0.3)',
                    color: '#fca5a5',
                    cursor: 'pointer',
                    textAlign: 'center',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ fontSize: '0.75rem' }}>Incorrect (-{formatQuizMarkRule(selectedSet.negativeMarks)})</div>
                  <div style={{ fontSize: '1.3rem', fontWeight: 700 }}>{testResults.incorrect}</div>
                  <div style={{ fontSize: '0.68rem', marginTop: '3px', opacity: 0.9 }}>-{formatQuizMark(testResults.incorrectPenaltyTotal)} अंक ↓</div>
                </button>
                {selectedPattern.requireFifthOptionForSkip ? (
                  <>
                    <button
                      type="button"
                      onClick={() => openResultReview('blank_penalty', 'All')}
                      aria-pressed={activeResultTab === 'blank_penalty' && resultSubjectFilter === 'All'}
                      style={{
                        background: activeResultTab === 'blank_penalty' && resultSubjectFilter === 'All' ? 'rgba(249, 115, 22, 0.36)' : 'rgba(249, 115, 22, 0.2)',
                        padding: '12px',
                        borderRadius: '10px',
                        border: activeResultTab === 'blank_penalty' && resultSubjectFilter === 'All' ? '2px solid #fdba74' : '1px solid rgba(253, 186, 116, 0.45)',
                        color: '#ffedd5',
                        cursor: 'pointer',
                        textAlign: 'center',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <div style={{ fontSize: '0.75rem' }}>No {skipOptionKey} (-{blankNegLabel})</div>
                      <div style={{ fontSize: '1.3rem', fontWeight: 700 }}>{testResults.blankPenalty}</div>
                      <div style={{ fontSize: '0.68rem', marginTop: '3px', opacity: 0.9 }}>-{formatQuizMark(testResults.blankPenaltyTotal)} अंक ↓</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => openResultReview('skipped', 'All')}
                      aria-pressed={activeResultTab === 'skipped' && resultSubjectFilter === 'All'}
                      style={{
                        background: activeResultTab === 'skipped' && resultSubjectFilter === 'All' ? 'rgba(14, 165, 233, 0.3)' : 'rgba(14, 165, 233, 0.16)',
                        padding: '12px',
                        borderRadius: '10px',
                        border: activeResultTab === 'skipped' && resultSubjectFilter === 'All' ? '2px solid #7dd3fc' : '1px solid rgba(125, 211, 252, 0.4)',
                        color: '#e0f2fe',
                        cursor: 'pointer',
                        textAlign: 'center',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <div style={{ fontSize: '0.75rem' }}>Option {skipOptionKey} (0)</div>
                      <div style={{ fontSize: '1.3rem', fontWeight: 700 }}>{testResults.safeSkipped}</div>
                      <div style={{ fontSize: '0.68rem', marginTop: '3px', opacity: 0.9 }}>Safe Skip ↓</div>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => openResultReview('skipped', 'All')}
                    aria-pressed={activeResultTab === 'skipped' && resultSubjectFilter === 'All'}
                    style={{
                      background: activeResultTab === 'skipped' && resultSubjectFilter === 'All' ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.08)',
                      padding: '12px',
                      borderRadius: '10px',
                      border: activeResultTab === 'skipped' && resultSubjectFilter === 'All' ? '2px solid #cbd5e1' : '1px solid rgba(255,255,255,0.14)',
                      color: '#ffffff',
                      cursor: 'pointer',
                      textAlign: 'center',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ fontSize: '0.75rem', opacity: 0.85 }}>Skipped</div>
                    <div style={{ fontSize: '1.3rem', fontWeight: 700 }}>{testResults.skipped}</div>
                    <div style={{ fontSize: '0.68rem', marginTop: '3px', opacity: 0.85 }}>छोड़े गए देखें ↓</div>
                  </button>
                )}
              </div>
            </div>

            {/* Subject-Wise Performance Table */}
            <div style={{ backgroundColor: '#ffffff', borderRadius: '14px', border: '1px solid #e2e8f0', padding: '20px', marginBottom: '28px', boxShadow: '0 2px 5px rgba(0,0,0,0.03)' }}>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, margin: '0 0 16px 0', color: '#0f172a' }}>
                विषयवार विश्लेषण (Subject-wise Performance Breakdown)
              </h3>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
                  <caption style={{ textAlign: 'left', fontSize: '0.78rem', color: '#64748b', marginBottom: '8px' }}>
                    विषयवार प्रश्न देखने के लिए Attempted, Correct या Wrong संख्या पर क्लिक करें।
                  </caption>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0', color: '#475569' }}>
                      <th scope="col" style={{ padding: '12px' }}>Subject (विषय)</th>
                      <th scope="col" style={{ padding: '12px', textAlign: 'center' }}>Questions</th>
                      <th scope="col" style={{ padding: '12px', textAlign: 'center' }}>Attempted</th>
                      <th scope="col" style={{ padding: '12px', textAlign: 'center', color: '#16a34a' }}>Correct</th>
                      <th scope="col" style={{ padding: '12px', textAlign: 'center', color: '#dc2626' }}>Wrong</th>
                      <th scope="col" style={{ padding: '12px', textAlign: 'center' }}>Accuracy</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(testResults.topicStats).map(([topic, stat]) => {
                      const topicAtt = stat.correct + stat.incorrect;
                      const acc = topicAtt > 0 ? ((stat.correct / topicAtt) * 100).toFixed(0) + '%' : '-';
                      return (
                        <tr key={topic} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <th scope="row" style={{ padding: '12px', fontWeight: 600, color: '#1e293b', textAlign: 'left' }}>{topic}</th>
                          <td style={{ padding: '12px', textAlign: 'center' }}>{stat.total}</td>
                          <td style={{ padding: '12px', textAlign: 'center' }}>
                            {topicAtt > 0 ? (
                              <button
                                type="button"
                                onClick={() => openResultReview('attempted', topic)}
                                aria-label={`View ${topic} attempted questions (${topicAtt})`}
                                style={{
                                  padding: '3px 10px',
                                  borderRadius: '999px',
                                  border: '1px solid #cbd5e1',
                                  backgroundColor: '#f8fafc',
                                  color: '#1e293b',
                                  fontWeight: 700,
                                  cursor: 'pointer'
                                }}
                              >
                                {topicAtt}
                              </button>
                            ) : (
                              0
                            )}
                          </td>
                          <td style={{ padding: '12px', textAlign: 'center', fontWeight: 600, color: '#16a34a' }}>
                            {stat.correct > 0 ? (
                              <button
                                type="button"
                                onClick={() => openResultReview('correct', topic)}
                                aria-label={`View ${topic} correct questions (${stat.correct})`}
                                style={{
                                  padding: '3px 10px',
                                  borderRadius: '999px',
                                  border: '1px solid #86efac',
                                  backgroundColor: '#f0fdf4',
                                  color: '#16a34a',
                                  fontWeight: 700,
                                  cursor: 'pointer'
                                }}
                              >
                                {stat.correct}
                              </button>
                            ) : (
                              0
                            )}
                          </td>
                          <td style={{ padding: '12px', textAlign: 'center', fontWeight: 600, color: '#dc2626' }}>
                            {stat.incorrect > 0 ? (
                              <button
                                type="button"
                                onClick={() => openResultReview('incorrect', topic)}
                                aria-label={`View ${topic} wrong questions (${stat.incorrect})`}
                                style={{
                                  padding: '3px 10px',
                                  borderRadius: '999px',
                                  border: '1px solid #fca5a5',
                                  backgroundColor: '#fef2f2',
                                  color: '#dc2626',
                                  fontWeight: 700,
                                  cursor: 'pointer'
                                }}
                              >
                                {stat.incorrect}
                              </button>
                            ) : (
                              0
                            )}
                          </td>
                          <td style={{ padding: '12px', textAlign: 'center', fontWeight: 700 }}>{acc}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Action Bar */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', justifyContent: 'center', marginBottom: '28px' }}>
              <button
                type="button"
                onClick={startTest}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '12px 24px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#2563eb',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '0.95rem',
                  cursor: 'pointer',
                  boxShadow: '0 4px 6px rgba(37,99,235,0.2)'
                }}
              >
                <RotateCcw size={18} /> Retake Test (दोबारा टेस्ट दें)
              </button>
              <button
                type="button"
                onClick={() => {
                  setUserSelectedOptions({ ...testAnswers });
                  const allRevealed: { [qId: string]: boolean } = {};
                  selectedSet.questions.forEach(q => {
                    allRevealed[q.id] = true;
                  });
                  setRevealedAnswers(allRevealed);
                  setStudyStatusFilter('all');
                  setMode('study');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '12px 24px',
                  borderRadius: '8px',
                  border: '1.5px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  color: '#334155',
                  fontWeight: 700,
                  fontSize: '0.95rem',
                  cursor: 'pointer'
                }}
              >
                <BookOpen size={18} /> Detailed Answer Key &amp; Study (सभी प्रश्नों का हल)
              </button>
            </div>

            {/* ─────────── OPEN QUESTION-BY-QUESTION REVIEW (CORRECT & INCORRECT TOGETHER) ─────────── */}
            {(() => {
              const subjectFilterMatch = (item: ReviewedQuestionItem) =>
                resultSubjectFilter === 'All' || item.question.topic === resultSubjectFilter;

              const filteredIncorrect = testResults.incorrectList.filter(subjectFilterMatch);
              const filteredCorrect = testResults.correctList.filter(subjectFilterMatch);
              const filteredSkipped = testResults.skippedList.filter(subjectFilterMatch);
              const filteredBlankPenalty = testResults.blankPenaltyList.filter(subjectFilterMatch);
              const filteredAll = testResults.reviewedQuestions.filter(subjectFilterMatch);
              const filteredAttemptedCount = filteredIncorrect.length + filteredCorrect.length;

              const tabConfigs: { id: ResultReviewTab; label: string; count: number; accent: string }[] = [
                { id: 'attempted', label: 'सही और गलत एक साथ (Correct & Wrong)', count: filteredAttemptedCount, accent: '#2563eb' },
                { id: 'incorrect', label: 'केवल गलत (Wrong)', count: filteredIncorrect.length, accent: '#dc2626' },
                { id: 'correct', label: 'केवल सही (Correct)', count: filteredCorrect.length, accent: '#16a34a' },
                ...(selectedPattern.requireFifthOptionForSkip || filteredBlankPenalty.length > 0
                  ? [
                      { id: 'blank_penalty' as ResultReviewTab, label: `बिना ${skipOptionKey} (Penalty -${blankNegLabel})`, count: filteredBlankPenalty.length, accent: '#ea580c' },
                      { id: 'skipped' as ResultReviewTab, label: `विकल्प ${skipOptionKey} (0 अंक)`, count: filteredSkipped.length, accent: '#0284c7' }
                    ]
                  : [{ id: 'skipped' as ResultReviewTab, label: 'छोड़े गए (Skipped)', count: filteredSkipped.length, accent: '#475569' }]),
                { id: 'all', label: 'सभी प्रश्न (All)', count: filteredAll.length, accent: '#0f172a' },
              ];

              const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
                let nextIndex: number | null = null;
                if (e.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabConfigs.length;
                else if (e.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabConfigs.length) % tabConfigs.length;
                else if (e.key === 'Home') nextIndex = 0;
                else if (e.key === 'End') nextIndex = tabConfigs.length - 1;
                if (nextIndex !== null) {
                  e.preventDefault();
                  const nextTab = tabConfigs[nextIndex].id;
                  openResultReview(nextTab, resultSubjectFilter, false);
                  resultTabRefs.current[nextTab]?.focus();
                }
              };

              return (
                <section
                  id="result-question-review"
                  ref={resultReviewRef}
                  aria-labelledby="result-review-heading"
                  style={{
                    backgroundColor: '#ffffff',
                    borderRadius: '14px',
                    border: '1px solid #e2e8f0',
                    padding: '20px',
                    marginBottom: '28px',
                    boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)'
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '14px' }}>
                    <div>
                      <h3 id="result-review-heading" style={{ fontSize: '1.18rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>
                        प्रश्न-वार समीक्षा: सही व गलत प्रश्न (Correct &amp; Incorrect Questions)
                      </h3>
                      <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#64748b' }}>
                        सबमिट के बाद सभी सही, गलत और छोड़े गए प्रश्नों का विश्लेषण और हल नीचे खुला है।
                      </p>
                    </div>
                    {renderLanguageToggle(true)}
                  </div>
                  {translationWarning && (
                    <div style={{ fontSize: '0.78rem', color: '#b45309', fontWeight: 600, marginBottom: '12px' }}>
                      {translationWarning}
                    </div>
                  )}

                  {/* Quick Question-Number Summary: How Many & Which Questions Were Wrong / Correct */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                      gap: '12px',
                      marginBottom: '16px'
                    }}
                  >
                    {(selectedPattern.requireFifthOptionForSkip || filteredBlankPenalty.length > 0) && (
                      <div
                        style={{
                          backgroundColor: '#fff7ed',
                          border: '1px solid #fdba74',
                          borderRadius: '10px',
                          padding: '12px 14px'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '8px' }}>
                          <span style={{ fontSize: '0.86rem', fontWeight: 700, color: '#9a3412', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <AlertCircle size={16} /> बिना {skipOptionKey} छोड़े (-{blankNegLabel}): {filteredBlankPenalty.length}
                          </span>
                          {filteredBlankPenalty.length > 0 && (
                            <button
                              type="button"
                              onClick={() => openResultReview('blank_penalty', resultSubjectFilter, false)}
                              style={{
                                background: '#ffffff',
                                border: '1px solid #fb923c',
                                color: '#c2410c',
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                padding: '3px 9px',
                                borderRadius: '6px',
                                cursor: 'pointer'
                              }}
                            >
                              सब देखें
                            </button>
                          )}
                        </div>
                        {filteredBlankPenalty.length > 0 ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                            {filteredBlankPenalty.map(item => (
                              <button
                                key={`chip-blank-${item.qNumber}`}
                                type="button"
                                onClick={() => {
                                  setResultReviewTab('blank_penalty');
                                  setTimeout(() => scrollToReviewedQuestion(item.qNumber), 50);
                                }}
                                style={{
                                  padding: '3px 9px',
                                  borderRadius: '6px',
                                  border: '1px solid #fb923c',
                                  backgroundColor: '#ffffff',
                                  color: '#c2410c',
                                  fontSize: '0.78rem',
                                  fontWeight: 700,
                                  cursor: 'pointer'
                                }}
                              >
                                Q.{item.qNumber}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div style={{ fontSize: '0.8rem', color: '#9a3412' }}>शाबाश! बिना {skipOptionKey} कोई प्रश्न नहीं छूटा (0 Penalty)।</div>
                        )}
                      </div>
                    )}
                    {/* Wrong Questions Summary Box */}
                    <div
                      style={{
                        backgroundColor: '#fef2f2',
                        border: '1px solid #fecaca',
                        borderRadius: '10px',
                        padding: '12px 14px'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '8px' }}>
                        <span style={{ fontSize: '0.86rem', fontWeight: 700, color: '#991b1b', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          <XCircle size={16} /> कुल गलत प्रश्न (Wrong): {filteredIncorrect.length}
                        </span>
                        {filteredIncorrect.length > 0 && (
                          <button
                            type="button"
                            onClick={() => openResultReview('incorrect', resultSubjectFilter, false)}
                            style={{
                              background: '#ffffff',
                              border: '1px solid #fca5a5',
                              color: '#b91c1c',
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              padding: '3px 9px',
                              borderRadius: '6px',
                              cursor: 'pointer'
                            }}
                          >
                            सब एक साथ खोलें
                          </button>
                        )}
                      </div>
                      {filteredIncorrect.length > 0 ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {filteredIncorrect.map(item => (
                            <button
                              key={`chip-wrong-${item.qNumber}`}
                              type="button"
                              onClick={() => {
                                if (activeResultTab !== 'attempted' && activeResultTab !== 'incorrect' && activeResultTab !== 'all') {
                                  setResultReviewTab('attempted');
                                }
                                setWrongGroupOpen(true);
                                setTimeout(() => scrollToReviewedQuestion(item.qNumber), 50);
                              }}
                              style={{
                                padding: '3px 9px',
                                borderRadius: '6px',
                                border: '1px solid #f87171',
                                backgroundColor: '#ffffff',
                                color: '#b91c1c',
                                fontSize: '0.78rem',
                                fontWeight: 700,
                                cursor: 'pointer'
                              }}
                            >
                              Q.{item.qNumber}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div style={{ fontSize: '0.8rem', color: '#7f1d1d' }}>कोई भी प्रश्न गलत नहीं हुआ।</div>
                      )}
                    </div>

                    {/* Correct Questions Summary Box */}
                    <div
                      style={{
                        backgroundColor: '#f0fdf4',
                        border: '1px solid #bbf7d0',
                        borderRadius: '10px',
                        padding: '12px 14px'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '8px' }}>
                        <span style={{ fontSize: '0.86rem', fontWeight: 700, color: '#166534', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          <CheckCircle2 size={16} /> कुल सही प्रश्न (Correct): {filteredCorrect.length}
                        </span>
                        {filteredCorrect.length > 0 && (
                          <button
                            type="button"
                            onClick={() => openResultReview('correct', resultSubjectFilter, false)}
                            style={{
                              background: '#ffffff',
                              border: '1px solid #86efac',
                              color: '#15803d',
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              padding: '3px 9px',
                              borderRadius: '6px',
                              cursor: 'pointer'
                            }}
                          >
                            सब एक साथ खोलें
                          </button>
                        )}
                      </div>
                      {filteredCorrect.length > 0 ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {filteredCorrect.map(item => (
                            <button
                              key={`chip-correct-${item.qNumber}`}
                              type="button"
                              onClick={() => {
                                if (activeResultTab !== 'attempted' && activeResultTab !== 'correct' && activeResultTab !== 'all') {
                                  setResultReviewTab('attempted');
                                }
                                setCorrectGroupOpen(true);
                                setTimeout(() => scrollToReviewedQuestion(item.qNumber), 50);
                              }}
                              style={{
                                padding: '3px 9px',
                                borderRadius: '6px',
                                border: '1px solid #4ade80',
                                backgroundColor: '#ffffff',
                                color: '#15803d',
                                fontSize: '0.78rem',
                                fontWeight: 700,
                                cursor: 'pointer'
                              }}
                            >
                              Q.{item.qNumber}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div style={{ fontSize: '0.8rem', color: '#14532d' }}>अभी कोई सही प्रश्न नहीं है।</div>
                      )}
                    </div>
                  </div>

                  {/* Single-Row Scrollable Tablist */}
                  <div
                    role="tablist"
                    aria-label="Filter test questions by result status"
                    style={{
                      display: 'flex',
                      overflowX: 'auto',
                      gap: '6px',
                      borderBottom: '2px solid #e2e8f0',
                      paddingBottom: '2px',
                      marginBottom: '14px'
                    }}
                  >
                    {tabConfigs.map((tab, tIdx) => {
                      const isSelected = activeResultTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          ref={(el) => {
                            resultTabRefs.current[tab.id] = el;
                          }}
                          id={`result-tab-${tab.id}`}
                          type="button"
                          role="tab"
                          aria-selected={isSelected}
                          tabIndex={isSelected ? 0 : -1}
                          onClick={(e) => {
                            openResultReview(tab.id, resultSubjectFilter, false);
                            e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                          }}
                          onKeyDown={(e) => handleTabKeyDown(e, tIdx)}
                          style={{
                            flex: 'none',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '7px',
                            padding: '10px 14px',
                            border: 'none',
                            borderBottom: isSelected ? `3px solid ${tab.accent}` : '3px solid transparent',
                            backgroundColor: isSelected ? '#f8fafc' : 'transparent',
                            color: isSelected ? tab.accent : '#475569',
                            fontWeight: 700,
                            fontSize: '0.85rem',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                            borderRadius: '8px 8px 0 0'
                          }}
                        >
                          <span>{tab.label}</span>
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: '999px',
                              fontSize: '0.75rem',
                              backgroundColor: isSelected ? tab.accent : '#e2e8f0',
                              color: isSelected ? '#ffffff' : '#334155'
                            }}
                          >
                            {tab.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Subject Filter Pills */}
                  {uniqueTopics.length > 2 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px', marginBottom: '18px' }}>
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>विषय फ़िल्टर (Subject):</span>
                      {uniqueTopics.map(topic => {
                        const active = resultSubjectFilter === topic;
                        return (
                          <button
                            key={`res-topic-${topic}`}
                            type="button"
                            onClick={() => setResultSubjectFilter(topic)}
                            aria-pressed={active}
                            style={{
                              padding: '4px 11px',
                              borderRadius: '999px',
                              border: active ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                              backgroundColor: active ? '#eff6ff' : '#ffffff',
                              color: active ? '#1d4ed8' : '#475569',
                              fontSize: '0.78rem',
                              fontWeight: 600,
                              cursor: 'pointer'
                            }}
                          >
                            {topic}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Active Tab Panel */}
                  <div
                    role="tabpanel"
                    aria-labelledby={`result-tab-${activeResultTab}`}
                    style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}
                  >
                    {activeResultTab === 'attempted' && (
                      <>
                        {filteredAttemptedCount === 0 ? (
                          <div style={{ textAlign: 'center', padding: '28px 16px', backgroundColor: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                            <p style={{ margin: '0 0 12px', fontSize: '0.94rem', color: '#475569', fontWeight: 600 }}>
                              {resultSubjectFilter === 'All'
                                ? 'इस टेस्ट में कोई प्रश्न हल (Attempt) नहीं किया गया है।'
                                : `${resultSubjectFilter} विषय में कोई प्रश्न हल नहीं किया गया है।`}
                            </p>
                            <button
                              type="button"
                              onClick={() => openResultReview('all', resultSubjectFilter, false)}
                              style={{
                                padding: '8px 18px',
                                borderRadius: '8px',
                                border: 'none',
                                backgroundColor: '#2563eb',
                                color: '#ffffff',
                                fontWeight: 700,
                                fontSize: '0.86rem',
                                cursor: 'pointer'
                              }}
                            >
                              सभी प्रश्न व हल देखें (View All Questions)
                            </button>
                          </div>
                        ) : (
                          <>
                            {/* Group 1: All Incorrect Questions Together */}
                            <div style={{ border: '1.5px solid #fecaca', borderRadius: '12px', overflow: 'hidden' }}>
                              <h4 style={{ margin: 0 }}>
                                <button
                                  type="button"
                                  aria-expanded={wrongGroupOpen}
                                  onClick={() => setWrongGroupOpen(prev => !prev)}
                                  style={{
                                    width: '100%',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '10px',
                                    padding: '13px 16px',
                                    border: 'none',
                                    backgroundColor: '#fef2f2',
                                    color: '#991b1b',
                                    fontSize: '0.98rem',
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                    textAlign: 'left'
                                  }}
                                >
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                                    <XCircle size={18} />
                                    गलत हुए प्रश्न — सब एक साथ ({filteredIncorrect.length})
                                  </span>
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.8rem', fontWeight: 700 }}>
                                    {wrongGroupOpen ? 'Hide' : 'Open All'}
                                    {wrongGroupOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                                  </span>
                                </button>
                              </h4>
                              {wrongGroupOpen && (
                                <div style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '14px', backgroundColor: '#fffafa' }}>
                                  {filteredIncorrect.length > 0 ? (
                                    filteredIncorrect.map(renderResultQuestionCard)
                                  ) : (
                                    <div style={{ padding: '12px', borderRadius: '8px', backgroundColor: '#f0fdf4', color: '#166534', fontWeight: 600, fontSize: '0.88rem' }}>
                                      🎉 बढ़िया! कोई भी प्रश्न गलत नहीं हुआ (0 Wrong)।
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Group 2: All Correct Questions Together */}
                            <div style={{ border: '1.5px solid #bbf7d0', borderRadius: '12px', overflow: 'hidden' }}>
                              <h4 style={{ margin: 0 }}>
                                <button
                                  type="button"
                                  aria-expanded={correctGroupOpen}
                                  onClick={() => setCorrectGroupOpen(prev => !prev)}
                                  style={{
                                    width: '100%',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '10px',
                                    padding: '13px 16px',
                                    border: 'none',
                                    backgroundColor: '#f0fdf4',
                                    color: '#166534',
                                    fontSize: '0.98rem',
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                    textAlign: 'left'
                                  }}
                                >
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                                    <CheckCircle2 size={18} />
                                    सही हुए प्रश्न — सब एक साथ ({filteredCorrect.length})
                                  </span>
                                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.8rem', fontWeight: 700 }}>
                                    {correctGroupOpen ? 'Hide' : 'Open All'}
                                    {correctGroupOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                                  </span>
                                </button>
                              </h4>
                              {correctGroupOpen && (
                                <div style={{ padding: '14px', display: 'flex', flexDirection: 'column', gap: '14px', backgroundColor: '#f9fefb' }}>
                                  {filteredCorrect.length > 0 ? (
                                    filteredCorrect.map(renderResultQuestionCard)
                                  ) : (
                                    <div style={{ padding: '12px', borderRadius: '8px', backgroundColor: '#fef2f2', color: '#991b1b', fontWeight: 600, fontSize: '0.88rem' }}>
                                      अभी कोई सही उत्तर नहीं है।
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </>
                        )}
                      </>
                    )}

                    {activeResultTab === 'incorrect' && (
                      filteredIncorrect.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                          {filteredIncorrect.map(renderResultQuestionCard)}
                        </div>
                      ) : (
                        <div style={{ textAlign: 'center', padding: '24px', borderRadius: '10px', backgroundColor: '#f0fdf4', color: '#166534', fontWeight: 700 }}>
                          🎉 बधाई हो! कोई भी प्रश्न गलत नहीं हुआ (0 Incorrect)।
                        </div>
                      )
                    )}

                    {activeResultTab === 'correct' && (
                      filteredCorrect.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                          {filteredCorrect.map(renderResultQuestionCard)}
                        </div>
                      ) : (
                        <div style={{ textAlign: 'center', padding: '24px', borderRadius: '10px', backgroundColor: '#f8fafc', color: '#475569', fontWeight: 600 }}>
                          इस फ़िल्टर में कोई सही प्रश्न नहीं मिला।
                        </div>
                      )
                    )}

                    {activeResultTab === 'blank_penalty' && (
                      filteredBlankPenalty.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                          {filteredBlankPenalty.map(renderResultQuestionCard)}
                        </div>
                      ) : (
                        <div style={{ textAlign: 'center', padding: '24px', borderRadius: '10px', backgroundColor: '#f0fdf4', color: '#166534', fontWeight: 700 }}>
                          👏 बढ़िया! बिना विकल्प {skipOptionKey} के कोई भी प्रश्न नहीं छोड़ा गया (0 Blank Penalty)।
                        </div>
                      )
                    )}

                    {activeResultTab === 'skipped' && (
                      filteredSkipped.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                          {filteredSkipped.map(renderResultQuestionCard)}
                        </div>
                      ) : (
                        <div style={{ textAlign: 'center', padding: '24px', borderRadius: '10px', backgroundColor: '#f0fdf4', color: '#166534', fontWeight: 700 }}>
                          {selectedPattern.requireFifthOptionForSkip
                            ? `विकल्प ${skipOptionKey} (अनुत्तरित) वाला कोई प्रश्न नहीं है।`
                            : '👏 आपने सभी प्रश्न हल किए हैं (0 Skipped)!'}
                        </div>
                      )
                    )}

                    {activeResultTab === 'all' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                        {filteredAll.map(renderResultQuestionCard)}
                      </div>
                    )}
                  </div>
                </section>
              );
            })()}

            {/* Clean Display Ad in Result View (Dis2) */}
            <div style={{ marginTop: '20px' }}>
              <Dis2Ad label="ADVERTISEMENT" />
            </div>
          </div>
        )}

      </main>

      {/* Footer */}
      <Footer />
    </div>
  );
}
