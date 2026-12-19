import express from 'express';
import { z } from 'zod';
import {
  ADMIN_COOKIE, clearSessionCookie, createSession, requireAdmin, setSessionCookie,
} from '../middleware/auth.js';
import { hashPassword, sha256, verifyPassword } from '../utils/crypto.js';
import { badRequest, notFound, unauthorized } from '../utils/errors.js';
import { classId, displayName, longText, parse, shortText } from '../utils/schemas.js';
import { audit, getSetting, setSetting, supportContacts } from '../services/settings.js';
import { loadMap } from './map.js';
import { activitySchema } from './classes.js';

const DUMMY_HASH = hashPassword('khong-co-tai-khoan-nay');

export function adminRoutes(ctx) {
  const { db, config, content, limiters } = ctx;
  const r = express.Router();
  const ttl = config.adminSessionHours * 3_600_000;
  const actor = (req) => `admin:${req.admin.username}`;

  // ----- Đăng nhập quản trị -----
  r.post('/admin/login', limiters.adminLogin, async (req, res) => {
    const body = parse(z.object({ username: z.string().min(1).max(60), password: z.string().min(1).max(200) }), req.body);
    const { rows } = await db.query('SELECT id, username, password_hash FROM admin_accounts WHERE username = $1', [body.username]);
    const acc = rows[0];
    // Luôn băm một lần dù không có tài khoản, để thời gian phản hồi không lộ tên đăng nhập có tồn tại hay không.
    const ok = verifyPassword(body.password, acc?.password_hash ?? DUMMY_HASH) && Boolean(acc);
    if (!ok) throw unauthorized('Tên đăng nhập hoặc mật khẩu chưa đúng.');
    const token = await createSession(db, 'admin', acc.id, ttl);
    setSessionCookie(req, res, config, ADMIN_COOKIE, token, ttl, true);
    await audit(db, `admin:${acc.username}`, 'login');
    res.json({ admin: { username: acc.username }, adminToken: token });
  });

  r.post('/admin/logout', async (req, res) => {
    const tok = req.adminToken;
    if (tok) await db.query(`DELETE FROM sessions WHERE token_hash = $1 AND subject_type = 'admin'`, [sha256(tok)]);
    clearSessionCookie(res, ADMIN_COOKIE);
    res.json({ ok: true });
  });

  r.use('/admin', requireAdmin);

  r.get('/admin/me', (req, res) => res.json({ admin: { username: req.admin.username } }));

  // ----- Tổng quan: CHỈ số liệu tổng hợp, không có dữ liệu cảm xúc hay nội dung riêng tư -----
  r.get('/admin/overview', async (_req, res) => {
    const one = async (sql) => (await db.query(sql)).rows[0];
    const totals = await one(`SELECT
        (SELECT COUNT(*) FROM profiles) AS profiles,
        (SELECT COUNT(*) FROM profiles WHERE last_seen_at >= now() - interval '7 days') AS active7d,
        (SELECT COUNT(*) FROM mission_progress WHERE completed_at IS NOT NULL) AS missions_completed,
        (SELECT COUNT(*) FROM class_activities WHERE status = 'open') AS open_activities,
        (SELECT COUNT(*) FROM map_areas WHERE needs_review) AS areas_need_review,
        (SELECT COUNT(*) FROM map_areas WHERE floor_status = 'inferred') AS floors_inferred`);
    const perClass = (await db.query(
      `SELECT c.id, c.name, c.grade,
              (SELECT COUNT(*) FROM profiles p WHERE p.class_id = c.id) AS members,
              (SELECT COUNT(*) FROM profiles p WHERE p.class_id = c.id AND p.last_seen_at >= now() - interval '7 days') AS active7d
         FROM classes c WHERE c.active ORDER BY c.grade DESC, length(c.id), c.id`)).rows;
    const questions = JSON.parse(await getSetting(db, 'open_questions', '[]'));
    res.json({
      totals: {
        profiles: totals.profiles, active7d: totals.active7d, missionsCompleted: totals.missions_completed,
        openActivities: totals.open_activities, areasNeedReview: totals.areas_need_review, floorsInferred: totals.floors_inferred,
      },
      perClass: perClass.map((c) => ({ id: c.id, name: c.name, grade: c.grade, members: c.members, active7d: c.active7d })),
      openQuestions: questions,
      privacyNote: 'Trang quản trị không hiển thị nhật ký cảm xúc, ghi chú hay nội dung riêng tư của học sinh.',
    });
  });

  r.patch('/admin/open-questions/:id', async (req, res) => {
    const { resolved } = parse(z.object({ resolved: z.boolean() }), req.body);
    const list = JSON.parse(await getSetting(db, 'open_questions', '[]'));
    const q = list.find((x) => x.id === req.params.id);
    if (!q) throw notFound();
    q.resolved = resolved;
    await setSetting(db, 'open_questions', JSON.stringify(list));
    await audit(db, actor(req), 'open_question', req.params.id, { resolved });
    res.json({ openQuestions: list });
  });

  // ----- Bản đồ -----
  r.get('/admin/map', async (_req, res) => res.json(await loadMap(db, ctx, { forAdmin: true })));

  r.patch('/admin/map/areas/:id', async (req, res) => {
    const body = parse(z.object({
      name: shortText(1, 80, 'Tên khu vực').optional(),
      description: z.string().max(500).nullable().optional(),
      active: z.boolean().optional(),
      floorLabel: z.string().max(20).nullable().optional(),
      floorStatus: z.enum(['none', 'confirmed', 'inferred', 'unknown']).optional(),
      needsReview: z.boolean().optional(),
      reviewNote: z.string().max(300).nullable().optional(),
    }), req.body);
    const sets = []; const vals = [req.params.id];
    const map = { name: 'name', description: 'description', active: 'active', floorLabel: 'floor_label', floorStatus: 'floor_status', needsReview: 'needs_review', reviewNote: 'review_note' };
    for (const [k, col] of Object.entries(map)) {
      if (body[k] !== undefined) { vals.push(body[k]); sets.push(`${col} = $${vals.length}`); }
    }
    if (!sets.length) throw badRequest('Không có gì để cập nhật.');
    const upd = await db.query(`UPDATE map_areas SET ${sets.join(', ')} WHERE id = $1 RETURNING id`, vals);
    if (!upd.rows[0]) throw notFound();
    await audit(db, actor(req), 'map_area_update', req.params.id, body);
    res.json({ ok: true });
  });

  r.patch('/admin/map/features/:id', async (req, res) => {
    const { active } = parse(z.object({ active: z.boolean() }), req.body);
    const upd = await db.query('UPDATE area_features SET active = $2 WHERE id = $1 RETURNING id', [Number.parseInt(req.params.id, 10) || 0, active]);
    if (!upd.rows[0]) throw notFound();
    await audit(db, actor(req), 'feature_toggle', req.params.id, { active });
    res.json({ ok: true });
  });

  // ----- Năm học và phòng ↔ lớp -----
  r.get('/admin/school-years', async (_req, res) => {
    const years = (await db.query('SELECT id, label, is_current FROM school_years ORDER BY id DESC')).rows;
    const assigns = (await db.query(
      `SELECT ra.id, ra.school_year_id, ra.area_id, ra.class_id, a.name AS area_name
         FROM room_assignments ra JOIN map_areas a ON a.id = ra.area_id ORDER BY ra.school_year_id DESC, ra.class_id`)).rows;
    res.json({
      years: years.map((y) => ({ id: y.id, label: y.label, isCurrent: y.is_current })),
      assignments: assigns.map((a) => ({ id: a.id, schoolYearId: a.school_year_id, areaId: a.area_id, areaName: a.area_name, classId: a.class_id })),
    });
  });

  r.post('/admin/school-years', async (req, res) => {
    const body = parse(z.object({
      id: z.string().regex(/^\d{4}-\d{4}$/, 'Năm học cần có dạng 2026-2027.'),
      makeCurrent: z.boolean().default(false),
      copyFrom: z.string().regex(/^\d{4}-\d{4}$/).optional(),
    }), req.body);
    await db.tx(async (q) => {
      await q.query('INSERT INTO school_years (id, label) VALUES ($1, $2) ON CONFLICT DO NOTHING', [body.id, `Năm học ${body.id.replace('-', '–')}`]);
      if (body.copyFrom) {
        await q.query(
          `INSERT INTO room_assignments (school_year_id, area_id, class_id, source)
           SELECT $1, area_id, class_id, 'sao-chep-tu-' || $2 FROM room_assignments WHERE school_year_id = $2
           ON CONFLICT DO NOTHING`, [body.id, body.copyFrom]);
      }
      if (body.makeCurrent) {
        await q.query('UPDATE school_years SET is_current = false WHERE is_current');
        await q.query('UPDATE school_years SET is_current = true WHERE id = $1', [body.id]);
      }
    });
    await audit(db, actor(req), 'school_year', body.id, body);
    res.status(201).json({ ok: true });
  });

  r.put('/admin/room-assignments', async (req, res) => {
    const body = parse(z.object({ schoolYearId: z.string(), classId, areaId: z.string().max(60) }), req.body);
    const area = await db.query(`SELECT id FROM map_areas WHERE id = $1 AND kind = 'classroom'`, [body.areaId]);
    if (!area.rows[0]) throw badRequest('Khu vực này không phải phòng học.');
    await db.tx(async (q) => {
      await q.query('DELETE FROM room_assignments WHERE school_year_id = $1 AND (class_id = $2 OR area_id = $3)', [body.schoolYearId, body.classId, body.areaId]);
      await q.query(`INSERT INTO room_assignments (school_year_id, area_id, class_id, source) VALUES ($1, $2, $3, 'quan-tri-vien')`, [body.schoolYearId, body.areaId, body.classId]);
    });
    await audit(db, actor(req), 'room_assignment', `${body.schoolYearId}:${body.classId}`, body);
    res.json({ ok: true });
  });

  r.delete('/admin/room-assignments/:id', async (req, res) => {
    await db.query('DELETE FROM room_assignments WHERE id = $1', [Number.parseInt(req.params.id, 10) || 0]);
    await audit(db, actor(req), 'room_assignment_delete', req.params.id);
    res.json({ ok: true });
  });

  // ----- Hồ sơ (chỉ thông tin cơ bản) -----
  r.get('/admin/profiles', async (req, res) => {
    const cls = req.query.classId ? String(req.query.classId) : null;
    const text = req.query.q ? `%${String(req.query.q).slice(0, 40)}%` : null;
    const { rows } = await db.query(
      `SELECT p.id, p.display_name, p.class_id, p.role, p.created_at, p.last_seen_at,
              COALESCE((SELECT array_agg(class_id) FROM manager_classes m WHERE m.profile_id = p.id), '{}') AS managed
         FROM profiles p
        WHERE ($1::text IS NULL OR p.class_id = $1) AND ($2::text IS NULL OR p.display_name ILIKE $2)
        ORDER BY p.created_at DESC LIMIT 300`, [cls, text]);
    res.json({
      profiles: rows.map((p) => ({
        id: p.id, displayName: p.display_name, classId: p.class_id, role: p.role,
        managedClassIds: p.managed, createdAt: p.created_at, lastSeenAt: p.last_seen_at,
      })),
    });
  });

  r.patch('/admin/profiles/:id', async (req, res) => {
    const body = parse(z.object({
      displayName: displayName.optional(),
      classId: classId.optional(),
      role: z.enum(['student', 'manager']).optional(),
      managedClassIds: z.array(classId).max(10).optional(),
    }), req.body);
    const out = await db.tx(async (q) => {
      const { rows } = await q.query('SELECT id FROM profiles WHERE id::text = $1', [req.params.id]);
      if (!rows[0]) throw notFound('Không tìm thấy hồ sơ này.');
      await q.query(
        `UPDATE profiles SET display_name = COALESCE($2, display_name), class_id = COALESCE($3, class_id), role = COALESCE($4, role) WHERE id = $1`,
        [rows[0].id, body.displayName ?? null, body.classId ?? null, body.role ?? null]);
      if (body.role === 'student') await q.query('DELETE FROM manager_classes WHERE profile_id = $1', [rows[0].id]);
      if (body.managedClassIds) {
        await q.query('DELETE FROM manager_classes WHERE profile_id = $1', [rows[0].id]);
        for (const c of body.managedClassIds) await q.query('INSERT INTO manager_classes (profile_id, class_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [rows[0].id, c]);
        if (body.managedClassIds.length && !body.role) await q.query(`UPDATE profiles SET role = 'manager' WHERE id = $1`, [rows[0].id]);
      }
      return true;
    });
    await audit(db, actor(req), 'profile_update', req.params.id, body);
    res.json({ ok: out });
  });

  r.delete('/admin/profiles/:id', async (req, res) => {
    const del = await db.query('DELETE FROM profiles WHERE id::text = $1 RETURNING id', [req.params.id]);
    if (!del.rows[0]) throw notFound('Không tìm thấy hồ sơ này.');
    await db.query(`DELETE FROM sessions WHERE subject_type = 'profile' AND subject_id = $1`, [req.params.id]);
    await audit(db, actor(req), 'profile_delete', req.params.id);
    res.json({ ok: true });
  });

  // ----- Hoạt động -----
  r.get('/admin/activities', async (_req, res) => {
    const { rows } = await db.query(
      `SELECT a.*, (SELECT COUNT(*) FROM activity_participations ap WHERE ap.activity_id = a.id) AS participants
         FROM class_activities a ORDER BY a.created_at DESC LIMIT 200`);
    res.json({
      activities: rows.map((a) => ({
        id: a.id, classId: a.class_id, title: a.title, description: a.description, kind: a.kind, points: a.points,
        asksResponse: a.asks_response, status: a.status, startsAt: a.starts_at, endsAt: a.ends_at, participants: a.participants,
      })),
    });
  });

  r.post('/admin/activities', async (req, res) => {
    const body = parse(activitySchema.extend({ classId: classId.nullable().default(null) }), req.body);
    const ins = await db.query(
      `INSERT INTO class_activities (class_id, title, description, kind, points, asks_response, ends_at, created_by_type, created_by_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'admin', $8) RETURNING id`,
      [body.classId, body.title, body.description, body.kind, body.points, body.asksResponse, body.endsAt ?? null, String(req.admin.id)]);
    await audit(db, actor(req), 'activity_create', String(ins.rows[0].id), { title: body.title, classId: body.classId });
    res.status(201).json({ id: ins.rows[0].id });
  });

  r.patch('/admin/activities/:id', async (req, res) => {
    const { status } = parse(z.object({ status: z.enum(['open', 'closed']) }), req.body);
    const upd = await db.query('UPDATE class_activities SET status = $2 WHERE id = $1 RETURNING id', [Number.parseInt(req.params.id, 10) || 0, status]);
    if (!upd.rows[0]) throw notFound();
    await audit(db, actor(req), 'activity_status', req.params.id, { status });
    res.json({ ok: true });
  });

  r.delete('/admin/activities/:id', async (req, res) => {
    await db.query('DELETE FROM class_activities WHERE id = $1', [Number.parseInt(req.params.id, 10) || 0]);
    await audit(db, actor(req), 'activity_delete', req.params.id);
    res.json({ ok: true });
  });

  // ----- Nhiệm vụ -----
  r.get('/admin/missions', async (_req, res) => {
    const { rows } = await db.query(
      `SELECT m.id, m.group_key, m.title, m.points, m.week, m.active,
              (SELECT COUNT(*) FROM mission_progress mp WHERE mp.mission_id = m.id) AS accepted,
              (SELECT COUNT(*) FROM mission_progress mp WHERE mp.mission_id = m.id AND mp.completed_at IS NOT NULL) AS completed
         FROM missions m ORDER BY m.sort_order, m.id`);
    res.json({ missions: rows.map((m) => ({ id: m.id, group: m.group_key, title: m.title, points: m.points, week: m.week, active: m.active, accepted: m.accepted, completed: m.completed })) });
  });

  r.patch('/admin/missions/:id', async (req, res) => {
    const body = parse(z.object({ active: z.boolean().optional(), points: z.number().int().min(0).max(50).optional() }), req.body);
    const upd = await db.query(
      'UPDATE missions SET active = COALESCE($2, active), points = COALESCE($3, points) WHERE id = $1 RETURNING id',
      [req.params.id, body.active ?? null, body.points ?? null]);
    if (!upd.rows[0]) throw notFound();
    await audit(db, actor(req), 'mission_update', req.params.id, body);
    res.json({ ok: true });
  });

  // ----- Cài đặt -----
  r.get('/admin/settings', async (_req, res) => {
    res.json({ supportContacts: await supportContacts(db, content), joinCodeRequired: Boolean(config.joinCode) });
  });

  r.put('/admin/settings', async (req, res) => {
    const body = parse(z.object({ supportContacts: longText(5, 1000, 'Thông tin liên hệ hỗ trợ') }), req.body);
    await setSetting(db, 'support_contacts', body.supportContacts);
    await audit(db, actor(req), 'settings_update', 'support_contacts');
    res.json({ ok: true });
  });

  r.get('/admin/audit', async (_req, res) => {
    const { rows } = await db.query('SELECT id, actor, action, target, created_at FROM audit_log ORDER BY id DESC LIMIT 100');
    res.json({ entries: rows.map((e) => ({ id: e.id, actor: e.actor, action: e.action, target: e.target, createdAt: e.created_at })) });
  });

  return r;
}
