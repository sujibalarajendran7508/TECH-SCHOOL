"""Subjects, Attendance, Marks, Assignments, and Announcements REST APIs."""

from datetime import date, datetime, timezone

from flask import Blueprint, g, jsonify, request
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError

from ..extensions import db
from ..models import (
    Announcement,
    Assignment,
    Attendance,
    Marks,
    QRCode,
    Student,
    StudentAssignmentRecord,
    Subject,
)
from ..services.qr_service import extract_token_from_scan
from ..services.security import admin_required, log_audit

subjects_bp = Blueprint("subjects", __name__, url_prefix="/api/subjects")
attendance_bp = Blueprint("attendance", __name__, url_prefix="/api/attendance")
marks_bp = Blueprint("marks", __name__, url_prefix="/api/marks")
assignments_bp = Blueprint("assignments", __name__, url_prefix="/api/assignments")
announcements_bp = Blueprint("announcements", __name__, url_prefix="/api/announcements")


# ------------------------------------------------------------------------------
# Subjects
# ------------------------------------------------------------------------------

@subjects_bp.get("/")
def list_subjects():
    department = (request.args.get("department") or "").strip()
    semester = (request.args.get("semester") or "").strip()
    q = Subject.query
    if department and department != "All":
        q = q.filter(Subject.department == department)
    if semester and semester != "All":
        q = q.filter(Subject.semester == semester)
    items = q.order_by(Subject.subject_name.asc()).all()
    return jsonify({"subjects": [s.to_dict() for s in items]}), 200


@subjects_bp.post("/")
@admin_required
def create_subject():
    payload = request.get_json(silent=True) or {}
    name = (payload.get("subject_name") or "").strip()
    code = (payload.get("subject_code") or "").strip().upper()
    dept = (payload.get("department") or "Science").strip()
    sem = (payload.get("semester") or "Term 2").strip()
    max_marks = int(payload.get("maximum_marks") or 100)

    if not name or not code or max_marks <= 0:
        return jsonify({"error": "Subject name, code, and positive maximum marks are required."}), 400
    if Subject.query.filter_by(subject_code=code).first():
        return jsonify({"error": f"Subject code '{code}' already exists."}), 409

    sub = Subject(subject_name=name, subject_code=code, department=dept, semester=sem, maximum_marks=max_marks)
    db.session.add(sub)
    log_audit("Subject Created", "Subjects", record_id=code, details=f"Created subject {name} ({code})")
    db.session.commit()
    return jsonify({"subject": sub.to_dict()}), 201


# ------------------------------------------------------------------------------
# Attendance
# ------------------------------------------------------------------------------

@attendance_bp.get("/")
@admin_required
def list_attendance():
    att_date_str = (request.args.get("date") or "").strip()
    subject_id = request.args.get("subject_id", type=int)
    student_id = request.args.get("student_id", type=int)
    department = (request.args.get("department") or "").strip()

    q = Attendance.query.join(Student)
    if att_date_str:
        try:
            q = q.filter(Attendance.attendance_date == date.fromisoformat(att_date_str))
        except ValueError:
            return jsonify({"error": "Invalid date format (expected YYYY-MM-DD)."}), 400
    if subject_id:
        q = q.filter(Attendance.subject_id == subject_id)
    if student_id:
        q = q.filter(Attendance.student_id == student_id)
    if department and department != "All":
        q = q.filter(Student.department == department)

    rows = q.order_by(Attendance.attendance_date.desc(), Attendance.id.desc()).limit(200).all()
    return jsonify({"attendance": [r.to_dict() for r in rows]}), 200


@attendance_bp.post("/scan")
@admin_required
def scan_for_attendance():
    """Verify student QR token and return student summary + attendance status for the selected session."""
    payload = request.get_json(silent=True) or {}
    token = extract_token_from_scan(payload.get("token") or payload.get("qr_data") or "")
    subject_id = payload.get("subject_id")
    att_date_str = (payload.get("date") or date.today().isoformat()).strip()

    if not token:
        return jsonify({"error": "Invalid Student QR Code", "code": "QR_INVALID"}), 400

    qr = QRCode.query.filter_by(unique_token=token).first()
    if not qr:
        return jsonify({"error": "Invalid Student QR Code", "code": "QR_INVALID"}), 404
    if qr.qr_status != "Active":
        return jsonify({"error": "This QR Code Is No Longer Active", "code": "QR_REVOKED"}), 403

    student = qr.student
    if not student or student.student_status != "Active":
        return jsonify({"error": "Student Record Not Found", "code": "NOT_FOUND"}), 404

    att_date = date.fromisoformat(att_date_str)
    existing = None
    if subject_id:
        existing = Attendance.query.filter_by(
            student_id=student.id, subject_id=int(subject_id), attendance_date=att_date
        ).first()

    sub_rows = Attendance.query.filter_by(student_id=student.id, subject_id=int(subject_id)).all() if subject_id else Attendance.query.filter_by(student_id=student.id).all()
    held = len(sub_rows)
    present = sum(1 for r in sub_rows if r.status == "Present")
    pct = round((present / held) * 100, 1) if held > 0 else 0.0

    return jsonify({
        "student": student.to_dict(include_qr=True),
        "already_recorded": existing is not None,
        "existing_record": existing.to_dict() if existing else None,
        "subject_attendance": {"held": held, "present": present, "percentage": pct},
    }), 200


