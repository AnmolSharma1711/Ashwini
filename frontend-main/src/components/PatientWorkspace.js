import React, {useEffect, useState} from 'react';
import { Activity, Files, Phone, RefreshCw, Search, UserRoundSearch } from 'lucide-react';
import {getPatients} from '../api';
import HealthMonitoringStation from './HealthMonitoringStation';
import ReportAnalysis from './ReportAnalysis';
import './PatientWorkspace.css';

const stages = {waiting:'Waiting', checking:'Checking', examined:'Examined', completed:'Completed'};

function Stage({status}) {
  return <span className={'status '+status}>{stages[status] || status}</span>;
}

export default function PatientWorkspace({view, patientId, select, busy, setBusy, setDraft, canLeave}) {
  const monitoring = view === 'monitoring';
  const [patients, setPatients] = useState([]);
  const [query, setQuery] = useState('');
  const [stage, setStage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const [initialId] = useState(patientId);
  const Icon = monitoring ? Activity : Files;
  const Section = monitoring ? HealthMonitoringStation : ReportAnalysis;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    getPatients().then(({data}) => {
      if (!active) return;
      const list = monitoring ? data.filter(p => ['waiting','checking','examined'].includes(p.status)) : data;
      setPatients(list);
      if (!initialId && monitoring && !reload) {
        select(list.find(p => p.status === 'checking')?.id ?? list.find(p => p.status === 'waiting')?.id ?? list[0]?.id ?? null);
      }
    }).catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [initialId, monitoring, reload, select]);

  const patient = patients.find(p => p.id === patientId);
  const term = query.toLowerCase().trim();
  const visible = patients.filter(p => (!stage || p.status === stage) &&
    [p.name,p.patient_id,p.phone,String(p.id)].some(value => value?.toLowerCase().includes(term)));

  function updateStatus(status) {
    setPatients(list => list.map(p => p.id === patientId ? {...p,status} : p));
  }

  return <main className="clinical">
    <div className="station-heading">
      <span className="station-glyph"><Icon/></span>
      <h1>{monitoring ? 'Health Monitoring Station' : 'Report analysis'}</h1>
    </div>
    <div className="station-grid">
      <aside className="station-box patient-picker">
        <div className="picker-tools">
          <div className="station-line">
            <h2>{monitoring ? 'Active patients' : 'Patients'} <span className="total">{visible.length}</span></h2>
            <button className="icon-btn" aria-label="Refresh patients" title="Refresh patients" disabled={busy || loading}
              onClick={() => { if (canLeave()) { setLoading(true); setReload(n => n+1); } }}><RefreshCw/></button>
          </div>
          <div className="control"><Search/><input aria-label="Search patients" type="search" value={query}
            onChange={e => setQuery(e.target.value)} placeholder="Search name, ID or phone"/></div>
          <select aria-label="Filter patients by status" value={stage} onChange={e => setStage(e.target.value)}>
            <option value="">All visit statuses</option>
            {Object.entries(stages).filter(([key]) => !monitoring || key !== 'completed').map(([key,label]) =>
              <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
        <div className="picker-list">
          {loading ? <p role="status">Loading patients…</p> : error ? <p role="alert">Could not load patients. Try refreshing.</p> :
            visible.length ? visible.map(p => <button key={p.id} disabled={busy} aria-current={p.id === patientId ? 'true' : undefined}
              onClick={() => { if (p.id !== patientId && canLeave()) select(p.id); }}>
              <span className="station-line"><strong>{p.name}</strong><Stage status={p.status}/></span>
              <span>{p.patient_id} · {p.age} yrs · {p.gender}</span>
            </button>) : <p>{patients.length ? 'No matching patients.' : 'No patients available.'}</p>}
        </div>
      </aside>
      <div className="patient-work">
        {!loading && !error && patient ? <>
          <section className="station-profile">
            <div className="station-line">
              <div className="person">
                <span className="initial">{patient.name.trim().split(/\s+/).slice(0,2).map(n => n[0])}</span>
                <div><h2>{patient.name}</h2>{patient.patient_id} · {patient.age} years · {patient.gender}</div>
              </div>
              <Stage status={patient.status}/>
            </div>
            <div className="patient-context">
              <span><Phone size={15}/> {patient.phone || 'No phone on file'}</span>
              <span><strong>Reason for visit</strong> {patient.reason || 'Not recorded'}</span>
            </div>
            {!visible.includes(patient) && <small>Selected patient is outside the current filter.</small>}
          </section>
          <Section key={patient.id} patient={patient} updateStatus={updateStatus} busy={busy} setBusy={setBusy} setDraft={setDraft}/>
        </> : <section className="station-box pick-prompt">
          <span className="station-glyph"><UserRoundSearch/></span>
          <h2>{loading ? 'Loading…' : error ? 'Patient list unavailable' : 'Select a patient'}</h2>
          {!loading && !error && <p>{monitoring ? 'Choose an active patient to review or record vital signs.' : 'Choose a patient to upload documents and review their reports.'}</p>}
        </section>}
      </div>
    </div>
  </main>;
}

