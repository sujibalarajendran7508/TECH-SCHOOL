"""Admin Student CRUD + Photo Upload + Strictly Read-Only Student Portal APIs."""

import hashlib
import io

from flask import Blueprint, current_app, jsonify, request, send_file, session
from sqlalchemy import asc, desc, or_
from sqlalchemy.orm import selectinload
from werkzeug.security import check_password_hash, generate_password_hash

from ..extensions import db
from ..models import (
    Announcement,
    Attendance,
    Marks,
    QRCode,
    Student,
    StudentAssignmentRecord,
    SystemSetting,
)
from ..services.qr_service import extract_token_from_scan, issue_qr_for_student
from ..services.school_config import evaluate_marks
from ..services.security import admin_required, check_rate_limit, get_current_admin, log_audit, process_student_photo

students_bp = Blueprint("students", __name__, url_prefix="/api/students")
portal_bp = Blueprint("portal", __name__, url_prefix="/api/portal")


def _format_stats_dict(held: int, present_exact: int, late_count: int, total_obt: float, total_max: float, assign_total: int, done_count: int) -> dict:
    attended = present_exact + late_count
    absent = held - attended
    att_pct = round((attended / held) * 100, 1) if held > 0 else 0.0
    avg_marks = round((total_obt / total_max) * 100, 1) if total_max > 0 else 0.0
    if total_max > 0:
        _, raw_grade, _ = evaluate_marks(total_obt, total_max)
        overall_grade = f"Grade {raw_grade}"
    else:
        overall_grade = "N/A"
    return {
        "attendance_pct": att_pct,
        "days_held": held,
        "days_present": present_exact,
        "days_late": late_count,
        "days_absent": absent,
        "avg_marks_pct": avg_marks,
        "total_marks_obtained": int(total_obt) if float(total_obt).is_integer() else round(total_obt, 1),
        "total_marks_max": int(total_max) if float(total_max).is_integer() else round(total_max, 1),
        "overall_grade": overall_grade,
        "assignments_done": done_count,
        "assignments_total": assign_total,
    }


def _compute_bulk_student_stats(student_ids: list[int]) -> dict[int, dict]:
    if not student_ids:
        return {}
    att_by_sid = {sid: [0, 0, 0] for sid in student_ids}
    for sid, status in db.session.query(Attendance.student_id, Attendance.status).filter(Attendance.student_id.in_(student_ids)).all():
        counts = att_by_sid[sid]
        counts[0] += 1
        if status == "Present":
            counts[1] += 1
        elif status == "Late":
            counts[2] += 1

    marks_by_sid = {sid: [0.0, 0.0] for sid in student_ids}
    for sid, obt, mx in db.session.query(Marks.student_id, Marks.total_marks, Marks.maximum_marks).filter(Marks.student_id.in_(student_ids)).all():
        totals = marks_by_sid[sid]
        totals[0] += obt or 0.0
        totals[1] += mx or 0.0

    assign_by_sid = {sid: [0, 0] for sid in student_ids}
    for sid, sub_status in db.session.query(StudentAssignmentRecord.student_id, StudentAssignmentRecord.submission_status).filter(StudentAssignmentRecord.student_id.in_(student_ids)).all():
        ac = assign_by_sid[sid]
        ac[0] += 1
        if sub_status in ("Completed", "Late"):
            ac[1] += 1

    return {
        sid: _format_stats_dict(
            att_by_sid[sid][0], att_by_sid[sid][1], att_by_sid[sid][2],
            marks_by_sid[sid][0], marks_by_sid[sid][1],
            assign_by_sid[sid][0], assign_by_sid[sid][1],
        )
        for sid in student_ids
    }


def _compute_student_stats(student: Student) -> dict:
    return _compute_bulk_student_stats([student.id])[student.id]


def _find_student_by_key(student_key: str) -> Student | None:
    key = str(student_key)
    if key.isdigit():
        found = db.session.get(Student, int(key))
        if found:
            return found
    return Student.query.filter(
        or_(Student.register_number == key, Student.admission_number == key)
    ).first()


