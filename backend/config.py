"""Application configuration for local development (SQLite) and production (PostgreSQL / Vercel)."""

import os
import tempfile
from datetime import timedelta
from pathlib import Path

from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy.pool import NullPool

BASE_DIR = Path(__file__).resolve().parent.parent
IS_SERVERLESS = bool(
    os.environ.get("VERCEL")
    or os.environ.get("VERCEL_ENV")
    or os.environ.get("AWS_LAMBDA_FUNCTION_NAME")
)
IS_PRODUCTION = bool(
    IS_SERVERLESS
    or os.environ.get("VERCEL_ENV", "").strip().lower() == "production"
    or os.environ.get("FLASK_ENV", "").strip().lower() == "production"
)


def _is_dir_writable(path: Path) -> bool:
    try:
        path.mkdir(parents=True, exist_ok=True)
        probe = path / ".write_probe"
        probe.touch()
        probe.unlink()
        return True
    except OSError:
        return False


def _default_runtime_root() -> Path:
    if IS_SERVERLESS:
        return Path(tempfile.gettempdir()) / "smart_student"
    return BASE_DIR


RUNTIME_ROOT = _default_runtime_root()
INSTANCE_DIR = RUNTIME_ROOT / "instance"
UPLOAD_DIR = (RUNTIME_ROOT / "storage" / "uploads") if IS_SERVERLESS else (BASE_DIR / "storage" / "uploads")
QR_STORAGE_DIR = (RUNTIME_ROOT / "storage" / "qr_codes") if IS_SERVERLESS else (BASE_DIR / "storage" / "qr_codes")


def ensure_writable_dir(preferred: Path, fallback_sub: str) -> Path:
    """Return a writable directory, falling back to OS temp when deployment root is read-only."""
    if _is_dir_writable(preferred):
        return preferred
    fallback = Path(tempfile.gettempdir()) / "smart_student" / fallback_sub
    fallback.mkdir(parents=True, exist_ok=True)
    return fallback


def _normalize_database_url(raw_url: str | None) -> str:
    raw = (raw_url or "").strip()
    if not raw:
        db_dir = ensure_writable_dir(INSTANCE_DIR, "instance")
        return f"sqlite:///{(db_dir / 'smart_student.db').as_posix()}"
    if raw.startswith("postgres://"):
        raw = raw.replace("postgres://", "postgresql+psycopg2://", 1)
    elif raw.startswith("postgresql://"):
        # SQLAlchemy 2.1+ defaults bare postgresql:// to psycopg v3; bind explicitly to psycopg2-binary
        raw = raw.replace("postgresql://", "postgresql+psycopg2://", 1)
    if raw.startswith("postgresql"):
        parsed = urlsplit(raw)
        host = (parsed.hostname or "").lower()
        params = dict(parse_qsl(parsed.query, keep_blank_values=True))
        if host not in {"localhost", "127.0.0.1", "::1"} and "sslmode" not in params:
            params["sslmode"] = "require"
            raw = urlunsplit((parsed.scheme, parsed.netloc, parsed.path, urlencode(params), parsed.fragment))
    return raw


def _default_public_app_url() -> str:
    explicit = os.environ.get("PUBLIC_APP_URL", "").strip()
    if explicit:
        return explicit
    vercel_host = (
        os.environ.get("VERCEL_PROJECT_PRODUCTION_URL")
        or os.environ.get("VERCEL_URL")
        or ""
    ).strip()
    if vercel_host:
        return vercel_host if vercel_host.startswith("http") else f"https://{vercel_host}"
    return ""


def _engine_options(db_uri: str) -> dict:
    opts: dict = {"pool_pre_ping": True}
    if IS_SERVERLESS and db_uri.startswith("postgresql"):
        # Avoid exhausting managed PostgreSQL connection limits across concurrent serverless containers
        opts["poolclass"] = NullPool
    return opts


class Config:
    SECRET_KEY = os.environ.get("SECRET_KEY") or "dev-only-insecure-secret-change-in-production"
    SQLALCHEMY_DATABASE_URI = _normalize_database_url(os.environ.get("DATABASE_URL"))
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = _engine_options(SQLALCHEMY_DATABASE_URI)

    # Session & cookie security
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = os.environ.get("SESSION_COOKIE_SAMESITE", "Lax")
    SESSION_COOKIE_SECURE = (
        os.environ.get("SESSION_COOKIE_SECURE", "true" if IS_SERVERLESS else "false").lower() == "true"
    )
    PERMANENT_SESSION_LIFETIME = timedelta(
        minutes=int(os.environ.get("SESSION_TIMEOUT_MINUTES", "120"))
    )

    # CORS & public origin for QR URLs
    FRONTEND_ORIGIN = os.environ.get("FRONTEND_ORIGIN", "*")
    PUBLIC_APP_URL = _default_public_app_url()

    # File storage (automatically uses /tmp on read-only serverless filesystems)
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
