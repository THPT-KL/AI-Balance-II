import express from 'express';
import { z } from 'zod';
import { requireProfile } from '../middleware/auth.js';
import { awardPractice } from '../services/points.js';
import { evaluateMissions } from '../services/missions.js';
import { checkinFeedback, decideTrafficLight, detectCrisis } from '../services/rules.js';
import { supportContacts } from '../services/settings.js';
import { localDaySql } from '../services/time.js';
import { AppError, badRequest, conflict, notFound } from '../utils/errors.js';
import { optionalNote, parse } from '../utils/schemas.js';
import { cleanLine } from '../utils/text.js';

const PAUSE_EXPIRES_SECONDS = 20 * 60;

export function practiceRoutes(ctx) {
  const { db, content, config } = ctx;
  const tz = config.timezone;
  const r = express.Router();
  r.use('/practice', requireProfile);

  const emotionKeys = content.checkin.emotions.map((e) => e.key);
  const causeKeys = content.checkin.causes.map((c) => c.key);
  const actionKeys = content.selfcare.actions.map((a) => a.key);
  const purposeKeys = content.decision.purposes.map((p) => p.key);
  const questionKeys = content.decision.questions.map((q) => q.key);

  // Sau mỗi hành động: chạy lại đánh giá nhiệm vụ và gom kết quả cho giao diện.
  const finish = async (q, profile, pointsAwarded, extra = {}) => {
    const newlyCompleted = await evaluateMissions(q, ctx, profile);
    return { pointsAwarded, newlyCompleted, ...extra };
  };

  // ===== Giải thích cách các quy tắc hoạt động (minh bạch) =====
  r.get('/practice/how-it-works', (_req, res) => {
    res.json({
      checkin: { how: content.checkin.how, rules: content.checkin.rules.map((x) => ({ id: x.id, when: x.when, message: x.message })) },
      trafficLight: { how: content.decision.how, purposes: content.decision.purposes, questions: content.decision.questions, escalations: content.decision.escalations },
      points: content.points,
      note: 'AI Balance không dùng mô hình AI tạo sinh. Mọi phản hồi được chọn từ các quy tắc và nội dung biên soạn sẵn, không chẩn đoán tâm lý.',
    });
  });

  // ===== 1. Check-in cảm xúc =====
  r.get('/practice/checkin/options', (_req, res) => {
    res.json({ emotions: content.checkin.emotions, causes: content.checkin.causes, how: content.checkin.how });
  });

  const checkinSchema = z.object({
    emotion: z.enum(emotionKeys, { error: 'Hãy chọn một cảm xúc.' }),
    intensity: z.number({ error: 'Hãy chọn mức độ.' }).int().min(1).max(10),
    cause: z.enum(causeKeys, { error: 'Hãy chọn một nguyên nhân.' }),
    aiUrge: z.boolean().default(false),
    note: optionalNote(500, 'Ghi chú'),
  });

  r.post('/practice/checkin', async (req, res) => {
    const body = parse(checkinSchema, req.body);
    const profile = req.profile;
    const out = await db.tx(async (q) => {
      const ins = await q.query(
        `INSERT INTO mood_entries (profile_id, emotion, intensity, cause, ai_urge, note)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, created_at`,
        [profile.id, body.emotion, body.intensity, body.cause, body.aiUrge, body.note || null]);
      const pts = await awardPractice(q, ctx, profile, 'checkin');
      const feedback = checkinFeedback(content, body);
      let safety = null;
      if (detectCrisis(body.note, content.safety)) {
        safety = { message: content.safety.message, contacts: await supportContacts(q, content) };
      }
      return finish(q, profile, pts, { entry: { id: ins.rows[0].id, createdAt: ins.rows[0].created_at }, feedback, safety });
    });
    res.status(201).json(out);
  });

  r.get('/practice/checkin/history', async (req, res) => {
    const days = Math.min(Math.max(Number.parseInt(req.query.days, 10) || 30, 1), 365);
    const { rows } = await db.query(
      `SELECT id, emotion, intensity, cause, ai_urge, note, created_at FROM mood_entries
        WHERE profile_id = $1 AND created_at >= now() - ($2 || ' days')::interval
        ORDER BY created_at DESC LIMIT 400`, [req.profile.id, String(days)]);
    res.json({
      entries: rows.map((e) => ({ id: e.id, emotion: e.emotion, intensity: e.intensity, cause: e.cause, aiUrge: e.ai_urge, note: e.note, createdAt: e.created_at })),
    });
  });

  r.delete('/practice/checkin/:id', async (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(id)) throw badRequest('Mã bản ghi không hợp lệ.');
    const del = await db.query('DELETE FROM mood_entries WHERE id = $1 AND profile_id = $2 RETURNING id', [id, req.profile.id]);
    if (!del.rows[0]) throw notFound();
    res.json({ ok: true });
  });

  // ===== 2. Trạm dừng 90 giây (đồng hồ do SERVER tính) =====
  r.post('/practice/pause/start', async (req, res) => {
    const out = await db.tx(async (q) => {
      await q.query(`UPDATE pause_sessions SET status = 'abandoned' WHERE profile_id = $1 AND status = 'started'`, [req.profile.id]);
      const ins = await q.query(
        `INSERT INTO pause_sessions (profile_id) VALUES ($1) RETURNING id, started_at, target_seconds`, [req.profile.id]);
      return ins.rows[0];
    });
    res.status(201).json({ id: out.id, startedAt: out.started_at, targetSeconds: out.target_seconds, note: content.selfcare.pauseNote });
  });

  r.post('/practice/pause/:id/finish', async (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    const body = parse(z.object({ reflection: z.enum(['calmer', 'same', 'unsure']).optional() }), req.body);
    const profile = req.profile;
    const out = await db.tx(async (q) => {
      const { rows } = await q.query(
        `SELECT id, status, target_seconds, EXTRACT(EPOCH FROM (now() - started_at)) AS elapsed
           FROM pause_sessions WHERE id = $1 AND profile_id = $2 FOR UPDATE`, [id, profile.id]);
      const s = rows[0];
      if (!s) throw notFound('Không tìm thấy phiên Trạm dừng này.');
      if (s.status !== 'started') throw conflict('Phiên này đã kết thúc rồi.');
      const elapsed = Number(s.elapsed);
      if (elapsed > PAUSE_EXPIRES_SECONDS) {
        await q.query(`UPDATE pause_sessions SET status = 'abandoned' WHERE id = $1`, [id]);
        throw new AppError(409, 'PAUSE_EXPIRED', 'Phiên đã quá lâu nên không còn hiệu lực. Hãy bắt đầu lại.');
      }
      if (elapsed < s.target_seconds - 2) {
        throw new AppError(422, 'PAUSE_TOO_EARLY', 'Chưa đủ thời gian cho Trạm dừng.', { remainingSeconds: Math.ceil(s.target_seconds - elapsed) });
      }
      await q.query(
        `UPDATE pause_sessions SET status = 'completed', finished_at = now(), reflection = $2 WHERE id = $1`,
        [id, body.reflection ?? null]);
      const pts = await awardPractice(q, ctx, profile, 'pause');
      return finish(q, profile, pts, { completed: true });
    });
    res.json(out);
  });

  r.post('/practice/pause/:id/abandon', async (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    await db.query(`UPDATE pause_sessions SET status = 'abandoned' WHERE id = $1 AND profile_id = $2 AND status = 'started'`, [id, req.profile.id]);
    res.json({ ok: true });
  });

  // ----- Hành động xoa dịu không màn hình -----
  r.get('/practice/self-care', async (req, res) => {
    const { rows } = await db.query(
      `SELECT action_key FROM self_care_actions WHERE profile_id = $1 AND day = ${localDaySql(tz)}`, [req.profile.id]);
    res.json({ actions: content.selfcare.actions, doneToday: rows.map((x) => x.action_key) });
  });

  r.post('/practice/self-care', async (req, res) => {
    const { actionKey } = parse(z.object({ actionKey: z.enum(actionKeys, { error: 'Hành động không hợp lệ.' }) }), req.body);
    const profile = req.profile;
    const out = await db.tx(async (q) => {
      const ins = await q.query(
        `INSERT INTO self_care_actions (profile_id, action_key, day) VALUES ($1, $2, ${localDaySql(tz)})
         ON CONFLICT (profile_id, action_key, day) DO NOTHING RETURNING id`, [profile.id, actionKey]);
      const recorded = ins.rows.length > 0;
      const pts = recorded ? await awardPractice(q, ctx, profile, 'self_care', actionKey) : 0;
      return finish(q, profile, pts, { recorded, alreadyToday: !recorded });
    });
    res.json(out);
  });

  // ----- Thử thách chờ 15 phút trước khi hỏi AI (tự ghi nhận kết quả) -----
  const delayView = (d) => d && ({
    id: d.id, startedAt: d.started_at, plannedMinutes: d.planned_minutes,
    remainingSeconds: Math.max(0, Math.ceil(d.planned_minutes * 60 - Number(d.elapsed))),
  });

  r.get('/practice/delay/active', async (req, res) => {
    const { rows } = await db.query(
      `SELECT id, started_at, planned_minutes, EXTRACT(EPOCH FROM (now() - started_at)) AS elapsed
         FROM delay_challenges WHERE profile_id = $1 AND status = 'active'`, [req.profile.id]);
    res.json({ active: delayView(rows[0]) ?? null, outcomes: content.selfcare.delayOutcomes });
  });

  r.post('/practice/delay/start', async (req, res) => {
    const { rows: existing } = await db.query(
      `SELECT id, started_at, planned_minutes, EXTRACT(EPOCH FROM (now() - started_at)) AS elapsed
         FROM delay_challenges WHERE profile_id = $1 AND status = 'active'`, [req.profile.id]);
    if (existing[0]) return res.json({ active: delayView(existing[0]) });
    const ins = await db.query(
      `INSERT INTO delay_challenges (profile_id) VALUES ($1)
       RETURNING id, started_at, planned_minutes, 0::float AS elapsed`, [req.profile.id]);
    res.status(201).json({ active: delayView(ins.rows[0]) });
  });

  r.post('/practice/delay/:id/complete', async (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    const { outcome } = parse(z.object({ outcome: z.enum(content.selfcare.delayOutcomes.map((o) => o.key), { error: 'Hãy chọn kết quả.' }) }), req.body);
    const profile = req.profile;
    const out = await db.tx(async (q) => {
      const { rows } = await q.query(
        `SELECT id, planned_minutes, EXTRACT(EPOCH FROM (now() - started_at)) AS elapsed
           FROM delay_challenges WHERE id = $1 AND profile_id = $2 AND status = 'active' FOR UPDATE`, [id, profile.id]);
      const d = rows[0];
      if (!d) throw notFound('Không có thử thách đang chạy.');
      const remaining = d.planned_minutes * 60 - Number(d.elapsed);
      if (remaining > 3) {
        throw new AppError(422, 'DELAY_TOO_EARLY', 'Chưa đủ thời gian chờ.', { remainingSeconds: Math.ceil(remaining) });
      }
      await q.query(`UPDATE delay_challenges SET status = 'completed', completed_at = now(), outcome = $2 WHERE id = $1`, [id, outcome]);
      const pts = await awardPractice(q, ctx, profile, 'delay');
      return finish(q, profile, pts, { completed: true });
    });
    res.json(out);
  });

  r.post('/practice/delay/:id/cancel', async (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    await db.query(`UPDATE delay_challenges SET status = 'cancelled' WHERE id = $1 AND profile_id = $2 AND status = 'active'`, [id, req.profile.id]);
    res.json({ ok: true });
  });

  // ===== 3. Đèn giao thông AI: luyện tình huống =====
  r.get('/practice/scenarios', async (req, res) => {
    const { rows } = await db.query(
      `SELECT scenario_id, BOOL_OR(correct) AS ever_correct, COUNT(*) AS tries
         FROM scenario_attempts WHERE profile_id = $1 GROUP BY scenario_id`, [req.profile.id]);
    const byId = new Map(rows.map((x) => [x.scenario_id, x]));
    res.json({
      lights: content.scenarios.lights,
      // Không gửi đáp án và phần giải thích cho đến khi người học trả lời.
      scenarios: content.scenarios.scenarios.map((s) => ({
        id: s.id, text: s.text, topic: s.topic,
        attempted: byId.has(s.id), solved: Boolean(byId.get(s.id)?.ever_correct),
      })),
    });
  });

  r.post('/practice/scenarios/:id/answer', async (req, res) => {
    const scenario = content.scenarios.scenarios.find((s) => s.id === req.params.id);
    if (!scenario) throw notFound('Không tìm thấy tình huống này.');
    const { light } = parse(z.object({ light: z.enum(['green', 'yellow', 'red'], { error: 'Hãy chọn một màu đèn.' }) }), req.body);
    const profile = req.profile;
    const correct = light === scenario.light;
    const out = await db.tx(async (q) => {
      await q.query(
        `INSERT INTO scenario_attempts (profile_id, scenario_id, chosen, correct) VALUES ($1, $2, $3, $4)`,
        [profile.id, scenario.id, light, correct]);
      const pts = correct ? await awardPractice(q, ctx, profile, 'scenario', scenario.id) : 0;
      const contacts = scenario.topic === 'An toàn' ? await supportContacts(q, content) : null;
      return finish(q, profile, pts, {
        correct, chosen: light, correctLight: scenario.light,
        lightInfo: content.scenarios.lights[scenario.light],
        explanation: scenario.explanation, contacts,
      });
    });
    res.json(out);
  });

  // ===== 3b. Kiểm tra trước khi hỏi AI (rule engine) =====
  r.get('/practice/ai-check/options', (_req, res) => {
    res.json({ purposes: content.decision.purposes.map(({ key, label }) => ({ key, label })), questions: content.decision.questions, how: content.decision.how });
  });

  const aiCheckSchema = z.object({
    purpose: z.enum(purposeKeys, { error: 'Hãy chọn mục đích.' }),
    answers: z.object(Object.fromEntries(questionKeys.map((k) => [k, z.boolean().default(false)]))).default({}),
    topic: z.string().max(200).optional(),
  });

  r.post('/practice/ai-check', async (req, res) => {
    const body = parse(aiCheckSchema, req.body);
    const profile = req.profile;
    const topic = cleanLine(body.topic ?? '');
    const crisis = detectCrisis(topic, content.safety);
    const result = decideTrafficLight(content, { purpose: body.purpose, answers: body.answers });
    if (crisis) {
      result.light = 'red';
      result.title = content.decision.results.red.title;
      result.template = '';
    }
    const out = await db.tx(async (q) => {
      // Chỉ lưu mục đích và màu đèn, KHÔNG lưu nội dung chủ đề người dùng gõ.
      await q.query('INSERT INTO ai_check_logs (profile_id, purpose, light) VALUES ($1, $2, $3)', [profile.id, body.purpose, result.light]);
      const pts = await awardPractice(q, ctx, profile, 'ai_check');
      const safety = crisis ? { message: content.safety.message, contacts: await supportContacts(q, content) } : null;
      return finish(q, profile, pts, { result, safety });
    });
    res.json(out);
  });

  return r;
}
