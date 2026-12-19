import { useState } from 'react';
import { Link, NavLink, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth, useToast } from '../context.jsx';
import { Alert, Async, EmptyState, Tabs, fmtDate, useFetch } from '../ui.jsx';

function ClassTabs() {
  const items = [['/class', 'Lớp của tôi'], ['/activities', 'Hoạt động'], ['/leaderboard', 'Bảng thành tích']];
  return <div className="tabs">{items.map(([to, l]) => <NavLink key={to} to={to} end className={({ isActive }) => `tab${isActive ? ' active' : ''}`}>{l}</NavLink>)}</div>;
}

const KIND = { challenge: 'Thử thách', discussion: 'Thảo luận', event: 'Sự kiện', task: 'Nhiệm vụ' };

function ActivityForm({ classId, onCreated }) {
  const toast = useToast();
  const [f, setF] = useState({ title: '', description: '', kind: 'challenge', points: 5, asksResponse: false });
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setBusy(true);
    try { await api.post(`/classes/${classId}/activities`, { ...f, points: Number(f.points) }); toast.info('Đã tạo hoạt động.'); setF({ ...f, title: '', description: '' }); onCreated(); } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  }
  return (
    <form className="card stack-sm" onSubmit={submit}>
      <h3>Tạo hoạt động cho lớp</h3>
      <div className="field"><label htmlFor="at">Tên hoạt động</label><input id="at" type="text" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required minLength={3} maxLength={80} /></div>
      <div className="field"><label htmlFor="ad">Mô tả</label><textarea id="ad" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={1000} /></div>
      <div className="grid cols-2">
        <div className="field"><label htmlFor="ak">Loại</label><select id="ak" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="field"><label htmlFor="ap">Điểm (0–10)</label><input id="ap" type="number" min={0} max={10} value={f.points} onChange={(e) => setF({ ...f, points: e.target.value })} /></div>
      </div>
      <label className="check"><input type="checkbox" checked={f.asksResponse} onChange={(e) => setF({ ...f, asksResponse: e.target.checked })} /><span>Yêu cầu học sinh viết vài dòng khi hoàn thành</span></label>
      <button className="btn" disabled={busy}>Tạo hoạt động</button>
    </form>
  );
}

// Khu vực dành cho người phụ trách lớp (chỉ gọi API khi có quyền, tránh lỗi 403 không cần thiết).
function ManagerPanel({ classId }) {
  const toast = useToast();
  const acts = useFetch(() => api.get(`/classes/${classId}/activities`), [classId]);
  const close = async (aid) => { try { await api.post(`/activities/${aid}/close`); acts.reload(); } catch (e) { toast.error(e.message); } };
  return (
    <>
      <ActivityForm classId={classId} onCreated={acts.reload} />
      <div className="card"><h3>Hoạt động của lớp</h3><Async res={acts}>{(a) => a.activities.length === 0 ? <EmptyState>Chưa có hoạt động.</EmptyState> : (
        <ul className="list">{a.activities.map((x) => <li key={x.id} className="row between"><div><strong>{x.title}</strong> <span className="badge gray">{x.status === 'open' ? 'Đang mở' : 'Đã đóng'}</span><div className="small muted">{KIND[x.kind]} · {x.points} điểm</div></div>{x.status === 'open' && <button className="btn secondary sm" onClick={() => close(x.id)}>Đóng</button>}</li>)}</ul>)}</Async></div>
    </>
  );
}

export function ClassPage() {
  const { profile } = useAuth();
  const { id } = useParams();
  const classId = id ?? profile.classId;
  const res = useFetch(() => api.get(`/classes/${classId}`), [classId]);
  return (
    <div className="stack">
      {!id && <ClassTabs />}
      <Async res={res}>{(c) => (
        <>
          <div className="row between"><h1>Lớp {c.class.name}</h1>{c.isMine && <span className="badge green">Lớp của bạn</span>}</div>
          <div className="grid cols-3">
            <div className="card"><div className="stat">{c.memberCount}</div><div className="muted small">Thành viên đã tạo hồ sơ</div></div>
            <div className="card"><div className="stat">{c.scores.week.score}</div><div className="muted small">Điểm lớp tuần này{c.scores.week.rank ? ` (hạng ${c.scores.week.rank})` : ''}</div></div>
            <div className="card">{c.room ? <><div className="label">Phòng học</div><p style={{ margin: 0 }}><Link to="/map">{c.room.name}</Link>{c.room.building ? `, ${c.room.building}` : ''}{c.room.floorLabel ? `, ${c.room.floorLabel}${c.room.floorStatus === 'inferred' ? ' (tầng chờ xác nhận)' : ''}` : ''}</p></> : <p className="muted">Chưa có thông tin phòng học năm nay.</p>}</div>
          </div>
          {c.members ? (
            <div className="card"><h2>Thành viên ({c.members.length})</h2>
              <p className="hint">Chỉ hiển thị tên hiển thị. Không hiển thị điểm cá nhân hay dữ liệu cảm xúc.</p>
              {c.members.length === 0 ? <EmptyState>Chưa có ai trong lớp tạo hồ sơ.</EmptyState> : <div className="row">{c.members.map((m, i) => <span key={i} className={`badge ${m.role === 'manager' ? '' : 'gray'}`}>{m.displayName}{m.role === 'manager' ? ' · phụ trách hoạt động' : ''}</span>)}</div>}</div>
          ) : <Alert kind="info"><p>Danh sách thành viên chỉ hiển thị cho các bạn trong lớp.</p></Alert>}
          {c.canManage && <ManagerPanel classId={c.class.id} />}
        </>
      )}</Async>
    </div>
  );
}

