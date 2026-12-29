import React, { useState, useEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import 'bootstrap/dist/css/bootstrap.min.css';
import '@fontsource-variable/plus-jakarta-sans/index.css';
import './index.css';
import { CalendarDays, ChevronLeft, ChevronRight, LogOut, RefreshCw, Search, Stethoscope, UsersRound } from 'lucide-react';
import Brand from './components/Brand';
import Login from './components/Login';
import RoleProtectedRoute from './components/RoleProtectedRoute';
import PatientView from './components/PatientView';
import { getPrioritizedPatients } from './api';
import { logout, getCurrentUser } from './services/authService';

const levels = { critical:'Critical', mild:'Needs attention', normal:'Stable', unknown:'Unassessed' };

function DoctorApp() {
  const [patients, setPatients] = useState([]);
  const [selected, setSelected] = useState(null);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [completed, setCompleted] = useState('');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [revision, setRevision] = useState(0);
  const user = getCurrentUser();
  const name = user?.first_name || user?.username || 'Staff';
  const request = useRef(0);

  async function refresh() {
    const token = ++request.current;
    setLoading(true);
    setError(false);
    try {
      const { data } = await getPrioritizedPatients();
      if (token !== request.current) return;
      const active = data.filter(p => ['waiting','checking','examined'].includes(p.status));
      setPatients(active);
      setSelected(id => active.some(p => p.id === id) ? id : active[0]?.id);
      setRevision(n => n + 1);
      setDirty(false);
    } catch {
      if (token === request.current) setError(true);
    } finally {
      if (token === request.current) setLoading(false);
    }
  }

  useEffect(() => { refresh(); }, []);
  useEffect(() => {
    if (!dirty && !saving) return;
    const warn = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, saving]);

  const visible = patients.filter(p => (filter === 'all' || filter === p.health_status) &&
    [p.name, p.patient_id, p.phone].some(value => value?.toLowerCase().includes(query.toLowerCase().trim())));
  const current = patients.find(p => p.id === selected);
  const index = visible.findIndex(p => p.id === selected);
  const locked = loading || saving;
  function canLeave() {
    return !dirty || window.confirm('Discard unsaved changes for ' + current.name + '?');
  }
  function choose(patient) {
    if (!patient || locked || selected === patient.id || !canLeave()) return;
    setDirty(false);
    setSelected(patient.id);
    setCompleted('');
  }
  function finish() {
    setCompleted(current.name + ' · Consultation completed');
    setPatients(list => list.filter(p => p.id !== selected));
    setSelected((visible[index+1] || visible[index-1] || patients.find(p => p.id !== selected))?.id);
    setSaving(false);
    setDirty(false);
    refresh();
  }
  async function signOut() {
    if (!canLeave()) return;
    setDirty(false);
    await logout();
    window.location.href = '/login';
  }
  return <>
    <header className="topbar"><div className="wrap">
      <Brand/><div className="portal"><Stethoscope size={19}/>Doctor portal</div>
      <div className="date"><CalendarDays/>{new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</div>
      <div className="account"><span className="initial">{name[0]}</span>
        <span>{user?.role === 'DOCTOR' && 'Dr. '}{name}<small>{user?.role?.toLowerCase()}</small></span>
        <button className="icon-btn" onClick={signOut} disabled={saving} aria-label="Sign out" title="Sign out"><LogOut/></button>
      </div>
    </div></header>
    <main className="wrap desk">
      <aside className="sheet queue">
        <div className="queue-tools">
          <div className="line"><h2>Patient queue <span>{patients.length}</span></h2>
            <button className="icon-btn" aria-label="Refresh queue and chart" title="Refresh queue and chart" disabled={locked}
              onClick={() => { if (canLeave()) refresh(); }}><RefreshCw/></button>
          </div>
          <div className="control"><Search/><input type="search" aria-label="Search patients" placeholder="Search name, ID or phone" value={query} onChange={e => setQuery(e.target.value)}/></div>
          <select aria-label="Filter by health status" value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="all">All health statuses</option>
            {Object.entries(levels).map(([key,label]) => <option key={key} value={key}>{label} ({patients.filter(p => p.health_status === key).length})</option>)}
          </select>
          <div className="counts">{['critical','mild'].map(key => <button key={key} className={'tag '+key} aria-pressed={filter === key}
            onClick={() => setFilter(filter === key ? 'all' : key)}>{patients.filter(p => p.health_status === key).length} {levels[key]}</button>)}</div>
        </div>
        <div className="list">
          {visible.map(p => <button className="entry" key={p.id} disabled={locked} onClick={() => choose(p)} aria-current={p.id === selected ? 'true' : undefined}>
            <span className="line"><strong>{p.name}</strong><time>{new Date(p.visit_time).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})}</time></span>
            <span>{p.patient_id} · {p.age} yrs · {p.gender}</span>
            <span className={'tag '+p.health_status}>{levels[p.health_status] || levels.unknown}</span>
          </button>)}
          {!visible.length && <div className="no-results">{loading ? 'Loading queue…' : patients.length ? 'No matching patients' : error ? 'Queue unavailable' : 'No active patients'}
            {(filter !== 'all' || query) && <button onClick={() => {setFilter('all');setQuery('');}}>Clear filters</button>}</div>}
        </div>
      </aside>
      <section className="record">
        {error && <div role="alert" className="notice error">Queue update failed. Refresh to retry.</div>}
        {completed && <div role="status" className="notice">{completed}</div>}
        {current ? <>
          <div className="line chart-title">
            <h1>Consultation</h1>
            <div className="pager">
              <span>{index < 0 ? 'Outside filter' : `Patient ${index + 1} of ${visible.length}`}</span>
              <button className="icon-btn" aria-label="Previous patient" disabled={locked || index <= 0} onClick={() => choose(visible[index-1])}><ChevronLeft/></button>
              <button className="icon-btn" aria-label="Next patient" disabled={locked || index+1 >= visible.length} onClick={() => choose(visible[index+1])}><ChevronRight/></button>
            </div>
          </div>
          <PatientView key={selected+'-'+revision} patientId={selected} level={levels[current.health_status]}
            onComplete={finish} setDirty={setDirty} saving={saving} setSaving={setSaving} loadingQueue={loading}/>
        </> : <div className="sheet vacant"><UsersRound size={34}/><h2>{loading ? 'Loading patients…' : error ? 'Unable to load patients' : 'No active consultations'}</h2>
          <button className="action secondary" disabled={loading} onClick={refresh}><RefreshCw/>Refresh queue</button></div>}
      </section>
    </main>
  </>;
}

export default function App() {
  return <BrowserRouter future={{ v7_startTransition:true, v7_relativeSplatPath:true }}>
    <Routes>
      <Route path="/login" element={<Login/>}/>
      <Route path="/*" element={<RoleProtectedRoute><DoctorApp/></RoleProtectedRoute>}/>
    </Routes>
  </BrowserRouter>;
}
