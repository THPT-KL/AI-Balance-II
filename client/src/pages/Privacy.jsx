import { Alert } from '../ui.jsx';

export default function Privacy() {
  return (
    <div className="public-wrap stack">
      <h1>Quyền riêng tư và dữ liệu</h1>
      <Alert kind="warn" title="Trước khi dùng thật với học sinh"><p>Đây là bản phần mềm do nhà trường tự triển khai. Khi dùng với học sinh chưa đủ 18 tuổi, nhà trường cần có sự đồng ý của phụ huynh/người giám hộ theo quy định hiện hành và người quản trị cần điền thông tin liên hệ hỗ trợ đã được xác minh trong phần Cài đặt quản trị.</p></Alert>
      <div className="card"><h2>Dữ liệu được lưu</h2><ul>
        <li>Tên hiển thị và lớp (bạn tự nhập, có thể dùng biệt danh).</li>
        <li>Mã khôi phục: chỉ lưu bản băm một chiều, không thể xem lại.</li>
        <li>Nhật ký bạn tạo: check-in cảm xúc, ghi chú, kết nối thật, bản nhìn lại, kết quả luyện tập, điểm.</li>
        <li>Không thu thập email, số điện thoại, địa chỉ, vị trí, ảnh hay nội dung bạn gõ vào ô "chủ đề" của công cụ kiểm tra AI.</li></ul></div>
      <div className="card"><h2>Ai xem được gì</h2><ul>
        <li>Nhật ký cảm xúc, ghi chú và bản nhìn lại: chỉ mình bạn.</li>
        <li>Bạn cùng lớp: chỉ thấy tên hiển thị trong danh sách lớp và những nội dung bạn chủ động chọn chia sẻ.</li>
        <li>Bảng thành tích: chỉ hiển thị điểm theo lớp, không có xếp hạng cá nhân.</li>
        <li>Quản trị viên: chỉ thấy số liệu tổng hợp, danh sách hồ sơ (tên, lớp, vai trò). Giao diện quản trị không hiển thị dữ liệu cảm xúc hay nội dung riêng tư.</li></ul></div>
      <div className="card"><h2>Quyền của bạn</h2><ul>
        <li>Xem và tải toàn bộ nhật ký của mình (mục Nhật ký → Dữ liệu).</li>
        <li>Xóa từng bản ghi, hoặc xóa toàn bộ hồ sơ và dữ liệu (mục Hồ sơ).</li>
        <li>Mã khôi phục không thay thế việc xác minh danh tính: ai có mã đều vào được hồ sơ, vì vậy hãy giữ kín.</li></ul></div>
      <div className="card"><h2>Giới hạn của ứng dụng</h2><ul>
        <li>Không phải công cụ y tế hay tâm lý, không chẩn đoán, không thay thế thầy cô hay chuyên gia.</li>
        <li>Không dùng AI tạo sinh; phản hồi lấy từ quy tắc biên soạn sẵn.</li>
        <li>Nếu bạn đang gặp nguy hiểm hoặc có ý nghĩ làm hại bản thân, hãy nói ngay với người lớn bạn tin tưởng hoặc gọi số khẩn cấp tại địa phương.</li></ul></div>
    </div>
  );
}
