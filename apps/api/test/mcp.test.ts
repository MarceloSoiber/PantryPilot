import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

test('stdio MCP serves the offline graph through JSON-RPC', { timeout: 15_000 }, async () => {
  const entrypoint = fileURLToPath(new URL('../src/mcp.ts', import.meta.url));
  const child = spawn(process.execPath, ['--conditions=development', '--import', 'tsx', entrypoint], {
    env: { ...process.env, DEMO_MODE: 'true', NODE_OPTIONS: '' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk: string) => { stderr += chunk; });
  const lines = createInterface({ input: child.stdout });
  const iterator = lines[Symbol.asyncIterator]();
  async function request(id: number, method: string, params: Record<string, unknown> = {}) {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    const line = await iterator.next();
    assert.equal(line.done, false, `MCP process closed without responding: ${stderr}`);
    const response = JSON.parse(line.value) as { id: number; result?: unknown; error?: unknown };
    assert.equal(response.id, id);
    assert.equal(response.error, undefined);
    return response.result;
  }
  try {
    await request(1, 'initialize', {
      protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1.0.0' },
    });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    const listed = await request(2, 'tools/list') as { tools: { name: string }[] };
    assert.deepEqual(listed.tools.map(({ name }) => name), ['perguntar']);
    const result = await request(3, 'tools/call', { name: 'perguntar', arguments: { question: 'Como preparar arroz?' } }) as {
      isError?: boolean; content: { type: string; text: string }[];
    };
    assert.notEqual(result.isError, true);
    assert.equal(result.content[0]?.type, 'text');
    assert.match(result.content[0]?.text ?? '', /Modo demonstração/);
    assert.match(result.content[0]?.text ?? '', /evidência disponível é insuficiente/);
  } finally {
    child.stdin.end();
    lines.close();
    child.kill();
  }
});
