// The mockup.json schema and its validator.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { lib } from './helpers/paths.mjs';
import { fullMockup, smallMockup, HOSTILE } from './helpers/mockup-fixtures.mjs';

const schema = await lib('mockup-schema.mjs');
const { validateMockup, validateTheme, catalogSummary, dimensionsOf, pngName, COMPONENTS, COMPONENT_TYPES, STYLE_KEYS, LIMITS, WIDTHS, EXAMPLE } = schema;

const clone = (v) => JSON.parse(JSON.stringify(v));
/** The errors after mutate(doc) on a copy of the small (or given) document. */
function errorsOf(mutate, base = smallMockup()) {
  const doc = clone(base);
  mutate(doc);
  const result = validateMockup(doc);
  assert.equal(result.ok, false, 'expected errors');
  return result.errors;
}
/** Asserts exactly one error, at path, whose message matches re. */
function oneError(mutate, path, re, base) {
  const errors = errorsOf(mutate, base);
  assert.equal(errors.length, 1, JSON.stringify(errors));
  assert.equal(errors[0].path, path);
  assert.match(errors[0].message, re);
}
const screen0 = (d) => d.screens[0];
const root0 = (d) => d.screens[0].root;

describe('catalog', () => {
  test('25 component types, containers have children, every prop has a known kind', () => {
    assert.equal(COMPONENT_TYPES.length, 25);
    assert.deepEqual(COMPONENT_TYPES, ['header', 'sidebar', 'section', 'card', 'modal', 'grid', 'stack', 'nav', 'tabs', 'breadcrumbs', 'heading', 'text', 'input', 'textarea', 'select', 'choice', 'button', 'table', 'list', 'badge', 'empty', 'loading', 'alert', 'error', 'image']);
    assert.deepEqual(COMPONENT_TYPES.filter((t) => COMPONENTS[t].container), ['header', 'sidebar', 'section', 'card', 'modal', 'grid', 'stack']);
    for (const t of COMPONENT_TYPES) assert.equal(COMPONENTS[t].keys.has('children'), COMPONENTS[t].container, t);
  });

  test('catalogSummary lists every type, style key and limit, stays small, and its example is valid', () => {
    const summary = catalogSummary();
    assert.deepEqual(Object.keys(summary.components), COMPONENT_TYPES);
    assert.deepEqual(Object.keys(summary.style), Object.keys(STYLE_KEYS));
    assert.equal(summary.limits.pngs, 160);
    assert.ok(summary.rules.some((r) => /never HTML entities/.test(r)));
    assert.ok(summary.rules.some((r) => /notApplicable/.test(r)));
    assert.ok(JSON.stringify(summary).length < 20000, `${JSON.stringify(summary).length}`);
    const example = validateMockup(clone(summary.example));
    assert.equal(example.ok, true, JSON.stringify(example.errors));
    assert.deepEqual(clone(EXAMPLE), clone(summary.example));
  });
});

describe('validateMockup: a valid document', () => {
  test('every component type: ok, canonical form, shots and data screens', () => {
    const doc = fullMockup();
    const result = validateMockup(doc);
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    const used = new Set();
    const walk = (n) => { if (!n) return; used.add(n.type); (n.children ?? []).forEach(walk); };
    for (const s of result.mockup.screens) {
      walk(s.root);
      for (const st of s.states) Object.values(st.replace ?? {}).forEach(walk);
    }
    assert.deepEqual([...used].sort(), [...COMPONENT_TYPES].sort());
    assert.deepEqual(result.dataScreens, ['orders', 'detail']);
    assert.equal(result.mockup.theme.accent, '#3366cc', 'hex in lower case');
    assert.equal(result.mockup.screens[1].root.style.borderColor, '#abc', '#rgb kept short, in lower case');
    assert.deepEqual(result.shots.map((s) => s.name), [
      'mockup--orders--default--desktop.png', 'mockup--orders--default--mobile.png',
      'mockup--orders--empty--desktop.png', 'mockup--orders--empty--mobile.png',
      'mockup--orders--busy--desktop.png',
      'mockup--orders--failed--desktop.png', 'mockup--orders--failed--mobile.png',
      'mockup--orders--saved--desktop.png', 'mockup--orders--saved--mobile.png',
      'mockup--detail--default--desktop.png', 'mockup--detail--confirm--desktop.png',
    ]);
    assert.deepEqual(result.shots[0], { screen: 'orders', state: 'default', width: 'desktop', name: 'mockup--orders--default--desktop.png' });
    assert.equal(pngName({ screen: 'a', state: 'b', width: 'mobile' }), 'mockup--a--b--mobile.png');
  });

  test('canonical: keys in schema order, defaults not added, CRLF -> LF, input not changed, idempotent', () => {
    const doc = smallMockup();
    doc.screens[0].root = { children: doc.screens[0].root.children, style: { maxWidth: 400 }, title: 'Sign\r\nin', id: 'form', type: 'card' };
    doc.screens = [{ states: doc.screens[0].states, root: doc.screens[0].root, widths: ['desktop'], title: 'Sign in', id: 'login' }];
    const before = clone(doc);
    const result = validateMockup(doc);
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    assert.deepEqual(doc, before);
    assert.deepEqual(Object.keys(result.mockup), ['version', 'title', 'language', 'screens']);
    assert.deepEqual(Object.keys(result.mockup.screens[0]), ['id', 'title', 'widths', 'root', 'states']);
    assert.deepEqual(Object.keys(result.mockup.screens[0].root), ['type', 'id', 'title', 'style', 'children']);
    assert.equal(result.mockup.screens[0].root.title, 'Sign\nin');
    assert.equal(result.mockup.theme, undefined);
    assert.equal(result.mockup.screens[0].states[0].title, undefined);
    const again = validateMockup(clone(result.mockup));
    assert.deepEqual(again.mockup, result.mockup);
  });

  test('widths default to both; a state narrows them', () => {
    const doc = smallMockup();
    delete doc.screens[0].widths;
    doc.screens[0].states[1].widths = ['mobile'];
    const result = validateMockup(doc);
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    assert.deepEqual(result.shots.map((s) => `${s.state}/${s.width}`), ['default/desktop', 'default/mobile', 'failed/mobile']);
    assert.deepEqual(WIDTHS, { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } });
  });
});

