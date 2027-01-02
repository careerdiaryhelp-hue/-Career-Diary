// Lightweight Cloudflare Workers Free-Plan entrypoint.
// All pre-rendered pages are served in 0ms from ASSETS before this Worker runs.
// Requests that miss ASSETS (brand-new Admin posts published after the last deploy,
// new root-slug redirects, bots, 404s) are handled here in <1ms CPU using HTMLRewriter
// instead of triggering heavy Next.js 16 SSR (which exceeds the 10ms Free-plan CPU limit).
import openNextWorker, {
  DOQueueHandler,
  DOShardedTagCache,
  BucketCachePurge,
} from "./.open-next/worker.js";

export { DOQueueHandler, DOShardedTagCache, BucketCachePurge };

const FIRESTORE_DOC_BASE =
  "https://firestore.googleapis.com/v1/projects/careerdiary-f2e0a/databases/(default)/documents/jobs/";
const SITE_ORIGIN = "https://careerdiary.in";
const EDGE_META_ORIGIN = "https://careerdiary.in/__cf_meta/";

const BOT_EXT_RE =
  /\.(php|env|git|txt|xml|json|png|jpe?g|gif|webp|svg|ico|css|js|map|woff2?|ttf|zip|tar|gz|sql|bak|log|asp|aspx|cgi|jsp|ya?ml|ini|conf)$/i;
const BOT_PREFIX_RE =
  /^(wp-|xmlrpc|phpmyadmin|cgi-bin|\.well-known|autodiscover|apple-touch-icon|favicon)/i;

const ALIAS_PREFIX_MAP = {
  "admit-card": "admitcard",
  results: "result",
  "answer-key": "answerkey",
  "latest-jobs": "job",
  jobs: "job",
  admissions: "admission",
};

const JOB_PREFIXES = new Set([
  "job",
  "result",
  "admitcard",
  "answerkey",
  "admission",
  "syllabus",
  "important",
]);

function safeDecode(str) {
  try {
    return decodeURIComponent(str);
  } catch {
    return "";
  }
}

function cleanDocId(id) {
  if (!id) return "";
  const cleaned = String(id)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.length > 400 ? cleaned.slice(0, 400).replace(/-+$/g, "") : cleaned;
}

function isBotOrAssetSlug(slug) {
  if (!slug || slug.length > 300) return true;
  return BOT_EXT_RE.test(slug) || BOT_PREFIX_RE.test(slug);
}

function readStrField(fields, key) {
  const v = fields?.[key];
  if (!v) return "";
  if (typeof v.stringValue === "string") return v.stringValue;
  return "";
}

function readSecondaryCategories(fields) {
  const arr = fields?.secondaryCategories?.arrayValue?.values;
  if (!Array.isArray(arr)) return [];
  return arr
    .map((x) => String(x?.stringValue || "").toUpperCase().trim())
    .filter(Boolean);
}

function getCanonicalPrefix(fields) {
  const cat = readStrField(fields, "category").toUpperCase();
  const title = readStrField(fields, "title").toLowerCase();
  const sec = readSecondaryCategories(fields);

  const isAns =
    sec.includes("ANSWER KEY") ||
    sec.includes("ANSKEY") ||
    cat.includes("ANSWER KEY") ||
    cat === "ANSKEY" ||
    title.includes("answer key") ||
    title.includes("ans key") ||
    title.includes("response sheet") ||
    title.includes("answer sheet") ||
    (cat.includes("ANSWER") && !cat.includes("RESULT"));

  const isRes =
    sec.includes("RESULT") ||
    sec.includes("RESULTS") ||
    cat === "RESULT" ||
    cat.includes("RESULT & ANSWER KEY") ||
    (!isAns &&
      (cat.includes("RESULT") ||
        title.includes("result") ||
        title.includes("marks") ||
        title.includes("merit list") ||
        title.includes("score card") ||
        title.includes("cut off")));

  if (isRes) return "result";

  const isAdmit =
    sec.includes("ADMIT CARD") ||
    sec.includes("ADMIT") ||
    cat === "ADMIT CARD" ||
    cat === "ADMIT" ||
    (!isAns &&
      (cat.includes("ADMIT") ||
        title.includes("admit card") ||
        title.includes("hall ticket") ||
        title.includes("exam city") ||
        title.includes("application status")));

  if (isAdmit) return "admitcard";
  if (isAns) return "answerkey";

  if (
    sec.includes("ADMISSION") ||
    sec.includes("ADMISSIONS") ||
    cat.includes("ADMISSION") ||
    title.includes("admission") ||
    title.includes("entrance")
  ) {
    return "admission";
  }

  if (
    sec.includes("SYLLABUS") ||
    cat === "SYLLABUS" ||
    cat.includes("SYLLABUS") ||
    title.includes("syllabus") ||
    title.includes("exam pattern")
  ) {
    return "syllabus";
  }

  if (
    sec.includes("DOCUMENTS") ||
    sec.includes("DOCUMENT") ||
    sec.includes("CERTIFICATE VERIFICATION") ||
    sec.includes("IMPORTANT") ||
    cat.includes("DOCUMENT") ||
    cat.includes("CERTIFICATE") ||
    cat.includes("IMPORTANT") ||
    title.includes("document") ||
    title.includes("certificate") ||
    title.includes("verification") ||
    title.includes("important") ||
    title.includes("scheme") ||
    title.includes("yojna")
  ) {
    return "important";
  }

  return "job";
}

