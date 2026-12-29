from django.test import override_settings
from rest_framework.test import APITestCase
from devices.models import Device
from .models import CustomUser


class ClinicWorkflowTests(APITestCase):
    def staff(self, role, portal):
        user = CustomUser.objects.create_user(username=role.lower(), role=role)
        self.client.force_authenticate(user)
        self.client.credentials(HTTP_X_PORTAL_SOURCE=portal)

    @override_settings(DEVICE_TOKENS={"test": "a" * 32})
    def test_registration_to_patient_dashboard(self):
        self.staff("RECEPTION", "frontend-main")
        registration = self.client.post("/api/patients/", {
            "name": "Example Patient", "age": 30, "gender": "Other",
            "data_collection_consent": True, "data_usage_consent": True,
            "privacy_policy_acknowledged": True, "username": "example",
            "email": "example@example.org", "password": "test-only-password",
        }, format="json")
        self.assertEqual(registration.status_code, 201, registration.data)
        pk = registration.data["patient"]["id"]
        url = f"/api/patients/{pk}/"

        self.staff("NURSE", "frontend-main")
        manual = self.client.post(url + "measurements/", {"heart_rate": 70}, format="json")
        self.assertEqual(manual.status_code, 201, manual.data)
        device = Device.objects.create(device_id="test", name="Test device")
        session = self.client.post("/api/measurement-sessions/", {
            "patient": pk, "device": device.pk,
        }, format="json")
        self.assertEqual(session.status_code, 201, session.data)
        self.client.force_authenticate(None)
        self.client.credentials(HTTP_X_DEVICE_TOKEN="a" * 32)
        command = self.client.get("/api/devices/test/command/")
        self.assertEqual(command.data["patient_id"], pk)
        reading = self.client.post("/api/devices/test/measurements/", {
            "patient_id": pk, "session_id": command.data["session_id"], "spo2": 98, "heart_rate": 72,
        }, format="json")
        self.assertEqual(reading.status_code, 201, reading.data)

        self.staff("DOCTOR", "frontend-unified")
        medicines = [{"name": "Test item", "dose": "Example only"}]
        result = self.client.put(url + "prescription/", {"medicines": medicines}, format="json")
        self.assertEqual(result.status_code, 200, result.data)

        self.client.force_authenticate(None)
        self.client.credentials()
        login = self.client.post("/api/auth/login/", {
            "username": registration.data["patient_id"], "password": "test-only-password",
        }, format="json")
        self.assertEqual(login.status_code, 200, login.data)
        self.client.credentials(HTTP_AUTHORIZATION="Bearer " + login.data["access"])
        self.assertEqual(self.client.get("/api/patient-portal/profile/").data["id"], pk)
        self.assertEqual(len(self.client.get("/api/patient-portal/measurements/").data), 2)
        self.assertEqual(self.client.get("/api/patient-portal/prescription/").data["medicines"], medicines)
