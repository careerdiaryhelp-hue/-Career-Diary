import { isResult, isAdmitCard, isAnswerKey, isAdmission, isSyllabus, isDocument, isImportant, getJobUrl } from '../../data/categoryHelpers';
import { getJobBySlug, getAllJobsServer, getTopRecentJobsSummary, getSocialImageUrl, toClientJobProp } from '../../utils/jobsService';
import JobDetailWrapper from '../../components/JobDetailWrapper';
import { notFound, redirect } from 'next/navigation';
import { resolveDestinationUrl } from '../../utils/redirectService';
import { getCurrentYearIST } from '../../utils/year';

export const revalidate = 3600; // 1-hour edge cache protects Firestore quota

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const destination = await resolveDestinationUrl(slug, 'root');
  if (destination && destination !== `/${slug}`) {
    return {
      title: 'Redirecting... | Career Diary',
    };
  }

  const job = await getJobBySlug(slug);

  if (!job) {
    return {
      title: 'Post Not Found | Career Diary',
      description: 'The requested job notification or result does not exist.',
    };
  }

  const title = `${job.title} | Career Diary`;
  const description = `${job.title} ${getCurrentYearIST()}. Check details, dates, eligibility, and direct official links on Career Diary.`;
  const url = `https://careerdiary.in/${slug}`;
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

export default async function SlugRoute({ params }) {
  const { slug } = await params;

  const destination = await resolveDestinationUrl(slug, 'root');
  if (destination && destination !== `/${slug}`) {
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
