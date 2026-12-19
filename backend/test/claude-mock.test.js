// Kiểm thử vòng lặp Agent với Claude qua một máy chủ giả lập Messages API (không tốn phí, không cần khóa thật).
// Máy chủ giả trả về luồng SSE giống API thật và kiểm tra request: tool_result ghép đúng, lịch sử chỉ nối thêm.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 3990 + Math.floor(Math.random() * 9);
const MOCK_PORT = PORT + 100;
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dctl-claude-'));
const requests = [];
let script = []; // các phản hồi lần lượt: [{content:[...], stop_reason}]
let proc, mock, logs = '';

function sse(res, msg) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const w = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify({ type: event, ...data })}\n\n`);
  w('message_start', { message: { id: `msg_${requests.length}`, type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 0 } } });
  msg.content.forEach((b, index) => {
    if (b.type === 'text') {
      w('content_block_start', { index, content_block: { type: 'text', text: '' } });
      w('content_block_delta', { index, delta: { type: 'text_delta', text: b.text } });
    } else if (b.type === 'thinking') {
      w('content_block_start', { index, content_block: { type: 'thinking', thinking: '', signature: '' } });
      w('content_block_delta', { index, delta: { type: 'signature_delta', signature: b.signature } });
    } else {
      w('content_block_start', { index, content_block: { type: 'tool_use', id: b.id, name: b.name, input: {} } });
      w('content_block_delta', { index, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } });
    }
    w('content_block_stop', { index });
  });
  w('message_delta', { delta: { stop_reason: msg.stop_reason, stop_sequence: null }, usage: { output_tokens: 20 } });
  w('message_stop', {});
  res.end();
}

before(async () => {
  mock = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = JSON.parse(raw);
      requests.push({ body, headers: req.headers });
      sse(res, script.shift() ?? { content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn' });
    });
  }).listen(MOCK_PORT);
  proc = spawn(process.execPath, ['src/server.js'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, PORT: String(PORT), DATA_DIR, AI_PROVIDER: 'anthropic', AI_API_KEY: 'test-key', AI_MODEL: 'claude-opus-5-5', AI_BASE_URL: '', AI_EFFORT: 'medium', ANTHROPIC_BASE_URL: `http://127.0.0.1:${MOCK_PORT}`, BCRYPT_ROUNDS: '4', DATABASE_URL: '' },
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

