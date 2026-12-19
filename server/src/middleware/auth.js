import { randomToken, sha256 } from '../utils/crypto.js';
import { forbidden, unauthorized } from '../utils/errors.js';

export const PROFILE_COOKIE = 'ab_session';
export const ADMIN_COOKIE = 'ab_admin';

export async function createSession(q, type, subjectId, ttlMs) {
  const token = randomToken(32);
  await q.query(
    `INSERT INTO sessions (token_hash, subject_type, subject_id, expires_at)
     VALUES ($1, $2, $3, now() + ($4 || ' milliseconds')::interval)`,
    [sha256(token), type, String(subjectId), String(ttlMs)],
  );
  return token;
}

export function setSessionCookie(req, res, config, name, token, maxAgeMs, strict = false) {
  const secure = config.cookieSecure === 'true' ? true : config.cookieSecure === 'false' ? false : req.secure;
  res.cookie(name, token, {
    httpOnly: true,            // JavaScript trên trang không đọc được cookie => giảm rủi ro XSS đánh cắp phiên
    sameSite: strict ? 'strict' : 'lax',
    secure,
    maxAge: maxAgeMs,
    path: '/',
  });
}

export function clearSessionCookie(res, name) {
  res.clearCookie(name, { path: '/' });
}

// Gắn req.profile / req.admin nếu cookie hợp lệ.
export function loadSession(db) {
  return async (req, _res, next) => {
    req.profile = null;
    req.admin = null;
    // Token lấy từ header (khi giao diện ở tên miền khác máy chủ, ví dụ GitHub Pages + Supabase) hoặc từ cookie (cùng tên miền).
    const pTok = req.get('x-ab-session') || req.cookies?.[PROFILE_COOKIE];
    const aTok = req.get('x-ab-admin') || req.cookies?.[ADMIN_COOKIE];
    req.profileToken = pTok || null;
    req.adminToken = aTok || null;
    if (pTok) {
      const { rows } = await db.query(
        `SELECT p.id, p.display_name, p.class_id, p.role, p.created_at, p.last_seen_at
           FROM sessions s JOIN profiles p ON p.id::text = s.subject_id
          WHERE s.token_hash = $1 AND s.subject_type = 'profile' AND s.expires_at > now()`,
        [sha256(pTok)],
      );
      if (rows[0]) {
        const p = rows[0];
        p.managedClassIds = [];
        if (p.role === 'manager') {
          const m = await db.query('SELECT class_id FROM manager_classes WHERE profile_id = $1', [p.id]);
          p.managedClassIds = m.rows.map((r) => r.class_id);
        }
        req.profile = p;
        if (Date.now() - new Date(p.last_seen_at).getTime() > 3600_000) {
          await db.query('UPDATE profiles SET last_seen_at = now() WHERE id = $1', [p.id]);
        }
      }
    }
    if (aTok) {
      const { rows } = await db.query(
        `SELECT a.id, a.username FROM sessions s JOIN admin_accounts a ON a.id::text = s.subject_id
          WHERE s.token_hash = $1 AND s.subject_type = 'admin' AND s.expires_at > now()`,
        [sha256(aTok)],
      );
      if (rows[0]) req.admin = rows[0];
    }
    next();
  };
}

export const requireProfile = (req, _res, next) => (req.profile ? next() : next(unauthorized()));
export const requireAdmin = (req, _res, next) => (req.admin ? next() : next(unauthorized('Cần đăng nhập quản trị.')));

// Học sinh quản lý hoạt động lớp, hoặc admin.
export function canManageClass(req, classId) {
  if (req.admin) return true;
  return Boolean(req.profile && req.profile.role === 'manager' && req.profile.managedClassIds.includes(classId));
}
export const assertCanManageClass = (req, classId) => {
  if (!canManageClass(req, classId)) throw forbidden('Bạn không quản lý hoạt động của lớp này.');
};
