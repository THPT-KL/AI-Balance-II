// CORS: cho phép giao diện ở tên miền khác (GitHub Pages...) gọi API.
// Xác thực dùng header X-AB-Session / X-AB-Admin chứ không dựa vào cookie, nên không cần "credentials".
export function corsHeaders(config) {
  const list = config.allowedOrigins ?? ['*'];
  const any = list.includes('*');
  return (req, res, next) => {
    const origin = req.get('origin');
    if (origin) {
      if (any) res.setHeader('Access-Control-Allow-Origin', '*');
      else if (list.includes(origin)) { res.setHeader('Access-Control-Allow-Origin', origin); res.append('Vary', 'Origin'); }
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With, X-AB-Session, X-AB-Admin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Max-Age', '86400');
    }
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  };
}
