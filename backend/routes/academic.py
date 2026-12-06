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
    Examination,
    Marks,
    QRCode,
    Student,
    StudentAssignmentRecord,
    Subject,
)
from ..services.qr_service import extract_token_from_scan
from ..services.school_config import evaluate_marks
from ..services.security import admin_required, log_audit

subjects_bp = Blueprint("subjects", __name__, url_prefix="/api/subjects")
exams_bp = Blueprint("examinations", __name__, url_prefix="/api/examinations")
attendance_bp = Blueprint("attendance", __name__, url_prefix="/api/attendance")
marks_bp = Blueprint("marks", __name__, url_prefix="/api/marks")
assignments_bp = Blueprint("assignments", __name__, url_prefix="/api/assignments")
announcements_bp = Blueprint("announcements", __name__, url_prefix="/api/announcements")


# ------------------------------------------------------------------------------
# Subjects
# ------------------------------------------------------------------------------

@subjects_bp.get("/")
def list_subjects():
    class_name = (request.args.get("class_name") or "").strip()
    academic_year = (request.args.get("academic_year") or request.args.get("semester") or "").strip()
    q = Subject.query
    if class_name and class_name not in ("All", "All Classes"):
        q = q.filter(Subject.target_class.in_(["All Classes", class_name]))
    if academic_year and academic_year not in ("All", "All Years", "All Academic Years"):
        q = q.filter(Subject.semester == academic_year)
    items = q.order_by(Subject.subject_name.asc()).all()
    return jsonify({"subjects": [s.to_dict() for s in items]}), 200


@subjects_bp.post("/")
@admin_required
def create_subject():
    payload = request.get_json(silent=True) or {}
    name = (payload.get("subject_name") or "").strip()
    code = (payload.get("subject_code") or "").strip().upper()
    dept = (payload.get("department") or "General School").strip()
    sem = (payload.get("academic_year") or payload.get("semester") or "2026–27").strip()
    target_class = (payload.get("target_class") or "All Classes").strip()
    max_marks = int(payload.get("maximum_marks") or 100)

    if not name or not code or max_marks <= 0:
        return jsonify({"error": "Subject name, code, and positive maximum marks are required."}), 400
    if Subject.query.filter_by(subject_code=code).first():
        return jsonify({"error": f"Subject code '{code}' already exists."}), 409

    sub = Subject(subject_name=name, subject_code=code, department=dept, semester=sem, target_class=target_class, maximum_marks=max_marks)
    db.session.add(sub)
    log_audit("Subject Created", "Subjects", record_id=code, details=f"Created subject {name} ({code}) for {target_class}")
    db.session.commit()
    return jsonify({"subject": sub.to_dict(), "message": "Subject created successfully."}), 201


@subjects_bp.put("/<int:subject_id>")
@subjects_bp.patch("/<int:subject_id>")
@admin_required
def update_subject(subject_id):
    sub = db.session.get(Subject, subject_id)
    if not sub:
        return jsonify({"error": "Subject not found."}), 404
    payload = request.get_json(silent=True) or {}
    if "subject_name" in payload and (payload["subject_name"] or "").strip():
        sub.subject_name = payload["subject_name"].strip()
    if "academic_year" in payload and (payload["academic_year"] or "").strip():
        sub.semester = payload["academic_year"].strip()
    elif "semester" in payload and (payload["semester"] or "").strip():
        sub.semester = payload["semester"].strip()
    if "target_class" in payload and (payload["target_class"] or "").strip():
        sub.target_class = payload["target_class"].strip()
    if "maximum_marks" in payload and int(payload["maximum_marks"]) > 0:
        sub.maximum_marks = int(payload["maximum_marks"])
    log_audit("Subject Updated", "Subjects", record_id=sub.subject_code, details=f"Updated subject {sub.subject_name} ({sub.subject_code})")
    db.session.commit()
    return jsonify({"subject": sub.to_dict(), "message": "Subject updated successfully."}), 200


# ------------------------------------------------------------------------------
# School Examinations
# ------------------------------------------------------------------------------

