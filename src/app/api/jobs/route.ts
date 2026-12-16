import { fetchFirestoreJobsOnce } from '../../../firebase';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const jobs = await fetchFirestoreJobsOnce();
    return Response.json(jobs, {
      headers: {
        'Cache-Control': 'public, max-age=120, s-maxage=300, stale-while-revalidate=600',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (error) {
    return Response.json([], { status: 500 });
  }
}
