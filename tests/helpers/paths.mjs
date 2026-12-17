import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PLUGIN_ROOT = path.join(REPO_ROOT, 'plugins', 'jira-companion-demo');
export const SERVER_SCRIPT = path.join(PLUGIN_ROOT, 'scripts', 'mcp', 'server.mjs');
export const HOOK_SCRIPT = path.join(PLUGIN_ROOT, 'scripts', 'hooks', 'session-start.mjs');

/** Imports a library module of the plugin, e.g. lib('store.mjs'). */
export const lib = (name) => import(new URL(`../../plugins/jira-companion-demo/scripts/lib/${name}`, import.meta.url));

export function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jca-demo-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  return dir;
}
