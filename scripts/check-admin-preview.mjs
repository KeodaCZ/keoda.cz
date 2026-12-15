/**
 * Cross-check: the CMS preview pane and the calendar render the same row.
 *
 * Run: npm run check:admin  (builds first — see below)
 *
 * `rowText` exists twice on purpose: once in `src/components/ScheduleFull.astro`
 * for the site, once in `public/admin/preview.js` for the admin's preview pane.
 * A file under `public/` is copied to the output verbatim and cannot import
 * from `src/`, so the second copy is unavoidable. What is avoidable is the two
 * drifting apart, which they did twice in one week — and a drifted preview is
 * worse than no preview, because it shows the owner one wording while the site
 * publishes another.
 *
 * Eyeballing it is not an option: the preview pane will not load without the
 * owner's GitHub token, so nothing automated can open it. This runs the
 * shipped function over the real data instead and compares the answer with
 * what the built page actually contains.
 *
 * Lifted out of a session scratchpad and into the repo on 2026-12-15, after
 * the second machine turned out not to have it — a verification tool that
 * exists on one computer is not a verification tool.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { ROOT } from './lib/files.mjs';

const CALENDAR = path.join(ROOT, 'dist', 'kalendar', 'index.html');

function read(file, hint) {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error(`${path.relative(ROOT, file)} tu není${hint ? ` — ${hint}` : ''}`);
    }
    throw error;
  }
}

// Pull rowText straight out of the shipped preview file rather than retyping
// it, so this tests what the CMS actually loads.
const src = read(path.join(ROOT, 'public', 'admin', 'preview.js'));
const match = src.match(/function rowText\(entry\) \{[\s\S]*?\n {2}\}/);
if (!match) throw new Error('rowText not found in preview.js — did it get renamed?');
const previewRowText = new Function(`${match[0]}; return rowText;`)();

// Against the build, never the dev server: `astro dev` serves CSS and markup
// through Vite and can hold a stale copy of a component.
const html = read(CALENDAR, 'spusť napřed `npm run build`');

function siteRow(date) {
  const rows = [...html.matchAll(/<li class="row[^"]*"[^>]*>[\s\S]*?<\/li>/g)].map((m) => m[0]);
  const row = rows.find((r) => r.includes(`data-date="${date}"`));
  if (!row) return null;
  // The page is HTML, so an apostrophe arrives as &#39;. Decode before
  // comparing, or every title containing one reads as a mismatch.
  const decode = (s) =>
    s
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"');
  const pick = (re) => decode((row.match(re)?.[1] ?? '').replace(/<[^>]*>/g, '')).trim();
  return {
    title: pick(/class="row-title[^"]*"[^>]*>([^<]*)/),
    sub: pick(/class="row-sub[^"]*"[^>]*>([^<]*)/),
    prose: /row-title[^"]*prose/.test(row),
  };
}

const real = JSON.parse(read(path.join(ROOT, 'data', 'exceptions.json'))).exceptions;

// His real entries, plus the shapes his data happens not to contain today.
const cases = [
  ...real.map((e) => ({ label: e.date, entry: e })),
  { label: 'cancelled + reason', entry: { status: 'off', note: 'svatba', game: '' } },
  { label: 'game only', entry: { status: '', note: '', game: 'Skyrim' } },
  { label: 'nothing at all', entry: { status: '', note: '', game: '' } },
  { label: 'cancelled, no reason', entry: { status: 'off', note: '', game: '' } },
];

console.log('  case                 headline                                 sub            prose');
for (const { label, entry } of cases) {
  const p = previewRowText(entry);
  console.log(
    `  ${label.padEnd(20)} ${String(p.title).slice(0, 40).padEnd(40)} ${String(p.sub || '—').slice(0, 14).padEnd(14)} ${p.prose}`,
  );
}

console.log('\n  against the built site, for the dates it renders:');
let agree = 0;
let differ = 0;
for (const e of real) {
  const p = previewRowText(e);
  const s = siteRow(e.date);
  if (!s) {
    // Past days and anything beyond the window are not rendered at all, so a
    // missing row is the normal case, not a failure.
    console.log(`  ${e.date}  not on the page`);
    continue;
  }
  const same = p.title === s.title && (p.sub || '') === s.sub && p.prose === s.prose;
  same ? (agree += 1) : (differ += 1);
  console.log(`  ${e.date}  ${same ? 'same' : `DIFFERENT — site ${JSON.stringify(s)} vs preview ${JSON.stringify(p)}`}`);
}
console.log(`\n  agree: ${agree}, differ: ${differ}`);

/*
 * "differ: 0" out of nothing is not a pass, and saying so is the whole point of
 * these four lines. Only exceptions inside the calendar's rendered window can
 * be compared at all, so once every entry in the file has gone past — which is
 * the normal state of `exceptions.json`, since past ones expire by design — the
 * comparison silently has no input and still reports zero differences.
 *
 * Not an error either: nothing is wrong, the check just could not run. Add a
 * future-dated entry and run it again when you need the real answer.
 */
if (agree + differ === 0) {
  console.log('  ⚠ Nic k porovnání — žádná výjimka nespadá do zobrazeného okna.');
  console.log('    Tabulka nahoře platí, porovnání se sítí ale neproběhlo.');
} else if (differ > 0) {
  // Non-zero so this can gate something later without being rewritten.
  // `process.exitCode`, never `process.exit()` — see the scripts' convention.
  process.exitCode = 1;
}
