# Kiến trúc, dữ liệu và quyền riêng tư

## 1. Công nghệ
| Lớp | Lựa chọn | Lý do |
|---|---|---|
| Giao diện | React 19 + Vite + React Router, CSS thuần (design tokens) | Quen thuộc với người học HTML/CSS/JS, không phụ thuộc framework UI nặng |
| Máy chủ | Node 22, Express 5, helmet, express-rate-limit, zod 4 | Đơn giản, kiểm tra dữ liệu ở máy chủ |
| Database | PostgreSQL 16 (hoặc PGlite khi `DATABASE_URL` trống), SQL thuần + file migration | Không cần tải engine ngoài (Prisma) và chạy được ngay trên máy người mới học |
| Xác thực | Hồ sơ ẩn danh + mã khôi phục băm; tài khoản quản trị riêng (scrypt) | Không thu thập thông tin cá nhân; xem mục 4 |
| "AI" | Rule engine + cây quyết định bằng JSON | Không cần khóa API, giải thích được |

## 2. Mô hình dữ liệu (`server/src/db/migrations/001_init.sql`)
- **Trường/bản đồ:** `school_years`, `classes`, `map_areas` (tọa độ, loại, tầng + trạng thái tầng, `needs_review`), `area_features` (gợi ý thực hành gắn với khu vực – khác với phòng thật), `room_assignments` (phòng ↔ lớp **theo năm học**).
- **Người dùng:** `profiles`, `manager_classes` (người phụ trách hoạt động theo lớp), `admin_accounts`, `sessions`.
- **Thực hành (riêng tư):** `mood_entries`, `pause_sessions`, `self_care_actions`, `delay_challenges`, `scenario_attempts`, `ai_check_logs` (chỉ mục đích + màu đèn), `real_connections`, `reflections`.
- **Gamification:** `missions`, `mission_progress`, `class_activities`, `activity_participations`, `points_ledger` (sổ cái điểm, `UNIQUE(profile_id, reason_key, ref)` chống cộng trùng).
- **Khác:** `settings` (liên hệ hỗ trợ, câu hỏi còn mở), `audit_log`.
- Xóa hồ sơ xóa dây chuyền toàn bộ dữ liệu của hồ sơ đó.

## 3. Quyền truy cập
| Vai trò | Quyền |
|---|---|
| Học sinh | Chỉ đọc/ghi dữ liệu của chính mình; thấy tên các bạn cùng lớp; thấy điểm tổng của lớp |
| Người phụ trách hoạt động | Như học sinh + tạo/đóng hoạt động và ẩn nội dung chia sẻ cho **lớp được giao** |
| Quản trị viên | Cấu hình, số liệu tổng hợp, danh sách hồ sơ. **Không có API nào trả nhật ký cảm xúc hay ghi chú** (có kiểm thử) |

Bảo vệ khác: header `X-Requested-With` bắt buộc cho mọi yêu cầu ghi (chống CSRF), cookie `httpOnly` + `SameSite`, CSP chặt, giới hạn tần suất (tạo hồ sơ, khôi phục, đăng nhập quản trị, ghi dữ liệu), kiểm tra dữ liệu bằng zod, truy vấn có tham số (chống SQL injection), thoát ký tự ở giao diện (React), chống CSV injection khi xuất.

## 4. Danh tính: ID không phải xác minh
Hệ thống không có danh sách học sinh chính thức, nên **không thể xác minh một người đúng là học sinh X**. Thay vào đó:
- Hồ sơ = UUID ngẫu nhiên + mã khôi phục 16 ký tự (alphabet bỏ ký tự dễ nhầm). Chỉ lưu SHA-256 của mã.
- **Mất thiết bị/đổi máy:** nhập mã khôi phục. **Mất mã:** không khôi phục được (cố ý – không có kênh xác minh nào khác); tạo hồ sơ mới.
- Đổi mã khôi phục sẽ vô hiệu mã cũ và đăng xuất các thiết bị khác.
- Có thể bật `JOIN_CODE` để chỉ người có mã của thầy cô mới tạo được hồ sơ.
- Nếu sau này nhà trường có danh sách chính thức, nên tích hợp đăng nhập của trường thay vì tự dựng.

