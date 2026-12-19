import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { joinStudent, loginAdmin, profileIdByName, startTestApp } from './helpers.js';

let app;
before(async () => { app = await startTestApp(); });
after(async () => { await app.close(); });

describe('Hồ sơ và đăng nhập', () => {
  it('tạo hồ sơ, nhận mã khôi phục và giữ phiên bằng cookie httpOnly', async () => {
    const c = app.makeClient();
    const res = await c.post('/api/auth/join', { displayName: '  Lan   Anh ', classId: '11A3' });
    assert.equal(res.status, 201);
    assert.match(res.json.recoveryCode, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
    assert.equal(res.json.profile.displayName, 'Lan Anh');
    assert.ok(res.headers.getSetCookie().some((s) => /ab_session=.*HttpOnly/i.test(s) && /SameSite=Lax/i.test(s)));
    const s = await c.get('/api/session');
    assert.equal(s.json.profile.classId, '11A3');
    // Mã khôi phục không lưu dạng rõ trong database
    const { rows } = await app.db.query('SELECT recovery_hash FROM profiles');
    assert.ok(rows.every((r) => !r.recovery_hash.includes(res.json.recoveryCode.replace(/-/g, ''))));
  });

  it('từ chối tên và lớp không hợp lệ', async () => {
    const c = app.makeClient();
    assert.equal((await c.post('/api/auth/join', { displayName: 'A', classId: '12A1' })).status, 400);
    assert.equal((await c.post('/api/auth/join', { displayName: '<script>alert(1)</script>', classId: '12A1' })).status, 400);
    assert.equal((await c.post('/api/auth/join', { displayName: 'Bình An', classId: '12A99' })).status, 400);
    assert.equal((await c.post('/api/auth/join', { displayName: 'Bình An', classId: '9A1' })).status, 400);
  });

  it('khôi phục hồ sơ bằng mã trên thiết bị khác, mã sai bị từ chối', async () => {
    const { recoveryCode } = await joinStudent(app, 'Hải Đăng', '10A2');
    const other = app.makeClient();
    assert.equal((await other.post('/api/auth/recover', { code: 'AAAA-BBBB-CCCC-DDDD' })).status, 401);
    const ok = await other.post('/api/auth/recover', { code: recoveryCode.toLowerCase().replace(/-/g, ' ') });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.profile.displayName, 'Hải Đăng');
    assert.equal((await other.get('/api/session')).json.profile.classId, '10A2');
  });

  it('đổi mã khôi phục làm mã cũ vô hiệu và đăng xuất thiết bị khác', async () => {
    const { c, recoveryCode } = await joinStudent(app, 'Thu Hà', '12A4');
    const device2 = app.makeClient();
    await device2.post('/api/auth/recover', { code: recoveryCode });
    const rot = await c.post('/api/me/recovery-code');
    assert.equal(rot.status, 200);
    assert.notEqual(rot.json.recoveryCode, recoveryCode);
    assert.equal((await device2.get('/api/session')).json.profile, null);
    assert.equal((await c.get('/api/session')).json.profile.displayName, 'Thu Hà');
    assert.equal((await app.makeClient().post('/api/auth/recover', { code: recoveryCode })).status, 401);
  });

  it('yêu cầu ghi dữ liệu thiếu header chống CSRF bị chặn', async () => {
    const res = await fetch(app.base + '/api/auth/join', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ displayName: 'Kẻ Lạ', classId: '12A1' }),
    });
    assert.equal(res.status, 403);
  });

  it('mã tham gia (nếu bật) được kiểm tra ở máy chủ', async () => {
    const guarded = await startTestApp({ joinCode: 'LOP-12345' });
    try {
      const c = guarded.makeClient();
      assert.equal((await c.get('/api/public/config')).json.joinCodeRequired, true);
      assert.equal((await c.post('/api/auth/join', { displayName: 'Bạn Mới', classId: '12A1' })).status, 403);
      assert.equal((await c.post('/api/auth/join', { displayName: 'Bạn Mới', classId: '12A1', joinCode: 'sai' })).status, 403);
      assert.equal((await c.post('/api/auth/join', { displayName: 'Bạn Mới', classId: '12A1', joinCode: 'LOP-12345' })).status, 201);
    } finally { await guarded.close(); }
  });

  it('API riêng tư yêu cầu đăng nhập', async () => {
    const c = app.makeClient();
    for (const p of ['/api/map', '/api/missions', '/api/journal/summary', '/api/practice/checkin/history', '/api/leaderboard', '/api/activities']) {
      assert.equal((await c.get(p)).status, 401, p);
    }
  });
});

