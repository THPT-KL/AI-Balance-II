import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy } from 'lucide-react';
import { api } from '../api.js';
import { useToast } from '../context.jsx';
import { Alert, Async, LIGHT_LABEL, LightBadge, SafetyBanner, Tabs, copyText, useFetch } from '../ui.jsx';

function LightButtons({ onPick, disabled }) {
  return (
    <div className="light-btns">
      {['green', 'yellow', 'red'].map((l) => (
        <button key={l} className={`light-btn ${l}`} disabled={disabled} onClick={() => onPick(l)}><span className="dot" aria-hidden="true" />{LIGHT_LABEL[l]}</button>
      ))}
    </div>
  );
}

const HINT = { green: 'Dùng AI được, kèm kiểm chứng nhẹ.', yellow: 'Cần thận trọng và kiểm chứng.', red: 'Nên dừng và tìm người thật hoặc tự làm.' };

function Scenarios() {
  const toast = useToast();
  const list = useFetch(() => api.get('/practice/scenarios'));
  const [idx, setIdx] = useState(0);
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);

  const scenarios = list.data?.scenarios ?? [];
  const ordered = useMemo(() => [...scenarios.filter((s) => !s.solved), ...scenarios.filter((s) => s.solved)], [list.data]); // eslint-disable-line
  const cur = ordered[idx % Math.max(1, ordered.length)];

  async function pick(light) {
    setBusy(true);
    try { const r = await api.post(`/practice/scenarios/${cur.id}/answer`, { light }); setRes(r); toast.reward(r); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  }
  const next = () => { setRes(null); setIdx((i) => i + 1); list.reload(); };

  return (
    <Async res={list}>{(d) => !cur ? null : (
      <div className="stack">
        <div className="row between"><span className="badge">Tình huống {(idx % ordered.length) + 1}/{ordered.length}</span><span className="muted small">Đã giải đúng {d.scenarios.filter((s) => s.solved).length}/{d.scenarios.length}</span></div>
        <div className="card"><p style={{ fontSize: '1.1rem', margin: 0 }}>{cur.text}</p></div>
        {!res && <><p className="label">Theo bạn, đây là đèn nào?</p><LightButtons onPick={pick} disabled={busy} />
          <ul className="small muted"><li>Xanh: {HINT.green}</li><li>Vàng: {HINT.yellow}</li><li>Đỏ: {HINT.red}</li></ul></>}
        {res && <div className={`light-result ${res.correctLight}`}>
          <h3>{res.correct ? 'Đúng rồi!' : 'Chưa khớp với gợi ý'} <LightBadge light={res.correctLight} /></h3>
          <p>{res.explanation}</p>
          {!res.correct && <p className="small muted">Bạn chọn {LIGHT_LABEL[res.chosen]}. Mỗi tình huống có thể có góc nhìn khác nhau; hãy đọc lý do để rút ra nguyên tắc.</p>}
          {res.contacts && <Alert kind="danger" title="Thông tin hỗ trợ"><p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{res.contacts}</p></Alert>}
          <button className="btn" onClick={next}>Tình huống tiếp theo</button>
        </div>}
      </div>
    )}</Async>
  );
}

