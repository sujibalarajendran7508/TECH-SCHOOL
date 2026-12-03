"""Idempotent database seed for initial admin, subjects, students, QR codes, attendance, marks, assignments, and announcements."""

import os
from datetime import date, datetime, timedelta, timezone

from werkzeug.security import generate_password_hash

from .extensions import db
from .models import (
    Admin,
    Announcement,
    Assignment,
    Attendance,
    AuditLog,
    Marks,
    Student,
    StudentAssignmentRecord,
    Subject,
    SystemSetting,
)
from .services.qr_service import issue_qr_for_student

ANANYA_PHOTO = "https://lh3.googleusercontent.com/aida/ALJJyrC170bdUtMUyTzbCmlqoaiqcxZt1BzltzPL1sWT7QEqSt2aqFbPB57spMoNBDGgCnxBKeQ4IwJmYWqVw7iOBzD7UR-AZkym_CjM5AvLTCBDNRaveIt0M82C4n9ssnM_fsKlvMf_R2ANuuMjUKbOqRawGUeLqt4SfsFwrtu3beccvPc9Rm9prkxf__-7rlTlgczhgspVfd4xZ04NJXgb0tGyqOpds1bIHl45wnDpt5Xmga9aviHMwsWE"
ROHAN_PHOTO = "https://lh3.googleusercontent.com/aida/ALJJyrBrHP325USdq8vF2LmbBn6IKPGaTcUi1nCQeJtS1E5l2R4uNgfM9o4LoyRmVxIqKlVpFHRZMj9JAR89n1DqxmbpMR3oirewsSygRXfZIJSFfXQLk-HG9vk3O6ijjyk_lZY0GtyxjI1hKGZ9rXwTBlESER-GRRZiTNGhYRKIV3ubSyigGlI2e2niYhHK5bVB4Xig4giuwxJORcPxKhzDgECW4f3k5VaqIAetNKnjnY0cz6I7P5_UIQ"
PRIYA_PHOTO = "https://lh3.googleusercontent.com/aida/ALJJyrDGLwiBbveJ1kIRLaUn6RhGf2YFyfoepnYZQKP6LhieVvJjjU_5BWSqJpS001bHYcPBXPX7BZktOxCc1AKL5kqaeoXPL7OmBwDvtysP_ej54uRIj5A1QG36ViIZJoYz0QQ6RbxwHXU2-gftK5W8NycFlGZx-ooi9FugheWFDRI0GTLqk2slGInULq4lJB_3WfkKORWGuz9nYf67vRh5Sdm3pm_to2TDeGAtUjed_Fw5hKTkIbe9"


