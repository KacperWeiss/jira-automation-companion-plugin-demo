// The demo's own parts: storage, tools over MCP, the hook, the example and the packaging.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { HOOK_SCRIPT, PLUGIN_ROOT, REPO_ROOT, lib, tempDir } from './helpers/paths.mjs';
import { smallMockup } from './helpers/mockup-fixtures.mjs';
import { auditHtml } from './helpers/html-audit.mjs';
import { startMcpServer } from './helpers/mcp-client.mjs';

const store = await lib('store.mjs');
const { validateMockup } = await lib('mockup-schema.mjs');
const { renderPage } = await lib('mockup-html.mjs');
const { tools: mockupTools } = await lib('tools.mjs');
const { appTools } = await import(new URL('../plugins/jira-companion-demo/scripts/app/tools.mjs', import.meta.url));
const tools = [...mockupTools, ...appTools];
const example = (language) => JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, 'examples', `hair-salon.${language}.json`), 'utf8'));
const previewDir = (home, slug) => path.join(home, 'mockups', slug, 'preview');

describe('store', () => {
  test('writes the source and the preview, reads it back whole', async (t) => {
    const home = tempDir(t);
    const r = await store.writeMockup(home, 'sign-in', smallMockup());
    assert.equal(r.written, true);
    assert.ok(r.previewUrl.startsWith('file:///'));
    assert.deepEqual(fs.readdirSync(previewDir(home, 'sign-in')).sort(), ['index.html', 'login--default.html', 'login--failed.html']);
    assert.deepEqual(store.readMockup(home, 'sign-in').mockup, validateMockup(smallMockup()).mockup);
    assert.deepEqual(store.listMockups(home).map((m) => [m.slug, m.title]), [['sign-in', 'Sign in']]);
  });

  test('an invalid document changes nothing and says where the problem is', async (t) => {
    const home = tempDir(t);
    await store.writeMockup(home, 'sign-in', smallMockup());
    const before = fs.readFileSync(store.readMockup(home, 'sign-in').path, 'utf8');
    const r = await store.writeMockup(home, 'sign-in', { ...smallMockup(), script: 'x' });
    assert.equal(r.written, false);
    assert.equal(r.reason, 'invalid');
    assert.match(r.errors[0].path, /script/);
    assert.equal(fs.readFileSync(store.readMockup(home, 'sign-in').path, 'utf8'), before);
    assert.equal((await store.writeMockup(home, 'new-one', {})).written, false);
    assert.equal(fs.existsSync(path.join(home, 'mockups', 'new-one')), false);
  });

  test('pages of removed screens disappear, the user\'s own files stay', async (t) => {
    const home = tempDir(t);
    await store.writeMockup(home, 'sign-in', smallMockup());
    const dir = previewDir(home, 'sign-in');
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'mine');
    const doc = smallMockup();
    doc.screens[0].states.pop();
    await store.writeMockup(home, 'sign-in', doc);
    assert.deepEqual(fs.readdirSync(dir).sort(), ['index.html', 'login--default.html', 'notes.txt']);
  });

  test('unsafe names are refused before any file is touched', async (t) => {
    const home = tempDir(t);
    for (const slug of ['..', '../x', 'a/b', 'A', '', 'con', 'x'.repeat(41), undefined]) {
      await assert.rejects(async () => store.writeMockup(home, slug, smallMockup()), /slug must be/);
      assert.throws(() => store.readMockup(home, slug), /slug must be/);
    }
    assert.deepEqual(fs.readdirSync(home), []);
  });

  test('a symbolic link below the demo folder is not followed', async (t) => {
    const home = tempDir(t);
    const outside = tempDir(t);
    fs.symlinkSync(outside, path.join(home, 'mockups'), 'junction');
    assert.equal((await store.writeMockup(home, 'sign-in', smallMockup())).reason, 'symlink');
    assert.equal(store.readMockup(home, 'sign-in').reason, 'symlink');
    assert.deepEqual(fs.readdirSync(outside), []);
  });

  test('a document too large to read back is refused', async (t) => {
    const home = tempDir(t);
    const doc = smallMockup();
    doc.screens[0].root.children.push(...Array.from({ length: 60 }, () => ({ type: 'text', text: 'x'.repeat(1000) })));
    assert.equal((await store.writeMockup(home, 'big', doc)).reason, 'too-large');
    assert.deepEqual(fs.readdirSync(home), []);
  });

  test('a broken saved file is listed with its reason', async (t) => {
    const home = tempDir(t);
    const { path: file } = await store.writeMockup(home, 'sign-in', smallMockup());
    fs.writeFileSync(file, '{');
    assert.deepEqual(store.listMockups(home), [{ slug: 'sign-in', reason: 'invalid' }]);
  });

  test('the folder: the home folder by default, JCA_DEMO_HOME must be absolute', () => {
    assert.equal(path.basename(store.demoHome({})), 'jira-companion-demo');
    assert.throws(() => store.demoHome({ JCA_DEMO_HOME: 'relative' }), /absolute/);
  });
});

