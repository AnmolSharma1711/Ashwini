import secrets
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from patients.models import CustomUser, Patient
from prescriptions.models import Prescription


class Command(BaseCommand):
    help = "Create demo accounts once on a fresh local database."

    @transaction.atomic
    def handle(self, **options):
        db = settings.DATABASES["default"]
        if not settings.DEBUG or db["ENGINE"] != "django.db.backends.sqlite3":
            raise CommandError("Demo accounts require DEBUG and SQLite")
        if CustomUser.objects.exists() or Patient.objects.exists():
            self.stdout.write("Existing records detected. Skipping demo data.")
            return
        accounts = []
        for role in ("ADMIN", "RECEPTION", "NURSE", "DOCTOR", "PATIENT"):
            password = secrets.token_urlsafe(15)
            login = "demo_" + role.lower()
            user = CustomUser.objects.create_user(
                username=login, password=password, role=role,
                first_name="Demo", last_name=role.title(),
                is_staff=role == "ADMIN", is_superuser=role == "ADMIN",
            )
            if role == "PATIENT":
                patient = Patient.objects.create(
                    user=user, name="Demo Patient", age=32, gender="Other",
                    data_collection_consent=True, data_usage_consent=True,
                    privacy_policy_acknowledged=True,
                )
                Prescription.objects.create(patient=patient)
                login = patient.patient_id
            accounts.append(f"{role}  {login}  {password}")
        with (settings.BASE_DIR / "demo.env.local").open("x") as output:
            output.write("Role  Login  Password\n" + "\n".join(accounts) + "\n")
        self.stdout.write("Local logins saved in backend/demo.env.local")