function Contributions({ activityId }) {
  const toast = useToast();
  const res = useFetch(() => api.get(`/activities/${activityId}/contributions`), [activityId]);
  const hide = async (ref) => { try { await api.post(`/activities/${activityId}/contributions/${ref}/hide`); res.reload(); } catch (e) { toast.error(e.message); } };
  return (
    <Async res={res}>{(d) => d.contributions.length === 0 ? <p className="small muted">Chưa có bạn nào chia sẻ.</p> : (
      <ul className="list">{d.contributions.map((c, i) => <li key={i}><strong>{c.displayName}</strong><p style={{ margin: 0 }}>{c.response}</p>{c.profileRef && <button className="btn ghost sm" onClick={() => hide(c.profileRef)}>Ẩn nội dung này</button>}</li>)}</ul>
    )}</Async>
  );
}

function ActivityCard({ a, onDone }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [shared, setShared] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  async function join(e) {
    e.preventDefault(); setBusy(true);
    try { const r = await api.post(`/activities/${a.id}/join`, { response: text || undefined, shared }); toast.reward(r); onDone(); } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  }
  return (
    <div className="card stack-sm">
      <div className="row between"><h3 style={{ margin: 0 }}>{a.title}</h3><span className="badge gray">{KIND[a.kind]} · {a.points} điểm</span></div>
      <p className="small muted" style={{ margin: 0 }}>{a.schoolWide ? 'Toàn trường' : 'Lớp của bạn'}{a.endsAt ? ` · đến ${fmtDate(a.endsAt)}` : ''} · {a.participants} bạn đã tham gia</p>
      {a.description && <p style={{ margin: 0 }}>{a.description}</p>}
      {a.joined ? <span className="badge green">Bạn đã tham gia</span> : (
        <form className="stack-sm" onSubmit={join}>
          {a.asksResponse && <>
            <div className="field"><label htmlFor={`r${a.id}`}>Viết vài dòng</label><textarea id={`r${a.id}`} value={text} onChange={(e) => setText(e.target.value)} required minLength={3} maxLength={400} /></div>
            <label className="check"><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} /><span>Chia sẻ nội dung này với các bạn trong lớp (mặc định là riêng tư)</span></label></>}
          <button className="btn" disabled={busy}>Hoàn thành hoạt động</button>
        </form>)}
      <button className="btn ghost sm" onClick={() => setOpen(!open)}>{open ? 'Ẩn' : 'Xem'} chia sẻ của các bạn</button>
      {open && <Contributions activityId={a.id} />}
    </div>
  );
}

export function Activities() {
  const res = useFetch(() => api.get('/activities'));
  return (
    <div className="stack">
      <ClassTabs />
      <h1>Hoạt động</h1>
      <Async res={res}>{(d) => d.activities.length === 0 ? <EmptyState>Hiện chưa có hoạt động nào đang mở. Người phụ trách lớp hoặc quản trị viên sẽ tạo hoạt động mới.</EmptyState> : <div className="grid cols-2">{d.activities.map((a) => <ActivityCard key={a.id} a={a} onDone={res.reload} />)}</div>}</Async>
    </div>
  );
}

export function Leaderboard() {
  const [period, setPeriod] = useState('week');
  const res = useFetch(() => api.get(`/leaderboard?period=${period}`), [period]);
  return (
    <div className="stack">
      <ClassTabs />
      <h1>Bảng thành tích lớp</h1>
      <Tabs value={period} onChange={setPeriod} tabs={[{ key: 'week', label: 'Tuần' }, { key: 'month', label: 'Tháng' }, { key: 'all', label: 'Cả năm' }]} />
      <Async res={res}>{(d) => (
        <>
          <p className="muted">{d.periodLabel}. Mỗi thành viên được tính tối đa {d.capPerMember} điểm trong kỳ này.</p>
          {d.top.length === 0 ? <EmptyState>Chưa có lớp nào có điểm trong kỳ này.</EmptyState> : (
            <div className="card table-wrap"><table><thead><tr><th>Hạng</th><th>Lớp</th><th>Điểm lớp</th><th>Bạn tham gia</th></tr></thead>
              <tbody>{d.top.map((r) => <tr key={r.classId}><td>{r.rank}</td><td><Link to={`/class/${r.classId}`}>{r.className}</Link></td><td><strong>{r.score}</strong></td><td>{r.activeMembers}/{r.members}</td></tr>)}</tbody></table></div>)}
          {d.mine && <Alert kind="info" title={`Lớp của bạn: ${d.mine.className}`}><p>{d.mine.score} điểm, hạng {d.mine.rank}, {d.mine.activeMembers}/{d.mine.members} bạn đã tham gia trong kỳ này.</p></Alert>}
          <div className="card"><h3>Cách tính (minh bạch)</h3><ul>{d.criteria.map((c, i) => <li key={i}>{c}</li>)}</ul>
            <details><summary>Điểm cho từng hoạt động</summary><ul>{d.rules.map((r, i) => <li key={i}>{r.points} điểm: {r.label}</li>)}</ul></details></div>
          <p className="small muted">Bảng chỉ hiển thị lớp, không có bảng xếp hạng cá nhân. Dữ liệu cảm xúc không bao giờ được dùng để tính điểm.</p>
        </>
      )}</Async>
    </div>
  );
}
