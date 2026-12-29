import React, {useEffect, useRef, useState} from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {Camera, CloudUpload, ExternalLink, FileText, FolderOpen, RefreshCw, X} from 'lucide-react';
import {getPatientReports, uploadReport} from '../api';
import {Notice, stamp} from './StationFeedback';

const pending = r => ['pending','processing'].includes(r.analysis_status);

function original(path) {
  if (!path) return null;
  try {
    const url = new URL(path, process.env.REACT_APP_API_URL || 'http://localhost:8000');
    return ['https:','http:'].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}

function Analysis({report}) {
  const link = original(report.report_image);
  const error = report.error_message || '';
  return <article className="report-detail">
    <div className="station-line">
      <h3>Report #{report.id}</h3>
      {link && <a href={link} target="_blank" rel="noopener noreferrer">Open original <ExternalLink size={15}/></a>}
    </div>
    <p>{stamp(report.uploaded_at)} · Analysis {report.analysis_status}</p>
    {pending(report) && <p role="status">Checking for results automatically…</p>}
    {report.analysis_status === 'failed' && <Notice message={{error:true,text:
      /not configured/i.test(error) ? 'Analysis is unavailable because the service is not configured.' :
      /too large/i.test(error) ? 'This file exceeds the analysis size limit. Try a file under 4 MB.' :
      'Analysis failed. Open the original report to review it.'}}/>}
    {report.confidence_score != null && <p>Text recognition confidence <strong>{(Number(report.confidence_score)*100).toFixed(1)}%</strong></p>}
    {!!report.key_phrases_list?.length && <><h4>Key phrases</h4><div className="phrases">
      {report.key_phrases_list.map((phrase,i) => <span key={i}>{phrase}</span>)}
    </div></>}
    {report.extracted_text ? <><h4>Extracted text</h4><div className="station-scroll">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{img:()=>null,a:({children})=><>{children}</>}}>{report.extracted_text}</ReactMarkdown>
    </div></> : report.analysis_status === 'completed' && <p>No text was extracted.</p>}
    {report.doctor_notes && <><h4>Doctor’s notes</h4><div className="doctor-notes">{report.doctor_notes}</div></>}
  </article>;
}

export default function ReportAnalysis({patient,busy,setBusy,setDraft}) {
  const [reports,setReports] = useState([]);
  const [selected,setSelected] = useState(null);
  const [file,setFile] = useState(null);
  const [preview,setPreview] = useState('');
  const [message,setMessage] = useState(null);
  const [dragging,setDragging] = useState(false);
  const [refresh,setRefresh] = useState(0);
  const [loading,setLoading] = useState(true);
  const [failed,setFailed] = useState(false);
  const picker = useRef(null);
  const camera = useRef(null);
  const report = reports.find(r => r.id === selected) || reports[0];

  useEffect(() => {
    setDraft(Boolean(file));
    const url = file?.type.startsWith('image/') ? URL.createObjectURL(file) : '';
    setPreview(url);
    return () => { if (url) URL.revokeObjectURL(url); };
  },[file,setDraft]);

  useEffect(() => {
    if (busy) return;
    let active = true;
    let timer;
    async function load() {
      try {
        const {data} = await getPatientReports(patient.id);
        if (!active) return;
        setReports(data);
        setFailed(false);
        if (data.some(pending)) timer = setTimeout(load,5000);
      } catch { if (active) setFailed(true); }
      finally { if (active) setLoading(false); }
    }
    load();
    return () => { active = false; clearTimeout(timer); };
  },[patient.id,refresh,busy]);

  function choose(files) {
    if (busy || !files.length) return;
    const item = files[0];
    const valid = files.length === 1 && item.size && item.size <= 10*1024*1024 &&
      /\.(pdf|png|jpe?g)$/i.test(item.name) && (!item.type || ['image/jpeg','image/png','application/pdf'].includes(item.type));
    setFile(valid ? item : null);
    setMessage(valid ? null : {error:true,text:'Choose one non-empty JPG, PNG or PDF file up to 10 MB.'});
  }

  async function upload() {
    if (!file || busy) return;
    const form = new FormData();
    form.append('report_image',file);
    form.append('uploaded_by','report_analysis_page');
    setBusy(true);
    setMessage(null);
    try {
      const {data} = await uploadReport(patient.id,form);
      setReports(list => [data,...list]);
      setSelected(data.id);
      setFile(null);
      setMessage({text:'Report saved for '+patient.name+'. Analysis '+data.analysis_status+'.',error:data.analysis_status==='failed'});
    } catch {
      setMessage({error:true,text:'Upload could not be confirmed. Check the report history before retrying.'});
    } finally { setBusy(false); }
  }

  return <>
    <section className="station-box upload-panel">
      <h2>Upload report</h2>
      <input type="file" hidden id="reportFileInput" ref={picker} accept=".pdf,.png,.jpg,.jpeg"
        onChange={e=>{choose(e.target.files);e.target.value='';}}/>
      <input type="file" hidden id="reportCameraInput" ref={camera} accept="image/jpeg,image/png" capture="environment"
        onChange={e=>{choose(e.target.files);e.target.value='';}}/>
      <div className={'drop-area'+(dragging?' dragging':'')}
        onDragOver={e=>{e.preventDefault();if (!busy) setDragging(true);}}
        onDragLeave={()=>setDragging(false)}
        onDrop={e=>{e.preventDefault();setDragging(false);choose(e.dataTransfer.files);}}>
        {file ? <>
          {preview ? <img src={preview} alt="Selected report"/> : <FileText/>}
          <strong>{file.name}</strong><p>{Math.ceil(file.size/1024)} KB</p>
          {file.size > 4*1024*1024 && <p role="status">Files over 4 MB can be saved but cannot be analyzed.</p>}
          <div className="station-buttons">
            <button className="action secondary" disabled={busy} onClick={()=>setFile(null)}><X/>Remove</button>
            <button className="action primary" disabled={busy} onClick={upload}><CloudUpload/>{busy?'Uploading…':file.size > 4*1024*1024?'Upload only':'Upload & analyze'}</button>
          </div>
        </> : <>
          <CloudUpload/><strong>Drop a report here</strong>
          <p>JPG, PNG or PDF · 10 MB upload limit · 4 MB analysis limit</p>
          <div className="station-buttons">
            <button className="action primary" disabled={busy} onClick={()=>picker.current.click()}><FolderOpen/>Choose file</button>
            <button className="action secondary" disabled={busy} onClick={()=>camera.current.click()}><Camera/>Take photo</button>
          </div>
        </>}
      </div>
      <Notice message={message} dismiss={()=>setMessage(null)}/>
    </section>
    <section className="station-box history-panel">
      <div className="station-line">
        <h2>Report history <span className="total">{reports.length}</span></h2>
        <button className="icon-btn" aria-label="Refresh reports" title="Refresh reports" disabled={busy || loading}
          onClick={()=>{setLoading(true);setRefresh(n=>n+1);}}><RefreshCw/></button>
      </div>
      {failed && <p role="alert">Could not refresh reports. Try again.</p>}
      {report ? <div className="report-grid">
        <div className="report-list">{reports.map(r=><button key={r.id} aria-current={report.id===r.id?'true':undefined} onClick={()=>setSelected(r.id)}>
          <strong>Report #{r.id}</strong><span>{stamp(r.uploaded_at)}</span>
          <span className={'status '+r.analysis_status}>{r.analysis_status}</span>
        </button>)}</div>
        <Analysis report={report}/>
      </div> : !failed && <p>{loading?'Loading reports…':'No reports uploaded for this patient yet.'}</p>}
    </section>
  </>;
}
