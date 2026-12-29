import React, { useEffect, useState } from 'react';
import { Activity, CheckCheck, ClipboardPenLine, Clock3, Droplets, Files, HeartPulse, MapPin, Phone, Pill, Plus, Save, Thermometer, Trash2 } from 'lucide-react';
import { getPatient, updatePatient, updatePrescription } from '../api';
import Reports from './Reports';

const blank = { name:'', dose:'', type:'Tablet', quantity:'Full' };
const tabs = [['Notes', ClipboardPenLine], ['Prescription', Pill], ['Reports', Files]];
const metrics = [
  ['blood_pressure','Blood pressure','mmHg',Activity],
  ['temperature','Temperature','°C',Thermometer],
  ['spo2','SpO₂','%',Droplets],
  ['heart_rate','Heart rate','bpm',HeartPulse]
];
const timestamp = value => new Date(value).toLocaleString('en-GB',{ day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit' });

export default function PatientView({patientId, level, onComplete, setDirty, saving, setSaving, loadingQueue}) {
  const [patient, setPatient] = useState(null);
  const [vitalsOffline, setVitalsOffline] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [tab, setTab] = useState('Notes');
  const [message, setMessage] = useState(null);
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState('');
  const [items, setItems] = useState([]);
  const [draft, setDraft] = useState(blank);

  useEffect(() => {
    let active = true;
    setFailed(false);
    getPatient(patientId).then(({data}) => {
      if (!active) return;
      setPatient(data);
      setNotes(data.notes || '');
      setDate(data.next_visit_date || '');
      setItems(data.prescription?.medicines || []);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [patientId, attempt]);

  const loadedId = patient?.id;
  useEffect(() => {
    if (loadedId !== patientId) return;
    let active = true;
    let timer;
    async function refreshVitals() {
      try {
        const {data} = await getPatient(patientId);
        if (!active) return;
        setVitalsOffline(false);
        setPatient(current => ({...current,latest_measurement:data.latest_measurement,health_status:data.health_status}));
      } catch {
        if (active) setVitalsOffline(true);
      } finally {
        if (active) timer = setTimeout(refreshVitals,10000);
      }
    }
    timer = setTimeout(refreshVitals,10000);
    return () => { active = false; clearTimeout(timer); };
  },[loadedId,patientId]);

  const notesChanged = notes !== (patient?.notes || '') || date !== (patient?.next_visit_date || '');
  const pending = JSON.stringify(draft) !== JSON.stringify(blank);
  const changed = JSON.stringify(items) !== JSON.stringify(patient?.prescription?.medicines || []);
  const dirty = notesChanged || changed || pending;
  useEffect(() => { setDirty(dirty); }, [dirty, setDirty]);

  if (!patient) return <div className="sheet vacant" role="status">
    {failed ? <>Could not load the patient record.<button className="action secondary" onClick={() => retry(attempt+1)}>Try again</button></> : 'Loading record…'}
  </div>;

  const locked = saving || loadingQueue;
  const measurement = patient.latest_measurement;
  async function save(action) {
    if (action === 'complete' && !window.confirm('Complete the consultation for ' + patient.name + ' (' + patient.patient_id + ')? This removes them from the active queue.')) return;
    setMessage(null);
    setSaving(true);
    try {
      if (action === 'complete') {
        await updatePatient(patientId, {status:'completed'});
        onComplete();
      } else if (action === 'notes') {
        const values = { notes, next_visit_date:date || null };
        await updatePatient(patientId, values);
        setPatient({...patient, ...values});
        setMessage({text:'Notes and next visit saved.'});
      } else {
        await updatePrescription(patientId, {medicines:items});
        setPatient({...patient, prescription:{medicines:items}});
        setMessage({text:'Prescription saved.'});
      }
    } catch {
      setMessage({error:true, text:action === 'complete' ? 'Could not complete the consultation. Try again.' : 'Could not save changes. Your draft is still here.'});
    } finally {
      setSaving(false);
    }
  }

  function add(event) {
    event.preventDefault();
    if (!draft.name.trim()) return;
    setItems([...items, {...draft, name:draft.name.trim()}]);
    setDraft(blank);
    setMessage(null);
  }

  return <div className="chart">
    <section className="profile sheet">
      <div className="identity">
        <span className="initial">{patient.name.split(/\s+/).slice(0,2).map(n => n[0])}</span>
        <div><h2>{patient.name}</h2><div>{patient.patient_id} · {patient.age} years · {patient.gender}</div></div>
        <span className={'tag '+patient.health_status}>{{unknown:'Unassessed',normal:'Stable',critical:'Critical',mild:'Needs attention'}[patient.health_status] || level || 'Unassessed'}</span>
      </div>
      <div className="facts">
        <span><Clock3/>{timestamp(patient.visit_time)} · {patient.status}</span>
        <span><Phone/>{patient.phone || 'No phone on file'}</span>
        <span><MapPin/>{patient.address || 'No address on file'}</span>
      </div>
      <div className="reason"><strong>Reason for visit</strong> {patient.reason || 'Not recorded'}</div>
    </section>
    <section className="sheet vital-panel">
      <div className="line"><h3>Latest vitals</h3><small>{measurement ? timestamp(measurement.timestamp) : 'No measurements recorded'}</small></div>
      {vitalsOffline && <p role="alert">Could not refresh vitals. The last reading may be outdated.</p>}
      {measurement?.source==='device' && <p>Device estimates · Surface temperature only. Verify independently before clinical use.</p>}
      <div className="metrics">
        {metrics.map(([key,label,unit,Icon]) => <div key={key}>
          <span><Icon/>{label}</span>
          <strong>{measurement?.[key] ?? '—'}</strong> <small>{unit}</small>
        </div>)}
      </div>
    </section>
    <section className="sheet consultation">
      <nav aria-label="Consultation sections">
        {tabs.map(([name,Icon]) => <button key={name} aria-pressed={name===tab} onClick={() => {setTab(name);setMessage(null);}} disabled={saving}>
          <Icon/>{name}{((name === 'Notes' && notesChanged) || (name === 'Prescription' && (changed || pending))) && <span title="Unsaved changes"> •</span>}
        </button>)}
      </nav>
      <fieldset className="editor" disabled={locked} onChange={() => setMessage(null)}>
        {tab === 'Notes' && <>
          <label>Clinical notes<textarea rows={4} placeholder="Observations, diagnosis and treatment plan" value={notes} onChange={e => setNotes(e.target.value)}/></label>
          <div className="line note-actions">
            <label>Next visit date<input type="date" value={date} onChange={e => setDate(e.target.value)}/></label>
            <button className="action primary" disabled={!notesChanged} onClick={() => save('notes')}><Save/>Save notes</button>
          </div>
        </>}
        {tab === 'Prescription' && <>
          <h3>Medicines ({items.length})</h3>
          {items.map((med,i) => <div key={i} className="line medicine">
            <div><strong>{med.name}</strong><div>{[med.type,med.quantity,med.dose].filter(Boolean).join(' · ')}</div></div>
            <button className="icon-btn" aria-label={'Remove '+med.name} onClick={() => {setItems(items.filter((_,j) => i!==j));setMessage(null);}}><Trash2/></button>
          </div>)}
          <form className="medicine-form" onSubmit={add}>
            <label>Medicine name<input required value={draft.name} onChange={e => setDraft({...draft,name:e.target.value})}/></label>
            <label>Dose<input value={draft.dose} onChange={e => setDraft({...draft,dose:e.target.value})}/></label>
            <label>Type<select value={draft.type} onChange={e => setDraft({...draft,type:e.target.value})}>
              {['Tablet','Capsule','Serum','Syrup','Injection','Drops'].map(x => <option key={x}>{x}</option>)}
            </select></label>
            <label>Quantity<select value={draft.quantity} onChange={e => setDraft({...draft,quantity:e.target.value})}>
              {['Full','Half','5ml','10ml','15ml','1 drop','2 drops'].map(x => <option key={x}>{x}</option>)}
            </select></label>
            <div className="rx-actions">
              {pending && <button type="button" onClick={() => setDraft(blank)}>Clear entry</button>}
              <button className="action secondary" disabled={!draft.name.trim()}><Plus/>Add medicine</button>
            </div>
          </form>
          <div className="line"><small>{pending ? 'Add or clear the entry before saving.' : ''}</small>
            <button className="action primary" disabled={!changed || pending} onClick={() => save('rx')}><Save/>Save prescription</button>
          </div>
        </>}
        {tab === 'Reports' && <Reports patientId={patientId}/>}
        {message && <div className={'notice'+(message.error?' error':'')} role="status">{message.text}</div>}
      </fieldset>
    </section>
    <footer className="line">
      <small>{dirty ? 'Save or discard your edits before completing the visit.' : 'Completing this visit removes the patient from the queue.'}</small>
      <button className="action secondary" disabled={dirty || locked} onClick={() => save('complete')}><CheckCheck/>Complete consultation</button>
    </footer>
  </div>;
}
