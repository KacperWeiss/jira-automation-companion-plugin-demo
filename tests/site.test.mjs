// The public site in docs/: the start pages and the clickable mockup.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PLUGIN_ROOT, REPO_ROOT, lib } from './helpers/paths.mjs';

const DOCS = path.join(REPO_ROOT, 'docs');
const { outputFiles } = await lib('mockup-html.mjs');
const pages = { en: 'index.html', pl: 'pl.html' };
const html = Object.fromEntries(Object.entries(pages).map(([l, f]) => [l, fs.readFileSync(path.join(DOCS, f), 'utf8')]));
const OUTSIDE = new Set([
  'https://github.com/KacperWeiss/jira-automation-companion-plugin-demo',
  'https://github.com/KacperWeiss/jira-automation-companion-plugin-demo#readme',
  'https://www.linkedin.com/in/kacper-weiss/',
  'https://code.claude.com',
  'https://nodejs.org',
  'https://git-scm.com',
]);

describe('site', () => {
  test('the clickable mockup is exactly what the demo makes from its example', () => {
    for (const l of ['en', 'pl']) {
      const dir = path.join(DOCS, 'mockup', l);
      const files = outputFiles(JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, 'examples', `hair-salon.${l}.json`), 'utf8')));
      assert.deepEqual(fs.readdirSync(dir).sort(), files.map((f) => f.name).sort());
      for (const f of files) assert.ok(fs.readFileSync(path.join(dir, f.name), 'utf8').replaceAll('\r\n', '\n') === f.html, `${l}/${f.name} is out of date`);
    }
  });

  test('every link works, and only known addresses are used', () => {
    for (const [l, s] of Object.entries(html)) {
      for (const [, ref] of s.matchAll(/(?:href|src)="([^"]*)"/g)) {
        if (ref.startsWith('https:')) assert.ok(OUTSIDE.has(ref), `${l}: ${ref}`);
        else assert.ok(fs.existsSync(path.join(DOCS, ref)), `${l}: ${ref}`);
      }
    }
  });

  test('static and the same in both languages', () => {
    const shape = (s) => [...s.matchAll(/<(h[1-3]|section|li|img|pre|a)\b|\sid="([^"]+)"/g)].map((m) => m[2] ?? m[1]);
    assert.deepEqual(shape(html.en), shape(html.pl));
    for (const s of Object.values(html)) {
      assert.equal(s.match(/<(script|iframe|form|style)\b|\son\w+=|javascript:|atlassian\.net|JCT|@gmail/i), null);
      for (const [tag] of s.matchAll(/<img [^>]*>/g)) assert.match(tag, /alt="[^"]{5,}"/);
    }
    assert.ok(fs.existsSync(path.join(DOCS, '.nojekyll')));
  });
});
