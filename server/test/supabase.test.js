// Kiểm thử riêng cho triển khai Supabase: khóa Data API, CORS, xác thực bằng header (không cần cookie).
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp } from './helpers.js';

const REAL_PG = Boolean(process.env.TEST_DATABASE_URL);

describe('Khóa Data API công khai (cần PostgreSQL thật: đặt TEST_DATABASE_URL)', { skip: !REAL_PG && 'bỏ qua: không có TEST_DATABASE_URL' }, () => {
  let app;
  before(async () => {
    app = await startTestApp({}, {
      // Mô phỏng Supabase: có vai trò anon/authenticated và mặc định được cấp quyền đầy đủ trên schema public.
      beforeMigrate: async (db) => {
        await db.exec(`DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
        END $$;
        GRANT USAGE ON SCHEMA public TO anon, authenticated;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;`);
      },
    });
  });
  after(async () => { await app.close(); });

  it('bật RLS trên mọi bảng', async () => {
    const { rows } = await app.db.query(`SELECT tablename FROM pg_tables WHERE schemaname='public' AND NOT rowsecurity`);
    assert.deepEqual(rows, []);
  });

  it('anon và authenticated không đọc được bất kỳ bảng nào (kể cả khóa công khai)', async () => {
    const { rows: tables } = await app.db.query(`SELECT tablename FROM pg_tables WHERE schemaname='public'`);
    for (const role of ['anon', 'authenticated']) {
      for (const { tablename } of tables) {
        await assert.rejects(
          app.db.tx(async (q) => { await q.exec(`SET LOCAL ROLE ${role}`); await q.query(`SELECT * FROM public.${tablename} LIMIT 1`); }),
          /permission denied/i, `${role} đọc được ${tablename}`);
      }
    }
  });

  it('anon không ghi được vào bảng', async () => {
    await assert.rejects(
      app.db.tx(async (q) => { await q.exec('SET LOCAL ROLE anon'); await q.query(`INSERT INTO profiles (display_name, class_id, recovery_hash) VALUES ('x','12A1','y')`); }),
      /permission denied/i);
  });
});

describe('CORS và xác thực bằng header', () => {
  let app;
  before(async () => { app = await startTestApp({ allowedOrigins: ['https://truong.github.io'] }); });
  after(async () => { await app.close(); });

  it('preflight từ tên miền được phép trả 204 kèm header cho phép', async () => {
    const res = await fetch(`${app.base}/api/auth/join`, { method: 'OPTIONS', headers: { origin: 'https://truong.github.io', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type,x-requested-with,x-ab-session' } });
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('access-control-allow-origin'), 'https://truong.github.io');
    assert.ok(res.headers.get('access-control-allow-headers').toLowerCase().includes('x-ab-session'));
  });

  it('tên miền lạ không được cấp quyền CORS', async () => {
    const res = await fetch(`${app.base}/api/health`, { headers: { origin: 'https://evil.example' } });
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  });

  it('đăng ký trả sessionToken; dùng header X-AB-Session (không cookie) vẫn đăng nhập được; đăng xuất vô hiệu token', async () => {
    const H = { 'content-type': 'application/json', 'x-requested-with': 'ai-balance', origin: 'https://truong.github.io' };
    const j = await (await fetch(`${app.base}/api/auth/join`, { method: 'POST', headers: H, body: JSON.stringify({ displayName: 'Chỉ Header', classId: '12A1' }) })).json();
    assert.ok(j.sessionToken && j.sessionToken.length >= 32);
    const s1 = await (await fetch(`${app.base}/api/session`, { headers: { 'x-ab-session': j.sessionToken } })).json();
    assert.equal(s1.profile.displayName, 'Chỉ Header');
    const noTok = await (await fetch(`${app.base}/api/session`)).json();
    assert.equal(noTok.profile, null);
    const post = await fetch(`${app.base}/api/practice/checkin`, { method: 'POST', headers: { ...H, 'x-ab-session': j.sessionToken }, body: JSON.stringify({ emotion: 'calm', intensity: 2, cause: 'other' }) });
    assert.equal(post.status, 201);
    await fetch(`${app.base}/api/auth/logout`, { method: 'POST', headers: { ...H, 'x-ab-session': j.sessionToken }, body: '{}' });
    const s2 = await (await fetch(`${app.base}/api/session`, { headers: { 'x-ab-session': j.sessionToken } })).json();
    assert.equal(s2.profile, null);
  });

  it('đăng nhập quản trị trả adminToken dùng được qua header X-AB-Admin', async () => {
    const H = { 'content-type': 'application/json', 'x-requested-with': 'ai-balance' };
    const bad = await fetch(`${app.base}/api/admin/overview`, { headers: { 'x-ab-admin': 'khong-hop-le' } });
    assert.equal(bad.status, 401);
    const j = await (await fetch(`${app.base}/api/admin/login`, { method: 'POST', headers: H, body: JSON.stringify({ username: 'admin', password: 'mat-khau-thu-nghiem-123' }) })).json();
    assert.ok(j.adminToken);
    const ov = await fetch(`${app.base}/api/admin/overview`, { headers: { 'x-ab-admin': j.adminToken } });
    assert.equal(ov.status, 200);
  });
});
