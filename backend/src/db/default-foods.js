// Danh mục thực phẩm mặc định (dùng chung cho mọi nhóm, group_id = NULL) kèm ảnh minh họa.
// Chạy mỗi lần khởi động và có tính lũy đẳng: món đã có thì giữ nguyên (chỉ bổ sung ảnh nếu còn trống).
// Ảnh nằm ở src/db/food-images (lấy từ Wikipedia/Wikimedia Commons, giấy phép mở), được chép vào <data>/uploads/foods.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { query, one, insert, update, tx } from './index.js';

const IMG_SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'food-images');

const CATEGORIES = ['Thịt', 'Hải sản', 'Rau củ', 'Trái cây', 'Trứng & sữa', 'Đồ khô', 'Gia vị', 'Đồ uống'];
const UNITS = ['kg', 'g', 'quả', 'bó', 'gói', 'hộp', 'lít', 'chai', 'cái', 'củ'];

// [tên, danh mục, đơn vị, tên tệp ảnh (không đuôi)]
const FOODS = [
  ['Thịt gà', 'Thịt', 'kg', 'thit-ga'], ['Thịt bò', 'Thịt', 'kg', 'thit-bo'], ['Thịt lợn', 'Thịt', 'kg', 'thit-lon'],
  ['Cá hồi', 'Hải sản', 'kg', 'ca-hoi'], ['Tôm', 'Hải sản', 'kg', 'tom'],
  ['Trứng gà', 'Trứng & sữa', 'quả', 'trung-ga'], ['Sữa tươi', 'Trứng & sữa', 'lít', 'sua-tuoi'], ['Phô mai', 'Trứng & sữa', 'hộp', 'pho-mai'],
  ['Cà rốt', 'Rau củ', 'kg', 'ca-rot'], ['Bông cải xanh', 'Rau củ', 'kg', 'bong-cai-xanh'], ['Cà chua', 'Rau củ', 'kg', 'ca-chua'],
  ['Hành lá', 'Rau củ', 'bó', 'hanh-la'], ['Rau muống', 'Rau củ', 'bó', 'rau-muong'], ['Khoai tây', 'Rau củ', 'kg', 'khoai-tay'],
  ['Nấm', 'Rau củ', 'g', 'nam'], ['Hành tây', 'Rau củ', 'củ', 'hanh-tay'], ['Dưa leo', 'Rau củ', 'kg', 'dua-leo'],
  ['Cải thảo', 'Rau củ', 'kg', 'cai-thao'], ['Bí đỏ', 'Rau củ', 'kg', 'bi-do'],
  ['Táo', 'Trái cây', 'kg', 'tao'], ['Chuối', 'Trái cây', 'kg', 'chuoi'], ['Cam', 'Trái cây', 'kg', 'cam'], ['Xoài', 'Trái cây', 'kg', 'xoai'],
  ['Gạo', 'Đồ khô', 'kg', 'gao'], ['Mì khô', 'Đồ khô', 'gói', 'mi-kho'], ['Bánh mì', 'Đồ khô', 'cái', 'banh-mi'],
  ['Nước mắm', 'Gia vị', 'chai', 'nuoc-mam'], ['Tỏi', 'Gia vị', 'g', null], ['Ớt', 'Gia vị', 'g', 'ot'], ['Gừng', 'Gia vị', 'củ', 'gung'],
  ['Đường', 'Gia vị', 'kg', 'duong'], ['Muối', 'Gia vị', 'kg', 'muoi'], ['Dầu ăn', 'Gia vị', 'chai', 'dau-an'],
];

function copyImage(slug) {
  if (!slug) return null;
  const file = fs.readdirSync(IMG_SRC).find((f) => f.startsWith(`${slug}.`));
  if (!file) return null;
  const dir = path.join(config.uploadDir, 'foods');
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(IMG_SRC, file), path.join(dir, file));
  return `/uploads/foods/${file}`;
}

async function byName(table, name) {
  return (await one(`SELECT id FROM ${table} WHERE lower(btrim(name)) = lower(btrim($1))`, [name]))
    ?? insert(table, { name });
}

export async function seedDefaultFoods() {
  if (!fs.existsSync(IMG_SRC)) return;
  let added = 0;
  await tx(async () => {
    for (const c of CATEGORIES) await byName('categories', c);
    for (const u of UNITS) await byName('units', u);
    for (const [name, cat, unit, slug] of FOODS) {
      const image = copyImage(slug);
      const existing = await one('SELECT id, image_url, group_id FROM foods WHERE lower(btrim(name)) = lower(btrim($1))', [name]);
      if (existing) {
        if (image && !existing.image_url && !existing.group_id) await update('foods', existing.id, { image_url: image });
        continue;
      }
      await insert('foods', { name, category_id: (await byName('categories', cat)).id, unit_id: (await byName('units', unit)).id, image_url: image });
      added++;
    }
  });
  if (added) console.log(` Đã thêm ${added} thực phẩm mặc định.`);
}
