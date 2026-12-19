// Ghi điểm vào sổ cái. CHỈ server gọi các hàm này, giao diện không có cách nào tự cộng điểm.
import { localDaySql, localWeekKeySql } from './time.js';

async function insertLedger(q, { profileId, classId, points, reasonKey, ref, group, day }) {
  const res = await q.query(
    `INSERT INTO points_ledger (profile_id, class_id, points, reason_key, ref, group_key, day)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (profile_id, reason_key, ref) DO NOTHING
     RETURNING id`,
    [profileId, classId, points, reasonKey, ref, group, day],
  );
  return res.rows.length > 0;
}

async function today(q, tz) {
  const { rows } = await q.query(`SELECT ${localDaySql(tz)}::text AS d, ${localWeekKeySql(tz)} AS w`);
  return rows[0];
}

// Điểm cho hoạt động luyện tập: có giới hạn mỗi ngày để chống bấm lặp lại.
export async function awardPractice(q, ctx, profile, kind, detail = '') {
  const rule = ctx.content.points.practice[kind];
  if (!rule) return 0;
  const tz = ctx.config.timezone;
  const { d, w } = await today(q, tz);

  let ref;
  switch (kind) {
    case 'self_care': ref = `${d}:${detail}`; break;
    case 'scenario': ref = String(detail); break;
    case 'reflection': ref = w; break;
    default: ref = d; // checkin, pause, delay, ai_check, connection: 1 lần mỗi ngày
  }

  if (rule.maxPerDay) {
    const { rows } = await q.query(
      `SELECT COUNT(*) AS n FROM points_ledger WHERE profile_id = $1 AND reason_key = $2 AND day = $3`,
      [profile.id, kind, d],
    );
    if (rows[0].n >= rule.maxPerDay) return 0;
  }

  const cap = ctx.content.points.dailyPracticeCap;
  const { rows: sumRows } = await q.query(
    `SELECT COALESCE(SUM(points), 0) AS total FROM points_ledger
      WHERE profile_id = $1 AND group_key = 'practice' AND day = $2`,
    [profile.id, d],
  );
  const room = cap - sumRows[0].total;
  const pts = Math.min(rule.points, room);
  if (pts <= 0) return 0;

  const inserted = await insertLedger(q, {
    profileId: profile.id, classId: profile.class_id, points: pts,
    reasonKey: kind, ref, group: 'practice', day: d,
  });
  return inserted ? pts : 0;
}

export async function awardFixed(q, ctx, profile, { group, reasonKey, ref, points }) {
  if (points <= 0) return 0;
  const { d } = await today(q, ctx.config.timezone);
  const inserted = await insertLedger(q, {
    profileId: profile.id, classId: profile.class_id, points, reasonKey, ref: String(ref), group, day: d,
  });
  return inserted ? points : 0;
}
