import React from 'react';
import { Records, Vitals, More, when } from '../components/Records';

export default function Measurements() {
  return <Records paths="measurements">{({measurements}) => <>
    <div className="line"><h1>My vitals</h1><More to="/health-progress">Health trends</More></div>
    {measurements.length ? measurements.map(m => <section className="card" key={m.id}>
      <div className="line"><h2>{when(m.timestamp)}</h2><span className="tag">{m.source}</span></div>
      <Vitals reading={m}/>
    </section>) : <div className="card empty">No measurements recorded yet.</div>}
  </>}</Records>;
}
