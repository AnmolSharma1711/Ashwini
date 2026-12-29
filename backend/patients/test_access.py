from unittest.mock import patch
from reports.storage import ReportCloudinaryStorage

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework.test import APITestCase

from devices.models import Device
from reports.models import Report
from .models import CustomUser, Patient


class AccessTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.patient = Patient.objects.create(name="Sample", phone="0123456789", age=30, gender="Other")
        cls.url = f"/api/patients/{cls.patient.pk}/"
        cls.reception = CustomUser.objects.create_user("desk", role="RECEPTION")
        cls.doctor = CustomUser.objects.create_user("doctor", role="DOCTOR")
        cls.reader = CustomUser.objects.create_user("reader", role="PATIENT")

    def login(self, account, portal="frontend-main"):
        self.client.force_authenticate(account)
        self.client.credentials(HTTP_X_PORTAL_SOURCE=portal)

    def test_anonymous_and_patient_staff_boundaries(self):
        for user, expected in [(None, 401), (self.reader, 403)]:
            self.login(user)
            for path in ["/api/patients/", "/api/reports/", self.url + "measurements/",
                         self.url + "measurements/latest/", self.url + "reports/",
                         self.url + "reports/latest/", "/api/reports/1/analysis/"]:
                self.assertEqual(self.client.get(path).status_code, expected, path)
            for path in ["/api/auth/register/", "/api/measurement-sessions/",
                         self.url + "measurements/", self.url + "reports/"]:
                self.assertEqual(self.client.post(path, {}).status_code, expected, path)

    def test_role_boundaries(self):
        self.login(self.reception)
        self.assertEqual(self.client.put(self.url + "prescription/", {}).status_code, 403)
        self.assertEqual(self.client.post("/api/auth/register/", {}).status_code, 403)
        self.assertEqual(self.client.get(self.url + "reports/").status_code, 200)
        self.login(self.doctor)
        self.assertEqual(self.client.get(self.url).status_code, 403)
        self.login(self.doctor, "frontend-unified")
        self.assertEqual(self.client.get(self.url + "reports/").status_code, 200)
        self.assertEqual(self.client.post(self.url + "measurements/", {}).status_code, 403)
        self.assertEqual(self.client.delete(self.url).status_code, 403)

    def test_patient_can_use_username_or_hospital_id(self):
        password = "test-only-password"
        user = CustomUser.objects.create_user("pat", role="PATIENT", password=password)
        self.patient.user = user
        self.patient.save()
        for login in ("pat", self.patient.patient_id.lower()):
            response = self.client.post("/api/auth/login/", {
                "username": login, "password": password,
            }, format="json")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.data["user"]["id"], user.pk)
            self.assertEqual(response.data["patient_id"], self.patient.patient_id)
        response = self.client.post("/api/auth/login/", {
            "username": "pat", "password": "incorrect",
        }, format="json")
        self.assertEqual(response.status_code, 401)

    def test_registration_never_claims_an_existing_record(self):
        data = dict(first_name="Example", last_name="Person", phone=self.patient.phone,
                    age=34, gender="Other", email="sample@example.org", username="newuser",
                    password="sample-test-only-pass", password_confirm="sample-test-only-pass",
                    role="ADMIN")
        url = "/api/patient-portal/register/"
        self.assertEqual(self.client.post(url, data).status_code, 400)
        self.patient.refresh_from_db()
        self.assertIsNone(self.patient.user_id)
        data["phone"] = "2222222222"
        result = self.client.post(url, data)
        self.assertEqual(result.status_code, 201, result.data)
        self.assertEqual(result.data["user"]["role"], "PATIENT")

    @override_settings(DEVICE_TOKENS={"demo": "d" * 32})
    def test_device_token_and_session(self):
        Device.objects.create(name="Test", device_id="demo")
        url = "/api/devices/demo/"
        self.assertEqual(self.client.get(url + "command/").status_code, 401)
        self.client.credentials(HTTP_X_DEVICE_TOKEN="d" * 32)
        self.assertEqual(self.client.get(url + "command/").data["command"], "idle")
        self.assertEqual(self.client.post(url + "measurements/", {}).status_code, 409)

    @override_settings(STORAGES={
        "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
    })
    @patch("reports.views.get_document_intelligence_service")
    def test_report_upload_and_review(self, service):
        service.return_value.is_configured.return_value = True
        service.return_value.analyze_document_from_bytes.return_value = {
            "success": True, "extracted_text": "Example", "confidence_score": 0.88,
            "key_phrases": ["sample"],
        }
        self.login(self.reception)
        url = self.url + "reports/"
        invalid = SimpleUploadedFile("sample.pdf", b"invalid")
        self.assertEqual(self.client.post(url, {"report_image": invalid}).status_code, 400)
        pdf = SimpleUploadedFile("sample.pdf", b"%PDF-1.4 test")
        result = self.client.post(url, {"report_image": pdf})
        self.assertEqual(result.status_code, 201, result.data)
        self.assertEqual(result.data["analysis_status"], "completed")
        detail = f"/api/reports/{result.data['id']}/"
        self.assertEqual(self.client.patch(detail, {"doctor_notes": "text"}).status_code, 403)
        self.login(self.doctor, "frontend-unified")
        self.assertEqual(self.client.patch(detail, {"doctor_notes": "reviewed"}).status_code, 200)
        self.assertEqual(Report.objects.get().doctor_notes, "reviewed")

    def test_staff_can_link_a_verified_returning_patient(self):
        self.login(self.reception)
        data = dict(patient_id=self.patient.patient_id, username="linked_sample",
                    password="sample-test-only-pass", email="linked@example.org")
        result = self.client.post("/api/patients/", data)
        self.assertEqual(result.status_code, 200, result.data)
        self.patient.refresh_from_db()
        self.assertEqual(self.patient.user.role, "PATIENT")
        self.assertTrue(result.data["patient"]["has_account"])


class PrivateStorageTests(APITestCase):
    @patch("reports.storage.cloudinary.utils.private_download_url", return_value="https://example.invalid")
    @patch("reports.storage.cloudinary.uploader.upload")
    def test_files_use_authenticated_storage_and_short_lived_downloads(self, upload, download):
        upload.side_effect = lambda file, **options: {"public_id": options["public_id"]}
        storage = ReportCloudinaryStorage()
        name = storage.save("reports/sample.pdf", SimpleUploadedFile("sample.pdf", b"%PDF-"))
        self.assertNotIn("sample", name)
        self.assertTrue(name.endswith(".pdf"))
        self.assertEqual(upload.call_args.kwargs["type"], "authenticated")
        with patch("reports.storage.time.time", return_value=1000):
            storage.url(name)
        self.assertEqual(download.call_args.kwargs["expires_at"], 1300)
        self.assertEqual(download.call_args.kwargs["type"], "authenticated")
