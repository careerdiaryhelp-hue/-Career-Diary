'use client';
import React, { useMemo, useState, useEffect } from 'react';

import { getJobUrl } from '../data/categoryHelpers.js';
import { DisplayAd, Dis2Ad } from '../components/AdSenseBanner';
import { getCurrentYearIST, getAcademicYearSpanIST } from '../utils/year';

export default function TopOnlineFormsPage({ jobs = [] }) {
  const currentYear = getCurrentYearIST();
  const academicSpan = getAcademicYearSpanIST();
  const [updateDateText, setUpdateDateText] = useState('');

  useEffect(() => {
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
    const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    setUpdateDateText(`${dateStr} | ${timeStr}`);
  }, []);

  // Filter jobs marked as isTopForm, or accept already-filtered top forms
  const topForms = useMemo(() => {
    if (!jobs || jobs.length === 0) return [];
    const explicit = jobs.filter(j => Boolean(j.isTopForm) && !j.title?.toLowerCase().includes('top online form'));
    if (explicit.length > 0) return explicit;
    
    // If all jobs in array have isTopForm or were fetched by top-forms query
    const valid = jobs.filter(j => !j.title?.toLowerCase().includes('top online form'));
    if (valid.length > 0) return valid;
    
    return [];
  }, [jobs]);

  const getFormUrl = (job) => {
    if (!job) return '/';
    if (job.link && (job.link.startsWith('http') || job.link.startsWith('/'))) return job.link;
    if (job.url && (job.url.startsWith('http') || job.url.startsWith('/'))) return job.url;

    const rawSlug = job.slug || job.id || '';
    if (rawSlug) {
      const clean = rawSlug.replace(/^https?-careerdiary-in-(job-)?/, '');
      if (clean.startsWith('http')) return clean;
      return `/${clean}`;
    }
    return getJobUrl(job);
  };

  const boxColors = [
    'bg-box-redorange',   // #ff3300
    'bg-box-forestgreen', // #006b00
    'bg-box-magentapink', // #ef35bf
    'bg-box-vividblue',   // #1e7fe8
    'bg-box-olive',       // #8d9200
    'bg-box-deepblue',    // #1a2fc8
    'bg-box-orange',      // #ff6a00
    'bg-box-maroon',      // #a80000
    'bg-box-purple'       // #b900ff
  ];

  return (
    <div className="page-container" style={{ backgroundColor: '#fff', minHeight: '100vh' }}>
      <div className="container" style={{ padding: '20px 8px' }}>
        {/* Info Header */}
        <div style={{ borderBottom: '2px solid #a80000', paddingBottom: '15px', marginBottom: '20px' }}>
          <div style={{ display: 'flex', marginBottom: '10px' }}>
            <strong style={{ color: '#a80000', width: '150px', flexShrink: 0 }}>Name of Post:</strong>
            <h1 style={{ color: '#a80000', fontSize: '24px', margin: 0, fontWeight: 'bold' }}>
              Top Online Form : Current Jobs/ Vacancy: <span suppressHydrationWarning>{currentYear}</span>
            </h1>
          </div>
          <div style={{ display: 'flex', marginBottom: '10px' }}>
            <strong style={{ color: '#a80000', width: '150px', flexShrink: 0 }}>Post Update Date:</strong>
            <strong style={{ color: '#000' }}>{updateDateText || 'Updated Today'}</strong>
          </div>
          <div style={{ display: 'flex' }}>
            <strong style={{ color: '#a80000', width: '150px', flexShrink: 0 }}>Short Information:</strong>
            <div style={{ fontSize: '15px', lineHeight: '1.5' }}>
              <strong>CareerDiary:</strong> CareerDiary Are Recently Uploaded Top Category of Online Form, Current Vacancy/ Jobs in Various Sector Like SSC, Banking, UPSC, Railway, Army, Navy, Airforce, Police, BPSC, All PCS, TET Vacancy and More Only at Single Page. All Interested Candidates Visit this Page and Easily Gather Full Information of Jobs then Apply Online Now with Fastest Network.
            </div>
          </div>
        </div>

        {/* Ad Space Top */}
        <DisplayAd label="ADVERTISEMENT" style={{ margin: '16px auto' }} />

        {/* Grid of Forms */}
        <div className="top-banners-grid" style={{ marginBottom: '30px' }}>
          {topForms.length === 0 ? (
            <div className="empty-state" style={{ gridColumn: '1 / -1', padding: '40px', textAlign: 'center', color: '#64748b' }}>
              Loading top online forms...
            </div>
          ) : (
            topForms.map((job, index) => {
              const href = getFormUrl(job);
              return (
                <a
                  key={job.id || job.slug || index}
                  href={href}
                  target={href.startsWith('http') ? '_blank' : '_self'}
                  rel="noopener noreferrer"
                  className={`banner-card ${boxColors[index % boxColors.length]}`}
                  style={{ textDecoration: 'none', display: 'flex' }}
                >
                  <div className="banner-title">{job.title}</div>
                </a>
              );
            })
          )}
        </div>

        {/* SEO Content Section */}
        <div style={{ marginBottom: '20px', padding: '15px', backgroundColor: '#f9f9f9', border: '1px solid #eee', borderRadius: '4px', lineHeight: '1.7', fontSize: '14px', color: '#333' }}>
          <h2 style={{ fontSize: '18px', fontWeight: 'bold', color: '#1a1a1a', marginBottom: '10px', borderBottom: '1px solid #ddd', paddingBottom: '8px' }}>About Top Online Form <span suppressHydrationWarning>{academicSpan}</span></h2>
          <p style={{ marginBottom: '10px' }}>
            Career Diary (CareerDiary.in) is one of the most trusted platforms for latest government job notifications, online form submissions, and recruitment updates across India. On this page, you'll find the most popular and trending online forms that are currently active.
          </p>
          <p style={{ marginBottom: '10px' }}>
            Platforms like Career Diary provide a centralized hub for all government job-related information, including:
          </p>
          <ul style={{ paddingLeft: '20px', marginBottom: '12px' }}>
            <li style={{ marginBottom: '4px' }}><strong>Form Submission:</strong> Apply online for various government jobs across SSC, Banking, UPSC, Railway, Defence, Police, State PSC, and more.</li>
            <li style={{ marginBottom: '4px' }}><strong>Updates and Notifications:</strong> Get real-time updates on application deadlines, exam dates, admit cards, and important notices.</li>
            <li style={{ marginBottom: '4px' }}><strong>Guidance and Help:</strong> Step-by-step instructions on how to fill out application forms correctly.</li>
            <li style={{ marginBottom: '4px' }}><strong>Results and Information:</strong> View outcomes, cut-off marks, and merit lists for various examinations.</li>
          </ul>

          <h3 style={{ fontSize: '16px', fontWeight: 'bold', color: '#1a1a1a', marginTop: '18px', marginBottom: '8px' }}>General Keywords</h3>
          <ol style={{ paddingLeft: '20px', marginBottom: '12px' }}>
            <li>Top Online Forms <span suppressHydrationWarning>{currentYear}</span></li>
            <li>Online Form Submission <span suppressHydrationWarning>{academicSpan}</span></li>
            <li>Important Online Forms <span suppressHydrationWarning>{currentYear}</span></li>
            <li>Best Online Forms <span suppressHydrationWarning>{academicSpan}</span></li>
            <li>Online Application Forms <span suppressHydrationWarning>{currentYear}</span></li>
          </ol>

          <h3 style={{ fontSize: '16px', fontWeight: 'bold', color: '#1a1a1a', marginTop: '14px', marginBottom: '8px' }}>Educational Forms</h3>
          <ol style={{ paddingLeft: '20px', marginBottom: '12px' }}>
            <li>Admission Forms <span suppressHydrationWarning>{currentYear}</span></li>
            <li>Scholarship Application <span suppressHydrationWarning>{academicSpan}</span></li>
            <li>Entrance Exam Forms <span suppressHydrationWarning>{currentYear}</span></li>
            <li>University Application Forms <span suppressHydrationWarning>{currentYear}</span></li>
            <li>College Admission Forms <span suppressHydrationWarning>{currentYear}</span></li>
          </ol>

          <h3 style={{ fontSize: '16px', fontWeight: 'bold', color: '#1a1a1a', marginTop: '14px', marginBottom: '8px' }}>Government Forms</h3>
          <ol style={{ paddingLeft: '20px', marginBottom: '12px' }}>
            <li>Government Online Forms <span suppressHydrationWarning>{academicSpan}</span></li>
            <li>SSC Online Application Forms <span suppressHydrationWarning>{currentYear}</span></li>
            <li>Railway Recruitment Forms <span suppressHydrationWarning>{currentYear}</span></li>
            <li>UPSC Application Forms <span suppressHydrationWarning>{currentYear}</span></li>
            <li>State PSC Forms <span suppressHydrationWarning>{currentYear}</span></li>
          </ol>

          <h3 style={{ fontSize: '16px', fontWeight: 'bold', color: '#1a1a1a', marginTop: '14px', marginBottom: '8px' }}>Employment Forms</h3>
          <ol style={{ paddingLeft: '20px', marginBottom: '12px' }}>
            <li>Job Application Forms <span suppressHydrationWarning>{academicSpan}</span></li>
            <li>Defence Recruitment Forms <span suppressHydrationWarning>{currentYear}</span></li>
            <li>Police Recruitment Forms <span suppressHydrationWarning>{currentYear}</span></li>
            <li>Banking Job Forms <span suppressHydrationWarning>{currentYear}</span></li>
            <li>Teaching Recruitment Forms <span suppressHydrationWarning>{currentYear}</span></li>
          </ol>

          <h3 style={{ fontSize: '16px', fontWeight: 'bold', color: '#1a1a1a', marginTop: '14px', marginBottom: '8px' }}>Health and Insurance Forms</h3>
          <ol style={{ paddingLeft: '20px', marginBottom: '12px' }}>
            <li>Health Insurance Forms <span suppressHydrationWarning>{academicSpan}</span></li>
            <li>Medical Recruitment Forms <span suppressHydrationWarning>{currentYear}</span></li>
            <li>AIIMS Application Forms <span suppressHydrationWarning>{currentYear}</span></li>
            <li>Nursing Recruitment Forms <span suppressHydrationWarning>{currentYear}</span></li>
            <li>Paramedical Forms <span suppressHydrationWarning>{currentYear}</span></li>
          </ol>

          <h3 style={{ fontSize: '16px', fontWeight: 'bold', color: '#1a1a1a', marginTop: '14px', marginBottom: '8px' }}>Specific to CareerDiary.in</h3>
          <ol style={{ paddingLeft: '20px', marginBottom: '12px' }}>
            <li>CareerDiary Online Forms <span suppressHydrationWarning>{currentYear}</span></li>
            <li>CareerDiary Form Submissions <span suppressHydrationWarning>{academicSpan}</span></li>
            <li>CareerDiary Application Guide <span suppressHydrationWarning>{currentYear}</span></li>
            <li>CareerDiary Form Status <span suppressHydrationWarning>{currentYear}</span></li>
            <li>CareerDiary Application Updates <span suppressHydrationWarning>{currentYear}</span></li>
          </ol>

          <p style={{ marginBottom: '15px', fontSize: '13px', color: '#555' }}>
            Using these keywords effectively in your content, meta descriptions, headings, and tags can help improve visibility and attract the right audience.
          </p>

          <h2 style={{ fontSize: '18px', fontWeight: 'bold', color: '#1a1a1a', marginTop: '18px', marginBottom: '10px', borderBottom: '1px solid #ddd', paddingBottom: '8px' }}>How to Use Top Online Form <span suppressHydrationWarning>{academicSpan}</span></h2>
          <p style={{ marginBottom: '10px' }}>
            To effectively use "Top Online Form {academicSpan}" on CareerDiary.in, follow these steps to navigate the site and make the most of its resources:
          </p>
          <h3 style={{ fontSize: '15px', fontWeight: 'bold', color: '#1a1a1a', marginBottom: '6px' }}>1. Explore the Website</h3>
          <p style={{ marginBottom: '10px' }}>
            Visit <a href="https://careerdiary.in" style={{ color: '#1e7fe8' }}>CareerDiary.in</a> and browse through the available online forms. Use the navigation menu to explore categories like Latest Jobs, Admit Cards, Results, and Top Online Forms.
          </p>
          <h3 style={{ fontSize: '15px', fontWeight: 'bold', color: '#1a1a1a', marginBottom: '6px' }}>2. Select Your Desired Form</h3>
          <p style={{ marginBottom: '10px' }}>
            Click on any job card to view the detailed information including eligibility criteria, important dates, application fees, and direct apply links.
          </p>
          <h3 style={{ fontSize: '15px', fontWeight: 'bold', color: '#1a1a1a', marginBottom: '6px' }}>3. Apply Online</h3>
          <p style={{ marginBottom: '10px' }}>
            Use the "Apply Online" link provided on each job detail page to navigate directly to the official application portal. Make sure to apply before the last date mentioned.
          </p>
          <h3 style={{ fontSize: '15px', fontWeight: 'bold', color: '#1a1a1a', marginBottom: '6px' }}>4. Stay Updated</h3>
          <p style={{ marginBottom: '0' }}>
            Join our <a href="https://whatsapp.com/channel/0029Va4bvoj6rsQxfA1Pzx2u" style={{ color: '#25D366' }}>WhatsApp Channel</a> and <a href="https://t.me/careerdiary" style={{ color: '#0088cc' }}>Telegram Channel</a> to receive instant notifications about new job openings, admit cards, and results.
          </p>
        </div>

        {/* Ad Space Bottom (Dis2) */}
        <Dis2Ad label="ADVERTISEMENT" style={{ margin: '24px auto' }} />

      </div>
    </div>
  );
}
