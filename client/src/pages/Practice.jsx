import { Link } from 'react-router-dom';
import { HeartPulse, Timer, TrafficCone } from 'lucide-react';
import { Alert } from '../ui.jsx';

export default function Practice() {
  const items = [
    { to: '/practice/checkin', icon: HeartPulse, title: 'Check-in cảm xúc', text: 'Chọn cảm xúc, mức độ và nguyên nhân. Nhận phản hồi theo quy tắc, giải thích được. Bản ghi chỉ mình bạn xem.', time: '≈ 1 phút' },
    { to: '/practice/pause', icon: Timer, title: 'Trạm dừng', text: 'Bài hít thở 90 giây, hành động xoa dịu không cần màn hình và thử thách chờ 15 phút trước khi hỏi AI.', time: '90 giây – 15 phút' },
    { to: '/practice/lights', icon: TrafficCone, title: 'Đèn giao thông AI', text: 'Luyện nhận biết khi nào dùng AI được, khi nào cần kiểm chứng, khi nào nên tìm người thật.', time: '≈ 2 phút mỗi lượt' },
  ];
  return (
    <div className="stack">
      <h1>Thực hành</h1>
      <p className="muted">Ba kỹ năng nhỏ, luyện từng chút một. Không có đúng sai khi gọi tên cảm xúc.</p>
      <div className="grid cols-3">
        {items.map((i) => (
          <Link key={i.to} to={i.to} className="card link"><i.icon size={26} color="#1f3a5f" aria-hidden="true" /><h2 style={{ marginTop: '.5rem' }}>{i.title}</h2><p>{i.text}</p><span className="badge gray">{i.time}</span></Link>
        ))}
      </div>
      <Alert kind="info" title="Lưu ý"><p>Đây là công cụ thực hành, không phải điều trị hay chẩn đoán. Nếu bạn thấy quá nặng nề, hãy nói chuyện với người lớn bạn tin tưởng hoặc người phụ trách hỗ trợ học sinh ở trường.</p></Alert>
    </div>
  );
}
