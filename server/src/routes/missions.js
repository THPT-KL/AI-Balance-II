import express from 'express';
import { requireProfile } from '../middleware/auth.js';
import { listMissionsFor } from '../services/missions.js';
import { notFound } from '../utils/errors.js';

export function missionRoutes(ctx) {
  const { db, content } = ctx;
  const r = express.Router();
  r.use('/missions', requireProfile);

  r.get('/missions', async (req, res) => {
    const missions = await listMissionsFor(db, ctx, req.profile);
    const days = Math.floor((Date.now() - new Date(req.profile.created_at).getTime()) / 86_400_000);
    res.json({
      groups: content.missions.groups,
      missions,
      suggestedWeek: Math.min(4, Math.floor(days / 7) + 1),
      note: 'Chỉ những hoạt động bạn thực hiện SAU khi nhận nhiệm vụ mới được tính. Nhiệm vụ nào cũng có thể nhận bất cứ lúc nào, không có hạn chót.',
    });
  });

  r.post('/missions/:id/accept', async (req, res) => {
    const m = await db.query('SELECT id FROM missions WHERE id = $1 AND active', [req.params.id]);
    if (!m.rows[0]) throw notFound('Không tìm thấy nhiệm vụ này.');
    await db.query(
      `INSERT INTO mission_progress (profile_id, mission_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [req.profile.id, req.params.id]);
    const all = await listMissionsFor(db, ctx, req.profile);
    res.json({ mission: all.find((x) => x.id === req.params.id) });
  });

  // Bỏ nhiệm vụ chưa hoàn thành (để nhận lại và tính từ đầu).
  r.post('/missions/:id/leave', async (req, res) => {
    await db.query(
      `DELETE FROM mission_progress WHERE profile_id = $1 AND mission_id = $2 AND completed_at IS NULL`,
      [req.profile.id, req.params.id]);
    res.json({ ok: true });
  });

  return r;
}
