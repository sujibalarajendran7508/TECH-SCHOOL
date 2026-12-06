"""Full workflow, CSRF protection, PIN gate, and SPA serving tests."""

import os
import pathlib
import re
import tempfile
from datetime import date

import pytest

from backend.app import create_app
from backend.config import Config
from backend.extensions import db
from backend.models import Subject
from backend.seed import seed_database


@pytest.fixture()
def prod_like_client():
    with tempfile.TemporaryDirectory() as tmpdir:
        class ProdLikeConfig(Config):
            TESTING = False
            SECRET_KEY = "test-secret-key"
            SQLALCHEMY_DATABASE_URI = f"sqlite:///{os.path.join(tmpdir, 'test.db')}"
            UPLOAD_FOLDER = os.path.join(tmpdir, "uploads")
            QR_FOLDER = os.path.join(tmpdir, "qr")
            SESSION_COOKIE_SECURE = False

        os.environ["AUTO_INIT_DB"] = "false"
        flask_app = create_app(ProdLikeConfig)
        with flask_app.app_context():
            db.create_all()
            seed_database()
            yield flask_app.test_client()
            db.session.remove()
            db.drop_all()
            db.engine.dispose()


def test_full_end_to_end_workflow_with_csrf_and_pin_gate(prod_like_client):
    c = prod_like_client

    # 1. Verify SPA routes & assets serve properly
    for route in ["/", "/about", "/features", "/how-it-works", "/student/scan", "/student/access/tok123", "/admin/login", "/admin/dashboard", "/admin/students/NPS-10A-042"]:
        r = c.get(route)
        assert r.status_code == 200 and b'id="app"' in r.data
    assert c.get("/src/main.js").status_code == 200
    assert c.get("/src/vendor/jsQR.js").status_code == 200
    css_res = c.get("/src/styles/theme.css")
    assert css_res.status_code == 200 and b"--qs-primary" in css_res.data

    # 2. Admin login returns CSRF token
    login_res = c.post("/api/auth/login", json={"identifier": "principal@northbridge.edu", "password": os.environ.get("ADMIN_PASSWORD", "Northbridge@2026")})
    assert login_res.status_code == 200
    csrf = login_res.get_json()["csrf_token"]
    headers = {"X-CSRF-Token": csrf}

    # 3. Mutating admin API without CSRF token must be rejected (403)
    no_csrf = c.post("/api/students/", json={"full_name": "No CSRF"})
    assert no_csrf.status_code == 403

    # 4. Register student with valid CSRF token
    stu_res = c.post("/api/students/", headers=headers, json={
        "full_name": "Kabir Sharma",
        "register_number": "NPS-11B-205",
        "email": "kabir.s@northbridge.edu",
        "contact_number": "+91 98455 12345",
        "department": "Computer Science",
        "course": "Senior Secondary",
        "year": "Grade 11",
        "semester": "Term 2",
        "section": "Section B",
    })
    assert stu_res.status_code == 201
    kabir = stu_res.get_json()["student"]
    token = kabir["qr"]["access_path"].split("/student/access/")[-1]

    # 5. Edit student preserves same QR token
    edit_res = c.put(f"/api/students/{kabir['id']}", headers=headers, json={"address": "99 Tech Park Road"})
    assert edit_res.status_code == 200
    assert edit_res.get_json()["student"]["qr"]["access_path"].endswith(token)

    # 6. Enable Student PIN gate in settings
    set_res = c.put("/api/settings/", headers=headers, json={"require_student_pin": True, "low_attendance_threshold": 80})
    assert set_res.status_code == 200

    # 7. Mark attendance & add marks for Kabir
    subs = c.get("/api/subjects/").get_json()["subjects"]
    sub_id = subs[0]["id"]
    att_res = c.post("/api/attendance/mark", headers=headers, json={"token": token, "subject_id": sub_id, "date": date.today().isoformat(), "status": "Present"})
    assert att_res.status_code == 201
    assert c.post("/api/attendance/mark", headers=headers, json={"token": token, "subject_id": sub_id, "date": date.today().isoformat(), "status": "Present"}).status_code == 409

    marks_res = c.post("/api/marks/", headers=headers, json={"student_id": kabir["id"], "subject_id": sub_id, "internal_marks": 71, "assignment_marks": 24, "maximum_marks": 100, "semester": "Term 2"})
    assert marks_res.status_code == 200

    # 8. Logout admin, scan Kabir's QR as student, verify PIN gate blocks until verified
    c.post("/api/auth/logout", headers=headers)
    id_res = c.post("/api/portal/identify", json={"token": token})
    assert id_res.status_code == 200
    assert id_res.get_json()["pin_required"] is True

    # Before PIN verification, /api/portal/student returns 403
    assert c.get("/api/portal/student").status_code == 403
    assert c.post("/api/portal/verify-pin", json={"pin": "0000"}).status_code == 401
    assert c.post("/api/portal/verify-pin", json={"pin": "2026"}).status_code == 200

    # Now read-only portal returns live DB data for Kabir without college fields
    portal = c.get("/api/portal/student")
    assert portal.status_code == 200
    p_data = portal.get_json()
    assert p_data["student"]["school_name"] == "SRI SWAMY INTERNATIONAL SCHOOL"
    assert p_data["student"]["register_number"] == "NPS-11B-205"
    for forbidden in ("department", "course", "semester"):
        assert forbidden not in p_data["student"]
    assert p_data["attendance"]["overall_pct"] == 100.0
    assert p_data["academics"][0]["total_marks"] == 95
    assert p_data["academics"][0]["result_status"] == "Pass"


def test_frontend_js_modules_and_routes_integrity():
    root = pathlib.Path(__file__).resolve().parent.parent
    js_files = list((root / "src").rglob("*.js"))
    import_re = re.compile(r"""from\s+['"]([^'"]+)['"]""")
    for f in js_files:
        text = f.read_text(encoding="utf-8")
        for m in import_re.finditer(text):
            target = (f.parent / m.group(1)).resolve()
            assert target.exists(), f"Broken JS import {m.group(1)} in {f}"

    main_js = (root / "src" / "main.js").read_text(encoding="utf-8")
    for route in [
        "/", "/about", "/features", "/how-it-works",
        "/student/scan", "/student/access/:token", "/student/profile",
        "/student/attendance", "/student/academics", "/student/assignments", "/student/announcements",
        "/admin/login", "/admin/dashboard", "/admin/students", "/admin/students/add",
        "/admin/students/edit/:id", "/admin/students/:id",
        "/admin/qr-management", "/admin/attendance", "/admin/marks", "/admin/reports", "/admin/settings",
    ]:
        assert f"'{route}'" in main_js
