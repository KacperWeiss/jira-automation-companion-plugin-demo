// The mockup.json format and its strict validator.
// The single source of truth for the HTML generator (mockup-html.mjs), the mockup_* tools
// and the builder's catalog (catalogSummary). The model never writes HTML, CSS or URLs: it writes
// this JSON, where every value is typed (enum, id pattern, number range) or plain text that the
// generator escapes. Unknown keys are errors whatever their name (so __proto__ / constructor never
// slip through); objects are read with Object.keys / Object.hasOwn only. Pure, no I/O.
// Callers pass JSON-parsed data (validateMockupText parses a file's text): getters, toJSON or
// other live objects are not part of the format.
import { Buffer } from 'node:buffer';
import { cutText } from './result-limit.mjs';

export const MOCKUP_VERSION = 1;

export const LIMITS = Object.freeze({
  /** JSON.stringify(document).length: the compact form, the same for a new document and a saved file */
  maxBytes: 262144,
  screens: 20,
  statesPerScreen: 8,
  /** root and every state replacement of one screen together */
  nodesPerScreen: 300,
  depth: 12,
  /** titles, labels, items, placeholders, values, cells */
  label: 120,
  /** text / alert / empty and error messages */
  text: 1000,
  items: 20,
  tableColumns: 10,
  tableRows: 30,
  /** PNGs: screens x states x widths */
  shots: 160,
  errors: 50,
  id: 40,
  /** values quoted in error messages are cut to this many characters */
  quoted: 40,
});

/**
 * UTF-8 bytes of a mockup.json file, checked before it is parsed: a saved file is
 * pretty-printed and UI text is in the user's language, so the file is larger than the compact
 * measure of LIMITS.maxBytes, which validateMockup still applies after parsing.
 */
export const FILE_MAX_BYTES = 4 * LIMITS.maxBytes;

/** PNG presets; a screen may set its own height per width (SCREEN_HEIGHT). */
export const WIDTHS = Object.freeze({
  desktop: Object.freeze({ width: 1440, height: 900 }),
  mobile: Object.freeze({ width: 390, height: 844 }),
});
const WIDTH_NAMES = Object.freeze(Object.keys(WIDTHS));
export const SCREEN_HEIGHT = Object.freeze({ min: 400, max: 4000 });
export const BREAKPOINT = Object.freeze({ min: 480, max: 1200, default: 768 });

/** Screen, state and component ids: no "--", so PNG and page names cannot collide. */
export const ID_RE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
export const LANGUAGE_RE = /^[a-z]{2}$/;
export const STATE_KINDS = Object.freeze(['default', 'empty', 'loading', 'error', 'custom']);
/** A screen that shows data needs a state of each of these kinds, or notApplicable.<kind>. */
export const DATA_STATE_KINDS = Object.freeze(['empty', 'loading', 'error']);
export const TOKENS = Object.freeze({
  space: Object.freeze(['none', 'xs', 's', 'm', 'l', 'xl']),
  fontSize: Object.freeze(['s', 'm', 'l', 'xl']),
  radius: Object.freeze(['none', 's', 'm', 'l']),
  color: Object.freeze(['accent', 'text', 'muted', 'surface', 'background', 'border', 'danger', 'success', 'warning']),
});
export const FONTS = Object.freeze(['system', 'sans', 'serif', 'mono']);
/**
 * The px sizes the generator's stylesheet gives components when no style key sets them: one table
 * for the CSS (mockup-html.mjs) and the catalog's `defaults`, so they cannot drift.
 */
export const DEFAULT_SIZES = Object.freeze({
  sidebarWidth: 240,
  headerMinHeight: 56,
  modalWidth: 560,
  gridMinColumn: 200,
  imageMinHeight: 160,
  toastMaxWidth: 360,
});

const HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const PERCENT_RE = /^(?:100|[1-9]?[0-9])%$/;
const FR_RE = /^(?:[1-9]|1[0-2])fr$/;
const RATIO_RE = /^[1-9][0-9]?:[1-9][0-9]?$/;

// --- catalog --------------------------------------------------------------------------------

const LABEL = Object.freeze({ kind: 'label' });
const LABEL_REQ = Object.freeze({ kind: 'label', required: true });
const TEXT = Object.freeze({ kind: 'text' });
const TEXT_REQ = Object.freeze({ kind: 'text', required: true });
const BOOL = Object.freeze({ kind: 'bool' });
const TO = Object.freeze({ kind: 'to' });
const oneOf = (...values) => Object.freeze({ kind: 'enum', values: Object.freeze(values) });
const CONTAINER_PROPS = { title: LABEL };
const NAV_PROPS = { items: Object.freeze({ kind: 'items', required: true }), active: Object.freeze({ kind: 'index' }) };
const FIELD_PROPS = { label: LABEL, placeholder: LABEL, value: LABEL, disabled: BOOL, required: BOOL, error: LABEL };
const STATE_PROPS = { title: LABEL, text: TEXT, action: LABEL };

const component = (group, props, container = false) => {
  const frozen = Object.freeze({ ...props });
  const keys = new Set(['type', 'id', ...Object.keys(frozen), 'style', ...(container ? ['children'] : [])]);
  return Object.freeze({ group, container, props: frozen, keys });
};

/** The 25 component types; props are optional unless required: true. */
export const COMPONENTS = Object.freeze({
  header: component('layout', CONTAINER_PROPS, true),
  sidebar: component('layout', CONTAINER_PROPS, true),
  section: component('layout', CONTAINER_PROPS, true),
  card: component('layout', CONTAINER_PROPS, true),
  modal: component('layout', CONTAINER_PROPS, true),
  grid: component('layout', {}, true),
  stack: component('layout', {}, true),
  nav: component('nav', NAV_PROPS),
  tabs: component('nav', NAV_PROPS),
  breadcrumbs: component('nav', NAV_PROPS),
  heading: component('text', { text: LABEL_REQ, level: Object.freeze({ kind: 'int', min: 1, max: 3 }) }),
  text: component('text', { text: TEXT_REQ, variant: oneOf('body', 'muted', 'small', 'code') }),
  input: component('form', FIELD_PROPS),
  textarea: component('form', FIELD_PROPS),
  select: component('form', { ...FIELD_PROPS, options: Object.freeze({ kind: 'labels', max: LIMITS.items }) }),
  choice: component('form', { label: LABEL_REQ, variant: oneOf('checkbox', 'radio', 'switch'), checked: BOOL }),
  button: component('form', { label: LABEL_REQ, variant: oneOf('primary', 'secondary', 'danger', 'link'), disabled: BOOL, to: TO }),
  table: component('data', {
    columns: Object.freeze({ kind: 'labels', required: true, min: 1, max: LIMITS.tableColumns }),
    rows: Object.freeze({ kind: 'rows' }),
    selectable: BOOL,
    to: TO,
  }),
  list: component('data', { items: Object.freeze({ kind: 'items', required: true, meta: true }) }),
  badge: component('data', { label: LABEL_REQ, tone: oneOf('neutral', 'accent', 'success', 'warning', 'danger') }),
  empty: component('states', STATE_PROPS),
  loading: component('states', { variant: oneOf('spinner', 'skeleton'), lines: Object.freeze({ kind: 'int', min: 1, max: 12 }) }),
  alert: component('states', { text: TEXT_REQ, tone: oneOf('info', 'success', 'warning', 'danger'), toast: BOOL }),
  error: component('states', STATE_PROPS),
  image: component('media', { label: LABEL }),
});
export const COMPONENT_TYPES = Object.freeze(Object.keys(COMPONENTS));
export const CONTAINER_TYPES = Object.freeze(COMPONENT_TYPES.filter((t) => COMPONENTS[t].container));
const DATA_TYPES = new Set(['table', 'list']);

