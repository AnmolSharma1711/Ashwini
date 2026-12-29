import React, { useLayoutEffect, useRef, useState } from 'react';
import { Search, X, ArrowRight } from 'lucide-react';
import { createPatient, searchPatients } from '../api';

const consents = {
  data_collection_consent: 'I consent to my health information being collected and stored by this healthcare facility.',
  data_usage_consent: 'I consent to my health data being used for treatment, diagnosis, and quality improvement purposes.',
  privacy_policy_acknowledged: "I have read and acknowledge the hospital's privacy policy and data protection practices."
};

export default function VisitPanel({ returning, close, saved }) {
  const dialog = useRef(null);
  const [selected, select] = useState(null);
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useLayoutEffect(() => {
    const panel = dialog.current;
    panel.showModal();
    return () => panel.close();
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setError('');
    setBusy(true);
    try {
      if (returning && !selected) {
        const term = values.query.trim();
        if (!term) return setError('Enter a patient ID, name or phone number.');
        const { data } = await searchPatients(/^pat\d+$/i.test(term) ? term.toUpperCase() : term);
        setResults(data.results);
        if (data.results.length === 1) select(data.results[0]);
        return;
      }
      if (returning) {
        values.patient_id = selected.patient_id;
        if (Boolean(values.email) !== Boolean(values.password)) return setError('Enter both email and password or leave both blank.');
        if (values.password) values.username = 'linked_' + selected.patient_id;
      } else {
        values.name = values.name.trim();
        values.phone = values.phone.trim();
        if (!values.name || !values.phone) return setError('Enter a name and phone number.');
        values.username = values.name.toLowerCase().replace(/\s+/g, '');
        for (const field of Object.keys(consents)) values[field] = values[field] === 'on';
      }
      const { data } = await createPatient(values);
      saved(data);
    } catch (err) {
      const info = err.response?.data;
      const details = info?.details || info;
      setError(details && typeof details === 'object'
        ? Object.values(details).flat().join(' ')
        : 'Request failed. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  const searching = returning && !selected;
  return <dialog className="visit" ref={dialog} aria-labelledby="panel-title"
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
    <form onSubmit={submit}>
      <header><h2 id="panel-title">{returning ? 'Returning patient' : 'New patient'}</h2>
        <button type="button" className="icon-btn" aria-label="Close" disabled={busy} onClick={close}><X/></button>
      </header>
      <div className="fields">
        {returning ? selected ? <div className="selection">
          <strong>{selected.name}</strong>
          <div>{selected.patient_id} · {selected.phone || 'No phone on file'}</div>
          <button type="button" disabled={busy} onClick={() => { select(null); setResults(null); setError(''); }}>Change patient</button>
        </div> : <>
          <label>Find a patient<input name="query" placeholder="Patient ID, phone or name" required disabled={busy}
            onChange={() => { setResults(null); setError(''); }}/></label>
          {results?.length === 0 && <p role="status">No matching patients. Check the spelling or try a patient ID.</p>}
          {results?.map(p => <button className="result" type="button" key={p.id} onClick={() => select(p)}>
            <strong>{p.name}</strong> {p.patient_id} · {p.phone || 'No phone on file'}
          </button>)}
        </> : <>
          <h3>Patient details</h3>
          <label>Full name *<input name="name" autoComplete="off" required placeholder="First and last name"/></label>
          <div className="pair">
            <label>Age *<input type="number" name="age" min="0" max="150" required/></label>
            <label>Gender *<select name="gender" defaultValue="" required>
              <option value="" disabled>Select</option><option>Female</option><option>Male</option><option>Other</option>
            </select></label>
          </div>
          <label>Phone number *<input type="tel" name="phone" autoComplete="off" required/></label>
          <label>Address<input name="address" autoComplete="off"/></label>
        </>}
        {!searching && <label>Reason for visit<textarea key={selected?.id} name="reason" rows="2" placeholder="Optional"/></label>}
        {returning && selected && !selected.has_account && <details>
          <summary>Link a patient portal account</summary>
          <p>Verify the patient’s identity before entering both fields. Leave both blank for check-in only.</p>
          <label>Email<input type="email" name="email" autoComplete="off"/></label>
          <label>Password<input type="password" name="password" minLength={8} autoComplete="new-password"/></label>
        </details>}
        {!returning && <>
          <h3>Patient portal access</h3>
          <p>The patient will sign in with their assigned ID and this password.</p>
          <label>Email *<input name="email" type="email" required autoComplete="off"/></label>
          <label>Password *<input name="password" type="password" required minLength={8} autoComplete="new-password" placeholder="At least 8 characters"/></label>
          <h3>Patient consent</h3>
          <p>Confirm all three statements with the patient.</p>
          {Object.entries(consents).map(([name, text]) => <label className="consent" key={name}>
            <input type="checkbox" name={name} required/>{text}
          </label>)}
        </>}
      </div>
      <footer>
        {error && <div role="alert" className="notice error">{error}</div>}
        <button className="action secondary" type="button" disabled={busy} onClick={close}>Cancel</button>
        <button className="action primary" disabled={busy}>
          {busy ? 'Please wait…' : searching ? 'Search' : returning ? 'Check in' : 'Register patient'}
          {searching ? <Search/> : <ArrowRight/>}
        </button>
      </footer>
    </form>
  </dialog>;
}
