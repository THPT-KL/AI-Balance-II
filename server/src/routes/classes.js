import express from 'express';
import { z } from 'zod';
import { assertCanManageClass, canManageClass, requireProfile } from '../middleware/auth.js';
import { evaluateMissions } from '../services/missions.js';
import { awardFixed } from '../services/points.js';
import { computeLeaderboard } from '../services/leaderboard.js';
import { audit } from '../services/settings.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { longText, optionalNote, parse, shortText } from '../utils/schemas.js';

export const activitySchema = z.object({
  title: shortText(3, 80, 'Tên hoạt động'),
  description: longText(0, 1000, 'Mô tả'),
  kind: z.enum(['challenge', 'discussion', 'event', 'task'], { error: 'Loại hoạt động không hợp lệ.' }).default('challenge'),
  points: z.number().int().min(0).max(20).default(5),
  asksResponse: z.boolean().default(false),
  endsAt: z.string().datetime({ offset: true }).optional().nullable(),
});

const activityView = (a) => ({
  id: a.id, classId: a.class_id, title: a.title, description: a.description, kind: a.kind,
  points: a.points, asksResponse: a.asks_response, status: a.status, startsAt: a.starts_at, endsAt: a.ends_at,
  joined: a.joined ?? false, participants: a.participants ?? 0, schoolWide: a.class_id === null,
});

