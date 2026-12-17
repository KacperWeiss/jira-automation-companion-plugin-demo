# Jira Automation Companion - DEMO

> **This is a demo, and it is being built in the open.** It shows one workflow of the full version.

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
   | `/jira-companion-demo:mockup example` | opens a finished example: booking a visit at a hair salon |
   | `/jira-companion-demo:mockup a booking app for a bike repair shop` | builds a mockup from your description |

Your mockups are saved in the `jira-companion-demo` folder in your home folder.

## Progress

- [x] Clickable mockups in Claude Code
- [ ] An app window, so you do not have to type commands
- [ ] The app without Claude Code, with your own API key
- [ ] A mockup from a Jira issue
- [ ] An example specification, as the full version writes it in Confluence
- [ ] A live example online, and a tour of everything the full version can do

## License

You may try the demo free of charge; it is not open source. See [LICENSE](LICENSE).

This project is not affiliated with Atlassian or Anthropic. Jira and Confluence are trademarks of
Atlassian.
