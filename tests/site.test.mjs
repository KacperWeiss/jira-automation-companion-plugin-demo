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
  'https://github.com/KacperWeiss/jira-automation-companion-plugin-demo/blob/main/README.pl.md',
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
      for (const [, ref] of s.matchAll(/(?:href|src|poster)="([^"]*)"/g)) {
        if (ref.startsWith('https:')) assert.ok(OUTSIDE.has(ref), `${l}: ${ref}`);
        else assert.ok(fs.existsSync(path.join(DOCS, ref)), `${l}: ${ref}`);
      }
    }
  });

  test('static and the same in both languages', () => {
    const shape = (s) => [...s.matchAll(/<(h[1-3]|section|li|img|pre|a|video|source)\b|\sid="([^"]+)"/g)].map((m) => m[2] ?? m[1]);
    assert.deepEqual(shape(html.en), shape(html.pl));
    for (const s of Object.values(html)) {
      assert.equal(s.match(/<(script|iframe|form|style)\b|\son\w+=|javascript:|atlassian\.net|JCT|@gmail/i), null);
      for (const [tag] of s.matchAll(/<img [^>]*>/g)) assert.match(tag, /alt="[^"]{5,}"/);
    }
    assert.ok(fs.existsSync(path.join(DOCS, '.nojekyll')));
  });

  test('films: three, not loaded before a click, subtitles in both languages with the same times', () => {
    const FILMS = ['manager', 'developer', 'settings'];
    for (const [l, s] of Object.entries(html)) {
      const videos = [...s.matchAll(/<video [^>]*>.*?<\/video>/g)].map((m) => m[0]);
      assert.deepEqual(videos.map((v) => v.match(/src="films\/(\w+)\.mp4"/)[1]), FILMS);
      for (const v of videos) {
        assert.match(v, /^<video controls playsinline preload="none"/);
        assert.doesNotMatch(v, /autoplay/);
        assert.deepEqual([...v.matchAll(/srclang="(\w+)"/g)].map((m) => m[1]).sort(), ['en', 'pl']);
        assert.deepEqual([...v.matchAll(/srclang="(\w+)"[^>]* default>/g)].map((m) => m[1]), l === 'pl' ? ['pl'] : []);
      }
    }
    for (const f of FILMS) {
      const [en, pl] = ['en', 'pl'].map((l) => fs.readFileSync(path.join(DOCS, 'films', `${f}.${l}.vtt`), 'utf8').replaceAll('\r\n', '\n'));
      const times = (s) => s.match(/^[\d:.]+ --> [\d:.]+$/gm);
      assert.ok(en.startsWith('WEBVTT\n') && pl.startsWith('WEBVTT\n') && times(en).length > 5);
      assert.deepEqual(times(en), times(pl), f);
      assert.doesNotMatch(en + pl, /atlassian\.net|@/);
    }
  });

  test('both READMEs have the same parts and commands, and their links work', () => {
    const readme = Object.fromEntries([['en', 'README.md'], ['pl', 'README.pl.md']].map(([l, f]) => [l, fs.readFileSync(path.join(REPO_ROOT, f), 'utf8').replaceAll('\r\n', '\n')]));
    const shape = (s) => s.split('\n').filter((x) => /^(#+ |\d\. |- |\||```|claude )/.test(x)).map((x) => (x.startsWith('claude ') ? x : x.match(/^(#+|\d\.|- \[.\]|-|\||```)/)[0]));
    assert.deepEqual(shape(readme.en), shape(readme.pl));
    const anchor = (h) => h.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-');
    for (const s of Object.values(readme)) {
      const ids = [...s.matchAll(/^#+ (.*)$/gm)].map((m) => anchor(m[1]));
      for (const [, ref] of s.matchAll(/\]\(([^)]+)\)/g)) {
        const own = ref.split('https://kacperweiss.github.io/jira-automation-companion-plugin-demo/')[1];
        if (own !== undefined) {
          const [file, id] = own.split('#');
          assert.ok(fs.existsSync(path.join(DOCS, file || 'index.html')), ref);
          if (id) assert.ok(fs.readFileSync(path.join(DOCS, file || 'index.html'), 'utf8').includes(`id="${id}"`), ref);
        }
        else if (ref.startsWith('#')) assert.ok(ids.includes(ref.slice(1)), ref);
        else if (!ref.startsWith('https:')) assert.ok(fs.existsSync(path.join(REPO_ROOT, ref)), ref);
      }
    }
  });
});
