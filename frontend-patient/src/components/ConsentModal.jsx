import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import Brand from './Brand';
import './ConsentModal.css';

export default function ConsentModal({onAccept,onDecline}) {
  const [checked,setChecked] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function accept() {
    setBusy(true);
    const result = await onAccept();
    if (!result.success) setError(result.error);
    setBusy(false);
  }
  return <main className="card consent">
    <Brand/>
    <h1>Patient portal access</h1>
    <p>Review how your health information will appear before you continue.</p>
    <h2><ShieldCheck/>Your information</h2>
    <ul>
      <li>When you sign in, the portal displays your personal details, vital signs, medical notes, prescriptions and visit history.</li>
      <li>Your records update as staff enter new information. Keep your login details private and sign out after using a shared device.</li>
    </ul>
    <h2>Your choices</h2>
    <p>You can contact reception to request a copy of your records, ask for corrections, review the privacy policy or revoke portal access. Declining signs you out.</p>
    <label><input type="checkbox" checked={checked} disabled={busy} onChange={e => setChecked(e.target.checked)}/>
      I have read and understood this information. I consent to accessing and displaying my health records through the Ashwini Patient Portal. I am responsible for keeping my login details confidential.
    </label>
    {error && <div role="alert" className="notice error">{error}</div>}
    <div className="line">
      <button className="action secondary" onClick={onDecline} disabled={busy}>Decline and sign out</button>
      <button className="action primary" onClick={accept} disabled={!checked || busy}>{busy ? 'Saving…' : 'Accept and continue'}</button>
    </div>
  </main>;
}
