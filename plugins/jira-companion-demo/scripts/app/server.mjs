// The local web server behind the app window. Only this computer can reach it (127.0.0.1), and only
// with a secret: the window gets in once with a one-time link and then has a cookie; the waiting
// command has its own key in a file of the user. Every request that changes something also needs
// the page's own Origin, so another web page cannot use the server.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inside, isSlug, listMockups, openExample, readMockup, systemLanguage, writeAtomic } from '../lib/store.mjs';
import { JiraProblem, hasToken, readIssue, readSettings, saveSettings, whoAmI } from '../lib/jira.mjs';
import { pageName, renderPage } from '../lib/mockup-html.mjs';
import { ApiError, checkKey, looksLikeKey } from '../api/client.mjs';
import { runWorker } from '../api/worker.mjs';
import { RequestError, Session } from './session.mjs';

const UI = path.join(path.dirname(fileURLToPath(import.meta.url)), 'ui');
const STATIC = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.css', ['app.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
]);
const APP_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const PREVIEW_CSP = "script-src 'none'; frame-ancestors 'self'";
const HOW_TO_OPEN = 'Type /jira-companion-demo:app in Claude Code, or start the demo again, to open the window.';
const WAIT_MS = 45_000;
const LINK_MS = 120_000;
const MAX_BODY = 64 * 1024;

