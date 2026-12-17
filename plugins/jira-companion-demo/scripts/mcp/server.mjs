#!/usr/bin/env node
// The demo's local MCP server: JSON-RPC over stdin / stdout, no dependencies. The app window
// (app_open) is served from this process too, on 127.0.0.1 only. The internet is used only to read a
// Jira issue the user asked for (lib/jira.mjs).
import fs from 'node:fs';
import readline from 'node:readline';
import { callTool, tools as mockupTools } from '../lib/tools.mjs';
import { appTools, noteWrite, stopApp } from '../app/tools.mjs';

const tools = [...mockupTools, ...appTools];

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
        instructions: 'DEMO: clickable UI mockups from a description. Start with the jira-companion-demo:app skill (a window) or jira-companion-demo:mockup (in the terminal).',
      };
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: tools.map(({ handler, ...tool }) => tool) };
    case 'tools/call': {
      const result = await callTool(tools, params?.name, params?.arguments);
      if (!result) throw rpcError(-32602, `Unknown tool: ${params?.name}`);
      if (params.name === 'mockup_write' && result.result?.written) noteWrite(result.result.slug);
      return { content: [{ type: 'text', text: result.text }], isError: result.isError };
    }
    default:
      if (id === undefined) return undefined; // a notification
      throw rpcError(-32601, `Method not found: ${method}`);
  }
}

const input = readline.createInterface({ input: process.stdin });
// The Claude Code session is over: the window's server ends with it.
input.on('close', stopApp);
process.on('exit', stopApp);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0));
input.on('line', async (line) => {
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
