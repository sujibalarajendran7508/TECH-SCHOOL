"""Admin Dashboard, School Config, Notifications, Reports & CSV Export, Settings, and File Upload serving."""

import csv
import io
import json
from datetime import date, timedelta

from flask import Blueprint, Response, current_app, g, jsonify, request
from sqlalchemy import func
from sqlalchemy.orm import joinedload, selectinload

from ..extensions import db
from ..models import (
    Announcement,
    Attendance,
    AuditLog,
    Marks,
    Student,
    StudentAssignmentRecord,
    Subject,
    SystemSetting,
)
from ..services.school_config import SCHOOL_NAME, evaluate_marks, get_school_config_dict
from ..services.security import admin_required, log_audit

admin_ops_bp = Blueprint("admin_ops", __name__, url_prefix="/api")


@admin_ops_bp.get("/school/config")
def get_public_school_config():
    """Return institutional name, school classes, sections, academic years, grading rules, and examinations."""
    return jsonify(get_school_config_dict()), 200


@admin_ops_bp.get("/admin/dashboard")
@admin_required
def get_dashboard():
    total_students = Student.query.count()
    active_students = Student.query.filter_by(student_status="Active").count()

    today = date.today()
    today_rows = Attendance.query.filter_by(attendance_date=today).all()
    att_reference_rows = today_rows
    att_reference_date = today.isoformat()
    if today_rows:
        today_pct = round(sum(1 for r in today_rows if r.status in ("Present", "Late")) / len(today_rows) * 100, 1)
    else:
        latest_date = db.session.query(func.max(Attendance.attendance_date)).scalar()
        if latest_date:
            att_reference_date = latest_date.isoformat()
            att_reference_rows = Attendance.query.filter_by(attendance_date=latest_date).all()
            today_pct = (
                round(sum(1 for r in att_reference_rows if r.status in ("Present", "Late")) / len(att_reference_rows) * 100, 1)
                if att_reference_rows
                else 0.0
            )
        else:
            today_pct = 0.0

    present_today = sum(1 for r in att_reference_rows if r.status == "Present")
    absent_today = sum(1 for r in att_reference_rows if r.status == "Absent")
    late_today = sum(1 for r in att_reference_rows if r.status == "Late")

    att_status_counts = dict(
        db.session.query(Attendance.status, func.count(Attendance.id))
        .group_by(Attendance.status)
        .all()
    )
    total_att = sum(att_status_counts.values())
    attended_all = att_status_counts.get("Present", 0) + att_status_counts.get("Late", 0)
    avg_att = round(attended_all / total_att * 100, 1) if total_att else 0.0

    pending_assignments = StudentAssignmentRecord.query.filter_by(submission_status="Pending").count()
    total_classes = (
        db.session.query(func.count(func.distinct(Student.year)))
        .filter(Student.student_status == "Active")
        .scalar()
        or 0
    )

    # 1. Attendance Overview (5 most recent days in a single grouped query)
    recent_dates = [today - timedelta(days=i) for i in range(4, -1, -1)]
    daily_totals = {d: [0, 0] for d in recent_dates}
    for att_d, att_status, cnt in (
        db.session.query(Attendance.attendance_date, Attendance.status, func.count(Attendance.id))
        .filter(Attendance.attendance_date >= recent_dates[0], Attendance.attendance_date <= recent_dates[-1])
        .group_by(Attendance.attendance_date, Attendance.status)
        .all()
    ):
        if att_d in daily_totals:
            daily_totals[att_d][0] += cnt
            if att_status in ("Present", "Late"):
                daily_totals[att_d][1] += cnt
    att_overview = [
        {
            "label": d.strftime("%a"),
            "date": d.isoformat(),
            "percentage": round(daily_totals[d][1] / daily_totals[d][0] * 100) if daily_totals[d][0] else 0,
        }
        for d in recent_dates
    ]

    # 2. Class-wise & Section-wise Student Counts
    class_rows = (
        db.session.query(Student.year, func.count(Student.id))
        .filter(Student.student_status == "Active")
        .group_by(Student.year)
        .order_by(Student.year.asc())
        .all()
    )
    class_distribution = [
        {
            "class_name": cls_name,
            "count": count,
            "percentage": round((count / active_students) * 100) if active_students else 0,
        }
        for cls_name, count in class_rows
    ]

    section_rows = (
        db.session.query(Student.section, func.count(Student.id))
        .filter(Student.student_status == "Active")
        .group_by(Student.section)
        .order_by(Student.section.asc())
        .all()
    )
    section_distribution = [
        {
            "section": sec_name,
            "count": count,
            "percentage": round((count / active_students) * 100) if active_students else 0,
        }
        for sec_name, count in section_rows
    ]

    # 3. Academic Performance summary by subject & Recent Exam Results
    perf_rows = (
        db.session.query(Subject.subject_name, func.avg(Marks.total_marks / Marks.maximum_marks * 100))
        .join(Marks, Marks.subject_id == Subject.id)
        .filter(Marks.maximum_marks > 0)
        .group_by(Subject.subject_name)
        .all()
    )
    academic_performance = [
        {"subject": sub_name, "average_pct": round(avg_val or 0, 1)} for sub_name, avg_val in perf_rows
    ]

    recent_marks = (
        Marks.query.options(joinedload(Marks.student), joinedload(Marks.subject))
        .order_by(Marks.updated_date.desc(), Marks.id.desc())
        .limit(6)
        .all()
    )
    recent_exam_results = []
    for m in recent_marks:
        pct, auto_grade, auto_status = evaluate_marks(m.total_marks, m.maximum_marks)
        recent_exam_results.append({
            "id": m.id,
            "student_name": m.student.full_name if m.student else "",
            "admission_number": (m.student.admission_number or m.student.register_number) if m.student else "",
            "class_name": m.student.year if m.student else "",
            "section": m.student.section if m.student else "",
            "subject_name": m.subject.subject_name if m.subject else "",
            "exam_name": m.exam_name or m.exam_type or "Annual Examination",
            "obtained_marks": m.total_marks,
            "maximum_marks": m.maximum_marks,
            "percentage": round(m.percentage, 1) if m.percentage is not None else pct,
            "grade": m.grade or auto_grade,
            "result_status": m.result_status or auto_status,
        })

    # 4. Recent Activity & Published Announcements
    recent_activity = [
        log.to_dict() for log in AuditLog.query.order_by(AuditLog.timestamp.desc()).limit(6).all()
    ]
    recent_announcements = [
        ann.to_dict()
        for ann in Announcement.query.filter_by(status="Published")
        .order_by(Announcement.published_date.desc())
        .limit(4)
        .all()
    ]

    return jsonify({
        "school_name": SCHOOL_NAME,
        "kpis": {
            "total_students": total_students,
            "active_students": active_students,
            "todays_attendance_pct": today_pct,
            "present_today": present_today,
            "absent_today": absent_today,
            "late_today": late_today,
            "attendance_reference_date": att_reference_date,
            "average_attendance_pct": avg_att,
            "pending_assignments": pending_assignments,
            "total_classes": total_classes,
        },
        "attendance_overview": att_overview,
        "class_distribution": class_distribution,
        "section_distribution": section_distribution,
        "academic_performance": academic_performance,
        "recent_exam_results": recent_exam_results,
        "recent_activity": recent_activity,
        "recent_announcements": recent_announcements,
    }), 200


