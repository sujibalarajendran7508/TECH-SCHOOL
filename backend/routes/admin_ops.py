"""Admin Dashboard, Notifications, Reports & CSV Export, Settings, and File Upload serving."""

import csv
import io
from datetime import date, timedelta
from pathlib import Path

from flask import Blueprint, Response, current_app, g, jsonify, request, send_from_directory
from sqlalchemy import func

from ..extensions import db
from ..models import (
    Attendance,
    AuditLog,
    Marks,
    Student,
    StudentAssignmentRecord,
    Subject,
    SystemSetting,
)
from ..services.security import admin_required, log_audit

admin_ops_bp = Blueprint("admin_ops", __name__, url_prefix="/api")


@admin_ops_bp.get("/admin/dashboard")
@admin_required
def get_dashboard():
    total_students = Student.query.count()
    active_students = Student.query.filter_by(student_status="Active").count()

    today = date.today()
    today_rows = Attendance.query.filter_by(attendance_date=today).all()
    if today_rows:
        today_pct = round(sum(1 for r in today_rows if r.status == "Present") / len(today_rows) * 100, 1)
    else:
        # Fallback to latest recorded date in DB if today has no scans yet
        latest_date = db.session.query(func.max(Attendance.attendance_date)).scalar()
        if latest_date:
            l_rows = Attendance.query.filter_by(attendance_date=latest_date).all()
            today_pct = round(sum(1 for r in l_rows if r.status == "Present") / len(l_rows) * 100, 1) if l_rows else 0.0
        else:
            today_pct = 0.0

    all_att = Attendance.query.all()
    avg_att = round(sum(1 for r in all_att if r.status == "Present") / len(all_att) * 100, 1) if all_att else 0.0

    pending_assignments = StudentAssignmentRecord.query.filter_by(submission_status="Pending").count()
    dept_count = db.session.query(func.count(func.distinct(Student.department))).filter(Student.student_status == "Active").scalar() or 0

    # 1. Attendance Overview (5 most recent active dates or weekdays)
    recent_dates = [today - timedelta(days=i) for i in range(4, -1, -1)]
    att_overview = []
    for d in recent_dates:
        rows = Attendance.query.filter_by(attendance_date=d).all()
        pct = round(sum(1 for r in rows if r.status == "Present") / len(rows) * 100) if rows else 0
        att_overview.append({"label": d.strftime("%a"), "date": d.isoformat(), "percentage": pct})

    # 2. Department-wise Distribution
    dept_rows = (
        db.session.query(Student.department, func.count(Student.id))
        .filter(Student.student_status == "Active")
        .group_by(Student.department)
        .all()
    )
    dept_distribution = [
        {
            "department": dept,
            "count": count,
            "percentage": round((count / active_students) * 100) if active_students else 0,
        }
        for dept, count in dept_rows
    ]

    # 3. Academic Performance summary by subject
    perf_rows = (
        db.session.query(Subject.subject_name, func.avg(Marks.total_marks / Marks.maximum_marks * 100))
        .join(Marks, Marks.subject_id == Subject.id)
        .group_by(Subject.subject_name)
        .all()
    )
    academic_performance = [
        {"subject": sub_name, "average_pct": round(avg_val, 1)} for sub_name, avg_val in perf_rows
    ]

    # 4. Recent Activity from AuditLog
    recent_activity = [
        log.to_dict() for log in AuditLog.query.order_by(AuditLog.timestamp.desc()).limit(6).all()
    ]

    return jsonify({
        "kpis": {
            "total_students": total_students,
            "active_students": active_students,
            "todays_attendance_pct": today_pct,
            "average_attendance_pct": avg_att,
            "pending_assignments": pending_assignments,
            "departments_count": dept_count,
        },
        "attendance_overview": att_overview,
        "department_distribution": dept_distribution,
        "academic_performance": academic_performance,
        "recent_activity": recent_activity,
    }), 200


