// Reads one Jira issue (Jira Cloud and Jira Server / Data Center). The demo never changes anything in
// Jira: the only requests are the two GETs below. The address and the e-mail are in <home>/jira.json
// and only the user sets them, in the app window; no tool can, because the token goes to that address.
// The token is read from the environment variable JIRA_PAT and is never in a file, answer or message.
import fs from 'node:fs';
import { inside, writeAtomic } from './store.mjs';

export const TOKEN_VARIABLE = 'JIRA_PAT';
const FILE = 'jira.json';
const TIMEOUT_MS = 20_000;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_TEXT = 12_000;
const KEY_RE = /^[A-Z][A-Z0-9_]{1,30}-[1-9]\d{0,9}$/;
const CRITERIA_RE = /^(acceptance criteria|kryteria akceptacji)$/i;
/** Parts of a copied browser link that follow the address itself. */
const PAGE_RE = /\/(browse|secure|projects|issues|jira\/(software|core|servicedesk|your-work)|plugins\/servlet|rest|login\.jsp)(\/|$).*$/i;

const MESSAGES = {
  'jira-not-set': 'Jira is not connected. The user connects it in the app window (/jira-companion-demo:app), under "Start from a Jira issue".',
  'jira-no-token': `There is no Jira token: the environment variable ${TOKEN_VARIABLE} is not set. The app window says how to set it. Never ask for the token in the chat.`,
  'jira-bad-address': 'This is not a usable Jira address. It starts with https://.',
  'jira-bad-email': 'Jira Cloud needs the e-mail address of the Atlassian account.',
  'jira-bad-key': 'Give the key of an issue, such as ABC-123, or its link from the connected Jira.',
  'jira-sign-in': 'Jira did not accept the token or the e-mail.',
  'jira-no-access': 'This Jira account may not see this.',
  'jira-not-found': 'There is no such issue, or this account cannot see it.',
  'jira-unreachable': 'Jira cannot be reached: check the address, the internet connection and the VPN.',
  'jira-odd-answer': 'This address does not answer like Jira. Check it, including a part such as /jira at its end.',
  'jira-failed': 'Jira had a problem. Try again in a moment.',
};

/** code: what the window says; the message is for Claude. */
export class JiraProblem extends Error {
  constructor(code) {
    super(MESSAGES[code]);
    this.code = code;
  }
}

const isLocal = (host) => host === 'localhost' || host === '127.0.0.1';

/** What the user typed or copied -> { url, email?, cloud }. Throws a JiraProblem. */
export function checkSettings({ url, email } = {}) {
  const typed = typeof url === 'string' ? url.trim() : '';
  let parsed;
  try {
    parsed = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
  } catch {
    throw new JiraProblem('jira-bad-address');
  }
  const { protocol, host, hostname, username, password } = parsed;
  // Without https the token could be read on the way.
  if (typed.length > 500 || username || password || !(protocol === 'https:' || (protocol === 'http:' && isLocal(hostname))) || !(isLocal(hostname) || hostname.includes('.'))) {
    throw new JiraProblem('jira-bad-address');
  }
  const cloud = /\.(atlassian\.net|jira\.com)$/i.test(hostname);
  const base = `${protocol}//${host}${cloud ? '' : parsed.pathname.replace(PAGE_RE, '').replace(/\/+$/, '')}`;
  if (!cloud) return { url: base, cloud };
  const mail = typeof email === 'string' ? email.trim() : '';
  if (!/^[^\s@:]{1,100}@[^\s@:]{1,150}$/.test(mail)) throw new JiraProblem('jira-bad-email');
  return { url: base, email: mail, cloud };
}

/** The saved settings, checked again (the file may have been edited), or undefined. */
export function readSettings(home) {
  try {
    return checkSettings(JSON.parse(fs.readFileSync(inside(home, FILE), 'utf8')));
  } catch {
    return undefined;
  }
}

export async function saveSettings(home, typed) {
  const { url, email } = checkSettings(typed);
  fs.mkdirSync(home, { recursive: true });
  await writeAtomic(inside(home, FILE), `${JSON.stringify({ url, email }, null, 2)}\n`, 0o600);
}

