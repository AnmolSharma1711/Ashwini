"""Create an initial administrator without changing any existing account."""
import os
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Bootstrap the first administrator from DJANGO_SUPERUSER_*."

    def handle(self, **options):
        User = get_user_model()
        if User.objects.filter(is_superuser=True).exists():
            return
        username = os.getenv("DJANGO_SUPERUSER_USERNAME", "admin")
        password = os.getenv("DJANGO_SUPERUSER_PASSWORD")
        if not password or User.objects.filter(username=username).exists():
            raise CommandError("Provide a bootstrap password and an unused administrator username.")
        validate_password(password, User(username=username))
        User.objects.create_superuser(
            username=username, role="ADMIN", password=password,
            email=os.getenv("DJANGO_SUPERUSER_EMAIL", ""),
        )
