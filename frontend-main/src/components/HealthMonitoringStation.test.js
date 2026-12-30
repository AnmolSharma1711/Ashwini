import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import HealthMonitoringStation from './HealthMonitoringStation';
import {getAllMeasurements,getMonitorStatus,createMeasurementSession,getCapture,cancelCapture} from '../api';

jest.mock('../api', () => ({
  getAllMeasurements:jest.fn(), getMonitorStatus:jest.fn(), createMeasurementSession:jest.fn(),
  getCapture:jest.fn(), cancelCapture:jest.fn()
}));

const patient = {id:4,status:'checking',name:'Demo'};
const session = {id:12,patient:4};
const preview = {age_ms:100,sample_hz:25,quality:'good',wave:[2,15,-2],
  perfusion_index:1.95,interval_ms:800,heart_rate:75,spo2:97};
const noop = () => {};
let node,root;

async function click(label) {
  const button = Array.from(node.querySelectorAll('button')).find(b=>b.textContent===label);
  await act(async () => button.click());
}

beforeEach(async () => {
  jest.useFakeTimers();
  global.IS_REACT_ACT_ENVIRONMENT = true;
  node = document.createElement('div');
  root = createRoot(node);
  getAllMeasurements.mockResolvedValue({data:[]});
  getMonitorStatus.mockResolvedValue({data:{name:'Test',configured:true,online:true}});
  createMeasurementSession.mockResolvedValue({data:session});
  await act(async () => root.render(<HealthMonitoringStation patient={patient}
    updateStatus={noop} setBusy={noop} setDraft={noop} busy={false}/>));
  await click('Device');
  await click('Start device measurement');
});

afterEach(() => {
  act(() => root.unmount());
  delete global.IS_REACT_ACT_ENVIRONMENT;
  jest.resetAllMocks();
  jest.useRealTimers();
});

it('shows the current waveform only during capture and clears it if polling stalls', async () => {
  getCapture.mockResolvedValueOnce({data:{...session,status:'in_progress',preview}})
    .mockImplementation(() => new Promise(noop));
  await act(async () => jest.advanceTimersByTime(800));
  expect(node.querySelector('.live-pulse polyline')).toBeTruthy();
  expect(node.querySelector('.pulse-quality').textContent).toBe('Good signal');
  expect(Array.from(node.querySelectorAll('dd strong'),el=>el.textContent)).toEqual(['1.95','800','75','97']);
  expect(node.querySelector('.vital-grid').textContent).not.toContain('75');
  await act(async () => jest.advanceTimersByTime(5900));
  expect(node.querySelector('.live-pulse polyline')).toBeNull();
  expect(node.textContent).not.toContain('800 ms');
  cancelCapture.mockResolvedValue({data:{status:'failed',failure:'cancelled'}});
  await click('Cancel capture');
  expect(node.querySelector('.live-pulse')).toBeNull();
});

it('rejects a preview for a different patient', async () => {
  getCapture.mockResolvedValue({data:{...session,patient:5,status:'in_progress',preview}});
  await act(async () => jest.advanceTimersByTime(800));
  expect(node.querySelector('.live-pulse')).toBeNull();
  expect(node.textContent).toContain('The selected visit changed');
});
