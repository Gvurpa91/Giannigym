// Translates the text of a push notification into the recipient's app language.
// The strings come from api/push-strings.json, generated from the frontend locale packs by
// scripts/build-push-strings.mjs — edit translations there, not here.
import fs from 'node:fs';

const { strings } = JSON.parse(fs.readFileSync(new URL('./push-strings.json', import.meta.url), 'utf8'));

// Same contract as the frontend's t(): English source string as key, {0},{1}… as arguments,
// English when the language or the key is unknown.
export function tp(lang, s, ...args) {
  let v = strings[lang]?.[s] || s;
  for (let i = 0; i < args.length; i++) v = v.replaceAll('{' + i + '}', args[i]);
  return v;
}
