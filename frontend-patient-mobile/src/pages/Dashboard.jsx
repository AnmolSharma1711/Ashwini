import React from 'react';
import { CalendarDays, ChartNoAxesCombined, Pill, CalendarClock, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import Clinic from '../components/Clinic';
import { Records, More, Tag, Vitals, Medicines, Details, when } from '../components/Records';

export default function Dashboard() {
  return <Records paths="profile measurements prescription visits">
    {({profile, measurements, prescription, visits}) => {
      const latest = measurements[0];
      const visit = visits.current_visit;
      return <>
        <section className="welcome">
          <Clinic/>
          <div className="date"><CalendarDays/>{new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</div>
          <h1>Hello, {profile.name.split(' ')[0]}</h1>
          <div className="identity"><span>Patient ID <strong>{profile.patient_id}</strong></span><span>Health status <Tag value={profile.health_status}/></span></div>
        </section>
        <Link className="appointment" to="/visits">
          <span className="symbol"><CalendarClock/></span>
          <div><small>Next appointment</small><strong>{profile.next_visit_date ? when(profile.next_visit_date) : 'Not scheduled'}</strong></div>
          <ArrowRight size={18}/>
        </Link>
        <section className="card">
          <div className="line">
            <div><h2>Latest vitals</h2><p>{latest ? when(latest.timestamp) : 'No measurements recorded yet'}</p></div>
            <More to="/measurements">View history</More>
          </div>
          <Vitals reading={latest}/>
          <Link className="trends-link" to="/health-progress"><ChartNoAxesCombined/>Health trends <span>{measurements.length} {measurements.length===1?'record':'records'}</span><ArrowRight/></Link>
        </section>
        <div className="pair">
          <section className="card">
            <div className="line"><h2><CalendarClock/>Latest visit</h2><More to="/visits">All visits</More></div>
            {visit?.visit_time ? <Details rows={[
              ['Visit date',when(visit.visit_time)],['Visit status',<Tag value={visit.status}/>],
              ['Reason',visit.reason],['Doctor’s notes',visit.notes]
            ]}/> : <div className="empty">No visits recorded yet.</div>}
          </section>
          <section className="card">
            <div className="line"><h2><Pill/>Current prescription</h2><More to="/prescription">View all</More></div>
            <Medicines items={prescription.medicines}/>
          </section>
        </div>
      </>;
    }}
  </Records>;
}
