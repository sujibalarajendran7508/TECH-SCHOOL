"""Admin Student CRUD + Photo Upload + Strictly Read-Only Student Portal APIs."""

from flask import Blueprint, current_app, jsonify, request, session
from sqlalchemy import asc, desc, or_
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
from ..services.security import admin_required, check_rate_limit, log_audit, save_student_photo

students_bp = Blueprint("students", __name__, url_prefix="/api/students")
portal_bp = Blueprint("portal", __name__, url_prefix="/api/portal")


def _compute_student_stats(student: Student) -> dict:
    att_rows = Attendance.query.filter_by(student_id=student.id).all()
    held = len(att_rows)
    present = sum(1 for a in att_rows if a.status == "Present")
    absent = held - present
    att_pct = round((present / held) * 100, 1) if held > 0 else 0.0

    marks_rows = Marks.query.filter_by(student_id=student.id).all()
    total_obt = sum(m.total_marks for m in marks_rows)
    total_max = sum(m.maximum_marks for m in marks_rows)
    avg_marks = round((total_obt / total_max) * 100, 1) if total_max > 0 else 0.0

    if avg_marks >= 90:
        overall_grade = "Grade A+"
    elif avg_marks >= 80:
        overall_grade = "Grade A"
    elif avg_marks >= 70:
        overall_grade = "Grade B+"
    elif avg_marks >= 60:
        overall_grade = "Grade B"
    elif total_max > 0:
        overall_grade = "Grade C"
    else:
        overall_grade = "N/A"

    assign_rows = StudentAssignmentRecord.query.filter_by(student_id=student.id).all()
    done_count = sum(1 for r in assign_rows if r.submission_status in ("Completed", "Late"))

    return {
        "attendance_pct": att_pct,
        "days_held": held,
        "days_present": present,
        "days_absent": absent,
        "avg_marks_pct": avg_marks,
        "total_marks_obtained": int(total_obt) if float(total_obt).is_integer() else round(total_obt, 1),
        "total_marks_max": int(total_max) if float(total_max).is_integer() else round(total_max, 1),
        "overall_grade": overall_grade,
        "assignments_done": done_count,
        "assignments_total": len(assign_rows),
    }


def _find_student_by_key(student_key: str) -> Student | None:
    if str(student_key).isdigit():
        found = db.session.get(Student, int(student_key))
        if found:
            return found
    return Student.query.filter_by(register_number=str(student_key)).first()


