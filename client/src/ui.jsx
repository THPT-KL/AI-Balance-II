// Bộ thành phần giao diện dùng chung.
import { useEffect, useState } from 'react';
import { Info, TriangleAlert, ShieldAlert, CheckCircle2 } from 'lucide-react';

export function Spinner({ label = 'Đang tải...' }) {
  return <div className="row" role="status"><span className="spinner" aria-hidden="true" /><span className="muted">{label}</span></div>;
}

export function Alert({ kind = 'info', title, children }) {
  const Icon = { info: Info, warn: TriangleAlert, danger: ShieldAlert, ok: CheckCircle2 }[kind];
  return (
    <div className={`alert ${kind}`} role={kind === 'danger' || kind === 'warn' ? 'alert' : 'note'}>
      <Icon size={20} aria-hidden="true" />
      <div>{title && <strong>{title}</strong>}{children}</div>
    </div>
  );
}

export const ErrorState = ({ error, onRetry }) => (
  <Alert kind="danger" title="Không tải được dữ liệu">
    <p>{error?.message ?? String(error)}</p>
    {onRetry && <button className="btn secondary sm" onClick={onRetry}>Thử lại</button>}
  </Alert>
);

export const EmptyState = ({ children }) => <div className="empty">{children}</div>;

export function ProgressBar({ percent, label }) {
  const p = Math.max(0, Math.min(100, Math.round(percent)));
  return <div className="progress" role="progressbar" aria-valuenow={p} aria-valuemin={0} aria-valuemax={100} aria-label={label}><span style={{ width: `${p}%` }} /></div>;
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.key} role="tab" className="tab" aria-selected={value === t.key} onClick={() => onChange(t.key)}>{t.label}</button>
      ))}
    </div>
  );
}

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

// Hook tải dữ liệu: trả về {data, error, loading, reload, setData}.
export function useFetch(loader, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    loader().then(
      (data) => alive && setState({ data, error: null, loading: false }),
      (error) => alive && setState({ data: null, error, loading: false }),
    );
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { ...state, reload: () => setTick((t) => t + 1), setData: (data) => setState((s) => ({ ...s, data })) };
}

export function Async({ res, children }) {
  if (res.loading && !res.data) return <Spinner />;
  if (res.error) return <ErrorState error={res.error} onRetry={res.reload} />;
  return children(res.data);
}

// Thông điệp an toàn: hiện khi máy chủ phát hiện dấu hiệu cần hỗ trợ (hiển thị liên hệ do quản trị viên cài đặt).
export function SafetyBanner({ safety }) {
  if (!safety) return null;
  return (
    <Alert kind="danger" title="Bạn không phải một mình">
      <p>{safety.message}</p>
      {safety.contacts && <p className="small" style={{ whiteSpace: 'pre-wrap' }}>{safety.contacts}</p>}
    </Alert>
  );
}

export const fmtDate = (iso) => new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
export const fmtDateTime = (iso) => new Date(iso).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function mmss(totalSeconds) {
  const s = Math.max(0, Math.ceil(totalSeconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export const LIGHT_LABEL = { green: 'Đèn xanh', yellow: 'Đèn vàng', red: 'Đèn đỏ' };
export const LightBadge = ({ light }) => <span className={`badge ${light}`}>{LIGHT_LABEL[light]}</span>;

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export function downloadText(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}
