// Starts the real MCP server with its own demo folder and talks JSON-RPC to it.
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import { SERVER_SCRIPT } from './paths.mjs';

export async function startMcpServer(home, env = {}) {
  const child = spawn(process.execPath, [SERVER_SCRIPT], { env: { ...process.env, JCA_DEMO_HOME: home, ...env }, stdio: ['pipe', 'pipe', 'inherit'] });
  const pending = new Map();
  let nextId = 1;
  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    const msg = JSON.parse(line);
    pending.get(msg.id)?.(msg);
    pending.delete(msg.id);
  });
  const rpc = (method, params) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => reject(new Error(`${method} timed out`)), 15_000);
      pending.set(id, (msg) => (clearTimeout(timer), resolve(msg)));
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  return {
    rpc,
    async call(name, args = {}) {
      const { result } = await rpc('tools/call', { name, arguments: args });
      const { text } = result.content[0];
      return result.isError ? { error: text } : JSON.parse(text);
    },
    close() {
      child.stdin.end();
      return new Promise((resolve) => (child.exitCode !== null ? resolve() : child.once('exit', resolve)));
    },
  };
}
