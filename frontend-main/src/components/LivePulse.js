import React from 'react';
import {Activity} from 'lucide-react';
import './LivePulse.css';

const signals = {
  acquiring: ['Acquiring signal', 'Keep the finger still while the first pulse cycles arrive.'],
  good: ['Good signal', 'Keep still and aim the silver infrared sensor at bare skin.'],
  fair: ['Fair signal', 'Rest the hand on a surface and keep the fingertip still.'],
  weak: ['Weak signal', 'Cover the optical window fully. Use light pressure and keep still.'],
  no_contact: ['No contact', 'Place the pad of a finger over the optical window.'],
  adjusting: ['Adjusting sensor', 'Keep the fingertip in place while the monitor adjusts.'],
  temperature: ['Reading surface temperature', 'Hold bare skin close to the silver infrared sensor without touching it.'],
  waiting: ['Waiting for data', 'Measuring. Waiting for a fresh signal from the ESP32.']
};

function Trace({wave,rate,label}) {
  const low = Math.min(...wave);
  const range = Math.max(...wave) - low;
  // Keep the scale at four seconds across, even as the first samples arrive.
  const points = range > 0 && wave.length > 1 && wave.map((value,i) =>
    (600 - (wave.length - 1 - i) * 600 / (4 * rate)) + ',' + (110 - (value-low)*100/range).toFixed(2)
  ).join(' ');
  return <div className="pulse-trace">
    {points ? <svg viewBox="0 0 600 120" preserveAspectRatio="none" role="img"
      aria-label={'Optical pulse waveform sampled at '+rate+' Hz, relative amplitude'}>
      <polyline points={points} vectorEffect="non-scaling-stroke"/>
    </svg> : <span>{label}</span>}
    {points && <div aria-hidden="true"><span>−4 s</span><span>−2 s</span><span>Latest</span></div>}
  </div>;
}

export default function LivePulse({preview,sampling,name}) {
  const quality = preview?.quality || 'waiting';
  const [label,tip] = signals[quality] || signals.waiting;
  const values = quality === 'good' || quality === 'fair' ? preview : null;
  const metrics = [
    ['Perfusion index',values?.perfusion_index,'%'],
    ['Pulse interval',values?.interval_ms,'ms'],
    ['Heart rate',values?.heart_rate,'bpm'],
    ['SpO₂',values?.spo2,'%']
  ];
  return <section className="live-pulse" aria-label="ESP32 live preview">
    <div className="station-line">
      <h3><Activity size={20}/>Live PPG waveform</h3>
      <span className="pulse-quality" data-quality={quality}>{label}</span>
    </div>
    <p role="status">{sampling ? tip : 'Waiting up to 60 seconds for a new device reading for '+name+'.'}</p>
    <Trace wave={preview?.wave || []} rate={preview?.sample_hz} label={label}/>
    <dl>{metrics.map(([key,value,unit]) => <div key={key}>
      <dt>{key}</dt>
      <dd><strong>{value ?? '—'}</strong> <small>{unit}</small></dd>
    </div>)}</dl>
    <p>Live estimates only · The trace and signal metrics clear after capture. Check Latest vitals for saved readings.</p>
  </section>;
}
