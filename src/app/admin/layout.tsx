import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Admin Login | Career Diary',
  description: 'Restricted admin area.',
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
      'max-snippet': 0,
    },
  },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