@admin_ops_bp.get("/admin/notifications")
@admin_required
def get_notifications():
    threshold_row = db.session.get(SystemSetting, "low_attendance_threshold")
    threshold = float(threshold_row.value) if threshold_row else 75.0

    notifications = []
    for st in Student.query.filter_by(student_status="Active").all():
        rows = Attendance.query.filter_by(student_id=st.id).all()
        if rows:
            pct = round(sum(1 for r in rows if r.status in ("Present", "Late")) / len(rows) * 100, 1)
            if pct < threshold:
                notifications.append({
                    "id": f"low-{st.id}",
                    "title": "Low Attendance Detected",
                    "desc": f"{st.full_name} ({st.year} — {st.section}) is at {pct}% attendance.",
                    "time": "Live",
                    "link": "/admin/attendance",
                    "unread": True,
                })

    for log in AuditLog.query.order_by(AuditLog.timestamp.desc()).limit(5).all():
        link = "/admin/dashboard"
        if log.module == "QR":
            link = "/admin/qr-management"
        elif log.module == "Attendance":
            link = "/admin/attendance"
        elif log.module in ("Marks", "Examinations"):
            link = "/admin/marks"
        elif log.module == "Students":
            link = "/admin/students"
        notifications.append({
            "id": f"log-{log.id}",
            "title": log.action,
            "desc": log.details or log.action,
            "time": log.timestamp.strftime("%I:%M %p") if log.timestamp else "",
            "link": link,
            "unread": False,
        })

    return jsonify({"notifications": notifications[:10]}), 200