test('vòng lặp công cụ: đọc tự chạy, ghi chờ xác nhận với tham chiếu $action, lịch sử append-only', async () => {
  const login = await (await fetch(`${BASE}/user/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'leader@gmail.com', password: '123456' }) })).json();
  const t = login.data.accessToken;

  script = [
    { content: [{ type: 'thinking', signature: 'sig1' }, { type: 'tool_use', id: 'tu_1', name: 'find_expiring_items', input: { withinDays: 2 } }], stop_reason: 'tool_use' },
    { content: [{ type: 'tool_use', id: 'tu_2', name: 'create_shopping_list', input: { name: 'Đi chợ tối nay', assignToUsername: 'member' } }], stop_reason: 'tool_use' },
    { content: [{ type: 'tool_use', id: 'tu_3', name: 'add_shopping_tasks', input: { listId: '$action:2.listId', tasks: [{ foodName: 'Cà chua', quantity: 0.5 }] } }], stop_reason: 'tool_use' },
    { content: [{ type: 'text', text: 'Thịt gà sắp hết hạn. Mình đã chuẩn bị danh sách, bạn xác nhận nhé.' }], stop_reason: 'end_turn' },
  ];
  const r = await post('/ai/chat', t, { message: 'Tối nay nấu gì từ đồ sắp hết hạn? Thiếu gì thì tạo danh sách giao cho member', clientContext: { screen: 'home' } });
  assert.equal(r.code, '00410', JSON.stringify(r) + logs);
  assert.equal(r.data.executedActions[0].tool, 'find_expiring_items');
  assert.equal(r.data.pendingActions.length, 2);
  assert.equal(r.data.pendingActions[1].dependsOn, r.data.pendingActions[0].actionId);
  assert.match(r.data.message.content, /xác nhận/);
  assert.equal(r.data.usage.outputTokens, 80);

  // Request đầu: tham số mô hình, công cụ theo vai trò, khối context
  const first = requests[0].body;
  assert.equal(first.model, 'claude-opus-5-5');
  assert.equal(first.fallbacks, 'default');
  assert.equal(first.output_config.effort, 'medium');
  assert.equal(first.thinking, undefined);
  assert.match(requests[0].headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
  assert.ok(first.tools.some((x) => x.name === 'create_shopping_list'));
  assert.match(first.messages[0].content[0].text, /<context>/);

  // Mỗi request sau = request trước + lượt mới (append-only), system và tools không đổi.
  for (let i = 1; i < 4; i++) {
    const prev = requests[i - 1].body, cur = requests[i].body;
    assert.equal(cur.system, prev.system);
    assert.deepEqual(cur.tools, prev.tools);
    assert.deepEqual(cur.messages.slice(0, prev.messages.length), prev.messages);
    const last = cur.messages.at(-1);
    assert.equal(last.role, 'user');
    assert.equal(last.content[0].type, 'tool_result');
  }
  // Khối thinking (có signature) được gửi lại nguyên vẹn
  assert.deepEqual(requests[1].body.messages[1].content[0], { type: 'thinking', thinking: '', signature: 'sig1' });
  const pendingResult = JSON.parse(requests[2].body.messages.at(-1).content[0].content);
  assert.equal(pendingResult.status, 'pending_confirmation');

  const ok = await post('/ai/action/confirm', t, { actionIds: r.data.pendingActions.map((a) => a.actionId) });
  assert.equal(ok.code, '00423', JSON.stringify(ok));

  // Lượt sau thấy ghi chú kết quả xác nhận
  script = [{ content: [{ type: 'text', text: 'Đã xong!' }], stop_reason: 'end_turn' }];
  const r2 = await post('/ai/chat', t, { conversationId: r.data.conversationId, message: 'cảm ơn' });
  assert.equal(r2.data.message.content, 'Đã xong!');
  const prev = requests[3].body, cur = requests[4].body;
  assert.deepEqual(cur.messages.slice(0, prev.messages.length - 1), prev.messages.slice(0, -1));
  const lastUser = cur.messages.at(-1);
  assert.ok(lastUser.content.some((b) => b.type === 'text' && b.text.includes('[Cập nhật hệ thống]')));
  assert.ok(lastUser.content.some((b) => b.type === 'text' && b.text === 'cảm ơn'));
});

test('giới hạn 8 lời gọi công cụ -> trả lời bằng văn bản, mã 00414; tham số sai được báo lại cho mô hình', async () => {
  const login = await (await fetch(`${BASE}/user/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'leader@gmail.com', password: '123456' }) })).json();
  const t = login.data.accessToken;
  const start = requests.length;
  script = [
    { content: [{ type: 'tool_use', id: 'bad', name: 'find_expiring_items', input: { withinDays: 99 } }], stop_reason: 'tool_use' },
    ...Array.from({ length: 7 }, (_, i) => ({ content: [{ type: 'tool_use', id: `t${i}`, name: 'list_units', input: {} }], stop_reason: 'tool_use' })),
    { content: [{ type: 'text', text: 'Tóm lại...' }], stop_reason: 'end_turn' },
  ];
  const r = await post('/ai/chat', t, { message: 'làm nhiều việc' });
  assert.equal(r.code, '00414', JSON.stringify(r));
  assert.equal(r.data.message.content, 'Tóm lại...');
  const sent = requests.slice(start);
  const badResult = sent[1].body.messages.at(-1).content[0];
  assert.equal(badResult.is_error, true);
  assert.match(badResult.content, /invalid_arguments/);
  assert.deepEqual(sent.at(-1).body.tool_choice, { type: 'none' });
});
