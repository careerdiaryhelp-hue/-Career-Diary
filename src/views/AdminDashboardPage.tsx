// @ts-nocheck
'use client';
import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  autoLinkSocialChannels,
  extractQuickUrlsFromContent,
  cleanExtractedLabel,
  isValidLinkLabelKey as isValidMetaKey,
  isValidImportantLinkKey,
  sanitizeMetadataMap as sanitizeMetaRecord,
  CAREER_DIARY_TELEGRAM,
  CAREER_DIARY_WHATSAPP
} from '../utils/linkUtils';
import { getJobUrl } from '../data/categoryHelpers.js';
import {
  TOP_CARD_COLORS,
  TOP_ONLINE_FORM_CARD,
  TOP_FORM_SLOT_INDEX,
  resolveFeaturedSlots,
  buildFeaturedSlotsPayload
} from '../utils/jobsService';
import {
  LayoutDashboard, Layers, Megaphone, PlusSquare, FilePlus, Trash2, Search,
  LogOut, Eye, BookmarkCheck, ChevronRight, X, Save, UploadCloud, Edit3,
  Download, BarChart3, FileText, IdCard, CheckSquare, GraduationCap, Bookmark, Briefcase,
  RotateCcw, RotateCw, Bold, Italic, Underline, Strikethrough, Code, Subscript, Superscript,
  AlignLeft, AlignCenter, AlignRight, AlignJustify, List, ListOrdered, Link2, Unlink,
  Image, Video, Table, Maximize2, Minimize2, FileCode, Globe,
  ChevronDown, ChevronUp, Palette, Highlighter, CheckCircle2, AlertCircle, Info,
  ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Plus, Minus, Copy, ExternalLink,
  Calendar, Link as LinkIcon, Menu, Pin, Bell, Star, Sparkles, Columns, Zap, Newspaper, BookOpen,
  AlertTriangle, Loader2
} from 'lucide-react';
import {
  publishCurrentAffairsToFirestore,
  deleteCurrentAffairsFromFirestore,
  subscribeToCurrentAffairs,
  fetchCurrentAffairsOnce,
  fetchCurrentAffairsBySlug,
  publishPyqToFirestore,
  deletePyqFromFirestore,
  subscribeToPyq,
  fetchPyqOnce,
  fetchPyqBySlug,
  publishTestSeriesToFirestore,
  deleteTestSeriesFromFirestore,
  subscribeToTestSeries,
  fetchTestSeriesOnce,
  fetchTestSeriesBySlug,
  sanitizeFirestoreData,
  cleanJobId,
  syncCurrentAffairsSummaryFromDocs,
  syncPyqSummaryFromDocs,
  syncTestSeriesSummaryFromDocs,
  fetchFirestoreJobById,
  clearLiveJobsBrowserCache,
  fetchExamFiltersOnce,
  saveExamFiltersToFirestore,
  subscribeToExamFilters,
  fetchExamCategoriesOnce,
  saveExamCategoriesToFirestore,
  subscribeToExamCategories
} from '../firebase';
import {
  DEFAULT_EXAM_FILTERS,
  normalizeExamName,
  parseExamFilterList,
  buildExamFilterOptions,
  matchesExamFilter
} from '../utils/examFilters';
import ExamFilterBar from '../components/ExamFilterBar';
import { extractQuestionsFromContent } from '../data/questionExtractor';
import { parseQuizJson, parseQuizZip, attachImagesToQuestions, optimizeQuizQuestionsImages } from '../utils/quizParser';
import {
  DEFAULT_FIFTH_OPTION_KEY,
  DEFAULT_FIFTH_OPTION_LABEL,
  resolveQuizPattern,
  ensureFifthOptionOnQuestion,
  countQuestionsWithCorrectOption,
  formatQuizMark,
  isOptionSafeSkip
} from '../utils/quizPattern';

const cleanSlug = (str) => {
  if (!str) return '';
  const cleaned = String(str)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned.length > 220 ? cleaned.slice(0, 220).replace(/-+$/g, '') : cleaned;
};

const DEFAULT_TS_EXAM_CATEGORIES = [
  'BIHAR GOVT EXAMS',
  'SSC EXAMS',
  'RAILWAY EXAMS',
  'TEACHING EXAMS',
  'DEFENCE EXAMS',
  'BANKING EXAMS',
  'ALL INDIA EXAMS',
];

const formatTsCategoryLabel = (val) => {
  const s = String(val || '').trim();
  if (!s) return '';
  const map = {
    'BIHAR GOVT EXAMS': 'Bihar Govt Exams',
    'SSC EXAMS': 'SSC Exams',
    'RAILWAY EXAMS': 'Railway Exams',
    'TEACHING EXAMS': 'Teaching Exams',
    'DEFENCE EXAMS': 'Defence Exams',
    'BANKING EXAMS': 'Banking Exams',
    'ALL INDIA EXAMS': 'All India Exams',
  };
  return map[s.toUpperCase()] || s;
};

const CATEGORIES = [
  { value: 'LATEST JOB', label: 'Latest Job', icon: Briefcase },
  { value: 'ADMIT CARD', label: 'Admit Card', icon: IdCard },
  { value: 'RESULT', label: 'Result', icon: CheckSquare },
  { value: 'ANSWER KEY', label: 'Answer Key', icon: CheckSquare },
  { value: 'RESULT & ANSWER KEY', label: 'Result & Answer Key', icon: CheckSquare },
  { value: 'SYLLABUS', label: 'Syllabus', icon: FileText },
  { value: 'ADMISSION', label: 'Admission', icon: GraduationCap },
];

const EMPTY_FORM = {
  title: '',
  postDate: '',
  postUpdateDate: '',
  category: 'LATEST JOB',
  secondaryCategories: [],
  status: 'Published',
  organization: '',
  vacancies: '',
  totalPosts: '',
  displayOrder: 0,
  featured: false,
  isFeatured: false,
  isLatestUpdate: false,
  isBreakingNews: false,
  isTopForm: false,
  featuredOrder: 0,
  latestOrder: 0,
  slug: '',
  lastDate: '',
  appStart: '',
  examDate: '',
  badge: 'New!',
  bannerColor: 'pink',
  description: '',
  content: '',
  seoTitle: '',
  seoKeywords: '',
  seoDescription: '',
  applyUrl: '',
  notificationUrl: '',
  notificationPdfData: '',
  officialUrl: '',
  feeGen: '',
  feeSc: '',
  minAge: '18 Years',
  maxAge: '37 Years',
  qualification: '',
  state: 'All India',
  faqImage: '',
  faqImageLink: '',
  faqImageCaption: '',
  postImage: '',
  bannerImage: '',
  importantLinks: {
    'Join Telegram Channel': CAREER_DIARY_TELEGRAM,
    'Join WhatsApp Channel': CAREER_DIARY_WHATSAPP,
  },
  importantDates: {},
  applicationFee: {},
  ageLimit: {},
  selectionProcess: [],
  howToFill: [],
};

function renderPreviewOptionValue(val: any) {
  const s = String(val ?? '').trim();
  if (!s) return '';
  const imgMatch = s.match(/<img[^>]+src=["']([^"']+)["'][^>]*>/i);
  if (imgMatch) {
    const rest = s.replace(/<img[^>]*>/gi, '').trim();
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', verticalAlign: 'middle' }}>
        <img src={imgMatch[1]} alt="Option" style={{ maxHeight: '48px', maxWidth: '120px', objectFit: 'contain', borderRadius: '4px' }} />
        {rest && <span>{rest}</span>}
      </span>
    );
  }
  if (/^data:image\//i.test(s) || /^https?:\/\/.*\.(?:png|jpg|jpeg|gif|webp|svg)(\?.*)?$/i.test(s)) {
    return <img src={s} alt="Option" style={{ maxHeight: '48px', maxWidth: '120px', objectFit: 'contain', borderRadius: '4px', verticalAlign: 'middle' }} />;
  }
  return s;
}

function QuizPackageUploader({
  prefixKey,
  headingText,
  subtitleText,
  stats,
  onFileUpload,
  onImagesAttach,
  onClearJson,
  showPreview,
  setShowPreview,
  previewTab,
  setPreviewTab,
  previewSearch,
  setPreviewSearch,
  previewPage,
  setPreviewPage,
  previewPageSize,
  setPreviewPageSize,
  quizPattern
}: any) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imagesInputRef = useRef<HTMLInputElement | null>(null);
  const containerId = `admin-${prefixKey}-preview-container`;
  const resolvedPattern = resolveQuizPattern(quizPattern, stats?.previewQuestions);
  const skipKey = resolvedPattern.unattemptedOption || DEFAULT_FIFTH_OPTION_KEY;

  const totalImgsCount = stats ? (stats.totalImagesCount || (stats.questionsWithImage + stats.solutionsWithImage)) : 0;
  const qImgsCount = stats ? (stats.questionImagesCount || stats.questionsWithImage) : 0;
  const sImgsCount = stats ? (stats.solutionImagesCount || stats.solutionsWithImage) : 0;

  return (
    <div
      style={{
        background: stats ? '#f0fdf4' : '#eff6ff',
        border: stats ? '2px solid #86efac' : '2px dashed #60a5fa',
        borderRadius: '12px',
        padding: '18px 22px',
        transition: 'all 0.2s',
        position: 'relative'
      }}
    >
      <input
        type="file"
        ref={fileInputRef}
        accept=".zip,.json,application/zip,application/json,application/x-zip-compressed,multipart/x-zip"
        onChange={onFileUpload}
        style={{ display: 'none' }}
      />

      <input
        type="file"
        ref={imagesInputRef}
        accept=".zip,image/*"
        multiple
        onChange={onImagesAttach}
        style={{ display: 'none' }}
      />

      {!stats ? (
        <div
          onClick={() => fileInputRef.current && fileInputRef.current.click()}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            gap: '8px',
            padding: '12px 0'
          }}
        >
          <div style={{ width: '52px', height: '52px', borderRadius: '50%', background: '#dbeafe', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb' }}>
            <UploadCloud size={28} />
          </div>
          <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#1e3a8a', textAlign: 'center' }}>
            {headingText}
          </div>
          <div style={{ fontSize: '0.84rem', color: '#64748b', maxWidth: '640px', textAlign: 'center', lineHeight: 1.5 }}>
            {subtitleText || (
              <>
                <strong>ZIP पैकेज</strong> (जिसमें JSON और <code style={{ color: '#0284c7', background: '#f0f9ff', padding: '1px 5px', borderRadius: '4px' }}>images/</code> फ़ोल्डर दोनों हों) या अकेला <strong>JSON</strong> चुनें — सभी प्रश्न, 4 या 5 विकल्प (A–D / A–E), आरेख (Question Images) और विस्तृत व्याख्या (Solutions) स्वतः तैयार हो जाएँगे।
              </>
            )}
          </div>
          <div style={{ display: 'flex', gap: '10px', marginTop: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (fileInputRef.current) {
                  fileInputRef.current.accept = '.zip,application/zip,application/x-zip-compressed';
                  fileInputRef.current.click();
                }
              }}
              style={{
                background: '#2563eb',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '9px 18px',
                fontSize: '0.88rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 2px 4px rgba(37, 99, 235, 0.25)'
              }}
            >
              📦 Upload ZIP Package (.zip) (JSON + Images एक साथ)
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (fileInputRef.current) {
                  fileInputRef.current.accept = '.json,application/json';
                  fileInputRef.current.click();
                }
              }}
              style={{
                background: '#ffffff',
                color: '#1e293b',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                padding: '9px 16px',
                fontSize: '0.88rem',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <FileText size={16} /> Upload JSON Only (.json)
            </button>
          </div>
        </div>
      ) : (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#16a34a', flexShrink: 0 }}>
                <CheckCircle2 size={24} />
              </div>
              <div>
                <div style={{ fontSize: '0.96rem', fontWeight: 800, color: '#166534' }}>
                  ✅ {stats.fileName} ({stats.fileSize})
                </div>
                <div style={{ fontSize: '0.78rem', color: '#166534', fontWeight: 600 }}>
                  {stats.isZip ? '📦 ZIP पैकेज से' : 'फ़ाइल से'} सभी {stats.totalQuestions} प्रश्न व कुल {totalImgsCount} चित्र ({qImgsCount} प्रश्न आरेख + {sImgsCount} व्याख्या चित्र) 100% लोड हो गए हैं!
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => imagesInputRef.current && imagesInputRef.current.click()}
                title="Attach diagrams ZIP or images folder"
                style={{
                  background: '#f0fdf4',
                  border: '1px solid #86efac',
                  color: '#166534',
                  borderRadius: '6px',
                  padding: '6px 12px',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px'
                }}
              >
                📷 Attach Images (.zip/files)
              </button>
              <button
                type="button"
                onClick={() => setShowPreview(!showPreview)}
                style={{
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  color: '#334155',
                  borderRadius: '6px',
                  padding: '6px 14px',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <Eye size={14} /> {showPreview ? 'Hide Question Preview' : '👁️ Preview Questions & Diagrams'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (fileInputRef.current) {
                    fileInputRef.current.accept = '.zip,.json,application/zip,application/json,application/x-zip-compressed';
                    fileInputRef.current.click();
                  }
                }}
                style={{
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  color: '#475569',
                  borderRadius: '6px',
                  padding: '6px 12px',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Choose Another File (ZIP/JSON)
              </button>
              {onClearJson && (
                <button
                  type="button"
                  onClick={onClearJson}
                  style={{
                    background: '#fef2f2',
                    border: '1px solid #fca5a5',
                    color: '#dc2626',
                    borderRadius: '6px',
                    padding: '6px 12px',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  ✕ Clear JSON
                </button>
              )}
            </div>
          </div>

          {/* Stats Metric Pills (4 Cards) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '10px', marginBottom: '12px' }}>
            <div style={{ background: '#ffffff', padding: '10px 14px', borderRadius: '8px', border: '1px solid #bbf7d0' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>Total Questions</div>
              <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#15803d' }}>{stats.totalQuestions} Qs</div>
            </div>
            <div style={{ background: '#ffffff', padding: '10px 14px', borderRadius: '8px', border: '1px solid #86efac' }}>
              <div style={{ fontSize: '0.72rem', color: '#166534', textTransform: 'uppercase', fontWeight: 700 }}>Total Diagrams</div>
              <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#15803d' }}>{totalImgsCount} Images</div>
              <div style={{ fontSize: '0.68rem', color: '#16a34a', fontWeight: 700 }}>
                {totalImgsCount > 0 ? (stats.isZip ? '✓ 100% Attached from ZIP' : '✓ Diagrams Ready') : 'Attach ZIP/Images if needed'}
              </div>
            </div>
            <div style={{ background: '#ffffff', padding: '10px 14px', borderRadius: '8px', border: '1px solid #bbf7d0' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>Question Diagrams</div>
              <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0284c7' }}>{qImgsCount} Images</div>
              <div style={{ fontSize: '0.68rem', color: '#64748b' }}>({stats.questionsWithImage} Questions)</div>
            </div>
            <div style={{ background: '#ffffff', padding: '10px 14px', borderRadius: '8px', border: '1px solid #bbf7d0' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>Solution Diagrams</div>
              <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#d97706' }}>{sImgsCount} Explanations</div>
              <div style={{ fontSize: '0.68rem', color: '#64748b' }}>({stats.solutionsWithImage} Questions)</div>
            </div>
          </div>

          {/* Subject Distribution */}
          {resolvedPattern.hasFifthOption && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', marginBottom: '10px' }}>
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  padding: '4px 10px',
                  borderRadius: '20px',
                  background: resolvedPattern.requireFifthOptionForSkip ? '#fff7ed' : '#eff6ff',
                  border: `1px solid ${resolvedPattern.requireFifthOptionForSkip ? '#fdba74' : '#bfdbfe'}`,
                  color: resolvedPattern.requireFifthOptionForSkip ? '#9a3412' : '#1d4ed8'
                }}
              >
                {resolvedPattern.requireFifthOptionForSkip
                  ? `5-Option Rule Active: (${skipKey}) = अनुत्तरित (0 अंक) • बिना ${skipKey} छोड़े: -${formatQuizMark(resolvedPattern.unattemptedNegativeMarks)}`
                  : '5 Options (A–E Normal Pattern)'}
              </span>
            </div>
          )}
          {Object.entries(stats.topicsSummary || {}).length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155' }}>शामिल विषय (Syllabus):</span>
              {Object.entries(stats.topicsSummary || {}).map(([topic, count]) => (
                <span key={topic} style={{ fontSize: '0.75rem', background: '#ffffff', border: '1px solid #86efac', color: '#166534', padding: '3px 10px', borderRadius: '20px', fontWeight: 600 }}>
                  {topic}: {String(count)}
                </span>
              ))}
            </div>
          )}

          {/* Paginated Preview Drawer */}
          {showPreview && (
            <div id={containerId} style={{ marginTop: '16px', background: '#ffffff', borderRadius: '10px', border: '2px solid #cbd5e1', padding: '16px', maxHeight: '650px', overflowY: 'auto', boxShadow: '0 4px 12px rgba(0,0,0,0.06)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewTab('all');
                      setPreviewPage(1);
                    }}
                    style={{
                      padding: '7px 14px',
                      borderRadius: '6px',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: previewTab === 'all' ? '2px solid #2563eb' : '1px solid #cbd5e1',
                      background: previewTab === 'all' ? '#eff6ff' : '#ffffff',
                      color: previewTab === 'all' ? '#1e40af' : '#64748b'
                    }}
                  >
                    📋 सभी {stats.totalQuestions} प्रश्न (All Questions)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewTab('diagrams');
                      setPreviewPage(1);
                    }}
                    style={{
                      padding: '7px 14px',
                      borderRadius: '6px',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: previewTab === 'diagrams' ? '2px solid #059669' : '1px solid #cbd5e1',
                      background: previewTab === 'diagrams' ? '#ecfdf5' : '#ffffff',
                      color: previewTab === 'diagrams' ? '#065f46' : '#64748b'
                    }}
                  >
                    🖼️ केवल चित्र वाले प्रश्न ({stats.diagramQuestions?.length || 0} प्रश्न / {totalImgsCount} चित्र)
                  </button>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <input
                    type="text"
                    value={previewSearch}
                    onChange={(e) => {
                      setPreviewSearch(e.target.value);
                      setPreviewPage(1);
                    }}
                    placeholder="🔍 प्रश्न संख्या या शब्द खोजें (उदा. 45, दर्पण, त्रिभुज)..."
                    style={{
                      padding: '6px 12px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.82rem',
                      minWidth: '220px',
                      outline: 'none'
                    }}
                  />
                  {previewSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewSearch('');
                        setPreviewPage(1);
                      }}
                      style={{ background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '4px', padding: '4px 8px', fontSize: '0.75rem', cursor: 'pointer' }}
                    >
                      ✕ Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Quick Jump Bar */}
              {previewTab === 'all' && !previewSearch && stats.totalQuestions > 20 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '14px', flexWrap: 'wrap', background: '#f8fafc', padding: '8px 12px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                  <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#475569' }}>सीधे जाएँ (Quick Jump):</span>
                  {[1, 10, 25, 50, 75, 100, 125, 150].filter(n => n <= stats.totalQuestions).map(qNum => (
                    <button
                      key={qNum}
                      type="button"
                      onClick={() => {
                        if (previewPageSize > 0) {
                          const targetPage = Math.ceil(qNum / previewPageSize);
                          setPreviewPage(targetPage);
                        }
                        setTimeout(() => {
                          const el = document.getElementById(`${prefixKey}-q-preview-${qNum}`);
                          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        }, 80);
                      }}
                      style={{
                        fontSize: '0.74rem',
                        padding: '2px 8px',
                        borderRadius: '4px',
                        background: '#ffffff',
                        border: '1px solid #cbd5e1',
                        color: '#2563eb',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      Q{qNum}
                    </button>
                  ))}
                </div>
              )}

              {(() => {
                const baseList = previewTab === 'diagrams'
                  ? (stats.diagramQuestions || [])
                  : (stats.previewQuestions || []);

                const filteredQuestions = baseList.filter((q: any) => {
                  if (!previewSearch.trim()) return true;
                  const term = previewSearch.toLowerCase().trim();
                  const idStr = String(q.id || '').toLowerCase();
                  return (
                    idStr === term ||
                    idStr.includes(term) ||
                    String(q.question || '').toLowerCase().includes(term) ||
                    String(q.topic || '').toLowerCase().includes(term) ||
                    String(q.solution || '').toLowerCase().includes(term) ||
                    Object.values(q.options || {}).some((optVal: any) => String(optVal || '').toLowerCase().includes(term))
                  );
                });

                if (filteredQuestions.length === 0) {
                  return (
                    <div style={{ textAlign: 'center', padding: '40px 20px', color: '#64748b' }}>
                      🔍 कोई प्रश्न नहीं मिला। कृपया अलग सर्च शब्द आज़माएँ।
                    </div>
                  );
                }

                const totalFiltered = filteredQuestions.length;
                const pageSize = previewPageSize;
                const totalPages = pageSize > 0 ? Math.max(1, Math.ceil(totalFiltered / pageSize)) : 1;
                const safePage = Math.min(Math.max(1, previewPage), totalPages);
                const startIndex = pageSize > 0 ? (safePage - 1) * pageSize : 0;
                const endIndex = pageSize > 0 ? Math.min(startIndex + pageSize, totalFiltered) : totalFiltered;
                const displayedQuestions = filteredQuestions.slice(startIndex, endIndex);

                const goToPage = (p: number) => {
                  const target = Math.min(Math.max(1, p), totalPages);
                  setPreviewPage(target);
                  const modal = document.getElementById(containerId);
                  if (modal) modal.scrollTo({ top: 0, behavior: 'smooth' });
                };

                const getPageNumbers = () => {
                  if (totalPages <= 7) {
                    return Array.from({ length: totalPages }, (_, i) => i + 1);
                  }
                  const pages: (number | string)[] = [];
                  pages.push(1);
                  if (safePage > 3) pages.push('...');
                  const start = Math.max(2, safePage - 1);
                  const end = Math.min(totalPages - 1, safePage + 1);
                  for (let i = start; i <= end; i++) {
                    if (!pages.includes(i)) pages.push(i);
                  }
                  if (safePage < totalPages - 2) pages.push('...');
                  if (!pages.includes(totalPages)) pages.push(totalPages);
                  return pages;
                };

                const renderPaginationBar = (pos: 'top' | 'bottom') => (
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '10px',
                      padding: '10px 14px',
                      background: '#f8fafc',
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      marginBottom: pos === 'top' ? '14px' : '0px',
                      marginTop: pos === 'bottom' ? '14px' : '0px'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                      <div style={{ fontSize: '0.8rem', color: '#334155', fontWeight: 600 }}>
                        प्रदर्शित: <span style={{ color: '#1e40af', fontWeight: 700 }}>प्रश्न {totalFiltered > 0 ? startIndex + 1 : 0} से {endIndex}</span> (कुल <span style={{ fontWeight: 700 }}>{totalFiltered}</span>)
                        {pageSize > 0 && totalPages > 1 && (
                          <span style={{ color: '#64748b', marginLeft: '6px' }}>• पेज {safePage} / {totalPages}</span>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <label style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>प्रति पेज:</label>
                        <select
                          value={previewPageSize}
                          onChange={(e) => {
                            setPreviewPageSize(Number(e.target.value));
                            setPreviewPage(1);
                          }}
                          style={{
                            padding: '4px 8px',
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            fontSize: '0.78rem',
                            fontWeight: 600,
                            color: '#1e293b',
                            background: '#ffffff',
                            cursor: 'pointer'
                          }}
                        >
                          <option value={10}>10 प्रश्न</option>
                          <option value={20}>20 प्रश्न</option>
                          <option value={25}>25 प्रश्न</option>
                          <option value={50}>50 प्रश्न</option>
                          <option value={0}>सभी (All {totalFiltered})</option>
                        </select>
                      </div>
                    </div>

                    {pageSize > 0 && totalPages > 1 && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          disabled={safePage === 1}
                          onClick={() => goToPage(1)}
                          title="पहला पेज"
                          style={{
                            padding: '4px 8px',
                            borderRadius: '5px',
                            border: '1px solid #cbd5e1',
                            background: safePage === 1 ? '#f1f5f9' : '#ffffff',
                            color: safePage === 1 ? '#94a3b8' : '#334155',
                            cursor: safePage === 1 ? 'not-allowed' : 'pointer',
                            fontSize: '0.75rem',
                            fontWeight: 600
                          }}
                        >
                          « First
                        </button>
                        <button
                          type="button"
                          disabled={safePage === 1}
                          onClick={() => goToPage(safePage - 1)}
                          title="पिछला पेज"
                          style={{
                            padding: '4px 9px',
                            borderRadius: '5px',
                            border: '1px solid #cbd5e1',
                            background: safePage === 1 ? '#f1f5f9' : '#ffffff',
                            color: safePage === 1 ? '#94a3b8' : '#334155',
                            cursor: safePage === 1 ? 'not-allowed' : 'pointer',
                            fontSize: '0.75rem',
                            fontWeight: 600
                          }}
                        >
                          ‹ Prev
                        </button>

                        {getPageNumbers().map((pn, idx) => {
                          if (pn === '...') {
                            return (
                              <span key={`dots-${idx}`} style={{ padding: '2px 5px', color: '#94a3b8', fontSize: '0.75rem' }}>
                                ...
                              </span>
                            );
                          }
                          const pageNum = Number(pn);
                          const isActive = pageNum === safePage;
                          return (
                            <button
                              key={pageNum}
                              type="button"
                              onClick={() => goToPage(pageNum)}
                              style={{
                                minWidth: '28px',
                                height: '28px',
                                padding: '0 6px',
                                borderRadius: '5px',
                                border: isActive ? '2px solid #2563eb' : '1px solid #cbd5e1',
                                background: isActive ? '#eff6ff' : '#ffffff',
                                color: isActive ? '#1e40af' : '#334155',
                                fontWeight: isActive ? 800 : 600,
                                fontSize: '0.78rem',
                                cursor: 'pointer'
                              }}
                            >
                              {pageNum}
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          disabled={safePage === totalPages}
                          onClick={() => goToPage(safePage + 1)}
                          title="अगला पेज"
                          style={{
                            padding: '4px 9px',
                            borderRadius: '5px',
                            border: '1px solid #cbd5e1',
                            background: safePage === totalPages ? '#f1f5f9' : '#ffffff',
                            color: safePage === totalPages ? '#94a3b8' : '#334155',
                            cursor: safePage === totalPages ? 'not-allowed' : 'pointer',
                            fontSize: '0.75rem',
                            fontWeight: 600
                          }}
                        >
                          Next ›
                        </button>
                        <button
                          type="button"
                          disabled={safePage === totalPages}
                          onClick={() => goToPage(totalPages)}
                          title="अंतिम पेज"
                          style={{
                            padding: '4px 8px',
                            borderRadius: '5px',
                            border: '1px solid #cbd5e1',
                            background: safePage === totalPages ? '#f1f5f9' : '#ffffff',
                            color: safePage === totalPages ? '#94a3b8' : '#334155',
                            cursor: safePage === totalPages ? 'not-allowed' : 'pointer',
                            fontSize: '0.75rem',
                            fontWeight: 600
                          }}
                        >
                          Last »
                        </button>
                      </div>
                    )}
                  </div>
                );

                return (
                  <div>
                    {renderPaginationBar('top')}
                    {displayedQuestions.map((q: any, pIdx: number) => {
                      const displayNum = startIndex + pIdx + 1;
                      const previewQ = resolvedPattern.requireFifthOptionForSkip ? ensureFifthOptionOnQuestion(q, resolvedPattern) : q;
                      const normCorrect = String(previewQ.correct_answer || '').trim().toUpperCase();
                      const qImagesArr = Array.isArray(previewQ.images) && previewQ.images.length > 0 ? previewQ.images : (previewQ.image ? [previewQ.image] : []);
                      const sImagesArr = Array.isArray(previewQ.explanation_images) && previewQ.explanation_images.length > 0 ? previewQ.explanation_images : (previewQ.explanation_image ? [previewQ.explanation_image] : []);

                      return (
                        <div
                          id={`${prefixKey}-q-preview-${displayNum}`}
                          key={`${q.id || displayNum}-${pIdx}`}
                          style={{ padding: '14px', marginBottom: '12px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '0.85rem' }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                            <span style={{ fontWeight: 800, color: '#1e40af', fontSize: '0.92rem' }}>
                              प्रश्न {q.id || displayNum}. {q.topic && <span style={{ color: '#475569', fontSize: '0.8rem', fontWeight: 600 }}>[{q.topic}]</span>}
                            </span>
                            <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                              {qImagesArr.length > 0 && (
                                <span style={{ fontSize: '0.72rem', background: '#e0f2fe', color: '#0369a1', padding: '2px 8px', borderRadius: '4px', fontWeight: 700 }}>
                                  📷 प्रश्न चित्र ({qImagesArr.length})
                                </span>
                              )}
                              {sImagesArr.length > 0 && (
                                <span style={{ fontSize: '0.72rem', background: '#fef3c7', color: '#92400e', padding: '2px 8px', borderRadius: '4px', fontWeight: 700 }}>
                                  💡 समाधान चित्र ({sImagesArr.length})
                                </span>
                              )}
                              <span style={{ fontSize: '0.78rem', background: '#dcfce7', color: '#166534', padding: '3px 10px', borderRadius: '4px', fontWeight: 800 }}>
                                सही उत्तर: ({normCorrect})
                              </span>
                            </div>
                          </div>
                          <div style={{ fontWeight: 600, color: '#0f172a', marginBottom: '10px', whiteSpace: 'pre-line', lineHeight: 1.6 }}>
                            {q.question}
                          </div>
                          {qImagesArr.map((imgSrc: string, imgI: number) => (
                            <div key={imgI} style={{ margin: '10px 0', textAlign: 'center' }}>
                              <img
                                src={imgSrc}
                                alt={`Q ${q.id || displayNum} diagram ${imgI + 1}`}
                                style={{ maxHeight: '240px', maxWidth: '100%', borderRadius: '6px', border: '1px solid #cbd5e1', boxShadow: '0 2px 6px rgba(0,0,0,0.05)' }}
                              />
                            </div>
                          ))}
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px', fontSize: '0.82rem', color: '#334155', marginBottom: '10px' }}>
                            {Object.entries(previewQ.options || {}).map(([key, val]) => {
                              if (!val && val !== 0) return null;
                              const isRight = key.trim().toUpperCase() === normCorrect;
                              const isSkipOpt = isOptionSafeSkip(key, resolvedPattern);
                              return (
                                <span
                                  key={key}
                                  style={{
                                    padding: '6px 10px',
                                    borderRadius: '6px',
                                    background: isRight ? '#dcfce7' : (isSkipOpt ? '#f0f9ff' : '#ffffff'),
                                    border: `1px ${isSkipOpt && !isRight ? 'dashed #38bdf8' : `solid ${isRight ? '#86efac' : '#e2e8f0'}`}`,
                                    fontWeight: isRight ? 700 : (isSkipOpt ? 600 : 400),
                                    color: isRight ? '#166534' : (isSkipOpt ? '#075985' : 'inherit'),
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '6px'
                                  }}
                                >
                                  <span><strong>({key})</strong> {renderPreviewOptionValue(val)}</span>
                                  {isSkipOpt && !isRight && (
                                    <span style={{ fontSize: '0.68rem', background: '#e0f2fe', color: '#0369a1', padding: '1px 6px', borderRadius: '999px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                      0 अंक • अनुत्तरित
                                    </span>
                                  )}
                                </span>
                              );
                            })}
                          </div>
                          {sImagesArr.map((imgSrc: string, imgI: number) => (
                            <div key={imgI} style={{ margin: '10px 0', textAlign: 'center' }}>
                              <img
                                src={imgSrc}
                                alt={`Sol ${q.id || displayNum} diagram ${imgI + 1}`}
                                style={{ maxHeight: '240px', maxWidth: '100%', borderRadius: '6px', border: '1px solid #cbd5e1', boxShadow: '0 2px 6px rgba(0,0,0,0.05)' }}
                              />
                            </div>
                          ))}
                          <div style={{ fontSize: '0.82rem', color: '#166534', background: '#f0fdf4', padding: '8px 12px', borderRadius: '6px', borderLeft: '3px solid #16a34a', lineHeight: 1.5, whiteSpace: 'pre-line' }}>
                            <strong>💡 व्याख्या / Solution:</strong> {q.solution}
                          </div>
                        </div>
                      );
                    })}
                    {renderPaginationBar('bottom')}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function QuizFifthOptionSettings({
  form,
  setForm,
  isMobile,
  defaultNeg = 0.25,
  defaultMarks = 1
}: any) {
  const curMarks =
    form.marksPerQuestion !== '' && form.marksPerQuestion !== undefined && !Number.isNaN(Number(form.marksPerQuestion))
      ? Number(form.marksPerQuestion)
      : defaultMarks;
  const curNeg =
    form.negativeMarks !== '' && form.negativeMarks !== undefined && !Number.isNaN(Number(form.negativeMarks))
      ? Math.abs(Number(form.negativeMarks))
      : defaultNeg;
  const requireRule = Boolean(form.requireFifthOptionForSkip);
  const optionCount = Number(form.optionCount) === 5 || requireRule ? 5 : 4;
  const skipKey = String(form.unattemptedOption || DEFAULT_FIFTH_OPTION_KEY).trim().toUpperCase() || DEFAULT_FIFTH_OPTION_KEY;
  const skipLabel = form.unattemptedOptionLabel ?? DEFAULT_FIFTH_OPTION_LABEL;
  const blankNegValue =
    form.unattemptedNegativeMarks === '' || form.unattemptedNegativeMarks === undefined || form.unattemptedNegativeMarks === null
      ? curNeg
      : Math.abs(Number(form.unattemptedNegativeMarks));
  const correctECount = requireRule ? countQuestionsWithCorrectOption(form.questions, skipKey) : 0;

  return (
    <div style={{ background: '#fff7ed', border: '1.5px solid #fdba74', borderRadius: '10px', padding: '14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '10px' }}>
        <div>
          <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#9a3412', textTransform: 'uppercase' }}>
            🧩 4 / 5 Option Pattern &amp; BPSC 5th-Option Rule
          </div>
          <div style={{ fontSize: '0.75rem', color: '#c2410c', marginTop: '2px' }}>
            5 विकल्प (A–E) चुनें या &quot;5वां विकल्प नहीं चुनने पर नेगेटिव मार्किंग&quot; नियम चालू करें।
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          <button
            type="button"
            onClick={() =>
              setForm(prev => ({
                ...prev,
                optionCount: 4,
                requireFifthOptionForSkip: false
              }))
            }
            style={{
              padding: '5px 10px',
              borderRadius: '6px',
              fontSize: '0.74rem',
              fontWeight: 700,
              cursor: 'pointer',
              border: optionCount === 4 && !requireRule ? '1.5px solid #475569' : '1px solid #cbd5e1',
              background: optionCount === 4 && !requireRule ? '#334155' : '#ffffff',
              color: optionCount === 4 && !requireRule ? '#ffffff' : '#334155'
            }}
          >
            4-Option (A–D)
          </button>
          <button
            type="button"
            onClick={() =>
              setForm(prev => ({
                ...prev,
                optionCount: 5,
                requireFifthOptionForSkip: false
              }))
            }
            style={{
              padding: '5px 10px',
              borderRadius: '6px',
              fontSize: '0.74rem',
              fontWeight: 700,
              cursor: 'pointer',
              border: optionCount === 5 && !requireRule ? '1.5px solid #1d4ed8' : '1px solid #cbd5e1',
              background: optionCount === 5 && !requireRule ? '#1d4ed8' : '#ffffff',
              color: optionCount === 5 && !requireRule ? '#ffffff' : '#1e3a8a'
            }}
          >
            5-Option (A–E Normal)
          </button>
          <button
            type="button"
            onClick={() =>
              setForm(prev => ({
                ...prev,
                optionCount: 5,
                requireFifthOptionForSkip: true,
                unattemptedOption: prev.unattemptedOption || DEFAULT_FIFTH_OPTION_KEY,
                unattemptedOptionLabel: prev.unattemptedOptionLabel || DEFAULT_FIFTH_OPTION_LABEL,
                unattemptedNegativeMarks:
                  prev.unattemptedNegativeMarks === '' || prev.unattemptedNegativeMarks === undefined || prev.unattemptedNegativeMarks === null
                    ? curNeg
                    : prev.unattemptedNegativeMarks
              }))
            }
            style={{
              padding: '5px 10px',
              borderRadius: '6px',
              fontSize: '0.74rem',
              fontWeight: 700,
              cursor: 'pointer',
              border: requireRule ? '1.5px solid #c2410c' : '1px solid #fb923c',
              background: requireRule ? '#ea580c' : '#ffffff',
              color: requireRule ? '#ffffff' : '#c2410c'
            }}
          >
            BPSC 5th-Opt (E = अनुत्तरित)
          </button>
        </div>
      </div>

      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.84rem', fontWeight: 700, color: '#7c2d12', marginBottom: requireRule ? '12px' : '0px' }}>
        <input
          type="checkbox"
          checked={requireRule}
          onChange={(e) => {
            const checked = e.target.checked;
            setForm(prev => ({
              ...prev,
              optionCount: checked ? 5 : prev.optionCount,
              requireFifthOptionForSkip: checked,
              unattemptedOption: prev.unattemptedOption || DEFAULT_FIFTH_OPTION_KEY,
              unattemptedOptionLabel: prev.unattemptedOptionLabel || DEFAULT_FIFTH_OPTION_LABEL,
              unattemptedNegativeMarks:
                checked && (prev.unattemptedNegativeMarks === '' || prev.unattemptedNegativeMarks === undefined || prev.unattemptedNegativeMarks === null)
                  ? curNeg
                  : prev.unattemptedNegativeMarks
            }));
          }}
          style={{ width: '16px', height: '16px', cursor: 'pointer' }}
        />
        <span>5वां विकल्प ({skipKey}) अनिवार्य करें — यदि छात्र प्रश्न का उत्तर नहीं जानता तो {skipKey} चुने (0 अंक), बिना {skipKey} छोड़े तो नेगेटिव मार्किंग लगेगी।</span>
      </label>

      {requireRule && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '110px 1fr 220px', gap: '12px', alignItems: 'end' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 700, color: '#9a3412', marginBottom: '4px', textTransform: 'uppercase' }}>
                Option Key
              </label>
              <input
                type="text"
                maxLength={1}
                value={skipKey}
                onChange={(e) => {
                  const v = e.target.value.toUpperCase().replace(/[^A-E]/g, '') || DEFAULT_FIFTH_OPTION_KEY;
                  setForm(prev => ({ ...prev, unattemptedOption: v }));
                }}
                style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #fdba74', fontSize: '0.9rem', fontWeight: 800, textAlign: 'center', background: '#ffffff', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 700, color: '#9a3412', marginBottom: '4px', textTransform: 'uppercase' }}>
                5th Option Label (JSON में E खाली होने पर यही दिखेगा)
              </label>
              <input
                type="text"
                value={skipLabel}
                onChange={(e) => setForm(prev => ({ ...prev, unattemptedOptionLabel: e.target.value }))}
                placeholder={DEFAULT_FIFTH_OPTION_LABEL}
                style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #fdba74', fontSize: '0.88rem', fontWeight: 600, background: '#ffffff', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                <label style={{ fontSize: '0.73rem', fontWeight: 700, color: '#9a3412', textTransform: 'uppercase' }}>
                  No-{skipKey} / Blank Penalty
                </label>
                <button
                  type="button"
                  onClick={() => setForm(prev => ({ ...prev, unattemptedNegativeMarks: curNeg }))}
                  style={{ fontSize: '0.68rem', padding: '1px 6px', borderRadius: '4px', border: '1px solid #fb923c', background: '#ffffff', color: '#c2410c', fontWeight: 700, cursor: 'pointer' }}
                >
                  Same (-{formatQuizMark(curNeg)})
                </button>
              </div>
              <input
                type="number"
                min="0"
                max="10"
                step="any"
                value={form.unattemptedNegativeMarks === '' || form.unattemptedNegativeMarks === undefined ? '' : form.unattemptedNegativeMarks}
                placeholder={String(curNeg)}
                onChange={(e) => {
                  const val = e.target.value;
                  setForm(prev => ({ ...prev, unattemptedNegativeMarks: val === '' ? '' : Math.max(0, Number(val)) }));
                }}
                style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', border: '1px solid #fdba74', fontSize: '0.9rem', fontWeight: 700, background: '#ffffff', boxSizing: 'border-box' }}
              />
            </div>
          </div>

          <div style={{ marginTop: '10px', padding: '8px 10px', borderRadius: '6px', background: '#ffffff', border: '1px solid #fed7aa', fontSize: '0.77rem', fontWeight: 700, color: '#7c2d12', lineHeight: 1.45 }}>
            📌 सक्रिय नियम: A–D सही = <span style={{ color: '#16a34a' }}>+{formatQuizMark(curMarks)}</span> | A–D गलत = <span style={{ color: '#dc2626' }}>-{formatQuizMark(curNeg)}</span> | विकल्प {skipKey} चुना = <span style={{ color: '#0284c7' }}>0 अंक (सेफ़ स्किप)</span> | बिना {skipKey} खाली छोड़ा = <span style={{ color: '#ea580c' }}>-{formatQuizMark(blankNegValue)}</span>
          </div>

          {correctECount > 0 && (
            <div style={{ marginTop: '8px', padding: '8px 10px', borderRadius: '6px', background: '#fef2f2', border: '1px solid #fca5a5', fontSize: '0.77rem', fontWeight: 700, color: '#991b1b', lineHeight: 1.45 }}>
              ⚠️ ध्यान दें: आपके <strong>{correctECount}</strong> प्रश्नों का सही उत्तर विकल्प <strong>({skipKey})</strong> है (जैसे &quot;इनमें से कोई नहीं / एक से अधिक&quot;)। यदि विकल्प {skipKey} &quot;अनुत्तरित प्रश्न&quot; के लिए है, तो सही उत्तर {skipKey} नहीं होना चाहिए — वरना ऊपर <strong>&quot;5-Option (A–E Normal)&quot;</strong> चुनें।
            </div>
          )}
        </>
      )}
    </div>
  );
}

function CustomExamFiltersManager({
  examFilters,
  onAdd,
  onRemove,
  onReset,
  saving,
  accentColor = '#059669'
}: any) {
  const [inputValue, setInputValue] = useState('');

  const handleSubmitAdd = async () => {
    const clean = normalizeExamName(inputValue);
    if (!clean) return;
    const ok = await onAdd(clean);
    if (ok) setInputValue('');
  };

  return (
    <div
      style={{
        background: '#ffffff',
        border: '1.5px solid #cbd5e1',
        borderRadius: '14px',
        padding: '16px 20px',
        marginBottom: '22px',
        boxShadow: '0 2px 6px rgba(0,0,0,0.03)'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
        <div>
          <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#0f172a' }}>
            🏷️ Custom Exam Filters (PYQ, Test Series &amp; Quiz)
          </div>
          <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '2px' }}>
            यहाँ से नया Exam जोड़ें या हटाएँ — यह Filter Bar <strong>PYQ</strong>, <strong>Test Series</strong> और <strong>Quiz</strong> तीनों पेज पर लाइव दिखेगा।
          </div>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={onReset}
          style={{
            padding: '5px 10px',
            borderRadius: '6px',
            border: '1px solid #cbd5e1',
            background: '#f8fafc',
            color: '#475569',
            fontSize: '0.75rem',
            fontWeight: 600,
            cursor: saving ? 'not-allowed' : 'pointer'
          }}
        >
          Reset Defaults
        </button>
      </div>

      {/* Add new custom exam input */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
        <input
          type="text"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSubmitAdd();
            }
          }}
          placeholder="नया Exam नाम लिखें (e.g. BPSC TRE, Bihar Daroga, UPPSC, CTET)..."
          style={{
            flex: '1 1 260px',
            padding: '9px 12px',
            borderRadius: '8px',
            border: '1.5px solid #cbd5e1',
            fontSize: '0.88rem',
            outline: 'none',
            boxSizing: 'border-box'
          }}
        />
        <button
          type="button"
          disabled={saving || !inputValue.trim()}
          onClick={handleSubmitAdd}
          style={{
            padding: '9px 16px',
            borderRadius: '8px',
            border: 'none',
            background: saving || !inputValue.trim() ? '#94a3b8' : accentColor,
            color: '#ffffff',
            fontSize: '0.85rem',
            fontWeight: 700,
            cursor: saving || !inputValue.trim() ? 'not-allowed' : 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            whiteSpace: 'nowrap'
          }}
        >
          <Plus size={15} />
          <span>{saving ? 'Saving...' : 'Add Custom Exam'}</span>
        </button>
      </div>

      {/* Active Pills with delete */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
          EXAM:
        </span>
        <span
          style={{
            padding: '5px 12px',
            borderRadius: '20px',
            background: accentColor,
            color: '#ffffff',
            fontSize: '0.78rem',
            fontWeight: 700
          }}
        >
          ALL
        </span>
        {(examFilters || []).map((examName) => (
          <span
            key={examName}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '5px 10px 5px 12px',
              borderRadius: '20px',
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              color: '#1e293b',
              fontSize: '0.78rem',
              fontWeight: 700
            }}
          >
            <span>{examName}</span>
            <button
              type="button"
              disabled={saving}
              title={`Remove ${examName}`}
              onClick={() => onRemove(examName)}
              style={{
                border: 'none',
                background: '#e2e8f0',
                color: '#475569',
                borderRadius: '50%',
                width: '18px',
                height: '18px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: saving ? 'not-allowed' : 'pointer',
                padding: 0,
                fontSize: '0.72rem',
                lineHeight: 1
              }}
            >
              ×
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

export default function AdminDashboardPage({
  jobs,
  onAddJob,
  onDeleteJob,
  categories = [],
  onSaveCategories,
  breakingNews = [],
  onSaveBreakingNews,
  featuredCards = null,
  onSaveFeaturedCards,
  onBack,
  onLogout,
  syncStatus = 'synced',
  lastSyncedAt = '',
  syncError = '',
  pendingCount = 0,
  onSyncNow,
  onDeepSync
}: any = {}) {
  const [activeSection, setActiveSection] = useState('dashboard');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCat, setFilterCat] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'published' | 'draft'
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState('20'); // '10' | '15' | '20' | '50' | '100' | '200' | '500' | 'all'
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [editingJobId, setEditingJobId] = useState(null);
  const editingJobIdRef = useRef(null);
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [isSavingJob, setIsSavingJob] = useState(false);
  const isSavingJobRef = useRef(false);
  const [importUrl, setImportUrl] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [isCustomBadge, setIsCustomBadge] = useState(false);

  // Sarkari Guide Import state
  const [sgUrl, setSgUrl] = useState('');
  const [sgTitle, setSgTitle] = useState('');
  const [sgCategory, setSgCategory] = useState('Latest Job');
  const [sgImporting, setSgImporting] = useState(false);
  const [sgLog, setSgLog] = useState([]);
  const customBadgeInputRef = useRef(null);
  const imageFileInputRef = useRef(null);

  // Reset pagination to page 1 whenever search, filter, or itemsPerPage changes
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCurrentPage(1);
  }, [searchTerm, filterCat, statusFilter, itemsPerPage]);

  // Mobile responsive state
  const [isMobile, setIsMobile] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const [showMetadata, setShowMetadata] = useState(true);
  const [isFullscreenPreview, setIsFullscreenPreview] = useState(false);
  const [textColor, setTextColor] = useState('#000000');
  const [highlightColor, setHighlightColor] = useState('#fef08a');

  // Dynamic Categories Management State
  const [localCategories, setLocalCategories] = useState(categories || []);

  useEffect(() => {
    setLocalCategories(categories || []);
  }, [categories]);

  const [showCategoryForm, setShowCategoryForm] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [categoryForm, setCategoryForm] = useState({
    name: '',
    subtitle: '',
    slug: '',
    order: 0,
    seoTitle: '',
    seoDescription: ''
  });

  // Dynamic Breaking News Management State
  const [localBreakingNews, setLocalBreakingNews] = useState(breakingNews || []);

  useEffect(() => {
    setLocalBreakingNews(breakingNews || []);
  }, [breakingNews]);

  const [showNewsForm, setShowNewsForm] = useState(false);
  const [editingNews, setEditingNews] = useState(null);
  const [newsForm, setNewsForm] = useState({
    category: 'Latest Job',
    message: '',
    link: '',
    expiry: '',
    priority: 0,
    active: true
  });

  // ── Current Affairs / Quiz Management State ──
  const [currentAffairsList, setCurrentAffairsList] = useState([]);
  const [caLoading, setCaLoading] = useState(false);
  const [caSaving, setCaSaving] = useState(false);
  const [showCaForm, setShowCaForm] = useState(false);
  const [editingCaId, setEditingCaId] = useState(null);
  const [caSearch, setCaSearch] = useState('');
  const [caExamFilter, setCaExamFilter] = useState('ALL');
  const [caAlert, setCaAlert] = useState(null);
  const [caJsonFileStats, setCaJsonFileStats] = useState(null);
  const [showCaJsonPreviewModal, setShowCaJsonPreviewModal] = useState(false);
  const [caPreviewTab, setCaPreviewTab] = useState<'all' | 'diagrams'>('all');
  const [caPreviewSearch, setCaPreviewSearch] = useState('');
  const [caPreviewPage, setCaPreviewPage] = useState<number>(1);
  const [caPreviewPageSize, setCaPreviewPageSize] = useState<number>(10);
  const [caForm, setCaForm] = useState({
    title: '',
    exam: '',
    postDate: '',
    category: 'Daily Current Affairs',
    slug: '',
    description: '',
    durationMinutes: 30,
    marksPerQuestion: 1,
    negativeMarks: 0.25,
    optionCount: 4,
    requireFifthOptionForSkip: false,
    unattemptedOption: DEFAULT_FIFTH_OPTION_KEY,
    unattemptedOptionLabel: DEFAULT_FIFTH_OPTION_LABEL,
    unattemptedNegativeMarks: '',
    totalQuestions: 50,
    content: '',
    questions: [],
    topicsSummary: {},
    status: 'Published'
  });

  useEffect(() => {
    let active = true;
    let unsubscribe = null;
    try {
      const cached = localStorage.getItem('careerdiary_ca');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) setCurrentAffairsList(parsed);
      }
    } catch (_) {}
    fetchCurrentAffairsOnce(true).then(initial => {
      if (active && Array.isArray(initial) && initial.length > 0) {
        setCurrentAffairsList(initial);
        try { localStorage.setItem('careerdiary_ca', JSON.stringify(initial)); } catch (_) {}
      }
    }).catch(() => {});

    try {
      unsubscribe = subscribeToCurrentAffairs((posts) => {
        if (active && Array.isArray(posts)) {
          setCurrentAffairsList(posts);
          try { localStorage.setItem('careerdiary_ca', JSON.stringify(posts)); } catch (_) {}
        }
      });
    } catch (_) {}

    return () => {
      active = false;
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, []);

  // ── PYQ (Previous Year Questions) Management State ──
  const [pyqList, setPyqList] = useState([]);
  const [pyqLoading, setPyqLoading] = useState(false);
  const [pyqSaving, setPyqSaving] = useState(false);
  const [showPyqForm, setShowPyqForm] = useState(false);
  const [editingPyqId, setEditingPyqId] = useState(null);
  const [pyqSearch, setPyqSearch] = useState('');
  const [pyqExamFilter, setPyqExamFilter] = useState('ALL');
  const [pyqAlert, setPyqAlert] = useState(null);
  const [pyqJsonFileStats, setPyqJsonFileStats] = useState(null);
  const [showPyqJsonPreviewModal, setShowPyqJsonPreviewModal] = useState(false);
  const [pyqPreviewTab, setPyqPreviewTab] = useState<'all' | 'diagrams'>('all');
  const [pyqPreviewSearch, setPyqPreviewSearch] = useState('');
  const [pyqPreviewPage, setPyqPreviewPage] = useState<number>(1);
  const [pyqPreviewPageSize, setPyqPreviewPageSize] = useState<number>(10);
  const [pyqForm, setPyqForm] = useState({
    title: '',
    exam: 'BSSC CGL',
    year: '2024',
    shift: 'Shift 1',
    postDate: '',
    category: 'PYQ',
    slug: '',
    description: '',
    durationMinutes: 60,
    marksPerQuestion: 1,
    negativeMarks: 0.25,
    optionCount: 4,
    requireFifthOptionForSkip: false,
    unattemptedOption: DEFAULT_FIFTH_OPTION_KEY,
    unattemptedOptionLabel: DEFAULT_FIFTH_OPTION_LABEL,
    unattemptedNegativeMarks: '',
    totalQuestions: 50,
    content: '',
    questions: [],
    topicsSummary: {},
    status: 'Published'
  });

  useEffect(() => {
    let active = true;
    let unsubscribe = null;
    try {
      const cached = localStorage.getItem('careerdiary_pyq');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) setPyqList(parsed);
      }
    } catch (_) {}
    fetchPyqOnce(true).then(initial => {
      if (active && Array.isArray(initial) && initial.length > 0) {
        setPyqList(initial);
        try { localStorage.setItem('careerdiary_pyq', JSON.stringify(initial)); } catch (_) {}
      }
    }).catch(() => {});

    try {
      unsubscribe = subscribeToPyq((posts) => {
        if (active && Array.isArray(posts)) {
          setPyqList(posts);
          try { localStorage.setItem('careerdiary_pyq', JSON.stringify(posts)); } catch (_) {}
        }
      });
    } catch (_) {}

    return () => {
      active = false;
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, []);

  // ── Test Series & Mock Tests Management State ──
  const [testSeriesList, setTestSeriesList] = useState([]);
  const [tsLoading, setTsLoading] = useState(false);
  const [tsSaving, setTsSaving] = useState(false);
  const [showTsForm, setShowTsForm] = useState(false);
  const [editingTsId, setEditingTsId] = useState(null);
  const [tsSearch, setTsSearch] = useState('');
  const [tsExamFilter, setTsExamFilter] = useState('ALL');
  const [tsAlert, setTsAlert] = useState(null);
  const [tsJsonFileStats, setTsJsonFileStats] = useState(null);
  const [showTsJsonPreviewModal, setShowTsJsonPreviewModal] = useState(false);
  const [tsPreviewTab, setTsPreviewTab] = useState<'all' | 'diagrams'>('all');
  const [tsPreviewSearch, setTsPreviewSearch] = useState('');
  const [tsPreviewPage, setTsPreviewPage] = useState<number>(1);
  const [tsPreviewPageSize, setTsPreviewPageSize] = useState<number>(10);
  const [tsForm, setTsForm] = useState({
    title: '',
    exam: 'BSSC CGL',
    set: 'Set 1',
    category: 'BIHAR GOVT EXAMS',
    postDate: '',
    slug: '',
    description: '',
    durationMinutes: 135,
    marksPerQuestion: 4,
    negativeMarks: 1,
    optionCount: 4,
    requireFifthOptionForSkip: false,
    unattemptedOption: DEFAULT_FIFTH_OPTION_KEY,
    unattemptedOptionLabel: DEFAULT_FIFTH_OPTION_LABEL,
    unattemptedNegativeMarks: '',
    totalQuestions: 150,
    content: '',
    questions: [],
    topicsSummary: {},
    status: 'Published'
  });

  useEffect(() => {
    let active = true;
    let unsubscribe = null;
    try {
      const cached = localStorage.getItem('careerdiary_test_series');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) setTestSeriesList(parsed);
      }
    } catch (_) {}
    fetchTestSeriesOnce(true).then(initial => {
      if (active && Array.isArray(initial) && initial.length > 0) {
        setTestSeriesList(initial);
        try { localStorage.setItem('careerdiary_test_series', JSON.stringify(initial)); } catch (_) {}
      }
    }).catch(() => {});

    try {
      unsubscribe = subscribeToTestSeries((posts) => {
        if (active && Array.isArray(posts)) {
          setTestSeriesList(posts);
          try { localStorage.setItem('careerdiary_test_series', JSON.stringify(posts)); } catch (_) {}
        }
      });
    } catch (_) {}

    return () => {
      active = false;
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, []);

  // ── Custom Exam Filter Pills (Shared across PYQ, Test Series & Quiz) ──
  const [examFilters, setExamFilters] = useState<string[]>([...DEFAULT_EXAM_FILTERS]);
  const [examFiltersSaving, setExamFiltersSaving] = useState(false);

  useEffect(() => {
    let active = true;
    let unsubscribe = null;
    fetchExamFiltersOnce(true).then(items => {
      const cleaned = parseExamFilterList(items);
      if (active && cleaned.length > 0) setExamFilters(cleaned);
    }).catch(() => {});

    try {
      unsubscribe = subscribeToExamFilters((items) => {
        const cleaned = parseExamFilterList(items);
        if (active && cleaned.length > 0) setExamFilters(cleaned);
      });
    } catch (_) {}

    return () => {
      active = false;
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, []);

  const handleAddCustomExamFilter = async (rawName) => {
    const clean = normalizeExamName(rawName);
    if (!clean || clean.toLowerCase() === 'all') return false;
    if (examFilters.some(e => e.toLowerCase() === clean.toLowerCase())) {
      showToast(`"${clean}" पहले से Exam Filter में मौजूद है।`, 'info');
      return false;
    }
    const nextList = [...examFilters, clean];
    setExamFiltersSaving(true);
    try {
      const res = await saveExamFiltersToFirestore(nextList);
      if (!res || !res.success) throw res?.error || new Error('Save failed');
      setExamFilters(res.items);
      showToast(`✅ "${clean}" Exam Filter में जुड़ गया — PYQ, Test Series और Quiz पर live!`, 'success');
      return true;
    } catch (err) {
      showToast('Exam save करने में error: ' + (err?.message || String(err)), 'error');
      return false;
    } finally {
      setExamFiltersSaving(false);
    }
  };

  const handleRemoveCustomExamFilter = async (targetName) => {
    const nextList = examFilters.filter(e => e.toLowerCase() !== String(targetName).toLowerCase());
    if (nextList.length === 0) {
      showToast('कम से कम 1 Exam Filter रहना जरूरी है।', 'info');
      return;
    }
    setExamFiltersSaving(true);
    try {
      const res = await saveExamFiltersToFirestore(nextList);
      if (!res || !res.success) throw res?.error || new Error('Save failed');
      setExamFilters(res.items);
      showToast(`"${targetName}" Exam Filter से हटा दिया गया।`, 'info');
    } catch (err) {
      showToast('Exam हटाने में error: ' + (err?.message || String(err)), 'error');
    } finally {
      setExamFiltersSaving(false);
    }
  };

  const handleResetExamFilters = async () => {
    setExamFiltersSaving(true);
    try {
      const res = await saveExamFiltersToFirestore([...DEFAULT_EXAM_FILTERS]);
      if (!res || !res.success) throw res?.error || new Error('Save failed');
      setExamFilters(res.items);
      showToast('Exam Filters default list पर reset हो गए।', 'success');
    } catch (err) {
      showToast('Reset error: ' + (err?.message || String(err)), 'error');
    } finally {
      setExamFiltersSaving(false);
    }
  };

  // ── Custom Test Series Exam Categories (Firestore + localStorage synced) ──
  const [customTsCategories, setCustomTsCategories] = useState<string[]>([]);
  const [showAddTsCategory, setShowAddTsCategory] = useState(false);
  const [newTsCategoryInput, setNewTsCategoryInput] = useState('');
  const [tsCategorySaving, setTsCategorySaving] = useState(false);

  useEffect(() => {
    let active = true;
    let unsubscribe = null;
    try {
      const cached = localStorage.getItem('careerdiary_ts_exam_categories');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) setCustomTsCategories(parsed);
      }
    } catch (_) {}

    fetchExamCategoriesOnce(true).then(items => {
      if (active && Array.isArray(items)) {
        setCustomTsCategories(items);
        try { localStorage.setItem('careerdiary_ts_exam_categories', JSON.stringify(items)); } catch (_) {}
      }
    }).catch(() => {});

    try {
      unsubscribe = subscribeToExamCategories((items) => {
        if (active && Array.isArray(items)) {
          setCustomTsCategories(items);
          try { localStorage.setItem('careerdiary_ts_exam_categories', JSON.stringify(items)); } catch (_) {}
        }
      });
    } catch (_) {}

    return () => {
      active = false;
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, []);

  const allTsCategoryOptions = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const push = (raw: any) => {
      const clean = String(raw || '').trim().replace(/\s+/g, ' ');
      if (!clean || clean === '__ADD_CUSTOM__') return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(clean);
    };
    DEFAULT_TS_EXAM_CATEGORIES.forEach(push);
    customTsCategories.forEach(push);
    (testSeriesList || []).forEach(item => push(item?.category));
    push(tsForm.category);
    return out;
  }, [customTsCategories, testSeriesList, tsForm.category]);

  const handleAddTsCategory = async () => {
    const clean = String(newTsCategoryInput || '').trim().replace(/\s+/g, ' ');
    if (!clean) {
      showToast('कृपया category का नाम लिखें (जैसे Constable, SI, NTPC)।', 'info');
      return;
    }
    const existing = allTsCategoryOptions.find(c => c.toLowerCase() === clean.toLowerCase());
    if (existing) {
      setTsForm(prev => ({ ...prev, category: existing }));
      setNewTsCategoryInput('');
      setShowAddTsCategory(false);
      showToast(`"${formatTsCategoryLabel(existing)}" पहले से मौजूद है — select कर दिया गया!`, 'info');
      return;
    }
    const nextList = [...customTsCategories, clean];
    setCustomTsCategories(nextList);
    setTsForm(prev => ({ ...prev, category: clean }));
    try { localStorage.setItem('careerdiary_ts_exam_categories', JSON.stringify(nextList)); } catch (_) {}
    setNewTsCategoryInput('');
    setTsCategorySaving(true);
    try {
      const res = await saveExamCategoriesToFirestore(nextList);
      if (res && res.success) {
        setCustomTsCategories(res.items);
        try { localStorage.setItem('careerdiary_ts_exam_categories', JSON.stringify(res.items)); } catch (_) {}
        showToast(`✅ "${clean}" category जुड़ गई और select हो गई!`, 'success');
      } else {
        showToast(`"${clean}" locally save हो गई (network slow — बाद में sync करें)।`, 'info');
      }
    } catch {
      showToast(`"${clean}" locally save हो गई (network slow)।`, 'info');
    } finally {
      setTsCategorySaving(false);
    }
  };

  const handleRemoveTsCategory = async (targetName: string) => {
    const nextList = customTsCategories.filter(c => c.toLowerCase() !== String(targetName).toLowerCase());
    setCustomTsCategories(nextList);
    try { localStorage.setItem('careerdiary_ts_exam_categories', JSON.stringify(nextList)); } catch (_) {}
    if (String(tsForm.category || '').toLowerCase() === String(targetName).toLowerCase()) {
      setTsForm(prev => ({ ...prev, category: 'BIHAR GOVT EXAMS' }));
    }
    setTsCategorySaving(true);
    try {
      const res = await saveExamCategoriesToFirestore(nextList);
      if (res && res.success) {
        setCustomTsCategories(res.items);
        try { localStorage.setItem('careerdiary_ts_exam_categories', JSON.stringify(res.items)); } catch (_) {}
      }
      showToast(`"${targetName}" category हटा दी गई।`, 'info');
    } catch {
      showToast('Category हटाने में network error आया।', 'error');
    } finally {
      setTsCategorySaving(false);
    }
  };

  // Search state for Latest Updates and Featured Posts manager sections
  const [latestSearchQuery, setLatestSearchQuery] = useState('');
  const [featuredSearchQuery, setFeaturedSearchQuery] = useState('');

  // Quick custom ticker item creation state
  const [customTickerTitle, setCustomTickerTitle] = useState('');
  const [customTickerLink, setCustomTickerLink] = useState('');
  const [customTickerCategory, setCustomTickerCategory] = useState('LATEST JOB');

  // Quick custom featured card creation state
  const [customFeaturedTitle, setCustomFeaturedTitle] = useState('');
  const [customFeaturedLink, setCustomFeaturedLink] = useState('');
  const [customFeaturedSlot, setCustomFeaturedSlot] = useState(0);

  // Quick custom top form creation state
  const [customTopFormTitle, setCustomTopFormTitle] = useState('');
  const [customTopFormLink, setCustomTopFormLink] = useState('');

  // External props synchronization handled by individual useEffects above

  // Handle window resize for mobile responsiveness
  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      if (!mobile) {
        setSidebarOpen(true); // always open on desktop
      } else {
        setSidebarOpen(false); // close sidebar when switching to mobile
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // In-App Toast State (Zero browser alert popups)
  const [toast, setToast] = useState(null);
  const showToast = (message, type = 'success') => setToast({ message, type });

  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(null), 3800);
      return () => clearTimeout(t);
    }
  }, [toast]);

  // In-App Custom Input Modal State (Zero browser prompt popups)
  const [insertModal, setInsertModal] = useState({
    isOpen: false,
    type: null, // 'link' | 'image' | 'video' | 'import'
    title: '',
    label: '',
    placeholder: '',
    value: '',
    text: '',
  });

  // Dedicated PDF & Table Link Row Modal State
  const [pdfModal, setPdfModal] = useState({
    isOpen: false,
    label: 'Download Official Notification',
    url: '',
    linkText: 'Click Here',
    fileName: '',
    fileSize: '',
    pdfData: '',
    isUploading: false,
    targetLinkKey: null,
    isNotificationLink: true,
  });
  const pdfFileInputRef = useRef(null);
  const savedSelectionRef = useRef(null);

  // Dedicated In-App Center Delete Confirmation Modal State (Zero browser confirm popups)
  const [deleteConfirmModal, setDeleteConfirmModal] = useState({
    isOpen: false,
    title: 'डिलीट करें?',
    itemName: '',
    warningText: '',
    errorText: '',
    onConfirm: null,
    isDeleting: false
  });

  const openDeleteConfirm = ({ title, itemName, warningText, onConfirm }) => {
    setDeleteConfirmModal({
      isOpen: true,
      title: title || 'डिलीट करें?',
      itemName: itemName || '',
      warningText: warningText || 'यह क्रिया पूर्ववत नहीं की जा सकती। डेटाबेस से तुरंत हटा दिया जाएगा।',
      errorText: '',
      onConfirm,
      isDeleting: false
    });
  };

  const handleExecuteDeleteConfirm = async () => {
    if (!deleteConfirmModal.onConfirm) return;
    const slowTimer = setTimeout(() => {
      setDeleteConfirmModal(prev =>
        prev.isDeleting
          ? { ...prev, warningText: 'धीमा नेटवर्क detected — डेटाबेस से सुरक्षित डिलीट हो रहा है, कृपया प्रतीक्षा करें...' }
          : prev
      );
    }, 4000);
    try {
      setDeleteConfirmModal(prev => ({ ...prev, isDeleting: true, errorText: '' }));
      await deleteConfirmModal.onConfirm();
      clearTimeout(slowTimer);
      setDeleteConfirmModal({
        isOpen: false,
        title: 'डिलीट करें?',
        itemName: '',
        warningText: '',
        errorText: '',
        onConfirm: null,
        isDeleting: false
      });
    } catch (err) {
      clearTimeout(slowTimer);
      console.error('Delete action failed:', err);
      const errMsg = err?.code
        ? `${err.code}: ${err.message || String(err)}`
        : (err?.message || String(err));
      showToast('Delete failed: ' + errMsg, 'error');
      setDeleteConfirmModal(prev => ({ ...prev, isDeleting: false, errorText: errMsg }));
    }
  };

  const matchesPrefixedDeleteTarget = (candidate, targetItem, prefix) => {
    if (!candidate || !targetItem) return false;
    const isPathLike = (v) => {
      const s = String(v || '');
      return s.includes('/') || s.includes('://');
    };
    const stripP = (v) => {
      const s = String(v || '').trim();
      return s.toLowerCase().startsWith(prefix.toLowerCase()) ? s.slice(prefix.length) : s;
    };
    const getIds = (obj) => [
      obj.id,
      obj.slug,
      obj.permalink && !isPathLike(obj.permalink) ? obj.permalink : ''
    ].filter(Boolean);
    const targetRawSet = new Set(
      getIds(targetItem).flatMap(v => [String(v).trim().toLowerCase(), stripP(v).toLowerCase()])
    );
    const targetSafeSet = new Set(
      getIds(targetItem).map(v => cleanJobId(stripP(v))).filter(Boolean)
    );
    for (const v of getIds(candidate)) {
      const raw = String(v).trim().toLowerCase();
      const stripped = stripP(v).toLowerCase();
      const safe = cleanJobId(stripped);
      if (targetRawSet.has(raw) || targetRawSet.has(stripped) || (safe && targetSafeSet.has(safe))) {
        return true;
      }
    }
    return false;
  };

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      savedSelectionRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    if (savedSelectionRef.current) {
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(savedSelectionRef.current);
    }
  };

  const visualEditorRef = useRef(null);
  const isVisualFocusedRef = useRef(false);

  const [activeTableState, setActiveTableState] = useState(null);
  const activeTableElementRef = useRef(null);
  const activeRowElementRef = useRef(null);
  const activeCellElementRef = useRef(null);

  const updateActiveTableInfo = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) {
      return;
    }
    let node = sel.anchorNode;
    if (!node) return;
    if (node.nodeType === Node.TEXT_NODE) {
      node = node.parentElement;
    }
    const td = node?.closest('td, th');
    const tr = node?.closest('tr');
    const table = node?.closest('table');

    if (table && visualEditorRef.current?.contains(table)) {
      activeTableElementRef.current = table;
      activeRowElementRef.current = tr || null;
      activeCellElementRef.current = td || null;
      setActiveTableState({
        hasTable: true,
        rowIndex: tr ? tr.rowIndex : 0,
        cellIndex: td ? td.cellIndex : 0,
        totalRows: table.rows.length,
        totalCols: tr ? tr.cells.length : (table.rows[0]?.cells.length || 0)
      });
    } else {
      activeTableElementRef.current = null;
      activeRowElementRef.current = null;
      activeCellElementRef.current = null;
      setActiveTableState(null);
    }
  };

  const set = (key, val) => {
    setForm(f => {
      const next = { ...f, [key]: val };
      if (key === 'applyUrl' && val) {
        next.importantLinks = { ...(next.importantLinks || {}), 'Apply Online': val };
      }
      if (key === 'notificationUrl' && val) {
        next.importantLinks = { ...(next.importantLinks || {}), 'Download Official Notification PDF': val };
      }
      if (key === 'officialUrl' && val) {
        next.importantLinks = { ...(next.importantLinks || {}), 'Official Website': val };
      }
      return next;
    });
  };

  const updateCustomLink = (oldKey, newKey, newUrl) => {
    setForm(prev => {
      const nextLinks = { ...(prev.importantLinks || {}) };
      if (oldKey && oldKey !== newKey) {
        delete nextLinks[oldKey];
      }
      if (newKey && newKey.trim()) {
        nextLinks[newKey.trim()] = newUrl;
      }
      const updates = { importantLinks: nextLinks };
      const kl = (newKey || '').toLowerCase();
      if (kl.includes('apply') && newUrl) updates.applyUrl = newUrl;
      if ((kl.includes('notif') || kl.includes('pdf')) && newUrl) updates.notificationUrl = newUrl;
      if ((kl.includes('official') || kl.includes('website')) && newUrl) updates.officialUrl = newUrl;
      return { ...prev, ...updates };
    });
  };

  const removeCustomLink = (keyToRemove) => {
    setForm(prev => {
      const nextLinks = { ...(prev.importantLinks || {}) };
      delete nextLinks[keyToRemove];
      return { ...prev, importantLinks: nextLinks };
    });
  };

  const addCustomLink = () => {
    setForm(prev => ({
      ...prev,
      importantLinks: {
        ...(prev.importantLinks || {}),
        [`Important Link ${Object.keys(prev.importantLinks || {}).length + 1}`]: ''
      }
    }));
  };

  const updateDate = (oldKey, newKey, val) => {
    setForm(prev => {
      const nextDates = { ...(prev.importantDates || {}) };
      if (oldKey && oldKey !== newKey) delete nextDates[oldKey];
      if (newKey && newKey.trim()) nextDates[newKey.trim()] = val;
      const updates = { importantDates: nextDates };
      const kl = (newKey || '').toLowerCase();
      if (kl.includes('start') || kl.includes('begin')) updates.appStart = val;
      if (kl.includes('last') || kl.includes('end') || kl.includes('closing')) updates.lastDate = val;
      if (kl.includes('exam')) updates.examDate = val;
      return { ...prev, ...updates };
    });
  };

  const removeDate = (key) => {
    setForm(prev => {
      const nextDates = { ...(prev.importantDates || {}) };
      delete nextDates[key];
      return { ...prev, importantDates: nextDates };
    });
  };

  const addDate = () => {
    setForm(prev => ({
      ...prev,
      importantDates: {
        ...(prev.importantDates || {}),
        [`Date ${Object.keys(prev.importantDates || {}).length + 1}`]: ''
      }
    }));
  };

  const updateFee = (oldKey, newKey, val) => {
    setForm(prev => {
      const nextFees = { ...(prev.applicationFee || {}) };
      if (oldKey && oldKey !== newKey) delete nextFees[oldKey];
      if (newKey && newKey.trim()) nextFees[newKey.trim()] = val;
      const updates = { applicationFee: nextFees };
      const kl = (newKey || '').toLowerCase();
      if (kl.includes('gen') || kl.includes('obc') || kl.includes('ur')) updates.feeGen = val;
      if (kl.includes('sc') || kl.includes('st')) updates.feeSc = val;
      return { ...prev, ...updates };
    });
  };

  const removeFee = (key) => {
    setForm(prev => {
      const nextFees = { ...(prev.applicationFee || {}) };
      delete nextFees[key];
      return { ...prev, applicationFee: nextFees };
    });
  };

  const addFee = () => {
    setForm(prev => ({
      ...prev,
      applicationFee: {
        ...(prev.applicationFee || {}),
        [`Category ${Object.keys(prev.applicationFee || {}).length + 1}`]: ''
      }
    }));
  };

  const updateAge = (oldKey, newKey, val) => {
    setForm(prev => {
      const nextAge = { ...(prev.ageLimit || {}) };
      if (oldKey && oldKey !== newKey) delete nextAge[oldKey];
      if (newKey && newKey.trim()) nextAge[newKey.trim()] = val;
      const updates = { ageLimit: nextAge };
      const kl = (newKey || '').toLowerCase();
      if (kl.includes('min')) updates.minAge = val;
      if (kl.includes('max')) updates.maxAge = val;
      return { ...prev, ...updates };
    });
  };

  const removeAge = (key) => {
    setForm(prev => {
      const nextAge = { ...(prev.ageLimit || {}) };
      delete nextAge[key];
      return { ...prev, ageLimit: nextAge };
    });
  };

  const addAge = () => {
    setForm(prev => ({
      ...prev,
      ageLimit: {
        ...(prev.ageLimit || {}),
        [`Rule ${Object.keys(prev.ageLimit || {}).length + 1}`]: ''
      }
    }));
  };

  // Keep Visual Editor in sync when HTML source changes from left editor
  useEffect(() => {
    if (visualEditorRef.current && !isVisualFocusedRef.current) {
      if (visualEditorRef.current.innerHTML !== (form.content || '')) {
        visualEditorRef.current.innerHTML = form.content || '';
      }
    }
  }, [form.content]);

  const stats = useMemo(() => ({
    total: jobs.length,
    jobs: jobs.filter(j => (j.category || '').toUpperCase().includes('JOB')).length,
    admitCards: jobs.filter(j => (j.category || '').toUpperCase().includes('ADMIT')).length,
    results: jobs.filter(j => (j.category || '').toUpperCase().includes('RESULT')).length,
    admissions: jobs.filter(j => (j.category || '').toUpperCase().includes('ADMISSION')).length,
  }), [jobs]);

  const formatCategory = (cat) => {
    if (!cat) return 'Latest Jobs';
    const c = String(cat).toUpperCase();
    if (c.includes('JOB')) return 'Latest Jobs';
    if (c.includes('ADMIT')) return 'Admit Card';
    if (c.includes('RESULT')) return 'Results';
    if (c.includes('ANSWER')) return 'Answer Key';
    if (c.includes('SYLLABUS')) return 'Syllabus';
    if (c.includes('ADMISSION')) return 'Admission';
    if (c.includes('CERTIFICATE')) return 'Certificate';
    if (c.includes('IMPORTANT')) return 'Important';
    return cat;
  };

  const formatDate = (job) => {
    if (job.postDate) {
      const d = new Date(job.postDate);
      if (!isNaN(d.getTime())) {
        return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
      }
      return job.postDate;
    }
    if (job.updatedAt) {
      const d = new Date(job.updatedAt);
      if (!isNaN(d.getTime())) {
        return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
      }
    }
    if (job.lastDate) return job.lastDate;
    return '8/31/2026';
  };

  const publishedCount = useMemo(() => jobs.filter(j => j && j.status !== 'Draft' && j.status !== 'draft').length, [jobs]);
  const draftCount = useMemo(() => jobs.filter(j => j && (j.status === 'Draft' || j.status === 'draft')).length, [jobs]);

  const filteredJobs = useMemo(() => {
    const filtered = jobs.filter(j => {
      if (!j || !j.title) return false;
      const isDraft = j.status === 'Draft' || j.status === 'draft';
      const matchStatus = statusFilter === 'all'
        ? true
        : statusFilter === 'draft'
          ? isDraft
          : !isDraft;
      let matchCat = false;
      if (filterCat === 'all') {
        matchCat = true;
      } else {
        const jobCat = (j.category || '').toUpperCase().trim();
        const targetCat = filterCat.toUpperCase().trim();
        if (targetCat === 'RESULT & ANSWER KEY') {
          matchCat = jobCat === 'RESULT & ANSWER KEY';
        } else if (targetCat.includes('JOB')) {
          matchCat = jobCat.includes('JOB');
        } else if (targetCat.includes('ADMIT')) {
          matchCat = jobCat.includes('ADMIT');
        } else if (targetCat.includes('RESULT')) {
          matchCat = jobCat.includes('RESULT');
        } else if (targetCat.includes('ANSWER')) {
          matchCat = jobCat.includes('ANSWER');
        } else if (targetCat.includes('SYLLABUS')) {
          matchCat = jobCat.includes('SYLLABUS');
        } else if (targetCat.includes('ADMISSION')) {
          matchCat = jobCat.includes('ADMISSION');
        } else {
          matchCat = jobCat === targetCat || jobCat.includes(targetCat) || targetCat.includes(jobCat);
        }
      }
      const matchSearch = !searchTerm || j.title.toLowerCase().includes(searchTerm.toLowerCase());
      return matchStatus && matchCat && matchSearch;
    });

    return filtered.sort((a, b) => {
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;

      const orderA = Number(a.displayOrder) || Number(a.order) || 0;
      const orderB = Number(b.displayOrder) || Number(b.order) || 0;

      if (orderA > 0 && orderB > 0) {
        if (orderA !== orderB) return orderA - orderB;
      } else if (orderA > 0 && orderB === 0) {
        return -1;
      } else if (orderA === 0 && orderB > 0) {
        return 1;
      }

      const getTime = (j) => {
        if (j.updatedAt) {
          const t = new Date(j.updatedAt).getTime();
          if (!isNaN(t) && t > 0) return t;
        }
        if (j.postDate) {
          const t = new Date(j.postDate).getTime();
          if (!isNaN(t) && t > 0) return t;
        }
        return 0;
      };

      const timeA = getTime(a);
      const timeB = getTime(b);
      if (timeA !== timeB) {
        return timeB - timeA;
      }
      return 0;
    });
  }, [jobs, statusFilter, filterCat, searchTerm]);

  const handleStartNewPost = () => {
    setEditingJobId(null);
    editingJobIdRef.current = null;
    setForm({ ...EMPTY_FORM });
    setIsCustomBadge(false);
    if (visualEditorRef.current) {
      visualEditorRef.current.innerHTML = '';
    }
    setActiveSection('new-post');
  };

  const buildDefaultJobHtml = (job) => {
    if (!job) return '';
    if (job.content && typeof job.content === 'string' && job.content.trim().length > 30) {
      return job.content;
    }
    if (job.htmlContent && typeof job.htmlContent === 'string' && job.htmlContent.trim().length > 30) {
      return job.htmlContent;
    }

    const org = job.organization || 'Government Recruitment Board';
    const title = job.title || job.postName || 'Recruitment Notice';
    const vacancies = job.vacancies || job.totalPosts || 'Various Posts';
    const appStart = job.appStart || job.importantDates?.applyStart || job.importantDates?.['Online Apply Start Date'] || job.importantDates?.['Application Start'] || 'As per notification';
    const appLast = job.lastDate || job.appLast || job.importantDates?.lastDate || job.importantDates?.['Last Date For Apply'] || job.importantDates?.['Last Date to Apply'] || 'As per notification';
    const feeLast = job.importantDates?.feeLastDate || job.importantDates?.['Last Date For Fee Payment'] || job.appLast || '';
    const examDate = job.examDate || job.importantDates?.examDate || job.importantDates?.['Exam Date'] || 'As per schedule';
    const feeGen = job.feeGen || job.applicationFee?.General || job.applicationFee?.['General / OBC / EWS'] || job.applicationFee?.['For General / OBC'] || '₹ 100/-';
    const feeSc = job.feeSc || job.applicationFee?.['SC / ST'] || job.applicationFee?.['For SC/ ST/ Female'] || '₹ 0/-';
    const minAge = job.minAge || job.ageLimit?.minimum || job.ageLimit?.['Minimum Age'] || '18 Years';
    const maxAge = job.maxAge || job.ageLimit?.maximum || job.ageLimit?.['Maximum Age'] || '37 Years';
    const qual = job.qualification || job.eligibility?.education || 'Candidates must check official notification for qualification criteria.';
    
    const applyUrl = job.applyUrl || job.importantLinks?.['Apply Online'] || job.importantLinks?.['Apply Online Link'] || '#';
    const notifUrl = job.notificationUrl || job.importantLinks?.['Download Official Notification PDF'] || job.importantLinks?.['Download Notification'] || '#';
    const officialUrl = job.officialUrl || job.importantLinks?.['Official Website'] || '#';

    return `
<table border="1" cellpadding="8" cellspacing="0" style="width:100%; border-collapse:collapse; margin-bottom:20px; font-family:sans-serif; border:1px solid #cbd5e1;">
  <tbody>
    <tr style="background-color:#ef35bf; color:#ffffff; font-weight:bold; text-align:center;">
      <td colspan="2" style="font-size:1.1rem; padding:12px;">
        ${org} : ${title}<br>
        <span style="font-size:0.9rem; font-weight:normal;">Short Details of Notification</span>
      </td>
    </tr>
    <tr>
      <td style="text-align:center; font-weight:bold; width:50%;">
        <a href="${officialUrl}" target="_blank" rel="noopener noreferrer" style="color:#0000ff; font-weight:bold;">${org} Official Website</a>
      </td>
      <td style="text-align:center; font-weight:bold;">
        Total Vacancies: <span style="color:#008000;">${vacancies}</span>
      </td>
    </tr>
  </tbody>
</table>

<table border="1" cellpadding="8" cellspacing="0" style="width:100%; border-collapse:collapse; margin-bottom:20px; font-family:sans-serif; border:1px solid #cbd5e1;">
  <tbody>
    <tr style="background-color:#1e7fe8; color:#ffffff; font-weight:bold; text-align:center;">
      <td colspan="2" style="font-size:1rem; padding:10px;">Important Dates & Application Fee</td>
    </tr>
    <tr>
      <td style="vertical-align:top; width:50%; padding:12px;">
        <div style="background-color:#f1f5f9; padding:6px; font-weight:bold; color:#0f172a; margin-bottom:8px; border-radius:4px;">Important Dates</div>
        <ul style="margin:0; padding-left:18px; line-height:1.8;">
          <li>⚫ <strong>Application Start :</strong> ${appStart}</li>
          <li>⚫ <strong>Last Date to Apply :</strong> <span style="color:#ff0000; font-weight:bold;">${appLast}</span></li>
          ${feeLast ? `<li>⚫ <strong>Fee Payment Last Date :</strong> ${feeLast}</li>` : ''}
          <li>⚫ <strong>Exam Date :</strong> ${examDate}</li>
        </ul>
      </td>
      <td style="vertical-align:top; width:50%; padding:12px;">
        <div style="background-color:#f1f5f9; padding:6px; font-weight:bold; color:#0f172a; margin-bottom:8px; border-radius:4px;">Application Fee</div>
        <ul style="margin:0; padding-left:18px; line-height:1.8;">
          <li>⚫ <strong>General / OBC / EWS :</strong> ${feeGen}</li>
          <li>⚫ <strong>SC / ST / PH :</strong> ${feeSc}</li>
          <li>⚫ <strong>Payment Mode :</strong> Online (Debit/Credit Card, Net Banking, UPI)</li>
        </ul>
      </td>
    </tr>
  </tbody>
</table>

<table border="1" cellpadding="8" cellspacing="0" style="width:100%; border-collapse:collapse; margin-bottom:20px; font-family:sans-serif; border:1px solid #cbd5e1;">
  <tbody>
    <tr style="background-color:#006b00; color:#ffffff; font-weight:bold; text-align:center;">
      <td colSpan="2" style="font-size:1rem; padding:10px;">Age Limit & Qualification Details</td>
    </tr>
    <tr>
      <td style="text-align:center; width:50%; padding:10px;"><strong>Minimum Age :</strong> ${minAge}</td>
      <td style="text-align:center; width:50%; padding:10px;"><strong>Maximum Age :</strong> ${maxAge}</td>
    </tr>
    <tr>
      <td colspan="2" style="padding:12px;"><strong>Educational Qualification :</strong> ${qual}</td>
    </tr>
  </tbody>
</table>

<table border="1" cellpadding="8" cellspacing="0" style="width:100%; border-collapse:collapse; margin-bottom:20px; font-family:sans-serif; border:1px solid #cbd5e1;">
  <tbody>
    <tr style="background-color:#a80000; color:#ffffff; font-weight:bold; text-align:center;">
      <td colSpan="2" style="font-size:1rem; padding:10px;">Some Useful Important Links</td>
    </tr>
    <tr>
      <td style="font-weight:bold; width:40%; text-align:center; padding:8px;">Apply Online</td>
      <td style="text-align:center; padding:8px;"><a href="${applyUrl}" target="_blank" rel="noopener noreferrer" style="color:#0000ff; font-weight:bold;">Click Here</a></td>
    </tr>
    <tr>
      <td style="font-weight:bold; text-align:center; padding:8px;">Download Official Notification</td>
      <td style="text-align:center; padding:8px;"><a href="${notifUrl}" target="_blank" rel="noopener noreferrer" style="color:#0000ff; font-weight:bold;">Click Here</a></td>
    </tr>
    <tr>
      <td style="font-weight:bold; text-align:center; padding:8px;">Official Website</td>
      <td style="text-align:center; padding:8px;"><a href="${officialUrl}" target="_blank" rel="noopener noreferrer" style="color:#0000ff; font-weight:bold;">Click Here</a></td>
    </tr>
    <tr>
      <td style="font-weight:bold; text-align:center; padding:8px;">Join Telegram Channel</td>
      <td style="text-align:center; padding:8px;"><a href="https://t.me/careerdiary" target="_blank" rel="noopener noreferrer" style="color:#0088cc; font-weight:bold;">Click Here</a></td>
    </tr>
    <tr>
      <td style="font-weight:bold; text-align:center; padding:8px;">Join WhatsApp Channel</td>
      <td style="text-align:center; padding:8px;"><a href="https://whatsapp.com/channel/0029Va4bvoj6rsQxfA1Pzx2u" target="_blank" rel="noopener noreferrer" style="color:#25d366; font-weight:bold;">Click Here</a></td>
    </tr>
  </tbody>
</table>
    `.trim();
  };

  const handleEditJob = (job) => {
    if (!job) return;
    setEditingJobId(job.id);
    editingJobIdRef.current = job.id;

    // If post came from fast summary cache (content stripped), hydrate full HTML from Firestore in background
    const hasRealContent = Boolean(job.content && job.content.trim());
    if (!hasRealContent && job.id) {
      const targetId = cleanJobId(job.id || job.slug || '');
      if (targetId) {
        showToast('पोस्ट का पूरा डेटा लोड हो रहा है...', 'info');
        fetchFirestoreJobById(targetId, 'jobs', true).then((fullDoc) => {
          if (!fullDoc || editingJobIdRef.current !== job.id) return;
          const hydratedHtml = autoLinkSocialChannels(
            fullDoc.content && fullDoc.content.trim() ? fullDoc.content : buildDefaultJobHtml({ ...job, ...fullDoc })
          );
          const rawLinks = sanitizeMetaRecord(fullDoc.importantLinks || fullDoc.important_links || {});
          const quick = extractQuickUrlsFromContent(hydratedHtml, rawLinks);
          const merged = sanitizeMetaRecord({
            ...rawLinks,
            ...quick.links,
            'Join Telegram Channel': rawLinks['Join Telegram Channel'] || CAREER_DIARY_TELEGRAM,
            'Join WhatsApp Channel': rawLinks['Join WhatsApp Channel'] || CAREER_DIARY_WHATSAPP,
          });
          setForm(prev => ({
            ...prev,
            content: hydratedHtml,
            description: fullDoc.description || fullDoc.uniqueDescription || prev.description,
            seoTitle: fullDoc.seoTitle || prev.seoTitle,
            seoKeywords: fullDoc.seoKeywords || prev.seoKeywords,
            seoDescription: fullDoc.seoDescription || prev.seoDescription,
            applyUrl: fullDoc.applyUrl || quick.applyUrl || prev.applyUrl,
            notificationUrl: fullDoc.notificationUrl || quick.notificationUrl || prev.notificationUrl,
            officialUrl: fullDoc.officialUrl || quick.officialUrl || prev.officialUrl,
            importantLinks: Object.keys(merged).length > 0 ? merged : prev.importantLinks,
            importantDates: fullDoc.importantDates || prev.importantDates,
          }));
        }).catch(() => {});
      }
    }

    const initialHtml = autoLinkSocialChannels(hasRealContent ? job.content : buildDefaultJobHtml(job));

    const rawJobLinks = sanitizeMetaRecord(job.importantLinks || job.important_links || {});
    const quickUrls = extractQuickUrlsFromContent(initialHtml, rawJobLinks);

    const mergedLinks = sanitizeMetaRecord({
      ...rawJobLinks,
      ...quickUrls.links,
      'Join Telegram Channel': rawJobLinks['Join Telegram Channel'] || CAREER_DIARY_TELEGRAM,
      'Join WhatsApp Channel': rawJobLinks['Join WhatsApp Channel'] || CAREER_DIARY_WHATSAPP,
    });

    const finalApply = job.applyUrl || quickUrls.applyUrl || '';
    const finalNotif = job.notificationUrl || quickUrls.notificationUrl || '';
    const finalOfficial = job.officialUrl || quickUrls.officialUrl || '';

    setForm({
      title: job.title || '',
      postDate: job.postDate || '',
      postUpdateDate: job.postUpdateDate || new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }),
      category: job.category || 'LATEST JOB',
      secondaryCategories: Array.isArray(job.secondaryCategories)
        ? job.secondaryCategories
        : (Array.isArray(job.additionalCategories) ? job.additionalCategories : (job.category === 'RESULT & ANSWER KEY' ? ['RESULT', 'ANSWER KEY'] : [])),
      status: job.status || 'Published',
      organization: job.organization || '',
      vacancies: job.vacancies || job.totalPosts || '',
      totalPosts: job.totalPosts || job.vacancies || '',
      displayOrder: job.displayOrder ?? 0,
      featured: Boolean(job.featured || job.isFeatured),
      isFeatured: Boolean(job.featured || job.isFeatured),
      isLatestUpdate: Boolean(job.isLatestUpdate || job.isLatest),
      isBreakingNews: Boolean(job.isBreakingNews),
      featuredOrder: (typeof job.featuredSlot === 'number' && Number.isFinite(job.featuredSlot))
        ? job.featuredSlot
        : (job.featuredOrder !== null && job.featuredOrder !== undefined && Number.isFinite(Number(job.featuredOrder))
            ? Number(job.featuredOrder)
            : 0),
      latestOrder: job.latestOrder ?? 0,
      slug: job.id || '',
      lastDate: job.lastDate || job.appLast || '',
      appStart: job.appStart || '',
      examDate: job.examDate || '',
      badge: job.badge !== undefined ? job.badge : 'New!',
      bannerColor: job.bannerColor || 'pink',
      description: job.description || job.uniqueDescription || job.shortInfo || '',
      content: initialHtml,
      seoTitle: job.seoTitle || job.title || '',
      seoKeywords: job.seoKeywords || '',
      seoDescription: job.seoDescription || job.description || '',
      applyUrl: finalApply,
      notificationUrl: finalNotif,
      notificationPdfData: job.notificationPdfData || job.pdfData || job.officialPdfData || '',
      officialUrl: finalOfficial,
      feeGen: job.feeGen || job.applicationFee?.General || '',
      feeSc: job.feeSc || job.applicationFee?.['SC / ST'] || '',
      minAge: job.minAge || job.ageLimit?.['Minimum Age'] || '',
      maxAge: job.maxAge || job.ageLimit?.['Maximum Age'] || '',
      qualification: job.qualification || '',
      state: job.state || 'All India',
      importantLinks: mergedLinks,
      importantDates: sanitizeMetaRecord(job.importantDates || job.important_dates || {}),
      applicationFee: sanitizeMetaRecord(job.applicationFee || job.application_fee || {}),
      ageLimit: sanitizeMetaRecord(job.ageLimit || job.age_limits || {}),
      selectionProcess: job.selectionProcess || [],
      howToFill: job.howToFill || [],
      faqImage: job.faqImage || job.postImage || job.bannerImage || '',
      faqImageLink: job.faqImageLink || '',
      faqImageCaption: job.faqImageCaption || '',
      postImage: job.faqImage || job.postImage || job.bannerImage || '',
      bannerImage: job.faqImage || job.postImage || job.bannerImage || '',
    });

    const STANDARD_BADGES = ['New!', 'Out', 'START', 'Link Active', 'Last Date', 'Answer Key', 'Admit Card', 'Result', 'Extended', 'None', ''];
    setIsCustomBadge(Boolean(job.badge && !STANDARD_BADGES.includes(job.badge)));

    if (visualEditorRef.current) {
      visualEditorRef.current.innerHTML = initialHtml;
    }
    setActiveSection('new-post');
    showToast(`✏️ Loaded "${job.title}" for editing.`, 'info');
  };

  // Helper actions for Latest Updates & Featured Posts management
  const handleToggleLatestUpdate = (job) => {
    if (!job) return;
    const isCurrentlyLatest = Boolean(job.isLatestUpdate || job.isLatest);
    const updatedJob = {
      ...job,
      isLatestUpdate: !isCurrentlyLatest,
      isLatest: !isCurrentlyLatest,
      latestOrder: job.latestOrder ?? 0,
      updatedAt: new Date().toISOString(),
    };
    onAddJob(updatedJob);
    showToast(
      !isCurrentlyLatest
        ? '✦ Post added to Latest Update ticker!'
        : 'Removed post from Latest Update ticker.',
      !isCurrentlyLatest ? 'success' : 'info'
    );
  };

  const handleToggleTopForm = (job) => {
    if (!job) return;
    const updatedJob = {
      ...job,
      isTopForm: !job.isTopForm,
      updatedAt: new Date().toISOString(),
    };
    onAddJob(updatedJob);
    showToast(
      !job.isTopForm
        ? '✦ Post added to Top Online Forms!'
        : 'Removed post from Top Online Forms.',
      !job.isTopForm ? 'success' : 'info'
    );
  };

  const handleToggleFeatured = (job) => {
    if (!job) return;
    const isCurrentlyFeatured = Boolean(job.isFeatured || job.isTopCard || job.featured);
    const updatedJob = {
      ...job,
      featured: !isCurrentlyFeatured,
      isFeatured: !isCurrentlyFeatured,
      isTopCard: !isCurrentlyFeatured,
      featuredOrder: !isCurrentlyFeatured ? (Number.isFinite(Number(job.featuredOrder)) ? Number(job.featuredOrder) : 0) : null,
      featuredSlot: !isCurrentlyFeatured ? (typeof job.featuredSlot === 'number' ? job.featuredSlot : 0) : null,
      updatedAt: new Date().toISOString(),
    };
    onAddJob(updatedJob);
    showToast(
      !isCurrentlyFeatured
        ? '★ Post featured in Top Cards grid!'
        : 'Removed post from Featured Top Cards grid.',
      !isCurrentlyFeatured ? 'success' : 'info'
    );
  };

  const handleDirectEditPost = (job) => {
    handleEditJob(job);
    setActiveSection('new-post');
  };

  const handleAddCustomTickerItem = (e) => {
    e?.preventDefault();
    if (!customTickerTitle.trim()) {
      showToast('⚠️ Please enter a title for the custom ticker item!', 'error');
      return;
    }
    const rawLink = customTickerLink.trim();
    let slug = cleanSlug(rawLink || customTickerTitle);
    if (!slug) slug = `ticker-${Date.now()}`;

    const newTickerJob = {
      id: slug,
      slug: slug,
      title: customTickerTitle.trim(),
      link: rawLink || `/${slug}`,
      url: rawLink || `/${slug}`,
      category: customTickerCategory || 'LATEST JOB',
      status: 'Published',
      isLatestUpdate: true,
      isLatest: true,
      latestOrder: 0,
      postDate: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }),
      updatedAt: new Date().toISOString(),
    };

    onAddJob(newTickerJob);
    setCustomTickerTitle('');
    setCustomTickerLink('');
    showToast(`✦ Ticker item "${customTickerTitle.slice(0, 30)}..." added to Latest Update!`, 'success');
  };

  const handleAddCustomFeaturedCard = async (e) => {
    e?.preventDefault();
    if (!customFeaturedTitle.trim()) {
      showToast('⚠️ Please enter a title for the featured card!', 'error');
      return;
    }
    const rawLink = customFeaturedLink.trim();
    let slug = cleanSlug(rawLink || customFeaturedTitle);
    if (!slug) slug = `featured-${Date.now()}`;
    const rawTarget = Math.min(7, Math.max(0, Number(customFeaturedSlot) || 0));
    const targetSlot = rawTarget === TOP_FORM_SLOT_INDEX ? 0 : rawTarget;

    const newFeaturedJob = {
      id: slug,
      slug: slug,
      title: customFeaturedTitle.trim(),
      link: rawLink || `/${slug}`,
      url: rawLink || `/${slug}`,
      category: 'LATEST JOB',
      status: 'Published',
      featured: true,
      isFeatured: true,
      isTopCard: true,
      featuredOrder: targetSlot,
      featuredSlot: targetSlot,
      postDate: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }),
      updatedAt: new Date().toISOString(),
      _skipFeaturedSync: true,
    };

    const currentSlots = resolveFeaturedSlots(jobs, featuredCards, 8);
    const prevOccupant = currentSlots[targetSlot];
    const nextSlots = [...currentSlots];
    const newSafeId = cleanJobId(slug);

    if (
      prevOccupant &&
      !prevOccupant.isStatic &&
      cleanJobId(prevOccupant.id || prevOccupant.slug || '') !== newSafeId
    ) {
      const usedElsewhere = nextSlots.some(
        (s, idx) =>
          idx !== targetSlot &&
          s &&
          !s.isStatic &&
          cleanJobId(s.id || s.slug || '') === cleanJobId(prevOccupant.id || prevOccupant.slug || '')
      );
      if (!usedElsewhere) {
        await onAddJob({
          ...prevOccupant,
          featured: false,
          isFeatured: false,
          isTopCard: false,
          featuredOrder: null,
          featuredSlot: null,
          _skipFeaturedSync: true,
        });
      }
    }

    for (let i = 0; i < nextSlots.length; i++) {
      if (i !== targetSlot && nextSlots[i] && !nextSlots[i].isStatic && cleanJobId(nextSlots[i].id || nextSlots[i].slug || '') === newSafeId) {
        nextSlots[i] = null;
      }
    }
    nextSlots[targetSlot] = newFeaturedJob;

    await onAddJob(newFeaturedJob);
    if (typeof onSaveFeaturedCards === 'function') {
      await onSaveFeaturedCards(buildFeaturedSlotsPayload(nextSlots, 8));
    }
    setCustomFeaturedTitle('');
    setCustomFeaturedLink('');
    showToast(`★ Featured Card "${customFeaturedTitle.slice(0, 25)}..." assigned to Card Slot #${targetSlot + 1}!`, 'success');
  };

  const handleAddCustomTopForm = (e) => {
    e?.preventDefault();
    if (!customTopFormTitle.trim()) {
      showToast('⚠️ Please enter a title for the top form!', 'error');
      return;
    }
    const rawLink = customTopFormLink.trim();
    let slug = cleanSlug(rawLink || customTopFormTitle);
    if (!slug) slug = `topform-${Date.now()}`;

    const newTopFormJob = {
      id: slug,
      slug: slug,
      title: customTopFormTitle.trim(),
      link: rawLink || `/${slug}`,
      url: rawLink || `/${slug}`,
      category: 'LATEST JOB',
      status: 'Published',
      isTopForm: true,
      postDate: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }),
      updatedAt: new Date().toISOString(),
    };

    onAddJob(newTopFormJob);
    setCustomTopFormTitle('');
    setCustomTopFormLink('');
    showToast(`✦ Top Form "${customTopFormTitle.slice(0, 25)}..." added successfully!`, 'success');
  };

  const handleTogglePin = async (job) => {
    if (!job) return;
    const updatedJob = {
      ...job,
      pinned: !job.pinned
    };
    await onAddJob(updatedJob);
    showToast(`📌 Post "${job.title}" ${updatedJob.pinned ? 'pinned to top' : 'unpinned'}.`, 'success');
  };

  const handleDuplicateJob = async (job) => {
    if (!job) return;
    const newId = `${job.id || 'post'}-copy-${Date.now()}`;
    const duplicatedJob = {
      ...job,
      id: newId,
      title: `${job.title} (Copy)`,
      status: 'Draft',
      displayOrder: (job.displayOrder ?? 0) + 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await onAddJob(duplicatedJob);
    showToast(`📋 Post duplicated as Draft: "${duplicatedJob.title}"`, 'success');
  };

  // Group duplicate jobs by normalized title / slug
  const duplicateGroups = useMemo(() => {
    const normalize = s => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const map = new Map();
    jobs.forEach(job => {
      const key = normalize(job.title || job.id);
      if (!key) return;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(job);
    });
    const dupes = [];
    map.forEach(group => {
      if (group.length > 1) {
        dupes.push(group);
      }
    });
    return dupes;
  }, [jobs]);

  const handleCleanDuplicates = () => {
    let deletedCount = 0;
    duplicateGroups.forEach(group => {
      // Keep the cleanest ID (prefer ID without timestamp suffixes like -1234, or latest updated)
      const sorted = [...group].sort((a, b) => {
        const aHasSuffix = /-\d{4,}$/.test(a.id);
        const bHasSuffix = /-\d{4,}$/.test(b.id);
        if (aHasSuffix && !bHasSuffix) return 1;
        if (!aHasSuffix && bHasSuffix) return -1;
        return (b.updatedAt || '').localeCompare(a.updatedAt || '');
      });
      const keepId = sorted[0]?.id;
      const keepSafeId = cleanJobId(keepId || '');
      // Keep sorted[0], delete all other duplicates
      sorted.slice(1).forEach(dupe => {
        if (!dupe?.id) return;
        if (dupe.id === keepId || (keepSafeId && cleanJobId(dupe.id) === keepSafeId)) return;
        onDeleteJob(dupe.id, dupe);
        deletedCount++;
      });
    });
    showToast(`🧹 Removed ${deletedCount} duplicate post(s)! Kept 1 clean copy for each.`, 'success');
  };

  const slugPreview = cleanSlug(form.slug || form.title);

  // ── WYSIWYG Command Execution ──
  const execCmd = (cmd, val = null) => {
    if (visualEditorRef.current) {
      visualEditorRef.current.focus();
      document.execCommand(cmd, false, val);
      const updated = visualEditorRef.current.innerHTML;
      setForm(prev => ({ ...prev, content: updated }));
    }
  };

  const handleVisualInput = (e) => {
    const html = e.currentTarget.innerHTML;
    setForm(prev => ({ ...prev, content: html }));
  };

  const applyBackgroundColor = (color, wholeRow = false) => {
    if (!visualEditorRef.current) return;

    // 1. If applying to whole row
    if (wholeRow && activeRowElementRef.current && visualEditorRef.current.contains(activeRowElementRef.current)) {
      Array.from(activeRowElementRef.current.cells).forEach(c => {
        c.style.backgroundColor = color;
      });
      const updated = visualEditorRef.current.innerHTML;
      setForm(prev => ({ ...prev, content: updated }));
      showToast(`🎨 Row background changed to ${color}`, 'success');
      return;
    }

    // 2. If text selection exists in visual editor
    restoreSelection();
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      document.execCommand('styleWithCSS', false, true);
      document.execCommand('hiliteColor', false, color);
      const updated = visualEditorRef.current.innerHTML;
      setForm(prev => ({ ...prev, content: updated }));
      showToast(`🎨 Highlight color applied!`, 'success');
      return;
    }

    // 3. If an active table cell/header is selected
    if (activeCellElementRef.current && visualEditorRef.current.contains(activeCellElementRef.current)) {
      activeCellElementRef.current.style.backgroundColor = color;
      const updated = visualEditorRef.current.innerHTML;
      setForm(prev => ({ ...prev, content: updated }));
      showToast(`🎨 Cell background changed to ${color}`, 'success');
      return;
    }

    // 4. If cursor is inside any block element
    if (sel && sel.anchorNode) {
      let node = sel.anchorNode;
      if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
      const block = node?.closest('th, td, p, div, h1, h2, h3, h4, h5, li');
      if (block && visualEditorRef.current.contains(block)) {
        block.style.backgroundColor = color;
        const updated = visualEditorRef.current.innerHTML;
        setForm(prev => ({ ...prev, content: updated }));
        showToast(`🎨 Background color changed!`, 'success');
        return;
      }
    }

    execCmd('hiliteColor', color);
  };

  const applyTextColor = (color) => {
    if (!visualEditorRef.current) return;

    // 1. If text is selected in visual editor
    restoreSelection();
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      document.execCommand('styleWithCSS', false, true);
      document.execCommand('foreColor', false, color);
      try {
        const range = sel.getRangeAt(0);
        const container = range.commonAncestorContainer;
        const el = container.nodeType === Node.ELEMENT_NODE ? container : container.parentElement;
        if (el) {
          if (el.tagName === 'FONT') {
            el.setAttribute('color', color);
            el.style.color = color;
          }
          el.querySelectorAll?.('font').forEach(f => {
            f.setAttribute('color', color);
            f.style.color = color;
          });
        }
      } catch (err) {}
      const updated = visualEditorRef.current.innerHTML;
      setForm(prev => ({ ...prev, content: updated }));
      showToast(`🎨 Text color changed to ${color}`, 'success');
      return;
    }

    // 2. If active table cell/header is selected
    if (activeCellElementRef.current && visualEditorRef.current.contains(activeCellElementRef.current)) {
      activeCellElementRef.current.style.color = color;
      // Also update any nested font tags or child text spans
      activeCellElementRef.current.querySelectorAll('font').forEach(f => {
        f.setAttribute('color', color);
        f.style.color = color;
      });
      activeCellElementRef.current.querySelectorAll('span, p, strong, b, em, a').forEach(el => {
        el.style.color = color;
      });
      const updated = visualEditorRef.current.innerHTML;
      setForm(prev => ({ ...prev, content: updated }));
      showToast(`🎨 Cell text color changed to ${color}`, 'success');
      return;
    }

    // 3. If cursor is inside any block element
    if (sel && sel.anchorNode) {
      let node = sel.anchorNode;
      if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
      const block = node?.closest('th, td, p, div, h1, h2, h3, h4, h5, li');
      if (block && visualEditorRef.current.contains(block)) {
        block.style.color = color;
        block.querySelectorAll?.('font').forEach(f => {
          f.setAttribute('color', color);
          f.style.color = color;
        });
        const updated = visualEditorRef.current.innerHTML;
        setForm(prev => ({ ...prev, content: updated }));
        showToast(`🎨 Text color changed!`, 'success');
        return;
      }
    }

    execCmd('foreColor', color);
  };

  const applyHeaderTheme = (bgColor, textColor = '#ffffff') => {
    if (!visualEditorRef.current) return;

    if (activeRowElementRef.current && visualEditorRef.current.contains(activeRowElementRef.current)) {
      Array.from(activeRowElementRef.current.cells).forEach(cell => {
        cell.style.backgroundColor = bgColor;
        cell.style.color = textColor;
        cell.querySelectorAll('font').forEach(f => {
          f.setAttribute('color', textColor);
          f.style.color = textColor;
        });
        cell.querySelectorAll('span, p, strong, b, em, a').forEach(el => {
          el.style.color = textColor;
        });
      });
      const updated = visualEditorRef.current.innerHTML;
      setForm(prev => ({ ...prev, content: updated }));
      showToast(`🎨 Applied theme: ${bgColor}`, 'success');
      return;
    }

    if (activeCellElementRef.current && visualEditorRef.current.contains(activeCellElementRef.current)) {
      activeCellElementRef.current.style.backgroundColor = bgColor;
      activeCellElementRef.current.style.color = textColor;
      activeCellElementRef.current.querySelectorAll('font').forEach(f => {
        f.setAttribute('color', textColor);
        f.style.color = textColor;
      });
      activeCellElementRef.current.querySelectorAll('span, p, strong, b, em, a').forEach(el => {
        el.style.color = textColor;
      });
      const updated = visualEditorRef.current.innerHTML;
      setForm(prev => ({ ...prev, content: updated }));
      showToast(`🎨 Applied theme to cell`, 'success');
      return;
    }

    showToast('Click a table row or cell first to apply header style', 'info');
  };

  const handleInsertTable = () => {
    const tableHtml = `
      <table border="1" style="width: 100%; border-collapse: collapse; margin: 16px 0; border: 2px solid #000;">
        <thead>
          <tr>
            <th colspan="2" style="background-color: #ff0080; color: #fff; text-align: center; font-weight: bold; padding: 10px; font-size: 1.1rem;">
              Important Information Details
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="border: 1px solid #000; padding: 8px 12px; font-weight: bold; width: 45%;">Organization Name</td>
            <td style="border: 1px solid #000; padding: 8px 12px;">${form.organization || 'Govt Portal'}</td>
          </tr>
          <tr>
            <td style="border: 1px solid #000; padding: 8px 12px; font-weight: bold;">Application Start Date</td>
            <td style="border: 1px solid #000; padding: 8px 12px;">${form.appStart || 'Check Notice'}</td>
          </tr>
          <tr>
            <td style="border: 1px solid #000; padding: 8px 12px; font-weight: bold;">Last Date for Apply</td>
            <td style="border: 1px solid #000; padding: 8px 12px; color: #ff0000; font-weight: bold;">${form.lastDate || 'Check Notice'}</td>
          </tr>
        </tbody>
      </table><p></p>
    `;
    execCmd('insertHTML', tableHtml);
    setTimeout(updateActiveTableInfo, 50);
  };

  const handleAddRow = (position = 'below') => {
    let table = activeTableElementRef.current;
    let tr = activeRowElementRef.current;
    if (!table) {
      table = visualEditorRef.current?.querySelector('table');
    }
    if (!table) {
      showToast('⚠️ Please click inside a table to add a row.', 'info');
      return;
    }
    if (!tr) {
      tr = position === 'above' ? table.rows[0] : table.rows[table.rows.length - 1];
    }
    if (!tr) return;

    const tableText = (table.textContent || '').toLowerCase();
    const isLinksTable = tableText.includes('important link') || 
                         tableText.includes('useful link') || 
                         tableText.includes('some useful') || 
                         tableText.includes('click here');

    const numCols = tr.cells.length || (table.rows[0]?.cells.length) || 2;
    const newTr = document.createElement('tr');
    for (let i = 0; i < numCols; i++) {
      const td = document.createElement('td');
      td.style.border = '1px solid #000';
      td.style.padding = '8px 12px';
      td.style.fontSize = '0.9rem';
      if (isLinksTable && numCols === 2 && i === 1) {
        td.style.textAlign = 'center';
        td.innerHTML = '<a href="https://" target="_blank" rel="noopener noreferrer" style="color: #0000ff; font-weight: bold; text-decoration: underline;">Click Here</a>';
      } else {
        td.innerHTML = '&nbsp;';
      }
      newTr.appendChild(td);
    }

    if (position === 'above') {
      tr.parentNode.insertBefore(newTr, tr);
    } else {
      tr.parentNode.insertBefore(newTr, tr.nextSibling);
    }

    activeRowElementRef.current = newTr;
    activeCellElementRef.current = newTr.cells[0];
    const updated = visualEditorRef.current.innerHTML;
    setForm(prev => ({ ...prev, content: updated }));
    updateActiveTableInfo();
    showToast(`✅ Row added ${position}!`, 'success');
  };

  const handlePdfFileSelected = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      showToast('⚠️ Please select a valid PDF file (.pdf)', 'info');
      return;
    }

    const sizeInKb = (file.size / 1024).toFixed(1);
    const sizeInMb = (file.size / (1024 * 1024)).toFixed(2);

    if (file.size > 850 * 1024) {
      showToast(`⚠️ PDF size (${sizeInMb} MB) exceeds Firestore document limit (~800KB). Please use a Google Drive or direct web link.`, 'info');
    }

    const reader = new FileReader();
    reader.onload = () => {
      const base64Data = reader.result;
      const slugLink = form.slug ? `/api/post-pdf/${form.slug}` : base64Data;
      setPdfModal(prev => ({
        ...prev,
        pdfData: base64Data,
        fileName: file.name,
        fileSize: `${sizeInKb} KB`,
        url: prev.url || slugLink,
      }));
      showToast(`📄 PDF "${file.name}" (${sizeInKb} KB) loaded!`, 'success');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const openPdfModalForLink = (initialLabel = '', initialUrl = '', targetKey = null) => {
    let defaultLabel = initialLabel || '';
    if (!defaultLabel) {
      const sel = window.getSelection();
      const selText = sel ? sel.toString().trim() : '';
      if (selText && selText.length < 60) {
        defaultLabel = selText;
      } else {
        defaultLabel = 'Download Official Notification';
      }
    }

    let defaultUrl = initialUrl || '';
    const isNotif = defaultLabel.toLowerCase().includes('notif') || defaultLabel.toLowerCase().includes('pdf');
    if (!defaultUrl && isNotif) {
      defaultUrl = form.notificationUrl || (form.notificationPdfData ? `/api/post-pdf/${form.slug || 'download'}` : '');
    }

    setPdfModal({
      isOpen: true,
      label: defaultLabel,
      url: defaultUrl,
      linkText: 'Click Here',
      fileName: '',
      fileSize: '',
      pdfData: form.notificationPdfData || '',
      isUploading: false,
      targetLinkKey: targetKey,
      isNotificationLink: isNotif,
    });
  };

  const handleConfirmPdfRow = () => {
    const targetLabel = (pdfModal.label || 'Download Official Notification').trim();
    const linkText = (pdfModal.linkText || 'Click Here').trim();
    let finalUrl = (pdfModal.url || '').trim();

    if (!finalUrl && pdfModal.pdfData) {
      finalUrl = form.slug ? `/api/post-pdf/${form.slug}` : pdfModal.pdfData;
    }

    if (!finalUrl) {
      showToast('⚠️ Please upload a PDF file or enter a valid URL / Link.', 'info');
      return;
    }

    // 1. Update Form State & Important Links
    setForm(prev => {
      const nextLinks = { ...(prev.importantLinks || {}) };
      if (pdfModal.targetLinkKey && pdfModal.targetLinkKey !== targetLabel) {
        delete nextLinks[pdfModal.targetLinkKey];
      }
      nextLinks[targetLabel] = finalUrl;
      const updates = { importantLinks: nextLinks };
      if (pdfModal.isNotificationLink || targetLabel.toLowerCase().includes('notif') || targetLabel.toLowerCase().includes('pdf')) {
        updates.notificationUrl = finalUrl;
        if (pdfModal.pdfData) {
          updates.notificationPdfData = pdfModal.pdfData;
        }
      }
      return { ...prev, ...updates };
    });

    // 2. Insert or update into the visual editor table
    if (visualEditorRef.current) {
      let table = activeTableElementRef.current;
      if (!table) {
        const tables = visualEditorRef.current.querySelectorAll('table');
        if (tables && tables.length > 0) {
          for (const t of tables) {
            const txt = (t.textContent || '').toLowerCase();
            if (txt.includes('important link') || txt.includes('useful link') || txt.includes('some useful') || txt.includes('click here')) {
              table = t;
              break;
            }
          }
          if (!table) table = tables[tables.length - 1];
        }
      }

      // If no table exists at all, create a default Important Links table
      if (!table) {
        const tableHtml = `
<table border="1" cellpadding="8" cellspacing="0" style="width:100%; border-collapse:collapse; margin-bottom:20px; font-family:sans-serif; border:1px solid #cbd5e1;">
  <tbody>
    <tr style="background-color:#a80000; color:#ffffff; font-weight:bold; text-align:center;">
      <td colspan="2" style="font-size:1rem; padding:10px;">Some Useful Important Links</td>
    </tr>
    <tr>
      <td style="font-weight:bold; width:45%; text-align:center; padding:8px; border:1px solid #cbd5e1;">${targetLabel}</td>
      <td style="text-align:center; padding:8px; border:1px solid #cbd5e1;"><a href="${finalUrl}" target="_blank" rel="noopener noreferrer" style="color:#0000ff; font-weight:bold; text-decoration:underline;">${linkText}</a></td>
    </tr>
  </tbody>
</table>
        `.trim();
        execCmd('insertHTML', tableHtml);
      } else {
        // Search if a row with this label already exists
        let existingTr = null;
        for (const r of table.rows) {
          if (r.cells && r.cells.length >= 2) {
            const c0 = (r.cells[0].textContent || '').trim().toLowerCase();
            if (c0 === targetLabel.toLowerCase()) {
              existingTr = r;
              break;
            }
          }
        }

        if (existingTr) {
          existingTr.cells[1].innerHTML = `<a href="${finalUrl}" target="_blank" rel="noopener noreferrer" style="color: #0000ff; font-weight: bold; text-decoration: underline;">${linkText}</a>`;
          existingTr.cells[1].style.textAlign = 'center';
        } else {
          const newTr = document.createElement('tr');
          
          // Cell 1: Label
          const tdLabel = document.createElement('td');
          tdLabel.style.border = '1px solid #cbd5e1';
          tdLabel.style.padding = '8px 12px';
          tdLabel.style.fontSize = '0.9rem';
          tdLabel.style.fontWeight = 'bold';
          tdLabel.style.textAlign = 'center';
          tdLabel.style.width = '45%';
          tdLabel.innerHTML = targetLabel;
          newTr.appendChild(tdLabel);

          // Cell 2: Clickable Link
          const tdLink = document.createElement('td');
          tdLink.style.border = '1px solid #cbd5e1';
          tdLink.style.padding = '8px 12px';
          tdLink.style.fontSize = '0.9rem';
          tdLink.style.textAlign = 'center';
          tdLink.innerHTML = `<a href="${finalUrl}" target="_blank" rel="noopener noreferrer" style="color: #0000ff; font-weight: bold; text-decoration: underline;">${linkText}</a>`;
          newTr.appendChild(tdLink);

          let tr = activeRowElementRef.current;
          if (tr && tr.parentNode && tr.parentNode.parentNode === table) {
            tr.parentNode.insertBefore(newTr, tr.nextSibling);
          } else {
            const tbody = table.querySelector('tbody') || table;
            tbody.appendChild(newTr);
          }
          activeRowElementRef.current = newTr;
          activeCellElementRef.current = tdLabel;
        }

        const updated = visualEditorRef.current.innerHTML;
        setForm(prev => ({ ...prev, content: updated }));
        updateActiveTableInfo();
      }
    }

    setPdfModal(prev => ({ ...prev, isOpen: false }));
    showToast(`✅ "${targetLabel}" -> "${linkText}" link row saved successfully!`, 'success');
  };

  const handleAddLinkRow = () => {
    openPdfModalForLink();
  };

  const handleDeleteRow = () => {
    let table = activeTableElementRef.current;
    let tr = activeRowElementRef.current;
    if (!table) {
      table = visualEditorRef.current?.querySelector('table');
    }
    if (!table) {
      showToast('⚠️ Please click inside a table row to delete it.', 'info');
      return;
    }
    if (!tr) {
      tr = table.rows[table.rows.length - 1];
    }
    if (!tr) return;

    if (table.rows.length <= 1) {
      table.remove();
      activeTableElementRef.current = null;
      activeRowElementRef.current = null;
      activeCellElementRef.current = null;
      setActiveTableState(null);
      const updated = visualEditorRef.current.innerHTML;
      setForm(prev => ({ ...prev, content: updated }));
      showToast('🗑️ Table deleted (last row was removed).', 'info');
      return;
    }

    const nextRow = tr.nextElementSibling || tr.previousElementSibling;
    tr.remove();
    activeRowElementRef.current = nextRow;
    const updated = visualEditorRef.current.innerHTML;
    setForm(prev => ({ ...prev, content: updated }));
    updateActiveTableInfo();
    showToast('🗑️ Row deleted successfully!', 'success');
  };

  const handleAddColumn = (position = 'right') => {
    let table = activeTableElementRef.current;
    let cell = activeCellElementRef.current;
    if (!table) {
      table = visualEditorRef.current?.querySelector('table');
    }
    if (!table) {
      showToast('⚠️ Please click inside a table cell to add columns.', 'info');
      return;
    }
    const cellIdx = cell ? cell.cellIndex : (position === 'left' ? 0 : (table.rows[0]?.cells.length || 1) - 1);
    const targetIdx = position === 'left' ? cellIdx : cellIdx + 1;

    for (let i = 0; i < table.rows.length; i++) {
      const row = table.rows[i];
      const isHeaderRow = row.parentNode?.tagName === 'THEAD' || row.querySelector('th');
      const newCell = document.createElement(isHeaderRow && i === 0 ? 'th' : 'td');
      newCell.style.border = '1px solid #000';
      newCell.style.padding = '8px 12px';
      newCell.style.fontSize = '0.9rem';
      if (isHeaderRow && i === 0) {
        newCell.style.background = '#ff0080';
        newCell.style.color = '#fff';
        newCell.style.fontWeight = 'bold';
        newCell.innerHTML = 'Heading';
      } else {
        newCell.innerHTML = '&nbsp;';
      }
      if (targetIdx >= row.cells.length) {
        row.appendChild(newCell);
      } else {
        row.insertBefore(newCell, row.cells[targetIdx]);
      }
    }

    const updated = visualEditorRef.current.innerHTML;
    setForm(prev => ({ ...prev, content: updated }));
    updateActiveTableInfo();
    showToast(`✅ Column added ${position}!`, 'success');
  };

  const handleDeleteColumn = () => {
    let table = activeTableElementRef.current;
    let cell = activeCellElementRef.current;
    if (!table) {
      table = visualEditorRef.current?.querySelector('table');
    }
    if (!table) {
      showToast('⚠️ Please click inside a table column to delete it.', 'info');
      return;
    }
    const cellIdx = cell ? cell.cellIndex : ((table.rows[0]?.cells.length || 1) - 1);

    for (let i = 0; i < table.rows.length; i++) {
      const row = table.rows[i];
      if (row.cells.length > cellIdx) {
        row.deleteCell(cellIdx);
      }
    }

    if (table.rows[0] && table.rows[0].cells.length === 0) {
      table.remove();
      activeTableElementRef.current = null;
      activeRowElementRef.current = null;
      activeCellElementRef.current = null;
      setActiveTableState(null);
    }

    const updated = visualEditorRef.current.innerHTML;
    setForm(prev => ({ ...prev, content: updated }));
    updateActiveTableInfo();
    showToast('🗑️ Column deleted successfully!', 'success');
  };

  const handleSplitRow = () => {
    let table = activeTableElementRef.current;
    let tr = activeRowElementRef.current;
    if (!table) table = visualEditorRef.current?.querySelector('table');
    if (!tr || !table) {
      showToast('⚠️ Please click inside a row to split it.', 'info');
      return;
    }
    
    if (tr.cells.length === 1) {
      const currentCell = tr.cells[0];
      currentCell.removeAttribute('colspan');
      const newCell = document.createElement(currentCell.tagName === 'TH' ? 'th' : 'td');
      newCell.style.border = '1px solid #000';
      newCell.style.padding = '8px 12px';
      newCell.style.fontSize = '0.9rem';
      newCell.innerHTML = '&nbsp;';
      tr.appendChild(newCell);
      
      const updated = visualEditorRef.current.innerHTML;
      setForm(prev => ({ ...prev, content: updated }));
      updateActiveTableInfo();
      showToast('✅ Row split into 2 columns!', 'success');
    } else {
      showToast('⚠️ Row already has multiple columns.', 'info');
    }
  };

  const handleMergeRow = () => {
    let table = activeTableElementRef.current;
    let tr = activeRowElementRef.current;
    if (!table) table = visualEditorRef.current?.querySelector('table');
    if (!tr || !table) {
      showToast('⚠️ Please click inside a row to merge it.', 'info');
      return;
    }
    
    if (tr.cells.length > 1) {
      const firstCell = tr.cells[0];
      let maxCols = 1;
      for (let i = 0; i < table.rows.length; i++) {
        let cols = 0;
        for (let j = 0; j < table.rows[i].cells.length; j++) {
          cols += parseInt(table.rows[i].cells[j].getAttribute('colspan') || '1');
        }
        if (cols > maxCols) maxCols = cols;
      }
      
      firstCell.setAttribute('colspan', Math.max(2, maxCols));
      while (tr.cells.length > 1) {
        tr.deleteCell(1);
      }
      
      const updated = visualEditorRef.current.innerHTML;
      setForm(prev => ({ ...prev, content: updated }));
      updateActiveTableInfo();
      showToast('✅ Row merged into 1 column!', 'success');
    } else {
      showToast('⚠️ Row is already 1 column.', 'info');
    }
  };

  const handleDeleteTable = () => {
    let table = activeTableElementRef.current;
    if (!table) {
      table = visualEditorRef.current?.querySelector('table');
    }
    if (!table) {
      showToast('⚠️ No table found to delete.', 'info');
      return;
    }

    table.remove();
    activeTableElementRef.current = null;
    activeRowElementRef.current = null;
    activeCellElementRef.current = null;
    setActiveTableState(null);
    const updated = visualEditorRef.current.innerHTML;
    setForm(prev => ({ ...prev, content: updated }));
    showToast('🗑️ Table deleted completely!', 'success');
  };

  const handleAutoLinkChannels = () => {
    let currentHtml = visualEditorRef.current ? visualEditorRef.current.innerHTML : form.content;
    if (!currentHtml || !currentHtml.trim()) {
      showToast('⚠️ Editor is empty!', 'info');
      return;
    }
    const updated = autoLinkSocialChannels(currentHtml);
    if (visualEditorRef.current) {
      visualEditorRef.current.innerHTML = updated;
    }
    const sanitizedFormLinks = sanitizeMetaRecord(form.importantLinks);
    const quickUrls = extractQuickUrlsFromContent(updated, sanitizedFormLinks);
    const nextMergedLinks = sanitizeMetaRecord({
      ...sanitizedFormLinks,
      ...quickUrls.links,
      'Join Telegram Channel': CAREER_DIARY_TELEGRAM,
      'Join WhatsApp Channel': CAREER_DIARY_WHATSAPP
    });
    setForm(prev => ({
      ...prev,
      content: updated,
      applyUrl: prev.applyUrl || quickUrls.applyUrl,
      notificationUrl: prev.notificationUrl || quickUrls.notificationUrl,
      officialUrl: prev.officialUrl || quickUrls.officialUrl,
      importantLinks: nextMergedLinks,
      important_links: nextMergedLinks
    }));
    showToast('⚡ Telegram, WhatsApp & Direct Quick URLs auto-imported!', 'success');
  };

  const handleEditorKeyDown = (e) => {
    if (e.key === 'Tab') {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        let node = sel.anchorNode;
        if (node?.nodeType === Node.TEXT_NODE) node = node.parentElement;
        const td = node?.closest('td, th');
        const tr = node?.closest('tr');
        const table = node?.closest('table');
        if (td && tr && table) {
          const isLastCell = td === tr.cells[tr.cells.length - 1];
          const isLastRow = tr === table.rows[table.rows.length - 1];
          if (isLastCell && isLastRow && !e.shiftKey) {
            e.preventDefault();
            handleAddRow('below');
          }
        }
      }
    }
  };

  const handleOpenLinkModal = () => {
    saveSelection();
    let initialText = '';
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      initialText = sel.toString().trim();
    }
    if (!initialText && activeCellElementRef.current) {
      const a = activeCellElementRef.current.querySelector('a');
      if (a) {
        initialText = a.textContent.trim();
      } else {
        const txt = activeCellElementRef.current.textContent.trim();
        if (txt && txt !== '\u00a0' && txt !== '&nbsp;') {
          initialText = txt;
        }
      }
    }
    if (!initialText) {
      initialText = 'Click Here';
    }

    let initialUrl = 'https://';
    if (activeCellElementRef.current) {
      const a = activeCellElementRef.current.querySelector('a');
      if (a && a.href && a.href !== 'https://' && a.href !== 'http://') {
        initialUrl = a.getAttribute('href') || a.href;
      }
    }

    setInsertModal({
      isOpen: true,
      type: 'link',
      title: 'Insert / Edit Web Link',
      label: 'Destination Web Address (URL):',
      placeholder: 'https://example.com',
      value: initialUrl,
      text: initialText,
    });
  };

  const handleOpenImageModal = () => {
    saveSelection();
    setInsertModal({
      isOpen: true,
      type: 'image',
      title: 'Insert Image',
      label: 'Direct Image URL:',
      placeholder: 'https://example.com/photo.png',
      value: '',
    });
  };

  const handleOpenVideoModal = () => {
    saveSelection();
    setInsertModal({
      isOpen: true,
      type: 'video',
      title: 'Embed Video',
      label: 'YouTube or Video Embed Link:',
      placeholder: 'https://www.youtube.com/embed/...',
      value: '',
    });
  };

  const handleConfirmInsert = () => {
    const val = insertModal.value.trim();
    if (!val) {
      setInsertModal(prev => ({ ...prev, isOpen: false }));
      return;
    }

    if (insertModal.type === 'import') {
      setInsertModal(prev => ({ ...prev, isOpen: false }));
      setImportUrl(val);
      if (val.startsWith('http://') || val.startsWith('https://')) {
        setTimeout(() => handleImportData(val), 60);
      } else {
        setTimeout(() => executeImport(val), 60);
      }
      return;
    }

    if (visualEditorRef.current) {
      visualEditorRef.current.focus();
      restoreSelection();
      if (insertModal.type === 'link') {
        const linkUrl = val;
        const linkText = (insertModal.text || 'Click Here').trim();
        const sel = window.getSelection();
        const range = savedSelectionRef.current;

        const createAnchor = (text, href) => {
          const a = document.createElement('a');
          a.href = href;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.style.color = '#0000ff';
          a.style.fontWeight = 'bold';
          a.style.textDecoration = 'underline';
          a.textContent = text;
          return a;
        };

        let handled = false;

        if (range) {
          try {
            sel.removeAllRanges();
            sel.addRange(range);

            let common = range.commonAncestorContainer;
            if (common.nodeType === Node.TEXT_NODE) common = common.parentElement;
            const existingA = common.closest ? common.closest('a') : null;

            if (existingA) {
              existingA.href = linkUrl;
              existingA.textContent = linkText;
              existingA.target = '_blank';
              existingA.rel = 'noopener noreferrer';
              existingA.style.color = '#0000ff';
              existingA.style.fontWeight = 'bold';
              existingA.style.textDecoration = 'underline';
              handled = true;
            } else if (!range.collapsed) {
              range.deleteContents();
              const a = createAnchor(linkText, linkUrl);
              range.insertNode(a);
              range.setStartAfter(a);
              range.setEndAfter(a);
              sel.removeAllRanges();
              sel.addRange(range);
              handled = true;
            } else {
              const td = common.closest ? common.closest('td, th') : null;
              if (td) {
                const a = createAnchor(linkText, linkUrl);
                if (!td.textContent.trim() || td.textContent.trim() === '\u00a0' || td.textContent.trim() === linkText) {
                  td.innerHTML = '';
                  td.appendChild(a);
                } else {
                  range.insertNode(a);
                }
                handled = true;
              }
            }
          } catch (e) {
            console.warn('Range insertion error, using fallback:', e);
          }
        }

        if (!handled) {
          if (activeCellElementRef.current) {
            const td = activeCellElementRef.current;
            const existingA = td.querySelector('a');
            if (existingA) {
              existingA.href = linkUrl;
              existingA.textContent = linkText;
              existingA.style.color = '#0000ff';
              existingA.style.fontWeight = 'bold';
            } else {
              td.innerHTML = `<a href="${linkUrl}" target="_blank" rel="noopener noreferrer" style="color: #0000ff; font-weight: bold; text-decoration: underline;">${linkText}</a>`;
            }
          } else {
            document.execCommand('createLink', false, linkUrl);
          }
        }
      } else if (insertModal.type === 'image') {
        document.execCommand('insertImage', false, val);
      } else if (insertModal.type === 'video') {
        const videoHtml = `<p><iframe src="${val}" width="100%" height="340" frameborder="0" allowfullscreen style="border-radius: 8px; margin: 12px 0;"></iframe></p>`;
        document.execCommand('insertHTML', false, videoHtml);
      }
      const updated = visualEditorRef.current.innerHTML;
      setForm(prev => ({ ...prev, content: updated }));
    }
    setInsertModal(prev => ({ ...prev, isOpen: false }));
    showToast('Inserted successfully into visual editor!', 'success');
  };

  const handleImageFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file (JPG, PNG, WebP)', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const rawDataUrl = event.target?.result;
      if (!rawDataUrl || typeof rawDataUrl !== 'string') return;

      // Automatically compress & resize to max 900px width for fast loading & Firestore doc limits
      const img = new window.Image();
      img.onload = () => {
        const maxW = 900;
        let width = img.width;
        let height = img.height;

        if (width > maxW) {
          height = Math.round((height * maxW) / width);
          width = maxW;
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.85);
          set('faqImage', compressedDataUrl);
          set('postImage', compressedDataUrl);
          set('bannerImage', compressedDataUrl);
          showToast('🖼️ Image uploaded & optimized for website!', 'success');
        } else {
          set('faqImage', rawDataUrl);
          set('postImage', rawDataUrl);
          set('bannerImage', rawDataUrl);
          showToast('🖼️ Image uploaded successfully!', 'success');
        }
      };
      img.onerror = () => {
        set('faqImage', rawDataUrl);
        set('postImage', rawDataUrl);
        set('bannerImage', rawDataUrl);
        showToast('🖼️ Image uploaded successfully!', 'success');
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRemoveFaqImage = () => {
    set('faqImage', '');
    set('postImage', '');
    set('bannerImage', '');
    if (imageFileInputRef.current) {
      imageFileInputRef.current.value = '';
    }
    showToast('Banner image removed', 'info');
  };

  // Helper to sanitize external branding and decode HTML entities
  const cleanStr = (str) => {
    if (!str || typeof str !== 'string') return '';
    return str
      .replace(/&amp;/g, '&')
      .replace(/&nbsp;/g, ' ')
      .replace(/&#8211;/g, '–')
      .replace(/&#8212;/g, '—')
      .replace(/&#8217;/g, "'")
      .replace(/&#8216;/g, "'")
      .replace(/&#8220;/g, '"')
      .replace(/&#8221;/g, '"')
      .replace(/&#8230;/g, '…')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&rsquo;/g, "'")
      .replace(/&lsquo;/g, "'")
      .replace(/&rdquo;/g, '"')
      .replace(/&ldquo;/g, '"')
      .replace(/&ndash;/g, '–')
      .replace(/&mdash;/g, '—')
      // First, replace full URLs of competitor portals with careerdiary.in (preserving direct pdf/image files)
      .replace(/https?:\/\/(?:www\.)?(?:sarkariresult|resultbharat|rojgarresult|bigbooster)[^\s"'<>]*/gi, (url) => {
        const lower = url.toLowerCase();
        if (lower.endsWith('.pdf') || lower.endsWith('.jpg') || lower.endsWith('.png') || lower.endsWith('.jpeg')) {
          return url;
        }
        return 'https://careerdiary.in/';
      })
      .replace(/sarkariresult\.com\.cm/gi, 'careerdiary.in')
      .replace(/sarkariresult\.co\.cm/gi, 'careerdiary.in')
      .replace(/sarkariresult\.com/gi, 'careerdiary.in')
      .replace(/resultbharat\.com/gi, 'careerdiary.in')
      .replace(/rojgarresult\.com/gi, 'careerdiary.in')
      .replace(/sarkari\s*result/gi, 'Career Diary')
      .replace(/result\s*bharat/gi, 'Career Diary')
      .replace(/rojgar\s*result/gi, 'Career Diary')
      .replace(/bigbooster/gi, 'Career Diary')
      .replace(/\s+/g, ' ')
      .trim();
  };

  // Clean vacancy details and remove competitor promotional blocks
  const cleanVacancyDetails = (html) => {
    if (!html || typeof html !== 'string') return '';
    let cleaned = html
      // Remove WhatsApp / Telegram channel promotional tables and links safely without deleting other tables
      .replace(/<table(?:(?!<table)[\s\S])*?(?:Join\s+Our\s+(?:WhatsApp|Telegram)\s+Channel|t\.me|whatsapp\.com)(?:(?!<table)[\s\S])*?<\/table>/gi, '')
      .replace(/<table(?:(?!<table)[\s\S])*?You\s+May\s+Also\s+Check(?:(?!<table)[\s\S])*?<\/table>/gi, '')
      .replace(/<p[^>]*>[\s\S]*?You\s+May\s+Also\s+Check[\s\S]*?<\/p>/gi, '')
      .replace(/sarkariresult\.com\.cm/gi, 'careerdiary.in')
      .replace(/sarkariresult\.com/gi, 'careerdiary.in')
      .replace(/sarkari\s*result/gi, 'Career Diary');

    // Improve table layout with clean borders
    cleaned = cleaned.replace(/<table([^>]*)>/gi, () => `<table border="1" style="width: 100%; border-collapse: collapse; margin: 16px 0; border: 2px solid #000;">`);
    cleaned = cleaned.replace(/<td([^>]*)>/gi, () => `<td style="border: 1px solid #000; padding: 8px 12px;">`);
    cleaned = cleaned.replace(/<th([^>]*)>/gi, () => `<th style="border: 1px solid #000; padding: 10px; background-color: #008000; color: #fff; text-align: center; font-weight: bold;">`);

    return cleanStr(cleaned);
  };

  // Helper to format HTML lists cleanly without losing items
  const formatWpListHtml = (html) => {
    if (!html || typeof html !== 'string') return '';
    let cleaned = html
      .replace(/sarkariresult\.com\.cm/gi, 'careerdiary.in')
      .replace(/sarkariresult\.com/gi, 'careerdiary.in')
      .replace(/sarkari\s*result/gi, 'Career Diary')
      .replace(/font-size:[^;"]+;?/gi, '')
      .replace(/font-family:[^;"]+;?/gi, '')
      .replace(/background-color:[^;"]+;?/gi, '')
      .replace(/color:[^;"]+;?/gi, '')
      .replace(/<span[^>]*>/gi, '')
      .replace(/<\/span>/gi, '')
      .replace(/\s+class="[^"]*"/gi, '')
      .replace(/\s+data-[a-z-]+="[^"]*"/gi, '')
      .replace(/\s+style=""/gi, '');

    cleaned = cleaned.replace(/<ul[^>]*>/gi, '<ul style="margin: 0; padding-left: 20px; line-height: 1.8;">');
    return cleaned.trim();
  };

  // Helper to parse WordPress REST API post with ACF (e.g. from sarkariresult.com.cm)
  const parseWordPressPost = (post) => {
    if (!post || typeof post !== 'object') return null;
    const acf = post.acf || {};

    const clean = (s) => cleanStr(s || '');

    // 1. Title
    const title = clean(acf.long_post_title || post.title?.rendered || '');

    // 2. Short description
    const rawShortHtml = acf['short_details:'] || acf.short_details || post.excerpt?.rendered || '';
    const shortText = clean(rawShortHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());

    // 3. Organization
    let org = '';
    const orgTagMatch = rawShortHtml.match(/<a[^>]*>([^<]+)<\/a>/i) || rawShortHtml.match(/<strong>([^<]+)<\/strong>/i);
    if (orgTagMatch && orgTagMatch[1] && orgTagMatch[1].length < 80) {
      org = clean(orgTagMatch[1].replace(/,/g, '').trim());
    } else {
      const m = shortText.match(/^([A-Za-z\s]+(?:\([A-Z]+\))?)/);
      org = m ? m[1].replace(/,/g, '').trim() : '';
    }
    if (!org || org.length < 3) {
      org = title.split(' ')[0] + ' Recruitment Board';
    }

    // 4. Total Posts
    const totalPosts = clean(acf.total_post || '');

    // 5. Category Detection
    let category = 'LATEST JOB';
    const yoastSections = post.yoast_head_json?.articleSection || [];
    const tl = title.toLowerCase();
    if (tl.includes('answer key') || tl.includes('ans key') || tl.includes('response sheet')) {
      category = 'ANSWER KEY';
    } else if (tl.includes('admit card') || tl.includes('hall ticket') || tl.includes('call letter') || tl.includes('exam city') || tl.includes('city details')) {
      category = 'ADMIT CARD';
    } else if (tl.includes('result') || tl.includes('score card') || tl.includes('cut off') || tl.includes('merit list') || tl.includes('marks')) {
      category = 'RESULT';
    } else if (tl.includes('admission') || tl.includes('entrance')) {
      category = 'ADMISSION';
    } else if (tl.includes('syllabus') || tl.includes('exam pattern')) {
      category = 'SYLLABUS';
    } else if (tl.includes('certificate') || tl.includes('document verification')) {
      category = 'DOCUMENTS';
    } else if (yoastSections.some(s => s.toLowerCase().includes('admit'))) {
      category = 'ADMIT CARD';
    } else if (yoastSections.some(s => s.toLowerCase().includes('result'))) {
      category = 'RESULT';
    } else if (yoastSections.some(s => s.toLowerCase().includes('answer key'))) {
      category = 'ANSWER KEY';
    } else if (yoastSections.some(s => s.toLowerCase().includes('admission'))) {
      category = 'ADMISSION';
    } else if (yoastSections.some(s => s.toLowerCase().includes('syllabus'))) {
      category = 'SYLLABUS';
    } else {
      category = 'LATEST JOB';
    }

    // 6. Helper to parse <li> into key/value pairs
    const stripJunkTags = (h) =>
      String(h || '')
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
        .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
        .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ');

    const parseList = (html) => {
      const res = {};
      if (!html) return res;
      const safeHtml = stripJunkTags(html);
      const regex = /<li>([\s\S]*?)<\/li>/gi;
      let m;
      while ((m = regex.exec(safeHtml)) !== null) {
        const text = m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const parts = text.split(/\s*:\s*/);
        if (parts.length >= 2) {
          const k = clean(parts[0].trim());
          const v = clean(parts.slice(1).join(': ').trim());
          if (k && v && isValidMetaKey(k, 100, 180)) res[k] = v;
        }
      }
      return res;
    };

    const dates = parseList(acf.important_dates || '');
    const fees = parseList(acf.application_fee || '');
    const age = parseList(acf.age_limits_details || '');

    const formattedDatesHtml = formatWpListHtml(acf.important_dates || '');
    const formattedFeesHtml = formatWpListHtml(acf.application_fee || '');
    const formattedAgeHtml = formatWpListHtml(acf.age_limits_details || '');
    const ageTitle = clean(acf.age_limit_for) || 'Age Limit Details';

    // 7. Parse links from table or html (support multiple links in a single row)
    const links = {};
    const safeLinksHtml = stripJunkTags(acf.important_links || '');
    const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let trMatch;
    while ((trMatch = trRegex.exec(safeLinksHtml)) !== null) {
      const row = trMatch[1];
      if (row.toLowerCase().includes('important question')) continue;
      const aRegex = /<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
      let aMatch;
      const aList = [];
      while ((aMatch = aRegex.exec(row)) !== null) {
        aList.push({ href: aMatch[1].trim(), text: clean(aMatch[2].replace(/<[^>]+>/g, '')) });
      }

      const textMatch = row.match(/<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi);
      if (textMatch && textMatch.length >= 1) {
        const firstCell = textMatch[0];
        if (/<(?:table|tr|tbody|thead|ul|ol)\b/i.test(firstCell)) continue;
        const rawLabel = clean(firstCell.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
        const label = isValidMetaKey(rawLabel, 120, 200) ? rawLabel : '';
        const ll = (label || rawLabel).toLowerCase();
        // Skip competitor promotional channels & competitor official site links
        if (ll.includes('telegram') || ll.includes('whatsapp') || ll.includes('mobile app') || ll.includes('android app') || ll.includes('ios app') || ll.includes('sarkari result')) {
          continue;
        }

        const sanitizeCompetitorUrl = (href) => {
          const hl = href.toLowerCase();
          if (
            ll.includes('career diary') ||
            ll.includes('careerdiary') ||
            ll.includes('sarkari result') ||
            hl.includes('sarkariresult') ||
            hl.includes('resultbharat') ||
            hl.includes('rojgarresult') ||
            hl.includes('bigbooster')
          ) {
            if (!hl.endsWith('.pdf') && !hl.endsWith('.jpg') && !hl.endsWith('.png') && !hl.endsWith('.jpeg')) {
              return 'https://careerdiary.in/';
            }
          }
          return href;
        };

        if (aList.length === 1) {
          let href = aList[0].href;
          const fallbackText = isValidMetaKey(aList[0].text, 120, 200) && !['click here', 'link', 'here'].includes(aList[0].text.toLowerCase()) ? aList[0].text : '';
          const finalLabel = label || fallbackText;
          if (finalLabel && isValidMetaKey(finalLabel, 140, 220) && href && href.startsWith('http')) {
            links[finalLabel] = sanitizeCompetitorUrl(href);
          }
        } else if (aList.length > 1) {
          aList.forEach(item => {
            let href = item.href;
            if (href && href.startsWith('http')) {
              const rawFull = label ? (item.text ? `${label} (${item.text})` : label) : item.text;
              if (rawFull && isValidMetaKey(rawFull, 140, 220) && !['click here', 'link', 'here'].includes(rawFull.toLowerCase())) {
                links[rawFull] = sanitizeCompetitorUrl(href);
              }
            }
          });
        }
      }
    }

    // Always inject Career Diary's official Telegram & WhatsApp channels
    links['Join Telegram Channel'] = CAREER_DIARY_TELEGRAM;
    links['Join WhatsApp Channel'] = CAREER_DIARY_WHATSAPP;
    links['Check Career Diary'] = 'https://careerdiary.in/';

    // Quick URL detection
    let applyUrl = '';
    let notificationUrl = '';
    let officialUrl = '';

    Object.entries(links).forEach(([k, u]) => {
      const kl = k.toLowerCase();
      if (!applyUrl && (kl.includes('apply') || kl.includes('preference') || kl.includes('registration') || kl.includes('online'))) applyUrl = u;
      if (!notificationUrl && (kl.includes('notif') || kl.includes('pdf') || kl.includes('advt') || kl.includes('brochure'))) notificationUrl = u;
      if (!officialUrl && (kl.includes('official website') || kl.includes('official portal') || (kl.includes('website') && !kl.includes('notif')) || (kl.includes('official') && !kl.includes('notif') && !kl.includes('pdf')))) officialUrl = u;
    });

    // Dates detection
    let appStart = '';
    let lastDate = clean(acf.last_date || '');
    let examDate = '';
    Object.entries(dates).forEach(([k, v]) => {
      const kl = k.toLowerCase();
      if (!appStart && (kl.includes('start') || kl.includes('begin'))) appStart = v;
      if (!lastDate && (kl.includes('last') || kl.includes('end') || kl.includes('closing') || kl.includes('preference'))) lastDate = v;
      if (!examDate && kl.includes('exam')) examDate = v;
    });

    // Fees detection
    let feeGen = '';
    let feeSc = '';
    Object.entries(fees).forEach(([k, v]) => {
      const kl = k.toLowerCase();
      if (!feeGen && (kl.includes('gen') || kl.includes('obc') || kl.includes('ebc') || kl.includes('ews'))) feeGen = v;
      if (!feeSc && (kl.includes('sc') || kl.includes('st'))) feeSc = v;
    });

    // Age detection
    let minAge = '';
    let maxAge = '';
    Object.entries(age).forEach(([k, v]) => {
      const kl = k.toLowerCase();
      if (!minAge && kl.includes('min')) minAge = v;
      if (!maxAge && kl.includes('max')) maxAge = v;
    });

    const cleanedVacancyHtml = cleanVacancyDetails(acf.vacancy_details || '');

    // Extract questions and answers from post if available
    const extractWpQuestions = (html) => {
      if (!html) return [];
      const questions = [];
      const qTableMatch = html.match(/<table(?:(?!<table)[\s\S])*?Important\s+Question(?:(?!<table)[\s\S])*?<\/table>/i);
      if (qTableMatch) {
        const qHtml = qTableMatch[0];
        const liMatches = [...qHtml.matchAll(/<li>([\s\S]*?)<\/li>/gi)];
        let curQ = '';
        for (const lim of liMatches) {
          const text = clean(lim[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
          if (/^Question\s*:/i.test(text)) {
            curQ = text.replace(/^Question\s*:\s*/i, '').trim();
          } else if (/^Answer\s*:/i.test(text) && curQ) {
            const ans = text.replace(/^Answer\s*:\s*/i, '').trim();
            questions.push({ q: curQ, a: ans });
            curQ = '';
          }
        }
      }
      return questions;
    };
    const realQuestions = extractWpQuestions(acf.important_links || '');

    // Generate standardized Career Diary Rich HTML Content for Visual Preview
    const contentHtml = `
      <table border="1" style="width: 100%; border-collapse: collapse; margin: 16px 0; border: 2px solid #000;">
        <thead>
          <tr>
            <th colspan="2" style="background-color: #ff0080; color: #fff; text-align: center; font-weight: bold; padding: 10px; font-size: 1.15rem;">
              ${org} : ${title}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="border: 1px solid #000; padding: 8px 12px; font-weight: bold; width: 45%;">Organization Name</td>
            <td style="border: 1px solid #000; padding: 8px 12px;"><strong>${org}</strong></td>
          </tr>
          <tr>
            <td style="border: 1px solid #000; padding: 8px 12px; font-weight: bold;">Post Name</td>
            <td style="border: 1px solid #000; padding: 8px 12px;">${title}</td>
          </tr>
          <tr>
            <td style="border: 1px solid #000; padding: 8px 12px; font-weight: bold;">Total Vacancies</td>
            <td style="border: 1px solid #000; padding: 8px 12px; color: #008000; font-weight: bold;">${totalPosts || 'Check Official Notification'}</td>
          </tr>
          ${appStart ? `<tr><td style="border: 1px solid #000; padding: 8px 12px; font-weight: bold;">Application Start Date</td><td style="border: 1px solid #000; padding: 8px 12px;">${appStart}</td></tr>` : ''}
          ${lastDate ? `<tr><td style="border: 1px solid #000; padding: 8px 12px; font-weight: bold;">Last Date for Apply</td><td style="border: 1px solid #000; padding: 8px 12px; color: #ff0000; font-weight: bold;">${lastDate}</td></tr>` : ''}
        </tbody>
      </table>

      <table border="1" style="width: 100%; border-collapse: collapse; margin: 16px 0; border: 2px solid #000;">
        <thead>
          <tr>
            <th style="background-color: #008000; color: #fff; text-align: center; font-weight: bold; padding: 8px; width: 50%;">Important Dates</th>
            <th style="background-color: #008000; color: #fff; text-align: center; font-weight: bold; padding: 8px; width: 50%;">Application Fee</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="border: 1px solid #000; padding: 10px; vertical-align: top;">
              ${formattedDatesHtml ? formattedDatesHtml : `
                <ul style="margin: 0; padding-left: 20px; line-height: 1.8;">
                  ${Object.entries(dates).map(([k, v]) => `<li><strong>${k} :</strong> ${v}</li>`).join('')}
                </ul>
              `}
            </td>
            <td style="border: 1px solid #000; padding: 10px; vertical-align: top;">
              ${formattedFeesHtml ? formattedFeesHtml : `
                <ul style="margin: 0; padding-left: 20px; line-height: 1.8;">
                  ${Object.entries(fees).map(([k, v]) => `<li><strong>${k} :</strong> ${v}</li>`).join('')}
                </ul>
              `}
            </td>
          </tr>
        </tbody>
      </table>

      ${(formattedAgeHtml || Object.keys(age).length > 0) ? `
      <table border="1" style="width: 100%; border-collapse: collapse; margin: 16px 0; border: 2px solid #000;">
        <thead>
          <tr>
            <th style="background-color: #0056b3; color: #fff; text-align: center; font-weight: bold; padding: 8px;">
              ${ageTitle}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="border: 1px solid #000; padding: 10px;">
              ${formattedAgeHtml ? formattedAgeHtml : `
                <ul style="margin: 0; padding-left: 20px; line-height: 1.8;">
                  ${Object.entries(age).map(([k, v]) => `<li><strong>${k} :</strong> ${v}</li>`).join('')}
                </ul>
              `}
            </td>
          </tr>
        </tbody>
      </table>` : ''}

      ${cleanedVacancyHtml ? `
      <div style="margin: 16px 0;">
        ${cleanedVacancyHtml}
      </div>` : ''}

      ${Object.keys(links).length > 0 ? `
      <table border="1" style="width: 100%; border-collapse: collapse; margin: 16px 0; border: 2px solid #000;">
        <thead>
          <tr>
            <th colspan="2" style="background-color: #ff0080; color: #fff; text-align: center; font-weight: bold; padding: 8px;">Some Useful Important Links</th>
          </tr>
        </thead>
        <tbody>
          ${Object.entries(links).map(([k, u]) => `
            <tr>
              <td style="border: 1px solid #000; padding: 8px 12px; font-weight: bold; width: 60%;">${k}</td>
              <td style="border: 1px solid #000; padding: 8px 12px; text-align: center;">
                <a href="${u}" target="_blank" style="color: #0000ff; font-weight: bold;">Click Here</a>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>` : ''}

      <table border="1" style="width: 100%; border-collapse: collapse; margin: 16px 0; border: 2px solid #000;">
        <thead>
          <tr>
            <th style="background-color: #ff0080; color: #fff; text-align: center; font-weight: bold; padding: 8px; font-size: 1.1rem;">
              ${title} : Important Question
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="border: 1px solid #000; padding: 14px 18px; line-height: 1.8;">
              ${realQuestions.length > 0 ? realQuestions.map(item => `
                <div style="margin-bottom: 12px;">
                  <strong style="color: #b91c1c;">Question: ${item.q}</strong><br />
                  <strong>Answer:</strong> ${item.a}
                </div>
              `).join('') : `
                <div style="margin-bottom: 12px;">
                  <strong style="color: #b91c1c;">Question: When will the online application / exam for ${title} Start?</strong><br />
                  <strong>Answer:</strong> The schedule for this recruitment starts on ${appStart || 'declared schedule'}.
                </div>
                <div style="margin-bottom: 12px;">
                  <strong style="color: #b91c1c;">Question: What is the last date for ${title}?</strong><br />
                  <strong>Answer:</strong> The last date is ${lastDate || 'as per notification'}.
                </div>
                <div style="margin-bottom: 12px;">
                  <strong style="color: #b91c1c;">Question: What is the age limit for ${title}?</strong><br />
                  <strong>Answer:</strong> The minimum age is ${minAge || '18 Years'} and maximum age is ${maxAge || '30 Years'}.
                </div>
                <div style="margin-bottom: 12px;">
                  <strong style="color: #b91c1c;">Question: What is the eligibility for ${title}?</strong><br />
                  <strong>Answer:</strong> Candidates must check official notification for complete educational qualification and eligibility criteria.
                </div>
                <div>
                  <strong style="color: #b91c1c;">Question: What is the official website for ${org}?</strong><br />
                  <strong>Answer:</strong> The official website is ${officialUrl || 'https://careerdiary.in/'}.
                </div>
              `}
            </td>
          </tr>
        </tbody>
      </table>
    `.trim();

    return {
      title,
      organization: org,
      category,
      totalPosts,
      vacancies: totalPosts,
      description: shortText,
      content: autoLinkSocialChannels(contentHtml),
      slug: cleanSlug(post.slug || title),
      seoTitle: title,
      seoDescription: shortText.slice(0, 160),
      importantDates: sanitizeMetaRecord(dates),
      applicationFee: sanitizeMetaRecord(fees),
      ageLimit: sanitizeMetaRecord(age),
      importantLinks: sanitizeMetaRecord(links),
      applyUrl,
      notificationUrl,
      officialUrl,
      appStart,
      lastDate,
      examDate,
      feeGen,
      feeSc,
      minAge,
      maxAge,
    };
  };

  // Sanitizes copied webpage text/HTML by stripping header, navbar, footer, layout junk, and promo links
  const sanitizeImportedText = (text) => {
    if (!text || typeof text !== 'string') return '';

    let cleaned = String(text)
      // 0. Strip scripts, styles, noscripts, svgs, and HTML comments first so CSS/JSON-LD never leaks into scraped tables/keys
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ');

    // 1. Remove HTML Header and Nav elements
    cleaned = cleaned
      .replace(/<header[\s\S]*?<\/header>/gi, '')
      .replace(/<nav[\s\S]*?<\/nav>/gi, '')
      .replace(/<div[^>]*class=["'][^"']*(?:header|navbar|nav-bar|top-bar|main-header|menu)[^"']*["'][\s\S]*?<\/div>/gi, '')
      .replace(/<div[^>]*id=["'][^"']*(?:header|navbar|nav-bar|top-bar|main-header|menu)[^"']*["'][\s\S]*?<\/div>/gi, '')
      .replace(/<footer[\s\S]*?<\/footer>/gi, '')
      .replace(/<div[^>]*class=["'][^"']*(?:footer|main-footer|bottom-bar|disclaimer|copyright)[^"']*["'][\s\S]*?<\/div>/gi, '')
      .replace(/<div[^>]*id=["'][^"']*(?:footer|main-footer|bottom-bar|disclaimer|copyright)[^"']*["'][\s\S]*?<\/div>/gi, '');

    // 2. Cut everything before post title if navigation keywords are detected at the top
    const headerMarkers = [
      /Back to All Posts/i,
      /Home\s*>\s*[^>\n]+\s*>\s*/i,
      /Skip to content/i,
      /(?:^|\n)\s*Sarkari Result\s*:\s*SarkariResult\.Com/i,
      /(?:^|\n)\s*WWW\.SARKARIRESULT\.COM/i,
      /(?:^|\n)\s*WWW\.CAREERDIARY\.IN/i,
      /(?:^|\n)\s*SarkariResult\.Com\.Cm/i,
      /(?:^|\n)\s*Rojgar Result/i,
      /(?:^|\n)\s*Result Bharat/i,
    ];

    for (const marker of headerMarkers) {
      const match = cleaned.match(marker);
      if (match && match.index < 1800) {
        cleaned = cleaned.slice(match.index + match[0].length);
        break;
      }
    }

    // 3. Strip leading lines that are purely navbar/brand links
    const navKeywords = [
      'career diary', 'sarkari result', 'sarkariresult', 'result bharat', 'rojgar result',
      'home', 'latest jobs', 'latest job', 'admit card', 'result', 'results',
      'answer key', 'syllabus', 'admission', 'certificate verification', 'important',
      'contact us', 'english', 'हिन्दी', 'search jobs', 'back to all posts', 'govt job portal'
    ];

    let lines = cleaned.split('\n');
    let firstValidLineIndex = 0;

    for (let i = 0; i < Math.min(lines.length, 35); i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const cleanLine = line
        .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1')
        .replace(/<[^>]+>/g, '')
        .trim()
        .toLowerCase();

      const isNav = navKeywords.some(kw => cleanLine === kw || cleanLine.startsWith(kw + ' •') || cleanLine.startsWith(kw + ' -') || cleanLine.includes('• govt job portal'));
      if (isNav) {
        firstValidLineIndex = i + 1;
      } else {
        if (line.length > 10 && !cleanLine.includes('careerdiary') && !cleanLine.includes('sarkariresult') && !cleanLine.includes('back to all')) {
          firstValidLineIndex = i;
          break;
        }
      }
    }

    if (firstValidLineIndex > 0) {
      cleaned = lines.slice(firstValidLineIndex).join('\n');
    }

    // 4. Remove Footer Blocks (Disclaimers, FAQs, Related Posts, Social Media, Quick Categories)
    const footerMarkers = [
      /Frequently Asked Questions\s*\(FAQs\)/i,
      /Important Question/i,
      /Question:\s*When will the online application/i,
      /You May Also Check\s*:/i,
      /Latest Posts\s*\n\s*👉/i,
      /Related Posts\s*\n\s*👉/i,
      /Disclaimer\s*:\s*Information regarding/i,
      /Join Us On Social Media Platforms/i,
      /👉\s*Go to home/i,
      /Quick Categories\s*\n/i,
      /Popular Exam Alerts\s*\n/i,
      /©\s*\d{4}[–-]\d{4}\s*Career Diary/i,
      /©\s*Copyright\s*\d{4}/i,
      /All Rights Reserved/i,
      /Download Mobile Apps/i
    ];

    let earliestFooterIndex = cleaned.length;
    for (const marker of footerMarkers) {
      const match = cleaned.match(marker);
      if (match && match.index < earliestFooterIndex) {
        earliestFooterIndex = match.index;
      }
    }

    if (earliestFooterIndex < cleaned.length) {
      cleaned = cleaned.slice(0, earliestFooterIndex);
    }

    return cleaned.trim();
  };

  // Universal parser for any job notification HTML or Plain Text (Result Bharat, Sarkari Result, Rojgar Result, etc.)
  const parseUniversalJobHtml = (rawHtml, pageUrl = '') => {
    if (!rawHtml || typeof rawHtml !== 'string') return null;

    const html = sanitizeImportedText(rawHtml);

    // 1. Title
    let title = '';
    const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    if (h1Match) title = h1Match[1].replace(/<[^>]+>/g, '').trim();

    if (!title || title.length < 5) {
      const npMatch = html.match(/(?:Name\s+Of\s+Post|Post\s+Name)[ \t]*:?[ \t]*([^\n\r<]+)/i);
      if (npMatch && npMatch[1].trim().length > 5) {
        const candidate = npMatch[1].trim();
        const cl = candidate.toLowerCase();
        if (!cl.includes('total vacancies') && !cl.includes('total post') && !cl.includes('eligibility')) {
          title = candidate;
        }
      }
    }
    if (!title) {
      const tMatch = html.match(/<title>([^<]+)<\/title>/i);
      if (tMatch) title = tMatch[1].replace(/\|.*$/g, '').trim();
    }
    if (!title || title.length < 5) {
      const rawLines = html.split('\n')
        .map(l => l.replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim())
        .filter(Boolean);

      for (const line of rawLines.slice(0, 12)) {
        const ll = line.toLowerCase();
        if (ll.startsWith('post date') || ll.startsWith('application start') || ll.startsWith('advertisement') || ll.startsWith('advt')) continue;
        if (line.length >= 10 && line.length <= 150) {
          if (
            ll.includes('recruitment') || ll.includes('online form') || ll.includes('bharti') ||
            ll.includes('admit card') || ll.includes('result') || ll.includes('answer key') ||
            ll.includes('exam date') || ll.includes('notification') || ll.includes('officer') ||
            ll.includes('constable') || ll.includes('teacher') || ll.includes('clerk') || ll.includes('rrb')
          ) {
            title = line;
            break;
          }
        }
      }

      if (!title && rawLines.length > 0 && rawLines[0].length >= 10 && !rawLines[0].toLowerCase().startsWith('post date')) {
        title = rawLines[0];
      }
    }
    title = cleanStr(title.replace(/\s*#\w+/g, '').replace(/(?:Name\s+of\s+Post|Post\s+Name)\s*:?\s*/i, '').trim());

    // 2. Organization / Board
    let org = '';
    const orgExplicit = html.match(/Organization(?:\s+Name)?[ \t]*:?[ \t]*\n?[ \t]*([^\n\r<\[]+)/i);
    if (orgExplicit && orgExplicit[1].trim().length > 3) {
      const cand = orgExplicit[1].trim();
      if (!cand.toLowerCase().includes('post name') && !cand.toLowerCase().includes('total vacancies')) {
        org = cand;
      }
    }

    if (!org) {
      const h2Matches = [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)];
      for (const m of h2Matches) {
        const txt = m[1].replace(/<[^>]+>/g, '').trim();
        const tl = txt.toLowerCase();
        if (txt && !tl.includes('important') && !tl.includes('result') && !tl.includes('sarkari') && !tl.includes('apply') && !tl.includes('download') && !tl.includes('link') && txt.length > 3 && txt.length < 120) {
          org = txt;
          break;
        }
      }
    }
    if (!org) {
      const orgMatch = html.match(/(?:Recruitment Board|Commission|Agency|Organisation|Organization|Department)\s*:?\s*([^\n<]+)/i);
      if (orgMatch && orgMatch[1].trim().length > 3) org = orgMatch[1].trim();
    }
    if (!org) {
      const mdOrgMatch = html.match(/\[([^\]]*(?:Recruitment Board|Commission|Agency|Organisation|Organization|Department|Railway|Police|Court|Trust|Authority|NTPC|SSC|UPSC|BPSC|BTSC)[^\]]*)\]/i);
      if (mdOrgMatch) org = mdOrgMatch[1].trim();
    }
    if (!org && title) {
      const parts = title.split(/\s+(?:Recruitment|Online|Bharti|Exam|Various|Technical|Constable|Teacher|CEN|Vacanc)/i);
      if (parts[0] && parts[0].trim().length > 3) org = parts[0].trim();
    }
    org = cleanStr(org) || 'Government Department';

    // 3. Short Information
    let shortInfo = '';
    const shortMatch = html.match(/Short\s+Information[\s\S]*?<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/i);
    if (shortMatch) {
      shortInfo = shortMatch[1].replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    } else {
      const metaDesc = html.match(/<meta\s+name=["']description["']\s+content=["']([^"']+)["']/i);
      if (metaDesc) shortInfo = metaDesc[1].trim();
    }
    if (!shortInfo) {
      const introMatch = html.match(/(?:has released a notification|has invited online applications|notification on its official website)[\s\S]*?\./i);
      if (introMatch) shortInfo = introMatch[0].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    }
    shortInfo = cleanStr(shortInfo) || `${org} has officially announced ${title}. Eligible candidates can check complete details, important dates, vacancy details, and application fees here.`;

    // 4. Vacancy / Total Posts
    const cleanBody = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const postMatch = cleanBody.match(/Total\s*(?:Vacancies|Post)?\s*:?\s*([0-9,]+|-)\s*Post/i) || cleanBody.match(/(\d[\d,]*\s*(?:Posts?|पद|Vacanc(?:y|ies)))/i);
    const totalPosts = postMatch ? (postMatch[1] || postMatch[0]).replace(/posts?/i, '').trim() + ' Posts' : '';

    // 5. Category detection
    let category = 'LATEST JOB';
    const urlLower = (pageUrl || '').toLowerCase();
    const titleLower = title.toLowerCase();
    if (urlLower.includes('admit') || titleLower.includes('admit card') || titleLower.includes('hall ticket') || titleLower.includes('exam city') || titleLower.includes('city details')) category = 'ADMIT CARD';
    else if (urlLower.includes('result') || titleLower.includes('result') || titleLower.includes('score card') || titleLower.includes('cutoff') || titleLower.includes('cut off') || titleLower.includes('merit list')) category = 'RESULT';
    else if (urlLower.includes('answer') || titleLower.includes('answer key') || titleLower.includes('response sheet') || titleLower.includes('ans key')) category = 'ANSWER KEY';
    else if (urlLower.includes('syllabus') || titleLower.includes('syllabus') || titleLower.includes('exam pattern')) category = 'SYLLABUS';
    else if (urlLower.includes('admission') || titleLower.includes('admission') || titleLower.includes('entrance') || titleLower.includes('scholarship')) category = 'ADMISSION';
    else category = 'LATEST JOB';

    // 6. Dates, Fees, Age
    const dates = {};
    const fees = {};
    const age = {};

    // Check list items
    const liMatches = [...html.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)];
    for (const lim of liMatches) {
      const text = lim[1].replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
      if (text.includes(':')) {
        const parts = text.split(':');
        const k = cleanStr(parts[0].trim());
        const v = cleanStr(parts.slice(1).join(':').trim());
        if (!isValidMetaKey(k, 100, 180)) continue;
        const kl = k.toLowerCase();
        const vl = v.toLowerCase();

        if (kl.includes('age') || (kl.includes('minimum') && !kl.includes('fee')) || (kl.includes('maximum') && !kl.includes('fee')) || kl.includes('relaxation')) {
          if (v && v.length < 120 && !age[k]) age[k] = v;
        } else if (
          (kl.includes('date') || kl.includes('start') || kl.includes('begin') || kl.includes('last') || 
           kl.includes('exam') || kl.includes('admit') || kl.includes('answer') || kl.includes('result') || 
           kl.includes('rally') || kl.includes('correction') || kl.includes('city') || kl.includes('schedule') || kl.includes('status')) &&
          !kl.includes('fee mode') && !kl.includes('refund') && !vl.includes('/-')
        ) {
          if (v && v.length < 120 && !dates[k]) dates[k] = v;
        } else if (
          kl.includes('fee') || kl.includes('general') || kl.includes('obc') || kl.includes('all candidates') || kl.includes('sc') || 
          kl.includes('st') || kl.includes('ews') || kl.includes('ph') || kl.includes('pwd') || 
          kl.includes('female') || kl.includes('mode') || vl.includes('/-') || vl.includes('rs') || vl.includes('₹')
        ) {
          if (v && v.length < 150 && !fees[k]) fees[k] = v;
        }
      }
    }

    // Check 2-column table rows
    const trMatches = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
    for (const trm of trMatches) {
      const rowHtml = trm[1];
      const cells = [...rowHtml.matchAll(/<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi)];
      if (cells.length === 2 && !rowHtml.includes('<a ')) {
        if (/<(?:table|tr|tbody|thead|ul|ol)\b/i.test(cells[0][1]) || /<(?:table|tr|tbody|thead|ul|ol)\b/i.test(cells[1][1])) {
          continue;
        }
        const rawK = cleanStr(cells[0][1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
        const rawV = cleanStr(cells[1][1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
        if (!isValidMetaKey(rawK, 80, 160)) continue;
        const kl = rawK.toLowerCase();
        const vl = rawV.toLowerCase();
        if (rawK && rawV && rawK.length < 50 && rawV.length < 120) {
          if (kl.includes('date') || kl.includes('start') || kl.includes('last') || kl.includes('exam') || kl.includes('admit') || kl.includes('rally')) {
            if (!dates[rawK]) dates[rawK] = rawV;
          } else if (kl.includes('general') || kl.includes('obc') || kl.includes('all candidates') || kl.includes('sc') || kl.includes('fee') || vl.includes('/-') || vl.includes('rs') || vl.includes('₹')) {
            if (!fees[rawK]) fees[rawK] = rawV;
          } else if (kl.includes('age') || kl.includes('min') || kl.includes('max')) {
            if (!age[rawK]) age[rawK] = rawV;
          }
        }
      }
    }

    // Section-based line capturing for plain text paste
    let activeSection = '';
    let ageSectionHeader = '';
    const rawLinesForProps = html.split('\n').map(l => l.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim()).filter(Boolean);
    
    for (let i = 0; i < rawLinesForProps.length; i++) {
      const line = rawLinesForProps[i];
      const ll = line.toLowerCase();
      if (ll === 'important dates' || ll.startsWith('important dates:')) {
        activeSection = 'dates';
        continue;
      } else if (ll === 'application fee' || ll.startsWith('application fee:')) {
        activeSection = 'fees';
        continue;
      } else if (ll.includes('age limit') || ll.includes('age limits')) {
        if (line.length < 100) {
          activeSection = 'age';
          ageSectionHeader = line;
          continue;
        }
      } else if (
        ll.includes('vacancy details') || ll.includes('eligibility criteria') || 
        ll.includes('mode of selection') || ll.includes('how to fill') || 
        ll.includes('important links') || ll.includes('some useful') || ll.includes('important question') ||
        ll.includes('short detail') || ll.includes('short info') || ll.includes('post detail') ||
        ll.includes('syllabus') || ll.includes('physical') || ll.includes('document required') ||
        ll.startsWith('question:') || ll.startsWith('answer:') || ll.startsWith('disclaimer') ||
        ll.includes('latest posts') || ll.includes('related posts') || ll.includes('you may also check')
      ) {
        activeSection = '';
      }

      if (activeSection === 'dates') {
        if (line.includes(':')) {
          const parts = line.split(':');
          const k = cleanStr(parts[0]);
          const v = cleanStr(parts.slice(1).join(':'));
          if (k && v && isValidMetaKey(k, 100, 180) && v.length < 220 && !dates[k]) dates[k] = v;
        } else if (line.length > 5 && line.length <= 100 && !line.toLowerCase().includes('important dates')) {
          const k = cleanStr(line);
          if (isValidMetaKey(k, 100, 180) && !dates[k]) dates[k] = '';
        }
      } else if (activeSection === 'fees') {
        if (line.includes(':')) {
          const parts = line.split(':');
          const k = cleanStr(parts[0]);
          const v = cleanStr(parts.slice(1).join(':'));
          if (k && v && isValidMetaKey(k, 100, 180) && v.length < 220 && !fees[k]) fees[k] = v;
        } else if (line.length > 3 && line.length <= 100 && !line.toLowerCase().includes('application fee')) {
          const k = cleanStr(line);
          if (isValidMetaKey(k, 100, 180) && !fees[k]) fees[k] = '';
        }
      } else if (activeSection === 'age') {
        if (line.includes(':')) {
          const parts = line.split(':');
          const k = cleanStr(parts[0]);
          const v = cleanStr(parts.slice(1).join(':'));
          if (k && v && isValidMetaKey(k, 100, 180) && v.length < 220 && !age[k]) age[k] = v;
        } else if (line.length > 5 && line.length <= 100 && !line.toLowerCase().includes('age limit')) {
          const k = cleanStr(line);
          if (isValidMetaKey(k, 100, 180) && !age[k]) age[k] = '';
        }
      } else if (line.includes(':') && !line.includes('http') && !line.includes('www.')) {
        const parts = line.split(':');
        const k = cleanStr(parts[0].trim());
        const v = cleanStr(parts.slice(1).join(':').trim());
        if (!isValidMetaKey(k, 100, 180)) continue;
        const kl = k.toLowerCase();
        const vl = v.toLowerCase();
        if (v && v.length < 150) {
          if (kl.includes('age') || (kl.includes('minimum') && !kl.includes('fee')) || (kl.includes('maximum') && !kl.includes('fee'))) {
            if (!age[k]) age[k] = v;
          } else if (
            (kl.includes('date') || kl.includes('start') || kl.includes('begin') || kl.includes('last') || 
             kl.includes('rally') || kl.includes('exam') || kl.includes('admit') || kl.includes('result')) &&
            !kl.includes('fee mode') && !kl.includes('refund') && !vl.includes('/-')
          ) {
            if (!dates[k]) dates[k] = v;
          } else if (
            kl.includes('fee') || kl.includes('general') || kl.includes('obc') || kl.includes('all candidates') || kl.includes('sc') || kl.includes('st') || vl.includes('/-') || vl.includes('₹')
          ) {
            if (!fees[k]) fees[k] = v;
          }
        }
      }
    }

    // 7. Vacancy Details & Eligibility Extraction (Supports HTML Tables and Plain Text)
    const postCounts = {};
    const eligibilityMap = {};

    // A. Parse HTML tables
    const tableMatches = [...html.matchAll(/<table[\s\S]*?<\/table>/gi)];
    for (const tm of tableMatches) {
      const tableHtml = tm[0];
      const rows = [...tableHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
      if (rows.length < 2) continue;

      const headerText = rows[0][1].replace(/<[^>]+>/g, ' ').toLowerCase();

      // Case 1: 3-column table with Post Name, Total Post, and Eligibility
      if (
        headerText.includes('post name') &&
        (headerText.includes('total') || headerText.includes('no. of') || headerText.includes('post')) &&
        (headerText.includes('eligibility') || headerText.includes('criteria') || headerText.includes('qualification'))
      ) {
        for (let i = 1; i < rows.length; i++) {
          const cells = [...rows[i][1].matchAll(/<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi)];
          if (cells.length >= 3) {
            const name = cleanStr(cells[0][1].replace(/<[^>]+>/g, ' ').trim());
            const count = cleanStr(cells[1][1].replace(/<[^>]+>/g, ' ').trim());
            const elig = cleanStr(cells[2][1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
            if (name && name.length < 150) {
              if (count) postCounts[name] = count;
              if (elig) eligibilityMap[name] = elig;
            }
          }
        }
      }
      // Case 2: Post Name & No. of Post table
      else if (
        headerText.includes('post name') &&
        (headerText.includes('no. of post') || headerText.includes('total post') || headerText.includes('vacancy') || headerText.includes('post count'))
      ) {
        for (let i = 1; i < rows.length; i++) {
          const cells = [...rows[i][1].matchAll(/<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi)];
          if (cells.length >= 2) {
            const name = cleanStr(cells[0][1].replace(/<[^>]+>/g, ' ').trim());
            const count = cleanStr(cells[1][1].replace(/<[^>]+>/g, ' ').trim());
            if (name && count && name.length < 150 && count.length < 50) {
              postCounts[name] = count;
            }
          }
        }
      }
      // Case 3: Post Name & Eligibility Criteria table
      else if (
        headerText.includes('post name') &&
        (headerText.includes('eligibility') || headerText.includes('criteria') || headerText.includes('qualification'))
      ) {
        for (let i = 1; i < rows.length; i++) {
          const cells = [...rows[i][1].matchAll(/<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi)];
          if (cells.length >= 2) {
            const name = cleanStr(cells[0][1].replace(/<[^>]+>/g, ' ').trim());
            const elig = cleanStr(cells[1][1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
            if (name && elig && name.length < 150) {
              eligibilityMap[name] = elig;
            }
          }
        }
      }
    }

    // B. Plain text parsing if no HTML table was extracted or if text was pasted
    if (Object.keys(postCounts).length === 0 && Object.keys(eligibilityMap).length === 0) {
      const rawLines = html
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n')
        .replace(/<\/div>/gi, '\n')
        .replace(/<\/tr>/gi, '\n')
        .split('\n')
        .map(l => l.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim())
        .filter(Boolean);

      const ignoreKeywords = [
        'discover more', 'download sarkariresult', 'whatsapp', 'telegram', 'follow now',
        'you may also check', 'industrial materials', 'colleges & universities',
        'recruitment & staffing', 'electronics & electrical', 'civil engineering',
        'electrical test', 'jobs', 'take action to continue', 'unlock more content',
        'view a short ad', 'sarkari result'
      ];

      const lines = rawLines.filter(line => {
        const ll = line.toLowerCase();
        return !ignoreKeywords.some(kw => ll === kw || ll.startsWith(kw));
      });

      let currentPost = '';

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const ll = line.toLowerCase();

        // Check if line indicates Post Name header
        if (ll === 'post name' || ll.startsWith('post name:')) {
          let candPost = '';
          if (line.includes(':')) {
            candPost = cleanStr(line.split(':').slice(1).join(':'));
          } else if (lines[i + 1] && !lines[i + 1].toLowerCase().includes('post') && !lines[i + 1].toLowerCase().includes('eligibility')) {
            candPost = cleanStr(lines[i + 1]);
            i++;
          }
          if (candPost && candPost.length < 150) {
            currentPost = candPost;
          }
          continue;
        }

        // Check if line indicates Vacancy / No of Post
        if (ll.includes('no. of post') || ll.includes('total post') || ll === 'total' || ll.startsWith('vacancy')) {
          let countVal = '';
          if (line.includes(':')) {
            countVal = cleanStr(line.split(':')[1]);
          } else if (lines[i + 1] && (/^\d+/.test(lines[i + 1]) || lines[i + 1] === '-')) {
            countVal = cleanStr(lines[i + 1]);
            i++;
          }
          if (currentPost && countVal) {
            postCounts[currentPost] = countVal;
          }
          continue;
        }

        // Check if line indicates Eligibility Criteria
        if (ll.includes('eligibility') || ll.includes('criteria') || ll.includes('qualification')) {
          const eligLines = [];
          if (line.includes(':')) {
            eligLines.push(line.split(':').slice(1).join(':').trim());
          }
          let j = i + 1;
          while (j < lines.length) {
            const nextL = lines[j];
            const nextLL = nextL.toLowerCase();
            if (
              nextLL === 'post name' ||
              nextLL.startsWith('post name:') ||
              nextLL.includes('mode of selection') ||
              nextLL.includes('how to fill') ||
              nextLL.includes('important link') ||
              nextLL.includes('some useful') ||
              nextLL.includes('important question')
            ) {
              break;
            }
            eligLines.push(nextL);
            j++;
          }
          if (currentPost && eligLines.length > 0) {
            eligibilityMap[currentPost] = cleanStr(eligLines.join(' '));
          }
          i = j - 1;
          continue;
        }

        // Section ends
        if (
          ll.includes('mode of selection') ||
          ll.includes('how to fill') ||
          ll.includes('important link') ||
          ll.includes('some useful') ||
          ll.includes('important question')
        ) {
          currentPost = '';
          continue;
        }
      }
    }

    const allPostNames = Array.from(new Set([...Object.keys(postCounts), ...Object.keys(eligibilityMap)]));
    const vacancyDetails = allPostNames.length > 0 ? allPostNames.map(name => ({
      postName: name,
      'Post Name': name,
      totalPost: postCounts[name] || '-',
      'Total': postCounts[name] || '-',
      vacancies: postCounts[name] || '-',
      eligibility: eligibilityMap[name] || 'Candidates must check official notification for complete educational qualification and eligibility criteria.',
      'Eligibility': eligibilityMap[name] || 'Candidates must check official notification for complete educational qualification and eligibility criteria.'
    })) : [];

    // 8. Important Links
    const links = {};
    const ignoredLabels = [
      'home', 'latest jobs', 'latest job', 'admit card', 'result', 'results',
      'answer key', 'syllabus', 'admission', 'certificate verification', 'important',
      'contact us', 'privacy policy', 'terms & conditions', 'terms of use', 'about us',
      'disclaimer', 'back to all posts', 'top online form', 'top online form 2026',
      'all current job list', 'check career diary', 'www.career diary', 'click here',
      'important link', 'rrbcdg.gov.in', 'short information :', 'short information',
      'english', 'हिन्दी'
    ];

    const ignoredUrls = [
      'https://careerdiary.in/', 'https://careerdiary.in',
      'https://www.careerdiary.in/', 'https://www.careerdiary.in',
      'https://careerdiary.in/latest-jobs', 'https://careerdiary.in/admit-card',
      'https://careerdiary.in/results', 'https://careerdiary.in/answer-key',
      'https://careerdiary.in/syllabus', 'https://careerdiary.in/admission',
      'https://careerdiary.in/contact-us', 'https://careerdiary.in/privacy-policy',
      'https://careerdiary.in/terms', 'https://sarkariresult.com/', 'https://www.sarkariresult.com/'
    ];

    // HTML table links
    for (const trm of trMatches) {
      const rowHtml = trm[1];
      const aMatches = [...rowHtml.matchAll(/<a[^>]+href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
      if (aMatches.length > 0) {
        const hasAnyNestedBlock = /<(?:table|tr|tbody|thead|ul|ol)\b/i.test(rowHtml);
        const cells = [...rowHtml.matchAll(/<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi)];
        const rowPlainText = cleanStr(cleanExtractedLabel(rowHtml));
        const firstCell = cells.length >= 2 ? cells[0][1] : '';
        const hasNestedBlock = /<(?:table|tr|tbody|thead|ul|ol)\b/i.test(firstCell);
        const rawBaseLabel = (!hasNestedBlock && firstCell) ? cleanStr(cleanExtractedLabel(firstCell)) : '';
        const baseLabel = isValidImportantLinkKey(rawBaseLabel, 120, 200) ? rawBaseLabel : '';
        const hasDisallowedFirstCell = cells.length >= 2 && Boolean(rawBaseLabel) && !baseLabel;

        if (hasAnyNestedBlock || hasNestedBlock || hasDisallowedFirstCell || !isValidMetaKey(rowPlainText, 240, 360)) {
          continue;
        }

        for (const aMatch of aMatches) {
          let href = aMatch[1].trim();
          const aText = aMatch[2] ? cleanStr(cleanExtractedLabel(aMatch[2])) : '';
          if (!baseLabel && rowPlainText.length > aText.length + 35) continue;
          const validAText = isValidImportantLinkKey(aText, 120, 200) && !['click here', 'click here!', 'link', 'here'].includes(aText.toLowerCase()) ? aText : '';

          let label = baseLabel;
          if (!label) {
            label = validAText;
          } else if (aMatches.length > 1 && aText) {
            const combined = `${baseLabel} (${aText})`;
            label = isValidImportantLinkKey(combined, 140, 220) ? combined : baseLabel;
          }
          label = cleanStr(label);
          if (!label || !isValidImportantLinkKey(label, 140, 220)) continue;

          const ll = label.toLowerCase();
          let hl = href.toLowerCase();

          if (ignoredLabels.includes(ll)) continue;
          if (ignoredUrls.some(u => hl === u || hl.startsWith(u))) continue;
          if (hl.includes('facebook') || hl.includes('twitter') || hl.includes('t.me') || hl.includes('whatsapp') || hl.includes('youtube') || hl.includes('instagram')) continue;
          if (ll.startsWith('join telegram') || ll.startsWith('join whatsapp')) continue;

          if (
            ll.includes('apply') || ll.includes('notif') || ll.includes('download') || ll.includes('official') || ll.includes('syllabus') || ll.includes('admit') || ll.includes('result') || ll.includes('answer') || ll.includes('correction') || ll.includes('login') || ll.includes('registration') || ll.includes('city') || ll.includes('career diary') || ll.includes('sarkari') || ll.includes('cutoff') || ll.includes('cut off') || ll.includes('c utoff') || ll.includes('score') || ll.includes('website')
          ) {
            if (
              ll.includes('career diary') ||
              ll.includes('careerdiary') ||
              ll.includes('sarkari result') ||
              hl.includes('sarkariresult') ||
              hl.includes('resultbharat') ||
              hl.includes('rojgarresult') ||
              hl.includes('bigbooster')
            ) {
              if (!hl.endsWith('.pdf') && !hl.endsWith('.jpg') && !hl.endsWith('.png') && !hl.endsWith('.jpeg')) {
                href = 'https://careerdiary.in/';
              }
            }
            if (label && href && !links[label]) links[label] = href;
          }
        }
      }
    }

    // Markdown link extraction from plain text e.g. [Click Here](http://...)
    const plainLines = html.split('\n').map(l => l.trim()).filter(Boolean);
    for (let i = 0; i < plainLines.length; i++) {
      const line = plainLines[i];
      const mdMatches = [...line.matchAll(/\[([^\]]+)\]\((https?:\/\/[^\)]+)\)/g)];
      if (mdMatches.length > 0) {
        const prevLine = cleanStr(plainLines[i - 1] || '');
        const prevLower = prevLine.toLowerCase();
        const isIntroOrMeta = prevLower.startsWith('post date') || prevLower.startsWith('short info') || prevLower.startsWith('advertisement') || prevLower.startsWith('advt') || prevLower.includes('has released') || prevLower.includes('has invited') || prevLower.includes('notification on');
        const prefix = (prevLine && !isIntroOrMeta && prevLine.length < 60 && !prevLine.includes('http') && !prevLine.includes('[')) ? prevLine : '';

        for (const m of mdMatches) {
          let label = cleanStr(m[1]);
          const href = m[2].trim();

          if (prefix && prefix !== label && !label.toLowerCase().includes(prefix.toLowerCase())) {
            label = `${prefix} ${label}`;
          }

          if (!label || !isValidImportantLinkKey(label, 140, 220)) continue;
          const ll = label.toLowerCase();
          const hl = href.toLowerCase();

          if (ignoredLabels.includes(ll)) continue;
          if (ignoredUrls.some(u => hl === u || hl.startsWith(u))) continue;
          if (hl.includes('facebook') || hl.includes('twitter') || hl.includes('t.me') || hl.includes('whatsapp') || hl.includes('youtube') || hl.includes('instagram')) continue;
          if (ll.startsWith('join telegram') || ll.startsWith('join whatsapp')) continue;

          if (!links[label]) links[label] = href;
        }
      }
    }

    // Always inject Career Diary's official Telegram & WhatsApp channels
    links['Join Telegram Channel'] = CAREER_DIARY_TELEGRAM;
    links['Join WhatsApp Channel'] = CAREER_DIARY_WHATSAPP;

    // Auto-detect specific keys and direct quick URLs
    const quickUrls = extractQuickUrlsFromContent(html, links);
    let applyUrl = quickUrls.applyUrl;
    let notificationUrl = quickUrls.notificationUrl;
    let officialUrl = quickUrls.officialUrl;
    Object.assign(links, quickUrls.links);

    let appStart = '';
    let lastDate = '';
    let examDate = '';
    Object.entries(dates).forEach(([k, v]) => {
      const kl = k.toLowerCase();
      if (!appStart && (kl.includes('start') || kl.includes('begin') || kl.includes('from'))) appStart = v;
      if (!lastDate && (kl.includes('last') || kl.includes('end') || kl.includes('closing') || kl.includes('submit'))) lastDate = v;
      if (!examDate && (kl.includes('exam date') || kl === 'exam' || kl.includes('rally') || (kl.includes('exam') && !kl.includes('city') && !kl.includes('fee')))) examDate = v;
    });

    let feeGen = '';
    let feeSc = '';
    Object.entries(fees).forEach(([k, v]) => {
      const kl = k.toLowerCase();
      if (!feeGen && (kl.includes('gen') || kl.includes('obc') || kl.includes('ur') || kl.includes('all candidates'))) feeGen = v;
      if (!feeSc && (kl.includes('sc') || kl.includes('st'))) feeSc = v;
    });

    let minAge = '';
    let maxAge = '';
    Object.entries(age).forEach(([k, v]) => {
      const kl = k.toLowerCase();
      if (!minAge && kl.includes('min')) minAge = v;
      if (!maxAge && kl.includes('max')) maxAge = v;
    });

    // 9. Mode of Selection extraction
    let selectionSteps = [];
    const modeMatch = html.match(/Mode\s+Of\s+Selection([\s\S]*?)(?:<table|SOME|Important|Join|How To|\n\s*\n\s*\n)/i);
    if (modeMatch) {
      selectionSteps = modeMatch[1]
        .split('\n')
        .map(s => s.replace(/<[^>]+>/g, '').trim())
        .filter(s => s && s.length > 2 && s.length < 80 && !s.includes(':') && !s.includes('http'));
    }
    if (selectionSteps.length === 0) {
      selectionSteps = [
        'Written Examination / CBT',
        'Physical Efficiency Test (PET) / Physical Standard Test (PST) (if applicable)',
        'Trade / Skill Test (if applicable)',
        'Document Verification (DV)',
        'Medical Examination (DME / RME)'
      ];
    }

    // Standardized Career Diary rich content
    const contentHtml = `
      <table border="1" style="width: 100%; border-collapse: collapse; margin: 16px 0; border: 2px solid #000;">
        <thead>
          <tr>
            <th colspan="2" style="background-color: #ff0080; color: #fff; text-align: center; font-weight: bold; padding: 10px; font-size: 1.15rem;">
              ${org} : ${title}<br />
              <span style="font-size: 1rem; font-weight: normal;">Short Details</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="border: 1px solid #000; padding: 8px 12px; font-weight: bold; width: 45%;">Organization Name</td>
            <td style="border: 1px solid #000; padding: 8px 12px;"><strong>${org}</strong></td>
          </tr>
          <tr>
            <td style="border: 1px solid #000; padding: 8px 12px; font-weight: bold;">Post Name</td>
            <td style="border: 1px solid #000; padding: 8px 12px;">${title}</td>
          </tr>
          <tr>
            <td style="border: 1px solid #000; padding: 8px 12px; font-weight: bold;">Total Vacancies</td>
            <td style="border: 1px solid #000; padding: 8px 12px; color: #008000; font-weight: bold;">${totalPosts || (vacancyDetails.length > 0 ? `${vacancyDetails.length} Posts` : 'Check Official Notification')}</td>
          </tr>
          ${appStart ? `<tr><td style="border: 1px solid #000; padding: 8px 12px; font-weight: bold;">Application Start Date</td><td style="border: 1px solid #000; padding: 8px 12px;">${appStart}</td></tr>` : ''}
          ${lastDate ? `<tr><td style="border: 1px solid #000; padding: 8px 12px; font-weight: bold;">Last Date for Apply</td><td style="border: 1px solid #000; padding: 8px 12px; color: #ff0000; font-weight: bold;">${lastDate}</td></tr>` : ''}
          ${applyUrl ? `<tr><td style="border: 1px solid #000; padding: 8px 12px; font-weight: bold;">Apply Online Direct Link</td><td style="border: 1px solid #000; padding: 8px 12px;"><a href="${applyUrl}" target="_blank" style="color: #0000ff; font-weight: bold;">Click Here</a></td></tr>` : ''}
        </tbody>
      </table>

      <table border="1" style="width: 100%; border-collapse: collapse; margin: 16px 0; border: 2px solid #000;">
        <thead>
          <tr>
            <th style="background-color: #008000; color: #fff; text-align: center; font-weight: bold; padding: 8px; width: 50%;">Important Dates</th>
            <th style="background-color: #008000; color: #fff; text-align: center; font-weight: bold; padding: 8px; width: 50%;">Application Fee</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="border: 1px solid #000; padding: 10px; vertical-align: top;">
              <ul style="margin: 0; padding-left: 20px; line-height: 1.8;">
                ${Object.entries(dates).length > 0 ? Object.entries(dates).map(([k, v]) => v ? `<li>⚫ <strong>${k} :</strong> ${v}</li>` : `<li>⚫ <strong>${k}</strong></li>`).join('') : `
                  <li>⚫ <strong>Online Apply Start Date :</strong> ${appStart || 'Declared / Announced'}</li>
                  <li>⚫ <strong>Online Apply Last Date :</strong> <span style="color: #ff0000;">${lastDate || 'As per notification'}</span></li>
                  <li>⚫ <strong>Exam Date :</strong> ${examDate || 'Notify Soon'}</li>
                  <li>⚫ <strong>Admit Card :</strong> Before Exam</li>
                `}
              </ul>
            </td>
            <td style="border: 1px solid #000; padding: 10px; vertical-align: top;">
              <ul style="margin: 0; padding-left: 20px; line-height: 1.8;">
                ${Object.entries(fees).length > 0 ? Object.entries(fees).map(([k, v]) => v ? `<li>⚫ <strong>${k} :</strong> ${v}</li>` : `<li>⚫ <strong>${k}</strong></li>`).join('') : `
                  <li>⚫ <strong>For General / OBC / EWS :</strong> ${feeGen || '₹ 100/-'}</li>
                  <li>⚫ <strong>For SC / ST / PH :</strong> ${feeSc || '₹ 00/-'}</li>
                `}
                ${!Object.keys(fees).some(k => k.toLowerCase().includes('payment mode')) ? '<li>⚫ <strong>Payment Mode (Online) :</strong> You can make the payment using Debit Card, Credit Card, Net Banking, UPI, IMPS, Mobile Wallet.</li>' : ''}
              </ul>
            </td>
          </tr>
        </tbody>
      </table>

      ${Object.keys(age).length > 0 || minAge || maxAge ? `
      <table border="1" style="width: 100%; border-collapse: collapse; margin: 16px 0; border: 2px solid #000;">
        <thead>
          <tr>
            <th colspan="2" style="background-color: #008000; color: #fff; text-align: center; font-weight: bold; padding: 8px;">${ageSectionHeader || 'Age Limit Details'}</th>
          </tr>
        </thead>
        <tbody>
          ${Object.entries(age).length > 0 ? `
            <tr>
              <td colspan="2" style="border: 1px solid #000; padding: 10px;">
                <ul style="margin: 0; padding-left: 20px; line-height: 1.8;">
                  ${Object.entries(age).map(([k, v]) => v ? `<li>⚫ <strong>${k} :</strong> ${v}</li>` : `<li>⚫ <strong>${k}</strong></li>`).join('')}
                </ul>
              </td>
            </tr>
          ` : `
            <tr>
              <td style="border: 1px solid #000; padding: 10px; text-align: center; width: 50%;"><strong>Minimum Age :</strong> ${minAge || '18 Years'}</td>
              <td style="border: 1px solid #000; padding: 10px; text-align: center; width: 50%;"><strong>Maximum Age :</strong> ${maxAge || '30 Years'}</td>
            </tr>
            <tr>
              <td colspan="2" style="border: 1px solid #000; padding: 8px 12px; text-align: center; color: #008000;">
                Age Relaxation Extra as per ${org} Recruitment Rules.
              </td>
            </tr>
          `}
        </tbody>
      </table>` : ''}

      <table border="1" style="width: 100%; border-collapse: collapse; margin: 16px 0; border: 2px solid #000;">
        <thead>
          <tr>
            <th colspan="3" style="background-color: #ff0080; color: #fff; text-align: center; font-weight: bold; padding: 10px; font-size: 1.15rem;">
              ${title} : Vacancy Details &amp; Eligibility Criteria
            </th>
          </tr>
          <tr style="background-color: #008000; color: #fff;">
            <th style="padding: 8px; width: 30%;">Post Name</th>
            <th style="padding: 8px; width: 15%; text-align: center;">Total Post</th>
            <th style="padding: 8px; width: 55%;">Eligibility Criteria</th>
          </tr>
        </thead>
        <tbody>
          ${vacancyDetails.length > 0 ? vacancyDetails.map(v => `
            <tr>
              <td style="border: 1px solid #000; padding: 8px 12px; font-weight: bold;">${v.postName}</td>
              <td style="border: 1px solid #000; padding: 8px 12px; text-align: center; color: #008000; font-weight: bold;">${v.totalPost}</td>
              <td style="border: 1px solid #000; padding: 8px 12px; line-height: 1.6;">${v.eligibility}</td>
            </tr>
          `).join('') : `
            <tr>
              <td style="border: 1px solid #000; padding: 8px 12px; font-weight: bold;">${title}</td>
              <td style="border: 1px solid #000; padding: 8px 12px; text-align: center;"><strong>${totalPosts || 'Various Posts'}</strong></td>
              <td style="border: 1px solid #000; padding: 8px 12px;">Candidate must possess required qualification from a recognized University/Institution in India. Read official notification for complete details.</td>
            </tr>
          `}
        </tbody>
      </table>

      <table border="1" style="width: 100%; border-collapse: collapse; margin: 16px 0; border: 2px solid #000;">
        <thead>
          <tr>
            <th style="background-color: #008000; color: #fff; text-align: center; font-weight: bold; padding: 8px;">
              ${title} : Mode Of Selection
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="border: 1px solid #000; padding: 12px 18px;">
              <ol style="margin: 0; padding-left: 20px; line-height: 1.8;">
                ${selectionSteps.map(step => `<li>${step}</li>`).join('')}
              </ol>
            </td>
          </tr>
        </tbody>
      </table>

      <table border="1" style="width: 100%; border-collapse: collapse; margin: 16px 0; border: 2px solid #000;">
        <thead>
          <tr>
            <th style="background-color: #008000; color: #fff; text-align: center; font-weight: bold; padding: 8px;">
              How To Fill ${title} Online Form
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="border: 1px solid #000; padding: 12px 18px;">
              <ol style="margin: 0; padding-left: 20px; line-height: 1.8;">
                <li>Interested candidates who wish to apply for the ${org} post can submit their application online before <strong style="color: #ff0000;">${lastDate || 'the last date'}</strong>.</li>
                <li>Use the direct link provided below under Important Links section to apply online.</li>
                <li>Alternatively, visit the official website of ${org} to complete registration.</li>
                <li>Read the official notification carefully before submitting your application.</li>
                <li>Keep scanned copies of photograph, signature, ID proof, and certificates ready.</li>
                <li>Verify all details in the preview page before final submission.</li>
                <li>Pay the application fee (if applicable) and take a final printout of your submitted application form.</li>
                <li><strong>Note –</strong> छात्रो से ये अनुरोध किया जाता है की वो अपना फॉर्म भरने से पहले Official Notification को ध्यान से जरूर पढे उसके बाद ही अपना फॉर्म भरे । (Last Date, Age Limit, &amp; Education Qualification)</li>
              </ol>
            </td>
          </tr>
        </tbody>
      </table>

      ${Object.keys(links).length > 0 ? (() => {
            const grouped = {};
            for (const [k, u] of Object.entries(links)) {
              let finalUrl = u;
              const kl = k.toLowerCase();
              const ul = (u || '').toLowerCase();
              if (kl.includes('telegram')) {
                finalUrl = CAREER_DIARY_TELEGRAM;
              } else if (kl.includes('whatsapp')) {
                finalUrl = CAREER_DIARY_WHATSAPP;
              } else if (
                kl.includes('career diary') ||
                kl.includes('careerdiary') ||
                kl.includes('sarkari result') ||
                ul.includes('sarkariresult') ||
                ul.includes('resultbharat') ||
                ul.includes('rojgarresult') ||
                ul.includes('bigbooster')
              ) {
                if (!ul.endsWith('.pdf') && !ul.endsWith('.jpg') && !ul.endsWith('.png') && !ul.endsWith('.jpeg')) {
                  finalUrl = 'https://careerdiary.in/';
                }
              }

              const match = k.match(/^(.*?)\s*(?:\((.*?)\)|-\s*(.*?)|:\s*(.*?))$/);
              if (match && (match[2] || match[3] || match[4])) {
                const base = match[1].trim();
                let type = (match[2] || match[3] || match[4]).trim();
                if (type.toLowerCase() === 'link') type = 'Click Here';
                if (!grouped[base]) grouped[base] = [];
                grouped[base].push({ type, url: finalUrl, originalKey: k });
              } else {
                if (!grouped[k]) grouped[k] = [];
                grouped[k].push({ type: 'Click Here', url: finalUrl, originalKey: k });
              }
            }

            return `
            <table border="1" style="width: 100%; border-collapse: collapse; margin: 16px 0; border: 2px solid #000;">
              <thead>
                <tr>
                  <th colspan="2" style="background-color: #ff0080; color: #fff; text-align: center; font-weight: bold; padding: 8px;">Some Useful Important Links</th>
                </tr>
              </thead>
              <tbody>
                ${Object.entries(grouped).map(([base, items]) => {
                  if (items.length === 1 && items[0].type === 'Click Here') {
                    return `
                    <tr>
                      <td style="border: 1px solid #000; padding: 8px 12px; font-weight: bold; width: 60%; text-align: center;">${base}</td>
                      <td style="border: 1px solid #000; padding: 8px 12px; text-align: center;">
                        <a href="${items[0].url}" target="_blank" style="color: #0000ff; font-weight: bold;">Click Here</a>
                      </td>
                    </tr>
                    `;
                  } else {
                    const linksHtml = items.map(item => {
                      if (typeof item.url === 'string' && item.url.startsWith('http')) {
                        return `<a href="${item.url}" target="_blank" style="color: #0000ff; font-weight: bold; display: inline-block; margin: 0 4px;">${item.type}</a>`;
                      }
                      return `<span style="color: #d32f2f; font-weight: bold; display: inline-block; margin: 0 4px;">${item.type}</span>`;
                    }).join(' | ');
                    return `
                    <tr>
                      <td style="border: 1px solid #000; padding: 8px 12px; font-weight: bold; width: 60%; text-align: center;">${base}</td>
                      <td style="border: 1px solid #000; padding: 8px 12px; text-align: center;">
                        ${linksHtml}
                      </td>
                    </tr>
                    `;
                  }
                }).join('')}
                <tr>
                  <td style="border: 1px solid #000; padding: 8px 12px; font-weight: bold; width: 60%; text-align: center;">Check Career Diary</td>
                  <td style="border: 1px solid #000; padding: 8px 12px; text-align: center;">
                    <a href="https://careerdiary.in/" target="_blank" style="color: #0000ff; font-weight: bold;">Click Here</a>
                  </td>
                </tr>
              </tbody>
            </table>`;
          })() : ''}

      <table border="1" style="width: 100%; border-collapse: collapse; margin: 16px 0; border: 2px solid #000;">
        <thead>
          <tr>
            <th style="background-color: #ff0080; color: #fff; text-align: center; font-weight: bold; padding: 8px; font-size: 1.1rem;">
              ${title} : Important Question
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="border: 1px solid #000; padding: 14px 18px; line-height: 1.8;">
              <div style="margin-bottom: 12px;">
                <strong style="color: #b91c1c;">Question: When will the online application for ${title} Start?</strong><br />
                <strong>Answer:</strong> The online application for this recruitment starts on ${appStart || 'declared schedule'}.
              </div>
              <div style="margin-bottom: 12px;">
                <strong style="color: #b91c1c;">Question: What is the last date for online application for ${title}?</strong><br />
                <strong>Answer:</strong> The last date for online application form is ${lastDate || 'as per notification'}.
              </div>
              <div style="margin-bottom: 12px;">
                <strong style="color: #b91c1c;">Question: What is the age limit for ${title}?</strong><br />
                <strong>Answer:</strong> The minimum age is ${minAge || '18 Years'} and maximum age is ${maxAge || '30 Years'}.
              </div>
              <div style="margin-bottom: 12px;">
                <strong style="color: #b91c1c;">Question: What is the eligibility for ${title}?</strong><br />
                <strong>Answer:</strong> Candidates must check the post-wise eligibility criteria table given above or refer to the official notification.
              </div>
              <div>
                <strong style="color: #b91c1c;">Question: What is the official website for ${org}?</strong><br />
                <strong>Answer:</strong> The official website is ${officialUrl || 'https://careerdiary.in/'}.
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    `.trim();

    return {
      title,
      organization: org,
      category,
      totalPosts,
      vacancies: totalPosts,
      description: shortInfo,
      content: autoLinkSocialChannels(contentHtml),
      slug: cleanSlug(title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')),
      seoTitle: title,
      seoDescription: shortInfo.slice(0, 160),
      importantDates: dates,
      applicationFee: fees,
      ageLimit: age,
      importantLinks: links,
      vacancyDetails,
      applyUrl,
      notificationUrl,
      officialUrl,
      appStart,
      lastDate,
      examDate,
      feeGen,
      feeSc,
      minAge,
      maxAge,
    };
  };

  const executeImport = (raw, sourceUrl = '') => {
    if (!raw) return false;

    // Guard: A single URL string must NOT be treated as raw HTML/text content
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if ((trimmed.startsWith('http://') || trimmed.startsWith('https://')) && !trimmed.includes('\n') && !trimmed.includes('<')) {
        return false;
      }
    }

    // Check if raw is already an object or WordPress post
    let p = null;
    let text = typeof raw === 'string' ? raw.trim() : '';

    if (typeof raw === 'object') {
      p = Array.isArray(raw) ? raw[0] : (raw.data || raw);
    } else if ((text.startsWith('{') && text.endsWith('}')) || (text.startsWith('[') && text.endsWith(']'))) {
      try {
        const parsed = JSON.parse(text);
        p = Array.isArray(parsed) ? parsed[0] : parsed;
      } catch (e) {
        p = null;
      }
    } else if (text.includes(':') && !text.startsWith('<')) {
      if (
        text.includes('"importantLinks"') ||
        text.includes('"important_links"') ||
        text.includes('"title"') ||
        text.includes('"content"') ||
        text.includes('"acf"')
      ) {
        try {
          const parsed = JSON.parse(`{ ${text} }`);
          p = parsed;
        } catch (e) {
          // continue
        }
      }
    }

    // 1. If it's a WordPress ACF Post
    if (p && (p.acf || p.long_post_title || (p.data && p.data.acf))) {
      const wpData = p.acf ? p : (p.data?.acf ? p.data : null);
      if (wpData) {
        const wpParsed = parseWordPressPost(wpData);
        if (wpParsed) {
          const quickUrlsWp = extractQuickUrlsFromContent(wpParsed.content || '', wpParsed.importantLinks || {});
          setForm(prev => ({
            ...prev,
            title: wpParsed.title || prev.title,
            organization: wpParsed.organization || prev.organization,
            category: wpParsed.category || prev.category,
            totalPosts: wpParsed.totalPosts || prev.totalPosts,
            vacancies: wpParsed.vacancies || prev.vacancies,
            description: wpParsed.description || prev.description,
            content: wpParsed.content || prev.content,
            slug: cleanSlug(wpParsed.slug || prev.slug),
            seoTitle: wpParsed.seoTitle || prev.seoTitle,
            seoDescription: wpParsed.seoDescription || prev.seoDescription,
            importantDates: sanitizeMetaRecord({ ...(prev.importantDates || {}), ...wpParsed.importantDates }),
            applicationFee: sanitizeMetaRecord({ ...(prev.applicationFee || {}), ...wpParsed.applicationFee }),
            ageLimit: sanitizeMetaRecord({ ...(prev.ageLimit || {}), ...wpParsed.ageLimit }),
            importantLinks: sanitizeMetaRecord({
              ...(prev.importantLinks || {}),
              ...wpParsed.importantLinks,
              ...quickUrlsWp.links,
              'Join Telegram Channel': CAREER_DIARY_TELEGRAM,
              'Join WhatsApp Channel': CAREER_DIARY_WHATSAPP
            }),
            applyUrl: wpParsed.applyUrl || quickUrlsWp.applyUrl || prev.applyUrl,
            notificationUrl: wpParsed.notificationUrl || quickUrlsWp.notificationUrl || prev.notificationUrl,
            officialUrl: wpParsed.officialUrl || quickUrlsWp.officialUrl || prev.officialUrl,
            appStart: wpParsed.appStart || prev.appStart,
            lastDate: wpParsed.lastDate || prev.lastDate,
            examDate: wpParsed.examDate || prev.examDate,
            feeGen: wpParsed.feeGen || prev.feeGen,
            feeSc: wpParsed.feeSc || prev.feeSc,
            minAge: wpParsed.minAge || prev.minAge,
            maxAge: wpParsed.maxAge || prev.maxAge,
          }));

          setShowMetadata(true);
          if (visualEditorRef.current && wpParsed.content) {
            visualEditorRef.current.innerHTML = wpParsed.content;
          }
          setImportUrl('');
          const checkSlug = wpParsed.slug || (wpParsed.title ? wpParsed.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : '');
          const checkTitle = (wpParsed.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          const existing = jobs.find(j => 
            (checkSlug && j.id && j.id.toLowerCase() === checkSlug.toLowerCase()) ||
            (wpParsed.title && j.title && j.title.trim().toLowerCase() === wpParsed.title.trim().toLowerCase()) ||
            (checkTitle && j.title && (j.title || '').toLowerCase().replace(/[^a-z0-9]/g, '') === checkTitle)
          );
          if (existing) {
            setEditingJobId(existing.id);
            showToast(`ℹ️ Post exists in database ("${existing.title}"). Publishing will UPDATE it without creating duplicates.`, 'info');
          } else {
            setEditingJobId(null);
            showToast(`✅ Post data, organization, dates, and ${Object.keys(wpParsed.importantLinks).length} links imported successfully!`, 'success');
          }
          return true;
        }
      }
    }

    // 2. Standard JSON object / snippet import
    if (p && typeof p === 'object') {
      const rawTitle = typeof p.title === 'object' && p.title ? p.title.rendered : p.title;
      const rawContent = typeof p.content === 'object' && p.content ? p.content.rendered : (p.content || p.htmlContent || p.html);
      const rawShort = typeof p.excerpt === 'object' && p.excerpt ? p.excerpt.rendered : (p.short_info || p.uniqueDescription || p.description);
      const importedTitle = cleanStr(rawTitle || p.post_title || '');
      const importedContent = cleanStr(rawContent || '');
      const importedShort = cleanStr(rawShort || '');

      // Extract Important Links
      const explicitRawLinks = p.importantLinks || p.important_links || p.links;
      const isObjectFallbackLinks = !explicitRawLinks && Boolean(p['Apply Online'] || p['Official Website']);
      const rawLinks = explicitRawLinks || (isObjectFallbackLinks ? p : null);
      let extractedLinks = {};
      let extractedApply = p.applyUrl || p.apply_url || '';
      let extractedNotif = p.notificationUrl || p.notification_url || '';
      let extractedOfficial = p.officialUrl || p.official_url || '';

      if (rawLinks && typeof rawLinks === 'object') {
        if (Array.isArray(rawLinks)) {
          rawLinks.forEach(item => {
            if (item && typeof item === 'object') {
              const label = cleanStr(item.label || item.key || item.name || item.title || 'Important Link');
              const url = item.url || item.link || item.href || item.value || '';
              if (label && url && isValidMetaKey(label, 140, 220)) extractedLinks[label] = url;
            } else if (typeof item === 'string' && item.startsWith('http')) {
              extractedLinks['Important Link'] = item;
            }
          });
        } else {
          Object.entries(rawLinks).forEach(([k, v]) => {
            const label = cleanStr(k);
            const url = typeof v === 'string' ? v.trim() : (v?.url || v?.link || '');
            if (!label || !url || !isValidMetaKey(label, 140, 220)) return;
            if (isObjectFallbackLinks && !/^(?:https?:\/\/|\/[a-z0-9_-])/i.test(url)) return;
            extractedLinks[label] = url;
          });
        }

        // Auto-detect applyUrl, notificationUrl, officialUrl
        Object.entries(extractedLinks).forEach(([k, v]) => {
          const kl = k.toLowerCase();
          if (!extractedApply && (kl.includes('apply') || kl.includes('registration') || kl.includes('online form'))) {
            extractedApply = v;
          }
          if (!extractedNotif && (kl.includes('notif') || kl.includes('pdf') || kl.includes('advertisement') || kl.includes('advt') || kl.includes('brochure'))) {
            extractedNotif = v;
          }
          if (!extractedOfficial && (kl.includes('official') || kl.includes('website') || kl.includes('portal') || kl.includes('home'))) {
            extractedOfficial = v;
          }
        });
      }

      // Guarantee Career Diary official channels are present
      extractedLinks['Join Telegram Channel'] = extractedLinks['Join Telegram Channel'] || CAREER_DIARY_TELEGRAM;
      extractedLinks['Join WhatsApp Channel'] = extractedLinks['Join WhatsApp Channel'] || CAREER_DIARY_WHATSAPP;

      // Extract Dates
      const rawDates = p.importantDates || p.important_dates || {};
      let extractedDates = {};
      if (rawDates && typeof rawDates === 'object' && !Array.isArray(rawDates)) {
        Object.entries(rawDates).forEach(([k, v]) => {
          const ck = cleanStr(k);
          if (ck && v && isValidMetaKey(ck)) extractedDates[ck] = cleanStr(v);
        });
      } else if (Array.isArray(rawDates)) {
        rawDates.forEach(d => {
          const ck = d && d.key ? cleanStr(d.key) : '';
          if (ck && d.value && isValidMetaKey(ck)) extractedDates[ck] = cleanStr(d.value);
        });
      }

      let extractedAppStart = p.appStart || p.apply_start || rawDates.applyStart || rawDates.appStart || rawDates.start || '';
      let extractedLastDate = p.lastDate || p.appLast || p.last_date || rawDates.lastDate || rawDates.appLast || rawDates.last || '';
      let extractedExamDate = p.examDate || p.exam_date || rawDates.examDate || rawDates.exam || '';

      // Extract Fees
      const rawFees = p.applicationFee || p.application_fee || {};
      let extractedFees = {};
      if (rawFees && typeof rawFees === 'object' && !Array.isArray(rawFees)) {
        Object.entries(rawFees).forEach(([k, v]) => {
          const ck = cleanStr(k);
          if (ck && v && isValidMetaKey(ck)) extractedFees[ck] = cleanStr(v);
        });
      } else if (Array.isArray(rawFees)) {
        rawFees.forEach(f => {
          const ck = f && f.key ? cleanStr(f.key) : '';
          if (ck && f.value && isValidMetaKey(ck)) extractedFees[ck] = cleanStr(f.value);
        });
      }
      let extractedFeeGen = p.feeGen || p.fee_gen || rawFees.General || rawFees.general || rawFees.Gen || '';
      let extractedFeeSc = p.feeSc || p.fee_sc || rawFees['SC / ST'] || rawFees.SC || rawFees.sc || '';

      // Extract Age Limits
      const rawAge = p.ageLimit || p.age_limit || {};
      let extractedAge = {};
      if (rawAge && typeof rawAge === 'object' && !Array.isArray(rawAge)) {
        Object.entries(rawAge).forEach(([k, v]) => {
          const ck = cleanStr(k);
          if (ck && v && isValidMetaKey(ck)) extractedAge[ck] = cleanStr(v);
        });
      } else if (Array.isArray(rawAge)) {
        rawAge.forEach(a => {
          const ck = a && a.key ? cleanStr(a.key) : '';
          if (ck && a.value && isValidMetaKey(ck)) extractedAge[ck] = cleanStr(a.value);
        });
      }
      let extractedMinAge = p.minAge || p.min_age || rawAge.min || rawAge.minimum || '';
      let extractedMaxAge = p.maxAge || p.max_age || rawAge.max || rawAge.maximum || '';

      const finalImportedContent = autoLinkSocialChannels(importedContent);

      setForm(prev => ({
        ...prev,
        title: importedTitle || prev.title,
        category: p.category ? p.category.toUpperCase() : (p.category_id || prev.category),
        totalPosts: p.total_post || p.totalPosts || p.vacancies || prev.totalPosts,
        vacancies: p.total_post || p.totalPosts || p.vacancies || prev.vacancies,
        description: importedShort || prev.description,
        content: finalImportedContent || prev.content,
        seoTitle: cleanStr(p.seo_title || importedTitle || prev.seoTitle),
        seoKeywords: p.seo_keywords || prev.seoKeywords,
        seoDescription: cleanStr(p.seo_description || importedShort || prev.seoDescription),
        organization: cleanStr(p.organization || prev.organization),
        slug: cleanSlug(p.slug || importedTitle || prev.slug),
        applyUrl: extractedApply || prev.applyUrl,
        notificationUrl: extractedNotif || prev.notificationUrl,
        officialUrl: extractedOfficial || prev.officialUrl,
        appStart: extractedAppStart || prev.appStart,
        lastDate: extractedLastDate || prev.lastDate,
        examDate: extractedExamDate || prev.examDate,
        feeGen: extractedFeeGen || prev.feeGen,
        feeSc: extractedFeeSc || prev.feeSc,
        minAge: extractedMinAge || prev.minAge,
        maxAge: extractedMaxAge || prev.maxAge,
        importantLinks: sanitizeMetaRecord({
          ...(prev.importantLinks || {}),
          ...extractedLinks,
          'Join Telegram Channel': CAREER_DIARY_TELEGRAM,
          'Join WhatsApp Channel': CAREER_DIARY_WHATSAPP
        }),
        importantDates: sanitizeMetaRecord({
          ...(prev.importantDates || {}),
          ...extractedDates
        }),
        applicationFee: sanitizeMetaRecord({
          ...(prev.applicationFee || {}),
          ...extractedFees
        }),
        ageLimit: sanitizeMetaRecord({
          ...(prev.ageLimit || {}),
          ...extractedAge
        }),
        faqImage: p.faqImage || p.postImage || p.bannerImage || prev.faqImage || '',
        faqImageLink: p.faqImageLink || prev.faqImageLink || '',
        faqImageCaption: p.faqImageCaption || prev.faqImageCaption || '',
        postImage: p.faqImage || p.postImage || p.bannerImage || prev.postImage || '',
        bannerImage: p.faqImage || p.postImage || p.bannerImage || prev.bannerImage || ''
      }));

      setShowMetadata(true);
      if (visualEditorRef.current && finalImportedContent) {
        visualEditorRef.current.innerHTML = finalImportedContent;
        
      }
      setImportUrl('');
      const linkCount = Object.keys(extractedLinks).length;
      const checkSlug2 = p.slug || (importedTitle ? importedTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : '');
      const checkTitle2 = (importedTitle || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const existing2 = jobs.find(j => 
        (checkSlug2 && j.id && j.id.toLowerCase() === checkSlug2.toLowerCase()) ||
        (importedTitle && j.title && j.title.trim().toLowerCase() === importedTitle.trim().toLowerCase()) ||
        (checkTitle2 && j.title && (j.title || '').toLowerCase().replace(/[^a-z0-9]/g, '') === checkTitle2)
      );
      if (existing2) {
        setEditingJobId(existing2.id);
        showToast(`ℹ️ Post exists in database ("${existing2.title}"). Publishing will UPDATE it without creating duplicates.`, 'info');
      } else {
        setEditingJobId(null);
        showToast(`✅ Post data and ${linkCount > 0 ? `${linkCount} important links` : 'tables'} imported successfully!`, 'success');
      }
      return true;
    }

    // 3. Universal HTML code or Raw Webpage Text import (Result Bharat, Sarkari Result, Rojgar Result, Bigbooster, etc.)
    const isHtml = text.includes('<') && text.includes('>');
    const textLower = text.toLowerCase();
    const isJobText = textLower.includes('important date') || 
                      textLower.includes('post name') || 
                      textLower.includes('application fee') || 
                      textLower.includes('recruitment') || 
                      textLower.includes('eligibility') ||
                      textLower.includes('online form') ||
                      textLower.includes('admit card') ||
                      textLower.includes('result') ||
                      textLower.includes('score card') ||
                      textLower.includes('answer key') ||
                      textLower.includes('syllabus') ||
                      textLower.includes('admission') ||
                      textLower.includes('exam date') ||
                      textLower.includes('total vacancies') ||
                      textLower.includes('sarkari');

    if (isHtml || isJobText) {
      try {
        const parsed = parseUniversalJobHtml(text, sourceUrl || importUrl);
        console.log("parseUniversalJobHtml result:", parsed);
        if (parsed && (parsed.title || parsed.content)) {
          const finalUniversalContent = autoLinkSocialChannels(parsed.content || '');
          const quickUrlsUni = extractQuickUrlsFromContent(finalUniversalContent, parsed.importantLinks || {});
          setForm(prev => ({
            ...prev,
            title: parsed.title || prev.title,
            organization: parsed.organization || prev.organization,
            category: parsed.category || prev.category,
            totalPosts: parsed.totalPosts || prev.totalPosts,
            vacancies: parsed.vacancies || prev.vacancies,
            description: parsed.description || prev.description,
            content: finalUniversalContent || prev.content,
            slug: cleanSlug(parsed.slug || prev.slug),
            seoTitle: parsed.seoTitle || prev.seoTitle,
            seoDescription: parsed.seoDescription || prev.seoDescription,
            importantDates: sanitizeMetaRecord({ ...(prev.importantDates || {}), ...parsed.importantDates }),
            applicationFee: sanitizeMetaRecord({ ...(prev.applicationFee || {}), ...parsed.applicationFee }),
            ageLimit: sanitizeMetaRecord({ ...(prev.ageLimit || {}), ...parsed.ageLimit }),
            vacancyDetails: (parsed.vacancyDetails && parsed.vacancyDetails.length > 0) ? parsed.vacancyDetails : (prev.vacancyDetails || []),
            importantLinks: sanitizeMetaRecord({
              ...(prev.importantLinks || {}),
              ...parsed.importantLinks,
              ...quickUrlsUni.links,
              'Join Telegram Channel': CAREER_DIARY_TELEGRAM,
              'Join WhatsApp Channel': CAREER_DIARY_WHATSAPP
            }),
            applyUrl: parsed.applyUrl || quickUrlsUni.applyUrl || prev.applyUrl,
            notificationUrl: parsed.notificationUrl || quickUrlsUni.notificationUrl || prev.notificationUrl,
            officialUrl: parsed.officialUrl || quickUrlsUni.officialUrl || prev.officialUrl,
            appStart: parsed.appStart || prev.appStart,
            lastDate: parsed.lastDate || prev.lastDate,
            examDate: parsed.examDate || prev.examDate,
            feeGen: parsed.feeGen || prev.feeGen,
            feeSc: parsed.feeSc || prev.feeSc,
            minAge: parsed.minAge || prev.minAge,
            maxAge: parsed.maxAge || prev.maxAge,
          }));

          setShowMetadata(true);

          if (visualEditorRef.current && finalUniversalContent) {
            visualEditorRef.current.innerHTML = finalUniversalContent;
          }
          setImportUrl('');
          const linksCount = Object.keys(parsed.importantLinks).length;
          const datesCount = Object.keys(parsed.importantDates).length;
          const vacCount = (parsed.vacancyDetails && parsed.vacancyDetails.length > 0) ? parsed.vacancyDetails.length : 0;
          const checkSlug3 = parsed.slug || (parsed.title ? parsed.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : '');
          const checkTitle3 = (parsed.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          const existing3 = jobs.find(j => 
            (checkSlug3 && j.id && j.id.toLowerCase() === checkSlug3.toLowerCase()) ||
            (parsed.title && j.title && j.title.trim().toLowerCase() === parsed.title.trim().toLowerCase()) ||
            (checkTitle3 && j.title && (j.title || '').toLowerCase().replace(/[^a-z0-9]/g, '') === checkTitle3)
          );
          if (existing3) {
            setEditingJobId(existing3.id);
            showToast(`ℹ️ Post exists in database ("${existing3.title}"). Publishing will UPDATE it without creating duplicates.`, 'info');
          } else {
            setEditingJobId(null);
            showToast(`✅ Imported: ${parsed.title || parsed.organization}, ${vacCount > 0 ? `${vacCount} Posts with Eligibility, ` : ''}${datesCount} Dates & ${linksCount} Links!`, 'success');
          }
          return true;
        }
      } catch (err) {
        console.warn('Universal HTML parse error:', err);
      }
    }

    return false;
  };

  const handleImportData = async (urlOverride = '') => {
    const raw = (typeof urlOverride === 'string' && urlOverride.trim()) ? urlOverride.trim() : importUrl.trim();
    if (!raw) {
      showToast('Please paste a URL, JSON snippet, or HTML to import.', 'info');
      return;
    }

    const isSingleUrl = (raw.startsWith('http://') || raw.startsWith('https://')) && !raw.includes('\n') && !raw.includes('<');

    // 1. If it's NOT a single-line URL (e.g. JSON snippet, copied full-page text, or HTML code), parse directly
    if (!isSingleUrl) {
      if (executeImport(raw)) return;
    }

    // 2. If it IS a URL, fetch it from URL!
    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      setIsImporting(true);
      showToast('⏳ Fetching post data from URL...', 'info');

      let targetObj;
      try {
        targetObj = new URL(raw);
      } catch (e) {
        setIsImporting(false);
        showToast('Invalid URL format', 'error');
        return;
      }

      const segments = targetObj.pathname.split('/').filter(Boolean);
      const lastSeg = segments[segments.length - 1];
      const pParam = targetObj.searchParams.get('p') || targetObj.searchParams.get('id');

      const tryProcessWpJson = (data) => {
        if (!data) return false;
        const post = Array.isArray(data) ? data[0] : data;
        if (post && (post.acf || post.title || post.content || post.long_post_title)) {
          return executeImport(post, raw);
        }
        return false;
      };

      try {
        // Step 1: Direct WordPress REST API fetch (Fastest & CORS supported natively by WP)
        if (raw.includes('/wp-json/wp/v2/posts')) {
          try {
            const ctrl = new AbortController();
            const to = setTimeout(() => ctrl.abort(), 6000);
            const res = await fetch(raw, { signal: ctrl.signal, headers: { 'Accept': 'application/json' } });
            clearTimeout(to);
            if (res.ok) {
              const data = await res.json();
              if (tryProcessWpJson(data)) {
                setIsImporting(false);
                return;
              }
            }
          } catch (e) {
            console.warn('Direct WP endpoint fetch failed:', e);
          }
        }

        if (lastSeg && !lastSeg.includes('.') && !lastSeg.startsWith('wp-')) {
          const directWpUrl = `${targetObj.origin}/wp-json/wp/v2/posts?slug=${encodeURIComponent(lastSeg)}`;
          try {
            const ctrl = new AbortController();
            const to = setTimeout(() => ctrl.abort(), 6000);
            const res = await fetch(directWpUrl, { signal: ctrl.signal, headers: { 'Accept': 'application/json' } });
            clearTimeout(to);
            if (res.ok) {
              const data = await res.json();
              if (tryProcessWpJson(data)) {
                setIsImporting(false);
                return;
              }
            }
          } catch (e) {
            console.warn('Direct WP slug fetch failed:', e);
          }
        }

        if (pParam) {
          const directWpIdUrl = `${targetObj.origin}/wp-json/wp/v2/posts/${encodeURIComponent(pParam)}`;
          try {
            const ctrl = new AbortController();
            const to = setTimeout(() => ctrl.abort(), 6000);
            const res = await fetch(directWpIdUrl, { signal: ctrl.signal, headers: { 'Accept': 'application/json' } });
            clearTimeout(to);
            if (res.ok) {
              const data = await res.json();
              if (tryProcessWpJson(data)) {
                setIsImporting(false);
                return;
              }
            }
          } catch (e) {
            console.warn('Direct WP ID fetch failed:', e);
          }
        }

        // Step 2: Fetch via internal /api/proxy (Vite dev server or serverless backend)
        try {
          const proxyUrl = `/api/proxy?url=${encodeURIComponent(raw)}&_t=${Date.now()}`;
          const ctrl = new AbortController();
          const timeoutId = setTimeout(() => ctrl.abort(), 12000);
          const res = await fetch(proxyUrl, { signal: ctrl.signal });
          clearTimeout(timeoutId);

          if (res.ok) {
            const contentType = res.headers.get('content-type') || '';
            if (contentType.includes('application/json')) {
              const result = await res.json();
              if (result && result.success) {
                if (result.type === 'wordpress_acf' || result.type === 'json') {
                  if (executeImport(result.data, raw)) {
                    setIsImporting(false);
                    return;
                  }
                } else if (result.type === 'html') {
                  if (executeImport(result.html, raw)) {
                    setIsImporting(false);
                    return;
                  }
                }
              } else if (result && (result.acf || result.title)) {
                if (executeImport(result, raw)) {
                  setIsImporting(false);
                  return;
                }
              }
            } else {
              const htmlText = await res.text();
              // Prevent importing our own fallback index.html if proxy doesn't exist
              if (!htmlText.includes('<title>CAREER DIARY') && !htmlText.includes('id="root"')) {
                if (executeImport(htmlText, raw)) {
                  setIsImporting(false);
                  return;
                }
              }
            }
          }
        } catch (e) {
          console.warn('Internal /api/proxy fetch failed:', e);
        }

        // Step 3: Fallback to reliable public proxies for WP endpoint
        if (lastSeg && !lastSeg.includes('.') && !lastSeg.startsWith('wp-')) {
          const directWpUrl = `${targetObj.origin}/wp-json/wp/v2/posts?slug=${encodeURIComponent(lastSeg)}`;
          const publicProxies = [
            `https://api.allorigins.win/raw?url=${encodeURIComponent(directWpUrl)}`,
            `https://corsproxy.io/?url=${encodeURIComponent(directWpUrl)}`,
            `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(directWpUrl)}`,
            `https://thingproxy.freeboard.io/fetch/${directWpUrl}`,
          ];

          for (const pUrl of publicProxies) {
            try {
              const ctrl = new AbortController();
              const to = setTimeout(() => ctrl.abort(), 6000);
              const res = await fetch(pUrl, { signal: ctrl.signal });
              clearTimeout(to);
              if (res.ok) {
                const data = await res.json();
                if (tryProcessWpJson(data)) {
                  setIsImporting(false);
                  return;
                }
              }
            } catch (e) {
              // continue next
            }
          }
        }

        // Step 4: Fallback to reliable public proxies for raw HTML
        const publicHtmlProxies = [
          `https://corsproxy.io/?url=${encodeURIComponent(raw)}`,
          `https://api.allorigins.win/raw?url=${encodeURIComponent(raw)}`,
          `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(raw)}`,
          `https://thingproxy.freeboard.io/fetch/${raw}`,
        ];

        for (const pUrl of publicHtmlProxies) {
          try {
            const ctrl = new AbortController();
            const to = setTimeout(() => ctrl.abort(), 8000);
            const res = await fetch(pUrl, { signal: ctrl.signal });
            clearTimeout(to);
            if (res.ok) {
              const text = await res.text();
              if (text && text.includes('<') && text.includes('>')) {
                if (executeImport(text, raw)) {
                  setIsImporting(false);
                  return;
                }
              }
            }
          } catch (e) {
            // continue next
          }
        }

        // Step 5: Try allorigins get JSON wrapper
        try {
          const allOriginsUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(raw)}`;
          const ctrl = new AbortController();
          const to = setTimeout(() => ctrl.abort(), 8000);
          const res = await fetch(allOriginsUrl, { signal: ctrl.signal });
          clearTimeout(to);
          if (res.ok) {
            const json = await res.json();
            if (json && json.contents) {
              if (executeImport(json.contents, raw)) {
                setIsImporting(false);
                return;
              }
            }
          }
        } catch (e) {
          console.warn('allorigins get error:', e);
        }

        // Step 6: Direct HTML fetch if allowed by remote server CORS
        try {
          const ctrl = new AbortController();
          const timeoutId = setTimeout(() => ctrl.abort(), 3000);
          const res = await fetch(raw, { signal: ctrl.signal });
          clearTimeout(timeoutId);
          if (res.ok) {
            const htmlText = await res.text();
            if (executeImport(htmlText, raw)) {
              setIsImporting(false);
              return;
            }
          }
        } catch (e) {
          console.warn('Direct fetch blocked by CORS:', e);
        }

      } finally {
        setIsImporting(false);
      }

      // Step 7: Fallback to in-app dialog if all automatic fetches failed
      showToast('⚠️ Direct URL fetch was restricted. Paste HTML or JSON below to import instantly:', 'info');
      setInsertModal({
        isOpen: true,
        type: 'import',
        title: 'Paste & Import Post Content',
        label: 'External URL fetch was restricted. Paste the post HTML or JSON snippet below to auto-fill all fields:',
        placeholder: 'Paste post HTML table code or JSON snippet here...',
        value: '',
      });
      return;
    }

    showToast('💡 Tip: Paste a URL, JSON snippet, or HTML table code to auto-import fields', 'info');
  };

  const buildJobPayloadFromForm = (targetStatus) => {
    const isDraft = targetStatus === 'Draft';
    const baseSlug = cleanSlug(form.slug || form.title);
    const baseId = cleanJobId(form.slug || form.title);
    const normalizeStr = s => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const cleanFormTitle = normalizeStr(form.title);

    // Prefer explicit editingJobId match first so edits always update the active post in place
    const editingMatch = editingJobId
      ? jobs.find(j => j && (j.id === editingJobId || cleanJobId(j.id) === cleanJobId(editingJobId) || cleanSlug(j.id) === cleanSlug(editingJobId)))
      : null;

    // Otherwise fall back to slug / ID / exact title / normalized title match to avoid duplicates
    const existingJob = editingMatch || jobs.find(j =>
      j && (
        (baseId && (cleanJobId(j.id) === baseId || cleanJobId(j.slug) === baseId)) ||
        (baseSlug && (cleanSlug(j.id) === baseSlug || cleanSlug(j.slug) === baseSlug)) ||
        (form.title && j.title && j.title.trim().toLowerCase() === form.title.trim().toLowerCase()) ||
        (cleanFormTitle && j.title && normalizeStr(j.title) === cleanFormTitle)
      )
    );

    const isExplicitEdit = Boolean(editingJobId);
    const isUpdate = Boolean(existingJob);
    const resolvedExistingId = existingJob?.id ? (cleanJobId(existingJob.id) || cleanSlug(existingJob.id)) : '';
    const finalSlug = resolvedExistingId || cleanJobId(baseSlug) || baseId || (isDraft ? `draft-${Date.now()}` : '');
    const previousIdCandidate = editingJobId || existingJob?.id || '';
    const previousId = previousIdCandidate && cleanJobId(previousIdCandidate) !== finalSlug ? previousIdCandidate : '';

    const safeDates = sanitizeMetaRecord({
      ...(isExplicitEdit ? {} : sanitizeMetaRecord(existingJob?.importantDates || existingJob?.important_dates || {})),
      ...sanitizeMetaRecord(form.importantDates || {}),
      ...(form.appStart ? { applyStart: form.appStart.trim() } : {}),
      ...(form.lastDate ? { lastDate: form.lastDate.trim() } : {}),
      ...(form.examDate ? { examDate: form.examDate.trim() } : {}),
    });
    const safeFees = sanitizeMetaRecord({
      ...(isExplicitEdit ? {} : sanitizeMetaRecord(existingJob?.applicationFee || existingJob?.application_fee || {})),
      ...sanitizeMetaRecord(form.applicationFee || {}),
      ...(form.feeGen ? { General: form.feeGen.trim() } : {}),
      ...(form.feeSc ? { 'SC / ST': form.feeSc.trim() } : {}),
    });
    const safeAge = sanitizeMetaRecord({
      ...(isExplicitEdit ? {} : sanitizeMetaRecord(existingJob?.ageLimit || existingJob?.age_limits || {})),
      ...sanitizeMetaRecord(form.ageLimit || {}),
      ...(form.minAge ? { 'Minimum Age': form.minAge.trim() } : {}),
      ...(form.maxAge ? { 'Maximum Age': form.maxAge.trim() } : {}),
    });
    const safeLinks = sanitizeMetaRecord({
      ...(isExplicitEdit ? {} : sanitizeMetaRecord(existingJob?.importantLinks || existingJob?.important_links || {})),
      ...sanitizeMetaRecord(form.importantLinks || {}),
      ...(form.applyUrl ? { 'Apply Online': form.applyUrl.trim() } : {}),
      ...(form.notificationUrl ? { 'Download Official Notification PDF': form.notificationUrl.trim() } : {}),
      ...(form.officialUrl ? { 'Official Website': form.officialUrl.trim() } : {}),
      'Join Telegram Channel': 'https://t.me/careerdiary',
      'Join WhatsApp Channel': 'https://whatsapp.com/channel/0029Va4bvoj6rsQxfA1Pzx2u'
    });

    const editorHtml = visualEditorRef.current ? visualEditorRef.current.innerHTML : form.content;
    const rawContent = editorHtml || (form.content || '').trim() || (existingJob?.content ?? '');
    const cleanContent = autoLinkSocialChannels(rawContent).trim();
    const cleanHtmlContent = autoLinkSocialChannels(editorHtml || (form.content || '').trim() || (existingJob?.htmlContent ?? existingJob?.content ?? '')).trim();
    const todayDateStr = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' });
    const resolvedImage = (form.faqImage || form.postImage || form.bannerImage || '').trim();

    const jobPayload = {
      ...(existingJob || {}),
      ...(previousId ? { _previousId: previousId } : {}),
      id: finalSlug,
      slug: finalSlug,
      title: form.title.trim(),
      status: isDraft ? 'Draft' : 'Published',
      category: form.category || (existingJob ? existingJob.category : 'LATEST JOB'),
      secondaryCategories: form.secondaryCategories || existingJob?.secondaryCategories || [],
      additionalCategories: form.secondaryCategories || existingJob?.additionalCategories || [],
      organization: form.organization.trim() || (existingJob ? existingJob.organization : 'Career Diary Alert'),
      vacancies: form.totalPosts.trim() || form.vacancies.trim() || (existingJob ? existingJob.vacancies : 'Various'),
      totalPosts: form.totalPosts.trim() || form.vacancies.trim() || (existingJob ? existingJob.totalPosts : 'Various'),
      displayOrder: Number(form.displayOrder) || (existingJob?.displayOrder ?? 0),
      featured: Boolean(form.featured || form.isFeatured),
      isFeatured: Boolean(form.featured || form.isFeatured),
      isTopCard: Boolean(form.featured || form.isFeatured),
      isTopForm: Boolean(form.isTopForm),
      isLatestUpdate: Boolean(form.isLatestUpdate),
      isLatest: Boolean(form.isLatestUpdate),
      isBreakingNews: Boolean(form.isBreakingNews),
      featuredOrder: (form.featured || form.isFeatured)
        ? (form.featuredOrder !== undefined && form.featuredOrder !== '' && Number.isFinite(Number(form.featuredOrder))
            ? Number(form.featuredOrder)
            : (existingJob?.featuredOrder ?? 0))
        : null,
      featuredSlot: (form.featured || form.isFeatured)
        ? (form.featuredOrder !== undefined && form.featuredOrder !== '' && Number.isFinite(Number(form.featuredOrder))
            ? Number(form.featuredOrder)
            : (typeof existingJob?.featuredSlot === 'number' ? existingJob.featuredSlot : 0))
        : null,
      latestOrder: Number(form.latestOrder) || (existingJob?.latestOrder ?? 0),
      lastDate: form.lastDate.trim() || (existingJob?.lastDate ?? ''),
      appLast: form.lastDate.trim() || (existingJob?.appLast ?? ''),
      appStart: form.appStart.trim() || (existingJob?.appStart ?? ''),
      badge: form.badge !== undefined ? form.badge : (existingJob?.badge ?? (isDraft ? 'Draft' : 'New!')),
      bannerColor: form.bannerColor || (existingJob?.bannerColor ?? 'pink'),
      description: form.description.trim() || (existingJob?.description ?? ''),
      uniqueDescription: form.description.trim() || (existingJob?.uniqueDescription ?? ''),
      shortInfo: form.description.trim() || (existingJob?.shortInfo ?? ''),
      content: cleanContent,
      htmlContent: cleanHtmlContent,
      seoTitle: form.seoTitle.trim() || form.title.trim(),
      seoKeywords: form.seoKeywords.trim() || (existingJob?.seoKeywords ?? ''),
      seoDescription: form.seoDescription.trim() || form.description.trim() || (existingJob?.seoDescription ?? ''),
      applyUrl: form.applyUrl.trim() || (existingJob?.applyUrl ?? ''),
      notificationUrl: form.notificationUrl.trim() || (existingJob?.notificationUrl ?? ''),
      notificationPdfData: (form.notificationPdfData || existingJob?.notificationPdfData || '').trim(),
      officialUrl: form.officialUrl.trim() || (existingJob?.officialUrl ?? ''),
      state: form.state.trim() || (existingJob?.state ?? 'All India'),
      feeGen: form.feeGen.trim() || (existingJob?.feeGen ?? '₹100'),
      feeSc: form.feeSc.trim() || (existingJob?.feeSc ?? '₹0'),
      minAge: form.minAge.trim() || (existingJob?.minAge ?? '18 Years'),
      maxAge: form.maxAge.trim() || (existingJob?.maxAge ?? '37 Years'),
      qualification: form.qualification.trim() || (existingJob?.qualification ?? 'As per notification'),
      vacancyDetails: (form.vacancyDetails && form.vacancyDetails.length > 0) ? form.vacancyDetails : (existingJob?.vacancyDetails || []),
      vacancy_details: (form.vacancyDetails && form.vacancyDetails.length > 0) ? form.vacancyDetails : (existingJob?.vacancy_details || []),
      importantDates: safeDates,
      important_dates: safeDates,
      applicationFee: safeFees,
      application_fee: safeFees,
      ageLimit: safeAge,
      age_limits: safeAge,
      selectionProcess: Array.isArray(form.selectionProcess) ? form.selectionProcess.map(s => s.trim()).filter(Boolean) : (existingJob?.selectionProcess || []),
      howToFill: Array.isArray(form.howToFill) ? form.howToFill.map(s => s.trim()).filter(Boolean) : (existingJob?.howToFill || []),
      importantLinks: safeLinks,
      important_links: safeLinks,
      faqImage: resolvedImage,
      faqImageLink: (form.faqImageLink || '').trim(),
      faqImageCaption: (form.faqImageCaption || '').trim(),
      postImage: resolvedImage,
      bannerImage: resolvedImage,
      postDate: (form.postDate && form.postDate.trim()) || existingJob?.postDate || todayDateStr,
      postUpdateDate: (form.postUpdateDate && form.postUpdateDate.trim()) || (isUpdate ? todayDateStr : (existingJob?.postUpdateDate || '')),
      updatedAt: new Date().toISOString(),
    };

    return { jobPayload, isUpdate };
  };

  const resetPostFormToDashboard = (filterStatus = null) => {
    setEditingJobId(null);
    setForm({ ...EMPTY_FORM });
    setIsCustomBadge(false);
    if (visualEditorRef.current) {
      visualEditorRef.current.innerHTML = '';
    }
    setActiveSection('dashboard');
    if (filterStatus) {
      setStatusFilter(filterStatus);
      setCurrentPage(1);
    }
  };

  const handlePublish = async () => {
    if (isSavingJobRef.current) return;
    if (!form.title.trim()) {
      showToast('Post Title is required!', 'error');
      return;
    }

    isSavingJobRef.current = true;
    setIsSavingJob(true);
    try {
      const { jobPayload: newJob, isUpdate } = buildJobPayloadFromForm('Published');
      const res = await onAddJob(newJob);

      // Sync "Show in Breaking News" checkbox with Breaking News list & Firestore
      if (newJob.isBreakingNews) {
        const postNewsItem = {
          id: `job-news-${newJob.id}`,
          jobId: newJob.id,
          category: newJob.category || 'Latest Job',
          message: newJob.title,
          link: getJobUrl(newJob),
          priority: 1,
          expiry: newJob.lastDate || '',
          active: true,
          isFromPost: true,
          source: 'Post Checkbox'
        };
        setLocalBreakingNews(prev => {
          const filtered = (prev || []).filter(n => n.id !== postNewsItem.id && n.jobId !== newJob.id);
          const updated = [postNewsItem, ...filtered];
          if (onSaveBreakingNews) onSaveBreakingNews(updated);
          try {
            localStorage.setItem('career_diary_breaking_news', JSON.stringify(updated));
          } catch (_) {}
          return updated;
        });
      } else {
        setLocalBreakingNews(prev => {
          const updated = (prev || []).filter(n => n.id !== `job-news-${newJob.id}` && n.jobId !== newJob.id);
          if (onSaveBreakingNews) onSaveBreakingNews(updated);
          try {
            localStorage.setItem('career_diary_breaking_news', JSON.stringify(updated));
          } catch (_) {}
          return updated;
        });
      }

      if (res && res.success === false) {
        if (res.queued) {
          showToast(`⚠️ Firestore quota exhausted — post "${newJob.title}" saved locally & queued for auto-retry! It will sync automatically when quota resets.`, 'info');
        } else {
          showToast(`⚠️ Note: Post is saved locally, but Firestore sync error: ${res.error?.message || res.error}`, 'info');
        }
      } else if (isUpdate) {
        showToast(`🔄 Post "${newJob.title}" updated successfully!`, 'success');
      } else {
        showToast('🎉 Post published successfully! It is now LIVE on Career Diary.', 'success');
      }
      resetPostFormToDashboard();
    } finally {
      isSavingJobRef.current = false;
      setIsSavingJob(false);
    }
  };

  const handleSaveDraft = async () => {
    if (isSavingJobRef.current) return;
    if (!form.title.trim()) {
      showToast('⚠️ Please enter a Post Title before saving as draft!', 'error');
      return;
    }

    isSavingJobRef.current = true;
    setIsSavingJob(true);
    try {
      const { jobPayload: draftJob } = buildJobPayloadFromForm('Draft');
      const res = await onAddJob(draftJob);
      if (res && res.success === false) {
        showToast(`⚠️ Note: Draft saved locally, but Firestore warning: ${res.error?.message || res.error}`, 'info');
      } else {
        showToast('💾 Post saved as Draft! It will remain hidden from visitors until published.', 'success');
      }
      resetPostFormToDashboard('draft');
    } finally {
      isSavingJobRef.current = false;
      setIsSavingJob(false);
    }
  };

  // ── Sarkari Guide Import Section ──────────────────────────
  const handleSarkariGuideImport = async () => {
    if (!sgUrl) {
      showToast('Please enter a valid URL', 'error');
      return;
    }
    if (!sgTitle) {
      showToast('Please enter a Title for the post', 'error');
      return;
    }
    
    setSgImporting(true);
    setSgLog([]);
    const addLog = (msg) => setSgLog(prev => [...prev, msg]);
    
    addLog(`⏳ Preparing direct publish for: ${sgTitle}`);
    
    try {
      const finalSlug = cleanSlug(sgTitle);
      const newJob = {
        id: finalSlug,
        slug: finalSlug,
        title: sgTitle.trim(),
        status: 'Published',
        category: sgCategory,
        organization: 'Sarkari Guide',
        vacancies: 'Various',
        totalPosts: 'Various',
        displayOrder: 0,
        featured: false,
        isFeatured: false,
        isTopCard: false,
        isTopForm: false,
        isLatestUpdate: false,
        isBreakingNews: false,
        description: `Apply online for ${sgTitle.trim()}`,
        shortInfo: `Apply online for ${sgTitle.trim()}`,
        content: `<p>Please click the official link below for more details and to apply online.</p>`,
        htmlContent: `<p>Please click the official link below for more details and to apply online.</p>`,
        seoTitle: sgTitle.trim(),
        seoDescription: `Apply online for ${sgTitle.trim()}`,
        applyUrl: sgUrl,
        importantLinks: {
          'Apply Online / View Details': sgUrl
        },
        important_links: {
          'Apply Online / View Details': sgUrl
        },
        isExternal: true,
        directLink: sgUrl,
        postDate: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }),
        updatedAt: new Date().toISOString(),
      };

      addLog(`⏳ Saving to database...`);
      const res = await onAddJob(newJob);
      
      if (res && res.success === false) {
        if (res.queued) {
           addLog(`⚠️ Saved locally (Firestore quota exhausted).`);
           showToast(`⚠️ Quota exhausted — post queued for auto-retry!`, 'info');
        } else {
           throw new Error(res.error?.message || res.error);
        }
      } else {
        addLog(`✅ Published successfully!`);
        showToast('🎉 Direct Post published successfully!', 'success');
      }
      
      setSgUrl('');
      setSgTitle('');
      setSgImporting(false);
      
    } catch (err) {
      addLog(`❌ Error: ${err.message}`);
      setSgImporting(false);
    }
  };

  const renderSarkariGuideImport = () => (
    <div style={{ padding: isMobile ? '15px' : '30px', maxWidth: '800px', margin: '0 auto', background: '#fff', borderRadius: '12px', boxShadow: '0 4px 6px rgba(0,0,0,0.05)', border: '1px solid #e2e8f0' }}>
      <h2 style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px', color: '#1e293b' }}>
        <Zap size={24} color="#f59e0b" /> Direct Publish External Link
      </h2>
      <p style={{ color: '#64748b', fontSize: '14px', marginBottom: '25px', lineHeight: 1.5 }}>
        Quickly publish a direct link to an external site (like sarkariguidejob.com). The post will appear in the selected category and redirect users straight to the provided URL.
      </p>

      <div style={{ marginBottom: '20px' }}>
        <label style={{ display: 'block', fontWeight: 600, marginBottom: '8px', color: '#334155' }}>Post Title <span style={{ color: '#ef4444' }}>*</span></label>
        <input 
          type="text" 
          value={sgTitle} 
          onChange={e => setSgTitle(e.target.value)} 
          placeholder="e.g. ISRO IPRC Recruitment 2026 Notification Out..."
          style={{ width: '100%', padding: '12px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '15px' }}
        />
      </div>

      <div style={{ marginBottom: '20px' }}>
        <label style={{ display: 'block', fontWeight: 600, marginBottom: '8px', color: '#334155' }}>External URL <span style={{ color: '#ef4444' }}>*</span></label>
        <input 
          type="text" 
          value={sgUrl} 
          onChange={e => setSgUrl(e.target.value)} 
          placeholder="https://sarkariguidejob.com/job/isro-iprc-recruitment-2026/"
          style={{ width: '100%', padding: '12px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '15px' }}
        />
      </div>

      <div style={{ marginBottom: '24px' }}>
        <label style={{ display: 'block', fontWeight: 600, marginBottom: '8px', color: '#334155' }}>Category <span style={{ color: '#ef4444' }}>*</span></label>
        <select 
          value={sgCategory} 
          onChange={e => setSgCategory(e.target.value)}
          style={{ width: '100%', padding: '12px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '15px', cursor: 'pointer' }}
        >
          {['Latest Job', 'Admit Card', 'Result', 'Admission', 'Syllabus', 'Answer Key', 'Important', 'Online Form'].map(c => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>
      
      <button 
        onClick={handleSarkariGuideImport}
        disabled={sgImporting || !sgUrl || !sgTitle}
        style={{
          width: '100%',
          padding: '14px',
          background: (sgImporting || !sgUrl || !sgTitle) ? '#94a3b8' : '#2563eb',
          color: '#fff',
          fontWeight: 'bold',
          borderRadius: '8px',
          cursor: (sgImporting || !sgUrl || !sgTitle) ? 'not-allowed' : 'pointer',
          border: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          fontSize: '16px',
          transition: 'background 0.2s'
        }}
      >
        {sgImporting ? <RotateCw size={20} className="animate-spin" /> : <UploadCloud size={20} />}
        {sgImporting ? 'Publishing...' : 'Publish Direct Link'}
      </button>

      {sgLog.length > 0 && (
        <div style={{ marginTop: '24px', padding: '15px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '13px', fontFamily: 'monospace', maxHeight: '200px', overflowY: 'auto' }}>
          {sgLog.map((log, i) => (
             <div key={i} style={{ marginBottom: '6px', color: log.includes('❌') ? '#ef4444' : '#334155' }}>{log}</div>
          ))}
        </div>
      )}
    </div>
  );

  // ── Shared Quiz Package Helpers (Test Series, Current Affairs / Quiz & PYQ) ──
  const buildQuizStatsFromQuestions = (questionsList: any[] = [], meta: any = {}) => {
    let qImages = 0;
    let sImages = 0;
    let qWithImgs = 0;
    let sWithImgs = 0;
    const computedTopics: Record<string, number> = {};

    const diagramQuestions = questionsList.filter((q: any) => {
      const qArr = Array.isArray(q.images) && q.images.length > 0
        ? q.images.filter(Boolean)
        : (Array.isArray(q.question_images) && q.question_images.length > 0
          ? q.question_images.filter(Boolean)
          : (q.image || q.question_image ? [q.image || q.question_image] : []));
      const sArr = Array.isArray(q.explanation_images) && q.explanation_images.length > 0
        ? q.explanation_images.filter(Boolean)
        : (Array.isArray(q.solution_images) && q.solution_images.length > 0
          ? q.solution_images.filter(Boolean)
          : (q.explanation_image || q.solution_image ? [q.explanation_image || q.solution_image] : []));

      if (qArr.length > 0) {
        qWithImgs++;
        qImages += qArr.length;
      }
      if (sArr.length > 0) {
        sWithImgs++;
        sImages += sArr.length;
      }

      const topicName = (q.topic && String(q.topic).trim()) || meta.defaultTopic || 'General Studies';
      computedTopics[topicName] = (computedTopics[topicName] || 0) + 1;
      return qArr.length > 0 || sArr.length > 0;
    });

    const topicsSummary =
      meta.topicsSummary && Object.keys(meta.topicsSummary).length > 0
        ? meta.topicsSummary
        : computedTopics;

    return {
      fileName: meta.fileName || 'questions.json',
      fileSize: meta.fileSize || `${questionsList.length} Questions`,
      totalQuestions: questionsList.length,
      questionsWithImage: qWithImgs,
      solutionsWithImage: sWithImgs,
      questionImagesCount: qImages,
      solutionImagesCount: sImages,
      totalImagesCount: qImages + sImages,
      topicsSummary,
      previewQuestions: questionsList,
      diagramQuestions,
      isZip: Boolean(meta.isZip)
    };
  };

  // ── Current Affairs / Quiz Management Handlers & Section ────────
  const handleStartNewCa = () => {
    const today = new Date();
    const day = today.getDate();
    const month = today.toLocaleString('en-US', { month: 'long' });
    const year = today.getFullYear();
    const dateStr = `${day} ${month} ${year}`;

    setEditingCaId(null);
    setCaJsonFileStats(null);
    setShowCaJsonPreviewModal(false);
    setCaPreviewTab('all');
    setCaPreviewSearch('');
    setCaPreviewPage(1);
    setCaForm({
      title: `Daily Current Affairs ${dateStr} – 50 MCQs Mock Test (30 Minutes)`,
      exam: '',
      postDate: `${dateStr} | 08:00 AM`,
      category: 'Daily Current Affairs',
      slug: `daily-current-affairs-${cleanSlug(dateStr)}`,
      description: `Attempt 50 MCQs Daily Current Affairs Mock Test with 30-minute timer for SSC CGL, BSSC, Railways RRB, Banking, and State PSC exams.`,
      durationMinutes: 30,
      marksPerQuestion: 1,
      negativeMarks: 0.25,
      optionCount: 4,
      requireFifthOptionForSkip: false,
      unattemptedOption: DEFAULT_FIFTH_OPTION_KEY,
      unattemptedOptionLabel: DEFAULT_FIFTH_OPTION_LABEL,
      unattemptedNegativeMarks: '',
      totalQuestions: 50,
      content: '',
      questions: [],
      topicsSummary: {},
      status: 'Published'
    });
    setShowCaForm(true);
    setCaAlert(null);
  };

  const handleEditCa = async (item) => {
    const safeId = item.id || item.slug;
    setEditingCaId(safeId);
    let fullItem = item;
    if (
      !Array.isArray(item.questions) ||
      item.questions.length === 0 ||
      item.questions.length <= 3 ||
      item.isChunked ||
      !item.content
    ) {
      try {
        const fetched = await fetchCurrentAffairsBySlug(safeId);
        if (fetched && ((Array.isArray(fetched.questions) && fetched.questions.length > 0) || fetched.content)) {
          fullItem = { ...item, ...fetched };
        }
      } catch (_) {}
    }

    const loadedQuestions = Array.isArray(fullItem.questions) ? fullItem.questions : [];
    const qCount = loadedQuestions.length;
    const negVal =
      fullItem.negativeMarks !== undefined && fullItem.negativeMarks !== null && !Number.isNaN(Number(fullItem.negativeMarks))
        ? Math.abs(Number(fullItem.negativeMarks))
        : 0.25;
    const marksVal =
      fullItem.marksPerQuestion !== undefined && fullItem.marksPerQuestion !== null && !Number.isNaN(Number(fullItem.marksPerQuestion))
        ? Number(fullItem.marksPerQuestion)
        : 1;
    const patVal = resolveQuizPattern({ ...fullItem, negativeMarks: negVal }, loadedQuestions);

    setCaPreviewTab('all');
    setCaPreviewSearch('');
    setCaPreviewPage(1);
    setShowCaJsonPreviewModal(false);

    setCaForm({
      title: fullItem.title || '',
      exam: fullItem.exam || '',
      postDate: fullItem.postDate || fullItem.date || '',
      category: fullItem.category || 'Daily Current Affairs',
      slug: fullItem.slug || cleanSlug(fullItem.title) || safeId,
      description: fullItem.description || '',
      durationMinutes: fullItem.durationMinutes || 30,
      marksPerQuestion: marksVal,
      negativeMarks: negVal,
      optionCount: patVal.optionCount,
      requireFifthOptionForSkip: patVal.requireFifthOptionForSkip,
      unattemptedOption: patVal.unattemptedOption,
      unattemptedOptionLabel: patVal.unattemptedOptionLabel,
      unattemptedNegativeMarks: patVal.requireFifthOptionForSkip ? patVal.unattemptedNegativeMarks : '',
      totalQuestions: fullItem.totalQuestions || (qCount > 0 ? qCount : 50),
      content: fullItem.content || (qCount > 0 ? `// ✅ ${qCount} questions loaded in structured CBT mode.` : ''),
      questions: loadedQuestions,
      topicsSummary: fullItem.topicsSummary || {},
      status: fullItem.status || 'Published'
    });

    if (qCount > 0) {
      setCaJsonFileStats(
        buildQuizStatsFromQuestions(loadedQuestions, {
          fileName: `${fullItem.title || fullItem.slug || safeId}.json`,
          fileSize: `${qCount} Questions`,
          topicsSummary: fullItem.topicsSummary || {},
          defaultTopic: fullItem.category || 'Current Affairs & GK'
        })
      );
    } else {
      setCaJsonFileStats(null);
    }

    setShowCaForm(true);
    setCaAlert(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCaJsonFileUpload = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    const isZip = file.name.toLowerCase().endsWith('.zip');
    const curDur = Number(caForm.durationMinutes) || 30;
    const curMarks =
      caForm.marksPerQuestion !== '' && caForm.marksPerQuestion !== undefined && !Number.isNaN(Number(caForm.marksPerQuestion))
        ? Number(caForm.marksPerQuestion)
        : 1;
    const curNeg =
      caForm.negativeMarks !== '' && caForm.negativeMarks !== undefined && !Number.isNaN(Number(caForm.negativeMarks))
        ? Math.abs(Number(caForm.negativeMarks))
        : 0.25;

    const parserOptions = {
      mode: 'current-affairs' as const,
      defaultTitle: caForm.title || '',
      defaultCategory: caForm.category || 'Daily Current Affairs',
      defaultDurationMinutes: curDur,
      defaultMarks: curMarks,
      defaultNeg: curNeg,
      defaultTopic: caForm.category || 'Current Affairs & GK',
      defaultOptionCount: (caForm.optionCount === 5 || caForm.requireFifthOptionForSkip ? 5 : 4) as 4 | 5,
      defaultRequireFifthOptionForSkip: Boolean(caForm.requireFifthOptionForSkip),
      defaultUnattemptedOption: caForm.unattemptedOption || DEFAULT_FIFTH_OPTION_KEY,
      defaultUnattemptedOptionLabel: caForm.unattemptedOptionLabel || DEFAULT_FIFTH_OPTION_LABEL,
      defaultUnattemptedNegativeMarks:
        caForm.unattemptedNegativeMarks !== '' && caForm.unattemptedNegativeMarks !== undefined && !Number.isNaN(Number(caForm.unattemptedNegativeMarks))
          ? Math.abs(Number(caForm.unattemptedNegativeMarks))
          : curNeg
    };

    try {
      showToast(isZip ? `📦 Unpacking ZIP & diagrams from "${file.name}"...` : `Reading "${file.name}"...`, 'info');

      let parsed;
      if (isZip) {
        parsed = await parseQuizZip(file, (step) => {
          console.log(`[CA ZIP Loader] ${step}`);
        }, parserOptions);
      } else {
        const text = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (ev) => resolve(ev.target.result);
          reader.onerror = (err) => reject(err);
          reader.readAsText(file);
        });
        parsed = parseQuizJson(text, file.name, undefined, parserOptions);

        if (parsed.questionsWithImage > 0 || parsed.solutionsWithImage > 0) {
          try {
            parsed.questions = await optimizeQuizQuestionsImages(parsed.questions);
          } catch (optErr) {
            console.warn('Image optimization skipped:', optErr);
          }
        }
      }

      const nextStats = buildQuizStatsFromQuestions(parsed.questions, {
        fileName: file.name,
        fileSize: (file.size / 1024).toFixed(1) + ' KB',
        topicsSummary: parsed.topicsSummary,
        defaultTopic: caForm.category || 'Current Affairs & GK',
        isZip
      });

      setCaPreviewTab('all');
      setCaPreviewSearch('');
      setCaPreviewPage(1);
      setShowCaJsonPreviewModal(false);
      setCaJsonFileStats(nextStats);

      setCaForm(prev => {
        const keepExistingTitle = !parsed.hasExplicitTitle && parsed.isGenericFileName && Boolean(prev.title && prev.title.trim());
        const nextTitle = keepExistingTitle ? prev.title : parsed.title;
        const nextSlug = keepExistingTitle ? (prev.slug || cleanSlug(prev.title)) : parsed.slug;
        const nextDesc = (!keepExistingTitle || !prev.description || !prev.description.trim() || prev.description.includes('Attempt 50 MCQs'))
          ? parsed.description
          : prev.description;
        return {
          ...prev,
          title: nextTitle,
          postDate: parsed.postDate || prev.postDate,
          category: parsed.category || prev.category,
          slug: nextSlug,
          description: nextDesc,
          durationMinutes: parsed.durationMinutes,
          marksPerQuestion: parsed.marksPerQuestion,
          negativeMarks: parsed.negativeMarks,
          optionCount: parsed.optionCount === 5 || prev.optionCount === 5 || prev.requireFifthOptionForSkip || parsed.requireFifthOptionForSkip ? 5 : 4,
          requireFifthOptionForSkip: parsed.hasExplicitFifthOptionRule ? parsed.requireFifthOptionForSkip : Boolean(prev.requireFifthOptionForSkip),
          unattemptedOption: parsed.hasExplicitFifthOptionRule ? parsed.unattemptedOption : (prev.unattemptedOption || DEFAULT_FIFTH_OPTION_KEY),
          unattemptedOptionLabel: parsed.hasExplicitFifthOptionRule ? parsed.unattemptedOptionLabel : (prev.unattemptedOptionLabel || DEFAULT_FIFTH_OPTION_LABEL),
          unattemptedNegativeMarks: parsed.hasExplicitFifthOptionRule
            ? parsed.unattemptedNegativeMarks
            : (prev.unattemptedNegativeMarks !== '' && prev.unattemptedNegativeMarks !== undefined ? prev.unattemptedNegativeMarks : (prev.requireFifthOptionForSkip ? parsed.negativeMarks : '')),
          totalQuestions: parsed.totalQuestions,
          questions: parsed.questions,
          topicsSummary: parsed.topicsSummary,
          content: `// ✅ Successfully loaded ${parsed.totalQuestions} questions from "${file.name}"\n// Includes ${nextStats.totalImagesCount} total diagrams (${nextStats.questionImagesCount} question diagrams across ${nextStats.questionsWithImage} Qs, and ${nextStats.solutionImagesCount} solution diagrams across ${nextStats.solutionsWithImage} Qs).\n// Structured Quiz Mode: +${parsed.marksPerQuestion} / -${parsed.negativeMarks} scoring.`
        };
      });

      showToast(`✅ ${parsed.totalQuestions} प्रश्न व कुल ${nextStats.totalImagesCount} चित्र (${nextStats.questionImagesCount} प्रश्न आरेख + ${nextStats.solutionImagesCount} व्याख्या चित्र) 100% लोड हो गए!`, 'success');
    } catch (err) {
      console.error('Error loading CA quiz file:', err);
      alert('Error loading file: ' + (err.message || String(err)));
    } finally {
      if (e.target) e.target.value = '';
    }
  };

  const handleCaImagesAttach = async (e) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    if (!caForm.questions || caForm.questions.length === 0) {
      alert('कृपया पहले JSON फ़ाइल लोड करें, उसके बाद इमेज जोड़ें।');
      if (e.target) e.target.value = '';
      return;
    }

    try {
      showToast(`📷 Diagrams sync kiye ja rahe hain...`, 'info');
      const isSingleZip = files.length === 1 && files[0].name.toLowerCase().endsWith('.zip');
      const { updatedQuestions, matchedQuestionImgs, matchedSolutionImgs } = await attachImagesToQuestions(
        caForm.questions,
        isSingleZip ? files[0] : files
      );

      setCaForm(prev => ({
        ...prev,
        questions: updatedQuestions
      }));

      setCaJsonFileStats(prev =>
        buildQuizStatsFromQuestions(updatedQuestions, {
          fileName: prev?.fileName || `${caForm.title || 'quiz'}.json`,
          fileSize: prev?.fileSize || `${updatedQuestions.length} Questions`,
          topicsSummary: caForm.topicsSummary || prev?.topicsSummary || {},
          defaultTopic: caForm.category || 'Current Affairs & GK',
          isZip: isSingleZip || prev?.isZip
        })
      );

      showToast(`✅ ${matchedQuestionImgs} प्रश्न आरेख और ${matchedSolutionImgs} व्याख्या चित्र सफलतापूर्वक जुड़ गए!`, 'success');
    } catch (err) {
      console.error('Error attaching CA images:', err);
      alert('Error attaching images: ' + (err.message || String(err)));
    } finally {
      if (e.target) e.target.value = '';
    }
  };

  const handleClearCaJson = () => {
    setCaJsonFileStats(null);
    setShowCaJsonPreviewModal(false);
    setCaPreviewTab('all');
    setCaPreviewSearch('');
    setCaPreviewPage(1);
    setCaForm(prev => ({
      ...prev,
      questions: [],
      topicsSummary: {},
      content: prev.content && prev.content.trim().startsWith('// ✅') ? '' : prev.content
    }));
  };

  const handleDeleteCa = (item) => {
    const id = item.id || item.slug;
    openDeleteConfirm({
      title: 'करेंट अफेयर्स / क्विज़ डिलीट करें?',
      itemName: item.title || item.slug || id,
      warningText: 'यह करेंट अफेयर्स / क्विज़ पोस्ट और इसके सभी प्रश्न Firestore डेटाबेस से हमेशा के लिए हटा दिए जाएंगे। यह क्रिया पूर्ववत नहीं की जा सकती।',
      onConfirm: async () => {
        setCaLoading(true);
        try {
          const res = await deleteCurrentAffairsFromFirestore(id, item);
          if (!res || res.success === false) {
            throw (res && res.error) || new Error('Failed to delete from Firestore');
          }

          setCurrentAffairsList(prev => prev.filter(p => !matchesPrefixedDeleteTarget(p, item, 'ca_')));

          const successMsg = `Quiz "${item.title || id}" deleted successfully from Firestore.`;
          setCaAlert({ type: 'success', message: successMsg });
          showToast(successMsg, 'success');
        } catch (err) {
          setCaAlert({ type: 'error', message: 'Failed to delete: ' + (err.message || String(err)) });
          throw err;
        } finally {
          setCaLoading(false);
        }
      }
    });
  };

  const handlePublishCa = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!caForm.title.trim()) {
      alert('Please enter a Title for the Current Affairs / Quiz post.');
      return;
    }

    const safeSlug = cleanSlug(caForm.slug || caForm.title);
    const trimmedContent = (caForm.content || '').trim();
    const contentIsJson = trimmedContent.startsWith('[') || trimmedContent.startsWith('{');
    const contentQuestions = (!trimmedContent || trimmedContent.startsWith('// ✅'))
      ? []
      : extractQuestionsFromContent(trimmedContent);

    let parsedQuestions = [];
    if (contentIsJson) {
      parsedQuestions = contentQuestions;
    } else if (Array.isArray(caForm.questions) && caForm.questions.length > 0) {
      parsedQuestions = [...caForm.questions];
    } else {
      parsedQuestions = contentQuestions;
    }

    if (contentIsJson && parsedQuestions.length === 0) {
      alert('⚠️ Invalid JSON or 0 questions found in Source Code! Please upload a valid Quiz ZIP/JSON or fix the JSON syntax.');
      return;
    }

    parsedQuestions.forEach(q => {
      if (!q.solution || !q.solution.trim()) {
        const optText = q.options && q.options[q.correct_answer] ? q.options[q.correct_answer] : '';
        q.solution = optText
          ? `इस प्रश्न का सही उत्तर विकल्प (${q.correct_answer}): "${optText}" है।`
          : `इस प्रश्न का सही उत्तर विकल्प (${q.correct_answer}) है।`;
      }
    });

    if (parsedQuestions.length > 0) {
      try {
        parsedQuestions = await optimizeQuizQuestionsImages(parsedQuestions);
      } catch (_) {}
    }

    const topicsSummary = {};
    parsedQuestions.forEach(q => {
      const t = (q.topic && String(q.topic).trim()) || caForm.category || 'Current Affairs & GK';
      topicsSummary[t] = (topicsSummary[t] || 0) + 1;
    });

    const statsMeta = buildQuizStatsFromQuestions(parsedQuestions, {
      topicsSummary: Object.keys(topicsSummary).length > 0 ? topicsSummary : (caForm.topicsSummary || {}),
      defaultTopic: caForm.category || 'Current Affairs & GK'
    });

    const marks =
      caForm.marksPerQuestion !== '' && caForm.marksPerQuestion !== undefined && caForm.marksPerQuestion !== null && !Number.isNaN(Number(caForm.marksPerQuestion))
        ? Number(caForm.marksPerQuestion)
        : 1;
    const neg =
      caForm.negativeMarks !== '' && caForm.negativeMarks !== undefined && caForm.negativeMarks !== null && !Number.isNaN(Number(caForm.negativeMarks))
        ? Math.abs(Number(caForm.negativeMarks))
        : 0.25;
    const caPattern = resolveQuizPattern({ ...caForm, negativeMarks: neg }, parsedQuestions);
    const totalQ = parsedQuestions.length > 0 ? parsedQuestions.length : (Number(caForm.totalQuestions) || 50);
    const shouldClearContent = parsedQuestions.length > 0 && (!trimmedContent || trimmedContent.startsWith('// ✅') || contentIsJson);

    const postData = {
      ...caForm,
      id: safeSlug,
      slug: safeSlug,
      title: caForm.title.trim(),
      date: caForm.postDate ? caForm.postDate.split('|')[0].trim() : '',
      durationMinutes: Number(caForm.durationMinutes) || 30,
      marksPerQuestion: marks,
      negativeMarks: neg,
      optionCount: caPattern.optionCount,
      requireFifthOptionForSkip: caPattern.requireFifthOptionForSkip,
      unattemptedOption: caPattern.unattemptedOption,
      unattemptedOptionLabel: caPattern.unattemptedOptionLabel,
      unattemptedNegativeMarks: caPattern.requireFifthOptionForSkip ? caPattern.unattemptedNegativeMarks : 0,
      totalQuestions: totalQ,
      totalMarks: Number((totalQ * marks).toFixed(2)),
      topicsSummary: statsMeta.topicsSummary,
      questionsWithImage: statsMeta.questionsWithImage,
      solutionsWithImage: statsMeta.solutionsWithImage,
      totalImagesCount: statsMeta.totalImagesCount,
      questions: parsedQuestions,
      content: shouldClearContent ? '' : (trimmedContent.startsWith('// ✅') ? '' : (caForm.content || '')),
      updatedAt: new Date().toISOString(),
      views: caForm.views || 100,
      tags: ['Current Affairs 2026', `${totalQ} MCQs`, `${Number(caForm.durationMinutes) || 30} Min Test`, 'Daily GK Quiz', 'SSC', 'Railways', 'BSSC', ...(caPattern.hasFifthOption ? ['5 Options'] : [])]
    };

    const cleanPostData = sanitizeFirestoreData(postData);

    try {
      setCaSaving(true);
      const res = await publishCurrentAffairsToFirestore(cleanPostData);
      if (res && res.success) {
        setCurrentAffairsList(prev => {
          const filtered = prev.filter(p => cleanJobId(p.id || p.slug) !== cleanJobId(safeSlug));
          return [cleanPostData, ...filtered];
        });
        setCaAlert({
          type: 'success',
          message: 'Current Affairs / Quiz post has been published LIVE on the website!',
          link: `/current-affairs/${safeSlug}`
        });
        setShowCaForm(false);
      } else {
        throw (res && res.error) || new Error('Publishing failed');
      }
    } catch (err) {
      setCaAlert({
        type: 'error',
        message: 'Error saving Current Affairs / Quiz: ' + (err.message || String(err))
      });
    } finally {
      setCaSaving(false);
    }
  };

  const renderCurrentAffairs = () => {
    const caExamOptions = buildExamFilterOptions(examFilters, currentAffairsList);
    const filteredCa = currentAffairsList.filter(item => {
      if (!matchesExamFilter(item, caExamFilter)) return false;
      if (!caSearch.trim()) return true;
      const s = caSearch.toLowerCase();
      return (
        (item.title && item.title.toLowerCase().includes(s)) ||
        (item.exam && item.exam.toLowerCase().includes(s)) ||
        (item.description && item.description.toLowerCase().includes(s)) ||
        (item.date && item.date.toLowerCase().includes(s)) ||
        (item.category && item.category.toLowerCase().includes(s))
      );
    });

    const caPosLabel =
      caForm.marksPerQuestion !== '' && caForm.marksPerQuestion !== undefined && !Number.isNaN(Number(caForm.marksPerQuestion))
        ? caForm.marksPerQuestion
        : 1;
    const caNegLabel =
      caForm.negativeMarks !== '' && caForm.negativeMarks !== undefined && !Number.isNaN(Number(caForm.negativeMarks))
        ? caForm.negativeMarks
        : 0.25;
    const caTrim = (caForm.content || '').trim();
    const caIsHtmlContent = Boolean(caTrim && !caTrim.startsWith('[') && !caTrim.startsWith('{') && !caTrim.startsWith('// ✅'));

    return (
      <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
        {/* Section Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Newspaper size={28} style={{ color: '#2563eb' }} />
              <h1 style={{ fontFamily: 'Outfit, Plus Jakarta Sans, sans-serif', fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                Current Affairs & Quiz Management
              </h1>
            </div>
            <p style={{ margin: '6px 0 0', fontSize: '0.92rem', color: '#64748b' }}>
              Upload JSON / ZIP packages (with diagrams) or paste raw HTML / JSON source to publish Current Affairs & Quiz sets live on the website.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <a
              href="/current-affairs"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: '#eff6ff',
                color: '#2563eb',
                border: '1.5px solid #bfdbfe',
                borderRadius: '8px',
                padding: '9px 16px',
                fontWeight: 600,
                fontSize: '0.88rem',
                textDecoration: 'none'
              }}
            >
              <ExternalLink size={15} />
              <span>View Website Page</span>
            </a>

            <button
              onClick={() => {
                if (showCaForm) {
                  setShowCaForm(false);
                } else {
                  handleStartNewCa();
                }
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                background: showCaForm ? '#64748b' : '#10b981',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '10px 20px',
                fontWeight: 700,
                fontSize: '0.9rem',
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(16, 185, 129, 0.25)'
              }}
            >
              {showCaForm ? <X size={16} /> : <Plus size={16} />}
              <span>{showCaForm ? 'Close Form' : '+ New Quiz / Current Affairs'}</span>
            </button>
          </div>
        </div>

        {/* Success or Error Alert Banner */}
        {caAlert && (
          <div
            style={{
              padding: '16px 20px',
              borderRadius: '12px',
              marginBottom: '24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px',
              background: caAlert.type === 'success' ? '#f0fdf4' : '#fef2f2',
              border: caAlert.type === 'success' ? '1.5px solid #86efac' : '1.5px solid #fca5a5',
              color: caAlert.type === 'success' ? '#166534' : '#991b1b'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              {caAlert.type === 'success' ? <CheckCircle2 size={20} color="#16a34a" /> : <AlertCircle size={20} color="#dc2626" />}
              <span style={{ fontWeight: 600, fontSize: '0.95rem' }}>{caAlert.message}</span>
            </div>

            {caAlert.link && (
              <a
                href={caAlert.link}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: '#16a34a',
                  color: '#ffffff',
                  padding: '6px 14px',
                  borderRadius: '6px',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  textDecoration: 'none'
                }}
              >
                <span>View Live on Website</span>
                <ExternalLink size={14} />
              </a>
            )}
          </div>
        )}

        {/* Custom Exam Filter Manager (Shared across PYQ, Test Series & Quiz) */}
        <CustomExamFiltersManager
          examFilters={examFilters}
          onAdd={handleAddCustomExamFilter}
          onRemove={handleRemoveCustomExamFilter}
          onReset={handleResetExamFilters}
          saving={examFiltersSaving}
          accentColor="#2563eb"
        />

        {/* Create / Edit Form Card */}
        {showCaForm && (
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              boxShadow: '0 2px 12px rgba(0,0,0,0.06)',
              border: '1.5px solid #e2e8f0',
              padding: isMobile ? '20px' : '28px',
              marginBottom: '32px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', paddingBottom: '14px', borderBottom: '1px solid #f1f5f9' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Edit3 size={20} color="#2563eb" />
                <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>
                  {editingCaId ? 'Edit Current Affairs / Quiz Post' : 'Create & Publish New Current Affairs / Quiz Set'}
                </h2>
                {editingCaId && (
                  <span style={{ fontSize: '0.75rem', background: '#dbeafe', color: '#1e40af', padding: '2px 8px', borderRadius: '4px', fontWeight: 700 }}>
                    Editing: {editingCaId}
                  </span>
                )}
              </div>
              <button
                onClick={() => setShowCaForm(false)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '4px' }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handlePublishCa} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {/* ZIP / JSON Package Uploader (Same Parity as Test Series) */}
              <QuizPackageUploader
                prefixKey="ca"
                headingText="📦 Upload Quiz / Current Affairs Package (ZIP या JSON फ़ाइल)"
                subtitleText={
                  <>
                    <strong>ZIP पैकेज</strong> (जिसमें JSON और <code style={{ color: '#0284c7', background: '#f0f9ff', padding: '1px 5px', borderRadius: '4px' }}>images/</code> फ़ोल्डर दोनों हों) या अकेला <strong>JSON</strong> चुनें — सभी प्रश्न, 4 या 5 विकल्प (A–D / A–E), आरेख (Images) और विस्तृत व्याख्या स्वतः लोड हो जाएँगी।
                  </>
                }
                stats={caJsonFileStats}
                onFileUpload={handleCaJsonFileUpload}
                onImagesAttach={handleCaImagesAttach}
                onClearJson={handleClearCaJson}
                showPreview={showCaJsonPreviewModal}
                setShowPreview={setShowCaJsonPreviewModal}
                previewTab={caPreviewTab}
                setPreviewTab={setCaPreviewTab}
                previewSearch={caPreviewSearch}
                setPreviewSearch={setCaPreviewSearch}
                previewPage={caPreviewPage}
                setPreviewPage={setCaPreviewPage}
                previewPageSize={caPreviewPageSize}
                setPreviewPageSize={setCaPreviewPageSize}
                quizPattern={resolveQuizPattern(caForm, caForm.questions)}
              />

              {/* Title */}
              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                  POST TITLE <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Daily Current Affairs 25 October 2026 – Top 50 MCQs with Explanation"
                  value={caForm.title}
                  onChange={(e) => {
                    const title = e.target.value;
                    setCaForm(prev => ({
                      ...prev,
                      title,
                      slug: (prev.slug === cleanSlug(prev.title) || !prev.slug) && !editingCaId ? cleanSlug(title) : prev.slug
                    }));
                  }}
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: '8px',
                    border: '1.5px solid #cbd5e1',
                    fontSize: '1rem',
                    fontWeight: 600,
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              {/* 4 Fields Row: Date, Category, Slug, Status */}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit, minmax(210px, 1fr))', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#475569', marginBottom: '6px', textTransform: 'uppercase' }}>
                    POST DATE
                  </label>
                  <input
                    type="text"
                    value={caForm.postDate}
                    onChange={(e) => setCaForm(prev => ({ ...prev, postDate: e.target.value }))}
                    placeholder="e.g. 25 October 2026 | 08:00 AM"
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.9rem',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#475569', marginBottom: '6px', textTransform: 'uppercase' }}>
                    EXAM NAME (OPTIONAL FILTER)
                  </label>
                  <input
                    type="text"
                    list="ca-exam-list"
                    value={caForm.exam || ''}
                    onChange={(e) => setCaForm(prev => ({ ...prev, exam: e.target.value }))}
                    placeholder="e.g. BPSC, BSSC CGL, SSC CGL"
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.9rem',
                      fontWeight: 600,
                      boxSizing: 'border-box'
                    }}
                  />
                  <datalist id="ca-exam-list">
                    {examFilters.map(ex => (
                      <option key={ex} value={ex} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#475569', marginBottom: '6px', textTransform: 'uppercase' }}>
                    CATEGORY
                  </label>
                  <select
                    value={caForm.category}
                    onChange={(e) => setCaForm(prev => ({ ...prev, category: e.target.value }))}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      fontSize: '0.9rem',
                      boxSizing: 'border-box',
                      cursor: 'pointer'
                    }}
                  >
                    <option value="Daily Current Affairs">Daily Current Affairs</option>
                    <option value="Monthly Current Affairs">Monthly Current Affairs</option>
                    <option value="GK Questions">GK Questions</option>
                    <option value="Exam Special">Exam Special</option>
                    <option value="State Special">State Special</option>
                    {!['Daily Current Affairs', 'Monthly Current Affairs', 'GK Questions', 'Exam Special', 'State Special'].includes(caForm.category) && caForm.category && (
                      <option value={caForm.category}>{caForm.category}</option>
                    )}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#475569', marginBottom: '6px', textTransform: 'uppercase' }}>
                    URL SLUG
                  </label>
                  <input
                    type="text"
                    value={caForm.slug}
                    onChange={(e) => setCaForm(prev => ({ ...prev, slug: cleanSlug(e.target.value) }))}
                    placeholder="e.g. daily-current-affairs-25-october-2026"
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.9rem',
                      boxSizing: 'border-box'
                    }}
                  />
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '4px' }}>
                    Live URL: careerdiary.in/current-affairs/{cleanSlug(caForm.slug || caForm.title)}
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#475569', marginBottom: '6px', textTransform: 'uppercase' }}>
                    STATUS
                  </label>
                  <select
                    value={caForm.status || 'Published'}
                    onChange={(e) => setCaForm(prev => ({ ...prev, status: e.target.value }))}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      fontSize: '0.9rem',
                      boxSizing: 'border-box',
                      cursor: 'pointer'
                    }}
                  >
                    <option value="Published">Published (Live)</option>
                    <option value="Draft">Draft (Hidden)</option>
                  </select>
                </div>
              </div>

              {/* Description */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#475569', marginBottom: '6px', textTransform: 'uppercase' }}>
                  SHORT SUMMARY / DESCRIPTION
                </label>
                <textarea
                  rows={2}
                  value={caForm.description}
                  onChange={(e) => setCaForm(prev => ({ ...prev, description: e.target.value }))}
                  placeholder="Brief 1-2 line summary about this Current Affairs / Quiz set..."
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.9rem',
                    lineHeight: 1.5,
                    resize: 'vertical',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              {/* 4-Column Test Settings: Timer, Total Questions, Marks Per Q, Negative Marks */}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(4, 1fr)', gap: '14px', background: '#eff6ff', padding: '14px 16px', borderRadius: '10px', border: '1px solid #bfdbfe' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#1e3a8a', marginBottom: '6px', textTransform: 'uppercase' }}>
                    ⏱️ TIMER (MINUTES)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="240"
                    value={caForm.durationMinutes === '' ? '' : (caForm.durationMinutes ?? 30)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCaForm(prev => ({ ...prev, durationMinutes: val === '' ? '' : Math.max(1, Number(val)) }));
                    }}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.92rem',
                      fontWeight: 700,
                      boxSizing: 'border-box',
                      background: '#ffffff'
                    }}
                  />
                  <div style={{ fontSize: '0.72rem', color: '#1d4ed8', marginTop: '4px' }}>
                    Countdown timer (Default: 30 Mins)
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#1e3a8a', marginBottom: '6px', textTransform: 'uppercase' }}>
                    📝 TOTAL QUESTIONS
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="300"
                    value={caForm.totalQuestions === '' ? '' : (caForm.totalQuestions ?? 50)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCaForm(prev => ({ ...prev, totalQuestions: val === '' ? '' : Math.max(1, Number(val)) }));
                    }}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.92rem',
                      fontWeight: 700,
                      boxSizing: 'border-box',
                      background: '#ffffff'
                    }}
                  />
                  <div style={{ fontSize: '0.72rem', color: '#1d4ed8', marginTop: '4px' }}>
                    Question count (Default: 50)
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#1e3a8a', marginBottom: '6px', textTransform: 'uppercase' }}>
                    ➕ MARKS PER QUESTION
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="20"
                    step="0.25"
                    value={caForm.marksPerQuestion === '' ? '' : (caForm.marksPerQuestion ?? 1)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCaForm(prev => ({ ...prev, marksPerQuestion: val === '' ? '' : Math.max(0, Number(val)) }));
                    }}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.92rem',
                      fontWeight: 700,
                      boxSizing: 'border-box',
                      background: '#ffffff'
                    }}
                  />
                  <div style={{ fontSize: '0.72rem', color: '#1d4ed8', marginTop: '4px' }}>
                    Positive (+{caPosLabel} mark)
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#1e3a8a', marginBottom: '6px', textTransform: 'uppercase' }}>
                    ➖ NEGATIVE MARKS
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="10"
                    step="any"
                    value={caForm.negativeMarks === '' ? '' : (caForm.negativeMarks ?? 0.25)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCaForm(prev => ({ ...prev, negativeMarks: val === '' ? '' : Math.max(0, Number(val)) }));
                    }}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.92rem',
                      fontWeight: 700,
                      boxSizing: 'border-box',
                      background: '#ffffff'
                    }}
                  />
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '6px' }}>
                    {[
                      { label: 'None', ratio: 0 },
                      { label: '⅒', ratio: 0.1 },
                      { label: '⅕', ratio: 0.2 },
                      { label: '¼', ratio: 0.25 },
                      { label: '⅓', ratio: 1 / 3 },
                      { label: '½', ratio: 0.5 },
                    ].map((preset) => {
                      const base = Number(caForm.marksPerQuestion) || 1;
                      const val = Number((base * preset.ratio).toFixed(2));
                      const active = Number(caForm.negativeMarks) === val;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setCaForm(prev => ({ ...prev, negativeMarks: val }))}
                          style={{
                            padding: '2px 7px',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            borderRadius: '6px',
                            border: active ? '1px solid #1e3a8a' : '1px solid #cbd5e1',
                            background: active ? '#1e3a8a' : '#f8fafc',
                            color: active ? '#ffffff' : '#334155',
                            cursor: 'pointer'
                          }}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#1d4ed8', marginTop: '4px' }}>
                    Penalty (-{caNegLabel} per wrong)
                  </div>
                </div>
              </div>

              <QuizFifthOptionSettings
                form={caForm}
                setForm={setCaForm}
                isMobile={isMobile}
                defaultMarks={1}
                defaultNeg={0.25}
              />

              {/* QUESTIONS HTML / JSON SOURCE CODE Textarea */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', flexWrap: 'wrap', gap: '6px' }}>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                    QUESTIONS HTML / JSON SOURCE CODE
                  </label>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    💡 Upload ZIP/JSON above OR paste raw JSON / question HTML here
                  </span>
                </div>
                <textarea
                  rows={14}
                  placeholder="Paste question cards HTML, quizData script, or raw JSON [{...}] here (or use ZIP/JSON uploader above)..."
                  value={caForm.content}
                  onChange={(e) => setCaForm(prev => ({ ...prev, content: e.target.value }))}
                  style={{
                    width: '100%',
                    padding: '14px',
                    background: '#0d1117',
                    color: '#38bdf8',
                    fontFamily: 'Consolas, Monaco, "Courier New", monospace',
                    fontSize: '0.86rem',
                    lineHeight: '1.55',
                    borderRadius: '8px',
                    border: '1px solid #1e293b',
                    outline: 'none',
                    resize: 'vertical',
                    boxSizing: 'border-box'
                  }}
                />
                {(() => {
                  const isJsonText = caTrim.startsWith('[') || caTrim.startsWith('{');
                  if (!isJsonText && Array.isArray(caForm.questions) && caForm.questions.length > 0) {
                    const st = caJsonFileStats || buildQuizStatsFromQuestions(caForm.questions);
                    return (
                      <div style={{
                        marginTop: '8px',
                        padding: '10px 14px',
                        background: '#f0fdf4',
                        border: '1.5px solid #86efac',
                        borderRadius: '8px',
                        color: '#15803d',
                        fontSize: '0.86rem',
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px'
                      }}>
                        <CheckCircle2 size={18} color="#16a34a" />
                        <span>✅ {caForm.questions.length} Structured Questions Loaded! ({st.questionImagesCount} question diagrams, {st.solutionImagesCount} solution diagrams). Score: +{caPosLabel} / -{caNegLabel}.</span>
                      </div>
                    );
                  }
                  const detected = caTrim && !caTrim.startsWith('// ✅') ? extractQuestionsFromContent(caForm.content) : [];
                  if (detected.length > 0) {
                    return (
                      <div style={{
                        marginTop: '8px',
                        padding: '10px 14px',
                        background: '#f0fdf4',
                        border: '1.5px solid #86efac',
                        borderRadius: '8px',
                        color: '#15803d',
                        fontSize: '0.86rem',
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px'
                      }}>
                        <CheckCircle2 size={18} color="#16a34a" />
                        <span>✅ {detected.length} Questions Detected! The Live Quiz Test will use these questions with +{caPosLabel} / -{caNegLabel} scoring.</span>
                      </div>
                    );
                  }
                  return null;
                })()}
              </div>

              {/* Live HTML Preview Box (Only for actual HTML content, never raw JSON or status comment) */}
              {caIsHtmlContent && (
                <div style={{ border: '1.5px solid #cbd5e1', borderRadius: '10px', overflow: 'hidden', background: '#ffffff', boxShadow: '0 1px 4px rgba(0,0,0,0.05)' }}>
                  <div style={{ background: '#f8fafc', padding: '10px 16px', borderBottom: '1px solid #cbd5e1', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '0.85rem', color: '#334155' }}>
                      <Eye size={16} color="#2563eb" />
                      <span>Live HTML Preview (Sandboxed & Isolated)</span>
                    </div>
                    <span style={{ fontSize: '0.74rem', color: '#0369a1', background: '#e0f2fe', padding: '2px 8px', borderRadius: '4px', fontWeight: 600 }}>
                      Live Safe Sandbox
                    </span>
                  </div>
                  <iframe
                    srcDoc={caForm.content}
                    title="Live HTML Preview"
                    sandbox="allow-same-origin allow-scripts"
                    style={{
                      width: '100%',
                      height: '420px',
                      border: 'none',
                      background: '#ffffff',
                      display: 'block'
                    }}
                  />
                </div>
              )}

              {/* Action Buttons */}
              <div style={{ display: 'flex', gap: '12px', alignItems: 'center', paddingTop: '10px', borderTop: '1px solid #f1f5f9' }}>
                <button
                  type="submit"
                  disabled={caSaving}
                  style={{
                    background: '#10b981',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '12px 28px',
                    fontWeight: 700,
                    fontSize: '0.95rem',
                    cursor: caSaving ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    boxShadow: '0 2px 8px rgba(16, 185, 129, 0.3)'
                  }}
                >
                  <Save size={18} />
                  <span>{caSaving ? 'Publishing Live...' : (editingCaId ? 'Update & Save Changes' : '🚀 Publish Live to Website')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowCaForm(false)}
                  style={{
                    background: '#f1f5f9',
                    color: '#475569',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    padding: '12px 22px',
                    fontWeight: 600,
                    fontSize: '0.95rem',
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Current Affairs / Quiz Posts Table & List */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            boxShadow: '0 1px 4px rgba(0,0,0,0.05)',
            border: '1px solid #e2e8f0',
            padding: isMobile ? '16px' : '24px'
          }}
        >
          {/* Top Row: Count */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                Published Current Affairs &amp; Quiz Sets
              </span>
              <span style={{ background: '#eff6ff', color: '#1d4ed8', fontWeight: 700, fontSize: '0.8rem', padding: '3px 10px', borderRadius: '14px' }}>
                {filteredCa.length} Sets
              </span>
            </div>
          </div>

          <ExamFilterBar
            searchQuery={caSearch}
            onSearchChange={setCaSearch}
            searchPlaceholder="Search quiz / current affairs by exam, topic, date, or title..."
            exams={caExamOptions}
            selectedExam={caExamFilter}
            onSelectExam={setCaExamFilter}
            accentColor="#2563eb"
            label="EXAM:"
          />

          {filteredCa.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 20px', color: '#64748b' }}>
              <Newspaper size={36} style={{ color: '#cbd5e1', margin: '0 auto 10px' }} />
              <p style={{ margin: 0, fontWeight: 600 }}>No Current Affairs / Quiz posts found.</p>
              <p style={{ margin: '4px 0 0', fontSize: '0.85rem' }}>Click &quot;+ New Quiz / Current Affairs&quot; above to upload JSON/ZIP or paste HTML and publish live!</p>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.9rem' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0', color: '#475569', fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    <th style={{ padding: '12px 16px' }}>Title & Slug</th>
                    <th style={{ padding: '12px 16px' }}>Questions & Pattern</th>
                    <th style={{ padding: '12px 16px', width: '150px' }}>Date</th>
                    <th style={{ padding: '12px 16px', width: '155px' }}>Category</th>
                    <th style={{ padding: '12px 16px', width: '105px' }}>Status</th>
                    <th style={{ padding: '12px 16px', width: '220px', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCa.map((item) => {
                    const slug = item.slug || item.id;
                    const liveUrl = `/current-affairs/${slug}`;
                    const itemMarks = item.marksPerQuestion !== undefined && item.marksPerQuestion !== null ? item.marksPerQuestion : 1;
                    const itemNeg = item.negativeMarks !== undefined && item.negativeMarks !== null ? item.negativeMarks : 0.25;
                    const itemPat = resolveQuizPattern({ ...item, negativeMarks: itemNeg }, item.questions);
                    const qCount = item.totalQuestions || (Array.isArray(item.questions) && item.questions.length > 0 ? item.questions.length : 50);

                    return (
                      <tr
                        key={item.id || slug}
                        style={{ borderBottom: '1px solid #f1f5f9', transition: 'background 0.15s' }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = '#f8fafc')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = '#ffffff')}
                      >
                        <td style={{ padding: '14px 16px' }}>
                          <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: '4px' }}>
                            {item.title}
                          </div>
                          <div style={{ fontSize: '0.78rem', color: '#64748b', fontFamily: 'monospace' }}>
                            /current-affairs/{slug}
                          </div>
                        </td>
                        <td style={{ padding: '14px 16px', whiteSpace: 'nowrap' }}>
                          <div style={{ fontWeight: 700, color: '#334155' }}>
                            {qCount} MCQs • ⏱️ {item.durationMinutes || 30}m
                          </div>
                          <div style={{ fontSize: '0.76rem', color: '#16a34a', fontWeight: 600, marginTop: '2px' }}>
                            +{itemMarks} / -{itemNeg}
                            {Number(item.totalImagesCount) > 0 && (
                              <span style={{ color: '#0284c7', marginLeft: '6px' }}>• 📷 {item.totalImagesCount}</span>
                            )}
                          </div>
                          {itemPat.requireFifthOptionForSkip ? (
                            <div style={{ fontSize: '0.7rem', color: '#c2410c', fontWeight: 700, marginTop: '2px' }}>
                              5-Opt ({itemPat.unattemptedOption}) • Blank: -{formatQuizMark(itemPat.unattemptedNegativeMarks)}
                            </div>
                          ) : itemPat.hasFifthOption ? (
                            <div style={{ fontSize: '0.7rem', color: '#1d4ed8', fontWeight: 700, marginTop: '2px' }}>
                              5-Opt (A–E)
                            </div>
                          ) : null}
                        </td>
                        <td style={{ padding: '14px 16px', color: '#334155', fontSize: '0.85rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                            <Calendar size={13} color="#64748b" />
                            <span>{item.date || item.postDate || 'Live'}</span>
                          </div>
                        </td>
                        <td style={{ padding: '14px 16px' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-start' }}>
                            <span style={{ background: '#eff6ff', color: '#1d4ed8', fontSize: '0.76rem', fontWeight: 700, padding: '3px 8px', borderRadius: '4px', whiteSpace: 'nowrap' }}>
                              {item.category || 'Daily Current Affairs'}
                            </span>
                            {item.exam && (
                              <span style={{ background: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0', fontSize: '0.7rem', fontWeight: 700, padding: '2px 7px', borderRadius: '4px', whiteSpace: 'nowrap' }}>
                                {item.exam}
                              </span>
                            )}
                          </div>
                        </td>
                        <td style={{ padding: '14px 16px' }}>
                          <span style={{
                            background: item.status === 'Draft' ? '#f1f5f9' : '#f0fdf4',
                            color: item.status === 'Draft' ? '#64748b' : '#16a34a',
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            padding: '3px 8px',
                            borderRadius: '4px'
                          }}>
                            {item.status || 'Published'}
                          </span>
                        </td>
                        <td style={{ padding: '14px 16px', textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: '8px', alignItems: 'center' }}>
                            <a
                              href={liveUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="View live post on website"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                background: '#eff6ff',
                                color: '#2563eb',
                                padding: '5px 10px',
                                borderRadius: '6px',
                                fontSize: '0.8rem',
                                fontWeight: 600,
                                textDecoration: 'none',
                                border: '1px solid #bfdbfe'
                              }}
                            >
                              <ExternalLink size={13} /> View
                            </a>

                            <button
                              onClick={() => handleEditCa(item)}
                              title="Edit Quiz / Current Affairs content"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                background: '#f1f5f9',
                                color: '#0f172a',
                                padding: '5px 10px',
                                borderRadius: '6px',
                                fontSize: '0.8rem',
                                fontWeight: 600,
                                border: '1px solid #cbd5e1',
                                cursor: 'pointer'
                              }}
                            >
                              <Edit3 size={13} /> Edit
                            </button>

                            <button
                              onClick={() => handleDeleteCa(item)}
                              disabled={caLoading}
                              title="Delete from Firestore"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                background: '#fee2e2',
                                color: '#dc2626',
                                padding: '5px 10px',
                                borderRadius: '6px',
                                fontSize: '0.8rem',
                                fontWeight: 600,
                                border: '1px solid #fca5a5',
                                cursor: 'pointer'
                              }}
                            >
                              <Trash2 size={13} /> Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  };

  // ── PYQ Management Handlers & Section ────────
  const handleStartNewPyq = () => {
    const today = new Date();
    const day = today.getDate();
    const month = today.toLocaleString('en-US', { month: 'long' });
    const year = today.getFullYear();
    const dateStr = `${day} ${month} ${year}`;

    setEditingPyqId(null);
    setPyqJsonFileStats(null);
    setShowPyqJsonPreviewModal(false);
    setPyqPreviewTab('all');
    setPyqPreviewSearch('');
    setPyqPreviewPage(1);
    setPyqForm({
      title: `BSSC CGL 2024 Solved Official PYQ Paper (Set 1)`,
      exam: 'BSSC CGL',
      year: '2024',
      shift: 'Shift 1',
      postDate: `${dateStr} | 10:00 AM`,
      category: 'PYQ',
      slug: `bssc-cgl-2024-solved-pyq-paper-set-1`,
      description: `Attempt BSSC CGL 2024 Solved Official Previous Year Question Paper with step-by-step solutions, CBT timer & instant study mode.`,
      durationMinutes: 60,
      marksPerQuestion: 1,
      negativeMarks: 0.25,
      optionCount: 4,
      requireFifthOptionForSkip: false,
      unattemptedOption: DEFAULT_FIFTH_OPTION_KEY,
      unattemptedOptionLabel: DEFAULT_FIFTH_OPTION_LABEL,
      unattemptedNegativeMarks: '',
      totalQuestions: 50,
      content: '',
      questions: [],
      topicsSummary: {},
      status: 'Published'
    });
    setShowPyqForm(true);
    setPyqAlert(null);
  };

  const handleEditPyq = async (item) => {
    const safeId = item.id || item.slug;
    setEditingPyqId(safeId);
    let fullItem = item;
    if (
      !Array.isArray(item.questions) ||
      item.questions.length === 0 ||
      item.questions.length <= 3 ||
      item.isChunked ||
      !item.content
    ) {
      try {
        const fetched = await fetchPyqBySlug(safeId);
        if (fetched && ((Array.isArray(fetched.questions) && fetched.questions.length > 0) || fetched.content)) {
          fullItem = { ...item, ...fetched };
        }
      } catch (_) {}
    }

    const loadedQuestions = Array.isArray(fullItem.questions) ? fullItem.questions : [];
    const qCount = loadedQuestions.length;
    const negVal =
      fullItem.negativeMarks !== undefined && fullItem.negativeMarks !== null && !Number.isNaN(Number(fullItem.negativeMarks))
        ? Math.abs(Number(fullItem.negativeMarks))
        : 0.25;
    const marksVal =
      fullItem.marksPerQuestion !== undefined && fullItem.marksPerQuestion !== null && !Number.isNaN(Number(fullItem.marksPerQuestion))
        ? Number(fullItem.marksPerQuestion)
        : 1;
    const patVal = resolveQuizPattern({ ...fullItem, negativeMarks: negVal }, loadedQuestions);

    setPyqPreviewTab('all');
    setPyqPreviewSearch('');
    setPyqPreviewPage(1);
    setShowPyqJsonPreviewModal(false);

    setPyqForm({
      title: fullItem.title || '',
      exam: fullItem.exam || 'BSSC CGL',
      year: String(fullItem.year || '2024'),
      shift: fullItem.shift || 'Shift 1',
      postDate: fullItem.postDate || fullItem.date || '',
      category: fullItem.category || 'PYQ',
      slug: fullItem.slug || cleanSlug(fullItem.title) || safeId,
      description: fullItem.description || '',
      durationMinutes: fullItem.durationMinutes || 60,
      marksPerQuestion: marksVal,
      negativeMarks: negVal,
      optionCount: patVal.optionCount,
      requireFifthOptionForSkip: patVal.requireFifthOptionForSkip,
      unattemptedOption: patVal.unattemptedOption,
      unattemptedOptionLabel: patVal.unattemptedOptionLabel,
      unattemptedNegativeMarks: patVal.requireFifthOptionForSkip ? patVal.unattemptedNegativeMarks : '',
      totalQuestions: fullItem.totalQuestions || (qCount > 0 ? qCount : 50),
      content: fullItem.content || (qCount > 0 ? `// ✅ ${qCount} questions loaded in structured CBT mode.` : ''),
      questions: loadedQuestions,
      topicsSummary: fullItem.topicsSummary || {},
      status: fullItem.status || 'Published'
    });

    if (qCount > 0) {
      setPyqJsonFileStats(
        buildQuizStatsFromQuestions(loadedQuestions, {
          fileName: `${fullItem.title || fullItem.slug || safeId}.json`,
          fileSize: `${qCount} Questions`,
          topicsSummary: fullItem.topicsSummary || {},
          defaultTopic: fullItem.exam ? `${fullItem.exam} PYQ` : 'General Studies'
        })
      );
    } else {
      setPyqJsonFileStats(null);
    }

    setShowPyqForm(true);
    setPyqAlert(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePyqJsonFileUpload = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    const isZip = file.name.toLowerCase().endsWith('.zip');
    const curDur = Number(pyqForm.durationMinutes) || 60;
    const curMarks =
      pyqForm.marksPerQuestion !== '' && pyqForm.marksPerQuestion !== undefined && !Number.isNaN(Number(pyqForm.marksPerQuestion))
        ? Number(pyqForm.marksPerQuestion)
        : 1;
    const curNeg =
      pyqForm.negativeMarks !== '' && pyqForm.negativeMarks !== undefined && !Number.isNaN(Number(pyqForm.negativeMarks))
        ? Math.abs(Number(pyqForm.negativeMarks))
        : 0.25;

    const parserOptions = {
      mode: 'pyq' as const,
      defaultTitle: pyqForm.title || '',
      defaultExam: pyqForm.exam || 'BSSC CGL',
      defaultYear: String(pyqForm.year || '2024'),
      defaultShift: pyqForm.shift || 'Shift 1',
      defaultCategory: pyqForm.category || 'PYQ',
      defaultDurationMinutes: curDur,
      defaultMarks: curMarks,
      defaultNeg: curNeg,
      defaultTopic: pyqForm.exam ? `${pyqForm.exam} PYQ` : 'General Studies',
      defaultOptionCount: (pyqForm.optionCount === 5 || pyqForm.requireFifthOptionForSkip ? 5 : 4) as 4 | 5,
      defaultRequireFifthOptionForSkip: Boolean(pyqForm.requireFifthOptionForSkip),
      defaultUnattemptedOption: pyqForm.unattemptedOption || DEFAULT_FIFTH_OPTION_KEY,
      defaultUnattemptedOptionLabel: pyqForm.unattemptedOptionLabel || DEFAULT_FIFTH_OPTION_LABEL,
      defaultUnattemptedNegativeMarks:
        pyqForm.unattemptedNegativeMarks !== '' && pyqForm.unattemptedNegativeMarks !== undefined && !Number.isNaN(Number(pyqForm.unattemptedNegativeMarks))
          ? Math.abs(Number(pyqForm.unattemptedNegativeMarks))
          : curNeg
    };

    try {
      showToast(isZip ? `📦 Unpacking ZIP & diagrams from "${file.name}"...` : `Reading "${file.name}"...`, 'info');

      let parsed;
      if (isZip) {
        parsed = await parseQuizZip(file, (step) => {
          console.log(`[PYQ ZIP Loader] ${step}`);
        }, parserOptions);
      } else {
        const text = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (ev) => resolve(ev.target.result);
          reader.onerror = (err) => reject(err);
          reader.readAsText(file);
        });
        parsed = parseQuizJson(text, file.name, undefined, parserOptions);

        if (parsed.questionsWithImage > 0 || parsed.solutionsWithImage > 0) {
          try {
            parsed.questions = await optimizeQuizQuestionsImages(parsed.questions);
          } catch (optErr) {
            console.warn('Image optimization skipped:', optErr);
          }
        }
      }

      const nextStats = buildQuizStatsFromQuestions(parsed.questions, {
        fileName: file.name,
        fileSize: (file.size / 1024).toFixed(1) + ' KB',
        topicsSummary: parsed.topicsSummary,
        defaultTopic: pyqForm.exam ? `${pyqForm.exam} PYQ` : 'General Studies',
        isZip
      });

      setPyqPreviewTab('all');
      setPyqPreviewSearch('');
      setPyqPreviewPage(1);
      setShowPyqJsonPreviewModal(false);
      setPyqJsonFileStats(nextStats);

      setPyqForm(prev => {
        const keepExistingTitle = !parsed.hasExplicitTitle && parsed.isGenericFileName && Boolean(prev.title && prev.title.trim());
        const nextTitle = keepExistingTitle ? prev.title : parsed.title;
        const nextSlug = keepExistingTitle ? (prev.slug || cleanSlug(prev.title)) : parsed.slug;
        const nextDesc = (!keepExistingTitle || !prev.description || !prev.description.trim() || prev.description.includes('Solved Official Previous Year'))
          ? parsed.description
          : prev.description;
        return {
          ...prev,
          title: nextTitle,
          exam: keepExistingTitle ? prev.exam : (parsed.exam || prev.exam),
          year: keepExistingTitle ? prev.year : (parsed.year || prev.year),
          shift: keepExistingTitle ? prev.shift : (parsed.shift || prev.shift),
          postDate: parsed.postDate || prev.postDate,
          category: parsed.category || prev.category || 'PYQ',
          slug: nextSlug,
          description: nextDesc,
          durationMinutes: parsed.durationMinutes,
          marksPerQuestion: parsed.marksPerQuestion,
          negativeMarks: parsed.negativeMarks,
          optionCount: parsed.optionCount === 5 || prev.optionCount === 5 || prev.requireFifthOptionForSkip || parsed.requireFifthOptionForSkip ? 5 : 4,
          requireFifthOptionForSkip: parsed.hasExplicitFifthOptionRule ? parsed.requireFifthOptionForSkip : Boolean(prev.requireFifthOptionForSkip),
          unattemptedOption: parsed.hasExplicitFifthOptionRule ? parsed.unattemptedOption : (prev.unattemptedOption || DEFAULT_FIFTH_OPTION_KEY),
          unattemptedOptionLabel: parsed.hasExplicitFifthOptionRule ? parsed.unattemptedOptionLabel : (prev.unattemptedOptionLabel || DEFAULT_FIFTH_OPTION_LABEL),
          unattemptedNegativeMarks: parsed.hasExplicitFifthOptionRule
            ? parsed.unattemptedNegativeMarks
            : (prev.unattemptedNegativeMarks !== '' && prev.unattemptedNegativeMarks !== undefined ? prev.unattemptedNegativeMarks : (prev.requireFifthOptionForSkip ? parsed.negativeMarks : '')),
          totalQuestions: parsed.totalQuestions,
          questions: parsed.questions,
          topicsSummary: parsed.topicsSummary,
          content: `// ✅ Successfully loaded ${parsed.totalQuestions} questions from "${file.name}"\n// Includes ${nextStats.totalImagesCount} total diagrams (${nextStats.questionImagesCount} question diagrams across ${nextStats.questionsWithImage} Qs, and ${nextStats.solutionImagesCount} solution diagrams across ${nextStats.solutionsWithImage} Qs).\n// Structured PYQ Mode: +${parsed.marksPerQuestion} / -${parsed.negativeMarks} scoring.`
        };
      });

      showToast(`✅ ${parsed.totalQuestions} प्रश्न व कुल ${nextStats.totalImagesCount} चित्र (${nextStats.questionImagesCount} प्रश्न आरेख + ${nextStats.solutionImagesCount} व्याख्या चित्र) 100% लोड हो गए!`, 'success');
    } catch (err) {
      console.error('Error loading PYQ file:', err);
      alert('Error loading file: ' + (err.message || String(err)));
    } finally {
      if (e.target) e.target.value = '';
    }
  };

  const handlePyqImagesAttach = async (e) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    if (!pyqForm.questions || pyqForm.questions.length === 0) {
      alert('कृपया पहले JSON फ़ाइल लोड करें, उसके बाद इमेज जोड़ें।');
      if (e.target) e.target.value = '';
      return;
    }

    try {
      showToast(`📷 Diagrams sync kiye ja rahe hain...`, 'info');
      const isSingleZip = files.length === 1 && files[0].name.toLowerCase().endsWith('.zip');
      const { updatedQuestions, matchedQuestionImgs, matchedSolutionImgs } = await attachImagesToQuestions(
        pyqForm.questions,
        isSingleZip ? files[0] : files
      );

      setPyqForm(prev => ({
        ...prev,
        questions: updatedQuestions
      }));

      setPyqJsonFileStats(prev =>
        buildQuizStatsFromQuestions(updatedQuestions, {
          fileName: prev?.fileName || `${pyqForm.title || 'pyq-paper'}.json`,
          fileSize: prev?.fileSize || `${updatedQuestions.length} Questions`,
          topicsSummary: pyqForm.topicsSummary || prev?.topicsSummary || {},
          defaultTopic: pyqForm.exam ? `${pyqForm.exam} PYQ` : 'General Studies',
          isZip: isSingleZip || prev?.isZip
        })
      );

      showToast(`✅ ${matchedQuestionImgs} प्रश्न आरेख और ${matchedSolutionImgs} व्याख्या चित्र सफलतापूर्वक जुड़ गए!`, 'success');
    } catch (err) {
      console.error('Error attaching PYQ images:', err);
      alert('Error attaching images: ' + (err.message || String(err)));
    } finally {
      if (e.target) e.target.value = '';
    }
  };

  const handleClearPyqJson = () => {
    setPyqJsonFileStats(null);
    setShowPyqJsonPreviewModal(false);
    setPyqPreviewTab('all');
    setPyqPreviewSearch('');
    setPyqPreviewPage(1);
    setPyqForm(prev => ({
      ...prev,
      questions: [],
      topicsSummary: {},
      content: prev.content && prev.content.trim().startsWith('// ✅') ? '' : prev.content
    }));
  };

  const handleDeletePyq = (item) => {
    const id = item.id || item.slug;
    openDeleteConfirm({
      title: 'PYQ पेपर डिलीट करें?',
      itemName: item.title || item.slug || id,
      warningText: 'यह PYQ पेपर और इसके विवरण Firestore से हमेशा के लिए हटा दिए जाएंगे। यह क्रिया पूर्ववत नहीं की जा सकती।',
      onConfirm: async () => {
        setPyqLoading(true);
        try {
          const res = await deletePyqFromFirestore(id, item);
          if (!res || res.success === false) {
            throw (res && res.error) || new Error('Failed to delete from Firestore');
          }

          setPyqList(prev => prev.filter(p => !matchesPrefixedDeleteTarget(p, item, 'pyq_')));

          const successMsg = `PYQ paper "${item.title || id}" deleted successfully from Firestore.`;
          setPyqAlert({ type: 'success', message: successMsg });
          showToast(successMsg, 'success');
        } catch (err) {
          setPyqAlert({ type: 'error', message: 'Failed to delete: ' + (err.message || String(err)) });
          throw err;
        } finally {
          setPyqLoading(false);
        }
      }
    });
  };

  const handlePublishPyq = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!pyqForm.title.trim()) {
      alert('Please enter a Title for the PYQ Paper.');
      return;
    }

    const safeSlug = cleanSlug(pyqForm.slug || pyqForm.title);
    const trimmedContent = (pyqForm.content || '').trim();
    const contentIsJson = trimmedContent.startsWith('[') || trimmedContent.startsWith('{');
    const contentQuestions = (!trimmedContent || trimmedContent.startsWith('// ✅'))
      ? []
      : extractQuestionsFromContent(trimmedContent);

    let parsedQuestions = [];
    if (contentIsJson) {
      parsedQuestions = contentQuestions;
    } else if (Array.isArray(pyqForm.questions) && pyqForm.questions.length > 0) {
      parsedQuestions = [...pyqForm.questions];
    } else {
      parsedQuestions = contentQuestions;
    }

    if (contentIsJson && parsedQuestions.length === 0) {
      alert('⚠️ Invalid JSON or 0 questions found in Source Code! Please upload a valid PYQ ZIP/JSON or fix the JSON syntax.');
      return;
    }

    parsedQuestions.forEach(q => {
      if (!q.solution || !q.solution.trim()) {
        const optText = q.options && q.options[q.correct_answer] ? q.options[q.correct_answer] : '';
        q.solution = optText
          ? `इस प्रश्न का सही उत्तर विकल्प (${q.correct_answer}): "${optText}" है।`
          : `इस प्रश्न का सही उत्तर विकल्प (${q.correct_answer}) है।`;
      }
    });

    if (parsedQuestions.length > 0) {
      try {
        parsedQuestions = await optimizeQuizQuestionsImages(parsedQuestions);
      } catch (_) {}
    }

    const safeExam = pyqForm.exam || 'General';
    const safeYear = String(pyqForm.year || '2024');
    const topicsSummary = {};
    parsedQuestions.forEach(q => {
      const t = (q.topic && String(q.topic).trim()) || (safeExam ? `${safeExam} PYQ` : 'General Studies');
      topicsSummary[t] = (topicsSummary[t] || 0) + 1;
    });

    const statsMeta = buildQuizStatsFromQuestions(parsedQuestions, {
      topicsSummary: Object.keys(topicsSummary).length > 0 ? topicsSummary : (pyqForm.topicsSummary || {}),
      defaultTopic: safeExam ? `${safeExam} PYQ` : 'General Studies'
    });

    const marks =
      pyqForm.marksPerQuestion !== '' && pyqForm.marksPerQuestion !== undefined && pyqForm.marksPerQuestion !== null && !Number.isNaN(Number(pyqForm.marksPerQuestion))
        ? Number(pyqForm.marksPerQuestion)
        : 1;
    const neg =
      pyqForm.negativeMarks !== '' && pyqForm.negativeMarks !== undefined && pyqForm.negativeMarks !== null && !Number.isNaN(Number(pyqForm.negativeMarks))
        ? Math.abs(Number(pyqForm.negativeMarks))
        : 0.25;
    const pyqPattern = resolveQuizPattern({ ...pyqForm, negativeMarks: neg }, parsedQuestions);
    const totalQ = parsedQuestions.length > 0 ? parsedQuestions.length : (Number(pyqForm.totalQuestions) || 50);
    const shouldClearContent = parsedQuestions.length > 0 && (!trimmedContent || trimmedContent.startsWith('// ✅') || contentIsJson);

    const postData = {
      ...pyqForm,
      id: safeSlug,
      slug: safeSlug,
      title: (pyqForm.title || '').trim(),
      exam: safeExam,
      year: safeYear,
      shift: pyqForm.shift || 'Shift 1',
      date: pyqForm.postDate ? pyqForm.postDate.split('|')[0].trim() : '',
      durationMinutes: Number(pyqForm.durationMinutes) || 60,
      marksPerQuestion: marks,
      negativeMarks: neg,
      optionCount: pyqPattern.optionCount,
      requireFifthOptionForSkip: pyqPattern.requireFifthOptionForSkip,
      unattemptedOption: pyqPattern.unattemptedOption,
      unattemptedOptionLabel: pyqPattern.unattemptedOptionLabel,
      unattemptedNegativeMarks: pyqPattern.requireFifthOptionForSkip ? pyqPattern.unattemptedNegativeMarks : 0,
      totalQuestions: totalQ,
      totalMarks: Number((totalQ * marks).toFixed(2)),
      topicsSummary: statsMeta.topicsSummary,
      questionsWithImage: statsMeta.questionsWithImage,
      solutionsWithImage: statsMeta.solutionsWithImage,
      totalImagesCount: statsMeta.totalImagesCount,
      questions: parsedQuestions,
      content: shouldClearContent ? '' : (trimmedContent.startsWith('// ✅') ? '' : (pyqForm.content || '')),
      updatedAt: new Date().toISOString(),
      views: pyqForm.views || 120,
      tags: [safeExam, 'PYQ', `${safeYear} Paper`, 'Solved Paper', 'Official Answer Key', 'Mock Test', ...(pyqPattern.hasFifthOption ? ['5 Options'] : [])].filter(Boolean)
    };

    const cleanPostData = sanitizeFirestoreData(postData);

    try {
      setPyqSaving(true);
      const res = await publishPyqToFirestore(cleanPostData);
      if (res && res.success) {
        clearLiveJobsBrowserCache();
        setPyqList(prev => {
          const filtered = prev.filter(p => cleanJobId(p.id || p.slug) !== cleanJobId(safeSlug));
          return [cleanPostData, ...filtered];
        });
        setPyqAlert({
          type: 'success',
          message: 'Previous Year Question paper has been published LIVE on the website!',
          link: `/pyq/${safeSlug}`
        });
        setShowPyqForm(false);
      } else {
        throw (res && res.error) || new Error('Publishing failed');
      }
    } catch (err) {
      setPyqAlert({
        type: 'error',
        message: 'Error saving PYQ Paper: ' + (err.message || String(err))
      });
    } finally {
      setPyqSaving(false);
    }
  };

  const renderPyqManagement = () => {
    const pyqExamOptions = buildExamFilterOptions(examFilters, pyqList);
    const filteredPyq = pyqList.filter(item => {
      if (!matchesExamFilter(item, pyqExamFilter)) return false;
      if (!pyqSearch.trim()) return true;
      const s = pyqSearch.toLowerCase();
      return (
        (item.title && item.title.toLowerCase().includes(s)) ||
        (item.exam && item.exam.toLowerCase().includes(s)) ||
        (item.year && String(item.year).toLowerCase().includes(s)) ||
        (item.shift && item.shift.toLowerCase().includes(s)) ||
        (item.category && item.category.toLowerCase().includes(s))
      );
    });

    const pyqPosLabel =
      pyqForm.marksPerQuestion !== '' && pyqForm.marksPerQuestion !== undefined && !Number.isNaN(Number(pyqForm.marksPerQuestion))
        ? pyqForm.marksPerQuestion
        : 1;
    const pyqNegLabel =
      pyqForm.negativeMarks !== '' && pyqForm.negativeMarks !== undefined && !Number.isNaN(Number(pyqForm.negativeMarks))
        ? pyqForm.negativeMarks
        : 0.25;
    const pyqTrim = (pyqForm.content || '').trim();
    const pyqIsHtmlContent = Boolean(pyqTrim && !pyqTrim.startsWith('[') && !pyqTrim.startsWith('{') && !pyqTrim.startsWith('// ✅'));

    return (
      <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
        {/* Section Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <GraduationCap size={28} style={{ color: '#059669' }} />
              <h1 style={{ fontFamily: 'Outfit, Plus Jakarta Sans, sans-serif', fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                Previous Year Questions (PYQ) Management
              </h1>
            </div>
            <p style={{ color: '#64748b', fontSize: '0.92rem', marginTop: '6px', margin: '6px 0 0 0' }}>
              Upload JSON / ZIP packages (with diagrams) or paste HTML / JSON source to publish official solved PYQ papers live with CBT mock test & study mode.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <a
              href="/pyq"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 16px',
                borderRadius: '8px',
                background: '#ecfdf5',
                color: '#059669',
                border: '1px solid #a7f3d0',
                fontSize: '0.85rem',
                fontWeight: 600,
                textDecoration: 'none'
              }}
            >
              <span>View Live PYQ Section</span>
              <ExternalLink size={14} />
            </a>

            <button
              onClick={() => {
                if (showPyqForm) {
                  setShowPyqForm(false);
                } else {
                  handleStartNewPyq();
                }
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '10px 18px',
                borderRadius: '8px',
                background: showPyqForm ? '#64748b' : '#059669',
                color: '#ffffff',
                border: 'none',
                fontSize: '0.88rem',
                fontWeight: 700,
                cursor: 'pointer',
                boxShadow: '0 2px 6px rgba(5, 150, 105, 0.25)'
              }}
            >
              <Plus size={16} />
              <span>{showPyqForm ? 'Close Form' : '+ Create New PYQ Paper'}</span>
            </button>
          </div>
        </div>

        {/* Alert Banner */}
        {pyqAlert && (
          <div
            style={{
              padding: '12px 18px',
              borderRadius: '10px',
              marginBottom: '20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              background: pyqAlert.type === 'success' ? '#ecfdf5' : '#fef2f2',
              border: `1px solid ${pyqAlert.type === 'success' ? '#a7f3d0' : '#fecaca'}`,
              color: pyqAlert.type === 'success' ? '#065f46' : '#991b1b',
              fontSize: '0.9rem',
              fontWeight: 600
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {pyqAlert.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
              <span>{pyqAlert.message}</span>
              {pyqAlert.link && (
                <a
                  href={pyqAlert.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    color: '#059669',
                    textDecoration: 'underline',
                    marginLeft: '8px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  View Live <ExternalLink size={13} />
                </a>
              )}
            </div>
            <button
              onClick={() => setPyqAlert(null)}
              style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'inherit', fontWeight: 700 }}
            >
              ✕
            </button>
          </div>
        )}

        {/* Custom Exam Filter Manager (Shared across PYQ, Test Series & Quiz) */}
        <CustomExamFiltersManager
          examFilters={examFilters}
          onAdd={handleAddCustomExamFilter}
          onRemove={handleRemoveCustomExamFilter}
          onReset={handleResetExamFilters}
          saving={examFiltersSaving}
          accentColor="#059669"
        />

        {/* Create / Edit PYQ Form */}
        {showPyqForm && (
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              boxShadow: '0 1px 4px rgba(0,0,0,0.06), 0 10px 25px -5px rgba(0,0,0,0.05)',
              border: '1.5px solid #a7f3d0',
              padding: isMobile ? '18px' : '28px',
              marginBottom: '28px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', paddingBottom: '14px', borderBottom: '1px solid #f1f5f9' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a' }}>
                  {editingPyqId ? '✏️ Edit PYQ Paper' : '🚀 Create & Publish New PYQ Paper'}
                </span>
                {editingPyqId && (
                  <span style={{ fontSize: '0.75rem', background: '#dbeafe', color: '#1e40af', padding: '2px 8px', borderRadius: '4px', fontWeight: 700 }}>
                    Editing: {editingPyqId}
                  </span>
                )}
              </div>
              <button
                onClick={() => setShowPyqForm(false)}
                style={{ background: '#f1f5f9', border: 'none', borderRadius: '6px', padding: '6px 12px', fontSize: '0.8rem', color: '#64748b', cursor: 'pointer' }}
              >
                Cancel
              </button>
            </div>

            <form onSubmit={handlePublishPyq} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              {/* ZIP / JSON Package Uploader (Same Parity as Test Series) */}
              <QuizPackageUploader
                prefixKey="pyq"
                headingText="📦 Upload PYQ Paper Package (ZIP या JSON फ़ाइल)"
                subtitleText={
                  <>
                    <strong>ZIP पैकेज</strong> (जिसमें JSON और <code style={{ color: '#0284c7', background: '#f0f9ff', padding: '1px 5px', borderRadius: '4px' }}>images/</code> फ़ोल्डर दोनों हों) या अकेला <strong>JSON</strong> चुनें — सभी प्रश्न, 4 या 5 विकल्प (A–D / A–E), आरेख (Images) और विस्तृत व्याख्या स्वतः तैयार हो जाएँगी।
                  </>
                }
                stats={pyqJsonFileStats}
                onFileUpload={handlePyqJsonFileUpload}
                onImagesAttach={handlePyqImagesAttach}
                onClearJson={handleClearPyqJson}
                showPreview={showPyqJsonPreviewModal}
                setShowPreview={setShowPyqJsonPreviewModal}
                previewTab={pyqPreviewTab}
                setPreviewTab={setPyqPreviewTab}
                previewSearch={pyqPreviewSearch}
                setPreviewSearch={setPyqPreviewSearch}
                previewPage={pyqPreviewPage}
                setPreviewPage={setPyqPreviewPage}
                previewPageSize={pyqPreviewPageSize}
                setPreviewPageSize={setPyqPreviewPageSize}
                quizPattern={resolveQuizPattern(pyqForm, pyqForm.questions)}
              />

              {/* Row 1: Title */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                  TITLE <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. BSSC CGL 2024 Solved Official PYQ Paper (Set 1)"
                  value={pyqForm.title}
                  onChange={(e) => {
                    const title = e.target.value;
                    setPyqForm(prev => ({
                      ...prev,
                      title,
                      slug: (prev.slug === cleanSlug(prev.title) || !prev.slug) && !editingPyqId ? cleanSlug(title) : prev.slug
                    }));
                  }}
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.95rem',
                    fontWeight: 600,
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              {/* Row 2: Exam, Year, Shift, Post Date */}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(4, 1fr)', gap: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                    EXAM NAME <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="text"
                    list="pyq-exam-list"
                    value={pyqForm.exam}
                    onChange={(e) => setPyqForm(prev => ({ ...prev, exam: e.target.value }))}
                    placeholder="e.g. BSSC CGL"
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.9rem',
                      boxSizing: 'border-box',
                      fontWeight: 600
                    }}
                  />
                  <datalist id="pyq-exam-list">
                    {Array.from(new Set([...examFilters, 'BSSC Inter Level', 'SSC CHSL', 'RRB NTPC', 'RRB Group D', 'RRB ALP', 'BPSC Teacher TRE', 'BPSC 70th', 'Banking PO/Clerk', 'CTET / STET'])).map(ex => (
                      <option key={ex} value={ex} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                    YEAR <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="text"
                    value={pyqForm.year}
                    onChange={(e) => setPyqForm(prev => ({ ...prev, year: e.target.value }))}
                    placeholder="e.g. 2024"
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.9rem',
                      boxSizing: 'border-box',
                      fontWeight: 600
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                    SHIFT / TIER
                  </label>
                  <input
                    type="text"
                    value={pyqForm.shift}
                    onChange={(e) => setPyqForm(prev => ({ ...prev, shift: e.target.value }))}
                    placeholder="e.g. Shift 1 or Tier 1"
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.9rem',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                    POST DATE / TIME
                  </label>
                  <input
                    type="text"
                    value={pyqForm.postDate}
                    onChange={(e) => setPyqForm(prev => ({ ...prev, postDate: e.target.value }))}
                    placeholder="e.g. 26 October 2026 | 10:00 AM"
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.9rem',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>
              </div>

              {/* Row 3: URL Slug & Status */}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '2fr 1fr', gap: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                    PERMALINK SLUG
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', overflow: 'hidden' }}>
                    <span style={{ padding: '0 10px', fontSize: '0.82rem', color: '#64748b', background: '#f1f5f9', borderRight: '1px solid #cbd5e1', whiteSpace: 'nowrap', userSelect: 'none' }}>
                      /pyq/
                    </span>
                    <input
                      type="text"
                      value={pyqForm.slug}
                      onChange={(e) => setPyqForm(prev => ({ ...prev, slug: cleanSlug(e.target.value) }))}
                      placeholder="bssc-cgl-2024-solved-pyq-paper"
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        border: 'none',
                        outline: 'none',
                        background: 'transparent',
                        fontSize: '0.9rem',
                        fontWeight: 600,
                        boxSizing: 'border-box'
                      }}
                    />
                  </div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '4px' }}>
                    Preview: https://careerdiary.in/pyq/{cleanSlug(pyqForm.slug || pyqForm.title)}
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                    STATUS
                  </label>
                  <select
                    value={pyqForm.status}
                    onChange={(e) => setPyqForm(prev => ({ ...prev, status: e.target.value }))}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.9rem',
                      background: '#ffffff',
                      boxSizing: 'border-box'
                    }}
                  >
                    <option value="Published">Published (Live)</option>
                    <option value="Draft">Draft (Hidden)</option>
                  </select>
                </div>
              </div>

              {/* Row 4: Description */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                  SHORT SUMMARY / DESCRIPTION
                </label>
                <textarea
                  rows={2}
                  placeholder="Short description for Google SEO and student preview cards..."
                  value={pyqForm.description}
                  onChange={(e) => setPyqForm(prev => ({ ...prev, description: e.target.value }))}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.9rem',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              {/* Row 5: CBT Timer, Total Questions, Marks Per Q, Negative Marks */}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(4, 1fr)', gap: '14px', background: '#ecfdf5', padding: '14px', borderRadius: '10px', border: '1px solid #a7f3d0' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#065f46', marginBottom: '6px', textTransform: 'uppercase' }}>
                    ⏱️ TIMER (MINUTES)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="240"
                    value={pyqForm.durationMinutes === '' ? '' : (pyqForm.durationMinutes ?? 60)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPyqForm(prev => ({ ...prev, durationMinutes: val === '' ? '' : Math.max(1, Number(val)) }));
                    }}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.92rem',
                      fontWeight: 700,
                      boxSizing: 'border-box',
                      background: '#ffffff'
                    }}
                  />
                  <div style={{ fontSize: '0.72rem', color: '#047857', marginTop: '4px' }}>
                    Countdown timer (Default: 60 Mins)
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#065f46', marginBottom: '6px', textTransform: 'uppercase' }}>
                    📝 TOTAL QUESTIONS
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="300"
                    value={pyqForm.totalQuestions === '' ? '' : (pyqForm.totalQuestions ?? 50)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPyqForm(prev => ({ ...prev, totalQuestions: val === '' ? '' : Math.max(1, Number(val)) }));
                    }}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.92rem',
                      fontWeight: 700,
                      boxSizing: 'border-box',
                      background: '#ffffff'
                    }}
                  />
                  <div style={{ fontSize: '0.72rem', color: '#047857', marginTop: '4px' }}>
                    Question count (Default: 50)
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#065f46', marginBottom: '6px', textTransform: 'uppercase' }}>
                    ➕ MARKS PER QUESTION
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="20"
                    step="0.25"
                    value={pyqForm.marksPerQuestion === '' ? '' : (pyqForm.marksPerQuestion ?? 1)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPyqForm(prev => ({ ...prev, marksPerQuestion: val === '' ? '' : Math.max(0, Number(val)) }));
                    }}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.92rem',
                      fontWeight: 700,
                      boxSizing: 'border-box',
                      background: '#ffffff'
                    }}
                  />
                  <div style={{ fontSize: '0.72rem', color: '#047857', marginTop: '4px' }}>
                    Positive (+{pyqPosLabel} mark)
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#065f46', marginBottom: '6px', textTransform: 'uppercase' }}>
                    ➖ NEGATIVE MARKS
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="10"
                    step="any"
                    value={pyqForm.negativeMarks === '' ? '' : (pyqForm.negativeMarks ?? 0.25)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPyqForm(prev => ({ ...prev, negativeMarks: val === '' ? '' : Math.max(0, Number(val)) }));
                    }}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.92rem',
                      fontWeight: 700,
                      boxSizing: 'border-box',
                      background: '#ffffff'
                    }}
                  />
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '6px' }}>
                    {[
                      { label: 'None', ratio: 0 },
                      { label: '⅒', ratio: 0.1 },
                      { label: '⅕', ratio: 0.2 },
                      { label: '¼', ratio: 0.25 },
                      { label: '⅓', ratio: 1 / 3 },
                      { label: '½', ratio: 0.5 },
                    ].map((preset) => {
                      const base = Number(pyqForm.marksPerQuestion) || 1;
                      const val = Number((base * preset.ratio).toFixed(2));
                      const active = Number(pyqForm.negativeMarks) === val;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setPyqForm(prev => ({ ...prev, negativeMarks: val }))}
                          style={{
                            padding: '2px 7px',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            borderRadius: '6px',
                            border: active ? '1px solid #065f46' : '1px solid #cbd5e1',
                            background: active ? '#065f46' : '#f8fafc',
                            color: active ? '#ffffff' : '#334155',
                            cursor: 'pointer'
                          }}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#047857', marginTop: '4px' }}>
                    Penalty (-{pyqNegLabel} per wrong)
                  </div>
                </div>
              </div>

              <QuizFifthOptionSettings
                form={pyqForm}
                setForm={setPyqForm}
                isMobile={isMobile}
                defaultMarks={1}
                defaultNeg={0.25}
              />

              {/* QUESTIONS HTML / JSON SOURCE CODE Textarea */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', flexWrap: 'wrap', gap: '6px' }}>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                    QUESTIONS HTML / JSON SOURCE CODE
                  </label>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    💡 Upload ZIP/JSON above OR paste raw JSON / question HTML here
                  </span>
                </div>
                <textarea
                  rows={14}
                  placeholder="Paste question tables HTML, quizData script, or raw JSON [{...}] here (or use ZIP/JSON uploader above)..."
                  value={pyqForm.content}
                  onChange={(e) => setPyqForm(prev => ({ ...prev, content: e.target.value }))}
                  style={{
                    width: '100%',
                    padding: '14px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                    fontFamily: 'Consolas, Monaco, "Courier New", monospace',
                    background: '#0f172a',
                    color: '#e2e8f0',
                    lineHeight: '1.5',
                    boxSizing: 'border-box'
                  }}
                />
                {(() => {
                  const isJsonText = pyqTrim.startsWith('[') || pyqTrim.startsWith('{');
                  if (!isJsonText && Array.isArray(pyqForm.questions) && pyqForm.questions.length > 0) {
                    const st = pyqJsonFileStats || buildQuizStatsFromQuestions(pyqForm.questions);
                    return (
                      <div style={{
                        marginTop: '8px',
                        padding: '10px 14px',
                        background: '#ecfdf5',
                        border: '1.5px solid #a7f3d0',
                        borderRadius: '8px',
                        color: '#065f46',
                        fontSize: '0.86rem',
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px'
                      }}>
                        <CheckCircle2 size={18} color="#059669" />
                        <span>✅ {pyqForm.questions.length} Structured Questions Loaded! ({st.questionImagesCount} question diagrams, {st.solutionImagesCount} solution diagrams). Score: +{pyqPosLabel} / -{pyqNegLabel}.</span>
                      </div>
                    );
                  }
                  const detected = pyqTrim && !pyqTrim.startsWith('// ✅') ? extractQuestionsFromContent(pyqForm.content) : [];
                  if (detected.length > 0) {
                    return (
                      <div style={{
                        marginTop: '8px',
                        padding: '10px 14px',
                        background: '#ecfdf5',
                        border: '1.5px solid #a7f3d0',
                        borderRadius: '8px',
                        color: '#065f46',
                        fontSize: '0.86rem',
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px'
                      }}>
                        <CheckCircle2 size={18} color="#059669" />
                        <span>✅ {detected.length} Questions Detected! The PYQ Quiz Test will use these questions with +{pyqPosLabel} / -{pyqNegLabel} scoring.</span>
                      </div>
                    );
                  }
                  return null;
                })()}
              </div>

              {/* Live HTML Preview (Sandboxed & Isolated - Only for actual HTML content) */}
              {pyqIsHtmlContent && (
                <div style={{ border: '1.5px solid #cbd5e1', borderRadius: '10px', overflow: 'hidden', background: '#ffffff', boxShadow: '0 1px 4px rgba(0,0,0,0.05)' }}>
                  <div style={{ background: '#f8fafc', padding: '10px 16px', borderBottom: '1px solid #cbd5e1', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '0.85rem', color: '#334155' }}>
                      <Eye size={16} color="#059669" />
                      <span>Live HTML Preview (Sandboxed & Isolated)</span>
                    </div>
                    <span style={{ fontSize: '0.74rem', color: '#065f46', background: '#d1fae5', padding: '2px 8px', borderRadius: '4px', fontWeight: 600 }}>
                      Live Safe Sandbox
                    </span>
                  </div>
                  <iframe
                    srcDoc={pyqForm.content}
                    title="Live PYQ HTML Preview"
                    sandbox="allow-same-origin allow-scripts"
                    style={{
                      width: '100%',
                      height: '420px',
                      border: 'none',
                      background: '#ffffff',
                      display: 'block'
                    }}
                  />
                </div>
              )}

              {/* Action Buttons */}
              <div style={{ display: 'flex', gap: '12px', alignItems: 'center', paddingTop: '10px', borderTop: '1px solid #f1f5f9' }}>
                <button
                  type="submit"
                  disabled={pyqSaving}
                  style={{
                    background: '#059669',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '12px 28px',
                    fontWeight: 700,
                    fontSize: '0.95rem',
                    cursor: pyqSaving ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    boxShadow: '0 2px 8px rgba(5, 150, 105, 0.3)'
                  }}
                >
                  <Save size={18} />
                  <span>{pyqSaving ? 'Publishing Live...' : (editingPyqId ? 'Update & Save Changes' : '🚀 Publish Live to Website')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowPyqForm(false)}
                  style={{
                    background: '#f1f5f9',
                    color: '#475569',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    padding: '12px 22px',
                    fontWeight: 600,
                    fontSize: '0.95rem',
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {/* PYQ Papers Table & List */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            boxShadow: '0 1px 4px rgba(0,0,0,0.05)',
            border: '1px solid #e2e8f0',
            padding: isMobile ? '16px' : '24px'
          }}
        >
          {/* Top Row: Count */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                Published PYQ Papers
              </span>
              <span style={{ background: '#ecfdf5', color: '#065f46', fontWeight: 700, fontSize: '0.8rem', padding: '3px 10px', borderRadius: '14px' }}>
                {filteredPyq.length} Papers
              </span>
            </div>
          </div>

          <ExamFilterBar
            searchQuery={pyqSearch}
            onSearchChange={setPyqSearch}
            searchPlaceholder="Search PYQ papers by exam, year, shift, or title..."
            exams={pyqExamOptions}
            selectedExam={pyqExamFilter}
            onSelectExam={setPyqExamFilter}
            accentColor="#059669"
            label="EXAM:"
          />

          {/* Table */}
          {filteredPyq.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '48px 16px', color: '#64748b' }}>
              <GraduationCap size={44} style={{ opacity: 0.3, marginBottom: '12px' }} />
              <div style={{ fontWeight: 700, fontSize: '1rem', color: '#334155' }}>No PYQ papers found</div>
              <p style={{ fontSize: '0.86rem', marginTop: '4px' }}>
                {pyqSearch ? 'Try a different search keyword.' : 'Click "+ Create New PYQ Paper" above to publish your first solved question paper.'}
              </p>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0', color: '#475569', fontSize: '0.78rem', textTransform: 'uppercase' }}>
                    <th style={{ padding: '12px 14px', fontWeight: 700 }}>Paper & Exam</th>
                    <th style={{ padding: '12px 14px', fontWeight: 700 }}>Questions & Pattern</th>
                    <th style={{ padding: '12px 14px', fontWeight: 700 }}>Slug / URL</th>
                    <th style={{ padding: '12px 14px', fontWeight: 700 }}>Status</th>
                    <th style={{ padding: '12px 14px', fontWeight: 700, textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPyq.map((item, index) => {
                    const itemSlug = item.slug || cleanSlug(item.title) || item.id;
                    const liveUrl = `/pyq/${itemSlug}`;
                    const itemMarks = item.marksPerQuestion !== undefined && item.marksPerQuestion !== null ? item.marksPerQuestion : 1;
                    const itemNeg = item.negativeMarks !== undefined && item.negativeMarks !== null ? item.negativeMarks : 0.25;
                    const itemPat = resolveQuizPattern({ ...item, negativeMarks: itemNeg }, item.questions);
                    const qCount = item.totalQuestions || (Array.isArray(item.questions) && item.questions.length > 0 ? item.questions.length : 50);

                    return (
                      <tr
                        key={item.id || itemSlug || index}
                        style={{
                          borderBottom: '1px solid #f1f5f9',
                          transition: 'background 0.15s ease'
                        }}
                      >
                        <td style={{ padding: '14px', verticalAlign: 'top', maxWidth: '380px' }}>
                          <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: '6px', lineHeight: 1.4 }}>
                            {item.title}
                          </div>
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                            {item.exam && (
                              <span style={{ background: '#e0f2fe', color: '#0369a1', fontSize: '0.72rem', fontWeight: 700, padding: '2px 7px', borderRadius: '4px' }}>
                                {item.exam}
                              </span>
                            )}
                            {item.year && (
                              <span style={{ background: '#fef3c7', color: '#92400e', fontSize: '0.72rem', fontWeight: 700, padding: '2px 7px', borderRadius: '4px' }}>
                                Year {item.year}
                              </span>
                            )}
                            {item.shift && (
                              <span style={{ background: '#f1f5f9', color: '#475569', fontSize: '0.72rem', fontWeight: 600, padding: '2px 7px', borderRadius: '4px' }}>
                                {item.shift}
                              </span>
                            )}
                          </div>
                        </td>

                        <td style={{ padding: '14px', verticalAlign: 'top', whiteSpace: 'nowrap' }}>
                          <div style={{ fontWeight: 700, color: '#334155' }}>
                            {qCount} MCQs • ⏱️ {item.durationMinutes || 60}m
                          </div>
                          <div style={{ fontSize: '0.76rem', color: '#059669', fontWeight: 600, marginTop: '2px' }}>
                            +{itemMarks} / -{itemNeg}
                            {Number(item.totalImagesCount) > 0 && (
                              <span style={{ color: '#0284c7', marginLeft: '6px' }}>• 📷 {item.totalImagesCount}</span>
                            )}
                          </div>
                          {itemPat.requireFifthOptionForSkip ? (
                            <div style={{ fontSize: '0.7rem', color: '#c2410c', fontWeight: 700, marginTop: '2px' }}>
                              5-Opt ({itemPat.unattemptedOption}) • Blank: -{formatQuizMark(itemPat.unattemptedNegativeMarks)}
                            </div>
                          ) : itemPat.hasFifthOption ? (
                            <div style={{ fontSize: '0.7rem', color: '#1d4ed8', fontWeight: 700, marginTop: '2px' }}>
                              5-Opt (A–E)
                            </div>
                          ) : null}
                        </td>

                        <td style={{ padding: '14px', verticalAlign: 'top' }}>
                          <a
                            href={liveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              color: '#059669',
                              textDecoration: 'none',
                              fontSize: '0.82rem',
                              fontFamily: 'monospace',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontWeight: 600
                            }}
                          >
                            <span>/pyq/{itemSlug}</span>
                            <ExternalLink size={12} />
                          </a>
                          <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '3px' }}>
                            {item.postDate || item.date || item.updatedAt ? (item.postDate || item.date || new Date(item.updatedAt).toLocaleDateString()) : 'Live'}
                          </div>
                        </td>

                        <td style={{ padding: '14px', verticalAlign: 'top', whiteSpace: 'nowrap' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '3px 8px',
                              borderRadius: '4px',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              background: item.status === 'Draft' ? '#f1f5f9' : '#dcfce7',
                              color: item.status === 'Draft' ? '#64748b' : '#15803d'
                            }}
                          >
                            {item.status || 'Published'}
                          </span>
                        </td>

                        <td style={{ padding: '14px', verticalAlign: 'top', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: '8px' }}>
                            <a
                              href={liveUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                background: '#f8fafc',
                                color: '#059669',
                                padding: '5px 10px',
                                borderRadius: '6px',
                                fontSize: '0.8rem',
                                fontWeight: 600,
                                border: '1px solid #cbd5e1',
                                textDecoration: 'none'
                              }}
                            >
                              <Eye size={13} /> View
                            </a>

                            <button
                              onClick={() => handleEditPyq(item)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                background: '#f8fafc',
                                color: '#0284c7',
                                padding: '5px 10px',
                                borderRadius: '6px',
                                fontSize: '0.8rem',
                                fontWeight: 600,
                                border: '1px solid #cbd5e1',
                                cursor: 'pointer'
                              }}
                            >
                              <Edit3 size={13} /> Edit
                            </button>

                            <button
                              onClick={() => handleDeletePyq(item)}
                              disabled={pyqLoading}
                              title="Delete from Firestore"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                background: '#fee2e2',
                                color: '#dc2626',
                                padding: '5px 10px',
                                borderRadius: '6px',
                                fontSize: '0.8rem',
                                fontWeight: 600,
                                border: '1px solid #fca5a5',
                                cursor: 'pointer'
                              }}
                            >
                              <Trash2 size={13} /> Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  };

  // ── Test Series Management Handlers & Section ────────
  const handleStartNewTs = () => {
    const today = new Date();
    const day = today.getDate();
    const month = today.toLocaleString('en-US', { month: 'long' });
    const year = today.getFullYear();
    const dateStr = `${day} ${month} ${year}`;

    setEditingTsId(null);
    setTsJsonFileStats(null);
    setShowTsJsonPreviewModal(false);
    setTsPreviewTab('all');
    setTsPreviewSearch('');
    setTsPreviewPage(1);
    setTsForm({
      title: `BSSC CGL 2026 Full Length Mock Test (Set 3)`,
      exam: 'BSSC CGL',
      set: 'Set 3',
      category: 'BIHAR GOVT EXAMS',
      postDate: `${dateStr} | 10:00 AM`,
      slug: `bssc-cgl-set-3`,
      description: `Practice 150 questions full-length CBT mock test for BSSC CGL 2026 with real-time countdown timer, negative marking (+4 / -1), and bilingual step-by-step solutions.`,
      durationMinutes: 135,
      marksPerQuestion: 4,
      negativeMarks: 1,
      optionCount: 4,
      requireFifthOptionForSkip: false,
      unattemptedOption: DEFAULT_FIFTH_OPTION_KEY,
      unattemptedOptionLabel: DEFAULT_FIFTH_OPTION_LABEL,
      unattemptedNegativeMarks: '',
      totalQuestions: 150,
      content: '',
      questions: [],
      topicsSummary: {},
      status: 'Published'
    });
    setShowTsForm(true);
    setTsAlert(null);
  };

  const handleEditTs = async (item) => {
    const safeId = item.id || item.slug;
    setEditingTsId(safeId);
    let fullItem = item;
    // If questions were chunked or stripped in list, fetch full doc
    if (!Array.isArray(item.questions) || item.questions.length === 0 || item.questions.length <= 3 || item.isChunked) {
      try {
        const fetched = await fetchTestSeriesBySlug(safeId);
        if (fetched && ((Array.isArray(fetched.questions) && fetched.questions.length > 0) || fetched.content)) {
          fullItem = { ...item, ...fetched };
        }
      } catch (_) {}
    }

    const loadedQuestions = Array.isArray(fullItem.questions) ? fullItem.questions : [];
    const qCount = loadedQuestions.length;
    const marksVal =
      fullItem.marksPerQuestion !== undefined && fullItem.marksPerQuestion !== null && !Number.isNaN(Number(fullItem.marksPerQuestion))
        ? Number(fullItem.marksPerQuestion)
        : 4;
    const negVal =
      fullItem.negativeMarks !== undefined && fullItem.negativeMarks !== null && !Number.isNaN(Number(fullItem.negativeMarks))
        ? Math.abs(Number(fullItem.negativeMarks))
        : 1;
    const patVal = resolveQuizPattern({ ...fullItem, negativeMarks: negVal }, loadedQuestions);

    setTsPreviewTab('all');
    setTsPreviewSearch('');
    setTsPreviewPage(1);
    setShowTsJsonPreviewModal(false);

    setTsForm({
      title: fullItem.title || '',
      exam: fullItem.exam || 'BSSC CGL',
      set: fullItem.set || fullItem.setSlug || 'Set 1',
      category: fullItem.category || 'BIHAR GOVT EXAMS',
      postDate: fullItem.postDate || fullItem.date || '',
      slug: fullItem.slug || cleanSlug(fullItem.title) || safeId,
      description: fullItem.description || fullItem.subtitle || '',
      durationMinutes: fullItem.durationMinutes || 135,
      marksPerQuestion: marksVal,
      negativeMarks: negVal,
      optionCount: patVal.optionCount,
      requireFifthOptionForSkip: patVal.requireFifthOptionForSkip,
      unattemptedOption: patVal.unattemptedOption,
      unattemptedOptionLabel: patVal.unattemptedOptionLabel,
      unattemptedNegativeMarks: patVal.requireFifthOptionForSkip ? patVal.unattemptedNegativeMarks : '',
      totalQuestions: fullItem.totalQuestions || fullItem.total_questions || (qCount || 150),
      content: fullItem.content || (qCount > 0 ? `// ✅ ${qCount} questions loaded in structured CBT mode.` : ''),
      questions: loadedQuestions,
      topicsSummary: fullItem.topicsSummary || {},
      status: fullItem.status || 'Published'
    });

    if (qCount > 0) {
      setTsJsonFileStats(
        buildQuizStatsFromQuestions(loadedQuestions, {
          fileName: `${fullItem.title || fullItem.slug}.json`,
          fileSize: `${qCount} Questions`,
          topicsSummary: fullItem.topicsSummary || {},
          defaultTopic: 'General Studies'
        })
      );
    } else {
      setTsJsonFileStats(null);
    }
    setShowTsForm(true);
    setTsAlert(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTsJsonFileUpload = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    const isZip = file.name.toLowerCase().endsWith('.zip');
    const curDur = Number(tsForm.durationMinutes) || 135;
    const curMarks =
      tsForm.marksPerQuestion !== '' && tsForm.marksPerQuestion !== undefined && !Number.isNaN(Number(tsForm.marksPerQuestion))
        ? Number(tsForm.marksPerQuestion)
        : 4;
    const curNeg =
      tsForm.negativeMarks !== '' && tsForm.negativeMarks !== undefined && !Number.isNaN(Number(tsForm.negativeMarks))
        ? Math.abs(Number(tsForm.negativeMarks))
        : 1;

    const parserOptions = {
      mode: 'test-series' as const,
      defaultTitle: tsForm.title || '',
      defaultExam: tsForm.exam || 'BSSC CGL',
      defaultCategory: tsForm.category || 'BIHAR GOVT EXAMS',
      defaultDurationMinutes: curDur,
      defaultMarks: curMarks,
      defaultNeg: curNeg,
      defaultTopic: 'General Studies',
      defaultOptionCount: (tsForm.optionCount === 5 || tsForm.requireFifthOptionForSkip ? 5 : 4) as 4 | 5,
      defaultRequireFifthOptionForSkip: Boolean(tsForm.requireFifthOptionForSkip),
      defaultUnattemptedOption: tsForm.unattemptedOption || DEFAULT_FIFTH_OPTION_KEY,
      defaultUnattemptedOptionLabel: tsForm.unattemptedOptionLabel || DEFAULT_FIFTH_OPTION_LABEL,
      defaultUnattemptedNegativeMarks:
        tsForm.unattemptedNegativeMarks !== '' && tsForm.unattemptedNegativeMarks !== undefined && !Number.isNaN(Number(tsForm.unattemptedNegativeMarks))
          ? Math.abs(Number(tsForm.unattemptedNegativeMarks))
          : curNeg
    };

    try {
      showToast(isZip ? `📦 Unpacking ZIP & diagrams from "${file.name}"...` : `Reading "${file.name}"...`, 'info');

      let parsed;
      if (isZip) {
        parsed = await parseQuizZip(file, (step) => {
          console.log(`[ZIP Loader] ${step}`);
        }, parserOptions);
      } else {
        const text = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (ev) => resolve(ev.target.result);
          reader.onerror = (err) => reject(err);
          reader.readAsText(file);
        });
        parsed = parseQuizJson(text, file.name, undefined, parserOptions);

        // Automatically optimize high-res embedded diagrams in background to prevent Firestore bloat and speed up CBT
        if (parsed.questionsWithImage > 0 || parsed.solutionsWithImage > 0) {
          try {
            parsed.questions = await optimizeQuizQuestionsImages(parsed.questions);
          } catch (optErr) {
            console.warn('Image optimization skipped:', optErr);
          }
        }
      }

      const nextStats = buildQuizStatsFromQuestions(parsed.questions, {
        fileName: file.name,
        fileSize: (file.size / 1024).toFixed(1) + ' KB',
        topicsSummary: parsed.topicsSummary,
        defaultTopic: 'General Studies',
        isZip
      });

      setTsPreviewTab('all');
      setTsPreviewSearch('');
      setTsPreviewPage(1);
      setShowTsJsonPreviewModal(false);
      setTsJsonFileStats(nextStats);

      // CRITICAL FIX: NEVER set content to JSON.stringify(parsed.questions) which causes Firestore 1MB property limit error!
      setTsForm(prev => {
        const keepExistingTitle = !parsed.hasExplicitTitle && parsed.isGenericFileName && Boolean(prev.title && prev.title.trim());
        const nextTitle = keepExistingTitle ? prev.title : parsed.title;
        const nextSlug = keepExistingTitle ? (prev.slug || cleanSlug(prev.title)) : parsed.slug;
        const nextDesc = (!keepExistingTitle || !prev.description || !prev.description.trim() || prev.description.includes('Practice 150 questions full-length CBT'))
          ? parsed.description
          : prev.description;
        return {
          ...prev,
          title: nextTitle,
          exam: keepExistingTitle ? prev.exam : (parsed.exam || prev.exam),
          set: keepExistingTitle ? prev.set : (parsed.set || prev.set),
          category: parsed.category || prev.category,
          postDate: parsed.postDate || prev.postDate,
          slug: nextSlug,
          description: nextDesc,
          durationMinutes: parsed.durationMinutes,
          marksPerQuestion: parsed.marksPerQuestion,
          negativeMarks: parsed.negativeMarks,
          optionCount: parsed.optionCount === 5 || prev.optionCount === 5 || prev.requireFifthOptionForSkip || parsed.requireFifthOptionForSkip ? 5 : 4,
          requireFifthOptionForSkip: parsed.hasExplicitFifthOptionRule ? parsed.requireFifthOptionForSkip : Boolean(prev.requireFifthOptionForSkip),
          unattemptedOption: parsed.hasExplicitFifthOptionRule ? parsed.unattemptedOption : (prev.unattemptedOption || DEFAULT_FIFTH_OPTION_KEY),
          unattemptedOptionLabel: parsed.hasExplicitFifthOptionRule ? parsed.unattemptedOptionLabel : (prev.unattemptedOptionLabel || DEFAULT_FIFTH_OPTION_LABEL),
          unattemptedNegativeMarks: parsed.hasExplicitFifthOptionRule
            ? parsed.unattemptedNegativeMarks
            : (prev.unattemptedNegativeMarks !== '' && prev.unattemptedNegativeMarks !== undefined ? prev.unattemptedNegativeMarks : (prev.requireFifthOptionForSkip ? parsed.negativeMarks : '')),
          totalQuestions: parsed.totalQuestions,
          questions: parsed.questions,
          topicsSummary: parsed.topicsSummary,
          content: `// ✅ Successfully loaded ${parsed.totalQuestions} questions from "${file.name}"\n// Includes ${nextStats.totalImagesCount} total diagrams (${nextStats.questionImagesCount} question diagrams across ${nextStats.questionsWithImage} Qs, and ${nextStats.solutionImagesCount} solution diagrams across ${nextStats.solutionsWithImage} Qs).\n// Structured CBT Mode: +${parsed.marksPerQuestion} / -${parsed.negativeMarks} scoring.`
        };
      });

      showToast(`✅ ${parsed.totalQuestions} प्रश्न व कुल ${nextStats.totalImagesCount} चित्र (${nextStats.questionImagesCount} प्रश्न आरेख + ${nextStats.solutionImagesCount} व्याख्या चित्र) 100% लोड हो गए!`, 'success');
    } catch (err) {
      console.error('Error loading quiz file:', err);
      alert('Error loading file: ' + (err.message || String(err)));
    } finally {
      if (e.target) e.target.value = '';
    }
  };

  const handleTsImagesAttach = async (e) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    if (!tsForm.questions || tsForm.questions.length === 0) {
      alert('कृपया पहले JSON फ़ाइल लोड करें, उसके बाद इमेज जोड़ें।');
      if (e.target) e.target.value = '';
      return;
    }

    try {
      showToast(`📷 Diagrams sync kiye ja rahe hain...`, 'info');
      const isSingleZip = files.length === 1 && files[0].name.toLowerCase().endsWith('.zip');
      const { updatedQuestions, matchedQuestionImgs, matchedSolutionImgs } = await attachImagesToQuestions(
        tsForm.questions,
        isSingleZip ? files[0] : files
      );

      setTsForm(prev => ({
        ...prev,
        questions: updatedQuestions
      }));

      setTsJsonFileStats(prev =>
        buildQuizStatsFromQuestions(updatedQuestions, {
          fileName: prev?.fileName || `${tsForm.title || 'Quiz Package'}.json`,
          fileSize: prev?.fileSize || `${updatedQuestions.length} Questions`,
          topicsSummary: tsForm.topicsSummary || prev?.topicsSummary || {},
          defaultTopic: 'General Studies',
          isZip: isSingleZip || prev?.isZip
        })
      );

      showToast(`✅ ${matchedQuestionImgs} प्रश्न आरेख और ${matchedSolutionImgs} व्याख्या चित्र सफलतापूर्वक जुड़ गए!`, 'success');
    } catch (err) {
      console.error('Error attaching images:', err);
      alert('Error attaching images: ' + (err.message || String(err)));
    } finally {
      if (e.target) e.target.value = '';
    }
  };

  const handleClearTsJson = () => {
    setTsJsonFileStats(null);
    setShowTsJsonPreviewModal(false);
    setTsPreviewTab('all');
    setTsPreviewSearch('');
    setTsPreviewPage(1);
    setTsForm(prev => ({
      ...prev,
      questions: [],
      topicsSummary: {},
      content: prev.content && prev.content.trim().startsWith('// ✅') ? '' : prev.content
    }));
  };

  const handleDeleteTs = (item) => {
    const id = item.id || item.slug;
    openDeleteConfirm({
      title: 'टेस्ट सीरीज़ डिलीट करें?',
      itemName: item.title || item.slug || id,
      warningText: 'यह टेस्ट सीरीज़ और इसके सभी प्रश्न Firestore डेटाबेस से हमेशा के लिए हटा दिए जाएंगे। यह क्रिया पूर्ववत नहीं की जा सकती।',
      onConfirm: async () => {
        setTsLoading(true);
        try {
          const res = await deleteTestSeriesFromFirestore(id, item);
          if (!res || res.success === false) {
            throw (res && res.error) || new Error('Failed to delete from Firestore');
          }

          // Filter out immediately from local list
          setTestSeriesList(prev => prev.filter(p => !matchesPrefixedDeleteTarget(p, item, 'ts_')));

          const successMsg = `Test Series "${item.title || id}" deleted successfully from Firestore.`;
          setTsAlert({ type: 'success', message: successMsg });
          showToast(successMsg, 'success');
        } catch (err) {
          setTsAlert({ type: 'error', message: 'Failed to delete: ' + (err.message || String(err)) });
          throw err;
        } finally {
          setTsLoading(false);
        }
      }
    });
  };

  const handlePublishTs = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!tsForm.title.trim()) {
      alert('Please enter a Title for the Test Series / Mock Test.');
      return;
    }

    const safeSlug = cleanSlug(tsForm.slug || tsForm.title);
    const trimmedContent = (tsForm.content || '').trim();
    const contentIsJson = trimmedContent.startsWith('[') || trimmedContent.startsWith('{');
    const contentQuestions = (!trimmedContent || trimmedContent.startsWith('// ✅'))
      ? []
      : extractQuestionsFromContent(trimmedContent);

    let parsedQuestions = [];
    if (contentIsJson) {
      parsedQuestions = contentQuestions;
    } else if (Array.isArray(tsForm.questions) && tsForm.questions.length > 0) {
      parsedQuestions = [...tsForm.questions];
    } else {
      parsedQuestions = contentQuestions;
    }

    if (parsedQuestions.length === 0) {
      alert('⚠️ No questions found! Please select or upload a valid Quiz JSON file (or paste valid JSON/HTML questions) before publishing.');
      return;
    }

    parsedQuestions.forEach(q => {
      if (!q.solution || !q.solution.trim()) {
        const optText = q.options && q.options[q.correct_answer] ? q.options[q.correct_answer] : '';
        q.solution = optText
          ? `इस प्रश्न का सही उत्तर विकल्प (${q.correct_answer}): "${optText}" है।`
          : `इस प्रश्न का सही उत्तर विकल्प (${q.correct_answer}) है।`;
      }
    });

    // Ensure images are optimized if not already
    try {
      parsedQuestions = await optimizeQuizQuestionsImages(parsedQuestions);
    } catch (_) {}

    const topicsSummary = {};
    parsedQuestions.forEach(q => {
      const t = (q.topic && String(q.topic).trim()) || 'General Studies';
      topicsSummary[t] = (topicsSummary[t] || 0) + 1;
    });

    const statsMeta = buildQuizStatsFromQuestions(parsedQuestions, {
      topicsSummary: Object.keys(topicsSummary).length > 0 ? topicsSummary : (tsForm.topicsSummary || {}),
      defaultTopic: 'General Studies'
    });

    const cleanExamSlug = cleanSlug(tsForm.exam || 'bssc-cgl');
    const cleanSetSlug = cleanSlug(tsForm.set || 'set-1').replace(/[^a-z0-9]/g, '') || 'set1';
    const totalQ = parsedQuestions.length > 0 ? parsedQuestions.length : (Number(tsForm.totalQuestions) || 150);
    const marks =
      tsForm.marksPerQuestion !== '' && tsForm.marksPerQuestion !== undefined && tsForm.marksPerQuestion !== null && !Number.isNaN(Number(tsForm.marksPerQuestion))
        ? Number(tsForm.marksPerQuestion)
        : 4;
    const neg =
      tsForm.negativeMarks !== '' && tsForm.negativeMarks !== undefined && tsForm.negativeMarks !== null && !Number.isNaN(Number(tsForm.negativeMarks))
        ? Math.abs(Number(tsForm.negativeMarks))
        : 1;
    const tsPattern = resolveQuizPattern({ ...tsForm, negativeMarks: neg }, parsedQuestions);

    const postData = {
      ...tsForm,
      id: safeSlug,
      slug: safeSlug,
      title: tsForm.title.trim(),
      exam: tsForm.exam || 'BSSC CGL',
      examSlug: cleanExamSlug,
      set: tsForm.set || 'Set 1',
      setSlug: cleanSetSlug,
      urlPath: `/test-series/${cleanExamSlug}/${cleanSetSlug}`,
      subject: `${tsForm.exam || 'Exam'} ${tsForm.set || 'Set'}`,
      category: tsForm.category || 'BIHAR GOVT EXAMS',
      date: tsForm.postDate ? tsForm.postDate.split('|')[0].trim() : '',
      durationMinutes: Number(tsForm.durationMinutes) || 135,
      marksPerQuestion: marks,
      negativeMarks: neg,
      optionCount: tsPattern.optionCount,
      requireFifthOptionForSkip: tsPattern.requireFifthOptionForSkip,
      unattemptedOption: tsPattern.unattemptedOption,
      unattemptedOptionLabel: tsPattern.unattemptedOptionLabel,
      unattemptedNegativeMarks: tsPattern.requireFifthOptionForSkip ? tsPattern.unattemptedNegativeMarks : 0,
      totalQuestions: totalQ,
      totalMarks: Number((totalQ * marks).toFixed(2)),
      topicsSummary: statsMeta.topicsSummary,
      questionsWithImage: statsMeta.questionsWithImage,
      solutionsWithImage: statsMeta.solutionsWithImage,
      totalImagesCount: statsMeta.totalImagesCount,
      questions: parsedQuestions,
      // CRITICAL: Clear massive string from content when structured questions exist to avoid Firestore 1MB property limit
      content: parsedQuestions.length > 0 ? '' : (tsForm.content || ''),
      updatedAt: new Date().toISOString(),
      views: tsForm.views || 180,
      badge: tsForm.badge || 'Live CBT Mock',
      tags: [tsForm.exam, 'Test Series', 'Mock Test', 'CBT Test', 'Full Length Practice', `${totalQ} Questions`, ...(tsPattern.hasFifthOption ? ['5 Options'] : [])]
    };

    const cleanPostData = sanitizeFirestoreData(postData);

    try {
      setTsSaving(true);
      const res = await publishTestSeriesToFirestore(cleanPostData);
      if (res && res.success) {
        setTestSeriesList(prev => {
          const filtered = prev.filter(p => cleanJobId(p.id || p.slug) !== cleanJobId(safeSlug));
          return [cleanPostData, ...filtered];
        });
        setTsAlert({
          type: 'success',
          message: 'Test Series / Mock Test has been published LIVE on the website!',
          link: `/test-series/${cleanExamSlug}/${cleanSetSlug}`
        });
        setShowTsForm(false);
      } else {
        throw (res && res.error) || new Error('Publishing failed');
      }
    } catch (err) {
      setTsAlert({
        type: 'error',
        message: 'Error saving Test Series: ' + (err.message || String(err))
      });
    } finally {
      setTsSaving(false);
    }
  };

  const renderTestSeriesManagement = () => {
    const tsExamOptions = buildExamFilterOptions(examFilters, testSeriesList);
    const filteredTs = testSeriesList.filter(item => {
      if (!matchesExamFilter(item, tsExamFilter)) return false;
      if (!tsSearch.trim()) return true;
      const s = tsSearch.toLowerCase();
      return (
        (item.title && item.title.toLowerCase().includes(s)) ||
        (item.exam && item.exam.toLowerCase().includes(s)) ||
        (item.set && item.set.toLowerCase().includes(s)) ||
        (item.category && item.category.toLowerCase().includes(s))
      );
    });

    const tsPosLabel =
      tsForm.marksPerQuestion !== '' && tsForm.marksPerQuestion !== undefined && !Number.isNaN(Number(tsForm.marksPerQuestion))
        ? tsForm.marksPerQuestion
        : 4;
    const tsNegLabel =
      tsForm.negativeMarks !== '' && tsForm.negativeMarks !== undefined && !Number.isNaN(Number(tsForm.negativeMarks))
        ? tsForm.negativeMarks
        : 1;
    const tsTrim = (tsForm.content || '').trim();
    const tsIsHtmlContent = Boolean(tsTrim && !tsTrim.startsWith('[') && !tsTrim.startsWith('{') && !tsTrim.startsWith('// ✅'));

    return (
      <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
        {/* Section Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <BookOpen size={28} style={{ color: '#c2185b' }} />
              <h1 style={{ fontFamily: 'Outfit, Plus Jakarta Sans, sans-serif', fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                Test Series & Mock Tests Management
              </h1>
            </div>
            <p style={{ color: '#64748b', fontSize: '0.92rem', marginTop: '6px', margin: '6px 0 0 0' }}>
              Create, edit, and publish full-length CBT mock tests with negative marking, timers, scorecard analysis & step-by-step solutions.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <a
              href="/test-series"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 16px',
                borderRadius: '8px',
                background: '#fdf2f8',
                color: '#c2185b',
                border: '1px solid #fbcfe8',
                fontSize: '0.85rem',
                fontWeight: 600,
                textDecoration: 'none'
              }}
            >
              <span>View Live Test Series Hub</span>
              <ExternalLink size={14} />
            </a>

            <button
              onClick={() => {
                if (showTsForm) {
                  setShowTsForm(false);
                } else {
                  handleStartNewTs();
                }
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '10px 18px',
                borderRadius: '8px',
                background: showTsForm ? '#64748b' : '#c2185b',
                color: '#ffffff',
                border: 'none',
                fontSize: '0.88rem',
                fontWeight: 700,
                cursor: 'pointer',
                boxShadow: '0 2px 6px rgba(194, 24, 91, 0.25)'
              }}
            >
              <Plus size={16} />
              <span>{showTsForm ? 'Close Form' : '+ Create New Mock Test'}</span>
            </button>
          </div>
        </div>

        {/* Alert Banner */}
        {tsAlert && (
          <div
            style={{
              padding: '12px 18px',
              borderRadius: '10px',
              marginBottom: '20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              background: tsAlert.type === 'success' ? '#ecfdf5' : '#fef2f2',
              border: `1px solid ${tsAlert.type === 'success' ? '#a7f3d0' : '#fecaca'}`,
              color: tsAlert.type === 'success' ? '#065f46' : '#991b1b',
              fontSize: '0.9rem',
              fontWeight: 600
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {tsAlert.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
              <span>{tsAlert.message}</span>
              {tsAlert.link && (
                <a
                  href={tsAlert.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    color: '#c2185b',
                    textDecoration: 'underline',
                    marginLeft: '8px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  View Live <ExternalLink size={13} />
                </a>
              )}
            </div>
            <button
              onClick={() => setTsAlert(null)}
              style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'inherit', fontWeight: 700 }}
            >
              ✕
            </button>
          </div>
        )}

        {/* Custom Exam Filter Manager (Shared across PYQ, Test Series & Quiz) */}
        <CustomExamFiltersManager
          examFilters={examFilters}
          onAdd={handleAddCustomExamFilter}
          onRemove={handleRemoveCustomExamFilter}
          onReset={handleResetExamFilters}
          saving={examFiltersSaving}
          accentColor="#c2185b"
        />

        {/* Create / Edit Test Series Form */}
        {showTsForm && (
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              boxShadow: '0 1px 4px rgba(0,0,0,0.06), 0 10px 25px -5px rgba(0,0,0,0.05)',
              border: '1.5px solid #fbcfe8',
              padding: isMobile ? '18px' : '28px',
              marginBottom: '28px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', paddingBottom: '14px', borderBottom: '1px solid #f1f5f9' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a' }}>
                  {editingTsId ? '✏️ Edit Test Series / Mock Test' : '🚀 Create & Publish New Mock Test'}
                </span>
                {editingTsId && (
                  <span style={{ fontSize: '0.75rem', background: '#fce7f3', color: '#be185d', padding: '2px 8px', borderRadius: '4px', fontWeight: 700 }}>
                    Editing: {editingTsId}
                  </span>
                )}
              </div>
              <button
                onClick={() => setShowTsForm(false)}
                style={{ background: '#f1f5f9', border: 'none', borderRadius: '6px', padding: '6px 12px', fontSize: '0.8rem', color: '#64748b', cursor: 'pointer' }}
              >
                Cancel
              </button>
            </div>

            <form onSubmit={handlePublishTs} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              {/* ZIP / JSON Package Uploader (Unified Helper) */}
              <QuizPackageUploader
                prefixKey="ts"
                headingText="📦 Upload Test Series Package (ZIP या JSON फ़ाइल)"
                stats={tsJsonFileStats}
                onFileUpload={handleTsJsonFileUpload}
                onImagesAttach={handleTsImagesAttach}
                onClearJson={handleClearTsJson}
                showPreview={showTsJsonPreviewModal}
                setShowPreview={setShowTsJsonPreviewModal}
                previewTab={tsPreviewTab}
                setPreviewTab={setTsPreviewTab}
                previewSearch={tsPreviewSearch}
                setPreviewSearch={setTsPreviewSearch}
                previewPage={tsPreviewPage}
                setPreviewPage={setTsPreviewPage}
                previewPageSize={tsPreviewPageSize}
                setPreviewPageSize={setTsPreviewPageSize}
                quizPattern={resolveQuizPattern(tsForm, tsForm.questions)}
              />

              {/* Row 1: Title */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                  TEST TITLE <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. BSSC CGL 2026 Full Length Mock Test (Set 3)"
                  value={tsForm.title}
                  onChange={(e) => {
                    const title = e.target.value;
                    setTsForm(prev => ({
                      ...prev,
                      title,
                      slug: prev.slug && !editingTsId ? cleanSlug(title) : prev.slug
                    }));
                  }}
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.95rem',
                    fontWeight: 600,
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              {/* Row 2: Exam Name, Set Number, Category, Post Date */}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(4, 1fr)', gap: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                    EXAM NAME <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="text"
                    list="ts-exam-list"
                    value={tsForm.exam}
                    onChange={(e) => setTsForm(prev => ({ ...prev, exam: e.target.value }))}
                    placeholder="e.g. BSSC CGL"
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.9rem',
                      boxSizing: 'border-box',
                      fontWeight: 600
                    }}
                  />
                  <datalist id="ts-exam-list">
                    {Array.from(new Set([...examFilters, 'BSSC Inter Level', 'SSC CHSL', 'RRB NTPC', 'RRB Group D', 'RRB ALP', 'BPSC Teacher TRE', 'Bihar Police SI', 'CTET / STET'])).map(ex => (
                      <option key={ex} value={ex} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                    SET NUMBER / LABEL <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="text"
                    value={tsForm.set}
                    onChange={(e) => setTsForm(prev => ({ ...prev, set: e.target.value }))}
                    placeholder="e.g. Set 1, Set 2, Full Mock 3"
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.9rem',
                      boxSizing: 'border-box',
                      fontWeight: 600
                    }}
                  />
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '6px' }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', margin: 0 }}>
                      EXAM CATEGORY
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowAddTsCategory(prev => !prev)}
                      style={{
                        background: showAddTsCategory ? '#f1f5f9' : '#eff6ff',
                        border: `1px solid ${showAddTsCategory ? '#cbd5e1' : '#bfdbfe'}`,
                        color: showAddTsCategory ? '#475569' : '#1d4ed8',
                        borderRadius: '6px',
                        padding: '2px 8px',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {showAddTsCategory ? 'Close' : '+ Custom'}
                    </button>
                  </div>
                  <select
                    value={tsForm.category || 'BIHAR GOVT EXAMS'}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__ADD_CUSTOM__') {
                        setShowAddTsCategory(true);
                        return;
                      }
                      setTsForm(prev => ({ ...prev, category: val }));
                    }}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.9rem',
                      boxSizing: 'border-box',
                      background: '#ffffff'
                    }}
                  >
                    {allTsCategoryOptions.map((cat) => (
                      <option key={cat} value={cat}>{formatTsCategoryLabel(cat)}</option>
                    ))}
                    <option value="__ADD_CUSTOM__">➕ Add Custom Category...</option>
                  </select>
                  {showAddTsCategory && (
                    <div style={{ marginTop: '8px', padding: '10px', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px' }}>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <input
                          type="text"
                          value={newTsCategoryInput}
                          onChange={(e) => setNewTsCategoryInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddTsCategory();
                            }
                          }}
                          placeholder="e.g. Constable, SI, NTPC"
                          autoFocus
                          style={{
                            flex: 1,
                            minWidth: 0,
                            padding: '7px 10px',
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            fontSize: '0.84rem',
                            background: '#ffffff'
                          }}
                        />
                        <button
                          type="button"
                          disabled={tsCategorySaving}
                          onClick={handleAddTsCategory}
                          style={{
                            padding: '7px 12px',
                            borderRadius: '6px',
                            border: 'none',
                            background: '#2563eb',
                            color: '#ffffff',
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            cursor: tsCategorySaving ? 'not-allowed' : 'pointer',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {tsCategorySaving ? '...' : 'Add'}
                        </button>
                      </div>
                      {customTsCategories.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                          {customTsCategories.map((cat) => (
                            <span
                              key={cat}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                background: '#ffffff',
                                border: '1px solid #cbd5e1',
                                borderRadius: '999px',
                                padding: '2px 8px',
                                fontSize: '0.73rem',
                                fontWeight: 600,
                                color: '#334155'
                              }}
                            >
                              <button
                                type="button"
                                onClick={() => setTsForm(prev => ({ ...prev, category: cat }))}
                                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'inherit', fontWeight: 600, fontSize: 'inherit' }}
                              >
                                {cat}
                              </button>
                              <button
                                type="button"
                                aria-label={`Remove ${cat}`}
                                onClick={() => handleRemoveTsCategory(cat)}
                                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: '#dc2626', fontWeight: 800, lineHeight: 1 }}
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                    POST DATE / TIME
                  </label>
                  <input
                    type="text"
                    value={tsForm.postDate}
                    onChange={(e) => setTsForm(prev => ({ ...prev, postDate: e.target.value }))}
                    placeholder="e.g. 26 October 2026 | 10:00 AM"
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.9rem',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>
              </div>

              {/* Row 3: URL Slug & Status */}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '2fr 1fr', gap: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                    PERMALINK SLUG
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', overflow: 'hidden' }}>
                    <span style={{ padding: '0 10px', fontSize: '0.82rem', color: '#64748b', background: '#f1f5f9', borderRight: '1px solid #cbd5e1', whiteSpace: 'nowrap', userSelect: 'none' }}>
                      /test-series/{cleanSlug(tsForm.exam || 'bssc-cgl')}/
                    </span>
                    <input
                      type="text"
                      value={tsForm.slug}
                      onChange={(e) => setTsForm(prev => ({ ...prev, slug: cleanSlug(e.target.value) }))}
                      placeholder="set1 or bssc-cgl-set-1"
                      style={{
                        width: '100%',
                        padding: '10px 12px',
                        border: 'none',
                        outline: 'none',
                        background: 'transparent',
                        fontSize: '0.9rem',
                        fontWeight: 600,
                        boxSizing: 'border-box'
                      }}
                    />
                  </div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '4px' }}>
                    URL: https://careerdiary.in/test-series/{cleanSlug(tsForm.exam || 'bssc-cgl')}/{cleanSlug(tsForm.set || tsForm.slug || 'set1').replace(/[^a-z0-9]/g, '')}
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                    STATUS
                  </label>
                  <select
                    value={tsForm.status}
                    onChange={(e) => setTsForm(prev => ({ ...prev, status: e.target.value }))}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.9rem',
                      background: '#ffffff',
                      boxSizing: 'border-box'
                    }}
                  >
                    <option value="Published">Published (Live)</option>
                    <option value="Draft">Draft (Hidden)</option>
                  </select>
                </div>
              </div>

              {/* Row 4: Description */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '6px', textTransform: 'uppercase' }}>
                  DESCRIPTION / SUBTITLE
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. 150 Questions • Full Syllabus • Negative Marking • Official CBT Pattern"
                  value={tsForm.description}
                  onChange={(e) => setTsForm(prev => ({ ...prev, description: e.target.value }))}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.9rem',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              {/* Row 5: CBT Duration, Total Questions, Marks Per Q, Negative Marks */}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(4, 1fr)', gap: '14px', background: '#fdf2f8', padding: '14px', borderRadius: '10px', border: '1px solid #fbcfe8' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#831843', marginBottom: '6px', textTransform: 'uppercase' }}>
                    ⏱️ TIMER (MINUTES)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="240"
                    value={tsForm.durationMinutes === '' ? '' : (tsForm.durationMinutes ?? 135)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTsForm(prev => ({ ...prev, durationMinutes: val === '' ? '' : Math.max(1, Number(val)) }));
                    }}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.92rem',
                      fontWeight: 700,
                      boxSizing: 'border-box',
                      background: '#ffffff'
                    }}
                  />
                  <div style={{ fontSize: '0.72rem', color: '#9d174d', marginTop: '4px' }}>
                    Exam time (Default: 135 Mins)
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#831843', marginBottom: '6px', textTransform: 'uppercase' }}>
                    📝 TOTAL QUESTIONS
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="300"
                    value={tsForm.totalQuestions === '' ? '' : (tsForm.totalQuestions ?? 150)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTsForm(prev => ({ ...prev, totalQuestions: val === '' ? '' : Math.max(1, Number(val)) }));
                    }}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.92rem',
                      fontWeight: 700,
                      boxSizing: 'border-box',
                      background: '#ffffff'
                    }}
                  />
                  <div style={{ fontSize: '0.72rem', color: '#9d174d', marginTop: '4px' }}>
                    Question count (Default: 150)
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#831843', marginBottom: '6px', textTransform: 'uppercase' }}>
                    ➕ MARKS PER QUESTION
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="20"
                    step="0.25"
                    value={tsForm.marksPerQuestion === '' ? '' : (tsForm.marksPerQuestion ?? 4)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTsForm(prev => ({ ...prev, marksPerQuestion: val === '' ? '' : Math.max(0, Number(val)) }));
                    }}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.92rem',
                      fontWeight: 700,
                      boxSizing: 'border-box',
                      background: '#ffffff'
                    }}
                  />
                  <div style={{ fontSize: '0.72rem', color: '#9d174d', marginTop: '4px' }}>
                    Positive (+{tsPosLabel} marks)
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#831843', marginBottom: '6px', textTransform: 'uppercase' }}>
                    ➖ NEGATIVE MARKS
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="10"
                    step="any"
                    value={tsForm.negativeMarks === '' ? '' : (tsForm.negativeMarks ?? 1)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTsForm(prev => ({ ...prev, negativeMarks: val === '' ? '' : Math.max(0, Number(val)) }));
                    }}
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.92rem',
                      fontWeight: 700,
                      boxSizing: 'border-box',
                      background: '#ffffff'
                    }}
                  />
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '6px' }}>
                    {[
                      { label: 'None', ratio: 0 },
                      { label: '⅒', ratio: 0.1 },
                      { label: '⅕', ratio: 0.2 },
                      { label: '¼', ratio: 0.25 },
                      { label: '⅓', ratio: 1 / 3 },
                      { label: '½', ratio: 0.5 },
                    ].map((preset) => {
                      const base = Number(tsForm.marksPerQuestion) || 1;
                      const val = Number((base * preset.ratio).toFixed(2));
                      const active = Number(tsForm.negativeMarks) === val;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setTsForm(prev => ({ ...prev, negativeMarks: val }))}
                          style={{
                            padding: '2px 7px',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            borderRadius: '6px',
                            border: active ? '1px solid #831843' : '1px solid #cbd5e1',
                            background: active ? '#831843' : '#f8fafc',
                            color: active ? '#ffffff' : '#334155',
                            cursor: 'pointer'
                          }}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#9d174d', marginTop: '4px' }}>
                    Penalty (-{tsNegLabel} mark per wrong)
                  </div>
                </div>
              </div>

              <QuizFifthOptionSettings
                form={tsForm}
                setForm={setTsForm}
                isMobile={isMobile}
                defaultMarks={4}
                defaultNeg={1}
              />

              {/* HTML SOURCE CODE Textarea */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', flexWrap: 'wrap', gap: '6px' }}>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                    QUESTIONS HTML / JSON SOURCE CODE <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    💡 Upload ZIP/JSON above OR paste question cards, HTML, or raw JSON here
                  </span>
                </div>
                <textarea
                  rows={14}
                  placeholder="Paste question cards HTML, quizData array, or raw JSON [{...}] here..."
                  value={tsForm.content}
                  onChange={(e) => setTsForm(prev => ({ ...prev, content: e.target.value }))}
                  style={{
                    width: '100%',
                    padding: '14px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                    fontFamily: 'Consolas, Monaco, "Courier New", monospace',
                    background: '#0f172a',
                    color: '#e2e8f0',
                    lineHeight: '1.5',
                    boxSizing: 'border-box'
                  }}
                />
                {(() => {
                  const isJsonText = tsTrim.startsWith('[') || tsTrim.startsWith('{');
                  if (!isJsonText && Array.isArray(tsForm.questions) && tsForm.questions.length > 0) {
                    const st = tsJsonFileStats || buildQuizStatsFromQuestions(tsForm.questions);
                    return (
                      <div style={{
                        marginTop: '8px',
                        padding: '10px 14px',
                        background: '#f0fdf4',
                        border: '1.5px solid #86efac',
                        borderRadius: '8px',
                        color: '#15803d',
                        fontSize: '0.86rem',
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px'
                      }}>
                        <CheckCircle2 size={18} color="#16a34a" />
                        <span>✅ {tsForm.questions.length} Structured Questions Loaded! ({st.questionImagesCount} question diagrams, {st.solutionImagesCount} solution diagrams). Score: +{tsPosLabel} / -{tsNegLabel}.</span>
                      </div>
                    );
                  }
                  const detected = tsTrim && !tsTrim.startsWith('// ✅') ? extractQuestionsFromContent(tsForm.content) : [];
                  if (detected.length > 0) {
                    return (
                      <div style={{
                        marginTop: '8px',
                        padding: '10px 14px',
                        background: '#fdf2f8',
                        border: '1.5px solid #fbcfe8',
                        borderRadius: '8px',
                        color: '#9d174d',
                        fontSize: '0.86rem',
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px'
                      }}>
                        <CheckCircle2 size={18} color="#be185d" />
                        <span>✅ {detected.length} Questions Detected! The Full Length CBT Mock Test will use these questions with +{tsPosLabel} / -{tsNegLabel} scoring.</span>
                      </div>
                    );
                  }
                  return null;
                })()}
              </div>

              {/* Live HTML Preview (Sandboxed & Isolated - Only for actual HTML content) */}
              {tsIsHtmlContent && (
                <div style={{ border: '1.5px solid #cbd5e1', borderRadius: '10px', overflow: 'hidden', background: '#ffffff', boxShadow: '0 1px 4px rgba(0,0,0,0.05)' }}>
                  <div style={{ background: '#f8fafc', padding: '10px 16px', borderBottom: '1px solid #cbd5e1', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '0.85rem', color: '#334155' }}>
                      <Eye size={16} color="#c2185b" />
                      <span>Live HTML Preview (Sandboxed & Isolated)</span>
                    </div>
                    <span style={{ fontSize: '0.74rem', color: '#9d174d', background: '#fce7f3', padding: '2px 8px', borderRadius: '4px', fontWeight: 600 }}>
                      Live Safe Sandbox
                    </span>
                  </div>
                  <iframe
                    srcDoc={tsForm.content}
                    title="Live Test Series HTML Preview"
                    sandbox="allow-same-origin allow-scripts"
                    style={{
                      width: '100%',
                      height: '420px',
                      border: 'none',
                      background: '#ffffff',
                      display: 'block'
                    }}
                  />
                </div>
              )}

              {/* Action Buttons */}
              <div style={{ display: 'flex', gap: '12px', alignItems: 'center', paddingTop: '10px', borderTop: '1px solid #f1f5f9' }}>
                <button
                  type="submit"
                  disabled={tsSaving}
                  style={{
                    background: '#c2185b',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '12px 28px',
                    fontWeight: 700,
                    fontSize: '0.95rem',
                    cursor: tsSaving ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    boxShadow: '0 2px 8px rgba(194, 24, 91, 0.3)'
                  }}
                >
                  <Save size={18} />
                  <span>{tsSaving ? 'Publishing Live...' : (editingTsId ? 'Update & Save Changes' : '🚀 Publish Live to Website')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowTsForm(false)}
                  style={{
                    background: '#f1f5f9',
                    color: '#475569',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    padding: '12px 22px',
                    fontWeight: 600,
                    fontSize: '0.95rem',
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Test Series Table & List */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            boxShadow: '0 1px 4px rgba(0,0,0,0.05)',
            border: '1px solid #e2e8f0',
            padding: isMobile ? '16px' : '24px'
          }}
        >
          {/* Top Row: Count */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                Published Mock Test Sets
              </span>
              <span style={{ background: '#fdf2f8', color: '#be185d', fontWeight: 700, fontSize: '0.8rem', padding: '3px 10px', borderRadius: '14px' }}>
                {filteredTs.length} Sets
              </span>
            </div>
          </div>

          <ExamFilterBar
            searchQuery={tsSearch}
            onSearchChange={setTsSearch}
            searchPlaceholder="Search mock tests by exam, set, or title..."
            exams={tsExamOptions}
            selectedExam={tsExamFilter}
            onSelectExam={setTsExamFilter}
            accentColor="#c2185b"
            label="EXAM:"
          />

          {/* Table */}
          {filteredTs.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '48px 16px', color: '#64748b' }}>
              <BookOpen size={44} style={{ opacity: 0.3, marginBottom: '12px' }} />
              <div style={{ fontWeight: 700, fontSize: '1rem', color: '#334155' }}>No mock test sets found</div>
              <p style={{ fontSize: '0.86rem', marginTop: '4px' }}>
                {tsSearch ? 'Try a different search keyword.' : 'Click "+ Create New Mock Test" above to publish your first full-length test series.'}
              </p>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0', color: '#475569', fontSize: '0.78rem', textTransform: 'uppercase' }}>
                    <th style={{ padding: '12px 14px', fontWeight: 700 }}>Test Name & Exam</th>
                    <th style={{ padding: '12px 14px', fontWeight: 700 }}>Questions & Duration</th>
                    <th style={{ padding: '12px 14px', fontWeight: 700 }}>Marking Pattern</th>
                    <th style={{ padding: '12px 14px', fontWeight: 700 }}>URL / Route</th>
                    <th style={{ padding: '12px 14px', fontWeight: 700 }}>Status</th>
                    <th style={{ padding: '12px 14px', fontWeight: 700, textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTs.map((item, index) => {
                    const examSlug = cleanSlug(item.examSlug || item.exam || 'bssc-cgl');
                    const setSlug = cleanSlug(item.setSlug || item.set || item.slug || 'set1').replace(/[^a-z0-9]/g, '');
                    const liveUrl = item.urlPath || `/test-series/${examSlug}/${setSlug}`;
                    const tsItemNeg = (item.negativeMarks !== undefined && item.negativeMarks !== null) ? item.negativeMarks : 1;
                    const tsItemPat = resolveQuizPattern({ ...item, negativeMarks: tsItemNeg }, item.questions);
                    return (
                      <tr
                        key={item.id || item.slug || index}
                        style={{
                          borderBottom: '1px solid #f1f5f9',
                          transition: 'background 0.15s ease'
                        }}
                      >
                        <td style={{ padding: '14px', verticalAlign: 'top', maxWidth: '380px' }}>
                          <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: '6px', lineHeight: 1.4 }}>
                            {item.title}
                          </div>
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                            {item.exam && (
                              <span style={{ background: '#fce7f3', color: '#be185d', fontSize: '0.72rem', fontWeight: 700, padding: '2px 7px', borderRadius: '4px' }}>
                                {item.exam}
                              </span>
                            )}
                            {item.set && (
                              <span style={{ background: '#f1f5f9', color: '#475569', fontSize: '0.72rem', fontWeight: 700, padding: '2px 7px', borderRadius: '4px' }}>
                                {item.set}
                              </span>
                            )}
                            {item.category && (
                              <span style={{ background: '#f8fafc', color: '#64748b', fontSize: '0.7rem', fontWeight: 600, padding: '2px 6px', borderRadius: '4px', border: '1px solid #e2e8f0' }}>
                                {item.category}
                              </span>
                            )}
                          </div>
                        </td>

                        <td style={{ padding: '14px', verticalAlign: 'top', whiteSpace: 'nowrap' }}>
                          <div style={{ fontWeight: 700, color: '#334155' }}>
                            {item.totalQuestions || item.total_questions || (Array.isArray(item.questions) ? item.questions.length : 150)} MCQs
                          </div>
                          <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '2px' }}>
                            ⏱️ {item.durationMinutes || 135} Mins CBT
                          </div>
                        </td>

                        <td style={{ padding: '14px', verticalAlign: 'top', whiteSpace: 'nowrap' }}>
                          <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#059669' }}>
                            +{(item.marksPerQuestion !== undefined && item.marksPerQuestion !== null) ? item.marksPerQuestion : 4} Right
                          </div>
                          <div style={{ fontSize: '0.76rem', fontWeight: 600, color: '#dc2626', marginTop: '2px' }}>
                            -{(item.negativeMarks !== undefined && item.negativeMarks !== null) ? item.negativeMarks : 1} Negative
                            {Number(item.totalImagesCount) > 0 && (
                              <span style={{ color: '#0284c7', marginLeft: '6px' }}>• 📷 {item.totalImagesCount}</span>
                            )}
                          </div>
                          {tsItemPat.requireFifthOptionForSkip ? (
                            <div style={{ fontSize: '0.7rem', color: '#c2410c', fontWeight: 700, marginTop: '2px' }}>
                              5-Opt ({tsItemPat.unattemptedOption}) • Blank: -{formatQuizMark(tsItemPat.unattemptedNegativeMarks)}
                            </div>
                          ) : tsItemPat.hasFifthOption ? (
                            <div style={{ fontSize: '0.7rem', color: '#1d4ed8', fontWeight: 700, marginTop: '2px' }}>
                              5-Opt (A–E)
                            </div>
                          ) : null}
                        </td>

                        <td style={{ padding: '14px', verticalAlign: 'top' }}>
                          <a
                            href={liveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              color: '#c2185b',
                              textDecoration: 'none',
                              fontSize: '0.82rem',
                              fontFamily: 'monospace',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontWeight: 600
                            }}
                          >
                            <span>{liveUrl}</span>
                            <ExternalLink size={12} />
                          </a>
                          <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '3px' }}>
                            {item.postDate || item.date || item.updatedAt ? (item.postDate || item.date || new Date(item.updatedAt).toLocaleDateString()) : 'Live'}
                          </div>
                        </td>

                        <td style={{ padding: '14px', verticalAlign: 'top', whiteSpace: 'nowrap' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '3px 8px',
                              borderRadius: '4px',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              background: item.status === 'Draft' ? '#f1f5f9' : '#fce7f3',
                              color: item.status === 'Draft' ? '#64748b' : '#be185d'
                            }}
                          >
                            {item.status || 'Published'}
                          </span>
                        </td>

                        <td style={{ padding: '14px', verticalAlign: 'top', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: '8px' }}>
                            <a
                              href={liveUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                background: '#f8fafc',
                                color: '#c2185b',
                                padding: '5px 10px',
                                borderRadius: '6px',
                                fontSize: '0.8rem',
                                fontWeight: 600,
                                border: '1px solid #cbd5e1',
                                textDecoration: 'none'
                              }}
                            >
                              <Eye size={13} /> View
                            </a>

                            <button
                              onClick={() => handleEditTs(item)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                background: '#f8fafc',
                                color: '#0284c7',
                                padding: '5px 10px',
                                borderRadius: '6px',
                                fontSize: '0.8rem',
                                fontWeight: 600,
                                border: '1px solid #cbd5e1',
                                cursor: 'pointer'
                              }}
                            >
                              <Edit3 size={13} /> Edit
                            </button>

                            <button
                              onClick={() => handleDeleteTs(item)}
                              disabled={tsLoading}
                              title="Delete from Firestore"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                background: '#fee2e2',
                                color: '#dc2626',
                                padding: '5px 10px',
                                borderRadius: '6px',
                                fontSize: '0.8rem',
                                fontWeight: 600,
                                border: '1px solid #fca5a5',
                                cursor: 'pointer'
                              }}
                            >
                              <Trash2 size={13} /> Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  };

  // ── Sidebar Nav Items ────────────────────────────────────
  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'categories', label: 'Categories', icon: Layers },
    { id: 'breaking-news', label: 'Breaking News', icon: Megaphone },
    { id: 'new-post', label: 'New Post', icon: PlusSquare },
    { id: 'test-series', label: 'Test Series & Mock Tests', icon: BookOpen },
    { id: 'current-affairs', label: 'Current Affairs / Quiz', icon: Newspaper },
    { id: 'pyq', label: 'Previous Year Questions (PYQ)', icon: GraduationCap },
    { id: 'latest-updates', label: 'Latest Updates', icon: Bell },
    { id: 'featured-posts', label: 'Featured Top Cards', icon: Star },
    { id: 'top-online-forms', label: 'Top Online Forms', icon: FileText },
    { id: 'sarkari-guide', label: 'Sarkari Guide Import', icon: Zap },
  ];

  // ── Dashboard Overview Section ──
  const renderDashboard = () => {
    // Pagination calculations
    const totalItems = filteredJobs.length;
    const pageSize = itemsPerPage === 'all' ? (totalItems || 1) : Number(itemsPerPage);
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const validCurrentPage = Math.min(currentPage, totalPages);
    const startIndex = (validCurrentPage - 1) * pageSize;
    const endIndex = itemsPerPage === 'all' ? totalItems : Math.min(startIndex + pageSize, totalItems);
    const paginatedJobs = itemsPerPage === 'all' ? filteredJobs : filteredJobs.slice(startIndex, endIndex);

    const renderPaginationControls = () => (
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '12px',
        padding: '12px 18px',
        background: '#ffffff',
        borderRadius: '12px',
        border: '1px solid #cbd5e1',
        margin: '16px 0',
        boxShadow: '0 1px 2px rgba(0,0,0,0.03)'
      }}>
        {/* Rows Per Page Selector */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
            Rows per page:
          </span>
          <select
            value={itemsPerPage}
            onChange={(e) => {
              setItemsPerPage(e.target.value);
              setCurrentPage(1);
            }}
            style={{
              padding: '6px 12px',
              border: '1px solid #cbd5e1',
              borderRadius: '6px',
              fontSize: '0.86rem',
              fontWeight: 700,
              color: '#0f172a',
              background: '#fff',
              cursor: 'pointer',
              outline: 'none'
            }}
          >
            <option value="10">10 per page</option>
            <option value="15">15 per page</option>
            <option value="20">20 per page</option>
            <option value="50">50 per page</option>
            <option value="100">100 per page</option>
            <option value="200">200 per page</option>
            <option value="500">500 per page</option>
            <option value="all">Show All ({totalItems})</option>
          </select>

          <span style={{ fontSize: '0.84rem', color: '#64748b', fontWeight: 600, marginLeft: '6px' }}>
            Showing <strong>{totalItems > 0 ? startIndex + 1 : 0}–{endIndex}</strong> of <strong>{totalItems}</strong> posts
          </span>
        </div>

        {/* Page Navigation Buttons */}
        {totalPages > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button
              disabled={validCurrentPage <= 1}
              onClick={() => setCurrentPage(1)}
              style={{
                padding: '5px 10px',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                background: validCurrentPage <= 1 ? '#f1f5f9' : '#ffffff',
                color: validCurrentPage <= 1 ? '#94a3b8' : '#1e293b',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: validCurrentPage <= 1 ? 'not-allowed' : 'pointer'
              }}
            >
              « First
            </button>

            <button
              disabled={validCurrentPage <= 1}
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              style={{
                padding: '5px 12px',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                background: validCurrentPage <= 1 ? '#f1f5f9' : '#ffffff',
                color: validCurrentPage <= 1 ? '#94a3b8' : '#1e293b',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: validCurrentPage <= 1 ? 'not-allowed' : 'pointer'
              }}
            >
              ‹ Prev
            </button>

            <span style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0f172a', padding: '0 8px' }}>
              Page {validCurrentPage} of {totalPages}
            </span>

            <button
              disabled={validCurrentPage >= totalPages}
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              style={{
                padding: '5px 12px',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                background: validCurrentPage >= totalPages ? '#f1f5f9' : '#ffffff',
                color: validCurrentPage >= totalPages ? '#94a3b8' : '#1e293b',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: validCurrentPage >= totalPages ? 'not-allowed' : 'pointer'
              }}
            >
              Next ›
            </button>

            <button
              disabled={validCurrentPage >= totalPages}
              onClick={() => setCurrentPage(totalPages)}
              style={{
                padding: '5px 10px',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                background: validCurrentPage >= totalPages ? '#f1f5f9' : '#ffffff',
                color: validCurrentPage >= totalPages ? '#94a3b8' : '#1e293b',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: validCurrentPage >= totalPages ? 'not-allowed' : 'pointer'
              }}
            >
              Last »
            </button>
          </div>
        )}
      </div>
    );

    return (
      <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
        {/* Admin Sync Status & Fast Reload Bar (for slow mobile networks) */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '12px',
          padding: '10px 14px',
          marginBottom: '16px',
          boxShadow: '0 1px 2px rgba(0,0,0,0.04)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '0.82rem', fontWeight: 700 }}>
            <span style={{
              width: '10px',
              height: '10px',
              borderRadius: '50%',
              display: 'inline-block',
              background:
                syncStatus === 'syncing' || isSyncingAll
                  ? '#f59e0b'
                  : syncStatus === 'offline'
                    ? '#ea580c'
                    : syncStatus === 'error'
                      ? '#dc2626'
                      : '#16a34a'
            }} />
            <span style={{ color: '#0f172a' }}>
              {syncStatus === 'syncing' || isSyncingAll
                ? 'Syncing with Firestore...'
                : syncStatus === 'offline'
                  ? 'Offline — Showing Cached Posts'
                  : syncStatus === 'error'
                    ? 'Slow Network — Cached Data Active'
                    : `Admin Synchronized${lastSyncedAt ? ` • ${lastSyncedAt}` : ''}`}
            </span>
            {pendingCount > 0 && (
              <span style={{ background: '#fff7ed', color: '#c2410c', border: '1px solid #fdba74', padding: '2px 8px', borderRadius: '999px', fontSize: '0.73rem' }}>
                ⏳ {pendingCount} pending save{pendingCount > 1 ? 's' : ''}
              </span>
            )}
            {syncError && syncStatus === 'error' && (
              <span style={{ color: '#b91c1c', fontSize: '0.74rem', fontWeight: 600 }}>({syncError})</span>
            )}
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={syncStatus === 'syncing' || isSyncingAll}
              onClick={async () => {
                setIsSyncingAll(true);
                try {
                  await Promise.all([
                    onSyncNow ? onSyncNow() : Promise.resolve(),
                    fetchCurrentAffairsOnce(true).then(d => {
                      if (Array.isArray(d)) {
                        setCurrentAffairsList(d);
                        try { localStorage.setItem('careerdiary_ca', JSON.stringify(d)); } catch (_) {}
                      }
                    }).catch(() => {}),
                    fetchPyqOnce(true).then(d => {
                      if (Array.isArray(d)) {
                        setPyqList(d);
                        try { localStorage.setItem('careerdiary_pyq', JSON.stringify(d)); } catch (_) {}
                      }
                    }).catch(() => {}),
                    fetchTestSeriesOnce(true).then(d => {
                      if (Array.isArray(d)) {
                        setTestSeriesList(d);
                        try { localStorage.setItem('careerdiary_test_series', JSON.stringify(d)); } catch (_) {}
                      }
                    }).catch(() => {}),
                    fetchExamFiltersOnce(true).then(d => {
                      const clean = parseExamFilterList(d);
                      if (clean.length > 0) setExamFilters(clean);
                    }).catch(() => {}),
                    fetchExamCategoriesOnce(true).then(d => {
                      if (Array.isArray(d)) {
                        setCustomTsCategories(d);
                        try { localStorage.setItem('careerdiary_ts_exam_categories', JSON.stringify(d)); } catch (_) {}
                      }
                    }).catch(() => {}),
                  ]);
                  showToast('✅ Admin synchronized!', 'success');
                } finally {
                  setIsSyncingAll(false);
                }
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '6px 12px',
                borderRadius: '8px',
                border: '1px solid #bfdbfe',
                background: '#eff6ff',
                color: '#1d4ed8',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: syncStatus === 'syncing' || isSyncingAll ? 'not-allowed' : 'pointer'
              }}
            >
              <RotateCw size={13} />
              <span>{syncStatus === 'syncing' || isSyncingAll ? 'Syncing...' : 'Sync Now'}</span>
            </button>

            <button
              type="button"
              disabled={syncStatus === 'syncing' || isSyncingAll}
              title="Rebuild summaries from full Firestore collection (uses more data)"
              onClick={async () => {
                setIsSyncingAll(true);
                showToast('Deep sync started (full database check)...', 'info');
                try {
                  const res = onDeepSync ? await onDeepSync() : { success: true };
                  await Promise.all([
                    syncCurrentAffairsSummaryFromDocs().then(h => Array.isArray(h) && setCurrentAffairsList(h)).catch(() => {}),
                    syncPyqSummaryFromDocs().then(h => Array.isArray(h) && setPyqList(h)).catch(() => {}),
                    syncTestSeriesSummaryFromDocs().then(h => Array.isArray(h) && setTestSeriesList(h)).catch(() => {}),
                  ]);
                  if (res && res.success) {
                    showToast('✅ Deep Sync complete!', 'success');
                  } else {
                    showToast('Deep sync partial — network slow, cached posts safe.', 'info');
                  }
                } finally {
                  setIsSyncingAll(false);
                }
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '6px 10px',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                background: '#f8fafc',
                color: '#334155',
                fontSize: '0.76rem',
                fontWeight: 600,
                cursor: syncStatus === 'syncing' || isSyncingAll ? 'not-allowed' : 'pointer'
              }}
            >
              <Zap size={13} />
              <span>Deep Sync</span>
            </button>
          </div>
        </div>

        {/* Metric Cards (Matching Screenshot 1 & 2) */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: isMobile ? '1fr' : 'repeat(5, 1fr)',
          gap: '16px',
          marginBottom: '28px'
        }}>
          {/* Card 1: Total Posts */}
          <div style={{ background: '#ffffff', borderRadius: '14px', padding: '20px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', border: '1px solid #f1f5f9' }}>
            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>TOTAL POSTS</div>
            <div style={{ fontSize: '2rem', fontWeight: 800, color: '#0f172a', marginTop: '8px', fontFamily: 'Outfit, sans-serif' }}>{stats.total}</div>
          </div>
          {/* Card 2: Latest Jobs */}
          <div style={{ background: '#ffffff', borderRadius: '14px', padding: '20px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', border: '1px solid #f1f5f9' }}>
            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>LATEST JOBS</div>
            <div style={{ fontSize: '2rem', fontWeight: 800, color: '#0f172a', marginTop: '8px', fontFamily: 'Outfit, sans-serif' }}>{stats.jobs}</div>
          </div>
          {/* Card 3: Admit Cards */}
          <div style={{ background: '#ffffff', borderRadius: '14px', padding: '20px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', border: '1px solid #f1f5f9' }}>
            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>ADMIT CARDS</div>
            <div style={{ fontSize: '2rem', fontWeight: 800, color: '#0f172a', marginTop: '8px', fontFamily: 'Outfit, sans-serif' }}>{stats.admitCards}</div>
          </div>
          {/* Card 4: Results */}
          <div style={{ background: '#ffffff', borderRadius: '14px', padding: '20px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', border: '1px solid #f1f5f9' }}>
            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>RESULTS</div>
            <div style={{ fontSize: '2rem', fontWeight: 800, color: '#0f172a', marginTop: '8px', fontFamily: 'Outfit, sans-serif' }}>{stats.results}</div>
          </div>
          {/* Card 5: Admissions */}
          <div style={{ background: '#ffffff', borderRadius: '14px', padding: '20px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)', border: '1px solid #f1f5f9' }}>
            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>ADMISSIONS</div>
            <div style={{ fontSize: '2rem', fontWeight: 800, color: '#0f172a', marginTop: '8px', fontFamily: 'Outfit, sans-serif' }}>{stats.admissions}</div>
          </div>
        </div>

        {/* Clean Duplicates Alert Banner if duplicates found */}
        {duplicateGroups.length > 0 && (
          <div style={{
            background: '#fff7ed', border: '1px solid #ffedd5', color: '#c2410c',
            borderRadius: '12px', padding: '12px 18px', marginBottom: '20px',
            display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px'
          }}>
            <span>Found {duplicateGroups.length} duplicate post group(s) in your list. Click to clean duplicates.</span>
            <button
              onClick={handleCleanDuplicates}
              style={{
                background: '#ea580c', color: '#ffffff', border: 'none', borderRadius: '6px',
                padding: '6px 14px', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer'
              }}
            >
              🧹 Clean All Duplicates
            </button>
          </div>
        )}

        {/* Main White Card matching screenshot */}
        <div style={{
          background: '#ffffff',
          borderRadius: '16px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05), 0 1px 2px rgba(0,0,0,0.03)',
          border: '1px solid #f1f5f9',
          padding: isMobile ? '16px' : '28px 32px'
        }}>
          {/* Top Header Row */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
            <div>
              <h1 style={{ fontFamily: 'Outfit, Plus Jakarta Sans, sans-serif', fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', margin: 0, letterSpacing: '-0.02em' }}>
                Post Dashboard
              </h1>
              <p style={{ margin: '6px 0 0', fontSize: '0.9rem', color: '#64748b', fontWeight: 500 }}>
                Career Diary Content Management Panel
              </p>
            </div>
            <button
              onClick={handleStartNewPost}
              style={{
                background: '#10b981',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '10px 22px',
                fontWeight: 600,
                fontSize: '0.92rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 2px 4px rgba(16, 185, 129, 0.25)',
                transition: 'all 0.15s ease'
              }}
              onMouseEnter={e => e.currentTarget.style.background = '#059669'}
              onMouseLeave={e => e.currentTarget.style.background = '#10b981'}
            >
              <Plus size={18} strokeWidth={2.5} /> Create Post
            </button>
          </div>

          {/* Filter and Search Bar */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '20px', flexWrap: 'wrap' }}>
            {/* Status Tabs (All, Published, Drafts) */}
            <div style={{ display: 'inline-flex', background: '#f1f5f9', padding: '3px', borderRadius: '8px', gap: '2px' }}>
              {[
                { id: 'all', label: `All Posts (${jobs.length})` },
                { id: 'published', label: `Published (${publishedCount})` },
                { id: 'draft', label: `Drafts (${draftCount})` },
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                  style={{
                    background: statusFilter === tab.id ? '#ffffff' : 'transparent',
                    color: statusFilter === tab.id ? '#0f172a' : '#64748b',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '6px 14px',
                    fontSize: '0.82rem',
                    fontWeight: statusFilter === tab.id ? 700 : 600,
                    cursor: 'pointer',
                    boxShadow: statusFilter === tab.id ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                    transition: 'all 0.15s'
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Search & Category filter */}
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', flex: 1, justifyContent: 'flex-end' }}>
              <div style={{ position: 'relative', minWidth: '220px', maxWidth: '320px', width: '100%' }}>
                <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                <input
                  type="text"
                  placeholder="Search posts by title..."
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 12px 8px 34px',
                    border: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    fontSize: '0.86rem',
                    outline: 'none',
                    background: '#f8fafc',
                    color: '#1e293b'
                  }}
                />
              </div>
              <select
                value={filterCat}
                onChange={e => setFilterCat(e.target.value)}
                style={{
                  padding: '8px 12px',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  fontSize: '0.86rem',
                  outline: 'none',
                  background: '#f8fafc',
                  color: '#1e293b',
                  cursor: 'pointer'
                }}
              >
                <option value="all">All Categories</option>
                {CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
          </div>

          {/* Table matching the screenshot */}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: '12px 10px', fontSize: '0.76rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', textAlign: 'center', width: '45px' }}>#</th>
                  <th style={{ padding: '12px 14px', fontSize: '0.76rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>TITLE</th>
                  <th style={{ padding: '12px 14px', fontSize: '0.76rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', textAlign: 'center' }}>STATUS</th>
                  <th style={{ padding: '12px 14px', fontSize: '0.76rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', textAlign: 'center' }}>ORDER</th>
                  <th style={{ padding: '12px 14px', fontSize: '0.76rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', textAlign: 'center' }}>CATEGORY</th>
                  <th style={{ padding: '12px 14px', fontSize: '0.76rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', textAlign: 'center' }}>DATE</th>
                  <th style={{ padding: '12px 14px', fontSize: '0.76rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', textAlign: 'right' }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {paginatedJobs.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ padding: '48px 16px', textAlign: 'center', color: '#94a3b8' }}>
                      <p style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>No posts found</p>
                      <p style={{ margin: '6px 0 0', fontSize: '0.85rem' }}>Try clearing your search or filter, or create a new post.</p>
                    </td>
                  </tr>
                ) : (
                  paginatedJobs.map((job, idx) => {
                    const isDraft = job.status === 'Draft' || job.status === 'draft';
                    return (
                      <tr
                        key={job.id}
                        style={{ borderBottom: '1px solid #f1f5f9', transition: 'background 0.15s' }}
                        onMouseEnter={e => e.currentTarget.style.background = '#f8fafc'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                      >
                        {/* INDEX */}
                        <td style={{ padding: '14px 10px', textAlign: 'center', fontWeight: 700, color: '#94a3b8', fontSize: '0.82rem' }}>
                          {startIndex + idx + 1}
                        </td>
                        {/* TITLE */}
                        <td style={{ padding: '14px 14px', maxWidth: '440px' }}>
                          <div
                            // eslint-disable-next-line react-hooks/refs
                            onClick={() => handleEditJob(job)}
                            style={{ fontWeight: 600, color: '#0f172a', fontSize: '0.9rem', cursor: 'pointer', lineHeight: 1.3, marginBottom: '4px' }}
                          >
                            {job.title}
                          </div>
                          {job.slug && (
                            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                              /{job.slug}
                            </div>
                          )}
                        </td>
                        {/* STATUS */}
                        <td style={{ padding: '14px 14px', textAlign: 'center' }}>
                          <span style={{
                            padding: '4px 10px',
                            borderRadius: '12px',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            background: isDraft ? '#fef3c7' : '#dcfce7',
                            color: isDraft ? '#d97706' : '#166534'
                          }}>
                            {isDraft ? 'Draft' : 'Published'}
                          </span>
                        </td>
                        {/* ORDER */}
                        <td style={{ padding: '14px 14px', textAlign: 'center' }}>
                          <input
                            type="number"
                            value={job.displayOrder ?? job.order ?? 0}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10) || 0;
                              onAddJob({ ...job, displayOrder: val, order: val });
                            }}
                            style={{
                              width: '55px',
                              padding: '4px 6px',
                              textAlign: 'center',
                              border: '1px solid #cbd5e1',
                              borderRadius: '6px',
                              fontSize: '0.84rem',
                              fontWeight: 700
                            }}
                          />
                        </td>
                        {/* CATEGORY */}
                        <td style={{ padding: '14px 14px', textAlign: 'center' }}>
                          <span style={{
                            padding: '4px 10px',
                            borderRadius: '6px',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            background: '#e0f2fe',
                            color: '#0369a1',
                            display: 'inline-block'
                          }}>
                            {job.category || 'General'}
                          </span>
                          {(job.secondaryCategories || job.additionalCategories || []).map((sec, sIdx) => (
                            <span key={sIdx} style={{
                              marginLeft: '4px',
                              padding: '2px 7px',
                              borderRadius: '6px',
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              background: '#dcfce7',
                              color: '#15803d',
                              display: 'inline-block',
                              border: '1px solid #86efac'
                            }}>
                              +{sec}
                            </span>
                          ))}
                        </td>
                        {/* DATE */}
                        <td style={{ padding: '14px 14px', textAlign: 'center', fontSize: '0.82rem', color: '#64748b', whiteSpace: 'nowrap' }}>
                          {job.postDate || job.createdAt || 'N/A'}
                        </td>
                        {/* ACTIONS */}
                        <td style={{ padding: '14px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button
                            onClick={() => handleToggleTopForm(job)}
                            style={{
                              background: job.isTopForm ? '#fee2e2' : '#f8fafc',
                              color: job.isTopForm ? '#991b1b' : '#64748b',
                              border: job.isTopForm ? '1px solid #fca5a5' : '1px solid #cbd5e1',
                              borderRadius: '6px',
                              padding: '6px 10px',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              marginRight: '6px',
                              transition: 'all 0.2s'
                            }}
                            title={job.isTopForm ? "Remove from Top Forms" : "Add to Top Forms"}
                          >
                            {job.isTopForm ? '★ Top Form' : '☆ Top Form'}
                          </button>
                          <button
                            onClick={() => handleEditJob(job)}
                            style={{
                              background: '#eff6ff',
                              color: '#2563eb',
                              border: '1px solid #bfdbfe',
                              borderRadius: '6px',
                              padding: '6px 12px',
                              fontSize: '0.8rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              marginRight: '6px'
                            }}
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDuplicateJob(job)}
                            style={{
                              background: '#f0fdf4',
                              color: '#166534',
                              border: '1px solid #bbf7d0',
                              borderRadius: '6px',
                              padding: '6px 12px',
                              fontSize: '0.8rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              marginRight: '6px'
                            }}
                          >
                            Copy
                          </button>
                          <button
                            onClick={() => {
                              openDeleteConfirm({
                                title: 'पोस्ट डिलीट करें?',
                                itemName: job.title,
                                warningText: 'यह पोस्ट वेबसाइट और डेटाबेस से हमेशा के लिए हटा दी जाएगी। यह क्रिया पूर्ववत नहीं की जा सकती।',
                                onConfirm: async () => {
                                  await onDeleteJob(job.id, job);
                                  showToast('Post deleted', 'success');
                                }
                              });
                            }}
                            style={{
                              background: '#fef2f2',
                              color: '#dc2626',
                              border: '1px solid #fecaca',
                              borderRadius: '6px',
                              padding: '6px 12px',
                              fontSize: '0.8rem',
                              fontWeight: 600,
                              cursor: 'pointer'
                            }}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Bottom Pagination Bar */}
          {renderPaginationControls()}
        </div>
      </div>
    );
  };

  // ── Categories Management Section (Matching Screenshots 1 & 3) ──
  const handleEditCategory = (cat) => {
    setEditingCategory(cat);
    setCategoryForm({
      name: cat.name || '',
      subtitle: cat.subtitle || '',
      slug: cat.slug || '',
      order: cat.order ?? 0,
      seoTitle: cat.seoTitle || '',
      seoDescription: cat.seoDescription || ''
    });
    setShowCategoryForm(true);
  };

  const handleSaveCategorySubmit = (e) => {
    e.preventDefault();
    if (!categoryForm.name.trim()) {
      showToast('Please enter category name', 'error');
      return;
    }
    const slugValue = categoryForm.slug.trim().startsWith('/')
      ? categoryForm.slug.trim()
      : '/' + (categoryForm.slug.trim() || categoryForm.name.toLowerCase().trim().replace(/\s+/g, '-'));

    let updated;
    if (editingCategory) {
      updated = localCategories.map(c => c.id === editingCategory.id ? {
        ...c,
        ...categoryForm,
        slug: slugValue,
        order: Number(categoryForm.order) || 0
      } : c);
      showToast(`Category "${categoryForm.name}" updated!`, 'success');
    } else {
      const newCat = {
        id: 'cat_' + Date.now(),
        ...categoryForm,
        slug: slugValue,
        order: Number(categoryForm.order) || (localCategories.length + 1)
      };
      updated = [...localCategories, newCat];
      showToast(`Category "${categoryForm.name}" created!`, 'success');
    }
    setLocalCategories(updated);
    if (onSaveCategories) onSaveCategories(updated);
    try {
      localStorage.setItem('career_diary_categories', JSON.stringify(updated));
    } catch (err) {}
    setShowCategoryForm(false);
    setEditingCategory(null);
    setCategoryForm({ name: '', subtitle: '', slug: '', order: 0, seoTitle: '', seoDescription: '' });
  };

  const handleDeleteCategory = (catId, catName) => {
    openDeleteConfirm({
      title: 'कैटेगरी डिलीट करें?',
      itemName: catName,
      warningText: 'यह कैटेगरी हमेशा के लिए हटा दी जाएगी।',
      onConfirm: async () => {
        const updated = localCategories.filter(c => c.id !== catId);
        setLocalCategories(updated);
        if (onSaveCategories) onSaveCategories(updated);
        try {
          localStorage.setItem('career_diary_categories', JSON.stringify(updated));
        } catch (err) {}
        showToast(`Category "${catName}" deleted`, 'info');
      }
    });
  };

  const renderCategories = () => {
    const sortedCategories = [...localCategories].sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));

    return (
      <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
        {/* Header matching Screenshot 1 */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <h1 style={{ fontFamily: 'Outfit, Plus Jakarta Sans, sans-serif', fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', margin: 0, letterSpacing: '-0.02em' }}>
              Manage Categories
            </h1>
          </div>
          <button
            onClick={() => {
              if (showCategoryForm && !editingCategory) {
                setShowCategoryForm(false);
              } else {
                setEditingCategory(null);
                setCategoryForm({
                  name: '',
                  subtitle: '',
                  slug: '',
                  order: localCategories.length + 1,
                  seoTitle: '',
                  seoDescription: ''
                });
                setShowCategoryForm(true);
              }
            }}
            style={{
              background: '#2563eb',
              color: '#ffffff',
              border: 'none',
              borderRadius: '8px',
              padding: '10px 22px',
              fontWeight: 600,
              fontSize: '0.92rem',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: '0 2px 4px rgba(37, 99, 235, 0.25)',
              transition: 'all 0.15s ease'
            }}
          >
            <Plus size={16} /> New Category
          </button>
        </div>

        {/* Add/Edit Category Form Card (Matching Screenshot 3) */}
        {showCategoryForm && (
          <div style={{
            background: '#ffffff',
            borderRadius: '14px',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05), 0 1px 2px rgba(0,0,0,0.03)',
            border: '1px solid #cbd5e1',
            padding: '24px',
            marginBottom: '24px'
          }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0f172a', margin: '0 0 16px 0' }}>
              {editingCategory ? 'Edit Category' : 'Add New Category'}
            </h3>
            <form onSubmit={handleSaveCategorySubmit}>
              {/* Row 1: Name, Slug, Order */}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr 120px', gap: '14px', marginBottom: '14px' }}>
                <input
                  type="text"
                  placeholder="Name"
                  value={categoryForm.name}
                  onChange={(e) => {
                    const nameVal = e.target.value;
                    setCategoryForm(prev => ({
                      ...prev,
                      name: nameVal,
                      slug: prev.slug || ('/' + nameVal.toLowerCase().trim().replace(/\s+/g, '-'))
                    }));
                  }}
                  required
                  style={{ width: '100%', padding: '10px 14px', border: '1px solid #cbd5e1', borderRadius: '8px', fontSize: '0.9rem' }}
                />
                <input
                  type="text"
                  placeholder="Slug (e.g. /results)"
                  value={categoryForm.slug}
                  onChange={(e) => setCategoryForm(prev => ({ ...prev, slug: e.target.value }))}
                  required
                  style={{ width: '100%', padding: '10px 14px', border: '1px solid #cbd5e1', borderRadius: '8px', fontSize: '0.9rem' }}
                />
                <input
                  type="number"
                  placeholder="0"
                  value={categoryForm.order}
                  onChange={(e) => setCategoryForm(prev => ({ ...prev, order: e.target.value }))}
                  style={{ width: '100%', padding: '10px 14px', border: '1px solid #cbd5e1', borderRadius: '8px', fontSize: '0.9rem', textAlign: 'center' }}
                />
              </div>

              {/* Row 2: Subtitle / Tagline */}
              <div style={{ marginBottom: '14px' }}>
                <input
                  type="text"
                  placeholder="Subtitle / Tagline (e.g. Latest Exam Results 2026 - Check Merit Lists)"
                  value={categoryForm.subtitle}
                  onChange={(e) => setCategoryForm(prev => ({ ...prev, subtitle: e.target.value }))}
                  style={{ width: '100%', padding: '10px 14px', border: '1px solid #cbd5e1', borderRadius: '8px', fontSize: '0.9rem' }}
                />
              </div>

              {/* Row 3: SEO Title */}
              <div style={{ marginBottom: '14px' }}>
                <input
                  type="text"
                  placeholder="SEO Title"
                  value={categoryForm.seoTitle}
                  onChange={(e) => setCategoryForm(prev => ({ ...prev, seoTitle: e.target.value }))}
                  style={{ width: '100%', padding: '10px 14px', border: '1px solid #cbd5e1', borderRadius: '8px', fontSize: '0.9rem' }}
                />
              </div>

              {/* Row 4: SEO Description */}
              <div style={{ marginBottom: '18px' }}>
                <textarea
                  placeholder="SEO Description"
                  rows={3}
                  value={categoryForm.seoDescription}
                  onChange={(e) => setCategoryForm(prev => ({ ...prev, seoDescription: e.target.value }))}
                  style={{ width: '100%', padding: '10px 14px', border: '1px solid #cbd5e1', borderRadius: '8px', fontSize: '0.9rem', resize: 'vertical' }}
                />
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  type="submit"
                  style={{
                    background: '#16a34a',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '9px 22px',
                    fontWeight: 700,
                    fontSize: '0.88rem',
                    cursor: 'pointer'
                  }}
                >
                  Save Category
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowCategoryForm(false);
                    setEditingCategory(null);
                  }}
                  style={{
                    background: '#f1f5f9',
                    color: '#475569',
                    border: '1px solid #cbd5e1',
                    borderRadius: '6px',
                    padding: '9px 20px',
                    fontWeight: 600,
                    fontSize: '0.88rem',
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Categories Table Card (Matching Screenshot 1) */}
        <div style={{
          background: '#ffffff',
          borderRadius: '14px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05), 0 1px 2px rgba(0,0,0,0.03)',
          border: '1px solid #cbd5e1',
          overflow: 'hidden'
        }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #cbd5e1' }}>
                <th style={{ padding: '14px 12px', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', width: '45px', textAlign: 'center' }}>
                  #
                </th>
                <th style={{ padding: '14px 20px', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', width: '36%' }}>
                  Name
                </th>
                <th style={{ padding: '14px 20px', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', width: '40%' }}>
                  Slug
                </th>
                <th style={{ padding: '14px 16px', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', width: '10%', textAlign: 'center' }}>
                  Order
                </th>
                <th style={{ padding: '14px 20px', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', width: '10%', textAlign: 'center' }}>
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedCategories.map((cat, idx) => (
                <tr key={cat.id || idx} style={{ borderBottom: idx === sortedCategories.length - 1 ? 'none' : '1px solid #f1f5f9' }}>
                  {/* INDEX */}
                  <td style={{ padding: '16px 12px', textAlign: 'center', fontWeight: 700, color: '#94a3b8', fontSize: '0.85rem', verticalAlign: 'top' }}>
                    {idx + 1}
                  </td>
                  <td style={{ padding: '16px 20px', verticalAlign: 'top' }}>
                    <div style={{ fontWeight: 800, fontSize: '0.98rem', color: '#0f172a' }}>
                      {cat.name}
                    </div>
                    {cat.subtitle && (
                      <div style={{ fontSize: '0.78rem', color: '#64748b', fontStyle: 'italic', marginTop: '3px', lineHeight: 1.4 }}>
                        {cat.subtitle}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '16px 20px', verticalAlign: 'top' }}>
                    <div style={{ fontWeight: 600, fontSize: '0.88rem', color: '#0f172a' }}>
                      {cat.slug}
                    </div>
                    {(cat.seoDescription || cat.seoTitle) && (
                      <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '3px', lineHeight: 1.4, maxWidth: '480px' }}>
                        {cat.seoDescription || cat.seoTitle}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '16px 16px', textAlign: 'center', verticalAlign: 'top', fontWeight: 800, fontSize: '0.95rem', color: '#0f172a' }}>
                    {cat.order ?? idx + 1}
                  </td>
                  <td style={{ padding: '16px 20px', textAlign: 'center', verticalAlign: 'top' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                      <button
                        onClick={() => handleEditCategory(cat)}
                        title="Edit Category"
                        style={{
                          width: '32px', height: '32px', borderRadius: '6px',
                          background: '#eff6ff', border: '1px solid #bfdbfe',
                          color: '#2563eb', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                          cursor: 'pointer'
                        }}
                      >
                        <Edit3 size={15} />
                      </button>
                      <button
                        onClick={() => handleDeleteCategory(cat.id, cat.name)}
                        title="Delete Category"
                        style={{
                          width: '32px', height: '32px', borderRadius: '6px',
                          background: '#fee2e2', border: '1px solid #fecaca',
                          color: '#ef4444', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                          cursor: 'pointer'
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  // ── New Post Form (Matching bigbooster create-post visual editor) ──
  const renderNewPost = () => (
    <div>
      {/* Top Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <h2 style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.5rem', fontWeight: 800, color: '#1e293b', margin: 0 }}>
              {editingJobId ? 'Edit / Update Post' : 'Create New Post'}
            </h2>
            {editingJobId && (
              <span style={{ background: '#dbeafe', color: '#1d4ed8', padding: '3px 10px', borderRadius: '12px', fontSize: '0.75rem', fontWeight: 700 }}>
                Updating Existing Post (No Duplicates)
              </span>
            )}
          </div>
          <p style={{ fontSize: '0.85rem', color: '#64748b', margin: '4px 0 0' }}>
            {editingJobId ? `Editing existing post (${editingJobId}) — changes will update in-place without creating duplicates` : 'Visual Editing Mode: Edit directly in the preview pane'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button type="button" className="btn btn-outline btn-sm" disabled={isSavingJob} onClick={() => { setEditingJobId(null); setForm({ ...EMPTY_FORM }); setIsCustomBadge(false); setActiveSection('dashboard'); }} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 16px', borderRadius: '8px', cursor: isSavingJob ? 'not-allowed' : 'pointer', opacity: isSavingJob ? 0.65 : 1 }}>
            <X size={14} /> Cancel
          </button>
          <button type="button" disabled={isSavingJob} onClick={handleSaveDraft} style={{ background: '#f59e0b', color: '#fff', border: 'none', borderRadius: '8px', padding: '8px 18px', fontWeight: 700, cursor: isSavingJob ? 'not-allowed' : 'pointer', opacity: isSavingJob ? 0.7 : 1, display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.9rem' }}>
            <Save size={14} /> {isSavingJob ? 'Saving...' : 'Save Draft'}
          </button>
          <button type="button" disabled={isSavingJob} onClick={handlePublish} style={{ background: editingJobId ? '#2563eb' : '#10b981', color: '#fff', border: 'none', borderRadius: '8px', padding: '8px 20px', fontWeight: 700, cursor: isSavingJob ? 'not-allowed' : 'pointer', opacity: isSavingJob ? 0.7 : 1, display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.9rem', boxShadow: editingJobId ? '0 2px 6px rgba(37, 99, 235, 0.3)' : '0 2px 6px rgba(16, 185, 129, 0.3)' }}>
            <UploadCloud size={16} /> {isSavingJob ? 'Saving...' : (editingJobId ? 'Update Post' : 'Publish Post')}
          </button>
        </div>
      </div>

      {/* Quick Import Bar */}
      <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '10px', padding: '12px 18px', marginBottom: '20px', display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 700, color: '#1d4ed8', fontSize: '0.9rem', whiteSpace: 'nowrap' }}>Quick Import:</span>
        <input
          type="text"
          placeholder="Paste URL, raw post text, or HTML code here..."
          value={importUrl}
          onChange={e => setImportUrl(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleImportData(); } }}
          disabled={isImporting}
          style={{ flex: 1, minWidth: '240px', padding: '8px 14px', border: '1px solid #93c5fd', borderRadius: '8px', fontSize: '0.88rem', outline: 'none', background: '#fff' }}
        />
        <button
          onClick={() => handleImportData()}
          disabled={isImporting}
          style={{ background: isImporting ? '#60a5fa' : '#2563eb', color: '#fff', border: 'none', borderRadius: '8px', padding: '8px 18px', fontWeight: 700, cursor: isImporting ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.88rem' }}>
          <Download size={14} /> {isImporting ? 'Importing...' : 'Import Data'}
        </button>
        <button
          type="button"
          onClick={() => {
            setInsertModal({
              isOpen: true,
              type: 'import',
              title: '📋 Smart Paste (Full Page / Raw Text / HTML)',
              label: 'Sarkari Result, SarkariResult.com.cm, ya kisi bhi website ka poora page copy karke (Ctrl+A & Ctrl+C) yahan paste karein. Website header, navbar, footer aur layout automatic clean ho jayega aur sirf post import hoga:',
              placeholder: 'Paste full copied webpage text or HTML code here...',
              value: '',
            });
          }}
          style={{ background: '#059669', color: '#fff', border: 'none', borderRadius: '8px', padding: '8px 16px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.88rem' }}>
          <FileText size={14} /> 📋 Smart Paste (Full Page)
        </button>
      </div>

      {/* Two-Column Form + Live Visual Editor */}
      <div style={{ display: 'grid', gridTemplateColumns: isFullscreenPreview ? '1fr' : (isMobile ? '1fr' : 'minmax(0, 1.1fr) minmax(0, 1fr)'), gap: '20px', alignItems: 'start' }}>

        {/* LEFT COLUMN: HTML Source & Metadata */}
        {!isFullscreenPreview && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>

            {/* Box 1: HTML Source & Core Fields */}
            <div style={{ background: '#fff', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', padding: '20px', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', color: '#4f46e5', fontWeight: 700, fontSize: '1.05rem' }}>
                <FileCode size={20} />
                <span>⟨/⟩ HTML Source</span>
              </div>

              {/* Row 1: Category + Status + Total Posts + Display Order */}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : '1.8fr 1.4fr 1.3fr 1fr', gap: '12px', marginBottom: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase' }}>CATEGORY</label>
                  <select
                    value={form.category}
                    onChange={e => set('category', e.target.value)}
                    style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem', background: '#fff' }}>
                    {CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase' }}>STATUS</label>
                  <select
                    value={form.status || 'Published'}
                    onChange={e => set('status', e.target.value)}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      border: form.status === 'Draft' ? '1px solid #f59e0b' : '1px solid #cbd5e1',
                      borderRadius: '6px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      background: form.status === 'Draft' ? '#fef3c7' : '#fff',
                      color: form.status === 'Draft' ? '#92400e' : '#1e293b'
                    }}>
                    <option value="Published">Published (Live)</option>
                    <option value="Draft">Draft (Hidden)</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase' }}>TOTAL POSTS</label>
                  <input
                    type="text"
                    placeholder="e.g. 985 Posts"
                    value={form.totalPosts}
                    onChange={e => { set('totalPosts', e.target.value); set('vacancies', e.target.value); }}
                    style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase' }}>DISPLAY ORDER</label>
                  <input
                    type="number"
                    value={form.displayOrder}
                    onChange={e => set('displayOrder', e.target.value)}
                    style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem' }}
                  />
                </div>
              </div>

              {/* Secondary / Multi-Category Selector */}
              <div style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
                padding: '10px 14px',
                marginBottom: '14px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px', flexWrap: 'wrap', gap: '4px' }}>
                  <label style={{ fontSize: '0.76rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Layers size={13} style={{ color: '#4f46e5' }} />
                    <span>ALSO DISPLAY IN (अन्य कैटेगरी में भी दिखाएं):</span>
                  </label>
                  <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                    जैसे: Result + Answer Key दोनों जगह दिखे
                  </span>
                </div>
                
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {[
                    { value: 'RESULT', label: 'Result' },
                    { value: 'ANSWER KEY', label: 'Answer Key' },
                    { value: 'ADMIT CARD', label: 'Admit Card' },
                    { value: 'LATEST JOB', label: 'Latest Job' },
                    { value: 'ADMISSION', label: 'Admission' },
                    { value: 'SYLLABUS', label: 'Syllabus' }
                  ].map(cat => {
                    const isPrimary = form.category === cat.value;
                    const isSelected = isPrimary || (form.secondaryCategories || []).includes(cat.value);
                    return (
                      <button
                        key={cat.value}
                        type="button"
                        onClick={() => {
                          if (isPrimary) return;
                          const current = form.secondaryCategories || [];
                          const updated = current.includes(cat.value)
                            ? current.filter(c => c !== cat.value)
                            : [...current, cat.value];
                          set('secondaryCategories', updated);
                        }}
                        style={{
                          padding: '5px 11px',
                          borderRadius: '6px',
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          cursor: isPrimary ? 'default' : 'pointer',
                          border: isPrimary
                            ? '1.5px solid #4f46e5'
                            : isSelected
                            ? '1.5px solid #059669'
                            : '1px solid #cbd5e1',
                          background: isPrimary
                            ? '#e0e7ff'
                            : isSelected
                            ? '#d1fae5'
                            : '#ffffff',
                          color: isPrimary
                            ? '#4338ca'
                            : isSelected
                            ? '#065f46'
                            : '#475569',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          transition: 'all 0.15s'
                        }}
                        title={isPrimary ? 'Primary Category (Selected above)' : `Toggle ${cat.label}`}
                      >
                        {isPrimary ? '★ Primary: ' : (isSelected ? '✓ ' : '+ ')}
                        {cat.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Organization / Board */}
              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase' }}>ORGANIZATION / BOARD *</label>
                <input
                  type="text"
                  placeholder="e.g. Jharkhand Staff Selection Commission (JSSC)"
                  value={form.organization}
                  onChange={e => set('organization', e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem', fontWeight: 600 }}
                />
              </div>

              {/* Title */}
              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase' }}>TITLE *</label>
                <input
                  type="text"
                  required
                  placeholder="Full Post Title"
                  value={form.title}
                  onChange={e => set('title', e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.92rem', fontWeight: 600 }}
                />
              </div>

              {/* Post Date & Post Update Date */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', marginBottom: '14px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase' }}>
                    POST DATE (Original)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 23 September 2026"
                    value={form.postDate || ''}
                    onChange={e => set('postDate', e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.92rem', fontWeight: 600 }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase' }}>
                    POST UPDATE DATE (Latest)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 15 October 2026"
                    value={form.postUpdateDate || ''}
                    onChange={e => set('postUpdateDate', e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.92rem', fontWeight: 600 }}
                  />
                </div>
              </div>

              {/* Slug Auto-Generated */}
              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase' }}>SLUG (AUTO-GENERATED)</label>
                <input
                  type="text"
                  value={slugPreview}
                  onChange={e => set('slug', cleanSlug(e.target.value))}
                  placeholder="e.g. upsc-geo-scientist-recruitment-2027"
                  style={{ width: '100%', padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: '6px', fontSize: '0.88rem', background: '#f8fafc', color: '#475569' }}
                />
              </div>

              {/* Featured in Top Cards & Post Badge Settings */}
              <div style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
                padding: '12px 14px',
                marginBottom: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px'
              }}>
                {/* Row 1: Featured & Latest Update Checkboxes */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.88rem', fontWeight: 600, color: '#334155', userSelect: 'none' }}>
                      <input
                        type="checkbox"
                        checked={form.featured || form.isFeatured}
                        onChange={e => {
                          set('featured', e.target.checked);
                          set('isFeatured', e.target.checked);
                        }}
                        style={{ width: '17px', height: '17px', accentColor: '#2563eb', cursor: 'pointer' }}
                      />
                      <span>Featured in Homepage Top Cards</span>
                    </label>
                    {(form.featured || form.isFeatured) && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <select
                          value={
                            Number.isFinite(Number(form.featuredOrder)) && Number(form.featuredOrder) !== TOP_FORM_SLOT_INDEX
                              ? Number(form.featuredOrder)
                              : 0
                          }
                          onChange={e => set('featuredOrder', Number(e.target.value))}
                          title="Choose Homepage Top Card Slot"
                          style={{ fontSize: '0.75rem', padding: '3px 8px', borderRadius: '6px', border: '1px solid #93c5fd', background: '#eff6ff', color: '#1d4ed8', fontWeight: 700, cursor: 'pointer' }}
                        >
                          {TOP_CARD_COLORS.map((c, idx) =>
                            idx === TOP_FORM_SLOT_INDEX ? null : (
                              <option key={idx} value={idx}>Slot #{idx + 1} ({c.name.split(' ')[0]})</option>
                            )
                          )}
                        </select>
                        <span style={{ fontSize: '0.72rem', background: '#dbeafe', color: '#1d4ed8', padding: '2px 8px', borderRadius: '12px', fontWeight: 700 }}>
                          ★ Featured Card Active
                        </span>
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.88rem', fontWeight: 600, color: '#334155', userSelect: 'none' }}>
                      <input
                        type="checkbox"
                        checked={form.isLatestUpdate}
                        onChange={e => set('isLatestUpdate', e.target.checked)}
                        style={{ width: '17px', height: '17px', accentColor: '#d97706', cursor: 'pointer' }}
                      />
                      <span>Include in Top Ticker (Latest Updates)</span>
                    </label>
                    {form.isLatestUpdate && (
                      <span style={{ fontSize: '0.72rem', background: '#fef3c7', color: '#b45309', padding: '2px 8px', borderRadius: '12px', fontWeight: 700 }}>
                        ✦ Ticker Active
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.88rem', fontWeight: 600, color: '#334155', userSelect: 'none' }}>
                      <input
                        type="checkbox"
                        checked={form.isBreakingNews}
                        onChange={e => set('isBreakingNews', e.target.checked)}
                        style={{ width: '17px', height: '17px', accentColor: '#dc2626', cursor: 'pointer' }}
                      />
                      <span>Show in Breaking News</span>
                    </label>
                    {form.isBreakingNews && (
                      <span style={{ fontSize: '0.72rem', background: '#fee2e2', color: '#dc2626', padding: '2px 8px', borderRadius: '12px', fontWeight: 700 }}>
                        🔴 Breaking News Active
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ height: '1px', background: '#e2e8f0' }} />

                {/* Row 2: Post Badge Selector */}
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                      POST BADGE TAG
                    </label>
                    {/* Live Badge Preview in Header */}
                    {form.badge && form.badge.trim() !== '' && form.badge !== 'None' ? (
                      <span className={`badge-tag ${
                        form.badge.toLowerCase().includes('out') || form.badge.toLowerCase().includes('green') ? 'tag-out' :
                        form.badge.toLowerCase().includes('new') || form.badge.toLowerCase().includes('start') || form.badge.toLowerCase().includes('red') ? 'tag-new' :
                        form.badge.toLowerCase().includes('active') || form.badge.toLowerCase().includes('link') || form.badge.toLowerCase().includes('admit') || form.badge.toLowerCase().includes('blue') ? 'tag-active' :
                        form.badge.toLowerCase().includes('result') || form.badge.toLowerCase().includes('answer') || form.badge.toLowerCase().includes('purple') ? 'tag-purple' :
                        form.badge.toLowerCase().includes('extended') || form.badge.toLowerCase().includes('teal') ? 'tag-teal' : 'tag-amber'
                      }`} style={{ margin: 0, padding: '2px 8px', fontSize: '0.72rem', fontWeight: 800 }}>
                        {form.badge === 'New!' ? 'New' : form.badge}
                      </span>
                    ) : (
                      <span style={{ fontSize: '0.72rem', color: '#94a3b8', fontStyle: 'italic' }}>No Badge</span>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <select
                      value={isCustomBadge ? 'custom' : (['New!', 'Out', 'START', 'Link Active', 'Last Date', 'Answer Key', 'Admit Card', 'Result', 'Extended', 'None', ''].includes(form.badge) ? (form.badge || 'None') : 'custom')}
                      onChange={e => {
                        const val = e.target.value;
                        if (val === 'custom') {
                          setIsCustomBadge(true);
                          const standardBadges = ['New!', 'Out', 'START', 'Link Active', 'Last Date', 'Answer Key', 'Admit Card', 'Result', 'Extended', 'None'];
                          if (standardBadges.includes(form.badge)) {
                            set('badge', '');
                          }
                          setTimeout(() => {
                            if (customBadgeInputRef.current) {
                              customBadgeInputRef.current.focus();
                              customBadgeInputRef.current.select();
                            }
                          }, 50);
                        } else if (val === 'None') {
                          setIsCustomBadge(false);
                          set('badge', '');
                        } else {
                          setIsCustomBadge(false);
                          set('badge', val);
                        }
                      }}
                      style={{
                        flex: '1 1 50%',
                        padding: '8px 10px',
                        border: '1px solid #cbd5e1',
                        borderRadius: '6px',
                        fontSize: '0.85rem',
                        fontWeight: 600,
                        background: '#ffffff',
                        color: '#1e293b',
                        cursor: 'pointer'
                      }}
                    >
                      <option value="New!">New! (Red)</option>
                      <option value="Out">Out (Green)</option>
                      <option value="START">START (Red)</option>
                      <option value="Link Active">Link Active (Blue)</option>
                      <option value="Last Date">Last Date (Amber)</option>
                      <option value="Answer Key">Answer Key (Purple)</option>
                      <option value="Admit Card">Admit Card (Blue)</option>
                      <option value="Result">Result (Purple)</option>
                      <option value="Extended">Extended (Teal)</option>
                      <option value="custom">✍️ Custom Text (Type your own)...</option>
                      <option value="None">None (No Badge)</option>
                    </select>

                    <input
                      ref={customBadgeInputRef}
                      type="text"
                      placeholder={isCustomBadge ? "Type custom badge..." : "Custom Text"}
                      value={form.badge || ''}
                      onFocus={() => {
                        setIsCustomBadge(true);
                      }}
                      onChange={e => {
                        setIsCustomBadge(true);
                        set('badge', e.target.value);
                      }}
                      style={{
                        flex: '1 1 50%',
                        padding: '8px 10px',
                        border: isCustomBadge ? '2px solid #2563eb' : '1px solid #cbd5e1',
                        borderRadius: '6px',
                        fontSize: '0.85rem',
                        fontWeight: 600,
                        background: isCustomBadge ? '#eff6ff' : '#ffffff',
                        color: '#1e293b',
                        boxSizing: 'border-box',
                        outline: 'none',
                        transition: 'all 0.2s ease',
                        boxShadow: isCustomBadge ? '0 0 0 3px rgba(37, 99, 235, 0.15)' : 'none'
                      }}
                      title="Type your custom badge text here"
                    />
                  </div>
                  {isCustomBadge && (
                    <div style={{ marginTop: '5px', fontSize: '0.74rem', color: '#2563eb', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <span>✏️ Custom badge active: Type your own badge text above (e.g. Exam Date, Notice, 10th Pass).</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Short Information */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase' }}>SHORT INFORMATION</label>
                <textarea
                  rows={3}
                  placeholder="Brief overview of the recruitment notification..."
                  value={form.description}
                  onChange={e => set('description', e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem', lineHeight: 1.5, resize: 'vertical' }}
                />
              </div>

              {/* HTML Source Code Textarea */}
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '6px', textTransform: 'uppercase' }}>HTML SOURCE CODE</label>
                <textarea
                  rows={8}
                  placeholder="Paste HTML here..."
                  value={form.content}
                  onChange={e => {
                    const val = e.target.value;
                    set('content', val);
                    if (visualEditorRef.current && !isVisualFocusedRef.current) {
                      visualEditorRef.current.innerHTML = val;
                    }
                  }}
                  style={{
                    width: '100%',
                    padding: '12px',
                    background: '#0d1117',
                    color: '#38bdf8',
                    fontFamily: 'Consolas, Monaco, "Courier New", monospace',
                    fontSize: '0.84rem',
                    lineHeight: '1.5',
                    borderRadius: '8px',
                    border: '1px solid #1e293b',
                    outline: 'none',
                    resize: 'vertical'
                  }}
                />
              </div>
            </div>

            {/* Box: Post Banner / FAQ Bottom Image (Upload or Direct URL) */}
            <div style={{ background: '#fff', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', padding: '20px', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#16a34a', fontWeight: 700, fontSize: '1rem' }}>
                  <Image size={18} />
                  <span>FAQ Bottom Banner Image (Sarkari Result Style)</span>
                </div>
                {(form.faqImage || form.postImage) && (
                  <button
                    type="button"
                    onClick={handleRemoveFaqImage}
                    style={{
                      background: '#fee2e2',
                      color: '#dc2626',
                      border: '1px solid #fca5a5',
                      borderRadius: '6px',
                      padding: '4px 10px',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <Trash2 size={12} /> Remove Image
                  </button>
                )}
              </div>

              <p style={{ fontSize: '0.82rem', color: '#64748b', margin: '0 0 14px', lineHeight: 1.5 }}>
                Yeh image website par <strong>FAQ (Important Questions) table ke theek niche</strong> Sarkari Result style green border aur &apos;CareerDiary.in&apos; watermark ke sath display hogi:
              </p>

              {/* Upload from Device + URL Input */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '14px' }}>
                <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    ref={imageFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleImageFileUpload}
                    style={{ display: 'none' }}
                    id="faq-image-file-input"
                  />
                  <label
                    htmlFor="faq-image-file-input"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      background: '#16a34a',
                      color: '#fff',
                      padding: '9px 18px',
                      borderRadius: '8px',
                      fontSize: '0.86rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      boxShadow: '0 2px 5px rgba(22, 163, 74, 0.25)'
                    }}
                  >
                    <UploadCloud size={16} /> 📁 Upload Image from Device
                  </label>
                  <span style={{ fontSize: '0.8rem', color: '#94a3b8', fontWeight: 600 }}>OR paste direct image link below:</span>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase' }}>
                    DIRECT IMAGE URL
                  </label>
                  <input
                    type="text"
                    placeholder="https://example.com/banner.png or .jpg (Direct Image URL)"
                    value={form.faqImage || form.postImage || ''}
                    onChange={e => {
                      const val = e.target.value;
                      set('faqImage', val);
                      set('postImage', val);
                      set('bannerImage', val);
                    }}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      border: '1px solid #cbd5e1',
                      borderRadius: '6px',
                      fontSize: '0.85rem',
                      outline: 'none',
                      background: '#f8fafc'
                    }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '10px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase' }}>
                      IMAGE CLICK URL (OPTIONAL)
                    </label>
                    <input
                      type="text"
                      placeholder="https://... (opens when user clicks image)"
                      value={form.faqImageLink || ''}
                      onChange={e => set('faqImageLink', e.target.value)}
                      style={{
                        width: '100%',
                        padding: '7px 10px',
                        border: '1px solid #cbd5e1',
                        borderRadius: '6px',
                        fontSize: '0.82rem',
                        outline: 'none',
                        background: '#fff'
                      }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase' }}>
                      CLICK LINK TEXT (OPTIONAL)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Download English Vocab App"
                      value={form.faqImageCaption || ''}
                      onChange={e => set('faqImageCaption', e.target.value)}
                      style={{
                        width: '100%',
                        padding: '7px 10px',
                        border: '1px solid #cbd5e1',
                        borderRadius: '6px',
                        fontSize: '0.82rem',
                        outline: 'none',
                        background: '#fff'
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Image Preview Box */}
              {(form.faqImage || form.postImage) ? (
                <div style={{
                  background: '#f0fdf4',
                  border: '1px solid #86efac',
                  borderRadius: '8px',
                  padding: '14px',
                  textAlign: 'center'
                }}>
                  <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#15803d', marginBottom: '8px', textTransform: 'uppercase' }}>
                    ✓ Image Selected — Live Website Preview:
                  </div>
                  <div style={{
                    display: 'inline-block',
                    border: '2px solid #55a845',
                    padding: '4px',
                    backgroundColor: '#ffffff',
                    borderRadius: '4px',
                    maxWidth: '100%',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.06)'
                  }}>
                    <img
                      src={form.faqImage || form.postImage}
                      alt="Banner Preview"
                      style={{
                        maxWidth: '100%',
                        maxHeight: '260px',
                        height: 'auto',
                        display: 'block',
                        margin: '0 auto',
                        borderRadius: '2px'
                      }}
                    />
                    <div style={{
                      color: '#2e7d32',
                      fontWeight: 700,
                      fontSize: '0.85rem',
                      padding: '4px 0 2px 0',
                      textAlign: 'center',
                      fontFamily: 'Outfit, sans-serif'
                    }}>
                      CareerDiary.in
                    </div>
                  </div>
                  {form.faqImageLink && (
                    <div style={{ marginTop: '6px' }}>
                      <span style={{ color: '#0000ff', fontWeight: 700, fontSize: '0.85rem' }}>
                        👉 {form.faqImageCaption || 'Click Here for More Details'} ({form.faqImageLink})
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div style={{
                  background: '#f8fafc',
                  border: '1px dashed #cbd5e1',
                  borderRadius: '8px',
                  padding: '16px',
                  textAlign: 'center',
                  color: '#94a3b8',
                  fontSize: '0.82rem'
                }}>
                  No image selected yet. (Optional: Upload exam notification / admit card / result banner image)
                </div>
              )}
            </div>

            {/* Box 2: Manage Metadata (Important Dates, Application Fee, Age Limit, Links) */}
            <div style={{ background: '#fff', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', overflow: 'hidden', border: '1px solid #e2e8f0' }}>
              <button
                type="button"
                onClick={() => setShowMetadata(!showMetadata)}
                style={{
                  width: '100%',
                  padding: '14px 20px',
                  background: '#f8fafc',
                  border: 'none',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: '0.88rem',
                  color: '#1e293b',
                  textTransform: 'uppercase'
                }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#2563eb' }}>
                  <Layers size={18} />
                  <span>MANAGE METADATA (DATES, FEES, AGE, LINKS)</span>
                </span>
                {showMetadata ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
              </button>

              {showMetadata && (
                <div style={{ padding: '20px', borderTop: '1px solid #f1f5f9', display: 'flex', flexDirection: 'column', gap: '20px' }}>

                  {/* Section A: Important Dates */}
                  <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '14px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                      <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase' }}>
                        📅 IMPORTANT DATES ({Object.keys(form.importantDates || {}).length})
                      </label>
                      <button
                        type="button"
                        onClick={addDate}
                        style={{ background: '#e0e7ff', color: '#4338ca', border: 'none', borderRadius: '4px', padding: '4px 10px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        + Add Date
                      </button>
                    </div>
                    {Object.entries(form.importantDates || {}).length === 0 ? (
                      <div style={{ fontSize: '0.8rem', color: '#94a3b8', fontStyle: 'italic', padding: '4px 0' }}>
                        No dates added yet. Click &quot;+ Add Date&quot; to create one.
                      </div>
                    ) : (
                      Object.entries(form.importantDates || {}).map(([dKey, dVal], dIdx) => (
                        <div key={dIdx} style={{ display: 'flex', gap: '6px', marginBottom: '8px', alignItems: 'center' }}>
                          <input
                            type="text"
                            value={dKey}
                            onChange={e => updateDate(dKey, e.target.value, dVal)}
                            placeholder="Date Label (e.g. Application Start Date)"
                            style={{ width: '45%', padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.82rem', fontWeight: 600 }}
                          />
                          <input
                            type="text"
                            value={dVal}
                            onChange={e => updateDate(dKey, dKey, e.target.value)}
                            placeholder="Date Value (e.g. 05 August 2026)"
                            style={{ flex: 1, padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.82rem' }}
                          />
                          <button
                            type="button"
                            onClick={() => removeDate(dKey)}
                            style={{ background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: '6px', padding: '6px 9px', cursor: 'pointer', fontWeight: 'bold' }}
                            title="Remove Date"
                          >
                            ✕
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Section B: Application Fee */}
                  <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '14px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                      <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase' }}>
                        💳 APPLICATION FEE ({Object.keys(form.applicationFee || {}).length})
                      </label>
                      <button
                        type="button"
                        onClick={addFee}
                        style={{ background: '#e0e7ff', color: '#4338ca', border: 'none', borderRadius: '4px', padding: '4px 10px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        + Add Fee
                      </button>
                    </div>
                    {Object.entries(form.applicationFee || {}).length === 0 ? (
                      <div style={{ fontSize: '0.8rem', color: '#94a3b8', fontStyle: 'italic', padding: '4px 0' }}>
                        No fee rules added yet. Click &quot;+ Add Fee&quot; to create one.
                      </div>
                    ) : (
                      Object.entries(form.applicationFee || {}).map(([fKey, fVal], fIdx) => (
                        <div key={fIdx} style={{ display: 'flex', gap: '6px', marginBottom: '8px', alignItems: 'center' }}>
                          <input
                            type="text"
                            value={fKey}
                            onChange={e => updateFee(fKey, e.target.value, fVal)}
                            placeholder="Category (e.g. General / OBC)"
                            style={{ width: '45%', padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.82rem', fontWeight: 600 }}
                          />
                          <input
                            type="text"
                            value={fVal}
                            onChange={e => updateFee(fKey, fKey, e.target.value)}
                            placeholder="Fee (e.g. ₹ 100/-)"
                            style={{ flex: 1, padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.82rem' }}
                          />
                          <button
                            type="button"
                            onClick={() => removeFee(fKey)}
                            style={{ background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: '6px', padding: '6px 9px', cursor: 'pointer', fontWeight: 'bold' }}
                            title="Remove Fee"
                          >
                            ✕
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Section C: Age Limit */}
                  <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '14px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                      <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase' }}>
                        🎂 AGE LIMIT RULES ({Object.keys(form.ageLimit || {}).length})
                      </label>
                      <button
                        type="button"
                        onClick={addAge}
                        style={{ background: '#e0e7ff', color: '#4338ca', border: 'none', borderRadius: '4px', padding: '4px 10px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        + Add Age Rule
                      </button>
                    </div>
                    {Object.entries(form.ageLimit || {}).length === 0 ? (
                      <div style={{ fontSize: '0.8rem', color: '#94a3b8', fontStyle: 'italic', padding: '4px 0' }}>
                        No age rules added yet. Click &quot;+ Add Age Rule&quot; to create one.
                      </div>
                    ) : (
                      Object.entries(form.ageLimit || {}).map(([aKey, aVal], aIdx) => (
                        <div key={aIdx} style={{ display: 'flex', gap: '6px', marginBottom: '8px', alignItems: 'center' }}>
                          <input
                            type="text"
                            value={aKey}
                            onChange={e => updateAge(aKey, e.target.value, aVal)}
                            placeholder="Rule (e.g. Minimum Age)"
                            style={{ width: '45%', padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.82rem', fontWeight: 600 }}
                          />
                          <input
                            type="text"
                            value={aVal}
                            onChange={e => updateAge(aKey, aKey, e.target.value)}
                            placeholder="Value (e.g. 18 Years)"
                            style={{ flex: 1, padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.82rem' }}
                          />
                          <button
                            type="button"
                            onClick={() => removeAge(aKey)}
                            style={{ background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: '6px', padding: '6px 9px', cursor: 'pointer', fontWeight: 'bold' }}
                            title="Remove Age Rule"
                          >
                            ✕
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Section C.5: Mode Of Selection */}
                  <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '14px', marginBottom: '24px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                      <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase' }}>
                        📋 MODE OF SELECTION
                      </label>
                    </div>
                    <textarea
                      value={(form.selectionProcess || []).join('\n')}
                      onChange={e => setForm(prev => ({ ...prev, selectionProcess: e.target.value.split('\n') }))}
                      placeholder="e.g.&#10;Merit List Basis on Marks / Written Examination (CBT)&#10;Document Verification (DV)&#10;Medical Examination"
                      style={{ width: '100%', minHeight: '120px', padding: '12px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem', lineHeight: '1.5' }}
                    />
                    <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '6px' }}>
                      Enter each step on a new line. Leave empty for default steps.
                    </div>
                  </div>

                  {/* Section C.6: How To Fill */}
                  <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '14px', marginBottom: '24px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                      <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase' }}>
                        ✍️ HOW TO FILL
                      </label>
                    </div>
                    <textarea
                      value={(form.howToFill || []).join('\n')}
                      onChange={e => setForm(prev => ({ ...prev, howToFill: e.target.value.split('\n') }))}
                      placeholder="e.g.&#10;Interested candidates can apply online...&#10;Use the Apply Online link...&#10;Pay the application fee..."
                      style={{ width: '100%', minHeight: '120px', padding: '12px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.9rem', lineHeight: '1.5' }}
                    />
                    <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '6px' }}>
                      Enter each step on a new line. Leave empty for default steps.
                    </div>
                  </div>

                  {/* Section D: Useful Important Links */}
                  <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '14px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '6px' }}>
                      <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase' }}>
                        🔗 USEFUL IMPORTANT LINKS ({Object.keys(form.importantLinks || {}).length})
                      </label>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() => openPdfModalForLink('Download Official Notification')}
                          style={{ background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a', borderRadius: '4px', padding: '4px 10px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px' }}
                          title="Upload Notification PDF or Link with Click Here"
                        >
                          📄 + Upload PDF / Notice Link
                        </button>
                        <button
                          type="button"
                          onClick={addCustomLink}
                          style={{ background: '#e0e7ff', color: '#4338ca', border: 'none', borderRadius: '4px', padding: '4px 10px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                        >
                          + Add Link
                        </button>
                      </div>
                    </div>

                    {Object.entries(form.importantLinks || {}).length === 0 ? (
                      <div style={{ fontSize: '0.8rem', color: '#94a3b8', fontStyle: 'italic', padding: '4px 0' }}>
                        No custom links yet. Click &quot;+ Add Custom Link&quot; to create one.
                      </div>
                    ) : (
                      Object.entries(form.importantLinks || {}).map(([lbl, u], lIdx) => (
                        <div key={lIdx} style={{ display: 'flex', gap: '6px', marginBottom: '8px', alignItems: 'center' }}>
                          <input
                            type="text"
                            value={lbl}
                            onChange={e => updateCustomLink(lbl, e.target.value, u)}
                            placeholder="Label (e.g. Apply Online)"
                            style={{ width: '42%', padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.82rem', fontWeight: 600 }}
                          />
                          <input
                            type="url"
                            value={u}
                            onChange={e => updateCustomLink(lbl, lbl, e.target.value)}
                            placeholder="https://..."
                            style={{ flex: 1, padding: '6px 8px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.82rem' }}
                          />
                          <button
                            type="button"
                            onClick={() => openPdfModalForLink(lbl, u, lbl)}
                            style={{ background: '#eff6ff', color: '#2563eb', border: '1px solid #bfdbfe', borderRadius: '6px', padding: '6px 8px', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '2px', whiteSpace: 'nowrap' }}
                            title="Upload PDF or edit link in modal"
                          >
                            📎 PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => removeCustomLink(lbl)}
                            style={{ background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: '6px', padding: '6px 9px', cursor: 'pointer', fontWeight: 'bold' }}
                            title="Remove Link"
                          >
                            ✕
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Section E: Direct Quick Links */}
                  <div style={{ borderTop: '1px dashed #cbd5e1', paddingTop: '14px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                      <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                        ⚡ DIRECT QUICK URLS
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const html = visualEditorRef.current ? visualEditorRef.current.innerHTML : form.content;
                          const sanitizedPrevLinks = sanitizeMetaRecord(form.importantLinks);
                          const quickUrls = extractQuickUrlsFromContent(html, sanitizedPrevLinks);
                          setForm(prev => ({
                            ...prev,
                            applyUrl: quickUrls.applyUrl || prev.applyUrl,
                            notificationUrl: quickUrls.notificationUrl || prev.notificationUrl,
                            officialUrl: quickUrls.officialUrl || prev.officialUrl,
                            importantLinks: sanitizeMetaRecord({
                              ...sanitizeMetaRecord(prev.importantLinks),
                              ...quickUrls.links
                            })
                          }));
                          showToast('⚡ Direct Quick URLs extracted and imported!', 'success');
                        }}
                        style={{
                          background: '#eff6ff',
                          color: '#2563eb',
                          border: '1px solid #bfdbfe',
                          borderRadius: '4px',
                          padding: '3px 8px',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '3px'
                        }}
                        title="Auto-extract and import Direct URLs from content"
                      >
                        <Sparkles size={11} style={{ color: '#2563eb' }} /> Auto-Import URLs
                      </button>
                    </div>
                    <div style={{ marginBottom: '10px' }}>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: '3px' }}>APPLY ONLINE LINK</label>
                      <input type="url" placeholder="https://..." value={form.applyUrl} onChange={e => set('applyUrl', e.target.value)} style={{ width: '100%', padding: '7px 10px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.84rem' }} />
                    </div>
                    <div style={{ marginBottom: '10px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                        <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569' }}>OFFICIAL NOTIFICATION PDF</label>
                        <button
                          type="button"
                          onClick={() => openPdfModalForLink('Download Official Notification', form.notificationUrl)}
                          style={{ background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a', borderRadius: '4px', padding: '2px 7px', fontSize: '0.7rem', fontWeight: 700, cursor: 'pointer' }}
                        >
                          📁 Upload / Choose PDF
                        </button>
                      </div>
                      <input type="url" placeholder="https://... or click Upload" value={form.notificationUrl} onChange={e => set('notificationUrl', e.target.value)} style={{ width: '100%', padding: '7px 10px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.84rem' }} />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: '3px' }}>OFFICIAL PORTAL WEBSITE</label>
                      <input type="url" placeholder="https://..." value={form.officialUrl} onChange={e => set('officialUrl', e.target.value)} style={{ width: '100%', padding: '7px 10px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.84rem' }} />
                    </div>
                  </div>

                </div>
              )}
            </div>

            {/* Box 3: SEO Metadata */}
            <div style={{ background: '#fff', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', padding: '20px', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', color: '#6366f1', fontWeight: 700, fontSize: '1rem' }}>
                <Globe size={18} />
                <span>SEO Metadata</span>
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase' }}>SEO TITLE</label>
                <input
                  type="text"
                  placeholder="SEO Title (leave empty to use Post Title)"
                  value={form.seoTitle}
                  onChange={e => set('seoTitle', e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem' }}
                />
              </div>

              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase' }}>SEO KEYWORDS</label>
                <input
                  type="text"
                  placeholder="Keywords (comma separated)"
                  value={form.seoKeywords}
                  onChange={e => set('seoKeywords', e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase' }}>SEO DESCRIPTION</label>
                <textarea
                  rows={2}
                  placeholder="Meta Description (max 160 chars)"
                  value={form.seoDescription}
                  onChange={e => set('seoDescription', e.target.value)}
                  style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem' }}
                />
              </div>
            </div>

          </div>
        )}

        {/* RIGHT COLUMN: Editable Visual Preview Pane */}
        <div style={{ background: '#fff', borderRadius: '12px', boxShadow: '0 2px 8px rgba(0,0,0,0.06)', padding: '20px', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column' }}>

          {/* Sticky Toolbar Container */}
          <div style={{ position: 'sticky', top: 0, zIndex: 20, background: '#fff', paddingBottom: '10px', borderBottom: '1px solid #e2e8f0', marginBottom: '16px' }}>

          {/* Preview Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#16a34a', fontWeight: 700, fontSize: '1rem' }}>
              <FileText size={18} />
              <span>Editable Visual Preview</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b', fontStyle: 'italic' }}>
                Changes sync with source automatically
              </span>
              <button
                type="button"
                onClick={() => setIsFullscreenPreview(!isFullscreenPreview)}
                title={isFullscreenPreview ? 'Exit Fullscreen' : 'Expand Fullscreen'}
                style={{ background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '4px 8px', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                {isFullscreenPreview ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              </button>
            </div>
          </div>

          {/* Visual Rich Text Toolbar */}
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '8px 10px', marginBottom: '16px', display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
            {/* Undo / Redo */}
            <button type="button" onClick={() => execCmd('undo')} title="Undo" style={{ padding: '5px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer' }}><RotateCcw size={14} /></button>
            <button type="button" onClick={() => execCmd('redo')} title="Redo" style={{ padding: '5px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer' }}><RotateCw size={14} /></button>

            <span style={{ width: '1px', height: '20px', background: '#cbd5e1', margin: '0 2px' }} />

            {/* Paragraph / Headings */}
            <select
              onChange={e => execCmd('formatBlock', e.target.value)}
              defaultValue="p"
              style={{ padding: '4px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '0.82rem', cursor: 'pointer' }}>
              <option value="p">Paragraph</option>
              <option value="h1">Heading 1</option>
              <option value="h2">Heading 2</option>
              <option value="h3">Heading 3</option>
              <option value="h4">Heading 4</option>
            </select>

            <span style={{ width: '1px', height: '20px', background: '#cbd5e1', margin: '0 2px' }} />

            {/* Formatting */}
            <button type="button" onClick={() => execCmd('bold')} title="Bold" style={{ padding: '5px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer' }}><Bold size={14} /></button>
            <button type="button" onClick={() => execCmd('italic')} title="Italic" style={{ padding: '5px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer' }}><Italic size={14} /></button>
            <button type="button" onClick={() => execCmd('underline')} title="Underline" style={{ padding: '5px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer' }}><Underline size={14} /></button>
            <button type="button" onClick={() => execCmd('strikeThrough')} title="Strikethrough" style={{ padding: '5px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer' }}><Strikethrough size={14} /></button>
            <button type="button" onClick={() => execCmd('formatBlock', 'pre')} title="Code" style={{ padding: '5px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer' }}><Code size={14} /></button>
            <button type="button" onClick={() => execCmd('subscript')} title="Subscript" style={{ padding: '5px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer' }}><Subscript size={14} /></button>
            <button type="button" onClick={() => execCmd('superscript')} title="Superscript" style={{ padding: '5px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer' }}><Superscript size={14} /></button>

            <span style={{ width: '1px', height: '20px', background: '#cbd5e1', margin: '0 2px' }} />

            {/* Alignment */}
            <button type="button" onClick={() => execCmd('justifyLeft')} title="Align Left" style={{ padding: '5px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer' }}><AlignLeft size={14} /></button>
            <button type="button" onClick={() => execCmd('justifyCenter')} title="Align Center" style={{ padding: '5px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer' }}><AlignCenter size={14} /></button>
            <button type="button" onClick={() => execCmd('justifyRight')} title="Align Right" style={{ padding: '5px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer' }}><AlignRight size={14} /></button>
            <button type="button" onClick={() => execCmd('justifyFull')} title="Justify" style={{ padding: '5px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer' }}><AlignJustify size={14} /></button>

            <span style={{ width: '1px', height: '20px', background: '#cbd5e1', margin: '0 2px' }} />

            {/* Text Color Controls with Quick Presets */}
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 6px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px' }} title="Text Color">
              <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                <Palette size={14} style={{ color: '#2563eb' }} />
                <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#334155' }}>Text:</span>
              </div>
              {[
                { color: '#000000', label: 'Black' },
                { color: '#ffffff', label: 'White', border: true },
                { color: '#ff0000', label: 'Red' },
                { color: '#008000', label: 'Green' },
                { color: '#0d47a1', label: 'Blue' },
              ].map(swatch => (
                <button
                  key={swatch.color}
                  type="button"
                  onMouseDown={e => {
                    e.preventDefault();
                    setTextColor(swatch.color);
                    // eslint-disable-next-line react-hooks/refs
                    applyTextColor(swatch.color);
                  }}
                  title={`Text Color: ${swatch.label}`}
                  style={{
                    width: '18px',
                    height: '18px',
                    borderRadius: '3px',
                    background: swatch.color,
                    border: swatch.border ? '1px solid #94a3b8' : '1px solid rgba(0,0,0,0.15)',
                    cursor: 'pointer',
                    padding: 0
                  }}
                />
              ))}
              <input
                type="color"
                value={textColor}
                onMouseDown={saveSelection}
                onInput={(e) => {
                  setTextColor(e.target.value);
                  applyTextColor(e.target.value);
                }}
                onChange={(e) => {
                  setTextColor(e.target.value);
                  applyTextColor(e.target.value);
                }}
                style={{
                  width: '20px',
                  height: '20px',
                  padding: 0,
                  border: '1px solid #94a3b8',
                  borderRadius: '3px',
                  background: 'transparent',
                  cursor: 'pointer'
                }}
                title="Custom Text Color"
              />
            </div>

            {/* Background / Highlight Color Controls with Quick Presets */}
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 6px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px' }} title="Background / Highlight Color">
              <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                <Highlighter size={14} style={{ color: '#d97706' }} />
                <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#334155' }}>Bg:</span>
              </div>
              {[
                { color: '#ff0080', label: 'Pink / Magenta' },
                { color: '#008000', label: 'Green' },
                { color: '#0d47a1', label: 'Navy Blue' },
                { color: '#b91c1c', label: 'Red' },
                { color: '#fef08a', label: 'Yellow' },
                { color: '#ffffff', label: 'White / Clear', border: true },
              ].map(swatch => (
                <button
                  key={swatch.color}
                  type="button"
                  onMouseDown={e => {
                    e.preventDefault();
                    setHighlightColor(swatch.color);
                    // eslint-disable-next-line react-hooks/refs
                    applyBackgroundColor(swatch.color);
                  }}
                  title={`Bg Color: ${swatch.label}`}
                  style={{
                    width: '18px',
                    height: '18px',
                    borderRadius: '3px',
                    background: swatch.color,
                    border: swatch.border ? '1px solid #94a3b8' : '1px solid rgba(0,0,0,0.15)',
                    cursor: 'pointer',
                    padding: 0
                  }}
                />
              ))}
              <input
                type="color"
                value={highlightColor}
                onMouseDown={saveSelection}
                onInput={(e) => {
                  setHighlightColor(e.target.value);
                  applyBackgroundColor(e.target.value);
                }}
                onChange={(e) => {
                  setHighlightColor(e.target.value);
                  applyBackgroundColor(e.target.value);
                }}
                style={{
                  width: '20px',
                  height: '20px',
                  padding: 0,
                  border: '1px solid #94a3b8',
                  borderRadius: '3px',
                  background: 'transparent',
                  cursor: 'pointer'
                }}
                title="Custom Background / Highlight Color"
              />
            </div>

            <span style={{ width: '1px', height: '20px', background: '#cbd5e1', margin: '0 2px' }} />

            {/* Lists */}
            <button type="button" onClick={() => execCmd('insertUnorderedList')} title="Bullet List" style={{ padding: '5px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer' }}><List size={14} /></button>
            <button type="button" onClick={() => execCmd('insertOrderedList')} title="Numbered List" style={{ padding: '5px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer' }}><ListOrdered size={14} /></button>

            <span style={{ width: '1px', height: '20px', background: '#cbd5e1', margin: '0 2px' }} />

            {/* Inserts: Link, Image, Video, Table */}
            <button
              type="button"
              onMouseDown={e => {
                e.preventDefault();
                saveSelection();
              }}
              onClick={handleOpenLinkModal}
              title="Insert / Edit Web Link"
              style={{ padding: '5px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer' }}
            >
              <Link2 size={14} />
            </button>
            <button
              type="button"
              onMouseDown={e => {
                e.preventDefault();
                saveSelection();
              }}
              onClick={() => execCmd('unlink')}
              title="Unlink"
              style={{ padding: '5px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer' }}
            >
              <Unlink size={14} />
            </button>
            <button type="button" onClick={handleOpenImageModal} title="Insert Image" style={{ padding: '5px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer' }}><Image size={14} /></button>
            <button type="button" onClick={handleOpenVideoModal} title="Insert Video" style={{ padding: '5px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer' }}><Video size={14} /></button>
            <button type="button" onClick={handleInsertTable} title="Insert Sarkari Table" style={{ padding: '5px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer', color: '#b91c1c' }}><Table size={14} /></button>

            <span style={{ width: '1px', height: '20px', background: '#cbd5e1', margin: '0 2px' }} />

            {/* Quick Table Manipulation Group in Toolbar */}
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '4px', padding: '2px 4px' }} title="Table Controls (Click any table cell below to edit rows/cols)">
              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#334155', display: 'flex', alignItems: 'center', gap: '3px', padding: '0 3px' }}>
                <Table size={13} style={{ color: '#0284c7' }} /> Table:
              </span>
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => handleAddRow('above')} title="Add Row Above" style={{ padding: '3px 6px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '3px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '2px', fontSize: '0.72rem', fontWeight: 600, color: '#047857' }}>
                <ArrowUp size={11} /> +Row
              </button>
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => handleAddRow('below')} title="Add Row Below" style={{ padding: '3px 6px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '3px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '2px', fontSize: '0.72rem', fontWeight: 600, color: '#047857' }}>
                <ArrowDown size={11} /> +Row
              </button>
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={handleAddLinkRow} title="Add New Row with 'Click Here' Link" style={{ padding: '3px 6px', background: '#f0fdf4', border: '1px solid #86efac', borderRadius: '3px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '2px', fontSize: '0.72rem', fontWeight: 700, color: '#15803d' }}>
                <Link2 size={11} /> +Link Row
              </button>
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => openPdfModalForLink('Download Official Notification')} title="Upload Notification PDF or Link (Download Official Notification / Click Here)" style={{ padding: '3px 7px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '3px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px', fontSize: '0.72rem', fontWeight: 700, color: '#dc2626' }}>
                <FileText size={11} /> + PDF / Notice Row
              </button>
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={handleDeleteRow} title="Delete Selected Row" style={{ padding: '3px 6px', background: '#fff', border: '1px solid #fecaca', borderRadius: '3px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '2px', fontSize: '0.72rem', fontWeight: 600, color: '#dc2626' }}>
                <Minus size={11} /> -Row
              </button>
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => handleAddColumn('right')} title="Add Column to Right" style={{ padding: '3px 6px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '3px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '2px', fontSize: '0.72rem', fontWeight: 600, color: '#1d4ed8' }}>
                <ArrowRight size={11} /> +Col
              </button>
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={handleDeleteColumn} title="Delete Selected Column" style={{ padding: '3px 6px', background: '#fff', border: '1px solid #fecaca', borderRadius: '3px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '2px', fontSize: '0.72rem', fontWeight: 600, color: '#dc2626' }}>
                <Minus size={11} /> -Col
              </button>
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={handleDeleteTable} title="Delete entire table" style={{ padding: '3px 7px', background: '#fee2e2', border: '1px solid #fca5a5', borderRadius: '3px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px', fontSize: '0.72rem', fontWeight: 700, color: '#b91c1c' }}>
                <Trash2 size={11} /> Del Table
              </button>
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={handleAutoLinkChannels} title="Auto-Link Official Telegram & WhatsApp Channels in Table" style={{ padding: '3px 7px', background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '3px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px', fontSize: '0.72rem', fontWeight: 700, color: '#1d4ed8' }}>
                <Sparkles size={11} style={{ color: '#2563eb' }} /> Auto Social Links
              </button>
            </div>
          </div>

          {/* Active Table Tools Ribbon above Canvas */}
          <div style={{
            background: activeTableState ? '#f0fdf4' : '#f8fafc',
            border: activeTableState ? '1px solid #86efac' : '1px solid #cbd5e1',
            borderBottom: 'none',
            borderRadius: '8px 8px 0 0',
            padding: '8px 12px',
            fontSize: '0.8rem',
            transition: 'all 0.2s'
          }}>
            {/* Row 1: Table Structure (Row, Col, Table manipulation) */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '8px',
              paddingBottom: '8px',
              borderBottom: '1px solid #e2e8f0',
              marginBottom: '8px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#1e293b', fontWeight: 700 }}>
                <Table size={15} style={{ color: activeTableState ? '#059669' : '#64748b' }} />
                <span>Table Tools:</span>
                {activeTableState ? (
                  <span style={{ fontWeight: 600, color: '#047857', fontSize: '0.78rem' }}>
                    (Row {activeTableState.rowIndex + 1} of {activeTableState.totalRows} | Col {activeTableState.cellIndex + 1} of {activeTableState.totalCols})
                  </span>
                ) : (
                  <span style={{ fontWeight: 500, color: '#64748b', fontSize: '0.75rem' }}>
                    Click inside any table below to edit rows, columns & colors
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.72rem', color: '#475569', fontWeight: 600 }}>Row:</span>
                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => handleAddRow('above')}
                  title="Add Row Above"
                  style={{ padding: '4px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px', fontSize: '0.75rem', fontWeight: 600, color: '#047857' }}>
                  <ArrowUp size={12} /> + Above
                </button>
                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => handleAddRow('below')}
                  title="Add Row Below"
                  style={{ padding: '4px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px', fontSize: '0.75rem', fontWeight: 600, color: '#047857' }}>
                  <ArrowDown size={12} /> + Below
                </button>
                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={handleAddLinkRow}
                  title="Add New Row with 'Click Here' Link"
                  style={{ padding: '4px 9px', background: '#f0fdf4', border: '1px solid #86efac', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px', fontSize: '0.75rem', fontWeight: 700, color: '#15803d' }}>
                  <Link2 size={12} /> + Link Row
                </button>
                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => openPdfModalForLink('Download Official Notification')}
                  title="Upload Official Notification PDF or Add Click Here Link"
                  style={{ padding: '4px 9px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px', fontSize: '0.75rem', fontWeight: 700, color: '#dc2626' }}>
                  <FileText size={12} /> + PDF / Notice Row
                </button>
                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={handleDeleteRow}
                  title="Delete Current Row"
                  style={{ padding: '4px 8px', background: '#fff', border: '1px solid #fecaca', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px', fontSize: '0.75rem', fontWeight: 600, color: '#dc2626' }}>
                  <Minus size={12} /> Delete Row
                </button>
                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={handleMergeRow}
                  title="Merge row into 1 column"
                  style={{ padding: '4px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px', fontSize: '0.75rem', fontWeight: 600, color: '#6366f1' }}>
                  <Columns size={12} style={{ transform: 'rotate(90deg)' }} /> Merge
                </button>
                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={handleSplitRow}
                  title="Split row into 2 columns"
                  style={{ padding: '4px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px', fontSize: '0.75rem', fontWeight: 600, color: '#6366f1' }}>
                  <Columns size={12} /> Split
                </button>

                <span style={{ width: '1px', height: '16px', background: '#cbd5e1', margin: '0 4px' }} />

                <span style={{ fontSize: '0.72rem', color: '#475569', fontWeight: 600 }}>Col:</span>
                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => handleAddColumn('left')}
                  title="Add Column to Left"
                  style={{ padding: '4px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px', fontSize: '0.75rem', fontWeight: 600, color: '#1d4ed8' }}>
                  <ArrowLeft size={12} /> + Left
                </button>
                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => handleAddColumn('right')}
                  title="Add Column to Right"
                  style={{ padding: '4px 8px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px', fontSize: '0.75rem', fontWeight: 600, color: '#1d4ed8' }}>
                  <ArrowRight size={12} /> + Right
                </button>
                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={handleDeleteColumn}
                  title="Delete Current Column"
                  style={{ padding: '4px 8px', background: '#fff', border: '1px solid #fecaca', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px', fontSize: '0.75rem', fontWeight: 600, color: '#dc2626' }}>
                  <Minus size={12} /> Delete Col
                </button>

                <span style={{ width: '1px', height: '16px', background: '#cbd5e1', margin: '0 4px' }} />

                <button
                  type="button"
                  onMouseDown={e => {
                    e.preventDefault();
                    saveSelection();
                    handleOpenLinkModal();
                  }}
                  title="Make Selected Text or Current Cell a Link"
                  style={{ padding: '4px 9px', background: '#eff6ff', border: '1px solid #93c5fd', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '3px', fontSize: '0.75rem', fontWeight: 700, color: '#1d4ed8' }}>
                  <Link2 size={12} /> Link Cell / Text
                </button>

                <span style={{ width: '1px', height: '16px', background: '#cbd5e1', margin: '0 4px' }} />

                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={handleDeleteTable}
                  title="Delete entire table"
                  style={{ padding: '4px 10px', background: '#fee2e2', border: '1px solid #fca5a5', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.75rem', fontWeight: 700, color: '#b91c1c' }}>
                  <Trash2 size={12} /> Delete Table
                </button>
                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={handleAutoLinkChannels}
                  title="Auto-Link Official Telegram & WhatsApp Channels in Table"
                  style={{ padding: '4px 10px', background: '#eff6ff', border: '1px solid #93c5fd', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.75rem', fontWeight: 700, color: '#1d4ed8' }}>
                  <Sparkles size={12} style={{ color: '#2563eb' }} /> Auto Social Links
                </button>
              </div>
            </div>

            {/* Row 2: Table Colors & Header Styling Bar */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px'
            }}>
              {/* Header Style Presets */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#334155' }}>Header Presets:</span>
                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => applyHeaderTheme('#ff0080', '#ffffff')}
                  title="Apply Sarkari Pink Header Theme"
                  style={{ padding: '3px 8px', background: '#ff0080', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.72rem', fontWeight: 700 }}>
                  Pink
                </button>
                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => applyHeaderTheme('#047857', '#ffffff')}
                  title="Apply Emerald Green Header Theme"
                  style={{ padding: '3px 8px', background: '#047857', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.72rem', fontWeight: 700 }}>
                  Green
                </button>
                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => applyHeaderTheme('#0d47a1', '#ffffff')}
                  title="Apply Navy Blue Header Theme"
                  style={{ padding: '3px 8px', background: '#0d47a1', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.72rem', fontWeight: 700 }}>
                  Navy
                </button>
                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => applyHeaderTheme('#b91c1c', '#ffffff')}
                  title="Apply Red Header Theme"
                  style={{ padding: '3px 8px', background: '#b91c1c', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.72rem', fontWeight: 700 }}>
                  Red
                </button>
                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => applyHeaderTheme('#1e293b', '#ffffff')}
                  title="Apply Dark Slate Header Theme"
                  style={{ padding: '3px 8px', background: '#1e293b', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '0.72rem', fontWeight: 700 }}>
                  Dark
                </button>
                <button
                  type="button"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => applyHeaderTheme('#f1f5f9', '#0f172a')}
                  title="Apply Light Grey Header Theme"
                  style={{ padding: '3px 8px', background: '#e2e8f0', color: '#0f172a', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer', fontSize: '0.72rem', fontWeight: 700 }}>
                  Grey
                </button>
              </div>

              {/* Cell / Row Background & Text Color Pickers */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {/* Cell / Row Background Controls */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '3px', padding: '2px 6px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px' }}>
                  <Highlighter size={13} style={{ color: '#d97706' }} />
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#334155', marginRight: '2px' }}>Cell Bg:</span>
                  {[
                    { color: '#ff0080', label: 'Pink' },
                    { color: '#047857', label: 'Green' },
                    { color: '#0d47a1', label: 'Navy' },
                    { color: '#b91c1c', label: 'Red' },
                    { color: '#fef08a', label: 'Yellow' },
                    { color: '#ffffff', label: 'White', border: true },
                  ].map(swatch => (
                    <button
                      key={swatch.color}
                      type="button"
                      onMouseDown={e => {
                        e.preventDefault();
                        setHighlightColor(swatch.color);
                        applyBackgroundColor(swatch.color, false);
                      }}
                      title={`Cell Bg: ${swatch.label}`}
                      style={{
                        width: '16px',
                        height: '16px',
                        borderRadius: '3px',
                        background: swatch.color,
                        border: swatch.border ? '1px solid #94a3b8' : '1px solid rgba(0,0,0,0.15)',
                        cursor: 'pointer',
                        padding: 0
                      }}
                    />
                  ))}
                  <input
                    type="color"
                    value={highlightColor}
                    onMouseDown={saveSelection}
                    onInput={(e) => {
                      setHighlightColor(e.target.value);
                      applyBackgroundColor(e.target.value, false);
                    }}
                    onChange={(e) => {
                      setHighlightColor(e.target.value);
                      applyBackgroundColor(e.target.value, false);
                    }}
                    style={{
                      width: '18px',
                      height: '18px',
                      padding: 0,
                      border: '1px solid #94a3b8',
                      borderRadius: '3px',
                      background: 'transparent',
                      cursor: 'pointer'
                    }}
                    title="Custom Cell Background Color"
                  />
                  <button
                    type="button"
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => applyBackgroundColor(highlightColor, true)}
                    title="Apply current background color to the entire active row"
                    style={{
                      marginLeft: '4px',
                      padding: '2px 6px',
                      background: '#f1f5f9',
                      border: '1px solid #cbd5e1',
                      borderRadius: '3px',
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      color: '#0f172a',
                      cursor: 'pointer'
                    }}>
                    Row Bg
                  </button>
                </div>

                {/* Cell Text Color Controls */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '3px', padding: '2px 6px', background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px' }}>
                  <Palette size={13} style={{ color: '#2563eb' }} />
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#334155', marginRight: '2px' }}>Cell Text:</span>
                  {[
                    { color: '#ffffff', label: 'White', border: true },
                    { color: '#000000', label: 'Black' },
                    { color: '#dc2626', label: 'Red' },
                    { color: '#047857', label: 'Green' },
                    { color: '#0d47a1', label: 'Blue' },
                  ].map(swatch => (
                    <button
                      key={swatch.color}
                      type="button"
                      onMouseDown={e => {
                        e.preventDefault();
                        setTextColor(swatch.color);
                        applyTextColor(swatch.color);
                      }}
                      title={`Text Color: ${swatch.label}`}
                      style={{
                        width: '16px',
                        height: '16px',
                        borderRadius: '3px',
                        background: swatch.color,
                        border: swatch.border ? '1px solid #94a3b8' : '1px solid rgba(0,0,0,0.15)',
                        cursor: 'pointer',
                        padding: 0
                      }}
                    />
                  ))}
                  <input
                    type="color"
                    value={textColor}
                    onMouseDown={saveSelection}
                    onInput={(e) => {
                      setTextColor(e.target.value);
                      applyTextColor(e.target.value);
                    }}
                    onChange={(e) => {
                      setTextColor(e.target.value);
                      applyTextColor(e.target.value);
                    }}
                    style={{
                      width: '18px',
                      height: '18px',
                      padding: 0,
                      border: '1px solid #94a3b8',
                      borderRadius: '3px',
                      background: 'transparent',
                      cursor: 'pointer'
                    }}
                    title="Custom Text Color"
                  />
                </div>
              </div>
            </div>
          </div>
          </div> {/* End Sticky Toolbar Container */}

          {/* Paper Canvas Preview Area */}
          <div style={{
            background: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '0 0 8px 8px',
            borderTop: '1px solid #e2e8f0',
            boxShadow: '0 4px 12px rgba(0,0,0,0.05)',
            padding: '24px',
            minHeight: '520px',
            overflowY: 'auto'
          }}>
            {/* Centered Red Underlined Post Title Preview */}
            <h2 style={{
              color: '#c0392b',
              textAlign: 'center',
              fontWeight: 800,
              fontSize: '1.25rem',
              textDecoration: 'underline',
              letterSpacing: '0.4px',
              textTransform: 'uppercase',
              margin: '0 0 20px 0'
            }}>
              {form.title.trim() ? form.title.toUpperCase() : 'POST TITLE PREVIEW'}
            </h2>

            {/* Visual contentEditable Area */}
            <div
              ref={visualEditorRef}
              contentEditable={true}
              onFocus={() => {
                isVisualFocusedRef.current = true;
                updateActiveTableInfo();
              }}
              onBlur={() => {
                isVisualFocusedRef.current = false;
                if (visualEditorRef.current) {
                  const original = visualEditorRef.current.innerHTML;
                  const sanitized = autoLinkSocialChannels(original);
                  if (sanitized !== original) {
                    visualEditorRef.current.innerHTML = sanitized;
                  }
                  const sanitizedPrevLinks = sanitizeMetaRecord(form.importantLinks);
                  const quickUrls = extractQuickUrlsFromContent(sanitized, sanitizedPrevLinks);
                  setForm(prev => ({
                    ...prev,
                    content: sanitized,
                    applyUrl: prev.applyUrl || quickUrls.applyUrl,
                    notificationUrl: prev.notificationUrl || quickUrls.notificationUrl,
                    officialUrl: prev.officialUrl || quickUrls.officialUrl,
                    importantLinks: sanitizeMetaRecord({
                      ...sanitizeMetaRecord(prev.importantLinks),
                      ...quickUrls.links,
                      'Join Telegram Channel': CAREER_DIARY_TELEGRAM,
                      'Join WhatsApp Channel': CAREER_DIARY_WHATSAPP
                    })
                  }));
                }
              }}
              onPaste={() => {
                setTimeout(() => {
                  if (visualEditorRef.current) {
                    const original = visualEditorRef.current.innerHTML;
                    const sanitized = autoLinkSocialChannels(original);
                    if (sanitized !== original) {
                      visualEditorRef.current.innerHTML = sanitized;
                    }
                    const sanitizedPrevLinks = sanitizeMetaRecord(form.importantLinks);
                    const quickUrls = extractQuickUrlsFromContent(sanitized, sanitizedPrevLinks);
                    setForm(prev => ({
                      ...prev,
                      content: sanitized,
                      applyUrl: prev.applyUrl || quickUrls.applyUrl,
                      notificationUrl: prev.notificationUrl || quickUrls.notificationUrl,
                      officialUrl: prev.officialUrl || quickUrls.officialUrl,
                      importantLinks: sanitizeMetaRecord({
                        ...sanitizeMetaRecord(prev.importantLinks),
                        ...quickUrls.links,
                        'Join Telegram Channel': CAREER_DIARY_TELEGRAM,
                        'Join WhatsApp Channel': CAREER_DIARY_WHATSAPP
                      })
                    }));
                    showToast('🔗 Content pasted: Social & Direct Quick URLs auto-imported!', 'info');
                  }
                }, 100);
              }}
              onInput={handleVisualInput}
              onClick={(e) => {
                updateActiveTableInfo();
                saveSelection();
                // Smart auto-fill for 2-column links tables when clicking 2nd column
                const target = e.target;
                const td = target.closest ? target.closest('td') : null;
                if (td && td.parentElement) {
                  const tr = td.parentElement;
                  const table = tr.closest ? tr.closest('table') : null;
                  if (table && tr.cells.length === 2 && tr.cells[1] === td) {
                    const tableText = (table.textContent || '').toLowerCase();
                    const isLinksTable = tableText.includes('important link') || 
                                         tableText.includes('useful link') || 
                                         tableText.includes('some useful') || 
                                         tableText.includes('click here');
                    const col1Text = tr.cells[0].textContent.trim();
                    const col2Text = td.textContent.trim();
                    if (isLinksTable && col1Text && (!col2Text || col2Text === '\u00a0' || col2Text === '&nbsp;') && !td.querySelector('a')) {
                      td.style.textAlign = 'center';
                      td.innerHTML = '<a href="https://" target="_blank" rel="noopener noreferrer" style="color: #0000ff; font-weight: bold; text-decoration: underline;">Click Here</a>';
                      const updated = visualEditorRef.current?.innerHTML;
                      if (updated) setForm(prev => ({ ...prev, content: updated }));
                    }
                  }
                }
              }}
              onKeyUp={() => {
                updateActiveTableInfo();
                saveSelection();
              }}
              onMouseUp={() => {
                updateActiveTableInfo();
                saveSelection();
              }}
              onKeyDown={handleEditorKeyDown}
              className="sr-rich-html-content"
              style={{
                minHeight: '440px',
                outline: 'none',
                lineHeight: 1.6,
                color: '#1e293b'
              }}
            />

            {/* Live FAQ Bottom Image Preview in Editor */}
            {(form.faqImage || form.postImage) && (
              <div style={{ marginTop: '24px', borderTop: '2px dashed #bbf7d0', paddingTop: '16px', textAlign: 'center' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#16a34a', textTransform: 'uppercase', marginBottom: '8px' }}>
                  📍 Live Preview: FAQ Bottom Banner (Appears below FAQ on Website)
                </div>
                <div style={{
                  display: 'inline-block',
                  border: '2px solid #55a845',
                  padding: '4px',
                  backgroundColor: '#ffffff',
                  borderRadius: '4px',
                  maxWidth: '100%',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.06)'
                }}>
                  <img
                    src={form.faqImage || form.postImage}
                    alt="FAQ Bottom Banner"
                    style={{
                      maxWidth: '100%',
                      maxHeight: '320px',
                      height: 'auto',
                      display: 'block',
                      margin: '0 auto',
                      borderRadius: '2px'
                    }}
                  />
                  <div style={{
                    color: '#2e7d32',
                    fontWeight: 700,
                    fontSize: '0.9rem',
                    padding: '4px 0 2px 0',
                    textAlign: 'center',
                    fontFamily: 'Outfit, sans-serif'
                  }}>
                    CareerDiary.in
                  </div>
                </div>
                {form.faqImageLink && (
                  <div style={{ marginTop: '6px' }}>
                    <span style={{ color: '#0000ff', fontWeight: 700, fontSize: '0.88rem' }}>
                      {form.faqImageCaption || 'Click Here for More Details'}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

        </div>

      </div>

      {/* Bottom Action Bar */}
      <div style={{
        marginTop: '24px',
        padding: '16px 20px',
        background: '#ffffff',
        borderRadius: '12px',
        border: '1px solid #cbd5e1',
        boxShadow: '0 4px 12px rgba(0,0,0,0.05)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '12px'
      }}>
        <div style={{ fontSize: '0.85rem', color: '#64748b' }}>
          {editingJobId ? (
            <span>Editing post: <strong style={{ color: '#1e293b' }}>{form.title || editingJobId}</strong></span>
          ) : (
            <span>You can save as a private <strong>Draft</strong> anytime or <strong>Publish LIVE</strong> immediately.</span>
          )}
        </div>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={isSavingJob}
            onClick={() => {
              setEditingJobId(null);
              setForm({ ...EMPTY_FORM });
              setIsCustomBadge(false);
              setActiveSection('dashboard');
            }}
            style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '9px 18px', borderRadius: '8px', cursor: isSavingJob ? 'not-allowed' : 'pointer', opacity: isSavingJob ? 0.65 : 1, fontSize: '0.88rem' }}
          >
            <X size={15} /> Cancel
          </button>
          <button
            type="button"
            disabled={isSavingJob}
            onClick={handleSaveDraft}
            style={{
              background: '#f59e0b',
              color: '#ffffff',
              border: 'none',
              borderRadius: '8px',
              padding: '9px 20px',
              fontWeight: 700,
              cursor: isSavingJob ? 'not-allowed' : 'pointer',
              opacity: isSavingJob ? 0.7 : 1,
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '0.9rem',
              boxShadow: '0 2px 6px rgba(245, 158, 11, 0.3)'
            }}
          >
            <Save size={15} /> {isSavingJob ? 'Saving...' : 'Save Draft'}
          </button>
          <button
            type="button"
            disabled={isSavingJob}
            onClick={handlePublish}
            style={{
              background: editingJobId ? '#2563eb' : '#10b981',
              color: '#ffffff',
              border: 'none',
              borderRadius: '8px',
              padding: '9px 22px',
              fontWeight: 700,
              cursor: isSavingJob ? 'not-allowed' : 'pointer',
              opacity: isSavingJob ? 0.7 : 1,
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '0.9rem',
              boxShadow: editingJobId ? '0 2px 6px rgba(37, 99, 235, 0.3)' : '0 2px 6px rgba(16, 185, 129, 0.3)'
            }}
          >
            <UploadCloud size={16} /> {isSavingJob ? 'Saving...' : (editingJobId ? 'Update Post' : 'Publish Post')}
          </button>
        </div>
      </div>
    </div>
  );

  // ── Breaking News Management Section (Matching Screenshots 2 & 4) ──
  // ── Breaking News Management Section (Matching Screenshots 2 & 4) ──
  const handleEditNews = (newsItem) => {
    setEditingNews(newsItem);
    setNewsForm({
      category: newsItem.category || 'Latest Job',
      message: newsItem.message || '',
      link: newsItem.link || '',
      expiry: newsItem.expiry || '',
      priority: newsItem.priority ?? 0,
      active: newsItem.active !== false
    });
    setShowNewsForm(true);
  };

  const handleSaveNewsSubmit = (e) => {
    e.preventDefault();
    if (!newsForm.message.trim()) {
      showToast('Please enter breaking news message', 'error');
      return;
    }
    let updated;
    if (editingNews) {
      updated = localBreakingNews.map(n => n.id === editingNews.id ? {
        ...n,
        ...newsForm,
        priority: Number(newsForm.priority) || 0
      } : n);
      showToast('Breaking news alert updated!', 'success');
    } else {
      const newAlert = {
        id: 'news_' + Date.now(),
        ...newsForm,
        priority: Number(newsForm.priority) || 0
      };
      updated = [newAlert, ...localBreakingNews];
      showToast('Breaking news alert created!', 'success');
    }
    setLocalBreakingNews(updated);
    if (onSaveBreakingNews) onSaveBreakingNews(updated);
    try {
      localStorage.setItem('career_diary_breaking_news', JSON.stringify(updated));
    } catch (err) {}
    setShowNewsForm(false);
    setEditingNews(null);
    setNewsForm({ category: 'Latest Job', message: '', link: '', expiry: '', priority: 0, active: true });
  };

  const handleToggleNewsStatus = (newsId, jobId) => {
    const targetJobId = jobId || (newsId && newsId.startsWith('job-news-') ? newsId.replace('job-news-', '') : null);
    if (targetJobId) {
      const targetJob = jobs.find(j => j.id === targetJobId);
      if (targetJob) {
        const updatedJob = { ...targetJob, isBreakingNews: !targetJob.isBreakingNews, updatedAt: new Date().toISOString() };
        onAddJob(updatedJob);
      }
    }
    const updated = localBreakingNews.map(n => (n.id === newsId || n.jobId === targetJobId) ? { ...n, active: !n.active } : n);
    setLocalBreakingNews(updated);
    if (onSaveBreakingNews) onSaveBreakingNews(updated);
    try {
      localStorage.setItem('career_diary_breaking_news', JSON.stringify(updated));
    } catch (err) {}
    showToast(`Alert status updated`, 'info');
  };

  const handleDeleteNews = (newsId, jobId) => {
    openDeleteConfirm({
      title: 'ब्रेकिंग न्यूज़ अलर्ट हटाएं?',
      itemName: 'Breaking News Alert',
      warningText: 'यह ब्रेकिंग न्यूज़ अलर्ट हटा दिया जाएगा।',
      onConfirm: async () => {
        const targetJobId = jobId || (newsId && newsId.startsWith('job-news-') ? newsId.replace('job-news-', '') : null);
        if (targetJobId) {
          const targetJob = jobs.find(j => j.id === targetJobId);
          if (targetJob) {
            const updatedJob = { ...targetJob, isBreakingNews: false, updatedAt: new Date().toISOString() };
            onAddJob(updatedJob);
          }
        }
        const updated = localBreakingNews.filter(n => n.id !== newsId && n.jobId !== targetJobId);
        setLocalBreakingNews(updated);
        if (onSaveBreakingNews) onSaveBreakingNews(updated);
        try {
          localStorage.setItem('career_diary_breaking_news', JSON.stringify(updated));
        } catch (err) {}
        showToast('Breaking news alert deleted', 'info');
      }
    });
  };

  const renderBreakingNews = () => {
    // Combine manual breaking news alerts with any posts that have isBreakingNews: true
    const jobsWithBreaking = (jobs || [])
      .filter(j => Boolean(j.isBreakingNews) && j.status !== 'Draft')
      .map(j => ({
        id: `job-news-${j.id}`,
        jobId: j.id,
        category: j.category || 'Latest Job',
        message: j.title,
        link: getJobUrl(j),
        priority: 1,
        expiry: j.lastDate || '',
        active: true,
        isFromPost: true,
        source: 'Post Checkbox'
      }));

    const manualIds = new Set(localBreakingNews.map(n => n.jobId || n.id));
    const manualMessages = new Set(localBreakingNews.map(n => (n.message || '').trim().toLowerCase()));

    const missingFromManual = jobsWithBreaking.filter(
      item => !manualIds.has(item.jobId) && !manualIds.has(item.id) && !manualMessages.has(item.message.trim().toLowerCase())
    );

    const allBreakingNews = [...missingFromManual, ...localBreakingNews];
    const activeNewsList = allBreakingNews.filter(n => n.active !== false);

    return (
      <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
        {/* Header matching Screenshot 2 & 4 */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Megaphone size={26} style={{ color: '#dc2626' }} />
              <h1 style={{ fontFamily: 'Outfit, Plus Jakarta Sans, sans-serif', fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', margin: 0, letterSpacing: '-0.02em' }}>
                Manage Breaking News
              </h1>
            </div>
            <p style={{ margin: '6px 0 0', fontSize: '0.9rem', color: '#64748b', fontWeight: 500 }}>
              Urgent ticker alerts shown at the top of the client application
            </p>
          </div>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              onClick={() => {
                if (showNewsForm && !editingNews) {
                  setShowNewsForm(false);
                } else {
                  setEditingNews(null);
                  setNewsForm({
                    category: 'Latest Job',
                    message: '',
                    link: '',
                    expiry: '',
                    priority: 0,
                    active: true
                  });
                  setShowNewsForm(true);
                }
              }}
              style={{
                background: '#dc2626',
                color: '#ffffff',
                border: 'none',
                borderRadius: '8px',
                padding: '10px 22px',
                fontWeight: 600,
                fontSize: '0.92rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 2px 4px rgba(220, 38, 38, 0.25)',
                transition: 'all 0.15s ease'
              }}
            >
              <Plus size={16} /> Add News Alert
            </button>
          </div>
        </div>

        {/* Live Preview Banner (Matching Screenshot 2 & 4) */}
        <div style={{
          background: '#000000',
          borderRadius: '8px',
          padding: '8px 16px',
          marginBottom: '24px',
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          overflow: 'hidden',
          boxShadow: '0 2px 6px rgba(0,0,0,0.15)'
        }}>
          <span style={{
            background: '#dc2626',
            color: '#ffffff',
            fontWeight: 800,
            fontSize: '0.72rem',
            padding: '3px 10px',
            borderRadius: '4px',
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            flexShrink: 0
          }}>
            BREAKING NEWS
          </span>
          <div style={{ color: '#ffffff', fontSize: '0.85rem', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {activeNewsList.length > 0 ? (
              activeNewsList.map((n, i) => (
                <span key={n.id || i} style={{ marginRight: '24px' }}>
                  {i === 0 ? '▶ ' : '   ✦   '}
                  {n.category && (
                    <span style={{
                      color: n.category === 'Result' ? '#4ade80' : n.category === 'Admit Card' ? '#60a5fa' : n.category === 'Admission' ? '#c084fc' : '#fbbf24',
                      fontWeight: 800,
                      fontSize: '0.75rem',
                      marginRight: '6px',
                      textTransform: 'uppercase'
                    }}>
                      [{n.category}]
                    </span>
                  )}
                  {n.message}
                </span>
              ))
            ) : (
              <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>No active breaking news alerts currently displayed.</span>
            )}
          </div>
        </div>

        {/* Add/Edit News Form Card (Matching Screenshot 4) */}
        {showNewsForm && (
          <div style={{
            background: '#ffffff',
            borderRadius: '14px',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05), 0 1px 2px rgba(0,0,0,0.03)',
            border: '1px solid #cbd5e1',
            padding: '24px',
            marginBottom: '24px'
          }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0f172a', margin: '0 0 16px 0', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Plus size={18} style={{ color: '#dc2626' }} /> {editingNews ? 'Edit News Alert' : 'Add New Alert'}
            </h3>
            <form onSubmit={handleSaveNewsSubmit}>
              {/* Row 1: Category & Message */}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 3fr', gap: '14px', marginBottom: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: '6px' }}>
                    CATEGORY
                  </label>
                  <select
                    value={newsForm.category || 'Latest Job'}
                    onChange={(e) => setNewsForm(prev => ({ ...prev, category: e.target.value }))}
                    style={{ width: '100%', padding: '10px 14px', border: '1px solid #cbd5e1', borderRadius: '8px', fontSize: '0.9rem', background: '#ffffff' }}
                  >
                    <option value="Result">Result</option>
                    <option value="Admit Card">Admit Card</option>
                    <option value="Latest Job">Latest Job</option>
                    <option value="Admission">Admission</option>
                    <option value="General">General / Alert</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: '6px' }}>
                    NEWS TEXT
                  </label>
                  <input
                    type="text"
                    placeholder="Enter the breaking news message..."
                    value={newsForm.message}
                    onChange={(e) => setNewsForm(prev => ({ ...prev, message: e.target.value }))}
                    required
                    style={{ width: '100%', padding: '10px 14px', border: '1px solid #cbd5e1', borderRadius: '8px', fontSize: '0.9rem' }}
                  />
                </div>
              </div>

              {/* Row 2: Action Link & Expiry Date */}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '14px', marginBottom: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: '6px' }}>
                    ACTION LINK (OPTIONAL)
                  </label>
                  <div style={{ position: 'relative' }}>
                    <LinkIcon size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                    <input
                      type="text"
                      placeholder="https://... or /post-slug"
                      value={newsForm.link}
                      onChange={(e) => setNewsForm(prev => ({ ...prev, link: e.target.value }))}
                      style={{ width: '100%', padding: '10px 14px 10px 36px', border: '1px solid #cbd5e1', borderRadius: '8px', fontSize: '0.9rem' }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: '6px' }}>
                    EXPIRY DATE (OPTIONAL)
                  </label>
                  <div style={{ position: 'relative' }}>
                    <Calendar size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                    <input
                      type="text"
                      placeholder="dd/mm/yyyy, --:-- --"
                      value={newsForm.expiry}
                      onChange={(e) => setNewsForm(prev => ({ ...prev, expiry: e.target.value }))}
                      style={{ width: '100%', padding: '10px 14px 10px 36px', border: '1px solid #cbd5e1', borderRadius: '8px', fontSize: '0.9rem' }}
                    />
                  </div>
                </div>
              </div>

              {/* Row 3: Priority & Initially Active */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '24px', marginBottom: '20px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                    PRIORITY:
                  </label>
                  <input
                    type="number"
                    value={newsForm.priority}
                    onChange={(e) => setNewsForm(prev => ({ ...prev, priority: e.target.value }))}
                    style={{ width: '70px', padding: '6px 10px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem', textAlign: 'center' }}
                  />
                </div>

                <div
                  onClick={() => setNewsForm(prev => ({ ...prev, active: !prev.active }))}
                  style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', userSelect: 'none' }}
                >
                  <div style={{
                    width: '36px',
                    height: '20px',
                    borderRadius: '10px',
                    background: newsForm.active ? '#10b981' : '#cbd5e1',
                    position: 'relative',
                    transition: 'background 0.2s ease'
                  }}>
                    <div style={{
                      width: '16px',
                      height: '16px',
                      borderRadius: '50%',
                      background: '#ffffff',
                      position: 'absolute',
                      top: '2px',
                      left: '2px',
                      transform: newsForm.active ? 'translateX(16px)' : 'translateX(0)',
                      transition: 'transform 0.2s ease',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.2)'
                    }} />
                  </div>
                  <span style={{ fontSize: '0.88rem', fontWeight: 700, color: newsForm.active ? '#047857' : '#64748b' }}>
                    {newsForm.active ? 'Initially Active' : 'Inactive'}
                  </span>
                </div>
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  type="submit"
                  style={{
                    background: '#dc2626',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '6px',
                    padding: '9px 22px',
                    fontWeight: 700,
                    fontSize: '0.88rem',
                    cursor: 'pointer'
                  }}
                >
                  Save News
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowNewsForm(false);
                    setEditingNews(null);
                  }}
                  style={{
                    background: '#f1f5f9',
                    color: '#475569',
                    border: '1px solid #cbd5e1',
                    borderRadius: '6px',
                    padding: '9px 20px',
                    fontWeight: 600,
                    fontSize: '0.88rem',
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Breaking News Table Card (Matching Screenshot 2 & 4) */}
        <div style={{
          background: '#ffffff',
          borderRadius: '14px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05), 0 1px 2px rgba(0,0,0,0.03)',
          border: '1px solid #cbd5e1',
          overflow: 'hidden'
        }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #cbd5e1' }}>
                <th style={{ padding: '14px 12px', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', width: '45px', textAlign: 'center' }}>
                  #
                </th>
                <th style={{ padding: '14px 20px', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', width: '10%' }}>
                  STATUS
                </th>
                <th style={{ padding: '14px 20px', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', width: '50%' }}>
                  NEWS MESSAGE
                </th>
                <th style={{ padding: '14px 16px', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', width: '10%', textAlign: 'center' }}>
                  PRIORITY
                </th>
                <th style={{ padding: '14px 20px', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', width: '15%' }}>
                  EXPIRY
                </th>
                <th style={{ padding: '14px 20px', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em', width: '10%', textAlign: 'center' }}>
                  ACTIONS
                </th>
              </tr>
            </thead>
            <tbody>
              {allBreakingNews.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '40px 20px', textAlign: 'center', color: '#94a3b8' }}>
                    No breaking news alerts added yet. Click &quot;+ Add News Alert&quot; above or check &quot;Show in Breaking News&quot; when publishing a post.
                  </td>
                </tr>
              ) : (
                allBreakingNews.map((item, idx) => (
                  <tr key={item.id || idx} style={{ borderBottom: idx === allBreakingNews.length - 1 ? 'none' : '1px solid #f1f5f9' }}>
                    {/* INDEX */}
                    <td style={{ padding: '16px 12px', textAlign: 'center', fontWeight: 700, color: '#94a3b8', fontSize: '0.85rem', verticalAlign: 'middle' }}>
                      {idx + 1}
                    </td>
                    {/* Status Toggle Switch */}
                    <td style={{ padding: '16px 20px', verticalAlign: 'middle' }}>
                      <div
                        onClick={() => handleToggleNewsStatus(item.id, item.jobId)}
                        title={`Click to ${item.active ? 'Deactivate' : 'Activate'}`}
                        style={{
                          width: '36px',
                          height: '20px',
                          borderRadius: '10px',
                          background: item.active ? '#10b981' : '#cbd5e1',
                          position: 'relative',
                          cursor: 'pointer',
                          transition: 'background 0.2s ease'
                        }}
                      >
                        <div style={{
                          width: '16px',
                          height: '16px',
                          borderRadius: '50%',
                          background: '#ffffff',
                          position: 'absolute',
                          top: '2px',
                          left: '2px',
                          transform: item.active ? 'translateX(16px)' : 'translateX(0)',
                          transition: 'transform 0.2s ease',
                          boxShadow: '0 1px 3px rgba(0,0,0,0.2)'
                        }} />
                      </div>
                    </td>

                    {/* News Message + Category Tag + Link */}
                    <td style={{ padding: '16px 20px', verticalAlign: 'middle' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', flexWrap: 'wrap' }}>
                        {item.category && (
                          <span style={{
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '4px',
                            background: item.category === 'Result' ? '#dcfce7' : item.category === 'Admit Card' ? '#eff6ff' : item.category === 'Admission' ? '#f5f3ff' : '#fef3c7',
                            color: item.category === 'Result' ? '#166534' : item.category === 'Admit Card' ? '#1d4ed8' : item.category === 'Admission' ? '#6b21a8' : '#b45309',
                            border: '1px solid currentColor',
                            textTransform: 'uppercase'
                          }}>
                            {item.category}
                          </span>
                        )}
                        {item.isFromPost && (
                          <span style={{
                            fontSize: '0.68rem',
                            fontWeight: 700,
                            padding: '2px 6px',
                            borderRadius: '4px',
                            background: '#fee2e2',
                            color: '#b91c1c',
                            border: '1px solid #fca5a5',
                            textTransform: 'uppercase'
                          }}>
                            From Post
                          </span>
                        )}
                        <span style={{ fontWeight: 700, fontSize: '0.92rem', color: '#0f172a', lineHeight: 1.4 }}>
                          {item.message}
                        </span>
                      </div>
                      {item.link && (
                        <a
                          href={item.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '0.78rem', color: '#2563eb', marginTop: '2px', textDecoration: 'none' }}
                        >
                          <LinkIcon size={12} /> {item.link}
                        </a>
                      )}
                    </td>

                    {/* Priority */}
                    <td style={{ padding: '16px 16px', textAlign: 'center', verticalAlign: 'middle', fontWeight: 700, fontSize: '0.9rem', color: '#0f172a' }}>
                      {item.priority ?? 0}
                    </td>

                    {/* Expiry */}
                    <td style={{ padding: '16px 20px', verticalAlign: 'middle', fontSize: '0.82rem', color: '#64748b' }}>
                      {item.expiry || 'None'}
                    </td>

                    {/* Actions */}
                    <td style={{ padding: '16px 20px', textAlign: 'center', verticalAlign: 'middle' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                        <button
                          onClick={() => {
                            if (item.isFromPost && item.jobId) {
                              const job = jobs.find(j => j.id === item.jobId);
                              if (job) handleDirectEditPost(job);
                              else handleEditNews(item);
                            } else {
                              handleEditNews(item);
                            }
                          }}
                          title={item.isFromPost ? "Edit Linked Post" : "Edit News Alert"}
                          style={{
                            width: '32px', height: '32px', borderRadius: '6px',
                            background: '#eff6ff', border: '1px solid #bfdbfe',
                            color: '#2563eb', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                            cursor: 'pointer'
                          }}
                        >
                          <Edit3 size={15} />
                        </button>
                        <button
                          onClick={() => handleDeleteNews(item.id, item.jobId)}
                          title="Delete News Alert"
                          style={{
                            width: '32px', height: '32px', borderRadius: '6px',
                            background: '#fee2e2', border: '1px solid #fecaca',
                            color: '#ef4444', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                            cursor: 'pointer'
                          }}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  // ── Render Latest Updates Section ─────────────────────────
  const renderLatestUpdates = () => {
    const explicitLatest = jobs.filter(j => Boolean(j.isLatestUpdate || j.isLatest));
    const latestList = explicitLatest.length > 0
      ? explicitLatest
      : jobs.filter(j => j.status !== 'Draft' && !j.title?.toLowerCase().includes('top online form')).slice(0, 10);
    const sortedLatest = [...latestList].sort((a, b) => (a.latestOrder ?? 0) - (b.latestOrder ?? 0));

    const searchFilteredJobs = jobs.filter(j => {
      if (!latestSearchQuery) return true;
      const q = latestSearchQuery.toLowerCase();
      return (
        j.title?.toLowerCase().includes(q) ||
        j.category?.toLowerCase().includes(q) ||
        j.id?.toLowerCase().includes(q)
      );
    });

    return (
      <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
        {/* Header Title Card */}
        <div style={{
          background: '#ffffff',
          borderRadius: '14px',
          padding: isMobile ? '16px' : '24px 28px',
          marginBottom: '20px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
          border: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px'
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ background: '#fef3c7', padding: '8px', borderRadius: '10px', display: 'flex', alignItems: 'center' }}>
                <Bell size={22} style={{ color: '#d97706' }} />
              </div>
              <div>
                <h1 style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.5rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                  Latest Updates Manager (लेटेस्ट अपडेट)
                </h1>
                <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b', fontWeight: 500 }}>
                  Manage and edit posts featured in the top header scrolling ticker bar on Career Diary.
                </p>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{
              background: '#ecfdf5',
              color: '#047857',
              border: '1px solid #a7f3d0',
              borderRadius: '20px',
              padding: '6px 14px',
              fontSize: '0.82rem',
              fontWeight: 700
            }}>
              ✦ {sortedLatest.length} Active Ticker Posts
            </span>
          </div>
        </div>

        {/* Live Preview Ticker Bar */}
        <div style={{
          background: '#1e293b',
          borderRadius: '12px',
          padding: '12px 18px',
          marginBottom: '24px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
          display: 'flex',
          alignItems: 'center',
          gap: '14px',
          overflow: 'hidden'
        }}>
          <div style={{
            background: '#3b82f6',
            color: '#ffffff',
            fontWeight: 800,
            fontSize: '0.72rem',
            padding: '4px 10px',
            borderRadius: '6px',
            letterSpacing: '0.05em',
            textTransform: 'uppercase',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            flexShrink: 0
          }}>
            <Bell size={13} /> LATEST UPDATE TICKER PREVIEW
          </div>
          <div style={{ flex: 1, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', color: '#f8fafc', fontSize: '0.85rem', fontWeight: 600 }}>
            {sortedLatest.length > 0 ? (
              sortedLatest.map((job, idx) => (
                <span key={job.id} style={{ marginRight: '24px' }}>
                  <span style={{ color: '#fbbf24', marginRight: '6px' }}>✦</span>
                  <span>{job.title}</span>
                </span>
              ))
            ) : (
              <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>
                No posts manually flagged as Latest Update. Showing top published jobs as default fallback.
              </span>
            )}
          </div>
        </div>

        {/* Section 1: Add Custom Ticker Item / Quick Link Card */}
        <div style={{
          background: '#ffffff',
          borderRadius: '14px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
          border: '1px solid #cbd5e1',
          padding: '20px 24px',
          marginBottom: '24px'
        }}>
          <h3 style={{ margin: '0 0 14px 0', fontSize: '1rem', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Plus size={18} style={{ color: '#d97706' }} /> Add Custom Ticker Item / Quick Link (✦)
          </h3>
          <form onSubmit={handleAddCustomTickerItem} style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '2fr 2fr 1fr auto', gap: '12px', alignItems: 'end' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: '4px' }}>TICKER TITLE *</label>
              <input
                type="text"
                placeholder="e.g. SSC CPO SI CAPF Recruitment 2026"
                value={customTickerTitle}
                onChange={(e) => setCustomTickerTitle(e.target.value)}
                required
                style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: '4px' }}>TARGET LINK / URL (OPTIONAL)</label>
              <input
                type="text"
                placeholder="e.g. https://careerdiary.in/2026-ssc-cpo-si-sep26 or /slug"
                value={customTickerLink}
                onChange={(e) => setCustomTickerLink(e.target.value)}
                style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: '4px' }}>CATEGORY</label>
              <select
                value={customTickerCategory}
                onChange={(e) => setCustomTickerCategory(e.target.value)}
                style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem', background: '#fff' }}
              >
                <option value="LATEST JOB">LATEST JOB</option>
                <option value="ADMIT CARD">ADMIT CARD</option>
                <option value="RESULT">RESULT</option>
                <option value="ANSWER KEY">ANSWER KEY</option>
                <option value="RESULT & ANSWER KEY">RESULT & ANSWER KEY</option>
                <option value="ADMISSION">ADMISSION</option>
                <option value="SYLLABUS">SYLLABUS</option>
              </select>
            </div>

            <button
              type="submit"
              style={{
                background: '#d97706',
                color: '#ffffff',
                border: 'none',
                borderRadius: '6px',
                padding: '9px 18px',
                fontWeight: 700,
                fontSize: '0.85rem',
                cursor: 'pointer',
                whiteSpace: 'nowrap'
              }}
            >
              + Add Ticker Item
            </button>
          </form>
        </div>

        {/* Section 2: Currently Featured Latest Update Posts Table */}
        <div style={{
          background: '#ffffff',
          borderRadius: '14px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
          border: '1px solid #cbd5e1',
          marginBottom: '28px',
          overflow: 'hidden'
        }}>
          <div style={{ padding: '16px 20px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Bell size={18} style={{ color: '#2563eb' }} />
              Active Ticker Posts ({sortedLatest.length})
            </h3>
            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Edit target link URL directly below</span>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ padding: '12px 10px', fontSize: '0.75rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', textAlign: 'center', width: '45px' }}>#</th>
                  <th style={{ padding: '12px 16px', fontSize: '0.75rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>STATUS</th>
                  <th style={{ padding: '12px 16px', fontSize: '0.75rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>POST TITLE & TARGET LINK</th>
                  <th style={{ padding: '12px 16px', fontSize: '0.75rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>CATEGORY</th>
                  <th style={{ padding: '12px 16px', fontSize: '0.75rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', textAlign: 'center' }}>ORDER</th>
                  <th style={{ padding: '12px 16px', fontSize: '0.75rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', textAlign: 'center' }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {sortedLatest.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>
                      No posts currently assigned to Latest Update ticker. Toggle any post below to feature it!
                    </td>
                  </tr>
                ) : (
                  sortedLatest.map((job, idx) => (
                    <tr key={job.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '14px 16px', verticalAlign: 'middle' }}>
                        <button
                          onClick={() => handleToggleLatestUpdate(job)}
                          style={{
                            background: '#dcfce7',
                            color: '#15803d',
                            border: '1px solid #86efac',
                            borderRadius: '20px',
                            padding: '4px 10px',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}>
                          ✓ Active in Ticker
                        </button>
                      </td>
                      <td style={{ padding: '14px 16px', verticalAlign: 'middle' }}>
                        <div style={{ fontWeight: 700, color: '#1e293b', fontSize: '0.9rem', marginBottom: '4px' }}>{job.title}</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <LinkIcon size={12} style={{ color: '#94a3b8', flexShrink: 0 }} />
                          <input
                            type="text"
                            placeholder="Target link (e.g. https://... or /slug)"
                            value={job.link || job.url || `/${job.id}`}
                            onChange={(e) => {
                              const newLink = e.target.value;
                              onAddJob({ ...job, link: newLink, url: newLink });
                            }}
                            style={{ width: '100%', maxWidth: '380px', padding: '3px 8px', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '0.78rem', color: '#2563eb' }}
                          />
                        </div>
                      </td>
                      <td style={{ padding: '14px 16px', verticalAlign: 'middle' }}>
                        <span style={{ background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', borderRadius: '6px', padding: '3px 8px', fontSize: '0.72rem', fontWeight: 700 }}>
                          {job.category || 'LATEST JOB'}
                        </span>
                      </td>
                      <td style={{ padding: '14px 16px', verticalAlign: 'middle', textAlign: 'center' }}>
                        <input
                          type="number"
                          value={job.latestOrder ?? idx}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            onAddJob({ ...job, latestOrder: val });
                          }}
                          style={{ width: '60px', padding: '4px 8px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.82rem', textAlign: 'center' }}
                        />
                      </td>
                      <td style={{ padding: '14px 16px', verticalAlign: 'middle', textAlign: 'center' }}>
                        <button
                          onClick={() => handleToggleLatestUpdate(job)}
                          style={{
                            background: '#fee2e2',
                            color: '#991b1b',
                            border: '1px solid #fca5a5',
                            borderRadius: '6px',
                            padding: '6px 14px',
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}>
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  // ── Render Featured Posts Section ──────────────────────────
  const renderFeaturedPosts = () => {
    const slotColors = TOP_CARD_COLORS;
    const resolvedSlots = resolveFeaturedSlots(jobs, featuredCards, 8);
    const publishedSelectableJobs = jobs.filter(
      j => j && j.title && j.status !== 'Draft' && j.status !== 'draft'
    );

    const slots = Array.from({ length: 8 }).map((_, idx) => ({
      slotIndex: idx,
      colorInfo: slotColors[idx % slotColors.length],
      job: resolvedSlots[idx] || null
    }));

    const handleSyncAllSlotsToLive = async () => {
      const payload = buildFeaturedSlotsPayload(resolvedSlots, 8);
      if (typeof onSaveFeaturedCards === 'function') {
        const res = await onSaveFeaturedCards(payload);
        if (res && res.success === false) {
          showToast('⚠️ Could not sync Featured Top Cards to Firestore.', 'error');
          return;
        }
      }
      showToast('★ All 8 Top Cards synced to Live Homepage!', 'success');
    };

    const handleAssignSlot = async (slotIndex, selectedId, currentOccupant) => {
      const nextSlots = [...resolvedSlots];
      const prevSafeId = currentOccupant && !currentOccupant.isStatic
        ? cleanJobId(currentOccupant.id || currentOccupant.slug || '')
        : '';

      if (!selectedId) {
        if (currentOccupant && !currentOccupant.isStatic) {
          await onAddJob({
            ...currentOccupant,
            featured: false,
            isFeatured: false,
            isTopCard: false,
            featuredOrder: null,
            featuredSlot: null,
            _skipFeaturedSync: true,
          });
        }
        nextSlots[slotIndex] = null;
        if (typeof onSaveFeaturedCards === 'function') {
          await onSaveFeaturedCards(buildFeaturedSlotsPayload(nextSlots, 8));
        }
        showToast(`Removed post from Card Slot #${slotIndex + 1}.`, 'info');
        return;
      }

      if (selectedId === 'top-online-forms') {
        if (currentOccupant && !currentOccupant.isStatic) {
          await onAddJob({
            ...currentOccupant,
            featured: false,
            isFeatured: false,
            isTopCard: false,
            featuredOrder: null,
            featuredSlot: null,
            _skipFeaturedSync: true,
          });
        }
        for (let i = 0; i < nextSlots.length; i++) {
          if (i !== slotIndex && nextSlots[i]?.id === 'top-online-forms') {
            nextSlots[i] = null;
          }
        }
        nextSlots[slotIndex] = { ...TOP_ONLINE_FORM_CARD };
        if (typeof onSaveFeaturedCards === 'function') {
          await onSaveFeaturedCards(buildFeaturedSlotsPayload(nextSlots, 8));
        }
        showToast(`★ Assigned "Top Online Form Job List 2026" to Card Slot #${slotIndex + 1}!`, 'success');
        return;
      }

      const selectedJob = jobs.find(j => j.id === selectedId || cleanJobId(j.id || j.slug || '') === cleanJobId(selectedId));
      if (!selectedJob) return;
      const selectedSafeId = cleanJobId(selectedJob.id || selectedJob.slug || '');

      if (prevSafeId && prevSafeId !== selectedSafeId) {
        const stillUsedElsewhere = nextSlots.some(
          (s, idx) =>
            idx !== slotIndex &&
            s &&
            !s.isStatic &&
            cleanJobId(s.id || s.slug || '') === prevSafeId
        );
        if (!stillUsedElsewhere) {
          await onAddJob({
            ...currentOccupant,
            featured: false,
            isFeatured: false,
            isTopCard: false,
            featuredOrder: null,
            featuredSlot: null,
            _skipFeaturedSync: true,
          });
        }
      }

      for (let i = 0; i < nextSlots.length; i++) {
        if (i !== slotIndex && nextSlots[i] && !nextSlots[i].isStatic && cleanJobId(nextSlots[i].id || nextSlots[i].slug || '') === selectedSafeId) {
          nextSlots[i] = null;
        }
      }

      const updatedSelected = {
        ...selectedJob,
        featured: true,
        isFeatured: true,
        isTopCard: true,
        featuredOrder: slotIndex,
        featuredSlot: slotIndex,
        _skipFeaturedSync: true,
      };
      nextSlots[slotIndex] = updatedSelected;

      await onAddJob(updatedSelected);
      if (typeof onSaveFeaturedCards === 'function') {
        await onSaveFeaturedCards(buildFeaturedSlotsPayload(nextSlots, 8));
      }
      showToast(`★ Assigned to Card Slot #${slotIndex + 1} & synced to Live!`, 'success');
    };

    const isExplicitlySynced = Array.isArray(featuredCards) && featuredCards.length > 0;

    return (
      <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
        {/* Top Title Banner */}
        <div style={{
          background: '#ffffff',
          borderRadius: '14px',
          padding: isMobile ? '16px' : '24px 28px',
          marginBottom: '20px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
          border: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px'
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{ background: '#eff6ff', padding: '8px', borderRadius: '10px', display: 'flex', alignItems: 'center' }}>
                <Star size={22} style={{ color: '#2563eb' }} />
              </div>
              <div>
                <h1 style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.5rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                  Featured Posts / Top Cards Manager (Featured पोस्ट)
                </h1>
                <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b', fontWeight: 500 }}>
                  Manage the 7 editable highlight slots + fixed Top Online Form card (Slot #4) — 100% synced with Live.
                </p>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span style={{
              background: isExplicitlySynced ? '#dcfce7' : '#dbeafe',
              color: isExplicitlySynced ? '#15803d' : '#1d4ed8',
              border: `1px solid ${isExplicitlySynced ? '#86efac' : '#93c5fd'}`,
              borderRadius: '20px',
              padding: '6px 14px',
              fontSize: '0.82rem',
              fontWeight: 700
            }}>
              {isExplicitlySynced ? '✓ 8 Top Banner Cards Synced' : '★ 8 Top Banner Cards Active'}
            </span>
            <button
              type="button"
              onClick={handleSyncAllSlotsToLive}
              style={{
                background: '#2563eb',
                color: '#ffffff',
                border: 'none',
                borderRadius: '20px',
                padding: '6px 14px',
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              Sync All 8 Slots to Live
            </button>
          </div>
        </div>

        {/* Visual 8 Top Cards Slot Manager (FIRST) */}
        <div style={{ marginBottom: '28px' }}>
          <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a', marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Sparkles size={18} style={{ color: '#d97706' }} /> Homepage 8 Top Cards Grid (Interactive Slots)
          </h3>

          <div style={{
            display: 'grid',
            gridTemplateColumns: isMobile ? '1fr' : 'repeat(4, 1fr)',
            gap: '14px'
          }}>
            {slots.map(({ slotIndex, colorInfo, job }) => {
              if (slotIndex === TOP_FORM_SLOT_INDEX) {
                return (
                  <div key={slotIndex} style={{
                    background: colorInfo.bg,
                    color: colorInfo.text,
                    borderRadius: '12px',
                    padding: '16px',
                    minHeight: '140px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
                    position: 'relative'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <span style={{ background: 'rgba(255,255,255,0.25)', color: '#fff', fontSize: '0.7rem', fontWeight: 800, padding: '2px 8px', borderRadius: '4px', textTransform: 'uppercase' }}>
                        Card Slot #{slotIndex + 1} • Fixed
                      </span>
                      <span style={{ fontSize: '0.68rem', opacity: 0.85, fontWeight: 600 }}>{colorInfo.name.split(' ')[0]}</span>
                    </div>

                    <div style={{ fontWeight: 800, fontSize: '0.95rem', lineHeight: '1.3', flex: 1, margin: '8px 0', whiteSpace: 'pre-wrap', textShadow: '0 1px 2px rgba(0,0,0,0.3)' }}>
                      {job ? job.title : TOP_ONLINE_FORM_CARD.title}
                    </div>

                    <div style={{ fontSize: '0.72rem', opacity: 0.9, marginBottom: '10px', background: 'rgba(0,0,0,0.2)', padding: '5px 8px', borderRadius: '6px' }}>
                      Fixed Live Card → /top-online-form-list
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveSection('top-online-forms')}
                      style={{
                        background: 'rgba(255,255,255,0.95)',
                        color: '#0f172a',
                        border: 'none',
                        borderRadius: '6px',
                        padding: '6px 12px',
                        fontSize: '0.74rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        alignSelf: 'flex-start'
                      }}
                    >
                      Manage Top Forms →
                    </button>
                  </div>
                );
              }

              const selectValue = job && !job.isStatic && job.id !== 'top-online-forms' ? job.id : '';
              const hasOptionInSelect =
                !selectValue ||
                publishedSelectableJobs.some(j => j.id === selectValue);

              return (
                <div key={slotIndex} style={{
                  background: colorInfo.bg,
                  color: colorInfo.text,
                  borderRadius: '12px',
                  padding: '16px',
                  minHeight: '140px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
                  position: 'relative'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span style={{ background: 'rgba(255,255,255,0.25)', color: '#fff', fontSize: '0.7rem', fontWeight: 800, padding: '2px 8px', borderRadius: '4px', textTransform: 'uppercase' }}>
                      Card Slot #{slotIndex + 1}
                    </span>
                    <span style={{ fontSize: '0.68rem', opacity: 0.85, fontWeight: 600 }}>{colorInfo.name.split(' ')[0]}</span>
                  </div>

                  <div style={{ fontWeight: 800, fontSize: '0.92rem', lineHeight: '1.3', flex: 1, margin: '8px 0', textShadow: '0 1px 2px rgba(0,0,0,0.3)' }}>
                    {job ? job.title : '— Empty Card Slot —'}
                  </div>

                  {/* Dropdown to change post for this slot */}
                  <div style={{ marginBottom: '10px' }}>
                    <select
                      value={selectValue}
                      onChange={(e) => handleAssignSlot(slotIndex, e.target.value, job)}
                      style={{
                        width: '100%',
                        padding: '5px 8px',
                        borderRadius: '6px',
                        border: 'none',
                        background: 'rgba(255,255,255,0.95)',
                        color: '#0f172a',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.2)'
                      }}
                    >
                      <option value="">-- Change Post for Slot #{slotIndex + 1} --</option>
                      {!hasOptionInSelect && job && (
                        <option value={selectValue}>{job.title}</option>
                      )}
                      {publishedSelectableJobs.map(j => (
                        <option key={j.id} value={j.id}>{j.title}</option>
                      ))}
                    </select>
                  </div>

                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    {job ? (
                      <button
                        type="button"
                        onClick={() => handleAssignSlot(slotIndex, '', job)}
                        style={{
                          background: 'rgba(0,0,0,0.3)',
                          color: '#ffffff',
                          border: '1px solid rgba(255,255,255,0.4)',
                          borderRadius: '6px',
                          padding: '5px 12px',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}>
                        Remove
                      </button>
                    ) : (
                      <span style={{ fontSize: '0.75rem', opacity: 0.9, fontStyle: 'italic' }}>
                        Select a post from dropdown above
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Section 2: Add New Featured Card / Post Form Card (BELOW 8 CARDS) */}
        <div style={{
          background: '#ffffff',
          borderRadius: '14px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
          border: '1px solid #cbd5e1',
          padding: '20px 24px',
          marginBottom: '24px'
        }}>
          <h3 style={{ margin: '0 0 14px 0', fontSize: '1rem', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Plus size={18} style={{ color: '#2563eb' }} /> Add New Featured Card / Custom Link (★)
          </h3>
          <form onSubmit={handleAddCustomFeaturedCard} style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '2fr 2fr 1fr auto', gap: '12px', alignItems: 'end' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: '4px' }}>CARD TITLE *</label>
              <input
                type="text"
                placeholder="e.g. SSC CPO SI CAPF Recruitment 2026"
                value={customFeaturedTitle}
                onChange={(e) => setCustomFeaturedTitle(e.target.value)}
                required
                style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: '4px' }}>TARGET LINK / URL (OPTIONAL)</label>
              <input
                type="text"
                placeholder="e.g. https://careerdiary.in/2026-ssc-cpo-si-sep26 or /slug"
                value={customFeaturedLink}
                onChange={(e) => setCustomFeaturedLink(e.target.value)}
                style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: '4px' }}>TARGET CARD SLOT</label>
              <select
                value={customFeaturedSlot === TOP_FORM_SLOT_INDEX ? 0 : customFeaturedSlot}
                onChange={(e) => setCustomFeaturedSlot(Number(e.target.value))}
                style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem', background: '#fff' }}
              >
                {slotColors.map((sc, i) =>
                  i === TOP_FORM_SLOT_INDEX ? null : (
                    <option key={i} value={i}>Slot #{i + 1} ({sc.name.split(' ')[0]})</option>
                  )
                )}
              </select>
            </div>

            <button
              type="submit"
              style={{
                background: '#2563eb',
                color: '#ffffff',
                border: 'none',
                borderRadius: '6px',
                padding: '9px 18px',
                fontWeight: 700,
                fontSize: '0.85rem',
                cursor: 'pointer',
                whiteSpace: 'nowrap'
              }}
            >
              + Add / Feature Card
            </button>
          </form>
        </div>
      </div>
    );
  };

  // ── Render Top Online Forms Section ──────────────────────
  const renderTopOnlineForms = () => {
    const explicitTopForms = jobs.filter(j => Boolean(j.isTopForm));
    const searchFilteredForms = explicitTopForms.filter(j => {
      if (!searchTerm) return true;
      const q = searchTerm.toLowerCase();
      return (j.title || '').toLowerCase().includes(q) || (j.organization || '').toLowerCase().includes(q);
    });

    return (
      <div style={{ maxWidth: '1000px', margin: '0 auto' }}>
        {/* Header */}
        <div style={{
          background: '#ffffff',
          borderRadius: '16px',
          padding: '24px',
          boxShadow: '0 4px 12px rgba(0,0,0,0.04)',
          border: '1px solid #e2e8f0',
          marginBottom: '32px',
          position: 'relative',
          overflow: 'hidden'
        }}>
          <div style={{
            position: 'absolute', top: 0, left: 0, right: 0, height: '4px',
            background: 'linear-gradient(90deg, #a80000, #ff6a00)'
          }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div style={{ display: 'flex', gap: '16px' }}>
              <div style={{ background: '#fee2e2', padding: '8px', borderRadius: '10px', display: 'flex', alignItems: 'center' }}>
                <FileText size={22} style={{ color: '#a80000' }} />
              </div>
              <div>
                <h1 style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.5rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                  Top Online Forms Manager
                </h1>
                <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b', fontWeight: 500 }}>
                  Manage the grid of links shown on the Top Online Form page.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Section 1: Add Custom Top Form */}
        <div style={{
          background: '#ffffff',
          borderRadius: '14px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
          border: '1px solid #cbd5e1',
          marginBottom: '28px',
          overflow: 'hidden'
        }}>
          <div style={{ padding: '16px 20px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <PlusSquare size={18} style={{ color: '#0f172a' }} /> Add Custom Top Form Link
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: '0.75rem', color: '#64748b' }}>
              Create a quick link directly for the Top Online Forms page without drafting a full post.
            </p>
          </div>
          <form onSubmit={handleAddCustomTopForm} style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: '4px' }}>FORM TITLE *</label>
              <input
                type="text"
                placeholder="e.g. SSC CGL Apply Online 2026"
                value={customTopFormTitle}
                onChange={(e) => setCustomTopFormTitle(e.target.value)}
                required
                style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', marginBottom: '4px' }}>TARGET LINK / URL (OPTIONAL)</label>
              <input
                type="text"
                placeholder="e.g. https://apply.example.com (Leave blank for generic link)"
                value={customTopFormLink}
                onChange={(e) => setCustomTopFormLink(e.target.value)}
                style={{ width: '100%', padding: '8px 12px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem' }}
              />
            </div>
            <button
              type="submit"
              style={{
                alignSelf: 'flex-start',
                background: '#a80000',
                color: '#fff',
                border: 'none',
                padding: '10px 20px',
                borderRadius: '8px',
                fontSize: '0.9rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              <Plus size={16} /> Add Top Form
            </button>
          </form>
        </div>

        {/* Section 2: Currently Active Top Forms */}
        <div style={{
          background: '#ffffff',
          borderRadius: '14px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
          border: '1px solid #cbd5e1',
          marginBottom: '28px',
          overflow: 'hidden'
        }}>
          <div style={{ padding: '16px 20px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ListOrdered size={18} style={{ color: '#0f172a' }} /> Currently Active Top Forms
            </h3>
            {/* Search Top Forms */}
            <div style={{ position: 'relative', width: '250px' }}>
              <input
                type="text"
                placeholder="Search active top forms..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{
                  width: '100%',
                  padding: '6px 12px 6px 32px',
                  borderRadius: '20px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.85rem'
                }}
              />
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', textAlign: 'left' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                  <th style={{ padding: '12px 16px', fontWeight: 700, color: '#475569' }}>Status</th>
                  <th style={{ padding: '12px 16px', fontWeight: 700, color: '#475569' }}>Title</th>
                  <th style={{ padding: '12px 16px', fontWeight: 700, color: '#475569' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {searchFilteredForms.length === 0 ? (
                  <tr>
                    <td colSpan={3} style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>
                      No posts currently assigned to Top Online Forms. Use the form above or toggle posts from the Dashboard!
                    </td>
                  </tr>
                ) : (
                  searchFilteredForms.map((job) => (
                    <tr key={job.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '14px 16px', verticalAlign: 'middle' }}>
                        <button
                          onClick={() => handleToggleTopForm(job)}
                          style={{
                            background: '#fee2e2',
                            color: '#991b1b',
                            border: '1px solid #f87171',
                            borderRadius: '20px',
                            padding: '4px 12px',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}>
                          <X size={12} /> Remove
                        </button>
                      </td>
                      <td style={{ padding: '14px 16px', verticalAlign: 'middle' }}>
                        <div style={{ fontWeight: 600, color: '#0f172a', marginBottom: '2px' }}>{job.title}</div>
                        <div style={{ color: '#64748b', fontSize: '0.75rem', fontFamily: 'monospace' }}>/{job.slug || job.id}</div>
                      </td>
                      <td style={{ padding: '14px 16px', verticalAlign: 'middle' }}>
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            onClick={() => {
                              setEditingJobId(job.id);
                              loadJobForEditing(job);
                            }}
                            style={{ background: 'transparent', border: 'none', color: '#3b82f6', cursor: 'pointer', padding: '4px' }}
                            title="Full Edit"
                          >
                            <Edit3 size={16} />
                          </button>
                          <button
                            onClick={() => {
                              openDeleteConfirm({
                                title: 'पोस्ट हमेशा के लिए हटाएं?',
                                itemName: job.title,
                                warningText: 'यह पोस्ट वेबसाइट और डेटाबेस से पूरी तरह हटा दी जाएगी। यह क्रिया पूर्ववत नहीं की जा सकती।',
                                onConfirm: async () => {
                                  await onDeleteJob(job.id, job);
                                  showToast('Post deleted', 'success');
                                }
                              });
                            }}
                            style={{ background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '4px' }}
                            title="Delete Permanently"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  // ── Layout ────────────────────────────────────────────────
  return (
    <div className="admin-dashboard-root" style={{
      position: 'fixed',
      inset: 0,
      display: 'flex',
      height: '100vh',
      minHeight: '100vh',
      width: '100vw',
      maxWidth: '100vw',
      background: '#f8fafc',
      fontFamily: 'Plus Jakarta Sans, sans-serif',
      overflow: 'hidden',
      zIndex: 1
    }}>
      <style>{`
        .google-auto-placed, 
        ins.adsbygoogle, 
        iframe[name^="google_ads_iframe"],
        iframe[id^="aswift_"],
        .fc-dialog-container,
        .fc-dialog-overlay,
        .fc-consent-root,
        .fc-ab-root,
        div[class*="google-revapi"],
        div[id*="google-rewarded"],
        div[style*="z-index: 2147483647"],
        div[style*="z-index: 2147483646"],
        div[style*="z-index: 999999"] { 
          display: none !important; 
          height: 0 !important; 
          width: 0 !important;
          opacity: 0 !important;
          pointer-events: none !important;
          visibility: hidden !important; 
          position: absolute !important;
          z-index: -99999 !important;
        }
      `}</style>

      {/* Mobile overlay backdrop */}
      {isMobile && sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.55)',
            backdropFilter: 'blur(2px)',
            zIndex: 998,
          }}
        />
      )}

      {/* Sidebar */}
      <div style={{
        // On mobile: fixed overlay; on desktop: normal sidebar
        position: isMobile ? 'fixed' : 'relative',
        left: isMobile ? (sidebarOpen ? '0' : '-270px') : 'auto',
        top: isMobile ? '0' : 'auto',
        zIndex: isMobile ? 999 : 'auto',
        width: isMobile ? '260px' : (sidebarOpen ? '250px' : '64px'),
        height: '100vh',
        flexShrink: 0,
        background: '#0a0f1d',
        color: '#fff',
        display: 'flex',
        flexDirection: 'column',
        transition: isMobile ? 'left 0.28s cubic-bezier(0.4,0,0.2,1)' : 'width 0.25s ease',
        overflow: 'hidden',
        boxShadow: isMobile && sidebarOpen ? '4px 0 24px rgba(0,0,0,0.4)' : 'none',
      }}>
        {/* Logo / Brand */}
        <div style={{ padding: '20px 18px', display: 'flex', alignItems: 'center', gap: '12px', borderBottom: '1px solid rgba(255,255,255,0.06)', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <img
              src="/image.png"
              alt="Career Diary Logo"
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '8px',
                objectFit: 'contain',
                background: '#ffffff',
                padding: '2px',
                flexShrink: 0
              }}
            />
            {(sidebarOpen || isMobile) && (
              <span style={{ fontFamily: 'Outfit, Plus Jakarta Sans, sans-serif', fontWeight: 800, fontSize: '1.05rem', whiteSpace: 'nowrap', color: '#ffffff', letterSpacing: '-0.02em' }}>
                Career Diary
              </span>
            )}
          </div>
          {/* Close button on mobile */}
          {isMobile && (
            <button
              onClick={() => setSidebarOpen(false)}
              style={{ background: 'rgba(255,255,255,0.08)', border: 'none', borderRadius: '6px', cursor: 'pointer', color: '#94a3b8', padding: '6px', display: 'flex', alignItems: 'center', flexShrink: 0 }}
            >
              <X size={18} />
            </button>
          )}
        </div>

        {/* Nav Items */}
        <nav style={{ flex: 1, padding: '12px 10px', overflowY: 'auto' }}>
          {navItems.map(({ id, label, icon: Icon }) => {
            const isActive = activeSection === id;
            return (
              <button
                key={id}
                onClick={() => {
                  if (id === 'new-post') {
                    handleStartNewPost();
                  } else {
                    setActiveSection(id);
                  }
                  // Close sidebar on mobile after nav
                  if (isMobile) setSidebarOpen(false);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  width: '100%',
                  padding: '12px 14px',
                  background: isActive ? 'rgba(37, 99, 235, 0.14)' : 'transparent',
                  border: isActive ? '1px solid rgba(59, 130, 246, 0.45)' : '1px solid transparent',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  marginBottom: '6px',
                  color: isActive ? '#60a5fa' : '#94a3b8',
                  fontWeight: isActive ? 600 : 500,
                  fontSize: '0.95rem',
                  transition: 'all 0.15s',
                  textAlign: 'left',
                }}
                onMouseEnter={e => {
                  if (!isActive) {
                    e.currentTarget.style.color = '#ffffff';
                    e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
                  }
                }}
                onMouseLeave={e => {
                  if (!isActive) {
                    e.currentTarget.style.color = '#94a3b8';
                    e.currentTarget.style.background = 'transparent';
                  }
                }}
              >
                <Icon size={19} style={{ flexShrink: 0, color: isActive ? '#60a5fa' : '#94a3b8' }} />
                {(sidebarOpen || isMobile) && <span style={{ whiteSpace: 'nowrap' }}>{label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Bottom Buttons */}
        <div style={{ padding: '12px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          <button onClick={() => {
            if (typeof onBack === 'function') {
              onBack();
            } else {
              window.location.href = '/';
            }
            if (isMobile) setSidebarOpen(false);
          }}
            style={{ display: 'flex', alignItems: 'center', gap: '10px', width: '100%', padding: '10px 12px', background: 'transparent', border: 'none', borderRadius: '8px', cursor: 'pointer', color: '#94a3b8', marginBottom: '4px', fontSize: '0.88rem' }}>
            <Eye size={18} style={{ flexShrink: 0 }} />
            {(sidebarOpen || isMobile) && <span style={{ whiteSpace: 'nowrap' }}>View Website</span>}
          </button>
          <button onClick={() => {
            if (typeof onLogout === 'function') {
              onLogout();
            } else {
              try {
                localStorage.removeItem('career_diary_admin');
                sessionStorage.removeItem('career_diary_admin');
              } catch (_) {}
              window.location.href = '/';
            }
            if (isMobile) setSidebarOpen(false);
          }}
            style={{ display: 'flex', alignItems: 'center', gap: '10px', width: '100%', padding: '10px 12px', background: 'transparent', border: 'none', borderRadius: '8px', cursor: 'pointer', color: '#f87171', fontSize: '0.88rem' }}>
            <LogOut size={18} style={{ flexShrink: 0 }} />
            {(sidebarOpen || isMobile) && <span style={{ whiteSpace: 'nowrap' }}>Logout</span>}
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div style={{
        flex: 1,
        height: '100vh',
        overflowY: 'auto',
        // On mobile: no left padding eaten by sidebar
        padding: isMobile ? '0' : '24px 32px',
        background: '#f8fafc',
        minWidth: 0,
      }}>
        {/* Mobile Top Bar */}
        {isMobile && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            padding: '14px 16px',
            background: '#0a0f1d',
            position: 'sticky',
            top: 0,
            zIndex: 100,
            borderBottom: '1px solid rgba(255,255,255,0.07)',
            boxShadow: '0 2px 12px rgba(0,0,0,0.25)',
          }}>
            <button
              onClick={() => setSidebarOpen(true)}
              style={{
                background: 'rgba(255,255,255,0.1)',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: '8px',
                cursor: 'pointer',
                color: '#ffffff',
                padding: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Menu size={20} />
            </button>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1 }}>
              <img src="/image.png" alt="Logo" style={{ width: '28px', height: '28px', borderRadius: '6px', background: '#fff', padding: '2px', objectFit: 'contain' }} />
              <span style={{ fontFamily: 'Outfit, sans-serif', fontWeight: 800, fontSize: '1rem', color: '#fff', letterSpacing: '-0.02em' }}>
                Career Diary
              </span>
            </div>
            <span style={{
              background: 'rgba(37,99,235,0.2)',
              color: '#60a5fa',
              fontSize: '0.7rem',
              fontWeight: 700,
              padding: '3px 8px',
              borderRadius: '20px',
              border: '1px solid rgba(59,130,246,0.3)',
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
              flexShrink: 0,
            }}>
              Admin
            </span>
          </div>
        )}

        {/* Page Content with mobile padding */}
        <div style={{ padding: isMobile ? '16px' : '0' }}>
          {activeSection === 'dashboard' && renderDashboard()}
          {(activeSection === 'categories' || activeSection === 'all-posts') && renderCategories()}
          {activeSection === 'new-post' && renderNewPost()}
          {activeSection === 'test-series' && renderTestSeriesManagement()}
          {activeSection === 'current-affairs' && renderCurrentAffairs()}
          {activeSection === 'pyq' && renderPyqManagement()}
          {activeSection === 'breaking-news' && renderBreakingNews()}
          {activeSection === 'latest-updates' && renderLatestUpdates()}
          {activeSection === 'featured-posts' && renderFeaturedPosts()}
          {activeSection === 'top-online-forms' && renderTopOnlineForms()}
          {activeSection === 'sarkari-guide' && renderSarkariGuideImport()}
        </div>
      </div>

      {/* Modern In-App Toast Notification (Zero browser alerts) */}
      {toast && (
        <div style={{
          position: 'fixed',
          top: '24px',
          right: '24px',
          zIndex: 99999,
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          padding: '14px 20px',
          borderRadius: '10px',
          background: toast.type === 'error' ? '#ef4444' : toast.type === 'info' ? '#3b82f6' : '#10b981',
          color: '#fff',
          fontWeight: 600,
          fontSize: '0.92rem',
          boxShadow: '0 10px 30px rgba(0,0,0,0.25)',
          maxWidth: '480px'
        }}>
          {toast.type === 'error' ? <AlertCircle size={20} /> : toast.type === 'info' ? <Info size={20} /> : <CheckCircle2 size={20} />}
          <span style={{ flex: 1 }}>{toast.message}</span>
          <button
            onClick={() => setToast(null)}
            style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer', marginLeft: '6px', padding: 0, opacity: 0.85 }}>
            <X size={16} />
          </button>
        </div>
      )}

      {/* Modern In-App Insert/Import Modal (Zero browser prompts) */}
      {insertModal.isOpen && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.65)',
          backdropFilter: 'blur(4px)',
          zIndex: 99998,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px'
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) setInsertModal(prev => ({ ...prev, isOpen: false }));
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: '14px',
            width: '100%',
            maxWidth: insertModal.type === 'import' ? '600px' : '480px',
            boxShadow: '0 20px 40px rgba(0,0,0,0.25)',
            border: '1px solid #e2e8f0',
            overflow: 'hidden'
          }}>
            {/* Modal Header */}
            <div style={{ padding: '16px 20px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '8px' }}>
                {insertModal.type === 'link' && <Link2 size={18} style={{ color: '#2563eb' }} />}
                {insertModal.type === 'image' && <Image size={18} style={{ color: '#10b981' }} />}
                {insertModal.type === 'video' && <Video size={18} style={{ color: '#ef4444' }} />}
                {insertModal.type === 'import' && <Download size={18} style={{ color: '#6366f1' }} />}
                {insertModal.title}
              </h3>
              <button
                onClick={() => setInsertModal(prev => ({ ...prev, isOpen: false }))}
                style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px' }}>
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: '20px' }}>
              {insertModal.type === 'link' && (
                <div style={{ marginBottom: '14px' }}>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: '6px' }}>
                    Link Text (दिखने वाला नाम - e.g. &quot;Click Here&quot; / &quot;Out Now&quot;):
                  </label>
                  <input
                    type="text"
                    value={insertModal.text || ''}
                    onChange={e => setInsertModal(prev => ({ ...prev, text: e.target.value }))}
                    placeholder="Click Here, Out Now, Download..."
                    style={{
                      width: '100%',
                      padding: '10px 14px',
                      border: '1px solid #cbd5e1',
                      borderRadius: '8px',
                      fontSize: '0.92rem',
                      outline: 'none',
                      fontWeight: 600,
                      color: '#0000ff'
                    }}
                  />
                </div>
              )}

              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#475569', marginBottom: '8px' }}>
                {insertModal.label}
              </label>

              {insertModal.type === 'import' ? (
                <textarea
                  autoFocus
                  rows={8}
                  value={insertModal.value}
                  onChange={e => setInsertModal(prev => ({ ...prev, value: e.target.value }))}
                  placeholder={insertModal.placeholder}
                  style={{
                    width: '100%',
                    padding: '12px',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    fontSize: '0.88rem',
                    fontFamily: 'monospace',
                    outline: 'none',
                    resize: 'vertical'
                  }}
                />
              ) : (
                <input
                  type="text"
                  autoFocus={insertModal.type !== 'link'}
                  value={insertModal.value}
                  onChange={e => setInsertModal(prev => ({ ...prev, value: e.target.value }))}
                  onKeyDown={e => {
                    if (e.key === 'Enter') handleConfirmInsert();
                    if (e.key === 'Escape') setInsertModal(prev => ({ ...prev, isOpen: false }));
                  }}
                  placeholder={insertModal.placeholder}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    fontSize: '0.92rem',
                    outline: 'none'
                  }}
                />
              )}
            </div>

            {/* Modal Footer */}
            <div style={{ padding: '14px 20px', background: '#f8fafc', borderTop: '1px solid #f1f5f9', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setInsertModal(prev => ({ ...prev, isOpen: false }))}
                style={{
                  padding: '8px 16px',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  background: '#fff',
                  color: '#475569',
                  fontWeight: 600,
                  fontSize: '0.88rem',
                  cursor: 'pointer'
                }}>
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmInsert}
                style={{
                  padding: '8px 20px',
                  borderRadius: '6px',
                  border: 'none',
                  background: '#2563eb',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: '0.88rem',
                  cursor: 'pointer'
                }}>
                {insertModal.type === 'import' ? 'Import Data' : 'Insert'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Hidden file input for official notification PDF uploads */}
      <input
        ref={pdfFileInputRef}
        type="file"
        accept="application/pdf"
        style={{ display: 'none' }}
        onChange={handlePdfFileSelected}
      />

      {/* Modern PDF & Table Link Row Modal */}
      {pdfModal.isOpen && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(15, 23, 42, 0.68)',
          backdropFilter: 'blur(5px)',
          zIndex: 99999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px'
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) setPdfModal(prev => ({ ...prev, isOpen: false }));
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: '16px',
            width: '100%',
            maxWidth: '560px',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
            border: '1px solid #cbd5e1',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            maxHeight: '92vh'
          }}>
            {/* Modal Header */}
            <div style={{
              padding: '16px 20px',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: 'linear-gradient(135deg, #fef2f2 0%, #fff1f2 100%)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: '#fee2e2', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#dc2626' }}>
                  <FileText size={20} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#991b1b' }}>
                    Official Notification / Link Row
                  </h3>
                  <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '2px' }}>
                    Left me Notice Title aur Right me &quot;Click Here&quot; link (PDF Upload ya Direct URL)
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPdfModal(prev => ({ ...prev, isOpen: false }))}
                style={{ background: '#fff', border: '1px solid #e2e8f0', color: '#64748b', cursor: 'pointer', padding: '6px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={18} />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div style={{ padding: '20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              
              {/* Preset Chips */}
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '6px', textTransform: 'uppercase' }}>
                  ⚡ Quick Select Title (चुनें या खुद टाइप करें):
                </label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {[
                    'Download Official Notification',
                    'Download Official Notification PDF',
                    'Download Short Notice',
                    'Download Syllabus',
                    'Download Admit Card',
                    'Apply Online',
                    'Official Website',
                    'Download Result'
                  ].map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setPdfModal(prev => ({
                        ...prev,
                        label: preset,
                        isNotificationLink: preset.toLowerCase().includes('notif') || preset.toLowerCase().includes('pdf')
                      }))}
                      style={{
                        padding: '4px 9px',
                        borderRadius: '6px',
                        border: pdfModal.label === preset ? '1.5px solid #dc2626' : '1px solid #e2e8f0',
                        background: pdfModal.label === preset ? '#fee2e2' : '#f8fafc',
                        color: pdfModal.label === preset ? '#991b1b' : '#334155',
                        fontSize: '0.74rem',
                        fontWeight: pdfModal.label === preset ? 700 : 500,
                        cursor: 'pointer',
                        transition: 'all 0.15s'
                      }}>
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Title & Link Text Inputs */}
              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: '#334155', marginBottom: '5px' }}>
                    NOTICE / ROW TITLE (Left):
                  </label>
                  <input
                    type="text"
                    value={pdfModal.label}
                    onChange={e => setPdfModal(prev => ({ ...prev, label: e.target.value }))}
                    placeholder="e.g. Download Official Notification"
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      border: '1.5px solid #cbd5e1',
                      borderRadius: '8px',
                      fontSize: '0.88rem',
                      fontWeight: 600,
                      color: '#0f172a',
                      outline: 'none'
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: '#334155', marginBottom: '5px' }}>
                    LINK TEXT (Right):
                  </label>
                  <input
                    type="text"
                    value={pdfModal.linkText}
                    onChange={e => setPdfModal(prev => ({ ...prev, linkText: e.target.value }))}
                    placeholder="Click Here"
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      border: '1.5px solid #cbd5e1',
                      borderRadius: '8px',
                      fontSize: '0.88rem',
                      fontWeight: 700,
                      color: '#2563eb',
                      outline: 'none'
                    }}
                  />
                </div>
              </div>

              {/* PDF File Upload Box */}
              <div style={{
                background: '#f8fafc',
                border: '1.5px dashed #cbd5e1',
                borderRadius: '10px',
                padding: '14px',
                textAlign: 'center'
              }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#1e293b', marginBottom: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                  <UploadCloud size={16} style={{ color: '#dc2626' }} />
                  <span>Device se PDF File Upload Karein:</span>
                </div>

                {pdfModal.fileName ? (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#ecfdf5', border: '1px solid #a7f3d0', padding: '8px 12px', borderRadius: '8px', margin: '6px 0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', overflow: 'hidden' }}>
                      <FileText size={16} style={{ color: '#059669', flexShrink: 0 }} />
                      <div style={{ textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#065f46' }}>{pdfModal.fileName}</div>
                        <div style={{ fontSize: '0.7rem', color: '#047857' }}>{pdfModal.fileSize} • Uploaded Ready</div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '4px' }}>
                      <button
                        type="button"
                        onClick={() => pdfFileInputRef.current?.click()}
                        style={{ background: '#fff', border: '1px solid #cbd5e1', borderRadius: '4px', padding: '3px 8px', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer' }}>
                        Change
                      </button>
                      <button
                        type="button"
                        onClick={() => setPdfModal(prev => ({ ...prev, fileName: '', fileSize: '', pdfData: '', url: '' }))}
                        style={{ background: '#fee2e2', border: '1px solid #fecaca', color: '#dc2626', borderRadius: '4px', padding: '3px 8px', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer' }}>
                        ✕
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <button
                      type="button"
                      onClick={() => pdfFileInputRef.current?.click()}
                      style={{
                        padding: '8px 16px',
                        background: '#dc2626',
                        color: '#fff',
                        border: 'none',
                        borderRadius: '8px',
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        boxShadow: '0 2px 4px rgba(220, 38, 38, 0.25)'
                      }}>
                      <UploadCloud size={14} /> Choose PDF File (.pdf)
                    </button>
                    <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '6px' }}>
                      Directly uploads &amp; serves PDF on website (Limit: ≤ 800 KB for direct storage)
                    </div>
                  </div>
                )}
              </div>

              {/* Direct PDF Link / External URL Box */}
              <div>
                <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: '#334155', marginBottom: '5px' }}>
                  🔗 YA DIRECT PDF URL / LINK PASTE KAREIN:
                </label>
                <input
                  type="url"
                  value={pdfModal.url}
                  onChange={e => setPdfModal(prev => ({ ...prev, url: e.target.value }))}
                  placeholder="http://sarkariresult.com.cm/wp-content/uploads/2026/09/...pdf or Google Drive link"
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    border: '1.5px solid #cbd5e1',
                    borderRadius: '8px',
                    fontSize: '0.84rem',
                    fontFamily: 'monospace',
                    color: '#0f172a',
                    outline: 'none'
                  }}
                />
                <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '4px' }}>
                  Official website PDF links, Sarkari Result PDF links, ya Google Drive links paste kar sakte hain.
                </div>
              </div>

              {/* Live Preview Box */}
              <div>
                <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#475569', marginBottom: '4px', textTransform: 'uppercase' }}>
                  👀 Table Live Preview:
                </div>
                <div style={{ border: '1px solid #cbd5e1', borderRadius: '8px', overflow: 'hidden' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                    <tbody>
                      <tr style={{ background: '#f8fafc' }}>
                        <td style={{ padding: '8px 12px', borderRight: '1px solid #cbd5e1', fontWeight: 'bold', width: '50%', textAlign: 'center', color: '#0f172a' }}>
                          {pdfModal.label || 'Download Official Notification'}
                        </td>
                        <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                          <span style={{ color: '#0000ff', fontWeight: 'bold', textDecoration: 'underline' }}>
                            {pdfModal.linkText || 'Click Here'}
                          </span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Notification Sync Option */}
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.78rem', color: '#334155', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={pdfModal.isNotificationLink}
                  onChange={e => setPdfModal(prev => ({ ...prev, isNotificationLink: e.target.checked }))}
                  style={{ width: '15px', height: '15px', cursor: 'pointer' }}
                />
                <span>Set as Official Notification PDF for this post (Top buttons &amp; Schema metadata)</span>
              </label>

            </div>

            {/* Modal Footer */}
            <div style={{
              padding: '14px 20px',
              background: '#f8fafc',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '10px'
            }}>
              <button
                type="button"
                onClick={() => setPdfModal(prev => ({ ...prev, isOpen: false }))}
                style={{
                  padding: '8px 16px',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  background: '#fff',
                  color: '#475569',
                  fontWeight: 600,
                  fontSize: '0.88rem',
                  cursor: 'pointer'
                }}>
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmPdfRow}
                style={{
                  padding: '8px 20px',
                  borderRadius: '6px',
                  border: 'none',
                  background: '#dc2626',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: '0.88rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 2px 4px rgba(220, 38, 38, 0.3)'
                }}>
                <CheckCircle2 size={16} /> Insert into Table &amp; Links
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Universal Centered In-App Delete Confirmation Modal (Zero browser alert popups at top) */}
      {deleteConfirmModal.isOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.68)',
            backdropFilter: 'blur(5px)',
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleteConfirmModal.isDeleting) {
              setDeleteConfirmModal(prev => ({ ...prev, isOpen: false }));
            }
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              width: '100%',
              maxWidth: '450px',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
              border: '1px solid #fee2e2',
              overflow: 'hidden',
              textAlign: 'center',
              padding: '28px 24px 24px 24px',
              position: 'relative'
            }}
          >
            {/* Close button */}
            <button
              type="button"
              disabled={deleteConfirmModal.isDeleting}
              onClick={() => setDeleteConfirmModal(prev => ({ ...prev, isOpen: false }))}
              style={{
                position: 'absolute',
                top: '14px',
                right: '14px',
                background: 'transparent',
                border: 'none',
                color: '#94a3b8',
                cursor: deleteConfirmModal.isDeleting ? 'not-allowed' : 'pointer',
                padding: '4px'
              }}
              title="Close"
            >
              <X size={20} />
            </button>

            {/* Trash Icon */}
            <div
              style={{
                width: '56px',
                height: '56px',
                borderRadius: '50%',
                background: '#fee2e2',
                color: '#dc2626',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 16px auto',
                boxShadow: '0 4px 12px rgba(239, 68, 68, 0.15)'
              }}
            >
              <Trash2 size={26} />
            </div>

            {/* Title */}
            <h3 style={{ margin: '0 0 8px 0', fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>
              {deleteConfirmModal.title || 'डिलीट की पुष्टि करें'}
            </h3>

            {/* Subtitle / Item Name */}
            <p style={{ margin: '0 0 16px 0', fontSize: '0.92rem', color: '#64748b', lineHeight: 1.5 }}>
              क्या आप वाकई <strong style={{ color: '#1e293b' }}>&ldquo;{deleteConfirmModal.itemName}&rdquo;</strong> को हटाना चाहते हैं?
            </p>

            {/* Warning Alert Note */}
            <div
              style={{
                background: '#fff1f2',
                border: '1px solid #fecdd3',
                borderRadius: '8px',
                padding: '10px 14px',
                fontSize: '0.82rem',
                color: '#be123c',
                marginBottom: '22px',
                textAlign: 'left',
                display: 'flex',
                gap: '8px',
                alignItems: 'flex-start'
              }}
            >
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>{deleteConfirmModal.warningText || 'यह क्रिया पूर्ववत नहीं की जा सकती। डेटाबेस से तुरंत हटा दिया जाएगा।'}</span>
            </div>

            {deleteConfirmModal.errorText && (
              <div
                style={{
                  background: '#fef2f2',
                  border: '1px solid #f87171',
                  borderRadius: '8px',
                  padding: '10px 14px',
                  fontSize: '0.82rem',
                  color: '#991b1b',
                  marginBottom: '18px',
                  textAlign: 'left',
                  wordBreak: 'break-word'
                }}
              >
                <strong>Delete Failed:</strong> {deleteConfirmModal.errorText}
              </div>
            )}

            {/* Action Buttons */}
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
              <button
                type="button"
                disabled={deleteConfirmModal.isDeleting}
                onClick={() => setDeleteConfirmModal(prev => ({ ...prev, isOpen: false }))}
                style={{
                  flex: 1,
                  padding: '11px 16px',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  color: '#334155',
                  fontWeight: 700,
                  fontSize: '0.92rem',
                  cursor: deleteConfirmModal.isDeleting ? 'not-allowed' : 'pointer'
                }}
              >
                रद्द करें (Cancel)
              </button>

              <button
                type="button"
                disabled={deleteConfirmModal.isDeleting}
                onClick={handleExecuteDeleteConfirm}
                style={{
                  flex: 1,
                  padding: '11px 16px',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#dc2626',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '0.92rem',
                  cursor: deleteConfirmModal.isDeleting ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  boxShadow: '0 4px 14px rgba(220, 38, 38, 0.35)',
                  opacity: deleteConfirmModal.isDeleting ? 0.7 : 1
                }}
              >
                {deleteConfirmModal.isDeleting ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    डिलीट हो रहा है...
                  </>
                ) : (
                  <>
                    <Trash2 size={16} />
                    हाँ, डिलीट करें
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
