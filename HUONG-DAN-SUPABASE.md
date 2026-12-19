# Hướng dẫn đưa AI Balance lên Internet (chạy 24/7, máy bạn tắt vẫn chạy)

Kiến trúc triển khai (không có máy chủ nào của riêng bạn):

```
Học sinh (trình duyệt)
   │  mở trang giao diện
   ▼
GitHub Pages  ── giao diện React (file tĩnh, miễn phí)
   │  gọi API (HTTPS)
   ▼
Supabase Edge Function "api"  ── logic: điểm, Trạm dừng, nhiệm vụ, quy tắc, quản trị
   │  kết nối bằng quyền riêng
   ▼
Supabase PostgreSQL  ── dữ liệu (đã khóa, khóa công khai KHÔNG đọc/ghi được bảng nào)
```

> **Mức độ đã kiểm chứng.** Trong môi trường phát triển mình đã chạy được: toàn bộ API bằng Deno (cùng môi trường chạy với Edge Function) kết nối PostgreSQL 16 thật, giao diện đặt ở một địa chỉ khác và gọi API qua CORS, 46 bài kiểm thử tự động, và khóa dữ liệu bằng RLS (đã thử với vai trò `anon`). **Chưa kiểm chứng:** chạy thật trên tài khoản Supabase/GitHub của bạn (mình không có quyền truy cập), nên các bước dưới đây là hướng dẫn theo tài liệu của Supabase/GitHub và tên menu có thể khác một chút. Nếu có bước nào báo lỗi, bạn chép nguyên thông báo gửi lại, mình sẽ sửa.

## Trước khi bắt đầu
- Tạo **một project Supabase MỚI** cho AI Balance. Đừng dùng lại project của app cũ: bảng của hai app có thể trùng tên (`profiles`, `classes`...) và gây lỗi hoặc lẫn dữ liệu.
- Tạo **một repo GitHub MỚI** cho bản này (đừng đè lên `AI-Balance-Coach`).
- Mọi lệnh dưới đây chạy trong **PowerShell / terminal của VS Code**, đang đứng trong thư mục `ai-balance`.

## Bước 1 – Tạo project Supabase
1. Vào https://supabase.com, đăng nhập, **New project**. Đặt tên (ví dụ `ai-balance`), chọn vùng gần Việt Nam (Singapore), đặt **Database password** mạnh và **ghi lại**.
2. Chờ project tạo xong. Ghi lại **Project ref** (chuỗi chữ cái trong địa chỉ `https://<project-ref>.supabase.co`, cũng nằm trong Project Settings → General).

## Bước 2 – Tạo bảng và dữ liệu ban đầu
1. Lấy chuỗi kết nối: nút **Connect** trên đầu trang project → chọn **Session pooler** (dùng được trên mạng chỉ có IPv4, như đa số mạng ở nhà). Có dạng:
   `postgresql://postgres.<project-ref>:[YOUR-PASSWORD]@aws-0-<vung>.pooler.supabase.com:5432/postgres`
   Thay `[YOUR-PASSWORD]` bằng mật khẩu database. Nếu mật khẩu có ký tự đặc biệt (`@ : / ? # %`), phải mã hóa (ví dụ `@` → `%40`), hoặc đặt lại mật khẩu chỉ gồm chữ và số.
2. Chạy (thay giá trị trong ngoặc kép; mật khẩu quản trị ≥ 10 ký tự, là mật khẩu **bạn dùng đăng nhập trang quản trị**, khác mật khẩu database):
```powershell
npm install
$env:DATABASE_URL = "postgresql://postgres.xxxx:MAT_KHAU@aws-0-xxx.pooler.supabase.com:5432/postgres"
$env:ADMIN_USERNAME = "admin"
$env:ADMIN_PASSWORD = "mat-khau-quan-tri-cua-ban"
npm run setup:db
```
   - `$env:TEN = "giá trị"` chỉ đặt biến tạm trong cửa sổ PowerShell này, không lưu vào file. Đóng cửa sổ là mất, nên mật khẩu không nằm lại trên máy.
   - `npm run setup:db` tạo bảng (có khóa RLS), nạp 34 lớp, bản đồ, nhiệm vụ và tạo tài khoản quản trị.
   - Kết quả mong đợi: dòng `Đã áp dụng migration: 001_init.sql`, `002_lock_data_api.sql`, `Đã tạo tài khoản quản trị "admin"` và `Đã nạp dữ liệu ban đầu.`
3. Kiểm tra: trong Supabase → Table Editor thấy các bảng `classes`, `map_areas`, `profiles`... Mỗi bảng sẽ có biểu tượng/nhãn **RLS enabled**. Đây là điều mong muốn: không ai dùng khóa công khai để đọc dữ liệu được.

