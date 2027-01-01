'use client';
import React from 'react';
import { ArrowLeft, Building2, Tag, CalendarCheck, Award, UserCheck, Info, Link, FileDown, Send, MessageCircle, CheckCircle2 } from 'lucide-react';
import AdSenseBanner, { DisplayAd, InPostAd, InArticleAd1100, MultiplexAd } from '../components/AdSenseBanner';
import AutoFAQSection from '../components/AutoFAQSection';
import PostFooterSection from '../components/PostFooterSection';
import { sanitizeImportantLinksMap } from '../utils/linkUtils';
import { getCurrentYearIST } from '../utils/year';

export default function ResultDetailPage({ job, onBack }) {
  if (!job) return null;

  const safeImportantLinks = sanitizeImportantLinksMap(job.importantLinks || job.important_links || {});
  const validLinksEntries = Object.entries(safeImportantLinks);

  const getLinkUrl = (...keys) => {
    if (safeImportantLinks && typeof safeImportantLinks === 'object') {
      for (const key of keys) {
        const foundKey = Object.keys(safeImportantLinks).find(k => k.toLowerCase().includes(key.toLowerCase()));
        if (foundKey) {
          const val: any = safeImportantLinks[foundKey];
          const url = typeof val === 'string' ? val : (val?.url || val?.link || '');
          if (typeof url === 'string' && url.startsWith('http')) return url;
        }
      }
      const firstVal: any = Object.values(safeImportantLinks).find(v => {
        const url = typeof v === 'string' ? v : ((v as any)?.url || (v as any)?.link || '');
        return typeof url === 'string' && url.startsWith('http');
      });
      if (firstVal) return typeof firstVal === 'string' ? firstVal : (firstVal?.url || firstVal?.link);
    }
    if (job.applyUrl && typeof job.applyUrl === 'string' && job.applyUrl.startsWith('http')) return job.applyUrl;
    if (job.officialUrl && typeof job.officialUrl === 'string' && job.officialUrl.startsWith('http')) return job.officialUrl;
    return null;
  };

  const officialWebUrl = getLinkUrl('official website', 'website', 'portal', 'home') || 'https://www.careerdiary.in';
  const resultUrl = getLinkUrl('result', 'scorecard', 'key', 'answer', 'marks', 'merit') || officialWebUrl;
  const notificationUrl = getLinkUrl('notification', 'notice', 'pdf', 'cutoff') || job?.notificationUrl || ((job?.notificationPdfData || job?.pdfData) ? `/api/post-pdf/${job.slug || job.id}` : null) || officialWebUrl;

  return (
    <div className="container" style={{ paddingTop: '24px', paddingBottom: '40px' }}>
      {/* Back Button & Breadcrumb */}
      <div style={{ marginBottom: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button onClick={onBack} className="btn btn-outline btn-sm" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <ArrowLeft className="w-4 h-4" /> Back to All Posts
        </button>
        <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          Home &gt; Result / Answer Key &gt; <strong>{job.title.substring(0, 30)}...</strong>
        </span>
      </div>

      {/* Main Container Card */}
      <div style={{ backgroundColor: 'var(--card-bg)', border: '1px solid var(--border-color)', borderRadius: '12px', padding: '24px', boxShadow: 'var(--card-shadow)' }}>
        
        {/* Banner Header */}
        <div style={{ borderBottom: '2px solid #8e44ad', paddingBottom: '16px', marginBottom: '20px' }}>
          <span className="badge badge-purple" style={{ marginBottom: '8px', display: 'inline-block' }}>RESULT / ANSWER KEY OUT</span>
          <h1 style={{ fontSize: '1.6rem', fontWeight: '700', color: 'var(--text-heading)', lineHeight: '1.4', marginBottom: '12px' }}>
            {job.title}
          </h1>
          <div className="job-detail-meta" style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', fontSize: '0.9rem', color: 'var(--text-main)' }}>
            <span><Building2 className="w-4 h-4 inline mr-1" style={{ color: '#8e44ad' }} /> <strong>Board:</strong> {job.organization || 'Exam Board'}</span>
            <span><Tag className="w-4 h-4 inline mr-1" style={{ color: '#8e44ad' }} /> <strong>Post / Exam:</strong> {job.postName || job.title}</span>
            <span><UserCheck className="w-4 h-4 inline mr-1" style={{ color: '#8e44ad' }} /> <strong>Status:</strong> Declared / Official Link Active</span>
          </div>
        </div>

        {/* Quick Top CTA Box */}
        <div style={{ backgroundColor: 'rgba(142, 68, 173, 0.08)', border: '1px solid rgba(142, 68, 173, 0.3)', borderRadius: '8px', padding: '16px', marginBottom: '24px', display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '1.05rem', fontWeight: '700', color: '#8e44ad' }}>Check Official Result / Cut Off / Score Card</div>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-main)' }}>View roll number merit list PDF and subject-wise score sheet</div>
          </div>
          <div style={{ display: 'flex', gap: '10px' }}>
            <a href={resultUrl} target="_blank" rel="noopener noreferrer" className="btn" style={{ backgroundColor: '#8e44ad', color: '#fff' }}>
              <Award className="w-4 h-4 inline mr-1" /> Check Result / Score Card
            </a>
            <a href={notificationUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secondary">
              <FileDown className="w-4 h-4 inline mr-1" /> Download Cutoff PDF
            </a>
          </div>
        </div>

        {/* AdSense Block Ad #1: Display Ad */}
        <DisplayAd label="ADVERTISEMENT" style={{ margin: '16px 0' }} />

        {/* Dates Box */}
        <div className="detail-boxes-grid" style={{ marginBottom: '24px' }}>
          <div className="detail-info-box">
            <h3 style={{ fontSize: '1.1rem', color: '#8e44ad', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <CalendarCheck className="w-5 h-5" /> Declaration Timeline
            </h3>
            <ul style={{ listStyle: 'none', padding: 0 }}>
              <li style={{ padding: '8px 0', borderBottom: '1px dashed var(--border-color)', display: 'flex', justifyContent: 'space-between' }}>
                <span>Result Declaration Date:</span> <strong style={{ color: '#8e44ad' }}>{job.lastDate || 'Declared Today'}</strong>
              </li>
              <li style={{ padding: '8px 0', borderBottom: '1px dashed var(--border-color)', display: 'flex', justifyContent: 'space-between' }}>
                <span>Answer Key / Response Sheet:</span> <strong>Live Available</strong>
              </li>
              <li style={{ padding: '8px 0', display: 'flex', justifyContent: 'space-between' }}>
                <span>Scorecard Download:</span> <strong>Active Online</strong>
              </li>
            </ul>
          </div>

          <div className="detail-info-box">
            <h3 style={{ fontSize: '1.1rem', color: '#8e44ad', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <CheckCircle2 className="w-5 h-5" /> Next Steps After Result
            </h3>
            <ul style={{ paddingLeft: '18px', fontSize: '0.88rem', lineHeight: '1.6', color: 'var(--text-main)', margin: 0 }}>
              <li>Download and print your official Score Card for counseling/DV.</li>
              <li>Check Category-wise Cut off marks list for qualification status.</li>
              <li>Keep original marksheets & certificates ready for Document Verification.</li>
            </ul>
          </div>
        </div>

        {/* Overview */}
        <div style={{ marginBottom: '24px' }}>
          <h3 style={{ fontSize: '1.2rem', fontWeight: '700', color: 'var(--text-heading)', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Info className="w-5 h-5" style={{ color: '#8e44ad' }} /> Result &amp; Answer Key Details
          </h3>
          <p style={{ fontSize: '0.96rem', lineHeight: '1.7', color: 'var(--text-main)' }}>
            {job.description || `The official examination result, score card, and tentative answer key for ${job.title} has been declared. Candidates can check their roll number in the merit selection list PDF or view subject-wise marks by logging into the official portal.`}
          </p>
        </div>

        {/* How To Check & Download Result */}
        <table className="sr-table" style={{ marginBottom: '24px' }}>
          <tbody>
            <tr>
              <td className="sr-table-subheading">How To Check &amp; Download {job.title} Result <span suppressHydrationWarning>{getCurrentYearIST()}</span></td>
            </tr>
            <tr>
              <td>
                <ol style={{ paddingLeft: '20px', lineHeight: '1.8', margin: 0 }}>
                  <li>Visit the official website of {job.organization || 'the exam board'}.</li>
                  <li>Go to the Results / Latest Notices tab on the home page.</li>
                  <li>Click on the link titled &quot;Check Result / Merit List PDF for {job.title}&quot;.</li>
                  <li>Alternatively, click on the direct link provided in the Important Links table on Career Diary.</li>
                  <li>If prompted, enter your Roll Number, Registration ID, and Date of Birth (DOB).</li>
                  <li>The result / scorecard / qualifying merit list PDF will appear on screen.</li>
                  <li>Use Ctrl+F to search your Roll Number or Name in the merit list PDF.</li>
                  <li>Download and save your official scorecard PDF for document verification (DV).</li>
                </ol>
              </td>
            </tr>
          </tbody>
        </table>

        {/* Mode Of Selection */}
        <table className="sr-table" style={{ marginBottom: '24px' }}>
          <tbody>
            <tr>
              <td className="sr-table-subheading">Mode Of Selection &amp; Next Stage</td>
            </tr>
            <tr>
              <td>
                <ol style={{ margin: 0, paddingLeft: '20px', lineHeight: '1.8' }}>
                  <li>Written Examination / CBT Result Declaration</li>
                  <li>Category-wise Cut Off Marks Verification</li>
                  <li>Document Verification (DV) &amp; Original Certificate Check</li>
                  <li>Final Selection List Publication</li>
                </ol>
              </td>
            </tr>
          </tbody>
        </table>

        {/* In-Article Ad Unit 2 (Slot 1100799336) */}
        <InArticleAd1100 label="ADVERTISEMENT" style={{ margin: '20px 0' }} />

        {/* Direct Links Table */}
        <div style={{ marginBottom: '30px' }}>
          <h3 style={{ fontSize: '1.2rem', fontWeight: '700', color: '#8e44ad', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Link className="w-5 h-5" /> Official Result & Answer Key Links
          </h3>
          <table className="table-styled">
            <tbody>
              {validLinksEntries.length > 0 ? (
                validLinksEntries.map(([label, url]: [string, any], idx) => {
                  const linkUrl = typeof url === 'string' ? url : (url?.url || url?.link || '');
                  const isValid = typeof linkUrl === 'string' && linkUrl.startsWith('http');
                  return (
                    <tr key={idx}>
                      <td style={{ fontWeight: '700', width: '55%' }}>{label}</td>
                      <td>
                        {isValid ? (
                          <a href={linkUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm" style={{ backgroundColor: '#8e44ad', color: '#fff' }}>
                            Click Here
                          </a>
                        ) : (
                          <span style={{ color: '#8e44ad', fontWeight: 'bold' }}>Link Active Soon</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <>
                  <tr>
                    <td style={{ fontWeight: '700', width: '55%' }}>Check Result / Download Score Card</td>
                    <td>
                      <a href={resultUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm" style={{ backgroundColor: '#8e44ad', color: '#fff' }}>
                        Click Here to Check Result
                      </a>
                    </td>
                  </tr>
                  <tr>
                    <td style={{ fontWeight: '700' }}>Download Tentative Answer Key / Objection Link</td>
                    <td>
                      <a href={resultUrl} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-secondary">
                        View Answer Key
                      </a>
                    </td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>

        {/* Master Post Footer Section (Disclaimer, 6-Grid Social Media Box, Guidelines, Follow Now Table, Ads & Auto FAQ) */}
        <PostFooterSection job={job} category="result" />

      </div>
    </div>
  );
}
