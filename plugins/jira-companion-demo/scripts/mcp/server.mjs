#!/usr/bin/env node
// The demo's local MCP server: JSON-RPC over stdin / stdout, no dependencies, no network.
import fs from 'node:fs';
import readline from 'node:readline';
import { callTool, tools } from '../lib/tools.mjs';

const { version } = JSON.parse(fs.readFileSync(new URL('../../.claude-plugin/plugin.json', import.meta.url), 'utf8'));

const rpcError = (code, message) => Object.assign(new Error(message), { code });
const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);

async function handle({ id, method, params }) {
  switch (method) {
    case 'initialize':
      return {
        protocolVersion: params?.protocolVersion ?? '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'jira-companion-demo', version },
        instructions: 'DEMO: clickable UI mockups from a description. Start with the jira-companion-demo:mockup skill.',
      };
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: tools.map(({ handler, ...tool }) => tool) };
    case 'tools/call': {
      const result = await callTool(params?.name, params?.arguments);
      if (!result) throw rpcError(-32602, `Unknown tool: ${params?.name}`);
      return { content: [{ type: 'text', text: result.text }], isError: result.isError };
    }
    default:
      if (id === undefined) return undefined; // a notification
      throw rpcError(-32601, `Method not found: ${method}`);
  }
}

readline.createInterface({ input: process.stdin }).on('line', async (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    send({ id: null, error: { code: -32700, message: 'Parse error' } });
    return;
  }
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
    send({ id: null, error: { code: -32600, message: 'Invalid request' } });
    return;
  }
  try {
    const result = await handle(msg);
    if (msg.id !== undefined && result !== undefined) send({ id: msg.id, result });
  } catch (err) {
    if (msg.id !== undefined) send({ id: msg.id, error: { code: err.code ?? -32603, message: err.message } });
  }
});
