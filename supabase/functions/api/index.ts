// Supabase Edge Function "api": chạy toàn bộ API của AI Balance (Express) trên hạ tầng Supabase.
// Địa chỉ sau khi triển khai: https://<project-ref>.supabase.co/functions/v1/api/...
// Mã trong ./src được chép từ server/src bằng lệnh:  npm run build:edge
// @ts-nocheck  (mã nguồn là JavaScript; không cần kiểm tra kiểu)
import express from 'express';
import { createApp } from './src/app.js';
import { config } from './src/config.js';
import { createDb } from './src/db/index.js';

// Edge Function luôn đứng sau proxy của Supabase: tin header X-Forwarded-For để giới hạn tần suất theo IP thật.
config.trustProxy = config.trustProxy || 1;
// Mỗi bản chạy (isolate) giữ ít kết nối thôi để không vượt giới hạn kết nối của database.
config.dbPoolMax = Number(Deno.env.get('DB_POOL_MAX') ?? 3);

const db = await createDb(config); // chỉ tạo "pool"; kết nối thật mở khi có yêu cầu đầu tiên
const inner = createApp({ db, config });

// Supabase có thể chuyển tiếp đường dẫn kèm hoặc không kèm tên hàm ("/api/health" hoặc "/health").
// Chuẩn hóa để luôn khớp với các route bắt đầu bằng /api.
const app = express();
app.use((req, _res, next) => {
  if (req.url !== '/api' && !req.url.startsWith('/api/') && !req.url.startsWith('/api?')) req.url = `/api${req.url === '/' ? '' : req.url}`;
  next();
});
app.use(inner);

app.listen(Number(Deno.env.get('PORT') ?? 8000));
