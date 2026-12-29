#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

python -m pip install -r requirements.txt
python -m pip check
python manage.py check --deploy
python manage.py collectstatic --no-input