const secret = () => crypto.randomBytes(24).toString('base64url');
function same(a, b) {
  const [x, y] = [Buffer.from(String(a ?? '')), Buffer.from(b)];
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function send(res, status, body, headers = {}) {
  const json = typeof body !== 'string';
  res.writeHead(status, {
    'Content-Type': json ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    ...headers,
  });
  res.end(json ? JSON.stringify(body) : body);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new RequestError('too-long');
    chunks.push(chunk);
  }
  let value;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw new RequestError('bad-request');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RequestError('bad-request');
  return value;
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

/** The file through which the waiting command finds this server; files of sessions that are gone are removed. */
async function writeSessionFile(home, id, data) {
  const dir = inside(home, 'app');
  fs.mkdirSync(dir, { recursive: true });
  for (const name of fs.readdirSync(dir)) {
    if (!/^[a-f0-9]{8}\.json$/.test(name)) continue;
    let pid;
    try {
      ({ pid } = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')));
    } catch {
      // Unreadable: removed as well.
    }
    if (!Number.isInteger(pid) || pid <= 0 || !alive(pid)) fs.rmSync(path.join(dir, name), { force: true });
  }
  const file = path.join(dir, `${id}.json`);
  await writeAtomic(file, JSON.stringify(data), 0o600);
  return file;
}

/**
 * Starts the server. home: the demo's folder. The work is done by Claude Code through the waiting
 * command, or, with api ({ key?, url? }), here with the user's API key, until the window closes
 * (onClosed). The key lives only in this object: no file, log or answer ever has it.
 */
export async function startApp(home, { language = systemLanguage(), waitMs = WAIT_MS, api, env = process.env, onClosed = () => {} } = {}) {
  const session = new Session(home);
  const id = crypto.randomBytes(4).toString('hex');
  const cookie = secret();
  const agentKey = secret();
  const links = new Map(); // one-time token -> valid until
  let origin;
  let cookieName;
  let saved = { at: 0, mockups: [] };

  const access = api && { key: api.key, url: api.url, forget: () => { access.key = undefined; } };

  const savedMockups = () => {
    if (Date.now() - saved.at > 3000) saved = { at: Date.now(), mockups: listMockups(home).slice(0, 100) };
    return saved.mockups;
  };
  const hasCookie = (req) => (req.headers.cookie ?? '').split(/;\s*/).some((c) => c.startsWith(`${cookieName}=`) && same(c.slice(cookieName.length + 1), cookie));

  function openLink(res, token) {
    const until = links.get(token);
    links.delete(token);
    if (!until || until < Date.now()) return send(res, 403, `This link was already used or is too old. ${HOW_TO_OPEN}`);
    return send(res, 302, '', { Location: '/', 'Set-Cookie': `${cookieName}=${cookie}; HttpOnly; SameSite=Strict; Path=/` });
  }

  async function agentWait(req, res, again) {
    if (access || !same(req.headers['x-jca-key'], agentKey)) return send(res, 403, 'forbidden');
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), waitMs);
    res.on('close', () => abort.abort());
    const request = await session.wait(abort.signal, { again });
    clearTimeout(timer);
    // The waiting command is gone: its request is not lost, the next one gets it.
    if (res.destroyed) return request?.requestId && session.requeue(request.requestId);
    return request ? send(res, 200, request) : send(res, 204, '');
  }

  function preview(res, slug, page) {
    const { mockup } = isSlug(slug) ? readMockup(home, slug) : {};
    for (const screen of mockup?.screens ?? []) {
      const state = screen.states.find((s) => pageName(screen.id, s.id) === page);
      if (state) return send(res, 200, renderPage(mockup, screen.id, state.id, { mode: 'render' }), { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': PREVIEW_CSP });
    }
    return send(res, 404, 'not found');
  }

  function details(slug) {
    const { mockup } = isSlug(slug) ? readMockup(home, slug) : {};
    if (!mockup) throw new RequestError('no-mockup');
    return {
      slug,
      title: mockup.title,
      screens: mockup.screens.map((s) => ({
        title: s.title,
        widths: s.widths ?? ['desktop', 'mobile'],
        states: s.states.map((x) => ({ title: x.title ?? x.id, page: pageName(s.id, x.id) })),
      })),
    };
  }

  const actions = {
    '/api/request': async (body) => {
      if (access && !access.key) throw new RequestError('no-key');
      if (body.action !== 'propose' || body.issue === undefined) return session.submit(body);
      if (session.request) throw new RequestError('busy');
      // Read here, by code: Claude gets the text of this one issue and no way into Jira.
      return session.submit(body, await readIssue(home, body.issue, env));
    },
    // Saved also when the check fails: without a token yet, or away from the company network.
    '/api/jira': async (body) => {
      await saveSettings(home, body);
      return { user: await whoAmI(home, env) };
    },
    '/api/cancel': () => session.cancel(),
    '/api/start-over': () => session.startOver(),
    '/api/bye': () => session.windowBye(),
    '/api/example': async (body) => {
      const r = await openExample(home, body.language === 'pl' ? 'pl' : 'en');
      saved.at = 0;
      if (!r.written || r.previewFailed) throw new RequestError('example-unusable');
      return { slug: r.slug };
    },
  };

  if (access) {
    actions['/api/key'] = async ({ key }) => {
      const given = typeof key === 'string' ? key.trim() : '';
      if (!looksLikeKey(given)) throw new RequestError('key-invalid');
      await checkKey(given, { url: access.url });
      access.key = given;
    };
    actions['/api/forget-key'] = () => {
      session.cancel();
      access.forget();
    };
  }

  const jiraState = () => {
    const { url, email } = readSettings(home) ?? {};
    return { url, email, hasToken: hasToken(env) };
  };

  async function handle(req, res) {
    // Only our own address: a web page that points its own name at 127.0.0.1 is refused.
    if (`http://${req.headers.host}` !== origin) return send(res, 403, 'forbidden');
    const { pathname, searchParams } = new URL(req.url, origin);
    if (req.method === 'GET' && pathname === '/open') return openLink(res, searchParams.get('t'));
    if (req.method === 'GET' && pathname === '/agent/wait') return agentWait(req, res, searchParams.has('again'));
    if (!hasCookie(req)) return send(res, 403, HOW_TO_OPEN);
    if (req.method === 'POST') {
      if (req.headers.origin !== origin) return send(res, 403, 'forbidden');
      if (!Object.hasOwn(actions, pathname)) return send(res, 404, 'not found');
      return send(res, 200, (await actions[pathname](await readBody(req))) ?? {});
    }
    if (req.method !== 'GET') return send(res, 405, 'not allowed');
    const page = /^\/preview\/([a-z0-9-]+)\/([a-z0-9-]+\.html)$/.exec(pathname);
    if (page) return preview(res, page[1], page[2]);
    if (pathname === '/api/state') {
      session.windowSeen();
      return send(res, 200, { language, mode: access ? 'api' : 'claude-code', hasKey: Boolean(access?.key), jira: jiraState(), ...session.snapshot(), mockups: savedMockups() });
    }
    if (pathname === '/api/mockup') return send(res, 200, details(searchParams.get('slug')));
    const file = STATIC.get(pathname);
    if (!file) return send(res, 404, 'not found');
    return send(res, 200, fs.readFileSync(path.join(UI, file[0]), 'utf8'), { 'Content-Type': file[1], 'Content-Security-Policy': APP_CSP });
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      if (res.headersSent || res.destroyed) return;
      if (err instanceof ApiError || err instanceof JiraProblem) send(res, 400, { error: err.code });
      else if (err instanceof RequestError) send(res, err.code === 'busy' ? 409 : 400, { error: err.code });
      else send(res, 500, { error: 'internal' });
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  origin = `http://127.0.0.1:${server.address().port}`;
  cookieName = `jca_demo_${server.address().port}`; // browsers share cookies between ports
  // Only the waiting command needs the file.
  const file = access ? undefined : await writeSessionFile(home, id, { origin, key: agentKey, pid: process.pid });
  const timer = setInterval(() => {
    // Nobody sees the result any more: with an API key the work is stopped, so it costs nothing.
    if (access && session.windowClosed()) session.cancel();
    session.tick();
  }, 2000);
  let stopped = false;

  const app = {
    id,
    origin,
    session,
    /** A link that opens the window once, within two minutes. */
    link() {
      const token = secret();
      links.set(token, Date.now() + LINK_MS);
      session.windowSeen();
      return `${origin}/open?t=${token}`;
    },
    setLanguage(value) {
      language = value;
    },
    noteWrite(slug) {
      saved.at = 0;
      session.noteWrite(slug);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      session.end();
      if (file) fs.rmSync(file, { force: true });
      server.close();
      setTimeout(() => server.closeAllConnections(), 200);
    },
  };
  if (access) {
    runWorker({ session, home, access, noteWrite: app.noteWrite })
      .catch((err) => console.error(err))
      .finally(() => {
        app.stop();
        onClosed();
      });
  }
  return app;
}
