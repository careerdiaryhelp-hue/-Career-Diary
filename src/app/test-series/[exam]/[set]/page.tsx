import { cache } from 'react';
import StudyQuizPage from '../../../../views/StudyQuizPage';
import { getQuizSetByExamAndSet, getAllQuizSets, getQuizSetBySlug } from '../../../../data/quizRegistry';
import { fetchTestSeriesBySlug, fetchTestSeriesOnce } from '../../../../firebase';
import { extractQuestionsFromContent } from '../../../../data/questionExtractor';
import { notFound } from 'next/navigation';
import { Metadata } from 'next';

export const dynamic = 'force-static';
export const dynamicParams = false;

const SAFE_SEGMENT_RE = /^[a-zA-Z0-9_-]+$/;

export async function generateStaticParams() {
  const sets = getAllQuizSets();
  const seen = new Set<string>();
  const params: { exam: string; set: string }[] = [];

  const pushParam = (rawExam: string, rawSet: string) => {
    const e = String(rawExam || '').trim();
    const s = String(rawSet || '').trim();
    if (!e || !s || !SAFE_SEGMENT_RE.test(e) || !SAFE_SEGMENT_RE.test(s)) return;
    const key = `${e.toLowerCase()}/${s.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    params.push({ exam: e, set: s });
  };

  for (const s of sets) {
    pushParam(s.examSlug, s.setSlug);
    const hyphenated = s.setSlug.replace(/^set(\d+)$/, 'set-$1');
    if (hyphenated !== s.setSlug) {
      pushParam(s.examSlug, hyphenated);
    }
    const numOnly = s.setSlug.replace(/^set(\d+)$/, '$1');
    if (numOnly !== s.setSlug && numOnly) {
      pushParam(s.examSlug, numOnly);
    }
  }

  // Ensure high-priority BSSC routes are statically generated
  pushParam('bssc-cgl-4-bso-aso-293', 'set12');
  pushParam('bssc-cgl-4-bso-aso-293', 'set-12');
  pushParam('bssc-cgl-4-bso-aso-293', '12');

  // Include all precomputed dynamic Test Series sets from Firestore (skip sets without questions)
  try {
    const allDynamic = await fetchTestSeriesOnce();
    for (const s of Array.isArray(allDynamic) ? allDynamic : []) {
      if (!s || s.status === 'Draft' || s.status === 'draft') continue;
      if (typeof s.totalQuestions === 'number' && s.totalQuestions <= 0) continue;
      const examSlug = String(s.examSlug || s.exam || '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      const setSlug = String(s.setSlug || s.set || s.slug || s.id || '')
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '');
      if (examSlug && setSlug) {
        pushParam(examSlug, setSlug);
        const compactSet = setSlug.replace(/-/g, '');
        if (compactSet && compactSet !== setSlug) {
          pushParam(examSlug, compactSet);
        }
      }
      // Honor explicit urlPath like /test-series/<exam>/<set>
      if (typeof s.urlPath === 'string' && s.urlPath.startsWith('/test-series/')) {
        const parts = s.urlPath.split('/').filter(Boolean);
        if (parts.length === 3) {
          pushParam(parts[1], parts[2]);
        }
      }
    }
  } catch (_) {}

  return params;
}

// Request-scoped memoized fetch to prevent duplicate Firestore requests and Worker CPU/Memory spikes
const getTestSeriesForRoute = cache(async (exam: string, setParam: string) => {
  const cleanExam = String(exam || '').toLowerCase().trim().replace(/_/g, '-');
  const cleanSet = String(setParam || '').toLowerCase().trim().replace(/[-_]/g, '');

  const allDynamic = await fetchTestSeriesOnce();
  let set: any = (allDynamic || []).find((s: any) => {
    const sExam = String(s.examSlug || s.exam || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');
    const sSet = String(s.setSlug || s.set || '').toLowerCase().trim().replace(/[^a-z0-9]/g, '');
    const sSlug = String(s.slug || s.id || '').toLowerCase().trim();
    return (
      (sExam === cleanExam && sSet === cleanSet) ||
      (sExam === cleanExam && (cleanSet.endsWith(sSet) || sSet.endsWith(cleanSet))) ||
      ((sExam.includes(cleanExam) || cleanExam.includes(sExam)) && (sSet === cleanSet || cleanSet.includes(sSet))) ||
      sSlug === cleanSet ||
      sSlug === cleanExam ||
      sSlug === `${cleanExam}-${cleanSet}` ||
      sSlug === String(setParam || '').toLowerCase().trim()
    );
  });

  if (!set) {
    set = (await fetchTestSeriesBySlug(setParam)) ||
          (await fetchTestSeriesBySlug(`${cleanExam}-${cleanSet}`)) ||
          (await fetchTestSeriesBySlug(exam));
  }

  if (set && (!set.questions || set.questions.length <= 3 || set.isChunked)) {
    const fullSet = (await fetchTestSeriesBySlug(set.slug || set.id)) ||
                    (await fetchTestSeriesBySlug(setParam)) ||
                    (await fetchTestSeriesBySlug(`${cleanExam}-${cleanSet}`));
    if (fullSet && Array.isArray(fullSet.questions) && fullSet.questions.length > 0) {
      set = { ...set, ...fullSet };
    }
  }

  // Pre-extract questions if set has 0 questions but has content
  if (set && (!set.questions || set.questions.length === 0) && set.content) {
    try {
      const extracted = extractQuestionsFromContent(set.content);
      if (extracted && extracted.length > 0) {
        set = {
          ...set,
          questions: extracted,
          total_questions: extracted.length
        };
      }
    } catch (_) {}
  }

  if (!set || !set.questions || set.questions.length === 0) {
    const fallbackStatic = getQuizSetByExamAndSet(exam, setParam) ||
                           getQuizSetBySlug(`${cleanExam}-${cleanSet}`) ||
                           getQuizSetBySlug(setParam);
    if (fallbackStatic && fallbackStatic.questions && fallbackStatic.questions.length > 0) {
      set = set ? { ...set, questions: fallbackStatic.questions, total_questions: fallbackStatic.questions.length } : fallbackStatic;
    }
  }

  // Optimize payload: If questions are already loaded, strip huge raw HTML content string to save Worker RAM and avoid Error 1102
  if (set && Array.isArray(set.questions) && set.questions.length > 0 && set.content && set.content.length > 5000) {
    set = { ...set, content: '' };
  }

  return set;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ exam: string; set: string }>;
}): Promise<Metadata> {
  const { exam, set: setParam } = await params;
  const set = await getTestSeriesForRoute(exam, setParam);

  if (!set) {
    return {
      title: 'Mock Test Not Found | Career Diary',
    };
  }

  const qCount = Array.isArray(set.questions) && set.questions.length > 0
    ? set.questions.length
    : (set.totalQuestions || set.total_questions || 150);

  const title = `${set.title} ${new Intl.DateTimeFormat('en-IN', { year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date())} – Free Online Test Series & Practice Set | Career Diary`;
  const description = `${set.subtitle || set.description || `${qCount} Questions CBT Mock Test`}. Practice ${qCount} questions for ${set.exam || 'Govt Exam'} with real-time CBT timer, negative marking (+4 / -1), and bilingual step-by-step solutions on Career Diary.`;
  const url = `https://careerdiary.in${set.urlPath || `/test-series/${exam}/${setParam}`}`;

  return {
    title,
    description,
    alternates: {
      canonical: url,
    },
    openGraph: {
      title,
      description,
      url,
      siteName: 'Career Diary',
      type: 'website',
    },
  };
}

export default async function TestSeriesSetRoute({
  params,
}: {
  params: Promise<{ exam: string; set: string }>;
}) {
  const { exam, set: setParam } = await params;

  const set = await getTestSeriesForRoute(exam, setParam);

  if (!set || !Array.isArray(set.questions) || set.questions.length === 0) {
    notFound();
  }

  // ?mode=test / ?mode=study is read client-side in StudyQuizPage so this route stays 100% static (0ms CDN).
  return <StudyQuizPage initialSlug={set.slug || set.id} initialSet={set} initialMode="study" />;
}
