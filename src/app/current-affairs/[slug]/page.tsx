import { notFound } from 'next/navigation';
import { fetchCurrentAffairsBySlug, fetchCurrentAffairsOnce, isFirestoreQuotaExceeded } from '../../../firebase';
import CurrentAffairsQuizClient from '../../../components/CurrentAffairsQuizClient';

export const dynamic = 'force-static';
export const dynamicParams = false;

export async function generateStaticParams() {
  const seen = new Set<string>();
  const params: { slug: string }[] = [];
  try {
    const posts = await fetchCurrentAffairsOnce();
    for (const p of Array.isArray(posts) ? posts : []) {
      if (!p || p.status === 'Draft' || p.status === 'draft') continue;
      const slug = String(p.slug || p.id || '').trim();
      if (!slug || seen.has(slug) || !/^[a-zA-Z0-9_-]+$/.test(slug)) continue;
      seen.add(slug);
      params.push({ slug });
    }
  } catch (_) {}
  return params;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await fetchCurrentAffairsBySlug(slug);

  if (!post) {
    return {
      title: 'Current Affairs Not Found | Career Diary',
      description: 'The requested current affairs post does not exist.',
    };
  }

  const totalQ = Array.isArray(post.questions) && post.questions.length > 0 ? post.questions.length : (post.totalQuestions || 10);
  const durationM = post.durationMinutes || 30;
  const title = `${post.title} (${totalQ} MCQs • ${durationM} Min Live Test) | Career Diary`;
  const description = post.description || `${post.title} - Attempt ${totalQ} MCQs Current Affairs practice mock test with ${durationM}-minute timer on Career Diary.`;
  const url = `https://careerdiary.in/current-affairs/${slug}`;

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
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  };
}

export default async function CurrentAffairsDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [post, allPosts] = await Promise.all([
    fetchCurrentAffairsBySlug(slug),
    fetchCurrentAffairsOnce()
  ]);

  if (!post) {
    if (isFirestoreQuotaExceeded()) {
      const fallbackPost = {
        id: slug,
        slug,
        title: slug.replace(/-/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase()),
        questions: [],
        totalQuestions: 10,
      };
      return <CurrentAffairsQuizClient post={fallbackPost as any} relatedPosts={[]} />;
    }
    notFound();
  }

  const safeSlug = post.slug || post.id;
  const relatedPosts = (allPosts || [])
    .filter(p => (p.slug || p.id) !== safeSlug && p.status !== 'Draft')
    .slice(0, 4);

  return <CurrentAffairsQuizClient post={post} relatedPosts={relatedPosts} />;
}
