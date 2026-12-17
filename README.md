# Jira Automation Companion - DEMO

> **This is a demo.** It shows one small part of Jira Automation Companion. The full version is a
> separate, private project that already works; only this demo is still being prepared.

Describe an app in plain words and get a mockup you can click through: screens for computer and
phone, including the situations people usually forget, such as "no free times".

## Try it in Claude Code

You need [Claude Code](https://code.claude.com) and [Node.js](https://nodejs.org) 18 or newer. You do
not need a Jira account.

1. Download this repository and open a terminal in its folder.
2. Install the demo:

   ```
   claude plugin marketplace add ./
   claude plugin install jira-companion-demo@jira-automation-companion-demo
   ```

3. Start `claude` and type one of these:

   | Type | What happens |
   | --- | --- |
   | `/jira-companion-demo:app` | opens a window where you do everything with buttons |
   | `/jira-companion-demo:mockup example` | opens a finished example: booking a visit at a hair salon |
   | `/jira-companion-demo:mockup a booking app for a bike repair shop` | builds a mockup from your description |

Keep the terminal open while you use the window: Claude works there, and the window shows the result.

Your mockups are saved in the `jira-companion-demo` folder in your home folder.

## What the full version already does

- writes a specification in Confluence from a conversation, with mockups like the ones here
- splits the specification into Jira issues with estimates, and plans their order: what blocks what,
  and what can be done in parallel
- prepares sprint reports, stand-up summaries and backlog checks
- takes a developer from a Jira issue to reviewed code
- shows its changes to Jira and Confluence first and waits for your yes, unless you asked for exactly
  that change

A full tour, with pictures, will be added here.

## Preparing this demo

This list is only about the demo, not about the full version.

- [x] Clickable mockups in Claude Code
- [x] An app window, so you do not have to type commands
- [ ] The app without Claude Code, with your own API key
- [ ] A mockup from a Jira issue
- [ ] An example specification, as the full version writes it in Confluence
- [ ] A live example online, and a tour of everything the full version can do

## License

You may try the demo free of charge; it is not open source. See [LICENSE](LICENSE).

This project is not affiliated with Atlassian or Anthropic. Jira and Confluence are trademarks of
Atlassian.