describe('Bản đồ trường', () => {
  it('có đúng 34 phòng học, gắn với 34 lớp theo sơ đồ 2025–2026, không có P.30 và P.31', async () => {
    const { c } = await joinStudent(app, 'Bản Đồ', '12A1');
    const m = (await c.get('/api/map')).json;
    const rooms = m.areas.filter((a) => a.kind === 'classroom');
    assert.equal(rooms.length, 34);
    assert.ok(rooms.every((r) => r.class), 'mọi phòng học đều có lớp theo sơ đồ');
    assert.equal(new Set(rooms.map((r) => r.class.id)).size, 34);
    assert.ok(!m.areas.some((a) => a.id === 'P30' || a.id === 'P31'));
    const byId = Object.fromEntries(rooms.map((r) => [r.id, r.class.id]));
    assert.equal(byId.P1, '12A1'); assert.equal(byId.P6, '12A6'); assert.equal(byId.P23, '11A12');
    assert.equal(byId.P29, '10A6'); assert.equal(byId.P32, '10A7'); assert.equal(byId.P36, '10A11');
    assert.equal(m.schoolYear.id, '2025-2026');
  });

  it('dữ liệu bản đồ nhất quán: id duy nhất, tọa độ nằm trong khung, tầng chỉ là suy luận', async () => {
    const { c } = await joinStudent(app, 'Kiểm Tra', '12A2');
    const m = (await c.get('/api/map')).json;
    const ids = m.areas.map((a) => a.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const a of m.areas) {
      assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= m.canvas.width && a.y + a.h <= m.canvas.height, `${a.id} ngoài khung`);
      assert.ok(['none', 'confirmed', 'inferred', 'unknown'].includes(a.floorStatus));
    }
    assert.ok(m.areas.every((a) => a.floorStatus !== 'confirmed'), 'không được khẳng định tầng khi sơ đồ chưa xác nhận');
    const feats = m.areas.flatMap((a) => a.features.map((f) => f.key));
    for (const k of ['checkin', 'pause', 'traffic-light', 'real-connection', 'activities', 'leaderboard', 'missions', 'journal']) assert.ok(feats.includes(k), k);
  });
});

describe('Check-in cảm xúc', () => {
  it('lưu bản ghi, phản hồi theo quy tắc, cộng điểm một lần mỗi ngày', async () => {
    const { c } = await joinStudent(app, 'Cảm Xúc', '12A5');
    const body = { emotion: 'anxious', intensity: 8, cause: 'study', aiUrge: true, note: 'Mai kiểm tra' };
    const r1 = await c.post('/api/practice/checkin', body);
    assert.equal(r1.status, 201);
    assert.equal(r1.json.pointsAwarded, 2);
    assert.ok(r1.json.feedback.trace.includes('high-intensity'));
    assert.ok(r1.json.feedback.trace.includes('ai-urge'));
    assert.ok(r1.json.feedback.next.includes('pause'));
    assert.equal(r1.json.safety, null);
    const r2 = await c.post('/api/practice/checkin', body);
    assert.equal(r2.json.pointsAwarded, 0, 'check-in thứ hai trong ngày không thêm điểm');
    const h = await c.get('/api/practice/checkin/history');
    assert.equal(h.json.entries.length, 2);
  });

  it('từ chối dữ liệu sai và không cho giả mạo điểm từ giao diện', async () => {
    const { c } = await joinStudent(app, 'Dữ Liệu Sai', '12A5');
    assert.equal((await c.post('/api/practice/checkin', { emotion: 'x', intensity: 5, cause: 'study' })).status, 400);
    assert.equal((await c.post('/api/practice/checkin', { emotion: 'sad', intensity: 11, cause: 'study' })).status, 400);
    assert.equal((await c.post('/api/practice/checkin', { emotion: 'sad', intensity: 3.5, cause: 'study' })).status, 400);
    const ok = await c.post('/api/practice/checkin', { emotion: 'sad', intensity: 3, cause: 'study', points: 9999 });
    assert.equal(ok.json.pointsAwarded, 2, 'trường points do client gửi bị bỏ qua');
  });

  it('ghi chú có dấu hiệu nghiêm trọng hiển thị thông điệp an toàn, không chẩn đoán', async () => {
    const { c } = await joinStudent(app, 'An Toàn', '12A5');
    const r = await c.post('/api/practice/checkin', { emotion: 'sad', intensity: 9, cause: 'self', note: 'mình không muốn sống nữa' });
    assert.equal(r.status, 201);
    assert.ok(r.json.safety.message.length > 20);
    assert.ok(r.json.safety.contacts.includes('CHƯA CẬP NHẬT'));
    assert.ok(r.json.feedback.trace.includes('top-intensity'));
  });

  it('ghi chú chứa HTML được lưu nguyên dạng văn bản (giao diện sẽ thoát ký tự)', async () => {
    const { c } = await joinStudent(app, 'Xss Test', '12A6');
    await c.post('/api/practice/checkin', { emotion: 'calm', intensity: 2, cause: 'other', note: '<img src=x onerror=alert(1)>' });
    const h = await c.get('/api/practice/checkin/history');
    assert.equal(h.json.entries[0].note, '<img src=x onerror=alert(1)>');
    assert.ok(h.headers.get('content-type').includes('application/json'));
  });

  it('người khác không đọc hoặc xóa được check-in của mình', async () => {
    const a = await joinStudent(app, 'Bạn A', '11A1');
    const b = await joinStudent(app, 'Bạn B', '11A1');
    const made = await a.c.post('/api/practice/checkin', { emotion: 'sad', intensity: 5, cause: 'friends', note: 'riêng tư' });
    assert.equal(made.status, 201);
    const hb = await b.c.get('/api/practice/checkin/history');
    assert.equal(hb.json.entries.length, 0);
    const id = (await a.c.get('/api/practice/checkin/history')).json.entries[0].id;
    assert.equal((await b.c.del(`/api/practice/checkin/${id}`)).status, 404);
    assert.equal((await a.c.del(`/api/practice/checkin/${id}`)).status, 200);
  });
});

