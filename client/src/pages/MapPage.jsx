import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, Search } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../context.jsx';
import { Alert, Async, Tabs, useFetch } from '../ui.jsx';

const KIND_FILL = {
  classroom: '#e8eef6', office: '#eef0f4', special_room: '#e5efe9', facility: '#f3ecd9', stairs: '#d6dde8',
  toilet: '#e9ebee', yard: '#e9f1e3', gate: '#dbe3ed', stage: '#ebe6f0', path: '#f8f9fb',
};
const KIND_LABEL = {
  classroom: 'Phòng học', office: 'Văn phòng / bộ phận', special_room: 'Phòng chức năng', facility: 'Cơ sở chung', stairs: 'Cầu thang',
  toilet: 'Nhà vệ sinh', yard: 'Sân', gate: 'Cổng', stage: 'Sân khấu', path: 'Lối đi',
};
const FEATURE_ROUTE = {
  checkin: '/practice/checkin', pause: '/practice/pause', 'traffic-light': '/practice/lights', 'real-connection': '/journal',
  activities: '/activities', leaderboard: '/leaderboard', missions: '/missions', journal: '/journal',
};
const FLOOR_NOTE = { inferred: 'suy ra từ nhãn trên sơ đồ, chờ xác nhận', unknown: 'chưa rõ', confirmed: 'đã xác nhận', none: '' };

function labelOf(a) {
  if (a.kind === 'classroom') return a.class?.id ?? a.shortLabel ?? a.name;
  return a.shortLabel ?? a.name;
}

function MapSvg({ map, selected, onSelect, mineArea, query, scale }) {
  const { width, height } = map.canvas;
  const q = query.trim().toLowerCase();
  const match = (a) => !q || a.name.toLowerCase().includes(q) || (a.class?.id ?? '').toLowerCase().includes(q) || (a.shortLabel ?? '').toLowerCase().includes(q);
  return (
    <svg className="map-svg" viewBox={`0 0 ${width} ${height}`} width={Math.round(1100 * scale)} height={Math.round((1100 * scale * height) / width)} role="group" aria-label="Sơ đồ trường nhìn từ trên xuống">
      <rect x="0" y="0" width={width} height={height} fill="#fbfcfd" />
      {map.decor.filter((d) => d.type === 'fence').map((d, i) => <line key={i} x1={d.x1} y1={d.y1} x2={d.x2} y2={d.y2} stroke="#9aa9bb" strokeWidth="2" strokeDasharray="6 4" />)}
      {map.decor.filter((d) => d.type === 'flagpole').map((d, i) => <g key={i}><circle cx={d.x} cy={d.y} r="4" fill="#9aa9bb" /><line x1={d.x} y1={d.y} x2={d.x} y2={d.y - 18} stroke="#9aa9bb" strokeWidth="2" /></g>)}
      {map.areas.map((a) => {
        if (a.kind === 'floor_label') {
          const quoted = /"([^"]+)"/.exec(a.name)?.[1];
          return <text key={a.id} x={a.x + a.w / 2} y={a.y + a.h / 2} fontSize="9" fill="#55657a" textAnchor="middle" dominantBaseline="central" fontFamily="inherit">{a.shortLabel ?? quoted ?? a.name}</text>;
        }
        let label = labelOf(a);
        const fs = Math.max(8, Math.min(12, a.h * 0.5, (a.w - 4) / (label.length * 0.62)));
        const maxChars = Math.max(3, Math.floor((a.w - 4) / (fs * 0.58)));
        if (label.length > maxChars) label = `${label.slice(0, maxChars - 1).trimEnd()}…`; // tên đầy đủ có ở khung chi tiết
        const isMine = mineArea === a.id;
        const hasFeat = a.features.length > 0;
        return (
          <g key={a.id} className={`area${selected === a.id ? ' sel' : ''}${isMine ? ' mine' : ''}${match(a) ? '' : ' dim'}`} role="button" tabIndex={0}
            aria-label={`${a.name}${a.class ? `, lớp ${a.class.id}` : ''}`}
            onClick={() => onSelect(a.id)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect(a.id))}>
            <rect x={a.x} y={a.y} width={a.w} height={a.h} rx="3" fill={KIND_FILL[a.kind] ?? '#eee'} strokeDasharray={a.kind === 'path' ? '4 3' : undefined} />
            <text x={a.x + a.w / 2} y={a.y + a.h / 2} fontSize={fs} textAnchor="middle" dominantBaseline="central">{label}</text>
            {hasFeat && <circle cx={a.x + a.w - 6} cy={a.y + 6} r="4.5" fill="#1f3a5f" stroke="#fff" strokeWidth="1.5" />}
          </g>
        );
      })}
      {map.decor.filter((d) => d.type === 'label').map((d, i) => <text key={i} x={d.x} y={d.y} fontSize="13" fontWeight="700" fill="#1f3a5f" textAnchor="middle" transform={`rotate(${d.rotate ?? 0} ${d.x} ${d.y})`} fontFamily="inherit">{d.text}</text>)}
    </svg>
  );
}

