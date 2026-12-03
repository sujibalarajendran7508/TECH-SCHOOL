"""Unique cryptographic QR token & image generation using Python qrcode library."""

import io
import secrets
from pathlib import Path

import qrcode
from flask import current_app

from ..config import ensure_writable_dir
from ..extensions import db
from ..models import QRCode, Student, utcnow


def build_qr_access_url(token: str, base_url: str = "") -> str:
    root = (base_url or current_app.config.get("PUBLIC_APP_URL") or "").rstrip("/")
    if root:
        return f"{root}/student/access/{token}"
    return f"/student/access/{token}"


def generate_qr_png_bytes(token: str) -> bytes:
    payload = build_qr_access_url(token)
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=10,
        border=2,
    )
    qr.add_data(payload)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#1A1B23", back_color="#FFFFFF")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def generate_qr_png_file(token: str, filename_stem: str) -> str:
    qr_dir = ensure_writable_dir(Path(current_app.config["QR_FOLDER"]), "qr_codes")
    current_app.config["QR_FOLDER"] = str(qr_dir)
    file_path = qr_dir / f"{filename_stem}.png"
    file_path.write_bytes(generate_qr_png_bytes(token))
    return str(file_path)


def issue_qr_for_student(student: Student, force_regenerate: bool = False) -> tuple[QRCode, bool]:
    """Ensure a student has a unique active QR code. Returns (qr_record, created_new)."""
    existing_active = QRCode.query.filter_by(student_id=student.id, qr_status="Active").first()
    if existing_active and not force_regenerate:
        # Ensure image file exists on disk
        if not existing_active.qr_image_path or not Path(existing_active.qr_image_path).exists():
            existing_active.qr_image_path = generate_qr_png_file(
                existing_active.unique_token, f"qr_{student.id}_{existing_active.id}"
            )
            db.session.commit()
        return existing_active, False

    if existing_active and force_regenerate:
        existing_active.qr_status = "Revoked"
        existing_active.revoked_date = utcnow()
        db.session.flush()

    token = secrets.token_urlsafe(32)
    ref_suffix = secrets.token_hex(3).upper()
    qr_ref = f"NPS-QR-{ref_suffix}"
    while QRCode.query.filter_by(qr_reference=qr_ref).first() is not None:
        qr_ref = f"NPS-QR-{secrets.token_hex(3).upper()}"

    qr_record = QRCode(
        student_id=student.id,
        unique_token=token,
        qr_reference=qr_ref,
        qr_status="Active",
        generated_date=utcnow(),
    )
    db.session.add(qr_record)
    db.session.flush()

    qr_record.qr_image_path = generate_qr_png_file(token, f"qr_{student.id}_{qr_record.id}")
    db.session.commit()
    return qr_record, True


def extract_token_from_scan(raw_value: str) -> str:
    """Extract secure token whether scanned payload is full URL, relative path, or raw token."""
    val = (raw_value or "").strip()
    if not val:
        return ""
    if "/student/access/" in val:
        val = val.split("/student/access/", 1)[1]
    val = val.split("?", 1)[0].split("#", 1)[0].strip("/")
    return val
