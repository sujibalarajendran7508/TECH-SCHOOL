"""Idempotent database seed for initial admin, subjects, students, QR codes, attendance, marks, assignments, and announcements."""

import json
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
    Examination,
    Marks,
    Student,
    StudentAssignmentRecord,
    Subject,
    SystemSetting,
)
from .services.qr_service import issue_qr_for_student
from .services.school_config import (
    DEFAULT_ACADEMIC_YEARS,
    DEFAULT_GRADING_RULES,
    DEFAULT_SCHOOL_CLASSES,
    DEFAULT_SCHOOL_SECTIONS,
    SCHOOL_NAME,
    evaluate_marks,
)

ANANYA_PHOTO = "https://lh3.googleusercontent.com/aida/ALJJyrC170bdUtMUyTzbCmlqoaiqcxZt1BzltzPL1sWT7QEqSt2aqFbPB57spMoNBDGgCnxBKeQ4IwJmYWqVw7iOBzD7UR-AZkym_CjM5AvLTCBDNRaveIt0M82C4n9ssnM_fsKlvMf_R2ANuuMjUKbOqRawGUeLqt4SfsFwrtu3beccvPc9Rm9prkxf__-7rlTlgczhgspVfd4xZ04NJXgb0tGyqOpds1bIHl45wnDpt5Xmga9aviHMwsWE"
ROHAN_PHOTO = "https://lh3.googleusercontent.com/aida/ALJJyrBrHP325USdq8vF2LmbBn6IKPGaTcUi1nCQeJtS1E5l2R4uNgfM9o4LoyRmVxIqKlVpFHRZMj9JAR89n1DqxmbpMR3oirewsSygRXfZIJSFfXQLk-HG9vk3O6ijjyk_lZY0GtyxjI1hKGZ9rXwTBlESER-GRRZiTNGhYRKIV3ubSyigGlI2e2niYhHK5bVB4Xig4giuwxJORcPxKhzDgECW4f3k5VaqIAetNKnjnY0cz6I7P5_UIQ"
PRIYA_PHOTO = "https://lh3.googleusercontent.com/aida/ALJJyrDGLwiBbveJ1kIRLaUn6RhGf2YFyfoepnYZQKP6LhieVvJjjU_5BWSqJpS001bHYcPBXPX7BZktOxCc1AKL5kqaeoXPL7OmBwDvtysP_ej54uRIj5A1QG36ViIZJoYz0QQ6RbxwHXU2-gftK5W8NycFlGZx-ooi9FugheWFDRI0GTLqk2slGInULq4lJB_3WfkKORWGuz9nYf67vRh5Sdm3pm_to2TDeGAtUjed_Fw5hKTkIbe9"


