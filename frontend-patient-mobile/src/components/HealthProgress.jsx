import React, { useState } from 'react';
import { LineChart, Line, CartesianGrid, XAxis, YAxis, ResponsiveContainer, Tooltip, Legend } from 'recharts';
import { Records, metrics, when, More } from './Records';
import './HealthProgress.css';

function points(measurements, days) {
  const cutoff = Date.now() - days*86400000;
  return measurements.filter(m => !days || Date.parse(m.timestamp)>=cutoff).map(m => {
    const bp = String(m.blood_pressure || '').match(/^\s*(\d+)\s*\/\s*(\d+)\s*$/);
    return {...m, systolic:bp ? Number(bp[1]) : null, diastolic:bp ? Number(bp[2]) : null};
  }).sort((a,b) => Date.parse(a.timestamp)-Date.parse(b.timestamp));
}

export default function HealthProgress() {
  const [days, setDays] = useState(7);
  return <Records paths="measurements">{({measurements}) => {
    const data = points(measurements,days);
    return <>
      <div className="line"><h1>Health trends</h1><More to="/measurements">All vitals</More></div>
      <div className="line">
        <div className="ranges" role="group" aria-label="Time range">
          {[7,30,0].map(n => <button key={n} aria-pressed={days===n} onClick={() => setDays(n)}>{n ? n+' days' : 'All time'}</button>)}
        </div>
        <small>{data.length} {data.length===1?'record':'records'}{data.length > 0 && ' · Latest '+when(data[data.length-1].timestamp)}</small>
      </div>
      {!data.length ? <div className="card empty">No readings in this period.
        {measurements.length > 0 && <button className="action secondary" onClick={() => setDays(0)}>Show all time</button>}
      </div> : <div className="pair charts">
        {metrics.map(([key,title,unit,Icon,color]) => {
          const series = key==='blood_pressure' ? [['systolic','Systolic',color],['diastolic','Diastolic','#00766b']] : [[key,title,color]];
          const available = data.some(row => series.some(([field]) => row[field]!=null));
          return <section key={key} className="card">
            <h2><Icon/>{title} <small>({unit})</small></h2>
            {available ? <ResponsiveContainer width="100%" height={250}>
              <LineChart data={data} margin={{top:24,right:20,bottom:0,left:-15}}>
                <CartesianGrid stroke="#e5efec" vertical={false}/>
                <XAxis dataKey="timestamp" tickFormatter={v => new Date(v).toLocaleDateString('en-GB',{day:'numeric',month:'short'})} minTickGap={30} tickMargin={8}/>
                <YAxis domain={['auto','auto']} width={60}/>
                <Tooltip labelFormatter={when} formatter={value => value+' '+unit}/>
                {series.length>1 && <Legend/>}
                {series.map(([field,label,stroke]) => <Line key={field} name={label} dataKey={field} stroke={stroke}
                  strokeWidth={2.5} dot={{r:3}} isAnimationActive={false} type="linear"/>)}
              </LineChart>
            </ResponsiveContainer> : <div className="empty">No readings for this vital.</div>}
          </section>;
        })}
      </div>}
    </>;
  }}</Records>;
}
