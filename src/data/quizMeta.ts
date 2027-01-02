// Lightweight static quiz metadata for URL redirect checks (zero quiz question JSON imports)
export interface QuizMetaEntry {
  id: string;
  slug: string;
  setSlug: string;
  urlPath: string;
}

export const STATIC_QUIZ_META: QuizMetaEntry[] = [
  {
    id: 'bssc-cgl-set-1',
    slug: 'bssc-cgl-set-1',
    setSlug: 'set1',
    urlPath: '/test-series/bssc-cgl/set1',
  },
  {
    id: 'bssc-cgl-set-2',
    slug: 'bssc-cgl-set-2',
    setSlug: 'set2',
    urlPath: '/test-series/bssc-cgl/set2',
  },
  {
    id: 'bssc-cgl-set-3',
    slug: 'bssc-cgl-set-3',
    setSlug: 'set3',
    urlPath: '/test-series/bssc-cgl/set3',
  },
  {
    id: 'bssc-cgl-4-bso-aso-293-set12',
    slug: 'bssc-cgl-4-bso-aso-293-set12',
    setSlug: 'set12',
    urlPath: '/test-series/bssc-cgl-4-bso-aso-293/set12',
  },
];

export function matchStaticQuizRedirect(slug: string, clean: string): string | null {
  const lowerSlug = String(slug || '').toLowerCase().trim();
  const norm = clean.replace(/[-_]/g, '');

  const direct = STATIC_QUIZ_META.find((s) => {
    const sId = s.id.toLowerCase();
    const sSlug = s.slug.toLowerCase();
    const sSet = s.setSlug.toLowerCase().replace(/[-_]/g, '');
    return (
      sId === clean ||
      sSlug === clean ||
      sId === lowerSlug ||
      sSlug === lowerSlug ||
      sId.replace(/[-_]/g, '') === norm ||
      sSet === norm
    );
  });
  if (direct) return direct.urlPath;

  if (
    lowerSlug === 'bssc-cgl-4-bso-aso-293' ||
    lowerSlug === 'bssc-cgl-4-bso-aso-293-set12' ||
    lowerSlug === 'set12' ||
    lowerSlug === 'set293' ||
    norm === 'bssccgl4bsoaso293' ||
    norm === 'bssccgl4bsoaso293set12'
  ) {
    return '/test-series/bssc-cgl-4-bso-aso-293/set12';
  }

  if (norm === 'bssccgl4set1' || norm === 'eduteriaset1' || norm === 'bssccgleduteriaset1') {
    return '/test-series/bssc-cgl/set3';
  }

  return null;
}
