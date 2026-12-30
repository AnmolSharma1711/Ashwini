import math
import secrets
from datetime import timedelta

from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from measurements.models import Measurement
from patients.models import CustomUser, Patient
from .admin import MonitorForm
from .models import MeasurementSession


@override_settings(DEVICE_TOKENS={})
class MonitorTests(APITestCase):
    def setUp(self):
        self.token = secrets.token_urlsafe(32)
        form = MonitorForm(data=dict(name="Test", device_id="monitor", is_active=True, new_token=self.token))
        self.assertTrue(form.is_valid(), form.errors)
        self.device = form.save()
        self.assertNotEqual(self.device.token_digest, self.token)
        self.nurse = CustomUser.objects.create_user("nurse", role="NURSE")
        self.patient = Patient.objects.create(name="Test", age=30, gender="Other")
        self.client.force_authenticate(self.nurse)
        self.client.credentials(HTTP_X_PORTAL_SOURCE="frontend-main")
        self.board = APIClient()
        self.board.credentials(HTTP_X_DEVICE_TOKEN=self.token)
        self.command = "/api/devices/monitor/command/"
        self.upload = "/api/devices/monitor/measurements/"
        self.monitor = f"/api/monitors/{self.device.pk}/"
        self.start = "/api/measurement-sessions/"
        self.params = {"device": self.device.pk, "patient": self.patient.pk}

    def begin(self):
        response = self.client.post(self.start, self.params)
        self.assertEqual(response.status_code, 201)
        pk = response.data["id"]
        self.detail = f"{self.start}{pk}/"
        command = self.board.get(self.command)
        self.assertEqual(command.data["session_id"], pk)
        self.assertGreater(command.data["remaining_ms"], 0)
        self.assertEqual(self.client.get(self.detail).data["status"], "in_progress")
        self.assertEqual(self.board.get(self.command).data, {"command": "idle"})
        self.payload = {"session_id": pk, "patient_id": self.patient.pk}

    def send(self, **values):
        return self.board.post(self.upload, {**self.payload, **values}, format="json")

    def test_auth_heartbeat_and_result_association(self):
        self.assertFalse(self.client.get(self.monitor).data["online"])
        self.assertEqual(APIClient().get(self.command, HTTP_X_DEVICE_TOKEN="incorrect").status_code, 401)
        self.begin()
        self.assertTrue(self.client.get(self.monitor).data["online"])
        self.assertEqual(self.client.post(self.start, self.params).status_code, 409)
        self.assertEqual(self.send(patient_id=999).status_code, 409)
        self.assertEqual(self.send(session_id=999).status_code, 409)
        result = self.send(heart_rate=74, spo2=97, temperature=34.5)
        self.assertEqual(result.status_code, 201)
        self.assertEqual(self.send(heart_rate=75, spo2=98).status_code, 409)
        Measurement.objects.create(patient=self.patient, source="manual", heart_rate=80)
        data = self.client.get(self.detail).data
        self.assertEqual(data["measurement"]["id"], result.data["id"])
        self.assertEqual(data["measurement"]["source"], "device")
        self.patient.refresh_from_db()
        self.assertEqual(self.patient.health_status, "unknown")
        self.client.force_authenticate(CustomUser.objects.create_user("viewer", role="PATIENT"))
        self.assertEqual(self.client.get(self.detail).status_code, 403)
        self.assertEqual(self.client.get(self.monitor).status_code, 403)

    def test_bad_samples_and_no_contact_do_not_create_readings(self):
        self.begin()
        samples = [{}, {"temperature": 36}, {"heart_rate": 0, "spo2": 97},
                   {"heart_rate": 72, "spo2": 0}, {"heart_rate": 72, "spo2": 101},
                   {"heart_rate": "NaN", "spo2": 96}, {"heart_rate": 70, "spo2": 98, "temperature": "inf"}]
        for sample in samples:
            self.assertEqual(self.send(**sample).status_code, 400)
        self.assertEqual(self.send(failure="no_contact").status_code, 200)
        self.assertEqual(self.client.get(self.detail).data["failure"], "no_contact")
        self.assertFalse(Measurement.objects.exists())
        manual = f"/api/patients/{self.patient.pk}/measurements/"
        self.assertEqual(self.client.post(manual, {}).status_code, 400)

    def test_cancel_timeout_and_visit_change(self):
        self.begin()
        response = self.client.post(self.detail, {"action": "cancel"})
        self.assertEqual(response.data["failure"], "cancelled")
        self.assertEqual(self.send(heart_rate=70, spo2=98).status_code, 409)
        self.begin()
        MeasurementSession.objects.filter(pk=self.payload["session_id"]).update(
            created_at=timezone.now()-timedelta(seconds=61))
        self.assertEqual(self.client.get(self.detail).data["failure"], "expired")
        self.assertEqual(self.send(heart_rate=70, spo2=98).status_code, 409)
        self.begin()
        self.patient.status = "completed"
        self.patient.save(update_fields=["status"])
        self.assertEqual(self.send(heart_rate=70, spo2=98).status_code, 409)
        self.assertFalse(Measurement.objects.exists())

    def preview(self, **changes):
        cycle = [math.sin(2 * math.pi * i / 20) for i in range(100)]
        frame = dict(**self.payload, stage="sampling", sequence=1,
                     ir=[round(100000 + 1000*x) for x in cycle],
                     red=[round(80000 + 400*x) for x in cycle],
                     heart_rate=75, spo2=97)
        frame.update(changes)
        return self.board.post("/api/devices/monitor/preview/", frame, format="json")

    def test_preview_is_temporary_and_bound_to_capture(self):
        self.begin()
        self.assertEqual(self.preview(patient_id=9911).status_code, 409)
        self.assertEqual(self.preview(session_id=9922).status_code, 409)
        self.assertEqual(self.preview(ir=[1]*101).status_code, 400)
        self.assertEqual(self.preview(red=[1]*90).status_code, 400)
        self.assertEqual(self.preview().status_code, 204)
        self.assertEqual(self.preview().status_code, 409)
        view = self.client.get(self.detail)
        self.assertIn("no-store", view["Cache-Control"])
        frame = view.data["preview"]
        self.assertEqual(frame["quality"], "good")
        self.assertEqual(frame["interval_ms"], 800)
        self.assertAlmostEqual(frame["perfusion_index"], 2.0, delta=0.2)
        self.assertEqual(len(frame["wave"]), 96)
        self.assertEqual(frame["heart_rate"], 75)
        self.assertEqual(frame["spo2"], 97)
        self.assertNotIn("ir", frame)
        self.assertFalse(Measurement.objects.exists())
        self.assertEqual(self.send(heart_rate=75, spo2=97).status_code, 201)
        self.assertIsNone(self.client.get(self.detail).data["preview"])
        self.assertIsNone(MeasurementSession.objects.get().preview)
        self.assertEqual(self.preview(sequence=2).status_code, 409)

    def test_preview_authorization_stale_and_cancellation(self):
        self.begin()
        self.assertEqual(APIClient().post("/api/devices/monitor/preview/", {}).status_code, 401)
        self.assertEqual(self.preview().status_code, 204)
        self.client.force_authenticate(CustomUser.objects.create_user("other", role="PATIENT"))
        self.assertEqual(self.client.get(self.detail).status_code, 403)
        self.client.force_authenticate(self.nurse)
        MeasurementSession.objects.update(updated_at=timezone.now()-timedelta(seconds=8))
        self.assertIsNone(self.client.get(self.detail).data["preview"])
        self.assertEqual(self.client.post(self.detail, {"action":"cancel"}).status_code, 200)
        self.assertIsNone(MeasurementSession.objects.get().preview)
        self.assertEqual(self.preview(sequence=2).status_code, 409)

    def test_signal_loss_invalidates_preview_and_visit_change(self):
        self.begin()
        self.assertEqual(self.preview().status_code, 204)
        self.assertEqual(self.preview(ir=[80000]*100, sequence=2).status_code, 204)
        preview = self.client.get(self.detail).data["preview"]
        self.assertEqual(preview["quality"], "weak")
        for field in ("perfusion_index", "interval_ms", "heart_rate", "spo2"):
            self.assertIsNone(preview[field])
        status = dict(**self.payload, stage="no_contact", sequence=3)
        self.assertEqual(self.board.post("/api/devices/monitor/preview/", status, format="json").status_code, 204)
        self.assertEqual(self.client.get(self.detail).data["preview"]["wave"], [])
        self.patient.status = "completed"
        self.patient.save(update_fields=["status"])
        self.assertEqual(self.preview(sequence=4).status_code, 409)
        self.assertEqual(self.client.get(self.detail).data["failure"], "visit_changed")
        self.assertIsNone(MeasurementSession.objects.get().preview)
        self.assertFalse(Measurement.objects.exists())

    def test_expired_preview_is_dropped_by_next_device_poll(self):
        self.begin()
        self.assertEqual(self.preview().status_code, 204)
        MeasurementSession.objects.update(created_at=timezone.now()-timedelta(seconds=62))
        self.board.get(self.command)
        session = MeasurementSession.objects.get()
        self.assertIsNone(session.preview)
        self.assertEqual(session.failure, "expired")
