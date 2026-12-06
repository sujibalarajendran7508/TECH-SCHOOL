"""Authentication, CSRF protection, rate limiting, file upload validation, and audit logging."""

import functools
import io
import secrets
import time
from collections import defaultdict, deque

from flask import current_app, g, jsonify, request, session
from PIL import Image, ImageOps, UnidentifiedImageError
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


def process_student_photo(file_storage) -> tuple[bytes | None, str | None, str | None]:
    """Validate, resize, and compress an uploaded student photo in memory.

    Returns (compressed_bytes, mime_type, error_message).
    """
    if not file_storage or not file_storage.filename:
        return None, None, "No file provided."

    filename = secure_filename(file_storage.filename)
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        return None, None, "Unsupported image format. Allowed: PNG, JPG, JPEG, WEBP."

    raw_data = file_storage.read()
    if len(raw_data) == 0:
        return None, None, "Uploaded image file is empty."
    if len(raw_data) > MAX_IMAGE_BYTES:
        return None, None, "Image exceeds maximum allowed size of 2 MB."

    try:
        with Image.open(io.BytesIO(raw_data)) as img:
            img = ImageOps.exif_transpose(img)
            img.load()
            if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
                rgba = img.convert("RGBA")
                background = Image.new("RGB", rgba.size, (255, 255, 255))
                background.paste(rgba, mask=rgba.split()[3])
                img = background
            elif img.mode != "RGB":
                img = img.convert("RGB")

            img.thumbnail((512, 512), Image.Resampling.LANCZOS)

            compressed = b""
            for quality in (80, 68, 55):
                buf = io.BytesIO()
                img.save(buf, format="WEBP", quality=quality, method=6)
                compressed = buf.getvalue()
                if len(compressed) <= 81920:
                    break
    except (UnidentifiedImageError, OSError, ValueError):
        return None, None, "Invalid or corrupted image file."

    return compressed, "image/webp", None
