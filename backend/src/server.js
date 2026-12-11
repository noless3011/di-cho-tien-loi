// Backend "Đi chợ tiện lợi": npm run dev
import { config } from './core/config.js';
import { openDb, closeDb, migrate, seedIfEmpty } from './core/db.js';
import { createApp } from './app.js';

const dbKind = await openDb();
await migrate();
if (config.seed) await seedIfEmpty();
const { app, modules } = await createApp();

const server = app.listen(config.port, config.host, () => {
  console.log(`\n Đi chợ tiện lợi - Backend: http://localhost:${config.port}${config.basePath}`);
  console.log(` CSDL: ${dbKind}`);
  console.log(` Module: ${modules.join(', ') || '(chưa có)'}`);
  console.log(` Email: ${config.smtp ? `SMTP ${config.smtp.host}` : 'mã xác minh in ra console (chưa cấu hình SMTP)'}\n`);
});

async function shutdown() {
  server.close();
  await closeDb();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
