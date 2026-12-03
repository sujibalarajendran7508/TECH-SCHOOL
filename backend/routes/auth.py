"""Admin authentication, session management, CSRF token, and password change APIs."""

from flask import Blueprint, current_app, g, jsonify, request, session
from sqlalchemy import or_
from werkzeug.security import check_password_hash, generate_password_hash

from ..extensions import db
from ..models import Admin, utcnow
from ..services.security import (
    admin_required,
    check_rate_limit,
    ensure_csrf_token,
    get_current_admin,
    log_audit,
)

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")


@auth_bp.get("/csrf")
def get_csrf():
    token = ensure_csrf_token()
    return jsonify({"csrf_token": token}), 200


@auth_bp.get("/me")
def me():
    admin = get_current_admin()
    token = ensure_csrf_token()
    if not admin:
        return jsonify({"authenticated": False, "admin": None, "csrf_token": token}), 200
    return jsonify({"authenticated": True, "admin": admin.to_dict(), "csrf_token": token}), 200


@auth_bp.post("/login")
def login():
    ip = request.remote_addr or "unknown"
    max_calls = current_app.config.get("RATE_LIMIT_LOGIN_MAX", 15)
    window = current_app.config.get("RATE_LIMIT_WINDOW_SECONDS", 60)
    if not check_rate_limit(f"login:{ip}", max_calls, window):
        return jsonify({"error": "Too many login attempts. Please wait a minute and try again.", "code": "RATE_LIMITED"}), 429

    payload = request.get_json(silent=True) or {}
    identifier = (payload.get("identifier") or payload.get("email") or payload.get("username") or "").strip()
    password = payload.get("password") or ""
    remember = bool(payload.get("remember", False))

    if not identifier or not password:
        return jsonify({"error": "Username/email and password are required.", "code": "VALIDATION_ERROR"}), 400

    admin = Admin.query.filter(or_(Admin.email == identifier, Admin.username == identifier)).first()
    if not admin or not check_password_hash(admin.password_hash, password):
        return jsonify({"error": "Invalid credentials. Please check your username/email and password.", "code": "INVALID_CREDENTIALS"}), 401

    if admin.account_status != "Active":
        return jsonify({"error": "Administrator account is inactive.", "code": "ACCOUNT_INACTIVE"}), 403

    session.clear()
    session["admin_id"] = admin.id
    session.permanent = remember
    csrf_token = ensure_csrf_token()

    admin.last_login = utcnow()
    log_audit("Admin Login", "Auth", record_id=admin.id, details=f"{admin.email} signed in", admin_id=admin.id)
    db.session.commit()

    return jsonify({
        "authenticated": True,
        "admin": admin.to_dict(),
        "csrf_token": csrf_token,
        "message": "Signed in to Admin Portal.",
    }), 200


@auth_bp.post("/logout")
def logout():
    admin = get_current_admin()
    if admin:
        log_audit("Admin Logout", "Auth", record_id=admin.id, details=f"{admin.email} signed out", admin_id=admin.id)
        db.session.commit()
    session.clear()
    csrf_token = ensure_csrf_token()
    return jsonify({"authenticated": False, "csrf_token": csrf_token, "message": "Signed out of Admin Portal."}), 200


@auth_bp.post("/change-password")
@admin_required
def change_password():
    payload = request.get_json(silent=True) or {}
    current_pw = payload.get("current_password") or ""
    new_pw = payload.get("new_password") or ""
    confirm_pw = payload.get("confirm_password") or ""

    if not current_pw or len(new_pw) < 8:
        return jsonify({"error": "Enter current password and a new password of at least 8 characters.", "code": "VALIDATION_ERROR"}), 400
    if new_pw != confirm_pw:
        return jsonify({"error": "New password and confirmation do not match.", "code": "VALIDATION_ERROR"}), 400
    if not check_password_hash(g.current_admin.password_hash, current_pw):
        return jsonify({"error": "Current password is incorrect.", "code": "INVALID_PASSWORD"}), 400

    g.current_admin.password_hash = generate_password_hash(new_pw)
    log_audit("Password Changed", "Auth", record_id=g.current_admin.id, details="Administrator password updated")
    db.session.commit()
    return jsonify({"message": "Password updated successfully."}), 200
