#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

python manage.py check --deploy
python manage.py migrate --no-input
if [[ -n "${DJANGO_SUPERUSER_PASSWORD:-}" ]]; then
    python manage.py create_default_superuser
fi

exec gunicorn ashwini_backend.wsgi:application \
    --bind "0.0.0.0:${PORT:-8000}" --workers 2 --timeout 120 --error-logfile -