@exams_bp.get("/")
@admin_required
def list_examinations():
    items = Examination.query.filter_by(is_active=True).order_by(Examination.id.asc()).all()
    return jsonify({"examinations": [e.to_dict() for e in items]}), 200


@exams_bp.post("/")
@admin_required
def create_examination():
    payload = request.get_json(silent=True) or {}
    exam_name = (payload.get("exam_name") or payload.get("name") or "").strip()
    exam_date_str = (payload.get("exam_date") or "").strip()
    academic_year = (payload.get("academic_year") or "2026–27").strip()
    target_class = (payload.get("target_class") or "All Classes").strip()

    if not exam_name:
        return jsonify({"error": "Examination name is required."}), 400
    if Examination.query.filter_by(exam_name=exam_name).first():
        return jsonify({"error": f"Examination '{exam_name}' already exists."}), 409

    ex_date = None
    if exam_date_str:
        try:
            ex_date = date.fromisoformat(exam_date_str)
        except ValueError:
            return jsonify({"error": "Invalid exam date format (YYYY-MM-DD)."}), 400

    exam = Examination(exam_name=exam_name, exam_date=ex_date, academic_year=academic_year, target_class=target_class)
    db.session.add(exam)
    log_audit("Examination Created", "Marks", record_id=exam_name, details=f"Created examination '{exam_name}' ({academic_year})")
    db.session.commit()
    return jsonify({"examination": exam.to_dict(), "message": "Examination added successfully."}), 201


@exams_bp.put("/<int:exam_id>")
@exams_bp.patch("/<int:exam_id>")
@admin_required
def update_examination(exam_id):
    exam = db.session.get(Examination, exam_id)
    if not exam:
        return jsonify({"error": "Examination not found."}), 404
    payload = request.get_json(silent=True) or {}
    if "exam_name" in payload and (payload["exam_name"] or "").strip():
        new_name = payload["exam_name"].strip()
        if new_name != exam.exam_name and Examination.query.filter_by(exam_name=new_name).first():
            return jsonify({"error": f"Examination '{new_name}' already exists."}), 409
        exam.exam_name = new_name
    if "exam_date" in payload:
        exam.exam_date = date.fromisoformat(payload["exam_date"]) if payload["exam_date"] else None
    if "academic_year" in payload and (payload["academic_year"] or "").strip():
        exam.academic_year = payload["academic_year"].strip()
    if "target_class" in payload and (payload["target_class"] or "").strip():
        exam.target_class = payload["target_class"].strip()
    if "is_active" in payload:
        exam.is_active = bool(payload["is_active"])
    log_audit("Examination Updated", "Marks", record_id=exam.id, details=f"Updated examination '{exam.exam_name}'")
    db.session.commit()
    return jsonify({"examination": exam.to_dict(), "message": "Examination updated successfully."}), 200


# ------------------------------------------------------------------------------
# Attendance
# ------------------------------------------------------------------------------

