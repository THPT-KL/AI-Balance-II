import { createApp } from '../src/app.js';
import { config as baseConfig } from '../src/config.js';
import { createDb } from '../src/db/index.js';
import { runMigrations } from '../src/db/migrate.js';
import { seedAll } from '../src/db/seed.js';

export async function startTestApp(overrides = {}, { limitFactor = 10000, beforeMigrate } = {}) {
  const config = {
    ...baseConfig,
    databaseUrl: process.env.TEST_DATABASE_URL || '',
    pgliteDir: ':memory:',
    adminUsername: 'admin',
    adminPassword: 'mat-khau-thu-nghiem-123',
    joinCode: '',
    clientDist: '/nonexistent',
    ...overrides,
  };
  const db = await createDb(config);
  if (config.databaseUrl) {
    await db.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  }
  if (beforeMigrate) await beforeMigrate(db);
  await runMigrations(db);
  await seedAll(db, config, () => {});
  const app = createApp({ db, config, logger: { error() {}, log() {} }, limitFactor });
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;

  // Máy khách giả lập trình duyệt: giữ cookie giữa các lần gọi.
  const makeClient = () => {
    const jar = new Map();
    const call = async (method, path, body, headers = {}) => {
      const h = { 'x-requested-with': 'ai-balance', ...headers };
      if (body !== undefined) h['content-type'] = 'application/json';
      if (jar.size) h.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
      const res = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
      for (const sc of res.headers.getSetCookie?.() ?? []) {
        const [pair] = sc.split(';');
        const idx = pair.indexOf('=');
        const name = pair.slice(0, idx); const val = pair.slice(idx + 1);
        if (/Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(sc)) jar.delete(name); else jar.set(name, val);
      }
      const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await res.arrayBuffer());
      let json = null;
      try { json = JSON.parse(text); } catch { /* không phải JSON */ }
      return { status: res.status, json, text, headers: res.headers };
    };
    return {
      get: (p) => call('GET', p), post: (p, b = {}) => call('POST', p, b), put: (p, b = {}) => call('PUT', p, b),
      patch: (p, b = {}) => call('PATCH', p, b), del: (p, b) => call('DELETE', p, b), raw: call, jar,
    };
  };

  return { base, db, config, makeClient, close: async () => { await new Promise((r) => server.close(r)); await db.close(); } };
}

export async function joinStudent(app, name = 'Minh Anh', classId = '12A1') {
  const c = app.makeClient();
  const res = await c.post('/api/auth/join', { displayName: name, classId });
  if (res.status !== 201) throw new Error('join failed: ' + res.text);
  return { c, recoveryCode: res.json.recoveryCode, profile: res.json.profile };
}

export async function loginAdmin(app) {
  const c = app.makeClient();
  const res = await c.post('/api/admin/login', { username: 'admin', password: 'mat-khau-thu-nghiem-123' });
  if (res.status !== 200) throw new Error('admin login failed: ' + res.text);
  return c;
}

export async function profileIdByName(app, name) {
  const { rows } = await app.db.query('SELECT id FROM profiles WHERE display_name = $1 ORDER BY created_at DESC LIMIT 1', [name]);
  return rows[0].id;
}
