#!/usr/bin/env node
/* Generates api/coach/library.json from the frontend's exercise dataset.
 *
 *   node scripts/build-coach-library.mjs           # write
 *   node scripts/build-coach-library.mjs --check   # fail if stale (CI)
 *
 * The API needs the catalogue for two things the client cannot do for it: validating that
 * every exercise id a proposal references actually exists (FR-16), and building payloads for
 * scheduled reviews, which run with nobody's browser open. Rather than teach the api build to
 * reach into frontend/, the index is generated and committed — the same arrangement the
 * translated instruction packs in src/instr/ already use.
 *
 * Only the fields the Coach reasons over are kept: an id, a name (plus the Italian one), the
 * three taxonomy fields it filters on, and whether the app's own plans use it (`c`). Instructions, images and secondary muscles stay out — they would
 * quadruple a payload the model has no use for.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'frontend', 'src', 'lib', 'exercises-data.js');
const out = join(root, 'api', 'coach', 'library.json');

const { EXDB } = await import(pathToFileURL(src).href);
// Italian names (shown in the app under the English one): the Coach writes in the app's
// language, so it should call an exercise what the person sees on screen.
const IT = (await import(pathToFileURL(join(root, 'frontend', 'src', 'exnames', 'it.js')).href)).default;
// The exercises the app's own plans are built from (ready-made programs and the rule-based
// builder). Marked `c: 1` so the Coach can prefer mainstream, well-known movements over the
// catalogue's long tail. Read from the source as text: those modules need Vite to import.
const COMMON = new Set();
for (const f of ['programs.js', 'program-builder.js']) {
  for (const m of readFileSync(join(root, 'frontend', 'src', 'lib', f), 'utf8').matchAll(/'(\d{4})'/g)) COMMON.add(m[1]);
}
const index = EXDB.map(e => ({
  id: e.id, n: e.n, bp: e.bp, tg: e.tg, eq: e.eq,
  ...(IT[e.id] ? { it: IT[e.id] } : {}),
  ...(COMMON.has(e.id) ? { c: 1 } : {})
}));
const json = JSON.stringify({ generated_from: 'frontend/src/lib/exercises-data.js', count: index.length, exercises: index }) + '\n';

if (process.argv.includes('--check')) {
  let current = null;
  try { current = readFileSync(out, 'utf8'); } catch { /* missing counts as stale */ }
  if (current !== json) {
    console.error('api/coach/library.json is out of date — run: node scripts/build-coach-library.mjs');
    process.exit(1);
  }
  console.log(`api/coach/library.json in sync (${index.length} exercises).`);
} else {
  writeFileSync(out, json);
  console.log(`Wrote ${out} — ${index.length} exercises, ${(json.length / 1024).toFixed(0)} KB.`);
}
