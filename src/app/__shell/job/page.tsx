import LivePostFallback from '../../../components/LivePostFallback';

export const dynamic = 'force-static';

export const metadata = {
  title: 'Career Diary Notification | CareerDiary.in',
  description: 'Latest Indian Govt Jobs, Admit Cards, Answer Keys, Results, Syllabus & Admission Notifications on Career Diary.',
  alternates: { canonical: 'https://careerdiary.in/' },
  openGraph: {
    title: 'Career Diary Notification',
    description: 'Latest Indian Govt Jobs, Admit Cards, Answer Keys, Results & Admissions on Career Diary.',
    url: 'https://careerdiary.in/',
    siteName: 'Career Diary',
    type: 'article',
    images: [{ url: 'https://careerdiary.in/image.png' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Career Diary Notification',
    description: 'Latest Indian Govt Jobs, Admit Cards, Answer Keys, Results & Admissions on Career Diary.',
    images: ['https://careerdiary.in/image.png'],
  },
};

export default function JobShellPage() {
  return <LivePostFallback kind="job" />;
}