@attendance_bp.get("/")
@admin_required
def list_attendance():
    att_date_str = (request.args.get("date") or "").strip()
    month_str = (request.args.get("month") or "").strip()
    subject_id = request.args.get("subject_id", type=int)
    student_id = request.args.get("student_id", type=int)
    class_name = (request.args.get("class_name") or "").strip()
    section = (request.args.get("section") or "").strip()
    academic_year = (request.args.get("academic_year") or "").strip()

    q = Attendance.query.join(Student)
    if att_date_str:
        try:
            q = q.filter(Attendance.attendance_date == date.fromisoformat(att_date_str))
        except ValueError:
            return jsonify({"error": "Invalid date format (expected YYYY-MM-DD)."}), 400
    elif month_str and "-" in month_str:
        try:
            parts = month_str.split("-", 1)
            yr, mo = int(parts[0]), int(parts[1])
            start_d = date(yr, mo, 1)
            end_d = date(yr + (1 if mo == 12 else 0), (1 if mo == 12 else mo + 1), 1)
            q = q.filter(Attendance.attendance_date >= start_d, Attendance.attendance_date < end_d)
        except (ValueError, IndexError):
            return jsonify({"error": "Invalid month format (expected YYYY-MM)."}), 400
    if subject_id:
        q = q.filter(Attendance.subject_id == subject_id)
    if student_id:
        q = q.filter(Attendance.student_id == student_id)
    if class_name and class_name not in ("All", "All Classes"):
        q = q.filter(Student.year == class_name)
    if section and section not in ("All", "All Sections"):
        q = q.filter(Student.section == section)
    if academic_year and academic_year not in ("All", "All Years", "All Academic Years"):
        q = q.filter(Student.batch == academic_year)

    rows = q.order_by(Attendance.attendance_date.desc(), Attendance.id.desc()).limit(250).all()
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

    if status not in ("Present", "Absent", "Late"):
        return jsonify({"error": "Status must be Present, Late, or Absent."}), 400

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
    present = sum(1 for r in sub_rows if r.status in ("Present", "Late"))
    pct = round((present / held) * 100, 1) if held > 0 else 0.0

    return jsonify({
        "message": "Attendance Marked Successfully",
        "attendance": record.to_dict(),
        "student": student.to_dict(include_qr=True),
        "subject_attendance": {"held": held, "present": present, "percentage": pct},
    }), 201


@attendance_bp.put("/<int:att_id>")
@attendance_bp.patch("/<int:att_id>")
@admin_required
def update_attendance_record(att_id):
    record = db.session.get(Attendance, att_id)
    if not record:
        return jsonify({"error": "Attendance record not found."}), 404
    payload = request.get_json(silent=True) or {}
    new_status = (payload.get("status") or "").strip()
    if new_status not in ("Present", "Absent", "Late"):
        return jsonify({"error": "Status must be Present, Late, or Absent."}), 400
    old_status = record.status
    record.status = new_status
    record.recorded_by = g.current_admin.id
    reg = record.student.register_number if record.student else record.student_id
    log_audit("Attendance Edited", "Attendance", record_id=reg, details=f"Changed attendance on {record.attendance_date.isoformat()} from {old_status} to {new_status}")
    db.session.commit()
    return jsonify({"attendance": record.to_dict(), "message": "Attendance updated successfully."}), 200


# ------------------------------------------------------------------------------
# Marks
# ------------------------------------------------------------------------------

