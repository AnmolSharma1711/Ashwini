"""Settings for the loopback-only Windows development launcher."""
import os

os.environ["DATABASE_URL"] = ""
os.environ["DEBUG"] = "True"

from .settings import *  # noqa: E402,F403

ALLOWED_HOSTS = ["localhost", "127.0.0.1"]
CORS_ALLOW_ALL_ORIGINS = False
CORS_ALLOWED_ORIGINS = [
    f"http://{host}:{port}"
    for host in ALLOWED_HOSTS
    for port in (3000, 3002, 3003, 4000)
] + ["https://localhost", "http://localhost"]  # Capacitor
