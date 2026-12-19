// Policy & Confirmation Guard: kiểm tra JSON Schema, quyết định tự thực thi hay chờ xác nhận (Bảng 33),
// thực thi qua Service với danh tính người dùng, ghi ai_actions + audit_logs (source = ai).
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { config } from '../config.js';
import { query, one, insert } from '../db/index.js';
import { ApiError, fail, ok, withContext, loadActor, intId } from '../lib/core.js';
import { registry, allowed } from './tools.js';

const ajv = new Ajv({ allErrors: true, coerceTypes: true, useDefaults: true, strict: false });
addFormats(ajv);
const validators = new Map();
function validatorFor(tool) {
  if (!validators.has(tool.name)) validators.set(tool.name, ajv.compile(tool.inputSchema));
  return validators.get(tool.name);
}

/** Kiểm tra tham số; trả về {ok, args, error}. Tham số được sao chép để không sửa đầu vào. */
export function validateArgs(tool, input) {
  const args = structuredClone(input ?? {});
  const v = validatorFor(tool);
  if (v(args)) return { ok: true, args };
  return { ok: false, error: ajv.errorsText(v.errors, { dataVar: 'input', separator: '; ' }) };
}

const REF_RE = /^\$action:(\d+)\.(\w+)$/;
/** Tìm các hành động được tham chiếu bằng "$action:N.field" trong tham số. */
export function referencedActions(args) {
  const ids = new Set();
  JSON.stringify(args, (_k, v) => {
    if (typeof v === 'string') {
      const m = REF_RE.exec(v);
      if (m) ids.add(Number(m[1]));
    }
    return v;
  });
  return [...ids];
}

async function resolveRefs(args, userId) {
  const out = structuredClone(args);
  const walk = async (obj) => {
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === 'string') {
        const m = REF_RE.exec(v);
        if (!m) continue;
        const a = await one('SELECT status, result FROM ai_actions WHERE id = $1 AND user_id = $2', [Number(m[1]), userId]);
        if (!a || a.status !== 'executed') throw new ApiError(409, '00424', `Hành động #${m[1]} chưa được thực hiện thành công`);
        const val = a.result?.[m[2]];
        if (val === undefined) throw new ApiError(409, '00424', `Hành động #${m[1]} không có trường ${m[2]}`);
        obj[k] = val;
      } else if (v && typeof v === 'object') await walk(v);
    }
  };
  await walk(out);
  return out;
}

/** Rút gọn kết quả ghi để tham chiếu sau này: các id chính của đối tượng vừa tạo/sửa. */
function pickResult(data) {
  if (!data || typeof data !== 'object') return {};
  const r = {};
  for (const [k, v] of Object.entries(data)) if (/Id$/.test(k) && (typeof v === 'number' || typeof v === 'string')) r[k] = v;
  if (data.food) Object.assign(r, { foodId: data.food.id, foodName: data.food.name });
  if (data.list) r.listId = data.list.id;
  if (data.item?.id) r.itemId = data.item.id;
  if (data.plan) r.planId = data.plan.id;
  if (data.recipe) r.recipeId = data.recipe.id;
  if (data.created) r.created = data.created.map((c) => c.foodName);
  if (data.failed?.length) r.failed = data.failed;
  return r;
}

/** Chạy công cụ với danh tính người dùng; quyền được tính lại tại thời điểm thực thi. */
export async function runTool(tool, userId, args, aiActionId = null) {
  const actor = await loadActor(userId);
  if (!actor || !actor.is_active) throw new ApiError(403, '00017', 'Tài khoản không còn hoạt động');
  if (!allowed(tool, actor)) throw new ApiError(403, '00017', 'Vai trò hiện tại không được phép dùng công cụ này');
  const resolved = await resolveRefs(args, userId);
  return withContext({ source: 'ai', aiActionId }, () => tool.run(actor, resolved));
}

const actionRow = (a) => ({
  actionId: a.id, id: a.id, tool: a.tool_name, riskLevel: a.risk_level, summary: a.summary, status: a.status,
  arguments: a.arguments, dependsOn: a.depends_on_action_id, resultCode: a.result_code, result: a.result,
  expiresAt: a.expires_at ? new Date(a.expires_at).toISOString() : null, conversationId: a.conversation_id,
  createdAt: new Date(a.created_at).toISOString(),
});
export { actionRow };

