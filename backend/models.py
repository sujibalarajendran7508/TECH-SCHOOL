"""SQLAlchemy relational database models for QR Smart Student."""

from datetime import date, datetime, timezone

from sqlalchemy import CheckConstraint, Index, UniqueConstraint, text

from .extensions import db


def utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Admin(db.Model):
    __tablename__ = "admins"

    id = db.Column(db.Integer, primary_key=True)
    full_name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(150), unique=True, nullable=False, index=True)
    username = db.Column(db.String(80), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(256), nullable=False)
    role = db.Column(db.String(50), nullable=False, default="School Principal (Super Admin)")
    account_status = db.Column(db.String(20), nullable=False, default="Active")
    two_factor_enabled = db.Column(db.Boolean, nullable=False, default=True)
    low_attendance_alerts = db.Column(db.Boolean, nullable=False, default=True)
    qr_regeneration_logs = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)
    last_login = db.Column(db.DateTime, nullable=True)

    audit_logs = db.relationship("AuditLog", back_populates="admin", lazy="dynamic")

    def to_dict(self):
        return {
            "id": self.id,
            "full_name": self.full_name,
            "email": self.email,
            "username": self.username,
            "role": self.role,
            "account_status": self.account_status,
            "two_factor_enabled": self.two_factor_enabled,
            "low_attendance_alerts": self.low_attendance_alerts,
            "qr_regeneration_logs": self.qr_regeneration_logs,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "last_login": self.last_login.isoformat() if self.last_login else None,
        }


