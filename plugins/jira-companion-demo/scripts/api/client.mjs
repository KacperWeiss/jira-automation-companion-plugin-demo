// The Claude API over plain HTTPS (the demo has no dependencies): one streamed message, a free check
// of a key, and what a message cost. The key is only ever sent to this address, in a header.
import { setTimeout as sleep } from 'node:timers/promises';

export const API_URL = 'https://api.anthropic.com';
const VERSION = '2026-10-21';
const RETRIES = 2;
const MAX_WAIT_MS = 30_000;

/** US dollars per million tokens (platform.claude.com/docs/en/about-claude/pricing, 2026-12-17). */
const PRICES = {
  'claude-opus-5-5': { input: 4, cacheWrite: 5, cacheRead: 0.2, output: 20 },
  'claude-sonnet-5-5': { input: 2, cacheWrite: 2.5, cacheRead: 0.1, output: 10 },
};

/** code: what the window says; detail: the API's own words, when they help the user. */
export class ApiError extends Error {
  constructor(code, detail) {
    super(detail ?? code);
    this.code = code;
    this.detail = detail;
  }
}

/** What the user can paste as a key: one line of visible ASCII. */
export const looksLikeKey = (key) => typeof key === 'string' && /^[\x21-\x7e]{20,300}$/.test(key);

const headers = (key) => ({ 'x-api-key': key, 'anthropic-version': VERSION });

function toError(status, type, details, message) {
  if (status === 401 || type === 'authentication_error') return new ApiError('key-invalid');
  if (status === 402 || type === 'billing_error' || details?.error_code === 'enforced_spend_limit_reached') return new ApiError('no-credit', message);
  if (status === 429 || type === 'rate_limit_error') return new ApiError('rate-limited');
  if (status >= 500 || ['overloaded_error', 'api_error', 'timeout_error'].includes(type)) return new ApiError('overloaded');
  return new ApiError('api-failed', message);
}

async function errorOf(res) {
  const { error } = await res.json().catch(() => ({}));
  return toError(res.status, error?.type, error?.details, typeof error?.message === 'string' ? error.message.slice(0, 300) : undefined);
}

/** fetch; no connection -> ApiError('offline'), stopped by the user -> the AbortError itself. */
async function request(url, options) {
  try {
    return await fetch(url, options);
  } catch (err) {
    if (options.signal?.aborted) throw err;
    throw new ApiError('offline');
  }
}

/** Asks for the list of models, which costs nothing: resolves when the key works. */
export async function checkKey(key, { url = API_URL } = {}) {
  const res = await request(`${url}/v1/models?limit=1`, { headers: headers(key), signal: AbortSignal.timeout(20_000) }).catch((err) => {
    throw err instanceof ApiError ? err : new ApiError('offline');
  });
  if (!res.ok) throw await errorOf(res);
  await res.body?.cancel();
}

export function costOf(model, usage) {
  const p = PRICES[model];
  return ((usage.input_tokens ?? 0) * p.input + (usage.cache_creation_input_tokens ?? 0) * p.cacheWrite + (usage.cache_read_input_tokens ?? 0) * p.cacheRead + (usage.output_tokens ?? 0) * p.output) / 1e6;
}

/** The JSON of each server-sent event. */
async function* events(body) {
  const decoder = new TextDecoder();
  let rest = '';
  for await (const chunk of body) {
    rest += decoder.decode(chunk, { stream: true });
    const lines = rest.split('\n');
    rest = lines.pop();
    for (const line of lines) if (line.startsWith('data:')) yield JSON.parse(line.slice(5));
  }
}

async function open(url, key, body, signal) {
  for (let attempt = 0; ; attempt++) {
    const res = await request(`${url}/v1/messages`, { method: 'POST', headers: { ...headers(key), 'content-type': 'application/json' }, body: JSON.stringify({ ...body, stream: true }), signal });
    if (res.ok) return res;
    const error = await errorOf(res);
    const wait = Number(res.headers.get('retry-after') ?? 2 ** (attempt + 1)) * 1000;
    if (attempt >= RETRIES || !['rate-limited', 'overloaded'].includes(error.code) || !(wait <= MAX_WAIT_MS)) throw error;
    await sleep(wait, undefined, { signal });
  }
}

/**
 * One message: { content, stopReason }. content can be sent back unchanged; a tool call whose input
 * is not valid JSON has invalidInput (the raw text) and an empty input.
 * onInput(text): the tool input so far. onCost(usd): once, also for a message that was cut short.
 */
export async function streamMessage({ key, body, signal, url = API_URL, onInput = () => {}, onCost = () => {} }) {
  const res = await open(url, key, body, signal);
  const content = [];
  let usage = {};
  let stopReason;
  let finished = false;
  let chars = 0;
  let json = '';
  try {
    for await (const e of events(res.body)) {
      if (e.type === 'error') throw toError(undefined, e.error?.type, e.error?.details, e.error?.message);
      if (e.type === 'message_start') usage = { ...e.message.usage };
      else if (e.type === 'content_block_start') {
        content[e.index] = { ...e.content_block };
        json = '';
      } else if (e.type === 'content_block_delta') {
        const block = content[e.index];
        const { delta } = e;
        if (delta.type === 'text_delta') block.text += delta.text;
        else if (delta.type === 'thinking_delta') block.thinking += delta.thinking;
        else if (delta.type === 'signature_delta') block.signature = delta.signature;
        else if (delta.type === 'input_json_delta') {
          json += delta.partial_json;
          onInput(json);
        }
        chars += (delta.text ?? delta.thinking ?? delta.partial_json ?? '').length;
      } else if (e.type === 'content_block_stop' && content[e.index].type === 'tool_use') {
        const block = content[e.index];
        try {
          block.input = JSON.parse(json || '{}');
        } catch {
          block.input = {};
          block.invalidInput = json;
        }
      } else if (e.type === 'message_delta') {
        stopReason = e.delta.stop_reason;
        for (const [name, value] of Object.entries(e.usage ?? {})) if (value !== null) usage[name] = value;
      } else if (e.type === 'message_stop') finished = true;
    }
    if (!finished) throw new ApiError('offline');
  } catch (err) {
    if (signal?.aborted || err instanceof ApiError) throw err;
    throw new ApiError('offline');
  } finally {
    // Cut short: the number of written tokens never came, so it is estimated from the text.
    if (!finished) usage.output_tokens = Math.max(usage.output_tokens ?? 0, Math.ceil(chars / 3));
    onCost(costOf(body.model, usage));
  }
  return { content, stopReason };
}
