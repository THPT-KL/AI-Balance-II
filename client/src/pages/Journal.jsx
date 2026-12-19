import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Trash2 } from 'lucide-react';
import { api } from '../api.js';
import { useToast } from '../context.jsx';
import { Alert, Async, EmptyState, LightBadge, ProgressBar, Tabs, fmtDateTime, useFetch } from '../ui.jsx';

const CONN = { friend: 'Bạn bè', family: 'Gia đình', teacher: 'Thầy cô', activity: 'Hoạt động chung', other: 'Khác' };
const TOPIC = { 'ai-habit': 'Thói quen hỏi AI', 'week-review': 'Nhìn lại tuần' };

function Overview() {
  const res = useFetch(() => api.get('/journal/summary'));
  return (
    <Async res={res}>{(s) => (
      <div className="stack">
        <Alert kind="info"><p>{s.note}</p></Alert>
        <div className="grid cols-3">
          {[['Check-in', s.totals.checkins], ['Trạm dừng', s.totals.pauses], ['Hành động xoa dịu', s.totals.selfCare], ['Thử thách chờ', s.totals.delays], ['Tình huống đúng', s.totals.scenariosSolved], ['Kiểm tra trước khi hỏi AI', s.totals.aiChecks], ['Kết nối thật', s.totals.connections], ['Bản nhìn lại', s.totals.reflections]].map(([l, n]) => (
            <div className="card" key={l}><div className="stat">{n}</div><div className="muted small">{l}</div></div>))}
        </div>
        <div className="card"><h3>Thói quen hỏi AI (28 ngày)</h3>
          <p>Trong {s.aiHabit.checkins28} lần check-in, có {s.aiHabit.wantedAi} lần bạn muốn mở chatbot, trong đó {s.aiHabit.wantedAiWhenStrong} lần lúc cảm xúc mạnh.</p>
          <div className="row">{['green', 'yellow', 'red'].map((l) => <span key={l}><LightBadge light={l} /> {s.aiHabit.lights[l] ?? 0}</span>)}</div>
          <p className="hint">Con số chỉ để bạn tự nhìn lại, không phải đánh giá về bạn.</p></div>
        <div className="card"><h3>Chương trình 4 tuần</h3>
          <ul className="list">{s.program.weeks.map((w) => <li key={w.week}><strong>Tuần {w.week}: {w.title}</strong>{w.week === s.program.currentWeek && <span className="badge" style={{ marginLeft: '.4rem' }}>Gợi ý hiện tại</span>}<div className="muted small">{w.text}</div></li>)}</ul></div>
      </div>
    )}</Async>
  );
}

function Timeline() {
  const res = useFetch(() => api.get('/journal/feed?limit=60'));
  const toast = useToast();
  const del = async (it) => {
    const path = it.kind === 'connection' ? `/journal/connections/${it.id}` : it.kind === 'reflection' ? `/journal/reflections/${it.id}` : it.kind === 'checkin' ? `/practice/checkin/${it.id}` : null;
    if (!path) return;
    try { await api.del(path); res.reload(); } catch (e) { toast.error(e.message); }
  };
  const text = (it) => {
    const d = it.data;
    if (it.kind === 'checkin') return `${d.emotion}, mức ${d.intensity}/10${d.note ? ` · ${d.note}` : ''}`;
    if (it.kind === 'connection') return `${CONN[d.kind] ?? d.kind}: ${d.text}`;
    if (it.kind === 'reflection') return `${TOPIC[d.topic] ?? d.topic}: ${d.text}`;
    if (it.kind === 'aicheck') return `Đèn ${d.light}`;
    if (it.kind === 'scenario') return `${d.scenarioId}: ${d.correct ? 'đúng' : 'chưa đúng'}`;
    return d.mission ?? d.activity ?? '';
  };
  return (
    <Async res={res}>{(d) => d.items.length === 0 ? <EmptyState>Chưa có hoạt động nào. Hãy thử một check-in.</EmptyState> : (
      <ul className="list card">{d.items.map((it) => <li key={`${it.kind}-${it.id}-${it.at}`} className="row between">
        <div><span className="badge gray">{it.label}</span> <span className="muted small">{fmtDateTime(it.at)}</span><div>{text(it)}</div></div>
        {['connection', 'reflection', 'checkin'].includes(it.kind) && <button className="btn ghost sm" onClick={() => del(it)} aria-label="Xóa"><Trash2 size={16} /></button>}
      </li>)}</ul>
    )}</Async>
  );
}

