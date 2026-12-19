import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Copy, Download } from 'lucide-react';
import { api } from '../api.js';
import { useAuth, useToast } from '../context.jsx';
import { Alert, Modal, copyText, downloadText } from '../ui.jsx';

export default function Profile() {
  const { profile, config, refresh } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [f, setF] = useState({ displayName: profile.displayName, classId: profile.classId });
  const [busy, setBusy] = useState(false);
  const [newCode, setNewCode] = useState(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [phrase, setPhrase] = useState('');

  async function save(e) {
    e.preventDefault(); setBusy(true);
    try { await api.patch('/me', f); await refresh(); toast.info('Đã cập nhật hồ sơ.'); } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  }
  async function rotate() {
    try { const r = await api.post('/me/recovery-code'); setNewCode(r.recoveryCode); } catch (err) { toast.error(err.message); }
  }
  async function logout() { await api.post('/auth/logout'); await refresh(); nav('/'); }
  async function wipe() {
    try { await api.del('/me', { confirm: true }); await refresh(); nav('/'); } catch (err) { toast.error(err.message); }
  }

  return (
    <div className="stack">
      <h1>Hồ sơ</h1>
      <form className="card stack-sm" onSubmit={save}>
        <h2>Thông tin hiển thị</h2>
        <div className="field"><label htmlFor="pn">Tên hiển thị</label><input id="pn" type="text" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} minLength={2} maxLength={30} required /></div>
        <div className="field"><label htmlFor="pc">Lớp</label><select id="pc" value={f.classId} onChange={(e) => setF({ ...f, classId: e.target.value })}>{(config?.classes ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <span className="hint">Đổi lớp chỉ ảnh hưởng điểm từ lúc đổi trở đi. Điểm cũ vẫn thuộc lớp cũ.</span></div>
        {profile.role === 'manager' && <p className="small"><span className="badge">Phụ trách hoạt động</span> Lớp: {profile.managedClassIds.join(', ')}</p>}
        <div><button className="btn" disabled={busy}>Lưu thay đổi</button></div>
      </form>

      <div className="card stack-sm"><h2>Mã khôi phục</h2>
        <p>Mã giúp bạn lấy lại hồ sơ trên thiết bị khác. Vì lý do an toàn, hệ thống chỉ lưu bản băm và không thể xem lại mã cũ. Nếu bạn nghi ngờ mã bị lộ hoặc đã mất, hãy tạo mã mới: mã cũ sẽ vô hiệu và các thiết bị khác bị đăng xuất.</p>
        <div><button className="btn secondary" onClick={rotate}>Tạo mã khôi phục mới</button></div></div>

      <div className="card stack-sm"><h2>Phiên đăng nhập</h2><div><button className="btn secondary" onClick={logout}>Đăng xuất khỏi thiết bị này</button></div>
        <p className="hint">Đăng xuất xong, bạn cần mã khôi phục để vào lại hồ sơ.</p></div>

      <div className="card stack-sm"><h2>Xóa dữ liệu</h2>
        <p>Xóa vĩnh viễn hồ sơ cùng toàn bộ nhật ký, điểm và tiến độ của bạn. Không thể hoàn tác. Xem <Link to="/privacy">thông tin quyền riêng tư</Link>.</p>
        <div><button className="btn danger" onClick={() => setConfirmDel(true)}>Xóa toàn bộ dữ liệu của tôi</button></div></div>

      {newCode && <Modal title="Mã khôi phục mới" onClose={() => setNewCode(null)}>
        <Alert kind="warn"><p>Mã chỉ hiển thị một lần. Hãy lưu lại ngay.</p></Alert>
        <div className="code-box" style={{ margin: '1rem 0' }}>{newCode}</div>
        <div className="row"><button className="btn secondary" onClick={async () => toast.info((await copyText(newCode)) ? 'Đã sao chép.' : 'Không sao chép được.')}><Copy size={18} /> Sao chép</button>
          <button className="btn secondary" onClick={() => downloadText('ai-balance-ma-khoi-phuc.txt', `AI Balance - mã khôi phục: ${newCode}\n`)}><Download size={18} /> Tải về</button>
          <button className="btn" onClick={() => setNewCode(null)}>Đã lưu</button></div></Modal>}

      {confirmDel && <Modal title="Xóa toàn bộ dữ liệu?" onClose={() => setConfirmDel(false)}>
        <p>Bạn sẽ mất hồ sơ, nhật ký, điểm và nhiệm vụ. Gõ <strong>XOA</strong> để xác nhận.</p>
        <input type="text" value={phrase} onChange={(e) => setPhrase(e.target.value)} aria-label="Gõ XOA để xác nhận" />
        <div className="row" style={{ marginTop: '1rem' }}><button className="btn danger" disabled={phrase.trim().toUpperCase() !== 'XOA'} onClick={wipe}>Xóa vĩnh viễn</button><button className="btn secondary" onClick={() => setConfirmDel(false)}>Hủy</button></div></Modal>}
    </div>
  );
}
