// The conversation between the app window and whoever does the work (Claude Code, or api/worker.mjs
// with the user's API key; both are "Claude" below). The window sends
// one small request at a time - an action from a fixed list plus the user's own words, never a
// ready-made prompt; the rules for each action are in the `app` skill. The answer comes back
// through reply(), and what can be checked is checked here, by code. No I/O besides the store.
import crypto from 'node:crypto';
import { freeSlug, isSlug, readMockup } from '../lib/store.mjs';

export const ACTIONS = Object.freeze(['propose', 'build', 'change']);
export const REPLIES = Object.freeze(['progress', 'screens', 'done', 'message']);
export const LIMITS = Object.freeze({ text: 4000, reply: 1500, title: 120, screens: 20, versions: 8, assumptions: 12, messages: 60 });
/** The page says goodbye when it closes and when it reloads: closed = no sign of life this long after it. */
const GONE_MS = 8000;

/** A request the window or Claude got wrong; code is for the window, message for Claude. */
export class RequestError extends Error {
  constructor(code, message) {
    super(message ?? code);
    this.code = code;
  }
}

const newId = () => crypto.randomBytes(4).toString('hex');
const fold = (s) => s.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

function text(value, name, max) {
  if (typeof value !== 'string' || !value.trim()) throw new RequestError('bad-request', `${name} must be a text`);
  if (value.length > max) throw new RequestError('too-long', `${name} is ${value.length} characters, at most ${max}`);
  return value.trim();
}

function list(value, name, max, min = 0) {
  if (value === undefined && !min) return [];
  if (!Array.isArray(value) || value.length < min || value.length > max) throw new RequestError('bad-request', `${name} must be a list of ${min}-${max} items`);
  return value;
}

export class Session {
  /** { id, action, language, state: 'queued' | 'working', since, wrote, text?, slug?, proposal?, progress? } */
  request = null;
  /** The list of screens the user sees: { id, title, screens, assumptions } */
  proposal = null;
  /** The user's words the proposal is made from. */
  description = undefined;
  /** The Jira issue the proposal is made from (lib/jira.mjs readIssue). */
  issue = undefined;
  messages = [];
  /** The last finished mockup { id, slug }, so the window can open it. */
  result = null;
  waiter = null;
  lastWait = 0;
  goneSince = null;
  ended = false;
  /** US dollars, only with an API key: { last, total }; last = the newest request. */
  cost = { last: 0, total: 0 };

  constructor(home) {
    this.home = home;
  }