function Detail({ area, myClassId }) {
  if (!area) return <div className="card muted">Chọn một khu vực trên bản đồ để xem thông tin.</div>;
  return (
    <div className="card stack-sm">
      <h2>{area.name}</h2>
      <div><span className="badge gray">{KIND_LABEL[area.kind] ?? area.kind}</span> {area.building && <span className="badge gray">{area.building}</span>}</div>
      {area.floorLabel && <p className="small">Tầng: <strong>{area.floorLabel}</strong>{FLOOR_NOTE[area.floorStatus] && <span className="muted"> ({FLOOR_NOTE[area.floorStatus]})</span>}</p>}
      {area.class && <p>Phòng của lớp <Link to={`/class/${area.class.id}`}><strong>{area.class.name}</strong></Link> năm học này.{area.class.id === myClassId && <span className="badge green" style={{ marginLeft: '.4rem' }}>Lớp của bạn</span>}</p>}
      {area.description && <p className="muted">{area.description}</p>}
      {area.features.length > 0 && <div className="feat-list"><p className="label" style={{ margin: 0 }}>Tại đây bạn có thể:</p>
        {area.features.map((f) => (
          <Link key={f.id} to={FEATURE_ROUTE[f.key] ?? '/practice'} className="card link flat"><strong>{f.title}</strong><div className="small muted">{f.description}</div></Link>))}
        <p className="hint">Chấm tròn navy trên bản đồ đánh dấu nơi gợi ý thực hành. Đây là gợi ý của ứng dụng, không phải chức năng có thật của căn phòng.</p></div>}
    </div>
  );
}

export default function MapPage() {
  const { profile } = useAuth();
  const res = useFetch(() => api.get('/map'));
  const [sel, setSel] = useState(null);
  const [q, setQ] = useState('');
  const [scale, setScale] = useState(1.2);
  const [view, setView] = useState('map');

  const data = res.data;
  const mineArea = useMemo(() => data?.areas.find((a) => a.class?.id === profile.classId)?.id ?? null, [data, profile.classId]);
  const area = data?.areas.find((a) => a.id === sel) ?? null;

  return (
    <div className="stack">
      <h1>Bản đồ trường</h1>
      <Async res={res}>{(m) => (
        <>
          <div className="map-tools">
            <div className="row" style={{ flex: 1, minWidth: 220, flexWrap: 'nowrap' }}><Search size={18} aria-hidden="true" /><label className="sr-only" htmlFor="ms">Tìm lớp hoặc phòng</label>
              <input id="ms" type="text" placeholder="Tìm lớp hoặc phòng (ví dụ 11A3, thư viện)" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            {mineArea && <button className="btn secondary" onClick={() => { setSel(mineArea); setQ(''); }}>Phòng lớp {profile.classId}</button>}
            <Tabs value={view} onChange={setView} tabs={[{ key: 'map', label: 'Bản đồ' }, { key: 'list', label: 'Danh sách' }]} />
          </div>
          {view === 'map' ? (
            <div className="map-layout">
              <div className="stack-sm">
                <div className="row">
                  <button className="btn secondary sm" onClick={() => setScale((s) => Math.max(.7, +(s - .2).toFixed(1)))} aria-label="Thu nhỏ"><Minus size={16} /></button>
                  <button className="btn secondary sm" onClick={() => setScale((s) => Math.min(2.2, +(s + .2).toFixed(1)))} aria-label="Phóng to"><Plus size={16} /></button>
                  <span className="muted small">Cuộn hoặc vuốt để xem toàn bộ bản đồ.</span>
                </div>
                <div className="map-scroll" tabIndex={0} aria-label="Vùng cuộn của bản đồ"><MapSvg map={m} selected={sel} onSelect={setSel} mineArea={mineArea} query={q} scale={scale} /></div>
                <div className="legend">{Object.entries(KIND_LABEL).filter(([k]) => m.areas.some((a) => a.kind === k)).map(([k, v]) => <span key={k}><i style={{ background: KIND_FILL[k] }} />{v}</span>)}<span><i style={{ background: '#1f3a5f' }} />Lớp của bạn</span></div>
              </div>
              <Detail area={area} myClassId={profile.classId} />
            </div>
          ) : (
            <div className="grid cols-2">
              {['Dãy A', 'Dãy B', 'Dãy C', null].map((b) => {
                const items = m.areas.filter((a) => a.kind !== 'floor_label' && (a.building ?? null) === b);
                if (!items.length) return null;
                return <div key={b ?? 'khac'} className="card"><h3>{b ?? 'Khu vực chung'}</h3><ul className="list">{items.map((a) => <li key={a.id}><button className="btn ghost sm" onClick={() => { setSel(a.id); setView('map'); }}>{a.name}{a.class ? ` · ${a.class.id}` : ''}</button></li>)}</ul></div>;
              })}
            </div>
          )}
          <Alert kind="info" title={`Năm học ${m.schoolYear?.label ?? ''}`}><p>{m.note} Việc phòng nào thuộc lớp nào được lưu theo từng năm học và do quản trị viên cập nhật; ứng dụng không tự suy đoán.</p></Alert>
        </>
      )}</Async>
    </div>
  );
}
