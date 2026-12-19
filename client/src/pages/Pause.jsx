import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useToast } from '../context.jsx';
import { Alert, Async, Tabs, mmss, useFetch } from '../ui.jsx';

// Nhịp thở hộp 4-4-4-4: hít vào, giữ, thở ra, giữ.
const PHASES = [
  { label: 'Hít vào', cls: 'big' }, { label: 'Giữ', cls: 'big' }, { label: 'Thở ra', cls: 'small' }, { label: 'Giữ', cls: 'small' },
];

function Breathing({ onDone }) {
  const toast = useToast();
  const [session, setSession] = useState(null);
  const [left, setLeft] = useState(0);
  const [phase, setPhase] = useState(0);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const endAt = useRef(0);

  const start = async () => {
    setBusy(true);
    try {
      const s = await api.post('/practice/pause/start');
      setSession(s); setDone(false); setResult(null);
      endAt.current = Date.now() + s.targetSeconds * 1000; // đồng hồ hiển thị; máy chủ mới là bên xác nhận
      setLeft(s.targetSeconds);
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  useEffect(() => {
    if (!session || done) return undefined;
    const t = setInterval(() => {
      const rest = Math.ceil((endAt.current - Date.now()) / 1000);
      setLeft(Math.max(0, rest));
      setPhase(Math.floor((Math.max(0, session.targetSeconds - rest) % 16) / 4));
      if (rest <= 0) { setDone(true); clearInterval(t); }
    }, 250);
    return () => clearInterval(t);
  }, [session, done]);

  const finish = useCallback(async (reflection) => {
    setBusy(true);
    try {
      let res;
      try { res = await api.post(`/practice/pause/${session.id}/finish`, { reflection }); }
      catch (e) {
        // Đồng hồ máy chủ chạy chậm hơn đôi chút: chờ phần còn lại rồi thử lại một lần.
        if (e.code === 'PAUSE_TOO_EARLY' && e.extra.remainingSeconds <= 5) {
          await new Promise((r) => setTimeout(r, (e.extra.remainingSeconds + 1) * 1000));
          res = await api.post(`/practice/pause/${session.id}/finish`, { reflection });
        } else throw e;
      }
      toast.reward(res); setResult(res); onDone?.();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  }, [session, toast, onDone]);

  const abandon = async () => {
    try { await api.post(`/practice/pause/${session.id}/abandon`); } catch { /* bỏ qua */ }
    setSession(null);
  };

  if (result) return <div className="stack"><Alert kind="ok" title="Bạn đã hoàn thành Trạm dừng"><p>Cảm ơn bạn đã dành 90 giây cho chính mình.</p></Alert><button className="btn secondary" onClick={() => { setSession(null); setResult(null); }}>Làm lại</button></div>;

  if (!session) {
    return (
      <div className="stack">
        <p>Hít thở theo nhịp 4-4-4-4 trong 90 giây: hít vào 4 giây, giữ 4 giây, thở ra 4 giây, giữ 4 giây. Không cần làm hoàn hảo.</p>
        <button className="btn" onClick={start} disabled={busy}>Bắt đầu 90 giây</button>
        <p className="small muted">Thời gian được máy chủ tính, nên chỉ hoàn thành khi bạn thật sự dừng đủ 90 giây.</p>
      </div>
    );
  }

  if (done) {
    return (
      <div className="stack">
        <h3>Đã đủ 90 giây. Bạn thấy thế nào?</h3>
        <div className="row">
          <button className="btn secondary" disabled={busy} onClick={() => finish('calmer')}>Bình tĩnh hơn một chút</button>
          <button className="btn secondary" disabled={busy} onClick={() => finish('same')}>Gần như không đổi</button>
          <button className="btn secondary" disabled={busy} onClick={() => finish('unsure')}>Mình chưa chắc</button>
        </div>
        <p className="small muted">{session.note}</p>
      </div>
    );
  }

  const p = PHASES[phase];
  return (
    <div className="stack">
      <div className="breath-wrap">
        <div className={`breath ${p.cls}`} aria-live="off"><div><span className="count">{mmss(left)}</span>{p.label}</div></div>
      </div>
      <div className="center"><button className="btn ghost" onClick={abandon}>Dừng lại</button></div>
      <p className="small muted center">Có thể nhắm mắt hoặc nhìn một điểm cố định. Nếu thấy chóng mặt, hãy thở bình thường.</p>
    </div>
  );
}

function SelfCare() {
  const toast = useToast();
  const res = useFetch(() => api.get('/practice/self-care'));
  const pick = async (key) => {
    try {
      const r = await api.post('/practice/self-care', { actionKey: key });
      toast.reward(r);
      if (r.alreadyToday) toast.info('Hôm nay bạn đã ghi hành động này rồi.');
      res.reload();
    } catch (e) { toast.error(e.message); }
  };
  return (
    <Async res={res}>{(d) => (
      <div className="stack">
        <p>Chọn một việc nhỏ, không cần màn hình, rồi nhấn để ghi nhận sau khi bạn đã làm xong.</p>
        <div className="choice-grid">{d.actions.map((a) => (
          <button key={a.key} className="choice" aria-pressed={d.doneToday.includes(a.key)} onClick={() => pick(a.key)}>
            <strong>{a.label}</strong><span>{d.doneToday.includes(a.key) ? 'Đã ghi hôm nay' : 'Nhấn khi đã làm xong'}</span>
          </button>))}</div>
      </div>
    )}</Async>
  );
}

function Delay() {
  const toast = useToast();
  const res = useFetch(() => api.get('/practice/delay/active'));
  const [left, setLeft] = useState(null);
  const endAt = useRef(0);
  const active = res.data?.active;

  useEffect(() => {
    if (!active) { setLeft(null); return undefined; }
    endAt.current = Date.now() + active.remainingSeconds * 1000;
    const t = setInterval(() => setLeft(Math.max(0, Math.ceil((endAt.current - Date.now()) / 1000))), 500);
    setLeft(active.remainingSeconds);
    return () => clearInterval(t);
  }, [active]);

  const act = async (fn) => { try { const r = await fn(); if (r) toast.reward(r); res.reload(); } catch (e) { toast.error(e.message); } };
  return (
    <Async res={res}>{(d) => (
      <div className="stack">
        {!d.active && <>
          <p>Khi muốn hỏi AI ngay, hãy thử chờ 15 phút trước. Trong lúc chờ, làm việc khác hoặc nói chuyện với một người thật. Sau đó tự hỏi: mình còn cần hỏi không, hay hỏi cụ thể hơn?</p>
          <button className="btn" onClick={() => act(() => api.post('/practice/delay/start'))}>Bắt đầu chờ 15 phút</button>
        </>}
        {d.active && left > 0 && <>
          <div className="card center"><div className="stat">{mmss(left)}</div><p className="muted">Hãy làm một việc khác. Bạn có thể rời trang này, đồng hồ vẫn chạy.</p></div>
          <button className="btn ghost" onClick={() => act(() => api.post(`/practice/delay/${d.active.id}/cancel`))}>Hủy thử thách</button>
        </>}
        {d.active && left === 0 && <>
          <h3>Đã chờ đủ 15 phút. Kết quả của bạn là gì?</h3>
          <p className="small muted">Bạn tự báo kết quả. Không có lựa chọn nào là "sai".</p>
          <div className="stack-sm">{d.outcomes.map((o) => <button key={o.key} className="choice" onClick={() => act(() => api.post(`/practice/delay/${d.active.id}/complete`, { outcome: o.key }))}><strong>{o.label}</strong></button>)}</div>
        </>}
      </div>
    )}</Async>
  );
}

export default function PausePage() {
  const [tab, setTab] = useState('breath');
  return (
    <div className="stack">
      <h1>Trạm dừng</h1>
      <Alert kind="info"><p>Đây là bài thực hành hỗ trợ, không phải phương pháp điều trị. Cảm xúc không nhất thiết biến mất sau 90 giây, và điều đó hoàn toàn bình thường.</p></Alert>
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'breath', label: 'Hít thở 90 giây' }, { key: 'care', label: 'Hành động xoa dịu' }, { key: 'delay', label: 'Chờ 15 phút' }]} />
      <div className="card">{tab === 'breath' ? <Breathing /> : tab === 'care' ? <SelfCare /> : <Delay />}</div>
    </div>
  );
}