def _build_report_payload(
    category: str,
    period: str,
    class_name: str,
    section: str,
    academic_year: str,
    exam_name: str,
    subject_id: int | None,
    status_filter: str,
    q: str,
    from_date: str,
    to_date: str,
):
    students_q = Student.query
    if status_filter and status_filter not in ("All", "All Statuses"):
        students_q = students_q.filter(Student.student_status == status_filter)
    else:
        students_q = students_q.filter(Student.student_status == "Active")

    if class_name and not class_name.startswith("All"):
        students_q = students_q.filter(Student.year == class_name)
    if section and not section.startswith("All"):
        students_q = students_q.filter(Student.section == section)
    if academic_year and not academic_year.startswith("All"):
        students_q = students_q.filter(Student.batch == academic_year)
    if q:
        like = f"%{q}%"
        students_q = students_q.filter(
            (Student.full_name.ilike(like))
            | (Student.register_number.ilike(like))
            | (Student.admission_number.ilike(like))
        )
    if category == "student":
        students_q = students_q.options(selectinload(Student.qr_codes))
    students = students_q.order_by(Student.full_name.asc()).all()

    if category == "student":
        headers = [
            "Admission No.",
            "Student ID",
            "Student Name",
            "Class",
            "Section",
            "Academic Year",
            "Class Teacher",
            "Blood Group",
            "Phone",
            "Email",
            "QR Status",
            "Status",
        ]
        rows = []
        for s in students:
            d = s.to_dict(include_qr=True)
            rows.append([
                s.admission_number or s.register_number,
                s.register_number,
                s.full_name,
                s.year,
                s.section,
                s.batch,
                s.class_teacher or "—",
                s.blood_group or "—",
                s.contact_number,
                s.email,
                d["qr_status"],
                s.student_status,
            ])
        return {
            "title": f"{SCHOOL_NAME} — Student Roster Report",
            "filename": "sri-swamy-student-roster-report.csv",
            "headers": headers,
            "rows": rows,
        }

    if category == "academic":
        headers = [
            "Admission No.",
            "Student Name",
            "Class",
            "Section",
            "Examination",
            "Subject",
            "Obtained / Max Marks",
            "Percentage (%)",
            "Grade",
            "Result Status",
        ]
        mq = Marks.query.options(joinedload(Marks.student), joinedload(Marks.subject)).join(Student).join(Subject)
        if class_name and not class_name.startswith("All"):
            mq = mq.filter(Student.year == class_name)
        if section and not section.startswith("All"):
            mq = mq.filter(Student.section == section)
        if academic_year and not academic_year.startswith("All"):
            mq = mq.filter((Student.batch == academic_year) | (Marks.semester == academic_year))
        if exam_name and not exam_name.startswith("All"):
            mq = mq.filter((Marks.exam_name == exam_name) | (Marks.exam_type == exam_name))
        if subject_id:
            mq = mq.filter(Marks.subject_id == subject_id)
        if q:
            like = f"%{q}%"
            mq = mq.filter(
                (Student.full_name.ilike(like))
                | (Student.register_number.ilike(like))
                | (Student.admission_number.ilike(like))
            )
        marks_rows = mq.order_by(Student.full_name.asc()).all()
        rows = []
        for m in marks_rows:
            pct, auto_grade, auto_status = evaluate_marks(m.total_marks, m.maximum_marks)
            rows.append([
                m.student.admission_number or m.student.register_number,
                m.student.full_name,
                m.student.year,
                m.student.section,
                m.exam_name or m.exam_type or "Annual Examination",
                m.subject.subject_name,
                f"{int(m.total_marks) if m.total_marks.is_integer() else m.total_marks} / {int(m.maximum_marks)}",
                f"{round(m.percentage, 1) if m.percentage is not None else pct}%",
                m.grade or auto_grade,
                m.result_status or auto_status,
            ])
        return {
            "title": f"{SCHOOL_NAME} — Examination Results Report",
            "filename": "sri-swamy-examination-report.csv",
            "headers": headers,
            "rows": rows,
        }

    today = date.today()
    start_d = None
    end_d = None
    if period == "Daily":
        start_d = today
    elif period == "Weekly":
        start_d = today - timedelta(days=7)
    elif period.startswith("Monthly"):
        start_d = today - timedelta(days=30)

    if from_date:
        start_d = date.fromisoformat(from_date)
    if to_date:
        end_d = date.fromisoformat(to_date)

    headers = ["Admission No.", "Student Name", "Class", "Section", "Days Present", "Attendance %", "Status"]
    rows = []
    student_ids = [s.id for s in students]
    att_map = {sid: [0, 0, 0] for sid in student_ids}
    if student_ids:
        aq = db.session.query(Attendance.student_id, Attendance.status).filter(Attendance.student_id.in_(student_ids))
        if subject_id:
            aq = aq.filter(Attendance.subject_id == subject_id)
        if start_d:
            aq = aq.filter(Attendance.attendance_date >= start_d)
        if end_d:
            aq = aq.filter(Attendance.attendance_date <= end_d)
        for sid, att_status in aq.all():
            counts = att_map[sid]
            counts[0] += 1
            if att_status in ("Present", "Late"):
                counts[1] += 1
            if att_status == "Late":
                counts[2] += 1

    for s in students:
        held, present, late_cnt = att_map[s.id]
        pct = round((present / held) * 100, 1) if held > 0 else 0.0
        status_txt = "Good Standing" if pct >= 75 else "Low Attendance"
        if period == "Low Attendance (<75%)" and pct >= 75:
            continue
        detail = f"{present} / {held}" + (f" ({late_cnt} late)" if late_cnt else "")
        rows.append([
            s.admission_number or s.register_number,
            s.full_name,
            s.year,
            s.section,
            detail,
            f"{pct}%",
            status_txt,
        ])

    return {
        "title": f"{SCHOOL_NAME} — {period} Attendance Report",
        "filename": "sri-swamy-attendance-report.csv",
        "headers": headers,
        "rows": rows,
    }