@students_bp.get("/")
@admin_required
def list_students():
    q = (request.args.get("q") or "").strip()
    year = (request.args.get("class_name") or request.args.get("year") or "").strip()
    academic_year = (request.args.get("academic_year") or request.args.get("batch") or "").strip()
    section = (request.args.get("section") or "").strip()
    status = (request.args.get("status") or "Active").strip()
    sort = (request.args.get("sort") or "name_asc").strip()
    page = max(1, int(request.args.get("page", 1)))
    per_page = min(100, max(1, int(request.args.get("per_page", 25))))

    query = Student.query
    if status and status != "All":
        query = query.filter(Student.student_status == status)
    if q:
        like = f"%{q}%"
        query = query.filter(
            or_(
                Student.full_name.ilike(like),
                Student.register_number.ilike(like),
                Student.admission_number.ilike(like),
                Student.email.ilike(like),
            )
        )
    if year and year not in ("All", "All Classes", "All Years"):
        query = query.filter(Student.year == year)
    if academic_year and academic_year not in ("All", "All Years", "All Academic Years"):
        query = query.filter(Student.batch == academic_year)
    if section and section not in ("All", "All Sections"):
        query = query.filter(Student.section == section)

    if sort == "reg_asc":
        query = query.order_by(asc(Student.register_number))
    elif sort == "newest":
        query = query.order_by(desc(Student.created_at))
    else:
        query = query.order_by(asc(Student.full_name))

    pagination = query.options(selectinload(Student.qr_codes)).paginate(page=page, per_page=per_page, error_out=False)
    stats_map = _compute_bulk_student_stats([st.id for st in pagination.items])
    items = []
    for st in pagination.items:
        d = st.to_dict(include_qr=True)
        d["stats"] = stats_map.get(st.id, {})
        items.append(d)

    if sort == "qr_status":
        items.sort(key=lambda x: x["qr_status"])

    return jsonify({
        "students": items,
        "total": pagination.total,
        "page": pagination.page,
        "pages": pagination.pages,
        "per_page": pagination.per_page,
    }), 200


@students_bp.post("/")
@admin_required
def create_student():
    payload = request.get_json(silent=True) or {}
    full_name = (payload.get("full_name") or "").strip()
    admission_input = (payload.get("admission_number") or "").strip().upper()
    register_number = (payload.get("register_number") or admission_input or "").strip().upper()
    email = (payload.get("email") or "").strip()
    contact_number = (payload.get("contact_number") or "").strip()
    department = (payload.get("department") or "General School").strip()
    course = (payload.get("course") or "School Education").strip()
    year = (payload.get("class_name") or payload.get("year") or "Class 10").strip()
    semester = (payload.get("academic_year") or payload.get("semester") or "2026–27").strip()
    section = (payload.get("section") or "Section A").strip()
    academic_year = (payload.get("academic_year") or payload.get("batch") or "2026–27").strip()
    class_teacher = (payload.get("class_teacher") or "").strip() or None

    missing = [
        lbl for val, lbl in [
            (full_name, "Student Full Name"),
            (register_number, "Admission Number / Student ID"),
            (email, "Email"),
            (contact_number, "Contact Number"),
            (year, "Class"),
            (section, "Section"),
        ] if not val
    ]
    if missing:
        return jsonify({"error": f"Required fields missing: {', '.join(missing)}", "code": "VALIDATION_ERROR"}), 400

    if "@" not in email or "." not in email.split("@")[-1]:
        return jsonify({"error": "Please enter a valid student email address.", "code": "VALIDATION_ERROR"}), 400

    guardian_email = (payload.get("guardian_email") or "").strip() or None
    if guardian_email and ("@" not in guardian_email or "." not in guardian_email.split("@")[-1]):
        return jsonify({"error": "Please enter a valid guardian email address.", "code": "VALIDATION_ERROR"}), 400

    if Student.query.filter_by(register_number=register_number).first():
        return jsonify({"error": f"Admission Number / Student ID '{register_number}' already exists.", "code": "DUPLICATE_REGISTER"}), 409

    admission_number = admission_input or None
    if admission_number and Student.query.filter_by(admission_number=admission_number).first():
        return jsonify({"error": f"Admission Number '{admission_number}' already exists.", "code": "DUPLICATE_ADMISSION"}), 409

    status_val = (payload.get("student_status") or "Active").strip()
    if status_val not in ("Active", "Inactive", "Archived"):
        return jsonify({"error": "Student status must be Active, Inactive, or Archived.", "code": "VALIDATION_ERROR"}), 400

    raw_pin = (payload.get("access_pin") or current_app.config.get("DEFAULT_DEMO_STUDENT_PIN", "2026")).strip()
    student = Student(
        full_name=full_name,
        register_number=register_number,
        date_of_birth=(payload.get("date_of_birth") or "").strip() or None,
        gender=(payload.get("gender") or "Female").strip(),
        blood_group=(payload.get("blood_group") or "").strip() or None,
        profile_photo=(payload.get("profile_photo") or "").strip() or None,
        email=email,
        contact_number=contact_number,
        address=(payload.get("address") or "").strip(),
        guardian_name=(payload.get("guardian_name") or "").strip(),
        guardian_relationship=(payload.get("guardian_relationship") or "").strip() or None,
        guardian_contact=(payload.get("guardian_contact") or "").strip(),
        guardian_email=guardian_email,
        guardian_address=(payload.get("guardian_address") or "").strip() or None,
        department=department,
        course=course,
        year=year,
        semester=semester,
        section=section,
        batch=academic_year,
        class_teacher=class_teacher,
        admission_date=(payload.get("admission_date") or "").strip() or None,
        admission_number=admission_number,
        student_status=status_val,
        access_pin_hash=generate_password_hash(raw_pin) if raw_pin else None,
    )
    db.session.add(student)
    db.session.flush()

    # Automatically issue unique cryptographic QR token unless explicitly deferred
    qr_record = None
    if payload.get("generate_qr", True):
        qr_record, _ = issue_qr_for_student(student, force_regenerate=False)
        log_audit("QR Generated", "QR", record_id=student.register_number, details=f"Unique QR generated for {student.full_name} ({student.register_number})")

    log_audit("Student Registered", "Students", record_id=student.register_number, details=f"Registered {student.full_name} ({student.register_number})")
    db.session.commit()

    data = student.to_dict(include_qr=True)
    data["stats"] = _compute_student_stats(student)
    return jsonify({"student": data, "qr": qr_record.to_dict() if qr_record else None, "message": "Student registered successfully."}), 201