const LENGTH_HELP = 'a whole number of px (0-4000), "<0-100>%" or "auto"';
const tokenOrPx = (tokens, min, max) => Object.freeze({ kind: 'tokenOrPx', tokens, min, max, help: `a token (${tokens.join(', ')}) or a whole number of px (${min}-${max})` });
const styleEnum = (values, extra = {}) => Object.freeze({ kind: 'enum', values: Object.freeze(values), ...extra });

/**
 * The style allow-list: typed values only, CSS comes from the generator's templates.
 * containers: only on container types; only: only on those types.
 */
export const STYLE_KEYS = Object.freeze({
  width: Object.freeze({ kind: 'length', fill: true, help: `${LENGTH_HELP}, or "fill" (the full width of its parent)` }),
  minWidth: Object.freeze({ kind: 'length', help: LENGTH_HELP }),
  maxWidth: Object.freeze({ kind: 'length', help: LENGTH_HELP }),
  height: Object.freeze({ kind: 'length', help: LENGTH_HELP }),
  minHeight: Object.freeze({ kind: 'length', help: LENGTH_HELP }),
  padding: Object.freeze({ ...tokenOrPx(TOKENS.space, 0, 200), containers: true }),
  margin: Object.freeze({ ...tokenOrPx(TOKENS.space, 0, 200), containers: true }),
  gap: Object.freeze({ ...tokenOrPx(TOKENS.space, 0, 200), containers: true }),
  columns: Object.freeze({ kind: 'columns', only: Object.freeze(['grid', 'table']), help: 'a number of equal columns (1-12), or an array of 1-12 tracks: px (whole number 1-4000), "<1-12>fr" or "auto"; on a table: its column widths, one track per column, not counting the selectable checkbox column (it gets its own fixed track) (a number: equal columns, only the number of table columns); below the breakpoint a table without style.mobile.columns uses its default layout, as a grid stacks' }),
  direction: styleEnum(['row', 'column'], { only: Object.freeze(['stack']) }),
  wrap: Object.freeze({ kind: 'bool', only: Object.freeze(['stack']) }),
  justify: styleEnum(['start', 'center', 'end', 'between', 'around'], { containers: true }),
  alignItems: styleEnum(['start', 'center', 'end', 'stretch'], { containers: true }),
  align: styleEnum(['start', 'center', 'end', 'stretch']),
  span: Object.freeze({ kind: 'int', min: 1, max: 12, help: 'grid columns this element spans (1-12)' }),
  textAlign: styleEnum(['left', 'center', 'right']),
  fontSize: tokenOrPx(TOKENS.fontSize, 10, 64),
  fontWeight: styleEnum(['normal', 'bold']),
  color: Object.freeze({ kind: 'color' }),
  background: Object.freeze({ kind: 'color' }),
  borderColor: Object.freeze({ kind: 'color' }),
  border: styleEnum(['none', 'thin', 'thick']),
  radius: tokenOrPx(TOKENS.radius, 0, 24),
  aspectRatio: Object.freeze({ kind: 'ratio', help: '"<1-99>:<1-99>", e.g. "16:9"' }),
  mobile: Object.freeze({ kind: 'mobile', help: 'an object with the same keys (not mobile), applied below theme.breakpoint' }),
});

/** Style keys whose explicit px / % / fr / ratio values are listed as dimensions. */
export const DIMENSION_KEYS = Object.freeze(['width', 'minWidth', 'maxWidth', 'height', 'minHeight', 'padding', 'margin', 'gap', 'columns', 'aspectRatio']);

/** Theme tokens; exported with validateTheme so a later team style file reuses them. */
export const THEME_KEYS = Object.freeze({
  accent: Object.freeze({ kind: 'hex', help: '"#rgb" or "#rrggbb"' }),
  font: styleEnum(FONTS),
  radius: styleEnum(TOKENS.radius),
  breakpoint: Object.freeze({ kind: 'int', min: BREAKPOINT.min, max: BREAKPOINT.max, help: `px below which the mobile layout and style.mobile apply (${BREAKPOINT.min}-${BREAKPOINT.max}, default ${BREAKPOINT.default})` }),
});

const TOP_KEYS = new Set(['version', 'title', 'language', 'theme', 'screens']);
const SCREEN_KEYS = new Set(['id', 'title', 'widths', 'height', 'data', 'notApplicable', 'root', 'states']);
const STATE_KEYS = new Set(['id', 'kind', 'title', 'widths', 'replace']);
const TO_KEYS = new Set(['screen', 'state']);
const ITEM_KEYS = new Set(['label', 'to']);
const LIST_ITEM_KEYS = new Set(['label', 'meta', 'to']);
const STYLE_KEY_SET = new Set(Object.keys(STYLE_KEYS));
const MOBILE_KEY_SET = new Set(Object.keys(STYLE_KEYS).filter((k) => k !== 'mobile'));
const THEME_KEY_SET = new Set(Object.keys(THEME_KEYS));

/** The PNG name of one shot; ids cannot contain "--", so names cannot collide. */
export const pngName = (shot) => `mockup--${shot.screen}--${shot.state}--${shot.width}.png`;

// File names as the tools take them: exactly what pngName / pageName make from
// validated ids - the ID_RE shape (no "--" inside a segment), at most LIMITS.id characters each.
const ID_SHAPE = '[a-z][a-z0-9]*(?:-[a-z0-9]+)*';
/** mockup--<screen>--<state>--<desktop|mobile>.png */
export const MOCKUP_PNG_RE = new RegExp(`^mockup--(${ID_SHAPE})--(${ID_SHAPE})--(?:${WIDTH_NAMES.join('|')})\\.png$`);
/** index.html or <screen>--<state>.html */
export const MOCKUP_PAGE_RE = new RegExp(`^(?:index|(${ID_SHAPE})--(${ID_SHAPE}))\\.html$`);
const NAME_MAX = 2 * LIMITS.id + 32;
const idsFit = (m) => Boolean(m) && m.slice(1).every((id) => id === undefined || id.length <= LIMITS.id);
/** True for a PNG name pngName can make from valid ids. */
export const isMockupPngName = (name) => typeof name === 'string' && name.length <= NAME_MAX && idsFit(MOCKUP_PNG_RE.exec(name));
/** True for a page name the generator can make (index.html or <screen>--<state>.html from valid ids). */
export const isMockupPageName = (name) => typeof name === 'string' && name.length <= NAME_MAX && idsFit(MOCKUP_PAGE_RE.exec(name));

// --- helpers ------------------------------------------------------------------------------

