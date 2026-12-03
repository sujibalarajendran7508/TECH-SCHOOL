"""Application configuration for local development (SQLite) and production (PostgreSQL)."""

import os
from datetime import timedelta
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
INSTANCE_DIR = BASE_DIR / "instance"
UPLOAD_DIR = BASE_DIR / "storage" / "uploads"
QR_STORAGE_DIR = BASE_DIR / "storage" / "qr_codes"


def _normalize_database_url(raw_url: str | None) -> str:
    if not raw_url:
        INSTANCE_DIR.mkdir(parents=True, exist_ok=True)
        return f"sqlite:///{(INSTANCE_DIR / 'smart_student.db').as_posix()}"
    if raw_url.startswith("postgres://"):
        return raw_url.replace("postgres://", "postgresql://", 1)
    return raw_url


class Config:
    SECRET_KEY = os.environ.get("SECRET_KEY") or "dev-only-insecure-secret-change-in-production"
    SQLALCHEMY_DATABASE_URI = _normalize_database_url(os.environ.get("DATABASE_URL"))
    SQLALCHEMY_TRACK_MODIFICATIONS = False

    # Session & cookie security
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = os.environ.get("SESSION_COOKIE_SAMESITE", "Lax")
    SESSION_COOKIE_SECURE = os.environ.get("SESSION_COOKIE_SECURE", "false").lower() == "true"
    PERMANENT_SESSION_LIFETIME = timedelta(
        minutes=int(os.environ.get("SESSION_TIMEOUT_MINUTES", "120"))
    )

    # CORS & public origin for QR URLs
    FRONTEND_ORIGIN = os.environ.get("FRONTEND_ORIGIN", "*")
    PUBLIC_APP_URL = os.environ.get("PUBLIC_APP_URL", "")

    # File storage
    UPLOAD_FOLDER = str(UPLOAD_DIR)
    QR_FOLDER = str(QR_STORAGE_DIR)
    MAX_CONTENT_LENGTH = 5 * 1024 * 1024  # 5 MB max upload

    # Security options
    RATE_LIMIT_LOGIN_MAX = int(os.environ.get("RATE_LIMIT_LOGIN_MAX", "15"))
    RATE_LIMIT_WINDOW_SECONDS = int(os.environ.get("RATE_LIMIT_WINDOW_SECONDS", "60"))
    STUDENT_PIN_REQUIRED = os.environ.get("STUDENT_PIN_REQUIRED", "false").lower() == "true"
    DEFAULT_DEMO_STUDENT_PIN = os.environ.get("DEFAULT_DEMO_STUDENT_PIN", "2026")


class TestConfig(Config):
    TESTING = True
    SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"
    WTF_CSRF_ENABLED = False
    SESSION_COOKIE_SECURE = False
    RATE_LIMIT_LOGIN_MAX = 100