@students_bp.get("/<student_key>")
@admin_required
def get_student(student_key):
    student = _find_student_by_key(student_key)
    if not student:
        return jsonify({"error": "Student record not found.", "code": "NOT_FOUND"}), 404

    data = student.to_dict(include_qr=True)
    data["stats"] = _compute_student_stats(student)
    data["recent_attendance"] = [
        a.to_dict()
        for a in Attendance.query.filter_by(student_id=student.id).order_by(Attendance.attendance_date.desc()).limit(5).all()
    ]
    data["marks"] = [m.to_dict() for m in Marks.query.filter_by(student_id=student.id).all()]
    return jsonify({"student": data}), 200


@students_bp.put("/<student_key>")
@students_bp.patch("/<student_key>")
@admin_required
def update_student(student_key):
    student = _find_student_by_key(student_key)
    if not student:
        return jsonify({"error": "Student record not found.", "code": "NOT_FOUND"}), 404

    payload = request.get_json(silent=True) or {}
    if "full_name" in payload:
        name = (payload.get("full_name") or "").strip()
        if not name:
            return jsonify({"error": "Full Name cannot be empty.", "code": "VALIDATION_ERROR"}), 400
        student.full_name = name

    if "email" in payload:
        email = (payload.get("email") or "").strip()
        if not email or "@" not in email:
            return jsonify({"error": "Valid email is required.", "code": "VALIDATION_ERROR"}), 400
        student.email = email

    if "register_number" in payload:
        reg = (payload.get("register_number") or "").strip().upper()
        if reg and reg != student.register_number:
            if Student.query.filter_by(register_number=reg).first():
                return jsonify({"error": f"Register Number '{reg}' already exists.", "code": "DUPLICATE_REGISTER"}), 409
            student.register_number = reg

    if "admission_number" in payload:
        adm = (payload.get("admission_number") or "").strip().upper() or None
        if adm and adm != student.admission_number:
            if Student.query.filter_by(admission_number=adm).first():
                return jsonify({"error": f"Admission Number '{adm}' already exists.", "code": "DUPLICATE_ADMISSION"}), 409
        student.admission_number = adm

    if "guardian_email" in payload:
        g_email = (payload.get("guardian_email") or "").strip() or None
        if g_email and ("@" not in g_email or "." not in g_email.split("@")[-1]):
            return jsonify({"error": "Valid guardian email is required.", "code": "VALIDATION_ERROR"}), 400
        student.guardian_email = g_email

    if "student_status" in payload and payload["student_status"]:
        st_val = str(payload["student_status"]).strip()
        if st_val not in ("Active", "Inactive", "Archived"):
            return jsonify({"error": "Status must be Active, Inactive, or Archived.", "code": "VALIDATION_ERROR"}), 400
        student.student_status = st_val
        if st_val in ("Inactive", "Archived"):
            from ..models import utcnow
            for qr in student.qr_codes:
                if qr.qr_status == "Active":
                    qr.qr_status = "Revoked"
                    qr.revoked_date = utcnow()

    if "class_name" in payload and payload["class_name"] is not None:
        student.year = str(payload["class_name"]).strip()
    if "academic_year" in payload and payload["academic_year"] is not None:
        student.batch = str(payload["academic_year"]).strip()
        student.semester = student.batch

    for field in [
        "date_of_birth", "gender", "blood_group", "contact_number", "address",
        "guardian_name", "guardian_relationship", "guardian_contact", "guardian_address",
        "department", "course", "year", "semester", "section", "batch", "class_teacher", "admission_date",
    ]:
        if field in payload and payload[field] is not None:
            setattr(student, field, str(payload[field]).strip() or None if field in ("date_of_birth", "blood_group", "guardian_relationship", "guardian_address", "class_teacher", "admission_date") else str(payload[field]).strip())

    if "profile_photo" in payload:
        new_photo = (payload.get("profile_photo") or "").strip() or None
        if new_photo != student.profile_photo:
            student.profile_photo = new_photo
            student.profile_photo_data = None
            student.profile_photo_mime = None

    # IMPORTANT: Editing student info does NOT regenerate active QR!
    log_audit("Student Record Updated", "Students", record_id=student.register_number, details=f"Updated record for {student.full_name} ({student.register_number})")
    db.session.commit()

    data = student.to_dict(include_qr=True)
    data["stats"] = _compute_student_stats(student)
    return jsonify({"student": data, "message": "Student record updated successfully."}), 200


