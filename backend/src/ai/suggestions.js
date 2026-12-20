// Suggestion Worker + API gợi ý chủ động (Bảng 35) và job nền (hết hạn hành động, thông báo hết hạn thực phẩm).
import { query, one, insert, tx } from '../db/index.js';
import { fail, ok, intId, isLeader, scopeSql, scopeCols, ymdInTz, notify, loadActor } from '../lib/core.js';
import { fridgeJsonList, daysLeft } from '../services/views.js';
import { registry } from './tools.js';
import { validateArgs, actionRow, expireActions } from './guard.js';
import { config } from '../config.js';

const iso = (d) => (d ? new Date(d).toISOString() : null);
const suggestionJson = (s) => ({
  id: s.id, type: s.type, title: s.title, status: s.status, createdAt: iso(s.created_at), expiresAt: iso(s.expires_at),
  actions: (s.payload?.actions ?? []).map((a) => ({ tool: a.tool_name, summary: a.summary })),
});

async function upsertSuggestion(actor, type, dedupeKey, title, actions, expiresAt) {
  await query(
    `INSERT INTO ai_suggestions (group_id, owner_user_id, type, dedupe_key, title, payload, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING`,
    [scopeCols(actor).group_id, scopeCols(actor).owner_user_id, type, dedupeKey, title.slice(0, 200), JSON.stringify({ actions }), expiresAt],
  );
}
const act = (tool_name, args) => ({ tool_name, arguments: args, summary: String(registry.get(tool_name).summary(args)).slice(0, 300) });

/** Sinh gợi ý cho phạm vi dữ liệu của actor (nhóm hoặc kho cá nhân). Chạy lặp lại an toàn nhờ dedupe_key. */
export async function generateSuggestions(actor) {
  const tz = actor.timezone;
  const today = ymdInTz(new Date(), tz);
  const tomorrow = ymdInTz(new Date(Date.now() + 86400000), tz);
  const [cond, p] = scopeSql(actor, 'fi', 1);

  // 1) expiring_food: use_within trong 48 giờ tới.
  const exp = await query(
    `SELECT fi.*, f.name food_name FROM fridge_items fi JOIN foods f ON f.id = fi.food_id
      WHERE ${cond} AND fi.use_within >= now() AND fi.use_within < now() + interval '48 hours' ORDER BY fi.use_within`,
    p,
  );
  for (const it of exp) {
    const left = daysLeft(it.use_within, tz);
    const recipe = await one(
      `SELECT r.id, r.name FROM recipes r WHERE ${scopeSql(actor, 'r', 2)[0]}
         AND (r.food_id = $1 OR EXISTS (SELECT 1 FROM recipe_ingredients i WHERE i.recipe_id = r.id AND i.food_id = $1)) LIMIT 1`,
      [it.food_id, ...scopeSql(actor, 'r', 2)[1]],
    );
    const args = recipe ? { recipeId: recipe.id, timestamp: today, name: 'tối' } : { foodName: it.food_name, timestamp: today, name: 'tối' };
    await upsertSuggestion(
      actor, 'expiring_food', `fridge:${it.id}:${ymdInTz(it.use_within, tz)}`,
      `${it.food_name} sắp hết hạn (${left <= 0 ? 'hôm nay' : `còn ${left} ngày`}) - ${recipe ? `nấu "${recipe.name}" tối nay?` : 'lên kế hoạch dùng tối nay?'}`,
      [act('create_meal_plan', args)], it.use_within,
    );
  }

  // 2) shopping_from_plan: kế hoạch ngày mai cần thực phẩm chưa có trong tủ lạnh.
  const [mc, mp] = scopeSql(actor, 'm', 2);
  const plans = await query(`SELECT m.* FROM meal_plans m WHERE m.plan_date = $1 AND ${mc}`, [tomorrow, ...mp]);
  if (plans.length) {
    const needed = new Map();
    for (const pl of plans) {
      const ings = pl.recipe_id ? await query('SELECT food_id, quantity FROM recipe_ingredients WHERE recipe_id = $1', [pl.recipe_id]) : [];
      (ings.length ? ings : [{ food_id: pl.food_id, quantity: null }]).forEach((i) => needed.set(i.food_id, Math.max(needed.get(i.food_id) ?? 0, i.quantity ?? 1)));
    }
    const ids = [...needed.keys()];
    const [fc, fp] = scopeSql(actor, '', 2);
    const have = new Set((await query(`SELECT DISTINCT food_id FROM fridge_items WHERE food_id = ANY($1::bigint[]) AND use_within >= now() AND ${fc}`, [ids, ...fp])).map((r) => r.food_id));
    const missing = ids.filter((id) => !have.has(id));
    if (missing.length) {
      const names = await query('SELECT id, name FROM foods WHERE id = ANY($1::bigint[])', [missing]);
      const tasks = names.map((f) => ({ foodName: f.name, quantity: needed.get(f.id) }));
      await upsertSuggestion(
        actor, 'shopping_from_plan', `plan:${tomorrow}:${missing.sort().join(',')}`,
        `Bữa ăn ngày mai còn thiếu ${names.map((n) => n.name).join(', ')} - tạo danh sách đi chợ?`,
        [act('create_shopping_list', { name: `Đi chợ cho ngày ${tomorrow}`, date: today }), act('add_shopping_tasks', { listId: '$suggestion:0.listId', tasks })],
        new Date(`${tomorrow}T23:59:59Z`),
      );
    }
  }

  // 3) low_stock: thực phẩm dùng >= 2 lần trong kế hoạch 14 ngày qua nhưng tủ lạnh đã hết.
  const [lc, lp] = scopeSql(actor, 'm', 1);
  const often = await query(
    `SELECT m.food_id, f.name, count(*)::int n FROM meal_plans m JOIN foods f ON f.id = m.food_id
      WHERE ${lc} AND m.plan_date >= current_date - 14 AND m.plan_date <= current_date
        AND NOT EXISTS (SELECT 1 FROM fridge_items fi WHERE fi.food_id = m.food_id AND fi.use_within >= now()
                        AND fi.group_id IS NOT DISTINCT FROM m.group_id AND fi.owner_user_id IS NOT DISTINCT FROM m.owner_user_id)
      GROUP BY m.food_id, f.name HAVING count(*) >= 2`,
    lp,
  );
  if (often.length) {
    const [sc, sp] = scopeSql(actor, '', 1);
    const open = await one(`SELECT id, name FROM shopping_lists WHERE ${sc} AND completed_at IS NULL ORDER BY created_at DESC LIMIT 1`, sp);
    for (const f of often) {
      const actions = open
        ? [act('add_shopping_tasks', { listId: open.id, tasks: [{ foodName: f.name, quantity: 1 }] })]
        : [act('create_shopping_list', { name: `Đi chợ ${today}`, date: today }), act('add_shopping_tasks', { listId: '$suggestion:0.listId', tasks: [{ foodName: f.name, quantity: 1 }] })];
      await upsertSuggestion(actor, 'low_stock', `low:${f.food_id}:${today.slice(0, 8)}${Math.floor(Number(today.slice(8)) / 7)}`,
        `${f.name} hay được dùng nhưng tủ lạnh đã hết - thêm vào danh sách đi chợ?`, actions, new Date(Date.now() + 3 * 86400000));
    }
  }
}

