import { getAllJobsServer } from '../../utils/jobsService';
import { isResult } from '../../data/categoryHelpers';
import CategoryPageClient from '../../components/CategoryPageClient';
import { getCurrentYearIST } from '../../utils/year';

export const dynamic = 'force-static';

const currentYear = getCurrentYearIST();

export const metadata = {
  title: `Results ${currentYear} – Check Exam Results, Scorecards & Merit Lists | Career Diary`,
  description: 'Check latest exam results, merit lists, scorecard download links and category-wise cut off marks on Career Diary.',
  alternates: {
    canonical: 'https://careerdiary.in/results',
  },
};

export default async function ResultsCategoryPage() {
  const allJobs = await getAllJobsServer();
  const jobs = allJobs.filter(isResult);
  return (
    <CategoryPageClient
      categoryKey="RESULT"
      title={`Latest Exam Results ${currentYear}`}
      subtitle="Check Scorecards, Merit Lists, Qualified Candidates PDF & Official Cut-Off Marks"
      initialJobs={jobs}
    />
  );
}
