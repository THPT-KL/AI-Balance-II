// Đọc cấu hình từ biến môi trường (file .env ở thư mục gốc dự án).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
dotenv.config({ path: path.join(root, '.env'), quiet: true });

const env = process.env;
const isProd = env.NODE_ENV === 'production';

function intOr(value, fallback) {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) ? n : fallback;
}

export const config = {
  isProd,
  port: intOr(env.PORT, 3000),
  // SUPABASE_DB_URL do Supabase tự cung cấp bên trong Edge Function.
  databaseUrl: env.DATABASE_URL || env.SUPABASE_DB_URL || '',
  pgliteDir: env.PGLITE_DIR || path.join(root, 'server', 'data', 'pglite'),
  timezone: /^[A-Za-z_/+-]+$/.test(env.APP_TIMEZONE || '') ? env.APP_TIMEZONE : 'Asia/Ho_Chi_Minh',
  schoolYear: env.SCHOOL_YEAR || '2025-2026',
  schoolName: 'Trường THPT Kiên Lương',
  // Mã tham gia (tùy chọn): nếu đặt, học sinh phải nhập mã do nhà trường/GVCN phát mới tạo được hồ sơ.
  joinCode: env.JOIN_CODE || '',
  adminUsername: env.ADMIN_USERNAME || '',
  adminPassword: env.ADMIN_PASSWORD || '',
  // 'auto' = chỉ đặt cookie Secure khi truy cập qua HTTPS.
  cookieSecure: env.COOKIE_SECURE || 'auto',
  trustProxy: env.TRUST_PROXY ? (env.TRUST_PROXY === 'true' ? 1 : intOr(env.TRUST_PROXY, false)) : false,
  // Danh sách tên miền được phép gọi API từ trình duyệt (CORS), cách nhau bằng dấu phẩy. Để trống hoặc * = cho phép mọi nơi.
  // An toàn hơn khi đặt đúng địa chỉ trang giao diện, ví dụ https://tenban.github.io
  allowedOrigins: (env.ALLOWED_ORIGINS || '*').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean),
  dbPoolMax: intOr(env.DB_POOL_MAX, 10),
  // 'disable' để tắt SSL khi nối database trên máy mình; mặc định tự bật SSL với máy chủ từ xa (Supabase).
  dbSsl: env.DB_SSL || 'auto',
  clientDist: path.join(root, 'client', 'dist'),
  sessionDays: 30,
  adminSessionHours: 8,
};
