import { getAllJobsServer } from '../utils/jobsService';
import { fetchBreakingNewsServer, fetchFeaturedCardsServer } from '../firebase';
import HomeClient from '../components/HomeClient';

export const dynamic = 'force-static';

export const metadata = {
  title: 'CAREER DIARY • GOVT JOB PORTAL | CareerDiary.in',
  description: 'Career Diary (careerdiary.in) - India\'s most trusted portal for Latest Govt Jobs, Admit Cards, Answer Keys, Results, Syllabus & Admission Notifications 2026.',
  alternates: {
    canonical: 'https://careerdiary.in/',
  },
};

export default async function HomePage() {
  const [initialJobs, initialNews, initialFeaturedCards] = await Promise.all([
    getAllJobsServer(),
    fetchBreakingNewsServer(),
    fetchFeaturedCardsServer(),
  ]);

  return (
    <HomeClient
      initialJobs={initialJobs}
      initialNews={initialNews}
      initialFeaturedCards={initialFeaturedCards}
    />
  );
}
