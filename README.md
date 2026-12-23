# Jira Automation Companion - DEMO

[Wersja polska](README.pl.md)

> **This is a demo.** It shows one small part of Jira Automation Companion. The full version is a
> separate, private project that already works; only this demo is still being prepared.

**[See the demo online](https://kacperweiss.github.io/jira-automation-companion-plugin-demo/)**, without
installing anything: a mockup to click through and a complete example specification.

**[Watch the full version at work](https://kacperweiss.github.io/jira-automation-companion-plugin-demo/#films)**: three short films, for a manager, a developer and
about the settings (English voice, English and Polish subtitles).

[![A frame of the film: the order of work in the app window](docs/films/manager.jpg)](https://kacperweiss.github.io/jira-automation-companion-plugin-demo/#films)

Describe an app in plain words and get a mockup you can click through: screens for computer and
phone, including the situations people usually forget, such as "no free times".

There are two ways to try it. Neither needs a Jira account. The demo was tested on Windows.

| | You need | Who pays for Claude |
| --- | --- | --- |
| [In Claude Code](#try-it-in-claude-code) | Node.js and Claude Code | your Claude Code plan |
| [Without Claude Code](#try-it-without-claude-code-experimental) (experimental) | Windows and Node.js; an API key only for new mockups | your Claude Console account |

## Try it in Claude Code

You need [Claude Code](https://code.claude.com) and [Node.js](https://nodejs.org) 18 or newer.

**1. Install the demo** in one of two ways:

**Option A - download it first.** Download this repository, open a terminal in its folder and run:

```
claude plugin marketplace add ./
claude plugin install jira-companion-demo@jira-automation-companion-demo
```

**Option B - straight from GitHub.** You do not download anything yourself, but you need
[Git](https://git-scm.com). In any terminal run:

```
claude plugin marketplace add KacperWeiss/jira-automation-companion-plugin-demo
claude plugin install jira-companion-demo@jira-automation-companion-demo
```

**2. Start `claude`** and type one of these:

| Type | What happens |
| --- | --- |
| `/jira-companion-demo:app` | opens a window where you do everything with buttons |
| `/jira-companion-demo:mockup example` | opens a finished example: booking a visit at a hair salon |
| `/jira-companion-demo:mockup a booking app for a bike repair shop` | builds a mockup from your description |

Keep the terminal open while you use the window: Claude works there, and the window shows the result.

## Try it without Claude Code (experimental)

1. Install [Node.js](https://nodejs.org) 18 or newer.
2. Download this repository (**Code > Download ZIP**) and extract it.
3. In the extracted folder, double-click **Start demo - Windows**. If Windows warns about an unknown
   file, choose **More info > Run anyway**.

The finished example opens without a key.

**Making your own mockup with an API key is experimental:** it was tested only with simulated answers
from Claude, not yet with a real key. To try it, paste a
[Claude API key](https://platform.claude.com/settings/keys) into the window. The window shows about
how much each request cost. The key stays in the program's memory until you close the window: it is
never saved, and it is sent only to Anthropic. You can also set it in the environment variable
`JCA_DEMO_API_KEY` before you start the demo.

## Start from a Jira issue (optional)

The demo can read one Jira issue and suggest the screens it needs. It **only reads**: it cannot change
anything in Jira. Jira Cloud and Jira on your company's own server (Data Center) both work.

1. Get a token. Jira Cloud:
   [API tokens](https://id.atlassian.com/manage-profile/security/api-tokens) > **Create API token** (not
   the one "with scopes"). Company server: your profile > **Personal Access Tokens**.
2. Double-click **Jira token - Windows** in the demo folder (if you installed straight from GitHub,
   download this repository for this step) and paste the token. It is saved as your
   environment variable `JIRA_PAT`; the same file can remove it again.
3. Start the demo, or Claude Code with its terminal, again. In the window choose **Connect Jira** and
   enter the address.

Then type the issue key in the window, or `/jira-companion-demo:mockup ABC-123` in Claude Code. The text
of that issue is sent to Claude, like everything else you ask it about. The token is not.

## Where your mockups are

Both ways save them in the `jira-companion-demo` folder in your home folder, so a mockup made in one
also opens in the other.

## What the full version already does

- writes a specification in Confluence from a conversation, with mockups like the ones here
- splits the specification into Jira issues with estimates, and plans their order: what blocks what,
  and what can be done in parallel
- prepares sprint reports, stand-up summaries and backlog checks
- takes a developer from a Jira issue to reviewed code
- shows its changes to Jira and Confluence first and waits for your yes, unless you asked for exactly
  that change

**See an example:**
[a specification made by the full version](https://kacperweiss.github.io/jira-automation-companion-plugin-demo/example-spec/en.html),
with mockups, the order of work and the conversation it was made from.

**Watch it at work:** [three short films](https://kacperweiss.github.io/jira-automation-companion-plugin-demo/#films).

## Preparing this demo

This list is only about the demo, not about the full version.

- [x] Clickable mockups in Claude Code
- [x] An app window, so you do not have to type commands
- [x] The app without Claude Code, with your own API key (experimental)
- [x] A mockup from a Jira issue
- [x] An example specification, as the full version writes it in Confluence
- [x] An example to look at online
- [x] Films of the full version at work

## License

You may try the demo free of charge; it is not open source. See [LICENSE](LICENSE).

This project is not affiliated with Atlassian or Anthropic. Jira and Confluence are trademarks of
Atlassian.
