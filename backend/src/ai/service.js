// Các API ai/* ngoài chat: hội thoại, hành động, công cụ, cài đặt, mức dùng, ảnh đính kèm, nhật ký AI.
import { query, one, insert } from '../db/index.js';
import { fail, ok, intId, isBlank, paginate, pageResult } from '../lib/core.js';
import { toolCatalog } from './tools.js';
import { actionRow } from './guard.js';
import { getSettings } from './agent.js';
import { llmAvailable } from './llm.js';
import { config } from '../config.js';
import { requireSystemAdmin } from '../services/insight.js';

const iso = (d) => (d ? new Date(d).toISOString() : null);
const convJson = (c) => ({ id: c.id, title: c.title, status: c.status, createdAt: iso(c.created_at), updatedAt: iso(c.updated_at) });

async function ownConversation(actor, id) {
  const cid = intId(id);
  if (!cid) fail(400, '00409', 'Vui lòng cung cấp conversationId hợp lệ');
  const c = await one('SELECT * FROM ai_conversations WHERE id = $1', [cid]);
  if (!c) fail(404, '00402', 'Không tìm thấy cuộc hội thoại');
  if (c.user_id !== actor.id) fail(403, '00403', 'Bạn không có quyền truy cập cuộc hội thoại này');
  return c;
}

export async function createConversation(actor, body) {
  const title = isBlank(body.title) ? undefined : String(body.title).trim().slice(0, 150);
  const c = await insert('ai_conversations', { user_id: actor.id, group_id: actor.group_id ?? null, title });
  return ok('00404', 'Tạo cuộc hội thoại thành công', { conversation: convJson(c), conversationId: c.id }, 201);
}

export async function listConversations(actor, q) {
  const pg = paginate(q, 20, 100);
  const [{ total }] = await query(`SELECT count(*)::int total FROM ai_conversations WHERE user_id = $1 AND status = 'active'`, [actor.id]);
  const rows = await query(
    `SELECT * FROM ai_conversations WHERE user_id = $1 AND status = 'active' ORDER BY updated_at DESC LIMIT ${pg.limit} OFFSET ${pg.offset}`,
    [actor.id],
  );
  return ok('00405', 'Lấy danh sách cuộc hội thoại thành công', pageResult('conversations', rows.map(convJson), total, pg));
}

/**
 * Tin nhắn hiển thị: gộp mỗi lượt của trợ lý (nhiều lần gọi LLM + kết quả công cụ) thành một tin,
 * toolCalls lấy từ ai_actions; ghi chú xác nhận hiển thị role = tool.
 */
export async function conversationDetail(actor, id, q) {
  const c = await ownConversation(actor, id);
  const limit = Math.max(1, Math.min(200, Number(q.limit) || 50));
  const params = [c.id];
  let cond = '';
  if (intId(q.beforeId)) { params.push(intId(q.beforeId)); cond = `AND id < $2`; }
  const rows = (await query(`SELECT * FROM ai_messages WHERE conversation_id = $1 ${cond} ORDER BY id DESC LIMIT ${limit * 4}`, params)).reverse();
  const actions = await query('SELECT * FROM ai_actions WHERE conversation_id = $1 ORDER BY id', [c.id]);
  const toolsByMsg = new Map();
  for (const a of actions) if (a.message_id) toolsByMsg.set(a.message_id, [...(toolsByMsg.get(a.message_id) || []), a.tool_name]);

  const msgs = [];
  let cur = null; // lượt trợ lý đang gộp
  for (const r of rows) {
    const texts = r.content.filter((b) => b.type === 'text').map((b) => b.text);
    if (r.role === 'user') {
      cur = null;
      msgs.push({ id: r.id, role: 'user', text: texts.join('\n'), toolCalls: [], attachmentIds: r.content.filter((b) => b.type === 'image').map((b) => b.attachmentId), createdAt: iso(r.created_at) });
    } else if (r.role === 'assistant') {
      if (!cur) {
        cur = { id: r.id, role: 'assistant', text: '', toolCalls: [], attachmentIds: [], createdAt: iso(r.created_at) };
        msgs.push(cur);
      }
      cur.id = r.id;
      if (texts.length) cur.text = [cur.text, texts.join('')].filter(Boolean).join('\n\n');
      cur.toolCalls.push(...(toolsByMsg.get(r.id) || []));
    } else if (!r.content.some((b) => b.type === 'tool_result')) {
      cur = null;
      msgs.push({ id: r.id, role: 'tool', text: texts.join('\n'), toolCalls: [], attachmentIds: [], createdAt: iso(r.created_at) });
    }
  }
  return ok('00406', 'Lấy nội dung cuộc hội thoại thành công', {
    conversation: convJson(c),
    messages: msgs.filter((m) => m.text || m.toolCalls.length || m.attachmentIds.length).slice(-limit),
    actions: actions.map(actionRow),
    hasMore: rows.length >= limit * 4,
  });
}

export async function renameConversation(actor, body) {
  const c = await ownConversation(actor, body.conversationId);
  const title = String(body.newTitle ?? '').trim();
  if (!title) fail(400, '00409', 'Vui lòng cung cấp tiêu đề mới');
  await query('UPDATE ai_conversations SET title = $2 WHERE id = $1', [c.id, title.slice(0, 150)]);
  return ok('00407', 'Đổi tên cuộc hội thoại thành công');
}