describe('Trạm dừng và thử thách chờ', () => {
  it('đồng hồ do máy chủ tính: kết thúc sớm bị từ chối, đủ 90 giây mới hoàn thành, không hoàn thành hai lần', async () => {
    const { c } = await joinStudent(app, 'Hít Thở', '12A7');
    const s = await c.post('/api/practice/pause/start');
    assert.equal(s.status, 201);
    const early = await c.post(`/api/practice/pause/${s.json.id}/finish`, {});
    assert.equal(early.status, 422);
    assert.ok(early.json.error.remainingSeconds > 80);
    await app.db.query(`UPDATE pause_sessions SET started_at = now() - interval '95 seconds' WHERE id = $1`, [s.json.id]);
    const done = await c.post(`/api/practice/pause/${s.json.id}/finish`, { reflection: 'calmer' });
    assert.equal(done.status, 200);
    assert.equal(done.json.pointsAwarded, 3);
    assert.equal((await c.post(`/api/practice/pause/${s.json.id}/finish`, {})).status, 409);
  });

  it('phiên để quá lâu không còn hiệu lực', async () => {
    const { c } = await joinStudent(app, 'Quên Phiên', '12A7');
    const s = await c.post('/api/practice/pause/start');
    await app.db.query(`UPDATE pause_sessions SET started_at = now() - interval '2 hours' WHERE id = $1`, [s.json.id]);
    const res = await c.post(`/api/practice/pause/${s.json.id}/finish`, {});
    assert.equal(res.status, 409);
    assert.equal(res.json.error.code, 'PAUSE_EXPIRED');
  });

  it('không thể hoàn thành phiên Trạm dừng của người khác', async () => {
    const a = await joinStudent(app, 'Chủ Phiên', '12A8');
    const b = await joinStudent(app, 'Người Lạ', '12A8');
    const s = await a.c.post('/api/practice/pause/start');
    await app.db.query(`UPDATE pause_sessions SET started_at = now() - interval '100 seconds' WHERE id = $1`, [s.json.id]);
    assert.equal((await b.c.post(`/api/practice/pause/${s.json.id}/finish`, {})).status, 404);
  });

  it('thử thách chờ 15 phút: chỉ hoàn thành khi đủ thời gian, ghi kết quả tự báo', async () => {
    const { c } = await joinStudent(app, 'Chờ Đợi', '12A8');
    const s = await c.post('/api/practice/delay/start');
    assert.equal(s.status, 201);
    assert.ok(s.json.active.remainingSeconds > 890);
    const again = await c.post('/api/practice/delay/start');
    assert.equal(again.json.active.id, s.json.active.id, 'không tạo thử thách thứ hai khi đang chạy');
    const early = await c.post(`/api/practice/delay/${s.json.active.id}/complete`, { outcome: 'no_need' });
    assert.equal(early.status, 422);
    await app.db.query(`UPDATE delay_challenges SET started_at = now() - interval '16 minutes' WHERE id = $1`, [s.json.active.id]);
    const done = await c.post(`/api/practice/delay/${s.json.active.id}/complete`, { outcome: 'asked_differently' });
    assert.equal(done.status, 200);
    assert.equal(done.json.pointsAwarded, 4);
  });

  it('hành động xoa dịu: bấm lặp lại trong ngày không tăng điểm, tối đa 2 điểm mỗi ngày', async () => {
    const { c } = await joinStudent(app, 'Xoa Dịu', '12A9');
    const a1 = await c.post('/api/practice/self-care', { actionKey: 'water' });
    const a2 = await c.post('/api/practice/self-care', { actionKey: 'water' });
    const a3 = await c.post('/api/practice/self-care', { actionKey: 'walk' });
    const a4 = await c.post('/api/practice/self-care', { actionKey: 'music' });
    assert.equal(a1.json.pointsAwarded, 1); assert.equal(a2.json.pointsAwarded, 0); assert.equal(a2.json.alreadyToday, true);
    assert.equal(a3.json.pointsAwarded, 1); assert.equal(a4.json.pointsAwarded, 0, 'vượt giới hạn 2 lần mỗi ngày');
    assert.equal((await c.post('/api/practice/self-care', { actionKey: 'khong-co' })).status, 400);
  });
});