/**
 * Xử lý một lời gọi công cụ từ LLM. Trả về { action, llmContent, isError, image? }.
 * read: tự chạy; write: tự chạy khi auto_execute_level = write; destructive: luôn chờ xác nhận.
 */
export async function handleToolCall({ actor, settings, conversationId, messageId, name, input, pendingByFood }) {
  const tool = registry.get(name);
  if (!tool || !allowed(tool, actor)) {
    return { llmContent: JSON.stringify({ error: 'unknown_or_forbidden_tool', message: `Công cụ ${name} không tồn tại hoặc bạn không có quyền dùng.` }), isError: true };
  }
  const v = validateArgs(tool, input);
  if (!v.ok) return { llmContent: JSON.stringify({ error: 'invalid_arguments', message: v.error }), isError: true, invalid: true };
  const args = v.args;
  const summary = String(tool.summary(args)).slice(0, 300);
  const autoRun = tool.riskLevel === 'read' || (tool.riskLevel === 'write' && settings.auto_execute_level === 'write');

  // Hành động phụ thuộc: tham chiếu "$action:N" hoặc dùng thực phẩm đang chờ được khai báo trong lượt này.
  const refs = referencedActions(args);
  const foodDep = pendingByFood?.get(String(args.foodName ?? args.newFoodName ?? '').toLowerCase());
  const dependsOn = refs[0] ?? foodDep ?? null;
  if (dependsOn) {
    const parent = await one('SELECT id, status FROM ai_actions WHERE id = $1 AND user_id = $2', [dependsOn, actor.id]);
    if (!parent) return { llmContent: JSON.stringify({ error: 'invalid_reference', message: `Không có hành động #${dependsOn}` }), isError: true, invalid: true };
  }
  const base = {
    conversation_id: conversationId, message_id: messageId, user_id: actor.id, group_id: actor.group_id ?? null,
    tool_name: tool.name, risk_level: tool.riskLevel, arguments: JSON.stringify(args), summary, depends_on_action_id: dependsOn,
  };

  // Chờ xác nhận: không được tự chạy, hoặc phụ thuộc vào hành động chưa thực hiện.
  const parentPending = dependsOn && (await one(`SELECT 1 FROM ai_actions WHERE id = $1 AND status <> 'executed'`, [dependsOn]));
  if (!autoRun || parentPending) {
    const a = await insert('ai_actions', { ...base, status: 'proposed', expires_at: new Date(Date.now() + config.ai.actionTtlMin * 60000) });
    if (tool.name === 'create_food') pendingByFood?.set(args.name.toLowerCase(), a.id);
    return {
      action: a,
      proposed: true,
      llmContent: JSON.stringify({
        status: 'pending_confirmation', actionId: a.id, summary,
        note: `Hành động chưa được thực hiện; người dùng sẽ xác nhận trên thẻ. Các hành động sau cần kết quả của nó có thể tham chiếu "$action:${a.id}.<field>" (ví dụ listId, itemId, planId, recipeId, foodId).`,
      }),
    };
  }

  const a = await insert('ai_actions', { ...base, status: 'executing', decided_at: new Date() });
  try {
    const res = await runTool(tool, actor.id, args, a.id);
    const result = pickResult(res.data);
    const row = await one(
      `UPDATE ai_actions SET status = 'executed', result_code = $2, result = $3, executed_at = now() WHERE id = $1 RETURNING *`,
      [a.id, res.code, JSON.stringify(tool.riskLevel === 'read' ? {} : result)],
    );
    const data = tool.compact ? tool.compact(res.data) : res.data;
    return {
      action: row,
      image: res.image,
      llmContent: JSON.stringify({ code: res.code, message: res.message, ...(tool.riskLevel === 'read' ? { data } : { result }) }),
    };
  } catch (e) {
    const err = e instanceof ApiError ? e : new ApiError(500, '00008', 'Đã xảy ra lỗi máy chủ nội bộ');
    if (!(e instanceof ApiError)) console.error('[AI tool]', name, e);
    const row = await one(`UPDATE ai_actions SET status = 'failed', result_code = $2, result = $3, executed_at = now() WHERE id = $1 RETURNING *`, [
      a.id, err.code, JSON.stringify({ message: err.message }),
    ]);
    return { action: row, isError: true, llmContent: JSON.stringify({ error: err.code, message: err.message }) };
  }
}

