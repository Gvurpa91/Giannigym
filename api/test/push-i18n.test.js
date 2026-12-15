import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tp } from '../push-i18n.js';

const { keys, strings } = JSON.parse(fs.readFileSync(new URL('../push-strings.json', import.meta.url), 'utf8'));

test('every push string is translated in every language', () => {
  for (const [lang, dict] of Object.entries(strings))
    for (const k of keys) assert.ok(dict[k], `${lang} is missing ${JSON.stringify(k)}`);
});

test('placeholders survive translation', () => {
  for (const [lang, dict] of Object.entries(strings))
    for (const k of keys.filter(k => k.includes('{0}')))
      assert.ok(dict[k].includes('{0}'), `${lang} dropped {0} in ${JSON.stringify(k)}`);
});

test('tp translates and fills arguments', () => {
  assert.equal(tp('it', '{0} is on the plan today — let’s go!', 'Giorno A'), strings.it['{0} is on the plan today — let’s go!'].replace('{0}', 'Giorno A'));
  assert.equal(tp('it', '{0} suggestions after this week', 3).includes('3'), true);
});

test('tp falls back to English for an unknown language or key', () => {
  assert.equal(tp('xx', 'Workout day'), 'Workout day');
  assert.equal(tp(undefined, 'Workout day'), 'Workout day');
  assert.equal(tp('it', 'Not a push key {0}', 'x'), 'Not a push key x');
});