def seed_database():
    """Populate initial institutional data if tables are empty."""
    # 1. Admin account (configured via env vars; dev fallback only for local non-PostgreSQL runs)
    admin = Admin.query.first()
    if not admin:
        using_postgres = bool(os.environ.get("DATABASE_URL", "").strip())
        admin_email = os.environ.get("ADMIN_EMAIL", "principal@northbridge.edu").strip()
        admin_user = os.environ.get("ADMIN_USERNAME", "principal").strip()
        admin_pw = os.environ.get("ADMIN_PASSWORD") or ("" if using_postgres else "Northbridge@2026")
        admin_name = os.environ.get("ADMIN_FULL_NAME", "Dr. Rajesh Menon").strip()

        if admin_pw:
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
    if not admin:
        return

    # 2. System Settings & School Structure
    defaults = {
        "require_student_pin": "false",
        "low_attendance_threshold": "75",
        "session_timeout_minutes": "120",
        "institution_name": SCHOOL_NAME,
        "school_classes": json.dumps(DEFAULT_SCHOOL_CLASSES),
        "school_sections": json.dumps(DEFAULT_SCHOOL_SECTIONS),
        "academic_years": json.dumps(DEFAULT_ACADEMIC_YEARS),
        "grading_rules": json.dumps(DEFAULT_GRADING_RULES),
    }
    for k, v in defaults.items():
        if not db.session.get(SystemSetting, k):
            db.session.add(SystemSetting(key=k, value=v))

    # 2b. Default School Examinations
    if Examination.query.count() == 0:
        yr = "2026–27"
        today = date.today()
        db.session.add_all([
            Examination(exam_name="Unit Test 1", exam_date=today - timedelta(days=90), academic_year=yr, target_class="All Classes"),
            Examination(exam_name="Unit Test 2", exam_date=today - timedelta(days=50), academic_year=yr, target_class="All Classes"),
            Examination(exam_name="Quarterly Examination", exam_date=today - timedelta(days=35), academic_year=yr, target_class="All Classes"),
            Examination(exam_name="Half-Yearly Examination", exam_date=today - timedelta(days=10), academic_year=yr, target_class="All Classes"),
            Examination(exam_name="Unit Test 3", exam_date=today + timedelta(days=20), academic_year=yr, target_class="All Classes"),
            Examination(exam_name="Annual Examination", exam_date=today + timedelta(days=60), academic_year=yr, target_class="All Classes"),
        ])
        db.session.flush()

    # 3. Subjects
    if Subject.query.count() == 0:
        subjects = [
            Subject(subject_name="Mathematics", subject_code="MATH-101", department="General School", semester="2026–27", target_class="All Classes", maximum_marks=100),
            Subject(subject_name="Science", subject_code="SCI-102", department="General School", semester="2026–27", target_class="All Classes", maximum_marks=100),
            Subject(subject_name="Social Studies", subject_code="SOC-103", department="General School", semester="2026–27", target_class="All Classes", maximum_marks=100),
            Subject(subject_name="Computer Science", subject_code="COMP-104", department="General School", semester="2026–27", target_class="All Classes", maximum_marks=100),
            Subject(subject_name="English", subject_code="ENGL-105", department="General School", semester="2026–27", target_class="All Classes", maximum_marks=100),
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
                blood_group="O+",
                profile_photo=ANANYA_PHOTO,
                email="ananya.k@northbridge.edu",
                contact_number="+91 98450 21490",
                address="42 Maplewood Avenue, Indiranagar",
                guardian_name="Suresh Krishnan",
                guardian_relationship="Father",
                guardian_contact="+91 98450 11223",
                guardian_email="suresh.k@example.com",
                guardian_address="42 Maplewood Avenue, Indiranagar",
                department="General School",
                course="School Education",
                year="Class 10",
                semester="2026–27",
                section="Section A",
                batch="2026–27",
                class_teacher="Mrs. Kavitha Subramanian",
                admission_date="2024-06-03",
                admission_number="ADM-2024-0102",
                student_status="Active",
                access_pin_hash=pin_hash,
            ),
            Student(
                full_name="Rohan Deshmukh",
                register_number="NPS-09B-118",
                date_of_birth="2012-09-21",
                gender="Male",
                blood_group="B+",
                profile_photo=ROHAN_PHOTO,
                email="rohan.d@northbridge.edu",
                contact_number="+91 98451 33402",
                address="18 Cedar Park Road, Koramangala",
                guardian_name="Vikram Deshmukh",
                guardian_relationship="Father",
                guardian_contact="+91 98451 88910",
                guardian_email="vikram.d@example.com",
                guardian_address="18 Cedar Park Road, Koramangala",
                department="General School",
                course="School Education",
                year="Class 9",
                semester="2026–27",
                section="Section B",
                batch="2026–27",
                class_teacher="Mr. Arvind Raghavan",
                admission_date="2025-06-02",
                admission_number="ADM-2025-0218",
                student_status="Active",
                access_pin_hash=pin_hash,
            ),
            Student(
                full_name="Priya Nair",
                register_number="NPS-12A-019",
                date_of_birth="2009-02-08",
                gender="Female",
                blood_group="A+",
                profile_photo=PRIYA_PHOTO,
                email="priya.n@northbridge.edu",
                contact_number="+91 98452 77319",
                address="7 Lakeside Residency, Jayanagar",
                guardian_name="Meera Nair",
                guardian_relationship="Mother",
                guardian_contact="+91 98452 44011",
                guardian_email="meera.n@example.com",
                guardian_address="7 Lakeside Residency, Jayanagar",
                department="General School",
                course="School Education",
                year="Class 12",
                semester="2026–27",
                section="Section A",
                batch="2026–27",
                class_teacher="Mr. Senthil Kumar",
                admission_date="2022-06-06",
                admission_number="ADM-2022-0019",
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
        sub_math = subjects_by_code.get("MATH-101")
        sub_sci = subjects_by_code.get("SCI-102") or subjects_by_code.get("PHYS-102")
        sub_soc = subjects_by_code.get("SOC-103") or subjects_by_code.get("CHEM-103")
        sub_comp = subjects_by_code.get("COMP-104")
        sub_eng = subjects_by_code.get("ENGL-105")

        att_rows = []
        # Ananya: strong attendance (~88%) across subjects
        for offset in range(1, 9):
            d = today - timedelta(days=offset)
            att_rows.append(Attendance(student_id=ananya.id, subject_id=sub_math.id, attendance_date=d, attendance_time="08:44 AM", status="Present", recorded_by=admin.id))
            att_rows.append(Attendance(student_id=ananya.id, subject_id=sub_sci.id, attendance_date=d, attendance_time="09:40 AM", status="Present" if offset != 4 else "Absent", recorded_by=admin.id))
            att_rows.append(Attendance(student_id=ananya.id, subject_id=sub_soc.id, attendance_date=d, attendance_time="10:45 AM", status="Present" if offset not in (2, 6) else "Absent", recorded_by=admin.id))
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

    # 6. Examination Marks records
    if Marks.query.count() == 0 and ananya and rohan and priya:
        sub_math = subjects_by_code.get("MATH-101")
        sub_sci = subjects_by_code.get("SCI-102") or subjects_by_code.get("PHYS-102")
        sub_soc = subjects_by_code.get("SOC-103") or subjects_by_code.get("CHEM-103")
        sub_comp = subjects_by_code.get("COMP-104")
        sub_eng = subjects_by_code.get("ENGL-105")
        half_yearly = Examination.query.filter_by(exam_name="Half-Yearly Examination").first()
        exam_id = half_yearly.id if half_yearly else None
        exam_nm = half_yearly.exam_name if half_yearly else "Half-Yearly Examination"

        marks_data = [
            (ananya.id, sub_math.id, 68, 23, 91, 100),
            (ananya.id, sub_sci.id, 63, 22, 85, 100),
            (ananya.id, sub_soc.id, 58, 20, 78, 100),
            (ananya.id, sub_comp.id, 69, 24, 93, 100),
            (ananya.id, sub_eng.id, 55, 21, 76, 100),
            (rohan.id, sub_math.id, 56, 19, 75, 100),
            (priya.id, sub_comp.id, 72, 24, 96, 100),
        ]
        marks_rows = []
        for st_id, s_id, intern, assign, tot, mx in marks_data:
            pct, grade, res_status = evaluate_marks(tot, mx)
            marks_rows.append(
                Marks(
                    student_id=st_id,
                    subject_id=s_id,
                    examination_id=exam_id,
                    exam_name=exam_nm,
                    internal_marks=intern,
                    assignment_marks=assign,
                    total_marks=tot,
                    maximum_marks=mx,
                    percentage=pct,
                    grade=grade,
                    result_status=res_status,
                    semester="2026–27",
                    updated_by=admin.id,
                )
            )
        db.session.add_all(marks_rows)

    # 7. Homework & Classwork Assignments + Student Submission Records
    if Assignment.query.count() == 0 and ananya and rohan and priya:
        today = date.today()
        sub_math = subjects_by_code.get("MATH-101")
        sub_sci = subjects_by_code.get("SCI-102") or subjects_by_code.get("PHYS-102")
        sub_soc = subjects_by_code.get("SOC-103") or subjects_by_code.get("CHEM-103")
        sub_eng = subjects_by_code.get("ENGL-105")
        a1 = Assignment(subject_id=sub_math.id, title="Quadratic Equations Practice Sheet", description="Solve exercises 4.1 to 4.4.", work_type="Homework", target_class="Class 10", target_section="Section A", issue_date=today - timedelta(days=10), due_date=today - timedelta(days=5), maximum_marks=25)
        a2 = Assignment(subject_id=sub_sci.id, title="Light & Optics Lab Notebook", description="Record prism refraction readings and ray diagram.", work_type="Classwork", target_class="Class 10", target_section="Section A", issue_date=today - timedelta(days=14), due_date=today - timedelta(days=9), maximum_marks=25)
        a3 = Assignment(subject_id=sub_soc.id, title="Indian Constitution & Civics Worksheet", description="Complete short-answer questions from Chapter 3.", work_type="Homework", target_class="All Classes", target_section="All Sections", issue_date=today - timedelta(days=2), due_date=today + timedelta(days=3), maximum_marks=25)
        a4 = Assignment(subject_id=sub_eng.id, title="Composition: Modern Poetry Appreciation", description="800-word analytical essay.", work_type="Homework", target_class="Class 10", target_section="Section A", issue_date=today - timedelta(days=18), due_date=today - timedelta(days=14), maximum_marks=25)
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

    # 8. School Announcements
    if Announcement.query.count() == 0:
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        db.session.add_all([
            Announcement(
                title="Half-Yearly Examination Timetable Released",
                description="Half-Yearly Examinations for Classes 1–12 begin on 15 Dec 2026 at SRI SWAMY INTERNATIONAL SCHOOL. Students must carry their QR School ID Card to every exam hall.",
                category="Examination Notification",
                priority="Important",
                target_class="All Students",
                target_section="All Sections",
                published_date=now,
                created_by=admin.id,
                status="Published",
            ),
            Announcement(
                title="Class 10 Science Homework Submission Reminder",
                description="All Class 10 Section A students must submit their Science homework notebook to their class teacher before 05 Dec 2026.",
                category="Homework & Classwork",
                priority="Normal",
                target_class="Class 10",
                target_section="Section A",
                published_date=now - timedelta(days=2),
                created_by=admin.id,
                status="Published",
            ),
            Announcement(
                title="Annual Science & Cultural Exhibition",
                description="SRI SWAMY INTERNATIONAL SCHOOL hosts the Annual Science & Cultural Exhibition on 12 Dec 2026 in the Main Auditorium. Parents are welcome from 10:00 AM.",
                category="School-Wide Announcement",
                priority="Normal",
                target_class="All Students",
                target_section="All Sections",
                published_date=now - timedelta(days=4),
                created_by=admin.id,
                status="Published",
            ),
            Announcement(
                title="75% Minimum School Attendance Requirement",
                description="Students with subject attendance below 75% must meet their Class Teacher with a parent note before 10 Dec 2026.",
                category="Attendance Notice",
                priority="Important",
                target_class="All Students",
                target_section="All Sections",
                published_date=now - timedelta(days=7),
                created_by=admin.id,
                status="Published",
            ),
        ])

    # 9. Initial Audit Logs
    if AuditLog.query.count() == 0 and ananya:
        db.session.add_all([
            AuditLog(admin_id=admin.id, action="QR Generated", module="QR", record_id=ananya.register_number, details=f"Unique QR generated for {ananya.full_name} ({ananya.register_number})"),
            AuditLog(admin_id=admin.id, action="Attendance Updated", module="Attendance", record_id="MATH-101", details="Attendance updated for Class 10 Section A Mathematics"),
            AuditLog(admin_id=admin.id, action="Marks Updated", module="Marks", record_id=ananya.register_number, details="Half-Yearly Examination marks updated for Class 10 Section A"),
        ])

    db.session.commit()