function Connect() {
  const toast = useToast();
  const [f, setF] = useState({ kind: 'friend', text: '' });
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  async function submit(e) {
    e.preventDefault(); setBusy(true);
    try { const r = await api.post('/journal/connections', f); toast.reward(r); setF({ ...f, text: '' }); setTick(tick + 1); } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  }
  return (
    <div className="stack">
      <form className="card stack-sm" onSubmit={submit}>
        <h3>Ghi một kết nối thật</h3>
        <p className="muted small" style={{ margin: 0 }}>Một lần trò chuyện trực tiếp hoặc một việc bạn đã làm cùng người khác (không cần ghi tên họ).</p>
        <div className="field"><label htmlFor="ck">Với ai?</label><select id="ck" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{Object.entries(CONN).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="field"><label htmlFor="ct">Điều gì đã diễn ra?</label><textarea id="ct" value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} required minLength={3} maxLength={300} /></div>
        <button className="btn" disabled={busy}>Lưu</button>
      </form>
      <Timeline key={tick} />
    </div>
  );
}

function Reflect() {
  const toast = useToast();
  const [f, setF] = useState({ topic: 'ai-habit', text: '' });
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  async function submit(e) {
    e.preventDefault(); setBusy(true);
    try { const r = await api.post('/journal/reflections', f); toast.reward(r); setF({ ...f, text: '' }); setTick(tick + 1); } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  }
  return (
    <div className="stack">
      <form className="card stack-sm" onSubmit={submit}>
        <h3>Viết một bản nhìn lại</h3>
        <div className="field"><label htmlFor="rt">Chủ đề</label><select id="rt" value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })}>{Object.entries(TOPIC).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <p className="muted small" style={{ margin: 0 }}>{f.topic === 'ai-habit' ? 'Lần gần nhất bạn muốn hỏi AI: lúc đó bạn cảm thấy gì và cần gì?' : 'Tuần này điều gì giúp bạn bình tĩnh hơn? Điều gì bạn muốn thử khác đi?'}</p>
        <div className="field"><label htmlFor="rx">Nội dung (ít nhất 20 ký tự)</label><textarea id="rx" value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} required minLength={20} maxLength={1500} /></div>
        <button className="btn" disabled={busy}>Lưu</button>
      </form>
      <Timeline key={tick} />
    </div>
  );
}

function Data() {
  const toast = useToast();
  return (
    <div className="stack">
      <div className="card stack-sm"><h3>Tải dữ liệu của bạn</h3><p>Tải toàn bộ nhật ký của riêng bạn (CSV, mở được bằng Excel).</p>
        <button className="btn secondary" onClick={async () => { try { await api.download('/journal/export.csv', 'ai-balance-nhat-ky.csv'); } catch (e) { toast.error(e.message); } }}><Download size={18} /> Tải file CSV</button></div>
      <Alert kind="info"><p>Muốn xóa toàn bộ hồ sơ và dữ liệu? Vào mục <Link to="/profile">Hồ sơ</Link>.</p></Alert>
    </div>
  );
}

export default function Journal() {
  const [tab, setTab] = useState('overview');
  return (
    <div className="stack">
      <h1>Nhật ký của tôi</h1>
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'overview', label: 'Tổng quan' }, { key: 'timeline', label: 'Dòng thời gian' }, { key: 'connect', label: 'Kết nối thật' }, { key: 'reflect', label: 'Nhìn lại' }, { key: 'data', label: 'Dữ liệu' }]} />
      {tab === 'overview' && <Overview />}{tab === 'timeline' && <Timeline />}{tab === 'connect' && <Connect />}{tab === 'reflect' && <Reflect />}{tab === 'data' && <Data />}
    </div>
  );
}
