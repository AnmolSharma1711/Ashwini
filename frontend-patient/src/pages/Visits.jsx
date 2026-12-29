import React from 'react';
import { CalendarDays } from 'lucide-react';
import { Records, Details, Tag, when } from '../components/Records';

function Visit({visit}) {
  return <section className="card">
    <div className="line"><h2><CalendarDays/>{when(visit.visit_time)}</h2><Tag value={visit.status}/></div>
    <Details rows={[
      ['Health status',<Tag value={visit.health_status}/>], ['Reason for visit',visit.reason],
      ['Doctor’s notes',visit.notes], ['Next appointment',visit.next_visit_date ? when(visit.next_visit_date) : 'Not scheduled'],
      ...(visit.archived_at ? [['Archived',when(visit.archived_at)]] : [])
    ]}/>
  </section>;
}

export default function Visits() {
  return <Records paths="visits">{({visits}) => <>
    <h1>My visits</h1>
    {visits.current_visit?.visit_time ? <Visit visit={visits.current_visit}/> : <div className="card empty">No current visit.</div>}
    <h2>Visit history</h2>
    {visits.visit_history.length ? visits.visit_history.map(v => <Visit key={v.id} visit={v}/>) : <div className="card empty">No previous visits.</div>}
  </>}</Records>;
}
