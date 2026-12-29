import React, {useEffect, useState} from 'react';
import {Activity, CheckCheck, HeartPulse, Thermometer, Droplets, Radio, PenLine, Save, Play, RefreshCw, History} from 'lucide-react';
import {createMeasurement, createMeasurementSession, getAllMeasurements, getLatestMeasurement, updatePatient} from '../api';
import {Notice, stamp} from './StationFeedback';

const metrics = [
  ['blood_pressure','Blood pressure','mmHg',Activity,'120/80'],
  ['heart_rate','Heart rate','bpm',HeartPulse,'72'],
  ['temperature','Temperature','°C',Thermometer,'36.4'],
  ['spo2','Oxygen saturation','%',Droplets,'98']
];
const blank = {blood_pressure:'',heart_rate:'',temperature:'',spo2:''};

export default function HealthMonitoringStation({patient, updateStatus, busy, setBusy, setDraft}) {
  const [values,setValues] = useState(blank);
  const [readings,setReadings] = useState([]);
  const [message,setMessage] = useState(null);
  const [loading,setLoading] = useState(true);
  const [failed,setFailed] = useState(false);
  const [refresh,setRefresh] = useState(0);
  const [session,setSession] = useState(null);
  const [device,setDevice] = useState(false);
  const latest = readings[0];
  const dirty = Object.values(values).some(value => value.trim());
  const locked = busy || loading;
  const id = patient.id;

  useEffect(() => { setDraft(dirty); },[dirty,setDraft]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    getAllMeasurements(id).then(({data}) => {
      if (active) { setReadings(data); setFailed(false); }
    }).catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  },[id,refresh]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    let poll;
    function finish(result) {
      if (!active) return;
      active = false;
      clearTimeout(poll);
      setSession(null);
      setBusy(false);
      setMessage(result);
    }
    async function check() {
      try {
        const {data} = await getLatestMeasurement(id);
        if (!active) return;
        if (data?.source === 'device' && data.id !== session.previous && Date.parse(data.timestamp) >= session.start) {
          setReadings(list => [data,...list]);
          finish({text:'New device reading received.'});
          return;
        }
      } catch {
        // A temporary connection failure should not end the capture window.
      }
      if (active) poll = setTimeout(check,2000);
    }
    poll = setTimeout(check,2000);
    const timeout = setTimeout(() => finish({error:true,text:'No device reading received in 60 seconds. Check the monitor and refresh vitals before retrying.'}),60000);
    return () => { active = false; clearTimeout(poll); clearTimeout(timeout); };
  },[session,id,setBusy]);

  async function changeStatus(status) {
    setBusy(true);
    setMessage(null);
    try {
      await updatePatient(id,{status});
      updateStatus(status);
      setMessage({text:status === 'checking' ? 'Health check started.' : 'Examination complete. The patient is marked as examined.'});
    } catch {
      setMessage({error:true,text:'Could not update the visit status. Try again.'});
    } finally { setBusy(false); }
  }

  async function startDevice() {
    setMessage(null);
    setBusy(true);
    const start = Date.now();
    try {
      await createMeasurementSession(id,Number(process.env.REACT_APP_DEVICE_ID || 1));
      updateStatus('checking');
      setSession({start,previous:latest?.id});
    } catch (err) {
      setBusy(false);
      setMessage({error:true,text:err.response?.status === 409 ? 'This monitor is in use. Wait for the current session to finish.' :
        err.response?.status === 503 ? 'Device authentication is not configured. Use manual entry.' :
        err.response?.status === 404 ?
        'Monitor not found. Check the ESP32 registration in Devices or use manual entry.' :
        'Could not start the monitor. Check the device connection and try again.'});
    }
  }

  async function save(event) {
    event.preventDefault();
    if (locked) return;
    const fields = Object.fromEntries(Object.entries(values).filter(([,value]) => value.trim()).map(([key,value]) => [key,value.trim()]));
    if (!Object.keys(fields).length) return;
    setMessage(null);
    setBusy(true);
    try {
      const {data} = await createMeasurement(id,{...fields,source:'manual'});
      setReadings(list => [data,...list]);
      setFailed(false);
      setValues(blank);
      setMessage({text:'Vitals saved for '+patient.name+' ('+patient.patient_id+').'});
    } catch {
      setMessage({error:true,text:'Could not save vitals. Check your entries and connection, then try again.'});
    } finally { setBusy(false); }
  }

  function useDeviceValues() {
    const next = {...values};
    for (const [key] of metrics) if (!next[key] && latest[key] != null) next[key] = String(latest[key]);
    setValues(next);
    setMessage(null);
  }

  return <>
    <section className="station-box readings">
      <div className="station-line">
        <div><h2>Latest vitals</h2><p>{loading ? 'Loading readings…' : failed ? 'Unable to refresh readings. Displayed values may be outdated.' :
          latest ? stamp(latest.timestamp)+' · '+(latest.source === 'device' ? 'Device' : 'Manual entry') : 'No measurements recorded yet'}</p></div>
        <div className="station-buttons">
          <button className="icon-btn" aria-label="Refresh vitals" title="Refresh vitals" disabled={locked} onClick={() => setRefresh(n => n+1)}><RefreshCw/></button>
          {patient.status === 'waiting' && <button className="action primary" disabled={locked} onClick={() => changeStatus('checking')}><Play/>Start health check</button>}
          {patient.status === 'checking' && latest && <button className="action primary" disabled={locked || dirty || failed}
            onClick={() => changeStatus('examined')}><CheckCheck/>Complete examination</button>}
        </div>
      </div>
      <div className="vital-grid">
        {metrics.map(([key,label,unit,Icon]) => <div key={key}>
          <span><Icon/>{label}</span><strong>{latest?.[key] ?? '—'}</strong> <small>{unit}</small>
        </div>)}
      </div>
      {readings.length>1 && <details>
        <summary><History size={16}/> Previous readings ({readings.length-1})</summary>
        <div className="station-scroll"><table><thead><tr><th>Recorded</th>{metrics.map(([key,label,unit]) => <th key={key}>{label} ({unit})</th>)}<th>Source</th></tr></thead>
          <tbody>{readings.slice(1).map(row => <tr key={row.id}><td>{stamp(row.timestamp)}</td>{metrics.map(([key]) => <td key={key}>{row[key] ?? '—'}</td>)}<td>{row.source}</td></tr>)}</tbody>
        </table></div>
      </details>}
    </section>
    <Notice message={message} dismiss={() => setMessage(null)}/>
    <section className="station-box entry-panel">
      <div className="station-line">
        <h2>Record vitals</h2>
        <div className="mode" role="group" aria-label="Measurement method">
          <button aria-pressed={!device} disabled={busy} onClick={() => setDevice(false)}><PenLine/>Manual</button>
          <button aria-pressed={device} disabled={busy} onClick={() => setDevice(true)}><Radio/>Device</button>
        </div>
      </div>
      {device ? <div className="device-panel">
        <span className="station-glyph"><Radio/></span>
        <h3>ESP32 health monitor</h3>
        {session ? <>
          <p role="status">Waiting up to 60 seconds for a new device reading for {patient.name}.</p>
          <button className="action secondary" onClick={() => {
            setSession(null); setBusy(false); setMessage({text:'Stopped waiting. The device may still send a reading. Refresh vitals to check.'});
          }}>Stop waiting</button>
        </> : <>
          <p>{dirty ? 'Save or clear your manual readings before starting the device.' : 'Check that the monitor is connected to Wi-Fi and ready for this patient.'}</p>
          <button className="action primary" disabled={locked || dirty} onClick={startDevice}><Radio/>Start device measurement</button>
        </>}
      </div> : <form onSubmit={save}>
        <p>Enter at least one reading. Blank fields will stay empty.</p>
        <fieldset disabled={locked}>
          {metrics.map(([key,label,unit,,example]) => <label key={key}>{label}
            <span className="control">
              <input name={key} value={values[key]} placeholder={example} autoComplete="off"
                type={key === 'blood_pressure' ? 'text' : 'number'}
                {...(key === 'blood_pressure' ? {pattern:'[0-9]+/[0-9]+',maxLength:20,title:'Use two numbers separated by a slash, such as 120/80'} : {step:'0.1',inputMode:'decimal'})}
                {...(key === 'spo2' ? {min:0,max:100} : {})}
                onChange={e => {setValues({...values,[key]:e.target.value});setMessage(null);}}/>
              <small>{unit}</small>
            </span>
          </label>)}
        </fieldset>
        {latest?.source==='device' && !failed && <button type="button" className="fill-device" disabled={locked} onClick={useDeviceValues}>Fill blank fields from the latest device reading</button>}
        <div className="station-buttons">
          <button type="button" className="action secondary" disabled={busy || !dirty} onClick={() => setValues(blank)}>Clear</button>
          <button className="action primary" disabled={!dirty || locked}><Save/>Save measurement</button>
        </div>
      </form>}
    </section>
  </>;
}
