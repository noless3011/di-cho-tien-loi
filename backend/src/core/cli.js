// npm run migrate | npm run seed | npm run reset-db
import fs from 'node:fs';
import { config } from './config.js';
import { openDb, closeDb, migrate, seedIfEmpty } from './db.js';

const cmd = process.argv[2];

if (cmd === 'reset') {
  if (config.databaseUrl) {
    console.error('reset-db chỉ dùng cho CSDL nhúng (PGlite). Với PostgreSQL server hãy tự DROP DATABASE.');
    process.exit(1);
  }
  fs.rmSync(config.pgliteDir, { recursive: true, force: true });
  console.log(`Đã xóa ${config.pgliteDir}.`);
}

console.log(await openDb());
await migrate();
if (cmd === 'seed' || cmd === 'reset') {
  const done = await seedIfEmpty({ force: cmd === 'seed' });
  if (!done) console.log('CSDL đã có dữ liệu, bỏ qua seed.');
}
await closeDb();
