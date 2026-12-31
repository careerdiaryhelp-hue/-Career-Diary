export const DEFAULT_EXAM_FILTERS: string[] = [
  'BSSC CGL',
  'BPSC',
  'SSC CGL',
  'Railway RRB NTPC',
  'Bihar Police',
  'SSC GD',
  'Banking',
  'State PSC'
];

export const EXAM_FILTERS_STORAGE_KEY = 'careerdiary_exam_filters';
export const EXAM_FILTERS_TS_KEY = 'careerdiary_exam_filters_ts';

export function normalizeExamName(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

export function parseExamFilterList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    const label = normalizeExamName(typeof entry === 'string' ? entry : (entry as any)?.name ?? (entry as any)?.label);
    if (!label) continue;
    const key = label.toLowerCase();
    if (key === 'all' || seen.has(key)) continue;
    seen.add(key);
    out.push(label);
  }
  return out;
}

function isCleanAutoExamName(name: string): boolean {
  if (!name || name.length > 28) return false;
  if (/^(?:general|all|pyq|quiz|mock|test|other)$/i.test(name)) return false;
  if (/सेट|\bset\s*\d+/i.test(name)) return false;
  if (/[,()]/.test(name) && name.length > 20) return false;
  return true;
}

export function buildExamFilterOptions(
  baseList: string[] | null | undefined,
  items?: any[] | null,
  options?: { includeItemExams?: boolean }
): string[] {
  const cleanedBase = parseExamFilterList(baseList);
  const start = cleanedBase.length > 0 ? cleanedBase : [...DEFAULT_EXAM_FILTERS];
  const seen = new Set<string>(start.map((s) => s.toLowerCase()));
  const out = [...start];

  if (options?.includeItemExams !== false && Array.isArray(items)) {
    for (const item of items) {
      if (!item || item.status === 'Draft') continue;
      const examName = normalizeExamName(item.exam);
      if (!isCleanAutoExamName(examName)) continue;
      const key = examName.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(examName);
    }
  }

  return ['ALL', ...out];
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesTokenBoundary(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  const escaped = escapeRegExp(needle).replace(/\s+/g, '[\\s\\-_]+');
  const re = new RegExp(`(?:^|[^a-z0-9\\u0900-\\u097F])${escaped}(?:$|[^a-z0-9\\u0900-\\u097F])`, 'i');
  return re.test(haystack);
}

export function matchesExamFilter(item: any, selectedExam: string): boolean {
  const target = normalizeExamName(selectedExam).toLowerCase();
  if (!target || target === 'all') return true;
  if (!item || typeof item !== 'object') return false;

  const examField = normalizeExamName(item.exam).toLowerCase();
  if (examField === target) return true;

  const tagsStr = Array.isArray(item.tags) ? item.tags.join(' ') : '';
  const combined = [
    item.exam,
    item.category,
    item.subject,
    item.title,
    item.description,
    item.subtitle,
    tagsStr
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (!combined) return false;
  if (matchesTokenBoundary(combined, target)) return true;

  // Practical aliases for built-in exam pill names
  if (target === 'railway rrb ntpc') {
    return matchesTokenBoundary(combined, 'rrb ntpc');
  }
  if (target === 'banking') {
    return matchesTokenBoundary(combined, 'bank') || matchesTokenBoundary(combined, 'ibps') || matchesTokenBoundary(combined, 'sbi');
  }
  if (target === 'bssc cgl') {
    return matchesTokenBoundary(combined, 'bssc') && (matchesTokenBoundary(combined, 'cgl') || combined.includes('cgl-4'));
  }

  return false;
}

export function loadCachedExamFilters(): string[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(EXAM_FILTERS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = parseExamFilterList(JSON.parse(raw));
    return parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function saveCachedExamFilters(items: string[]) {
  if (typeof window === 'undefined') return;
  try {
    const cleaned = parseExamFilterList(items);
    localStorage.setItem(EXAM_FILTERS_STORAGE_KEY, JSON.stringify(cleaned));
    localStorage.setItem(EXAM_FILTERS_TS_KEY, String(Date.now()));
  } catch {
    // Ignore storage errors
  }
}