export const hasToken = (env = process.env) => Boolean(env[TOKEN_VARIABLE]?.trim());

async function get(home, path, env) {
  const settings = readSettings(home);
  if (!settings) throw new JiraProblem('jira-not-set');
  const token = env[TOKEN_VARIABLE]?.trim();
  if (!token) throw new JiraProblem('jira-no-token');
  let res;
  let text;
  try {
    res = await fetch(settings.url + path, {
      headers: {
        accept: 'application/json',
        authorization: settings.cloud ? `Basic ${Buffer.from(`${settings.email}:${token}`).toString('base64')}` : `Bearer ${token}`,
      },
      redirect: 'manual', // a sign-in page or another address never gets the token
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const chunks = [];
    let size = 0;
    for await (const chunk of res.body ?? []) {
      size += chunk.length;
      if (size > MAX_BYTES) break;
      chunks.push(chunk);
    }
    text = size > MAX_BYTES ? '' : Buffer.concat(chunks).toString('utf8');
  } catch {
    throw new JiraProblem('jira-unreachable');
  }
  if (res.status === 401) throw new JiraProblem('jira-sign-in');
  if (res.status === 403) throw new JiraProblem('jira-no-access');
  if (res.status === 429 || res.status >= 500) throw new JiraProblem('jira-failed');
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new JiraProblem('jira-odd-answer');
  }
  if (res.status === 404) throw new JiraProblem(Array.isArray(data?.errorMessages) ? 'jira-not-found' : 'jira-odd-answer');
  if (!res.ok || !data || typeof data !== 'object') throw new JiraProblem('jira-odd-answer');
  return data;
}

/** Who the token signs in as. Also the test of the connection. */
export async function whoAmI(home, env = process.env) {
  const { displayName, name } = await get(home, '/rest/api/2/myself', env);
  if (typeof (displayName ?? name) !== 'string') throw new JiraProblem('jira-odd-answer');
  return String(displayName ?? name).slice(0, 100);
}

/** "abc-12", or a link to an issue of the connected Jira -> "ABC-12". */
export function issueKey(typed, { url }) {
  const text = typeof typed === 'string' ? typed.trim() : '';
  let key = text;
  if (/^https?:\/\//i.test(text)) {
    let link;
    try {
      link = new URL(text);
    } catch {
      throw new JiraProblem('jira-bad-key');
    }
    if (link.origin !== new URL(url).origin) throw new JiraProblem('jira-bad-key');
    key = link.searchParams.get('selectedIssue') ?? /\/(?:browse|issues)\/([^/]+)\/?$/.exec(link.pathname)?.[1] ?? '';
  }
  key = key.toUpperCase();
  if (!KEY_RE.test(key)) throw new JiraProblem('jira-bad-key');
  return key;
}

/** One issue, only what a mockup needs. Long texts come as lines and are cut (truncated: true). */
export async function readIssue(home, typed, env = process.env) {
  const settings = readSettings(home);
  if (!settings) throw new JiraProblem('jira-not-set');
  const key = issueKey(typed, settings);
  const { fields, names } = await get(home, `/rest/api/2/issue/${encodeURIComponent(key)}?fields=*all&expand=names`, env);
  if (typeof fields?.summary !== 'string') throw new JiraProblem('jira-odd-answer');
  let truncated = false;
  const lines = (value) => {
    const text = typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : '';
    if (text.length > MAX_TEXT) truncated = true;
    return text ? text.slice(0, MAX_TEXT).split('\n') : undefined;
  };
  const criteria = Object.entries(names ?? {}).find(([id, name]) => CRITERIA_RE.test(String(name).trim()) && typeof fields[id] === 'string' && fields[id].trim())?.[0];
  return {
    key,
    summary: fields.summary.slice(0, 300),
    type: typeof fields.issuetype?.name === 'string' ? fields.issuetype.name.slice(0, 60) : undefined,
    description: lines(fields.description),
    acceptanceCriteria: criteria && lines(fields[criteria]),
    ...(truncated ? { truncated } : {}),
  };
}
