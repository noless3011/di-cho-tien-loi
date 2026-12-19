// Kiểm thử provider tương thích OpenAI qua máy chủ giả lập /chat/completions (stream SSE, không cần khóa thật).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 3900 + Math.floor(Math.random() * 9);
const MOCK_PORT = PORT + 100;
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dctl-openai-'));
const requests = [];
let script = [];
let proc, mock, logs = '';

function stream(res, msg) {
  if (msg.status) { res.writeHead(msg.status, { 'Content-Type': 'application/json' }); return res.end('{"error":{"message":"boom"}}'); }
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const w = (choices, extra = {}) => res.write(`data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', choices, ...extra })}\n\n`);
  w([{ index: 0, delta: { role: 'assistant', content: '' } }]);
  if (msg.text) for (const part of msg.text.match(/.{1,6}/gs)) w([{ index: 0, delta: { content: part } }]);
  (msg.tools ?? []).forEach((t, i) => {
    w([{ index: 0, delta: { tool_calls: [{ index: i, id: t.id, type: 'function', function: { name: t.name, arguments: '' } }] } }]);
    const args = JSON.stringify(t.input);
    for (const part of args.match(/.{1,9}/gs)) w([{ index: 0, delta: { tool_calls: [{ index: i, function: { arguments: part } }] } }]);
  });
  w([{ index: 0, delta: {}, finish_reason: msg.tools?.length ? 'tool_calls' : 'stop' }]);
  res.write(`data: ${JSON.stringify({ id: 'c', choices: [], usage: { prompt_tokens: 100, completion_tokens: 20 } })}\n\n`);
  res.write('data: [DONE]\n\n');
  res.end();
}

before(async () => {
  mock = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      requests.push({ url: req.url, body: JSON.parse(raw), headers: req.headers });
      stream(res, script.shift() ?? { text: 'ok' });
    });
  }).listen(MOCK_PORT);
  proc = spawn(process.execPath, ['src/server.js'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, PORT: String(PORT), DATA_DIR, AI_PROVIDER: 'openai', AI_API_KEY: 'sk-test', AI_BASE_URL: `http://127.0.0.1:${MOCK_PORT}/v1`, AI_MODEL: 'gpt-test', BCRYPT_ROUNDS: '4', DATABASE_URL: '' },
  });
  proc.stdout.on('data', (d) => (logs += d));
  proc.stderr.on('data', (d) => (logs += d));
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(`${BASE}/health`)).ok) return; } catch { /* chờ */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(logs);
});
after(() => {
  proc?.kill();
  mock?.close();
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
});

const post = async (p, token, body) => (await fetch(BASE + p, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
const token = async () => (await (await fetch(`${BASE}/user/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'leader@gmail.com', password: '123456' }) })).json()).data.accessToken;

test('OpenAI: vòng lặp công cụ, tool_call <-> tool_result, ghi chờ xác nhận', async () => {
  const t = await token();
  script = [
    { tools: [{ id: 'call_1', name: 'find_expiring_items', input: { withinDays: 2 } }] },
    { tools: [{ id: 'call_2', name: 'create_shopping_list', input: { name: 'Đi chợ tối nay' } }] },
    { text: 'Mình đã chuẩn bị danh sách, bạn xác nhận nhé.' },
  ];
  const r = await post('/ai/chat', t, { message: 'Thịt gà sắp hết hạn, tạo danh sách đi chợ giúp mình' });
  assert.equal(r.code, '00410', JSON.stringify(r) + logs);
  assert.equal(r.data.executedActions[0].tool, 'find_expiring_items');
  assert.equal(r.data.pendingActions.length, 1);
  assert.match(r.data.message.content, /xác nhận/);
  assert.equal(r.data.usage.inputTokens, 300);

  const first = requests[0];
  assert.equal(first.url, '/v1/chat/completions');
  assert.equal(first.headers.authorization, 'Bearer sk-test');
  assert.equal(first.body.model, 'gpt-test');
  assert.equal(first.body.stream, true);
  assert.equal(first.body.messages[0].role, 'system');
  assert.equal(first.body.messages[1].role, 'user');
  assert.match(first.body.messages[1].content, /<context>/);
  const tool = first.body.tools.find((x) => x.function.name === 'create_shopping_list');
  assert.equal(tool.type, 'function');
  assert.equal(tool.function.parameters.type, 'object');

  // Lượt 2: assistant có tool_calls (arguments là chuỗi JSON) rồi tới message role "tool".
  const m = requests[1].body.messages;
  const a = m.at(-2), tr = m.at(-1);
  assert.equal(a.role, 'assistant');
  assert.equal(a.tool_calls[0].id, 'call_1');
  assert.deepEqual(JSON.parse(a.tool_calls[0].function.arguments), { withinDays: 2 });
  assert.equal(tr.role, 'tool');
  assert.equal(tr.tool_call_id, 'call_1');
  assert.equal(typeof tr.content, 'string');
  assert.equal(JSON.parse(requests[2].body.messages.at(-1).content).status, 'pending_confirmation');

  const ok = await post('/ai/action/confirm', t, { actionIds: r.data.pendingActions.map((x) => x.actionId) });
  assert.equal(ok.code, '00423', JSON.stringify(ok));
});

test('OpenAI: lỗi nhà cung cấp -> 00413; tham số sai được báo lại cho mô hình', async () => {
  const t = await token();
  script = [{ status: 500 }];
  const r = await post('/ai/chat', t, { message: 'xin chào' });
  assert.equal(r.code, '00413', JSON.stringify(r));

  const start = requests.length;
  script = [
    { tools: [{ id: 'bad', name: 'find_expiring_items', input: { withinDays: 99 } }] },
    { text: 'Xin lỗi, mình sẽ thử lại.' },
  ];
  const r2 = await post('/ai/chat', t, { message: 'đồ sắp hết hạn' });
  assert.equal(r2.code, '00410', JSON.stringify(r2));
  const toolMsg = requests[start + 1].body.messages.at(-1);
  assert.equal(toolMsg.role, 'tool');
  assert.match(toolMsg.content, /^\[LỖI\]/);
});