describe('dimensions', () => {
  test('only explicit px / % / fr / ratio values and the breakpoint; tokens and defaults never', () => {
    const result = validateMockup(fullMockup());
    assert.deepEqual(result.dimensions, {
      page: [{ node: '(page)', property: 'breakpoint', value: '900px' }],
      screens: [
        {
          screen: 'orders',
          rows: [
            { node: 'page', property: 'gap', value: '0px' },
            { node: 'side', property: 'width', value: '240px' },
            { node: 'filters', property: 'columns', value: '2fr 1fr 200px' },
            { node: 'orders-table', property: 'minHeight', value: '320px' },
          ],
        },
        {
          screen: 'detail',
          rows: [
            { node: 'detail-card', property: 'maxWidth', value: '80%' },
            { node: 'detail-card', property: 'padding', value: '24px' },
            { node: 'detail-card', property: 'aspectRatio', value: '16:9' },
          ],
        },
      ],
    });
  });

  test('mobile overrides, nodes without an id, the root and state replacements are labelled', () => {
    const doc = smallMockup();
    delete root0(doc).id;
    root0(doc).style = { width: 'fill', maxWidth: 400, mobile: { maxWidth: '100%', padding: 's' } };
    root0(doc).children.push({ type: 'grid', style: { columns: 3, gap: 12 }, children: [] });
    doc.screens[0].states[1].replace = undefined;
    delete doc.screens[0].states[1].replace;
    doc.screens[0].root.children[0].id = 'mail';
    doc.screens[0].states[1].replace = { mail: { type: 'stack', style: { height: 200 } } };
    const result = validateMockup(doc);
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    assert.deepEqual(result.dimensions.page, []);
    assert.deepEqual(result.dimensions.screens[0].rows, [
      { node: '(screen)', property: 'maxWidth', value: '400px' },
      { node: '(screen)', property: 'maxWidth (mobile)', value: '100%' },
      { node: '(grid)', property: 'gap', value: '12px' },
      { node: '(stack)', property: 'height', value: '200px', state: 'failed' },
    ]);
    assert.deepEqual(dimensionsOf(result.mockup), result.dimensions);
  });
});