describe('Đèn giao thông AI', () => {
  it('danh sách tình huống không lộ đáp án, trả lời đúng được điểm một lần', async () => {
    const { c } = await joinStudent(app, 'Đèn Xanh', '11A2');
    const list = await c.get('/api/practice/scenarios');
    assert.ok(list.json.scenarios.length >= 15);
    assert.ok(list.json.scenarios.every((s) => !('light' in s) && !('explanation' in s) && !('correctLight' in s)));
    const wrong = await c.post('/api/practice/scenarios/s01/answer', { light: 'red' });
    assert.equal(wrong.json.correct, false); assert.equal(wrong.json.pointsAwarded, 0);
    assert.ok(wrong.json.explanation.length > 20);
    const right = await c.post('/api/practice/scenarios/s01/answer', { light: 'green' });
    assert.equal(right.json.correct, true); assert.equal(right.json.pointsAwarded, 1);
    const again = await c.post('/api/practice/scenarios/s01/answer', { light: 'green' });
    assert.equal(again.json.pointsAwarded, 0, 'mỗi tình huống chỉ tính điểm một lần');
    assert.equal((await c.post('/api/practice/scenarios/s01/answer', { light: 'blue' })).status, 400);
    assert.equal((await c.post('/api/practice/scenarios/zzz/answer', { light: 'red' })).status, 404);
  });

  it('tình huống an toàn kèm thông tin liên hệ hỗ trợ', async () => {
    const { c } = await joinStudent(app, 'Hỗ Trợ', '11A2');
    const r = await c.post('/api/practice/scenarios/s16/answer', { light: 'red' });
    assert.equal(r.json.correct, true);
    assert.ok(r.json.contacts.length > 10);
  });

  it('công cụ kiểm tra trước khi hỏi AI chạy theo quy tắc và giải thích được', async () => {
    const { c } = await joinStudent(app, 'Kiểm Tra Trước', '11A3');
    const green = await c.post('/api/practice/ai-check', { purpose: 'learn', answers: {}, topic: 'phương trình bậc hai' });
    assert.equal(green.json.result.light, 'green');
    assert.ok(green.json.result.template.includes('{topic}'));
    const yellow = await c.post('/api/practice/ai-check', { purpose: 'learn', answers: { no_verify: true } });
    assert.equal(yellow.json.result.light, 'yellow');
    assert.ok(yellow.json.result.trace.some((t) => t.id === 'e-noverify-green'));
    const red = await c.post('/api/practice/ai-check', { purpose: 'plan', answers: { submit_as_mine: true } });
    assert.equal(red.json.result.light, 'red');
    assert.equal(red.json.result.template, '');
    const feelings = await c.post('/api/practice/ai-check', { purpose: 'feelings', answers: {} });
    assert.equal(feelings.json.result.light, 'red');
    const facts = await c.post('/api/practice/ai-check', { purpose: 'facts', answers: { no_verify: true } });
    assert.equal(facts.json.result.light, 'red');
    const decision = await c.post('/api/practice/ai-check', { purpose: 'decision', answers: { intense: true } });
    assert.equal(decision.json.result.light, 'red');
    assert.equal((await c.post('/api/practice/ai-check', { purpose: 'khong-co', answers: {} })).status, 400);
  });

  it('chủ đề người dùng gõ không bị lưu; ý nghĩ làm hại bản thân dẫn đến thông điệp an toàn', async () => {
    const { c } = await joinStudent(app, 'Riêng Tư', '11A3');
    const r = await c.post('/api/practice/ai-check', { purpose: 'learn', answers: {}, topic: 'mình muốn tự tử' });
    assert.equal(r.json.result.light, 'red');
    assert.ok(r.json.safety.message);
    const dump = JSON.stringify((await app.db.query('SELECT * FROM ai_check_logs')).rows);
    assert.ok(!dump.includes('tự tử'));
  });
});

