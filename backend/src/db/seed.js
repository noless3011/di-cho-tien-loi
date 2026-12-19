// Dữ liệu mẫu khi CSDL còn trống (tắt bằng SEED_DEMO_DATA=false).
// Tài khoản mẫu (mật khẩu 123456): admin@gmail.com (quản trị), leader@gmail.com (trưởng nhóm), member@gmail.com, con@gmail.com
import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { query, one, insert, tx } from './index.js';
import { ymdInTz } from '../lib/core.js';

const CATEGORIES = ['Thịt', 'Hải sản', 'Rau củ', 'Trái cây', 'Trứng & sữa', 'Đồ khô', 'Gia vị', 'Đồ uống'];
const UNITS = ['kg', 'g', 'quả', 'bó', 'gói', 'hộp', 'lít', 'chai', 'cái', 'củ'];
const FOODS = [
  ['Thịt gà', 'Thịt', 'kg'], ['Thịt bò', 'Thịt', 'kg'], ['Thịt lợn', 'Thịt', 'kg'], ['Cá hồi', 'Hải sản', 'kg'],
  ['Tôm', 'Hải sản', 'kg'], ['Trứng gà', 'Trứng & sữa', 'quả'], ['Sữa tươi', 'Trứng & sữa', 'lít'],
  ['Cà rốt', 'Rau củ', 'kg'], ['Bông cải xanh', 'Rau củ', 'kg'], ['Cà chua', 'Rau củ', 'kg'],
  ['Hành lá', 'Rau củ', 'bó'], ['Rau muống', 'Rau củ', 'bó'], ['Khoai tây', 'Rau củ', 'kg'],
  ['Gạo', 'Đồ khô', 'kg'], ['Mì khô', 'Đồ khô', 'gói'], ['Nấm', 'Rau củ', 'g'], ['Táo', 'Trái cây', 'kg'],
  ['Chuối', 'Trái cây', 'kg'], ['Nước mắm', 'Gia vị', 'chai'], ['Tỏi', 'Gia vị', 'g'],
];