describe('validateMockup: one error per rule', () => {
  test('document shape', () => {
    assert.deepEqual(validateMockup([]).errors, [{ path: '', message: 'the document must be a JSON object (got an array)' }]);
    assert.equal(validateMockup(undefined).errors[0].message, 'the document is not JSON data');
    oneError((d) => { d.version = 2; }, '/version', /must be 1/);
    oneError((d) => { delete d.title; }, '', /needs "title"/);
    oneError((d) => { d.language = 'EN'; }, '/language', /two lower-case letters/);
    oneError((d) => { d.extra = 1; }, '/extra', /unknown key "extra" in the document/);
    oneError((d) => { d.screens = []; }, '/screens', /needs at least one screen/);
  });

  test('screens and states', () => {
    oneError((d) => { screen0(d).widths = []; }, '/screens/0/widths', /needs at least one width/);
    oneError((d) => { screen0(d).widths = ['desktop', 'tablet']; }, '/screens/0/widths/1', /must be one of: desktop, mobile/);
    oneError((d) => { screen0(d).widths = ['desktop', 'desktop']; }, '/screens/0/widths/1', /listed twice/);
    oneError((d) => { screen0(d).states[1].widths = ['mobile']; }, '/screens/0/states/1/widths/0', /not one of this screen's widths \(desktop\)/);
    oneError((d) => { screen0(d).height = { desktop: 399 }; }, '/screens/0/height/desktop', /400-4000/);
    oneError((d) => { screen0(d).states[0].kind = 'custom'; }, '/screens/0/states/0/kind', /first state must be kind "default"/);
    oneError((d) => { screen0(d).states[1].kind = 'default'; delete screen0(d).states[1].replace; }, '/screens/0/states/1/kind', /only the first state/);
    oneError((d) => { screen0(d).states[0].replace = {}; }, '/screens/0/states/0/replace', /default state is the root itself/);
    oneError((d) => { screen0(d).states[1].kind = 'sometimes'; }, '/screens/0/states/1/kind', /must be one of: default, empty, loading, error, custom/);
    oneError((d) => { screen0(d).states = []; }, '/screens/0/states', /needs at least one state/);
    oneError((d) => { screen0(d).states = Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, kind: i ? 'custom' : 'default' })); }, '/screens/0/states', /has 9 states, at most 8/);
  });

  test('duplicate ids name both paths', () => {
    oneError((d) => { d.screens.push(clone(d.screens[0])); }, '/screens/1/id', /duplicate screen id "login" \(also at \/screens\/0\/id\)/);
    oneError((d) => { screen0(d).states[1].id = 'default'; }, '/screens/0/states/1/id', /duplicate state id "default" \(also at \/screens\/0\/states\/0\/id\)/);
    oneError((d) => { root0(d).children[0].id = 'form'; }, '/screens/0/root/children/0/id', /duplicate component id "form" \(also at \/screens\/0\/root\/id\)/);
  });

  test('ids: pattern, "--", length', () => {
    oneError((d) => { root0(d).children[0].id = 'Mail'; }, '/screens/0/root/children/0/id', /lower-case letters/);
    assert.deepEqual(errorsOf((d) => { screen0(d).id = 'log--in'; root0(d).children[1].to.screen = 'log--in'; }).map((e) => e.path), ['/screens/0/id', '/screens/0/root/children/1/to/screen']);
    const errors = errorsOf((d) => { root0(d).id = 'a'.repeat(41); });
    assert.match(errors[0].message, /at most 40 characters/);
  });

  test('components: type, keys, required props, enums, ranges', () => {
    oneError((d) => { root0(d).children[0].type = 'carousel'; }, '/screens/0/root/children/0/type', /unknown component type "carousel" \(one of: header, /);
    oneError((d) => { delete root0(d).children[0].type; }, '/screens/0/root/children/0', /needs "type"/);
    oneError((d) => { root0(d).children[0].onclick = 'x'; }, '/screens/0/root/children/0/onclick', /unknown key "onclick" in a input/);
    oneError((d) => { root0(d).children[0].children = []; }, '/screens/0/root/children/0/children', /unknown key "children"/);
    oneError((d) => { delete root0(d).children[1].label; }, '/screens/0/root/children/1', /a button needs "label"/);
    oneError((d) => { root0(d).children[1].variant = 'huge'; }, '/screens/0/root/children/1/variant', /must be one of: primary, secondary, danger, link \(got "huge"\)/);
    oneError((d) => { root0(d).children.push({ type: 'heading', text: 'H', level: 4 }); }, '/screens/0/root/children/2/level', /whole number 1-3/);
    oneError((d) => { root0(d).children.push({ type: 'choice', label: 'C', checked: 'yes' }); }, '/screens/0/root/children/2/checked', /true or false/);
    oneError((d) => { root0(d).children[1].label = ''; }, '/screens/0/root/children/1/label', /must not be empty/);
    oneError((d) => { root0(d).children[1].label = 'x'.repeat(121); }, '/screens/0/root/children/1/label', /121 characters long, at most 120/);
    oneError((d) => { root0(d).children.push({ type: 'text', text: 'x'.repeat(1001) }); }, '/screens/0/root/children/2/text', /at most 1000/);
    oneError((d) => { root0(d).children[0].label = 5; }, '/screens/0/root/children/0/label', /must be text \(got 5\)/);
  });

  test('nav items, active, table rows and columns', () => {
    oneError((d) => { root0(d).children.push({ type: 'tabs', items: [] }); }, '/screens/0/root/children/2/items', /needs at least one item/);
    oneError((d) => { root0(d).children.push({ type: 'tabs', items: [{ label: 'A' }], active: 1 }); }, '/screens/0/root/children/2/active', /one of the 1 items/);
    oneError((d) => { root0(d).children.push({ type: 'nav', items: [{ label: 'A', href: 'http://x' }] }); }, '/screens/0/root/children/2/items/0/href', /unknown key "href" in an item/);
    oneError((d) => { root0(d).children.push({ type: 'nav', items: Array.from({ length: 21 }, () => ({ label: 'A' })) }); }, '/screens/0/root/children/2/items', /21 items, at most 20/);
    oneError((d) => { root0(d).children.push({ type: 'table', columns: ['A'], rows: [['1', '2']] }); screen0(d).notApplicable = { empty: 'r', loading: 'r', error: 'r' }; },'/screens/0/root/children/2/rows/0', /2 cells, the table has 1 columns/);
    oneError((d) => { root0(d).children.push({ type: 'table', columns: Array(11).fill('A') }); screen0(d).notApplicable = { empty: 'r', loading: 'r', error: 'r' }; }, '/screens/0/root/children/2/columns', /11 texts, at most 10/);
    oneError((d) => { root0(d).children.push({ type: 'table', columns: ['A'], rows: Array.from({ length: 31 }, () => ['1']) }); screen0(d).notApplicable = { empty: 'r', loading: 'r', error: 'r' }; }, '/screens/0/root/children/2/rows', /31 rows, at most 30/);
  });

  test('to: object, unknown screen / state (checked after the whole document)', () => {
    oneError((d) => { root0(d).children[1].to = { screen: 'home' }; }, '/screens/0/root/children/1/to/screen', /unknown screen "home"/);
    oneError((d) => { root0(d).children[1].to = { screen: 'login', state: 'gone' }; }, '/screens/0/root/children/1/to/state', /unknown state "gone" of screen "login"/);
    oneError((d) => { root0(d).children[1].to = 'login--default.html'; }, '/screens/0/root/children/1/to', /must be a link object/);
    oneError((d) => { root0(d).children[1].to = { screen: 'login', url: 'http://x' }; }, '/screens/0/root/children/1/to/url', /unknown key "url" in a link/);
  });

  test('replace: keys must be root ids, ids only from the replaced part, no nested replacement, the root is not removed', () => {
    oneError((d) => { screen0(d).states[1].replace = { nothing: null }; }, '/screens/0/states/1/replace/nothing', /not a component id of this screen's root/);
    oneError((d) => { screen0(d).states[1].replace = { 'Bad Key': null }; }, '/screens/0/states/1/replace/Bad Key', /must be a component id/);
    oneError((d) => { screen0(d).states[1].replace = { form: null }; }, '/screens/0/states/1/replace/form', /root cannot be removed/);
    // the ids of the replaced part may be reused (that part is not shown in this state) ...
    const reuse = smallMockup();
    reuse.screens[0].root = { type: 'stack', id: 'page', children: [{ ...reuse.screens[0].root, children: [{ ...reuse.screens[0].root.children[0], id: 'mail' }, reuse.screens[0].root.children[1]] }, { type: 'text', id: 'note', text: 'n' }] };
    reuse.screens[0].states[1].replace = { form: { type: 'card', id: 'mail', children: [{ type: 'text', id: 'form', text: 'x' }] } };
    oneError(() => {}, '/screens/0/states/1/replace/form/children/0/id', /"form" is the id this replacement replaces: only the replacement's top component may keep it/, reuse);
    reuse.screens[0].states[1].replace = { form: { type: 'card', id: 'mail', children: [{ type: 'text', id: 'note', text: 'x' }] } };
    oneError(() => {}, '/screens/0/states/1/replace/form/children/0/id', /component id "note" is already used in this screen's root outside "form" \(at \/screens\/0\/root\/children\/1\/id\)/, reuse);
    reuse.screens[0].states[1].replace = { form: { type: 'card', id: 'form', children: [{ type: 'text', id: 'mail', text: 'x' }] } };
    const reused = validateMockup(clone(reuse));
    assert.equal(reused.ok, true, JSON.stringify(reused.errors));
    reuse.screens[0].states[1].replace = { form: { type: 'card', id: 'mail', children: [{ type: 'text', text: 'x' }] } };
    assert.equal(validateMockup(clone(reuse)).ok, true, 'the top component may take an id from the replaced part');
    assert.match(catalogSummary().state.replace, /may reuse the ids of the part it replaces/);
    oneError((d) => { root0(d).children[0].id = 'mail'; screen0(d).states[1].replace = { form: { type: 'card' }, mail: null }; }, '/screens/0/states/1/replace/mail', /inside "form", which this state already replaces/);
    oneError((d) => { screen0(d).states[1].replace = { form: { type: 'stack', children: [{ type: 'text', id: 'a', text: 'x' }, { type: 'text', id: 'a', text: 'y' }] } }; }, '/screens/0/states/1/replace/form/children/1/id', /duplicate component id "a" in this state/);
    oneError((d) => { screen0(d).states[1].replace = []; }, '/screens/0/states/1/replace', /must be an object of component id/);
    const ok = validateMockup(clone(fullMockup()));
    assert.equal(ok.ok, true, 'a replacement may keep the id of the node it replaces');
  });

  test('style: keys, containers only, grid / stack only, values, hex, px strings', () => {
    const style = (s, node = 0) => (d) => { root0(d).children[node].style = s; };
    oneError(style({ cursor: 'pointer' }), '/screens/0/root/children/0/style/cursor', /unknown key "cursor" in style/);
    oneError(style({ gap: 8 }), '/screens/0/root/children/0/style/gap', /only for containers .* not input/);
    oneError(style({ columns: 2 }), '/screens/0/root/children/0/style/columns', /only for grid, table, not input/);
    oneError((d) => { root0(d).style.direction = 'row'; }, '/screens/0/root/style/direction', /only for stack, not card/);
    oneError(style({ width: 4001 }), '/screens/0/root/children/0/style/width', /0-4000/);
    oneError(style({ width: '101%' }), '/screens/0/root/children/0/style/width', /"<0-100>%"/);
    oneError(style({ minWidth: 'fill' }), '/screens/0/root/children/0/style/minWidth', /must be a whole number of px/);
    oneError(style({ fontSize: '12px' }), '/screens/0/root/children/0/style/fontSize', /a token \(s, m, l, xl\) or a whole number of px \(10-64\)/);
    oneError(style({ color: '#12345' }), '/screens/0/root/children/0/style/color', /colour token .* "#rgb" \/ "#rrggbb"/);
    oneError(style({ color: 'red' }), '/screens/0/root/children/0/style/color', /colour token/);
    oneError(style({ background: 'url(http://x)' }), '/screens/0/root/children/0/style/background', /colour token/);
    oneError(style({ aspectRatio: '16/9' }), '/screens/0/root/children/0/style/aspectRatio', /"<1-99>:<1-99>"/);
    oneError(style({ span: 13 }), '/screens/0/root/children/0/style/span', /1-12/);
    oneError(style({ mobile: { mobile: {} } }), '/screens/0/root/children/0/style/mobile/mobile', /unknown key "mobile" in style.mobile/);
    oneError(style({ mobile: { width: 'auto', border: 'dotted' } }), '/screens/0/root/children/0/style/mobile/border', /none, thin, thick/);
    oneError(style('width:100px'), '/screens/0/root/children/0/style', /must be an object of style keys/);
    oneError((d) => { root0(d).children.push({ type: 'grid', style: { columns: ['1fr', '13fr'] } }); }, '/screens/0/root/children/2/style/columns', /<1-12>fr/);
    oneError((d) => { root0(d).children.push({ type: 'grid', style: { columns: ['minmax(0,1fr)'] } }); }, '/screens/0/root/children/2/style/columns', /got \["minmax\(0,1fr\)"\]/);
  });

  test('theme and validateTheme', () => {
    oneError((d) => { d.theme = { accent: 'blue' }; }, '/theme/accent', /"#rgb" or "#rrggbb"/);
    oneError((d) => { d.theme = { breakpoint: 479 }; }, '/theme/breakpoint', /480-1200/);
    oneError((d) => { d.theme = { font: 'Comic Sans' }; }, '/theme/font', /system, sans, serif, mono/);
    oneError((d) => { d.theme = { css: 'body{}' }; }, '/theme/css', /unknown key "css" in theme/);
    assert.deepEqual(validateTheme({ accent: '#ABCDEF', radius: 'l' }), { ok: true, theme: { accent: '#abcdef', radius: 'l' } });
    const bad = validateTheme({ accent: 1 }, '/team');
    assert.equal(bad.ok, false);
    assert.equal(bad.errors[0].path, '/team/accent');
  });

  test('limits: shots over 160, depth, components per screen, size before the tree', () => {
    oneError((d) => {
      const s = screen0(d);
      s.widths = ['desktop', 'mobile'];
      s.states = Array.from({ length: 8 }, (_, i) => ({ id: `s${i}`, kind: i ? 'custom' : 'default' }));
      root0(d).children[1].to = { screen: 'login' };
      d.screens = Array.from({ length: 11 }, (_, i) => ({ ...clone(s), id: `screen${i}` }));
      d.screens.forEach((sc) => { sc.root.children[1].to = { screen: 'screen0' }; });
    }, '/screens', /176 PNGs \(screens x states x widths\), at most 160: fewer states or widths/);
    let deep = { type: 'text', text: 'x' };
    for (let i = 0; i < 12; i++) deep = { type: 'stack', children: [deep] };
    oneError((d) => { root0(d).children.push(deep); }, '/screens/0/root/children/2/children/0/children/0/children/0/children/0/children/0/children/0/children/0/children/0/children/0/children/0/children/0', /screen "login" is nested more than 12 levels deep/);
    oneError((d) => { root0(d).children.push(...Array.from({ length: 300 }, () => ({ type: 'text', text: 'x' }))); }, '/screens/0', /screen "login" has more than 300 components/);
    const big = smallMockup();
    big.screens[0].root.children.push({ type: 'text', text: 'x'.repeat(1000) });
    big.title = 'y'.repeat(300 * 1024);
    const result = validateMockup(big);
    assert.deepEqual(result.errors.map((e) => e.path), ['']);
    assert.match(result.errors[0].message, /characters as JSON, at most 262144/);
  });

  test('data screens: each missing empty / loading / error is one error; notApplicable accepted; a table or list wins over data: false', () => {
    const noStates = (d) => {
      screen0(d).data = false;
      root0(d).children.push({ type: 'list', items: [{ label: 'A' }] });
      screen0(d).states = [{ id: 'default', kind: 'default' }];
    };
    const errors = errorsOf(noStates);
    assert.deepEqual(errors, ['empty', 'loading', 'error'].map((k) => ({ path: '/screens/0', message: `data screen "login" has no ${k} state (add one, or notApplicable.${k} with a reason)` })));
    oneError((d) => { noStates(d); screen0(d).notApplicable = { empty: 'Never empty', loading: 'Shown from cache' }; }, '/screens/0', /^data screen "login" has no error state \(add one, or notApplicable.error with a reason\)$/);
    const ok = clone(smallMockup());
    noStates(ok);
    ok.screens[0].notApplicable = { empty: 'Never empty', loading: 'Shown from cache', error: 'Local data' };
    assert.equal(validateMockup(ok).ok, true);
    assert.deepEqual(validateMockup(ok).dataScreens, ['login']);
    oneError((d) => { screen0(d).data = true; screen0(d).notApplicable = { empty: 'x' }; }, '/screens/0', /data screen "login" has no loading state/);
    oneError((d) => { screen0(d).notApplicable = { empty: '' }; }, '/screens/0/notApplicable/empty', /must not be empty/);
    oneError((d) => { screen0(d).notApplicable = { custom: 'x' }; }, '/screens/0/notApplicable/custom', /unknown key "custom" in notApplicable/);
    assert.deepEqual(validateMockup(smallMockup()).dataScreens, []);
  });

  test('a table or list only in a state\'s replacement also makes a data screen', () => {
    const results = (d) => { screen0(d).states.push({ id: 'results', kind: 'custom', replace: { form: { type: 'card', children: [{ type: 'table', columns: ['A'] }] } } }); };
    assert.deepEqual(errorsOf(results), ['empty', 'loading'].map((k) => ({ path: '/screens/0', message: `data screen "login" has no ${k} state (add one, or notApplicable.${k} with a reason)` })));
    const ok = clone(smallMockup());
    results(ok);
    ok.screens[0].notApplicable = { empty: 'Always results', loading: 'Local search' };
    const v = validateMockup(ok);
    assert.equal(v.ok, true, JSON.stringify(v.errors));
    assert.deepEqual(v.dataScreens, ['login']);
    assert.match(catalogSummary().screen.data, /in a state's replacement/);
    assert.ok(catalogSummary().rules.some((r) => /a table or list in its root or in a state's replacement/.test(r)));
  });
});

describe('validateMockup: hostile input', () => {
  test('hostile text in every string field is valid data (the generator escapes it)', () => {
    const result = validateMockup(fullMockup(() => HOSTILE));
    assert.equal(result.ok, true, JSON.stringify(result.errors));
  });

  test('control characters, bidi overrides and lone surrogates are refused; tab, line breaks, U+2028 pass', () => {
    for (const [ch, name] of [['\u0000', 'U+0000'], ['\u0007', 'U+0007'], ['\u001b', 'U+001B'], ['\r', 'U+000D'], ['\u0085', 'U+0085'], ['\u{202a}', 'U+202A'], ['\u{202e}', 'U+202E'], ['\u{2066}', 'U+2066'], ['\u{2069}', 'U+2069']]) {
      oneError((d) => { d.title = `a${ch}b`; }, '/title', new RegExp(`contains the character ${name.replace('+', '\\+')}`));
    }
    oneError((d) => { d.title = 'a\ud800b'; }, '/title', /lone surrogate/);
    oneError((d) => { d.title = 'a\udc00'; }, '/title', /lone surrogate/);
    const ok = validateMockup({ ...smallMockup(), title: 'a\tb\nc\r\nd\u{2028}e 😀' });
    assert.equal(ok.ok, true, JSON.stringify(ok.errors));
    assert.equal(ok.mockup.title, 'a\tb\nc\nd\u{2028}e 😀');
  });

  test('directional marks and invisible characters are refused; a label of only U+200B is empty', () => {
    for (const cp of [0x061c, 0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x2060, 0x2061, 0x2064, 0xfeff]) {
      const name = `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
      oneError((d) => { d.title = `a${String.fromCodePoint(cp)}b`; }, '/title', new RegExp(`contains the character U\\+${name.slice(2)}: control, bidi and invisible characters`));
    }
    const errors = errorsOf((d) => { root0(d).children[1].label = '\u{200b}'; });
    assert.deepEqual(errors.map((e) => [e.path, e.message.split(':')[0]]), [
      ['/screens/0/root/children/1/label', 'must not be empty'],
      ['/screens/0/root/children/1/label', 'contains the character U+200B'],
    ]);
    // Other format characters stay allowed: soft hyphen, U+2065 (unassigned), emoji with a variation selector.
    assert.equal(validateMockup({ ...smallMockup(), title: 'a\u{ad}b\u{2065}c \u{2764}\u{fe0f}' }).ok, true);
  });

  test('error paths and quoted values show controls, bidi, invisible characters and lone surrogates as \\uXXXX', () => {
    const key = 'x\n</style><script>\u{202e}AAAA';
    const [error] = errorsOf((d) => { d[key] = 1; });
    assert.equal(error.path, '/x\\u000a<~1style><script>\\u202eAAAA');
    assert.ok(error.message.startsWith('unknown key "x\\n</style><script>\\u202eAAAA" in the document'), error.message);
    const raw = /[\u{0}-\u{1f}\u{7f}-\u{9f}\u{61c}\u{200b}-\u{200f}\u{2028}-\u{202e}\u{2060}-\u{2069}\u{feff}]/u;
    assert.doesNotMatch(error.path, raw);
    assert.doesNotMatch(error.message, raw);
    const [variant] = errorsOf((d) => { root0(d).children[1].variant = 'a\u{85}\u{200f}\u{2028}\u{feff}\ud800'; });
    assert.match(variant.message, /\(got "a\\u0085\\u200f\\u2028\\ufeff\\ud800"\)$/);
    const [surrogateKey] = errorsOf((d) => { d['k\udc00'] = 1; });
    assert.equal(surrogateKey.path, '/k\\udc00');
    assert.equal(schema.shownText('a\u{2066}b\u{9f}c'), 'a\\u2066b\\u009fc');
    assert.equal(schema.shownText('żółw 😀 \t'), 'żółw 😀 \\u0009', 'letters and emoji stay');
  });

  test('Hangul fillers, U+180E, U+034F and the tag characters U+E0000-E007F are refused and shown escaped; soft hyphen and variation selectors stay', () => {
    for (const cp of [0x115f, 0x1160, 0x3164, 0xffa0, 0x180e, 0x034f, 0xe0000, 0xe0041, 0xe007f]) {
      const name = cp > 0xffff ? `U+${cp.toString(16).toUpperCase()}` : `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
      oneError((d) => { d.title = `a${String.fromCodePoint(cp)}b`; }, '/title', new RegExp(`contains the character U\\+${name.slice(2)}: control, bidi and invisible characters`));
      // A required text of only that character is empty, too.
      const errors = errorsOf((d) => { root0(d).children[1].label = String.fromCodePoint(cp); });
      assert.deepEqual(errors.map((e) => e.message.split(':')[0]), ['must not be empty', `contains the character ${name}`], name);
    }
    // Shown as \uXXXX in error paths and quoted values; a tag character as its two UTF-16 halves.
    assert.equal(schema.shownText('a\u{3164}b\u{e0041}c\u{34f}'), 'a\\u3164b\\udb40\\udc41c\\u034f');
    const [error] = errorsOf((d) => { d['k\u{115f}\u{e007f}'] = 1; });
    assert.equal(error.path, '/k\\u115f\\udb40\\udc7f');
    assert.doesNotMatch(error.path + error.message, /[\u{115f}\u{1160}\u{3164}\u{ffa0}\u{180e}\u{34f}\u{e0000}-\u{e007f}]/u);
    // Other characters next to them stay allowed: soft hyphen, every variation selector, a plain
    // emoji (its surrogate pair is not a tag character), Hangul letters.
    const ok = validateMockup({ ...smallMockup(), title: `a\u{ad}b \u{2764}\u{fe00}\u{fe0f} 😀 \u{d55c}\u{ae00}` });
    assert.equal(ok.ok, true, JSON.stringify(ok.errors));
  });

  test('a required text of only braille blanks U+2800 (and white space) is empty; U+2800 inside text stays allowed', () => {
    oneError((d) => { root0(d).children[1].label = '\u{2800} \u{2800}'; }, '/screens/0/root/children/1/label', /must not be empty/);
    assert.equal(schema.hasVisibleText('\u{2800}\u{3000}\t'), false);
    assert.equal(schema.hasVisibleText('a\u{2800}'), true);
    const ok = validateMockup({ ...smallMockup(), title: 'Braille \u{2800} pattern' });
    assert.equal(ok.ok, true, JSON.stringify(ok.errors));
  });

  test('every format character (\\p{Cf}), the Khmer / Mongolian invisibles and the variation selectors supplement are refused and shown escaped; U+00AD, U+FE00-FE0F, U+2028 and Polish letters stay', () => {
    const hex = (cp) => String.fromCodePoint(cp).split('').map((u) => `\\u${u.charCodeAt(0).toString(16).padStart(4, '0')}`).join('');
    for (const cp of [0x206a, 0x206f, 0xfff9, 0xfffa, 0xfffb, 0x17b4, 0x17b5, 0x180b, 0x180c, 0x180d, 0x180f, 0x1bca0, 0x1bca3, 0x13430, 0x1343f, 0x1d173, 0x1d17a, 0xe0100, 0xe01ef, 0x0600, 0x06dd, 0x110bd]) {
      const name = `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
      const ch = String.fromCodePoint(cp);
      oneError((d) => { d.title = `a${ch}b`; }, '/title', new RegExp(`contains the character U\\+${name.slice(2)}: control, bidi and invisible characters`));
      // A required text of only that character is empty, too.
      assert.deepEqual(errorsOf((d) => { root0(d).children[1].label = ch; }).map((e) => e.message.split(':')[0]), ['must not be empty', `contains the character ${name}`], name);
      // Escaped in shownText, in error paths and in quoted values.
      assert.equal(schema.shownText(`x${ch}y`), `x${hex(cp)}y`, name);
      const [error] = errorsOf((d) => { d[`k${ch}`] = 1; });
      assert.equal(error.path, `/k${hex(cp)}`, name);
      assert.ok(!(error.path + error.message).includes(ch), name);
    }
    // The explicit allows and the characters handled before stay as they were.
    const ok = validateMockup({ ...smallMockup(), title: 'Zażółć gęślą jaźń ZAŻÓŁĆ a\u{ad}b \u{2764}\u{fe00}\u{fe0f} 😀 \u{2065} c\u{2028}d \u{d55c}\u{ae00}' });
    assert.equal(ok.ok, true, JSON.stringify(ok.errors));
    assert.equal(schema.shownText('Zażółć a\u{ad}b \u{2764}\u{fe0f} 😀'), 'Zażółć a\u{ad}b \u{2764}\u{fe0f} 😀');
    assert.equal(schema.shownText('a\u{2028}b\u{2065}c\ud800'), 'a\\u2028b\\u2065c\\ud800');
    assert.match(schema.HIDDEN_CHAR, /^\(\?!\\u\{ad\}\)\[\\p\{Cf\}/, 'one exported set, \\p{Cf} without the soft hyphen');
  });

  test('a columns array is read once; the checked copy is what the canonical document holds', () => {
    let reads = 0;
    const tracks = [];
    Object.defineProperty(tracks, 0, { enumerable: true, get: () => (++reads <= 2 ? 1 : 'url(//evil.example/a)') });
    const doc = smallMockup();
    root0(doc).children.push({ type: 'grid', style: { columns: tracks } });
    const v = validateMockup(doc);
    assert.equal(v.ok, true, JSON.stringify(v.errors));
    assert.equal(reads, 2, 'once for the size, once for the copy');
    const cols = v.mockup.screens[0].root.children[2].style.columns;
    assert.deepEqual(cols, [1]);
    assert.notEqual(cols, tracks);
    assert.equal(Object.getOwnPropertyDescriptor(cols, 0).value, 1, 'a plain value, no getter');
    const evil = [];
    Object.defineProperty(evil, 0, { enumerable: true, get: () => 'url(//evil.example/a)' });
    oneError((d) => { root0(d).children.push({ type: 'grid', style: { columns: evil } }); }, '/screens/0/root/children/2/style/columns', /got \["url\(\/\/evil.example\/a\)"\]/);
  });

  test('data nested too deeply is named as such; catalogSummary uses LIMITS.id; EXAMPLE is frozen at every level', () => {
    let deep = [];
    for (let i = 0; i < 100000; i++) deep = [deep];
    const doc = smallMockup();
    doc.extra = deep;
    assert.deepEqual(validateMockup(doc).errors, [{ path: '', message: 'the document is nested too deeply to read' }]);
    const circular = smallMockup();
    circular.self = circular;
    assert.deepEqual(validateMockup(circular).errors, [{ path: '', message: 'the document is not JSON data' }]);
    assert.ok(catalogSummary().rules.some((r) => r.includes(`at most ${LIMITS.id} characters`)));
    const frozen = (v) => !v || typeof v !== 'object' || (Object.isFrozen(v) && Object.values(v).every(frozen));
    assert.ok(frozen(EXAMPLE));
    assert.ok(frozen(catalogSummary().example));
    assert.ok(frozen(WIDTHS));
    assert.throws(() => { EXAMPLE.screens[0].root.children[0].title = 'x'; }, TypeError);
  });
});

describe('validateMockupText (one measure for writing and reading)', () => {
  const { validateMockupText, FILE_MAX_BYTES } = schema;
  const POLISH = 'Zażółć gęślą jaźń ąęłńóśźżć '.repeat(40).slice(0, LIMITS.text);

  /** A valid document with Polish UI text whose compact form is just under LIMITS.maxBytes. */
  function nearLimit() {
    const doc = { version: 1, title: 'Zamówienia', language: 'pl', screens: [] };
    const node = { type: 'text', text: POLISH };
    const per = JSON.stringify(node).length + 1;
    let room = LIMITS.maxBytes - JSON.stringify(doc).length - 200;
    for (let s = 0; s < LIMITS.screens && room > per; s++) {
      const screen = { id: `ekran-${s}`, title: 'Ekran', root: { type: 'stack', children: [] }, states: [{ id: 'default', kind: 'default' }] };
      room -= JSON.stringify(screen).length + 1;
      while (room > per && screen.root.children.length < 50) {
        screen.root.children.push({ ...node });
        room -= per;
      }
      doc.screens.push(screen);
    }
    doc.title = `Zamówienia ${'ż'.repeat(Math.max(0, Math.min(LIMITS.label - 11, LIMITS.maxBytes - JSON.stringify(doc).length - 1)))}`;
    return doc;
  }

  test('Polish text just under LIMITS.maxBytes, saved pretty-printed, parses and validates (round trip)', () => {
    const doc = nearLimit();
    const compact = JSON.stringify(doc).length;
    assert.ok(compact <= LIMITS.maxBytes && compact > LIMITS.maxBytes - 2000, `${compact}`);
    const text = JSON.stringify(doc, null, 2);
    const bytes = Buffer.byteLength(text, 'utf8');
    assert.ok(bytes > LIMITS.maxBytes, `the file (${bytes} bytes) is over the compact measure`);
    assert.ok(bytes <= FILE_MAX_BYTES, `${bytes}`);
    const v = validateMockupText(text);
    assert.equal(v.ok, true, JSON.stringify(v.errors));
    assert.deepEqual(v, validateMockup(doc));
    const again = validateMockupText(JSON.stringify(v.mockup, null, 2));
    assert.deepEqual(again.mockup, v.mockup);
    assert.equal(FILE_MAX_BYTES, 4 * LIMITS.maxBytes);
  });

  test('over the file cap (UTF-8 bytes) is refused before parsing; invalid JSON names only the position', () => {
    const over = validateMockupText(`{${' '.repeat(FILE_MAX_BYTES)}`);
    assert.deepEqual(over, { ok: false, errors: [{ path: '', message: `the file is ${FILE_MAX_BYTES + 1} bytes, at most ${FILE_MAX_BYTES}: fewer screens, states or components` }], errorCount: 1 });
    // Characters under the cap, bytes over it: the measure is UTF-8 bytes.
    const chars = Math.floor(FILE_MAX_BYTES / 2) + 1;
    const polish = `"${'ż'.repeat(chars)}"`;
    assert.ok(polish.length < FILE_MAX_BYTES);
    assert.match(validateMockupText(polish).errors[0].message, new RegExp(`^the file is ${2 * chars + 2} bytes`));
    const bad = validateMockupText('{"version": 1, "title": "<script>secret</script>", }');
    assert.equal(bad.ok, false);
    assert.match(bad.errors[0].message, /^the file is not valid JSON( \(at character \d+\))?$/);
    assert.doesNotMatch(bad.errors[0].message, /script|secret/);
    assert.deepEqual(validateMockupText(42).errors, [{ path: '', message: 'the file content must be text' }]);
    assert.equal(validateMockupText(JSON.stringify(smallMockup())).ok, true);
  });
});

describe('validateMockup: hostile keys, error count and time', () => {

  test('__proto__ / constructor / prototype keys are unknown keys everywhere and Object.prototype stays clean', () => {
    const text = JSON.stringify(smallMockup())
      .replace('"version":1', '"__proto__":{"polluted":1},"version":1')
      .replace('"maxWidth":400', '"maxWidth":400,"__proto__":{"polluted":2},"constructor":{"prototype":{"polluted":3}}')
      .replace('"replace":{', '"replace":{"__proto__":{"type":"text","text":"x"},"prototype":null,');
    const doc = JSON.parse(text);
    const result = validateMockup(doc);
    assert.equal(result.ok, false);
    const byPath = Object.fromEntries(result.errors.map((e) => [e.path, e.message]));
    assert.match(byPath['/__proto__'], /unknown key "__proto__" in the document/);
    assert.match(byPath['/screens/0/root/style/__proto__'], /unknown key "__proto__" in style/);
    assert.match(byPath['/screens/0/root/style/constructor'], /unknown key "constructor" in style/);
    assert.match(byPath['/screens/0/states/1/replace/__proto__'], /must be a component id/);
    assert.match(byPath['/screens/0/states/1/replace/prototype'], /not a component id/);
    assert.equal({}.polluted, undefined);
    assert.equal(Object.prototype.polluted, undefined);
  });

  test('at most 50 errors with the full count; quoted values and keys cut to 40 characters', () => {
    const doc = smallMockup();
    doc.screens[0].root.children = Array.from({ length: 120 }, (_, i) => ({ type: `bad-${'z'.repeat(60)}-${i}` }));
    const result = validateMockup(doc);
    assert.equal(result.errors.length, 50);
    assert.equal(result.errorCount, 120);
    const quoted = result.errors[0].message.match(/"([^"]*)"/)[1];
    assert.equal(quoted, `${`bad-${'z'.repeat(60)}`.slice(0, 40)}...`);
    const keyed = errorsOf((d) => { d['k'.repeat(500)] = 1; });
    assert.ok(keyed[0].path.length <= 41 && keyed[0].message.length < 200, JSON.stringify(keyed[0]));
    for (const e of result.errors) assert.ok(JSON.stringify(e).length < 400);
  });

  test('linear time: a 256 KiB document of small nodes; t(2n) / t(n) stays below 3 (with slack)', () => {
    const make = (count) => {
      const doc = smallMockup();
      doc.screens[0].root.children = Array.from({ length: count }, () => ({ type: 'text', text: 'a' }));
      return doc;
    };
    const per = JSON.stringify({ type: 'text', text: 'a' }).length + 1;
    const n = Math.floor((LIMITS.maxBytes - 1000) / per / 2);
    const time = (doc) => {
      let best = Infinity;
      for (let i = 0; i < 3; i++) {
        const start = process.hrtime.bigint();
        const result = validateMockup(doc);
        best = Math.min(best, Number(process.hrtime.bigint() - start) / 1e6);
        assert.equal(result.ok, false);
      }
      return best;
    };
    const small = make(n);
    const large = make(2 * n);
    assert.ok(JSON.stringify(large).length <= LIMITS.maxBytes);
    const t1 = time(small);
    const t2 = time(large);
    assert.ok(t2 < 3000, `${t2} ms`);
    assert.ok(t2 < 3 * t1 + 50, `t(n) ${t1} ms, t(2n) ${t2} ms`);
  });
});

describe('file names the tools accept', () => {
  const { isMockupPngName, isMockupPageName } = schema;

  test('every PNG name of a valid document passes; the page names of the generator pass', () => {
    const v = validateMockup(fullMockup());
    assert.equal(v.ok, true);
    assert.ok(v.shots.length > 4);
    for (const shot of v.shots) {
      assert.equal(shot.name, pngName(shot));
      assert.ok(isMockupPngName(shot.name), shot.name);
      assert.ok(isMockupPageName(`${shot.screen}--${shot.state}.html`), shot.name);
    }
    assert.ok(isMockupPageName('index.html'));
    const longest = 'a'.repeat(LIMITS.id);
    assert.ok(isMockupPngName(`mockup--${longest}--${longest}--mobile.png`), 'two ids of the longest length');
    assert.ok(isMockupPageName(`${longest}--${longest}.html`));
  });

  test('anything pngName / pageName cannot make from valid ids is refused: the ID_RE shape exactly, no "--" inside a segment', () => {
    const long = 'a'.repeat(LIMITS.id + 1);
    for (const n of [
      'mockup--a--b--tablet.png', 'mockup--a---b--desktop.png', 'mockup--a--b---desktop.png', 'mockup---a--b--desktop.png', 'mockup--a--b--c--desktop.png',
      'mockup--A--b--desktop.png', 'mockup--1a--b--desktop.png', 'mockup--a---b-c--desktop.png', 'mockup--a-b---c--desktop.png', 'mockup--a--b--desktop.PNG',
      'mockup--a--b--desktop.png.png', '../mockup--a--b--desktop.png', 'mockup--a/b--c--desktop.png', `mockup--${long}--b--desktop.png`, 'mockup--a--b--desktop.png\n',
      'mockup--a\u{200b}--b--desktop.png', '', 'x.png', undefined, null, 7, ['mockup--a--b--desktop.png'],
    ]) {
      assert.equal(isMockupPngName(n), false, JSON.stringify(n));
    }
    for (const n of ['index.htm', 'Index.html', 'a--b--c.html', 'a---b.html', '-a--b.html', 'a.html', `${long}--b.html`, 'a--b.html/x', 'a--b.html\n', undefined]) {
      assert.equal(isMockupPageName(n), false, JSON.stringify(n));
    }
    assert.equal(isMockupPngName(`mockup--${'a-'.repeat(5000)}a--b--desktop.png`), false, 'a very long name is refused by its length');
  });
});

describe('table to and table columns, catalog defaults', () => {
  const NA = { empty: 'r', loading: 'r', error: 'r' };
  /** smallMockup with a table (extra props) as root child 2, the screen marked notApplicable. */
  const withTable = (table) => (d) => {
    root0(d).children.push({ type: 'table', id: 'list', columns: ['A', 'B'], rows: [['1', '2']], ...table });
    screen0(d).notApplicable = NA;
  };
  const valid = (mutate) => {
    const doc = clone(smallMockup());
    mutate(doc);
    const result = validateMockup(doc);
    assert.equal(result.ok, true, JSON.stringify(result.errors));
    return result;
  };

  test('table.to: valid with and without a state (canonical form keeps it); unknown screen / state and bad shapes name the path', () => {
    const result = valid(withTable({ to: { screen: 'login', state: 'failed' } }));
    assert.deepEqual(result.mockup.screens[0].root.children[2].to, { screen: 'login', state: 'failed' });
    valid(withTable({ to: { screen: 'login' } }));
    oneError(withTable({ to: { screen: 'details' } }), '/screens/0/root/children/2/to/screen', /unknown screen "details"/);
    oneError(withTable({ to: { screen: 'login', state: 'gone' } }), '/screens/0/root/children/2/to/state', /unknown state "gone" of screen "login"/);
    oneError(withTable({ to: 'login--default.html' }), '/screens/0/root/children/2/to', /must be a link object/);
    oneError(withTable({ to: { screen: 'login', row: 1 } }), '/screens/0/root/children/2/to/row', /unknown key "row" in a link/);
    // Per-row links are not part of the format: a row stays an array of cell texts.
    oneError(withTable({ rows: [[{ label: '1', to: { screen: 'login' } }, '2']] }), '/screens/0/root/children/2/rows/0/0', /must be text/);
  });

  test('style.columns on a table: one track per column (plain, mobile, in a state replacement); a number only equal to the column count; selectable not counted', () => {
    valid(withTable({ style: { columns: ['2fr', '1fr'] } }));
    valid(withTable({ selectable: true, style: { columns: [200, 'auto'], mobile: { columns: ['1fr', 'auto'] } } }));
    valid(withTable({ style: { columns: 2, mobile: { columns: 2 } } }));
    valid(withTable({ style: { mobile: { columns: ['1fr', '1fr'] } } }));
    oneError(withTable({ style: { columns: ['2fr', '1fr', 'auto'] } }), '/screens/0/root/children/2/style/columns', /has 3 tracks, the table has 2 columns/);
    // the error says the checkbox column is not counted.
    oneError(withTable({ selectable: true, style: { columns: [36, '2fr', '1fr'] } }), '/screens/0/root/children/2/style/columns', /has 3 tracks, the table has 2 columns \(one track per column; the selectable checkbox column is not counted\)/);
    oneError(withTable({ style: { columns: ['2fr', '1fr'], mobile: { columns: ['1fr'] } } }), '/screens/0/root/children/2/style/mobile/columns', /has 1 track, the table has 2 columns/);
    oneError((d) => { withTable({ style: { columns: ['1fr', '1fr'] } })(d); root0(d).children[2].columns = ['Only']; root0(d).children[2].rows = [['x']]; }, '/screens/0/root/children/2/style/columns', /has 2 tracks, the table has 1 column \(/);
    oneError(withTable({ style: { columns: 3 } }), '/screens/0/root/children/2/style/columns', /is 3, the table has 2 columns \(a number means that many equal columns; the selectable checkbox column is not counted\)/);
    oneError(withTable({ style: { mobile: { columns: 1 } } }), '/screens/0/root/children/2/style/mobile/columns', /is 1, the table has 2 columns/);
    // In a state's replacement: the replacing table is checked the same way.
    oneError((d) => {
      withTable({})(d);
      screen0(d).states.push({ id: 'wide', kind: 'custom', replace: { list: { type: 'table', id: 'list', columns: ['A', 'B', 'C'], style: { columns: ['1fr', '1fr'] } } } });
    }, '/screens/0/states/2/replace/list/style/columns', /has 2 tracks, the table has 3 columns/);
    // Still only grid and table.
    for (const type of ['list', 'card', 'stack']) {
      const node = type === 'list' ? { type, items: [{ label: 'A' }] } : { type };
      oneError((d) => { root0(d).children.push({ ...node, style: { columns: 2 } }); screen0(d).notApplicable = NA; }, '/screens/0/root/children/2/style/columns', new RegExp(`only for grid, table, not ${type}`));
    }
    // Track values are checked as for grid first: a bad track is one error, no count error on top.
    oneError(withTable({ style: { columns: ['2fr', 'minmax(0,1fr)'] } }), '/screens/0/root/children/2/style/columns', /got \["2fr", "minmax\(0,1fr\)"\]/);
  });

  test('dimensions list a table\'s px / fr tracks (desktop and mobile) like a grid\'s', () => {
    const result = valid(withTable({ style: { columns: ['2fr', '1fr'], mobile: { columns: [120, 'auto'] } } }));
    assert.deepEqual(result.dimensions.screens[0].rows.filter((r) => r.node === 'list'), [
      { node: 'list', property: 'columns', value: '2fr 1fr' },
      { node: 'list', property: 'columns (mobile)', value: '120px auto' },
    ]);
  });

  test('catalog: table.to described like the button\'s, columns names the table, the row-link rule, defaults from DEFAULT_SIZES', () => {
    const summary = catalogSummary();
    assert.equal(summary.components.table.props.to, summary.components.button.props.to);
    assert.match(summary.style.columns, /on a table: its column widths, one track per column, not counting the selectable checkbox column \(it gets its own fixed track\)/);
    // desktop-only table tracks, as a grid's.
    assert.match(summary.style.columns, /below the breakpoint a table without style\.mobile\.columns uses its default layout, as a grid stacks/);
    assert.match(summary.style.columns, /\(grid, table only\)$/);
    assert.ok(summary.rules.includes("A table's `to` makes every row a link to that screen (list -> details)."));
    const { DEFAULT_SIZES } = schema;
    assert.ok(Object.isFrozen(DEFAULT_SIZES));
    assert.deepEqual(summary.defaults, {
      sidebar: `width ${DEFAULT_SIZES.sidebarWidth}px`,
      header: `min-height ${DEFAULT_SIZES.headerMinHeight}px`,
      modal: `width ${DEFAULT_SIZES.modalWidth}px (at most the screen width)`,
      grid: `columns of at least ${DEFAULT_SIZES.gridMinColumn}px, as many as fit (without style.columns)`,
      image: `min-height ${DEFAULT_SIZES.imageMinHeight}px`,
      alert: `toast max-width ${DEFAULT_SIZES.toastMaxWidth}px`,
    });
    assert.deepEqual({ ...DEFAULT_SIZES }, { sidebarWidth: 240, headerMinHeight: 56, modalWidth: 560, gridMinColumn: 200, imageMinHeight: 160, toastMaxWidth: 360 });
  });
});
