// The example specification in docs/: static, complete in both languages, nothing private.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from './helpers/paths.mjs';

const DIR = path.join(REPO_ROOT, 'docs', 'example-spec');
const LANGS = ['pl', 'en'];
const html = Object.fromEntries(LANGS.map((l) => [l, fs.readFileSync(path.join(DIR, `${l}.html`), 'utf8')]));
const files = fs.readdirSync(DIR, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => path.relative(DIR, path.join(f.parentPath, f.name)).replaceAll('\\', '/'));
const refs = (s) => [...s.matchAll(/(?:href|src)="([^"]*)"/g)].map((m) => m[1]);
const count = (s, re) => (s.match(re) ?? []).length;

describe('example specification', () => {
  test('nothing private: no addresses, accounts, real keys, page ids or local paths', () => {
    for (const name of files.filter((f) => !f.endsWith('.png'))) {
      const s = fs.readFileSync(path.join(DIR, name), 'utf8').replaceAll('http://www.w3.org/2000/svg', '');
      assert.equal(s.match(/https?:|atlassian\.net|JCT|JCA-|\w@\w|[A-Z]:\\|\\Users|\b\d{8,}\b|macro-id|account-?id/i)?.[0], undefined, name);
    }
  });

  test('images hold no text metadata', () => {
    for (const name of files.filter((f) => f.endsWith('.png'))) {
      const b = fs.readFileSync(path.join(DIR, name));
      for (let at = 8; at < b.length; at += 12 + b.readUInt32BE(at)) {
        assert.doesNotMatch(b.toString('latin1', at + 4, at + 8), /tEXt|zTXt|iTXt|eXIf/, name);
      }
    }
  });

  test('static: no scripts, frames, forms or event handlers', () => {
    for (const l of LANGS) assert.doesNotMatch(html[l], /<(script|iframe|form|object|embed|style)\b|\son\w+=|javascript:/i, l);
    assert.doesNotMatch(fs.readFileSync(path.join(DIR, 'style.css'), 'utf8'), /@import|url\(/);
    for (const l of LANGS) assert.doesNotMatch(fs.readFileSync(path.join(DIR, 'images', l, 'order-graph.svg'), 'utf8'), /<script|\son\w+=|href/i);
  });

  test('every link and image works, and every file is used', () => {
    const used = new Set(LANGS.map((l) => `${l}.html`));
    for (const l of LANGS) {
      const ids = [...html[l].matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
      assert.equal(new Set(ids).size, ids.length, `${l}: duplicate ids`);
      for (const ref of refs(html[l])) {
        if (ref.startsWith('#')) assert.ok(ids.includes(ref.slice(1)), `${l}: ${ref}`);
        else if (ref === (l === 'pl' ? '../pl.html' : '../index.html')) assert.ok(fs.existsSync(path.join(DIR, ref)));
        else {
          assert.ok(files.includes(ref), `${l}: ${ref}`);
          used.add(ref);
        }
      }
      assert.equal(refs(html[l]).some((r) => r.startsWith(`images/${l === 'pl' ? 'en' : 'pl'}/`)), false, `${l} shows images of the other language`);
    }
    assert.deepEqual(files.filter((f) => !used.has(f)), []);
  });

  test('both languages have the same sections, tables, images, keys and conversation', () => {
    const shape = (s) => [...s.matchAll(/<(h[1-4]|table|tr|li|figure|details|div class="(?:ask|answer)")/g)].map((m) => m[1]);
    assert.deepEqual(shape(html.en), shape(html.pl));
    const ids = (s) => [...s.matchAll(/<h[23] id="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(ids(html.en), ids(html.pl));
    assert.equal(count(html.en, /<figure/g), 50);
    for (let n = 1; n <= 30; n++) for (const l of LANGS) assert.match(html[l], new RegExp(`SALON-${n}\\b`), `${l}: SALON-${n}`);
    assert.match(html.pl, /<html lang="pl">/);
    assert.match(html.en, /<html lang="en">/);
    assert.equal(html.en.replace('lang="pl">Wersja polska', '').replaceAll('Nożyczki', '').match(/[ąćęłńśźż]/i), null, 'Polish text in the English page');
  });

  test('every image has a description', () => {
    for (const l of LANGS) for (const [tag] of html[l].matchAll(/<img [^>]*>/g)) assert.match(tag, /alt="[^"]{5,}"/);
  });
});
