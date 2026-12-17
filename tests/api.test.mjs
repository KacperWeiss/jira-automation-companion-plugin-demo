// The window with an API key instead of Claude Code, against a stand-in for the Claude API.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { PLUGIN_ROOT, REPO_ROOT, tempDir } from './helpers/paths.mjs';
import { smallMockup } from './helpers/mockup-fixtures.mjs';
import { KEY, saveReply, startFakeApi, textReply } from './helpers/fake-api.mjs';

const load = (name) => import(new URL(`../plugins/jira-companion-demo/scripts/${name}`, import.meta.url));
const { startApp } = await load('app/server.mjs');
const { checkKey, costOf, looksLikeKey, streamMessage } = await load('api/client.mjs');
const { documentRules } = await load('api/worker.mjs');
const store = await load('lib/store.mjs');

const PLAN = { kind: 'screens', message: '', title: 'Sign in page', screens: [{ title: 'Sign in', purpose: 'Where the user signs in.', versions: ['normal'] }], assumptions: ['No registration.'] };

async function start(t, replies, { key = KEY } = {}) {
  const home = tempDir(t);
  const api = await startFakeApi(t, replies);
  let closed = false;
  const app = await startApp(home, { language: 'en', api: { key, url: api.url }, onClosed: () => { closed = true; } });
  t.after(() => app.stop());
  const cookie = (await fetch(app.link(), { redirect: 'manual' })).headers.get('set-cookie').split(';')[0];
  const post = async (p, body = {}) => {
    const res = await fetch(app.origin + p, { method: 'POST', headers: { cookie, origin: app.origin }, body: JSON.stringify(body) });
    return { status: res.status, ...(await res.json()) };
  };
  const state = async () => (await fetch(`${app.origin}/api/state`, { headers: { cookie } })).json();
  const until = async (done) => {
    for (let i = 0; i < 200; i++) {
      const s = await state();
      if (done(s)) return s;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(`timeout: ${JSON.stringify(await state())}`);
  };
  /** Sends a request and waits until it is answered. */
  const ask = async (body) => {
    assert.equal((await post('/api/request', { language: 'en', ...body })).status, 200);
    return until((s) => !s.request);
  };
  return { home, api, app, post, state, until, ask, isClosed: () => closed };
}

describe('with an API key', () => {
  test('describe -> list -> build -> change: what is sent, what is shown, what it cost', async (t) => {
    const changed = { ...smallMockup(), title: 'Zażółć 日本' };
    const w = await start(t, [textReply(PLAN), saveReply({ mockup: smallMockup(), summary: 'All done.' }), saveReply({ mockup: changed, summary: 'New title.' })]);
    let s = await w.ask({ action: 'propose', text: 'a sign-in page' });
    assert.equal(s.mode, 'api');
    assert.deepEqual(s.proposal.screens, PLAN.screens);
    s = await w.ask({ action: 'build' });
    assert.equal(s.result.slug, 'sign-in-page');
    assert.equal(s.messages.at(-1).text, 'All done.');
    s = await w.ask({ action: 'change', slug: 'sign-in-page', text: 'new title' });
    assert.equal(store.readMockup(w.home, 'sign-in-page').mockup.title, 'Zażółć 日本');

    const [plan, build, change] = w.api.requests;
    assert.equal(plan.body.model, 'claude-opus-5-5');
    assert.equal(plan.body.output_config.format.type, 'json_schema');
    assert.deepEqual(JSON.parse(plan.body.messages[0].content), { language: 'English', text: 'a sign-in page' });
    assert.equal(build.body.model, 'claude-sonnet-5-5');
    assert.deepEqual(build.body.tools.map((x) => x.name), ['save_mockup']);
    assert.deepEqual(JSON.parse(build.body.messages[0].content).accepted.screens, PLAN.screens);
    assert.deepEqual(change.body.system, build.body.system, 'the cached part never changes');
    assert.equal(JSON.parse(change.body.messages[0].content).mockup.title, smallMockup().title);
    for (const { headers, body } of w.api.requests) {
      assert.equal(headers['anthropic-version'], '2026-10-21');
      assert.equal(body.stream, true);
      for (const gone of ['temperature', 'top_p', 'tool_choice', 'thinking']) assert.equal(gone in body, false, gone);
    }
    const one = costOf('claude-sonnet-5-5', { input_tokens: 1000, output_tokens: 500 });
    assert.ok(Math.abs(s.cost.last - one) < 1e-9);
    assert.ok(Math.abs(s.cost.total - (2 * one + costOf('claude-opus-5-5', { input_tokens: 1000, output_tokens: 500 }))) < 1e-9);
  });

  test('a wrong document is sent back to fix, with the conversation unchanged', async (t) => {
    const other = smallMockup();
    other.screens[0].title = 'Something else';
    const w = await start(t, [textReply(PLAN), saveReply({ mockup: { version: 9 }, summary: 'x' }), saveReply('{"mockup": {', 'toolu_2'), saveReply({ mockup: smallMockup(), summary: 'Fixed.' }, 'toolu_3')]);
    await w.ask({ action: 'propose', text: 'x' });
    assert.equal((await w.ask({ action: 'build' })).messages.at(-1).text, 'Fixed.');
    const { messages } = w.api.requests.at(-1).body;
    assert.deepEqual(messages.map((m) => m.role), ['user', 'assistant', 'user', 'assistant', 'user']);
    assert.deepEqual(messages[1].content[0], { type: 'thinking', thinking: '', signature: 'sig' });
    assert.equal(JSON.parse(messages[2].content[0].content).reason, 'invalid');
    assert.deepEqual([messages[4].content[0].tool_use_id, messages[4].content[0].is_error], ['toolu_2', true]);
    assert.equal('invalidInput' in messages[3].content[1], false);

    w.api.replies.push(textReply(PLAN), ...[1, 2, 3].map(() => saveReply({ mockup: other, summary: 'x' })));
    await w.ask({ action: 'propose', text: 'x' });
    const s = await w.ask({ action: 'build' });
    assert.deepEqual([s.messages.at(-1).text, s.messages.at(-1).slug, Boolean(s.proposal)], ['not-built', undefined, true]);
    assert.deepEqual(JSON.parse(w.api.requests.at(-1).body.messages.at(-1).content[0].content).missing, ['Sign in']);
  });

  test('a question about the mockup is answered and changes nothing; the list can be a question too', async (t) => {
    const w = await start(t, [textReply('Only the buttons.'), textReply({ ...PLAN, kind: 'message', message: 'What is it for?' })]);
    await store.writeMockup(w.home, 'mine', smallMockup());
    let s = await w.ask({ action: 'change', slug: 'mine', text: 'what changed?' });
    assert.deepEqual([s.messages.at(-1).text, s.messages.at(-1).slug, s.result], ['Only the buttons.', 'mine', null]);
    s = await w.ask({ action: 'propose', text: 'an app' });
    assert.deepEqual([s.messages.at(-1).text, s.proposal], ['What is it for?', null]);
  });

  test('each problem has its own words; the window keeps working', async (t) => {
    const retryNow = { 'retry-after': '0' };
    const w = await start(t, []);
    await store.writeMockup(w.home, 'mine', smallMockup());
    for (const [replies, code, detail] of [
      [[{ status: 400, error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } }], 'api-failed', 'Your credit balance is too low'],
      [[{ status: 402, error: { type: 'billing_error', message: 'Pay' } }], 'no-credit', 'Pay'],
      [[1, 2, 3].map(() => ({ status: 429, error: { type: 'rate_limit_error' }, headers: retryNow })), 'rate-limited'],
      [[{ ...textReply('x'), error: { type: 'overloaded_error', message: 'Overloaded' } }], 'overloaded'],
      [[{ ...textReply(''), stop: 'refusal' }], 'refused'],
      [[{ ...saveReply('{"mock'), stop: 'max_tokens' }], 'too-big'],
    ]) {
      w.api.replies.push(...replies);
      const m = (await w.ask({ action: 'change', slug: 'mine', text: 'x' })).messages.at(-1);
      assert.deepEqual([m.text, m.detail, m.code, m.slug], [code, detail, true, 'mine']);
    }
    w.api.replies.push({ status: 529, error: { type: 'overloaded_error' }, headers: retryNow }, textReply('Hello.'));
    assert.equal((await w.ask({ action: 'change', slug: 'mine', text: 'x' })).messages.at(-1).text, 'Hello.', 'tried again by itself');
  });

  test('stopping a request stops the paid work and counts what was used', async (t) => {
    const w = await start(t, [{ hang: true }, textReply(PLAN)]);
    await w.post('/api/request', { action: 'propose', text: 'x', language: 'en' });
    await w.until(() => w.api.requests.length === 1);
    await new Promise((resolve) => setTimeout(resolve, 100));
    await w.post('/api/cancel');
    const s = await w.until(() => w.api.closed.length === 1);
    assert.deepEqual([w.api.closed[0], s.messages.at(-1).text], ['cut', 'cancelled']);
    assert.ok((await w.until((x) => x.cost.total > 0)).cost.total > costOf('claude-opus-5-5', { input_tokens: 1000 }));
    assert.ok((await w.ask({ action: 'propose', text: 'y' })).proposal);
  });

  test('a closed window stops the work and ends the program', async (t) => {
    const w = await start(t, [{ hang: true }]);
    await w.post('/api/request', { action: 'propose', text: 'x', language: 'en' });
    while (!w.api.requests.length) await new Promise((resolve) => setTimeout(resolve, 20));
    w.app.session.goneSince = Date.now() - 60_000;
    for (let i = 0; i < 300 && !w.isClosed(); i++) await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(w.isClosed(), true);
    assert.equal(w.api.closed[0], 'cut');
  });
});

