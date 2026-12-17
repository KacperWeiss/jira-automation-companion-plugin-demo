// The mockup HTML generator. Pure string
// building from a validated mockup.json, no I/O. Only our own markup: tag names, attribute names,
// classes and CSS come from this file; model text appears only escaped (every non-ASCII code point
// as &#x...;, so each file is pure ASCII); attribute values from the model are ids matching
// ID_RE; links point only between our own files; CSS comes from templates per style key and
// validated enum / number values, never from a model string. Each page starts with the CSP meta
// (mockup-csp.mjs) whose style hash covers the page's one <style>. No script, no form, no image.
import { validateMockup, BREAKPOINT, DEFAULT_SIZES, ID_RE, TOKENS, WIDTHS, pngName } from './mockup-schema.mjs';
import { styleHash, cspMeta } from './mockup-csp.mjs';

export { pngName };
const WIDTH_NAMES = Object.freeze(Object.keys(WIDTHS));

/** The page of one screen state (preview and render). */
export const pageName = (screen, state) => `${screen}--${state}.html`;
const PAGE_NAME_RE = /^(?:index|[a-z0-9-]+--[a-z0-9-]+)\.html$/;

/**
 * Text for HTML: & < > " ' as entities, every code point above U+007E as &#x...;, \n as <br>
 * (br: true) or a space; controls, C1 and lone surrogates as U+FFFD (the validator refuses them).
 * The noncharacters U+FFFE / U+FFFF and every code point ending in FFFE / FFFF become U+FFFD too:
 * they are not valid characters in a document.
 */
export function escapeText(value, { br = false } = {}) {
  let out = '';
  for (const ch of String(value)) {
    const cp = ch.codePointAt(0);
    if (ch === '&') out += '&amp;';
    else if (ch === '<') out += '&lt;';
    else if (ch === '>') out += '&gt;';
    else if (ch === '"') out += '&quot;';
    else if (ch === "'") out += '&#39;';
    else if (ch === '\n') out += br ? '<br>' : ' ';
    else if (ch === '\t') out += ' ';
    else if (cp < 0x20 || (cp >= 0x7f && cp <= 0x9f) || (cp >= 0xd800 && cp <= 0xdfff) || (cp & 0xffff) >= 0xfffe) out += '&#xfffd;';
    else if (cp > 0x7e) out += `&#x${cp.toString(16)};`;
    else out += ch;
  }
  return out;
}
const T = (s) => escapeText(s, { br: true });

export const DEFAULT_THEME = Object.freeze({ accent: '#2563eb', font: 'system', radius: 'm', breakpoint: BREAKPOINT.default });
const FONT_STACKS = Object.freeze({
  system: 'system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif',
  sans: 'Arial,Helvetica,sans-serif',
  serif: 'Georgia,"Times New Roman",serif',
  mono: 'Consolas,"Courier New",monospace',
});
const RADIUS = Object.freeze({ none: '0', s: '2px', m: '6px', l: '12px' });

