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
        "/api/marks/",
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


def test_student_crud_duplicate_reg_and_photo_upload(client):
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

    # Photo upload validation (reject non-image)
    bad_upload = client.post(
        f"/api/students/{sid}/photo",
        data={"photo": (io.BytesIO(b"not-an-image"), "malware.exe")},
        content_type="multipart/form-data",
    )
    assert bad_upload.status_code == 400

    # Valid PNG upload
    good_upload = client.post(
        f"/api/students/{sid}/photo",
        data={"photo": (io.BytesIO(b"\x89PNG\r\n\x1a\nfake"), "avatar.png")},
        content_type="multipart/form-data",
    )
    assert good_upload.status_code == 200
    photo_url = good_upload.get_json()["profile_photo"]
    assert client.get(photo_url).status_code == 200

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
        assert b"QR Smart Student" in home_res.data

        # Ensure backend source files are never exposed via SPA static handler
        leak_res = v_client.get("/backend/config.py")
        assert leak_res.status_code == 200
        assert b"SQLALCHEMY_DATABASE_URI" not in leak_res.data
    finally:
        monkeypatch.delenv("VERCEL", raising=False)
        monkeypatch.delenv("VERCEL_PROJECT_PRODUCTION_URL", raising=False)
        importlib.reload(cfg)
        importlib.reload(app_mod)
