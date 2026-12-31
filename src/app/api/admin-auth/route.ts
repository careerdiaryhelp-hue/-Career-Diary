export const dynamic = 'force-dynamic';

const SESSION_COOKIE_NAME = 'cd_admin_session';
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
// Set ADMIN_PASSCODE in deployment environment variables to override and rotate the default passcode.
const DEFAULT_ADMIN_PASSCODE = 'Careerdiary@2210';

const encoder = new TextEncoder();

function getAdminPasscode(): string {
  const fromEnv = typeof process !== 'undefined' ? process.env?.ADMIN_PASSCODE : '';
  return (fromEnv && String(fromEnv).trim()) || DEFAULT_ADMIN_PASSCODE;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || a.length === 0) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoder.encode(value));
  return bytesToHex(new Uint8Array(digest));
}

async function getSessionSecret(passcode: string): Promise<string> {
  const fromEnv = typeof process !== 'undefined' ? process.env?.ADMIN_SESSION_SECRET : '';
  if (fromEnv && String(fromEnv).trim()) {
    return String(fromEnv).trim();
  }
  // Derived deterministically from the active passcode so sessions stay valid across serverless cold starts
  // and are automatically invalidated whenever ADMIN_PASSCODE is rotated.
  return sha256Hex(`cd-admin-session-v1:${passcode}`);
}

async function signExpiry(expMs: number, secret: string): Promise<string> {
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(String(expMs)));
  return bytesToHex(new Uint8Array(sig));
}

function readCookie(cookieHeader: string | null, name: string): string {
  if (!cookieHeader) return '';
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return '';
}

function isHttpsRequest(request: Request): boolean {
  const proto = request.headers.get('x-forwarded-proto');
  if (proto) return proto.split(',')[0].trim().toLowerCase() === 'https';
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

function isSameOriginIfPresent(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

const NO_INDEX_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};

export async function GET(request: Request) {
  try {
    const token = readCookie(request.headers.get('cookie'), SESSION_COOKIE_NAME);
    if (!token) {
      return Response.json({ authenticated: false }, { headers: NO_INDEX_HEADERS });
    }
    const dot = token.indexOf('.');
    if (dot === -1) {
      return Response.json({ authenticated: false }, { headers: NO_INDEX_HEADERS });
    }
    const expMs = Number(token.slice(0, dot));
    const providedSig = token.slice(dot + 1);
    if (!Number.isFinite(expMs) || expMs <= Date.now()) {
      return Response.json({ authenticated: false }, { headers: NO_INDEX_HEADERS });
    }
    const secret = await getSessionSecret(getAdminPasscode());
    const expectedSig = await signExpiry(expMs, secret);
    const valid = constantTimeEqualHex(providedSig, expectedSig);
    return Response.json({ authenticated: valid }, { headers: NO_INDEX_HEADERS });
  } catch {
    return Response.json({ authenticated: false }, { headers: NO_INDEX_HEADERS });
  }
}

export async function POST(request: Request) {
  if (!isSameOriginIfPresent(request)) {
    return Response.json({ authenticated: false, error: 'Cross-origin request rejected.' }, { status: 403, headers: NO_INDEX_HEADERS });
  }
  try {
    const body = await request.json().catch(() => ({}));
    const submitted = typeof body?.passcode === 'string' ? body.passcode : '';
    const expected = getAdminPasscode();

    const [submittedHash, expectedHash] = await Promise.all([
      sha256Hex(submitted),
      sha256Hex(expected),
    ]);

    if (!constantTimeEqualHex(submittedHash, expectedHash)) {
      await new Promise((r) => setTimeout(r, 400));
      return Response.json(
        { authenticated: false, error: 'Invalid Admin Passcode! Please try again.' },
        { status: 401, headers: NO_INDEX_HEADERS }
      );
    }

    const expMs = Date.now() + SESSION_TTL_SECONDS * 1000;
    const secret = await getSessionSecret(expected);
    const sig = await signExpiry(expMs, secret);
    const token = `${expMs}.${sig}`;
    const secureFlag = isHttpsRequest(request) ? '; Secure' : '';
    const cookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}${secureFlag}`;

    return Response.json(
      { authenticated: true },
      {
        headers: {
          ...NO_INDEX_HEADERS,
          'Set-Cookie': cookie,
        },
      }
    );
  } catch {
    return Response.json(
      { authenticated: false, error: 'Unable to verify passcode right now.' },
      { status: 500, headers: NO_INDEX_HEADERS }
    );
  }
}

export async function DELETE(request: Request) {
  if (!isSameOriginIfPresent(request)) {
    return Response.json({ authenticated: false }, { status: 403, headers: NO_INDEX_HEADERS });
  }
  const secureFlag = isHttpsRequest(request) ? '; Secure' : '';
  const clearCookie = `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`;
  return Response.json(
    { authenticated: false },
    {
      headers: {
        ...NO_INDEX_HEADERS,
        'Set-Cookie': clearCookie,
      },
    }
  );
}
