export const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E'] as const;
export const DEFAULT_FIFTH_OPTION_KEY = 'E';
export const DEFAULT_FIFTH_OPTION_LABEL = 'अनुत्तरित प्रश्न (Question not attempted)';
export const DEFAULT_FIFTH_OPTION_HI = 'अनुत्तरित प्रश्न';
export const DEFAULT_FIFTH_OPTION_EN = 'Question not attempted';

export interface QuizPatternInput {
  optionCount?: number | string | null;
  requireFifthOptionForSkip?: boolean | null;
  require_fifth_option?: boolean | null;
  fifthOptionMandatory?: boolean | null;
  mandatoryFifthOption?: boolean | null;
  unattemptedOption?: string | null;
  unattempted_option?: string | null;
  unattemptedOptionLabel?: string | null;
  unattempted_option_label?: string | null;
  fifthOptionLabel?: string | null;
  unattemptedNegativeMarks?: number | string | null;
  unattempted_negative_marks?: number | string | null;
  blankPenalty?: number | string | null;
  negativeMarks?: number | string | null;
}

export interface ResolvedQuizPattern {
  optionCount: 4 | 5;
  hasFifthOption: boolean;
  requireFifthOptionForSkip: boolean;
  unattemptedOption: string;
  unattemptedOptionLabel: string;
  unattemptedNegativeMarks: number;
}

export type AttemptStatus = 'correct' | 'incorrect' | 'skipped' | 'blank_penalty';

export interface AttemptEvaluation {
  status: AttemptStatus;
  delta: number;
  isSafeSkipOption: boolean;
}

export function formatQuizMark(n: number): string {
  const num = Number(n);
  if (!Number.isFinite(num)) return '0';
  return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(2)));
}

export function formatQuizMarkFixed(n: number): string {
  const num = Number(n);
  if (!Number.isFinite(num)) return '0.00';
  return Number.isInteger(num) ? `${num}.00` : String(Number(num.toFixed(2)));
}

export function normalizeOptionKey(raw: unknown, fallback: string = 'A'): string {
  const s = String(raw ?? '').trim().toUpperCase();
  if (!s) return fallback;
  const m = s.match(/^(?:OPTION|OPT)?\s*\(?([A-E])\)?\.?$/i);
  return m ? m[1].toUpperCase() : s;
}

export function normalizeOptionsMapWithFifth(rawOpts: any): {
  A: string;
  B: string;
  C: string;
  D: string;
  [key: string]: string;
} {
  const opts: { A: string; B: string; C: string; D: string; [key: string]: string } = {
    A: '',
    B: '',
    C: '',
    D: ''
  };
  if (Array.isArray(rawOpts)) {
    rawOpts.forEach((item: any, oIdx: number) => {
      if (typeof item === 'string') {
        const l = OPTION_LETTERS[oIdx] || String(oIdx + 1);
        const val = item.trim();
        if (oIdx < 4 || val) opts[l] = val;
      } else if (item && typeof item === 'object') {
        const rawLabel = String(item.label || item.key || item.opt || OPTION_LETTERS[oIdx] || 'A').trim().toUpperCase();
        const l = normalizeOptionKey(rawLabel, OPTION_LETTERS[oIdx] || 'A');
        const val = String(item.text ?? item.value ?? item.option ?? '').trim();
        if (['A', 'B', 'C', 'D'].includes(l) || val) {
          opts[l] = val;
        }
      }
    });
  } else if (rawOpts && typeof rawOpts === 'object') {
    const hasZeroKey = '0' in rawOpts;
    opts.A = String(rawOpts.A ?? rawOpts.a ?? rawOpts[0] ?? (!hasZeroKey ? rawOpts['1'] : '') ?? '').trim();
    opts.B = String(rawOpts.B ?? rawOpts.b ?? rawOpts[1] ?? (!hasZeroKey ? rawOpts['2'] : '') ?? '').trim();
    opts.C = String(rawOpts.C ?? rawOpts.c ?? rawOpts[2] ?? (!hasZeroKey ? rawOpts['3'] : '') ?? '').trim();
    opts.D = String(rawOpts.D ?? rawOpts.d ?? rawOpts[3] ?? (!hasZeroKey ? rawOpts['4'] : '') ?? '').trim();
    const optE = String(rawOpts.E ?? rawOpts.e ?? rawOpts[4] ?? (!hasZeroKey ? rawOpts['5'] : '') ?? '').trim();
    if (optE) {
      opts.E = optE;
    }
    // Preserve any other custom uppercase option keys if non-empty
    Object.keys(rawOpts).forEach((k) => {
      const upper = k.trim().toUpperCase();
      if (['A', 'B', 'C', 'D', 'E'].includes(upper) || /^[0-5]$/.test(k)) return;
      const val = String(rawOpts[k] ?? '').trim();
      if (val && !(upper in opts)) {
        opts[upper] = val;
      }
    });
  }
  return opts;
}

