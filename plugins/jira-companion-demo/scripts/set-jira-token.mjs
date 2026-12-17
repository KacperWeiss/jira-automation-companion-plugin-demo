#!/usr/bin/env node
// Saves the user's Jira token as the Windows user environment variable JIRA_PAT (the full version uses
// the same one). Started by the user with "Jira token - Windows.cmd", never by Claude: the token is
// typed here, hidden, and goes to PowerShell through its input, never on a command line.
import { spawn } from 'node:child_process';
import path from 'node:path';

const VARIABLE = 'JIRA_PAT';
const pl = /^pl\b/i.test(Intl.DateTimeFormat().resolvedOptions().locale);
const say = (en, polish) => console.log(pl ? polish : en);

function askHidden(question) {
  return new Promise((resolve) => {
    const { stdin, stdout } = process;
    let value = '';
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n' || ch === '\u0003') {
          stdin.off('data', onData);
          stdin.setRawMode(false);
          stdin.pause();
          stdout.write('\n');
          resolve(ch === '\u0003' ? '' : value.trim());
          return;
        }
        if (ch === '\b' || ch === '\u007f') {
          if (value) stdout.write('\b \b');
          value = value.slice(0, -1);
        } else if (ch >= ' ') {
          value += ch;
          stdout.write('*');
        }
      }
    };
    stdin.on('data', onData);
  });
}

function save(value) {
  const script = `$v = [Console]::In.ReadToEnd().Trim(); if ($v -eq '') { $v = $null }; [Environment]::SetEnvironmentVariable('${VARIABLE}', $v, 'User')`;
  const powershell = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return new Promise((resolve) => {
    const child = spawn(powershell, ['-NoProfile', '-NonInteractive', '-Command', script], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
    child.on('error', () => resolve(false));
    child.on('close', (code) => resolve(code === 0));
    child.stdin.end(value);
  });
}

if (process.platform !== 'win32' || !process.stdin.isTTY) {
  console.error(`Run this in your own Windows terminal, or set the environment variable ${VARIABLE} yourself.`);
  process.exit(1);
}
say('Jira token for the Jira Companion DEMO', 'Token Jiry dla Jira Companion DEMO');
say('\nWhere to get it:', '\nSkąd go wziąć:');
say('- Jira Cloud: https://id.atlassian.com/manage-profile/security/api-tokens, "Create API token" (not the one with scopes)', '- Jira Cloud: https://id.atlassian.com/manage-profile/security/api-tokens, "Create API token" (nie ten "with scopes")');
say('- Jira of your company: your profile > Personal Access Tokens', '- Jira na serwerze firmy: Twój profil > Personal Access Tokens');
say(`\nIt is saved on this computer as your environment variable ${VARIABLE}.`, `\nZostanie zapisany na tym komputerze jako Twoja zmienna środowiskowa ${VARIABLE}.`);
if (process.env[VARIABLE]) say('There already is a token: a new one replaces it.', 'Token jest już ustawiony: nowy go zastąpi.');
say('Enter alone changes nothing. The word REMOVE deletes the saved token.\n', 'Sam Enter niczego nie zmienia. Słowo REMOVE usuwa zapisany token.\n');

const typed = await askHidden('Token: ');
if (!typed) say('Nothing changed.', 'Nic się nie zmieniło.');
else if (!(await save(typed === 'REMOVE' ? '' : typed))) {
  say('Windows did not save it. Nothing changed.', 'Windows tego nie zapisał. Nic się nie zmieniło.');
  process.exitCode = 1;
} else {
  say(typed === 'REMOVE' ? 'The token was removed.' : 'The token was saved.', typed === 'REMOVE' ? 'Token został usunięty.' : 'Token został zapisany.');
  say('Close the demo and Claude Code with its terminal, then start them again.', 'Zamknij demo oraz Claude Code razem z terminalem i uruchom je ponownie.');
}