/** Gợi ý chỉ hiển thị cho người có quyền thực hiện hành động trong payload (trưởng nhóm / kho cá nhân). */
export async function listSuggestions(actor, q = {}) {
  if (!isLeader(actor)) return ok('00431', 'Lấy danh sách gợi ý thành công', { suggestions: [] });
  const [cond, p] = scopeSql(actor, '', 1);
  const status = q.status || 'pending';
  const rows = await query(
    `SELECT * FROM ai_suggestions WHERE ${cond} AND status = $${p.length + 1} ${status === 'pending' ? 'AND expires_at > now()' : ''} ORDER BY created_at DESC LIMIT 50`,
    [...p, status],
  );
  return ok('00431', 'Lấy danh sách gợi ý thành công', { suggestions: rows.map(suggestionJson) });
}

export async function refreshSuggestions(actor) {
  if (isLeader(actor)) await generateSuggestions(actor);
  return listSuggestions(actor);
}

async function pendingSuggestion(actor, id) {
  const [cond, p] = scopeSql(actor, '', 2);
  const s = await one(`SELECT * FROM ai_suggestions WHERE id = $1 AND ${cond} AND status = 'pending' AND expires_at > now()`, [intId(id), ...p]);
  if (!s || !isLeader(actor)) fail(404, '00432', 'Không tìm thấy gợi ý hoặc gợi ý đã được xử lý');
  return s;
}

