"""Flask application factory serving REST APIs and the Stitch SPA frontend."""

import os
import sys
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS
from sqlalchemy import inspect
from sqlalchemy.exc import IntegrityError, OperationalError, ProgrammingError

from .config import BASE_DIR, IS_PRODUCTION, Config, ensure_writable_dir
from .extensions import db, migrate
from .routes.academic import (
    announcements_bp,
    assignments_bp,
    attendance_bp,
    exams_bp,
    marks_bp,
    subjects_bp,
)
from .routes.admin_ops import admin_ops_bp
from .routes.auth import auth_bp
from .routes.qr import qr_bp
from .routes.students import portal_bp, students_bp
from .seed import seed_database


def create_app(config_class=Config):
    app = Flask(
        __name__,
        static_folder=str(BASE_DIR / "src"),
        static_url_path="/src",
    )
    app.config.from_object(config_class)

    if IS_PRODUCTION and not app.config.get("TESTING", False):
        db_uri = (app.config.get("SQLALCHEMY_DATABASE_URI") or "").strip()
        if not os.environ.get("DATABASE_URL", "").strip() or db_uri.startswith("sqlite:"):
            raise RuntimeError(
                "DATABASE_URL must be configured with a persistent PostgreSQL connection string "
                "in production/serverless environments; refusing silent fallback to temporary SQLite."
            )
        secret_key = (app.config.get("SECRET_KEY") or "").strip()
        if not secret_key or secret_key in {
            "dev-only-insecure-secret-change-in-production",
            "replace-with-strong-random-hex-secret",
        }:
            raise RuntimeError(
                "SECRET_KEY must be configured with a strong secret in production/serverless "
                "environments; refusing to start with the default development key."
            )

    # Ensure writable storage directories exist (automatically falls back to /tmp on read-only serverless hosts)
    app.config["UPLOAD_FOLDER"] = str(ensure_writable_dir(Path(app.config["UPLOAD_FOLDER"]), "uploads"))
    app.config["QR_FOLDER"] = str(ensure_writable_dir(Path(app.config["QR_FOLDER"]), "qr_codes"))

    db.init_app(app)
    migrate.init_app(app, db, directory=str(BASE_DIR / "migrations"))

    CORS(
        app,
        supports_credentials=True,
        resources={r"/api/*": {"origins": app.config.get("FRONTEND_ORIGIN", "*")}},
    )

    # Register blueprints
    app.register_blueprint(auth_bp)
    app.register_blueprint(students_bp)
    app.register_blueprint(portal_bp)
    app.register_blueprint(qr_bp)
    app.register_blueprint(subjects_bp)
    app.register_blueprint(exams_bp)
    app.register_blueprint(attendance_bp)
    app.register_blueprint(marks_bp)
    app.register_blueprint(assignments_bp)
    app.register_blueprint(announcements_bp)
    app.register_blueprint(admin_ops_bp)

    @app.get("/api/health")
    def health():
        from sqlalchemy import text

        db_connected = False
        dialect = None
        try:
            db.session.execute(text("SELECT 1"))
            db_connected = True
            dialect = db.engine.dialect.name
        except Exception:
            db.session.rollback()
        status_code = 200 if db_connected else 503
        return jsonify({
            "status": "ok" if db_connected else "degraded",
            "service": "qr-smart-student-api",
            "database_connected": db_connected,
            "dialect": dialect,
        }), status_code

    # Security & static caching response headers
    @app.after_request
    def add_security_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "SAMEORIGIN"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        if IS_PRODUCTION and request.path.startswith("/src/") and response.status_code == 200:
            response.headers.setdefault("Cache-Control", "public, max-age=3600")
        return response

    # JSON error handlers for API routes
    @app.errorhandler(404)
    def handle_404(err):
        from flask import request
        if request.path.startswith("/api/"):
            return jsonify({"error": "Endpoint not found", "code": "NOT_FOUND"}), 404
        return send_from_directory(BASE_DIR, "index.html")

    @app.errorhandler(413)
    def handle_413(err):
        return jsonify({"error": "Uploaded file is too large (max 5 MB).", "code": "PAYLOAD_TOO_LARGE"}), 413

    # SPA routes & public frontend static assets only (never expose backend/config files)
    @app.get("/")
    @app.get("/<path:path>")
    def serve_spa(path=""):
        if path.startswith("api/"):
            return jsonify({"error": "Endpoint not found", "code": "NOT_FOUND"}), 404
        clean_path = path.lstrip("/")
        if clean_path.startswith("src/") or clean_path in {"favicon.ico", "robots.txt"}:
            candidate = (BASE_DIR / clean_path).resolve()
            if candidate.is_file() and BASE_DIR in candidate.parents:
                return send_from_directory(BASE_DIR, clean_path)
        return send_from_directory(BASE_DIR, "index.html")

    @app.cli.command("seed")
    def cli_seed():
        """Seed initial admin, subjects, students, QR codes, attendance, marks, assignments & announcements."""
        with app.app_context():
            if db.engine.dialect.name == "sqlite":
                db.create_all()
            elif not inspect(db.engine).has_table("admins"):
                raise RuntimeError("PostgreSQL schema not initialized. Run 'flask --app wsgi db upgrade' first.")
            seed_database()
            print("Database seeded successfully.")

    is_migrate_cli = "db" in sys.argv
    if not is_migrate_cli and os.environ.get("AUTO_INIT_DB", "true").lower() == "true" and not app.config.get("TESTING", False):
        with app.app_context():
            if db.engine.dialect.name == "sqlite":
                db.create_all()
                try:
                    seed_database()
                except IntegrityError:
                    db.session.rollback()
            else:
                from .models import Admin
                try:
                    if db.session.query(Admin.id).first() is None:
                        seed_database()
                except (IntegrityError, OperationalError, ProgrammingError):
                    # Schema not initialized yet or concurrent serverless cold start race
                    db.session.rollback()

    return app
