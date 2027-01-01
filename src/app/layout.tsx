import "./globals.css";
import Script from "next/script";
import AdSenseScript from "../components/AdSenseScript";
import WebAdScripts from "../components/WebAdScripts";

const currentYear = (() => {
  try {
    return new Intl.DateTimeFormat('en-IN', { year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date());
  } catch {
    return String(new Date().getFullYear());
  }
})();

export const metadata = {
  metadataBase: new URL('https://careerdiary.in'),
  title: {
    default: "CAREER DIARY • GOVT JOB PORTAL | CareerDiary.in",
    template: "%s"
  },
  description: `Career Diary (careerdiary.in) - India's most trusted portal for Latest Govt Jobs, Admit Cards, Answer Keys, Results, Syllabus & Admission Notifications ${currentYear}.`,
  icons: {
    icon: "/image.png",
    apple: "/image.png",
  },
  openGraph: {
    siteName: "Career Diary",
    type: "website",
    title: "CAREER DIARY • GOVT JOB PORTAL",
    description: `Latest Indian Govt Jobs, Admit Cards, Answer Keys, Results, Syllabus & Admission Notifications ${currentYear}.`,
    url: "https://careerdiary.in/",
    images: [{ url: "/image.png" }],
  },
  twitter: {
    card: "summary",
    title: "CAREER DIARY • GOVT JOB PORTAL",
    description: `Latest Indian Govt Jobs, Admit Cards, Answer Keys, Results, Syllabus & Admission Notifications ${currentYear}.`,
    images: ["/image.png"],
  },
  other: {
    "google-adsense-account": "ca-pub-2108299943580613",
  }
};

export const viewport = {
  width: 1080,
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://firestore.googleapis.com" />
        {/* Google AdSense Script */}
        <script
          async
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2108299943580613"
          crossOrigin="anonymous"
        />
        {/* Google Analytics Script */}
        <Script
          async
          src="https://www.googletagmanager.com/gtag/js?id=G-H3WLGYXSW0"
          strategy="afterInteractive"
        />
        <Script id="google-analytics" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', 'G-H3WLGYXSW0');
          `}
        </Script>
      </head>
      <body className="google-anno-skip" suppressHydrationWarning>
        <AdSenseScript />
        <WebAdScripts />
        {children}
      </body>
    </html>
  );
}