const own = (o, k) => Object.hasOwn(o, k);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// Written only with \u escapes, so every range can be read in an editor and a diff.
/**
 * The one set of hidden characters, a pattern source for the u flag:
 * refused in mockup text, shown as \uXXXX by shownText, and absent from the plugin's own files
 * (static test). Every format character \p{Cf} - zero-width space / joiners, directional marks,
 * bidi embeddings / overrides / isolates, word joiner and invisible operators, U+206A-206F, the
 * byte order mark, the interlinear annotation characters U+FFF9-FFFB, the tag characters ... -
 * plus the invisible letters and marks that are not format characters: the combining grapheme
 * joiner U+034F, the Hangul fillers U+115F, U+1160, U+3164, U+FFA0, the Khmer inherent vowels
 * U+17B4, U+17B5, the Mongolian free variation selectors U+180B-180F, the whole tag block
 * U+E0000-E007F and the variation selectors supplement U+E0100-E01EF (text smuggled through
 * variation selectors). Allowed on purpose, because real text uses them: the soft hyphen U+00AD
 * and the variation selectors U+FE00-FE0F (emoji).
 */
export const HIDDEN_CHAR = '(?!\\u{ad})[\\p{Cf}\\u{34f}\\u{115f}\\u{1160}\\u{17b4}\\u{17b5}\\u{180b}-\\u{180f}\\u{3164}\\u{ffa0}\\u{e0000}-\\u{e007f}\\u{e0100}-\\u{e01ef}]';
// C0 / C1 controls except \t and \n (CR is turned into LF first when it is part of CRLF).
const CONTROLS = '\\u{0}-\\u{8}\\u{b}-\\u{1f}\\u{7f}-\\u{9f}';
/** A refused character (also in the backlog plan text, lib/backlog-plan.mjs). */
export const FORBIDDEN_CHAR = new RegExp(`[${CONTROLS}]|${HIDDEN_CHAR}`, 'u');
/**
 * White space, the refused hidden characters and the blank-looking letters allowed inside text (the
 * braille blank U+2800; the Hangul fillers are already HIDDEN_CHAR): what is left is
 * visible text. A text of only these is empty.
 */
const NOT_VISIBLE = new RegExp(`\\s|\\u{2800}|${HIDDEN_CHAR}`, 'gu');
export const hasVisibleText = (s) => s.replace(NOT_VISIBLE, '').length > 0;
export const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
// For error messages: every control, hidden (HIDDEN_CHAR) or line / paragraph
// separator character, the unassigned U+2065 and every lone surrogate (with the u flag a class of
// surrogates matches only lone ones) is shown as \uXXXX (a character outside the BMP as its two
// UTF-16 halves), so hostile keys and values cannot reorder, hide or break the text a user sees.
const SHOWN_ESCAPED = new RegExp(`[\\u{0}-\\u{1f}\\u{7f}-\\u{9f}\\u{2028}\\u{2029}\\u{2065}]|${HIDDEN_CHAR}|[\\u{d800}-\\u{dfff}]`, 'gu');
const hex4 = (m) => Array.from({ length: m.length }, (_, i) => `\\u${m.charCodeAt(i).toString(16).padStart(4, '0')}`).join('');
/** Text safe to show in an error message (see SHOWN_ESCAPED). */
export const shownText = (s) => s.replace(SHOWN_ESCAPED, hex4);

const pointer = (path, key) => `${path}/${shownText(cutText(String(key), LIMITS.quoted)).replace(/~/g, '~0').replace(/\//g, '~1')}`;

/** A value for an error message, cut to LIMITS.quoted characters, with SHOWN_ESCAPED characters as \uXXXX. */
export function quote(v) {
  if (typeof v === 'string') {
    const cut = cutText(v, LIMITS.quoted);
    return shownText(JSON.stringify(cut.length < v.length ? `${cut}...` : cut));
  }
  if (typeof v === 'number' || typeof v === 'boolean') return cutText(String(v), LIMITS.quoted);
  if (v === null) return 'null';
  if (v === undefined) return 'nothing';
  if (Array.isArray(v)) return 'an array';
  return typeof v === 'object' ? 'an object' : typeof v;
}

class Report {
  constructor() {
    this.errors = [];
    this.count = 0;
  }
  add(path, message) {
    this.count += 1;
    if (this.errors.length < LIMITS.errors) this.errors.push({ path, message });
  }
}

const codePoint = (ch) => `U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`;

function checkString(r, v, path, max, required) {
  if (typeof v !== 'string') {
    r.add(path, `must be text (got ${quote(v)})`);
    return undefined;
  }
  const s = v.includes('\r') ? v.replace(/\r\n/g, '\n') : v;
  let ok = true;
  if (required && !hasVisibleText(s)) {
    r.add(path, 'must not be empty');
    ok = false;
  }
  if (s.length > max) {
    r.add(path, `is ${s.length} characters long, at most ${max}`);
    ok = false;
  }
  const bad = FORBIDDEN_CHAR.exec(s);
  if (bad) {
    r.add(path, `contains the character ${codePoint(bad[0])}: control, bidi and invisible characters are not allowed (line breaks and tabs are)`);
    ok = false;
  }
  if (LONE_SURROGATE.test(s)) {
    r.add(path, 'contains a broken character (a lone surrogate)');
    ok = false;
  }
  return ok ? s : undefined;
}

function checkEnum(r, v, path, values) {
  if (typeof v === 'string' && values.includes(v)) return v;
  r.add(path, `must be one of: ${values.join(', ')} (got ${quote(v)})`);
  return undefined;
}

function checkInt(r, v, path, min, max) {
  if (Number.isInteger(v) && v >= min && v <= max) return v;
  r.add(path, `must be a whole number ${min}-${max} (got ${quote(v)})`);
  return undefined;
}

function checkBool(r, v, path) {
  if (typeof v === 'boolean') return v;
  r.add(path, `must be true or false (got ${quote(v)})`);
  return undefined;
}

function checkId(r, v, path, what = 'an id') {
  if (typeof v === 'string' && v.length <= LIMITS.id && ID_RE.test(v)) return v;
  r.add(path, `must be ${what}: lower-case letters, digits and single hyphens, starting with a letter, at most ${LIMITS.id} characters (got ${quote(v)})`);
  return undefined;
}

function checkKeys(r, obj, path, allowed, what) {
  for (const k of Object.keys(obj)) {
    if (!allowed.has(k)) r.add(pointer(path, k), `unknown key ${quote(k)} in ${what} (allowed: ${[...allowed].join(', ')})`);
  }
}

function checkArray(r, v, path, min, max, what) {
  if (!Array.isArray(v)) {
    r.add(path, `must be an array of ${what} (got ${quote(v)})`);
    return false;
  }
  if (v.length < min) r.add(path, min === 1 ? `needs at least one ${what.replace(/s$/, '')}` : `needs at least ${min} ${what}`);
  if (v.length > max) r.add(path, `has ${v.length} ${what}, at most ${max}`);
  return true;
}