@attendance_bp.post("/mark")
@admin_required
def mark_attendance():
    payload = request.get_json(silent=True) or {}
    student_id = payload.get("student_id")
    token = extract_token_from_scan(payload.get("token") or payload.get("qr_data") or "")
    subject_id = payload.get("subject_id")
    status = (payload.get("status") or "Present").strip()
    att_date_str = (payload.get("date") or date.today().isoformat()).strip()

    if status not in ("Present", "Absent"):
        return jsonify({"error": "Status must be Present or Absent."}), 400

    student = None
    if token:
        qr = QRCode.query.filter_by(unique_token=token).first()
        if not qr or qr.qr_status != "Active":
            return jsonify({"error": "Invalid Student QR Code", "code": "QR_INVALID"}), 404
        student = qr.student
    elif student_id:
        student = db.session.get(Student, int(student_id))

    if not student or student.student_status != "Active":
        return jsonify({"error": "Invalid Student QR Code", "code": "NOT_FOUND"}), 404

    subject = db.session.get(Subject, int(subject_id)) if subject_id else None
    if not subject:
        return jsonify({"error": "Valid subject is required."}), 400

    try:
        att_date = date.fromisoformat(att_date_str)
    except ValueError:
        return jsonify({"error": "Invalid date format (YYYY-MM-DD)."}), 400

    existing = Attendance.query.filter_by(
        student_id=student.id, subject_id=subject.id, attendance_date=att_date
    ).first()
    if existing:
        return jsonify({
            "error": "Attendance Already Recorded",
            "code": "DUPLICATE_ATTENDANCE",
            "attendance": existing.to_dict(),
            "student": student.to_dict(include_qr=True),
        }), 409

    now_time = datetime.now().strftime("%I:%M %p")
    record = Attendance(
        student_id=student.id,
        subject_id=subject.id,
        attendance_date=att_date,
        attendance_time=now_time,
        status=status,
        recorded_by=g.current_admin.id,
    )
    db.session.add(record)
    try:
        log_audit(
            "Attendance Updated",
            "Attendance",
            record_id=student.register_number,
            details=f"{status} marked for {student.full_name} ({subject.subject_name} on {att_date.isoformat()})",
        )
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify({"error": "Attendance Already Recorded", "code": "DUPLICATE_ATTENDANCE"}), 409

    sub_rows = Attendance.query.filter_by(student_id=student.id, subject_id=subject.id).all()
    held = len(sub_rows)
    present = sum(1 for r in sub_rows if r.status == "Present")
    pct = round((present / held) * 100, 1) if held > 0 else 0.0

    return jsonify({
        "message": "Attendance Marked Successfully",
        "attendance": record.to_dict(),
        "student": student.to_dict(include_qr=True),
        "subject_attendance": {"held": held, "present": present, "percentage": pct},
    }), 201


# ------------------------------------------------------------------------------
# Marks
# ------------------------------------------------------------------------------

@marks_bp.get("/")
@admin_required
def list_marks():
    q = (request.args.get("q") or "").strip()
    semester = (request.args.get("semester") or "").strip()
    subject_id = request.args.get("subject_id", type=int)

    query = Marks.query.join(Student).join(Subject)
    if q:
        like = f"%{q}%"
        query = query.filter(or_(Student.full_name.ilike(like), Student.register_number.ilike(like), Subject.subject_name.ilike(like)))
    if semester and semester not in ("All", "All Terms", "All Semesters"):
        query = query.filter(Marks.semester == semester)
    if subject_id:
        query = query.filter(Marks.subject_id == subject_id)

    items = query.order_by(Marks.updated_date.desc()).all()
    return jsonify({"marks": [m.to_dict() for m in items]}), 200


