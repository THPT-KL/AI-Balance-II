# AI Balance – Môi trường học đường tương tác

Ứng dụng web cho học sinh THPT (demo: Trường THPT Kiên Lương): gọi tên cảm xúc, dừng lại 90 giây, dùng AI có chủ đích (đèn giao thông), nhiệm vụ 4 tuần, hoạt động lớp và **bản đồ trường 2D** dựng từ dữ liệu.

> **Muốn app chạy 24/7 khi máy bạn tắt?** Làm theo **[HUONG-DAN-SUPABASE.md](HUONG-DAN-SUPABASE.md)**: giao diện đặt ở GitHub Pages, máy chủ API là Supabase Edge Function, dữ liệu ở Supabase PostgreSQL. Phần dưới đây là cách chạy trên máy bạn để học, thử nghiệm và sửa code.
>
> **Đã kiểm chứng ở môi trường của mình (Linux, Node 22):** 46 bài kiểm thử tự động đạt trên cả PGlite lẫn PostgreSQL 16 thật; API chạy được cả dưới Deno (môi trường của Edge Function), giao diện ở địa chỉ khác gọi qua CORS; đã duyệt thử bằng Chrome (đăng ký, bản đồ, check-in, Trạm dừng, đèn giao thông, nhiệm vụ, nhật ký, khôi phục hồ sơ, quản trị, giao diện điện thoại).
> **Chưa kiểm chứng:** chạy trên Windows 10, chạy thật trên tài khoản Supabase/GitHub của bạn, script giải nén PowerShell.

---

## 1. Cài đặt và chạy trên máy bạn (Windows 10, PowerShell hoặc terminal của VS Code)

Bạn đã có Node.js và npm. Kiểm tra bằng:

```powershell
node -v    # cần v20 trở lên (đã thử với v22)
npm -v
```

**Bước 1 – Giải nén** file zip (xem mục 7), rồi mở thư mục `ai-balance` bằng VS Code (`File > Open Folder`).

**Bước 2 – Cài thư viện.** Mở terminal (`Ctrl + ~`), đảm bảo đang ở thư mục `ai-balance`:

```powershell
npm install
```
Lệnh này đọc `package.json` và tải mọi thư viện vào thư mục `node_modules` (mất vài phút lần đầu). Không sửa gì ngoài `node_modules` và `package-lock.json`.

**Bước 3 – Tạo file cấu hình `.env`:**

```powershell
Copy-Item .env.example .env
```
Mở `.env` trong VS Code và điền tối thiểu:
```
ADMIN_USERNAME=admin
ADMIN_PASSWORD=mot-mat-khau-dai-it-nhat-10-ky-tu
```
> Không bao giờ đưa file `.env` lên Git hay gửi cho người khác (`.gitignore` đã chặn sẵn).

**Bước 4 – Chạy chế độ phát triển:**

```powershell
npm run dev
```
Mở trình duyệt: **http://localhost:5173** (giao diện, tự tải lại khi sửa code). Máy chủ API chạy ở cổng 3000.

Lần chạy đầu, ứng dụng tự tạo database, tạo 34 lớp (12A1–12A11, 11A1–11A12, 10A1–10A11), dữ liệu bản đồ, nhiệm vụ và tài khoản quản trị. Dừng bằng `Ctrl + C`.

### Database mặc định là PGlite
Để bạn chạy được ngay không cần cài gì thêm, nếu `DATABASE_URL` để trống thì dữ liệu lưu trong thư mục `server/data/pglite` (một PostgreSQL chạy ngay trong Node). Muốn dùng PostgreSQL thật (pgAdmin bạn đã cài): tạo database rỗng tên `aibalance` rồi điền vào `.env`:

```
DATABASE_URL=postgres://postgres:MAT_KHAU_CUA_BAN@localhost:5432/aibalance
```
Chạy lại `npm run dev`; ứng dụng tự tạo bảng. (Đã kiểm thử với PostgreSQL 16.)

## 2. Chạy bản "thật" (production) trên máy

```powershell
npm run build     # đóng gói giao diện vào client/dist
npm start         # máy chủ vừa chạy API vừa phục vụ giao diện: http://localhost:3000
```

## 3. Chạy kiểm thử

```powershell
npm test
```
Kết quả mong đợi: `# pass 43`, `# fail 0`, (3 bài kiểm tra khóa dữ liệu Supabase chỉ chạy khi có PostgreSQL thật; với `TEST_DATABASE_URL` sẽ là `# pass 46`). Các bài kiểm thử nằm ở `server/test/core.test.js`. Muốn thử với PostgreSQL thật (PowerShell):
```powershell
$env:TEST_DATABASE_URL="postgres://postgres:MAT_KHAU@localhost:5432/aibalance_test"; npm test
```
(Database `aibalance_test` sẽ bị **xóa sạch** mỗi lần chạy – chỉ dùng database thử nghiệm riêng.)

## 4. Quản trị

Vào **http://localhost:5173/admin** (hoặc `/admin` trên cổng 3000), đăng nhập bằng tài khoản trong `.env`. Quản trị viên có thể:
- xem số liệu tổng hợp (không có nhật ký cảm xúc hay nội dung riêng tư của học sinh);
- tạo/đóng hoạt động, bật/tắt nhiệm vụ và chỉnh điểm;
- xác nhận dữ liệu bản đồ, gán **phòng ↔ lớp theo từng năm học**;
- phân quyền "người phụ trách hoạt động" cho một học sinh theo lớp;
- đặt **thông tin liên hệ hỗ trợ** hiển thị khi có dấu hiệu cần giúp đỡ;
- xem nhật ký thao tác quản trị.