// ======================= Xác nhận / từ chối =======================
async function appendToolNote(conversationIds, lines) {
  for (const cid of conversationIds) {
    const own = lines.filter((l) => l.conversationId === cid).map((l) => l.text);
    if (!own.length) continue;
    await insert('ai_messages', {
      conversation_id: cid, role: 'tool',
      content: JSON.stringify([{ type: 'text', text: `[Cập nhật hệ thống] Kết quả xử lý các hành động chờ xác nhận:\n${own.join('\n')}` }]),
    });
    await query('UPDATE ai_conversations SET updated_at = now() WHERE id = $1', [cid]);
  }
}

/** Đánh dấu failed các hành động con đang chờ khi hành động cha thất bại/bị từ chối. */
async function cascadeFail(parentId, lines) {
  const kids = await query(
    `UPDATE ai_actions SET status = 'failed', result_code = '00424', decided_at = now(),
            result = '{"message":"Hành động phụ thuộc không được thực hiện"}'
      WHERE depends_on_action_id = $1 AND status = 'proposed' RETURNING *`,
    [parentId],
  );
  for (const k of kids) {
    lines.push({ conversationId: k.conversation_id, text: `- #${k.id} ${k.summary}: không thực hiện vì hành động #${parentId} không thành công` });
    await cascadeFail(k.id, lines);
  }
  return kids;
}

export async function confirmActions(actor, body) {
  const ids = Array.isArray(body.actionIds) ? body.actionIds.map(intId) : null;
  if (!ids || !ids.length || ids.some((x) => !x)) fail(400, '00418', 'Vui lòng cung cấp mảng actionIds hợp lệ');
  const rows = await query('SELECT * FROM ai_actions WHERE id = ANY($1::bigint[]) AND user_id = $2 ORDER BY id', [ids, actor.id]);
  if (rows.length !== new Set(ids).size) fail(404, '00419', 'Không tìm thấy hành động');

  // Tham số chỉnh sửa được kiểm tra lại bằng JSON Schema trước khi chạy bất kỳ hành động nào.
  const edited = body.editedArguments && typeof body.editedArguments === 'object' ? body.editedArguments : {};
  const newArgs = new Map();
  for (const [k, v] of Object.entries(edited)) {
    const a = rows.find((r) => r.id === Number(k));
    if (!a) fail(400, '00422', `editedArguments chứa actionId ${k} không nằm trong actionIds`);
    const vr = validateArgs(registry.get(a.tool_name), v);
    if (!vr.ok) fail(400, '00422', `Tham số chỉnh sửa của hành động không hợp lệ: ${vr.error}`);
    newArgs.set(a.id, vr.args);
  }

  const results = [];
  const lines = [];
  for (const a of rows) {
    if (a.status !== 'proposed') {
      results.push({ actionId: a.id, status: 'failed', currentStatus: a.status, resultCode: '00420', message: 'Hành động không ở trạng thái chờ xác nhận' });
      continue;
    }
    if (new Date(a.expires_at) < new Date()) {
      await query(`UPDATE ai_actions SET status = 'expired' WHERE id = $1 AND status = 'proposed'`, [a.id]);
      results.push({ actionId: a.id, status: 'expired', resultCode: '00421', message: 'Hành động đã hết hạn xác nhận' });
      lines.push({ conversationId: a.conversation_id, text: `- #${a.id} ${a.summary}: đã hết hạn` });
      continue;
    }
    // Chuyển trạng thái nguyên tử: mỗi hành động chỉ chạy một lần kể cả khi bấm xác nhận nhiều lần.
    const args = newArgs.get(a.id) ?? a.arguments;
    const claimed = await one(
      `UPDATE ai_actions SET status = 'executing', decided_at = now(), arguments = $2 WHERE id = $1 AND status = 'proposed' RETURNING *`,
      [a.id, JSON.stringify(args)],
    );
    if (!claimed) {
      results.push({ actionId: a.id, status: 'failed', resultCode: '00420', message: 'Hành động không ở trạng thái chờ xác nhận' });
      continue;
    }
    if (a.depends_on_action_id) {
      const p = await one('SELECT status FROM ai_actions WHERE id = $1', [a.depends_on_action_id]);
      if (p?.status !== 'executed') {
        await query(`UPDATE ai_actions SET status = 'failed', result_code = '00424', result = $2 WHERE id = $1`, [
          a.id, JSON.stringify({ message: `Hành động #${a.depends_on_action_id} chưa được thực hiện` }),
        ]);
        results.push({ actionId: a.id, status: 'failed', resultCode: '00424', message: `Cần xác nhận hành động #${a.depends_on_action_id} trước` });
        lines.push({ conversationId: a.conversation_id, text: `- #${a.id} ${a.summary}: thất bại vì hành động #${a.depends_on_action_id} chưa được thực hiện` });
        await cascadeFail(a.id, lines);
        continue;
      }
    }
    try {
      const res = await runTool(registry.get(a.tool_name), actor.id, args, a.id);
      const result = pickResult(res.data);
      await query(`UPDATE ai_actions SET status = 'executed', result_code = $2, result = $3, executed_at = now() WHERE id = $1`, [a.id, res.code, JSON.stringify(result)]);
      results.push({ actionId: a.id, status: 'executed', resultCode: res.code, result, message: res.message });
      lines.push({ conversationId: a.conversation_id, text: `- #${a.id} ${a.summary}: đã thực hiện (${res.code}) ${JSON.stringify(result)}` });
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(500, '00008', 'Đã xảy ra lỗi máy chủ nội bộ');
      if (!(e instanceof ApiError)) console.error('[AI confirm]', a.tool_name, e);
      await query(`UPDATE ai_actions SET status = 'failed', result_code = $2, result = $3, executed_at = now() WHERE id = $1`, [a.id, err.code, JSON.stringify({ message: err.message })]);
      results.push({ actionId: a.id, status: 'failed', resultCode: err.code, message: err.message });
      lines.push({ conversationId: a.conversation_id, text: `- #${a.id} ${a.summary}: thất bại (${err.code}) ${err.message}` });
      await cascadeFail(a.id, lines);
    }
  }
  await appendToolNote([...new Set(rows.map((r) => r.conversation_id))], lines);
  const allOk = results.every((r) => r.status === 'executed');
  return allOk ? ok('00423', 'Thực hiện hành động thành công', { results }) : ok('00424', 'Một số hành động thực hiện thất bại, xem chi tiết trong data', { results });
}

