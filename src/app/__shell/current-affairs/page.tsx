import LivePostFallback from '../../../components/LivePostFallback';

export const dynamic = 'force-static';

export const metadata = {
  title: 'Current Affairs & Daily GK Quiz | Career Diary',
  description: 'Attempt daily current affairs MCQs and GK practice tests with explanations on Career Diary.',
  alternates: { canonical: 'https://careerdiary.in/current-affairs' },
  openGraph: {
    title: 'Current Affairs & Daily GK Quiz | Career Diary',
    description: 'Attempt daily current affairs MCQs and GK practice tests with explanations on Career Diary.',
    url: 'https://careerdiary.in/current-affairs',
    siteName: 'Career Diary',
    type: 'article',
    images: [{ url: 'https://careerdiary.in/image.png' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Current Affairs & Daily GK Quiz | Career Diary',
    description: 'Attempt daily current affairs MCQs and GK practice tests with explanations on Career Diary.',
    images: ['https://careerdiary.in/image.png'],
  },
};

export default function CurrentAffairsShellPage() {
  return <LivePostFallback kind="current-affairs" />;
}
