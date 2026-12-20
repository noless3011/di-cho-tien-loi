// Nạp dữ liệu kèm quan hệ và chuyển thành JSON đúng định dạng ứng dụng Flutter mong đợi.
import { query } from '../db/index.js';
import { ymdInTz } from '../lib/core.js';

const iso = (d) => (d ? new Date(d).toISOString() : null);

export const userJson = (u) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  username: u.username,
  language: u.language,
  timezone: u.timezone,
  imageUrl: u.image_url,
  systemRole: u.system_role,
  isActive: u.is_active,
  emailVerified: !!u.email_verified_at,
  group: u.group_id ? { id: u.group_id, name: u.group_name, role: u.group_role } : null,
  groupId: u.group_id ?? null,
  groupRole: u.group_role ?? null,
});

export const memberJson = (m) =>
  m ? { id: m.id, name: m.name, username: m.username, imageUrl: m.image_url, role: m.role || 'member' } : null;

export async function groupJson(groupId) {
  const [g] = await query('SELECT * FROM groups WHERE id = $1', [groupId]);
  if (!g) return null;
  const members = await query(
    `SELECT u.id, u.name, u.username, u.image_url, gm.role
       FROM group_members gm JOIN users u ON u.id = gm.user_id
      WHERE gm.group_id = $1 ORDER BY gm.role, gm.joined_at`,
    [groupId],
  );
  const invites = await query(
    `SELECT i.id, i.created_at, u.name, u.username FROM group_invites i JOIN users u ON u.id = i.invitee_user_id
      WHERE i.group_id = $1 AND i.status = 'pending' AND i.created_at > now() - interval '7 days' ORDER BY i.created_at`,
    [groupId],
  );
  return {
    id: g.id, name: g.name, createdAt: iso(g.created_at), members: members.map(memberJson),
    pendingInvites: invites.map((i) => ({ id: i.id, name: i.name, username: i.username, createdAt: iso(i.created_at) })),
  };
}

// ---------------- Thực phẩm ----------------
export const FOOD_SELECT = `
  SELECT f.*, c.name AS category_name, un.name AS unit_name
    FROM foods f JOIN categories c ON c.id = f.category_id JOIN units un ON un.id = f.unit_id`;

export const foodJson = (f) => ({
  id: f.id,
  name: f.name,
  imageUrl: f.image_url,
  category: { id: f.category_id, name: f.category_name },
  unit: { id: f.unit_id, name: f.unit_name },
  groupId: f.group_id,
});
export const foodRef = (f) =>
  f ? { id: f.id, name: f.name, unit: f.unit_name, imageUrl: f.image_url } : { id: 0, name: '(đã xóa)', unit: '', imageUrl: null };

export async function foodsByIds(ids) {
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return new Map();
  const rows = await query(`${FOOD_SELECT} WHERE f.id = ANY($1::bigint[])`, [uniq]);
  return new Map(rows.map((r) => [r.id, r]));
}

// ---------------- Tủ lạnh ----------------
/** Số ngày còn lại theo lịch (âm = đã hết hạn), tính theo múi giờ người dùng. */
export function daysLeft(useWithin, tz) {
  const a = Date.parse(ymdInTz(new Date(), tz));
  const b = Date.parse(ymdInTz(new Date(useWithin), tz));
  return Math.round((b - a) / 86400000);
}
export const EXPIRING_DAYS = 3;

export function fridgeJson(it, food, tz) {
  const left = it.days_left ?? daysLeft(it.use_within, tz);
  return {
    id: it.id,
    food: food ? foodJson(food) : null,
    quantity: it.quantity,
    useWithin: iso(it.use_within),
    location: it.location,
    note: it.note,
    version: it.version,
    status: left < 0 ? 'expired' : left <= EXPIRING_DAYS ? 'expiring' : 'fresh',
    daysLeft: left,
    purchasedAt: iso(it.purchased_at),
    storedAt: iso(it.created_at),
    createdAt: iso(it.created_at),
  };
}

export async function fridgeJsonList(items, tz) {
  const foods = await foodsByIds(items.map((i) => i.food_id));
  return items.map((i) => fridgeJson(i, foods.get(i.food_id), tz));
}

