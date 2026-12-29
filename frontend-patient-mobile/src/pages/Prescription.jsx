import React from 'react';
import { Pill } from 'lucide-react';
import { Records, Medicines, when } from '../components/Records';

export default function Prescription() {
  return <Records paths="prescription prescription-history">{({prescription, 'prescription-history':history}) => <>
    <h1>My prescriptions</h1>
    <section className="card"><h2><Pill/>Current prescription</h2><Medicines items={prescription.medicines}/></section>
    <h2>Prescription history</h2>
    {history.length ? history.map(p => <section className="card" key={p.id}>
      <h3>{when(p.created_at)}</h3>
      {p.visit_date && <p>Visit on {when(p.visit_date)}</p>}
      <Medicines items={p.medicines}/>
    </section>) : <div className="card empty">No previous prescriptions.</div>}
  </>}</Records>;
}
