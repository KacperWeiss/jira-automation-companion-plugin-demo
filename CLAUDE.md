# Jira Automation Companion - DEMO: repo guide

Public demo of a private project: one Claude Code plugin (`plugins/jira-companion-demo`) in its own
marketplace (`.claude-plugin/marketplace.json`). Readers are recruiters and clients, often not
technical: plain language everywhere a user looks, and the word DEMO in every name they see.

- `scripts/lib/mockup-{schema,html,csp}.mjs` - the engine: a strict format, a validator and an HTML
  generator. The model writes data, never HTML; text is always escaped.
- `scripts/lib/store.mjs` - the demo's folder (`~/jira-companion-demo`, or `JCA_DEMO_HOME`).
- `scripts/lib/tools.mjs` - the tools, shared by everything that lets a model work on a mockup.
- `scripts/lib/jira.mjs` - reads one Jira issue (Cloud and Server / Data Center), GET only. The address
  is set only by the user in the window, never by a tool: the token (environment variable `JIRA_PAT`)
  goes to it. `Jira token - Windows.cmd` saves the token.
- `scripts/app/` - the app window: `session.mjs` (one request at a time, answers checked by code),
  `server.mjs` (127.0.0.1 only, one-time link, cookie, Origin check; runs inside the MCP server),
  `wait.mjs` (ends when the user asks for something, which wakes Claude Code up), `ui/` (text only as
  text, never HTML; every text in EN and PL). The window sends an action and the user's words, never
  a prompt: the rules live in `skills/app`.
- `scripts/app/start.mjs` + `scripts/api/` - the same window without Claude Code, started by
  `Start demo - Windows.cmd`; experimental, never run with a real key: `client.mjs` (Claude API over HTTPS, prices), `worker.mjs` (does the requests; takes
  the document rules from `agents/mockup-builder.md`). The user's key stays in memory: never in a
  file, a log, an answer to the window or a child process. Tests use `tests/helpers/fake-api.mjs`.
- `scripts/mcp/server.mjs`, `scripts/hooks/session-start.mjs`, `skills/`, `agents/`, `examples/`.
- `docs/example-spec/` - an example made by the full version: static pages in EN and PL, no scripts, only
  files next to them. Generated outside this repository: keep both languages the same when you edit by hand.

## Rules

- Never commit real Jira or Confluence addresses, e-mails, tokens or customer data. Examples are
  invented. Contact for readers is LinkedIn, never an e-mail address.
- Plain Node ESM, no npm dependencies, Node 18+. Tested on Windows only: the README promises nothing for macOS
  and Linux, but new code should not rule them out.
- Only what runs for the user goes into `plugins/`; tests and helpers stay in `tests/`.
- `npm test` (Node 22+) and `claude plugin validate .` before every commit; behaviour changes come
  with a test. Bump `version` in `plugin.json` on every release.
