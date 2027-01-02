import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const appDir = path.join(__dirname, '../.next/server/app');
const assetsDir = path.join(__dirname, '../.open-next/assets');
const publicRedirectsPath = path.join(__dirname, '../public/_redirects');
const jobRedirectsJsonPath = path.join(__dirname, '../public/precomputed/jobs-redirects.json');

let copiedCount = 0;

function copyStaticFiles(src, dest) {
  if (!fs.existsSync(src)) return;
  const entries = fs.readdirSync(src, { withFileTypes: true });

  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);

    if (entry.isDirectory()) {
      if (entry.name.endsWith('.segments')) continue;
      if (!fs.existsSync(destPath)) {
        fs.mkdirSync(destPath, { recursive: true });
      }
      copyStaticFiles(srcPath, destPath);
    } else if (entry.name.endsWith('.html') || entry.name.endsWith('.rsc')) {
      if (!fs.existsSync(dest)) {
        fs.mkdirSync(dest, { recursive: true });
      }
      fs.copyFileSync(srcPath, destPath);
      copiedCount++;

      // Also create <page>/index.html so Cloudflare Assets handles both trailing slash and non-trailing slash
      if (entry.name.endsWith('.html') && entry.name !== 'index.html') {
        const baseName = entry.name.replace(/\.html$/, '');
        const folderPath = path.join(dest, baseName);
        if (!fs.existsSync(folderPath)) {
          fs.mkdirSync(folderPath, { recursive: true });
        }
        fs.copyFileSync(srcPath, path.join(folderPath, 'index.html'));
      }
    }
  }
}

copyStaticFiles(appDir, assetsDir);

// Copy Next.js pre-rendered 404 page to /404.html so cloudflare-worker.mjs can serve styled 404s in 0ms
const notFoundSrc = path.join(appDir, '_not-found.html');
if (fs.existsSync(notFoundSrc)) {
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.copyFileSync(notFoundSrc, path.join(assetsDir, '404.html'));
}

// Build .open-next/assets/_redirects for 0ms Cloudflare CDN edge redirects (no Worker CPU!)
const MAX_REDIRECT_RULES = 1900; // safe margin under Cloudflare Workers Assets 2,000-rule limit
const seenSources = new Set();
const redirectLines = [];

const addRedirect = (source, dest, code = 307) => {
  if (redirectLines.length >= MAX_REDIRECT_RULES) return;
  const s = String(source || '').trim();
  const d = String(dest || '').trim();
  if (!s || !d || !s.startsWith('/') || seenSources.has(s)) return;
  seenSources.add(s);
  redirectLines.push(`${s} ${d} ${code}`);
};

if (fs.existsSync(publicRedirectsPath)) {
  const existing = fs.readFileSync(publicRedirectsPath, 'utf8').split(/\r?\n/);
  for (const line of existing) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const parts = trimmed.split(/\s+/);
    if (parts.length >= 2) {
      addRedirect(parts[0], parts[1], Number(parts[2]) || 307);
    }
  }
}

// Mirror next.config.mjs alias rewrites at Cloudflare CDN edge (0ms CPU)
addRedirect('/admit-card/:slug', '/admitcard/:slug', 307);
addRedirect('/results/:slug', '/result/:slug', 307);
addRedirect('/answer-key/:slug', '/answerkey/:slug', 307);
addRedirect('/latest-jobs/:slug', '/job/:slug', 307);
addRedirect('/jobs/:slug', '/job/:slug', 307);
addRedirect('/admissions/:slug', '/admission/:slug', 307);
addRedirect('/terms-conditions', '/terms', 307);
addRedirect('/last-date-reminder', '/last-date', 307);
addRedirect('/job/bssc-cgl-set2', '/test-series/bssc-cgl/set2', 307);
addRedirect('/job/bssc-cgl-4-set1', '/test-series/bssc-cgl/set3', 307);

// Add root canonical job redirects (/<slug> -> /<canonical-prefix>/<slug>)
if (fs.existsSync(jobRedirectsJsonPath)) {
  try {
    const jobRedirects = JSON.parse(fs.readFileSync(jobRedirectsJsonPath, 'utf8'));
    for (const [rawSlug, targetUrl] of Object.entries(jobRedirects || {})) {
      if (redirectLines.length >= MAX_REDIRECT_RULES) break;
      const slug = String(rawSlug || '').trim();
      if (!slug || slug.includes('/') || slug.includes('.') || slug.includes(' ')) continue;
      // Never shadow an existing static page
      if (
        fs.existsSync(path.join(assetsDir, `${slug}.html`)) ||
        fs.existsSync(path.join(assetsDir, slug, 'index.html'))
      ) {
        continue;
      }
      addRedirect(`/${slug}`, targetUrl, 307);
    }
  } catch (err) {
    console.warn('Could not read jobs-redirects.json:', err?.message || err);
  }
}

fs.mkdirSync(assetsDir, { recursive: true });
fs.writeFileSync(path.join(assetsDir, '_redirects'), redirectLines.join('\n') + '\n');

console.log(
  `Successfully copied ${copiedCount} pre-rendered HTML and RSC files and wrote ${redirectLines.length} edge redirects to .open-next/assets.`
);
