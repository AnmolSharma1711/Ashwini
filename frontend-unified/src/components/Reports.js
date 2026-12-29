import React, { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { getPatientReports, getReportAnalysis } from '../api';

export default function Reports({patientId}) {
  const [list, setList] = useState(null);
  const [id, setId] = useState('');
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);

  useEffect(() => {
    let active = true;
    setError('');
    setList(null);
    getPatientReports(patientId).then(({data}) => {
      if (!active) return;
      setList(data);
      setId(data[0]?.id || '');
    }).catch(() => { if (active) setError('Could not load reports.'); });
    return () => { active = false; };
  }, [patientId, attempt]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setReport(null);
    setError('');
    getReportAnalysis(id).then(({data}) => {
      if (active) setReport(data);
    }).catch(() => { if (active) setError('Could not load this report.'); });
    return () => { active = false; };
  }, [id]);

  if (!list && !error) return <div role="status">Loading reports…</div>;
  if (list?.length === 0) return <div>No reports uploaded for this patient.</div>;
  return <>
    {list && <label>Medical report<select value={id} onChange={e => { setReport(null); setId(e.target.value); }}>
      {list.map(r => <option key={r.id} value={r.id}>#{r.id} · {new Date(r.uploaded_at).toLocaleDateString()} · {r.analysis_status}</option>)}
    </select></label>}
    {error ? <div className="notice error" role="alert">{error}
      <button onClick={() => {setId('');retry(attempt+1);}}>Reload reports</button></div>
      : report ? <article>
        <p>Status: {report.analysis_status} {report.confidence_score != null && ' · Confidence: '+(report.confidence_score*100).toFixed(1)+'%'}</p>
        {report.key_phrases_list?.length > 0 && <><h3>Key phrases</h3><ul>{report.key_phrases_list.map((phrase,i) => <li key={i}>{phrase}</li>)}</ul></>}
        {report.extracted_text && <><h3>Report summary</h3><ReactMarkdown remarkPlugins={[remarkGfm]}>{report.extracted_text}</ReactMarkdown></>}
        {report.doctor_notes && <p><strong>Doctor’s notes</strong> {report.doctor_notes}</p>}
      </article> : <div role="status">Loading analysis…</div>}
  </>;
}
