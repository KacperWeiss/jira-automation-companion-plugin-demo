// audit scanner for generated mockup HTML (AC-safe; not shipped). It accepts only the
// generator's own vocabulary: our tag and attribute names, hrefs between our files, our id / class
// shapes, entity-escaped text and a <style> without URLs, escapes, imports or "<". The CSP meta's
// content must be exactly mockupCsp(styleHash(<the style text>)), so the scanner
// stands alone.
import { lib } from './paths.mjs';

const { mockupCsp, styleHash } = await lib('mockup-csp.mjs');

export const ALLOWED_TAGS = new Set(['html', 'head', 'meta', 'title', 'style', 'body', 'div', 'span', 'a', 'h1', 'h2', 'h3', 'h4', 'p', 'br', 'ul', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'details', 'summary', 'nav', 'header', 'aside', 'main', 'section']);
export const ALLOWED_ATTRS = new Set(['lang', 'charset', 'http-equiv', 'content', 'name', 'class', 'id', 'href', 'role', 'aria-label', 'aria-current', 'open']);
export const HREF_RE = /^(index|[a-z0-9-]+--[a-z0-9-]+)\.html$/;
export const CSP_PREFIX = '<!doctype html><meta http-equiv="Content-Security-Policy" content="';

const VALUE_RULES = {
  href: HREF_RE,
  id: /^(n-[a-z][a-z0-9-]*|x[0-9]+)$/,
  class: /^[a-z0-9 -]+$/,
  lang: /^[a-z]{2}$/,
  charset: /^utf-8$/,
  role: /^(dialog|tablist|alert)$/,
  'aria-current': /^page$/,
  'http-equiv': /^Content-Security-Policy$/,
  name: /^viewport$/,
  // content: checked in auditHtml (the viewport value, or exactly the policy for the page's style).
};
const VIEWPORT = 'width=device-width, initial-scale=1';
const TAG = /<(\/?)([a-z][a-z0-9]*)((?:\s+[a-z][a-z-]*(?:="[^"<>]*")?)*)\s*>/y;
const ATTR = /\s+([a-z][a-z-]*)(?:="([^"<>]*)")?/g;
const ENTITY = /&(?:amp|lt|gt|quot|#39|#x[0-9a-f]+);/y;

/** Returns { problems: [text], tags: Set, attrs: Set, css }. */
export function auditHtml(html) {
  const problems = [];
  const tags = new Set();
  const attrs = new Set();
  if (!html.startsWith(CSP_PREFIX)) problems.push('does not start with <!doctype html> + the CSP meta');
  for (let i = 0; i < html.length; i++) {
    if (html.charCodeAt(i) > 0x7f) {
      problems.push(`non-ASCII character at ${i}`);
      break;
    }
  }
  const styleOpen = html.split('<style').length - 1;
  const styleClose = html.split('</style').length - 1;
  if (styleOpen !== 1 || styleClose !== 1) problems.push(`expected one <style>, found ${styleOpen} / ${styleClose}`);
  const start = html.indexOf('<style>');
  const end = html.indexOf('</style>');
  const css = start >= 0 && end > start ? html.slice(start + 7, end) : '';
  for (const bad of ['<', 'url(', '\\', '@import', 'expression', 'javascript', 'http:', 'https:', '//']) {
    if (css.includes(bad)) problems.push(`style contains ${bad}`);
  }
  const rest = start >= 0 && end > start ? html.slice(0, start + 7) + html.slice(end) : html;
  let pos = rest.startsWith('<!doctype html>') ? '<!doctype html>'.length : 0;
  while (pos < rest.length) {
    const c = rest[pos];
    if (c === '<') {
      TAG.lastIndex = pos;
      const m = TAG.exec(rest);
      if (!m) {
        problems.push(`raw "<" at ${pos}: ${rest.slice(pos, pos + 30)}`);
        pos += 1;
        continue;
      }
      const name = m[2];
      tags.add(name);
      if (!ALLOWED_TAGS.has(name)) problems.push(`tag ${name}`);
      for (const [, attr, value] of m[3].matchAll(ATTR)) {
        attrs.add(attr);
        if (!ALLOWED_ATTRS.has(attr)) problems.push(`attribute ${attr}`);
        const rule = VALUE_RULES[attr];
        if (attr === 'content') {
          if (value !== VIEWPORT && value !== mockupCsp(styleHash(css))) problems.push(`content="${value}"`);
        } else if (rule && !rule.test(value ?? '')) problems.push(`${attr}="${value}"`);
        else if (!rule && value !== undefined) problems.push(`${attr} has a value`);
      }
      pos = TAG.lastIndex;
    } else if (c === '>') {
      problems.push(`raw ">" at ${pos}`);
      pos += 1;
    } else if (c === '&') {
      ENTITY.lastIndex = pos;
      if (ENTITY.exec(rest)) pos = ENTITY.lastIndex;
      else {
        problems.push(`raw "&" at ${pos}`);
        pos += 1;
      }
    } else pos += 1;
  }
  return { problems, tags, attrs, css };
}