describe('Nhiệm vụ và điểm', () => {
  it('chỉ tính hoạt động sau khi nhận nhiệm vụ và chỉ cộng điểm một lần', async () => {
    const { c } = await joinStudent(app, 'Nhiệm Vụ', '10A1');
    // Check-in trước khi nhận nhiệm vụ không được tính
    await c.post('/api/practice/checkin', { emotion: 'calm', intensity: 2, cause: 'other' });
    const accepted = await c.post('/api/missions/m-checkin-3/accept');
    assert.equal(accepted.json.mission.state, 'in_progress');
    assert.equal(accepted.json.mission.parts[0].current, 0);
    for (let i = 0; i < 3; i++) await c.post('/api/practice/checkin', { emotion: 'calm', intensity: 2, cause: 'other' });
    let list = (await c.get('/api/missions')).json.missions.find((m) => m.id === 'm-checkin-3');
    assert.equal(list.state, 'in_progress', 'đủ số lần nhưng mới trong 1 ngày nên chưa đủ');
    assert.equal(list.parts.find((p) => p.key === 'days').current, 1);
    // Giả lập một check-in từ hôm trước để đủ 2 ngày (lùi cả thời điểm nhận nhiệm vụ)
    await app.db.query(`UPDATE mission_progress SET accepted_at = now() - interval '3 days' WHERE profile_id = (SELECT id FROM profiles WHERE display_name = 'Nhiệm Vụ')`);
    await app.db.query(`UPDATE mood_entries SET created_at = now() - interval '1 day' WHERE id = (SELECT MAX(id) FROM mood_entries WHERE profile_id = (SELECT id FROM profiles WHERE display_name = 'Nhiệm Vụ'))`);
    const last = await c.post('/api/practice/checkin', { emotion: 'happy', intensity: 2, cause: 'other' });
    assert.equal(last.json.newlyCompleted.length, 1);
    assert.equal(last.json.newlyCompleted[0].id, 'm-checkin-3');
    list = (await c.get('/api/missions')).json.missions.find((m) => m.id === 'm-checkin-3');
    assert.equal(list.state, 'completed');
    const j = (await c.get('/api/journal/summary')).json;
    assert.equal(j.points.total, 2 + 10, 'điểm check-in một lần trong ngày + điểm nhiệm vụ');
    const again = await c.post('/api/practice/checkin', { emotion: 'calm', intensity: 2, cause: 'other' });
    assert.equal(again.json.newlyCompleted.length, 0);
  });

  it('nhiệm vụ đèn giao thông đếm các tình huống khác nhau đã trả lời đúng', async () => {
    const { c } = await joinStudent(app, 'Đèn Đủ Màu', '10A2');
    await c.post('/api/missions/m-lights-colors/accept');
    const picks = [['s01', 'green'], ['s02', 'green'], ['s08', 'yellow'], ['s09', 'yellow'], ['s15', 'red']];
    let last;
    for (const [id, light] of picks) last = await c.post(`/api/practice/scenarios/${id}/answer`, { light });
    assert.equal(last.json.newlyCompleted.length, 0, 'mới có 1 tình huống đỏ');
    last = await c.post('/api/practice/scenarios/s17/answer', { light: 'red' });
    assert.equal(last.json.newlyCompleted[0].id, 'm-lights-colors');
  });

  it('không thể nhận nhiệm vụ không tồn tại hoặc đã tắt', async () => {
    const { c } = await joinStudent(app, 'Nhận Sai', '10A2');
    assert.equal((await c.post('/api/missions/khong-co/accept')).status, 404);
    await app.db.query(`UPDATE missions SET active = false WHERE id = 'm-class-3'`);
    assert.equal((await c.post('/api/missions/m-class-3/accept')).status, 404);
    await app.db.query(`UPDATE missions SET active = true WHERE id = 'm-class-3'`);
  });

  it('điểm luyện tập tối đa 15 mỗi ngày', async () => {
    const { c } = await joinStudent(app, 'Trần Điểm', '10A3');
    let total = 0;
    total += (await c.post('/api/practice/checkin', { emotion: 'calm', intensity: 2, cause: 'other' })).json.pointsAwarded; // 2
    const s = await c.post('/api/practice/pause/start');
    await app.db.query(`UPDATE pause_sessions SET started_at = now() - interval '100 seconds' WHERE id = $1`, [s.json.id]);
    total += (await c.post(`/api/practice/pause/${s.json.id}/finish`, {})).json.pointsAwarded; // 3
    const ids = ['s01', 's02', 's03', 's04', 's05', 's06', 's07', 's08', 's09', 's10', 's11', 's12', 's13', 's14'];
    const lights = { s01: 'green', s02: 'green', s03: 'green', s04: 'green', s05: 'green', s06: 'green', s07: 'green', s08: 'yellow', s09: 'yellow', s10: 'yellow', s11: 'yellow', s12: 'yellow', s13: 'yellow', s14: 'yellow' };
    for (const id of ids) total += (await c.post(`/api/practice/scenarios/${id}/answer`, { light: lights[id] })).json.pointsAwarded;
    assert.equal(total, 15, 'tổng điểm luyện tập trong ngày bị chặn ở 15');
  });
});