function resolveSocialImage(fields, slug) {
  const raw =
    readStrField(fields, "faqImage") ||
    readStrField(fields, "postImage") ||
    readStrField(fields, "bannerImage") ||
    readStrField(fields, "image") ||
    readStrField(fields, "thumbnail");
  if (!raw) return `${SITE_ORIGIN}/image.png`;
  const trimmed = raw.trim();
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) return trimmed;
  if (trimmed.startsWith("/")) return `${SITE_ORIGIN}${trimmed}`;
  if (trimmed.startsWith("data:image/")) {
    return `${SITE_ORIGIN}/api/post-image/${encodeURIComponent(cleanDocId(slug))}`;
  }
  return `${SITE_ORIGIN}/image.png`;
}

async function fetchDocMetaEdgeCached(docId, ctx) {
  const safeId = cleanDocId(docId);
  if (!safeId) return null;
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const cacheKey = `${EDGE_META_ORIGIN}${encodeURIComponent(safeId)}`;

  if (cache) {
    try {
      const hit = await cache.match(cacheKey);
      if (hit && hit.ok) {
        const data = await hit.json();
        return data.found ? data.meta : null;
      }
    } catch {}
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      `${FIRESTORE_DOC_BASE}${encodeURIComponent(safeId)}?mask.fieldPaths=title&mask.fieldPaths=shortInfo&mask.fieldPaths=description&mask.fieldPaths=subtitle&mask.fieldPaths=category&mask.fieldPaths=secondaryCategories&mask.fieldPaths=status&mask.fieldPaths=faqImage&mask.fieldPaths=postImage&mask.fieldPaths=bannerImage`,
      { signal: controller.signal }
    );
    clearTimeout(timeout);

    if (res.status === 404) {
      if (cache) {
        const put = cache
          .put(
            cacheKey,
            new Response(JSON.stringify({ found: false }), {
              headers: {
                "Content-Type": "application/json",
                "Cache-Control": "public, max-age=1800",
              },
            })
          )
          .catch(() => {});
        if (ctx?.waitUntil) ctx.waitUntil(put);
      }
      return null;
    }
    if (!res.ok) return null;

    const raw = await res.json();
    const fields = raw?.fields;
    if (!fields) return null;

    const status = readStrField(fields, "status").toLowerCase();
    const title = readStrField(fields, "title");
    if (!title || status === "draft") return null;

    const rawDesc =
      readStrField(fields, "shortInfo") ||
      readStrField(fields, "description") ||
      readStrField(fields, "subtitle") ||
      `${title}. Check details, dates, eligibility, and direct official links on Career Diary.`;
    const description =
      rawDesc.length > 200 ? `${rawDesc.slice(0, 197)}...` : rawDesc;

    const meta = {
      title,
      description,
      prefix: getCanonicalPrefix(fields),
      image: resolveSocialImage(fields, safeId),
    };

    if (cache) {
      const put = cache
        .put(
          cacheKey,
          new Response(JSON.stringify({ found: true, meta }), {
            headers: {
              "Content-Type": "application/json",
              "Cache-Control": "public, max-age=300",
            },
          })
        )
        .catch(() => {});
      if (ctx?.waitUntil) ctx.waitUntil(put);
    }
    return meta;
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

async function fetchAsset(env, origin, assetPath) {
  let targetUrl = new URL(assetPath, origin);
  let res = await env.ASSETS.fetch(new Request(targetUrl.toString(), { redirect: "manual" }));
  if (res.status >= 300 && res.status < 400) {
    const loc = res.headers.get("location");
    if (loc) {
      targetUrl = new URL(loc, targetUrl);
      res = await env.ASSETS.fetch(new Request(targetUrl.toString()));
    }
  }
  return res;
}

async function serveNotFound(env, origin) {
  try {
    const res = await fetchAsset(env, origin, "/404.html");
    if (res && res.ok) {
      const headers = new Headers(res.headers);
      headers.set("Content-Type", "text/html; charset=utf-8");
      headers.set("Cache-Control", "public, max-age=60");
      return new Response(res.body, { status: 404, headers });
    }
  } catch {}
  return new Response("Not Found", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

async function serveShellWithMeta(env, origin, shellPath, pageUrl, meta, isHead = false) {
  const shellRes = await fetchAsset(env, origin, shellPath);
  if (!shellRes || !shellRes.ok) {
    return serveNotFound(env, origin);
  }
  if (isHead) {
    const headers = new Headers(shellRes.headers);
    headers.delete("content-length");
    headers.set("Content-Type", "text/html; charset=utf-8");
    headers.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=600");
    headers.set("X-CD-Mode", "shell-fallback");
    return new Response(null, { status: 200, headers });
  }

  const pageTitle = meta?.title ? `${meta.title} | Career Diary` : "Career Diary | CareerDiary.in";
  const pageDesc =
    meta?.description ||
    "Latest Indian Govt Jobs, Admit Cards, Answer Keys, Results, Syllabus & Practice Tests on Career Diary.";
  const pageImg = meta?.image || `${SITE_ORIGIN}/image.png`;

  const rewriter = new HTMLRewriter()
    .on("title", {
      element(el) {
        el.setInnerContent(pageTitle);
      },
    })
    .on('meta[name="description"]', {
      element(el) {
        el.setAttribute("content", pageDesc);
      },
    })
    .on('link[rel="canonical"]', {
      element(el) {
        el.setAttribute("href", pageUrl);
      },
    })
    .on('meta[property="og:title"]', {
      element(el) {
        el.setAttribute("content", pageTitle);
      },
    })
    .on('meta[property="og:description"]', {
      element(el) {
        el.setAttribute("content", pageDesc);
      },
    })
    .on('meta[property="og:url"]', {
      element(el) {
        el.setAttribute("content", pageUrl);
      },
    })
    .on('meta[property="og:image"]', {
      element(el) {
        el.setAttribute("content", pageImg);
      },
    })
    .on('meta[name="twitter:title"]', {
      element(el) {
        el.setAttribute("content", pageTitle);
      },
    })
    .on('meta[name="twitter:description"]', {
      element(el) {
        el.setAttribute("content", pageDesc);
      },
    })
    .on('meta[name="twitter:image"]', {
      element(el) {
        el.setAttribute("content", pageImg);
      },
    });

  const transformed = rewriter.transform(shellRes);
  const headers = new Headers(transformed.headers);
  headers.delete("content-length");
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=600");
  headers.set("X-CD-Mode", "shell-fallback");
  return new Response(transformed.body, { status: 200, headers });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const pathname = url.pathname;

    // 1. Pass API routes, Next internal assets, admin routes, and non-GET/HEAD requests to OpenNext Worker
    if (
      (request.method !== "GET" && request.method !== "HEAD") ||
      pathname.startsWith("/api/") ||
      pathname.startsWith("/_next/") ||
      pathname === "/admin" ||
      pathname.startsWith("/admin/")
    ) {
      return openNextWorker.fetch(request, env, ctx);
    }

    const segments = pathname.split("/").filter(Boolean);
    if (segments.length === 0) {
      return openNextWorker.fetch(request, env, ctx);
    }

    // 2. Reject obvious bot/scanner probes immediately (0 Firestore reads, <0.1ms CPU)
    const lastSeg = segments[segments.length - 1];
    if (isBotOrAssetSlug(lastSeg) || isBotOrAssetSlug(segments[0])) {
      return new Response("Not Found", {
        status: 404,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=3600",
        },
      });
    }

    const first = segments[0].toLowerCase();

    // 3. Alias prefix redirects (/admit-card/:slug -> /admitcard/:slug, etc.)
    if (segments.length === 2 && Object.prototype.hasOwnProperty.call(ALIAS_PREFIX_MAP, first)) {
      const target = `${url.origin}/${ALIAS_PREFIX_MAP[first]}/${segments[1]}${url.search}`;
      return Response.redirect(target, 307);
    }

    const isHead = request.method === "HEAD";

    // 4. Newly published job / result / admitcard / answerkey / admission / syllabus / important pages
    if (segments.length === 2 && JOB_PREFIXES.has(first)) {
      const slug = safeDecode(segments[1]);
      if (!slug) return serveNotFound(env, url.origin);
      const meta = await fetchDocMetaEdgeCached(slug, ctx);
      if (!meta) return serveNotFound(env, url.origin);
      const canonicalUrl = `${SITE_ORIGIN}/${first}/${slug}`;
      return serveShellWithMeta(env, url.origin, "/__shell/job/", canonicalUrl, meta, isHead);
    }

    // 5. Newly published Current Affairs detail pages
    if (segments.length === 2 && first === "current-affairs") {
      const slug = safeDecode(segments[1]).replace(/^ca_/i, "");
      if (!slug) return serveNotFound(env, url.origin);
      const meta = await fetchDocMetaEdgeCached(`ca_${slug}`, ctx);
      if (!meta) return serveNotFound(env, url.origin);
      return serveShellWithMeta(
        env,
        url.origin,
        "/__shell/current-affairs/",
        `${SITE_ORIGIN}/current-affairs/${slug}`,
        meta,
        isHead
      );
    }

    // 6. Newly published PYQ detail pages
    if (segments.length === 2 && first === "pyq") {
      const slug = safeDecode(segments[1]).replace(/^pyq_/i, "");
      if (!slug) return serveNotFound(env, url.origin);
      const meta = await fetchDocMetaEdgeCached(`pyq_${slug}`, ctx);
      if (!meta) return serveNotFound(env, url.origin);
      return serveShellWithMeta(
        env,
        url.origin,
        "/__shell/pyq/",
        `${SITE_ORIGIN}/pyq/${slug}`,
        meta,
        isHead
      );
    }

    // 7. Newly published Test Series exam/set pages (docId may differ from exam-set URL, so serve shell cleanly)
    if ((segments.length === 2 || segments.length === 3) && first === "test-series") {
      const seg1 = safeDecode(segments[1]);
      const seg2 = segments.length === 3 ? safeDecode(segments[2]) : "";
      if (!seg1 || (segments.length === 3 && !seg2)) return serveNotFound(env, url.origin);
      const slugHint = segments.length === 3 ? `${seg1}-${seg2}` : seg1;
      const meta =
        (await fetchDocMetaEdgeCached(`ts_${slugHint}`, ctx)) ||
        (segments.length === 3 ? await fetchDocMetaEdgeCached(`ts_${seg2}`, ctx) : null);
      return serveShellWithMeta(
        env,
        url.origin,
        "/__shell/test-series/",
        `${SITE_ORIGIN}${pathname}`,
        meta,
        isHead
      );
    }

    // 8. Newly published single-segment root slug -> fast 307 redirect to canonical route
    if (segments.length === 1) {
      const slug = safeDecode(segments[0]);
      if (!slug) return serveNotFound(env, url.origin);
      const jobMeta = await fetchDocMetaEdgeCached(slug, ctx);
      if (jobMeta) {
        return Response.redirect(`${url.origin}/${jobMeta.prefix}/${cleanDocId(slug)}${url.search}`, 307);
      }
      const caMeta = await fetchDocMetaEdgeCached(`ca_${slug}`, ctx);
      if (caMeta) {
        return Response.redirect(`${url.origin}/current-affairs/${cleanDocId(slug).replace(/^ca_/, "")}${url.search}`, 307);
      }
      const pyqMeta = await fetchDocMetaEdgeCached(`pyq_${slug}`, ctx);
      if (pyqMeta) {
        return Response.redirect(`${url.origin}/pyq/${cleanDocId(slug).replace(/^pyq_/, "")}${url.search}`, 307);
      }
      return serveNotFound(env, url.origin);
    }

    // 9. Unknown multi-segment routes -> static 404 (avoid burning Worker CPU on Next.js 16 SSR)
    return serveNotFound(env, url.origin);
  },
};