export async function seedIfEmpty() {
  if (!config.seed) return;
  const [{ n }] = await query('SELECT count(*)::int n FROM users');
  if (n > 0) return;
  console.log(' Đang tạo dữ liệu mẫu...');
  const DAY = 86400000;
  const days = (d) => new Date(Date.now() + d * DAY);
  const tz = 'Asia/Ho_Chi_Minh';

  await tx(async () => {
    const hash = await bcrypt.hash('123456', config.bcryptRounds);
    const mkUser = (email, username, name, system_role = 'user') =>
      insert('users', { email, username, name, password_hash: hash, system_role, email_verified_at: new Date(), timezone: tz });
    await mkUser('admin@gmail.com', 'admin', 'Quản trị viên', 'admin');
    const leader = await mkUser('leader@gmail.com', 'leader', 'Nguyễn Văn Bố');
    const member = await mkUser('member@gmail.com', 'member', 'Nguyễn Thị Mẹ');
    const con = await mkUser('con@gmail.com', 'con', 'Nguyễn Văn Con');

    const g = await insert('groups', { name: 'Gia đình Nguyễn' });
    await insert('group_members', { group_id: g.id, user_id: leader.id, role: 'admin' });
    await insert('group_members', { group_id: g.id, user_id: member.id, role: 'member' });
    await insert('group_members', { group_id: g.id, user_id: con.id, role: 'member' });
    const scope = { group_id: g.id };

    const cat = {}, unit = {}, food = {};
    for (const c of CATEGORIES) cat[c] = (await insert('categories', { name: c })).id;
    for (const u of UNITS) unit[u] = (await insert('units', { name: u })).id;
    for (const [name, c, u] of FOODS) food[name] = (await insert('foods', { name, category_id: cat[c], unit_id: unit[u] })).id;

    const fridge = [
      ['Thịt gà', 1.2, 2, 'cool'], ['Thịt bò', 0.5, 20, 'freezer'], ['Trứng gà', 10, 12, 'cool'], ['Cà chua', 0.6, 1, 'cool'],
      ['Hành lá', 1, -1, 'cool'], ['Sữa tươi', 2, 5, 'cool'], ['Cà rốt', 0.8, 7, 'cool'], ['Tôm', 0.4, 30, 'freezer'],
      ['Gạo', 5, 180, 'other'], ['Táo', 1, 3, 'cool'],
    ];
    for (const [f, q, d, location] of fridge) {
      await insert('fridge_items', { ...scope, food_id: food[f], quantity: q, use_within: days(d), location, purchased_at: days(-3), created_at: days(-3) });
    }

    const html = '<p>Bước 1: Sơ chế, rửa sạch và cắt nguyên liệu vừa ăn.</p><p>Bước 2: Ướp gia vị khoảng 15 phút.</p><p>Bước 3: Nấu chín trên lửa vừa, nêm nếm lại cho vừa miệng.</p><p>Bước 4: Bày ra đĩa và dùng nóng.</p>';
    const recipes = [
      ['Gà kho gừng', 'Thịt gà', 'Món gà kho đậm đà, thơm mùi gừng.', [['Thịt gà', 0.5], ['Hành lá', 1], ['Nước mắm', null], ['Tỏi', 20]]],
      ['Bò xào bông cải', 'Thịt bò', 'Bò mềm xào bông cải xanh giòn ngọt.', [['Thịt bò', 0.3], ['Bông cải xanh', 0.4], ['Tỏi', 10]]],
      ['Trứng chiên cà chua', 'Trứng gà', 'Món nhanh gọn cho bữa sáng.', [['Trứng gà', 3], ['Cà chua', 0.2], ['Hành lá', 1]]],
      ['Canh tôm rau muống', 'Tôm', 'Canh thanh mát ngày hè.', [['Tôm', 0.2], ['Rau muống', 1]]],
      ['Cá hồi áp chảo', 'Cá hồi', 'Cá hồi áp chảo sốt bơ tỏi.', [['Cá hồi', 0.4], ['Tỏi', 15], ['Khoai tây', 0.3]]],
    ];
    const recipeIds = [];
    for (const [name, main, description, ings] of recipes) {
      const r = await insert('recipes', { ...scope, food_id: food[main], created_by: leader.id, name, description, html_content: html });
      recipeIds.push(r);
      for (const [f, q] of ings) await insert('recipe_ingredients', { recipe_id: r.id, food_id: food[f], quantity: q });
    }

    const PERIOD_HOUR = { 'sáng': 7, 'trưa': 12, 'tối': 18 };
    for (const [d, period, ri] of [[0, 'trưa', 0], [0, 'tối', 1], [1, 'sáng', 2], [1, 'tối', 3], [2, 'tối', 4]]) {
      const date = ymdInTz(days(d), tz);
      const r = recipeIds[ri];
      await insert('meal_plans', { ...scope, recipe_id: r.id, food_id: r.food_id, plan_date: date, meal_name: period, planned_at: new Date(`${date}T${String(PERIOD_HOUR[period]).padStart(2, '0')}:00:00+07:00`) });
    }

    const mkList = (name, note, assigned, createdAt, completedAt) =>
      insert('shopping_lists', { ...scope, name, note, assigned_user_id: assigned, created_by: leader.id, created_at: createdAt, completed_at: completedAt });
    const l1 = await mkList('Đi chợ cuối tuần', 'Mua ở chợ gần nhà', member.id, days(-1), null);
    for (const [f, q] of [['Bông cải xanh', 0.5], ['Cá hồi', 0.4], ['Rau muống', 2], ['Chuối', 1]]) await insert('shopping_tasks', { list_id: l1.id, food_id: food[f], quantity: q });
    const l2 = await mkList('Mua đồ ăn sáng', null, leader.id, days(-4), days(-3));
    for (const [f, q] of [['Sữa tươi', 2], ['Trứng gà', 10]])
      await insert('shopping_tasks', { list_id: l2.id, food_id: food[f], quantity: q, status: 'in_fridge', purchased_quantity: q, purchased_by: leader.id, purchased_at: days(-3) });
    const l3 = await mkList('Siêu thị chiều nay', 'Ưu tiên hàng khuyến mãi', leader.id, days(-0.2), null);
    for (const [f, q, st] of [['Thịt lợn', 0.5, 'pending'], ['Khoai tây', 1, 'pending'], ['Mì khô', 3, 'bought'], ['Nấm', 200, 'pending']]) {
      const bought = st === 'bought';
      await insert('shopping_tasks', { list_id: l3.id, food_id: food[f], quantity: q, status: st, purchased_quantity: bought ? q : null, purchased_by: bought ? leader.id : null, purchased_at: bought ? days(-0.1) : null });
    }

    const events = [['purchase', 'Sữa tươi', 2, -3], ['purchase', 'Trứng gà', 10, -3], ['add', 'Thịt gà', 1.2, -3], ['consume', 'Trứng gà', 2, -2], ['discard', 'Cà chua', 0.2, -1], ['consume', 'Thịt bò', 0.3, -1]];
    for (const [type, f, q, d] of events) await insert('stock_events', { ...scope, type, food_id: food[f], quantity: q, actor_user_id: leader.id, occurred_at: days(d) });

    for (const u of [leader, member, con]) {
      await insert('notifications', { user_id: u.id, type: 'group', title: 'Chào mừng đến với nhóm', body: 'Bạn đang ở nhóm "Gia đình Nguyễn".', data: '{}' });
    }
    await insert('audit_logs', { action: 'system.seed', source: 'system', metadata: '{}' });
  });
  const u = await one('SELECT count(*)::int n FROM users');
  console.log(` Đã tạo dữ liệu mẫu (${u.n} tài khoản, mật khẩu 123456).`);
}
