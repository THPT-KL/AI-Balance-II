import { Link } from 'react-router-dom';
import { HeartPulse, Timer, TrafficCone, Map as MapIcon, Target, Users } from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../context.jsx';
import { Async, useFetch } from '../ui.jsx';

export default function Home() {
  const { profile } = useAuth();
  const sum = useFetch(() => api.get('/journal/summary'));
  const quick = [
    { to: '/practice/checkin', icon: HeartPulse, title: 'Check-in cảm xúc', text: 'Gọi tên điều bạn đang cảm thấy.' },
    { to: '/practice/pause', icon: Timer, title: 'Trạm dừng 90 giây', text: 'Hít thở, rồi mới quyết định.' },
    { to: '/practice/lights', icon: TrafficCone, title: 'Đèn giao thông AI', text: 'Nên hỏi AI, kiểm chứng hay tìm người thật?' },
    { to: '/map', icon: MapIcon, title: 'Bản đồ trường', text: 'Tìm phòng học và các điểm thực hành.' },
    { to: '/missions', icon: Target, title: 'Nhiệm vụ', text: 'Chương trình 4 tuần, nhận theo tốc độ của bạn.' },
    { to: '/class', icon: Users, title: 'Lớp học', text: 'Hoạt động và thành tích của lớp.' },
  ];
  return (
    <div className="stack">
      <div><h1>Chào {profile.displayName}</h1><p className="muted">Lớp {profile.classId}. Hôm nay bạn muốn bắt đầu từ đâu?</p></div>
      <Async res={sum}>{(s) => (
        <div className="grid cols-3">
          <div className="card"><div className="stat">{s.points.total}</div><div className="muted small">Tổng điểm cá nhân ({s.points.week} trong 7 ngày)</div></div>
          <div className="card"><div className="stat">{s.activeDays28}/28</div><div className="muted small">Ngày có thực hành trong 28 ngày gần nhất</div></div>
          <div className="card"><div className="stat">{s.totals.missionsDone}</div><div className="muted small">Nhiệm vụ đã hoàn thành</div></div>
        </div>
      )}</Async>
      <div className="grid cols-3">
        {quick.map((q) => (
          <Link key={q.to} to={q.to} className="card link"><q.icon size={24} aria-hidden="true" color="#1f3a5f" /><h3 style={{ marginTop: '.5rem' }}>{q.title}</h3><p className="muted small" style={{ margin: 0 }}>{q.text}</p></Link>
        ))}
      </div>
      <p className="muted small">Số "ngày có thực hành" chỉ để bạn nhìn lại, không phải chuỗi bắt buộc. Bỏ lỡ một ngày không sao cả.</p>
    </div>
  );
}
