'use client';

import React from 'react';
import { Search, X } from 'lucide-react';

interface ExamFilterBarProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder: string;
  exams: string[];
  selectedExam: string;
  onSelectExam: (exam: string) => void;
  accentColor?: string;
  label?: string;
  extraRow?: React.ReactNode;
}

export default function ExamFilterBar({
  searchQuery,
  onSearchChange,
  searchPlaceholder,
  exams,
  selectedExam,
  onSelectExam,
  accentColor = '#059669',
  label = 'EXAM:',
  extraRow
}: ExamFilterBarProps) {
  return (
    <div
      style={{
        background: '#ffffff',
        borderRadius: '14px',
        padding: '18px 20px',
        boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
        border: '1px solid #e2e8f0',
        marginBottom: '24px'
      }}
    >
      {/* Search Box */}
      <div style={{ position: 'relative', marginBottom: '16px' }}>
        <Search
          size={18}
          style={{
            position: 'absolute',
            left: '14px',
            top: '50%',
            transform: 'translateY(-50%)',
            color: '#94a3b8',
            pointerEvents: 'none'
          }}
        />
        <input
          type="text"
          placeholder={searchPlaceholder}
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          style={{
            width: '100%',
            padding: searchQuery ? '12px 40px 12px 42px' : '12px 16px 12px 42px',
            borderRadius: '10px',
            border: '1.5px solid #cbd5e1',
            fontSize: '0.95rem',
            outline: 'none',
            boxSizing: 'border-box',
            transition: 'border-color 0.15s',
            fontFamily: 'inherit'
          }}
        />
        {searchQuery && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => onSearchChange('')}
            style={{
              position: 'absolute',
              right: '10px',
              top: '50%',
              transform: 'translateY(-50%)',
              background: '#f1f5f9',
              border: 'none',
              borderRadius: '50%',
              width: '24px',
              height: '24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#475569'
            }}
          >
            <X size={14} />
          </button>
        )}
      </div>

      {/* Exam Filter Pills */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <span
          style={{
            fontSize: '0.8rem',
            fontWeight: 700,
            color: '#64748b',
            textTransform: 'uppercase',
            marginRight: '4px',
            whiteSpace: 'nowrap'
          }}
        >
          {label}
        </span>
        {exams.map((exam) => {
          const active = selectedExam.toLowerCase() === exam.toLowerCase();
          return (
            <button
              key={exam}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectExam(exam)}
              style={{
                padding: '6px 14px',
                borderRadius: '20px',
                border: active ? `1.5px solid ${accentColor}` : '1px solid #cbd5e1',
                background: active ? accentColor : '#ffffff',
                color: active ? '#ffffff' : '#334155',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s ease'
              }}
            >
              {exam}
            </button>
          );
        })}
      </div>

      {extraRow && (
        <div style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px solid #f1f5f9' }}>
          {extraRow}
        </div>
      )}
    </div>
  );
}
