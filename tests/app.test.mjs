// The app window's server side: the session logic, who may reach the server, the waiting command
// and the whole way window -> Claude -> window (Claude is played by the test).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { PLUGIN_ROOT, tempDir } from './helpers/paths.mjs';
import { smallMockup } from './helpers/mockup-fixtures.mjs';
import { startMcpServer } from './helpers/mcp-client.mjs';

const load = (name) => import(new URL(`../plugins/jira-companion-demo/scripts/${name}`, import.meta.url));
const { Session } = await load('app/session.mjs');
const { startApp } = await load('app/server.mjs');
const { openWindow } = await load('app/open-window.mjs');
const store = await load('lib/store.mjs');
const WAIT_SCRIPT = path.join(PLUGIN_ROOT, 'scripts', 'app', 'wait.mjs');

const SCREENS = { kind: 'screens', title: 'Sign in page', screens: [{ title: 'Sign in', purpose: 'Where the user signs in.', versions: ['normal', 'wrong password'] }], assumptions: ['No registration.'] };
const code = (expected) => (err) => err.code === expected;

/** A session with an accepted list of screens, its build request taken by Claude. */
async function building(home) {
  const s = new Session(home);
  s.submit({ action: 'propose', text: 'a sign-in page', language: 'en' });
  const { requestId } = await s.wait();
  assert.deepEqual(s.reply({ requestId, ...SCREENS }), { accepted: true });
  s.submit({ action: 'build', language: 'en' });
  return { s, request: await s.wait() };
}
async function write(s, home, slug, doc = smallMockup()) {
  assert.equal((await store.writeMockup(home, slug, doc)).written, true);
  s.noteWrite(slug);
}