@marks_bp.get("/")
@admin_required
def list_marks():
    q = (request.args.get("q") or "").strip()
    exam_name = (request.args.get("exam_name") or request.args.get("semester") or "").strip()
    class_name = (request.args.get("class_name") or "").strip()
    subject_id = request.args.get("subject_id", type=int)

    query = Marks.query.join(Student).join(Subject)
    if q:
        like = f"%{q}%"
        query = query.filter(
            or_(
                Student.full_name.ilike(like),
                Student.register_number.ilike(like),
                Student.admission_number.ilike(like),
                Subject.subject_name.ilike(like),
            )
        )
    if exam_name and exam_name not in ("All", "All Exams", "All Examinations", "All Terms", "All Semesters"):
        query = query.filter(Marks.exam_name == exam_name)
    if class_name and class_name not in ("All", "All Classes"):
        query = query.filter(Student.year == class_name)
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
        exam_id = payload.get("examination_id", record.examination_id)
        exam_name = (payload.get("exam_name") or record.exam_name).strip()
        academic_year = (payload.get("academic_year") or payload.get("semester") or record.semester).strip()
    else:
        student_id = payload.get("student_id")
        subject_id = payload.get("subject_id")
        exam_id = payload.get("examination_id")
        exam_name = (payload.get("exam_name") or "").strip()
        academic_year = (payload.get("academic_year") or payload.get("semester") or "2026–27").strip()
        record = None

    exam_obj = db.session.get(Examination, int(exam_id)) if exam_id else None
    if exam_obj:
        exam_name = exam_obj.exam_name
    elif not exam_name:
        exam_name = "Half-Yearly Examination"
        exam_obj = Examination.query.filter_by(exam_name=exam_name).first()
    else:
        exam_obj = Examination.query.filter_by(exam_name=exam_name).first()

    student = db.session.get(Student, int(student_id)) if student_id else None
    subject = db.session.get(Subject, int(subject_id)) if subject_id else None
    if not student or not subject:
        return jsonify({"error": "Valid student and subject are required."}), 400

    try:
        maximum = float(payload.get("maximum_marks", subject.maximum_marks or 100))
        if payload.get("obtained_marks") is not None and payload.get("obtained_marks") != "":
            obtained = float(payload["obtained_marks"])
            internal = obtained
            assignment = 0.0
        else:
            internal = float(payload.get("internal_marks", 0))
            assignment = float(payload.get("assignment_marks", 0))
            obtained = internal + assignment
    except (TypeError, ValueError):
        return jsonify({"error": "Marks values must be valid numbers."}), 400

    if maximum <= 0 or internal < 0 or assignment < 0 or obtained < 0:
        return jsonify({"error": "Marks cannot be negative and maximum marks must be positive."}), 400
    if obtained > maximum:
        return jsonify({"error": f"Obtained marks ({obtained}) cannot exceed maximum marks ({maximum})."}), 400

    pct, auto_grade, auto_status = evaluate_marks(obtained, maximum)
    grade = (payload.get("grade") or "").strip() or auto_grade
    res_status = (payload.get("result_status") or "").strip() or ("Needs Improvement" if grade == "F" else auto_status)

    if record is None:
        record = Marks.query.filter_by(student_id=student.id, subject_id=subject.id, exam_name=exam_name).first()

    if record:
        record.examination_id = exam_obj.id if exam_obj else record.examination_id
        record.exam_name = exam_name
        record.internal_marks = internal
        record.assignment_marks = assignment
        record.total_marks = obtained
        record.maximum_marks = maximum
        record.percentage = pct
        record.grade = grade
        record.result_status = res_status
        record.semester = academic_year
        record.updated_by = g.current_admin.id
        action_msg = "Examination marks updated successfully."
    else:
        record = Marks(
            student_id=student.id,
            subject_id=subject.id,
            examination_id=exam_obj.id if exam_obj else None,
            exam_name=exam_name,
            internal_marks=internal,
            assignment_marks=assignment,
            total_marks=obtained,
            maximum_marks=maximum,
            percentage=pct,
            grade=grade,
            result_status=res_status,
            semester=academic_year,
            updated_by=g.current_admin.id,
        )
        db.session.add(record)
        action_msg = "Examination marks saved successfully."

    log_audit("Marks Updated", "Marks", record_id=student.register_number, details=f"Saved {exam_name} {subject.subject_name} marks ({obtained}/{maximum}, {pct}%) for {student.full_name}")
    db.session.commit()
    return jsonify({"marks": record.to_dict(), "message": action_msg}), 200


