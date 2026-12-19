import express from 'express';
import { z } from 'zod';
import { requireProfile } from '../middleware/auth.js';
import { evaluateMissions } from '../services/missions.js';
import { awardPractice } from '../services/points.js';
import { dayOfSql, localDaySql } from '../services/time.js';
import { AppError, badRequest, notFound } from '../utils/errors.js';
import { longText, parse } from '../utils/schemas.js';
import { csvCell } from '../utils/text.js';

const KIND_LABEL = {
  checkin: 'Check-in cảm xúc', pause: 'Trạm dừng 90 giây', selfcare: 'Hành động xoa dịu', delay: 'Thử thách chờ 15 phút',
  scenario: 'Luyện đèn giao thông', aicheck: 'Kiểm tra trước khi hỏi AI', connection: 'Kết nối thật', reflection: 'Nhìn lại',
  mission: 'Hoàn thành nhiệm vụ', activity: 'Hoạt động lớp',
};

export const CONNECTION_KINDS = { friend: 'Bạn bè', family: 'Gia đình', teacher: 'Thầy cô', activity: 'Hoạt động chung', other: 'Khác' };

const week = [
  { week: 1, title: 'Nhận diện', text: 'Trước khi mở chatbot hoặc phản ứng, hãy dừng lại và gọi tên cảm xúc bằng Check-in.' },
  { week: 2, title: 'Tạm dừng', text: 'Thử Trạm dừng 90 giây và thử thách chờ 15 phút trước khi hỏi AI.' },
  { week: 3, title: 'Dùng AI có chủ đích', text: 'Luyện các tình huống đèn giao thông và kiểm tra trước khi hỏi AI.' },
  { week: 4, title: 'Kết nối thật', text: 'Trò chuyện trực tiếp với bạn bè, người thân hoặc thầy cô, rồi nhìn lại cả tháng.' },
];

