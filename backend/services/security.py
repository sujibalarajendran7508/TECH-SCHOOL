"""Authentication, CSRF protection, rate limiting, file upload validation, and audit logging."""

import functools
import secrets
import time
import uuid
from collections import defaultdict, deque
from pathlib import Path

from flask import current_app, g, jsonify, request, session
from werkzeug.utils import secure_filename

from ..extensions import db
from ..models import Admin, AuditLog

ALLOWED_IMAGE_EXTENSIONS = {"png", "jpg", "jpeg", "webp"}
MAX_IMAGE_BYTES = 2 * 1024 * 1024  # 2 MB

_rate_buckets: dict[str, deque[float]] = defaultdict(deque)


def check_rate_limit(bucket_key: str, max_calls: int, window_seconds: int) -> bool:
    """In-memory sliding window rate limiter. Returns True if allowed."""
    now = time.monotonic()
    q = _rate_buckets[bucket_key]
    cutoff = now - window_seconds
    while q and q[0] < cutoff:
        q.popleft()
    if len(q) >= max_calls:
        return False
    q.append(now)
    return True


def ensure_csrf_token() -> str:
    if "csrf_token" not in session:
        session["csrf_token"] = secrets.token_urlsafe(32)
    return session["csrf_token"]


def get_current_admin() -> Admin | None:
    admin_id = session.get("admin_id")
    if not admin_id:
        return None
    admin = db.session.get(Admin, admin_id)
    if not admin or admin.account_status != "Active":
        session.pop("admin_id", None)
        return None
    return admin


def admin_required(fn):
    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        admin = get_current_admin()
        if not admin:
            return jsonify({"error": "Authentication required", "code": "UNAUTHORIZED"}), 401
        if request.method in ("POST", "PUT", "PATCH", "DELETE") and not current_app.config.get("TESTING", False):
            header_token = request.headers.get("X-CSRF-Token", "")
            session_token = session.get("csrf_token", "")
            if not session_token or not secrets.compare_digest(header_token, session_token):
                return jsonify({"error": "Invalid or missing CSRF token", "code": "CSRF_INVALID"}), 403
        g.current_admin = admin
        return fn(*args, **kwargs)

    return wrapper


def log_audit(action: str, module: str, record_id=None, details: str | None = None, admin_id: int | None = None):
    aid = admin_id if admin_id is not None else (g.current_admin.id if hasattr(g, "current_admin") and g.current_admin else None)
    entry = AuditLog(
        admin_id=aid,
        action=action,
        module=module,
        record_id=str(record_id) if record_id is not None else None,
        details=details,
    )
    db.session.add(entry)


def save_student_photo(file_storage) -> tuple[str | None, str | None]:
    """Validate and save uploaded student photograph. Returns (url_path, error_message)."""
    if not file_storage or not file_storage.filename:
        return None, "No file provided."

    filename = secure_filename(file_storage.filename)
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        return None, "Unsupported image format. Allowed: PNG, JPG, JPEG, WEBP."

    data = file_storage.read()
    if len(data) == 0:
        return None, "Uploaded image file is empty."
    if len(data) > MAX_IMAGE_BYTES:
        return None, "Image exceeds maximum allowed size of 2 MB."

    from ..config import ensure_writable_dir
    upload_dir = ensure_writable_dir(Path(current_app.config["UPLOAD_FOLDER"]), "uploads")
    current_app.config["UPLOAD_FOLDER"] = str(upload_dir)
    safe_name = f"student_{uuid.uuid4().hex}.{ext}"
    dest = upload_dir / safe_name
    dest.write_bytes(data)
    return f"/api/uploads/{safe_name}", None