## Bước 3 – Đưa máy chủ API lên Supabase (Edge Function)
```powershell
npm run build:edge
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase secrets set ALLOWED_ORIGINS=https://<ten-github>.github.io SCHOOL_YEAR=2025-2026 JOIN_CODE=<ma-tham-gia-do-ban-chon>
npx supabase functions deploy api --no-verify-jwt
```
- `npx supabase ...` tải công cụ dòng lệnh của Supabase về dùng tạm; `login` mở trình duyệt để bạn cho phép.
- `link` nối thư mục này với project (hỏi mật khẩu database).
- `secrets set` đặt cấu hình bí mật phía Supabase (không nằm trong code):
  - `ALLOWED_ORIGINS`: địa chỉ trang giao diện được phép gọi API (chỉ phần `https://tên-github.github.io`, **không** có `/tên-repo`). Chưa biết thì bỏ qua, mặc định cho mọi nơi (kém an toàn hơn).
  - `JOIN_CODE`: mã học sinh phải nhập mới tạo được hồ sơ (nên bật). Phát mã cho học sinh qua thầy cô. Bỏ dòng này nếu muốn tự do tham gia.
- `--no-verify-jwt`: API tự quản lý đăng nhập của nó, không dùng đăng nhập của Supabase, nên phải tắt kiểm tra JWT của cổng Supabase.
- Nếu lệnh `deploy` đòi Docker: mở Docker Desktop rồi chạy lại, hoặc thêm `--use-api` vào cuối lệnh.
- **Kiểm tra:** mở trình duyệt vào `https://<project-ref>.supabase.co/functions/v1/api/health`. Thấy `{"ok":true}` là máy chủ chạy.
- Nếu máy chủ báo lỗi kết nối database: đặt thêm `npx supabase secrets set DATABASE_URL="<chuỗi Session pooler ở Bước 2>"` rồi deploy lại.
- Mỗi lần mình sửa code máy chủ, bạn chạy lại `npm run build:edge` rồi `npx supabase functions deploy api --no-verify-jwt`.

## Bước 4 – Đưa code lên GitHub
Tạo repo mới trên GitHub (ví dụ `ai-balance`), rồi trong thư mục `ai-balance`:
```powershell
git init
git add .
git commit -m "AI Balance"
git branch -M main
git remote add origin https://github.com/<ten-github>/<ten-repo>.git
git push -u origin main
```
File `.env` và mật khẩu **không** được đưa lên (đã có trong `.gitignore`). Bạn có thể kiểm tra bằng `git status` trước khi commit: không được thấy `.env`.

## Bước 5 – Bật GitHub Pages (giao diện)
1. Trên GitHub, repo → **Settings → Secrets and variables → Actions → Variables → New repository variable**:
   Name: `VITE_API_URL`, Value: `https://<project-ref>.supabase.co/functions/v1/api`
2. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Vào tab **Actions**, workflow "Deploy giao dien len GitHub Pages" sẽ chạy (hoặc bấm *Run workflow*). Xong, địa chỉ trang hiện ở Settings → Pages: `https://<ten-github>.github.io/<ten-repo>/`
4. Nếu workflow chạy trước khi bạn thêm biến ở mục 1, bấm *Run workflow* lại.
5. Giao diện dùng địa chỉ dạng `.../#/map` (dấu `#`) vì GitHub Pages không có máy chủ định tuyến. Trang quản trị: `.../#/admin`.

## Bước 6 – Kiểm tra lần cuối và cấu hình trước khi dùng thật
1. Mở trang, tạo hồ sơ thử (nhập `JOIN_CODE` nếu có), thử check-in, xem bản đồ.
2. Vào `#/admin`, đăng nhập, **điền thông tin liên hệ hỗ trợ đã xác minh** ở Cài đặt, rà "Câu hỏi còn mở" về bản đồ.
3. Xóa hồ sơ thử ở Quản trị → Hồ sơ.
4. Xin sự đồng ý của nhà trường và phụ huynh/người giám hộ trước khi mời học sinh.

## Cần biết về giới hạn của gói miễn phí
- **Supabase tạm dừng (pause) project miễn phí sau khoảng 1 tuần không có hoạt động.** Khi đó app báo lỗi cho tới khi bạn vào dashboard bấm *Restore*. Nếu dùng thường xuyên trong trường thì không sao; nếu để nghỉ hè, hãy lưu ý, hoặc cân nhắc gói trả phí.
- Edge Function có hạn mức số lượt gọi mỗi tháng (gói miễn phí hiện khoảng 500.000 lượt; xem trang giá của Supabase). Một trường vài trăm học sinh dùng nhẹ thường nằm trong hạn mức, nhưng bạn nên theo dõi ở Dashboard → Edge Functions.
- Giới hạn tần suất chống spam hiện chạy trong bộ nhớ từng bản của hàm, nên chỉ ở mức "hạn chế", không chặt như máy chủ đơn. Vì vậy hãy bật `JOIN_CODE` khi đưa lên mạng.
- Token đăng nhập lưu trong `localStorage` của trình duyệt (cách làm thông dụng khi giao diện và API ở hai tên miền khác nhau). Học sinh dùng máy chung nên bấm "Đăng xuất" sau khi dùng.
- Sao lưu: Supabase miễn phí không có sao lưu tự động dài hạn. Định kỳ xuất dữ liệu (Dashboard → Database → Backups nếu có, hoặc `pg_dump`).
- Sau khi đổi dữ liệu nền (ví dụ thêm nhiệm vụ trong `server/src/data/missions.json`), chạy lại `npm run setup:db` với biến `DATABASE_URL` như Bước 2 (lệnh an toàn khi chạy lại).