/** The fixed mid-fi stylesheet: greys, one accent, a class per component and variant. */
export const BASE_CSS = [
  ':root{--c-accent:var(--accent);--c-text:#1f2328;--c-muted:#6b7280;--c-surface:#ffffff;--c-background:#f3f4f6;--c-border:#d1d5db;--c-danger:#c62828;--c-success:#2e7d32;--c-warning:#b26a00;',
  '--space-xs:4px;--space-s:8px;--space-m:16px;--space-l:24px;--space-xl:32px;--fs-s:12px;--fs-m:14px;--fs-l:18px;--fs-xl:24px}',
  '*{box-sizing:border-box}',
  'html,body{margin:0}',
  'body{font-family:var(--font);font-size:var(--fs-m);line-height:1.45;color:var(--c-text);background:var(--c-background)}',
  'a.to{color:inherit;text-decoration:none}',
  '.mk-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;padding:8px 16px;background:#24292f;color:#ffffff;font:13px/1.4 system-ui,sans-serif}',
  '.mk-bar a{color:#c8dcff}',
  '.mk-bar .is-current{color:#ffffff;font-weight:700;text-decoration:none}',
  '.mk-states{display:flex;flex-wrap:wrap;gap:4px 12px}',
  '.mk-title{font-weight:700}',
  '.mk-frame{padding:16px}',
  '.mk-screen{position:relative;overflow:hidden;background:var(--c-surface)}',
  '.mk-preview .mk-screen{min-height:600px;border:1px solid var(--c-border)}',
  '.mk-render .mk-screen{min-height:100vh}',
  '.mk-dims{margin:0 16px 16px;font:13px/1.4 system-ui,sans-serif}',
  '.mk-dims table,.mk-index table{border-collapse:collapse;margin-top:8px;background:#ffffff}',
  '.mk-dims th,.mk-dims td,.mk-index th,.mk-index td{padding:4px 10px;border:1px solid var(--c-border);text-align:left}',
  '.mk-index{max-width:960px;margin:0 auto;padding:24px}',
  '.mk-index ul{padding-left:20px}',
  '.mk-note{color:var(--c-muted)}',
  '.c-title{font-weight:700;font-size:var(--fs-l)}',
  `.c-header{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-m);min-height:${DEFAULT_SIZES.headerMinHeight}px;padding:var(--space-s) var(--space-l);background:var(--c-surface);border-bottom:1px solid var(--c-border)}`,
  `.c-sidebar{display:flex;flex-direction:column;gap:var(--space-s);flex:none;width:${DEFAULT_SIZES.sidebarWidth}px;padding:var(--space-m);background:var(--c-background);border-right:1px solid var(--c-border)}`,
  '.c-section{display:flex;flex-direction:column;gap:var(--space-m);flex:1;padding:var(--space-l)}',
  '.c-card{display:flex;flex-direction:column;gap:var(--space-s);padding:var(--space-m);background:var(--c-surface);border:1px solid var(--c-border);border-radius:var(--radius)}',
  '.c-modal-backdrop{position:absolute;top:0;right:0;bottom:0;left:0;z-index:3;display:flex;align-items:center;justify-content:center;padding:var(--space-l);background:rgba(15,23,42,.45)}',
  `.c-modal{display:flex;flex-direction:column;gap:var(--space-m);width:${DEFAULT_SIZES.modalWidth}px;max-width:100%;padding:var(--space-l);background:var(--c-surface);border-radius:var(--radius);box-shadow:0 10px 30px rgba(0,0,0,.25)}`,
  `.c-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(${DEFAULT_SIZES.gridMinColumn}px,1fr));gap:var(--space-m)}`,
  '.c-stack{display:flex;flex-direction:column;gap:var(--space-m)}',
  '.c-nav ul,.c-tabs ul,.c-breadcrumbs ul{display:flex;flex-wrap:wrap;margin:0;padding:0;list-style:none}',
  '.c-nav ul{gap:var(--space-xs)}',
  '.c-sidebar .c-nav ul{flex-direction:column}',
  '.c-nav li>*{display:block;padding:6px 10px;border-radius:var(--radius);color:var(--c-text);text-decoration:none}',
  '.c-nav .is-active>*{background:var(--c-accent);color:#ffffff}',
  '.c-tabs ul{gap:var(--space-xs);border-bottom:1px solid var(--c-border)}',
  '.c-tabs li>*{display:block;padding:8px 14px;color:var(--c-muted);text-decoration:none;border-bottom:2px solid transparent}',
  '.c-tabs .is-active>*{color:var(--c-text);font-weight:700;border-bottom-color:var(--c-accent)}',
  '.c-breadcrumbs ul{color:var(--c-muted);font-size:var(--fs-s)}',
  '.c-breadcrumbs li+li::before{content:"/";margin:0 6px}',
  '.c-breadcrumbs a{color:var(--c-accent)}',
  '.c-heading{margin:0;font-weight:700}',
  'h1.c-heading{font-size:var(--fs-xl)}',
  'h2.c-heading{font-size:20px}',
  'h3.c-heading{font-size:var(--fs-l)}',
  '.c-text{margin:0}',
  '.c-text.v-muted{color:var(--c-muted)}',
  '.c-text.v-small{font-size:var(--fs-s)}',
  '.c-text.v-code{font-family:Consolas,"Courier New",monospace;padding:2px 6px;background:var(--c-background);border-radius:4px}',
  '.c-field{display:flex;flex-direction:column;gap:4px}',
  '.c-label{font-size:var(--fs-s);font-weight:700}',
  '.c-req{margin-left:2px;color:var(--c-danger)}',
  '.c-control{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:36px;padding:6px 10px;background:var(--c-surface);border:1px solid var(--c-border);border-radius:var(--radius)}',
  '.c-control.v-textarea{align-items:flex-start;min-height:88px}',
  '.c-control.is-disabled{background:var(--c-background);color:var(--c-muted)}',
  '.c-control.is-error{border-color:var(--c-danger)}',
  '.c-placeholder{color:var(--c-muted)}',
  '.c-caret{flex:none;width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid var(--c-muted)}',
  '.c-field-error{color:var(--c-danger);font-size:var(--fs-s)}',
  '.c-choice{display:inline-flex;align-items:center;gap:8px}',
  '.c-box{display:inline-block;flex:none;width:16px;height:16px;background:var(--c-surface);border:1px solid var(--c-border);border-radius:3px;vertical-align:middle}',
  '.c-choice.v-radio .c-box{border-radius:50%}',
  '.c-choice.is-checked .c-box{background:var(--c-accent);border-color:var(--c-accent)}',
  '.c-choice.v-switch .c-box{position:relative;width:32px;border-radius:9px}',
  '.c-choice.v-switch .c-box::after{content:"";position:absolute;top:2px;left:2px;width:10px;height:10px;border-radius:50%;background:var(--c-muted)}',
  '.c-choice.v-switch.is-checked .c-box::after{left:18px;background:#ffffff}',
  '.c-button{display:inline-flex;align-items:center;justify-content:center;align-self:flex-start;min-height:36px;padding:6px 16px;background:var(--c-accent);color:#ffffff;font-weight:700;white-space:nowrap;text-decoration:none;border:1px solid var(--c-accent);border-radius:var(--radius)}',
  '.c-button.v-secondary{background:var(--c-surface);color:var(--c-text);border-color:var(--c-border)}',
  '.c-button.v-primary,.c-button.v-danger{color:#ffffff}',
  '.c-button.v-danger{background:var(--c-danger);border-color:var(--c-danger)}',
  '.c-button.v-link{padding:6px 4px;background:transparent;color:var(--c-accent);border-color:transparent}',
  '.c-button.is-disabled{opacity:.45}',
  '.c-header .c-button{align-self:center}',
  '.c-table{width:100%;border-collapse:collapse;background:var(--c-surface)}',
  '.c-table th,.c-table td{padding:8px 12px;text-align:left;border-bottom:1px solid var(--c-border)}',
  '.c-table th{color:var(--c-muted);font-size:var(--fs-s);background:var(--c-background)}',
  '.c-table .c-sel{width:36px}',
  '.c-list{margin:0;padding:0;list-style:none;background:var(--c-surface);border:1px solid var(--c-border);border-radius:var(--radius)}',
  '.c-list li{display:flex;justify-content:space-between;gap:var(--space-m);padding:10px 14px}',
  '.c-list li+li{border-top:1px solid var(--c-border)}',
  '.c-list li>a.to{display:flex;flex:1;justify-content:space-between;gap:var(--space-m)}',
  '.c-meta{color:var(--c-muted);font-size:var(--fs-s)}',
  '.c-badge{display:inline-block;align-self:flex-start;padding:2px 8px;font-size:var(--fs-s);font-weight:700;background:var(--c-background);color:var(--c-text);border:1px solid var(--c-border);border-radius:999px}',
  '.c-badge.t-accent{background:var(--c-accent);color:#ffffff;border-color:var(--c-accent)}',
  '.c-badge.t-success{background:var(--c-success);color:#ffffff;border-color:var(--c-success)}',
  '.c-badge.t-warning{background:var(--c-warning);color:#ffffff;border-color:var(--c-warning)}',
  '.c-badge.t-danger{background:var(--c-danger);color:#ffffff;border-color:var(--c-danger)}',
  '.c-empty,.c-error{display:flex;flex-direction:column;align-items:center;gap:var(--space-s);padding:var(--space-xl);text-align:center;background:var(--c-surface);border:1px dashed var(--c-border);border-radius:var(--radius)}',
  '.c-error{border-color:var(--c-danger)}',
  '.c-state-icon{width:48px;height:48px;background:var(--c-background);border:2px solid var(--c-border);border-radius:50%}',
  '.c-error .c-state-icon{border-color:var(--c-danger)}',
  '.c-empty .c-button,.c-error .c-button{align-self:center}',
  '.c-loading{display:flex;flex-direction:column;gap:10px;padding:var(--space-m)}',
  '.c-loading.v-spinner{align-items:center}',
  '.c-spinner{width:32px;height:32px;border:3px solid var(--c-border);border-top-color:var(--c-accent);border-radius:50%}',
  '.c-skeleton-line{height:14px;background:#e5e7eb;border-radius:4px}',
  '.c-skeleton-line:last-child{width:60%}',
  '.c-alert{padding:10px 14px;background:var(--c-surface);border:1px solid var(--c-border);border-left-width:4px;border-radius:var(--radius)}',
  '.c-alert.t-info{border-left-color:var(--c-accent)}',
  '.c-alert.t-success{border-left-color:var(--c-success)}',
  '.c-alert.t-warning{border-left-color:var(--c-warning)}',
  '.c-alert.t-danger{border-left-color:var(--c-danger)}',
  `.c-alert.is-toast{position:absolute;right:var(--space-l);bottom:var(--space-l);z-index:4;max-width:${DEFAULT_SIZES.toastMaxWidth}px;box-shadow:0 6px 20px rgba(0,0,0,.2)}`,
  `.c-image{display:flex;align-items:flex-end;justify-content:center;min-height:${DEFAULT_SIZES.imageMinHeight}px;padding:8px;border:1px solid var(--c-border);background-color:var(--c-background);`,
  'background-image:linear-gradient(to top right,transparent calc(50% - 1px),var(--c-border) 50%,transparent calc(50% + 1px)),linear-gradient(to top left,transparent calc(50% - 1px),var(--c-border) 50%,transparent calc(50% + 1px))}',
  '.c-image-caption{padding:2px 8px;color:var(--c-muted);font-size:var(--fs-s);background:var(--c-surface)}',
].join('');

