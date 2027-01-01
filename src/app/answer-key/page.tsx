import { getAllJobsServer } from '../../utils/jobsService';
import { isAnswerKey } from '../../data/categoryHelpers';
import CategoryPageClient from '../../components/CategoryPageClient';
import { getCurrentYearIST } from '../../utils/year';

export const dynamic = 'force-static';

const currentYear = getCurrentYearIST();

export const metadata = {
  title: `Answer Key ${currentYear} – Download Official Keys & Response Sheets | Career Diary`,
  description: 'Download official exam answer keys, response sheets and challenge links for various recruitment tests on Career Diary.',
  alternates: {
    canonical: 'https://careerdiary.in/answer-key',
  },
};

export default async function AnswerKeyCategoryPage() {
  const allJobs = await getAllJobsServer();
  const jobs = allJobs.filter(isAnswerKey);
  return (
    <CategoryPageClient
      categoryKey="ANSWER KEY"
      title={`Official Answer Keys ${currentYear}`}
      subtitle="Download Question Papers, Model Answer Keys & Raise Objection Online"
      initialJobs={jobs}
    />
  );
}
