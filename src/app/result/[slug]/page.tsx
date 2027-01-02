import { isResult, isAdmitCard, isAnswerKey, isAdmission, isSyllabus, isDocument, isImportant, getJobUrl } from '../../../data/categoryHelpers';
import { getJobBySlug, getAllJobsServer, getTopRecentJobsSummary, getSocialImageUrl, toClientJobProp, getStaticJobParamsForPrefix } from '../../../utils/jobsService';
import JobDetailWrapper from '../../../components/JobDetailWrapper';
import { notFound, redirect } from 'next/navigation';
import { resolveDestinationUrl } from '../../../utils/redirectService';
import { getCurrentYearIST } from '../../../utils/year';

export const dynamic = 'force-static';
export const dynamicParams = false;

export async function generateStaticParams() {
  return getStaticJobParamsForPrefix('result', getJobUrl);
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const destination = await resolveDestinationUrl(slug, 'result');
  if (destination && destination !== `/result/${slug}`) {
    return {
      title: 'Redirecting... | Career Diary',
    };
  }

  const job = await getJobBySlug(slug);

  if (!job) {
    return {
      title: 'Result Not Found | Career Diary',
      description: 'The requested result does not exist.',
    };
  }

  const title = `${job.title} – Check Result, Merit List & Cut Off Marks | Career Diary`;
  const description = `${job.title} ${getCurrentYearIST()}. Check scorecard, merit list, cut off marks and direct result links on Career Diary.`;
  const url = `https://careerdiary.in/result/${slug}`;
  const socialImage = getSocialImageUrl(job, slug);

  return {
    title,
    description,
    alternates: {
      canonical: url,
    },
    openGraph: {
      title,
      description,
      url,
      siteName: 'Career Diary',
      type: 'article',
      images: [
        {
          url: socialImage,
          width: 1200,
          height: 630,
          alt: job.title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [socialImage],
    },
  };
}

export default async function ResultPage({ params }) {
  const { slug } = await params;

  const destination = await resolveDestinationUrl(slug, 'result');
  if (destination && destination !== `/result/${slug}`) {
    redirect(destination);
  }

  const [job, allJobs] = await Promise.all([
    getJobBySlug(slug),
    getTopRecentJobsSummary(15),
  ]);

  if (!job) {
    notFound();
  }

  return <JobDetailWrapper job={toClientJobProp(job, slug)} allJobs={allJobs} slug={slug} />;
}
