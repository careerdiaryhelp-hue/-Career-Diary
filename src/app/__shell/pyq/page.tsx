import LivePostFallback from '../../../components/LivePostFallback';

export const dynamic = 'force-static';

export const metadata = {
  title: 'Previous Year Question Paper (PYQ) | Career Diary',
  description: 'Attempt solved Previous Year Question Papers (PYQ) with CBT mock test timer and solutions on Career Diary.',
  alternates: { canonical: 'https://careerdiary.in/pyq' },
  openGraph: {
    title: 'Previous Year Question Paper (PYQ) | Career Diary',
    description: 'Attempt solved Previous Year Question Papers (PYQ) with CBT mock test timer and solutions on Career Diary.',
    url: 'https://careerdiary.in/pyq',
    siteName: 'Career Diary',
    type: 'article',
    images: [{ url: 'https://careerdiary.in/image.png' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Previous Year Question Paper (PYQ) | Career Diary',
    description: 'Attempt solved Previous Year Question Papers (PYQ) with CBT mock test timer and solutions on Career Diary.',
    images: ['https://careerdiary.in/image.png'],
  },
};

export default function PyqShellPage() {
  return <LivePostFallback kind="pyq" />;
}