@students_bp.delete("/<student_key>")
@admin_required
def delete_student(student_key):
    student = _find_student_by_key(student_key)
    if not student:
        return jsonify({"error": "Student record not found.", "code": "NOT_FOUND"}), 404

    payload = request.get_json(silent=True) or {}
    target_status = (request.args.get("status") or payload.get("status") or "Inactive").strip()
    if target_status not in ("Inactive", "Archived"):
        target_status = "Inactive"

    # Soft deletion / archiving preserves historical attendance and marks integrity
    student.student_status = target_status
    for qr in student.qr_codes:
        if qr.qr_status == "Active":
            qr.qr_status = "Revoked"
            from ..models import utcnow
            qr.revoked_date = utcnow()

    log_audit(f"Student {target_status}", "Students", record_id=student.register_number, details=f"Marked {student.full_name} ({student.register_number}) as {target_status}")
    db.session.commit()
    return jsonify({"message": f"Student {student.full_name} marked {target_status.lower()} safely.", "student": student.to_dict(include_qr=True)}), 200


@students_bp.post("/<student_key>/photo")
@admin_required
def upload_student_photo(student_key):
    student = _find_student_by_key(student_key)
    if not student:
        return jsonify({"error": "Student record not found.", "code": "NOT_FOUND"}), 404

    file_storage = request.files.get("photo")
    compressed_bytes, mime_type, err = process_student_photo(file_storage)
    if err:
        return jsonify({"error": err, "code": "UPLOAD_ERROR"}), 400

    version = hashlib.sha256(compressed_bytes).hexdigest()[:10]
    url_path = f"/api/students/{student.id}/photo?v={version}"
    student.profile_photo_data = compressed_bytes
    student.profile_photo_mime = mime_type
    student.profile_photo = url_path
    log_audit(
        "Student Photo Updated",
        "Students",
        record_id=student.register_number,
        details=f"Uploaded compressed photo ({len(compressed_bytes)} bytes) for {student.register_number}",
    )
    db.session.commit()
    return jsonify({"profile_photo": url_path, "student": student.to_dict(include_qr=True)}), 200


