import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Copy, Download } from 'lucide-react';
import { api } from '../api.js';
import { useAuth, useToast } from '../context.jsx';
import { Alert, copyText, downloadText } from '../ui.jsx';

export function Join() {
  const { config, refresh } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [form, setForm] = useState({ displayName: '', classId: '', joinCode: '', agree: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [code, setCode] = useState(null);
  const [saved, setSaved] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const res = await api.post('/auth/join', { displayName: form.displayName, classId: form.classId, ...(form.joinCode ? { joinCode: form.joinCode } : {}) });
      setCode(res.recoveryCode);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  if (code) {
    return (
      <div className="public-wrap stack">
        <h1>Lưu mã khôi phục của bạn</h1>
        <Alert kind="warn" title="Quan trọng: mã này chỉ hiển thị một lần">
          <p>Ứng dụng không dùng email hay mật khẩu. Mã này là cách duy nhất để lấy lại hồ sơ khi bạn đổi điện thoại, xóa dữ liệu trình duyệt hoặc mất phiên. Mất mã nghĩa là mất hồ sơ này (bạn vẫn có thể tạo hồ sơ mới). Đừng chia sẻ mã cho người khác.</p>
        </Alert>
        <div className="code-box" aria-label="Mã khôi phục">{code}</div>
        <div className="row">
          <button className="btn secondary" onClick={async () => toast.info((await copyText(code)) ? 'Đã sao chép mã.' : 'Không sao chép được, hãy chép tay.')}><Copy size={18} /> Sao chép</button>
          <button className="btn secondary" onClick={() => downloadText('ai-balance-ma-khoi-phuc.txt', `AI Balance - mã khôi phục: ${code}\nĐừng chia sẻ mã này cho người khác.\n`)}><Download size={18} /> Tải về file</button>
        </div>
        <label className="check"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> <span>Mình đã lưu mã ở nơi an toàn.</span></label>
        <button className="btn" disabled={!saved} onClick={async () => { await refresh(); nav('/home'); }}>Vào ứng dụng</button>
      </div>
    );
  }

  const grades = [12, 11, 10];
  return (
    <form className="public-wrap stack" onSubmit={submit}>
      <h1>Tạo hồ sơ</h1>
      <p className="muted">Chỉ cần tên hiển thị và lớp. Bạn có thể dùng biệt danh. Không cần email, số điện thoại hay mật khẩu.</p>
      {error && <Alert kind="danger"><p>{error}</p></Alert>}
      <div className="field"><label htmlFor="dn">Tên hiển thị</label><input id="dn" type="text" value={form.displayName} onChange={set('displayName')} required minLength={2} maxLength={30} autoComplete="off" />
        <span className="hint">Các bạn cùng lớp có thể thấy tên này trong danh sách lớp.</span></div>
      <div className="field"><label htmlFor="cl">Lớp</label>
        <select id="cl" value={form.classId} onChange={set('classId')} required>
          <option value="">— Chọn lớp —</option>
          {grades.map((g) => <optgroup key={g} label={`Khối ${g}`}>{(config?.classes ?? []).filter((c) => c.grade === g).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>)}
        </select></div>
      {config?.joinCodeRequired && <div className="field"><label htmlFor="jc">Mã tham gia (do thầy cô cung cấp)</label><input id="jc" type="text" value={form.joinCode} onChange={set('joinCode')} required autoComplete="off" /></div>}
      <label className="check"><input type="checkbox" checked={form.agree} onChange={set('agree')} required /><span>Mình đã đọc <Link to="/privacy" target="_blank">thông tin quyền riêng tư</Link> và đồng ý tạo hồ sơ.</span></label>
      <div className="row"><button className="btn" disabled={busy || !form.agree}>{busy ? 'Đang tạo...' : 'Tạo hồ sơ'}</button><Link to="/">Quay lại</Link></div>
    </form>
  );
}

export function Recover() {
  const { refresh } = useAuth();
  const nav = useNavigate();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { await api.post('/auth/recover', { code }); await refresh(); nav('/home'); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return (
    <form className="public-wrap stack" onSubmit={submit}>
      <h1>Khôi phục hồ sơ</h1>
      <p className="muted">Nhập mã khôi phục 16 ký tự bạn đã lưu khi tạo hồ sơ (dạng ABCD-EFGH-JKLM-NPQR).</p>
      {error && <Alert kind="danger"><p>{error}</p></Alert>}
      <div className="field"><label htmlFor="rc">Mã khôi phục</label><input id="rc" type="text" value={code} onChange={(e) => setCode(e.target.value)} required autoComplete="off" spellCheck="false" /></div>
      <Alert kind="info" title="Mất mã khôi phục?"><p>Hệ thống không thể xác minh bạn là ai nếu không có mã (vì không thu thập email hay số điện thoại). Bạn có thể <Link to="/join">tạo hồ sơ mới</Link>; dữ liệu của hồ sơ cũ sẽ không chuyển sang được.</p></Alert>
      <div className="row"><button className="btn" disabled={busy}>{busy ? 'Đang kiểm tra...' : 'Khôi phục'}</button><Link to="/">Quay lại</Link></div>
    </form>
  );
}
