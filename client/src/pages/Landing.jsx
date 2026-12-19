import { Link, Navigate } from 'react-router-dom';
import { Spinner } from '../ui.jsx';
import { useAuth } from '../context.jsx';

export default function Landing() {
  const { profile, loading, config } = useAuth();
  if (loading) return <div className="public-wrap"><Spinner /></div>;
  if (profile) return <Navigate to="/home" replace />;
  return (
    <div className="public-wrap stack">
      <section className="hero stack-sm">
        <p className="small" style={{ opacity: .85, margin: 0 }}>{config?.schoolName ?? 'Trường THPT'} · Năm học {config?.schoolYear}</p>
        <h1>AI Balance</h1>
        <p>Nơi luyện thói quen gọi tên cảm xúc, dừng lại một nhịp, và dùng AI có chủ đích thay vì theo phản xạ. Không phải trò chơi, không thay thế sự hỗ trợ của thầy cô hay chuyên gia.</p>
        <div className="row"><Link className="btn" to="/join">Tạo hồ sơ để bắt đầu</Link><Link className="btn secondary" to="/recover">Tôi đã có mã khôi phục</Link></div>
      </section>
      <section className="grid cols-2">
        <div className="card"><h3>Riêng tư mặc định</h3><p>Chỉ cần tên hiển thị và lớp. Nhật ký cảm xúc chỉ mình bạn xem được, không xuất hiện trên bảng thành tích hay bản đồ.</p></div>
        <div className="card"><h3>Không dùng AI tạo sinh</h3><p>Phản hồi chọn từ quy tắc biên soạn sẵn và giải thích được. Ứng dụng không chẩn đoán tâm lý.</p></div>
        <div className="card"><h3>Bản đồ trường</h3><p>Xem sơ đồ trường, tìm phòng học của lớp và các điểm thực hành trong khuôn viên.</p></div>
        <div className="card"><h3>Điểm do máy chủ ghi</h3><p>Điểm chỉ tính khi bạn thật sự hoàn thành hoạt động, có giới hạn mỗi ngày để không cần "cày".</p></div>
      </section>
      <p className="footer">Bạn là quản trị viên? <Link to="/admin">Đăng nhập quản trị</Link> · <Link to="/privacy">Quyền riêng tư</Link></p>
    </div>
  );
}