export function questionsHaveFifthOption(questions: any[] | null | undefined, optionKey: string = DEFAULT_FIFTH_OPTION_KEY): boolean {
  if (!Array.isArray(questions) || questions.length === 0) return false;
  const key = normalizeOptionKey(optionKey, DEFAULT_FIFTH_OPTION_KEY);
  const lowerKey = key.toLowerCase();
  return questions.some((q) => {
    if (!q || typeof q !== 'object') return false;
    const rawAns = q.correct_answer ?? q.correct_option ?? q.correctOption ?? q.correct ?? q.answer ?? q.ans;
    if (normalizeOptionKey(rawAns, '') === key || rawAns === 4) return true;
    const rawOpts = q.options || q.opts || q.choices || q.answers;
    if (Array.isArray(rawOpts)) {
      if (rawOpts.length >= 5) {
        const fifth = rawOpts[4];
        const text = typeof fifth === 'string' ? fifth : String(fifth?.text ?? fifth?.value ?? fifth?.option ?? '');
        if (text.trim()) return true;
      }
      return rawOpts.some((item: any) => {
        if (item && typeof item === 'object') {
          const l = normalizeOptionKey(item.label || item.key || item.opt, '');
          const text = String(item.text ?? item.value ?? item.option ?? '').trim();
          return l === key && Boolean(text);
        }
        return false;
      });
    }
    if (rawOpts && typeof rawOpts === 'object') {
      const hasZeroKey = '0' in rawOpts;
      const val = rawOpts[key] ?? rawOpts[lowerKey] ?? rawOpts[4] ?? (!hasZeroKey ? rawOpts['5'] : '');
      if (val !== undefined && val !== null && String(val).trim()) return true;
    }
    return false;
  });
}

export function countQuestionsWithCorrectOption(questions: any[] | null | undefined, optionKey: string = DEFAULT_FIFTH_OPTION_KEY): number {
  if (!Array.isArray(questions) || questions.length === 0) return 0;
  const key = normalizeOptionKey(optionKey, DEFAULT_FIFTH_OPTION_KEY);
  let count = 0;
  for (const q of questions) {
    if (!q || typeof q !== 'object') continue;
    const rawAns = q.correct_answer ?? q.correct_option ?? q.correctOption ?? q.correct ?? q.answer ?? q.ans;
    if (rawAns === 4 || normalizeOptionKey(rawAns, '') === key) {
      count++;
    }
  }
  return count;
}

