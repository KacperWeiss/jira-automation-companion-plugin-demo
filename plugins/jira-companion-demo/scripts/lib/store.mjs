// Where the demo keeps its files: one ordinary folder of the user, no git repository needed.
//   <home>/mockups/<slug>/mockup.json     the source, the only file the demo reads back
//   <home>/mockups/<slug>/preview/*.html  the clickable preview, always rebuilt from the source
// <home> is ~/jira-companion-demo, or the absolute path in JCA_DEMO_HOME. Names come only from
// validated slugs and ids; below <home> a symbolic link is never followed. mockup.json may have
// been edited by hand, so it is validated on every use.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { validateMockup, validateMockupText, isMockupPageName, FILE_MAX_BYTES, WIDTHS } from './mockup-schema.mjs';
import { outputFiles } from './mockup-html.mjs';
import { RESULT_LIMIT, resultChars } from './result-limit.mjs';

const EXAMPLES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'examples');
const SOURCE_FILE = 'mockup.json';
const PREVIEW_DIR = 'preview';
const MAX_SLUG = 40;
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DEVICE_RE = /^(con|nul|aux|prn|com[0-9]|lpt[0-9])$/;
/** A larger document could be saved but not read back whole for the next change. */
export const READ_BACK_MAX = RESULT_LIMIT - 500;

/** The built-in example per language: the folder it is copied to and its file in the plugin. */
export const EXAMPLES = Object.freeze({
  en: Object.freeze({ slug: 'hair-salon', file: 'hair-salon.en.json' }),
  pl: Object.freeze({ slug: 'salon-fryzjerski', file: 'hair-salon.pl.json' }),
});

/** The example's language when nobody named one: Polish on a Polish system, else English. */
export const systemLanguage = (locale = Intl.DateTimeFormat().resolvedOptions().locale) => (/^pl\b/i.test(locale) ? 'pl' : 'en');

export const isSlug = (s) => typeof s === 'string' && s.length <= MAX_SLUG && SLUG_RE.test(s) && !DEVICE_RE.test(s);

export function assertSlug(slug) {
  if (!isSlug(slug)) {
    throw new Error(`slug must be lower-case letters and digits in words joined by single hyphens, at most ${MAX_SLUG} characters, not a Windows device name, e.g. "hair-salon".`);
  }
}

/** The demo's folder. */
export function demoHome(env = process.env) {
  const custom = env.JCA_DEMO_HOME?.trim();
  if (!custom) return path.join(os.homedir(), 'jira-companion-demo');
  if (!path.isAbsolute(custom)) throw new Error('JCA_DEMO_HOME must be an absolute path.');
  return path.resolve(custom);
}

const errorText = (err) => String(err?.code ?? err?.message ?? 'error').slice(0, 200);
const refuse = (reason, extra = {}) => ({ written: false, reason, ...extra });

/** The absolute path of <home>/<segments>, after checking that no part of it is a symbolic link. */
export function inside(home, ...segments) {
  let current = home;
  for (const segment of segments) {
    current = path.join(current, segment);
    const stat = fs.lstatSync(current, { throwIfNoEntry: false });
    if (stat?.isSymbolicLink()) throw Object.assign(new Error(`${segment} is a symbolic link`), { code: 'symlink' });
  }
  return current;
}

