// Lớp kết nối database.
// - Có DATABASE_URL  -> dùng PostgreSQL thật (qua thư viện `pg`)  => dùng khi triển khai.
// - Không có         -> dùng PGlite (PostgreSQL chạy ngay trong Node) => chạy thử nhanh, không cần cài gì.
// Hai bên dùng chung câu lệnh SQL, nên code nghiệp vụ không cần biết đang chạy loại nào.
import fs from 'node:fs';
import path from 'node:path';

// Chuyển BigInt (PGlite trả về cho COUNT/SUM) thành number thường.
function normalizeRows(rows) {
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (typeof row[key] === 'bigint') row[key] = Number(row[key]);
    }
  }
  return rows;
}

function sslOption(databaseUrl, mode) {
  if (mode === 'disable') return false;
  let host = '';
  try { host = new URL(databaseUrl).hostname; } catch { /* chuỗi kết nối lạ: để pg tự xử lý */ }
  const local = ['localhost', '127.0.0.1', '::1', ''].includes(host) || host.startsWith('/');
  if (mode === 'auto' && local) return false;
  // Supabase dùng chứng chỉ riêng; mã hóa vẫn bật nhưng không đối chiếu CA (đủ cho kết nối tới nhà cung cấp tin cậy).
  return { rejectUnauthorized: false };
}

async function createPgDb(databaseUrl, config) {
  const { default: pg } = await import('pg');
  // 20 = bigint, 1700 = numeric -> số thường; 1082 = date -> giữ nguyên chuỗi 'YYYY-MM-DD'
  pg.types.setTypeParser(20, (v) => Number(v));
  pg.types.setTypeParser(1700, (v) => Number(v));
  pg.types.setTypeParser(1082, (v) => v);
  const pool = new pg.Pool({ connectionString: databaseUrl, max: config.dbPoolMax ?? 10, ssl: sslOption(databaseUrl, config.dbSsl ?? 'auto') });

  const wrap = (client) => ({
    query: async (sql, params = []) => {
      const res = await client.query(sql, params);
      return { rows: normalizeRows(res.rows), rowCount: res.rowCount };
    },
    exec: async (sql) => { await client.query(sql); },
  });

  return {
    kind: 'postgres',
    ...wrap(pool),
    tx: async (fn) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(wrap(client));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

async function createPgliteDb(dir) {
  // Tên module đặt trong biến để Supabase Edge Function (không dùng PGlite) không cố đóng gói thư viện này.
  const pgliteModule = '@electric-sql/pglite';
  const { PGlite } = await import(pgliteModule);
  let db;
  if (dir === ':memory:') {
    db = new PGlite({ parsers: { 1082: (v) => v } });
  } else {
    fs.mkdirSync(path.resolve(dir), { recursive: true });
    db = new PGlite(path.resolve(dir), { parsers: { 1082: (v) => v } });
  }
  await db.waitReady;

  const wrap = (client) => ({
    query: async (sql, params = []) => {
      const res = await client.query(sql, params);
      return { rows: normalizeRows(res.rows), rowCount: res.affectedRows ?? res.rows.length };
    },
    exec: async (sql) => { await client.exec(sql); },
  });

  return {
    kind: 'pglite',
    ...wrap(db),
    tx: (fn) => db.transaction(async (t) => fn(wrap(t))),
    close: () => db.close(),
  };
}

export async function createDb(config) {
  if (config.databaseUrl) return createPgDb(config.databaseUrl, config);
  return createPgliteDb(config.pgliteDir);
}
