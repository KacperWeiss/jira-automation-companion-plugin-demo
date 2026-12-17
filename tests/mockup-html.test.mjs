// The mockup HTML generator and its Content-Security-Policy.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { lib, REPO_ROOT } from './helpers/paths.mjs';
import { fullMockup, smallMockup, HOSTILE } from './helpers/mockup-fixtures.mjs';
import { auditHtml, CSP_PREFIX, HREF_RE } from './helpers/html-audit.mjs';

const { styleHash, mockupCsp, cspMeta } = await lib('mockup-csp.mjs');
const { validateMockup, STATE_KINDS, WIDTHS, DEFAULT_SIZES, EXAMPLE } = await lib('mockup-schema.mjs');
const html = await lib('mockup-html.mjs');
const { escapeText, outputFiles, renderPage, renderIndex, shotHtml, pngName, pageName, BASE_CSS, screenDimensions, UI, internal } = html;

const styleOf = (page) => page.slice(page.indexOf('<style>') + 7, page.indexOf('</style>'));
const bodyOf = (page) => page.slice(page.indexOf('</style>'));
const allPages = (doc) => {
  const v = validateMockup(doc);
  assert.equal(v.ok, true, JSON.stringify(v.errors));
  return [...outputFiles(doc), ...v.shots.map((shot) => ({ name: pngName(shot), html: shotHtml(doc, shot) }))];
};

describe('mockup-csp', () => {
  test('styleHash is sha256 base64 of the UTF-8 bytes; the policy blocks everything but the hashed style', () => {
    const css = 'body{color:#000}';
    assert.equal(styleHash(css), `sha256-${createHash('sha256').update(Buffer.from(css, 'utf8')).digest('base64')}`);
    const policy = mockupCsp(styleHash(css));
    for (const d of ["default-src 'none'", `style-src '${styleHash(css)}'`, "img-src 'none'", "font-src 'none'", "media-src 'none'", "script-src 'none'", "connect-src 'none'", "frame-src 'none'", "object-src 'none'", "form-action 'none'", "base-uri 'none'"]) {
      assert.ok(policy.split('; ').includes(d), d);
    }
    assert.equal(policy.split('; ').length, 11);
    assert.doesNotMatch(policy, /unsafe|\*|http|data:/);
    assert.equal(cspMeta('sha256-x'), `<meta http-equiv="Content-Security-Policy" content="${mockupCsp('sha256-x')}">`);
  });
});