export async function deleteConversation(actor, body) {
  const c = await ownConversation(actor, body.conversationId);
  await query('DELETE FROM ai_conversations WHERE id = $1', [c.id]);
  return ok('00408', 'Xóa cuộc hội thoại thành công');
}

export async function listActions(actor, q) {
  const params = [actor.id];
  let where = 'user_id = $1';
  if (!isBlank(q.conversationId)) { params.push(Number(q.conversationId)); where += ` AND conversation_id = $${params.length}`; }
  if (!isBlank(q.status)) { params.push(q.status); where += ` AND status = $${params.length}`; }
  const rows = await query(`SELECT * FROM ai_actions WHERE ${where} ORDER BY id DESC LIMIT 200`, params);
  return ok('00426', 'Lấy danh sách hành động thành công', { actions: rows.map(actionRow) });
}

export const listTools = async (actor) => ok('00427', 'Lấy danh sách công cụ AI thành công', { tools: await toolCatalog(actor) });

export async function settingsGet(actor) {
  const s = await getSettings(actor.id);
  return ok('00428', 'Lấy cài đặt AI thành công', {
    settings: { enabled: s.enabled, autoExecuteLevel: s.auto_execute_level, dailyTokenLimit: s.daily_token_limit },
    aiAvailable: true,
    provider: llmAvailable() ? config.ai.provider : 'offline',
    model: llmAvailable() ? config.ai.model : null,
  });
}

export async function settingsUpdate(actor, body) {
  await getSettings(actor.id);
  if (body.autoExecuteLevel !== undefined && !['read', 'write'].includes(body.autoExecuteLevel))
    fail(400, '00429', 'Giá trị autoExecuteLevel không hợp lệ, chỉ nhận read hoặc write');
  await query(
    `UPDATE ai_user_settings SET enabled = COALESCE($2, enabled), auto_execute_level = COALESCE($3, auto_execute_level), updated_at = now() WHERE user_id = $1`,
    [actor.id, body.enabled === undefined ? null : !!body.enabled, body.autoExecuteLevel ?? null],
  );
  return ok('00430', 'Cập nhật cài đặt AI thành công');
}

export async function usage(actor, q) {
  const params = [actor.id];
  let where = 'user_id = $1';
  if (q.from) { params.push(String(q.from).slice(0, 10)); where += ` AND usage_date >= $${params.length}`; }
  if (q.to) { params.push(String(q.to).slice(0, 10)); where += ` AND usage_date <= $${params.length}`; }
  const rows = await query(`SELECT * FROM ai_usage_daily WHERE ${where} ORDER BY usage_date DESC LIMIT 366`, params);
  const s = await getSettings(actor.id);
  const days = rows.map((r) => ({ date: r.usage_date, requestCount: r.request_count, inputTokens: r.input_tokens, outputTokens: r.output_tokens }));
  const totals = days.reduce((t, d) => ({ requestCount: t.requestCount + d.requestCount, inputTokens: t.inputTokens + d.inputTokens, outputTokens: t.outputTokens + d.outputTokens }), { requestCount: 0, inputTokens: 0, outputTokens: 0 });
  return ok('00435', 'Lấy thống kê sử dụng AI thành công', { days, totals, dailyTokenLimit: s.daily_token_limit });
}

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export async function uploadAttachment(actor, file, saveFile) {
  if (!file || !IMAGE_TYPES.includes(file.mimetype) || file.size < 1 || file.size > 5 * 1024 * 1024)
    fail(400, '00415', 'Vui lòng cung cấp ảnh hợp lệ (jpg, png, webp, tối đa 5MB)');
  const url = saveFile(file);
  const a = await insert('ai_attachments', { user_id: actor.id, file_url: url, mime_type: file.mimetype, size_bytes: file.size });
  return ok('00416', 'Tải ảnh lên thành công', { attachmentId: a.id, url }, 201);
}

export async function adminAiLogs(actor, q) {
  requireSystemAdmin(actor);
  const params = [];
  const where = ['TRUE'];
  if (!isBlank(q.userId)) { params.push(Number(q.userId)); where.push(`a.user_id = $${params.length}`); }
  if (!isBlank(q.status)) { params.push(q.status); where.push(`a.status = $${params.length}`); }
  if (q.from) { params.push(String(q.from).slice(0, 10)); where.push(`a.created_at >= $${params.length}::date`); }
  if (q.to) { params.push(String(q.to).slice(0, 10)); where.push(`a.created_at < $${params.length}::date + 1`); }
  const pg = paginate(q, 50, 200);
  const w = where.join(' AND ');
  const [{ total }] = await query(`SELECT count(*)::int total FROM ai_actions a WHERE ${w}`, params);
  const rows = await query(
    `SELECT a.*, u.name user_name, u.email user_email FROM ai_actions a JOIN users u ON u.id = a.user_id
      WHERE ${w} ORDER BY a.id DESC LIMIT ${pg.limit} OFFSET ${pg.offset}`,
    params,
  );
  return ok('00436', 'Lấy nhật ký AI thành công', pageResult('logs', rows.map((a) => ({ ...actionRow(a), user: { id: a.user_id, name: a.user_name, email: a.user_email } })), total, pg));
}
