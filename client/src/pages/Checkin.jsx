import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { api } from '../api.js';
import { useToast } from '../context.jsx';
import { Alert, Async, EmptyState, SafetyBanner, fmtDateTime, useFetch } from '../ui.jsx';

const NEXT = { pause: { to: '/practice/pause', label: 'Thử Trạm dừng 90 giây' }, lights: { to: '/practice/lights', label: 'Kiểm tra trước khi hỏi AI' }, human: { to: '/map', label: 'Xem nơi hỗ trợ trên bản đồ trường' } };

function Trend({ entries }) {
  const pts = useMemo(() => [...entries].reverse().slice(-30), [entries]);
  if (pts.length < 2) return null;
  const w = 320; const h = 70;
  const xy = pts.map((e, i) => [8 + (i * (w - 16)) / (pts.length - 1), h - 8 - ((e.intensity - 1) / 9) * (h - 16)]);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" aria-label="Biểu đồ mức độ cảm xúc theo thời gian, chỉ mình bạn thấy" style={{ maxWidth: 420 }}>
      <polyline points={xy.map((p) => p.join(',')).join(' ')} fill="none" stroke="#1f3a5f" strokeWidth="2" />
      {xy.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="3" fill="#1f3a5f" />)}
    </svg>
  );
}

export default function Checkin() {
  const toast = useToast();
  const opts = useFetch(() => api.get('/practice/checkin/options'));
  const hist = useFetch(() => api.get('/practice/checkin/history?days=30'));
  const [f, setF] = useState({ emotion: '', intensity: 0, cause: '', aiUrge: false, note: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  async function submit(e) {
    e.preventDefault();
    if (!f.emotion || !f.intensity || !f.cause) { setError('Hãy chọn cảm xúc, mức độ và nguyên nhân.'); return; }
    setBusy(true); setError('');
    try {
      const res = await api.post('/practice/checkin', { ...f, note: f.note.trim() || undefined });
      setResult(res); toast.reward(res); hist.reload();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function remove(id) {
    try { await api.del(`/practice/checkin/${id}`); hist.reload(); toast.info('Đã xóa bản ghi.'); } catch (err) { toast.error(err.message); }
  }

  const labels = Object.fromEntries((opts.data?.emotions ?? []).map((e) => [e.key, e.label]));

  if (result) {
    const fb = result.feedback;
    return (
      <div className="stack">
        <h1>Check-in cảm xúc</h1>
        <SafetyBanner safety={result.safety} />
        <div className="card stack-sm">
          <h2>{fb.headline}</h2>
          {fb.messages.map((m, i) => <p key={i}>{m}</p>)}
          {fb.next.length > 0 && <div className="row">{fb.next.map((k) => NEXT[k] && <Link key={k} className="btn secondary" to={NEXT[k].to}>{NEXT[k].label}</Link>)}</div>}
          <details><summary>Vì sao mình nhận được phản hồi này?</summary><p className="small muted">Phản hồi được chọn bằng quy tắc biên soạn sẵn dựa trên cảm xúc, mức độ và lựa chọn của bạn (các quy tắc đã áp dụng: {fb.trace.join(', ')}). Đây không phải đánh giá tâm lý.</p></details>
        </div>
        <button className="btn secondary" onClick={() => { setResult(null); setF({ emotion: '', intensity: 0, cause: '', aiUrge: false, note: '' }); }}>Ghi thêm một lần</button>
        <History hist={hist} remove={remove} labels={labels} />
      </div>
    );
  }

  return (
    <div className="stack">
      <h1>Check-in cảm xúc</h1>
      <Async res={opts}>{(o) => (
        <form className="stack" onSubmit={submit}>
          <Alert kind="info"><p>{o.how} Chỉ mình bạn xem được bản ghi này.</p></Alert>
          {error && <Alert kind="danger"><p>{error}</p></Alert>}
          <fieldset className="card stack-sm" style={{ border: '1px solid var(--border)' }}>
            <legend className="label">1. Bạn đang cảm thấy gì?</legend>
            <div className="choice-grid">{o.emotions.map((e) => (
              <button type="button" key={e.key} className="choice" aria-pressed={f.emotion === e.key} onClick={() => setF({ ...f, emotion: e.key })}><strong>{e.label}</strong><span>{e.hint}</span></button>
            ))}</div>
          </fieldset>
          <fieldset className="card stack-sm" style={{ border: '1px solid var(--border)' }}>
            <legend className="label">2. Mức độ (1 = rất nhẹ, 10 = rất mạnh)</legend>
            <div className="scale">{Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <button type="button" key={n} aria-pressed={f.intensity === n} onClick={() => setF({ ...f, intensity: n })}>{n}</button>)}</div>
          </fieldset>
          <div className="card stack-sm">
            <div className="field"><label htmlFor="cause">3. Điều gì liên quan nhất?</label>
              <select id="cause" value={f.cause} onChange={(e) => setF({ ...f, cause: e.target.value })}><option value="">— Chọn —</option>{o.causes.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></div>
            <label className="check"><input type="checkbox" checked={f.aiUrge} onChange={(e) => setF({ ...f, aiUrge: e.target.checked })} /><span>Mình đang muốn mở chatbot AI để xử lý cảm giác này.</span></label>
            <div className="field"><label htmlFor="note">Ghi chú (không bắt buộc)</label><textarea id="note" maxLength={500} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /><span className="hint">{f.note.length}/500. Chỉ mình bạn xem. Đừng ghi thông tin nhạy cảm của người khác.</span></div>
          </div>
          <button className="btn" disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu check-in'}</button>
        </form>
      )}</Async>
      <History hist={hist} remove={remove} labels={labels} />
    </div>
  );
}

function History({ hist, remove, labels }) {
  return (
    <div className="card stack-sm">
      <h2>Lịch sử 30 ngày (chỉ mình bạn thấy)</h2>
      <Async res={hist}>{(h) => h.entries.length === 0 ? <EmptyState>Chưa có bản ghi nào.</EmptyState> : (
        <>
          <Trend entries={h.entries} />
          <ul className="list">{h.entries.slice(0, 20).map((e) => (
            <li key={e.id} className="row between">
              <div><strong>{labels[e.emotion] ?? e.emotion}</strong> · mức {e.intensity}/10 <span className="muted small">· {fmtDateTime(e.createdAt)}</span>{e.note && <div className="small muted">{e.note}</div>}</div>
              <button className="btn ghost sm" onClick={() => remove(e.id)} aria-label="Xóa bản ghi này"><Trash2 size={16} /> Xóa</button>
            </li>))}</ul>
        </>
      )}</Async>
    </div>
  );
}
