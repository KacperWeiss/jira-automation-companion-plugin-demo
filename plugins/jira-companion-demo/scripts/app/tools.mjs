// The tools that connect Claude Code with the app window. The server lives in this process, so it
// ends together with the Claude Code session and nothing stays behind in the background.
import { demoHome } from '../lib/store.mjs';
import { openWindow } from './open-window.mjs';
import { startApp } from './server.mjs';
import { LIMITS, REPLIES } from './session.mjs';

let app;

export const noteWrite = (slug) => app?.noteWrite(slug);
export const stopApp = () => app?.stop();

const str = (maxLength, description) => ({ type: 'string', maxLength, description });

export const appTools = [
  {
    name: 'app_open',
    description:
      'Open the app window of the demo (called again: opens it again). Returns {opened, session}; session is the argument of the waiting command in the jira-companion-demo:app skill. opened: false -> also link, a one-time link for the user to open in a browser.',
    inputSchema: {
      type: 'object',
      properties: { language: { type: 'string', enum: ['en', 'pl'], description: "Language of the window; omit to use the computer's language" } },
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    handler: async ({ language }) => {
      if (language !== undefined && language !== 'en' && language !== 'pl') throw new Error('language must be en or pl.');
      app ??= await startApp(demoHome());
      if (language) app.setLanguage(language);
      const link = app.link();
      const opened = await openWindow(link);
      return { opened, session: app.id, ...(opened ? {} : { link }) };
    },
  },
  {
    name: 'app_reply',
    description:
      'Answer the open request of the app window. kind: progress (one short line, the request stays open), screens (answers propose: title, screens, assumptions), done (build or change finished; checked by code), message (a question or a problem; ends the request). Returns {accepted: true} or {accepted: false, reason, detail, missing?, extra?}.',
    inputSchema: {
      type: 'object',
      properties: {
        requestId: str(20, 'requestId of the request'),
        kind: { type: 'string', enum: [...REPLIES] },
        text: str(LIMITS.reply, 'progress, done, message: plain text for the user, in the language of the request'),
        title: str(LIMITS.title, 'screens: the name of the mockup'),
        screens: {
          type: 'array',
          maxItems: LIMITS.screens,
          description: 'screens: the main path first',
          items: {
            type: 'object',
            properties: {
              title: str(LIMITS.title, 'e.g. Choose a time'),
              purpose: str(2 * LIMITS.title, 'what the screen is for, one sentence'),
              versions: { type: 'array', maxItems: LIMITS.versions, items: { type: 'string', maxLength: LIMITS.title }, description: 'the normal one first, e.g. normal, no free times, loading, error' },
            },
            required: ['title', 'purpose', 'versions'],
          },
        },
        assumptions: { type: 'array', maxItems: LIMITS.assumptions, items: { type: 'string', maxLength: 3 * LIMITS.title }, description: 'screens: what you decided for the user' },
      },
      required: ['requestId', 'kind'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    handler: (args) => {
      if (!app) throw new Error('The app window is not open: call app_open first.');
      return app.session.reply(args);
    },
  },
];
