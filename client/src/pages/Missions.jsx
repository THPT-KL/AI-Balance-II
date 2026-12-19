import { useState } from 'react';
import { Check } from 'lucide-react';
import { api } from '../api.js';
import { useToast } from '../context.jsx';
import { Alert, Async, ProgressBar, Tabs, useFetch } from '../ui.jsx';

const STATE = { available: ['Chưa nhận', 'gray'], in_progress: ['Đang làm', 'yellow'], completed: ['Hoàn thành', 'green'] };

function MissionCard({ m, onChange }) {
  const toast = useToast();
  const act = async (path) => { try { await api.post(`/missions/${m.id}/${path}`); onChange(); } catch (e) { toast.error(e.message); } };
  const [label, cls] = STATE[m.state];
  return (
    <div className="card stack-sm">
      <div className="row between"><h3 style={{ margin: 0 }}>{m.title}</h3><span className={`badge ${cls}`}>{m.state === 'completed' && <Check size={14} />}{label}</span></div>
      <p className="muted small" style={{ margin: 0 }}>Tuần {m.week} · {m.points} điểm</p>
      <p style={{ margin: 0 }}>{m.goal}</p>
      <p style={{ margin: 0 }}><strong>Việc cần làm:</strong> {m.content}</p>
      <details><summary>Hướng dẫn</summary><p className="small">{m.instructions}</p></details>
      {m.parts && <div className="stack-sm">{m.parts.map((p) => <div key={p.key}><div className="small row between"><span>{p.label}</span><span>{Math.min(p.current, p.target)}/{p.target}</span></div><ProgressBar percent={(Math.min(p.current, p.target) / p.target) * 100} label={p.label} /></div>)}</div>}
      {m.state === 'completed' && m.feedback && <Alert kind="ok"><p>{m.feedback}</p></Alert>}
      <div className="row">
        {m.state === 'available' && <button className="btn" onClick={() => act('accept')}>Nhận nhiệm vụ</button>}
        {m.state === 'in_progress' && <button className="btn ghost sm" onClick={() => act('leave')}>Bỏ nhiệm vụ này (tính lại từ đầu khi nhận lại)</button>}
      </div>
    </div>
  );
}

export default function Missions() {
  const res = useFetch(() => api.get('/missions'));
  const [group, setGroup] = useState('all');
  return (
    <div className="stack">
      <h1>Nhiệm vụ</h1>
      <Async res={res}>{(d) => {
        const list = d.missions.filter((m) => group === 'all' || m.group === group);
        return (
          <>
            <Alert kind="info"><p>{d.note} Tuần gợi ý cho bạn: <strong>tuần {d.suggestedWeek}</strong>.</p></Alert>
            <Tabs value={group} onChange={setGroup} tabs={[{ key: 'all', label: 'Tất cả' }, ...d.groups.map((g) => ({ key: g.key, label: g.title }))]} />
            {group !== 'all' && <p className="muted">{d.groups.find((g) => g.key === group)?.description}</p>}
            <div className="grid cols-2">{list.map((m) => <MissionCard key={m.id} m={m} onChange={res.reload} />)}</div>
          </>
        );
      }}</Async>
    </div>
  );
}
