// Nạp dữ liệu ban đầu (chạy nhiều lần vẫn an toàn: chỉ thêm cái còn thiếu, không ghi đè chỉnh sửa của quản trị viên).
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { hashPassword } from '../utils/crypto.js';
import { loadContent } from '../services/content.js';

const OPEN_QUESTIONS = [
  { id: 'q-p30-p31', resolved: false, title: 'P.30 và P.31 không xuất hiện trên sơ đồ trường 2025–2026', detail: 'Chưa biết các phòng này có tồn tại hay không. Hệ thống không tự tạo phòng học. Nếu có, hãy bổ sung ở mục dữ liệu bản đồ.' },
  { id: 'q-floors', resolved: false, title: 'Tầng của các phòng được suy ra từ nhãn Trệt/Lầu ở cuối mỗi hàng phòng', detail: 'Dãy A: hàng trên là Lầu, hàng dưới là Trệt. Dãy B: hàng trên là Trệt, hàng dưới là Lầu. Dãy C: ba hàng là Trệt, Lầu 1, Lầu 2. Cần xác nhận lại.' },
  { id: 'q-abbrev', resolved: false, title: 'Chữ viết tắt "TL" trong "P. Tư vấn TL"', detail: 'Hệ thống giữ nguyên cách viết trong sơ đồ và chưa mở rộng nghĩa.' },
  { id: 'q-stage', resolved: false, title: 'Nhãn "Sân Khấu" trong ảnh sơ đồ hơi mờ', detail: 'Cần xác nhận lại tên khu vực này.' },
  { id: 'q-positions', resolved: false, title: 'Vị trí và kích thước các khu vực là đo tương đối từ ảnh', detail: 'Bản đồ thể hiện quan hệ vị trí, không phải số đo thật.' },
];

export async function seedAll(db, config, log = console.log) {
  const content = loadContent();

  await db.tx(async (q) => {
    await q.query(
      `INSERT INTO school_years (id, label, is_current) VALUES ($1, $2, true) ON CONFLICT DO NOTHING`,
      [config.schoolYear, `Năm học ${config.schoolYear.replace('-', '–')}`]);

    // 34 lớp theo sơ đồ: khối 12 (12A1-12A11), khối 11 (11A1-11A12), khối 10 (10A1-10A11)
    const classes = [];
    for (let i = 1; i <= 11; i++) classes.push([`12A${i}`, 12]);
    for (let i = 1; i <= 12; i++) classes.push([`11A${i}`, 11]);
    for (let i = 1; i <= 11; i++) classes.push([`10A${i}`, 10]);
    for (const [id, grade] of classes) {
      await q.query('INSERT INTO classes (id, grade, name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [id, grade, `Lớp ${id}`]);
    }

    for (const a of content.map.areas) {
      await q.query(
        `INSERT INTO map_areas (id, name, short_label, kind, building, floor_label, floor_status, x, y, w, h,
                                position_status, description, needs_review, review_note, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) ON CONFLICT DO NOTHING`,
        [a.id, a.name, a.short_label ?? null, a.kind, a.building ?? null, a.floor_label ?? null, a.floor_status ?? 'none',
          a.x, a.y, a.w, a.h, a.position_status ?? 'approximate', a.description ?? null, a.needs_review ?? false,
          a.review_note ?? null, a.sort_order]);
    }
    for (const f of content.map.features) {
      await q.query(
        `INSERT INTO area_features (area_id, feature_key, title, description) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
        [f.area_id, f.feature_key, f.title, f.description]);
    }
    // Phòng ↔ lớp CHỈ lấy từ nhãn ghi trên sơ đồ năm học 2025–2026.
    const ry = content.map.roomClass;
    for (const [areaId, classId] of Object.entries(ry.map)) {
      await q.query(
        `INSERT INTO room_assignments (school_year_id, area_id, class_id, source) VALUES ($1,$2,$3,'so-do-truong-2025-2026')
         ON CONFLICT DO NOTHING`, [ry.schoolYear, areaId, classId]);
    }

    let order = 0;
    for (const m of content.missions.missions) {
      await q.query(
        `INSERT INTO missions (id, group_key, title, goal, content, instructions, criteria, points, feedback, week, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING`,
        [m.id, m.group_key, m.title, m.goal, m.content, m.instructions, JSON.stringify(m.criteria), m.points, m.feedback, m.week ?? null, order++]);
    }

    await q.query(`INSERT INTO settings (key, value) VALUES ('open_questions', $1) ON CONFLICT DO NOTHING`, [JSON.stringify(OPEN_QUESTIONS)]);
  });

  // ----- Tài khoản quản trị -----
  const { rows } = await db.query('SELECT COUNT(*) AS n FROM admin_accounts');
  if (rows[0].n === 0) {
    if (config.adminUsername && config.adminPassword) {
      if (config.adminPassword.length < 10) throw new Error('ADMIN_PASSWORD cần ít nhất 10 ký tự.');
      await db.query('INSERT INTO admin_accounts (username, password_hash) VALUES ($1, $2)', [config.adminUsername, hashPassword(config.adminPassword)]);
      log(`[admin] Đã tạo tài khoản quản trị "${config.adminUsername}" từ file .env.`);
    } else if (!config.isProd) {
      const pwd = crypto.randomBytes(9).toString('base64url');
      await db.query('INSERT INTO admin_accounts (username, password_hash) VALUES ($1, $2)', ['admin', hashPassword(pwd)]);
      log('────────────────────────────────────────────────────────');
      log('[admin] Môi trường thử nghiệm: đã tạo tài khoản quản trị tạm.');
      log(`        Tên đăng nhập: admin`);
      log(`        Mật khẩu     : ${pwd}`);
      log('        (Chỉ hiện một lần. Hãy đặt ADMIN_USERNAME và ADMIN_PASSWORD trong file .env để dùng mật khẩu của riêng bạn.)');
      log('────────────────────────────────────────────────────────');
    } else {
      log('[admin] CHƯA có tài khoản quản trị. Hãy đặt ADMIN_USERNAME và ADMIN_PASSWORD trong biến môi trường rồi khởi động lại.');
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { config } = await import('../config.js');
  const { createDb } = await import('./index.js');
  const { runMigrations } = await import('./migrate.js');
  const db = await createDb(config);
  await runMigrations(db);
  await seedAll(db, config);
  console.log('Đã nạp dữ liệu ban đầu.');
  await db.close();
}