/** Below the breakpoint: grids and sidebar layouts stack; style.mobile rules (!important, id) still win. */
const MOBILE_CSS = [
  '.c-grid{grid-template-columns:minmax(0,1fr)!important}',
  '.c-grid>*{grid-column:auto!important}',
  '.has-sidebar{flex-direction:column!important}',
  '.has-sidebar>.c-sidebar{width:auto!important;min-width:0!important;max-width:none!important;border-right:0!important;border-bottom:1px solid var(--c-border)}',
].join('');

// fixed rules a page carries only when one of its tables uses them, so
// every page without them stays byte for byte as before. Selectors are fixed classes, never ids.
/**
 * A table with style.columns: a grid whose header, body and rows are subgrids (aligned tracks); its
 * cells break long words instead of overflowing a track and are vertically centred
 * as in a plain table.
 */
const tableGridCss = (cls) => `.c-table.${cls}{display:grid}.c-table.${cls}>thead,.c-table.${cls}>tbody,.c-table.${cls}>thead>tr,.c-table.${cls}>tbody>tr{display:grid;grid-column:1/-1;grid-template-columns:subgrid}` +
  `.c-table.${cls} th,.c-table.${cls} td{overflow-wrap:anywhere;align-content:center}`;
/** Per marker class: [CSS for all widths, CSS below the breakpoint], in emission order. */
const TABLE_CSS = Object.freeze({
  'has-cols': [tableGridCss('has-cols'), ''],
  // style.columns without style.mobile.columns - desktop-only tracks (as a grid's): below
  // the breakpoint the table goes back to the default table layout.
  'has-cols-d': [
    '',
    '.c-table.has-cols-d{display:table}.c-table.has-cols-d>thead{display:table-header-group}.c-table.has-cols-d>tbody{display:table-row-group}' +
      '.c-table.has-cols-d>thead>tr,.c-table.has-cols-d>tbody>tr{display:table-row}' +
      '.c-table.has-cols-d th,.c-table.has-cols-d td{overflow-wrap:normal;align-content:normal}',
  ],
  // Only style.mobile.columns: a grid only below the breakpoint.
  'has-cols-m': ['', tableGridCss('has-cols-m')],
  // A table with to: every data cell is a link filling its cell; the first column in the accent colour.
  'has-row-link': [
    '.c-table td>.c-row-link{display:block;min-height:calc(1.45em + 16px);margin:-8px -12px;padding:8px 12px}' +
      '.c-table .c-row-key{color:var(--c-accent);font-weight:700}' +
      '.c-table.has-row-link>tbody>tr:hover>td{background:var(--c-background)}',
    '',
  ],
});
/** The checkbox column of a selectable table with style.columns: its own fixed track first. */
const SELECT_TRACK = '36px ';

