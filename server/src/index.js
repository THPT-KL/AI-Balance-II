import { createApp } from './app.js';
import { config } from './config.js';
import { createDb } from './db/index.js';
import { runMigrations } from './db/migrate.js';
import { seedAll } from './db/seed.js';

const db = await createDb(config);
const applied = await runMigrations(db);
if (applied.length) console.log(`[db] Đã áp dụng migration: ${applied.join(', ')}`);
await seedAll(db, config);

const app = createApp({ db, config });
const server = app.listen(config.port, () => {
  console.log(`AI Balance đang chạy tại http://localhost:${config.port}  (database: ${db.kind})`);
});

// Tắt gọn gàng khi nhận tín hiệu dừng (Ctrl+C hoặc Docker stop).
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close(async () => { await db.close(); process.exit(0); });
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
