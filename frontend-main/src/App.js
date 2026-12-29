import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import 'bootstrap/dist/css/bootstrap.min.css';
import '@fontsource-variable/plus-jakarta-sans/index.css';
import './index.css';
import { LayoutDashboard, Activity, Files, LogOut } from 'lucide-react';
import Brand from './components/Brand';
import Login from './components/Login';
import RoleProtectedRoute from './components/RoleProtectedRoute';
import RegistrationDashboard from './components/RegistrationDashboard';
import PatientWorkspace from './components/PatientWorkspace';
import { logout, getCurrentUser, isAuthenticated } from './services/authService';

function MainApp() {
  const [activeView, setActiveView] = useState('registration');
  const [user, setUser] = useState(null);
  const [patientId, setPatientId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(false);

  useEffect(() => {
    if (!draft && !busy) return;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [draft, busy]);

  function canLeave() {
    if (busy || (draft && !window.confirm('Discard unsaved changes for this patient?'))) return false;
    setDraft(false);
    return true;
  }

  function changeView(view) {
    if (view === activeView || !canLeave()) return;
    if (view === 'registration') setPatientId(null);
    setActiveView(view);
  }

  useEffect(() => {
    // Load current user
    if (isAuthenticated()) {
      const currentUser = getCurrentUser();
      setUser(currentUser);
    }
  }, []);

  const handleLogout = async () => {
    if (!canLeave()) return;
    await logout();
    window.location.href = '/login';
  };

  return (
    <div className="App">
      <header className="topbar">
        <div className="wrap">
          <Brand/>
          <nav aria-label="Staff tools">
            {[
              ['registration', 'Reception', LayoutDashboard],
              ['monitoring', 'Monitoring', Activity],
              ['reports', 'Reports', Files]
            ].map(([view, label, Icon]) =>
              <button key={view} disabled={busy} aria-current={view === activeView ? 'page' : undefined} onClick={() => changeView(view)}>
                <Icon/>{label}
              </button>
            )}
          </nav>
          {user && <div className="account">
            <span className="initial">{(user.first_name || user.username)[0]}</span>
            <span>{user.first_name || user.username}<small>{user.role.toLowerCase()}</small></span>
            <button className="icon-btn" disabled={busy} aria-label="Sign out" title="Sign out" onClick={handleLogout}><LogOut/></button>
          </div>}
        </div>
      </header>
      <div className="wrap workspace">
        {activeView === 'registration' && <RegistrationDashboard />}
        {activeView !== 'registration' && <PatientWorkspace key={activeView}
          view={activeView} patientId={patientId} select={setPatientId}
          busy={busy} setBusy={setBusy} setDraft={setDraft} canLeave={canLeave}/>}
      </div>
    </div>
  );
}

function App() {
  return (
    <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        {/* Public route */}
        <Route path="/login" element={<Login />} />
        
        {/* Protected routes */}
        <Route 
          path="/*" 
          element={
            <RoleProtectedRoute>
              <MainApp />
            </RoleProtectedRoute>
          } 
        />
      </Routes>
    </Router>
  );
}

export default App;
