// Xóa toàn bộ dữ liệu cục bộ (CSDL nhúng + ảnh tải lên) để lần chạy sau tạo lại dữ liệu mẫu.
// Với DATABASE_URL (PostgreSQL server): xóa và tạo lại schema public.
import fs from 'node:fs';
import { config } from '../config.js';

if (config.databaseUrl) {
  const pg = (await import('pg')).default;
  const c = new pg.Client({ connectionString: config.databaseUrl });
  await c.connect();
  await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await c.end();
  console.log('Đã xóa schema public trên PostgreSQL server.');
} else {
  fs.rmSync(config.pgliteDir, { recursive: true, force: true });
  console.log(`Đã xóa ${config.pgliteDir}`);
}
fs.rmSync(config.uploadDir, { recursive: true, force: true });
console.log('Đã xóa ảnh tải lên. Chạy "npm start" để tạo lại dữ liệu mẫu.');
