/**
 * Staff authentication for the Albay EWS API.
 *
 * - Passwords are stored as scrypt hashes (never plain text) in
 *   Supabase `staff_accounts.password_hash`.
 * - A successful sign-in sets an HttpOnly, HMAC-signed session cookie.
 * - `requireStaff` protects endpoints that cost money or trigger actions.
 *
 * Environment:
 *   SESSION_SECRET             required, 32+ random characters
 *   SUPABASE_URL               Supabase project URL
 *   SUPABASE_SERVICE_ROLE_KEY  server-only key used to read password hashes
 *
 * Without Supabase (trial mode), the server checks passwords against
 * server/staffSeed.ts, the internal seed of password HASHES written by
 * `npm run accounts:create` / `npm run accounts:export`. No plain-text
 * passwords are ever stored in the code.
 */
import crypto from 'crypto';
import type express from 'express';
import type { StaffAccount } from '../src/types/ews.js';
import { STAFF_SEED } from './staffSeed.js';

// ---------------------------------------------------------------------
// Password hashing (scrypt, Node built-in)
// ---------------------------------------------------------------------
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, KEY_LEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P });
  return ['scrypt', SCRYPT_N, SCRYPT_R, SCRYPT_P, salt.toString('base64'), key.toString('base64')].join('$');
}

export function verifyPassword(password: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, saltB64, keyB64] = parts;
  const expected = Buffer.from(keyB64, 'base64');
  const actual = crypto.scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
  });
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

// A real hash of a random value, so unknown usernames take as long as known ones
const DUMMY_HASH = hashPassword(crypto.randomBytes(16).toString('hex'));

// ---------------------------------------------------------------------
// Account lookup
// ---------------------------------------------------------------------
export interface StaffRow {
  id: string;
  username: string;
  display_name: string;
  role: 'admin' | 'lgu';
  lgu_id: string | null;
  staff_group: StaffAccount['group'];
  office: string;
  active: boolean;
  password_hash: string | null;
}

function supabaseConfig() {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return url && key ? { url, key } : null;
}

export function authBackend(): 'supabase' | 'seed-file' | 'none' {
  if (supabaseConfig()) return 'supabase';
  if (STAFF_SEED.length > 0) return 'seed-file';
  return 'none';
}

async function findStaff(username: string): Promise<StaffRow | null> {
  const sb = supabaseConfig();
  if (sb) {
    const url =
      `${sb.url}/rest/v1/staff_accounts` +
      `?username=eq.${encodeURIComponent(username)}` +
      `&select=id,username,display_name,role,lgu_id,staff_group,office,active,password_hash&limit=1`;
    const res = await fetch(url, {
      headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` },
    });
    if (!res.ok) throw new Error(`Supabase lookup failed (${res.status})`);
    const rows = (await res.json()) as StaffRow[];
    return rows[0] ?? null;
  }
  if (authBackend() === 'seed-file') {
    return STAFF_SEED.find((r) => r.username === username) ?? null;
  }
  return null;
}

function toAccount(row: StaffRow): StaffAccount {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    lguId: row.lgu_id ?? undefined,
    group: row.staff_group,
    office: row.office,
  };
}

// ---------------------------------------------------------------------
// Signed session cookie
// ---------------------------------------------------------------------
const COOKIE = 'ews_session';
const SESSION_HOURS = 12;

function secret(): string | null {
  const s = process.env.SESSION_SECRET?.trim();
  return s && s.length >= 32 ? s : null;
}

function sign(data: string, key: string): string {
  return crypto.createHmac('sha256', key).update(data).digest('base64url');
}

function issueSession(res: express.Response, account: StaffAccount) {
  const key = secret()!;
  const payload = Buffer.from(
    JSON.stringify({ a: account, exp: Date.now() + SESSION_HOURS * 3600_000 })
  ).toString('base64url');
  const secure = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${payload}.${sign(payload, key)}; Path=/; HttpOnly; SameSite=Lax; ` +
      `Max-Age=${SESSION_HOURS * 3600}${secure ? '; Secure' : ''}`
  );
}

function clearSession(res: express.Response) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

export function readSession(req: express.Request): StaffAccount | null {
  const key = secret();
  if (!key) return null;
  const raw = (req.headers.cookie ?? '')
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
  if (!raw) return null;
  const [payload, sig] = raw.split('.');
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload, key));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  try {
    const { a, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof exp === 'number' && exp > Date.now() ? (a as StaffAccount) : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------
// Brute-force throttle (per server instance)
// ---------------------------------------------------------------------
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60_000;
const failures = new Map<string, { count: number; until: number }>();

function throttleKey(req: express.Request, username: string) {
  const ip = String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();
  return `${ip}|${username}`;
}

// ---------------------------------------------------------------------
// Middleware + routes
// ---------------------------------------------------------------------
declare module 'express-serve-static-core' {
  interface Request {
    staff?: StaffAccount;
  }
}

/** Rejects requests without a valid staff session. */
export const requireStaff: express.RequestHandler = (req, res, next) => {
  const staff = readSession(req);
  if (!staff) return res.status(401).json({ error: 'Sign in as staff to use this feature.' });
  req.staff = staff;
  next();
};

/** LGU operators may act only on their own LGU; the admin on any. */
export function canActOnLgu(staff: StaffAccount | undefined, lguId: unknown): boolean {
  if (!staff) return false;
  return staff.role === 'admin' || (typeof lguId === 'string' && staff.lguId === lguId);
}

export function registerAuthRoutes(app: express.Express) {
  app.post('/api/auth/login', async (req, res) => {
    if (!secret()) {
      const len = process.env.SESSION_SECRET?.trim().length ?? 0;
      return res.status(503).json({
        error: len
          ? `Sign-in is not configured: SESSION_SECRET is only ${len} characters; it needs 32 or more.`
          : 'Sign-in is not configured: SESSION_SECRET is missing on this deployment. Add it in Vercel and redeploy.',
      });
    }
    if (authBackend() === 'none') {
      return res.status(503).json({
        error: 'Sign-in is not configured: no staff accounts. Run npm run accounts:create.',
      });
    }

    const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!username || !password) {
      return res.status(400).json({ error: 'Enter your username and password.' });
    }

    const tKey = throttleKey(req, username);
    const t = failures.get(tKey);
    if (t && t.until > Date.now() && t.count >= MAX_FAILURES) {
      return res.status(429).json({ error: 'Too many failed attempts. Try again in 15 minutes.' });
    }

    let row: StaffRow | null;
    try {
      row = await findStaff(username);
    } catch (err) {
      console.error('Staff lookup failed:', err);
      return res.status(502).json({ error: 'Account service is unavailable. Try again shortly.' });
    }

    const ok = verifyPassword(password, row?.password_hash ?? DUMMY_HASH) && Boolean(row?.active);
    if (!ok || !row) {
      const prev = t && t.until > Date.now() ? t.count : 0;
      failures.set(tKey, { count: prev + 1, until: Date.now() + LOCK_MS });
      return res.status(401).json({ error: 'Incorrect username or password.' });
    }

    failures.delete(tKey);
    const account = toAccount(row);
    issueSession(res, account);
    return res.json({ account });
  });

  app.get('/api/auth/me', (req, res) => {
    const account = readSession(req);
    if (!account) return res.status(401).json({ account: null });
    return res.json({ account });
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearSession(res);
    return res.json({ ok: true });
  });
}