def _extract_report_params():
    category = (request.args.get("category") or "attendance").strip()
    period = (request.args.get("period") or "Monthly").strip()
    class_name = (request.args.get("class_name") or request.args.get("year") or "All").strip()
    section = (request.args.get("section") or "All").strip()
    academic_year = (request.args.get("academic_year") or request.args.get("batch") or "All").strip()
    exam_name = (request.args.get("exam_name") or "All").strip()
    subject_id = request.args.get("subject_id", type=int)
    status_filter = (request.args.get("status") or "Active").strip()
    q = (request.args.get("q") or "").strip()
    from_date = (request.args.get("from_date") or "").strip()
    to_date = (request.args.get("to_date") or "").strip()
    return _build_report_payload(
        category, period, class_name, section, academic_year, exam_name, subject_id, status_filter, q, from_date, to_date
    )


@admin_ops_bp.get("/reports/")
@admin_required
def get_report():
    return jsonify(_extract_report_params()), 200


@admin_ops_bp.get("/reports/export")
@admin_required
def export_report_csv():
    report = _extract_report_params()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(report["headers"])
    writer.writerows(report["rows"])

    return Response(
        buf.getvalue(),
        mimetype="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{report["filename"]}"'},
    )


@admin_ops_bp.get("/settings/")
@admin_required
def get_settings():
    pin_row = db.session.get(SystemSetting, "require_student_pin")
    thresh_row = db.session.get(SystemSetting, "low_attendance_threshold")
    return jsonify({
        "admin": g.current_admin.to_dict(),
        "system": {
            "require_student_pin": (pin_row.value.lower() == "true") if pin_row else False,
            "low_attendance_threshold": int(thresh_row.value) if thresh_row else 75,
        },
        "school_config": get_school_config_dict(),
    }), 200