Tạo thêm quản trị viên: `npm run admin:create -w server` (hỏi tên và mật khẩu).

## 5. Cách ứng dụng bảo vệ học sinh (tóm tắt, chi tiết ở `docs/KIEN-TRUC.md`)

- Chỉ thu **tên hiển thị + lớp**. Không email, số điện thoại, vị trí, ảnh.
- **ID ≠ xác minh danh tính.** Hồ sơ gắn với một mã khôi phục 16 ký tự (chỉ lưu bản băm). Ai có mã đều vào được hồ sơ đó; mất mã thì không lấy lại được (có thể tạo hồ sơ mới). Giao diện nói rõ điều này.
- Nhật ký cảm xúc **chỉ chủ hồ sơ xem được**; không xuất hiện trên bảng thành tích, bản đồ, danh sách lớp hay trang quản trị.
- **Không dùng AI tạo sinh, không cần khóa API.** Phản hồi chọn bằng quy tắc, có nút "Vì sao?" hiển thị quy tắc đã áp dụng.
- Điểm chỉ do **máy chủ** ghi, có giới hạn ngày/tuần/tháng, chống bấm lặp; bảng thành tích chỉ theo **lớp**, mỗi thành viên bị giới hạn điểm đóng góp.
- Phát hiện từ khóa nguy cơ trong ghi chú → hiển thị lời nhắn hỗ trợ và liên hệ do nhà trường đặt. Ứng dụng **không chẩn đoán**.

## 6. Việc BẠN cần làm trước khi dùng thật với học sinh

1. **Điền thông tin hỗ trợ đã xác minh** ở Quản trị → Cài đặt. Số 111/115 có sẵn trong phần mềm chỉ là gợi ý chưa được xác minh; không có số điện thoại hay phòng tư vấn thật nào được tự bịa ra.
2. **Xin sự đồng ý** của nhà trường và phụ huynh/người giám hộ theo quy định (học sinh dưới 18 tuổi).
3. Khi đưa lên Internet: đặt `JOIN_CODE` để không ai ngoài trường tạo được hồ sơ, mật khẩu quản trị mạnh, `ALLOWED_ORIGINS` đúng địa chỉ giao diện, sao lưu database định kỳ (xem HUONG-DAN-SUPABASE.md).
4. **Xác nhận dữ liệu bản đồ** (xem Quản trị → Tổng quan → "Câu hỏi còn mở"):
   - P.30 và P.31 không có trên sơ đồ 2025–2026 nên hệ thống **không tạo** hai phòng này (34 phòng học ↔ 34 lớp).
   - Tầng (Lầu/Trệt) được *suy ra* từ nhãn cuối mỗi hàng phòng và đánh dấu "chờ xác nhận". Dãy A: hàng trên là Lầu, hàng dưới là Trệt; Dãy B: hàng trên là Trệt, hàng dưới là Lầu; Dãy C: Trệt / Lầu 1 / Lầu 2.
   - Chữ viết tắt "TL" trong "P. Tư vấn TL" giữ nguyên, chưa suy đoán nghĩa; nhãn "Sân Khấu" hơi mờ trong ảnh.
   - Vị trí và kích thước các khu vực **đo tương đối từ ảnh**, không phải số đo thật.
5. Dữ liệu cũ trong app HTML trước đó (mã "TC1–TC12") không rõ ý nghĩa nên **chưa được đưa vào**.

## 7. Đóng gói và giải nén (Windows)

Gói gửi kèm gồm `AI-Balance.zip` và hai file giải nén `GiaiNen-AIBalance.ps1` + `GiaiNen-AIBalance.bat`. Đặt cả ba cùng một thư mục, **nhấp đúp file `.bat`**: script giải nén ra thư mục `ai-balance`, và **chỉ xóa file zip khi giải nén thành công và đủ file**. (Script viết cho PowerShell có sẵn trong Windows 10 – chưa được chạy thử vì môi trường của mình không có Windows.)

## 8. Cấu trúc thư mục

```
ai-balance/
├─ client/            Giao diện React + Vite (client/src/pages: từng trang)
├─ supabase/functions/api/  Điểm vào Edge Function (index.ts); thư mục src bên trong do `npm run build:edge` tạo ra
├─ .github/workflows/pages.yml  Tự đăng giao diện lên GitHub Pages
├─ server/
│  ├─ src/data/       Nội dung biên soạn: tình huống, nhiệm vụ, quy tắc, bản đồ (JSON)
│  ├─ src/db/         Kết nối DB, migration SQL, dữ liệu khởi tạo
│  ├─ src/routes/     API theo nhóm chức năng
│  ├─ src/services/   Quy tắc (rule engine), điểm, nhiệm vụ, bảng thành tích
│  └─ test/           Kiểm thử tự động
├─ docs/KIEN-TRUC.md  Kiến trúc, mô hình dữ liệu, quyền riêng tư, dữ liệu bản đồ
└─ .env.example       Mẫu cấu hình
```

## 9. Giới hạn đã biết

- Điểm lớp phụ thuộc số bạn **đã tạo hồ sơ** nên lớp đông thành viên tham gia có lợi thế; đã chặn mức đóng góp tối đa của mỗi bạn để giảm lệch, nhưng không loại bỏ hoàn toàn.
- Nhận diện từ khóa nguy cơ là quy tắc đơn giản, có thể bỏ sót hoặc báo nhầm. Không thay thế sự quan sát của thầy cô.
- Chưa có đăng nhập bằng tài khoản của trường (hệ thống không có danh sách học sinh chính thức để đối chiếu).
- Chưa có kiểm thử giao diện tự động trong repo (đã duyệt tay bằng trình duyệt ở môi trường phát triển).
