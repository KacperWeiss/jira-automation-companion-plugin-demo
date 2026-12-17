// A stand-in for the Claude API on 127.0.0.1: answers each message with the next scripted reply and
// keeps the requests. The stream is cut into small chunks, also inside characters.
import http from 'node:http';

export const KEY = 'test-key-0123456789abcdef';

export const textReply = (value) => ({ blocks: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }] });
export const saveReply = (input, id = 'toolu_1') => ({
  stop: 'tool_use',
  blocks: [{ type: 'thinking', thinking: '', signature: 'sig' }, { type: 'tool_use', id, name: 'save_mockup', json: typeof input === 'string' ? input : JSON.stringify(input) }],
});

function* sse({ blocks, stop = 'end_turn', error, usage }) {
  yield { type: 'message_start', message: { role: 'assistant', content: [], usage: { input_tokens: 1000, cache_read_input_tokens: 0, output_tokens: 1 } } };
  yield { type: 'ping' };
  for (const [index, block] of blocks.entries()) {
    const { json, text, signature, ...rest } = block;
    const start = block.type === 'text' ? { type: 'text', text: '' } : block.type === 'thinking' ? { type: 'thinking', thinking: '', signature: '' } : { ...rest, input: {} };
    yield { type: 'content_block_start', index, content_block: start };
    if (signature) yield { type: 'content_block_delta', index, delta: { type: 'signature_delta', signature } };
    for (const part of (text ?? json ?? '').match(/[\s\S]{1,400}/g) ?? []) {
      yield { type: 'content_block_delta', index, delta: text === undefined ? { type: 'input_json_delta', partial_json: part } : { type: 'text_delta', text: part } };
    }
    yield { type: 'content_block_stop', index };
  }
  if (error) return yield { type: 'error', error };
  yield { type: 'message_delta', delta: { stop_reason: stop }, usage: usage ?? { output_tokens: 500 } };
  yield { type: 'message_stop' };
}

/** replies: what textReply / saveReply made, { status, error, headers } or { hang: true }. */
export async function startFakeApi(t, replies = []) {
  const requests = [];
  const closed = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const fail = (status, error, headers = {}) => res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify({ type: 'error', error }));
    if (req.headers['x-api-key'] !== KEY) return fail(401, { type: 'authentication_error', message: 'invalid x-api-key' });
    if (req.url.startsWith('/v1/models')) return res.writeHead(200, { 'content-type': 'application/json' }).end('{"data":[]}');
    requests.push({ headers: req.headers, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
    const reply = replies.shift() ?? { status: 500, error: { type: 'api_error', message: 'no reply left' }, headers: { 'retry-after': '999' } };
    if (reply.status) return fail(reply.status, reply.error, reply.headers);
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.on('close', () => closed.push(res.writableFinished ? 'finished' : 'cut'));
    const bytes = Buffer.from([...sse(reply.hang ? { blocks: [{ type: 'text', text: 'x'.repeat(300) }] } : reply)].map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''));
    const end = reply.hang ? bytes.indexOf('event: message_delta') : bytes.length;
    for (let i = 0; i < end; i += 997) res.write(bytes.subarray(i, Math.min(i + 997, end)));
    if (!reply.hang) res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  return { url: `http://127.0.0.1:${server.address().port}`, requests, closed, replies };
}
