import express from 'express';
import { requireProfile } from '../middleware/auth.js';
import { computeLeaderboard, PERIODS } from '../services/leaderboard.js';
import { badRequest } from '../utils/errors.js';

const PERIOD_LABEL = { week: 'Tuần này (từ thứ Hai)', month: 'Tháng này', all: 'Từ đầu năm học đến nay' };

export function leaderboardRoutes(ctx) {
  const r = express.Router();
  r.get('/leaderboard', requireProfile, async (req, res) => {
    const period = String(req.query.period ?? 'week');
    if (!PERIODS.includes(period)) throw badRequest('Kỳ thống kê không hợp lệ.');
    const board = await computeLeaderboard(ctx.db, ctx, period);
    const view = (b) => ({
      rank: b.rank, classId: b.class_id, className: b.name, score: b.score, activeMembers: b.active_members, members: b.members,
    });
    // Chỉ hiển thị 10 lớp đầu có điểm, cộng thêm hàng của lớp mình (kể cả khi chưa có điểm) để không ai bị "bêu tên cuối bảng".
    const top = board.filter((b) => b.score > 0).slice(0, 10).map(view);
    const mine = board.find((b) => b.class_id === req.profile.class_id);
    res.json({
      period, periodLabel: PERIOD_LABEL[period], capPerMember: ctx.content.points.classCapPerMember[period],
      top, mine: mine ? view(mine) : null,
      criteria: ctx.content.points.explain,
      rules: Object.values(ctx.content.points.practice).map((p) => ({ points: p.points, label: p.label })),
    });
  });
  return r;
}