describe('Lớp, hoạt động và bảng thành tích', () => {
  it('danh sách thành viên chỉ hiện cho lớp của mình, không có điểm hay dữ liệu cảm xúc', async () => {
    const a = await joinStudent(app, 'Lớp A1', '11A5');
    await joinStudent(app, 'Lớp A2', '11A5');
    const own = await a.c.get('/api/classes/11A5');
    assert.equal(own.status, 200);
    assert.deepEqual(own.json.members.map((m) => m.displayName).sort(), ['Lớp A1', 'Lớp A2']);
    assert.ok(!JSON.stringify(own.json).includes('intensity'));
    assert.equal(own.json.room.areaId, 'P16');
    const other = await a.c.get('/api/classes/11A6');
    assert.equal(other.status, 200);
    assert.equal(other.json.members, undefined, 'lớp khác không lộ danh sách thành viên');
    assert.equal(other.json.room.areaId, 'P17');
  });

  it('người quản lý hoạt động tạo hoạt động cho lớp mình và học sinh tham gia được cộng điểm', async () => {
    const mgr = await joinStudent(app, 'Cán Bộ', '12A10');
    const stu = await joinStudent(app, 'Học Sinh', '12A10');
    const outsider = await joinStudent(app, 'Lớp Khác', '12A11');
    // Học sinh thường không tạo được hoạt động
    const denied = await stu.c.post('/api/classes/12A10/activities', { title: 'Thử thách', description: '' });
    assert.equal(denied.status, 403);
    // Admin giao quyền quản lý
    const admin = await loginAdmin(app);
    const pid = await profileIdByName(app, 'Cán Bộ');
    assert.equal((await admin.patch(`/api/admin/profiles/${pid}`, { managedClassIds: ['12A10'] })).status, 200);
    assert.equal((await mgr.c.get('/api/session')).json.profile.role, 'manager');
    // Quản lý lớp khác không được phép
    assert.equal((await mgr.c.post('/api/classes/12A11/activities', { title: 'Lớp khác', description: '' })).status, 403);
    const made = await mgr.c.post('/api/classes/12A10/activities', { title: 'Một lời cảm ơn', description: 'Viết một lời cảm ơn', kind: 'task', points: 6, asksResponse: true });
    assert.equal(made.status, 201);
    const id = made.json.activity.id;
    assert.equal((await mgr.c.post('/api/classes/12A10/activities', { title: 'Quá điểm', description: '', points: 15 })).status, 400);

    const mine = await stu.c.get('/api/activities');
    assert.ok(mine.json.activities.some((a) => a.id === id));
    assert.ok(!(await outsider.c.get('/api/activities')).json.activities.some((a) => a.id === id));
    assert.equal((await outsider.c.post(`/api/activities/${id}/join`, { response: 'tôi không thuộc lớp' })).status, 404);
    assert.equal((await stu.c.post(`/api/activities/${id}/join`, {})).status, 400, 'hoạt động yêu cầu nội dung');
    const joined = await stu.c.post(`/api/activities/${id}/join`, { response: 'Cảm ơn các bạn đã giúp đỡ', shared: true });
    assert.equal(joined.status, 201); assert.equal(joined.json.pointsAwarded, 6);
    assert.equal((await stu.c.post(`/api/activities/${id}/join`, { response: 'lần hai' })).status, 409);

    const contrib = await mgr.c.get(`/api/activities/${id}/contributions`);
    assert.equal(contrib.json.contributions.length, 1);
    assert.equal((await outsider.c.get(`/api/activities/${id}/contributions`)).json.contributions.length, 0);
    const sid = await profileIdByName(app, 'Học Sinh');
    assert.equal((await stu.c.post(`/api/activities/${id}/contributions/${sid}/hide`)).status, 403);
    assert.equal((await mgr.c.post(`/api/activities/${id}/contributions/${sid}/hide`)).status, 200);
    assert.equal((await mgr.c.get(`/api/activities/${id}/contributions`)).json.contributions.length, 0);
    assert.equal((await mgr.c.post(`/api/activities/${id}/close`)).status, 200);
    assert.equal((await stu.c.get('/api/activities')).json.activities.length, 0);
  });

  it('bảng thành tích chặn trần điểm mỗi thành viên và không lộ thông tin cá nhân', async () => {
    const lb = await startTestApp();
    try {
      const rich = await joinStudent(lb, 'Siêu Chăm', '10A10');
      const p2 = await joinStudent(lb, 'Bạn Hai', '10A11');
      const p3 = await joinStudent(lb, 'Bạn Ba', '10A11');
      const pid = await profileIdByName(lb, 'Siêu Chăm');
      // Giả lập bạn rất nhiều điểm: 500 điểm trong lớp 10A10
      await lb.db.query(`INSERT INTO points_ledger (profile_id, class_id, points, reason_key, ref, group_key, day) VALUES ($1,'10A10',500,'x','1','mission',current_date)`, [pid]);
      for (const p of [p2, p3]) {
        const id = await profileIdByName(lb, p.profile.displayName);
        await lb.db.query(`INSERT INTO points_ledger (profile_id, class_id, points, reason_key, ref, group_key, day) VALUES ($1,'10A11',30,'x','1','mission',current_date)`, [id]);
      }
      const week = (await rich.c.get('/api/leaderboard?period=week')).json;
      const a = week.top.find((t) => t.classId === '10A10'); const b = week.top.find((t) => t.classId === '10A11');
      assert.equal(a.score, 40, 'điểm của một thành viên bị chặn ở 40 mỗi tuần');
      assert.equal(b.score, 60);
      assert.equal(week.top[0].classId, '10A11', 'lớp có nhiều bạn cùng tham gia xếp trên');
      assert.ok(!JSON.stringify(week).includes('Siêu Chăm'));
      assert.ok(week.criteria.length >= 3);
      assert.equal((await rich.c.get('/api/leaderboard?period=forever')).status, 400);
      const mine = (await p2.c.get('/api/leaderboard')).json.mine;
      assert.equal(mine.classId, '10A11'); assert.equal(mine.activeMembers, 2);
    } finally { await lb.close(); }
  });
});