export function classRoutes(ctx) {
  const { db, content } = ctx;
  const r = express.Router();

  r.get('/classes', requireProfile, async (_req, res) => {
    const { rows } = await db.query(
      `SELECT c.id, c.name, c.grade, (SELECT COUNT(*) FROM profiles p WHERE p.class_id = c.id) AS members
         FROM classes c WHERE c.active ORDER BY c.grade DESC, length(c.id), c.id`);
    res.json({ classes: rows.map((c) => ({ id: c.id, name: c.name, grade: c.grade, memberCount: c.members })) });
  });

  r.get('/classes/:id', requireProfile, async (req, res) => {
    const { rows } = await db.query('SELECT id, name, grade FROM classes WHERE id = $1 AND active', [req.params.id]);
    const cls = rows[0];
    if (!cls) throw notFound('Không tìm thấy lớp này.');
    const mine = cls.id === req.profile.class_id;
    const privileged = mine || canManageClass(req, cls.id);

    const room = await db.query(
      `SELECT a.id, a.name, a.building, a.floor_label, a.floor_status
         FROM room_assignments ra JOIN map_areas a ON a.id = ra.area_id
         JOIN school_years sy ON sy.id = ra.school_year_id AND sy.is_current
        WHERE ra.class_id = $1`, [cls.id]);
    const count = await db.query('SELECT COUNT(*) AS n FROM profiles WHERE class_id = $1', [cls.id]);

    const scores = {};
    for (const period of ['week', 'month', 'all']) {
      const board = await computeLeaderboard(db, ctx, period);
      const row = board.find((b) => b.class_id === cls.id);
      scores[period] = { score: row?.score ?? 0, activeMembers: row?.active_members ?? 0, rank: row?.rank ?? null };
    }

    const out = {
      class: { id: cls.id, name: cls.name, grade: cls.grade },
      isMine: mine,
      room: room.rows[0] ? {
        areaId: room.rows[0].id, name: room.rows[0].name, building: room.rows[0].building,
        floorLabel: room.rows[0].floor_label, floorStatus: room.rows[0].floor_status,
      } : null,
      memberCount: count.rows[0].n,
      scores,
    };

    if (privileged) {
      // Danh sách thành viên chỉ gồm tên hiển thị. Không có điểm cá nhân, không có dữ liệu cảm xúc.
      const m = await db.query('SELECT display_name, role FROM profiles WHERE class_id = $1 ORDER BY display_name', [cls.id]);
      out.members = m.rows.map((x) => ({ displayName: x.display_name, role: x.role }));
      out.canManage = canManageClass(req, cls.id);
    }
    res.json(out);
  });

  // ----- Hoạt động -----
  const openActivities = async (profile) => {
    const { rows } = await db.query(
      `SELECT a.*,
              EXISTS (SELECT 1 FROM activity_participations ap WHERE ap.activity_id = a.id AND ap.profile_id = $1) AS joined,
              (SELECT COUNT(*) FROM activity_participations ap WHERE ap.activity_id = a.id) AS participants
         FROM class_activities a
        WHERE (a.class_id = $2 OR a.class_id IS NULL)
          AND a.status = 'open' AND a.starts_at <= now() AND (a.ends_at IS NULL OR a.ends_at > now())
        ORDER BY a.class_id IS NULL, a.created_at DESC`,
      [profile.id, profile.class_id]);
    return rows.map(activityView);
  };

  r.get('/activities', requireProfile, async (req, res) => {
    res.json({ activities: await openActivities(req.profile) });
  });

  r.post('/activities/:id/join', requireProfile, async (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    const body = parse(z.object({ response: optionalNote(400, 'Nội dung'), shared: z.boolean().default(false) }), req.body);
    const profile = req.profile;
    const out = await db.tx(async (q) => {
      const { rows } = await q.query(
        `SELECT * FROM class_activities WHERE id = $1 AND status = 'open' AND starts_at <= now()
            AND (ends_at IS NULL OR ends_at > now()) AND (class_id IS NULL OR class_id = $2)`,
        [id, profile.class_id]);
      const a = rows[0];
      if (!a) throw notFound('Hoạt động này không còn mở hoặc không thuộc lớp của bạn.');
      if (a.asks_response && (!body.response || body.response.length < 3)) {
        throw badRequest('Hoạt động này cần bạn viết một vài dòng để hoàn thành.');
      }
      const ins = await q.query(
        `INSERT INTO activity_participations (activity_id, profile_id, response, shared)
         VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING activity_id`,
        [id, profile.id, body.response || null, Boolean(body.shared && body.response)]);
      if (!ins.rows[0]) throw conflict('Bạn đã tham gia hoạt động này rồi.', 'ALREADY_JOINED');
      const pts = await awardFixed(q, ctx, profile, { group: 'activity', reasonKey: 'activity', ref: id, points: a.points });
      const newlyCompleted = await evaluateMissions(q, ctx, profile);
      return { pointsAwarded: pts, newlyCompleted };
    });
    res.status(201).json(out);
  });

  // Nội dung do bạn trong lớp CHỦ ĐỘNG chia sẻ (chỉ thấy trong cùng lớp).
  r.get('/activities/:id/contributions', requireProfile, async (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    const { rows } = await db.query(
      `SELECT p.id AS profile_id, p.display_name, ap.response, ap.created_at
         FROM activity_participations ap JOIN profiles p ON p.id = ap.profile_id
        WHERE ap.activity_id = $1 AND ap.shared AND NOT ap.hidden AND p.class_id = $2
        ORDER BY ap.created_at DESC LIMIT 100`, [id, req.profile.class_id]);
    res.json({
      contributions: rows.map((c) => ({
        profileRef: canManageClass(req, req.profile.class_id) ? c.profile_id : undefined,
        displayName: c.display_name, response: c.response, createdAt: c.created_at,
      })),
    });
  });

  // ----- Quản lý hoạt động (người quản lý lớp hoặc admin) -----
  r.post('/classes/:id/activities', async (req, res) => {
    assertCanManageClass(req, req.params.id);
    const body = parse(activitySchema, req.body);
    const cap = req.admin ? 20 : 10;
    if (body.points > cap) throw badRequest(`Điểm tối đa cho mỗi hoạt động là ${cap}.`);
    const exists = await db.query('SELECT 1 FROM classes WHERE id = $1', [req.params.id]);
    if (!exists.rows[0]) throw notFound('Không tìm thấy lớp này.');
    const creator = req.admin ? ['admin', String(req.admin.id)] : ['profile', String(req.profile.id)];
    const ins = await db.query(
      `INSERT INTO class_activities (class_id, title, description, kind, points, asks_response, ends_at, created_by_type, created_by_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [req.params.id, body.title, body.description, body.kind, body.points, body.asksResponse, body.endsAt ?? null, ...creator]);
    res.status(201).json({ activity: activityView(ins.rows[0]) });
  });

  r.post('/activities/:id/close', async (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    const { rows } = await db.query('SELECT class_id FROM class_activities WHERE id = $1', [id]);
    if (!rows[0]) throw notFound();
    if (rows[0].class_id === null ? !req.admin : !canManageClass(req, rows[0].class_id)) throw forbidden();
    await db.query(`UPDATE class_activities SET status = 'closed' WHERE id = $1`, [id]);
    res.json({ ok: true });
  });

  r.post('/activities/:id/contributions/:profileId/hide', async (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    const { rows } = await db.query(
      `SELECT p.class_id FROM activity_participations ap JOIN profiles p ON p.id = ap.profile_id
        WHERE ap.activity_id = $1 AND ap.profile_id::text = $2`, [id, req.params.profileId]);
    if (!rows[0]) throw notFound();
    assertCanManageClass(req, rows[0].class_id);
    await db.query(`UPDATE activity_participations SET hidden = true WHERE activity_id = $1 AND profile_id::text = $2`, [id, req.params.profileId]);
    if (req.admin) await audit(db, `admin:${req.admin.username}`, 'hide_contribution', String(id));
    res.json({ ok: true });
  });

  // Danh sách hoạt động (cả đã đóng) của một lớp mà mình quản lý.
  r.get('/classes/:id/activities', async (req, res) => {
    assertCanManageClass(req, req.params.id);
    const { rows } = await db.query(
      `SELECT a.*, (SELECT COUNT(*) FROM activity_participations ap WHERE ap.activity_id = a.id) AS participants
         FROM class_activities a WHERE a.class_id = $1 OR a.class_id IS NULL ORDER BY a.created_at DESC LIMIT 100`, [req.params.id]);
    res.json({ activities: rows.map(activityView) });
  });

  void content;
  return r;
}
