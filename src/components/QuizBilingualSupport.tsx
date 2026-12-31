'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Languages,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import {
  QuizLanguage,
  BilingualQuestionLike,
  resolveBilingualText,
  translateTextsSmart,
  loadQuizTranslationCache,
  saveQuizTranslationCache
} from '../utils/bilingualQuiz';
import {
  DEFAULT_FIFTH_OPTION_KEY,
  resolveQuizPattern,
  evaluateQuestionAttempt,
  formatQuizMark,
  isOptionSafeSkip
} from '../utils/quizPattern';

export type QuizResultReviewTab = 'attempted' | 'incorrect' | 'correct' | 'skipped' | 'blank_penalty' | 'all';

export interface QuizReviewedItem {
  question: BilingualQuestionLike;
  qNumber: number;
  userAns: string;
  correctAns: string;
  status: 'correct' | 'incorrect' | 'skipped' | 'blank_penalty';
  isSafeSkipOption?: boolean;
}

export function useQuizBilingual() {
  const [quizLanguage, setQuizLanguage] = useState<QuizLanguage>('both');
  const [translatedTexts, setTranslatedTexts] = useState<Record<string, string>>({});
  const [translationWarning, setTranslationWarning] = useState<string>('');
  const [isTranslating, setIsTranslating] = useState<boolean>(false);

  const translatedTextsRef = useRef<Record<string, string>>({});
  const pendingQueueRef = useRef<{ text: string; targetLang: 'en' | 'hi' }[]>([]);
  const inFlightKeysRef = useRef<Set<string>>(new Set());
  const flushTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isFlushingRef = useRef<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled || typeof window === 'undefined') return;
      try {
        const savedLang = localStorage.getItem('careerdiary_quiz_lang');
        if (savedLang === 'both' || savedLang === 'hi' || savedLang === 'en') {
          setQuizLanguage(savedLang);
        }
      } catch {
        // Ignore storage read errors
      }
      const cached = loadQuizTranslationCache();
      if (Object.keys(cached).length > 0) {
        translatedTextsRef.current = { ...cached, ...translatedTextsRef.current };
        setTranslatedTexts(prev => ({ ...cached, ...prev }));
      }
    });
    return () => {
      cancelled = true;
      if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
    };
  }, []);

  const changeQuizLanguage = useCallback((lang: QuizLanguage) => {
    setQuizLanguage(lang);
    setTranslationWarning('');
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('careerdiary_quiz_lang', lang);
      } catch {
        // Ignore storage write errors
      }
    }
  }, []);

  const flushTranslationQueue = useCallback(async () => {
    if (isFlushingRef.current) return;
    isFlushingRef.current = true;
    setIsTranslating(true);

    try {
      while (pendingQueueRef.current.length > 0) {
        const queue = pendingQueueRef.current;
        const batchByLang: { en: string[]; hi: string[] } = { en: [], hi: [] };
        const seen = new Set<string>();
        const remaining: { text: string; targetLang: 'en' | 'hi' }[] = [];

        for (const item of queue) {
          const key = `${item.targetLang}:${item.text}`;
          if (translatedTextsRef.current[key] || seen.has(key)) continue;
          seen.add(key);
          if (batchByLang[item.targetLang].length < 16) {
            batchByLang[item.targetLang].push(item.text);
            inFlightKeysRef.current.add(key);
          } else {
            remaining.push(item);
          }
        }

        pendingQueueRef.current = remaining;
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
          } catch {
            setTranslationWarning('अनुवाद लोड करने में समस्या आई — मूल भाषा दिखाई जा रही है।');
          } finally {
            texts.forEach(orig => inFlightKeysRef.current.delete(`${targetLang}:${orig}`));
          }
        }
      }
    } finally {
      isFlushingRef.current = false;
      if (inFlightKeysRef.current.size === 0 && pendingQueueRef.current.length === 0) {
        setIsTranslating(false);
      }
    }
  }, []);

  const queueQuestionTranslation = useCallback(
    (q: BilingualQuestionLike | null | undefined, includeSolution: boolean) => {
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
        if (!cleanRaw || translatedTextsRef.current[key] || inFlightKeysRef.current.has(key)) continue;
        pendingQueueRef.current.push({ text: cleanRaw, targetLang: needed });
        added = true;
      }

      if (added) {
        if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
        flushTimerRef.current = setTimeout(() => {
          flushTranslationQueue();
        }, 40);
      }
    },
    [quizLanguage, flushTranslationQueue]
  );

  return {
    quizLanguage,
    changeQuizLanguage,
    translatedTexts,
    isTranslating,
    translationWarning,
    queueQuestionTranslation
  };
}

