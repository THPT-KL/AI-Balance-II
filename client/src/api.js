// Lớp gọi API: tự thêm header chống CSRF, gửi cookie, và biến lỗi thành ApiError có thông báo tiếng Việt.
export class ApiError extends Error {
  constructor(message, status, code, extra) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra ?? {};
  }
}

// Địa chỉ API: mặc định cùng tên miền ("/api"). Khi giao diện đặt ở GitHub Pages còn API ở Supabase,
// đặt biến VITE_API_URL lúc build, ví dụ https://abcd1234.supabase.co/functions/v1/api
export const API_BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
export const CROSS_ORIGIN = Boolean(import.meta.env.VITE_API_URL);

// Token phiên lưu ở localStorage (cross-origin không dùng được cookie ổn định). Bọc try/catch vì có chế độ riêng tư chặn localStorage.
const mem = {};
const tokens = {
  get: (k) => { try { return localStorage.getItem(k) ?? mem[k] ?? null; } catch { return mem[k] ?? null; } },
  set: (k, v) => { mem[k] = v; try { localStorage.setItem(k, v); } catch { /* bỏ qua */ } },
  del: (k) => { delete mem[k]; try { localStorage.removeItem(k); } catch { /* bỏ qua */ } },
};
const K_SESSION = 'ab_session_token';
const K_ADMIN = 'ab_admin_token';

function authHeaders() {
  const h = { 'X-Requested-With': 'ai-balance' };
  const s = tokens.get(K_SESSION); if (s) h['X-AB-Session'] = s;
  const a = tokens.get(K_ADMIN); if (a) h['X-AB-Admin'] = a;
  return h;
}

async function request(method, path, body) {
  const headers = authHeaders();
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.', 0, 'NETWORK');
  }
  let data = null;
  try { data = await res.json(); } catch { /* không phải JSON */ }
  if (!res.ok) {
    const e = data?.error ?? {};
    throw new ApiError(e.message ?? 'Có lỗi xảy ra. Hãy thử lại sau.', res.status, e.code, e);
  }
  if (data?.sessionToken) tokens.set(K_SESSION, data.sessionToken);
  if (data?.adminToken) tokens.set(K_ADMIN, data.adminToken);
  if (path === '/auth/logout' || (method === 'DELETE' && path === '/me')) tokens.del(K_SESSION);
  if (path === '/admin/logout') tokens.del(K_ADMIN);
  return data;
}

// Tải một file (ví dụ CSV) kèm token đăng nhập rồi cho trình duyệt lưu xuống.
async function download(path, filename) {
  let res;
  try { res = await fetch(`${API_BASE}${path}`, { headers: authHeaders() }); } catch { throw new ApiError('Không kết nối được máy chủ.', 0, 'NETWORK'); }
  if (!res.ok) throw new ApiError('Không tải được file. Hãy thử lại.', res.status);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

export const api = {
  download,
  get: (p) => request('GET', p),
  post: (p, b = {}) => request('POST', p, b),
  put: (p, b = {}) => request('PUT', p, b),
  patch: (p, b = {}) => request('PATCH', p, b),
  del: (p, b) => request('DELETE', p, b),
};
