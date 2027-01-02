import LivePostFallback from '../../../components/LivePostFallback';

export const dynamic = 'force-static';

export const metadata = {
  title: 'Free Online Test Series & Mock Test | Career Diary',
  description: 'Practice full-length online CBT mock tests with timer, negative marking and detailed solutions on Career Diary.',
  alternates: { canonical: 'https://careerdiary.in/test-series' },
  openGraph: {
    title: 'Free Online Test Series & Mock Test | Career Diary',
    description: 'Practice full-length online CBT mock tests with timer, negative marking and detailed solutions on Career Diary.',
    url: 'https://careerdiary.in/test-series',
    siteName: 'Career Diary',
    type: 'website',
    images: [{ url: 'https://careerdiary.in/image.png' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Free Online Test Series & Mock Test | Career Diary',
    description: 'Practice full-length online CBT mock tests with timer, negative marking and detailed solutions on Career Diary.',
    images: ['https://careerdiary.in/image.png'],
  },
};

export default function TestSeriesShellPage() {
  return <LivePostFallback kind="test-series" />;
}
