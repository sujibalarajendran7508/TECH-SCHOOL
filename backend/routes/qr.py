"""Admin QR Code Management APIs: list, generate, regenerate, revoke, batch generate, serve PNG."""

import io
from pathlib import Path

from flask import Blueprint, jsonify, request, send_file
from sqlalchemy.orm import selectinload

from ..extensions import db
from ..models import QRCode, Student, utcnow
from ..services.qr_service import generate_qr_png_bytes, generate_qr_png_file, issue_qr_for_student
from ..services.security import admin_required, log_audit

qr_bp = Blueprint("qr", __name__, url_prefix="/api/qr")


@qr_bp.get("/")
@admin_required
def list_qr_registry():
    q = (request.args.get("q") or "").strip().lower()
    status_filter = (request.args.get("status") or "All").strip()

    students = (
        Student.query.options(selectinload(Student.qr_codes))
        .filter_by(student_status="Active")
        .order_by(Student.full_name.asc())
        .all()
    )
    total_active_students = len(students)
    generated_count = sum(1 for s in students if s.active_qr is not None)
    pending_count = sum(1 for s in students if s.latest_qr is None)
    revoked_count = QRCode.query.filter_by(qr_status="Revoked").count()

    rows = []
    for st in students:
        d = st.to_dict(include_qr=True)
        if q and q not in st.full_name.lower() and q not in st.register_number.lower():
            continue
        if status_filter != "All" and d["qr_registry_status"] != status_filter and d["qr_status"] != status_filter:
            continue
        rows.append(d)

    return jsonify({
        "summary": {
            "total_students": total_active_students,
            "generated": generated_count,
            "pending": pending_count,
            "revoked": revoked_count,
        },
        "records": rows,
    }), 200


@qr_bp.post("/generate/<int:student_id>")
@admin_required
def generate_qr(student_id):
    student = db.session.get(Student, student_id)
    if not student or student.student_status != "Active":
        return jsonify({"error": "Active student record not found.", "code": "NOT_FOUND"}), 404

    qr_record, created = issue_qr_for_student(student, force_regenerate=False)
    if created:
        log_audit("QR Generated", "QR", record_id=student.register_number, details=f"Unique QR generated for {student.full_name} ({student.register_number})")
        db.session.commit()

    return jsonify({
        "qr": qr_record.to_dict(),
        "student": student.to_dict(include_qr=True),
        "message": "Unique QR code generated successfully." if created else "Active QR code already exists for this student.",
    }), 201 if created else 200


@qr_bp.post("/regenerate/<int:student_id>")
@admin_required
def regenerate_qr(student_id):
    student = db.session.get(Student, student_id)
    if not student or student.student_status != "Active":
        return jsonify({"error": "Active student record not found.", "code": "NOT_FOUND"}), 404

    qr_record, _ = issue_qr_for_student(student, force_regenerate=True)
    log_audit("QR Regenerated", "QR", record_id=student.register_number, details=f"Replaced previous QR for {student.full_name} ({student.register_number})")
    db.session.commit()
    return jsonify({
        "qr": qr_record.to_dict(),
        "student": student.to_dict(include_qr=True),
        "message": "Previous QR revoked and replacement QR generated.",
    }), 201


@qr_bp.post("/revoke/<int:qr_id>")
@admin_required
def revoke_qr(qr_id):
    qr = db.session.get(QRCode, qr_id)
    if not qr:
        return jsonify({"error": "QR record not found.", "code": "NOT_FOUND"}), 404
    if qr.qr_status == "Revoked":
        return jsonify({"message": "QR code is already revoked.", "qr": qr.to_dict()}), 200

    qr.qr_status = "Revoked"
    qr.revoked_date = utcnow()
    log_audit("QR Revoked", "QR", record_id=qr.qr_reference, details=f"Revoked QR {qr.qr_reference}")
    db.session.commit()
    return jsonify({"message": "QR code revoked.", "qr": qr.to_dict()}), 200


@qr_bp.post("/batch")
@admin_required
def batch_generate():
    students = Student.query.filter_by(student_status="Active").all()
    count = 0
    for st in students:
        if st.active_qr is None:
            _, created = issue_qr_for_student(st, force_regenerate=False)
            if created:
                count += 1
    if count > 0:
        log_audit("QR Batch Generated", "QR", record_id=str(count), details=f"Batch generated {count} unique QR codes")
        db.session.commit()
    return jsonify({"generated_count": count, "message": f"Generated QR codes for {count} pending student(s)." if count else "All active students already have valid QR codes."}), 200


@qr_bp.get("/<int:qr_id>/image")
@admin_required
def serve_qr_image(qr_id):
    qr = db.session.get(QRCode, qr_id)
    if not qr:
        return jsonify({"error": "QR code not found."}), 404

    as_dl = request.args.get("download", "false").lower() == "true"
    reg = qr.student.register_number if qr.student else f"qr-{qr.id}"
    filename = f"{reg}-qr.png"

    path = Path(qr.qr_image_path) if qr.qr_image_path else None
    if not path or not path.exists():
        try:
            path = Path(generate_qr_png_file(qr.unique_token, f"qr_{qr.student_id}_{qr.id}"))
            qr.qr_image_path = str(path)
            db.session.commit()
        except OSError:
            return send_file(
                io.BytesIO(generate_qr_png_bytes(qr.unique_token)),
                mimetype="image/png",
                as_attachment=as_dl,
                download_name=filename,
            )

    return send_file(
        path,
        mimetype="image/png",
        as_attachment=as_dl,
        download_name=filename,
    )
