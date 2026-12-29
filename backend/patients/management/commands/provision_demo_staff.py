"""One-time, operator-invoked import of salted Django password hashes."""
import json
import re
from pathlib import Path

from django.contrib.auth.hashers import PBKDF2PasswordHasher
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from patients.models import CustomUser


class Command(BaseCommand):
    help = "Create the three demo staff logins without replacing existing accounts."

    def add_arguments(self, parser):
        parser.add_argument("hash_file", type=Path)

    @transaction.atomic
    def handle(self, hash_file, **options):
        roles = {"demo_admin": "ADMIN", "nurse": "NURSE", "doc": "DOCTOR"}
        hashes = json.loads(hash_file.read_text(encoding="utf-8"))
        if not isinstance(hashes, dict) or hashes.keys() != roles.keys():
            raise CommandError("Expected exactly the three demo staff accounts.")
        hasher = PBKDF2PasswordHasher()
        for encoded in hashes.values():
            if not isinstance(encoded, str) or not re.fullmatch(
                rf"pbkdf2_sha256\${hasher.iterations}\$[a-zA-Z0-9]{{22}}\$[a-zA-Z0-9+/]{{43}}=", encoded
            ):
                raise CommandError("Invalid Django password hash.")
        if len(set(hashes.values())) != len(roles):
            raise CommandError("Duplicate hashes.")
        if CustomUser.objects.filter(username__in=roles).exists():
            self.stdout.write("Demo account name already in use. No changes made.")
            return
        for username, role in roles.items():
            CustomUser.objects.create(
                username=username, password=hashes[username], role=role,
                first_name="Demo", last_name=role.title(),
                is_superuser=role == "ADMIN", is_staff=role == "ADMIN",
            )
        self.stdout.write("Created demo staff accounts.")
