"""Flask application factory serving REST APIs and the Stitch SPA frontend."""

import os
from pathlib import Path

from flask import Flask, jsonify, send_from_directory
from flask_cors import CORS

from .config import BASE_DIR, Config
from .extensions import db, migrate
from .routes.academic import (
    announcements_bp,
    assignments_bp,
    attendance_bp,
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

    # Ensure storage directories exist
    Path(app.config["UPLOAD_FOLDER"]).mkdir(parents=True, exist_ok=True)
    Path(app.config["QR_FOLDER"]).mkdir(parents=True, exist_ok=True)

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
    app.register_blueprint(attendance_bp)
    app.register_blueprint(marks_bp)
    app.register_blueprint(assignments_bp)
    app.register_blueprint(announcements_bp)
    app.register_blueprint(admin_ops_bp)

    @app.get("/api/health")
    def health():
        return jsonify({"status": "ok", "service": "qr-smart-student-api"}), 200

    # Security response headers
    @app.after_request
    def add_security_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "SAMEORIGIN"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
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

    # SPA routes & root static serving
    @app.get("/")
    @app.get("/<path:path>")
    def serve_spa(path=""):
        if path.startswith("api/"):
            return jsonify({"error": "Endpoint not found", "code": "NOT_FOUND"}), 404
        candidate = (BASE_DIR / path).resolve()
        if path and candidate.is_file() and BASE_DIR in candidate.parents:
            return send_from_directory(BASE_DIR, path)
        return send_from_directory(BASE_DIR, "index.html")

    @app.cli.command("seed")
    def cli_seed():
        """Seed initial admin, subjects, students, QR codes, attendance, marks, assignments & announcements."""
        with app.app_context():
            db.create_all()
            seed_database()
            print("Database seeded successfully.")

    if os.environ.get("AUTO_INIT_DB", "true").lower() == "true" and not app.config.get("TESTING", False):
        with app.app_context():
            db.create_all()
            seed_database()

    return app
