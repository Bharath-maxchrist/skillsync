#!/usr/bin/env bash
# Mac / Linux launcher:  bash run.sh
cd "$(dirname "$0")/backend" || exit 1
[ -d .venv ] || python3 -m venv .venv
.venv/bin/python -m pip install --quiet fastapi uvicorn python-dotenv || exit 1
[ -f .env ] || { [ -f .env.example ] && cp .env.example .env; }
echo "Open http://localhost:8000   (login: student1 / demo123)"
.venv/bin/python -m uvicorn app.main:app --reload --port 8000