function Check() {
  const toast = useToast();
  const opts = useFetch(() => api.get('/practice/ai-check/options'));
  const [purpose, setPurpose] = useState('');
  const [answers, setAnswers] = useState({});
  const [topic, setTopic] = useState('');
  const [out, setOut] = useState(null);
  const [busy, setBusy] = useState(false);

  async function run(e) {
    e.preventDefault(); setBusy(true);
    try { const r = await api.post('/practice/ai-check', { purpose, answers, topic: topic || undefined }); setOut(r); toast.reward(r); } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  }

  return (
    <Async res={opts}>{(o) => out ? (
      <div className="stack">
        <SafetyBanner safety={out.safety} />
        <div className={`light-result ${out.result.light}`}>
          <h3>{out.result.title} <LightBadge light={out.result.light} /></h3>
          <p className="label">Vì sao?</p><ul>{out.result.why.map((w, i) => <li key={i}>{w}</li>)}</ul>
          <p className="label">Bạn có thể làm gì thay thế / kèm theo</p><ul>{out.result.doInstead.map((w, i) => <li key={i}>{w}</li>)}</ul>
          {out.result.template && <>
            <p className="label">Gợi ý cách hỏi (thay phần trong {'{ }'} bằng nội dung của bạn)</p>
            <div className="template">{out.result.template.replace('{topic}', topic || '{chủ đề của bạn}')}</div>
            <button className="btn secondary sm" style={{ marginTop: '.5rem' }} onClick={async () => toast.info((await copyText(out.result.template.replace('{topic}', topic || '{chủ đề của bạn}'))) ? 'Đã sao chép.' : 'Không sao chép được.')}><Copy size={16} /> Sao chép</button>
          </>}
          <details style={{ marginTop: '.8rem' }}><summary>Quy tắc đã áp dụng (minh bạch)</summary>
            <ul className="small">{out.result.trace.map((t, i) => <li key={i}><code>{t.id}</code>: {t.reason}</li>)}</ul></details>
        </div>
        <button className="btn secondary" onClick={() => setOut(null)}>Kiểm tra lại</button>
      </div>
    ) : (
      <form className="stack" onSubmit={run}>
        <Alert kind="info"><p>{o.how}</p></Alert>
        <div className="field"><label htmlFor="pp">Bạn định dùng AI để làm gì?</label>
          <select id="pp" value={purpose} onChange={(e) => setPurpose(e.target.value)} required><option value="">— Chọn mục đích —</option>{o.purposes.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</select></div>
        <fieldset className="card stack-sm" style={{ border: '1px solid var(--border)' }}><legend className="label">Điều nào đúng với bạn lúc này? (không bắt buộc)</legend>
          {o.questions.map((q) => <label key={q.key} className="check"><input type="checkbox" checked={Boolean(answers[q.key])} onChange={(e) => setAnswers({ ...answers, [q.key]: e.target.checked })} /><span>{q.label}</span></label>)}</fieldset>
        <div className="field"><label htmlFor="tp">Chủ đề (không bắt buộc, chỉ dùng để điền vào gợi ý)</label><input id="tp" type="text" maxLength={200} value={topic} onChange={(e) => setTopic(e.target.value)} />
          <span className="hint">Nội dung này không được lưu. Chỉ mục đích và màu đèn được ghi lại cho nhật ký của bạn.</span></div>
        <button className="btn" disabled={busy || !purpose}>Kiểm tra</button>
      </form>
    )}</Async>
  );
}

function How() {
  const d = useFetch(() => api.get('/practice/how-it-works'));
  return (
    <Async res={d}>{(h) => (
      <div className="stack">
        <Alert kind="info" title="Ứng dụng này có dùng AI không?"><p>{h.note}</p></Alert>
        <div className="card"><h3>Check-in cảm xúc</h3><p>{h.checkin.how}</p>
          <ul>{h.checkin.rules.map((r) => <li key={r.id}>{r.message}</li>)}</ul></div>
        <div className="card"><h3>Đèn giao thông</h3><p>{h.trafficLight.how}</p>
          <ul>{h.trafficLight.purposes.map((p) => <li key={p.key}>{p.label}: <LightBadge light={p.light} /></li>)}</ul></div>
        <div className="card"><h3>Cách tính điểm</h3><ul>{h.points.explain.map((t, i) => <li key={i}>{t}</li>)}</ul>
          <p>Xem thêm tại <Link to="/leaderboard">Bảng thành tích</Link>.</p></div>
      </div>
    )}</Async>
  );
}

export default function Lights() {
  const [tab, setTab] = useState('scenarios');
  return (
    <div className="stack">
      <h1>Đèn giao thông AI</h1>
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'scenarios', label: 'Luyện tình huống' }, { key: 'check', label: 'Kiểm tra trước khi hỏi AI' }, { key: 'how', label: 'Cách hoạt động' }]} />
      {tab === 'scenarios' ? <Scenarios /> : tab === 'check' ? <Check /> : <How />}
    </div>
  );
}