# ------------------------------------------------------------------------------
# Assignments (Homework & Classwork)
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
    work_type = (payload.get("work_type") or "Homework").strip()
    if work_type not in ("Homework", "Classwork"):
        work_type = "Homework"
    target_class = (payload.get("target_class") or "All Classes").strip()
    target_section = (payload.get("target_section") or "All Sections").strip()
    issue_str = (payload.get("issue_date") or date.today().isoformat()).strip()
    due_str = (payload.get("due_date") or "").strip()
    max_marks = int(payload.get("maximum_marks") or 25)

    subject = db.session.get(Subject, int(subject_id)) if subject_id else None
    if not subject or not title or not due_str or max_marks <= 0:
        return jsonify({"error": "Subject, title, due date, and positive max marks are required."}), 400

    try:
        issue = date.fromisoformat(issue_str) if issue_str else date.today()
        due = date.fromisoformat(due_str)
    except ValueError:
        return jsonify({"error": "Invalid date format (YYYY-MM-DD)."}), 400

    a = Assignment(
        subject_id=subject.id,
        title=title,
        description=description,
        work_type=work_type,
        target_class=target_class,
        target_section=target_section,
        issue_date=issue,
        due_date=due,
        maximum_marks=max_marks,
    )
    db.session.add(a)
    db.session.flush()

    # Automatically create pending submission records for matching active students
    st_q = Student.query.filter_by(student_status="Active")
    if target_class and target_class != "All Classes":
        st_q = st_q.filter(Student.year == target_class)
    if target_section and target_section != "All Sections":
        st_q = st_q.filter(Student.section == target_section)
    for st in st_q.all():
        db.session.add(StudentAssignmentRecord(student_id=st.id, assignment_id=a.id, submission_status="Pending"))

    log_audit(f"{work_type} Created", "Assignments", record_id=a.id, details=f"Created {work_type.lower()} '{title}' ({target_class} / {target_section})")
    db.session.commit()
    return jsonify({"assignment": a.to_dict(), "message": f"{work_type} created successfully."}), 201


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
    if "work_type" in payload and payload["work_type"] in ("Homework", "Classwork"):
        a.work_type = payload["work_type"]
    if "target_class" in payload and (payload["target_class"] or "").strip():
        a.target_class = payload["target_class"].strip()
    if "target_section" in payload and (payload["target_section"] or "").strip():
        a.target_section = payload["target_section"].strip()
    if "issue_date" in payload and payload["issue_date"]:
        a.issue_date = date.fromisoformat(payload["issue_date"])
    if "due_date" in payload and payload["due_date"]:
        a.due_date = date.fromisoformat(payload["due_date"])
    if "maximum_marks" in payload:
        a.maximum_marks = int(payload["maximum_marks"])
    if "is_active" in payload:
        a.is_active = bool(payload["is_active"])
    log_audit("Homework Updated", "Assignments", record_id=a.id, details=f"Updated '{a.title}'")
    db.session.commit()
    return jsonify({"assignment": a.to_dict(), "message": "Homework / assignment updated."}), 200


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
    category = (payload.get("category") or "General Notice").strip()
    priority = (payload.get("priority") or "Normal").strip()
    target_class = (payload.get("target_class") or "All Students").strip()
    target_section = (payload.get("target_section") or "All Sections").strip()
    status_val = (payload.get("status") or "Published").strip()
    if status_val not in ("Published", "Draft", "Archived", "Inactive"):
        status_val = "Published"
    expiry_str = (payload.get("expiry_date") or "").strip()

    if not title or not description:
        return jsonify({"error": "Announcement title and description are required."}), 400

    expiry = date.fromisoformat(expiry_str) if expiry_str else None
    item = Announcement(
        title=title,
        description=description,
        category=category,
        priority=priority,
        target_class=target_class,
        target_section=target_section,
        expiry_date=expiry,
        created_by=g.current_admin.id,
        status=status_val,
    )
    db.session.add(item)
    log_audit("Announcement Published" if status_val == "Published" else "Announcement Created", "Announcements", record_id=title, details=f"{status_val} announcement: {title} ({target_class} / {target_section})")
    db.session.commit()
    return jsonify({"announcement": item.to_dict(), "message": "Announcement saved."}), 201


@announcements_bp.put("/<int:ann_id>")
@announcements_bp.patch("/<int:ann_id>")
@admin_required
def update_announcement(ann_id):
    item = db.session.get(Announcement, ann_id)
    if not item:
        return jsonify({"error": "Announcement not found."}), 404
    payload = request.get_json(silent=True) or {}
    for f in ["title", "description", "category", "priority", "target_class", "target_section", "status"]:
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
    mode = (request.args.get("mode") or "archive").strip()
    if mode == "delete":
        title = item.title
        db.session.delete(item)
        log_audit("Announcement Deleted", "Announcements", record_id=ann_id, details=f"Deleted '{title}'")
        db.session.commit()
        return jsonify({"message": "Announcement deleted permanently."}), 200
    item.status = "Archived"
    log_audit("Announcement Archived", "Announcements", record_id=item.id, details=f"Archived '{item.title}'")
    db.session.commit()
    return jsonify({"message": "Announcement archived.", "announcement": item.to_dict()}), 200
