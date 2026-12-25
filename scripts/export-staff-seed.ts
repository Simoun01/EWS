/**
 * Builds the internal staff seed files from the passwords already issued
 * by `npm run accounts:create` (it does NOT make new passwords).
 *
 *   npm run accounts:export
 *
 * Reads   private/staff-credentials.private.csv  (plain-text passwords)
 *         private/staff-hashes.local.json        (hashes)
 * Writes  private/staff-accounts.internal.md     reference sheet: username + password,
 *                                                grouped Admin / Cities / Municipalities
 *         private/staff-accounts.seed.sql        one self-contained SQL seed that creates or
 *                                                updates all staff logins (hashes only)
 *         server/staffSeed.ts                    internal seed used for sign-in without
 *                                                Supabase (hashes only, committed)
 *
 * Everything in private/ is git-ignored. Never commit, upload or post these files.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { buildInitialData } from '../src/data/albaySeed.js';
import type { StaffAccount } from '../src/types/ews.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const privateDir = path.resolve(__dirname, '../private');

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

const sqlLit = (v: string | null | undefined) =>
  v === null || v === undefined ? 'null' : `'${v.replace(/'/g, "''")}'`;

export function exportStaffSeed(): { count: number } {
  const csvFile = path.join(privateDir, 'staff-credentials.private.csv');
  const hashFile = path.join(privateDir, 'staff-hashes.local.json');
  if (!fs.existsSync(csvFile) || !fs.existsSync(hashFile)) {
    throw new Error('No issued passwords found in private/. Run `npm run accounts:create` first.');
  }

  const [header, ...lines] = parseCsv(fs.readFileSync(csvFile, 'utf8'));
  const uCol = header.indexOf('username');
  const pCol = header.indexOf('password');
  const passwords = new Map(lines.map((l) => [l[uCol], l[pCol]]));
  const hashes = new Map(
    (JSON.parse(fs.readFileSync(hashFile, 'utf8')) as Array<{ username: string; password_hash: string }>).map(
      (r) => [r.username, r.password_hash]
    )
  );

  const catalog = buildInitialData();
  const lguName = new Map(catalog.lgus.map((l) => [l.id, l.name]));
  const accounts = catalog.staffAccounts;
  const missing = accounts.filter((a) => !passwords.get(a.username) || !hashes.get(a.username));
  if (missing.length) {
    throw new Error(
      `No password issued yet for: ${missing.map((a) => a.username).join(', ')}. ` +
        `Run \`npm run accounts:create -- ${missing.map((a) => a.username).join(' ')}\` first.`
    );
  }

  const groups: Array<{ title: string; group: StaffAccount['group'] }> = [
    { title: 'Provincial admin', group: 'Provincial' },
    { title: 'Component cities', group: 'Component cities' },
    { title: 'Municipalities', group: 'Municipalities' },
  ];
  const stamp = new Date().toISOString().slice(0, 10);

  // ---------- Reference sheet ----------
  const md: string[] = [
    '# Albay EWS staff sign-ins (INTERNAL)',
    '',
    `Generated ${stamp}. ${accounts.length} accounts.`,
    '',
    '> **Confidential.** Give each office only its own row, in person or over a private channel.',
    '> Do not email this file, post it in a chat, print it for a shared board, or upload it anywhere.',
    '> Passwords are case-sensitive and include the dashes.',
    '',
  ];
  for (const { title, group } of groups) {
    const rows = accounts
      .filter((a) => a.group === group)
      .sort((a, b) => (lguName.get(a.lguId ?? '') ?? a.displayName).localeCompare(lguName.get(b.lguId ?? '') ?? b.displayName));
    md.push(`## ${title} (${rows.length})`, '', '| LGU / office | Username | Password |', '| --- | --- | --- |');
    for (const a of rows) {
      const where = a.lguId ? `${lguName.get(a.lguId)} (${a.office})` : a.office;
      md.push(`| ${where} | \`${a.username}\` | \`${passwords.get(a.username)}\` |`);
    }
    md.push('');
  }
  md.push(
    '## Changing a password',
    '',
    '1. `npm run accounts:create -- <username>` makes a new password for that account only.',
    '2. `npm run accounts:export` rebuilds this sheet and `staff-accounts.seed.sql`.',
    '3. Run `staff-accounts.seed.sql` in the Supabase SQL Editor.',
    ''
  );
  fs.writeFileSync(path.join(privateDir, 'staff-accounts.internal.md'), md.join('\n'), 'utf8');

  // ---------- Self-contained SQL seed (hashes only) ----------
  const cols = [
    'id', 'username', 'display_name', 'role', 'lgu_id', 'staff_group', 'office',
    'active', 'password_hash', 'password_updated_at',
  ];
  const sql: string[] = [
    '-- =====================================================================',
    `-- Albay EWS — internal staff accounts seed (generated ${stamp})`,
    '-- Creates or updates every staff login: 1 provincial admin, 3 cities,',
    '-- 15 municipalities. Passwords are stored as scrypt hashes only; the',
    '-- plain-text passwords are in staff-accounts.internal.md.',
    '--',
    '-- Run in the Supabase SQL Editor after supabase/schema.sql and supabase/seed.sql.',
    '-- Safe to re-run. Keep private: do not commit or share.',
    '-- =====================================================================',
    '',
    'begin;',
    '',
  ];
  for (const { title, group } of groups) {
    const rows = accounts.filter((a) => a.group === group);
    sql.push(`-- ${title}`);
    sql.push(`insert into staff_accounts (${cols.join(', ')}) values`);
    sql.push(
      rows
        .map((a) =>
          `  (${[a.id, a.username, a.displayName, a.role, a.lguId ?? null, a.group, a.office]
            .map(sqlLit)
            .join(', ')}, true, ${sqlLit(hashes.get(a.username))}, now())`
        )
        .join(',\n')
    );
    sql.push(
      'on conflict (id) do update set\n' +
        cols
          .filter((c) => c !== 'id')
          .map((c) => `  ${c} = excluded.${c}`)
          .join(',\n') +
        ';',
      ''
    );
  }
  sql.push(
    `do $$ begin`,
    `  if (select count(*) from staff_accounts where password_hash is not null and active) < ${accounts.length} then`,
    `    raise exception 'Expected ${accounts.length} active staff logins';`,
    `  end if;`,
    `end $$;`,
    '',
    'commit;',
    ''
  );
  fs.writeFileSync(path.join(privateDir, 'staff-accounts.seed.sql'), sql.join('\n'), 'utf8');

  // ---------- Internal seed for trial mode (committed; hashes only) ----------
  const seedRows = accounts.map((a) => ({
    id: a.id,
    username: a.username,
    display_name: a.displayName,
    role: a.role,
    lgu_id: a.lguId ?? null,
    staff_group: a.group,
    office: a.office,
    active: true,
    password_hash: hashes.get(a.username)!,
  }));
  const ts = [
    '/**',
    ` * Internal staff seed (generated ${stamp} by scripts/export-staff-seed.ts). Do not edit by hand.`,
    ' * Used for sign-in when Supabase is not connected (trial mode).',
    ' * Holds scrypt password HASHES only; plain-text passwords never enter the code.',
    ' * Regenerate: npm run accounts:create  (or npm run accounts:export)',
    ' */',
    "import type { StaffRow } from './auth.js';",
    '',
    `export const STAFF_SEED: StaffRow[] = ${JSON.stringify(seedRows, null, 2)};`,
    '',
  ].join('\n');
  fs.writeFileSync(path.resolve(__dirname, '../server/staffSeed.ts'), ts, 'utf8');

  return { count: accounts.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { count } = exportStaffSeed();
    console.log(`Exported ${count} staff accounts to private/:`);
    console.log('  staff-accounts.internal.md  <- usernames + passwords by Admin / Cities / Municipalities');
    console.log('  staff-accounts.seed.sql     <- run in Supabase SQL Editor (hashes only)');
    console.log('  server/staffSeed.ts         <- trial sign-in without Supabase (hashes only)');
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
