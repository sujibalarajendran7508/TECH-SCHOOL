"""Comprehensive backend & security test suite for QR Smart Student."""

import io
import os
import tempfile
from datetime import date

import pytest

from backend.app import create_app
from backend.config import TestConfig
from backend.extensions import db
from backend.models import Admin, QRCode, Student, Subject
from backend.seed import seed_database


@pytest.fixture()
def app():
    with tempfile.TemporaryDirectory() as tmpdir:
        class LocalTestConfig(TestConfig):
            UPLOAD_FOLDER = os.path.join(tmpdir, "uploads")
            QR_FOLDER = os.path.join(tmpdir, "qr")

        flask_app = create_app(LocalTestConfig)
        with flask_app.app_context():
            db.create_all()
            seed_database()
            yield flask_app
            db.session.remove()
            db.drop_all()


@pytest.fixture()
def client(app):
    return app.test_client()


def login_admin(client, identifier="principal@northbridge.edu", password=None):
    pw = password or os.environ.get("ADMIN_PASSWORD", "Northbridge@2026")
    return client.post("/api/auth/login", json={"identifier": identifier, "password": pw})


def test_health_and_unauthenticated_protection(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.get_json()["status"] == "ok"

    # Protected admin endpoints must reject unauthenticated callers
    for url in [
        "/api/students/",
        "/api/admin/dashboard",
        "/api/qr/",
        "/api/qr/1/image",
        "/api/marks/",
        "/api/examinations/",
        "/api/reports/",
        "/api/settings/",
    ]:
        r = client.get(url)
        assert r.status_code == 401, f"Expected 401 on {url}, got {r.status_code}"


def test_admin_auth_login_logout_and_password_change(client):
    # Invalid password
    bad = client.post("/api/auth/login", json={"identifier": "principal@northbridge.edu", "password": "wrong"})
    assert bad.status_code == 401

    # Valid login via username
    ok = login_admin(client, identifier="principal")
    assert ok.status_code == 200
    data = ok.get_json()
    assert data["authenticated"] is True
    assert data["admin"]["email"] == "principal@northbridge.edu"
    assert "password_hash" not in data["admin"]

    # Change password
    cp = client.post("/api/auth/change-password", json={
        "current_password": os.environ.get("ADMIN_PASSWORD", "Northbridge@2026"),
        "new_password": "NewStrongPassword#99",
        "confirm_password": "NewStrongPassword#99",
    })
    assert cp.status_code == 200

    # Logout clears session
    out = client.post("/api/auth/logout")
    assert out.status_code == 200
    assert client.get("/api/students/").status_code == 401

    # Login with new password succeeds
    relog = login_admin(client, password="NewStrongPassword#99")
    assert relog.status_code == 200


def test_student_crud_duplicate_reg_and_photo_upload(client, app):
    login_admin(client)

    # Create student
    res = client.post("/api/students/", json={
        "full_name": "Meera Iyer",
        "register_number": "NPS-10A-099",
        "email": "meera.iyer@northbridge.edu",
        "contact_number": "+91 98450 99887",
        "department": "Science",
        "course": "High School",
        "year": "Grade 10",
        "semester": "Term 2",
        "section": "Section A",
        "guardian_name": "Arjun Iyer",
    })
    assert res.status_code == 201
    created = res.get_json()["student"]
    sid = created["id"]
    initial_token = created["qr"]["access_path"]

    # Duplicate register number must return 409
    dup = client.post("/api/students/", json={
        "full_name": "Duplicate Student",
        "register_number": "NPS-10A-099",
        "email": "dup@northbridge.edu",
        "contact_number": "+91 90000 00000",
        "department": "Science",
        "course": "High School",
        "year": "Grade 10",
        "semester": "Term 2",
        "section": "Section A",
    })
    assert dup.status_code == 409

    # Edit student must NOT regenerate existing QR
    upd = client.put(f"/api/students/{sid}", json={"full_name": "Meera R. Iyer", "contact_number": "+91 98450 11111"})
    assert upd.status_code == 200
    assert upd.get_json()["student"]["full_name"] == "Meera R. Iyer"
    assert upd.get_json()["student"]["qr"]["access_path"] == initial_token

    # Photo upload validation (reject non-image & corrupted image bytes)
    bad_upload = client.post(
        f"/api/students/{sid}/photo",
        data={"photo": (io.BytesIO(b"not-an-image"), "malware.exe")},
        content_type="multipart/form-data",
    )
    assert bad_upload.status_code == 400

    corrupt_upload = client.post(
        f"/api/students/{sid}/photo",
        data={"photo": (io.BytesIO(b"\x89PNG\r\n\x1a\nfake"), "corrupt.png")},
        content_type="multipart/form-data",
    )
    assert corrupt_upload.status_code == 400

    # Valid large PNG upload -> resized & compressed to WebP in DB
    from PIL import Image
    large_buf = io.BytesIO()
    Image.new("RGBA", (1200, 900), (20, 90, 180, 220)).save(large_buf, format="PNG")
    large_buf.seek(0)
    good_upload = client.post(
        f"/api/students/{sid}/photo",
        data={"photo": (large_buf, "avatar.png")},
        content_type="multipart/form-data",
    )
    assert good_upload.status_code == 200
    upload_payload = good_upload.get_json()
    photo_url = upload_payload["profile_photo"]
    assert photo_url.startswith(f"/api/students/{sid}/photo?v=")
    assert "profile_photo_data" not in upload_payload["student"]

    # Admin retrieval succeeds and returns resized WebP
    photo_res = client.get(photo_url)
    assert photo_res.status_code == 200
    assert photo_res.mimetype == "image/webp"
    assert "private" in photo_res.headers.get("Cache-Control", "")
    with Image.open(io.BytesIO(photo_res.data)) as stored_img:
        assert max(stored_img.size) <= 512

    # Unauthenticated photo request is rejected
    anon_client = app.test_client()
    assert anon_client.get(photo_url).status_code == 401

    # Editing/re-uploading student photo updates DB bytes and version hash
    second_buf = io.BytesIO()
    Image.new("RGB", (800, 800), (200, 40, 40)).save(second_buf, format="JPEG")
    second_buf.seek(0)
    edit_upload = client.post(
        f"/api/students/{sid}/photo",
        data={"photo": (second_buf, "avatar2.jpg")},
        content_type="multipart/form-data",
    )
    assert edit_upload.status_code == 200
    new_photo_url = edit_upload.get_json()["profile_photo"]
    assert new_photo_url != photo_url
    assert client.get(new_photo_url).status_code == 200

    # Updating unrelated student fields preserves DB photo binary
    keep_res = client.put(f"/api/students/{sid}", json={"full_name": "Meera R. Iyer", "profile_photo": new_photo_url})
    assert keep_res.status_code == 200
    assert client.get(new_photo_url).status_code == 200

    # Student portal authentication: own student allowed, other student forbidden
    with app.app_context():
        meera = db.session.get(Student, sid)
        other = Student.query.filter(Student.id != sid, Student.student_status == "Active").first()
        assert meera.profile_photo_data is not None
        assert meera.profile_photo_mime == "image/webp"
        other_id = other.id

    portal_client = app.test_client()
    with portal_client.session_transaction() as sess:
        sess["portal_student_id"] = sid
        sess["portal_pin_verified"] = True
    assert portal_client.get(new_photo_url).status_code == 200

    with portal_client.session_transaction() as sess:
        sess["portal_student_id"] = other_id
        sess["portal_pin_verified"] = True
    assert portal_client.get(new_photo_url).status_code == 403

    # Search & filters
    search = client.get("/api/students/?q=Meera")
    assert search.status_code == 200
    assert len(search.get_json()["students"]) == 1

    # Soft delete / deactivate student
    del_res = client.delete(f"/api/students/{sid}")
    assert del_res.status_code == 200
    assert client.get("/api/students/?q=Meera").get_json()["total"] == 0


def test_unique_qr_generation_regeneration_and_student_portal_readonly(client, app):
    login_admin(client)

    with app.app_context():
        ananya = Student.query.filter_by(register_number="NPS-10A-042").first()
        priya = Student.query.filter_by(register_number="NPS-12A-019").first()
        rohan = Student.query.filter_by(register_number="NPS-09B-118").first()
        assert ananya.active_qr.unique_token != priya.active_qr.unique_token
        assert ananya.register_number not in ananya.active_qr.unique_token
        assert rohan.active_qr is None

    # Batch generate issues QR only for pending Rohan
    batch = client.post("/api/qr/batch")
    assert batch.status_code == 200
    assert batch.get_json()["generated_count"] == 1

    # QR PNG image serves properly
    with app.app_context():
        rohan = Student.query.filter_by(register_number="NPS-09B-118").first()
        qr_id = rohan.active_qr.id
        old_token = rohan.active_qr.unique_token

    img_res = client.get(f"/api/qr/{qr_id}/image")
    assert img_res.status_code == 200
    assert img_res.mimetype == "image/png"

    # Regenerate revokes old QR and issues new one
    regen = client.post(f"/api/qr/regenerate/{rohan.id}")
    assert regen.status_code == 201
    new_token = regen.get_json()["qr"]["access_path"].split("/student/access/")[-1]
    assert new_token != old_token

    # Student Portal: logout admin first, verify read-only portal flow
    client.post("/api/auth/logout")

    # Old revoked token rejected
    rev_res = client.post("/api/portal/identify", json={"token": old_token})
    assert rev_res.status_code == 403
    assert "No Longer Active" in rev_res.get_json()["error"]

    # Invalid token rejected
    inv_res = client.post("/api/portal/identify", json={"token": "nonexistent-random-token"})
    assert inv_res.status_code == 404

    # Valid token identifies student & opens read-only portal
    ok_res = client.post("/api/portal/identify", json={"token": f"https://example.com/student/access/{new_token}"})
    assert ok_res.status_code == 200
    assert ok_res.get_json()["message"] == "Student Identified Successfully"

    portal_data = client.get("/api/portal/student")
    assert portal_data.status_code == 200
    p_json = portal_data.get_json()
    assert p_json["read_only"] is True
    assert p_json["student"]["register_number"] == "NPS-09B-118"
    assert "access_pin_hash" not in p_json["student"]

    # Student portal session MUST NOT grant access to admin APIs
    assert client.post("/api/students/", json={"full_name": "Hacker"}).status_code == 401
    assert client.post("/api/marks/", json={"student_id": 1}).status_code == 401


def test_attendance_duplicate_prevention_and_marks_bounds(client, app):
    login_admin(client)

    with app.app_context():
        ananya = Student.query.filter_by(register_number="NPS-10A-042").first()
        math_sub = Subject.query.filter_by(subject_code="MATH-101").first()
        token = ananya.active_qr.unique_token
        sid = ananya.id
        sub_id = math_sub.id

    today_str = date.today().isoformat()
    # Mark attendance
    mark1 = client.post("/api/attendance/mark", json={"token": token, "subject_id": sub_id, "date": today_str, "status": "Present"})
    assert mark1.status_code == 201
    assert mark1.get_json()["message"] == "Attendance Marked Successfully"

    # Duplicate attendance on same student + subject + date must return 409
    mark2 = client.post("/api/attendance/mark", json={"token": token, "subject_id": sub_id, "date": today_str, "status": "Present"})
    assert mark2.status_code == 409
    assert mark2.get_json()["error"] == "Attendance Already Recorded"

    # Marks validation: exceeding maximum marks must be rejected
    bad_marks = client.post("/api/marks/", json={
        "student_id": sid,
        "subject_id": sub_id,
        "internal_marks": 80,
        "assignment_marks": 30,
        "maximum_marks": 100,
        "semester": "Term 2",
    })
    assert bad_marks.status_code == 400

    # Valid marks update
    ok_marks = client.post("/api/marks/", json={
        "student_id": sid,
        "subject_id": sub_id,
        "internal_marks": 70,
        "assignment_marks": 24,
        "maximum_marks": 100,
        "grade": "A+",
        "semester": "Term 2",
    })
    assert ok_marks.status_code == 200
    assert ok_marks.get_json()["marks"]["total_marks"] == 94


def test_assignments_announcements_dashboard_and_reports(client, app):
    login_admin(client)

    with app.app_context():
        math_sub = Subject.query.filter_by(subject_code="MATH-101").first()
        sub_id = math_sub.id

    # Create assignment
    ares = client.post("/api/assignments/", json={
        "subject_id": sub_id,
        "title": "Trigonometry Proof Sheet",
        "description": "Prove identities 1-10.",
        "due_date": date.today().isoformat(),
        "maximum_marks": 25,
    })
    assert ares.status_code == 201

    # Publish announcement
    nres = client.post("/api/announcements/", json={
        "title": "Winter Break Notice",
        "description": "School closes on 24 Dec 2026.",
        "category": "School Event",
        "priority": "Important",
    })
    assert nres.status_code == 201

    # Dashboard aggregates from DB
    dash = client.get("/api/admin/dashboard")
    assert dash.status_code == 200
    djson = dash.get_json()
    assert djson["kpis"]["total_students"] >= 3
    assert len(djson["recent_activity"]) >= 1

    # Reports JSON & CSV export
    rep = client.get("/api/reports/?category=attendance")
    assert rep.status_code == 200
    assert len(rep.get_json()["rows"]) >= 3

    csv_res = client.get("/api/reports/export?category=student")
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.mimetype
    assert b"NPS-10A-042" in csv_res.data


def test_serverless_readonly_paths_and_spa_security(monkeypatch, tmp_path):
    """Ensure serverless/Vercel environments fall back cleanly to /tmp without crashing on read-only paths."""
    import importlib
    import tempfile
    import backend.config as cfg
    import backend.app as app_mod

    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("VERCEL_PROJECT_PRODUCTION_URL", "tech-school.vercel.app")
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("PUBLIC_APP_URL", raising=False)
    monkeypatch.setenv("TEMP", str(tmp_path))
    monkeypatch.setenv("TMP", str(tmp_path))
    monkeypatch.setattr(tempfile, "tempdir", None)

    try:
        reloaded_cfg = importlib.reload(cfg)
        assert reloaded_cfg.IS_SERVERLESS is True
        assert str(tmp_path) in str(reloaded_cfg.UPLOAD_DIR)
        assert str(tmp_path) in str(reloaded_cfg.QR_STORAGE_DIR)
        assert reloaded_cfg.Config.PUBLIC_APP_URL == "https://tech-school.vercel.app"
        assert reloaded_cfg.Config.SESSION_COOKIE_SECURE is True

        reloaded_app = importlib.reload(app_mod)
        vercel_app = reloaded_app.create_app(reloaded_cfg.TestConfig)
        v_client = vercel_app.test_client()

        assert v_client.get("/api/health").status_code == 200
        home_res = v_client.get("/")
        assert home_res.status_code == 200
        assert b"SRI SWAMY INTERNATIONAL SCHOOL" in home_res.data

        # Production/serverless runtime MUST NOT silently fall back to ephemeral SQLite
        with pytest.raises(RuntimeError, match="persistent PostgreSQL"):
            reloaded_app.create_app(reloaded_cfg.Config)

        # Production/serverless runtime MUST NOT allow default dev SECRET_KEY
        monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@ep-example.aws.neon.tech/neondb")
        monkeypatch.delenv("SECRET_KEY", raising=False)
        reloaded_cfg = importlib.reload(cfg)
        with pytest.raises(RuntimeError, match="SECRET_KEY must be configured"):
            reloaded_app.create_app(reloaded_cfg.Config)
        monkeypatch.delenv("DATABASE_URL", raising=False)
        reloaded_cfg = importlib.reload(cfg)

        # Verify postgres:// normalization, explicit psycopg2 driver binding (SQLAlchemy 2.1+), and SSL enforcement
        assert reloaded_cfg._normalize_database_url(
            "postgres://u:p@ep-example.ap-southeast-1.aws.neon.tech/neondb"
        ) == "postgresql+psycopg2://u:p@ep-example.ap-southeast-1.aws.neon.tech/neondb?sslmode=require"
        assert reloaded_cfg._normalize_database_url(
            "postgresql://u:p@ep-example-pooler.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
        ) == "postgresql+psycopg2://u:p@ep-example-pooler.aws.neon.tech/neondb?sslmode=require&channel_binding=require"

        # Ensure backend source files are never exposed via SPA static handler
        leak_res = v_client.get("/backend/config.py")
        assert leak_res.status_code == 200
        assert b"SQLALCHEMY_DATABASE_URI" not in leak_res.data
    finally:
        monkeypatch.delenv("VERCEL", raising=False)
        monkeypatch.delenv("VERCEL_PROJECT_PRODUCTION_URL", raising=False)
        importlib.reload(cfg)
        importlib.reload(app_mod)


def test_extended_school_fields_attendance_edit_and_migration_script(client, app, tmp_path):
    """Verify extended Student/Subject/Assignment/Announcement CRUD, Attendance edits, health DB check & safe migration script."""
    login_admin(client)

    # 1. Health endpoint actively queries DB and reports dialect
    h_res = client.get("/api/health")
    assert h_res.status_code == 200
    h_json = h_res.get_json()
    assert h_json["database_connected"] is True
    assert h_json["dialect"] == "sqlite"

    # 2. Student extended fields, duplicate admission_number check, archive & reactivate
    c_res = client.post("/api/students/", json={
        "full_name": "Kavya Sharma",
        "register_number": "NPS-11A-204",
        "email": "kavya.s@northbridge.edu",
        "contact_number": "+91 98455 77110",
        "blood_group": "AB+",
        "department": "Science",
        "course": "Senior Secondary",
        "year": "Grade 11",
        "semester": "Term 2",
        "section": "Section A",
        "admission_number": "ADM-2026-204",
        "admission_date": "2026-06-01",
        "guardian_name": "Sunita Sharma",
        "guardian_relationship": "Mother",
        "guardian_contact": "+91 98455 77111",
        "guardian_email": "sunita@example.com",
        "guardian_address": "14 Palm Grove, HSR",
    })
    assert c_res.status_code == 201
    kavya = c_res.get_json()["student"]
    assert kavya["blood_group"] == "AB+"
    assert kavya["admission_number"] == "ADM-2026-204"
    assert kavya["guardian_relationship"] == "Mother"
    token = kavya["qr"]["access_path"].split("/student/access/")[-1]

    dup_adm = client.post("/api/students/", json={
        "full_name": "Another Student",
        "register_number": "NPS-11A-205",
        "email": "other@northbridge.edu",
        "contact_number": "+91 98455 77112",
        "admission_number": "ADM-2026-204",
    })
    assert dup_adm.status_code == 409

    # Archive & Reactivate
    arch = client.delete(f"/api/students/{kavya['id']}?status=Archived")
    assert arch.status_code == 200
    assert arch.get_json()["student"]["student_status"] == "Archived"
    react = client.put(f"/api/students/{kavya['id']}", json={"student_status": "Active"})
    assert react.status_code == 200
    assert react.get_json()["student"]["student_status"] == "Active"
    # Issue fresh active QR after reactivation
    regen = client.post(f"/api/qr/regenerate/{kavya['id']}")
    assert regen.status_code == 201
    token = regen.get_json()["qr"]["access_path"].split("/student/access/")[-1]

    # 3. Subject create + update, Late attendance mark + edit + month filter
    sub_res = client.post("/api/subjects/", json={
        "subject_name": "Biology",
        "subject_code": "BIOL-106",
        "department": "Science",
        "semester": "Term 2",
        "target_class": "Grade 11",
        "maximum_marks": 100,
    })
    assert sub_res.status_code == 201
    sub_id = sub_res.get_json()["subject"]["id"]
    assert client.put(f"/api/subjects/{sub_id}", json={"target_class": "Grade 11"}).status_code == 200

    today = date.today()
    att_res = client.post("/api/attendance/mark", json={
        "student_id": kavya["id"],
        "subject_id": sub_id,
        "date": today.isoformat(),
        "status": "Late",
    })
    assert att_res.status_code == 201
    att_id = att_res.get_json()["attendance"]["id"]
    edit_att = client.put(f"/api/attendance/{att_id}", json={"status": "Present"})
    assert edit_att.status_code == 200
    assert edit_att.get_json()["attendance"]["status"] == "Present"
    month_list = client.get(f"/api/attendance/?month={today.strftime('%Y-%m')}&class_name=Grade 11")
    assert month_list.status_code == 200
    assert len(month_list.get_json()["attendance"]) >= 1

    # 4. Assignment issue_date & target_class + Announcement target_class & Draft/Published filtering
    as_res = client.post("/api/assignments/", json={
        "subject_id": sub_id,
        "title": "Cell Structure Lab",
        "target_class": "Grade 11",
        "issue_date": today.isoformat(),
        "due_date": today.isoformat(),
        "maximum_marks": 25,
    })
    assert as_res.status_code == 201
    assert as_res.get_json()["assignment"]["target_class"] == "Grade 11"

    an_res = client.post("/api/announcements/", json={
        "title": "Grade 11 Lab Briefing",
        "description": "Report to Biology Lab.",
        "target_class": "Grade 11",
        "status": "Published",
    })
    assert an_res.status_code == 201
    dash_res = client.get("/api/admin/dashboard").get_json()
    assert any(c["class_name"] == "Grade 11" for c in dash_res["class_distribution"])
    assert len(dash_res["recent_announcements"]) >= 1

    # 5. Student Portal exposes extended fields & filters target-class announcements cleanly (read-only)
    client.post("/api/auth/logout")
    assert client.post("/api/portal/identify", json={"token": token}).status_code == 200
    p_stu = client.get("/api/portal/student").get_json()["student"]
    assert p_stu["blood_group"] == "AB+"
    assert p_stu["admission_number"] == "ADM-2026-204"
    p_anns = client.get("/api/portal/announcements").get_json()["announcements"]
    assert any(a["title"] == "Grade 11 Lab Briefing" for a in p_anns)

    # 6. Non-destructive idempotent data migration helper verification (local DB -> clean target DB + re-run)
    from pathlib import Path
    from scripts.migrate_sqlite_to_postgres import copy_database_records
    target_db = tmp_path / "migrated_target.db"
    src_sqlite = Path("instance/smart_student.db").resolve()
    rep1 = copy_database_records(
        f"sqlite:///{src_sqlite.as_posix()}",
        f"sqlite:///{target_db.as_posix()}",
        dry_run=False,
        ensure_schema=True,
    )
    assert rep1["students"]["source"] == rep1["students"]["target_after"]
    assert rep1["qr_codes"]["source"] == rep1["qr_codes"]["target_after"]
    # Second run must skip existing records without creating duplicates
    rep2 = copy_database_records(
        f"sqlite:///{src_sqlite.as_posix()}",
        f"sqlite:///{target_db.as_posix()}",
        dry_run=False,
        ensure_schema=True,
    )
    assert rep2["students"]["inserted"] == 0
    assert rep2["students"]["skipped"] == rep1["students"]["source"]


def test_school_branding_examinations_homework_and_qr_image_auth(client, app):
    """Verify SRI SWAMY INTERNATIONAL SCHOOL config, Examination workflow, QR image auth, and section-filtered notices."""
    # Unauthenticated QR image request must be blocked (401)
    with app.app_context():
        ananya = Student.query.filter_by(register_number="NPS-10A-042").first()
        qr_id = ananya.active_qr.id
        sub_id = Subject.query.first().id

    assert client.get(f"/api/qr/{qr_id}/image").status_code == 401

    cfg_res = client.get("/api/school/config")
    assert cfg_res.status_code == 200
    cfg_json = cfg_res.get_json()
    assert cfg_json["school_name"] == "SRI SWAMY INTERNATIONAL SCHOOL"
    assert cfg_json["tagline"] == "One Scan. Complete Student Information."
    assert "LKG" in cfg_json["classes"] and "Class 12" in cfg_json["classes"]
    assert len(cfg_json["examinations"]) >= 6

    login_admin(client)
    assert client.get(f"/api/qr/{qr_id}/image").status_code == 200

    # Create school student with Class Teacher (no college fields required)
    stu_res = client.post("/api/students/", json={
        "full_name": "Arjun Nair",
        "register_number": "SSIS-08B-012",
        "admission_number": "ADM-2026-0812",
        "email": "arjun.n@sriswamyschool.edu",
        "contact_number": "+91 98450 33445",
        "class_name": "Class 8",
        "section": "Section B",
        "academic_year": "2026–27",
        "class_teacher": "Mrs. Rekha Menon",
    })
    assert stu_res.status_code == 201
    arjun = stu_res.get_json()["student"]
    assert arjun["class_name"] == "Class 8"
    assert arjun["class_teacher"] == "Mrs. Rekha Menon"
    arjun_token = arjun["qr"]["access_path"].split("/student/access/")[-1]

    # Create custom School Examination & save marks using obtained_marks
    ex_res = client.post("/api/examinations/", json={"name": "Unit Test 4", "default_max_marks": 50})
    assert ex_res.status_code == 201
    exam_id = ex_res.get_json()["examination"]["id"]

    mk_res = client.post("/api/marks/", json={
        "student_id": arjun["id"],
        "examination_id": exam_id,
        "subject_id": sub_id,
        "obtained_marks": 44,
        "maximum_marks": 50,
    })
    assert mk_res.status_code == 200
    mk = mk_res.get_json()["marks"]
    assert mk["percentage"] == 88.0
    assert mk["grade"] == "A"
    assert mk["result_status"] == "Pass"
    assert mk["exam_name"] == "Unit Test 4"

    # Homework with Class & Section targeting + section-scoped announcements
    hw_res = client.post("/api/assignments/", json={
        "work_type": "Homework",
        "subject_id": sub_id,
        "title": "Linear Equations Sheet",
        "target_class": "Class 8",
        "target_section": "Section B",
        "due_date": date.today().isoformat(),
        "maximum_marks": 20,
    })
    assert hw_res.status_code == 201
    assert hw_res.get_json()["assignment"]["work_type"] == "Homework"
    assert hw_res.get_json()["assignment"]["target_section"] == "Section B"

    client.post("/api/announcements/", json={
        "title": "Class 8 Section A Only Notice",
        "description": "Sec A only.",
        "target_class": "Class 8",
        "target_section": "Section A",
        "status": "Published",
    })
    client.post("/api/announcements/", json={
        "title": "Class 8 Section B Circular",
        "description": "Sec B notice.",
        "target_class": "Class 8",
        "target_section": "Section B",
        "status": "Published",
    })

    # Verify Student Portal sees Section B notice and hides Section A notice & college fields
    client.post("/api/auth/logout")
    assert client.post("/api/portal/identify", json={"token": arjun_token}).status_code == 200
    p_data = client.get("/api/portal/student").get_json()
    assert p_data["student"]["school_name"] == "SRI SWAMY INTERNATIONAL SCHOOL"
    assert p_data["student"]["class_teacher"] == "Mrs. Rekha Menon"
    for forbidden in ("department", "course", "semester"):
        assert forbidden not in p_data["student"]

    ann_titles = [a["title"] for a in client.get("/api/portal/announcements").get_json()["announcements"]]
    assert "Class 8 Section B Circular" in ann_titles
    assert "Class 8 Section A Only Notice" not in ann_titles
