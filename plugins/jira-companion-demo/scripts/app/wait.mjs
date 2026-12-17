#!/usr/bin/env node
// Waits until the user asks for something in the app window, prints that one request as JSON
// (over several lines, so a long Jira issue is not one huge line) and ends, which wakes Claude Code up. Usage: node wait.mjs <session>
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { demoHome } from '../lib/store.mjs';

const ENDED = JSON.stringify({ action: 'closed', reason: 'session-ended' });

async function nextRequest(id) {
  let app;
  try {
    app = JSON.parse(fs.readFileSync(path.join(demoHome(), 'app', `${id}.json`), 'utf8'));
  } catch {
    return ENDED;
  }
  let failures = 0;
  for (let first = true; ; first = false) {
    try {
      const res = await fetch(`${app.origin}/agent/wait${first ? '' : '?again'}`, { headers: { 'x-jca-key': app.key } });
      if (res.status === 200) return JSON.stringify(await res.json(), null, 1);
      if (res.status !== 204) return ENDED;
      failures = 0;
    } catch {
      failures += 1;
      if (failures >= 3) return ENDED;
      await sleep(500);
    }
  }
}

const id = process.argv[2] ?? '';
if (/^[a-f0-9]{8}$/.test(id)) {
  console.log(await nextRequest(id));
} else {
  console.error('Usage: node wait.mjs <session> (the session that app_open returned)');
  process.exitCode = 2;
}
