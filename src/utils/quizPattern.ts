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

export interface ExactMarkFraction {
  num: number;
  den: number;
  value: number;
  isFraction: boolean;
  label: string;
}

export interface QuizScoreBreakdownInput {
  correctCount: number;
  incorrectCount: number;
  blankPenaltyCount?: number;
  marksPerQuestion: number;
  negativeMarks: number | string;
  unattemptedNegativeMarks?: number | string;
  requireFifthOptionForSkip?: boolean;
}

export interface QuizScoreBreakdown {
  positiveTotal: number;
  incorrectPenaltyExact: number;
  incorrectPenaltyTotal: number;
  blankPenaltyExact: number;
  blankPenaltyTotal: number;
  totalPenaltyExact: number;
  totalPenalty: number;
  rawScoreExact: number;
  rawScore: number;
  score: number;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

function normalizeZero(n: number): number {
  return Object.is(n, -0) || Math.abs(n) < 1e-12 ? 0 : n;
}

export function formatQuizMark(n: number): string {
  const num = normalizeZero(Number(n));
  if (!Number.isFinite(num)) return '0';
  return Number.isInteger(num) ? String(num) : String(normalizeZero(Number(num.toFixed(2))));
}

export function formatQuizMarkFixed(n: number): string {
  const num = normalizeZero(Number(n));
  if (!Number.isFinite(num)) return '0.00';
  return Number.isInteger(num) ? `${num}.00` : normalizeZero(Number(num.toFixed(2))).toFixed(2);
}

/**
 * Resolves a mark value (number or string like "1/3", 0.33, 0.333, 0.3333, 0.66, 0.67, etc.)
 * into its exact rational fraction for repeating exam negative-marking ratios (thirds/sixths),
 * so 3 × (1/3) = 1.00 (not 0.99) and 19 × (1/3) = 6.3333... (not 6.327).
 */
export function resolveExactMarkFraction(raw: unknown, fallback: number = 0): ExactMarkFraction {
  if (typeof raw === 'string') {
    const trimmed = raw.trim().replace(/[−–—]/g, '-');
    const fracMatch = trimmed.match(/^-?\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
    if (fracMatch) {
      const nRaw = Number(fracMatch[1]);
      const dRaw = Number(fracMatch[2]);
      if (Number.isFinite(nRaw) && Number.isFinite(dRaw) && dRaw > 0) {
        if (Number.isInteger(nRaw) && Number.isInteger(dRaw)) {
          const g = gcd(nRaw, dRaw);
          const num = nRaw / g;
          const den = dRaw / g;
          const value = num / den;
          return {
            num,
            den,
            value,
            isFraction: den > 1,
            label: den === 3 || den === 6 ? `${num}/${den}` : formatQuizMark(value)
          };
        }
        const value = nRaw / dRaw;
        return {
          num: nRaw,
          den: dRaw,
          value,
          isFraction: true,
          label: formatQuizMark(value)
        };
      }
    }
  }

  const parsedNum = raw !== undefined && raw !== null && raw !== '' ? Number(raw) : Number.NaN;
  const abs = Number.isFinite(parsedNum) ? Math.abs(parsedNum) : Math.abs(Number(fallback) || 0);
  if (!Number.isFinite(abs) || abs === 0) {
    return { num: 0, den: 1, value: 0, isFraction: false, label: '0' };
  }

  const intPart = Math.floor(abs + 1e-12);
  const frac = Math.max(0, abs - intPart);

  // Snap common rounded/truncated thirds (0.33, 0.333, 0.3333 -> 1/3; 0.66, 0.666, 0.667, 0.67 -> 2/3)
  if (Math.abs(frac - 1 / 3) <= 0.004) {
    const num = intPart * 3 + 1;
    return { num, den: 3, value: num / 3, isFraction: true, label: `${num}/3` };
  }
  if (Math.abs(frac - 2 / 3) <= 0.007) {
    const num = intPart * 3 + 2;
    return { num, den: 3, value: num / 3, isFraction: true, label: `${num}/3` };
  }

  // Snap common rounded/truncated sixths (0.166, 0.1667, 0.167, 0.17 -> 1/6; 0.83, 0.833, 0.8333 -> 5/6)
  if (Math.abs(frac - 1 / 6) <= 0.004) {
    const num = intPart * 6 + 1;
    return { num, den: 6, value: num / 6, isFraction: true, label: `${num}/6` };
  }
  if (Math.abs(frac - 5 / 6) <= 0.004) {
    const num = intPart * 6 + 5;
    return { num, den: 6, value: num / 6, isFraction: true, label: `${num}/6` };
  }

  // Exact terminating decimal representation (e.g. 0.25 -> 1/4, 0.5 -> 1/2, 0.2 -> 1/5)
  const scaled = Math.round(abs * 10000);
  if (Math.abs(scaled / 10000 - abs) < 1e-9) {
    const g = gcd(scaled, 10000);
    const num = scaled / g;
    const den = 10000 / g;
    return {
      num,
      den,
      value: num / den,
      isFraction: den > 1,
      label: formatQuizMark(num / den)
    };
  }

  return {
    num: abs,
    den: 1,
    value: abs,
    isFraction: false,
    label: formatQuizMark(abs)
  };
}

export function parseQuizMarkValue(raw: unknown, fallback: number = 0): number {
  if (raw === undefined || raw === null || raw === '') return fallback;
  if (typeof raw === 'string') {
    const trimmed = raw.trim().replace(/[−–—]/g, '-');
    if (!trimmed) return fallback;
    if (/^-?\s*\d+(?:\.\d+)?\s*\/\s*\d+(?:\.\d+)?$/.test(trimmed)) {
      return resolveExactMarkFraction(trimmed, fallback).value;
    }
  }
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.abs(n);
}

export function formatQuizMarkRule(raw: unknown): string {
  const frac = resolveExactMarkFraction(raw, 0);
  if (frac.den === 3 || frac.den === 6) {
    return `${frac.num}/${frac.den}`;
  }
  return formatQuizMark(frac.value);
}

export function areQuizMarksEqual(a: unknown, b: unknown): boolean {
  if (a === '' || a === null || a === undefined || b === '' || b === null || b === undefined) {
    return false;
  }
  const fa = resolveExactMarkFraction(a, Number.NaN);
  const fb = resolveExactMarkFraction(b, Number.NaN);
  if (!Number.isFinite(fa.value) || !Number.isFinite(fb.value)) return false;
  return Math.abs(fa.value - fb.value) < 1e-4;
}

export function calculatePenaltyExact(count: number, rawPerQuestion: unknown): number {
  const c = Number(count);
  if (!Number.isFinite(c) || c <= 0) return 0;
  const frac = resolveExactMarkFraction(rawPerQuestion, 0);
  if (frac.value <= 0) return 0;
  return normalizeZero((c * frac.num) / frac.den);
}

export function calculateQuizScoreBreakdown(input: QuizScoreBreakdownInput): QuizScoreBreakdown {
  const marks = Number.isFinite(Number(input.marksPerQuestion)) ? Number(input.marksPerQuestion) : 0;
  const correct = Math.max(0, Number(input.correctCount) || 0);
  const incorrect = Math.max(0, Number(input.incorrectCount) || 0);
  const blank = input.requireFifthOptionForSkip ? Math.max(0, Number(input.blankPenaltyCount) || 0) : 0;

  const positiveTotal = normalizeZero(correct * marks);
  const incorrectPenaltyExact = calculatePenaltyExact(incorrect, input.negativeMarks);
  const blankPenaltyExact = input.requireFifthOptionForSkip
    ? calculatePenaltyExact(blank, input.unattemptedNegativeMarks ?? input.negativeMarks)
    : 0;
  const totalPenaltyExact = normalizeZero(incorrectPenaltyExact + blankPenaltyExact);
  const rawScoreExact = normalizeZero(positiveTotal - totalPenaltyExact);

  const incorrectPenaltyTotal = normalizeZero(Number(incorrectPenaltyExact.toFixed(2)));
  const blankPenaltyTotal = normalizeZero(Number(blankPenaltyExact.toFixed(2)));
  const totalPenalty = normalizeZero(Number(totalPenaltyExact.toFixed(2)));
  const rawScore = normalizeZero(Number(rawScoreExact.toFixed(2)));
  const score = Math.max(0, rawScore);

  return {
    positiveTotal,
    incorrectPenaltyExact,
    incorrectPenaltyTotal,
    blankPenaltyExact,
    blankPenaltyTotal,
    totalPenaltyExact,
    totalPenalty,
    rawScoreExact,
    rawScore,
    score
  };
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
    s.negativeMarks !== undefined && s.negativeMarks !== null && s.negativeMarks !== ''
      ? parseQuizMarkValue(s.negativeMarks, 0.25)
      : 0.25;

  const rawUnattemptedNeg =
    s.unattemptedNegativeMarks ??
    s.unattempted_negative_marks ??
    s.blankPenalty;

  const unattemptedNegativeMarks = requireRule
    ? (rawUnattemptedNeg !== undefined && rawUnattemptedNeg !== null && rawUnattemptedNeg !== ''
        ? parseQuizMarkValue(rawUnattemptedNeg, fallbackNeg)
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
        delta: -resolveExactMarkFraction(pattern.unattemptedNegativeMarks, 0).value,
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

  return { status: 'incorrect', delta: -resolveExactMarkFraction(negativeMarks, 0).value, isSafeSkipOption: false };
}

export function isOptionSafeSkip(optKey: string, pattern: ResolvedQuizPattern): boolean {
  if (!pattern.requireFifthOptionForSkip) return false;
  return String(optKey || '').trim().toUpperCase() === (pattern.unattemptedOption || DEFAULT_FIFTH_OPTION_KEY).trim().toUpperCase();
}
