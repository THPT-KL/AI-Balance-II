// Đánh giá nhiệm vụ từ DỮ LIỆU THẬT trong database (không tin con số do giao diện gửi lên).
import { dayOfSql } from './time.js';
import { awardFixed } from './points.js';

const ratio = (cur, target) => (target > 0 ? Math.min(cur / target, 1) : 1);

// Trả về danh sách "phần" của điều kiện, ví dụ [{key:'count', current:2, target:3}, {key:'days', ...}]
async function computeParts(q, ctx, profileId, criteria, since) {
  const tz = ctx.config.timezone;
  const days = (col) => `COUNT(DISTINCT ${dayOfSql(col, tz)})`;

  switch (criteria.type) {
    case 'checkins': {
      const { rows } = await q.query(
        `SELECT COUNT(*) AS n, ${days('created_at')} AS d FROM mood_entries WHERE profile_id = $1 AND created_at >= $2`,
        [profileId, since]);
      return withDays(rows[0], criteria);
    }
    case 'pauses': {
      const { rows } = await q.query(
        `SELECT COUNT(*) AS n, ${days('finished_at')} AS d FROM pause_sessions
          WHERE profile_id = $1 AND status = 'completed' AND finished_at >= $2`, [profileId, since]);
      return withDays(rows[0], criteria);
    }
    case 'selfcare': {
      const { rows } = await q.query(
        `SELECT COUNT(*) AS n FROM self_care_actions WHERE profile_id = $1 AND created_at >= $2`, [profileId, since]);
      return [{ key: 'count', label: 'Hành động', current: rows[0].n, target: criteria.count }];
    }
    case 'delay': {
      const { rows } = await q.query(
        `SELECT COUNT(*) AS n FROM delay_challenges WHERE profile_id = $1 AND status = 'completed' AND completed_at >= $2`,
        [profileId, since]);
      return [{ key: 'count', label: 'Thử thách', current: rows[0].n, target: criteria.count }];
    }
    case 'scenarios': {
      const { rows } = await q.query(
        `SELECT COUNT(DISTINCT scenario_id) AS n FROM scenario_attempts WHERE profile_id = $1 AND correct AND created_at >= $2`,
        [profileId, since]);
      return [{ key: 'count', label: 'Tình huống đúng', current: rows[0].n, target: criteria.count }];
    }
    case 'scenario_colors': {
      const { rows } = await q.query(
        `SELECT DISTINCT scenario_id FROM scenario_attempts WHERE profile_id = $1 AND correct AND created_at >= $2`,
        [profileId, since]);
      const lightOf = new Map(ctx.content.scenarios.scenarios.map((s) => [s.id, s.light]));
      const tally = { green: 0, yellow: 0, red: 0 };
      for (const r of rows) if (lightOf.has(r.scenario_id)) tally[lightOf.get(r.scenario_id)]++;
      const names = { green: 'Đèn xanh', yellow: 'Đèn vàng', red: 'Đèn đỏ' };
      return Object.keys(tally).map((k) => ({ key: k, label: names[k], current: tally[k], target: criteria.perColor }));
    }
    case 'ai_checks': {
      const { rows } = await q.query(
        `SELECT COUNT(*) AS n, ${days('created_at')} AS d FROM ai_check_logs WHERE profile_id = $1 AND created_at >= $2`,
        [profileId, since]);
      return withDays(rows[0], criteria);
    }
    case 'connections': {
      const kinds = criteria.kindIn ?? null;
      const { rows } = await q.query(
        `SELECT COUNT(*) AS n, ${days('created_at')} AS d FROM real_connections
          WHERE profile_id = $1 AND created_at >= $2 AND ($3::text[] IS NULL OR kind = ANY($3::text[]))`,
        [profileId, since, kinds]);
      return withDays(rows[0], criteria);
    }
    case 'reflections': {
      const { rows } = await q.query(
        `SELECT COUNT(*) AS n FROM reflections WHERE profile_id = $1 AND topic = $2 AND created_at >= $3`,
        [profileId, criteria.topic, since]);
      return [{ key: 'count', label: 'Bản nhìn lại', current: rows[0].n, target: criteria.count }];
    }
    case 'activities': {
      const { rows } = await q.query(
        `SELECT COUNT(*) AS n FROM activity_participations WHERE profile_id = $1 AND created_at >= $2`, [profileId, since]);
      return [{ key: 'count', label: 'Hoạt động', current: rows[0].n, target: criteria.count }];
    }
    default:
      return [{ key: 'count', label: 'Tiến độ', current: 0, target: 1 }];
  }
}

function withDays(row, criteria) {
  const parts = [{ key: 'count', label: 'Số lần', current: row.n, target: criteria.count }];
  if (criteria.distinctDays) parts.push({ key: 'days', label: 'Số ngày khác nhau', current: row.d, target: criteria.distinctDays });
  return parts;
}

export function summarize(parts) {
  const percent = Math.round((parts.reduce((s, p) => s + ratio(p.current, p.target), 0) / parts.length) * 100);
  const done = parts.every((p) => p.current >= p.target);
  return { percent, done };
}

// Danh sách nhiệm vụ kèm trạng thái của một hồ sơ.
export async function listMissionsFor(q, ctx, profile) {
  const { rows: missions } = await q.query(`SELECT * FROM missions WHERE active ORDER BY sort_order, id`);
  const { rows: progress } = await q.query(
    `SELECT mission_id, accepted_at, completed_at FROM mission_progress WHERE profile_id = $1`, [profile.id]);
  const byId = new Map(progress.map((p) => [p.mission_id, p]));
  const out = [];
  for (const m of missions) {
    const p = byId.get(m.id);
    let state = 'available';
    let parts = null;
    let summary = { percent: 0, done: false };
    if (p) {
      state = p.completed_at ? 'completed' : 'in_progress';
      parts = await computeParts(q, ctx, profile.id, m.criteria, p.accepted_at);
      summary = state === 'completed' ? { percent: 100, done: true } : summarize(parts);
    }
    out.push({
      id: m.id, group: m.group_key, title: m.title, goal: m.goal, content: m.content, instructions: m.instructions,
      points: m.points, feedback: state === 'completed' ? m.feedback : null, week: m.week,
      state, parts, percent: summary.percent, acceptedAt: p?.accepted_at ?? null, completedAt: p?.completed_at ?? null,
    });
  }
  return out;
}

// Gọi sau mỗi hoạt động: nếu nhiệm vụ đã nhận đủ điều kiện thì ghi hoàn thành và cộng điểm (một lần duy nhất).
export async function evaluateMissions(q, ctx, profile) {
  const { rows } = await q.query(
    `SELECT m.*, mp.accepted_at FROM mission_progress mp JOIN missions m ON m.id = mp.mission_id
      WHERE mp.profile_id = $1 AND mp.completed_at IS NULL AND m.active`, [profile.id]);
  const completed = [];
  for (const m of rows) {
    const parts = await computeParts(q, ctx, profile.id, m.criteria, m.accepted_at);
    if (!summarize(parts).done) continue;
    const upd = await q.query(
      `UPDATE mission_progress SET completed_at = now()
        WHERE profile_id = $1 AND mission_id = $2 AND completed_at IS NULL RETURNING mission_id`,
      [profile.id, m.id]);
    if (!upd.rows.length) continue;
    await awardFixed(q, ctx, profile, { group: 'mission', reasonKey: 'mission', ref: m.id, points: m.points });
    completed.push({ id: m.id, title: m.title, points: m.points, feedback: m.feedback });
  }
  return completed;
}
