/**
 * Creates ready-to-use staff sign-ins: one strong password per account.
 *
 *   npm run accounts:create                       all 19 accounts
 *   npm run accounts:create -- pdrrmo.admin       only the named account(s) (password reset)
 *
 * Writes these files to private/ (git-ignored, never commit or upload them):
 *   staff-credentials.private.csv   usernames + plain-text passwords to hand out
 *   staff-passwords.sql             hashes only: run in the Supabase SQL Editor
 *   staff-hashes.local.json         hashes only: lets `npm run dev` sign in without Supabase
 *
 * Plain-text passwords exist only in the CSV. Hand them out, then delete it.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { buildInitialData } from '../src/data/albaySeed.js';
import { hashPassword } from '../server/auth.js';
import { exportStaffSeed } from './export-staff-seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, '../private');

// No look-alike characters (0/O, 1/l/I) so passwords are easy to read out
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

function generatePassword(): string {
  // 4 groups of 5 = 20 characters, about 116 bits of randomness
  const groups: string[] = [];
  for (let g = 0; g < 4; g++) {
    let part = '';
    for (let i = 0; i < 5; i++) part += ALPHABET[crypto.randomInt(ALPHABET.length)];
    groups.push(part);
  }
  return groups.join('-');
}

const sqlLit = (v: string) => `'${v.replace(/'/g, "''")}'`;
const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

const all = buildInitialData().staffAccounts;
const wanted = process.argv.slice(2).map((u) => u.toLowerCase());
const unknown = wanted.filter((u) => !all.some((a) => a.username === u));
if (unknown.length) {
  console.error(`Unknown username(s): ${unknown.join(', ')}`);
  process.exit(1);
}
const accounts = wanted.length ? all.filter((a) => wanted.includes(a.username)) : all;

const issued = accounts.map((a) => {
  const password = generatePassword();
  return { account: a, password, hash: hashPassword(password) };
});

fs.mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString();

// 1. Credentials sheet (plain text)
const csv = [
  'office,display_name,role,username,password',
  ...issued.map(({ account: a, password }) =>
    [a.office, a.displayName, a.role, a.username, password].map(csvCell).join(',')
  ),
].join('\n');
fs.writeFileSync(path.join(outDir, 'staff-credentials.private.csv'), csv + '\n', 'utf8');

// 2. SQL for Supabase (hashes only)
const sql = [
  `-- Staff password hashes generated ${stamp} by scripts/create-staff-accounts.ts`,
  '-- Run in the Supabase SQL Editor AFTER schema.sql and seed.sql.',
  '-- Contains hashes only (no plain-text passwords), but keep it private.',
  'begin;',
  ...issued.map(
    ({ account: a, hash }) =>
      `update staff_accounts set password_hash = ${sqlLit(hash)}, password_updated_at = now(), active = true ` +
      `where username = ${sqlLit(a.username)};`
  ),
  // Fail loudly if seed.sql has not been run (an update that touches no row)
  `do $$ begin if (select count(*) from staff_accounts where username in (${issued
    .map(({ account: a }) => sqlLit(a.username))
    .join(', ')}) and password_hash is not null) < ${issued.length} then ` +
    `raise exception 'Some staff accounts are missing: run supabase/seed.sql first'; end if; end $$;`,
  'commit;',
  '',
].join('\n');
fs.writeFileSync(path.join(outDir, 'staff-passwords.sql'), sql, 'utf8');

// 3. Local dev fallback (hashes only). Merge so a single reset keeps the others.
const localFile = path.join(outDir, 'staff-hashes.local.json');
const existing: Array<Record<string, unknown>> = fs.existsSync(localFile)
  ? JSON.parse(fs.readFileSync(localFile, 'utf8'))
  : [];
const byUser = new Map(existing.map((r) => [r.username as string, r]));
for (const { account: a, hash } of issued) {
  byUser.set(a.username, {
    id: a.id,
    username: a.username,
    display_name: a.displayName,
    role: a.role,
    lgu_id: a.lguId ?? null,
    staff_group: a.group,
    office: a.office,
    active: true,
    password_hash: hash,
  });
}
fs.writeFileSync(localFile, JSON.stringify([...byUser.values()], null, 2) + '\n', 'utf8');

console.log(`Created passwords for ${issued.length} account(s). Files in private/:`);
console.log('  staff-credentials.private.csv  <- hand these out, then delete the file');
console.log('  staff-passwords.sql            <- run in Supabase SQL Editor');
console.log('  staff-hashes.local.json        <- used by npm run dev when Supabase is not set');

// Keep the internal sheet and combined seed in step with the new passwords
try {
  exportStaffSeed();
  console.log('  staff-accounts.internal.md     <- usernames + passwords by Admin / Cities / Municipalities');
  console.log('  staff-accounts.seed.sql        <- one-step SQL seed for all staff logins');
} catch (err) {
  console.warn(`Skipped internal export: ${err instanceof Error ? err.message : err}`);
}