export function journalRoutes(ctx) {
  const { db, content, config } = ctx;
  const tz = config.timezone;
  const r = express.Router();
  r.use('/journal', requireProfile);

  r.get('/journal/summary', async (req, res) => {
    const id = req.profile.id;
    const count = async (sql, params = [id]) => (await db.query(sql, params)).rows[0].n;
    const totals = {
      checkins: await count('SELECT COUNT(*) AS n FROM mood_entries WHERE profile_id = $1'),
      pauses: await count(`SELECT COUNT(*) AS n FROM pause_sessions WHERE profile_id = $1 AND status = 'completed'`),
      selfCare: await count('SELECT COUNT(*) AS n FROM self_care_actions WHERE profile_id = $1'),
      delays: await count(`SELECT COUNT(*) AS n FROM delay_challenges WHERE profile_id = $1 AND status = 'completed'`),
      scenariosSolved: await count('SELECT COUNT(DISTINCT scenario_id) AS n FROM scenario_attempts WHERE profile_id = $1 AND correct'),
      aiChecks: await count('SELECT COUNT(*) AS n FROM ai_check_logs WHERE profile_id = $1'),
      connections: await count('SELECT COUNT(*) AS n FROM real_connections WHERE profile_id = $1'),
      reflections: await count('SELECT COUNT(*) AS n FROM reflections WHERE profile_id = $1'),
      missionsDone: await count('SELECT COUNT(*) AS n FROM mission_progress WHERE profile_id = $1 AND completed_at IS NOT NULL'),
    };
    const points = (await db.query(
      `SELECT COALESCE(SUM(points), 0) AS total,
              COALESCE(SUM(points) FILTER (WHERE created_at >= now() - interval '7 days'), 0) AS week
         FROM points_ledger WHERE profile_id = $1`, [id])).rows[0];

    // Số ngày có thực hành trong 28 ngày gần nhất (không gọi là "chuỗi" để tránh áp lực phải giữ chuỗi).
    const activeDays = (await db.query(
      `SELECT COUNT(DISTINCT day) AS n FROM points_ledger WHERE profile_id = $1 AND day >= ${localDaySql(tz)} - 27`, [id])).rows[0].n;

    // Xu hướng mức độ cảm xúc theo ngày (14 ngày), chỉ của riêng bạn.
    const trend = (await db.query(
      `SELECT ${dayOfSql('created_at', tz)}::text AS day, ROUND(AVG(intensity)::numeric, 1) AS avg_intensity, COUNT(*) AS entries
         FROM mood_entries WHERE profile_id = $1 AND created_at >= now() - interval '14 days'
        GROUP BY 1 ORDER BY 1`, [id])).rows;

    const urge = (await db.query(
      `SELECT COUNT(*) FILTER (WHERE ai_urge) AS urge, COUNT(*) FILTER (WHERE ai_urge AND intensity >= 7) AS urge_strong,
              COUNT(*) AS total
         FROM mood_entries WHERE profile_id = $1 AND created_at >= now() - interval '28 days'`, [id])).rows[0];
    const lights = (await db.query(
      `SELECT light, COUNT(*) AS n FROM ai_check_logs WHERE profile_id = $1 AND created_at >= now() - interval '28 days' GROUP BY light`, [id])).rows;

    const days = Math.floor((Date.now() - new Date(req.profile.created_at).getTime()) / 86_400_000);
    const currentWeek = Math.min(4, Math.floor(days / 7) + 1);
    res.json({
      totals, points: { total: points.total, week: points.week }, activeDays28: activeDays, trend,
      aiHabit: {
        checkins28: urge.total, wantedAi: urge.urge, wantedAiWhenStrong: urge.urge_strong,
        lights: Object.fromEntries(lights.map((l) => [l.light, l.n])),
      },
      program: { currentWeek, weeks: week },
      note: 'Dữ liệu này chỉ mình bạn xem được. Ứng dụng không đánh giá sức khỏe tinh thần hay gắn nhãn tính cách từ các số liệu này.',
    });
  });

  const feedFor = async (profileId, limit, before) => {
    const lim = limit;
    const b = before ?? null;
    const queries = [
      ['checkin', `SELECT id, created_at AS at, jsonb_build_object('emotion', emotion, 'intensity', intensity, 'cause', cause, 'aiUrge', ai_urge, 'note', note) AS d FROM mood_entries WHERE profile_id = $1 AND ($2::timestamptz IS NULL OR created_at < $2) ORDER BY created_at DESC LIMIT $3`],
      ['pause', `SELECT id, finished_at AS at, jsonb_build_object('reflection', reflection) AS d FROM pause_sessions WHERE profile_id = $1 AND status = 'completed' AND ($2::timestamptz IS NULL OR finished_at < $2) ORDER BY finished_at DESC LIMIT $3`],
      ['selfcare', `SELECT id, created_at AS at, jsonb_build_object('action', action_key) AS d FROM self_care_actions WHERE profile_id = $1 AND ($2::timestamptz IS NULL OR created_at < $2) ORDER BY created_at DESC LIMIT $3`],
      ['delay', `SELECT id, completed_at AS at, jsonb_build_object('outcome', outcome) AS d FROM delay_challenges WHERE profile_id = $1 AND status = 'completed' AND ($2::timestamptz IS NULL OR completed_at < $2) ORDER BY completed_at DESC LIMIT $3`],
      ['scenario', `SELECT id, created_at AS at, jsonb_build_object('scenarioId', scenario_id, 'correct', correct, 'chosen', chosen) AS d FROM scenario_attempts WHERE profile_id = $1 AND ($2::timestamptz IS NULL OR created_at < $2) ORDER BY created_at DESC LIMIT $3`],
      ['aicheck', `SELECT id, created_at AS at, jsonb_build_object('purpose', purpose, 'light', light) AS d FROM ai_check_logs WHERE profile_id = $1 AND ($2::timestamptz IS NULL OR created_at < $2) ORDER BY created_at DESC LIMIT $3`],
      ['connection', `SELECT id, created_at AS at, jsonb_build_object('kind', kind, 'text', text) AS d FROM real_connections WHERE profile_id = $1 AND ($2::timestamptz IS NULL OR created_at < $2) ORDER BY created_at DESC LIMIT $3`],
      ['reflection', `SELECT id, created_at AS at, jsonb_build_object('topic', topic, 'text', text) AS d FROM reflections WHERE profile_id = $1 AND ($2::timestamptz IS NULL OR created_at < $2) ORDER BY created_at DESC LIMIT $3`],
      ['mission', `SELECT 0 AS id, mp.completed_at AS at, jsonb_build_object('mission', m.title) AS d FROM mission_progress mp JOIN missions m ON m.id = mp.mission_id WHERE mp.profile_id = $1 AND mp.completed_at IS NOT NULL AND ($2::timestamptz IS NULL OR mp.completed_at < $2) ORDER BY mp.completed_at DESC LIMIT $3`],
      ['activity', `SELECT 0 AS id, ap.created_at AS at, jsonb_build_object('activity', a.title) AS d FROM activity_participations ap JOIN class_activities a ON a.id = ap.activity_id WHERE ap.profile_id = $1 AND ($2::timestamptz IS NULL OR ap.created_at < $2) ORDER BY ap.created_at DESC LIMIT $3`],
    ];
    const results = await Promise.all(queries.map(async ([kind, sql]) => {
      const { rows } = await db.query(sql, [profileId, b, lim]);
      return rows.map((row) => ({ kind, id: row.id, at: row.at, data: row.d, label: KIND_LABEL[kind] }));
    }));
    return results.flat().sort((x, y) => new Date(y.at) - new Date(x.at)).slice(0, lim);
  };

  r.get('/journal/feed', async (req, res) => {
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 40, 1), 200);
    const before = req.query.before ? new Date(String(req.query.before)) : null;
    if (before && Number.isNaN(before.getTime())) throw badRequest('Mốc thời gian không hợp lệ.');
    res.json({ items: await feedFor(req.profile.id, limit, before?.toISOString() ?? null) });
  });

  // ----- Kết nối thật -----
  const connectionSchema = z.object({
    kind: z.enum(Object.keys(CONNECTION_KINDS), { error: 'Hãy chọn loại kết nối.' }),
    text: longText(3, 300, 'Nội dung ghi nhận'),
  });

  r.post('/journal/connections', async (req, res) => {
    const body = parse(connectionSchema, req.body);
    const profile = req.profile;
    const out = await db.tx(async (q) => {
      const n = (await q.query(
        `SELECT COUNT(*) AS n FROM real_connections WHERE profile_id = $1 AND day = ${localDaySql(tz)}`, [profile.id])).rows[0].n;
      if (n >= 10) throw new AppError(429, 'DAILY_LIMIT', 'Hôm nay bạn đã ghi nhiều rồi. Hẹn bạn ngày mai nhé.');
      const ins = await q.query(
        `INSERT INTO real_connections (profile_id, kind, text, day) VALUES ($1, $2, $3, ${localDaySql(tz)}) RETURNING id, created_at`,
        [profile.id, body.kind, body.text]);
      const pts = await awardPractice(q, ctx, profile, 'connection');
      const newlyCompleted = await evaluateMissions(q, ctx, profile);
      return { id: ins.rows[0].id, createdAt: ins.rows[0].created_at, pointsAwarded: pts, newlyCompleted };
    });
    res.status(201).json(out);
  });

  r.delete('/journal/connections/:id', async (req, res) => {
    const del = await db.query('DELETE FROM real_connections WHERE id = $1 AND profile_id = $2 RETURNING id', [Number.parseInt(req.params.id, 10) || 0, req.profile.id]);
    if (!del.rows[0]) throw notFound();
    res.json({ ok: true });
  });

  // ----- Nhìn lại -----
  const reflectionSchema = z.object({
    topic: z.enum(['ai-habit', 'week-review'], { error: 'Hãy chọn chủ đề.' }),
    text: longText(20, 600, 'Bản nhìn lại'),
  });

  r.post('/journal/reflections', async (req, res) => {
    const body = parse(reflectionSchema, req.body);
    const profile = req.profile;
    const out = await db.tx(async (q) => {
      const n = (await q.query(
        `SELECT COUNT(*) AS n FROM reflections WHERE profile_id = $1 AND ${dayOfSql('created_at', tz)} = ${localDaySql(tz)}`, [profile.id])).rows[0].n;
      if (n >= 5) throw new AppError(429, 'DAILY_LIMIT', 'Hôm nay bạn đã viết nhiều rồi. Hẹn bạn ngày mai nhé.');
      const ins = await q.query('INSERT INTO reflections (profile_id, topic, text) VALUES ($1, $2, $3) RETURNING id, created_at', [profile.id, body.topic, body.text]);
      const pts = await awardPractice(q, ctx, profile, 'reflection');
      const newlyCompleted = await evaluateMissions(q, ctx, profile);
      return { id: ins.rows[0].id, createdAt: ins.rows[0].created_at, pointsAwarded: pts, newlyCompleted };
    });
    res.status(201).json(out);
  });

  r.delete('/journal/reflections/:id', async (req, res) => {
    const del = await db.query('DELETE FROM reflections WHERE id = $1 AND profile_id = $2 RETURNING id', [Number.parseInt(req.params.id, 10) || 0, req.profile.id]);
    if (!del.rows[0]) throw notFound();
    res.json({ ok: true });
  });

  // ----- Xuất dữ liệu của chính mình (CSV, có chống CSV injection) -----
  r.get('/journal/export.csv', async (req, res) => {
    const items = await feedFor(req.profile.id, 5000, null);
    const emo = new Map(content.checkin.emotions.map((e) => [e.key, e.label]));
    const cause = new Map(content.checkin.causes.map((c) => [c.key, c.label]));
    const describe = (it) => {
      const d = it.data;
      switch (it.kind) {
        case 'checkin': return `${emo.get(d.emotion) ?? d.emotion} (${d.intensity}/10); nguyên nhân: ${cause.get(d.cause) ?? d.cause}; muốn hỏi AI: ${d.aiUrge ? 'có' : 'không'}${d.note ? '; ghi chú: ' + d.note : ''}`;
        case 'connection': return `${CONNECTION_KINDS[d.kind] ?? d.kind}: ${d.text}`;
        case 'reflection': return d.text;
        case 'aicheck': return `Mục đích: ${d.purpose}; đèn: ${d.light}`;
        case 'scenario': return `${d.scenarioId}: ${d.correct ? 'đúng' : 'chưa đúng'}`;
        case 'mission': return d.mission;
        case 'activity': return d.activity;
        default: return '';
      }
    };
    const lines = [['Thời gian', 'Loại', 'Chi tiết'].map(csvCell).join(',')];
    for (const it of items) lines.push([new Date(it.at).toISOString(), it.label, describe(it)].map(csvCell).join(','));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="ai-balance-nhat-ky.csv"');
    res.send('\uFEFF' + lines.join('\r\n'));
  });

  return r;
}