/** Chấp nhận: tạo hội thoại mới chứa tóm tắt gợi ý, chuyển payload thành ai_actions proposed. */
export async function acceptSuggestion(actor, body) {
  const s = await pendingSuggestion(actor, body.suggestionId);
  return tx(async () => {
    const claimed = await one(`UPDATE ai_suggestions SET status = 'accepted', decided_by = $2, decided_at = now() WHERE id = $1 AND status = 'pending' RETURNING id`, [s.id, actor.id]);
    if (!claimed) fail(404, '00432', 'Không tìm thấy gợi ý hoặc gợi ý đã được xử lý');
    const conv = await insert('ai_conversations', { user_id: actor.id, group_id: actor.group_id ?? null, title: s.title.slice(0, 150) });
    const actions = s.payload.actions ?? [];
    const msg = await insert('ai_messages', {
      conversation_id: conv.id, role: 'assistant',
      content: JSON.stringify([{ type: 'text', text: `Gợi ý: ${s.title}\nMình đã chuẩn bị ${actions.length} hành động bên dưới, bạn kiểm tra rồi bấm xác nhận nhé:\n${actions.map((a) => `- ${a.summary}`).join('\n')}` }]),
    });
    const created = [];
    for (const a of actions) {
      // "$suggestion:<index>.<field>" -> "$action:<id thật>.<field>"
      const args = JSON.parse(JSON.stringify(a.arguments).replace(/\$suggestion:(\d+)\./g, (_, i) => `$action:${created[Number(i)].id}.`));
      const v = validateArgs(registry.get(a.tool_name), args);
      if (!v.ok) continue;
      const dep = /\$action:(\d+)\./.exec(JSON.stringify(args));
      created.push(await insert('ai_actions', {
        conversation_id: conv.id, message_id: msg.id, user_id: actor.id, group_id: actor.group_id ?? null, tool_name: a.tool_name,
        risk_level: registry.get(a.tool_name).riskLevel, arguments: JSON.stringify(v.args), summary: a.summary, status: 'proposed',
        depends_on_action_id: dep ? Number(dep[1]) : null, expires_at: new Date(Date.now() + config.ai.actionTtlMin * 60000),
      }));
    }
    return ok('00434', 'Chấp nhận gợi ý thành công, các hành động đề xuất đã được tạo', { conversationId: conv.id, pendingActions: created.map(actionRow) });
  });
}

export async function dismissSuggestion(actor, body) {
  const s = await pendingSuggestion(actor, body.suggestionId);
  await query(`UPDATE ai_suggestions SET status = 'dismissed', decided_by = $2, decided_at = now() WHERE id = $1`, [s.id, actor.id]);
  return ok('00433', 'Bỏ qua gợi ý thành công');
}

// ======================= Job nền =======================
/** Thông báo thực phẩm sắp hết hạn / đã hết hạn cho mọi thành viên (mỗi mục một lần mỗi ngày). */
async function expiryNotifications() {
  const rows = await query(
    `SELECT fi.*, f.name food_name FROM fridge_items fi JOIN foods f ON f.id = fi.food_id
      WHERE fi.use_within < now() + interval '3 days' AND fi.use_within > now() - interval '7 days'`,
  );
  for (const it of rows) {
    const users = it.group_id
      ? await query('SELECT u.id, u.timezone FROM group_members gm JOIN users u ON u.id = gm.user_id WHERE gm.group_id = $1', [it.group_id])
      : await query('SELECT id, timezone FROM users WHERE id = $1', [it.owner_user_id]);
    for (const u of users) {
      const left = daysLeft(it.use_within, u.timezone);
      if (left > 2) continue;
      // Chỉ tạo (và đẩy) nhắc hạn trong khung 07:00-21:59 giờ địa phương để không làm phiền ban đêm; đến sáng job sẽ tạo.
      const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: u.timezone, hour: '2-digit', hour12: false }).format(new Date()));
      if (hour < 7 || hour >= 22) continue;
      const day = ymdInTz(new Date(), u.timezone);
      const expired = left < 0;
      await notify(
        u.id, expired ? 'food_expired' : 'food_expiring',
        expired ? `${it.food_name} đã hết hạn` : `${it.food_name} sắp hết hạn`,
        expired ? `Hãy kiểm tra và xử lý ${it.food_name} trong tủ lạnh.` : `${it.food_name} sẽ hết hạn ${left === 0 ? 'hôm nay' : `trong ${left} ngày`}.`,
        { fridgeItemId: it.id }, `fridge:${it.id}:${day}`,
      );
    }
  }
}

/** Chạy gợi ý lúc 07:00 và 17:00 theo múi giờ của trưởng nhóm (hoặc chủ kho cá nhân). */
async function scheduledSuggestions() {
  const owners = await query(
    `SELECT u.id, u.timezone FROM users u JOIN group_members gm ON gm.user_id = u.id AND gm.role = 'admin'
     UNION
     SELECT u.id, u.timezone FROM users u WHERE NOT EXISTS (SELECT 1 FROM group_members gm WHERE gm.user_id = u.id)
       AND EXISTS (SELECT 1 FROM fridge_items fi WHERE fi.owner_user_id = u.id)`,
  );
  for (const o of owners) {
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: o.timezone, hour: '2-digit', hour12: false }).format(new Date()));
    if (hour !== 7 && hour !== 17) continue;
    const actor = await loadActor(o.id);
    if (actor?.is_active) await generateSuggestions(actor).catch((e) => console.error('[Suggestion]', e.message));
  }
}

export function startWorkers() {
  const safe = (name, fn) => () => fn().catch((e) => console.error(`[Worker:${name}]`, e.message));
  const expire = safe('expire', async () => {
    await expireActions();
    await query(`UPDATE ai_suggestions SET status = 'expired' WHERE status = 'pending' AND expires_at < now()`);
  });
  const hourly = safe('hourly', async () => {
    await expiryNotifications();
    await scheduledSuggestions();
  });
  expire();
  hourly();
  const t1 = setInterval(expire, 60_000);
  const t2 = setInterval(hourly, 60 * 60_000);
  t1.unref();
  t2.unref();
}
