import React, {lazy, Suspense, useEffect} from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { App as NativeApp } from '@capacitor/app';
import { AuthProvider, useAuth } from './context/AuthContext';
import PrivateRoute from './routes/PrivateRoute';
import MobileNavbar from './components/MobileNavbar';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Profile from './pages/Profile';
import Measurements from './pages/Measurements';
import Prescription from './pages/Prescription';
import Visits from './pages/Visits';

const HealthProgress = lazy(() => import('./components/HealthProgress'));

function Screens() {
  const {pathname} = useLocation();
  const navigate = useNavigate();
  const {isAuthenticated, loading} = useAuth();

  useEffect(() => {
    window.scrollTo(0,0);
    if (Capacitor.getPlatform() !== 'android') return;
    const listener = NativeApp.addListener('backButton', () => {
      if (pathname === '/dashboard' || pathname === '/login') {
        NativeApp.minimizeApp();
      } else {
        navigate(isAuthenticated ? '/dashboard' : '/login', {replace:true});
      }
    });
    return () => { listener.then(handle => handle.remove()); };
  }, [pathname, navigate, isAuthenticated]);

  if (loading) return <div role="status" className="empty">Checking your account…</div>;
  return <Routes>
    <Route path="/login" element={isAuthenticated ? <Navigate to="/dashboard" replace/> : <Login/>}/>
    <Route path="/register" element={isAuthenticated ? <Navigate to="/dashboard" replace/> : <Register/>}/>
    <Route element={<PrivateRoute>
      <MobileNavbar/>
      <main className="wrap content">
        <Suspense fallback={<p role="status">Loading…</p>}><Outlet/></Suspense>
      </main>
    </PrivateRoute>}>
      <Route path="/dashboard" element={<Dashboard/>}/>
      <Route path="/profile" element={<Profile/>}/>
      <Route path="/measurements" element={<Measurements/>}/>
      <Route path="/prescription" element={<Prescription/>}/>
      <Route path="/visits" element={<Visits/>}/>
      <Route path="/health-progress" element={<HealthProgress/>}/>
    </Route>
    <Route path="*" element={<Navigate to="/dashboard" replace/>}/>
  </Routes>;
}

export default function App() {
  return <AuthProvider><BrowserRouter future={{v7_startTransition:true,v7_relativeSplatPath:true}}>
    <Screens/>
  </BrowserRouter></AuthProvider>;
}