## 5. Điểm và bảng thành tích
- Chỉ máy chủ ghi điểm, sau khi kiểm tra điều kiện thật (VD Trạm dừng: đủ 90 giây theo đồng hồ máy chủ).
- Giới hạn: luyện tập tối đa 15 điểm/ngày; mỗi loại hoạt động có giới hạn lượt riêng (xem `server/src/data/points.json`).
- Bảng lớp: mỗi thành viên đóng góp tối đa 40/120/300 điểm (tuần/tháng/cả năm); hiển thị top 10 lớp có điểm + hàng của lớp mình; không có xếp hạng cá nhân; không dùng dữ liệu cảm xúc.
- Nhiệm vụ chỉ tính hoạt động **sau khi nhận**, và tự hoàn thành đúng một lần.

## 6. Dữ liệu bản đồ
- Nguồn: ảnh sơ đồ 2025–2026 (1041×769). Tọa độ trong `server/src/data/map-areas.json` (canvas 1041×769) được đo tay từ ảnh, **mang tính tương đối**.
- 89 khu vực (34 phòng học P1–P29, P32–P36, các phòng chức năng, cầu thang, sân, cổng...). Không tạo P.30 và P.31 vì không có trên sơ đồ.
- Phòng ↔ lớp lưu trong `room_assignments` theo năm học, chỉnh trong Quản trị. Ứng dụng không bao giờ tự giả định phòng nào của lớp nào cho năm mới.
- Tầng: nhãn "Lầu/Trệt" ở cuối hàng phòng → suy luận, `floor_status = inferred`, hiển thị "chờ xác nhận".
- `area_features`: các chấm tròn navy là **gợi ý của ứng dụng** (ví dụ "Thư viện: luyện đèn giao thông") chứ không phải chức năng có thật của căn phòng; có thể tắt từng mục.

## 7. Nội dung có thể chỉnh (không cần sửa code logic)
`server/src/data/*.json`: tình huống đèn giao thông (`scenarios.json`), nhiệm vụ (`missions.json`), quy tắc phản hồi check-in (`checkin.json`), cây quyết định (`decision.json`), điểm (`points.json`), từ khóa an toàn (`safety.json`), hành động xoa dịu (`selfcare.json`). Sửa xong khởi động lại máy chủ; nhiệm vụ mới được seed bằng `npm run seed -w server`.
> Nội dung an toàn/cảm xúc nên được giáo viên tư vấn học đường rà soát trước khi dùng.

## 8. Triển khai trên Supabase
- Giao diện (file tĩnh) ở GitHub Pages dùng `HashRouter`; API là **một Express app** chạy trong Supabase Edge Function `api` (Deno, nạp `npm:` qua `supabase/functions/api/deno.json`); mã nguồn dùng chung với bản Node (`server/src` → `npm run build:edge`).
- Khác tên miền nên **không dựa vào cookie**: máy chủ trả `sessionToken`/`adminToken` khi đăng ký/khôi phục/đăng nhập quản trị; giao diện lưu và gửi lại qua header `X-AB-Session` / `X-AB-Admin`. Cookie vẫn được hỗ trợ khi giao diện và API cùng tên miền (chạy local). Header tùy chỉnh + CORS theo `ALLOWED_ORIGINS` giữ vai trò chống CSRF.
- Supabase tự mở các bảng ở schema `public` cho khóa công khai qua PostgREST. Migration `002_lock_data_api.sql` bật RLS trên mọi bảng, không tạo policy, và thu hồi quyền của `anon`/`authenticated` (có kiểm thử với PostgreSQL thật). Edge Function kết nối bằng quyền database riêng nên không bị ảnh hưởng.
- Mã JSON nội dung được nạp bằng `import ... with { type: 'json' }` để Deno đóng gói được.

## 9. Việc còn mở / hạn chế
Xem README mục 6 và 10.
