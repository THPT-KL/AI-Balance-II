import express from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import {
  createSession, setSessionCookie, clearSessionCookie, requireProfile, PROFILE_COOKIE,
} from '../middleware/auth.js';
import { generateRecoveryCode, hashRecoveryCode, sha256 } from '../utils/crypto.js';
import { badRequest, forbidden, unauthorized } from '../utils/errors.js';
import { classId, displayName, parse } from '../utils/schemas.js';

const joinSchema = z.object({
  displayName, classId,
  joinCode: z.string().max(100).optional(),
});
const patchSchema = z.object({
  displayName: displayName.optional(),
  classId: classId.optional(),
});

export const publicProfile = (p) => ({
  displayName: p.display_name,
  classId: p.class_id,
  role: p.role,
  managedClassIds: p.managedClassIds ?? [],
  createdAt: p.created_at,
});

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function authRoutes(ctx) {
  const { db, config, limiters } = ctx;
  const r = express.Router();
  const ttl = config.sessionDays * 86_400_000;

  r.get('/public/config', async (_req, res) => {
    const { rows } = await db.query('SELECT id, grade, name FROM classes WHERE active ORDER BY grade DESC, length(id), id');
    res.json({
      schoolName: config.schoolName,
      schoolYear: config.schoolYear,
      joinCodeRequired: Boolean(config.joinCode),
      classes: rows.map((c) => ({ id: c.id, grade: c.grade, name: c.name })),
    });
  });

  r.get('/session', (req, res) => {
    res.json({
      profile: req.profile ? publicProfile(req.profile) : null,
      admin: req.admin ? { username: req.admin.username } : null,
    });
  });

  r.post('/auth/join', limiters.join, async (req, res) => {
    const body = parse(joinSchema, req.body);
    if (config.joinCode && !safeEqual(body.joinCode ?? '', config.joinCode)) {
      throw forbidden('Mã tham gia chưa đúng. Hãy hỏi thầy cô chủ nhiệm.');
    }
    const cls = await db.query('SELECT id FROM classes WHERE id = $1 AND active', [body.classId]);
    if (!cls.rows[0]) throw badRequest('Lớp này chưa có trong hệ thống.');

    const code = generateRecoveryCode();
    const result = await db.tx(async (q) => {
      const ins = await q.query(
        `INSERT INTO profiles (display_name, class_id, recovery_hash) VALUES ($1, $2, $3)
         RETURNING id, display_name, class_id, role, created_at`,
        [body.displayName, body.classId, hashRecoveryCode(code)]);
      const profile = ins.rows[0];
      const token = await createSession(q, 'profile', profile.id, ttl);
      return { profile, token };
    });
    setSessionCookie(req, res, config, PROFILE_COOKIE, result.token, ttl);
    res.status(201).json({ profile: publicProfile(result.profile), recoveryCode: code, sessionToken: result.token });
  });

  r.post('/auth/recover', limiters.recover, async (req, res) => {
    const { code } = parse(z.object({ code: z.string().min(8).max(40) }), req.body);
    const { rows } = await db.query(
      'SELECT id, display_name, class_id, role, created_at FROM profiles WHERE recovery_hash = $1',
      [hashRecoveryCode(code)]);
    if (!rows[0]) throw unauthorized('Mã khôi phục chưa đúng. Hãy kiểm tra lại từng ký tự.');
    const token = await createSession(db, 'profile', rows[0].id, ttl);
    setSessionCookie(req, res, config, PROFILE_COOKIE, token, ttl);
    res.json({ profile: publicProfile(rows[0]), sessionToken: token });
  });

  r.post('/auth/logout', async (req, res) => {
    const tok = req.profileToken;
    if (tok) await db.query(`DELETE FROM sessions WHERE token_hash = $1 AND subject_type = 'profile'`, [sha256(tok)]);
    clearSessionCookie(res, PROFILE_COOKIE);
    res.json({ ok: true });
  });

  // ----- Hồ sơ của chính mình -----
  r.patch('/me', requireProfile, async (req, res) => {
    const body = parse(patchSchema, req.body);
    const p = req.profile;
    if (body.classId && body.classId !== p.class_id) {
      const cls = await db.query('SELECT id FROM classes WHERE id = $1 AND active', [body.classId]);
      if (!cls.rows[0]) throw badRequest('Lớp này chưa có trong hệ thống.');
    }
    const { rows } = await db.query(
      `UPDATE profiles SET
          display_name = COALESCE($2, display_name),
          class_changed_at = CASE WHEN $3::text IS NOT NULL AND $3 <> class_id THEN now() ELSE class_changed_at END,
          class_id = COALESCE($3, class_id)
        WHERE id = $1
        RETURNING display_name, class_id, role, created_at`,
      [p.id, body.displayName ?? null, body.classId ?? null]);
    res.json({ profile: publicProfile({ ...rows[0], managedClassIds: p.managedClassIds }) });
  });

  // Tạo mã khôi phục mới: mã cũ vô hiệu và các thiết bị khác bị đăng xuất.
  r.post('/me/recovery-code', requireProfile, async (req, res) => {
    const code = generateRecoveryCode();
    const current = sha256(req.profileToken);
    await db.tx(async (q) => {
      await q.query('UPDATE profiles SET recovery_hash = $2 WHERE id = $1', [req.profile.id, hashRecoveryCode(code)]);
      await q.query(
        `DELETE FROM sessions WHERE subject_type = 'profile' AND subject_id = $1 AND token_hash <> $2`,
        [String(req.profile.id), current]);
    });
    res.json({ recoveryCode: code });
  });

  // Xóa toàn bộ dữ liệu của chính mình (xóa thật, không thể khôi phục).
  r.delete('/me', requireProfile, async (req, res) => {
    parse(z.object({ confirm: z.literal(true, { error: 'Cần xác nhận để xóa.' }) }), req.body);
    await db.tx(async (q) => {
      await q.query(`DELETE FROM sessions WHERE subject_type = 'profile' AND subject_id = $1`, [String(req.profile.id)]);
      await q.query('DELETE FROM profiles WHERE id = $1', [req.profile.id]);
    });
    clearSessionCookie(res, PROFILE_COOKIE);
    res.json({ ok: true });
  });

  return r;
}
