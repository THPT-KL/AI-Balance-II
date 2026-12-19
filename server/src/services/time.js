// "Ngày" trong ứng dụng luôn tính theo múi giờ của trường (mặc định Asia/Ho_Chi_Minh), không phụ thuộc đồng hồ của máy học sinh.
export const localDaySql = (tz) => `((now() AT TIME ZONE '${tz}')::date)`;
export const dayOfSql = (col, tz) => `((${col} AT TIME ZONE '${tz}')::date)`;
export const localWeekKeySql = (tz) => `to_char(now() AT TIME ZONE '${tz}', 'IYYY-"W"IW')`;
// Mốc đầu tuần (thứ Hai) / đầu tháng theo múi giờ trường, trả về timestamptz.
export const startOfWeekSql = (tz) => `(date_trunc('week', now() AT TIME ZONE '${tz}') AT TIME ZONE '${tz}')`;
export const startOfMonthSql = (tz) => `(date_trunc('month', now() AT TIME ZONE '${tz}') AT TIME ZONE '${tz}')`;
