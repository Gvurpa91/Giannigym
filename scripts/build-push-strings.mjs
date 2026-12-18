#!/usr/bin/env node
/* Generates api/push-strings.json from the frontend's locale packs.
 *
 *   node scripts/build-push-strings.mjs           # write
 *   node scripts/build-push-strings.mjs --check   # fail if stale (CI)
 *
 * Push notifications are composed on the server (rest timer, day reminder, Coach), where the
 * frontend's i18n isn't available — the api image doesn't ship frontend/. Rather than keep a
 * second set of translations by hand, the few strings a push can carry are copied out of
 * src/locales/ and committed, the same arrangement as api/coach/library.json. The frontend
 * locale files stay the one place a translation is written, and check-locales.mjs keeps every
 * language carrying every key.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Every string the server can put in a notification. English is the key and the fallback.
export const PUSH_KEYS = [
  'Rest over — next set!',
  'Workout day',
  '{0} is on the plan today — let’s go!',
  'Missed workout',
  '{0} was planned for {1}. Do it today?',
  'Test notification — this is what alerts look like.',
  'Your Coach has been reading',
  '1 suggestion after this week',
  '{0} suggestions after this week',
  '{0} updated your routines',
  'Open the app to see them.',
  'Your trainer removed the routines they had assigned you.',
  '{0} removed the routines they had sent you.',
  '{0} left you a note',
  'Your access ends soon',
  'Your access ends on {0}. Ask the administrator to renew it.',
  'Your access has ended',
  'Your clients can train until {0}. Renew to keep them active.'
];

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const localesDir = join(root, 'frontend', 'src', 'locales');
const out = join(root, 'api', 'push-strings.json');

const strings = {};
const missing = [];
for (const file of readdirSync(localesDir).filter(f => f.endsWith('.js')).sort()) {
  const lang = file.replace(/\.js$/, '');
  const { default: dict } = await import(pathToFileURL(join(localesDir, file)).href);
  strings[lang] = {};
  for (const k of PUSH_KEYS) {
    if (dict[k]) strings[lang][k] = dict[k];
    else missing.push(`${lang}: ${JSON.stringify(k)}`);
  }
}
if (missing.length) {
  console.error('Push strings without a translation (add them to frontend/src/locales/):\n  ' + missing.join('\n  '));
  process.exit(1);
}

const json = JSON.stringify({ generated_from: 'frontend/src/locales/*.js', keys: PUSH_KEYS, strings }, null, 1) + '\n';

if (process.argv.includes('--check')) {
  let current = null;
  try { current = readFileSync(out, 'utf8'); } catch { /* missing counts as stale */ }
  if (current !== json) {
    console.error('api/push-strings.json is out of date — run: node scripts/build-push-strings.mjs');
    process.exit(1);
  }
  console.log(`api/push-strings.json in sync (${PUSH_KEYS.length} strings × ${Object.keys(strings).length} languages).`);
} else {
  writeFileSync(out, json);
  console.log(`Wrote ${out} — ${PUSH_KEYS.length} strings × ${Object.keys(strings).length} languages.`);
}