export function VisibleQuestionTranslator({
  question,
  quizLanguage,
  includeSolution,
  onNeedTranslation
}: {
  question: BilingualQuestionLike;
  quizLanguage: QuizLanguage;
  includeSolution: boolean;
  onNeedTranslation: (q: BilingualQuestionLike, includeSol: boolean) => void;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      onNeedTranslation(question, includeSolution);
      return;
    }
    const obs = new IntersectionObserver(
      entries => {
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

export function QuizLanguageToggle({
  quizLanguage,
  onChange,
  compact = false,
  accentColor = '#2563eb'
}: {
  quizLanguage: QuizLanguage;
  onChange: (lang: QuizLanguage) => void;
  compact?: boolean;
  accentColor?: string;
}) {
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
        <Languages size={14} color={accentColor} />
        {!compact && <span>भाषा:</span>}
      </span>
      {langOptions.map(opt => {
        const active = quizLanguage === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.id)}
            style={{
              padding: compact ? '4px 9px' : '5px 11px',
              borderRadius: '6px',
              border: 'none',
              backgroundColor: active ? accentColor : 'transparent',
              color: active ? '#ffffff' : '#334155',
              fontSize: compact ? '0.76rem' : '0.8rem',
              fontWeight: 700,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              boxShadow: active ? '0 1px 3px rgba(15, 23, 42, 0.25)' : 'none',
              transition: 'all 0.15s ease'
            }}
          >
            {compact ? opt.shortLabel : opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function LocalizedQuizText({
  rawText,
  explicitHi,
  explicitEn,
  quizLanguage,
  translatedTexts,
  isTranslating = false,
  variant = 'block'
}: {
  rawText: string;
  explicitHi?: string;
  explicitEn?: string;
  quizLanguage: QuizLanguage;
  translatedTexts: Record<string, string>;
  isTranslating?: boolean;
  variant?: 'block' | 'option';
}) {
  const res = resolveBilingualText(rawText, explicitHi, explicitEn, translatedTexts);
  const hasBothDistinct = Boolean(res.hi && res.en && res.hi.trim() !== res.en.trim());

  if (quizLanguage === 'hi') {
    return (
      <>
        <span>{res.hi || res.en || rawText}</span>
        {res.needsTranslationFor === 'hi' && isTranslating && (
          <span style={{ display: 'block', fontSize: '0.74rem', color: '#64748b', marginTop: '4px', fontWeight: 500 }}>
            हिंदी में अनुवाद हो रहा है...
          </span>
        )}
      </>
    );
  }

  if (quizLanguage === 'en') {
    return (
      <>
        <span>{res.en || res.hi || rawText}</span>
        {res.needsTranslationFor === 'en' && isTranslating && (
          <span style={{ display: 'block', fontSize: '0.74rem', color: '#64748b', marginTop: '4px', fontWeight: 500 }}>
            Translating to English...
          </span>
        )}
      </>
    );
  }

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
}

export function renderLocalizedQuizOption(
  q: BilingualQuestionLike,
  optKey: string,
  optText: string,
  quizLanguage: QuizLanguage,
  translatedTexts: Record<string, string>,
  isTranslating: boolean,
  renderMediaOption: (text: string) => React.ReactNode
): React.ReactNode {
  const trimmed = (optText || '').trim();
  if (!trimmed && !q.options_en?.[optKey] && !q.options_hi?.[optKey]) {
    return `विकल्प (${optKey})`;
  }
  if (
    /<img\b/i.test(trimmed) ||
    /^data:image\//i.test(trimmed) ||
    /^https?:\/\/.*\.(?:png|jpg|jpeg|gif|webp|svg)(\?.*)?$/i.test(trimmed)
  ) {
    return renderMediaOption(optText);
  }
  return (
    <LocalizedQuizText
      rawText={optText}
      explicitHi={q.options_hi?.[optKey]}
      explicitEn={q.options_en?.[optKey]}
      quizLanguage={quizLanguage}
      translatedTexts={translatedTexts}
      isTranslating={isTranslating}
      variant="option"
    />
  );
}

export function QuizResultReviewSection({
  questions,
  selectedAnswers,
  marksPerQuestion,
  negativeMarks,
  quizLanguage,
  onChangeLanguage,
  translatedTexts,
  isTranslating,
  translationWarning,
  onNeedTranslation,
  activeTab,
  onTabChange,
  subjectFilter,
  onSubjectFilterChange,
  reviewRef,
  renderMediaOption,
  getQuestionImages,
  getSolutionImages,
  accentColor = '#2563eb',
  optionCount,
  requireFifthOptionForSkip = false,
  unattemptedOption = DEFAULT_FIFTH_OPTION_KEY,
  unattemptedNegativeMarks
}: {
  questions: BilingualQuestionLike[];
  selectedAnswers: { [qId: string]: string };
  marksPerQuestion: number;
  negativeMarks: number;
  quizLanguage: QuizLanguage;
  onChangeLanguage: (lang: QuizLanguage) => void;
  translatedTexts: Record<string, string>;
  isTranslating: boolean;
  translationWarning: string;
  onNeedTranslation: (q: BilingualQuestionLike, includeSol: boolean) => void;
  activeTab: QuizResultReviewTab | null;
  onTabChange: (tab: QuizResultReviewTab) => void;
  subjectFilter: string;
  onSubjectFilterChange: (subject: string) => void;
  reviewRef: React.RefObject<HTMLDivElement | null>;
  renderMediaOption: (text: string) => React.ReactNode;
  getQuestionImages: (q: any) => string[];
  getSolutionImages: (q: any) => string[];
  accentColor?: string;
  optionCount?: number;
  requireFifthOptionForSkip?: boolean;
  unattemptedOption?: string;
  unattemptedNegativeMarks?: number;
}) {
  const [wrongGroupOpen, setWrongGroupOpen] = useState(true);
  const [correctGroupOpen, setCorrectGroupOpen] = useState(true);
  const tabRefs = useRef<{ [key in QuizResultReviewTab]?: HTMLButtonElement | null }>({});

  const pattern = resolveQuizPattern(
    {
      optionCount,
      requireFifthOptionForSkip,
      unattemptedOption,
      unattemptedNegativeMarks,
      negativeMarks
    },
    questions
  );
  const skipKey = pattern.unattemptedOption || DEFAULT_FIFTH_OPTION_KEY;
  const blankNegLabel = formatQuizMark(pattern.unattemptedNegativeMarks);

  const reviewedItems: QuizReviewedItem[] = [];
  const correctList: QuizReviewedItem[] = [];
  const incorrectList: QuizReviewedItem[] = [];
  const skippedList: QuizReviewedItem[] = [];
  const blankPenaltyList: QuizReviewedItem[] = [];
  const topicSet = new Set<string>();

  questions.forEach((q, idx) => {
    const qKey = String(q.id);
    if (q.topic) topicSet.add(q.topic);
    const rawUserAns = selectedAnswers[qKey];
    const userAns = rawUserAns ? rawUserAns.trim().toUpperCase() : '';
    const correctAns = String(q.correct_answer || '').trim().toUpperCase();

    const evalRes = evaluateQuestionAttempt(userAns, correctAns, marksPerQuestion, negativeMarks, pattern);

    const item: QuizReviewedItem = {
      question: q,
      qNumber: idx + 1,
      userAns,
      correctAns,
      status: evalRes.status,
      isSafeSkipOption: evalRes.isSafeSkipOption
    };
    reviewedItems.push(item);
    if (evalRes.status === 'correct') correctList.push(item);
    else if (evalRes.status === 'incorrect') incorrectList.push(item);
    else if (evalRes.status === 'blank_penalty') blankPenaltyList.push(item);
    else skippedList.push(item);
  });

  const attemptedCount = correctList.length + incorrectList.length;
  const effectiveTab: QuizResultReviewTab = activeTab ?? (attemptedCount > 0 ? 'attempted' : 'all');

  const uniqueTopics = topicSet.size > 1 ? ['All', ...Array.from(topicSet)] : [];
  const subjectMatch = (item: QuizReviewedItem) =>
    subjectFilter === 'All' || item.question.topic === subjectFilter;

  const filteredIncorrect = incorrectList.filter(subjectMatch);
  const filteredCorrect = correctList.filter(subjectMatch);
  const filteredSkipped = skippedList.filter(subjectMatch);
  const filteredBlankPenalty = blankPenaltyList.filter(subjectMatch);
  const filteredAll = reviewedItems.filter(subjectMatch);
  const filteredAttemptedCount = filteredIncorrect.length + filteredCorrect.length;

  const posLabel = formatQuizMark(marksPerQuestion);
  const negLabel = formatQuizMark(negativeMarks);

  const tabConfigs: { id: QuizResultReviewTab; label: string; count: number; accent: string }[] = [
    { id: 'attempted', label: 'सही और गलत एक साथ (Correct & Wrong)', count: filteredAttemptedCount, accent: accentColor },
    { id: 'incorrect', label: 'केवल गलत (Wrong)', count: filteredIncorrect.length, accent: '#dc2626' },
    { id: 'correct', label: 'केवल सही (Correct)', count: filteredCorrect.length, accent: '#16a34a' },
    ...(pattern.requireFifthOptionForSkip || blankPenaltyList.length > 0
      ? [
          {
            id: 'blank_penalty' as QuizResultReviewTab,
            label: `बिना ${skipKey} (Penalty -${blankNegLabel})`,
            count: filteredBlankPenalty.length,
            accent: '#ea580c'
          },
          {
            id: 'skipped' as QuizResultReviewTab,
            label: `विकल्प ${skipKey} (0 अंक)`,
            count: filteredSkipped.length,
            accent: '#0284c7'
          }
        ]
      : [{ id: 'skipped' as QuizResultReviewTab, label: 'छोड़े गए (Skipped)', count: filteredSkipped.length, accent: '#475569' }]),
    { id: 'all', label: 'सभी प्रश्न (All)', count: filteredAll.length, accent: '#0f172a' }
  ];

  const scrollToReviewedQuestion = (qNumber: number) => {
    if (typeof document === 'undefined') return;
    const el = document.getElementById(`quiz-result-q-${qNumber}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabConfigs.length;
    else if (e.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabConfigs.length) % tabConfigs.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = tabConfigs.length - 1;
    if (nextIndex !== null) {
      e.preventDefault();
      const nextTab = tabConfigs[nextIndex].id;
      onTabChange(nextTab);
      tabRefs.current[nextTab]?.focus();
    }
  };

  const renderQuestionCard = (item: QuizReviewedItem) => {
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
      ? `सही उत्तर (+${posLabel})`
      : isIncorrect
        ? `गलत उत्तर (-${negLabel})`
        : isBlankPenalty
          ? `बिना ${skipKey} छोड़ा (-${blankNegLabel})`
          : isSafeSkip
            ? `विकल्प ${skipKey} — अनुत्तरित (0 अंक)`
            : 'छोड़ा गया (Skipped • 0)';
    const qImgs = getQuestionImages(q);
    const sImgs = getSolutionImages(q);

    return (
      <article
        key={`${String(q.id)}-${qNumber}`}
        id={`quiz-result-q-${qNumber}`}
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '12px',
          border: `1.5px solid ${borderColor}`,
          overflow: 'hidden',
          boxShadow: '0 2px 6px rgba(15, 23, 42, 0.04)'
        }}
      >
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
              className="notranslate"
              translate="no"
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
            {q.topic && (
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
            )}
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
            onNeedTranslation={onNeedTranslation}
          />
          <div style={{ fontSize: '0.98rem', fontWeight: 600, lineHeight: 1.6, color: '#0f172a', whiteSpace: 'pre-line', marginBottom: '14px' }}>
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

          {qImgs.map((imgSrc, iIdx) => (
            <div key={iIdx} style={{ marginBottom: '14px', textAlign: 'center' }}>
              <img
                src={imgSrc}
                alt={`Question ${qNumber} diagram ${iIdx + 1}`}
                style={{ maxWidth: '100%', maxHeight: '280px', borderRadius: '8px', border: '1px solid #e2e8f0', objectFit: 'contain' }}
                onError={e => {
                  (e.currentTarget as HTMLElement).style.display = 'none';
                }}
              />
            </div>
          ))}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '10px', marginBottom: '14px' }}>
            {Object.entries(q.options || {}).map(([optKey, optText]) => {
              if (!optText && !q.options_en?.[optKey] && !q.options_hi?.[optKey]) return null;
              const normKey = optKey.trim().toUpperCase();
              const isUserPick = userAns === normKey;
              const isRightOpt = correctAns === normKey;
              const isSkipOpt = isOptionSafeSkip(normKey, pattern);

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
              } else if (isSkipOpt) {
                optBg = '#f8fafc';
                optBorder = '#cbd5e1';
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
                      {renderLocalizedQuizOption(q, optKey, optText, quizLanguage, translatedTexts, isTranslating, renderMediaOption)}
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
                      ? `कुछ नहीं चुना — बिना ${skipKey} (-${blankNegLabel} अंक)`
                      : 'छोड़ा गया (Not Attempted)'}
              </strong>
            </div>
            <div>
              <span style={{ color: '#64748b', fontWeight: 600 }}>सही उत्तर (Correct Answer): </span>
              <strong style={{ color: '#16a34a' }}>विकल्प ({correctAns})</strong>
            </div>
          </div>

          <div
            style={{
              backgroundColor: '#f8fafc',
              borderLeft: `4px solid ${isIncorrect ? '#dc2626' : accentColor}`,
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
                  सही उत्तर विकल्प <strong>({correctAns})</strong>
                  {q.options && q.options[correctAns] ? ` : ${q.options[correctAns]}` : ''} है।
                </span>
              )}
            </div>
            {sImgs.map((imgSrc, iIdx) => (
              <div key={iIdx} style={{ marginTop: '10px', textAlign: 'center' }}>
                <img
                  src={imgSrc}
                  alt={`Solution diagram for question ${qNumber} ${iIdx + 1}`}
                  style={{ maxWidth: '100%', maxHeight: '320px', borderRadius: '8px', border: '1px solid #e2e8f0', objectFit: 'contain' }}
                  onError={e => {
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

  return (
    <section
      id="result-question-review"
      ref={reviewRef}
      aria-labelledby="quiz-result-review-heading"
      style={{
        backgroundColor: '#ffffff',
        borderRadius: '14px',
        border: '1px solid #e2e8f0',
        padding: '20px',
        boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)'
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '14px' }}>
        <div>
          <h3 id="quiz-result-review-heading" style={{ fontSize: '1.18rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>
            प्रश्न-वार समीक्षा: सही व गलत प्रश्न (Correct &amp; Incorrect Questions)
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#64748b' }}>
            सबमिट के बाद सभी सही, गलत और छोड़े गए प्रश्नों का विश्लेषण और हल नीचे खुला है।
          </p>
        </div>
        <QuizLanguageToggle quizLanguage={quizLanguage} onChange={onChangeLanguage} compact={true} accentColor={accentColor} />
      </div>

      {translationWarning && (
        <div style={{ fontSize: '0.78rem', color: '#b45309', fontWeight: 600, marginBottom: '12px' }}>
          {translationWarning}
        </div>
      )}

      {/* Quick Question-Number Summary */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '12px',
          marginBottom: '16px'
        }}
      >
        {(pattern.requireFifthOptionForSkip || filteredBlankPenalty.length > 0) && (
          <div style={{ backgroundColor: '#fff7ed', border: '1px solid #fdba74', borderRadius: '10px', padding: '12px 14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.86rem', fontWeight: 700, color: '#9a3412', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <AlertCircle size={16} /> बिना {skipKey} छोड़े (Penalty -{blankNegLabel}): {filteredBlankPenalty.length}
              </span>
              {filteredBlankPenalty.length > 0 && (
                <button
                  type="button"
                  onClick={() => onTabChange('blank_penalty')}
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
                      onTabChange('blank_penalty');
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
              <div style={{ fontSize: '0.8rem', color: '#9a3412' }}>शाबाश! बिना {skipKey} कोई प्रश्न नहीं छूटा (0 Penalty)।</div>
            )}
          </div>
        )}
        <div style={{ backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '10px', padding: '12px 14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '8px' }}>
            <span style={{ fontSize: '0.86rem', fontWeight: 700, color: '#991b1b', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <XCircle size={16} /> कुल गलत प्रश्न (Wrong): {filteredIncorrect.length}
            </span>
            {filteredIncorrect.length > 0 && (
              <button
                type="button"
                onClick={() => onTabChange('incorrect')}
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
                    if (effectiveTab !== 'attempted' && effectiveTab !== 'incorrect' && effectiveTab !== 'all') {
                      onTabChange('attempted');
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

        <div style={{ backgroundColor: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '10px', padding: '12px 14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '8px' }}>
            <span style={{ fontSize: '0.86rem', fontWeight: 700, color: '#166534', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <CheckCircle2 size={16} /> कुल सही प्रश्न (Correct): {filteredCorrect.length}
            </span>
            {filteredCorrect.length > 0 && (
              <button
                type="button"
                onClick={() => onTabChange('correct')}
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
                    if (effectiveTab !== 'attempted' && effectiveTab !== 'correct' && effectiveTab !== 'all') {
                      onTabChange('attempted');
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
          const isSelected = effectiveTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={el => {
                tabRefs.current[tab.id] = el;
              }}
              id={`quiz-result-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              onClick={e => {
                onTabChange(tab.id);
                if (tab.id === 'attempted') {
                  setWrongGroupOpen(true);
                  setCorrectGroupOpen(true);
                }
                e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
              }}
              onKeyDown={e => handleTabKeyDown(e, tIdx)}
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

      {uniqueTopics.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px', marginBottom: '18px' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>विषय फ़िल्टर (Subject):</span>
          {uniqueTopics.map(topic => {
            const active = subjectFilter === topic;
            return (
              <button
                key={`quiz-res-topic-${topic}`}
                type="button"
                onClick={() => onSubjectFilterChange(topic)}
                aria-pressed={active}
                style={{
                  padding: '4px 11px',
                  borderRadius: '999px',
                  border: active ? `1.5px solid ${accentColor}` : '1px solid #cbd5e1',
                  backgroundColor: active ? '#eff6ff' : '#ffffff',
                  color: active ? accentColor : '#475569',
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

      <div
        role="tabpanel"
        aria-labelledby={`quiz-result-tab-${effectiveTab}`}
        style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}
      >
        {effectiveTab === 'attempted' && (
          filteredAttemptedCount === 0 ? (
            <div style={{ textAlign: 'center', padding: '28px 16px', backgroundColor: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
              <p style={{ margin: '0 0 12px', fontSize: '0.94rem', color: '#475569', fontWeight: 600 }}>
                {subjectFilter === 'All'
                  ? 'इस टेस्ट में कोई प्रश्न हल (Attempt) नहीं किया गया है।'
                  : `${subjectFilter} विषय में कोई प्रश्न हल नहीं किया गया है।`}
              </p>
              <button
                type="button"
                onClick={() => onTabChange('all')}
                style={{
                  padding: '8px 18px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: accentColor,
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
                      filteredIncorrect.map(renderQuestionCard)
                    ) : (
                      <div style={{ padding: '12px', borderRadius: '8px', backgroundColor: '#f0fdf4', color: '#166534', fontWeight: 600, fontSize: '0.88rem' }}>
                        🎉 बढ़िया! कोई भी प्रश्न गलत नहीं हुआ (0 Wrong)।
                      </div>
                    )}
                  </div>
                )}
              </div>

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
                      filteredCorrect.map(renderQuestionCard)
                    ) : (
                      <div style={{ padding: '12px', borderRadius: '8px', backgroundColor: '#fef2f2', color: '#991b1b', fontWeight: 600, fontSize: '0.88rem' }}>
                        अभी कोई सही उत्तर नहीं है।
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )
        )}

        {effectiveTab === 'incorrect' && (
          filteredIncorrect.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {filteredIncorrect.map(renderQuestionCard)}
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '24px', borderRadius: '10px', backgroundColor: '#f0fdf4', color: '#166534', fontWeight: 700 }}>
              🎉 बधाई हो! कोई भी प्रश्न गलत नहीं हुआ (0 Incorrect)।
            </div>
          )
        )}

        {effectiveTab === 'correct' && (
          filteredCorrect.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {filteredCorrect.map(renderQuestionCard)}
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '24px', borderRadius: '10px', backgroundColor: '#f8fafc', color: '#475569', fontWeight: 600 }}>
              इस फ़िल्टर में कोई सही प्रश्न नहीं मिला।
            </div>
          )
        )}

        {effectiveTab === 'blank_penalty' && (
          filteredBlankPenalty.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {filteredBlankPenalty.map(renderQuestionCard)}
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '24px', borderRadius: '10px', backgroundColor: '#f0fdf4', color: '#166534', fontWeight: 700 }}>
              👏 बढ़िया! बिना विकल्प {skipKey} के कोई भी प्रश्न नहीं छोड़ा गया (0 Blank Penalty)।
            </div>
          )
        )}

        {effectiveTab === 'skipped' && (
          filteredSkipped.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {filteredSkipped.map(renderQuestionCard)}
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '24px', borderRadius: '10px', backgroundColor: '#f0fdf4', color: '#166534', fontWeight: 700 }}>
              {pattern.requireFifthOptionForSkip
                ? `विकल्प ${skipKey} (अनुत्तरित) वाला कोई प्रश्न नहीं है।`
                : '👏 आपने सभी प्रश्न हल किए हैं (0 Skipped)!'}
            </div>
          )
        )}

        {effectiveTab === 'all' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {filteredAll.map(renderQuestionCard)}
          </div>
        )}
      </div>
    </section>
  );
}