describe('Nhật ký và quyền riêng tư dữ liệu', () => {
  it('ghi kết nối thật, nhìn lại, xuất CSV an toàn và xóa từng bản ghi', async () => {
    const { c } = await joinStudent(app, 'Nhật Ký', '10A4');
    const c1 = await c.post('/api/journal/connections', { kind: 'friend', text: '=HYPERLINK("http://evil","x")' });
    assert.equal(c1.status, 201); assert.equal(c1.json.pointsAwarded, 2);
    assert.equal((await c.post('/api/journal/connections', { kind: 'friend', text: 'Nói chuyện ở căn tin' })).json.pointsAwarded, 0, 'một lần có điểm mỗi ngày');
    assert.equal((await c.post('/api/journal/connections', { kind: 'khac', text: 'xyz' })).status, 400);
    assert.equal((await c.post('/api/journal/reflections', { topic: 'ai-habit', text: 'quá ngắn' })).status, 400);
    const ref = await c.post('/api/journal/reflections', { topic: 'ai-habit', text: 'Mình hay hỏi AI khi thấy áp lực về bài kiểm tra.' });
    assert.equal(ref.status, 201);
    const csv = await c.raw('GET', '/api/journal/export.csv');
    assert.equal(csv.status, 200);
    assert.ok(csv.headers.get('content-disposition').includes('attachment'));
    assert.ok(csv.text.startsWith('\uFEFF'));
    assert.ok(!/(^|,)"[=+\-@]/m.test(csv.text), 'không ô nào bắt đầu bằng ký tự công thức');
    const { csvCell } = await import('../src/utils/text.js');
    assert.equal(csvCell('=1+1'), `"'=1+1"`);
    assert.equal(csvCell('@SUM(A1)'), `"'@SUM(A1)"`);
    assert.equal(csvCell('a"b'), '"a""b"');
    const feed = (await c.get('/api/journal/feed')).json.items;
    const conn = feed.find((i) => i.kind === 'connection');
    assert.equal((await c.del(`/api/journal/connections/${conn.id}`)).status, 200);
    assert.equal((await c.del(`/api/journal/connections/${conn.id}`)).status, 404);
  });

  it('xóa toàn bộ dữ liệu cá nhân xóa thật hồ sơ, bản ghi và điểm', async () => {
    const { c, recoveryCode } = await joinStudent(app, 'Sẽ Xóa', '10A5');
    await c.post('/api/practice/checkin', { emotion: 'sad', intensity: 4, cause: 'friends', note: 'ghi chú riêng' });
    await c.post('/api/journal/connections', { kind: 'family', text: 'Ăn cơm cùng gia đình' });
    assert.equal((await c.del('/api/me', {})).status, 400, 'cần xác nhận rõ ràng');
    assert.equal((await c.del('/api/me', { confirm: true })).status, 200);
    const left = await app.db.query(`SELECT (SELECT COUNT(*) FROM profiles WHERE display_name = 'Sẽ Xóa') AS p,
        (SELECT COUNT(*) FROM mood_entries WHERE note = 'ghi chú riêng') AS m,
        (SELECT COUNT(*) FROM real_connections WHERE text = 'Ăn cơm cùng gia đình') AS r`);
    assert.deepEqual(left.rows[0], { p: 0, m: 0, r: 0 });
    assert.equal((await app.makeClient().post('/api/auth/recover', { code: recoveryCode })).status, 401);
    assert.equal((await c.get('/api/session')).json.profile, null);
  });

  it('thống kê nhật ký chỉ của riêng mình, có xu hướng và thói quen hỏi AI', async () => {
    const { c } = await joinStudent(app, 'Thống Kê', '10A5');
    await c.post('/api/practice/checkin', { emotion: 'anxious', intensity: 8, cause: 'study', aiUrge: true });
    await c.post('/api/practice/ai-check', { purpose: 'learn', answers: {} });
    const s = (await c.get('/api/journal/summary')).json;
    assert.equal(s.totals.checkins, 1);
    assert.equal(s.aiHabit.wantedAiWhenStrong, 1);
    assert.equal(s.aiHabit.lights.green, 1);
    assert.equal(s.trend.length, 1);
    assert.equal(s.program.weeks.length, 4);
    const other = await joinStudent(app, 'Người Khác', '10A5');
    assert.equal((await other.c.get('/api/journal/summary')).json.totals.checkins, 0);
  });
});

describe('Quản trị', () => {
  it('đăng nhập quản trị cần mật khẩu đúng; học sinh không vào được API quản trị', async () => {
    const stu = await joinStudent(app, 'Học Sinh Tò Mò', '12A3');
    assert.equal((await stu.c.get('/api/admin/overview')).status, 401);
    assert.equal((await stu.c.post('/api/admin/login', { username: 'admin', password: 'sai-mat-khau' })).status, 401);
    const anon = app.makeClient();
    assert.equal((await anon.post('/api/admin/login', { username: 'khong-co', password: 'abcdefghijk' })).status, 401);
    const admin = await loginAdmin(app);
    assert.equal((await admin.get('/api/admin/me')).json.admin.username, 'admin');
    assert.ok(admin.raw && (await admin.raw('GET', '/api/admin/me')).status === 200);
  });

  it('tổng quan quản trị chỉ có số liệu tổng hợp, không có dữ liệu cảm xúc hay ghi chú', async () => {
    const stu = await joinStudent(app, 'Bí Mật', '12A3');
    await stu.c.post('/api/practice/checkin', { emotion: 'sad', intensity: 6, cause: 'family', note: 'điều rất riêng tư XYZ123' });
    await stu.c.post('/api/journal/connections', { kind: 'family', text: 'nội dung kết nối XYZ456' });
    const admin = await loginAdmin(app);
    const dumps = [];
    for (const p of ['/api/admin/overview', '/api/admin/profiles', '/api/admin/activities', '/api/admin/missions', '/api/admin/audit', '/api/admin/map']) {
      dumps.push((await admin.get(p)).text);
    }
    const all = dumps.join('\n');
    assert.ok(!all.includes('XYZ123') && !all.includes('XYZ456'));
    assert.ok(!all.includes('intensity') && !all.includes('emotion'));
    const ov = JSON.parse(dumps[0]);
    assert.ok(ov.totals.profiles >= 1);
    assert.ok(ov.openQuestions.some((q) => q.id === 'q-p30-p31'));
  });

  it('quản trị sửa dữ liệu bản đồ, phòng ↔ lớp theo năm học, cài đặt hỗ trợ và có nhật ký thao tác', async () => {
    const admin = await loginAdmin(app);
    assert.equal((await admin.patch('/api/admin/map/areas/stage', { name: 'Sân khấu', needsReview: false })).status, 200);
    assert.equal((await admin.post('/api/admin/school-years', { id: '2026-2027', copyFrom: '2025-2026', makeCurrent: false })).status, 201);
    assert.equal((await admin.put('/api/admin/room-assignments', { schoolYearId: '2026-2027', classId: '12A1', areaId: 'P7' })).status, 200);
    const sy = (await admin.get('/api/admin/school-years')).json;
    const a1 = sy.assignments.filter((a) => a.schoolYearId === '2026-2027' && a.classId === '12A1');
    assert.equal(a1.length, 1); assert.equal(a1[0].areaId, 'P7');
    assert.equal(sy.assignments.filter((a) => a.schoolYearId === '2025-2026' && a.classId === '12A1')[0].areaId, 'P1', 'năm học cũ không đổi');
    assert.equal((await admin.put('/api/admin/room-assignments', { schoolYearId: '2026-2027', classId: '12A1', areaId: 'library' })).status, 400);
    assert.equal((await admin.put('/api/admin/settings', { supportContacts: 'Phòng tư vấn: (placeholder do quản trị viên cập nhật)' })).status, 200);
    const stu = await joinStudent(app, 'Cần Hỗ Trợ', '12A3');
    const r = await stu.c.post('/api/practice/scenarios/s16/answer', { light: 'red' });
    assert.ok(r.json.contacts.includes('placeholder'));
    const audit = (await admin.get('/api/admin/audit')).json.entries.map((e) => e.action);
    assert.ok(audit.includes('map_area_update') && audit.includes('room_assignment') && audit.includes('login'));
  });

  it('quản trị xóa hồ sơ làm mất phiên của hồ sơ đó', async () => {
    const stu = await joinStudent(app, 'Bị Xóa Bởi Admin', '12A3');
    const admin = await loginAdmin(app);
    const id = await profileIdByName(app, 'Bị Xóa Bởi Admin');
    assert.equal((await admin.del(`/api/admin/profiles/${id}`)).status, 200);
    assert.equal((await stu.c.get('/api/session')).json.profile, null);
  });
});

describe('Giới hạn tần suất', () => {
  it('chặn đăng nhập quản trị sai nhiều lần và tạo hồ sơ hàng loạt', async () => {
    const strict = await startTestApp({}, { limitFactor: 1 });
    try {
      const c = strict.makeClient();
      const codes = [];
      for (let i = 0; i < 10; i++) codes.push((await c.post('/api/admin/login', { username: 'admin', password: 'sai-sai-sai-sai' })).status);
      assert.equal(codes.filter((x) => x === 401).length, 8);
      assert.equal(codes.filter((x) => x === 429).length, 2);
      const joins = [];
      for (let i = 0; i < 17; i++) joins.push((await strict.makeClient().post('/api/auth/join', { displayName: `Spam ${i}`, classId: '12A1' })).status);
      assert.equal(joins.filter((x) => x === 201).length, 15);
      assert.equal(joins.filter((x) => x === 429).length, 2);
    } finally { await strict.close(); }
  });
});

describe('Bảo mật HTTP', () => {
  it('có các header bảo mật và không lộ thông tin máy chủ', async () => {
    const res = await fetch(app.base + '/api/health');
    assert.ok(res.headers.get('content-security-policy').includes("script-src 'self'"));
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-powered-by'), null);
    const bad = await app.makeClient().raw('POST', '/api/auth/join', undefined, { 'content-type': 'application/json' });
    assert.ok([400].includes(bad.status));
    const nf = await app.makeClient().get('/api/khong-co');
    assert.equal(nf.status, 404);
    const huge = await app.makeClient().post('/api/auth/join', { displayName: 'x'.repeat(30000), classId: '12A1' });
    assert.equal(huge.status, 413);
  });
});