@admin_ops_bp.get("/admin/notifications")
@admin_required
def get_notifications():
    threshold_row = db.session.get(SystemSetting, "low_attendance_threshold")
    threshold = float(threshold_row.value) if threshold_row else 75.0

    notifications = []
    # Check low attendance students from DB
    for st in Student.query.filter_by(student_status="Active").all():
        rows = Attendance.query.filter_by(student_id=st.id).all()
        if rows:
            pct = round(sum(1 for r in rows if r.status == "Present") / len(rows) * 100, 1)
            if pct < threshold:
                notifications.append({
                    "id": f"low-{st.id}",
                    "title": "Low Attendance Detected",
                    "desc": f"{st.full_name} ({st.register_number}) is at {pct}% attendance.",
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
        elif log.module == "Marks":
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


def _build_report_payload(category: str, period: str, department: str, subject_id: int | None, q: str, from_date: str, to_date: str):
    students_q = Student.query.filter_by(student_status="Active")
    if department and department not in ("All", "All Classes", "All Departments"):
        students_q = students_q.filter(Student.department == department)
    if q:
        like = f"%{q}%"
        students_q = students_q.filter((Student.full_name.ilike(like)) | (Student.register_number.ilike(like)))
    students = students_q.order_by(Student.full_name.asc()).all()

    if category == "student":
        headers = ["Register No.", "Student Name", "Department", "Year / Section", "QR Status", "Status"]
        rows = []
        for s in students:
            d = s.to_dict(include_qr=True)
            rows.append([s.register_number, s.full_name, s.department, f"{s.year} — {s.section}", d["qr_status"], s.student_status])
        return {
            "title": "Student Roster Report",
            "filename": "northbridge-student-report.csv",
            "headers": headers,
            "rows": rows,
        }

    if category == "academic":
        headers = ["Register No.", "Student Name", "Subject", "Semester", "Total Marks", "Grade"]
        mq = Marks.query.join(Student).join(Subject)
        if department and department not in ("All", "All Classes", "All Departments"):
            mq = mq.filter(Student.department == department)
        if subject_id:
            mq = mq.filter(Marks.subject_id == subject_id)
        if q:
            like = f"%{q}%"
            mq = mq.filter((Student.full_name.ilike(like)) | (Student.register_number.ilike(like)))
        marks_rows = mq.order_by(Student.full_name.asc()).all()
        rows = [
            [
                m.student.register_number,
                m.student.full_name,
                m.subject.subject_name,
                m.semester,
                f"{int(m.total_marks) if m.total_marks.is_integer() else m.total_marks} / {int(m.maximum_marks)}",
                m.grade,
            ]
            for m in marks_rows
        ]
        return {
            "title": "Academic Performance Report",
            "filename": "northbridge-academic-report.csv",
            "headers": headers,
            "rows": rows,
        }

    # Attendance report (daily / weekly / monthly / low attendance / subject-wise)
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

    headers = ["Register No.", "Student Name", "Days Present", "Attendance %", "Status"]
    rows = []
    for s in students:
        aq = Attendance.query.filter_by(student_id=s.id)
        if subject_id:
            aq = aq.filter_by(subject_id=subject_id)
        if start_d:
            aq = aq.filter(Attendance.attendance_date >= start_d)
        if end_d:
            aq = aq.filter(Attendance.attendance_date <= end_d)
        att_list = aq.all()
        held = len(att_list)
        present = sum(1 for a in att_list if a.status == "Present")
        pct = round((present / held) * 100, 1) if held > 0 else 0.0
        status_txt = "Good Standing" if pct >= 75 else "Low Attendance"
        if period == "Low Attendance (<75%)" and pct >= 75:
            continue
        rows.append([s.register_number, s.full_name, f"{present} / {held}", f"{pct}%", status_txt])

    return {
        "title": f"{period} Attendance Report",
        "filename": "northbridge-attendance-report.csv",
        "headers": headers,
        "rows": rows,
    }


@admin_ops_bp.get("/reports/")
@admin_required
def get_report():
    category = (request.args.get("category") or "attendance").strip()
    period = (request.args.get("period") or "Monthly").strip()
    department = (request.args.get("department") or "All").strip()
    subject_id = request.args.get("subject_id", type=int)
    q = (request.args.get("q") or "").strip()
    from_date = (request.args.get("from_date") or "").strip()
    to_date = (request.args.get("to_date") or "").strip()

    report = _build_report_payload(category, period, department, subject_id, q, from_date, to_date)
    return jsonify(report), 200


@admin_ops_bp.get("/reports/export")
@admin_required
def export_report_csv():
    category = (request.args.get("category") or "attendance").strip()
    period = (request.args.get("period") or "Monthly").strip()
    department = (request.args.get("department") or "All").strip()
    subject_id = request.args.get("subject_id", type=int)
    q = (request.args.get("q") or "").strip()
    from_date = (request.args.get("from_date") or "").strip()
    to_date = (request.args.get("to_date") or "").strip()

    report = _build_report_payload(category, period, department, subject_id, q, from_date, to_date)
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
    }), 200


@admin_ops_bp.put("/settings/")
@admin_ops_bp.patch("/settings/")
@admin_required
def update_settings():
    payload = request.get_json(silent=True) or {}
    admin = g.current_admin

    if "full_name" in payload and payload["full_name"].strip():
        admin.full_name = payload["full_name"].strip()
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

    log_audit("Settings Updated", "Settings", record_id=admin.id, details="Updated admin profile and system settings")
    db.session.commit()
    return jsonify({"admin": admin.to_dict(), "message": "Administrator settings saved."}), 200


@admin_ops_bp.get("/uploads/<path:filename>")
def serve_upload(filename):
    upload_dir = Path(current_app.config["UPLOAD_FOLDER"]).resolve()
    return send_from_directory(upload_dir, filename)
