'use client';
import React, { useMemo } from 'react';
import { getJobUrl } from '../data/categoryHelpers.js';
import { resolveFeaturedSlots, TOP_CARD_COLORS } from '../utils/jobsService.js';

export default function HighlightsGrid({
  jobs = [],
  featuredCards = null,
  onSelectJob,
  ...rest
}: any = {}) {
  const topItems = useMemo(
    () => resolveFeaturedSlots(jobs, featuredCards, 8),
    [jobs, featuredCards]
  );

  const getCardHref = (item: any) => {
    if (!item) return '/';
    if (item.isStatic && item.link) return item.link;
    const customLink = item.link || item.url;
    if (
      customLink &&
      typeof customLink === 'string' &&
      (customLink.startsWith('http://') || customLink.startsWith('https://') || customLink.startsWith('/'))
    ) {
      return customLink;
    }
    return getJobUrl(item);
  };

  return (
    <section className="featured-highlights-section">
      <div className="container">
        <div className="top-banners-grid">
          {topItems.map((item, index) => (
            <a
              key={item.id || index}
              href={getCardHref(item)}
              target="_blank"
              rel="noopener noreferrer"
              className={`banner-card ${TOP_CARD_COLORS[index % TOP_CARD_COLORS.length].className}`}
              style={{ textDecoration: 'none', display: 'flex' }}
            >
              <div className="banner-title" style={{ whiteSpace: 'pre-wrap' }}>{item.title}</div>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

