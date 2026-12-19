// Ngữ cảnh dùng chung: phiên đăng nhập (hồ sơ/quản trị) và thông báo nổi (toast).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Info, TriangleAlert } from 'lucide-react';
import { api } from './api.js';

const AuthCtx = createContext(null);
const ToastCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);
export const useToast = () => useContext(ToastCtx);

function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const nextId = useRef(1);
  const push = useCallback((kind, text, ms = 5000) => {
    const id = nextId.current++;
    setItems((x) => [...x, { id, kind, text }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), ms);
  }, []);
  const api2 = useMemo(() => ({
    info: (t) => push('info', t),
    error: (t) => push('error', t, 7000),
    // Hiển thị điểm vừa nhận và nhiệm vụ vừa hoàn thành (dữ liệu do máy chủ trả về).
    reward: (res) => {
      if (res?.pointsAwarded > 0) push('ok', `+${res.pointsAwarded} điểm`);
      for (const m of res?.newlyCompleted ?? []) push('ok', `Hoàn thành nhiệm vụ "${m.title}" (+${m.points} điểm)`, 8000);
    },
  }), [push]);
  const Icon = { ok: CheckCircle2, info: Info, error: TriangleAlert };
  return (
    <ToastCtx.Provider value={api2}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => {
          const I = Icon[t.kind];
          return <div key={t.id} className={`toast toast-${t.kind}`}><I size={18} aria-hidden="true" /><span>{t.text}</span></div>;
        })}
      </div>
    </ToastCtx.Provider>
  );
}

function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, profile: null, admin: null, config: null, error: null });

  const refresh = useCallback(async () => {
    try {
      const [session, config] = await Promise.all([api.get('/session'), api.get('/public/config')]);
      setState({ loading: false, profile: session.profile, admin: session.admin, config, error: null });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e.message }));
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const value = useMemo(() => ({ ...state, refresh }), [state, refresh]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function AppProviders({ children }) {
  return <ToastProvider><AuthProvider>{children}</AuthProvider></ToastProvider>;
}