describe('session', () => {
  test('propose -> screens -> build -> done; each request carries only what is needed', async (t) => {
    const home = tempDir(t);
    const s = new Session(home);
    assert.deepEqual([s.snapshot().started, s.snapshot().listening], [false, false]);
    const waiting = s.wait();
    assert.deepEqual([s.snapshot().started, s.snapshot().listening], [true, true]);
    s.submit({ action: 'propose', text: '  a sign-in page ', language: 'en' });
    const request = await waiting;
    assert.deepEqual(request, { requestId: request.requestId, action: 'propose', language: 'en', text: 'a sign-in page' });
    assert.equal(s.reply({ requestId: request.requestId, kind: 'progress', text: 'Thinking' }).accepted, true);
    assert.equal(s.snapshot().request.progress, 'Thinking');
    s.reply({ requestId: request.requestId, ...SCREENS });
    assert.equal(s.snapshot().request, null);
    s.submit({ action: 'build', language: 'en' });
    const build = await s.wait();
    assert.equal(build.slug, 'sign-in-page');
    assert.equal(build.description, 'a sign-in page');
    assert.deepEqual(build.proposal.screens, SCREENS.screens);
    await write(s, home, build.slug);
    assert.deepEqual(s.reply({ requestId: build.requestId, kind: 'done', text: 'Ready.' }), { accepted: true });
    const after = s.snapshot();
    assert.equal(after.result.slug, 'sign-in-page');
    assert.equal(after.proposal, null);
    assert.deepEqual(after.messages.map((m) => m.from), ['you', 'claude']);
  });

  test('"done" is not believed: nothing written, other screens', async (t) => {
    const home = tempDir(t);
    const { s, request } = await building(home);
    const done = { requestId: request.requestId, kind: 'done', text: 'Ready.' };
    assert.equal(s.reply(done).reason, 'not-written');
    const other = smallMockup();
    other.screens[0].title = 'Something else';
    await write(s, home, request.slug, other);
    const r = s.reply(done);
    assert.deepEqual([r.reason, r.missing, r.extra], ['screens-differ', ['Sign in'], ['Something else']]);
    await write(s, home, request.slug);
    assert.equal(s.reply(done).accepted, true);
  });

  test('a mockup saved before the request does not count as its result', async (t) => {
    const home = tempDir(t);
    const s = new Session(home);
    await write(s, home, 'old');
    s.submit({ action: 'change', slug: 'old', text: 'blue', language: 'pl' });
    const { requestId, ...rest } = await s.wait();
    assert.deepEqual(rest, { action: 'change', language: 'pl', text: 'blue', slug: 'old' });
    assert.equal(s.reply({ requestId, kind: 'done', text: 'Ready.' }).reason, 'not-written');
  });

  test('one request at a time; a stopped request accepts no answer', async (t) => {
    const s = new Session(tempDir(t));
    s.submit({ action: 'propose', text: 'one', language: 'en' });
    assert.throws(() => s.submit({ action: 'propose', text: 'two', language: 'en' }), code('busy'));
    const { requestId } = await s.wait();
    s.cancel();
    assert.equal(s.reply({ requestId, ...SCREENS }).reason, 'cancelled');
    assert.equal(s.snapshot().proposal, null);
    s.submit({ action: 'propose', text: 'three', language: 'en' });
    assert.equal('description' in (await s.wait()), false, 'the stopped words do not come along');
  });

  test('only known actions, real mockups and texts of a sensible size', (t) => {
    const s = new Session(tempDir(t));
    const ok = { action: 'propose', text: 'x', language: 'en' };
    for (const [bad, expected] of [
      [{ ...ok, action: 'run' }, 'bad-request'], [{ ...ok, language: 'de' }, 'bad-request'], [{ ...ok, text: ' ' }, 'bad-request'], [{ ...ok, text: 'x'.repeat(4001) }, 'too-long'],
      [{ ...ok, action: 'build' }, 'no-proposal'], [{ ...ok, action: 'change', slug: '../x' }, 'no-mockup'], [{ ...ok, action: 'change', slug: 'none' }, 'no-mockup'],
    ]) assert.throws(() => s.submit(bad), code(expected), JSON.stringify(bad).slice(0, 80));
    assert.equal(s.snapshot().request, null);
  });

  test('a question, then its answer: the first words come along; a changed list brings the old one', async (t) => {
    const s = new Session(tempDir(t));
    s.submit({ action: 'propose', text: 'an app', language: 'en' });
    s.reply({ requestId: (await s.wait()).requestId, kind: 'message', text: 'What is it for?' });
    s.submit({ action: 'propose', text: 'signing in', language: 'en' });
    const second = await s.wait();
    assert.deepEqual([second.description, second.text], ['an app', 'signing in']);
    s.reply({ requestId: second.requestId, ...SCREENS });
    s.submit({ action: 'propose', text: 'add help', language: 'en' });
    const third = await s.wait();
    assert.equal(third.previousProposal.title, 'Sign in page');
    s.reply({ requestId: third.requestId, ...SCREENS });
    s.startOver();
    assert.equal(s.snapshot().proposal, null);
  });

  test('a request that was sent before Claude listens waits for it; a lost one is sent again', async (t) => {
    const s = new Session(tempDir(t));
    s.submit({ action: 'propose', text: 'x', language: 'en' });
    assert.equal(s.snapshot().listening, false);
    const first = await s.wait();
    s.requeue(first.requestId);
    assert.deepEqual(await s.wait(undefined, { again: true }), first);
  });

  test('Claude waits again without an answer: the request ends and the window says so', async (t) => {
    const s = new Session(tempDir(t));
    s.submit({ action: 'propose', text: 'x', language: 'en' });
    await s.wait();
    s.wait();
    assert.equal(s.snapshot().request, null);
    assert.equal(s.snapshot().messages.at(-1).text, 'unanswered');
    s.end();
  });

  test('a closed window ends the waiting, a reload does not', async (t) => {
    const s = new Session(tempDir(t));
    const waiting = s.wait();
    s.windowBye();
    s.windowSeen();
    s.tick(Date.now() + 60_000);
    assert.equal(s.snapshot().listening, true);
    s.windowBye();
    s.tick();
    assert.ok(s.waiter, 'not yet: it may be a reload');
    s.tick(Date.now() + 9000);
    assert.deepEqual(await waiting, { action: 'closed', reason: 'window-closed' });
  });

  test('freeSlug: Polish letters, nothing usable, a taken name', async (t) => {
    const home = tempDir(t);
    assert.equal(store.freeSlug(home, 'Zażółć gęślą jaźń - Łódź!'), 'zazolc-gesla-jazn-lodz');
    assert.equal(store.freeSlug(home, '日本'), 'mockup');
    assert.equal(store.freeSlug(home, 'CON'), 'mockup');
    assert.ok(store.isSlug(store.freeSlug(home, 'word '.repeat(40))));
    await store.writeMockup(home, 'mockup', smallMockup());
    assert.equal(store.freeSlug(home, '!'), 'mockup-2');
  });
});

