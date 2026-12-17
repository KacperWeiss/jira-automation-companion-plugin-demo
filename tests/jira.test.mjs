// Reading one Jira issue, against a stand-in for Jira; the settings; the window with an issue.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { PLUGIN_ROOT, lib, tempDir } from './helpers/paths.mjs';
import { startMcpServer } from './helpers/mcp-client.mjs';
import { KEY, startFakeApi, textReply } from './helpers/fake-api.mjs';

const jira = await lib('jira.mjs');
const { startApp } = await import(new URL('../plugins/jira-companion-demo/scripts/app/server.mjs', import.meta.url));
const TOKEN = 'test-token-123';
const env = { JIRA_PAT: TOKEN };
const code = (expected) => (err) => err.code === expected && !err.message.includes(TOKEN);

const ISSUE = {
  fields: { summary: 'Book a visit', issuetype: { name: 'Story' }, description: 'h2. Why\r\nCustomers call us.', customfield_1: '# Free times are shown', customfield_2: 'x', comment: { comments: ['secret'] } },
  names: { customfield_1: 'Acceptance Criteria', customfield_2: 'Other' },
};

/** answer(req) -> { status?, body?, headers? }; requests keep the method, address and sign-in. */
async function fakeJira(t, answer = (req) => ({ body: req.url.includes('/myself') ? { displayName: 'Anna' } : ISSUE })) {
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push({ method: req.method, url: req.url, auth: req.headers.authorization });
    const { status = 200, body, headers = {} } = answer(req);
    res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(typeof body === 'string' ? body : JSON.stringify(body ?? {}));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => (server.close(), server.closeAllConnections()));
  return { url: `http://127.0.0.1:${server.address().port}`, requests };
}

describe('settings', () => {
  test('what people type or copy becomes the address of Jira', () => {
    for (const [typed, url] of [
      ['your-company.atlassian.net/', 'https://your-company.atlassian.net'],
      ['https://your-company.atlassian.net/jira/software/projects/ABC/boards/1?x=1', 'https://your-company.atlassian.net'],
      ['https://jira.example.com/browse/ABC-1', 'https://jira.example.com'],
      [' https://example.com:8443/jira/secure/Dashboard.jspa ', 'https://example.com:8443/jira'],
    ]) assert.equal(jira.checkSettings({ url: typed, email: 'a@example.com' }).url, url, typed);
    for (const url of ['', undefined, 5, 'jira', 'http://jira.example.com', 'ftp://jira.example.com', 'https://u:p@example.com', 'https://', `https://${'x'.repeat(600)}.com`]) {
      assert.throws(() => jira.checkSettings({ url }), code('jira-bad-address'), String(url).slice(0, 40));
    }
    for (const email of [undefined, '', 'anna', 'a:b@example.com', 'a@b\nc']) assert.throws(() => jira.checkSettings({ url: 'your-company.atlassian.net', email }), code('jira-bad-email'));
    assert.deepEqual(jira.checkSettings({ url: 'jira.example.com', email: 'a@example.com' }), { url: 'https://jira.example.com', cloud: false });
  });

  test('saved without the token; a file changed by hand to something unsafe is not used', async (t) => {
    const home = path.join(tempDir(t), 'new');
    await jira.saveSettings(home, { url: 'your-company.atlassian.net', email: 'a@example.com' });
    assert.deepEqual(jira.readSettings(home), { url: 'https://your-company.atlassian.net', email: 'a@example.com', cloud: true });
    fs.writeFileSync(path.join(home, 'jira.json'), '{"url":"http://evil.example"}');
    assert.equal(jira.readSettings(home), undefined);
    await assert.rejects(jira.readIssue(home, 'ABC-1', env), code('jira-not-set'));
  });

  test('issue keys and links, only from the connected Jira', () => {
    const at = { url: 'https://jira.example.com/jira' };
    for (const typed of ['ABC-12', ' abc-12 ', 'https://jira.example.com/jira/browse/ABC-12?focus=1', 'https://jira.example.com/jira/boards/1?selectedIssue=ABC-12']) assert.equal(jira.issueKey(typed, at), 'ABC-12');
    for (const typed of ['', 'ABC', 'ABC-0', '../x', 'ABC-1/../../x', 'https://other.example/browse/ABC-12', 'https://jira.example.com/jira', undefined]) assert.throws(() => jira.issueKey(typed, at), code('jira-bad-key'), String(typed));
  });
});