  #say(from, body, extra = {}) {
    this.messages.push({ id: newId(), from, text: body, ...extra });
    if (this.messages.length > LIMITS.messages) this.messages.shift();
  }

  // --- the window ---------------------------------------------------------------------------

  /** The window's request. One at a time, so the user always knows what is being worked on. */
  submit({ action, text: body, slug, language } = {}, issue) {
    if (!ACTIONS.includes(action)) throw new RequestError('bad-request', 'unknown action');
    if (language !== 'en' && language !== 'pl') throw new RequestError('bad-request', 'unknown language');
    if (this.request) throw new RequestError('busy');
    const request = { id: newId(), action, language, state: 'queued', since: Date.now(), wrote: new Set(), controller: new AbortController() };
    if (action === 'build') {
      if (!this.proposal) throw new RequestError('no-proposal');
      request.proposal = this.#plainProposal();
      request.slug = freeSlug(this.home, this.proposal.title);
      request.description = this.description;
      request.issue = this.issue;
    } else if (issue && action === 'propose') {
      // A new start: the issue takes the place of the user's own words.
      this.startOver();
      this.issue = issue;
      request.issue = issue;
      this.#say('you', `${issue.key}: ${issue.summary}`);
    } else {
      request.text = text(body, 'text', LIMITS.text);
      if (action === 'change') {
        if (!isSlug(slug) || readMockup(this.home, slug).reason) throw new RequestError('no-mockup');
        request.slug = slug;
      } else {
        // A change to the list, or the answer to a question: the first description goes along.
        if (this.description) request.description = this.description;
        if (this.issue) request.issue = this.issue;
        if (this.proposal) request.previousProposal = this.#plainProposal();
        this.description = this.description ? `${this.description}\n${request.text}`.slice(0, 3 * LIMITS.text) : request.text;
      }
      this.#say('you', request.text, request.slug ? { slug: request.slug } : {});
    }
    this.request = request;
    this.cost.last = 0;
    this.#deliver();
    return { id: request.id };
  }

  #plainProposal() {
    const { id, ...proposal } = this.proposal;
    return proposal;
  }

  /** The user stops a request; what Claude still sends for it is refused. */
  cancel() {
    if (this.request) this.#drop('cancelled');
  }

  /** Ends a request without a result; words that led to no list are not kept for the next one. */
  #drop(why, detail) {
    const { action, slug, controller } = this.request;
    this.#say('app', why, { code: true, ...(detail ? { detail } : {}), ...(action === 'change' ? { slug } : {}) });
    this.request = null;
    controller.abort();
    if (!this.proposal) this.#forgetWords();
  }

  #forgetWords() {
    this.description = undefined;
    this.issue = undefined;
  }

  /** A new description: the old list and its words are dropped. */
  startOver() {
    if (this.request) throw new RequestError('busy');
    this.proposal = null;
    this.#forgetWords();
  }

  windowBye() {
    this.goneSince = Date.now();
  }

  windowSeen() {
    this.goneSince = null;
  }

  windowClosed(now = Date.now()) {
    return this.goneSince !== null && now - this.goneSince > GONE_MS;
  }

  /** Called every few seconds: a closed window ends the waiting. */
  tick(now) {
    if (this.windowClosed(now)) this.waiter?.resolve({ action: 'closed', reason: 'window-closed' });
  }

  /** Everything the window shows. */
  snapshot() {
    const { request } = this;
    return {
      listening: Boolean(this.waiter) || request?.state === 'working' || Date.now() - this.lastWait < 4000,
      // Until Claude has waited once, the window is only starting.
      started: Boolean(this.waiter) || this.lastWait > 0,
      request: request && {
        id: request.id,
        action: request.action,
        state: request.state,
        seconds: Math.round((Date.now() - request.since) / 1000),
        ...(request.slug ? { slug: request.slug } : {}),
        ...(request.progress ? { progress: request.progress } : {}),
      },
      proposal: this.proposal,
      messages: this.messages,
      result: this.result,
      cost: this.cost,
    };
  }

  // --- Claude Code --------------------------------------------------------------------------

  /** What Claude gets to read: the request without the bookkeeping. */
  #forClaude() {
    const { id, state, since, wrote, controller, progress, ...rest } = this.request;
    return { requestId: id, ...rest };
  }

  #deliver() {
    if (!this.waiter || this.request?.state !== 'queued') return;
    this.request.state = 'working';
    this.waiter.resolve(this.#forClaude());
  }

  /**
   * Waits for the next request: the request, { action: 'closed' } or null (the signal: ask again).
   * again: the same waiting command asks once more.
   */
  wait(signal, { again = false } = {}) {
    // Claude waits for the next request while one is open: that one ended without an answer.
    if (!again && this.request?.state === 'working') this.#drop('unanswered');
    this.waiter?.resolve(null);
    if (this.ended) return Promise.resolve({ action: 'closed', reason: 'session-ended' });
    return new Promise((settle) => {
      const stop = () => waiter.resolve(null);
      const waiter = {
        resolve: (value) => {
          signal?.removeEventListener('abort', stop);
          if (this.waiter === waiter) this.waiter = null;
          this.lastWait = Date.now();
          settle(value);
        },
      };
      this.waiter = waiter;
      signal?.addEventListener('abort', stop, { once: true });
      this.#deliver();
    });
  }

  /** The request never reached Claude (the connection broke): the next wait() gets it. */
  requeue(id) {
    if (this.request?.id === id && this.request.state === 'working') this.request.state = 'queued';
  }

  /** Every mockup that was saved, also by the builder agent. */
  noteWrite(slug) {
    this.request?.wrote.add(slug);
  }

  /** Aborted when the request ends without an answer, so no more work is paid for. */
  signalOf(id) {
    return this.request?.id === id ? this.request.controller.signal : AbortSignal.abort();
  }

  /** The request cannot be answered; code: one of the window's problem texts. */
  fail(id, code, detail) {
    if (this.request?.id === id) this.#drop(code, detail);
  }

  addCost(usd) {
    this.cost = { last: this.cost.last + usd, total: this.cost.total + usd };
  }

  /** Claude's answer: { accepted: true } or { accepted: false, reason, ... } with what to do next. */
  reply({ requestId, kind, text: body, title, screens, assumptions } = {}) {
    if (!REPLIES.includes(kind)) throw new RequestError('bad-request', `kind must be one of: ${REPLIES.join(', ')}`);
    const { request } = this;
    if (!request || request.id !== requestId) {
      return { accepted: false, reason: 'cancelled', detail: 'this request is no longer open (the user stopped it): do nothing more for it and wait for the next one' };
    }
    if (kind === 'progress') {
      request.progress = text(body, 'text', LIMITS.reply);
      return { accepted: true };
    }
    if (kind === 'screens') {
      if (request.action !== 'propose') throw new RequestError('bad-request', 'screens answers only a propose request');
      this.proposal = {
        id: newId(),
        title: text(title, 'title', LIMITS.title),
        screens: list(screens, 'screens', LIMITS.screens, 1).map((s) => ({
          title: text(s?.title, 'a screen title', LIMITS.title),
          purpose: text(s?.purpose, 'a screen purpose', 2 * LIMITS.title),
          versions: list(s?.versions, 'versions', LIMITS.versions, 1).map((v) => text(v, 'a version', LIMITS.title)),
        })),
        assumptions: list(assumptions, 'assumptions', LIMITS.assumptions).map((a) => text(a, 'an assumption', 3 * LIMITS.title)),
      };
      this.request = null;
      return { accepted: true };
    }
    const said = text(body, 'text', LIMITS.reply);
    if (kind === 'done') {
      if (request.action === 'propose') throw new RequestError('bad-request', 'answer a propose request with screens or message');
      const problem = this.#check(request);
      if (problem) return { accepted: false, ...problem };
      this.result = { id: newId(), slug: request.slug };
      if (request.action === 'build') {
        this.proposal = null;
        this.#forgetWords();
      }
    }
    // Before a mockup is built there is none to show the message with.
    this.#say('claude', said, kind === 'done' || request.action === 'change' ? { slug: request.slug } : {});
    this.request = null;
    return { accepted: true };
  }

  /** "Done" is believed only when the mockup was saved and has the screens the user accepted. */
  #check({ action, slug, proposal, wrote }) {
    if (!wrote.has(slug)) {
      return { reason: 'not-written', detail: `no mockup was saved as ${slug} for this request: run the builder, or say what went wrong with kind "message"` };
    }
    const { mockup, reason } = readMockup(this.home, slug);
    if (!mockup) return { reason: 'unreadable', detail: reason };
    if (action !== 'build') return undefined;
    const missingFrom = (wanted, have) => {
      const titles = new Set(have.map((s) => fold(s.title)));
      return wanted.map((s) => s.title).filter((t) => !titles.has(fold(t)));
    };
    const missing = missingFrom(proposal.screens, mockup.screens);
    const extra = missingFrom(mockup.screens, proposal.screens);
    if (!missing.length && !extra.length) return undefined;
    return { reason: 'screens-differ', missing, extra, detail: 'the mockup must have exactly the accepted screens, with the same titles: run the builder with mode change to fix it' };
  }

  end() {
    this.ended = true;
    this.request?.controller.abort();
    this.waiter?.resolve({ action: 'closed', reason: 'session-ended' });
  }
}
