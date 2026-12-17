#!/usr/bin/env node
// The app window without Claude Code: started with a double click, works with the user's own Claude
// API key and ends when the window is closed.
import process from 'node:process';

const KEY_VARIABLE = 'JCA_DEMO_API_KEY';

if (Number(process.versions.node.split('.')[0]) < 18) {
  console.error('This demo needs Node.js 18 or newer: https://nodejs.org\nTo demo wymaga Node.js 18 lub nowszego.');
  process.exit(1);
}

const { demoHome, systemLanguage } = await import('../lib/store.mjs');
const { openWindow } = await import('./open-window.mjs');
const { startApp } = await import('./server.mjs');
const { looksLikeKey } = await import('../api/client.mjs');

const TEXT = {
  en: {
    open: 'Jira Companion DEMO is open in its own window. Keep this one open too; it closes by itself.',
    link: 'Open this link in a browser (it works once, for two minutes):',
    badKey: `${KEY_VARIABLE} does not look like an API key, so it is not used.`,
  },
  pl: {
    open: 'Jira Companion DEMO działa w osobnym oknie. Nie zamykaj tego okna, zamknie się samo.',
    link: 'Otwórz ten link w przeglądarce (działa raz, przez dwie minuty):',
    badKey: `${KEY_VARIABLE} nie wygląda na klucz API, więc nie zostanie użyty.`,
  },
}[systemLanguage()];

const key = process.env[KEY_VARIABLE]?.trim();
delete process.env[KEY_VARIABLE]; // the browser started below does not need it
if (key && !looksLikeKey(key)) console.error(TEXT.badKey);

const app = await startApp(demoHome(), { api: { key: looksLikeKey(key) ? key : undefined }, onClosed: () => process.exit(0) });
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => app.stop());

const link = app.link();
if (await openWindow(link)) console.log(TEXT.open);
else console.log(`${TEXT.link}\n${link}`);