describe('reading', () => {
  test('only GET, the right sign-in, and only what a mockup needs', async (t) => {
    const home = tempDir(t);
    const fake = await fakeJira(t);
    await jira.saveSettings(home, { url: `${fake.url}/jira` });
    assert.equal(await jira.whoAmI(home, env), 'Anna');
    assert.deepEqual(await jira.readIssue(home, 'abc-1', env), {
      key: 'ABC-1', summary: 'Book a visit', type: 'Story', description: ['h2. Why', 'Customers call us.'], acceptanceCriteria: ['# Free times are shown'],
    });
    assert.deepEqual(fake.requests, [
      { method: 'GET', url: '/jira/rest/api/2/myself', auth: `Bearer ${TOKEN}` },
      { method: 'GET', url: '/jira/rest/api/2/issue/ABC-1?fields=*all&expand=names', auth: `Bearer ${TOKEN}` },
    ]);
  });

  test('Jira Cloud signs in with the e-mail', async (t) => {
    const home = tempDir(t);
    await jira.saveSettings(home, { url: 'your-company.atlassian.net', email: 'a@example.com' });
    let sent;
    t.mock.method(globalThis, 'fetch', async (url, options) => ((sent = { url, ...options }), new Response(JSON.stringify(ISSUE))));
    await jira.readIssue(home, 'ABC-1', env);
    assert.equal(sent.url, 'https://your-company.atlassian.net/rest/api/2/issue/ABC-1?fields=*all&expand=names');
    assert.equal(sent.headers.authorization, `Basic ${Buffer.from(`a@example.com:${TOKEN}`).toString('base64')}`);
    assert.equal(sent.redirect, 'manual');
  });

  test('each problem has its own code; the token never follows a redirect', async (t) => {
    const home = tempDir(t);
    const thief = await fakeJira(t);
    let next;
    const fake = await fakeJira(t, () => next);
    await jira.saveSettings(home, { url: fake.url });
    for (const [answer, expected] of [
      [{ status: 401 }, 'jira-sign-in'], [{ status: 403 }, 'jira-no-access'], [{ status: 404, body: { errorMessages: ['Issue Does Not Exist'] } }, 'jira-not-found'],
      [{ status: 404, body: '<html>' }, 'jira-odd-answer'], [{ status: 200, body: '<html>Sign in' }, 'jira-odd-answer'], [{ body: {} }, 'jira-odd-answer'], [{ status: 503 }, 'jira-failed'], [{ status: 429 }, 'jira-failed'],
      [{ status: 302, headers: { location: `${thief.url}/rest/api/2/issue/ABC-1` } }, 'jira-odd-answer'], [{ body: `"${'x'.repeat(6_000_000)}"` }, 'jira-odd-answer'],
    ]) {
      next = answer;
      await assert.rejects(jira.readIssue(home, 'ABC-1', env), code(expected), expected);
    }
    assert.deepEqual(thief.requests, []);
    await assert.rejects(jira.readIssue(home, 'ABC-1', {}), code('jira-no-token'));
    await jira.saveSettings(home, { url: 'http://127.0.0.1:1' });
    await assert.rejects(jira.readIssue(home, 'ABC-1', env), code('jira-unreachable'));
  });

  test('long texts are cut and said to be; missing ones are left out', async (t) => {
    const home = tempDir(t);
    let body = { fields: { summary: 'S', description: 'line\n'.repeat(10_000) } };
    const fake = await fakeJira(t, () => ({ body }));
    await jira.saveSettings(home, { url: fake.url });
    const long = await jira.readIssue(home, 'ABC-1', env);
    assert.equal(long.truncated, true);
    assert.ok(long.description.join('\n').length <= 12_000);
    body = { fields: { summary: 'S', description: null } };
    assert.deepEqual(JSON.parse(JSON.stringify(await jira.readIssue(home, 'ABC-1', env))), { key: 'ABC-1', summary: 'S' });
  });
});

