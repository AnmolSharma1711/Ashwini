# Device capture contract

See [ESP32 setup](ESP32_SETUP_GUIDE.md) for compatible hardware and credentials.

## Reception and nursing

Use the existing staff access token and `X-Portal-Source: frontend-main`. Numeric IDs refer to database keys, not the external patient ID or hardware name.

| Method | Resource | Result |
| --- | --- | --- |
| GET | `/api/monitors/<pk>/` | Monitor name, configured flag and recent contact flag |
| POST | `/api/measurement-sessions/` | Submit numeric `patient` and `device` to start a session |
| GET | `/api/measurement-sessions/<pk>/` | Session ID, patient, status, live preview, failure and the specific saved measurement |
| POST | `/api/measurement-sessions/<pk>/` | Submit `{"action":"cancel"}` to cancel an active session |

A session starts pending, becomes in progress when claimed by the monitor and completes with a single associated measurement. Captures expire after 60 seconds. The reception portal checks the returned session ID. It does not infer completion from the browser clock or an unrelated measurement.

## Device

Use verified HTTPS and a unique `X-Device-Token` header. Use the hardware ID from `keys.h` in both URLs.

1. GET `/api/devices/<device_id>/command/`. An idle monitor receives `{"command":"idle"}`. A pending session returns `command` equal to `measure`, numeric `patient_id`, `session_id` and `remaining_ms`.
2. Collect fresh paired red and infrared samples. The firmware rejects loss of contact, clipping, sensor timeouts and unstable estimates. A temperature reading is optional.
3. POST `/api/devices/<device_id>/measurements/` with the two IDs, positive `heart_rate`, `spo2` greater than zero and no higher than 100, and optional `temperature` in Celsius. Success returns 201. For failure, send the two IDs and `failure` set to `no_contact`, `unstable`, `sensor_missing` or `sensor_error`. A recorded failure returns 200 without storing a measurement.
4. Do not reuse a command for a different patient or visit. If the upload outcome is uncertain, check the session result before retrying.

The server records the source, never trusts a client-supplied source and does not use unvalidated device values for triage. Doctor and patient views use the existing patient detail and measurement history APIs. No device credentials belong in the React or mobile bundles.

## Optional optical preview

Apply the devices migration before enabling the new API. A measure command with `preview: true` allows the authenticated board to POST to `/api/devices/<device_id>/preview/` during that capture. Older firmware may skip this step. Each update includes the numeric `session_id`, `patient_id`, increasing `sequence` and `stage`.

- For `sampling`, include equal-length `ir` and `red` arrays of 1–100 integer counts at 25 Hz, newest point last. A complete 100-point frame may include the pair `heart_rate` and `spo2`.
- For `no_contact`, `adjusting` or `temperature`, omit all optical data. The UI clears previous estimates.
- Success returns 204. Invalid frames return 400. Stale sequences and mismatched, inactive or expired sessions return 409.

The backend processes raw samples in memory. Only the latest derived waveform and estimates occupy the session's temporary JSON field. Staff polling returns a preview with `age_ms` for up to six seconds, then null. Completion, failure or cancellation clears the field. An abandoned expired session is cleaned up on the next monitor command poll, capture start or session check. The graph, quality, perfusion index and pulse interval never enter measurement history.

Run `python manage.py test devices patients.test_workflow --settings=ashwini_backend.local_settings` from the backend to exercise the contract using an isolated test database. The test suite does not validate physical sensor accuracy.
