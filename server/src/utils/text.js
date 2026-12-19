// Xử lý văn bản đầu vào.

// Bỏ dấu tiếng Việt, chữ thường: dùng để dò từ khóa an toàn không phụ thuộc cách gõ dấu.
export function foldVietnamese(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

// Làm sạch một chuỗi do người dùng nhập: bỏ ký tự điều khiển, gom khoảng trắng.
export function cleanLine(text) {
  return String(text ?? '')
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Với văn bản nhiều dòng (ghi chú): giữ xuống dòng nhưng bỏ ký tự điều khiển.
export function cleanMultiline(text) {
  return String(text ?? '')
    .normalize('NFC')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Ô CSV: bọc nháy kép và chặn "CSV injection" (ô bắt đầu bằng = + - @ bị Excel hiểu là công thức).
export function csvCell(value) {
  let s = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