describe('the key', () => {
  test('checked before it is used, never shown or saved, forgotten on request', async (t) => {
    const w = await start(t, [textReply(PLAN)], { key: null });
    assert.equal((await w.state()).hasKey, false);
    assert.equal((await w.post('/api/request', { action: 'propose', text: 'x', language: 'en' })).error, 'no-key');
    for (const bad of ['short', `${KEY}\nx: y`, `wrong-${KEY}`, 5]) assert.equal((await w.post('/api/key', { key: bad })).error, 'key-invalid', String(bad));
    assert.equal((await w.state()).hasKey, false);
    assert.deepEqual(await w.post('/api/key', { key: ` ${KEY} ` }), { status: 200 });
    const s = await w.ask({ action: 'propose', text: 'x' });
    assert.equal(s.hasKey, true);
    assert.equal(JSON.stringify(s).includes(KEY), false);
    for (const file of fs.readdirSync(w.home, { recursive: true, withFileTypes: true })) {
      if (file.isFile()) assert.equal(fs.readFileSync(path.join(file.parentPath, file.name), 'utf8').includes(KEY), false, file.name);
    }
    await w.post('/api/forget-key');
    assert.equal((await w.state()).hasKey, false);
  });

  test('a key that stopped working is dropped, so the window asks for a new one', async (t) => {
    const w = await start(t, [], { key: 'old-key-0123456789abcdef' });
    const s = await w.ask({ action: 'propose', text: 'x' });
    assert.deepEqual([s.messages.at(-1).text, s.hasKey], ['key-invalid', false]);
  });

  test('no connection is said as such', async () => {
    await assert.rejects(checkKey(KEY, { url: 'http://127.0.0.1:1' }), { code: 'offline' });
    await assert.rejects(streamMessage({ key: KEY, url: 'http://127.0.0.1:1', body: { model: 'claude-opus-5-5' } }), { code: 'offline' });
    assert.equal(looksLikeKey(undefined), false);
  });

  test('with Claude Code there is no way to give a key', async (t) => {
    const app = await startApp(tempDir(t), { language: 'en' });
    t.after(() => app.stop());
    const cookie = (await fetch(app.link(), { redirect: 'manual' })).headers.get('set-cookie').split(';')[0];
    assert.equal((await fetch(`${app.origin}/api/key`, { method: 'POST', headers: { cookie, origin: app.origin }, body: JSON.stringify({ key: KEY }) })).status, 404);
  });
});