def _save_json_setting(key: str, data):
    row = db.session.get(SystemSetting, key) or SystemSetting(key=key, value="[]")
    row.value = json.dumps(data)
    db.session.add(row)


@admin_ops_bp.put("/settings/")
@admin_ops_bp.patch("/settings/")
@admin_required
def update_settings():
    payload = request.get_json(silent=True) or {}
    admin = g.current_admin

    if "full_name" in payload and str(payload["full_name"]).strip():
        admin.full_name = str(payload["full_name"]).strip()
    if "two_factor_enabled" in payload:
        admin.two_factor_enabled = bool(payload["two_factor_enabled"])
    if "low_attendance_alerts" in payload:
        admin.low_attendance_alerts = bool(payload["low_attendance_alerts"])
    if "qr_regeneration_logs" in payload:
        admin.qr_regeneration_logs = bool(payload["qr_regeneration_logs"])

    if "require_student_pin" in payload:
        row = db.session.get(SystemSetting, "require_student_pin") or SystemSetting(key="require_student_pin", value="false")
        row.value = "true" if payload["require_student_pin"] else "false"
        db.session.add(row)

    if "low_attendance_threshold" in payload:
        val = max(1, min(100, int(payload["low_attendance_threshold"])))
        row = db.session.get(SystemSetting, "low_attendance_threshold") or SystemSetting(key="low_attendance_threshold", value="75")
        row.value = str(val)
        db.session.add(row)

    if "school_classes" in payload and isinstance(payload["school_classes"], list):
        classes = [str(c).strip() for c in payload["school_classes"] if str(c).strip()]
        if classes:
            _save_json_setting("school_classes", classes)

    if "school_sections" in payload and isinstance(payload["school_sections"], list):
        sections = [str(s).strip() for s in payload["school_sections"] if str(s).strip()]
        if sections:
            _save_json_setting("school_sections", sections)

    if "academic_years" in payload and isinstance(payload["academic_years"], list):
        years = [str(y).strip() for y in payload["academic_years"] if str(y).strip()]
        if years:
            _save_json_setting("academic_years", years)

    if "grading_rules" in payload and isinstance(payload["grading_rules"], list):
        rules = []
        for r in payload["grading_rules"]:
            if isinstance(r, dict) and "min_pct" in r and "grade" in r:
                rules.append({
                    "min_pct": float(r["min_pct"]),
                    "grade": str(r["grade"]).strip(),
                    "status": str(r.get("status") or ("Needs Improvement" if float(r["min_pct"]) < 35 else "Pass")).strip(),
                })
        if rules:
            rules.sort(key=lambda x: x["min_pct"], reverse=True)
            _save_json_setting("grading_rules", rules)

    log_audit("Settings Updated", "Settings", record_id=admin.id, details="Updated administrator and school configuration settings")
    db.session.commit()
    return jsonify({
        "admin": admin.to_dict(),
        "school_config": get_school_config_dict(),
        "message": "School & administrator settings saved.",
    }), 200


@admin_ops_bp.get("/uploads/<path:filename>")
def serve_upload(filename):
    return jsonify({
        "error": "Filesystem upload storage is disabled; student photos are served from /api/students/<id>/photo.",
        "code": "NOT_FOUND",
    }), 404
