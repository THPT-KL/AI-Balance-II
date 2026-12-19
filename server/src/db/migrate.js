// Chạy các file SQL trong thư mục migrations theo thứ tự tên, mỗi file đúng một lần.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(here, 'migrations');

export async function runMigrations(db) {
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  const done = new Set((await db.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  const applied = [];
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    await db.tx(async (q) => {
      await q.exec(sql);
      await q.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    });
    applied.push(file);
  }
  return applied;
}

// Chạy trực tiếp: npm run migrate
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { config } = await import('../config.js');
  const { createDb } = await import('./index.js');
  const db = await createDb(config);
  const applied = await runMigrations(db);
  console.log(applied.length ? `Đã áp dụng: ${applied.join(', ')}` : 'Database đã ở phiên bản mới nhất.');
  await db.close();
}