export function resolveQuizPattern(
  source: QuizPatternInput | null | undefined,
  questions?: any[] | null
): ResolvedQuizPattern {
  const s = source || {};
  const requireRule = Boolean(
    s.requireFifthOptionForSkip ??
    s.require_fifth_option ??
    s.fifthOptionMandatory ??
    s.mandatoryFifthOption ??
    false
  );

  const rawOptKey = s.unattemptedOption ?? s.unattempted_option ?? DEFAULT_FIFTH_OPTION_KEY;
  const unattemptedOption = normalizeOptionKey(rawOptKey, DEFAULT_FIFTH_OPTION_KEY) || DEFAULT_FIFTH_OPTION_KEY;

  const rawLabel = String(
    s.unattemptedOptionLabel ??
    s.unattempted_option_label ??
    s.fifthOptionLabel ??
    ''
  ).trim();
  const unattemptedOptionLabel = rawLabel || DEFAULT_FIFTH_OPTION_LABEL;

  const detectedFifth = questionsHaveFifthOption(questions, unattemptedOption);
  const rawCount = Number(s.optionCount);
  const hasFifthOption = requireRule || rawCount === 5 || detectedFifth;
  const optionCount: 4 | 5 = hasFifthOption ? 5 : 4;

  const fallbackNeg =
    s.negativeMarks !== undefined && s.negativeMarks !== null && s.negativeMarks !== '' && !Number.isNaN(Number(s.negativeMarks))
      ? Math.abs(Number(s.negativeMarks))
      : 0.25;

  const rawUnattemptedNeg =
    s.unattemptedNegativeMarks ??
    s.unattempted_negative_marks ??
    s.blankPenalty;

  const unattemptedNegativeMarks = requireRule
    ? (rawUnattemptedNeg !== undefined && rawUnattemptedNeg !== null && rawUnattemptedNeg !== '' && !Number.isNaN(Number(rawUnattemptedNeg))
        ? Math.abs(Number(rawUnattemptedNeg))
        : fallbackNeg)
    : 0;

  return {
    optionCount,
    hasFifthOption,
    requireFifthOptionForSkip: requireRule,
    unattemptedOption,
    unattemptedOptionLabel,
    unattemptedNegativeMarks
  };
}

export function ensureFifthOptionOnQuestion<
  T extends {
    options: { [key: string]: string };
    options_hi?: { [key: string]: string };
    options_en?: { [key: string]: string };
  }
>(q: T, pattern: ResolvedQuizPattern): T {
  if (!pattern.requireFifthOptionForSkip) return q;
  const skipKey = pattern.unattemptedOption || DEFAULT_FIFTH_OPTION_KEY;
  const existing = String(q.options?.[skipKey] ?? '').trim();
  if (existing) return q;

  const label = pattern.unattemptedOptionLabel || DEFAULT_FIFTH_OPTION_LABEL;
  const isDefaultLabel = label === DEFAULT_FIFTH_OPTION_LABEL;

  const next: T = {
    ...q,
    options: {
      ...q.options,
      [skipKey]: label
    }
  };

  if (isDefaultLabel) {
    next.options_hi = {
      ...(q.options_hi || {}),
      [skipKey]: q.options_hi?.[skipKey] || DEFAULT_FIFTH_OPTION_HI
    };
    next.options_en = {
      ...(q.options_en || {}),
      [skipKey]: q.options_en?.[skipKey] || DEFAULT_FIFTH_OPTION_EN
    };
  }

  return next;
}

export function evaluateQuestionAttempt(
  userAnsRaw: unknown,
  correctAnsRaw: unknown,
  marksPerQuestion: number,
  negativeMarks: number,
  pattern: ResolvedQuizPattern
): AttemptEvaluation {
  const userAns = String(userAnsRaw ?? '').trim().toUpperCase();
  const correctAns = String(correctAnsRaw ?? '').trim().toUpperCase();
  const skipKey = (pattern.unattemptedOption || DEFAULT_FIFTH_OPTION_KEY).trim().toUpperCase();

  if (!userAns) {
    if (pattern.requireFifthOptionForSkip && pattern.unattemptedNegativeMarks > 0) {
      return {
        status: 'blank_penalty',
        delta: -pattern.unattemptedNegativeMarks,
        isSafeSkipOption: false
      };
    }
    return { status: 'skipped', delta: 0, isSafeSkipOption: false };
  }

  if (pattern.requireFifthOptionForSkip && userAns === skipKey && correctAns !== skipKey) {
    return { status: 'skipped', delta: 0, isSafeSkipOption: true };
  }

  if (userAns === correctAns) {
    return { status: 'correct', delta: marksPerQuestion, isSafeSkipOption: false };
  }

  return { status: 'incorrect', delta: -negativeMarks, isSafeSkipOption: false };
}

export function isOptionSafeSkip(optKey: string, pattern: ResolvedQuizPattern): boolean {
  if (!pattern.requireFifthOptionForSkip) return false;
  return String(optKey || '').trim().toUpperCase() === (pattern.unattemptedOption || DEFAULT_FIFTH_OPTION_KEY).trim().toUpperCase();
}
