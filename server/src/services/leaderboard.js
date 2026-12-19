import { startOfMonthSql, startOfWeekSql } from './time.js';

const SINCE = {
  week: (tz) => startOfWeekSql(tz),
  month: (tz) => startOfMonthSql(tz),
  all: () => `'-infinity'::timestamptz`,
};

export const PERIODS = Object.keys(SINCE);

// Điểm lớp = tổng điểm các thành viên, mỗi thành viên bị chặn trần theo kỳ thống kê
// => một vài bạn hoạt động rất nhiều không thể "kéo" cả lớp.
export async function computeLeaderboard(q, ctx, period) {
  const tz = ctx.config.timezone;
  const cap = ctx.content.points.classCapPerMember[period];
  const { rows } = await q.query(
    `WITH per_member AS (
        SELECT class_id, profile_id, LEAST(SUM(points), $1::int)::int AS pts
          FROM points_ledger
         WHERE created_at >= ${SINCE[period](tz)}
         GROUP BY class_id, profile_id
     ), per_class AS (
        SELECT class_id, SUM(pts)::int AS score, COUNT(*)::int AS active_members FROM per_member GROUP BY class_id
     )
     SELECT c.id AS class_id, c.name, c.grade,
            COALESCE(pc.score, 0) AS score,
            COALESCE(pc.active_members, 0) AS active_members,
            (SELECT COUNT(*) FROM profiles p WHERE p.class_id = c.id)::int AS members
       FROM classes c LEFT JOIN per_class pc ON pc.class_id = c.id
      WHERE c.active
      ORDER BY score DESC, c.grade DESC, c.id`,
    [cap],
  );
  // Xếp hạng kiểu "đồng hạng": cùng điểm thì cùng thứ hạng.
  let lastScore = null; let lastRank = 0;
  rows.forEach((r, i) => {
    if (r.score !== lastScore) { lastRank = i + 1; lastScore = r.score; }
    r.rank = lastRank;
  });
  return rows;
}
