export async function getSetting(q, key, fallback = null) {
  const { rows } = await q.query('SELECT value FROM settings WHERE key = $1', [key]);
  return rows[0] ? rows[0].value : fallback;
}
export async function setSetting(q, key, value) {
  await q.query(
    `INSERT INTO settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [key, value]);
}
export async function supportContacts(q, content) {
  return getSetting(q, 'support_contacts', content.safety.defaultContacts);
}
export async function audit(q, actor, action, target = null, detail = null) {
  await q.query('INSERT INTO audit_log (actor, action, target, detail) VALUES ($1, $2, $3, $4)',
    [actor, action, target, detail ? JSON.stringify(detail) : null]);
}