describe('escapeText', () => {
  test('markup characters and every non-ASCII code point become entities; \\n is <br> only with br', () => {
    assert.equal(escapeText('<a href="x">\'&\''), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;');
    assert.equal(escapeText('żółw 😀 \u{2028}'), '&#x17c;&#xf3;&#x142;w &#x1f600; &#x2028;');
    assert.equal(escapeText('a\nb'), 'a b');
    assert.equal(escapeText('a\nb', { br: true }), 'a<br>b');
    assert.equal(escapeText('&oacute;'), '&amp;oacute;', 'an entity in model text shows literally');
    assert.equal(escapeText('a\u0000\u0085\ud800b'), 'a&#xfffd;&#xfffd;&#xfffd;b');
  });
  test('U+FFFE / U+FFFF and every code point ending in FFFE / FFFF become U+FFFD (no illegal XML references)', () => {
    assert.equal(escapeText('a\u{fffe}b\u{ffff}c'), 'a&#xfffd;b&#xfffd;c');
    assert.equal(escapeText('\u{1fffe}\u{1ffff}\u{10fffe}\u{10ffff}'), '&#xfffd;'.repeat(4));
    assert.equal(escapeText('\u{fffd}\u{fffc}\u{1fffd}\u{10000}'), '&#xfffd;&#xfffc;&#x1fffd;&#x10000;', 'neighbours stay as they are');
  });
});

describe('generated files', () => {
  test('every file starts with <!doctype html> and the CSP meta whose hash is the <style> text exactly; ASCII only', () => {
    const pages = allPages(fullMockup());
    assert.equal(pages.length, 1 + 7 + 11);
    for (const { name, html: page } of pages) {
      assert.ok(page.startsWith(CSP_PREFIX), name);
      const css = styleOf(page);
      assert.ok(page.startsWith(`<!doctype html>${cspMeta(styleHash(css))}<html lang="en"><meta charset="utf-8">`), name);
      assert.ok(Buffer.from(page, 'utf8').every((b) => b < 0x80), `${name}: ASCII only`);
    }
  });

  test('outputFiles: index.html and one <screen>--<state>.html per state, names match the link pattern', () => {
    const names = outputFiles(fullMockup()).map((f) => f.name);
    assert.deepEqual(names, ['index.html', 'orders--default.html', 'orders--empty.html', 'orders--busy.html', 'orders--failed.html', 'orders--saved.html', 'detail--default.html', 'detail--confirm.html']);
    for (const n of names) assert.match(n, HREF_RE);
    assert.equal(pageName('a', 'b'), 'a--b.html');
  });

  test('audit: only our tags, attributes, hrefs between our files, no url( / \\ / @import / expression / "<" in the style', () => {
    for (const { name, html: page } of allPages(fullMockup())) {
      const audit = auditHtml(page);
      assert.deepEqual(audit.problems, [], name);
    }
    for (const bad of ['url(', '\\', '@import', 'expression', '<']) assert.ok(!BASE_CSS.includes(bad), bad);
  });

  test('audit control: the scanner reports foreign tags, attributes, hrefs, CSS and characters', () => {
    const good = renderPage(smallMockup(), 'login', 'default');
    assert.deepEqual(auditHtml(good).problems, []);
    const cases = [
      [good.replace('<main class="mk-screen">', '<main class="mk-screen"><script>x</script>'), /tag script/],
      [good.replace('class="c-card"', 'class="c-card" onclick="x"'), /attribute onclick/],
      [good.replace('href="login--default.html"', 'href="http://127.0.0.1/x"'), /href=/],
      [good.replace('#n-form{', '#n-form{background:url(x);'), /style contains url\(/],
      [good.replace('#n-form{', '#n-form{content:"\\41";'), /style contains \\/],
      [good.replace('E-mail', 'E-mäil'), /non-ASCII/],
      [good.replace('E-mail', 'E<mail'), /raw "<"/],
      [good.replace('E-mail', 'E&mail'), /raw "&"/],
      [good.replace('<!doctype html>', '<!doctype html><meta charset="utf-8">'), /does not start/],
      // the CSP content is compared exactly with mockupCsp(styleHash(style)).
      [good.replace("script-src 'none'", "script-src 'unsafe-inline'"), /content="default-src/],
      [good.replace('#n-form{', '#n-form{color:#000;'), /content="default-src/],
    ];
    for (const [page, re] of cases) assert.ok(auditHtml(page).problems.some((p) => re.test(p)), String(re));
  });

  test('hostile text in every string field appears only escaped', () => {
    const doc = fullMockup(() => HOSTILE);
    const pages = allPages(doc);
    const escaped = escapeText(HOSTILE, { br: true });
    for (const { name, html: page } of pages) {
      assert.deepEqual(auditHtml(page).problems, [], name);
      // The words stay as text (onerror=, javascript:, http://); no markup or attribute is ever built from them.
      assert.doesNotMatch(page, /<script|<img|<\/title>[^<]/i, name);
      assert.doesNotMatch(page, /<[a-z][^>]* (onerror|src)=/i, name);
      assert.equal(page.split('</style>').length, 2, `${name}: only our own </style>`);
      assert.ok(!styleOf(page).includes('http'), name);
      for (const [, value] of page.matchAll(/ href="([^"]*)"/g)) assert.match(value, HREF_RE, name);
    }
    const detail = pages.find((p) => p.name === 'detail--default.html').html;
    assert.ok(detail.includes(escaped), 'the escaped text is there');
    assert.ok(detail.includes('&amp;oacute;'), 'the entity is shown literally');
    assert.ok(detail.includes('&#x2028;') && detail.includes('&#x17c;'));
    // Every string field: the hostile text appears once per field of the fixture (titles, labels, items, cells, ...).
    const countFields = (value) => (typeof value === 'string' ? (value === HOSTILE ? 1 : 0) : value && typeof value === 'object' ? Object.values(value).reduce((n, v) => n + countFields(v), 0) : 0);
    assert.ok(countFields(doc) > 40, `${countFields(doc)} hostile fields`);
  });

  test('every string field of each component reaches the page (escaped)', () => {
    let n = 0;
    const doc = fullMockup((s) => `F${String(++n).padStart(3, '0')} ${s}`);
    const pages = outputFiles(doc).map((p) => p.html).join('');
    const fields = [];
    const walk = (value) => {
      if (typeof value === 'string' && /^F\d{3} /.test(value)) fields.push(value);
      else if (value && typeof value === 'object') Object.values(value).forEach(walk);
    };
    walk(doc);
    // The select's options are not drawn when it shows a value; notApplicable reasons are data for the tools.
    const notDrawn = new Set([...doc.screens[0].root.children[1].children[3].children[1].options, ...Object.values(doc.screens[1].notApplicable)]);
    for (const f of fields) if (!notDrawn.has(f)) assert.ok(pages.includes(escapeText(f, { br: true })), f);
  });

  test('snapshot of a small mockup (tests/fixtures/mockups; the fixed stylesheet and its hash as markers)', () => {
    const page = renderPage(smallMockup(), 'login', 'default');
    const hash = styleHash(styleOf(page));
    const expected = fs.readFileSync(path.join(REPO_ROOT, 'tests', 'fixtures', 'mockups', 'login--default.html'), 'utf8').replace(/\r?\n$/, '');
    assert.equal(page.replace(BASE_CSS, '/*BASE_CSS*/').replace(hash, 'HASH'), expected);
  });

  test('render mode: only the screen (no bar, no dimensions table); preview has both', () => {
    const doc = fullMockup();
    const preview = renderPage(doc, 'orders', 'default', { mode: 'preview' });
    const render = renderPage(doc, 'orders', 'default', { mode: 'render' });
    assert.match(preview, /class="mk-bar"/);
    assert.match(preview, /class="mk-dims"/);
    assert.match(preview, /<body class="mk-preview">/);
    assert.doesNotMatch(bodyOf(render), /mk-bar|mk-dims|<details/);
    assert.match(render, /<body class="mk-render"><main class="mk-screen">/);
    assert.equal(shotHtml(doc, { screen: 'orders', state: 'default', width: 'mobile' }), render);
    assert.throws(() => renderPage(doc, 'orders', 'default', { mode: 'print' }), /preview or render/);
    assert.throws(() => renderPage(doc, 'orders', 'nope'), /unknown screen or state/);
  });

  test('links: to without a state opens the default state; states and the index are linked from the bar', () => {
    const page = renderPage(fullMockup(), 'orders', 'empty');
    assert.match(page, /<a class="c-button v-primary to" href="detail--default.html">/);
    assert.match(page, /<a class="to" href="orders--empty.html">Closed<\/a>/);
    assert.match(page, /<a href="index.html">All screens<\/a>/);
    assert.match(page, /<a class="is-current" href="orders--empty.html" aria-current="page">No orders<\/a>/);
    assert.match(page, /<li class="is-active"><a class="to" href="orders--default.html" aria-current="page">Orders<\/a><\/li>/);
  });

  test('states: replacements and removals are applied; the replacement keeps its own markup', () => {
    const doc = fullMockup();
    const empty = renderPage(doc, 'orders', 'empty', { mode: 'render' });
    assert.doesNotMatch(bodyOf(empty), /c-table/);
    assert.match(empty, /<div class="c-empty"><div class="c-state-icon"><\/div><div class="c-title">No orders yet<\/div>/);
    const saved = renderPage(doc, 'orders', 'saved', { mode: 'render' });
    assert.doesNotMatch(saved, /id="n-filters"/);
    assert.match(saved, /<div id="n-orders-table" class="c-alert t-success is-toast" role="alert">Order saved<\/div>/);
    const busy = renderPage(doc, 'orders', 'busy', { mode: 'render' });
    assert.equal(busy.split('class="c-skeleton-line"').length - 1, 4);
    const confirm = renderPage(doc, 'detail', 'confirm', { mode: 'render' });
    assert.match(confirm, /<div class="c-modal-backdrop"><div id="n-detail-card" class="c-modal" role="dialog">/);
  });

  test('no form, input, image, script or iframe elements; form controls are look-alikes', () => {
    for (const { html: page } of allPages(fullMockup())) {
      assert.doesNotMatch(page, /<(input|select|textarea|form|img|script|iframe|object|embed|svg|link|base)\b/);
    }
    const page = renderPage(fullMockup(), 'orders', 'default');
    assert.match(page, /<div class="c-field"><div class="c-label">Search<span class="c-req">\*<\/span><\/div><div class="c-control v-input"><span class="c-placeholder">Order number<\/span><\/div><\/div>/);
    assert.match(page, /<div class="c-control v-select"><span class="c-value">Any<\/span><span class="c-caret"><\/span><\/div>/);
  });

  test('CSS: node rules from templates, mobile rules !important inside @media (max-width: breakpoint - 1)', () => {
    const page = renderPage(fullMockup(), 'orders', 'default');
    const css = styleOf(page);
    assert.match(css, /#n-page\{gap:0px;flex-direction:row\}/);
    assert.match(css, /#n-side\{width:240px\}/);
    assert.match(css, /#n-filters\{gap:var\(--space-m\);grid-template-columns:2fr 1fr 200px\}/);
    assert.match(css, /#n-orders-table\{min-height:320px\}/);
    assert.match(css, /@media \(max-width:899px\)\{.*#n-page\{flex-direction:column!important\}#n-filters\{grid-template-columns:repeat\(1,minmax\(0,1fr\)\)!important\}\}$/);
    assert.match(page, /<div id="n-page" class="c-stack has-sidebar">/);
    const detail = styleOf(renderPage(fullMockup(), 'detail', 'default'));
    assert.match(detail, /#n-detail-card\{max-width:80%;padding:24px;background:var\(--c-surface\);border:1px solid var\(--c-border\);border-color:#abc;aspect-ratio:16\/9\}/);
    const def = styleOf(renderPage(smallMockup(), 'login', 'default'));
    assert.match(def, /@media \(max-width:767px\)\{/, 'default breakpoint 768');
  });

  test('theme vars only from validated values (defaults otherwise)', () => {
    const css = styleOf(renderPage(fullMockup(), 'orders', 'default'));
    assert.match(css, /:root\{--accent:#3366cc;--font:Arial,Helvetica,sans-serif;--radius:2px\}/);
    const def = styleOf(renderPage(smallMockup(), 'login', 'default'));
    assert.match(def, /:root\{--accent:#2563eb;--font:system-ui,[^}]*;--radius:6px\}/);
    const bad = smallMockup();
    bad.theme = { accent: 'red;background:url(http://x)' };
    assert.throws(() => renderPage(bad, 'login', 'default'), /not valid/);
    assert.throws(() => outputFiles({ version: 1 }), /not valid/);
  });

  test('dimensions table rows equal validateMockup(...).dimensions (preview pages and the index)', () => {
    const doc = fullMockup();
    const v = validateMockup(doc);
    const rowsOf = (fragment) => [...fragment.matchAll(/<tr><td>([^<]*)<\/td><td>([^<]*)<\/td><td>([^<]*)<\/td>(?:<td>([^<]*)<\/td>)?<\/tr>/g)].map((m) => [m[1], m[2], m[3]]);
    const dimsOf = (page) => page.slice(page.indexOf('<div class="mk-dims">'));
    for (const screen of ['orders', 'detail']) {
      const expected = screenDimensions(v.dimensions, screen).map((r) => [r.node, r.property, r.value]);
      assert.deepEqual(rowsOf(dimsOf(renderPage(doc, screen, 'default'))), expected, screen);
    }
    const index = renderIndex(doc);
    const all = [...v.dimensions.page, ...v.dimensions.screens.flatMap((s) => s.rows)].map((r) => [r.node, r.property, r.value]);
    assert.deepEqual(rowsOf(index), all);
    assert.match(index, /Mockups - not a final design/);
    assert.match(index, /<a href="orders--busy.html">busy<\/a> <span class="mk-note">loading - desktop<\/span>/);
    assert.match(renderPage(smallMockup(), 'login', 'failed'), /Explicit dimensions \(1\)/);
  });

  test('Polish page chrome for language pl, still ASCII', () => {
    const doc = smallMockup();
    doc.language = 'pl';
    delete doc.screens[0].root.style;
    const page = renderPage(doc, 'login', 'default');
    assert.match(page, /<html lang="pl">/);
    assert.match(page, /Wszystkie ekrany/);
    assert.match(page, /Brak jawnych wymiar&#xf3;w\./);
    assert.ok(Buffer.from(page).every((b) => b < 0x80));
  });
});

describe('edge cases', () => {
  test('R8: has-sidebar follows the children the state shows', () => {
    const doc = fullMockup();
    doc.screens[0].states.push({ id: 'no-menu', kind: 'custom', replace: { side: null } }, { id: 'menu-card', kind: 'custom', replace: { side: { type: 'card' } } });
    assert.match(renderPage(doc, 'orders', 'default'), /<div id="n-page" class="c-stack has-sidebar">/);
    assert.match(renderPage(doc, 'orders', 'no-menu'), /<div id="n-page" class="c-stack">/);
    assert.match(renderPage(doc, 'orders', 'menu-card'), /<div id="n-page" class="c-stack"><div class="c-card">/);
    const small = smallMockup();
    small.screens[0].root.children[0].id = 'mail';
    small.screens[0].states.push({ id: 'menu', kind: 'custom', replace: { mail: { type: 'sidebar', id: 'menu' } } });
    assert.match(renderPage(small, 'login', 'menu'), /<div id="n-form" class="c-card has-sidebar"><div class="c-title">Sign in<\/div><aside id="n-menu" class="c-sidebar">/);
    assert.doesNotMatch(bodyOf(renderPage(small, 'login', 'default')), /has-sidebar/);
  });

  test('R7: a replacement that reuses ids of the replaced part shows each id once', () => {
    const doc = smallMockup();
    doc.screens[0].root.children[0].id = 'mail';
    doc.screens[0].states[1].replace = { form: { type: 'card', id: 'form', children: [{ type: 'text', id: 'mail', text: 'Wrong password' }] } };
    const page = renderPage(doc, 'login', 'failed', { mode: 'render' });
    assert.equal(page.split('id="n-mail"').length - 1, 1);
    assert.match(page, /<div id="n-form" class="c-card"><p id="n-mail" class="c-text v-body">Wrong password<\/p><\/div>/);
    assert.deepEqual(auditHtml(page).problems, []);
  });

  test('R9: the index takes widths from WIDTHS and shows state kinds in the page language', () => {
    for (const lang of Object.keys(UI)) {
      assert.deepEqual(Object.keys(UI[lang].kinds), [...STATE_KINDS], lang);
      assert.deepEqual(Object.keys(UI[lang].widths), Object.keys(WIDTHS), lang);
    }
    const doc = smallMockup();
    delete doc.screens[0].widths;
    assert.match(renderIndex(doc), /<a href="login--default.html">default<\/a> <span class="mk-note">default - desktop, mobile<\/span>/);
    doc.language = 'pl';
    const pl = renderIndex(doc);
    assert.match(pl, /<span class="mk-note">domy&#x15b;lny - desktop, mobile<\/span>/);
    assert.match(pl, /<a href="login--failed.html">Wrong password<\/a> <span class="mk-note">b&#x142;&#x105;d - desktop, mobile<\/span>/);
    const full = fullMockup();
    full.language = 'pl';
    assert.match(renderIndex(full), /<a href="orders--busy.html">busy<\/a> <span class="mk-note">&#x142;adowanie - desktop<\/span>/);
  });

  test('R10: automatic ids x<n> with their CSS and mobile rule; default level and variants; fields without value or placeholder', () => {
    const doc = smallMockup();
    doc.screens[0].root.children.push(
      { type: 'text', text: 'Auto', style: { width: 100, mobile: { width: 50 } } },
      { type: 'image', style: { height: 10 } },
      { type: 'heading', text: 'Head' },
      { type: 'choice', label: 'Agree' },
      { type: 'badge', label: 'New' },
      { type: 'alert', text: 'Note' },
      { type: 'select', label: 'First option', options: ['One', 'Two'] },
      { type: 'select', label: 'Nothing' },
      { type: 'input', label: 'Blank' },
    );
    const page = renderPage(doc, 'login', 'default');
    const css = styleOf(page);
    assert.match(page, /<p id="x1" class="c-text v-body">Auto<\/p><div id="x2" class="c-image"><\/div>/);
    assert.match(css, /#x1\{width:100px\}#x2\{height:10px\}@media/);
    assert.match(css, /@media \(max-width:767px\)\{.*#x1\{width:50px!important\}\}$/);
    assert.match(page, /<h2 class="c-heading">Head<\/h2>/);
    assert.match(page, /<div class="c-choice v-checkbox"><span class="c-box"><\/span><span>Agree<\/span><\/div>/);
    assert.match(page, /<span class="c-badge t-neutral">New<\/span>/);
    assert.match(page, /<div class="c-alert t-info" role="alert">Note<\/div>/);
    assert.match(page, /First option<\/div><div class="c-control v-select"><span class="c-value">One<\/span><span class="c-caret"><\/span><\/div>/);
    assert.match(page, /Nothing<\/div><div class="c-control v-select"><span class="c-value"><\/span><span class="c-caret"><\/span><\/div>/);
    assert.match(page, /Blank<\/div><div class="c-control v-input"><span class="c-value"><\/span><\/div>/);
    assert.deepEqual(auditHtml(page).problems, []);
  });

  test('the fences behind the validator throw on anything a template should never produce', () => {
    const view = internal.viewOf(validateMockup(smallMockup()));
    assert.throws(() => internal.attrs(view, { id: 'Bad' }, 'c-card'), /unexpected id/);
    assert.throws(() => internal.attrs(view, { id: 'a--b"x' }, 'c-card'), /unexpected id/);
    assert.throws(() => internal.attrs(view, {}, 'c-card" onclick="x'), /unexpected class/);
    assert.throws(() => internal.href(view, { screen: '../evil', state: 'x' }), /unexpected link target/);
    assert.throws(() => internal.href(view, { screen: 'login', state: 'a.html#' }), /unexpected link target/);
    assert.equal(internal.href(view, { screen: 'login' }), 'login--default.html');
    for (const [key, value] of [
      ['columns', ['url(//evil.example/a)']], ['columns', ['1fr', 'x//y']], ['columns', Array(13).fill('1fr')], ['width', '1px;background:red'],
      ['width', '10000'], ['background', '"x"'], ['color', 'red'], ['aspectRatio', '1:1\\'], ['minHeight', '@import'], ['padding', 'var(--x)'],
      ['fontSize', 'expression(x)'], ['radius', '100%'], ['span', '1/-1'], ['textAlign', "left'"], ['justify', 'x'],
    ]) {
      assert.throws(() => internal.declarations({ [key]: value }), new RegExp(`unexpected CSS for style key ${key}`), `${key}: ${JSON.stringify(value)}`);
    }
    // The largest validated values still pass.
    const all = internal.declarations({ width: 4000, minWidth: '100%', maxWidth: 'fill', height: 'auto', minHeight: 0, padding: 200, margin: 'none', gap: 'xl', columns: 12, direction: 'column', wrap: false, justify: 'between', alignItems: 'stretch', align: 'end', span: 12, textAlign: 'right', fontSize: 'xl', fontWeight: 'bold', color: '#abcdef', background: 'danger', border: 'thick', borderColor: '#abc', radius: 24, aspectRatio: '99:99' });
    assert.equal(all.length, 24);
    assert.deepEqual(internal.declarations({ columns: [4000, '12fr', 'auto'], fontSize: 64, radius: 'none' }), ['grid-template-columns:4000px 12fr auto', 'font-size:64px', 'border-radius:0']);
  });
});

describe('table row link, table columns, shared default sizes', () => {
  const NA = { empty: 'r', loading: 'r', error: 'r' };
  /** A list screen whose table (extra props) links to a details screen with two states. */
  const listDoc = (table = {}, text = (s) => s) => ({
    version: 1,
    title: text('Orders'),
    language: 'en',
    screens: [
      {
        id: 'list',
        title: text('List'),
        notApplicable: NA,
        root: { type: 'stack', id: 'main', children: [{ type: 'table', id: 'orders', columns: [text('Number'), text('Customer')], rows: [[text('1001'), '']], ...table }] },
        states: [{ id: 'default', kind: 'default' }],
      },
      { id: 'details', title: text('Details'), root: { type: 'card', id: 'card' }, states: [{ id: 'default', kind: 'default' }, { id: 'open', kind: 'custom' }] },
    ],
  });
  const hashOf = (doc) => {
    const v = validateMockup(doc);
    const all = [...outputFiles(doc), ...v.shots.map((s) => ({ name: pngName(s), html: shotHtml(doc, s) }))];
    return createHash('sha256').update(all.map((f) => `${f.name}\n${f.html}`).join('\n')).digest('hex');
  };
  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  test('a table without to / columns (and every other page) is byte for byte the known output', () => {
    // sha256 of every preview page and shot page, pinned.
    // Re-pin only for an intended change of the base output (BASE_CSS, chrome or markup of pages without
    // these features): measure the hashes on the previous version first, never copy a new hash blindly.
    assert.equal(hashOf(fullMockup()), '9aa09ce5f30357840223a0f319a2b4dcda5d1d5c502b8ace6b7bdbf381630bd5');
    assert.equal(hashOf(smallMockup()), '185fe1e8dde36ba6e10e70c29d0445b708c907ea612e756c568656240a944757');
    assert.equal(hashOf(JSON.parse(JSON.stringify(EXAMPLE))), '3024b8375c9326014ced433886de0bc8a3fb45da0db2c59fdfec0fa1fff8dd1c');
    const plain = renderPage(listDoc({ selectable: true, style: { minHeight: 100 } }), 'list', 'default', { mode: 'render' });
    assert.ok(plain.includes('<table id="n-orders" class="c-table"><thead><tr><th class="c-sel"><span class="c-box"></span></th><th>Number</th><th>Customer</th></tr></thead><tbody><tr><td class="c-sel"><span class="c-box"></span></td><td>1001</td><td></td></tr></tbody></table>'));
    for (const cls of Object.keys(internal.TABLE_CSS)) assert.ok(!plain.includes(cls), `no ${cls} rules without to / columns`);
  });

  test('row links: every data cell (empty ones too) links to the target page, the first column marked; not the checkbox cell, not the header', () => {
    const page = renderPage(listDoc({ selectable: true, rows: [['1001', ''], ['1002', 'Ann']], to: { screen: 'details', state: 'open' } }), 'list', 'default', { mode: 'render' });
    assert.ok(page.includes('<table id="n-orders" class="c-table has-row-link"><thead><tr><th class="c-sel"><span class="c-box"></span></th><th>Number</th><th>Customer</th></tr></thead><tbody>' +
      '<tr><td class="c-sel"><span class="c-box"></span></td><td><a class="to c-row-link c-row-key" href="details--open.html">1001</a></td><td><a class="to c-row-link" href="details--open.html"></a></td></tr>' +
      '<tr><td class="c-sel"><span class="c-box"></span></td><td><a class="to c-row-link c-row-key" href="details--open.html">1002</a></td><td><a class="to c-row-link" href="details--open.html">Ann</a></td></tr></tbody></table>'));
    assert.equal(page.match(/href="details--open\.html"/g).length, 4);
    // Without a state: the target's default state.
    const plain = renderPage(listDoc({ to: { screen: 'details' } }), 'list', 'default');
    assert.equal(plain.match(/<a class="to c-row-link[^"]*" href="details--default\.html">/g).length, 2);
    const css = styleOf(plain);
    assert.ok(css.includes(internal.TABLE_CSS['has-row-link'][0]));
    assert.ok(css.indexOf(internal.TABLE_CSS['has-row-link'][0]) < css.indexOf('@media'));
    assert.deepEqual(auditHtml(plain).problems, []);
  });

  test('columns: the id rule from the columns template (selectable -> a fixed 36px track first, number -> repeat), mobile !important, fixed grid rules by class', () => {
    const cssOf = (table) => styleOf(renderPage(listDoc(table), 'list', 'default', { mode: 'render' }));
    const grid = internal.TABLE_CSS['has-cols'][0];
    assert.equal(grid, '.c-table.has-cols{display:grid}.c-table.has-cols>thead,.c-table.has-cols>tbody,.c-table.has-cols>thead>tr,.c-table.has-cols>tbody>tr{display:grid;grid-column:1/-1;grid-template-columns:subgrid}' +
      // long words break inside a track; cells vertically centred as in a plain table.
      '.c-table.has-cols th,.c-table.has-cols td{overflow-wrap:anywhere;align-content:center}');
    let css = cssOf({ style: { columns: ['2fr', '1fr'] } });
    assert.ok(css.includes(`--radius:6px}${grid}#n-orders{grid-template-columns:2fr 1fr}@media`), css.slice(-600));
    css = cssOf({ selectable: true, style: { columns: [200, 'auto'], mobile: { columns: 2 } } });
    assert.ok(css.includes(`${grid}#n-orders{grid-template-columns:36px 200px auto}@media`));
    assert.match(css, /#n-orders\{grid-template-columns:36px repeat\(2,minmax\(0,1fr\)\)!important\}\}$/);
    css = cssOf({ style: { columns: 2 } });
    assert.ok(css.includes('#n-orders{grid-template-columns:repeat(2,minmax(0,1fr))}'));
    // Only style.mobile.columns: the grid rules only below the breakpoint.
    css = cssOf({ style: { mobile: { columns: ['1fr', 'auto'] } } });
    const mobileGrid = internal.TABLE_CSS['has-cols-m'][1];
    assert.equal(mobileGrid, grid.replaceAll('has-cols', 'has-cols-m'));
    assert.equal(css.slice(0, css.indexOf('@media')).indexOf('has-cols'), -1);
    assert.match(css, new RegExp(`border-bottom:1px solid var\\(--c-border\\)\\}${escapeRe(mobileGrid)}#n-orders\\{grid-template-columns:1fr auto!important\\}\\}$`));
    assert.match(renderPage(listDoc({ style: { mobile: { columns: ['1fr', 'auto'] } } }), 'list', 'default'), /<table id="n-orders" class="c-table has-cols-m">/);
    assert.match(renderPage(listDoc({ to: { screen: 'details' }, style: { columns: 2 } }), 'list', 'default'), /<table id="n-orders" class="c-table has-cols has-cols-d has-row-link">/);
    assert.match(renderPage(listDoc({ to: { screen: 'details' }, style: { columns: 2, mobile: { columns: 2 } } }), 'list', 'default'), /<table id="n-orders" class="c-table has-cols has-row-link">/);
  });

  test('style.columns without style.mobile.columns -> has-cols-d, the default table layout below the breakpoint (fixed rules only inside @media)', () => {
    const cssOf = (table) => styleOf(renderPage(listDoc(table), 'list', 'default', { mode: 'render' }));
    const reset = internal.TABLE_CSS['has-cols-d'][1];
    assert.equal(internal.TABLE_CSS['has-cols-d'][0], '');
    assert.equal(reset, '.c-table.has-cols-d{display:table}.c-table.has-cols-d>thead{display:table-header-group}.c-table.has-cols-d>tbody{display:table-row-group}' +
      '.c-table.has-cols-d>thead>tr,.c-table.has-cols-d>tbody>tr{display:table-row}.c-table.has-cols-d th,.c-table.has-cols-d td{overflow-wrap:normal;align-content:normal}');
    const page = renderPage(listDoc({ selectable: true, style: { columns: [300, 300] } }), 'list', 'default', { mode: 'render' });
    assert.match(page, /<table id="n-orders" class="c-table has-cols has-cols-d">/);
    let css = styleOf(page);
    const media = css.indexOf('@media');
    assert.equal(css.slice(0, media).indexOf('has-cols-d'), -1, 'no has-cols-d rule above the breakpoint');
    // In @media after the stacking grid rules, before the id rules of style.mobile.
    assert.match(css, new RegExp(`border-bottom:1px solid var\\(--c-border\\)\\}${escapeRe(reset)}\\}$`));
    assert.ok(css.slice(0, media).includes('#n-orders{grid-template-columns:36px 300px 300px}'));
    // With style.mobile.columns the table stays a grid below the breakpoint (no has-cols-d).
    css = cssOf({ style: { columns: [300, 300], mobile: { columns: 2 } } });
    assert.equal(css.indexOf('has-cols-d'), -1);
    css = cssOf({ style: { mobile: { columns: 2 } } });
    assert.equal(css.indexOf('has-cols-d'), -1);
  });

  test('fences: the fixed table rules hold only these declarations; the columns lead is only the fixed 36px track; every id rule still passes DECLARATION_VALUES', () => {
    const decls = new Set();
    for (const parts of Object.values(internal.TABLE_CSS)) {
      for (const css of parts) {
        for (const [, body] of css.matchAll(/\{([^}]*)\}/g)) for (const d of body.split(';')) decls.add(d);
        for (const bad of ['url(', '\\', '@', '"', "'", '//', '<']) assert.ok(!css.includes(bad), bad);
      }
    }
    decls.delete('');
    assert.deepEqual([...decls].sort(), ['align-content:center', 'align-content:normal', 'background:var(--c-background)', 'color:var(--c-accent)', 'display:block', 'display:grid',
      'display:table', 'display:table-header-group', 'display:table-row', 'display:table-row-group', 'font-weight:700', 'grid-column:1/-1', 'grid-template-columns:subgrid',
      'margin:-8px -12px', 'min-height:calc(1.45em + 16px)', 'overflow-wrap:anywhere', 'overflow-wrap:normal', 'padding:8px 12px']);
    for (const lead of ['1px;x ', '36px', ' ', '0px ']) assert.throws(() => internal.declarations({ columns: ['1fr'] }, lead), /unexpected columns lead/);
    assert.deepEqual(internal.declarations({ columns: 12, width: 10 }, '36px '), ['width:10px', 'grid-template-columns:36px repeat(12,minmax(0,1fr))']);
    assert.deepEqual(internal.declarations({ columns: Array(11).fill('auto') }, '36px '), [`grid-template-columns:36px ${Array(11).fill('auto').join(' ')}`]);
    assert.throws(() => internal.declarations({ columns: Array(12).fill('auto') }, '36px '), /unexpected CSS for style key columns/);
    assert.throws(() => internal.declarations({ columns: ['url(x)'] }, '36px '), /unexpected CSS for style key columns/);
    // the 36px lead passes only with the selectable lead; without it the old fence (no lead at all).
    assert.throws(() => internal.declarations({ columns: ['36px repeat(1,minmax(0,1fr))'] }, ''), /unexpected CSS for style key columns/);
    assert.throws(() => internal.declarations({ columns: ['36px repeat(1,minmax(0,1fr))'] }, '36px '), /unexpected CSS for style key columns/);
    assert.deepEqual(internal.declarations({ columns: 2 }, ''), ['grid-template-columns:repeat(2,minmax(0,1fr))']);
    assert.deepEqual(internal.declarations({ columns: Array(12).fill('auto') }, ''), [`grid-template-columns:${Array(12).fill('auto').join(' ')}`]);
    assert.deepEqual(internal.declarations({ columns: 3 }, '36px '), ['grid-template-columns:36px repeat(3,minmax(0,1fr))']);
  });

  test('hostile text in a linked table with columns appears only escaped; links only between our files', () => {
    // also the has-cols-d variant (desktop columns, no mobile.columns -> @media reset).
    for (const style of [{ columns: ['2fr', 'auto'], mobile: { columns: 2 } }, { columns: ['2fr', 'auto'] }, { columns: [4000, 'auto'] }]) {
      const doc = listDoc({ selectable: true, to: { screen: 'details' }, style }, () => HOSTILE);
      const label = JSON.stringify(style);
      for (const { name, html: page } of allPages(doc)) {
        assert.deepEqual(auditHtml(page).problems, [], `${label} ${name}`);
        for (const [, value] of page.matchAll(/ href="([^"]*)"/g)) assert.match(value, HREF_RE, `${label} ${name}`);
        assert.doesNotMatch(page, /<script|<img/i, `${label} ${name}`);
      }
      const list = renderPage(doc, 'list', 'default');
      assert.ok(list.includes(`<a class="to c-row-link c-row-key" href="details--default.html">${escapeText(HOSTILE, { br: true })}</a>`), label);
      assert.equal(/class="[^"]*\bhas-cols-d\b/.test(list), !style.mobile, label);
    }
  });

  test('the preview dimensions table lists the 2fr 1fr row of a table', () => {
    const page = renderPage(listDoc({ style: { columns: ['2fr', '1fr'] } }), 'list', 'default');
    assert.ok(page.includes('<tr><td>orders</td><td>columns</td><td>2fr 1fr</td></tr>'));
  });

  test('U5: every catalog default size is the size the stylesheet uses', () => {
    for (const [rule, value] of [
      ['.c-sidebar{', `width:${DEFAULT_SIZES.sidebarWidth}px;`],
      ['.c-header{', `min-height:${DEFAULT_SIZES.headerMinHeight}px;`],
      ['.c-modal{', `;width:${DEFAULT_SIZES.modalWidth}px;`],
      ['.c-grid{', `minmax(${DEFAULT_SIZES.gridMinColumn}px,1fr)`],
      ['.c-image{', `min-height:${DEFAULT_SIZES.imageMinHeight}px;`],
      ['.c-alert.is-toast{', `max-width:${DEFAULT_SIZES.toastMaxWidth}px;`],
    ]) {
      const at = BASE_CSS.indexOf(rule);
      assert.ok(at >= 0, rule);
      assert.ok(BASE_CSS.slice(at, BASE_CSS.indexOf('}', at)).includes(value), `${rule} ${value}`);
    }
  });
});