/** Atomic replace: a temporary file next to the target, then a rename (retried while Windows holds the file). */
export async function writeAtomic(file, text, mode = 0o666) {
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  try {
    fs.writeFileSync(tmp, text, { flag: 'wx', mode });
    for (let attempt = 0; ; attempt++) {
      try {
        fs.renameSync(tmp, file);
        return;
      } catch (err) {
        if (attempt >= 4 || !['EPERM', 'EACCES', 'EBUSY'].includes(err.code)) throw err;
        await new Promise((resolve) => setTimeout(resolve, 50 * (attempt + 1)));
      }
    }
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

/** The saved document, validated and whole: { slug, path, mockup } or { slug, reason, ... }. */
export function readMockup(home, slug) {
  assertSlug(slug);
  let file;
  let text;
  try {
    file = inside(home, 'mockups', slug, SOURCE_FILE);
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    if (!stat) return { slug, reason: 'missing' };
    if (!stat.isFile()) return { slug, reason: 'not-a-file' };
    if (stat.size > FILE_MAX_BYTES) return { slug, reason: 'too-large' };
    text = fs.readFileSync(file, 'utf8').replace(/^\u{feff}/u, '');
  } catch (err) {
    return { slug, reason: err.code === 'symlink' ? 'symlink' : 'read-failed', detail: errorText(err) };
  }
  const v = validateMockupText(text);
  if (!v.ok) return { slug, path: file, reason: 'invalid', errors: v.errors, errorCount: v.errorCount };
  const result = { slug, path: file, mockup: v.mockup };
  if (resultChars(result) > READ_BACK_MAX) return { slug, path: file, reason: 'too-large' };
  return result;
}

/** What the model and the user need to know after a write; the facts come from code. */
function summary(home, slug, mockup) {
  const index = path.join(home, 'mockups', slug, PREVIEW_DIR, 'index.html');
  return {
    slug,
    title: mockup.title,
    path: path.join(home, 'mockups', slug, SOURCE_FILE),
    preview: index,
    previewUrl: pathToFileURL(index).href,
    screens: mockup.screens.map((s) => ({ id: s.id, title: s.title, states: s.states.map((x) => x.id), widths: s.widths ?? Object.keys(WIDTHS) })),
  };
}

/** Rebuilds the preview pages and removes the pages of screens that are gone. Other files stay. */
async function buildPreview(home, slug, mockup) {
  const dir = inside(home, 'mockups', slug, PREVIEW_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const keep = new Set();
  for (const { name, html } of outputFiles(mockup)) {
    await writeAtomic(inside(home, 'mockups', slug, PREVIEW_DIR, name), html);
    keep.add(name);
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile() && isMockupPageName(entry.name) && !keep.has(entry.name)) fs.rmSync(path.join(dir, entry.name), { force: true });
  }
}

/**
 * Validates and saves a whole document, then rebuilds its preview. Invalid or too large: nothing is
 * touched and the errors say what to fix ({ written: false, reason, errors?, errorCount? }).
 */
export async function writeMockup(home, slug, value) {
  assertSlug(slug);
  const v = typeof value === 'string' ? validateMockupText(value) : validateMockup(value);
  if (!v.ok) return refuse('invalid', { errors: v.errors, errorCount: v.errorCount });
  const text = `${JSON.stringify(v.mockup, null, 2)}\n`;
  const file = path.join(home, 'mockups', slug, SOURCE_FILE);
  const chars = resultChars({ slug, path: file, mockup: v.mockup });
  if (chars > READ_BACK_MAX || Buffer.byteLength(text) > FILE_MAX_BYTES) {
    return refuse('too-large', { chars, max: READ_BACK_MAX, detail: 'use fewer screens, states or components, or shorter texts' });
  }
  try {
    inside(home, 'mockups', slug, PREVIEW_DIR);
    inside(home, 'mockups', slug, SOURCE_FILE);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await writeAtomic(file, text);
  } catch (err) {
    return refuse(err.code === 'symlink' ? 'symlink' : 'write-failed', { detail: errorText(err) });
  }
  try {
    await buildPreview(home, slug, v.mockup);
  } catch (err) {
    return { written: true, slug, path: file, previewFailed: errorText(err) };
  }
  return { written: true, ...summary(home, slug, v.mockup) };
}

/** The saved mockups, newest first: [{ slug, title, changed } | { slug, reason }]. */
export function listMockups(home) {
  let entries;
  try {
    entries = fs.readdirSync(inside(home, 'mockups'), { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
  return entries
    .filter((e) => e.isDirectory() && isSlug(e.name))
    .map((e) => {
      const read = readMockup(home, e.name);
      if (read.reason) return { slug: e.name, reason: read.reason };
      return { slug: e.name, title: read.mockup.title, changed: fs.statSync(read.path).mtime.toISOString() };
    })
    .filter((m) => m.reason !== 'missing')
    .sort((a, b) => (b.changed ?? '').localeCompare(a.changed ?? ''));
}

/** A free folder name for a title: "Rezerwacja kortów" -> rezerwacja-kortow, then -2, -3 ... */
export function freeSlug(home, title) {
  const ascii = String(title).toLowerCase().replace(/ł/g, 'l').normalize('NFKD').replace(/\p{M}/gu, '');
  const base = ascii.replace(/[^a-z0-9]+/g, '-').replace(/^-/, '').slice(0, MAX_SLUG - 4).replace(/-$/, '');
  const root = isSlug(base) ? base : 'mockup';
  for (let n = 1; ; n++) {
    const slug = n === 1 ? root : `${root}-${n}`;
    if (!fs.existsSync(path.join(home, 'mockups', slug))) return slug;
  }
}

/**
 * Copies the built-in example into the demo's folder and builds its preview. An existing copy is
 * kept (the user may have changed it) unless reset is true; kept: true says so.
 */
export async function openExample(home, language = systemLanguage(), { reset = false } = {}) {
  const example = Object.hasOwn(EXAMPLES, language) ? EXAMPLES[language] : undefined;
  if (!example) throw new Error(`language must be one of: ${Object.keys(EXAMPLES).join(', ')}.`);
  const saved = readMockup(home, example.slug);
  if (!reset && saved.reason !== 'missing') {
    if (saved.reason) return refuse(saved.reason, { slug: example.slug, detail: 'the saved copy cannot be used; reset: true replaces it with the original example' });
    return { kept: true, ...(await writeMockup(home, example.slug, saved.mockup)) };
  }
  return writeMockup(home, example.slug, fs.readFileSync(path.join(EXAMPLES_DIR, example.file), 'utf8'));
}
