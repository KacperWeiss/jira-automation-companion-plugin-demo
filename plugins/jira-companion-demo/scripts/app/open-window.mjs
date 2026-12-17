// Opens a link in a window of its own: Edge, Chrome or Chromium in app mode (no tabs, no address
// bar), else in the default browser. Returns false when nothing could be started.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function candidates(platform, env) {
  if (platform === 'win32') {
    const roots = [env['ProgramFiles(x86)'], env.ProgramFiles, env.LOCALAPPDATA].filter(Boolean);
    return ['Microsoft\\Edge\\Application\\msedge.exe', 'Google\\Chrome\\Application\\chrome.exe'].flatMap((p) => roots.map((root) => path.win32.join(root, p)));
  }
  if (platform === 'darwin') return ['Google Chrome', 'Microsoft Edge', 'Chromium'].map((name) => `/Applications/${name}.app/Contents/MacOS/${name}`);
  const dirs = (env.PATH ?? '').split(':').filter((dir) => dir.startsWith('/'));
  return ['google-chrome', 'google-chrome-stable', 'microsoft-edge', 'chromium', 'chromium-browser'].flatMap((name) => dirs.map((dir) => `${dir}/${name}`));
}

function start(file, args) {
  return new Promise((resolve) => {
    // The browser has no use for the user's secrets.
    const { JIRA_PAT, JCA_DEMO_API_KEY, ...env } = process.env;
    const child = spawn(file, args, { detached: true, stdio: 'ignore', env });
    child.once('error', () => resolve(false));
    child.once('spawn', () => {
      child.unref();
      resolve(true);
    });
  });
}

/** JCA_DEMO_BROWSER=none: open nothing (the caller shows the link). The other options are for tests. */
export async function openWindow(url, { platform = process.platform, env = process.env, exists = fs.existsSync, run = start } = {}) {
  if (env.JCA_DEMO_BROWSER === 'none') return false;
  const browser = candidates(platform, env).find((file) => exists(file));
  if (browser && (await run(browser, [`--app=${url}`, '--window-size=1360,900']))) return true;
  if (platform === 'win32') return run(path.win32.join(env.SystemRoot ?? 'C:\\Windows', 'System32', 'rundll32.exe'), ['url.dll,FileProtocolHandler', url]);
  return run(platform === 'darwin' ? '/usr/bin/open' : 'xdg-open', [url]);
}
