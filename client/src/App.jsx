import { lazy, Suspense } from 'react';
import { Navigate, NavLink, Outlet, Route, Routes, Link, useLocation } from 'react-router-dom';
import { BookOpen, HeartPulse, House, Map as MapIcon, Target, Users, UserRound, ShieldCheck } from 'lucide-react';
import { useAuth } from './context.jsx';
import { Alert, Spinner } from './ui.jsx';
import Landing from './pages/Landing.jsx';
import { Join, Recover } from './pages/Join.jsx';
import Home from './pages/Home.jsx';
import MapPage from './pages/MapPage.jsx';
import Practice from './pages/Practice.jsx';
import Checkin from './pages/Checkin.jsx';
import PausePage from './pages/Pause.jsx';
import Lights from './pages/Lights.jsx';
import Missions from './pages/Missions.jsx';
import { ClassPage, Activities, Leaderboard } from './pages/ClassArea.jsx';
import Journal from './pages/Journal.jsx';
import Profile from './pages/Profile.jsx';
import Privacy from './pages/Privacy.jsx';

const Admin = lazy(() => import('./pages/Admin.jsx'));

const NAV = [
  { to: '/home', label: 'Trang chủ', icon: House, desktopOnly: true },
  { to: '/map', label: 'Bản đồ', icon: MapIcon },
  { to: '/practice', label: 'Thực hành', icon: HeartPulse },
  { to: '/missions', label: 'Nhiệm vụ', icon: Target },
  { to: '/class', label: 'Lớp học', icon: Users, also: ['/activities', '/leaderboard'] },
  { to: '/journal', label: 'Nhật ký', icon: BookOpen },
  { to: '/profile', label: 'Hồ sơ', icon: UserRound, desktopOnly: true },
];

function Shell() {
  const { profile, loading } = useAuth();
  const { pathname } = useLocation();
  if (loading) return <div className="public-wrap"><Spinner /></div>;
  if (!profile) return <Navigate to="/" replace state={{ from: pathname }} />;
  const isActive = (n) => pathname === n.to || pathname.startsWith(`${n.to}/`) || (n.also ?? []).some((p) => pathname.startsWith(p));
  return (
    <div className="shell">
      <header className="topbar">
        <Link to="/home" className="brand">
          <span className="brand-mark" aria-hidden="true"><ShieldCheck size={20} /></span>
          <span>AI Balance<small>Cân bằng cảm xúc và AI</small></span>
        </Link>
        <div className="top-actions">
          <Link to="/profile"><UserRound size={18} aria-hidden="true" /> <span>{profile.displayName} · {profile.classId}</span></Link>
        </div>
      </header>
      <aside className="sidebar">
        <nav aria-label="Điều hướng chính">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} className={`navlink${isActive(n) ? ' active' : ''}`}><n.icon size={20} aria-hidden="true" />{n.label}</NavLink>
          ))}
          <NavLink to="/privacy" className="navlink"><ShieldCheck size={20} aria-hidden="true" />Quyền riêng tư</NavLink>
        </nav>
      </aside>
      <main className="content"><Outlet /></main>
      <nav className="bottomnav" aria-label="Điều hướng chính">
        {NAV.filter((n) => !n.desktopOnly).map((n) => (
          <NavLink key={n.to} to={n.to} className={isActive(n) ? 'active' : ''}><n.icon size={22} aria-hidden="true" />{n.label}</NavLink>
        ))}
      </nav>
    </div>
  );
}

function NotFound() {
  return <div className="public-wrap"><Alert kind="info" title="Không tìm thấy trang"><p>Đường dẫn này không tồn tại.</p><Link to="/">Về trang đầu</Link></Alert></div>;
}

export default function App() {
  const { error } = useAuth();
  return (
    <>
      {error && <div className="public-wrap"><Alert kind="danger" title="Không kết nối được máy chủ"><p>{error}</p></Alert></div>}
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/join" element={<Join />} />
        <Route path="/recover" element={<Recover />} />
        <Route path="/admin/*" element={<Suspense fallback={<div className="public-wrap"><Spinner /></div>}><Admin /></Suspense>} />
        <Route element={<Shell />}>
          <Route path="/home" element={<Home />} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/practice" element={<Practice />} />
          <Route path="/practice/checkin" element={<Checkin />} />
          <Route path="/practice/pause" element={<PausePage />} />
          <Route path="/practice/lights" element={<Lights />} />
          <Route path="/missions" element={<Missions />} />
          <Route path="/class" element={<ClassPage />} />
          <Route path="/class/:id" element={<ClassPage />} />
          <Route path="/activities" element={<Activities />} />
          <Route path="/leaderboard" element={<Leaderboard />} />
          <Route path="/journal" element={<Journal />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/privacy" element={<Privacy />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}