def seed_database():
    """Populate initial institutional data if tables are empty."""
    # 1. Admin account (configured via env vars; dev fallback only when not production)
    admin_email = os.environ.get("ADMIN_EMAIL", "principal@northbridge.edu")
    admin_user = os.environ.get("ADMIN_USERNAME", "principal")
    admin_pw = os.environ.get("ADMIN_PASSWORD", "Northbridge@2026")
    admin_name = os.environ.get("ADMIN_FULL_NAME", "Dr. Rajesh Menon")

    admin = Admin.query.filter_by(email=admin_email).first()
    if not admin:
        admin = Admin(
            full_name=admin_name,
            email=admin_email,
            username=admin_user,
            password_hash=generate_password_hash(admin_pw),
            role="School Principal (Super Admin)",
            account_status="Active",
        )
        db.session.add(admin)
        db.session.flush()

    # 2. System Settings
    defaults = {
        "require_student_pin": "false",
        "low_attendance_threshold": "75",
        "session_timeout_minutes": "120",
        "institution_name": "Northbridge School",
    }
    for k, v in defaults.items():
        if not db.session.get(SystemSetting, k):
            db.session.add(SystemSetting(key=k, value=v))

    # 3. Subjects
    if Subject.query.count() == 0:
        subjects = [
            Subject(subject_name="Mathematics", subject_code="MATH-101", department="Science", semester="Term 2", maximum_marks=100),
            Subject(subject_name="Physics & Lab", subject_code="PHYS-102", department="Science", semester="Term 2", maximum_marks=100),
            Subject(subject_name="Chemistry", subject_code="CHEM-103", department="Science", semester="Term 2", maximum_marks=100),
            Subject(subject_name="Computer Applications", subject_code="COMP-104", department="Computer Science", semester="Term 2", maximum_marks=100),
            Subject(subject_name="English Literature", subject_code="ENGL-105", department="Humanities", semester="Term 2", maximum_marks=100),
        ]
        db.session.add_all(subjects)
        db.session.flush()

    subjects_by_code = {s.subject_code: s for s in Subject.query.all()}

    # 4. Students
    if Student.query.count() == 0:
        demo_pin = os.environ.get("DEFAULT_DEMO_STUDENT_PIN", "2026")
        pin_hash = generate_password_hash(demo_pin)
        students = [
            Student(
                full_name="Ananya Krishnan",
                register_number="NPS-10A-042",
                date_of_birth="2011-05-14",
                gender="Female",
                profile_photo=ANANYA_PHOTO,
                email="ananya.k@northbridge.edu",
                contact_number="+91 98450 21490",
                address="42 Maplewood Avenue, Indiranagar",
                guardian_name="Suresh Krishnan",
                guardian_contact="+91 98450 11223",
                department="Science",
                course="High School",
                year="Grade 10",
                semester="Term 2",
                section="Section A",
                batch="2026–27",
                student_status="Active",
                access_pin_hash=pin_hash,
            ),
            Student(
                full_name="Rohan Deshmukh",
                register_number="NPS-09B-118",
                date_of_birth="2012-09-21",
                gender="Male",
                profile_photo=ROHAN_PHOTO,
                email="rohan.d@northbridge.edu",
                contact_number="+91 98451 33402",
                address="18 Cedar Park Road, Koramangala",
                guardian_name="Vikram Deshmukh",
                guardian_contact="+91 98451 88910",
                department="General",
                course="High School",
                year="Grade 9",
                semester="Term 2",
                section="Section B",
                batch="2026–27",
                student_status="Active",
                access_pin_hash=pin_hash,
            ),
            Student(
                full_name="Priya Nair",
                register_number="NPS-12A-019",
                date_of_birth="2009-02-08",
                gender="Female",
                profile_photo=PRIYA_PHOTO,
                email="priya.n@northbridge.edu",
                contact_number="+91 98452 77319",
                address="7 Lakeside Residency, Jayanagar",
                guardian_name="Meera Nair",
                guardian_contact="+91 98452 44011",
                department="Science",
                course="Senior Secondary",
                year="Grade 12",
                semester="Term 2",
                section="Section A",
                batch="2026–27",
                student_status="Active",
                access_pin_hash=pin_hash,
            ),
        ]
        db.session.add_all(students)
        db.session.flush()

        # Issue QR codes for Ananya and Priya; leave Rohan pending so batch generation is immediately demonstrable
        issue_qr_for_student(students[0], force_regenerate=False)
        issue_qr_for_student(students[2], force_regenerate=False)

    students_by_reg = {s.register_number: s for s in Student.query.all()}
    ananya = students_by_reg.get("NPS-10A-042")
    rohan = students_by_reg.get("NPS-09B-118")
    priya = students_by_reg.get("NPS-12A-019")

    # 5. Attendance records (realistic multi-day history)
    if Attendance.query.count() == 0 and ananya and rohan and priya:
        today = date.today()
        sub_math = subjects_by_code["MATH-101"]
        sub_phys = subjects_by_code["PHYS-102"]
        sub_chem = subjects_by_code["CHEM-103"]
        sub_comp = subjects_by_code["COMP-104"]
        sub_eng = subjects_by_code["ENGL-105"]

        att_rows = []
        # Ananya: strong attendance (~88%) across subjects
        for offset in range(1, 9):
            d = today - timedelta(days=offset)
            att_rows.append(Attendance(student_id=ananya.id, subject_id=sub_math.id, attendance_date=d, attendance_time="08:44 AM", status="Present", recorded_by=admin.id))
            att_rows.append(Attendance(student_id=ananya.id, subject_id=sub_phys.id, attendance_date=d, attendance_time="09:40 AM", status="Present" if offset != 4 else "Absent", recorded_by=admin.id))
            att_rows.append(Attendance(student_id=ananya.id, subject_id=sub_chem.id, attendance_date=d, attendance_time="10:45 AM", status="Present" if offset not in (2, 6) else "Absent", recorded_by=admin.id))
            att_rows.append(Attendance(student_id=ananya.id, subject_id=sub_comp.id, attendance_date=d, attendance_time="11:45 AM", status="Present", recorded_by=admin.id))
            att_rows.append(Attendance(student_id=ananya.id, subject_id=sub_eng.id, attendance_date=d, attendance_time="01:30 PM", status="Present" if offset <= 5 else "Absent", recorded_by=admin.id))

        # Rohan: low attendance (< 75% alert demonstration)
        for offset in range(1, 7):
            d = today - timedelta(days=offset)
            att_rows.append(Attendance(student_id=rohan.id, subject_id=sub_math.id, attendance_date=d, attendance_time="08:50 AM", status="Present" if offset <= 4 else "Absent", recorded_by=admin.id))
            att_rows.append(Attendance(student_id=rohan.id, subject_id=sub_eng.id, attendance_date=d, attendance_time="01:30 PM", status="Absent" if offset > 3 else "Present", recorded_by=admin.id))

        # Priya: high attendance
        for offset in range(1, 7):
            d = today - timedelta(days=offset)
            att_rows.append(Attendance(student_id=priya.id, subject_id=sub_math.id, attendance_date=d, attendance_time="08:40 AM", status="Present", recorded_by=admin.id))
            att_rows.append(Attendance(student_id=priya.id, subject_id=sub_comp.id, attendance_date=d, attendance_time="11:40 AM", status="Present", recorded_by=admin.id))

        db.session.add_all(att_rows)

    # 6. Marks records
    if Marks.query.count() == 0 and ananya and rohan and priya:
        marks_rows = [
            Marks(student_id=ananya.id, subject_id=subjects_by_code["MATH-101"].id, internal_marks=68, assignment_marks=23, total_marks=91, maximum_marks=100, grade="A+", semester="Term 2", updated_by=admin.id),
            Marks(student_id=ananya.id, subject_id=subjects_by_code["PHYS-102"].id, internal_marks=63, assignment_marks=22, total_marks=85, maximum_marks=100, grade="A", semester="Term 2", updated_by=admin.id),
            Marks(student_id=ananya.id, subject_id=subjects_by_code["CHEM-103"].id, internal_marks=58, assignment_marks=20, total_marks=78, maximum_marks=100, grade="B+", semester="Term 2", updated_by=admin.id),
            Marks(student_id=ananya.id, subject_id=subjects_by_code["COMP-104"].id, internal_marks=69, assignment_marks=24, total_marks=93, maximum_marks=100, grade="A+", semester="Term 2", updated_by=admin.id),
            Marks(student_id=ananya.id, subject_id=subjects_by_code["ENGL-105"].id, internal_marks=55, assignment_marks=21, total_marks=76, maximum_marks=100, grade="B+", semester="Term 2", updated_by=admin.id),
            Marks(student_id=rohan.id, subject_id=subjects_by_code["MATH-101"].id, internal_marks=56, assignment_marks=19, total_marks=75, maximum_marks=100, grade="B+", semester="Term 2", updated_by=admin.id),
            Marks(student_id=priya.id, subject_id=subjects_by_code["COMP-104"].id, internal_marks=72, assignment_marks=24, total_marks=96, maximum_marks=100, grade="A+", semester="Term 2", updated_by=admin.id),
        ]
        db.session.add_all(marks_rows)

    # 7. Assignments & Student Assignment Records
    if Assignment.query.count() == 0 and ananya and rohan and priya:
        today = date.today()
        a1 = Assignment(subject_id=subjects_by_code["MATH-101"].id, title="Quadratic Equations Problem Set", description="Solve exercises 4.1 to 4.4.", due_date=today - timedelta(days=5), maximum_marks=25)
        a2 = Assignment(subject_id=subjects_by_code["PHYS-102"].id, title="Optics Refraction Lab Record", description="Submit prism refraction readings and ray diagram.", due_date=today - timedelta(days=9), maximum_marks=25)
        a3 = Assignment(subject_id=subjects_by_code["CHEM-103"].id, title="Periodic Table & Bonding Worksheet", description="Complete covalent and ionic bonding exercises.", due_date=today + timedelta(days=3), maximum_marks=25)
        a4 = Assignment(subject_id=subjects_by_code["ENGL-105"].id, title="Essay: Modern Poetry Analysis", description="1,000-word critical appreciation.", due_date=today - timedelta(days=14), maximum_marks=25)
        db.session.add_all([a1, a2, a3, a4])
        db.session.flush()

        now = datetime.now(timezone.utc).replace(tzinfo=None)
        db.session.add_all([
            StudentAssignmentRecord(student_id=ananya.id, assignment_id=a1.id, submission_status="Completed", marks_obtained=23, submission_date=now - timedelta(days=8)),
            StudentAssignmentRecord(student_id=ananya.id, assignment_id=a2.id, submission_status="Completed", marks_obtained=22, submission_date=now - timedelta(days=12)),
            StudentAssignmentRecord(student_id=ananya.id, assignment_id=a3.id, submission_status="Pending", marks_obtained=None, submission_date=None),
            StudentAssignmentRecord(student_id=ananya.id, assignment_id=a4.id, submission_status="Late", marks_obtained=18, submission_date=now - timedelta(days=17)),
            StudentAssignmentRecord(student_id=rohan.id, assignment_id=a1.id, submission_status="Completed", marks_obtained=19, submission_date=now - timedelta(days=6)),
            StudentAssignmentRecord(student_id=rohan.id, assignment_id=a3.id, submission_status="Pending", marks_obtained=None, submission_date=None),
            StudentAssignmentRecord(student_id=priya.id, assignment_id=a1.id, submission_status="Completed", marks_obtained=24, submission_date=now - timedelta(days=7)),
        ])

    # 8. Announcements
    if Announcement.query.count() == 0:
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        db.session.add_all([
            Announcement(
                title="Term 2 Final Examination Timetable Released",
                description="Term 2 examinations for Grades 9–12 begin on 15 Dec 2026. Students must carry their QR-enabled School ID Card to every exam hall.",
                category="Examination Schedule",
                priority="Important",
                published_date=now,
                created_by=admin.id,
                status="Published",
            ),
            Announcement(
                title="Chemistry Worksheet Submission Reminder",
                description="All Grade 10 Section A students must submit the Periodic Table & Bonding Worksheet to Ms. Rao before 05 Dec 2026.",
                category="Assignment Deadline",
                priority="Normal",
                published_date=now - timedelta(days=2),
                created_by=admin.id,
                status="Published",
            ),
            Announcement(
                title="Annual Science & Robotics Exhibition",
                description="Northbridge School hosts the Annual Science Exhibition on 12 Dec 2026 in the Main Auditorium. Parents are welcome from 10:00 AM.",
                category="School Event",
                priority="Normal",
                published_date=now - timedelta(days=4),
                created_by=admin.id,
                status="Published",
            ),
            Announcement(
                title="75% Minimum Attendance Requirement",
                description="Students with subject attendance below 75% must meet their class teacher with a parent note before 10 Dec 2026.",
                category="Attendance Notice",
                priority="Important",
                published_date=now - timedelta(days=7),
                created_by=admin.id,
                status="Published",
            ),
        ])

    # 9. Initial Audit Logs
    if AuditLog.query.count() == 0 and ananya:
        db.session.add_all([
            AuditLog(admin_id=admin.id, action="QR Generated", module="QR", record_id=ananya.register_number, details=f"Unique QR generated for {ananya.full_name} ({ananya.register_number})"),
            AuditLog(admin_id=admin.id, action="Attendance Updated", module="Attendance", record_id="MATH-101", details="Attendance updated for Grade 10-A Mathematics"),
            AuditLog(admin_id=admin.id, action="Marks Updated", module="Marks", record_id=ananya.register_number, details="Unit test marks updated for Grade 10 Section A"),
        ])

    db.session.commit()
