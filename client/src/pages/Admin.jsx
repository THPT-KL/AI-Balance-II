import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth, useToast } from '../context.jsx';
import { Alert, Async, EmptyState, Tabs, fmtDateTime, useFetch } from '../ui.jsx';

function Login({ onDone }) {
  const [f, setF] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { await api.post('/admin/login', f); await onDone(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return (
    <form className="public-wrap stack" onSubmit={submit}>
      <h1>Đăng nhập quản trị</h1>
      {error && <Alert kind="danger"><p>{error}</p></Alert>}
      <div className="field"><label htmlFor="au">Tên đăng nhập</label><input id="au" type="text" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} required autoComplete="username" /></div>
      <div className="field"><label htmlFor="apw">Mật khẩu</label><input id="apw" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required autoComplete="current-password" /></div>
      <div className="row"><button className="btn" disabled={busy}>Đăng nhập</button><Link to="/">Về trang học sinh</Link></div>
    </form>
  );
}

function Overview() {
  const res = useFetch(() => api.get('/admin/overview'));
  const toast = useToast();
  const toggle = async (q) => { try { await api.patch(`/admin/open-questions/${q.id}`, { resolved: !q.resolved }); res.reload(); } catch (e) { toast.error(e.message); } };
  return (
    <Async res={res}>{(d) => (
      <div className="stack">
        <Alert kind="info"><p>{d.privacyNote}</p></Alert>
        <div className="grid cols-3">{[['Hồ sơ', d.totals.profiles], ['Hoạt động 7 ngày', d.totals.active7d], ['Nhiệm vụ đã hoàn thành', d.totals.missionsCompleted], ['Hoạt động đang mở', d.totals.openActivities], ['Khu vực cần xác nhận', d.totals.areasNeedReview], ['Tầng đang suy luận', d.totals.floorsInferred]].map(([l, n]) => <div className="card" key={l}><div className="stat">{n}</div><div className="muted small">{l}</div></div>)}</div>
        <div className="card"><h3>Câu hỏi còn mở về dữ liệu trường</h3><ul className="list">{d.openQuestions.map((q) => <li key={q.id}><label className="check"><input type="checkbox" checked={q.resolved} onChange={() => toggle(q)} /><span><strong>{q.title}</strong><div className="small muted">{q.detail}</div></span></label></li>)}</ul></div>
        <div className="card table-wrap"><h3>Số hồ sơ theo lớp</h3><table><thead><tr><th>Lớp</th><th>Hồ sơ</th><th>Hoạt động 7 ngày</th></tr></thead><tbody>{d.perClass.map((c) => <tr key={c.id}><td>{c.name}</td><td>{c.members}</td><td>{c.active7d}</td></tr>)}</tbody></table></div>
      </div>
    )}</Async>
  );
}

function Activities() {
  const res = useFetch(() => api.get('/admin/activities'));
  const cfg = useAuth().config;
  const toast = useToast();
  const [f, setF] = useState({ title: '', description: '', classId: '', kind: 'challenge', points: 5, asksResponse: false });
  const create = async (e) => {
    e.preventDefault();
    try { await api.post('/admin/activities', { ...f, classId: f.classId || null, points: Number(f.points) }); setF({ ...f, title: '', description: '' }); res.reload(); } catch (err) { toast.error(err.message); }
  };
  const status = async (a, s) => { try { await api.patch(`/admin/activities/${a.id}`, { status: s }); res.reload(); } catch (e) { toast.error(e.message); } };
  const del = async (a) => { if (!window.confirm('Xóa hoạt động này cùng các lượt tham gia?')) return; try { await api.del(`/admin/activities/${a.id}`); res.reload(); } catch (e) { toast.error(e.message); } };
  return (
    <div className="stack">
      <form className="card stack-sm" onSubmit={create}>
        <h3>Tạo hoạt động</h3>
        <div className="field"><label htmlFor="t">Tên</label><input id="t" type="text" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required minLength={3} maxLength={80} /></div>
        <div className="field"><label htmlFor="d">Mô tả</label><textarea id="d" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
        <div className="grid cols-3">
          <div className="field"><label htmlFor="c">Phạm vi</label><select id="c" value={f.classId} onChange={(e) => setF({ ...f, classId: e.target.value })}><option value="">Toàn trường</option>{cfg.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div className="field"><label htmlFor="k">Loại</label><select id="k" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="challenge">Thử thách</option><option value="discussion">Thảo luận</option><option value="event">Sự kiện</option><option value="task">Nhiệm vụ</option></select></div>
          <div className="field"><label htmlFor="p">Điểm (0–20)</label><input id="p" type="number" min={0} max={20} value={f.points} onChange={(e) => setF({ ...f, points: e.target.value })} /></div>
        </div>
        <label className="check"><input type="checkbox" checked={f.asksResponse} onChange={(e) => setF({ ...f, asksResponse: e.target.checked })} /><span>Yêu cầu viết vài dòng khi hoàn thành</span></label>
        <div><button className="btn">Tạo</button></div>
      </form>
      <Async res={res}>{(d) => d.activities.length === 0 ? <EmptyState>Chưa có hoạt động.</EmptyState> : <div className="card table-wrap"><table><thead><tr><th>Tên</th><th>Phạm vi</th><th>Điểm</th><th>Tham gia</th><th>Trạng thái</th><th /></tr></thead><tbody>{d.activities.map((a) => <tr key={a.id}><td>{a.title}</td><td>{a.classId ?? 'Toàn trường'}</td><td>{a.points}</td><td>{a.participants}</td><td>{a.status === 'open' ? 'Đang mở' : 'Đã đóng'}</td>
        <td className="row"><button className="btn secondary sm" onClick={() => status(a, a.status === 'open' ? 'closed' : 'open')}>{a.status === 'open' ? 'Đóng' : 'Mở lại'}</button><button className="btn ghost sm" onClick={() => del(a)}>Xóa</button></td></tr>)}</tbody></table></div>}</Async>
    </div>
  );
}

function Missions() {
  const res = useFetch(() => api.get('/admin/missions'));
  const toast = useToast();
  const patch = async (m, body) => { try { await api.patch(`/admin/missions/${m.id}`, body); res.reload(); } catch (e) { toast.error(e.message); } };
  return (
    <Async res={res}>{(d) => <div className="card table-wrap"><table><thead><tr><th>Nhiệm vụ</th><th>Tuần</th><th>Điểm</th><th>Đã nhận</th><th>Hoàn thành</th><th>Bật</th></tr></thead><tbody>{d.missions.map((m) => <tr key={m.id}><td>{m.title}</td><td>{m.week}</td>
      <td><input type="number" style={{ width: 80 }} min={0} max={50} defaultValue={m.points} onBlur={(e) => Number(e.target.value) !== m.points && patch(m, { points: Number(e.target.value) })} aria-label={`Điểm ${m.title}`} /></td>
      <td>{m.accepted}</td><td>{m.completed}</td><td><input type="checkbox" checked={m.active} onChange={(e) => patch(m, { active: e.target.checked })} aria-label={`Bật ${m.title}`} /></td></tr>)}</tbody></table></div>}</Async>
  );
}

function MapAdmin() {
  const res = useFetch(() => api.get('/admin/map'));
  const toast = useToast();
  const [filter, setFilter] = useState('review');
  const patch = async (a, body) => { try { await api.patch(`/admin/map/areas/${a.id}`, body); res.reload(); } catch (e) { toast.error(e.message); } };
  const feat = async (f, active) => { try { await api.patch(`/admin/map/features/${f.id}`, { active }); res.reload(); } catch (e) { toast.error(e.message); } };
  return (
    <Async res={res}>{(m) => {
      const list = m.areas.filter((a) => filter === 'all' || a.needsReview || a.floorStatus === 'inferred');
      return (
        <div className="stack">
          <Alert kind="info"><p>{m.note} Tọa độ được đo từ ảnh sơ đồ và chỉ mang tính tương đối. Các phòng P.30 và P.31 không có trên sơ đồ nên hệ thống không tạo ra.</p></Alert>
          <Tabs value={filter} onChange={setFilter} tabs={[{ key: 'review', label: 'Cần xác nhận' }, { key: 'all', label: `Tất cả (${m.areas.length})` }]} />
          <div className="card table-wrap"><table><thead><tr><th>Khu vực</th><th>Tầng</th><th>Trạng thái tầng</th><th>Cần xác nhận</th><th>Hiển thị</th></tr></thead><tbody>{list.map((a) => <tr key={a.id}><td><strong>{a.name}</strong><div className="small muted">{a.id}{a.class ? ` · lớp ${a.class.id}` : ''}</div></td>
            <td>{a.floorLabel ?? '—'}</td>
            <td><select value={a.floorStatus} onChange={(e) => patch(a, { floorStatus: e.target.value })} aria-label={`Trạng thái tầng ${a.name}`}><option value="none">Không áp dụng</option><option value="confirmed">Đã xác nhận</option><option value="inferred">Suy luận</option><option value="unknown">Chưa rõ</option></select></td>
            <td><input type="checkbox" checked={a.needsReview} onChange={(e) => patch(a, { needsReview: e.target.checked })} aria-label={`Cần xác nhận ${a.name}`} /></td>
            <td><input type="checkbox" checked={a.active} onChange={(e) => patch(a, { active: e.target.checked })} aria-label={`Hiển thị ${a.name}`} /></td></tr>)}</tbody></table></div>
          <div className="card"><h3>Gợi ý thực hành gắn với khu vực</h3><ul className="list">{m.areas.flatMap((a) => a.features.map((f) => <li key={f.id} className="row between"><span>{a.name}: {f.title}</span><label className="check"><input type="checkbox" checked={f.active} onChange={(e) => feat(f, e.target.checked)} /> Bật</label></li>))}</ul></div>
        </div>
      );
    }}</Async>
  );
}

function Rooms() {
  const res = useFetch(() => api.get('/admin/school-years'));
  const map = useFetch(() => api.get('/admin/map'));
  const cfg = useAuth().config;
  const toast = useToast();
  const [year, setYear] = useState('');
  const [nf, setNf] = useState({ id: '', copyFrom: '', makeCurrent: false });
  const rooms = (map.data?.areas ?? []).filter((a) => a.kind === 'classroom');
  const create = async (e) => {
    e.preventDefault();
    try { await api.post('/admin/school-years', { id: nf.id, makeCurrent: nf.makeCurrent, ...(nf.copyFrom ? { copyFrom: nf.copyFrom } : {}) }); setNf({ id: '', copyFrom: '', makeCurrent: false }); res.reload(); toast.info('Đã tạo năm học.'); } catch (err) { toast.error(err.message); }
  };
  const assign = async (classId, areaId) => {
    try { await api.put('/admin/room-assignments', { schoolYearId: year, classId, areaId }); res.reload(); } catch (err) { toast.error(err.message); }
  };
  return (
    <Async res={res}>{(d) => {
      const y = year || d.years.find((x) => x.isCurrent)?.id || d.years[0]?.id;
      const by = new Map(d.assignments.filter((a) => a.schoolYearId === y).map((a) => [a.classId, a.areaId]));
      return (
        <div className="stack">
          <Alert kind="info"><p>Phòng học ↔ lớp được lưu riêng cho từng năm học. Đổi năm học không làm mất dữ liệu năm cũ.</p></Alert>
          <div className="field"><label htmlFor="yy">Năm học</label><select id="yy" value={y} onChange={(e) => setYear(e.target.value)}>{d.years.map((x) => <option key={x.id} value={x.id}>{x.label}{x.isCurrent ? ' (hiện tại)' : ''}</option>)}</select></div>
          <div className="card table-wrap"><table><thead><tr><th>Lớp</th><th>Phòng</th></tr></thead><tbody>{cfg.classes.map((c) => <tr key={c.id}><td>{c.name}</td><td><select value={by.get(c.id) ?? ''} onChange={(e) => e.target.value && assign(c.id, e.target.value)} aria-label={`Phòng của lớp ${c.name}`}><option value="">— chưa gán —</option>{rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></td></tr>)}</tbody></table></div>
          <form className="card stack-sm" onSubmit={create}><h3>Thêm năm học</h3>
            <div className="grid cols-3">
              <div className="field"><label htmlFor="ny">Mã năm học (ví dụ 2026-2027)</label><input id="ny" type="text" value={nf.id} onChange={(e) => setNf({ ...nf, id: e.target.value })} required pattern="\d{4}-\d{4}" /></div>
              <div className="field"><label htmlFor="nc">Sao chép phòng từ</label><select id="nc" value={nf.copyFrom} onChange={(e) => setNf({ ...nf, copyFrom: e.target.value })}><option value="">Không sao chép</option>{d.years.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></div>
              <label className="check"><input type="checkbox" checked={nf.makeCurrent} onChange={(e) => setNf({ ...nf, makeCurrent: e.target.checked })} /><span>Đặt làm năm học hiện tại</span></label>
            </div><div><button className="btn">Tạo năm học</button></div></form>
        </div>
      );
    }}</Async>
  );
}

function Profiles() {
  const [q, setQ] = useState('');
  const [classId, setClassId] = useState('');
  const res = useFetch(() => api.get(`/admin/profiles?q=${encodeURIComponent(q)}&classId=${encodeURIComponent(classId)}`), [q, classId]);
  const cfg = useAuth().config;
  const toast = useToast();
  const setManager = async (p) => {
    const input = window.prompt('Nhập mã lớp người này phụ trách, cách nhau bằng dấu phẩy (để trống = bỏ vai trò). Ví dụ: 12A1,12A2', p.managedClassIds.join(','));
    if (input === null) return;
    const ids = input.split(',').map((s) => s.trim()).filter(Boolean);
    try { await api.patch(`/admin/profiles/${p.id}`, ids.length ? { managedClassIds: ids } : { role: 'student', managedClassIds: [] }); res.reload(); } catch (e) { toast.error(e.message); }
  };
  const del = async (p) => { if (!window.confirm(`Xóa hồ sơ "${p.displayName}" và toàn bộ dữ liệu của hồ sơ này?`)) return; try { await api.del(`/admin/profiles/${p.id}`); res.reload(); } catch (e) { toast.error(e.message); } };
  return (
    <div className="stack">
      <div className="row"><div className="field"><label htmlFor="pq">Tìm theo tên</label><input id="pq" type="text" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="field"><label htmlFor="pcl">Lớp</label><select id="pcl" value={classId} onChange={(e) => setClassId(e.target.value)}><option value="">Tất cả</option>{cfg.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div></div>
      <Async res={res}>{(d) => <div className="card table-wrap"><table><thead><tr><th>Tên</th><th>Lớp</th><th>Vai trò</th><th>Lần cuối</th><th /></tr></thead><tbody>{d.profiles.map((p) => <tr key={p.id}><td>{p.displayName}</td><td>{p.classId}</td><td>{p.role === 'manager' ? `Phụ trách: ${p.managedClassIds.join(', ')}` : 'Học sinh'}</td><td>{fmtDateTime(p.lastSeenAt)}</td>
        <td className="row"><button className="btn secondary sm" onClick={() => setManager(p)}>Phân quyền</button><button className="btn ghost sm" onClick={() => del(p)}>Xóa</button></td></tr>)}</tbody></table></div>}</Async>
    </div>
  );
}

function Settings() {
  const res = useFetch(() => api.get('/admin/settings'));
  const toast = useToast();
  const [text, setText] = useState(null);
  const save = async (e) => { e.preventDefault(); try { await api.put('/admin/settings', { supportContacts: text }); toast.info('Đã lưu.'); res.reload(); } catch (err) { toast.error(err.message); } };
  return (
    <Async res={res}>{(d) => (
      <form className="card stack-sm" onSubmit={save}>
        <h3>Thông tin liên hệ hỗ trợ</h3>
        <Alert kind="warn"><p>Nội dung này hiển thị cho học sinh khi có dấu hiệu cần hỗ trợ. Hãy điền số điện thoại, phòng tư vấn và người phụ trách <strong>đã được nhà trường xác minh</strong>. Số mặc định trong phần mềm chỉ là gợi ý chưa xác minh.</p></Alert>
        <div className="field"><label htmlFor="sc">Nội dung</label><textarea id="sc" style={{ minHeight: 160 }} value={text ?? d.supportContacts} onChange={(e) => setText(e.target.value)} maxLength={1000} /></div>
        <p className="small muted">Mã tham gia: {d.joinCodeRequired ? 'đang bật (đặt trong file .env)' : 'chưa bật. Nên bật JOIN_CODE khi đưa lên mạng.'}</p>
        <div><button className="btn">Lưu</button></div>
      </form>
    )}</Async>
  );
}

function Audit() {
  const res = useFetch(() => api.get('/admin/audit'));
  return <Async res={res}>{(d) => <div className="card table-wrap"><table><thead><tr><th>Thời gian</th><th>Người thực hiện</th><th>Thao tác</th><th>Đối tượng</th></tr></thead><tbody>{d.entries.map((e) => <tr key={e.id}><td>{fmtDateTime(e.createdAt)}</td><td>{e.actor}</td><td>{e.action}</td><td>{e.target}</td></tr>)}</tbody></table></div>}</Async>;
}

const TABS = [['overview', 'Tổng quan', Overview], ['activities', 'Hoạt động', Activities], ['missions', 'Nhiệm vụ', Missions], ['map', 'Dữ liệu bản đồ', MapAdmin], ['rooms', 'Phòng ↔ Lớp', Rooms], ['profiles', 'Hồ sơ', Profiles], ['settings', 'Cài đặt', Settings], ['audit', 'Nhật ký thao tác', Audit]];

export default function Admin() {
  const { admin, loading, refresh } = useAuth();
  const [tab, setTab] = useState('overview');
  if (loading) return null;
  if (!admin) return <Login onDone={refresh} />;
  const Cur = TABS.find((t) => t[0] === tab)[2];
  const logout = async () => { await api.post('/admin/logout'); await refresh(); };
  return (
    <div className="content stack">
      <div className="row between"><h1>Quản trị AI Balance</h1><div className="row"><span className="muted small">{admin.username}</span><button className="btn secondary sm" onClick={logout}>Đăng xuất</button><Link to="/">Trang học sinh</Link></div></div>
      <Tabs value={tab} onChange={setTab} tabs={TABS.map(([key, label]) => ({ key, label }))} />
      <Cur />
    </div>
  );
}
