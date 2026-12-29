import React from 'react';
import { useAuth } from '../context/AuthContext';
import { Records, Vitals, Details, More, when, Tag } from '../components/Records';

export default function Profile() {
  const { user } = useAuth();
  return <Records paths="profile">{({profile:p}) => <>
    <h1>My profile</h1>
    <div className="pair">
      <section className="card">
        <h2>Personal information</h2>
        <Details rows={[['Patient ID',p.patient_id],['Name',p.name],['Age',p.age+' years'],['Gender',p.gender],['Email',user.email],['Phone',p.phone],['Address',p.address]]}/>
      </section>
      <section className="card">
        <h2>Health information</h2>
        <Details rows={[['Health status',<Tag value={p.health_status}/>],['Visit status',<Tag value={p.status}/>],['Next appointment',p.next_visit_date ? when(p.next_visit_date) : 'Not scheduled']]}/>
        <More to="/visits">Visit history</More>
      </section>
    </div>
    <section className="card">
      <div className="line"><h2>Latest vitals</h2><More to="/measurements">All vitals</More></div>
      <p>{p.latest_measurement ? when(p.latest_measurement.timestamp) : 'No measurements recorded yet'}</p>
      <Vitals reading={p.latest_measurement}/>
    </section>
  </>}</Records>;
}