test('start.mjs: opens the window, keeps the key to itself, ends when the window closes', async (t) => {
  const home = tempDir(t);
  const child = spawn(process.execPath, [path.join(PLUGIN_ROOT, 'scripts', 'app', 'start.mjs')], { env: { ...process.env, JCA_DEMO_HOME: home, JCA_DEMO_BROWSER: 'none', JCA_DEMO_API_KEY: KEY } });
  t.after(() => child.kill());
  let out = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => (out += d));
  const ended = new Promise((resolve) => child.on('close', resolve));
  while (!/http:\S+/.test(out)) await new Promise((resolve) => setTimeout(resolve, 20));
  const link = /http:\S+/.exec(out)[0];
  const cookie = (await fetch(link, { redirect: 'manual' })).headers.get('set-cookie').split(';')[0];
  const { origin } = new URL(link);
  const s = await (await fetch(`${origin}/api/state`, { headers: { cookie } })).json();
  assert.deepEqual([s.mode, s.hasKey], ['api', true]);
  await fetch(`${origin}/api/bye`, { method: 'POST', headers: { cookie, origin }, body: '{}' });
  assert.equal(await ended, 0);
  assert.equal(out.includes(KEY), false);
  assert.equal(fs.existsSync(path.join(home, 'app')), false, 'no session file');
});

test('the rules come from the builder agent; every problem has a text; the starters point at the program', () => {
  assert.match(documentRules(), /A new colour must be visible/);
  assert.throws(() => documentRules('nothing'));
  const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
  const ui = read(PLUGIN_ROOT, 'scripts', 'app', 'ui', 'app.js');
  const codes = ['client', 'worker'].flatMap((f) => [...read(PLUGIN_ROOT, 'scripts', 'api', `${f}.mjs`).matchAll(/ApiError\('([\w-]+)'/g)].map((m) => m[1]));
  assert.ok(codes.length > 8);
  const { problems } = new Function(`${ui.slice(ui.indexOf('const TEXT'), ui.indexOf('const SLOW_SECONDS'))}; return TEXT.en;`)();
  for (const code of [...codes, 'cancelled', 'unanswered', 'failed']) assert.equal(typeof problems[code], 'string', code);
  for (const name of ['Start demo - Windows.cmd', 'Start demo - macOS.command', 'start-demo-linux.sh']) {
    const text = read(REPO_ROOT, name);
    const target = /plugins[\\/]jira-companion-demo[\\/]scripts[\\/]app[\\/]start\.mjs/.exec(text)[0];
    assert.ok(fs.existsSync(path.join(REPO_ROOT, ...target.split(/[\\/]/))));
  }
});