describe('server', () => {
  async function start(t, options) {
    const home = tempDir(t);
    const app = await startApp(home, { language: 'en', ...options });
    t.after(() => app.stop());
    return { home, app };
  }
  /** Enters through the one-time link, as the window does. */
  async function enter(app) {
    const res = await fetch(app.link(), { redirect: 'manual' });
    assert.equal(res.status, 302);
    const set = res.headers.get('set-cookie');
    assert.match(set, /HttpOnly; SameSite=Strict/);
    const cookie = set.split(';')[0];
    return {
      get: (p) => fetch(app.origin + p, { headers: { cookie } }),
      post: (p, body, headers = {}) => fetch(app.origin + p, { method: 'POST', headers: { cookie, origin: app.origin, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }),
    };
  }

  test('without the cookie nothing is shown; a link works once', async (t) => {
    const { app } = await start(t);
    for (const p of ['/', '/app.js', '/api/state', '/preview/hair-salon/services--default.html', '/nope']) assert.equal((await fetch(app.origin + p)).status, 403, p);
    const link = app.link();
    assert.equal((await fetch(link, { redirect: 'manual' })).status, 302);
    assert.equal((await fetch(link, { redirect: 'manual' })).status, 403);
    assert.equal((await fetch(`${app.origin}/open?t=x`)).status, 403);
    assert.equal((await fetch(`${app.origin}/agent/wait`)).status, 403);
    assert.equal((await fetch(`${app.origin}/agent/wait`, { headers: { 'x-jca-key': 'wrong' } })).status, 403);
  });

  test('another web page cannot act for the user; another host name is refused', async (t) => {
    const { app } = await start(t);
    const win = await enter(app);
    for (const origin of ['https://evil.example', 'null', '']) assert.equal((await win.post('/api/example', { language: 'en' }, { origin })).status, 403, origin);
    const http = await import('node:http');
    const status = await new Promise((resolve) => http.get(`${app.origin}/open?t=x`, { headers: { host: 'evil.example' } }, (res) => (res.resume(), resolve(res.statusCode))));
    assert.equal(status, 403);
  });

  test('the window: pages with a strict policy, the example, its details and its preview', async (t) => {
    const { app } = await start(t);
    const win = await enter(app);
    for (const [p, type] of [['/', 'text/html'], ['/app.css', 'text/css'], ['/app.js', 'text/javascript']]) {
      const res = await win.get(p);
      assert.equal(res.status, 200);
      assert.ok(res.headers.get('content-type').startsWith(type));
      assert.match(res.headers.get('content-security-policy'), /default-src 'none'; script-src 'self'/);
    }
    const { slug } = await (await win.post('/api/example', { language: 'en' })).json();
    const details = await (await win.get(`/api/mockup?slug=${slug}`)).json();
    assert.equal(details.screens.length, 6);
    const page = await win.get(`/preview/${slug}/${details.screens[0].states[0].page}`);
    assert.match(page.headers.get('content-security-policy'), /script-src 'none'/);
    const html = await page.text();
    assert.match(html, /href="stylists--default\.html"/);
    assert.doesNotMatch(html, /class="mk-bar"/);
    assert.equal((await (await win.get('/api/state')).json()).mockups[0].slug, slug);
    for (const p of [`/preview/${slug}/nope.html`, '/preview/nope/index.html', '/preview/..%2f/index.html', '/index.html']) assert.equal((await win.get(p)).status, 404, p);
    assert.deepEqual(await (await win.get('/api/mockup?slug=../x')).json(), { error: 'no-mockup' });
  });

  test('bad requests are answered, not crashed on', async (t) => {
    const { app } = await start(t);
    const win = await enter(app);
    assert.deepEqual(await (await win.post('/api/request', '{')).json(), { error: 'bad-request' });
    assert.deepEqual(await (await win.post('/api/request', '[]')).json(), { error: 'bad-request' });
    assert.deepEqual(await (await win.post('/api/request', JSON.stringify({ text: 'x'.repeat(70_000) }))).json(), { error: 'too-long' });
    assert.equal((await win.post('/api/nope', {})).status, 404);
    assert.equal((await win.post('/api/constructor', {})).status, 404);
    assert.equal((await win.get('/api/state')).status, 200);
  });

  test('the waiting command: survives long waiting, prints one request, ends with the session', async (t) => {
    const { home, app } = await start(t, { waitMs: 100 });
    const win = await enter(app);
    const run = (id) => new Promise((resolve) => {
      const child = spawn(process.execPath, [WAIT_SCRIPT, id], { env: { ...process.env, JCA_DEMO_HOME: home } });
      let out = '';
      child.stdout.on('data', (d) => (out += d));
      child.on('close', (status) => resolve({ status, out: out.trim() }));
    });
    const waiting = run(app.id);
    await new Promise((resolve) => setTimeout(resolve, 1200)); // several rounds of 100 ms
    assert.equal((await (await win.get('/api/state')).json()).listening, true);
    await win.post('/api/request', { action: 'propose', text: 'Zażółć\n"x"', language: 'pl' });
    const first = await waiting;
    assert.equal(first.status, 0);
    assert.equal(first.out.split('\n').length, 1);
    assert.deepEqual([JSON.parse(first.out).action, JSON.parse(first.out).text], ['propose', 'Zażółć\n"x"']);
    const second = run(app.id);
    await new Promise((resolve) => setTimeout(resolve, 500));
    app.stop();
    assert.equal(JSON.parse((await second).out).action, 'closed');
    assert.equal(JSON.parse((await run(app.id)).out).action, 'closed', 'its file is gone');
    assert.equal((await run('../../x')).status, 2);
  });

  test('files of sessions that are gone are removed, others stay', async (t) => {
    const home = tempDir(t);
    fs.mkdirSync(path.join(home, 'app'));
    const file = (name, text) => fs.writeFileSync(path.join(home, 'app', name), text);
    file('00000001.json', JSON.stringify({ pid: 2 ** 30 }));
    file('00000002.json', '{');
    file('00000003.json', JSON.stringify({ pid: process.pid }));
    file('mine.txt', 'x');
    const app = await startApp(home);
    t.after(() => app.stop());
    assert.deepEqual(fs.readdirSync(path.join(home, 'app')).sort(), ['00000003.json', `${app.id}.json`, 'mine.txt'].sort());
  });
});

describe('through MCP', () => {
  test('app_open, a request, the builder\'s write, done; the server ends with the session', async (t) => {
    const home = tempDir(t);
    const server = await startMcpServer(home, { JCA_DEMO_BROWSER: 'none' });
    const { opened, session, link } = await server.call('app_open', { language: 'en' });
    assert.equal(opened, false);
    const { origin, key } = JSON.parse(fs.readFileSync(path.join(home, 'app', `${session}.json`), 'utf8'));
    const cookie = (await fetch(link, { redirect: 'manual' })).headers.get('set-cookie').split(';')[0];
    const { slug } = await server.call('mockup_open_example', { language: 'en' });
    const taken = fetch(`${origin}/agent/wait`, { headers: { 'x-jca-key': key } });
    await fetch(`${origin}/api/request`, { method: 'POST', headers: { cookie, origin }, body: JSON.stringify({ action: 'change', slug, text: 'new title', language: 'en' }) });
    const { requestId } = await (await taken).json();
    const done = { requestId, kind: 'done', text: 'Ready.' };
    assert.equal((await server.call('app_reply', done)).reason, 'not-written');
    const { mockup } = await server.call('mockup_read', { slug });
    await server.call('mockup_write', { slug, mockup: { ...mockup, title: 'New title' } });
    assert.deepEqual(await server.call('app_reply', done), { accepted: true });
    await server.close();
    assert.deepEqual(fs.readdirSync(path.join(home, 'app')), []);
    await assert.rejects(fetch(origin));
  });
});

test('openWindow: a window of its own, else the default browser, else false', async () => {
  const calls = [];
  const run = async (file, args) => (calls.push([file, ...args]), true);
  const env = { 'ProgramFiles(x86)': 'C:\\P', SystemRoot: 'C:\\W', PATH: '/usr/bin' };
  assert.equal(await openWindow('http://x', { platform: 'win32', env, exists: (f) => f.endsWith('msedge.exe'), run }), true);
  await openWindow('http://x', { platform: 'win32', env, exists: () => false, run });
  await openWindow('http://x', { platform: 'linux', env, exists: (f) => f === '/usr/bin/chromium', run });
  await openWindow('http://x', { platform: 'darwin', env, exists: () => false, run });
  assert.deepEqual(calls.map((c) => c.slice(0, 2)), [
    ['C:\\P\\Microsoft\\Edge\\Application\\msedge.exe', '--app=http://x'], ['C:\\W\\System32\\rundll32.exe', 'url.dll,FileProtocolHandler'],
    ['/usr/bin/chromium', '--app=http://x'], ['/usr/bin/open', 'http://x'],
  ]);
  assert.equal(await openWindow('http://x', { env: { JCA_DEMO_BROWSER: 'none' }, run }), false);
  assert.equal(await openWindow('http://x', { platform: 'linux', env, exists: () => false, run: async () => false }), false);
});

describe('the window\'s page', () => {
  const ui = (name) => fs.readFileSync(path.join(PLUGIN_ROOT, 'scripts', 'app', 'ui', name), 'utf8');

  test('both languages have the same texts and every text the page names exists', () => {
    const js = ui('app.js');
    const TEXT = new Function(`${js.slice(js.indexOf('const TEXT'), js.indexOf('const SLOW_SECONDS'))}; return TEXT;`)();
    const keys = (o) => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? keys(v).map((x) => `${k}.${x}`) : [k])).sort();
    assert.deepEqual(keys(TEXT.pl), keys(TEXT.en));
    for (const [, key] of ui('index.html').matchAll(/data-t="(\w+)"/g)) assert.equal(typeof TEXT.en[key], 'string', key);
    for (const error of ['busy', 'no-mockup', 'example-unusable', 'too-long']) assert.ok(TEXT.en.errors[error]);
  });

  test('text never becomes HTML; every id the script uses exists', () => {
    const js = ui('app.js');
    assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/);
    const ids = new Set([...ui('index.html').matchAll(/ id="([\w-]+)"/g)].map((m) => m[1]));
    for (const [, id] of js.matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(ids.has(id), id);
    assert.match(ui('index.html'), /sandbox="allow-same-origin"/);
  });
});
