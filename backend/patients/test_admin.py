from django.contrib.auth.models import Permission
from django.test import TestCase, override_settings
from django.urls import reverse

from .models import CustomUser, Patient


@override_settings(STORAGES={"staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"}})
class AdminPortalTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.reader = CustomUser.objects.create_user("reader", is_staff=True)
        cls.reader.user_permissions.add(
            Permission.objects.get(content_type__app_label="patients", codename="view_patient")
        )
        cls.patient = Patient.objects.create(name="Example", age=30, gender="Other")

    def test_login_preserves_destination(self):
        target = reverse("admin:patients_patient_changelist")
        response = self.client.get(target, follow=True)
        self.assertTemplateUsed(response, "admin/login.html")
        self.assertContains(response, 'name="next" value="{}"'.format(target))
        self.assertContains(response, 'name="csrfmiddlewaretoken"')

    def test_view_only_staff_dashboard(self):
        self.client.force_login(self.reader)
        response = self.client.get(reverse("admin:index"))
        self.assertContains(response, 'class="ash-card metric"', count=1)
        self.assertContains(response, reverse("admin:patients_patient_changelist"))
        self.assertNotContains(response, reverse("admin:patients_patient_add"))
        self.assertNotContains(response, reverse("admin:reports_report_changelist"))
        self.assertNotContains(response, reverse("admin:patients_customuser_changelist"))

    def test_search_by_hospital_id(self):
        self.client.force_login(self.reader)
        response = self.client.get(
            reverse("admin:patients_patient_changelist"), {"q": self.patient.patient_id}
        )
        self.assertContains(response, self.patient.name)
        self.assertContains(response, reverse("admin:patients_patient_change", args=[self.patient.pk]))

    def test_admin_dashboard_and_section(self):
        user = CustomUser.objects.create_superuser("manager", role="ADMIN")
        self.client.force_login(user)
        response = self.client.get(reverse("admin:index"))
        self.assertContains(response, 'class="ash-card metric"', count=4)
        self.assertContains(response, reverse("admin:patients_patient_add"))
        self.assertContains(response, "My recent actions", count=1)
        section = self.client.get(reverse("admin:app_list", args=["patients"]))
        self.assertContains(section, reverse("admin:patients_patient_changelist"))
        self.assertNotContains(section, "My recent actions")