// --- style templates (no string from the model reaches CSS) ----------------------

const FLEX = Object.freeze({ start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch', between: 'space-between', around: 'space-around' });
const length = (v) => (typeof v === 'number' ? `${v}px` : v === 'fill' ? '100%' : v);
const space = (v) => (typeof v === 'number' ? `${v}px` : v === 'none' ? '0' : `var(--space-${v})`);
const color = (v) => (v.startsWith('#') ? v : `var(--c-${v})`);
const track = (t) => (typeof t === 'number' ? `${t}px` : t);
/** In emission order (border before borderColor, so the colour is not reset). */
const TEMPLATES = Object.freeze({
  width: (v) => `width:${length(v)}`,
  minWidth: (v) => `min-width:${length(v)}`,
  maxWidth: (v) => `max-width:${length(v)}`,
  height: (v) => `height:${length(v)}`,
  minHeight: (v) => `min-height:${length(v)}`,
  padding: (v) => `padding:${space(v)}`,
  margin: (v) => `margin:${space(v)}`,
  gap: (v) => `gap:${space(v)}`,
  columns: (v, lead) => `grid-template-columns:${lead}${typeof v === 'number' ? `repeat(${v},minmax(0,1fr))` : v.map(track).join(' ')}`,
  direction: (v) => `flex-direction:${v}`,
  wrap: (v) => `flex-wrap:${v ? 'wrap' : 'nowrap'}`,
  justify: (v) => `justify-content:${FLEX[v]}`,
  alignItems: (v) => `align-items:${FLEX[v]}`,
  align: (v) => `align-self:${FLEX[v]}`,
  span: (v) => `grid-column:span ${v}`,
  textAlign: (v) => `text-align:${v}`,
  fontSize: (v) => `font-size:${typeof v === 'number' ? `${v}px` : `var(--fs-${v})`}`,
  fontWeight: (v) => `font-weight:${v === 'bold' ? 700 : 400}`,
  color: (v) => `color:${color(v)}`,
  background: (v) => `background:${color(v)}`,
  border: (v) => (v === 'none' ? 'border:none' : `border:${v === 'thin' ? 1 : 2}px solid var(--c-border)`),
  borderColor: (v) => `border-color:${color(v)}`,
  radius: (v) => `border-radius:${typeof v === 'number' ? `${v}px` : RADIUS[v]}`,
  aspectRatio: (v) => `aspect-ratio:${v.replace(':', '/')}`,
});
// A second fence after the validator: per CSS property, exactly the values its
// template can produce - no url(, //, \, @ or quotes can pass whatever reaches a template.
const PX = '(?:0|[1-9][0-9]{0,3})px';
const TRACK = `(?:${PX}|(?:[1-9]|1[0-2])fr|auto)`;
const LENGTH_VALUE = new RegExp(`^(?:${PX}|(?:100|[1-9]?[0-9])%|auto)$`);
const SPACE_VALUE = new RegExp(`^(?:${PX}|0|var\\(--space-(?:${TOKENS.space.filter((t) => t !== 'none').join('|')})\\))$`);
const FLEX_VALUE = /^(?:flex-start|center|flex-end|stretch|space-between|space-around)$/;
/** grid-template-columns: the repeat form or 1-max tracks. */
const columnsValue = (max) => new RegExp(`^(?:repeat\\((?:[1-9]|1[0-2]),minmax\\(0,1fr\\)\\)|${TRACK}(?: ${TRACK}){0,${max - 1}})$`);
// a selectable table's value is SELECT_TRACK + this (at most 12 tracks with the lead);
// only declarations() with that lead strips it, so no other value may start with an extra 36px track.
const LEAD_COLUMNS_VALUE = columnsValue(11);
const COLOR_VALUE = new RegExp(`^(?:#[0-9a-f]{3}|#[0-9a-f]{6}|var\\(--c-(?:${TOKENS.color.join('|')})\\))$`);
const DECLARATION_VALUES = Object.freeze({
  width: LENGTH_VALUE,
  'min-width': LENGTH_VALUE,
  'max-width': LENGTH_VALUE,
  height: LENGTH_VALUE,
  'min-height': LENGTH_VALUE,
  padding: SPACE_VALUE,
  margin: SPACE_VALUE,
  gap: SPACE_VALUE,
  'grid-template-columns': columnsValue(12),
  'flex-direction': /^(?:row|column)$/,
  'flex-wrap': /^(?:wrap|nowrap)$/,
  'justify-content': FLEX_VALUE,
  'align-items': FLEX_VALUE,
  'align-self': FLEX_VALUE,
  'grid-column': /^span (?:[1-9]|1[0-2])$/,
  'text-align': /^(?:left|center|right)$/,
  'font-size': new RegExp(`^(?:${PX}|var\\(--fs-(?:${TOKENS.fontSize.join('|')})\\))$`),
  'font-weight': /^(?:400|700)$/,
  color: COLOR_VALUE,
  background: COLOR_VALUE,
  border: /^(?:none|[12]px solid var\(--c-border\))$/,
  'border-color': COLOR_VALUE,
  'border-radius': new RegExp(`^(?:${PX}|0)$`),
  'aspect-ratio': /^[1-9][0-9]?\/[1-9][0-9]?$/,
});

/** lead: '' or SELECT_TRACK, put before the columns tracks of a selectable table. */
function declarations(style, lead = '') {
  if (lead !== '' && lead !== SELECT_TRACK) throw new Error('unexpected columns lead');
  const out = [];
  for (const [key, template] of Object.entries(TEMPLATES)) {
    if (!Object.hasOwn(style, key)) continue;
    const d = template(style[key], lead);
    const colon = typeof d === 'string' ? d.indexOf(':') : -1;
    const property = colon > 0 ? d.slice(0, colon) : '';
    let value = d.slice(colon + 1);
    let fence = DECLARATION_VALUES[property];
    if (property === 'grid-template-columns' && lead) {
      value = value.startsWith(lead) ? value.slice(lead.length) : '';
      fence = LEAD_COLUMNS_VALUE;
    }
    if (!Object.hasOwn(DECLARATION_VALUES, property) || !fence.test(value)) {
      throw new Error(`unexpected CSS for style key ${key}`);
    }
    out.push(d);
  }
  return out;
}

// --- page chrome text --------------------------------------------------------------------

/** Page chrome per language (other languages fall back to en); kinds: STATE_KINDS, widths: WIDTHS. */
export const UI = Object.freeze({
  en: Object.freeze({
    all: 'All screens', note: 'Mockups - not a final design', dims: 'Explicit dimensions', noDims: 'No explicit dimensions.',
    element: 'Element', property: 'Property', value: 'Value', state: 'State',
    widths: Object.freeze({ desktop: 'desktop', mobile: 'mobile' }),
    kinds: Object.freeze({ default: 'default', empty: 'empty', loading: 'loading', error: 'error', custom: 'custom' }),
  }),
  pl: Object.freeze({
    all: 'Wszystkie ekrany', note: 'Makiety - nie ostateczny projekt', dims: 'Jawne wymiary', noDims: 'Brak jawnych wymiarów.',
    element: 'Element', property: 'Właściwość', value: 'Wartość', state: 'Stan',
    widths: Object.freeze({ desktop: 'desktop', mobile: 'mobile' }),
    kinds: Object.freeze({ default: 'domyślny', empty: 'pusty', loading: 'ładowanie', error: 'błąd', custom: 'własny' }),
  }),
});

// --- validated input ---------------------------------------------------------------------

function validated(mockup) {
  const v = validateMockup(mockup);
  if (!v.ok) throw new Error(`mockup.json is not valid (${v.errorCount} errors; first: ${v.errors[0].path} ${v.errors[0].message})`);
  return v;
}

function viewOf(v) {
  const targets = new Map(v.mockup.screens.map((s) => [s.id, s.states[0].id]));
  return { v, targets, rules: [], mobile: [], auto: 0, tableCss: new Set(), ui: UI[v.mockup.language] ?? UI.en };
}

function href(view, to) {
  const name = pageName(to.screen, to.state ?? view.targets.get(to.screen));
  if (!PAGE_NAME_RE.test(name)) throw new Error('unexpected link target');
  return name;
}

const CLASS_RE = /^[a-z0-9 -]+$/;

/** The id / class attributes of a node; its style becomes CSS rules for its id (lead: see declarations). */
function attrs(view, node, cls, lead = '') {
  if (!CLASS_RE.test(cls)) throw new Error('unexpected class');
  let id = '';
  if (node.id !== undefined) {
    if (!ID_RE.test(node.id)) throw new Error('unexpected id');
    id = `n-${node.id}`;
  } else if (node.style) id = `x${++view.auto}`;
  if (node.style) {
    const { mobile, ...base } = node.style;
    const d = declarations(base, lead);
    if (d.length) view.rules.push(`#${id}{${d.join(';')}}`);
    if (mobile) {
      const m = declarations(mobile, lead);
      if (m.length) view.mobile.push(`#${id}{${m.map((x) => `${x}!important`).join(';')}}`);
    }
  }
  return `${id ? ` id="${id}"` : ''} class="${cls}"`;
}

const classes = (...list) => list.filter(Boolean).join(' ');
const titleOf = (node) => (node.title !== undefined ? `<div class="c-title">${T(node.title)}</div>` : '');

function itemsHtml(view, node) {
  return `<ul>${node.items.map((item, i) => {
    const current = node.active === i ? ' aria-current="page"' : '';
    const inner = item.to ? `<a class="to" href="${href(view, item.to)}"${current}>${T(item.label)}</a>` : `<span${current}>${T(item.label)}</span>`;
    return `<li${node.active === i ? ' class="is-active"' : ''}>${inner}</li>`;
  }).join('')}</ul>`;
}

function fieldHtml(view, node, kind) {
  const label = node.label !== undefined ? `<div class="c-label">${T(node.label)}${node.required ? '<span class="c-req">*</span>' : ''}</div>` : '';
  const shown = node.value ?? (kind === 'select' && node.placeholder === undefined ? node.options?.[0] : undefined);
  const content = shown !== undefined ? `<span class="c-value">${T(shown)}</span>` : node.placeholder !== undefined ? `<span class="c-placeholder">${T(node.placeholder)}</span>` : '<span class="c-value"></span>';
  const caret = kind === 'select' ? '<span class="c-caret"></span>' : '';
  const control = classes('c-control', `v-${kind}`, node.disabled && 'is-disabled', node.error !== undefined && 'is-error');
  const error = node.error !== undefined ? `<div class="c-field-error">${T(node.error)}</div>` : '';
  return `<div${attrs(view, node, 'c-field')}>${label}<div class="${control}">${content}${caret}</div>${error}</div>`;
}

function stateBlockHtml(view, node, cls) {
  return `<div${attrs(view, node, cls)}><div class="c-state-icon"></div>${titleOf(node)}` +
    `${node.text !== undefined ? `<p class="c-text v-muted">${T(node.text)}</p>` : ''}` +
    `${node.action !== undefined ? `<span class="c-button v-secondary">${T(node.action)}</span>` : ''}</div>`;
}

/** One component; shown(child) is the child as the state shows it (its replacement, or null when removed). */
function nodeHtml(view, node, shown) {
  const children = (node.children ?? []).map(shown).filter(Boolean);
  const kids = () => children.map((c) => nodeHtml(view, c, shown)).join('');
  // From the children as this state shows them.
  const sidebar = children.some((c) => c.type === 'sidebar') ? 'has-sidebar' : '';
  switch (node.type) {
    case 'header':
      return `<header${attrs(view, node, classes('c-header', sidebar))}>${titleOf(node)}${kids()}</header>`;
    case 'sidebar':
      return `<aside${attrs(view, node, classes('c-sidebar', sidebar))}>${titleOf(node)}${kids()}</aside>`;
    case 'section':
      return `<section${attrs(view, node, classes('c-section', sidebar))}>${titleOf(node)}${kids()}</section>`;
    case 'card':
      return `<div${attrs(view, node, classes('c-card', sidebar))}>${titleOf(node)}${kids()}</div>`;
    case 'modal':
      return `<div class="c-modal-backdrop"><div${attrs(view, node, classes('c-modal', sidebar))} role="dialog">${titleOf(node)}${kids()}</div></div>`;
    case 'grid':
      return `<div${attrs(view, node, classes('c-grid', sidebar))}>${kids()}</div>`;
    case 'stack':
      return `<div${attrs(view, node, classes('c-stack', sidebar))}>${kids()}</div>`;
    case 'nav':
      return `<nav${attrs(view, node, 'c-nav')}>${itemsHtml(view, node)}</nav>`;
    case 'tabs':
      return `<div${attrs(view, node, 'c-tabs')} role="tablist">${itemsHtml(view, node)}</div>`;
    case 'breadcrumbs':
      return `<nav${attrs(view, node, 'c-breadcrumbs')}>${itemsHtml(view, node)}</nav>`;
    case 'heading': {
      const level = node.level ?? 2;
      return `<h${level}${attrs(view, node, 'c-heading')}>${T(node.text)}</h${level}>`;
    }
    case 'text':
      return `<p${attrs(view, node, `c-text v-${node.variant ?? 'body'}`)}>${T(node.text)}</p>`;
    case 'input':
    case 'textarea':
    case 'select':
      return fieldHtml(view, node, node.type);
    case 'choice':
      return `<div${attrs(view, node, classes('c-choice', `v-${node.variant ?? 'checkbox'}`, node.checked && 'is-checked'))}><span class="c-box"></span><span>${T(node.label)}</span></div>`;
    case 'button': {
      const cls = classes('c-button', `v-${node.variant ?? 'primary'}`, node.disabled && 'is-disabled');
      return node.to
        ? `<a${attrs(view, node, `${cls} to`)} href="${href(view, node.to)}">${T(node.label)}</a>`
        : `<span${attrs(view, node, cls)}>${T(node.label)}</span>`;
    }
    case 'table': {
      // style.columns -> a grid table (has-cols, or has-cols-m with only style.mobile.columns);
      // to -> every data cell links to one page. Without both the markup is as before.
      // style.columns without style.mobile.columns also has-cols-d (default layout below the breakpoint).
      const mobileCols = node.style?.mobile?.columns !== undefined;
      const grid = node.style?.columns !== undefined ? (mobileCols ? 'has-cols' : 'has-cols has-cols-d') : mobileCols ? 'has-cols-m' : '';
      const link = node.to ? href(view, node.to) : undefined;
      for (const cls of grid.split(' ')) if (cls) view.tableCss.add(cls);
      if (link) view.tableCss.add('has-row-link');
      const box = (tag) => (node.selectable ? `<${tag} class="c-sel"><span class="c-box"></span></${tag}>` : '');
      const cell = (text, i) => (link ? `<td><a class="${i === 0 ? 'to c-row-link c-row-key' : 'to c-row-link'}" href="${link}">${T(text)}</a></td>` : `<td>${T(text)}</td>`);
      const head = `<tr>${box('th')}${node.columns.map((c) => `<th>${T(c)}</th>`).join('')}</tr>`;
      const rows = (node.rows ?? []).map((row) => `<tr>${box('td')}${node.columns.map((_, i) => cell(row[i] ?? '', i)).join('')}</tr>`).join('');
      const cls = classes('c-table', grid, link && 'has-row-link');
      return `<table${attrs(view, node, cls, node.selectable ? SELECT_TRACK : '')}><thead>${head}</thead><tbody>${rows}</tbody></table>`;
    }
    case 'list':
      return `<ul${attrs(view, node, 'c-list')}>${node.items.map((item) => {
        const inner = `<span>${T(item.label)}</span>${item.meta !== undefined ? `<span class="c-meta">${T(item.meta)}</span>` : ''}`;
        return `<li>${item.to ? `<a class="to" href="${href(view, item.to)}">${inner}</a>` : inner}</li>`;
      }).join('')}</ul>`;
    case 'badge':
      return `<span${attrs(view, node, `c-badge t-${node.tone ?? 'neutral'}`)}>${T(node.label)}</span>`;
    case 'empty':
      return stateBlockHtml(view, node, 'c-empty');
    case 'error':
      return stateBlockHtml(view, node, 'c-error');
    case 'loading':
      if (node.variant === 'skeleton') return `<div${attrs(view, node, 'c-loading v-skeleton')}>${'<div class="c-skeleton-line"></div>'.repeat(node.lines ?? 3)}</div>`;
      return `<div${attrs(view, node, 'c-loading v-spinner')}><div class="c-spinner"></div></div>`;
    case 'alert':
      return `<div${attrs(view, node, classes('c-alert', `t-${node.tone ?? 'info'}`, node.toast && 'is-toast'))} role="alert">${T(node.text)}</div>`;
    case 'image':
      return `<div${attrs(view, node, 'c-image')}>${node.label !== undefined ? `<span class="c-image-caption">${T(node.label)}</span>` : ''}</div>`;
    default:
      throw new Error('unknown component type');
  }
}

/** The screen in one state: the root with the state's replacements (node id -> node / null). */
function screenHtml(view, screen, state) {
  const replace = state.replace ?? {};
  // Applied once per position: a replacement itself is not looked up again.
  const shown = (node) => (node.id !== undefined && Object.hasOwn(replace, node.id) ? replace[node.id] : node);
  const root = shown(screen.root);
  return root ? nodeHtml(view, root, shown) : '';
}

function pageCss(view) {
  const theme = { ...DEFAULT_THEME, ...view.v.mockup.theme };
  const vars = `:root{--accent:${theme.accent};--font:${FONT_STACKS[theme.font]};--radius:${RADIUS[theme.radius]}}`;
  const used = Object.keys(TABLE_CSS).filter((cls) => view.tableCss.has(cls));
  const tables = used.map((cls) => TABLE_CSS[cls][0]).join('');
  const tablesMobile = used.map((cls) => TABLE_CSS[cls][1]).join('');
  return `${BASE_CSS}${vars}${tables}${view.rules.join('')}@media (max-width:${theme.breakpoint - 1}px){${MOBILE_CSS}${tablesMobile}${view.mobile.join('')}}`;
}

function documentHtml(view, title, bodyClass, body) {
  const css = pageCss(view);
  const lang = view.v.mockup.language;
  return `<!doctype html>${cspMeta(styleHash(css))}<html lang="${lang}"><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeText(title)}</title>` +
    `<style>${css}</style><body class="${bodyClass}">${body}</body></html>`;
}

function dimensionsHtml(view, rows) {
  const { ui } = view;
  if (!rows.length) return `<p class="mk-note">${T(ui.noDims)}</p>`;
  const withState = rows.some((r) => r.state !== undefined);
  const head = `<tr><th>${T(ui.element)}</th><th>${T(ui.property)}</th><th>${T(ui.value)}</th>${withState ? `<th>${T(ui.state)}</th>` : ''}</tr>`;
  const body = rows.map((r) => `<tr><td>${T(r.node)}</td><td>${T(r.property)}</td><td>${T(r.value)}</td>${withState ? `<td>${T(r.state ?? '')}</td>` : ''}</tr>`).join('');
  return `<table><thead>${head}</thead><tbody>${body}</tbody></table>`;
}

const dimensionsBlock = (view, rows) => `<details open><summary>${T(view.ui.dims)} (${rows.length})</summary>${dimensionsHtml(view, rows)}</details>`;

/** The rows shown for one screen: the page rows (breakpoint), then the screen's own rows. */
export function screenDimensions(dimensions, screenId) {
  return [...dimensions.page, ...(dimensions.screens.find((s) => s.screen === screenId)?.rows ?? [])];
}

function pageHtml(v, screen, state, mode) {
  if (mode !== 'preview' && mode !== 'render') throw new Error(`mode must be preview or render (got ${String(mode).slice(0, 20)})`);
  const view = viewOf(v);
  const main = `<main class="mk-screen">${screenHtml(view, screen, state)}</main>`;
  const title = `${v.mockup.title} - ${screen.title} - ${state.title ?? state.id}`;
  if (mode === 'render') return documentHtml(view, title, 'mk-render', main);
  const links = screen.states.map((s) => {
    const name = pageName(screen.id, s.id);
    return s.id === state.id ? `<a class="is-current" href="${name}" aria-current="page">${T(s.title ?? s.id)}</a>` : `<a href="${name}">${T(s.title ?? s.id)}</a>`;
  }).join('');
  const bar = `<div class="mk-bar"><a href="index.html">${T(view.ui.all)}</a><span class="mk-title">${T(screen.title)}</span><span class="mk-states">${links}</span></div>`;
  const dims = `<div class="mk-dims">${dimensionsBlock(view, screenDimensions(v.dimensions, screen.id))}</div>`;
  return documentHtml(view, title, 'mk-preview', `${bar}<div class="mk-frame">${main}</div>${dims}`);
}

function find(v, screenId, stateId) {
  const screen = v.mockup.screens.find((s) => s.id === screenId);
  const state = screen?.states.find((s) => s.id === stateId);
  if (!state) throw new Error('unknown screen or state');
  return { screen, state };
}

/** One screen state: preview (bar with links + dimensions table) or render (only the screen, for the PNG). */
export function renderPage(mockup, screenId, stateId, { mode = 'preview' } = {}) {
  const v = validated(mockup);
  const { screen, state } = find(v, screenId, stateId);
  return pageHtml(v, screen, state, mode);
}

function indexHtml(v) {
  const view = viewOf(v);
  const { ui } = view;
  const page = v.dimensions.page.length ? `<div class="mk-dims-page">${dimensionsBlock(view, v.dimensions.page)}</div>` : '';
  const screens = v.mockup.screens.map((screen) => {
    const states = screen.states.map((state) => {
      const widths = (state.widths ?? screen.widths ?? WIDTH_NAMES).map((w) => ui.widths[w]).join(', ');
      return `<li><a href="${pageName(screen.id, state.id)}">${T(state.title ?? state.id)}</a> <span class="mk-note">${T(`${ui.kinds[state.kind]} - ${widths}`)}</span></li>`;
    }).join('');
    const rows = v.dimensions.screens.find((s) => s.screen === screen.id)?.rows ?? [];
    return `<section class="mk-index-screen"><h2>${T(screen.title)}</h2><ul>${states}</ul>${dimensionsBlock(view, rows)}</section>`;
  }).join('');
  return documentHtml(view, v.mockup.title, 'mk-preview', `<div class="mk-index"><h1>${T(v.mockup.title)}</h1><p class="mk-note">${T(ui.note)}</p>${page}${screens}</div>`);
}

/** index.html: every screen with a link per state (and its widths) and its dimensions table. */
export function renderIndex(mockup) {
  return indexHtml(validated(mockup));
}

/** Every preview file: index.html and one <screen>--<state>.html per screen state. */
export function outputFiles(mockup) {
  const v = validated(mockup);
  const files = [{ name: 'index.html', html: indexHtml(v) }];
  for (const screen of v.mockup.screens) {
    for (const state of screen.states) files.push({ name: pageName(screen.id, state.id), html: pageHtml(v, screen, state, 'preview') });
  }
  return files;
}

/** The render-mode page of one shot ({screen, state, width} from validateMockup(...).shots). */
export function shotHtml(mockup, shot) {
  return renderPage(mockup, shot.screen, shot.state, { mode: 'render' });
}

/**
 * The defence-in-depth fences behind the validator, so their throws can be tested directly
 *. Not an API: callers use the functions above.
 */
export const internal = Object.freeze({ declarations, attrs, href, viewOf, TABLE_CSS });