// ---------------- Mua sắm ----------------
export async function listJsonMany(lists) {
  if (!lists.length) return [];
  const ids = lists.map((l) => l.id);
  const tasks = await query('SELECT * FROM shopping_tasks WHERE list_id = ANY($1::bigint[]) ORDER BY id', [ids]);
  const userIds = [...lists.map((l) => l.assigned_user_id), ...tasks.map((t) => t.purchased_by)].filter(Boolean);
  const users = userIds.length
    ? await query(
        `SELECT u.id, u.name, u.username, u.image_url, gm.role FROM users u
           LEFT JOIN group_members gm ON gm.user_id = u.id WHERE u.id = ANY($1::bigint[])`,
        [[...new Set(userIds)]],
      )
    : [];
  const userMap = new Map(users.map((u) => [u.id, u]));
  const foods = await foodsByIds(tasks.map((t) => t.food_id));
  return lists.map((l) => {
    const items = tasks.filter((t) => t.list_id === l.id);
    const purchased = items.filter((t) => t.status !== 'pending').length;
    return {
      id: l.id,
      name: l.name,
      note: l.note,
      shoppingDate: l.shopping_date,
      createdAt: iso(l.created_at),
      completedAt: iso(l.completed_at),
      assignedTo: memberJson(userMap.get(l.assigned_user_id)),
      items: items.map((t) => ({
        id: t.id,
        food: foodJson(foods.get(t.food_id)),
        quantity: t.quantity,
        note: t.note,
        status: t.status,
        purchasedQuantity: t.purchased_quantity,
        purchasedBy: t.purchased_by ? { id: t.purchased_by, name: userMap.get(t.purchased_by)?.name } : null,
        purchasedAt: iso(t.purchased_at),
      })),
      progress: { total: items.length, purchased, done: items.length > 0 && purchased === items.length },
    };
  });
}
export const listJson = async (l) => (await listJsonMany([l]))[0];

// ---------------- Công thức & bữa ăn ----------------
export async function recipeJsonMany(recipes) {
  if (!recipes.length) return [];
  const ids = recipes.map((r) => r.id);
  const ings = await query('SELECT * FROM recipe_ingredients WHERE recipe_id = ANY($1::bigint[]) ORDER BY food_id', [ids]);
  const creators = await query('SELECT id, name FROM users WHERE id = ANY($1::bigint[])', [recipes.map((r) => r.created_by).filter(Boolean)]);
  const cmap = new Map(creators.map((u) => [u.id, u]));
  const foods = await foodsByIds([...recipes.map((r) => r.food_id), ...ings.map((i) => i.food_id)]);
  return recipes.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    htmlContent: r.html_content,
    food: foodRef(foods.get(r.food_id)),
    createdBy: r.created_by ? { id: r.created_by, name: cmap.get(r.created_by)?.name ?? null } : null,
    ingredients: ings.filter((i) => i.recipe_id === r.id).map((i) => ({ food: foodRef(foods.get(i.food_id)), quantity: i.quantity })),
  }));
}
export const recipeJson = async (r) => (await recipeJsonMany([r]))[0];

export async function mealJsonMany(plans) {
  if (!plans.length) return [];
  const foods = await foodsByIds(plans.map((p) => p.food_id));
  const recipeIds = plans.map((p) => p.recipe_id).filter(Boolean);
  const recipes = recipeIds.length ? await query('SELECT id, name FROM recipes WHERE id = ANY($1::bigint[])', [recipeIds]) : [];
  const rmap = new Map(recipes.map((r) => [r.id, r]));
  return plans.map((p) => {
    const food = foods.get(p.food_id);
    return {
      id: p.id,
      date: p.plan_date,
      plannedAt: iso(p.planned_at),
      mealPeriod: p.meal_name,
      food: foodRef(food),
      // Kế hoạch tạo theo tên thực phẩm (API báo cáo) không có công thức: hiển thị tên thực phẩm.
      recipe: p.recipe_id ? { id: p.recipe_id, name: rmap.get(p.recipe_id)?.name ?? '(đã xóa)' } : { id: null, name: food?.name ?? '' },
    };
  });
}
export const mealJson = async (p) => (await mealJsonMany([p]))[0];