@marks_bp.post("/")
@marks_bp.put("/<int:marks_id>")
@admin_required
def save_or_update_marks(marks_id=None):
    payload = request.get_json(silent=True) or {}

    if marks_id is not None:
        record = db.session.get(Marks, marks_id)
        if not record:
            return jsonify({"error": "Marks record not found."}), 404
        student_id = record.student_id
        subject_id = record.subject_id
        semester = (payload.get("semester") or record.semester).strip()
    else:
        student_id = payload.get("student_id")
        subject_id = payload.get("subject_id")
        semester = (payload.get("semester") or "Term 2").strip()
        record = None

    student = db.session.get(Student, int(student_id)) if student_id else None
    subject = db.session.get(Subject, int(subject_id)) if subject_id else None
    if not student or not subject:
        return jsonify({"error": "Valid student and subject are required."}), 400

    try:
        internal = float(payload.get("internal_marks", 0))
        assignment = float(payload.get("assignment_marks", 0))
        maximum = float(payload.get("maximum_marks", subject.maximum_marks or 100))
    except (TypeError, ValueError):
        return jsonify({"error": "Marks values must be valid numbers."}), 400

    grade = (payload.get("grade") or "").strip()
    if maximum <= 0 or internal < 0 or assignment < 0:
        return jsonify({"error": "Marks cannot be negative and maximum marks must be positive."}), 400
    total = internal + assignment
    if total > maximum:
        return jsonify({"error": f"Total marks ({total}) cannot exceed maximum marks ({maximum})."}), 400
    if not grade:
        pct = (total / maximum) * 100
        grade = "A+" if pct >= 90 else ("A" if pct >= 80 else ("B+" if pct >= 70 else ("B" if pct >= 60 else ("C" if pct >= 50 else "F"))))

    if record is None:
        record = Marks.query.filter_by(student_id=student.id, subject_id=subject.id, semester=semester).first()

    if record:
        record.internal_marks = internal
        record.assignment_marks = assignment
        record.total_marks = total
        record.maximum_marks = maximum
        record.grade = grade
        record.updated_by = g.current_admin.id
        action_msg = "Marks updated successfully."
    else:
        record = Marks(
            student_id=student.id,
            subject_id=subject.id,
            internal_marks=internal,
            assignment_marks=assignment,
            total_marks=total,
            maximum_marks=maximum,
            grade=grade,
            semester=semester,
            updated_by=g.current_admin.id,
        )
        db.session.add(record)
        action_msg = "Marks saved successfully."

    log_audit("Marks Updated", "Marks", record_id=student.register_number, details=f"Saved {subject.subject_name} marks ({total}/{maximum}) for {student.full_name}")
    db.session.commit()
    return jsonify({"marks": record.to_dict(), "message": action_msg}), 200


# ------------------------------------------------------------------------------
# Assignments
# ------------------------------------------------------------------------------

@assignments_bp.get("/")
@admin_required
def list_assignments():
    items = Assignment.query.filter_by(is_active=True).order_by(Assignment.due_date.desc()).all()
    records = StudentAssignmentRecord.query.join(Assignment).filter(Assignment.is_active.is_(True)).all()
    return jsonify({
        "assignments": [a.to_dict() for a in items],
        "records": [r.to_dict() for r in records],
    }), 200


@assignments_bp.post("/")
@admin_required
def create_assignment():
    payload = request.get_json(silent=True) or {}
    subject_id = payload.get("subject_id")
    title = (payload.get("title") or "").strip()
    description = (payload.get("description") or "").strip()
    due_str = (payload.get("due_date") or "").strip()
    max_marks = int(payload.get("maximum_marks") or 25)

    subject = db.session.get(Subject, int(subject_id)) if subject_id else None
    if not subject or not title or not due_str or max_marks <= 0:
        return jsonify({"error": "Subject, title, due date, and positive max marks are required."}), 400

    try:
        due = date.fromisoformat(due_str)
    except ValueError:
        return jsonify({"error": "Invalid due date format (YYYY-MM-DD)."}), 400

    a = Assignment(subject_id=subject.id, title=title, description=description, due_date=due, maximum_marks=max_marks)
    db.session.add(a)
    db.session.flush()

    # Automatically create pending assignment records for active students
    for st in Student.query.filter_by(student_status="Active").all():
        db.session.add(StudentAssignmentRecord(student_id=st.id, assignment_id=a.id, submission_status="Pending"))

    log_audit("Assignment Created", "Assignments", record_id=a.id, details=f"Created assignment '{title}'")
    db.session.commit()
    return jsonify({"assignment": a.to_dict(), "message": "Assignment created successfully."}), 201


@assignments_bp.put("/<int:assignment_id>")
@assignments_bp.patch("/<int:assignment_id>")
@admin_required
def update_assignment(assignment_id):
    a = db.session.get(Assignment, assignment_id)
    if not a:
        return jsonify({"error": "Assignment not found."}), 404
    payload = request.get_json(silent=True) or {}
    if "title" in payload and payload["title"].strip():
        a.title = payload["title"].strip()
    if "description" in payload:
        a.description = (payload["description"] or "").strip()
    if "due_date" in payload and payload["due_date"]:
        a.due_date = date.fromisoformat(payload["due_date"])
    if "maximum_marks" in payload:
        a.maximum_marks = int(payload["maximum_marks"])
    if "is_active" in payload:
        a.is_active = bool(payload["is_active"])
    log_audit("Assignment Updated", "Assignments", record_id=a.id, details=f"Updated assignment '{a.title}'")
    db.session.commit()
    return jsonify({"assignment": a.to_dict(), "message": "Assignment updated."}), 200