function checkWidths(r, v, path, allowed) {
  if (!checkArray(r, v, path, 1, WIDTH_NAMES.length, 'widths')) return undefined;
  const out = [];
  let ok = v.length >= 1;
  v.forEach((w, i) => {
    const p = pointer(path, i);
    if (typeof w !== 'string' || !WIDTH_NAMES.includes(w)) {
      r.add(p, `must be one of: ${WIDTH_NAMES.join(', ')} (got ${quote(w)})`);
      ok = false;
    } else if (out.includes(w)) {
      r.add(p, `${quote(w)} is listed twice`);
      ok = false;
    } else if (!allowed.includes(w)) {
      r.add(p, `${quote(w)} is not one of this screen's widths (${allowed.join(', ')})`);
      ok = false;
    } else out.push(w);
  });
  return ok && v.length <= WIDTH_NAMES.length ? out : undefined;
}

// --- style and theme ----------------------------------------------------------------------

function checkStyleValue(r, spec, v, path, type) {
  switch (spec.kind) {
    case 'length':
      if (Number.isInteger(v) && v >= 0 && v <= 4000) return v;
      if (typeof v === 'string' && (PERCENT_RE.test(v) || v === 'auto' || (spec.fill && v === 'fill'))) return v;
      r.add(path, `must be ${spec.help} (got ${quote(v)})`);
      return undefined;
    case 'tokenOrPx':
      if (typeof v === 'string' && spec.tokens.includes(v)) return v;
      if (Number.isInteger(v) && v >= spec.min && v <= spec.max) return v;
      r.add(path, `must be ${spec.help} (got ${quote(v)})`);
      return undefined;
    case 'columns': {
      if (Number.isInteger(v) && v >= 1 && v <= 12) return v;
      // Read the input once: the copy is checked and returned, never v again.
      const copy = Array.isArray(v) ? Array.from(v) : undefined;
      if (copy && copy.length >= 1 && copy.length <= 12) {
        const ok = copy.every((t) => (Number.isInteger(t) && t >= 1 && t <= 4000) || (typeof t === 'string' && (FR_RE.test(t) || t === 'auto')));
        if (ok) return copy;
      }
      r.add(path, `must be ${spec.help} (got ${copy ? `[${copy.slice(0, 4).map(quote).join(', ')}${copy.length > 4 ? ', ...' : ''}]` : quote(v)})`);
      return undefined;
    }
    case 'enum':
      return checkEnum(r, v, path, spec.values);
    case 'bool':
      return checkBool(r, v, path);
    case 'int':
      return checkInt(r, v, path, spec.min, spec.max);
    case 'color':
      if (typeof v === 'string' && TOKENS.color.includes(v)) return v;
      if (typeof v === 'string' && HEX_RE.test(v)) return v.toLowerCase();
      r.add(path, `must be a colour token (${TOKENS.color.join(', ')}) or "#rgb" / "#rrggbb" (got ${quote(v)})`);
      return undefined;
    case 'ratio':
      if (typeof v === 'string' && RATIO_RE.test(v)) return v;
      r.add(path, `must be ${spec.help} (got ${quote(v)})`);
      return undefined;
    case 'mobile':
      return checkStyle(r, v, path, type, true);
    default:
      throw new Error(`unknown style kind ${spec.kind}`);
  }
}

