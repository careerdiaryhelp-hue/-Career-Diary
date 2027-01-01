import { getCurrentYearIST } from '../../utils/year';

export { default } from '../last-date/page';

export const dynamic = 'force-static';

const currentYear = getCurrentYearIST();

export const metadata = {
  title: `Last Date Reminder ${currentYear} – Jobs Closing Today & This Week | Career Diary`,
  description: 'Never miss a deadline! Track upcoming last dates for government job online applications, fee payments, and form corrections on Career Diary.',
  alternates: {
    canonical: 'https://careerdiary.in/last-date-jobs',
  },
};
