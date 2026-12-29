import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarDays, UserRoundPlus, Repeat2, Search, RefreshCw, Trash2, X, UsersRound, CheckCircle2 } from 'lucide-react';
import { getPatients, deletePatient } from '../api';
import VisitPanel from './VisitPanel';
import Clinic from './Clinic';

const stages = { all: 'All patients', waiting: 'Waiting', checking: 'Checking', examined: 'Examined', completed: 'Completed' };
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

export default function RegistrationDashboard() {
  const [patients, setPatients] = useState([]);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [stage, setStage] = useState('all');
  const [query, setQuery] = useState('');
  const [panel, setPanel] = useState(null);
  const request = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++request.current;
    setBusy(true);
    setError('');
    try {
      const { data } = await getPatients();
      if (id === request.current) setPatients(data);
    } catch {
      if (id === request.current) setError('Could not update the queue. Refresh to try again.');
    } finally {
      if (id === request.current) setBusy(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  function saved(data) {
    setPanel(null);
    setMessage(`${data.patient.name} ${data.is_returning ? 'checked in' : 'registered'}. Patient ID: ${data.patient_id}.${data.is_returning ? '' : ' Share this ID with the patient.'}`);
    setStage('all');
    setQuery('');
    refresh();
  }

  async function remove(patient) {
    if (!window.confirm(`Permanently delete ${patient.name} (${patient.patient_id}) and their records? This cannot be undone.`)) return;
    setBusy(true);
    try {
      await deletePatient(patient.id);
      setMessage('Patient deleted.');
      refresh();
    } catch {
      setError('Could not delete the patient. Please try again.');
      setBusy(false);
    }
  }

  const term = query.trim().toLowerCase();
  const matches = patients.filter(p => [p.name, p.phone, p.patient_id].some(field => field?.toLowerCase().includes(term)));
  const rows = matches.filter(p => stage === 'all' || p.status === stage);

  return <>
    <section className="banner">
      <Clinic/>
      <div className="date"><CalendarDays/>{new Date().toLocaleDateString('en-GB', { weekday:'long', day:'numeric', month:'long', year:'numeric' })}</div>
      <h1>Reception desk</h1>
      <div className="actions">
        <button className="action primary" onClick={() => setPanel('new')}><UserRoundPlus/>New patient</button>
        <button className="action secondary" onClick={() => setPanel('returning')}><Repeat2/>Returning patient</button>
      </div>
    </section>
    {message && <div role="status" className="notice"><CheckCircle2/>{message}<button aria-label="Dismiss" className="icon-btn" onClick={() => setMessage('')}><X/></button></div>}
    {error && <div role="alert" className="notice error">{error}</div>}
    <section className="queue">
      <div className="queue-head">
        <h2>Patient queue</h2>
        <div className="control"><Search/><input type="search" aria-label="Search queue" placeholder="Search by name, ID or phone" value={query} onChange={e => setQuery(e.target.value)}/></div>
        <button className="icon-btn" title="Refresh queue" aria-label="Refresh queue" disabled={busy} onClick={refresh}><RefreshCw/></button>
      </div>
      <div className="stages" role="group" aria-label="Filter by status">
        {Object.entries(stages).map(([key, label]) => <button key={key} aria-pressed={stage === key} onClick={() => setStage(key)}>
          {label}<span>{key === 'all' ? matches.length : matches.filter(p => p.status === key).length}</span>
        </button>)}
      </div>
      {rows.length ? <table aria-label="Patient queue">
        <thead><tr><th>Patient</th><th>Age / Gender</th><th>Phone</th><th>Visit time</th><th>Reason</th><th>Status</th><th aria-label="Actions"/></tr></thead>
        <tbody>{rows.map(p => {
          const visit = new Date(p.visit_time);
          return <tr key={p.id}>
            <td><div className="person"><span className="initial">{p.name.split(/\s+/).slice(0,2).map(n => n[0])}</span>
              <div><strong>{p.name}</strong><small>{p.patient_id}</small></div></div></td>
            <td data-label="Age / Gender">{p.age} · {p.gender}</td>
            <td data-label="Phone">{p.phone || '—'}</td>
            <td data-label="Visit time">{time.format(visit)}<small>{date.format(visit)}</small></td>
            <td data-label="Reason">{p.reason || '—'}</td>
            <td><span className={`status ${p.status}`}>{stages[p.status] || p.status}</span></td>
            <td><button className="icon-btn remove" disabled={busy} title="Delete patient" aria-label={`Delete ${p.name}`} onClick={() => remove(p)}><Trash2/></button></td>
          </tr>;
        })}</tbody>
      </table> : <div className="empty" role="status"><UsersRound size={32}/>
        {busy ? 'Loading patients…' : error ? 'Queue unavailable' : !patients.length ? 'No patients registered yet' : 'No matching patients'}
        {(term || stage !== 'all') && <button className="action secondary" onClick={() => { setQuery(''); setStage('all'); }}>Clear filters</button>}
      </div>}
    </section>
    {panel && <VisitPanel returning={panel === 'returning'} close={() => setPanel(null)} saved={saved}/>}
  </>;
}
