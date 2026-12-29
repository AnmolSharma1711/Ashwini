import React, { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { House, HeartPulse, Pill, CalendarDays, ChartNoAxesCombined, CircleUserRound, LogOut } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import PrivateRoute from './routes/PrivateRoute';
import Brand from './components/Brand';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Profile from './pages/Profile';
import Measurements from './pages/Measurements';
import Prescription from './pages/Prescription';
import Visits from './pages/Visits';

const HealthProgress = lazy(() => import('./components/HealthProgress'));
const pages = [
  ['dashboard','Home',House,Dashboard],
  ['measurements','Vitals',HeartPulse,Measurements],
  ['prescription','Prescriptions',Pill,Prescription],
  ['visits','Visits',CalendarDays,Visits],
  ['health-progress','Trends',ChartNoAxesCombined,HealthProgress],
];

function Portal() {
  const { logout } = useAuth();
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0,0);
    const title = pages.find(([route]) => pathname === '/'+route)?.[1] || 'Profile';
    document.title = title + ' | Ashwini Patient Portal';
    return () => { document.title = 'Ashwini Patient Portal'; };
  }, [pathname]);

  return <>
    <header className="topbar"><div className="wrap">
      <Link to="/dashboard"><Brand/></Link>
      <nav aria-label="Patient portal">
        {pages.map(([route,label,Icon]) => <NavLink key={route} to={'/'+route}><Icon/>{label}</NavLink>)}
      </nav>
      <div className="account">
        <NavLink to="/profile" aria-label="My profile"><CircleUserRound/><span>Profile</span></NavLink>
        <button className="icon-btn" aria-label="Sign out" title="Sign out" onClick={logout}><LogOut/></button>
      </div>
    </div></header>
    <main className="wrap content">
      <Suspense fallback={<div role="status">Loading…</div>}><Outlet/></Suspense>
    </main>
  </>;
}

export default function App() {
  return <AuthProvider><BrowserRouter future={{v7_startTransition:true,v7_relativeSplatPath:true}}>
    <Routes>
      <Route path="/login" element={<Login/>}/>
      <Route path="/register" element={<Register/>}/>
      <Route element={<PrivateRoute><Portal/></PrivateRoute>}>
        {pages.map(([path,,,Page]) => <Route key={path} path={'/'+path} element={<Page/>}/>)}
        <Route path="/profile" element={<Profile/>}/>
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace/>}/>
    </Routes>
  </BrowserRouter></AuthProvider>;
}