@students_bp.get("/")
@admin_required
def list_students():
    q = (request.args.get("q") or "").strip()
    department = (request.args.get("department") or "").strip()
    year = (request.args.get("year") or "").strip()
    semester = (request.args.get("semester") or "").strip()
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
                Student.email.ilike(like),
            )
        )
    if department and department not in ("All", "All Departments"):
        query = query.filter(Student.department == department)
    if year and year not in ("All", "All Classes", "All Years"):
        query = query.filter(Student.year == year)
    if semester and semester not in ("All", "All Terms", "All Semesters"):
        query = query.filter(Student.semester == semester)
    if section and section not in ("All", "All Sections"):
        query = query.filter(Student.section == section)

    if sort == "reg_asc":
        query = query.order_by(asc(Student.register_number))
    elif sort == "newest":
        query = query.order_by(desc(Student.created_at))
    else:
        query = query.order_by(asc(Student.full_name))

    pagination = query.paginate(page=page, per_page=per_page, error_out=False)
    items = []
    for st in pagination.items:
        d = st.to_dict(include_qr=True)
        d["stats"] = _compute_student_stats(st)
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
    register_number = (payload.get("register_number") or "").strip().upper()
    email = (payload.get("email") or "").strip()
    contact_number = (payload.get("contact_number") or "").strip()
    department = (payload.get("department") or "Science").strip()
    course = (payload.get("course") or "High School").strip()
    year = (payload.get("year") or "Grade 10").strip()
    semester = (payload.get("semester") or "Term 2").strip()
    section = (payload.get("section") or "Section A").strip()

    missing = [
        lbl for val, lbl in [
            (full_name, "Full Name"),
            (register_number, "Register Number"),
            (email, "Email"),
            (contact_number, "Contact Number"),
            (department, "Department"),
            (course, "Course"),
            (year, "Year / Class"),
            (semester, "Semester / Term"),
            (section, "Section"),
        ] if not val
    ]
    if missing:
        return jsonify({"error": f"Required fields missing: {', '.join(missing)}", "code": "VALIDATION_ERROR"}), 400

    if "@" not in email or "." not in email.split("@")[-1]:
        return jsonify({"error": "Please enter a valid student email address.", "code": "VALIDATION_ERROR"}), 400

    if Student.query.filter_by(register_number=register_number).first():
        return jsonify({"error": f"Register Number '{register_number}' already exists.", "code": "DUPLICATE_REGISTER"}), 409

    raw_pin = (payload.get("access_pin") or current_app.config.get("DEFAULT_DEMO_STUDENT_PIN", "2026")).strip()
    student = Student(
        full_name=full_name,
        register_number=register_number,
        date_of_birth=(payload.get("date_of_birth") or "").strip() or None,
        gender=(payload.get("gender") or "Female").strip(),
        profile_photo=(payload.get("profile_photo") or "").strip() or None,
        email=email,
        contact_number=contact_number,
        address=(payload.get("address") or "").strip(),
        guardian_name=(payload.get("guardian_name") or "").strip(),
        guardian_contact=(payload.get("guardian_contact") or "").strip(),
        department=department,
        course=course,
        year=year,
        semester=semester,
        section=section,
        batch=(payload.get("batch") or "2026–27").strip(),
        student_status="Active",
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

    for field in [
        "date_of_birth", "gender", "contact_number", "address",
        "guardian_name", "guardian_contact", "department", "course",
        "year", "semester", "section", "batch", "student_status",
    ]:
        if field in payload and payload[field] is not None:
            setattr(student, field, str(payload[field]).strip())

    # IMPORTANT: Editing student info does NOT regenerate existing QR!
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

    # Soft deletion / deactivation preserves historical attendance and marks integrity
    student.student_status = "Inactive"
    for qr in student.qr_codes:
        if qr.qr_status == "Active":
            qr.qr_status = "Revoked"
            from ..models import utcnow
            qr.revoked_date = utcnow()

    log_audit("Student Deactivated", "Students", record_id=student.register_number, details=f"Deactivated {student.full_name} ({student.register_number})")
    db.session.commit()
    return jsonify({"message": f"Student {student.full_name} deactivated safely."}), 200


@students_bp.post("/<student_key>/photo")
@admin_required
def upload_student_photo(student_key):
    student = _find_student_by_key(student_key)
    if not student:
        return jsonify({"error": "Student record not found.", "code": "NOT_FOUND"}), 404

    file_storage = request.files.get("photo")
    url_path, err = save_student_photo(file_storage)
    if err:
        return jsonify({"error": err, "code": "UPLOAD_ERROR"}), 400

    student.profile_photo = url_path
    log_audit("Student Photo Updated", "Students", record_id=student.register_number, details=f"Uploaded photo for {student.register_number}")
    db.session.commit()
    return jsonify({"profile_photo": url_path, "student": student.to_dict(include_qr=True)}), 200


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
                "absent": 0,
            }
        subject_map[sid]["held"] += 1
        if row.status == "Present":
            subject_map[sid]["present"] += 1
        else:
            subject_map[sid]["absent"] += 1

    subject_attendance = []
    for item in subject_map.values():
        pct = round((item["present"] / item["held"]) * 100, 1) if item["held"] > 0 else 0.0
        status_label = "Good Attendance" if pct >= 80 else ("Low Attendance" if pct >= 75 else "Critical Attendance")
        subject_attendance.append({**item, "percentage": pct, "status": status_label})

    marks_rows = Marks.query.filter_by(student_id=student.id).all()
    assignment_rows = StudentAssignmentRecord.query.filter_by(student_id=student.id).all()

    return jsonify({
        "read_only": True,
        "student": {
            "id": student.id,
            "full_name": student.full_name,
            "register_number": student.register_number,
            "profile_photo": student.profile_photo,
            "email": student.email,
            "contact_number": student.contact_number,
            "department": student.department,
            "course": student.course,
            "year": student.year,
            "semester": student.semester,
            "section": student.section,
            "section_short": student.section.replace("Section ", "Sec "),
            "batch": student.batch,
            "student_status": student.student_status,
            "qr_reference": active_qr.qr_reference if active_qr else "—",
        },
        "stats": stats,
        "attendance": {
            "overall_pct": stats["attendance_pct"],
            "held": stats["days_held"],
            "present": stats["days_present"],
            "absent": stats["days_absent"],
            "subjects": subject_attendance,
            "history": [r.to_dict() for r in att_rows[:15]],
        },
        "academics": [m.to_dict() for m in marks_rows],
        "assignments": [r.to_dict() for r in assignment_rows],
    }), 200


@portal_bp.get("/announcements")
def get_portal_announcements():
    items = (
        Announcement.query.filter_by(status="Published")
        .order_by(Announcement.published_date.desc())
        .all()
    )
    return jsonify({"announcements": [a.to_dict() for a in items]}), 200
