// Tạo hoặc đặt lại mật khẩu quản trị:
//   ADMIN_USERNAME=ten ADMIN_PASSWORD=matkhau npm run admin:create -w server
import { config } from '../config.js';
import { createDb } from '../db/index.js';
import { runMigrations } from '../db/migrate.js';
import { hashPassword } from '../utils/crypto.js';

const username = process.env.ADMIN_USERNAME || config.adminUsername;
const password = process.env.ADMIN_PASSWORD || config.adminPassword;
if (!username || !password || password.length < 10) {
  console.error('Cần đặt ADMIN_USERNAME và ADMIN_PASSWORD (tối thiểu 10 ký tự).');
  process.exit(1);
}
const db = await createDb(config);
await runMigrations(db);
await db.query(
  `INSERT INTO admin_accounts (username, password_hash) VALUES ($1, $2)
   ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
  [username, hashPassword(password)]);
console.log(`Đã lưu tài khoản quản trị "${username}".`);
await db.close();