function checkStyle(r, v, path, type, inMobile = false) {
  if (!isObject(v)) {
    r.add(path, `must be an object of style keys (got ${quote(v)})`);
    return undefined;
  }
  checkKeys(r, v, path, inMobile ? MOBILE_KEY_SET : STYLE_KEY_SET, inMobile ? 'style.mobile' : 'style');
  const out = {};
  for (const [key, spec] of Object.entries(STYLE_KEYS)) {
    if (!own(v, key) || (inMobile && key === 'mobile')) continue;
    const p = pointer(path, key);
    if (spec.containers && !COMPONENTS[type].container) {
      r.add(p, `"${key}" is only for containers (${CONTAINER_TYPES.join(', ')}), not ${type}`);
      continue;
    }
    if (spec.only && !spec.only.includes(type)) {
      r.add(p, `"${key}" is only for ${spec.only.join(', ')}, not ${type}`);
      continue;
    }
    const value = checkStyleValue(r, spec, v[key], p, type);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

function checkTheme(r, v, path) {
  if (!isObject(v)) {
    r.add(path, `must be an object (got ${quote(v)})`);
    return undefined;
  }
  checkKeys(r, v, path, THEME_KEY_SET, 'theme');
  const out = {};
  for (const [key, spec] of Object.entries(THEME_KEYS)) {
    if (!own(v, key)) continue;
    const p = pointer(path, key);
    let value;
    if (spec.kind === 'hex') {
      if (typeof v[key] === 'string' && HEX_RE.test(v[key])) value = v[key].toLowerCase();
      else r.add(p, `must be ${spec.help} (got ${quote(v[key])})`);
    } else if (spec.kind === 'enum') value = checkEnum(r, v[key], p, spec.values);
    else value = checkInt(r, v[key], p, spec.min, spec.max);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

/** Validates theme tokens alone (the same constrained JSON a later team style file uses, A7). */
export function validateTheme(theme, path = '/theme') {
  const r = new Report();
  const value = checkTheme(r, theme, path);
  return r.count ? { ok: false, errors: r.errors, errorCount: r.count } : { ok: true, theme: value };
}

// --- components ---------------------------------------------------------------------------

function checkTo(r, v, path, sc) {
  if (!isObject(v)) {
    r.add(path, `must be a link object {"screen": ..., "state": ...} (got ${quote(v)})`);
    return undefined;
  }
  checkKeys(r, v, path, TO_KEYS, 'a link');
  if (!own(v, 'screen')) {
    r.add(path, 'a link needs "screen"');
    return undefined;
  }
  const screen = checkId(r, v.screen, pointer(path, 'screen'), 'a screen id');
  const state = own(v, 'state') ? checkId(r, v.state, pointer(path, 'state'), 'a state id') : undefined;
  if (screen === undefined || (own(v, 'state') && state === undefined)) return undefined;
  sc.refs.push({ path, screen, state });
  return state === undefined ? { screen } : { screen, state };
}

function checkItems(r, v, path, spec, sc) {
  if (!checkArray(r, v, path, 1, LIMITS.items, 'items')) return undefined;
  const allowed = spec.meta ? LIST_ITEM_KEYS : ITEM_KEYS;
  return v.map((item, i) => {
    const p = pointer(path, i);
    if (!isObject(item)) {
      r.add(p, `must be an item object {"label": ...} (got ${quote(item)})`);
      return undefined;
    }
    checkKeys(r, item, p, allowed, 'an item');
    const out = {};
    if (!own(item, 'label')) r.add(p, 'an item needs "label"');
    else out.label = checkString(r, item.label, pointer(p, 'label'), LIMITS.label, true);
    if (spec.meta && own(item, 'meta')) out.meta = checkString(r, item.meta, pointer(p, 'meta'), LIMITS.label, false);
    if (own(item, 'to')) out.to = checkTo(r, item.to, pointer(p, 'to'), sc);
    return out;
  });
}

function checkProp(r, spec, v, path, sc) {
  switch (spec.kind) {
    case 'label':
      return checkString(r, v, path, LIMITS.label, spec.required);
    case 'text':
      return checkString(r, v, path, LIMITS.text, spec.required);
    case 'enum':
      return checkEnum(r, v, path, spec.values);
    case 'int':
      return checkInt(r, v, path, spec.min, spec.max);
    case 'bool':
      return checkBool(r, v, path);
    case 'index':
      return checkInt(r, v, path, 0, LIMITS.items - 1);
    case 'labels':
      if (!checkArray(r, v, path, spec.min ?? 0, spec.max, 'texts')) return undefined;
      return v.map((s, i) => checkString(r, s, pointer(path, i), LIMITS.label, true));
    case 'rows':
      if (!checkArray(r, v, path, 0, LIMITS.tableRows, 'rows')) return undefined;
      return v.map((row, i) => {
        const p = pointer(path, i);
        if (!checkArray(r, row, p, 0, LIMITS.tableColumns, 'cells')) return undefined;
        return row.map((cell, j) => checkString(r, cell, pointer(p, j), LIMITS.label, false));
      });
    case 'items':
      return checkItems(r, v, path, spec, sc);
    case 'to':
      return checkTo(r, v, path, sc);
    default:
      throw new Error(`unknown prop kind ${spec.kind}`);
  }
}

/**
 * A table's style.columns (and style.mobile.columns) sets one track per table column:
 * an array of exactly that many tracks, or the number equal to the column count. The selectable
 * checkbox column is not counted (the generator adds its own fixed track).
 */
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function checkTableTracks(r, style, path, count) {
  for (const [s, p] of [[style, path], [style.mobile, pointer(path, 'mobile')]]) {
    if (!s || s.columns === undefined) continue;
    const at = pointer(p, 'columns');
    if (Array.isArray(s.columns)) {
      if (s.columns.length !== count) r.add(at, `has ${plural(s.columns.length, 'track')}, the table has ${plural(count, 'column')} (one track per column; the selectable checkbox column is not counted)`);
    } else if (s.columns !== count) r.add(at, `is ${s.columns}, the table has ${plural(count, 'column')} (a number means that many equal columns; the selectable checkbox column is not counted)`);
  }
}

/** True when root id `id` is `ancestor` or below it (at most LIMITS.depth steps up). */
function isInside(sc, id, ancestor) {
  for (let a = id; a; a = sc.ids.get(a)?.parent) if (a === ancestor) return true;
  return false;
}

/**
 * One component and its children. sc = the screen being checked (counters, ids, refs);
 * at = { mode: 'root' | 'replace', parent: nearest ancestor id, top: the replacement's own node, key, ids }.
 */
function checkNode(r, v, path, depth, sc, at) {
  sc.nodes += 1;
  if (sc.nodes > LIMITS.nodesPerScreen && !sc.overNodes) {
    sc.overNodes = true;
    r.add(sc.path, `screen ${quote(sc.id)} has more than ${LIMITS.nodesPerScreen} components (root and all state replacements together)`);
  }
  if (depth > LIMITS.depth) {
    if (!sc.tooDeep) {
      sc.tooDeep = true;
      r.add(path, `screen ${quote(sc.id)} is nested more than ${LIMITS.depth} levels deep`);
    }
    return undefined;
  }
  if (!isObject(v)) {
    r.add(path, `must be a component object {"type": ...} (got ${quote(v)})`);
    return undefined;
  }
  if (!own(v, 'type')) {
    r.add(path, `a component needs "type" (one of: ${COMPONENT_TYPES.join(', ')})`);
    return undefined;
  }
  const type = v.type;
  if (typeof type !== 'string' || !own(COMPONENTS, type)) {
    r.add(pointer(path, 'type'), `unknown component type ${quote(type)} (one of: ${COMPONENT_TYPES.join(', ')})`);
    return undefined;
  }
  const comp = COMPONENTS[type];
  checkKeys(r, v, path, comp.keys, `a ${type}`);
  const node = { type };
  let parent = at.parent;
  if (own(v, 'id')) {
    const p = pointer(path, 'id');
    const id = checkId(r, v.id, p);
    if (id !== undefined) {
      node.id = id;
      parent = id;
      if (at.mode === 'root') {
        const seen = sc.ids.get(id);
        if (seen) r.add(p, `duplicate component id ${quote(id)} (also at ${seen.path})`);
        else sc.ids.set(id, { path: p, depth, parent: at.parent });
      } else {
        // A replacement may reuse the ids of the subtree it replaces (that subtree is not shown in
        // this state); the replaced id itself only on the replacement's top component,
        // so rendering never replaces a node inside its own replacement.
        const inRoot = sc.ids.get(id);
        const seen = at.ids.get(id);
        if (inRoot && id === at.key && !at.top) r.add(p, `component id ${quote(id)} is the id this replacement replaces: only the replacement's top component may keep it`);
        else if (inRoot && !isInside(sc, id, at.key)) r.add(p, `component id ${quote(id)} is already used in this screen's root outside ${quote(at.key)} (at ${inRoot.path})`);
        else if (seen) r.add(p, `duplicate component id ${quote(id)} in this state (also at ${seen})`);
        else at.ids.set(id, p);
      }
    }
  }
  for (const [name, spec] of Object.entries(comp.props)) {
    if (!own(v, name)) {
      if (spec.required) r.add(path, `a ${type} needs "${name}"`);
      continue;
    }
    const value = checkProp(r, spec, v[name], pointer(path, name), sc);
    if (value !== undefined) node[name] = value;
  }
  if (node.active !== undefined && Array.isArray(node.items) && node.active >= node.items.length) {
    r.add(pointer(path, 'active'), `must be the index of one of the ${node.items.length} items (0-${node.items.length - 1})`);
  }
  if (type === 'table' && Array.isArray(node.rows) && Array.isArray(node.columns)) {
    node.rows.forEach((row, i) => {
      if (Array.isArray(row) && row.length > node.columns.length) {
        r.add(pointer(pointer(path, 'rows'), i), `has ${row.length} cells, the table has ${node.columns.length} columns`);
      }
    });
  }
  if (own(v, 'style')) {
    const style = checkStyle(r, v.style, pointer(path, 'style'), type);
    if (style !== undefined) node.style = style;
    if (type === 'table' && style !== undefined && Array.isArray(node.columns)) checkTableTracks(r, style, pointer(path, 'style'), node.columns.length);
  }
  if (comp.container && own(v, 'children')) {
    const p = pointer(path, 'children');
    if (!Array.isArray(v.children)) r.add(p, `must be an array of components (got ${quote(v.children)})`);
    else {
      const child = { ...at, parent, top: false };
      node.children = v.children.map((c, i) => checkNode(r, c, pointer(p, i), depth + 1, sc, child));
    }
  }
  // In root or in a state's replacement: every screen with data.
  if (DATA_TYPES.has(type)) sc.hasData = true;
  return node;
}

// --- screens and states -------------------------------------------------------------------

function checkState(r, v, path, index, sc, screenWidths, stateIds) {
  if (!isObject(v)) {
    r.add(path, `must be a state object {"id": ..., "kind": ...} (got ${quote(v)})`);
    return undefined;
  }
  checkKeys(r, v, path, STATE_KEYS, 'a state');
  const state = {};
  if (!own(v, 'id')) r.add(path, 'a state needs "id"');
  else {
    const p = pointer(path, 'id');
    state.id = checkId(r, v.id, p, 'a state id');
    if (state.id !== undefined) {
      if (stateIds.has(state.id)) r.add(p, `duplicate state id ${quote(state.id)} (also at ${stateIds.get(state.id)})`);
      else stateIds.set(state.id, p);
    }
  }
  if (!own(v, 'kind')) r.add(path, `a state needs "kind" (${index === 0 ? '"default" for the first state' : STATE_KINDS.slice(1).join(', ')})`);
  else {
    const p = pointer(path, 'kind');
    state.kind = checkEnum(r, v.kind, p, STATE_KINDS);
    if (index === 0 && state.kind !== undefined && state.kind !== 'default') r.add(p, 'the first state must be kind "default" (it is the root itself)');
    if (index > 0 && state.kind === 'default') r.add(p, 'only the first state is kind "default"');
  }
  if (own(v, 'title')) state.title = checkString(r, v.title, pointer(path, 'title'), LIMITS.label, true);
  if (own(v, 'widths')) state.widths = checkWidths(r, v.widths, pointer(path, 'widths'), screenWidths);
  if (own(v, 'replace')) {
    const p = pointer(path, 'replace');
    if (index === 0) r.add(p, 'the default state is the root itself: it has no "replace"');
    else if (!isObject(v.replace)) r.add(p, `must be an object of component id -> component or null (got ${quote(v.replace)})`);
    else {
      const keys = [];
      for (const key of Object.keys(v.replace)) {
        const kp = pointer(p, key);
        if (checkId(r, key, kp, 'a component id of this screen\'s root') === undefined) continue;
        if (!sc.ids.has(key)) r.add(kp, `${quote(key)} is not a component id of this screen's root`);
        else keys.push(key);
      }
      const replaced = new Set(keys);
      const ids = new Map();
      const replace = {};
      for (const key of keys) {
        const kp = pointer(p, key);
        const info = sc.ids.get(key);
        for (let a = info.parent; a; a = sc.ids.get(a).parent) {
          if (replaced.has(a)) {
            r.add(kp, `${quote(key)} is inside ${quote(a)}, which this state already replaces`);
            break;
          }
        }
        const value = v.replace[key];
        if (value === null) {
          if (info.depth === 1) r.add(kp, 'the root cannot be removed (replace it with another component)');
          replace[key] = null;
        } else replace[key] = checkNode(r, value, kp, info.depth, sc, { mode: 'replace', parent: info.parent, top: true, key, ids });
      }
      state.replace = replace;
    }
  }
  return state;
}

function checkScreen(r, v, path, refs) {
  if (!isObject(v)) {
    r.add(path, `must be a screen object {"id": ..., "root": ..., "states": ...} (got ${quote(v)})`);
    return undefined;
  }
  checkKeys(r, v, path, SCREEN_KEYS, 'a screen');
  const screen = {};
  if (!own(v, 'id')) r.add(path, 'a screen needs "id"');
  else screen.id = checkId(r, v.id, pointer(path, 'id'), 'a screen id');
  if (!own(v, 'title')) r.add(path, 'a screen needs "title"');
  else screen.title = checkString(r, v.title, pointer(path, 'title'), LIMITS.label, true);
  if (own(v, 'widths')) screen.widths = checkWidths(r, v.widths, pointer(path, 'widths'), WIDTH_NAMES);
  if (own(v, 'height')) {
    const p = pointer(path, 'height');
    if (!isObject(v.height)) r.add(p, `must be an object {"desktop": px, "mobile": px} (got ${quote(v.height)})`);
    else {
      checkKeys(r, v.height, p, new Set(WIDTH_NAMES), 'height');
      screen.height = {};
      for (const w of WIDTH_NAMES) {
        if (own(v.height, w)) screen.height[w] = checkInt(r, v.height[w], pointer(p, w), SCREEN_HEIGHT.min, SCREEN_HEIGHT.max);
      }
    }
  }
  if (own(v, 'data')) screen.data = checkBool(r, v.data, pointer(path, 'data'));
  if (own(v, 'notApplicable')) {
    const p = pointer(path, 'notApplicable');
    if (!isObject(v.notApplicable)) r.add(p, `must be an object of state kind -> reason (got ${quote(v.notApplicable)})`);
    else {
      checkKeys(r, v.notApplicable, p, new Set(DATA_STATE_KINDS), 'notApplicable');
      screen.notApplicable = {};
      for (const kind of DATA_STATE_KINDS) {
        if (own(v.notApplicable, kind)) screen.notApplicable[kind] = checkString(r, v.notApplicable[kind], pointer(p, kind), LIMITS.label, true);
      }
    }
  }
  const sc = { id: screen.id ?? path, path, nodes: 0, overNodes: false, tooDeep: false, ids: new Map(), hasData: false, refs };
  if (!own(v, 'root')) r.add(path, 'a screen needs "root" (its default component tree)');
  else screen.root = checkNode(r, v.root, pointer(path, 'root'), 1, sc, { mode: 'root', parent: null, top: false });
  const widths = screen.widths ?? WIDTH_NAMES;
  const stateIds = new Map();
  if (!own(v, 'states')) r.add(path, 'a screen needs "states" (the first one kind "default")');
  else {
    const p = pointer(path, 'states');
    if (checkArray(r, v.states, p, 1, LIMITS.statesPerScreen, 'states')) {
      screen.states = v.states.map((s, i) => checkState(r, s, pointer(p, i), i, sc, widths, stateIds));
    }
  }
  const data = screen.data === true || sc.hasData;
  if (data && Array.isArray(screen.states)) {
    const kinds = new Set(screen.states.map((s) => s?.kind));
    for (const kind of DATA_STATE_KINDS) {
      if (!kinds.has(kind) && !(screen.notApplicable && screen.notApplicable[kind] !== undefined)) {
        r.add(path, `data screen ${quote(screen.id ?? '')} has no ${kind} state (add one, or notApplicable.${kind} with a reason)`);
      }
    }
  }
  return { screen, data, stateIds };
}

// --- document -----------------------------------------------------------------------------

/**
 * Validates a whole mockup.json value (as parsed from JSON). Returns
 * { ok: true, mockup (canonical: keys in schema order, hex in lower case, CRLF -> LF, no defaults added),
 *   shots [{screen, state, width, name}], dataScreens [ids], dimensions {page, screens} }
 * or { ok: false, errors [{path (JSON pointer), message}] (at most LIMITS.errors), errorCount }.
 */
export function validateMockup(value) {
  const r = new Report();
  const fail = () => ({ ok: false, errors: r.errors, errorCount: r.count });
  let size;
  let tooDeep = false;
  try {
    size = JSON.stringify(value)?.length;
  } catch (e) {
    size = undefined;
    tooDeep = e instanceof RangeError;
  }
  if (size === undefined) {
    r.add('', tooDeep ? 'the document is nested too deeply to read' : 'the document is not JSON data');
    return fail();
  }
  if (size > LIMITS.maxBytes) {
    r.add('', `the document is ${size} characters as JSON, at most ${LIMITS.maxBytes}: fewer screens, states or components`);
    return fail();
  }
  if (!isObject(value)) {
    r.add('', `the document must be a JSON object (got ${quote(value)})`);
    return fail();
  }
  checkKeys(r, value, '', TOP_KEYS, 'the document');
  const mockup = {};
  if (!own(value, 'version')) r.add('', `the document needs "version": ${MOCKUP_VERSION}`);
  else if (value.version !== MOCKUP_VERSION) r.add('/version', `must be ${MOCKUP_VERSION} (got ${quote(value.version)})`);
  else mockup.version = MOCKUP_VERSION;
  if (!own(value, 'title')) r.add('', 'the document needs "title"');
  else mockup.title = checkString(r, value.title, '/title', LIMITS.label, true);
  if (!own(value, 'language')) r.add('', 'the document needs "language" (two lower-case letters, the page language)');
  else if (typeof value.language === 'string' && LANGUAGE_RE.test(value.language)) mockup.language = value.language;
  else r.add('/language', `must be two lower-case letters such as "en" (got ${quote(value.language)})`);
  if (own(value, 'theme')) mockup.theme = checkTheme(r, value.theme, '/theme');
  const refs = [];
  const shots = [];
  const dataScreens = [];
  const states = new Map();
  if (!own(value, 'screens')) r.add('', 'the document needs "screens" (at least one)');
  else if (checkArray(r, value.screens, '/screens', 1, LIMITS.screens, 'screens')) {
    const seen = new Map();
    mockup.screens = value.screens.map((s, i) => {
      const path = pointer('/screens', i);
      const checked = checkScreen(r, s, path, refs);
      if (!checked) return undefined;
      const { screen, data, stateIds } = checked;
      if (screen.id !== undefined) {
        if (seen.has(screen.id)) r.add(pointer(path, 'id'), `duplicate screen id ${quote(screen.id)} (also at ${seen.get(screen.id)})`);
        else {
          seen.set(screen.id, pointer(path, 'id'));
          states.set(screen.id, stateIds);
        }
        if (data) dataScreens.push(screen.id);
      }
      for (const state of screen.states ?? []) {
        for (const width of state?.widths ?? screen.widths ?? WIDTH_NAMES) {
          const shot = { screen: screen.id, state: state?.id, width };
          shots.push({ ...shot, name: pngName(shot) });
        }
      }
      return screen;
    });
    if (shots.length > LIMITS.shots) r.add('/screens', `${shots.length} PNGs (screens x states x widths), at most ${LIMITS.shots}: fewer states or widths`);
  }
  for (const ref of refs) {
    const target = states.get(ref.screen);
    if (!target) r.add(pointer(ref.path, 'screen'), `unknown screen ${quote(ref.screen)}`);
    else if (ref.state !== undefined && !target.has(ref.state)) r.add(pointer(ref.path, 'state'), `unknown state ${quote(ref.state)} of screen ${quote(ref.screen)}`);
  }
  if (r.count) return fail();
  return { ok: true, mockup, shots, dataScreens, dimensions: dimensionsOf(mockup) };
}

/**
 * Validates the text of a mockup.json file (the one measure for writing and reading):
 * over FILE_MAX_BYTES UTF-8 bytes is refused before parsing, then JSON.parse, then validateMockup
 * (LIMITS.maxBytes on the compact form). Returns what validateMockup returns.
 */
export function validateMockupText(text) {
  const failed = (message) => ({ ok: false, errors: [{ path: '', message }], errorCount: 1 });
  if (typeof text !== 'string') return failed('the file content must be text');
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > FILE_MAX_BYTES) return failed(`the file is ${bytes} bytes, at most ${FILE_MAX_BYTES}: fewer screens, states or components`);
  let value;
  try {
    value = JSON.parse(text);
  } catch (e) {
    if (e instanceof RangeError) return failed('the file is nested too deeply to read');
    // The parser's message quotes the input; only the position is kept.
    const at = /position (\d+)/.exec(String(e?.message))?.[1];
    return failed(`the file is not valid JSON${at ? ` (at character ${at})` : ''}`);
  }
  return validateMockup(value);
}

// --- dimensions -------------------------------------------------------------

function dimensionValue(key, v) {
  if (key === 'columns') {
    if (!Array.isArray(v) || !v.some((t) => typeof t === 'number' || FR_RE.test(t))) return undefined;
    return v.map((t) => (typeof t === 'number' ? `${t}px` : t)).join(' ');
  }
  if (key === 'aspectRatio') return v;
  if (typeof v === 'number') return `${v}px`;
  if (typeof v === 'string' && PERCENT_RE.test(v)) return v;
  return undefined;
}

function styleRows(rows, label, style, state) {
  for (const [suffix, s] of [['', style], [' (mobile)', style.mobile]]) {
    if (!s) continue;
    for (const key of DIMENSION_KEYS) {
      if (!own(s, key)) continue;
      const value = dimensionValue(key, s[key]);
      if (value !== undefined) rows.push(state === undefined ? { node: label, property: `${key}${suffix}`, value } : { node: label, property: `${key}${suffix}`, value, state });
    }
  }
}

function nodeRows(rows, node, isRoot, state) {
  if (node.style) styleRows(rows, node.id ?? (isRoot ? '(screen)' : `(${node.type})`), node.style, state);
  for (const child of node.children ?? []) nodeRows(rows, child, false, state);
}

/**
 * Only the dimensions given explicitly: px / % lengths and spacing, px / fr tracks in columns,
 * aspectRatio, theme.breakpoint ("(page)" row). Tokens and catalog defaults are never listed.
 * Rows from a state's replacement carry state: <state id>. Input: a canonical (validated) mockup.
 */
export function dimensionsOf(mockup) {
  const page = mockup.theme?.breakpoint !== undefined ? [{ node: '(page)', property: 'breakpoint', value: `${mockup.theme.breakpoint}px` }] : [];
  const screens = mockup.screens.map((screen) => {
    const rows = [];
    nodeRows(rows, screen.root, true, undefined);
    for (const state of screen.states) {
      for (const node of Object.values(state.replace ?? {})) if (node) nodeRows(rows, node, false, state.id);
    }
    return { screen: screen.id, rows };
  });
  return { page, screens };
}

// --- catalog summary (mockup_catalog) ------------------------------------------------

function describeProp(spec) {
  const req = spec.required ? ' (required)' : '';
  switch (spec.kind) {
    case 'label':
      return `text up to ${LIMITS.label} characters${req}`;
    case 'text':
      return `text up to ${LIMITS.text} characters, line breaks allowed${req}`;
    case 'enum':
      return `one of: ${spec.values.join(', ')}${req}`;
    case 'int':
      return `whole number ${spec.min}-${spec.max}${req}`;
    case 'bool':
      return 'true or false';
    case 'index':
      return 'index of the active item (0 = the first)';
    case 'labels':
      return `array of ${spec.min ? `${spec.min}-${spec.max}` : `up to ${spec.max}`} texts (each up to ${LIMITS.label} characters)${req}`;
    case 'rows':
      return `array of up to ${LIMITS.tableRows} rows, each an array of cell texts (at most one per column)`;
    case 'items':
      return `array of 1-${LIMITS.items} items {label (required)${spec.meta ? ', meta' : ''}, to}${req}`;
    case 'to':
      return 'link {screen (required), state}: opens that screen in that state (its default state when state is left out)';
    default:
      throw new Error(`unknown prop kind ${spec.kind}`);
  }
}

function describeStyle(spec) {
  const where = spec.containers ? ' (containers only)' : spec.only ? ` (${spec.only.join(', ')} only)` : '';
  if (spec.help) return `${spec.help}${where}`;
  if (spec.kind === 'enum') return `one of: ${spec.values.join(', ')}${where}`;
  if (spec.kind === 'bool') return `true or false${where}`;
  if (spec.kind === 'color') return `a colour token (${TOKENS.color.join(', ')}) or "#rgb" / "#rrggbb"${where}`;
  throw new Error(`no description for style kind ${spec.kind}`);
}

const deepFreeze = (v) => {
  if (v && typeof v === 'object') {
    for (const k of Object.keys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
};

/** A small valid document (also checked by the unit tests), frozen at every level. */
export const EXAMPLE = deepFreeze({
  version: 1,
  title: 'Orders',
  language: 'en',
  theme: { accent: '#2563eb' },
  screens: [
    {
      id: 'orders',
      title: 'Orders',
      root: {
        type: 'stack',
        id: 'main',
        children: [
          { type: 'header', title: 'Orders', children: [{ type: 'button', label: 'New order', to: { screen: 'new-order' } }] },
          { type: 'table', id: 'orders-table', columns: ['Number', 'Customer', 'Total'], rows: [['1001', 'Ann Smith', '120.00']] },
        ],
      },
      states: [
        { id: 'default', kind: 'default', title: 'Orders listed' },
        { id: 'empty', kind: 'empty', title: 'No orders', replace: { 'orders-table': { type: 'empty', title: 'No orders yet', action: 'New order' } } },
        { id: 'loading', kind: 'loading', replace: { 'orders-table': { type: 'loading', variant: 'skeleton' } } },
        { id: 'error', kind: 'error', replace: { 'orders-table': { type: 'error', text: 'The orders could not be loaded.', action: 'Try again' } } },
      ],
    },
    {
      id: 'new-order',
      title: 'New order',
      widths: ['desktop'],
      root: {
        type: 'card',
        id: 'form',
        title: 'New order',
        style: { maxWidth: 480 },
        children: [
          { type: 'input', label: 'Customer', required: true },
          { type: 'button', label: 'Save', to: { screen: 'orders' } },
        ],
      },
      states: [{ id: 'default', kind: 'default' }],
    },
  ],
});

/** The format as compact JSON data, built from the tables above (the builder's catalog). */
export function catalogSummary() {
  return {
    version: MOCKUP_VERSION,
    document: {
      version: `${MOCKUP_VERSION} (required)`,
      title: `text up to ${LIMITS.label} characters (required)`,
      language: 'two lower-case letters, the page language (required)',
      theme: 'theme tokens (optional, see theme)',
      screens: `1-${LIMITS.screens} screens (required)`,
    },
    screen: {
      id: 'id (required)',
      title: `text up to ${LIMITS.label} characters (required)`,
      widths: `non-empty subset of ${WIDTH_NAMES.join(', ')} (default: both)`,
      height: `{desktop, mobile}: PNG height in px (${SCREEN_HEIGHT.min}-${SCREEN_HEIGHT.max}) instead of the preset, for long screens`,
      data: 'true when the screen shows data (a table or list in its root or in a state\'s replacement makes it a data screen anyway)',
      notApplicable: `{empty, loading, error}: the reason (up to ${LIMITS.label} characters) why a data screen has no such state`,
      root: 'the default component tree (required)',
      states: `1-${LIMITS.statesPerScreen} states (required); the first is kind "default" (the root itself)`,
    },
    state: {
      id: 'id (required)',
      kind: `one of: ${STATE_KINDS.join(', ')} (required; only the first state is "default")`,
      title: `text up to ${LIMITS.label} characters`,
      widths: 'subset of the screen widths (default: the screen widths)',
      replace: 'object: component id of the root -> a component (shown instead) or null (removed); not on the default state; a replacement may reuse the ids of the part it replaces (its top component also the replaced id), no other id of the root',
    },
    component: {
      type: 'one of the components (required)',
      id: 'id, unique in the screen; needed for replace',
      style: 'style keys (see style)',
      children: 'array of components (containers only)',
    },
    components: Object.fromEntries(COMPONENT_TYPES.map((type) => {
      const c = COMPONENTS[type];
      const props = Object.fromEntries(Object.entries(c.props).map(([name, spec]) => [name, describeProp(spec)]));
      return [type, c.container ? { group: c.group, container: true, props } : { group: c.group, props }];
    })),
    style: Object.fromEntries(Object.entries(STYLE_KEYS).map(([key, spec]) => [key, describeStyle(spec)])),
    theme: Object.fromEntries(Object.entries(THEME_KEYS).map(([key, spec]) => [key, spec.help ?? `one of: ${spec.values.join(', ')}`])),
    widths: WIDTHS,
    defaults: {
      sidebar: `width ${DEFAULT_SIZES.sidebarWidth}px`,
      header: `min-height ${DEFAULT_SIZES.headerMinHeight}px`,
      modal: `width ${DEFAULT_SIZES.modalWidth}px (at most the screen width)`,
      grid: `columns of at least ${DEFAULT_SIZES.gridMinColumn}px, as many as fit (without style.columns)`,
      image: `min-height ${DEFAULT_SIZES.imageMinHeight}px`,
      alert: `toast max-width ${DEFAULT_SIZES.toastMaxWidth}px`,
    },
    limits: {
      characters: LIMITS.maxBytes,
      screens: LIMITS.screens,
      statesPerScreen: LIMITS.statesPerScreen,
      componentsPerScreen: LIMITS.nodesPerScreen,
      depth: LIMITS.depth,
      label: LIMITS.label,
      text: LIMITS.text,
      items: LIMITS.items,
      tableColumns: LIMITS.tableColumns,
      tableRows: LIMITS.tableRows,
      pngs: LIMITS.shots,
    },
    rules: [
      `Ids: lower-case letters, digits and single hyphens, starting with a letter, at most ${LIMITS.id} characters ("--" is not allowed).`,
      `A data screen (data: true, or a table or list in its root or in a state's replacement) needs a state of each kind ${DATA_STATE_KINDS.join(', ')}, or notApplicable.<kind> with the reason.`,
      'Every link (to) must name an existing screen and, when given, one of its states.',
      "A table's `to` makes every row a link to that screen (list -> details).",
      'Write characters directly, never HTML entities: "&oacute;" is shown literally, write "ó". No HTML, CSS or URLs anywhere: all text is shown as text.',
      'Unknown keys are errors. Set dimensions (px, %, fr, aspectRatio, theme.breakpoint) only when they were asked for: they are listed in the dimensions table.',
    ],
    example: EXAMPLE,
  };
}