describe('example', () => {
  for (const language of ['en', 'pl']) {
    test(`${language}: valid, fits one read, every page is safe`, async (t) => {
      const home = tempDir(t);
      const r = await store.openExample(home, language);
      assert.equal(r.written, true, JSON.stringify(r.errors));
      assert.equal(store.readMockup(home, r.slug).reason, undefined);
      const dir = previewDir(home, r.slug);
      for (const name of fs.readdirSync(dir)) assert.deepEqual(auditHtml(fs.readFileSync(path.join(dir, name), 'utf8')).problems, [], name);
    });
  }

  test('both languages have the same screens and states', () => {
    const shape = (doc) => doc.screens.map((s) => [s.id, s.states.map((x) => x.id)]);
    assert.deepEqual(shape(example('pl')), shape(example('en')));
  });

  test('without a language the system decides: Polish or English', async (t) => {
    assert.deepEqual(['pl-PL', 'pl', 'en-US', 'de-DE', 'plx'].map((l) => store.systemLanguage(l)), ['pl', 'pl', 'en', 'en', 'en']);
    assert.equal((await store.openExample(tempDir(t))).slug, store.EXAMPLES[store.systemLanguage()].slug);
    await assert.rejects(store.openExample(tempDir(t), 'de'), /language must be/);
  });

  test('the user\'s changed copy is kept; reset brings the original back', async (t) => {
    const home = tempDir(t);
    const { slug } = await store.openExample(home, 'en');
    await store.writeMockup(home, slug, { ...example('en'), title: 'Changed' });
    const kept = await store.openExample(home, 'en');
    assert.equal(kept.kept, true);
    assert.equal(kept.title, 'Changed');
    assert.equal((await store.openExample(home, 'en', { reset: true })).title, example('en').title);
  });
});

test('a coloured button that links to a screen keeps its white text', () => {
  const page = renderPage(example('en'), 'my-visits', 'default');
  assert.match(page, /\.c-button\.v-primary,\.c-button\.v-danger\{color:#ffffff\}/);
});

describe('MCP server', () => {
  test('lists the tools and runs example -> read -> write', async (t) => {
    const server = await startMcpServer(tempDir(t));
    t.after(() => server.close());
    const listed = (await server.rpc('tools/list')).result.tools;
    assert.deepEqual(listed.map((x) => x.name), tools.map((x) => x.name));
    assert.ok(listed.every((x) => !('handler' in x)));
    const { slug } = await server.call('mockup_open_example', { language: 'en' });
    const { mockup } = await server.call('mockup_read', { slug });
    const changed = await server.call('mockup_write', { slug, mockup: { ...mockup, title: 'New title' } });
    assert.equal(changed.title, 'New title');
    assert.equal((await server.call('mockup_list')).mockups[0].title, 'New title');
    assert.ok((await server.call('mockup_catalog')).components.button);
    assert.match((await server.call('mockup_read', { slug: '../x' })).error, /slug must be/);
    assert.equal((await server.rpc('tools/call', { name: 'nope' })).error.code, -32602);
    assert.equal((await server.rpc('nope')).error.code, -32601);
  });
});

describe('SessionStart hook', () => {
  const run = (home) => spawnSync(process.execPath, [HOOK_SCRIPT], { env: { ...process.env, JCA_DEMO_HOME: home }, encoding: 'utf8' });

  test('welcomes a new user once, then stays silent; never fails', async (t) => {
    const home = tempDir(t);
    const first = run(home);
    assert.equal(first.status, 0);
    assert.match(JSON.parse(first.stdout).systemMessage, /DEMO.*\/jira-companion-demo:mockup example/);
    assert.equal(fs.readdirSync(home).length, 0);
    await store.openExample(home, 'en');
    assert.equal(run(home).stdout, '');
    const broken = run('relative');
    assert.deepEqual([broken.status, broken.stdout, broken.stderr], [0, '', '']);
  });
});

describe('packaging', () => {
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (['.git', 'node_modules'].includes(e.name) ? [] : walk(path.join(dir, e.name))) : [path.join(dir, e.name)]));
  const json = (...p) => JSON.parse(fs.readFileSync(path.join(...p), 'utf8'));

  test('every name a user sees says demo, names match, versions agree', () => {
    const market = json(REPO_ROOT, '.claude-plugin', 'marketplace.json');
    const plugin = json(PLUGIN_ROOT, '.claude-plugin', 'plugin.json');
    assert.match(market.name, /demo/);
    assert.deepEqual(market.plugins.map((p) => p.name), [plugin.name]);
    assert.equal(market.metadata.version, plugin.version);
    for (const text of [market.metadata.description, market.plugins[0].description, plugin.displayName, plugin.description]) assert.match(text, /DEMO/);
    assert.equal(fs.readFileSync(path.join(PLUGIN_ROOT, 'LICENSE'), 'utf8'), fs.readFileSync(path.join(REPO_ROOT, 'LICENSE'), 'utf8'));
  });

  test('no private data: e-mail addresses, Atlassian sites, tokens, user folders', () => {
    const found = [];
    for (const file of walk(REPO_ROOT)) {
      const text = fs.readFileSync(file, 'utf8');
      for (const [m] of text.matchAll(/[\w.+-]+@[\w-]+\.[a-z]{2,}|[\w-]+\.atlassian\.net|ATATT[\w-]+|sk-ant-[\w-]+|[A-Z]:[\\/]+Users[\\/]+\w+/gi)) {
        if (!/@example\.(com|org)$|^(your-company|twoja-firma)\.atlassian\.net$/i.test(m)) found.push(`${path.relative(REPO_ROOT, file)}: ${m}`);
      }
    }
    assert.deepEqual(found, []);
  });

  test('the agent and the skill name only tools that exist; the agent has no other tools', () => {
    const prefix = 'mcp__plugin_jira-companion-demo_mockups__';
    const names = new Set(tools.map((x) => prefix + x.name));
    for (const [file, key] of [['agents/mockup-builder.md', 'tools'], ['skills/mockup/SKILL.md', 'allowed-tools'], ['skills/app/SKILL.md', 'allowed-tools']]) {
      const line = fs.readFileSync(path.join(PLUGIN_ROOT, file), 'utf8').match(new RegExp(`^${key}: (.+)$`, 'm'))[1];
      for (const name of line.split(', ')) assert.ok(names.has(name) || name === 'Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/app/wait.mjs" *)', `${file}: ${name}`);
    }
  });
});
