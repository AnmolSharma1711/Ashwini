import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, HeartPulse, Thermometer, Droplets, ArrowRight, Pill, RefreshCw } from 'lucide-react';
import api from '../api/axiosInstance';

export function Records({paths, children}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const {signal} = controller;
    let timer;
    let fetching = false;
    async function refresh() {
      if (document.hidden || fetching) return;
      clearTimeout(timer);
      fetching = true;
      try {
        const responses = await Promise.all(paths.split(' ').map(async path => {
          try {
            const res = await api.get('/api/patient-portal/'+path+'/', {signal});
            return [path,res.data];
          } catch (err) {
            if (path === 'prescription' && err.response?.status === 404) return [path,{medicines:[]}];
            throw err;
          }
        }));
        if (!signal.aborted) { setData(Object.fromEntries(responses)); setError(false); }
      } catch {
        if (!signal.aborted) setError(true);
      } finally {
        fetching = false;
        if (!signal.aborted && !document.hidden) timer = setTimeout(refresh,10000);
      }
    }
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
      clearTimeout(timer);
      controller.abort();
    };
  }, [paths,attempt]);

  return <>
    {error && <div className="notice error" role="alert">
      {data ? 'Update failed. Showing the last available records.' : 'Could not load your records.'}
      <button className="action secondary" onClick={() => retry(attempt+1)}><RefreshCw/>Retry</button>
    </div>}
    {data ? children(data) : !error && <p className="empty" role="status">Loading your records…</p>}
  </>;
}

export function when(value) {
  if (!value) return 'Not recorded';
  const day = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(day ? value+'T00:00:00' : value);
  return date.toLocaleString('en-GB', {day:'numeric',month:'short',year:'numeric',...(!day && {hour:'2-digit',minute:'2-digit'})});
}

export function More({to, children}) {
  return <Link className="more" to={to}>{children}<ArrowRight size={16}/></Link>;
}

export function Tag({value}) {
  const labels = {unknown:'Unassessed',normal:'Normal',critical:'Critical',mild:'Needs attention',checking:'Checking vitals',examined:'Examined',waiting:'Waiting',completed:'Completed'};
  return <span className={'tag '+value}>{labels[value] || value || 'Not recorded'}</span>;
}

export const metrics = [
  ['blood_pressure','Blood pressure','mmHg',Activity,'#7552af'],
  ['heart_rate','Heart rate','bpm',HeartPulse,'#bc415d'],
  ['temperature','Temperature','°C',Thermometer,'#af631c'],
  ['spo2','Oxygen saturation','%',Droplets,'#2775b4']
];

export function Vitals({reading}) {
  return <>
    {reading?.source === 'device' && <p>Device estimates · Temperature is measured at the skin surface. Confirm readings with your care team.</p>}
    <div className="metrics">
    {metrics.map(([key,title,unit,Icon,color]) => <div key={key}>
      <span className="symbol" style={{color}}><Icon/></span>
      <div><span>{title}</span><div><strong>{reading?.[key] ?? '—'}</strong> <small>{unit}</small></div></div>
    </div>)}
  </div></>;
}

export function Medicines({items}) {
  if (!items?.length) return <div className="empty"><Pill/>No medicines listed.</div>;
  return <ul className="medicines">{items.map((item,i) => <li key={i}>
    <span className="symbol"><Pill/></span>
    <div><strong>{item.name}</strong><p>{[item.type,item.dose].filter(Boolean).join(' · ')}</p></div>
    {item.quantity && <span className="quantity">{item.quantity}</span>}
  </li>)}</ul>;
}

export function Details({rows}) {
  return <dl>{rows.map(([key,value]) => <div key={key}><dt>{key}</dt><dd>{value || 'Not recorded'}</dd></div>)}</dl>;
}
