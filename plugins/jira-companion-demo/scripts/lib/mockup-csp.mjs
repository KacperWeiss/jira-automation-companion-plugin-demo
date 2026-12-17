// the Content-Security-Policy of
// every generated mockup page. Nothing may load: no script, image, font, media, frame, object or
// connection; the page's one <style> applies only through its own sha256 hash, so a changed byte
// in the style (or any other style) is not applied. The same policy is the first bytes of each
// file (meta) and, in the render, the page server's header.
import { createHash } from 'node:crypto';

/** The CSP source of a style text: 'sha256-' + base64 of the SHA-256 of its UTF-8 bytes. */
export const styleHash = (css) => `sha256-${createHash('sha256').update(css, 'utf8').digest('base64')}`;

/** The policy for a page whose only style has the given hash (from styleHash). */
export const mockupCsp = (hash) =>
  `default-src 'none'; style-src '${hash}'; img-src 'none'; font-src 'none'; media-src 'none'; script-src 'none'; ` +
  `connect-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'`;

/** The policy as a meta element (it goes right after <!doctype html>, before anything else). */
export const cspMeta = (hash) => `<meta http-equiv="Content-Security-Policy" content="${mockupCsp(hash)}">`;