export async function rejectActions(actor, body) {
  const ids = Array.isArray(body.actionIds) ? body.actionIds.map(intId) : null;
  if (!ids || !ids.length || ids.some((x) => !x)) fail(400, '00418', 'Vui lòng cung cấp mảng actionIds hợp lệ');
  const rows = await query(
    `UPDATE ai_actions SET status = 'rejected', decided_at = now(), result = $3
      WHERE id = ANY($1::bigint[]) AND user_id = $2 AND status = 'proposed' RETURNING *`,
    [ids, actor.id, JSON.stringify({ reason: body.reason ? String(body.reason).slice(0, 300) : null })],
  );
  if (!rows.length) {
    const any = await one('SELECT 1 FROM ai_actions WHERE id = ANY($1::bigint[]) AND user_id = $2', [ids, actor.id]);
    if (!any) fail(404, '00419', 'Không tìm thấy hành động');
    fail(409, '00420', 'Hành động không ở trạng thái chờ xác nhận');
  }
  const lines = rows.map((a) => ({ conversationId: a.conversation_id, text: `- #${a.id} ${a.summary}: người dùng từ chối${body.reason ? ` (lý do: ${body.reason})` : ''}` }));
  for (const a of rows) await cascadeFail(a.id, lines);
  await appendToolNote([...new Set(rows.map((r) => r.conversation_id))], lines);
  return ok('00425', 'Từ chối hành động thành công', { rejected: rows.map((r) => r.id) });
}

/** Job dọn dẹp: hành động chờ quá hạn -> expired. */
export async function expireActions() {
  const rows = await query(`UPDATE ai_actions SET status = 'expired' WHERE status = 'proposed' AND expires_at < now() RETURNING id`);
  return rows.length;
}