@students_bp.get("/<student_key>/photo")
def get_student_photo(student_key):
    admin = get_current_admin()
    portal_student = None
    portal_authorized = False
    if not admin:
        portal_student, portal_authorized = _resolve_portal_student()
        if not portal_student or not portal_authorized:
            return jsonify({"error": "Authentication required", "code": "UNAUTHORIZED"}), 401

    student = _find_student_by_key(student_key)
    if not student:
        return jsonify({"error": "Student record not found.", "code": "NOT_FOUND"}), 404

    if not admin and portal_student.id != student.id:
        return jsonify({"error": "Access denied for this student photo.", "code": "FORBIDDEN"}), 403

    if not student.profile_photo_data:
        return jsonify({"error": "Student photo not found.", "code": "NOT_FOUND"}), 404

    response = send_file(
        io.BytesIO(student.profile_photo_data),
        mimetype=student.profile_photo_mime or "image/webp",
        max_age=86400,
    )
    response.headers["Cache-Control"] = "private, max-age=86400"
    return response


# ==============================================================================
# STRICTLY READ-ONLY STUDENT PORTAL APIs (/api/portal/*)
# Zero write/edit/delete endpoints exist here!
# ==============================================================================

def _is_pin_required() -> bool:
    setting = db.session.get(SystemSetting, "require_student_pin")
    if setting is not None:
        return setting.value.lower() == "true"
    return bool(current_app.config.get("STUDENT_PIN_REQUIRED", False))


def _resolve_portal_student() -> tuple[Student | None, bool]:
    student_id = session.get("portal_student_id")
    if not student_id:
        return None, False
    student = db.session.get(Student, student_id)
    if not student or student.student_status != "Active":
        session.pop("portal_student_id", None)
        return None, False
    if _is_pin_required() and not session.get("portal_pin_verified", False):
        return student, False
    return student, True


@portal_bp.post("/identify")
def identify_by_qr():
    ip = request.remote_addr or "unknown"
    if not check_rate_limit(f"portal-scan:{ip}", 60, 60):
        return jsonify({"error": "Too many scan requests. Please try again shortly.", "code": "RATE_LIMITED"}), 429

    payload = request.get_json(silent=True) or {}
    raw_scan = payload.get("token") or payload.get("qr_data") or ""
    token = extract_token_from_scan(raw_scan)

    if not token:
        return jsonify({"error": "Invalid or Unregistered QR Code", "code": "QR_INVALID"}), 400

    qr_record = QRCode.query.filter_by(unique_token=token).first()
    if not qr_record:
        return jsonify({"error": "Invalid or Unregistered QR Code", "code": "QR_INVALID"}), 404

    if qr_record.qr_status != "Active":
        return jsonify({"error": "This QR Code Is No Longer Active", "code": "QR_REVOKED"}), 403

    student = qr_record.student
    if not student or student.student_status != "Active":
        return jsonify({"error": "Student Record Not Found", "code": "STUDENT_NOT_FOUND"}), 404

    session["portal_student_id"] = student.id
    pin_required = _is_pin_required()
    session["portal_pin_verified"] = not pin_required

    return jsonify({
        "status": "identified",
        "message": "Student Identified Successfully",
        "pin_required": pin_required,
        "student_preview": {
            "full_name": student.full_name,
            "register_number": student.register_number,
        },
    }), 200


@portal_bp.post("/verify-pin")
def verify_student_pin():
    student_id = session.get("portal_student_id")
    if not student_id:
        return jsonify({"error": "Scan a valid Student QR code first.", "code": "NO_PORTAL_SESSION"}), 401

    student = db.session.get(Student, student_id)
    if not student or student.student_status != "Active":
        return jsonify({"error": "Student Record Not Found", "code": "STUDENT_NOT_FOUND"}), 404

    payload = request.get_json(silent=True) or {}
    pin = (payload.get("pin") or "").strip()
    if not pin or not student.access_pin_hash or not check_password_hash(student.access_pin_hash, pin):
        return jsonify({"error": "Invalid Student PIN.", "code": "INVALID_PIN"}), 401

    session["portal_pin_verified"] = True
    return jsonify({"verified": True, "message": "Student PIN verified."}), 200


