#!/usr/bin/env node
// SessionStart hook: a first-run welcome. Once the user has a mockup it stays silent.
// A hook must never get in the way of a session, so any problem ends quietly.
import { demoHome, listMockups } from '../lib/store.mjs';

try {
  if (listMockups(demoHome()).length === 0) {
    process.stdout.write(
      JSON.stringify({
        systemMessage:
          'Jira Companion DEMO is ready. Type /jira-companion-demo:app to open its window, or /jira-companion-demo:mockup example to see a finished clickable mockup right here. No Jira account needed.',
        hookSpecificOutput: {
          hookEventName: 'SessionStart',
          additionalContext:
            'The jira-companion-demo plugin (a DEMO) is installed and has not been used yet. If the user asks how to start with it, offer the jira-companion-demo:app skill (a window with buttons) or jira-companion-demo:mockup (the same in the terminal). Do not bring it up otherwise.',
        },
      }),
    );
  }
} catch {
  // Nothing to say.
}