describe('the window', () => {
  async function open(t, { token = TOKEN } = {}) {
    const home = tempDir(t);
    const fake = await fakeJira(t);
    const plan = { kind: 'screens', message: '', title: 'Booking', screens: [{ title: 'Choose a time', purpose: 'Free times.', versions: ['normal'] }], assumptions: [] };
    const api = await startFakeApi(t, [textReply(plan), textReply({ ...plan, title: 'Booking 2' }), textReply('What?')]);
    const app = await startApp(home, { language: 'en', env: { JIRA_PAT: token }, api: { key: KEY, url: api.url } });
    t.after(() => app.stop());
    const cookie = (await fetch(app.link(), { redirect: 'manual' })).headers.get('set-cookie').split(';')[0];
    const post = async (p, body) => (await fetch(app.origin + p, { method: 'POST', headers: { cookie, origin: app.origin }, body: JSON.stringify(body) })).json();
    const state = async () => (await fetch(`${app.origin}/api/state`, { headers: { cookie } })).json();
    const idle = async () => {
      for (let s = await state(); ; s = await state()) {
        if (!s.request) return s;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    };
    return { home, fake, api, post, state, idle };
  }

  test('connect, start from an issue, change the list: the issue goes along, the token nowhere', async (t) => {
    const w = await open(t);
    assert.deepEqual((await w.state()).jira, { hasToken: true });
    assert.equal((await w.post('/api/request', { action: 'propose', issue: 'ABC-1', language: 'en' })).error, 'jira-not-set');
    assert.equal((await w.post('/api/jira', { url: 'nonsense' })).error, 'jira-bad-address');
    assert.deepEqual(await w.post('/api/jira', { url: w.fake.url }), { user: 'Anna' });
    assert.equal((await w.post('/api/request', { action: 'propose', issue: 'x', language: 'en' })).error, 'jira-bad-key');
    assert.ok((await w.post('/api/request', { action: 'propose', issue: 'abc-1', language: 'en' })).id);
    let s = await w.idle();
    assert.deepEqual([s.proposal.title, s.messages[0].text], ['Booking', 'ABC-1: Book a visit']);
    await w.post('/api/request', { action: 'propose', text: 'add a map', language: 'en' });
    s = await w.idle();
    const [first, second] = w.api.requests.map((r) => JSON.parse(r.body.messages[0].content));
    assert.equal(first.issue.key, 'ABC-1');
    assert.equal('text' in first, false);
    assert.deepEqual([second.issue, second.text, second.previousProposal.title], [first.issue, 'add a map', 'Booking']);
    await w.post('/api/start-over', {});
    await w.post('/api/request', { action: 'propose', text: 'something else', language: 'en' });
    s = await w.idle();
    assert.equal('issue' in JSON.parse(w.api.requests[2].body.messages[0].content), false, 'a new start forgets the issue');
    assert.equal(JSON.stringify([s, w.api.requests]).includes(TOKEN), false);
    assert.equal(fs.readFileSync(path.join(w.home, 'jira.json'), 'utf8').includes(TOKEN), false);
  });

  test('without a token the address is kept for later', async (t) => {
    const w = await open(t, { token: '' });
    assert.deepEqual(await w.post('/api/jira', { url: w.fake.url }), { error: 'jira-no-token' });
    assert.deepEqual((await w.state()).jira, { url: w.fake.url, hasToken: false });
    assert.deepEqual(w.fake.requests, []);
  });
});

test('through MCP: one reading tool, no way to change the address or Jira', async (t) => {
  const home = tempDir(t);
  const fake = await fakeJira(t);
  const server = await startMcpServer(home, { JIRA_PAT: TOKEN });
  t.after(() => server.close());
  const { result } = await server.rpc('tools/list');
  const about = result.tools.filter((x) => /jira/i.test(x.name));
  assert.deepEqual(about.map((x) => [x.name, x.annotations.readOnlyHint, Object.keys(x.inputSchema.properties)]), [['jira_issue_read', true, ['issue']]]);
  assert.match((await server.call('jira_issue_read', { issue: 'ABC-1' })).error, /app window/);
  await jira.saveSettings(home, { url: fake.url });
  assert.equal((await server.call('jira_issue_read', { issue: 'ABC-1' })).summary, 'Book a visit');
});

test('the token script does not run without the user\'s own terminal', () => {
  const r = spawnSync(process.execPath, [path.join(PLUGIN_ROOT, 'scripts', 'set-jira-token.mjs')], { input: 'x\n', encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /own Windows terminal/);
});

test('every Jira problem has a text in the window', () => {
  const ui = fs.readFileSync(path.join(PLUGIN_ROOT, 'scripts', 'app', 'ui', 'app.js'), 'utf8');
  const { errors } = new Function(`${ui.slice(ui.indexOf('const TEXT'), ui.indexOf('const SLOW_SECONDS'))}; return TEXT.en;`)();
  const codes = new Set([...fs.readFileSync(path.join(PLUGIN_ROOT, 'scripts', 'lib', 'jira.mjs'), 'utf8').matchAll(/JiraProblem\((?:[^()]*\? )?'([\w-]+)'/g)].map((m) => m[1]));
  assert.ok(codes.size >= 10);
  for (const c of codes) assert.equal(typeof errors[c], 'string', c);
});
