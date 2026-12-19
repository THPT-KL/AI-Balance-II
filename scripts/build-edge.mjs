// Chép mã máy chủ (server/src) vào thư mục Edge Function của Supabase để triển khai.
// Chạy:  npm run build:edge
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const from = path.join(root, 'server', 'src');
const to = path.join(root, 'supabase', 'functions', 'api', 'src');

fs.rmSync(to, { recursive: true, force: true });
// Không chép migration SQL, seed, CLI và index.js của bản Node: Edge Function chỉ cần ứng dụng Express.
const skip = new Set(['index.js', 'cli', 'db/migrations', 'db/migrate.js', 'db/seed.js']);
function copy(dir, rel = '') {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (skip.has(r)) continue;
    const src = path.join(dir, e.name);
    const dst = path.join(to, r);
    if (e.isDirectory()) { fs.mkdirSync(dst, { recursive: true }); copy(src, r); }
    else { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.copyFileSync(src, dst); }
  }
}
fs.mkdirSync(to, { recursive: true });
copy(from);
console.log('Đã chép mã máy chủ vào supabase/functions/api/src');