@portal_bp.get("/student")
def get_portal_student():
    student, authorized = _resolve_portal_student()
    if not student:
        return jsonify({"error": "Please scan a student QR code to open the read-only portal.", "code": "QR_SESSION_REQUIRED"}), 401
    if not authorized:
        return jsonify({"error": "Student PIN verification required.", "code": "PIN_REQUIRED"}), 403

    stats = _compute_student_stats(student)
    active_qr = student.active_qr

    # Subject-wise attendance breakdown
    att_rows = Attendance.query.filter_by(student_id=student.id).order_by(Attendance.attendance_date.desc()).all()
    subject_map = {}
    for row in att_rows:
        sid = row.subject_id
        if sid not in subject_map:
            subject_map[sid] = {
                "subject_id": sid,
                "subject_name": row.subject.subject_name if row.subject else "Subject",
                "held": 0,
                "present": 0,
                "late": 0,
                "absent": 0,
            }
        subject_map[sid]["held"] += 1
        if row.status == "Present":
            subject_map[sid]["present"] += 1
        elif row.status == "Late":
            subject_map[sid]["late"] += 1
        else:
            subject_map[sid]["absent"] += 1

    subject_attendance = []
    for item in subject_map.values():
        attended = item["present"] + item["late"]
        pct = round((attended / item["held"]) * 100, 1) if item["held"] > 0 else 0.0
        status_label = "Good Attendance" if pct >= 80 else ("Low Attendance" if pct >= 75 else "Critical Attendance")
        subject_attendance.append({**item, "percentage": pct, "status": status_label})

    marks_rows = Marks.query.filter_by(student_id=student.id).all()
    assignment_rows = StudentAssignmentRecord.query.filter_by(student_id=student.id).all()

    return jsonify({
        "read_only": True,
        "school_name": "SRI SWAMY INTERNATIONAL SCHOOL",
        "student": {
            "id": student.id,
            "school_name": "SRI SWAMY INTERNATIONAL SCHOOL",
            "full_name": student.full_name,
            "register_number": student.register_number,
            "admission_number": student.admission_number or student.register_number,
            "date_of_birth": student.date_of_birth,
            "gender": student.gender,
            "blood_group": student.blood_group,
            "profile_photo": student.profile_photo,
            "email": student.email,
            "contact_number": student.contact_number,
            "address": student.address,
            "guardian_name": student.guardian_name,
            "guardian_relationship": student.guardian_relationship,
            "guardian_contact": student.guardian_contact,
            "guardian_email": student.guardian_email,
            "guardian_address": student.guardian_address,
            "class_name": student.year,
            "year": student.year,
            "section": student.section,
            "section_short": student.section.replace("Section ", "Sec "),
            "academic_year": student.batch,
            "batch": student.batch,
            "class_teacher": student.class_teacher,
            "admission_date": student.admission_date,
            "student_status": student.student_status,
            "qr_reference": active_qr.qr_reference if active_qr else "—",
        },
        "stats": stats,
        "attendance": {
            "overall_pct": stats["attendance_pct"],
            "held": stats["days_held"],
            "present": stats["days_present"],
            "late": stats.get("days_late", 0),
            "absent": stats["days_absent"],
            "subjects": subject_attendance,
            "history": [r.to_dict() for r in att_rows[:15]],
        },
        "academics": [m.to_dict() for m in marks_rows],
        "assignments": [r.to_dict() for r in assignment_rows],
    }), 200


@portal_bp.get("/announcements")
def get_portal_announcements():
    student = None
    student_id = session.get("portal_student_id")
    if student_id:
        student = db.session.get(Student, student_id)

    q = Announcement.query.filter_by(status="Published")
    if student and student.year:
        q = q.filter(Announcement.target_class.in_(["All Students", "All Classes", student.year]))
        if student.section:
            q = q.filter(Announcement.target_section.in_(["All Sections", student.section]))
    else:
        q = q.filter(Announcement.target_class.in_(["All Students", "All Classes"]))

    items = q.order_by(Announcement.published_date.desc()).all()
    return jsonify({"announcements": [a.to_dict() for a in items]}), 200
