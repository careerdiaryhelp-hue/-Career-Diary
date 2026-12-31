import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  typescript: {
    ignoreBuildErrors: true,
  },
  turbopack: {
    root: __dirname,
  },
  async rewrites() {
    return [
      { source: '/admit-card/:slug', destination: '/admitcard/:slug' },
      { source: '/results/:slug', destination: '/result/:slug' },
      { source: '/answer-key/:slug', destination: '/answerkey/:slug' },
      { source: '/latest-jobs/:slug', destination: '/job/:slug' },
      { source: '/jobs/:slug', destination: '/job/:slug' },
      { source: '/admissions/:slug', destination: '/admission/:slug' },
      { source: '/terms-conditions', destination: '/terms' },
      { source: '/last-date-jobs', destination: '/last-date' },
      { source: '/last-date-reminder', destination: '/last-date' },
      { source: '/top-online-form-list', destination: '/top-online-forms' },
      { source: '/ssc', destination: '/?q=SSC' },
      { source: '/rrb', destination: '/?q=RRB' },
      { source: '/bpsc', destination: '/?q=BPSC' },
      { source: '/bihar-police', destination: '/?q=Bihar+Police' },
      { source: '/bank', destination: '/?q=Bank' },
      { source: '/upsc', destination: '/?q=UPSC' },
    ];
  },
  async headers() {
    const adminHeaders = [
      { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive, nosnippet' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'Cache-Control', value: 'no-store, max-age=0' },
    ];
    return [
      { source: '/admin', headers: adminHeaders },
      { source: '/admin/:path*', headers: adminHeaders },
    ];
  },
};

export default nextConfig;

