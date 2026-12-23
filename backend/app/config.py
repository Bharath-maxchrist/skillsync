"""Reads settings from backend/.env (see .env.example)."""
import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent      # .../skillsync1/backend
ROOT_DIR = BASE_DIR.parent                             # .../skillsync1
FRONTEND_DIR = ROOT_DIR / "frontend"
DATA_DIR = BASE_DIR / "data"

load_dotenv(BASE_DIR / ".env")


def _csv(name: str) -> list[str]:
    return [x.strip().lower() for x in os.getenv(name, "").split(",") if x.strip()]


USE_FIREBASE = os.getenv("USE_FIREBASE", "false").strip().lower() == "true"

_cred = Path(os.getenv("FIREBASE_CREDENTIALS", "serviceAccountKey.json"))
FIREBASE_CREDENTIALS = _cred if _cred.is_absolute() else BASE_DIR / _cred

FIREBASE_WEB_CONFIG = {
    "apiKey": os.getenv("FIREBASE_API_KEY", ""),
    "authDomain": os.getenv("FIREBASE_AUTH_DOMAIN", ""),
    "projectId": os.getenv("FIREBASE_PROJECT_ID", ""),
    "storageBucket": os.getenv("FIREBASE_STORAGE_BUCKET", ""),
    "messagingSenderId": os.getenv("FIREBASE_MESSAGING_SENDER_ID", ""),
    "appId": os.getenv("FIREBASE_APP_ID", ""),
}

ADMIN_EMAILS = _csv("ADMIN_EMAILS")
TEACHER_EMAILS = _csv("TEACHER_EMAILS")
CORS_ORIGINS = [x.strip() for x in os.getenv("CORS_ORIGINS", "").split(",") if x.strip()]

# Demo mode only: every demo account uses this password. NOT secure - demo only.
DEMO_PASSWORD = "demo123"