class Student(db.Model):
    __tablename__ = "students"

    id = db.Column(db.Integer, primary_key=True)
    full_name = db.Column(db.String(150), nullable=False, index=True)
    register_number = db.Column(db.String(50), unique=True, nullable=False, index=True)
    date_of_birth = db.Column(db.String(20), nullable=True)
    gender = db.Column(db.String(20), nullable=True, default="Female")
    blood_group = db.Column(db.String(10), nullable=True)
    profile_photo = db.Column(db.String(500), nullable=True)
    profile_photo_data = db.deferred(db.Column(db.LargeBinary, nullable=True))
    profile_photo_mime = db.Column(db.String(50), nullable=True)
    email = db.Column(db.String(150), nullable=False, index=True)
    contact_number = db.Column(db.String(40), nullable=False)
    address = db.Column(db.String(300), nullable=True)
    guardian_name = db.Column(db.String(150), nullable=True)
    guardian_relationship = db.Column(db.String(40), nullable=True, default="Parent / Guardian")
    guardian_contact = db.Column(db.String(40), nullable=True)
    guardian_email = db.Column(db.String(150), nullable=True)
    guardian_address = db.Column(db.String(300), nullable=True)
    department = db.Column(db.String(100), nullable=False, index=True, default="General School")
    course = db.Column(db.String(100), nullable=False, default="School Education")
    year = db.Column(db.String(30), nullable=False, index=True, default="Class 10")
    semester = db.Column(db.String(30), nullable=False, index=True, default="Academic Year")
    section = db.Column(db.String(30), nullable=False, index=True, default="Section A")
    batch = db.Column(db.String(30), nullable=False, default="2026–27")
    class_teacher = db.Column(db.String(120), nullable=True)
    admission_date = db.Column(db.String(20), nullable=True)
    admission_number = db.Column(db.String(60), unique=True, nullable=True, index=True)
    student_status = db.Column(db.String(20), nullable=False, default="Active", index=True)
    access_pin_hash = db.Column(db.String(256), nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)
    updated_at = db.Column(db.DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    qr_codes = db.relationship("QRCode", back_populates="student", cascade="all, delete-orphan", order_by="QRCode.generated_date.desc()")
    attendance_records = db.relationship("Attendance", back_populates="student", cascade="all, delete-orphan")
    marks_records = db.relationship("Marks", back_populates="student", cascade="all, delete-orphan")
    assignment_records = db.relationship("StudentAssignmentRecord", back_populates="student", cascade="all, delete-orphan")

    @property
    def active_qr(self):
        return next((q for q in self.qr_codes if q.qr_status == "Active"), None)

    @property
    def latest_qr(self):
        return self.active_qr or (self.qr_codes[0] if self.qr_codes else None)

    def to_dict(self, include_qr=True):
        active_qr = self.active_qr
        latest_qr = self.latest_qr
        qr_status = "Issued" if active_qr else ("Revoked" if latest_qr and latest_qr.qr_status == "Revoked" else "Pending")
        qr_registry_status = (
            "Regenerated" if active_qr and len(self.qr_codes) > 1
            else ("Active" if active_qr else ("Revoked" if latest_qr and latest_qr.qr_status == "Revoked" else "Pending"))
        )
        data = {
            "id": self.id,
            "full_name": self.full_name,
            "register_number": self.register_number,
            "date_of_birth": self.date_of_birth,
            "gender": self.gender,
            "blood_group": self.blood_group,
            "profile_photo": self.profile_photo,
            "email": self.email,
            "contact_number": self.contact_number,
            "address": self.address,
            "guardian_name": self.guardian_name,
            "guardian_relationship": self.guardian_relationship,
            "guardian_contact": self.guardian_contact,
            "guardian_email": self.guardian_email,
            "guardian_address": self.guardian_address,
            "department": self.department,
            "course": self.course,
            "year": self.year,
            "class_name": self.year,
            "semester": self.semester,
            "section": self.section,
            "section_short": self.section.replace("Section ", "Sec ") if self.section else "",
            "batch": self.batch,
            "academic_year": self.batch,
            "class_teacher": self.class_teacher,
            "admission_date": self.admission_date,
            "admission_number": self.admission_number,
            "student_status": self.student_status,
            "qr_status": qr_status,
            "qr_registry_status": qr_registry_status,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }
        if include_qr and latest_qr:
            data["qr"] = latest_qr.to_dict()
        elif include_qr:
            data["qr"] = None
        return data


class QRCode(db.Model):
    __tablename__ = "qr_codes"

    id = db.Column(db.Integer, primary_key=True)
    student_id = db.Column(db.Integer, db.ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    unique_token = db.Column(db.String(128), unique=True, nullable=False, index=True)
    qr_reference = db.Column(db.String(40), unique=True, nullable=False, index=True)
    qr_image_path = db.Column(db.String(300), nullable=True)
    generated_date = db.Column(db.DateTime, nullable=False, default=utcnow)
    qr_status = db.Column(db.String(20), nullable=False, default="Active", index=True)
    revoked_date = db.Column(db.DateTime, nullable=True)

    student = db.relationship("Student", back_populates="qr_codes")

    __table_args__ = (
        # Prevent multiple active QR codes for the same student at DB level
        Index(
            "uq_active_qr_per_student",
            "student_id",
            unique=True,
            sqlite_where=text("qr_status = 'Active'"),
            postgresql_where=text("qr_status = 'Active'"),
        ),
    )

    def to_dict(self):
        return {
            "id": self.id,
            "student_id": self.student_id,
            "qr_reference": self.qr_reference,
            "qr_status": self.qr_status,
            "qr_image_url": f"/api/qr/{self.id}/image" if self.qr_image_path else None,
            "access_path": f"/student/access/{self.unique_token}",
            "generated_date": self.generated_date.strftime("%d %b %Y") if self.generated_date else "—",
            "generated_iso": self.generated_date.isoformat() if self.generated_date else None,
            "revoked_date": self.revoked_date.isoformat() if self.revoked_date else None,
        }


class Subject(db.Model):
    __tablename__ = "subjects"

    id = db.Column(db.Integer, primary_key=True)
    subject_name = db.Column(db.String(120), nullable=False)
    subject_code = db.Column(db.String(40), unique=True, nullable=False, index=True)
    department = db.Column(db.String(100), nullable=False, index=True)
    semester = db.Column(db.String(30), nullable=False, index=True)
    target_class = db.Column(db.String(40), nullable=False, default="All Classes", server_default="All Classes")
    maximum_marks = db.Column(db.Integer, nullable=False, default=100)

    attendance_records = db.relationship("Attendance", back_populates="subject", cascade="all, delete-orphan")
    marks_records = db.relationship("Marks", back_populates="subject", cascade="all, delete-orphan")
    assignments = db.relationship("Assignment", back_populates="subject", cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "subject_name": self.subject_name,
            "subject_code": self.subject_code,
            "department": self.department,
            "semester": self.semester,
            "academic_year": self.semester,
            "target_class": self.target_class or "All Classes",
            "maximum_marks": self.maximum_marks,
        }


class Attendance(db.Model):
    __tablename__ = "attendance"

    id = db.Column(db.Integer, primary_key=True)
    student_id = db.Column(db.Integer, db.ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    subject_id = db.Column(db.Integer, db.ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True)
    attendance_date = db.Column(db.Date, nullable=False, index=True, default=date.today)
    attendance_time = db.Column(db.String(20), nullable=False)
    status = db.Column(db.String(20), nullable=False, default="Present")
    recorded_by = db.Column(db.Integer, db.ForeignKey("admins.id", ondelete="SET NULL"), nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    student = db.relationship("Student", back_populates="attendance_records")
    subject = db.relationship("Subject", back_populates="attendance_records")
    admin = db.relationship("Admin")

    __table_args__ = (
        UniqueConstraint("student_id", "subject_id", "attendance_date", name="uq_attendance_student_subject_date"),
    )

    def to_dict(self):
        return {
            "id": self.id,
            "student_id": self.student_id,
            "student_name": self.student.full_name if self.student else None,
            "register_number": self.student.register_number if self.student else None,
            "subject_id": self.subject_id,
            "subject_name": self.subject.subject_name if self.subject else None,
            "attendance_date": self.attendance_date.isoformat() if self.attendance_date else None,
            "attendance_date_display": self.attendance_date.strftime("%d %b %Y") if self.attendance_date else None,
            "attendance_time": self.attendance_time,
            "status": self.status,
            "recorded_by": self.admin.full_name if self.admin else "QR Scanner",
        }


class Examination(db.Model):
    __tablename__ = "examinations"

    id = db.Column(db.Integer, primary_key=True)
    exam_name = db.Column(db.String(100), unique=True, nullable=False, index=True)
    exam_date = db.Column(db.Date, nullable=True)
    academic_year = db.Column(db.String(30), nullable=False, default="2026–27")
    target_class = db.Column(db.String(40), nullable=False, default="All Classes", server_default="All Classes")
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    marks_records = db.relationship("Marks", back_populates="examination")

    def to_dict(self):
        return {
            "id": self.id,
            "exam_name": self.exam_name,
            "name": self.exam_name,
            "exam_date": self.exam_date.isoformat() if self.exam_date else None,
            "exam_date_display": self.exam_date.strftime("%d %b %Y") if self.exam_date else "TBA",
            "academic_year": self.academic_year,
            "target_class": self.target_class or "All Classes",
            "is_active": self.is_active,
        }


class Marks(db.Model):
    __tablename__ = "marks"

    id = db.Column(db.Integer, primary_key=True)
    student_id = db.Column(db.Integer, db.ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    subject_id = db.Column(db.Integer, db.ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True)
    examination_id = db.Column(db.Integer, db.ForeignKey("examinations.id", ondelete="SET NULL"), nullable=True, index=True)
    exam_name = db.Column(db.String(100), nullable=False, default="Half-Yearly Examination", server_default="Half-Yearly Examination", index=True)
    internal_marks = db.Column(db.Float, nullable=False, default=0.0)
    assignment_marks = db.Column(db.Float, nullable=False, default=0.0)
    total_marks = db.Column(db.Float, nullable=False, default=0.0)
    maximum_marks = db.Column(db.Float, nullable=False, default=100.0)
    percentage = db.Column(db.Float, nullable=False, default=0.0, server_default="0")
    grade = db.Column(db.String(10), nullable=False)
    result_status = db.Column(db.String(30), nullable=False, default="Pass", server_default="Pass")
    semester = db.Column(db.String(30), nullable=False, index=True, default="2026–27")
    updated_date = db.Column(db.DateTime, nullable=False, default=utcnow, onupdate=utcnow)
    updated_by = db.Column(db.Integer, db.ForeignKey("admins.id", ondelete="SET NULL"), nullable=True)

    student = db.relationship("Student", back_populates="marks_records")
    subject = db.relationship("Subject", back_populates="marks_records")
    examination = db.relationship("Examination", back_populates="marks_records")
    admin = db.relationship("Admin")

    __table_args__ = (
        UniqueConstraint("student_id", "subject_id", "exam_name", name="uq_marks_student_subject_exam"),
        CheckConstraint("internal_marks >= 0 AND assignment_marks >= 0 AND total_marks <= maximum_marks", name="ck_marks_bounds"),
    )

    def to_dict(self):
        pct = self.percentage if self.percentage else (round((self.total_marks / self.maximum_marks) * 100, 1) if self.maximum_marks else 0.0)
        return {
            "id": self.id,
            "student_id": self.student_id,
            "student_name": self.student.full_name if self.student else None,
            "register_number": self.student.register_number if self.student else None,
            "admission_number": (self.student.admission_number or self.student.register_number) if self.student else None,
            "class_name": self.student.year if self.student else None,
            "section": self.student.section if self.student else None,
            "subject_id": self.subject_id,
            "subject_name": self.subject.subject_name if self.subject else None,
            "examination_id": self.examination_id,
            "exam_name": self.exam_name or "Half-Yearly Examination",
            "academic_year": self.semester,
            "internal_marks": int(self.internal_marks) if self.internal_marks.is_integer() else round(self.internal_marks, 1),
            "assignment_marks": int(self.assignment_marks) if self.assignment_marks.is_integer() else round(self.assignment_marks, 1),
            "obtained_marks": int(self.total_marks) if self.total_marks.is_integer() else round(self.total_marks, 1),
            "total_marks": int(self.total_marks) if self.total_marks.is_integer() else round(self.total_marks, 1),
            "maximum_marks": int(self.maximum_marks) if self.maximum_marks.is_integer() else round(self.maximum_marks, 1),
            "percentage": round(float(pct), 1),
            "grade": self.grade,
            "result_status": self.result_status or "Pass",
            "semester": self.semester,
            "updated_date": self.updated_date.strftime("%d %b %Y") if self.updated_date else None,
        }


class Assignment(db.Model):
    __tablename__ = "assignments"

    id = db.Column(db.Integer, primary_key=True)
    subject_id = db.Column(db.Integer, db.ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False, index=True)
    title = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text, nullable=True, default="")
    work_type = db.Column(db.String(30), nullable=False, default="Homework", server_default="Homework")
    target_class = db.Column(db.String(40), nullable=False, default="All Classes", server_default="All Classes")
    target_section = db.Column(db.String(30), nullable=False, default="All Sections", server_default="All Sections")
    issue_date = db.Column(db.Date, nullable=True, default=date.today)
    due_date = db.Column(db.Date, nullable=False)
    maximum_marks = db.Column(db.Integer, nullable=False, default=25)
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    created_date = db.Column(db.DateTime, nullable=False, default=utcnow)

    subject = db.relationship("Subject", back_populates="assignments")
    records = db.relationship("StudentAssignmentRecord", back_populates="assignment", cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "subject_id": self.subject_id,
            "subject_name": self.subject.subject_name if self.subject else None,
            "title": self.title,
            "description": self.description,
            "work_type": self.work_type or "Homework",
            "target_class": self.target_class or "All Classes",
            "target_section": self.target_section or "All Sections",
            "issue_date": self.issue_date.isoformat() if self.issue_date else None,
            "issue_date_display": self.issue_date.strftime("%d %b %Y") if self.issue_date else (self.created_date.strftime("%d %b %Y") if self.created_date else "—"),
            "due_date": self.due_date.isoformat() if self.due_date else None,
            "due_date_display": self.due_date.strftime("%d %b %Y") if self.due_date else None,
            "maximum_marks": self.maximum_marks,
            "is_active": self.is_active,
            "created_date": self.created_date.strftime("%d %b %Y") if self.created_date else None,
        }


class StudentAssignmentRecord(db.Model):
    __tablename__ = "student_assignment_records"

    id = db.Column(db.Integer, primary_key=True)
    student_id = db.Column(db.Integer, db.ForeignKey("students.id", ondelete="CASCADE"), nullable=False, index=True)
    assignment_id = db.Column(db.Integer, db.ForeignKey("assignments.id", ondelete="CASCADE"), nullable=False, index=True)
    submission_status = db.Column(db.String(20), nullable=False, default="Pending")
    marks_obtained = db.Column(db.Float, nullable=True)
    submission_date = db.Column(db.DateTime, nullable=True)

    student = db.relationship("Student", back_populates="assignment_records")
    assignment = db.relationship("Assignment", back_populates="records")

    __table_args__ = (
        UniqueConstraint("student_id", "assignment_id", name="uq_student_assignment"),
    )

    def to_dict(self):
        due_display = self.assignment.due_date.strftime("%d %b %Y") if self.assignment and self.assignment.due_date else "—"
        sub_display = (
            self.submission_date.strftime("%d %b %Y")
            if self.submission_date
            else (f"Due {due_display}" if self.submission_status == "Pending" else due_display)
        )
        marks_val = None
        if self.marks_obtained is not None:
            marks_val = int(self.marks_obtained) if float(self.marks_obtained).is_integer() else round(self.marks_obtained, 1)
        return {
            "id": self.id,
            "student_id": self.student_id,
            "student_name": self.student.full_name if self.student else None,
            "register_number": self.student.register_number if self.student else None,
            "admission_number": (self.student.admission_number or self.student.register_number) if self.student else None,
            "assignment_id": self.assignment_id,
            "subject_id": self.assignment.subject_id if self.assignment else None,
            "subject_name": self.assignment.subject.subject_name if self.assignment and self.assignment.subject else None,
            "title": self.assignment.title if self.assignment else None,
            "description": self.assignment.description if self.assignment else "",
            "work_type": (self.assignment.work_type or "Homework") if self.assignment else "Homework",
            "due_date": self.assignment.due_date.isoformat() if self.assignment and self.assignment.due_date else None,
            "due_date_display": due_display,
            "issue_date_display": (
                self.assignment.issue_date.strftime("%d %b %Y")
                if self.assignment and self.assignment.issue_date
                else (self.assignment.created_date.strftime("%d %b %Y") if self.assignment and self.assignment.created_date else "—")
            ),
            "target_class": (self.assignment.target_class or "All Classes") if self.assignment else "All Classes",
            "target_section": (self.assignment.target_section or "All Sections") if self.assignment else "All Sections",
            "submission_status": self.submission_status,
            "marks_obtained": marks_val,
            "maximum_marks": self.assignment.maximum_marks if self.assignment else 25,
            "submission_date": self.submission_date.isoformat() if self.submission_date else None,
            "submission_date_display": sub_display,
        }


class Announcement(db.Model):
    __tablename__ = "announcements"

    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text, nullable=False)
    category = db.Column(db.String(60), nullable=False, default="General Notice")
    priority = db.Column(db.String(30), nullable=False, default="Normal")
    target_class = db.Column(db.String(40), nullable=False, default="All Students", server_default="All Students")
    target_section = db.Column(db.String(30), nullable=False, default="All Sections", server_default="All Sections")
    published_date = db.Column(db.DateTime, nullable=False, default=utcnow, index=True)
    expiry_date = db.Column(db.Date, nullable=True)
    created_by = db.Column(db.Integer, db.ForeignKey("admins.id", ondelete="SET NULL"), nullable=True)
    status = db.Column(db.String(20), nullable=False, default="Published", index=True)

    author = db.relationship("Admin")

    def to_dict(self):
        return {
            "id": self.id,
            "title": self.title,
            "description": self.description,
            "category": self.category,
            "priority": self.priority,
            "target_class": self.target_class or "All Students",
            "target_section": self.target_section or "All Sections",
            "published_date": self.published_date.isoformat() if self.published_date else None,
            "published_date_display": self.published_date.strftime("%d %b %Y") if self.published_date else None,
            "expiry_date": self.expiry_date.isoformat() if self.expiry_date else None,
            "status": self.status,
            "created_by": self.author.full_name if self.author else "SRI SWAMY INTERNATIONAL SCHOOL",
        }


class AuditLog(db.Model):
    __tablename__ = "audit_logs"

    id = db.Column(db.Integer, primary_key=True)
    admin_id = db.Column(db.Integer, db.ForeignKey("admins.id", ondelete="SET NULL"), nullable=True, index=True)
    action = db.Column(db.String(120), nullable=False)
    module = db.Column(db.String(60), nullable=False, index=True)
    record_id = db.Column(db.String(64), nullable=True)
    details = db.Column(db.String(300), nullable=True)
    timestamp = db.Column(db.DateTime, nullable=False, default=utcnow, index=True)

    admin = db.relationship("Admin", back_populates="audit_logs")

    def to_dict(self):
        return {
            "id": self.id,
            "admin_id": self.admin_id,
            "admin_name": self.admin.full_name if self.admin else "System",
            "action": self.action,
            "module": self.module,
            "record_id": self.record_id,
            "details": self.details,
            "timestamp": self.timestamp.isoformat() if self.timestamp else None,
            "time_display": self.timestamp.strftime("%I:%M %p") if self.timestamp else "",
        }


class SystemSetting(db.Model):
    __tablename__ = "system_settings"

    key = db.Column(db.String(80), primary_key=True)
    value = db.Column(db.Text, nullable=False)
    updated_at = db.Column(db.DateTime, nullable=False, default=utcnow, onupdate=utcnow)