@assignments_bp.delete("/<int:assignment_id>")
@admin_required
def deactivate_assignment(assignment_id):
    a = db.session.get(Assignment, assignment_id)
    if not a:
        return jsonify({"error": "Assignment not found."}), 404
    a.is_active = False
    log_audit("Assignment Deactivated", "Assignments", record_id=a.id, details=f"Deactivated '{a.title}'")
    db.session.commit()
    return jsonify({"message": "Assignment deactivated."}), 200


@assignments_bp.post("/<int:assignment_id>/records")
@admin_required
def update_student_assignment_record(assignment_id):
    a = db.session.get(Assignment, assignment_id)
    if not a:
        return jsonify({"error": "Assignment not found."}), 404

    payload = request.get_json(silent=True) or {}
    student_id = payload.get("student_id")
    status = (payload.get("submission_status") or "Completed").strip()
    marks = payload.get("marks_obtained")

    if status not in ("Completed", "Pending", "Late"):
        return jsonify({"error": "Invalid submission status."}), 400
    if marks is not None and marks != "":
        marks_val = float(marks)
        if marks_val < 0 or marks_val > a.maximum_marks:
            return jsonify({"error": f"Marks must be between 0 and {a.maximum_marks}."}), 400
    else:
        marks_val = None

    rec = StudentAssignmentRecord.query.filter_by(student_id=int(student_id), assignment_id=a.id).first()
    if not rec:
        rec = StudentAssignmentRecord(student_id=int(student_id), assignment_id=a.id)
        db.session.add(rec)
    rec.submission_status = status
    rec.marks_obtained = marks_val
    rec.submission_date = datetime.now(timezone.utc).replace(tzinfo=None) if status in ("Completed", "Late") else None

    log_audit("Assignment Record Updated", "Assignments", record_id=a.id, details=f"Updated submission for student #{student_id}")
    db.session.commit()
    return jsonify({"record": rec.to_dict(), "message": "Submission record updated."}), 200


# ------------------------------------------------------------------------------
# Announcements
# ------------------------------------------------------------------------------

@announcements_bp.get("/")
@admin_required
def list_announcements_admin():
    items = Announcement.query.order_by(Announcement.published_date.desc()).all()
    return jsonify({"announcements": [a.to_dict() for a in items]}), 200


@announcements_bp.post("/")
@admin_required
def create_announcement():
    payload = request.get_json(silent=True) or {}
    title = (payload.get("title") or "").strip()
    description = (payload.get("description") or "").strip()
    category = (payload.get("category") or "School Event").strip()
    priority = (payload.get("priority") or "Normal").strip()
    expiry_str = (payload.get("expiry_date") or "").strip()

    if not title or not description:
        return jsonify({"error": "Announcement title and description are required."}), 400

    expiry = date.fromisoformat(expiry_str) if expiry_str else None
    item = Announcement(
        title=title,
        description=description,
        category=category,
        priority=priority,
        expiry_date=expiry,
        created_by=g.current_admin.id,
        status="Published",
    )
    db.session.add(item)
    log_audit("Announcement Published", "Announcements", record_id=title, details=f"Published announcement: {title}")
    db.session.commit()
    return jsonify({"announcement": item.to_dict(), "message": "Announcement published."}), 201


@announcements_bp.put("/<int:ann_id>")
@announcements_bp.patch("/<int:ann_id>")
@admin_required
def update_announcement(ann_id):
    item = db.session.get(Announcement, ann_id)
    if not item:
        return jsonify({"error": "Announcement not found."}), 404
    payload = request.get_json(silent=True) or {}
    for f in ["title", "description", "category", "priority", "status"]:
        if f in payload and payload[f] is not None:
            setattr(item, f, str(payload[f]).strip())
    if "expiry_date" in payload:
        item.expiry_date = date.fromisoformat(payload["expiry_date"]) if payload["expiry_date"] else None
    log_audit("Announcement Updated", "Announcements", record_id=item.id, details=f"Updated announcement '{item.title}'")
    db.session.commit()
    return jsonify({"announcement": item.to_dict(), "message": "Announcement updated."}), 200


@announcements_bp.delete("/<int:ann_id>")
@admin_required
def deactivate_announcement(ann_id):
    item = db.session.get(Announcement, ann_id)
    if not item:
        return jsonify({"error": "Announcement not found."}), 404
    item.status = "Inactive"
    log_audit("Announcement Deactivated", "Announcements", record_id=item.id, details=f"Deactivated '{item.title}'")
    db.session.commit()
    return jsonify({"message": "Announcement deactivated."}), 200
