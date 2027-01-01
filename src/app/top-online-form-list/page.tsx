import { getCurrentYearIST } from '../../utils/year';

export { default } from '../top-online-forms/page';

export const dynamic = 'force-static';

const currentYear = getCurrentYearIST();

export const metadata = {
  title: `Top Online Form ${currentYear} – Apply Online for Latest Vacancies | Career Diary`,
  description: 'Check top online application forms, ongoing recruitment processes and direct registration links on Career Diary.',
  alternates: {
    canonical: 'https://careerdiary.in/top-online-form-list',
  },
};
