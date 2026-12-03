# QR Smart Student — QR Code-Based Smart Student Management System

**Tagline:** *One Scan. Complete Student Information.*

A full-stack college/school management platform built around **One Website, Two Separate Portals (Read-Only Student Portal + Authenticated Admin Portal), and One Central Relational Database**, preserving the complete Google Stitch light-mode design system.

---

## Architecture

- **Frontend:** Modular ES6 SPA (`index.html`, `src/`), Tailwind CSS, `jsQR` + `MediaDevices` camera & image-file QR scanner, History API SPA router.
- **Backend:** Python 3.11, Flask REST API (`backend/`), SQLAlchemy ORM, Flask-Migrate (Alembic), Werkzeug password hashing, session cookies, CSRF verification, sliding-window rate limiting, and `qrcode` PNG generation.
- **Database:** SQLite for local development (`instance/smart_student.db`), PostgreSQL for production (`DATABASE_URL`).

### Database Tables (`backend/models.py`)
1. `admins` — Admin credentials, roles, preferences, login timestamps
2. `students` — Student profile, academic metadata, guardian info, soft-delete status
3. `qr_codes` — Cryptographically random unique tokens (`unique_token`), `qr_reference`, PNG image path, status (`Active`/`Revoked`), single-active-QR partial unique index
4. `subjects` — Subject catalog & maximum marks
5. `attendance` — Date/time/status with unique constraint `(student_id, subject_id, attendance_date)` preventing duplicate marks
6. `marks` — Internal, assignment, total marks, grade, semester with bounds check constraint
7. `assignments` — Subject assignments & due dates
8. `student_assignment_records` — Per-student submission status & marks
9. `announcements` — Published school notices & priorities
10. `audit_logs` — Admin action history & dashboard activity feed
11. `system_settings` — Configurable settings (`require_student_pin`, `low_attendance_threshold`)

---

## Local Development Setup

1. **Install Python dependencies:**
   ```bash
   pip install -r requirements.txt
   ```

2. **Configure environment variables (optional for local dev; copy `.env.example` to `.env`):**
   - By default, local development uses SQLite at `instance/smart_student.db`.
   - Default seeded admin (dev only — change via env vars before production):
     - Email / Username: `principal@northbridge.edu` / `principal`
     - Password: set `ADMIN_PASSWORD` in `.env` (dev default: `Northbridge@2026`)

3. **Run Database Migrations & Seed Initial Data:**
   ```bash
   python -m flask --app wsgi db upgrade
   python -m flask --app wsgi seed
   ```

4. **Start the Application:**
   ```bash
   python wsgi.py
   ```
   Open `http://127.0.0.1:5000/` in your browser.

---

## REST API Endpoints

- **Auth (`/api/auth/`):** `GET /csrf`, `GET /me`, `POST /login`, `POST /logout`, `POST /change-password`
- **Student Portal — Strictly Read-Only (`/api/portal/`):** `POST /identify`, `POST /verify-pin`, `GET /student`, `GET /announcements`
- **Students (`/api/students/`):** `GET /`, `POST /`, `GET /<id>`, `PUT /<id>`, `DELETE /<id>`, `POST /<id>/photo`
- **QR Management (`/api/qr/`):** `GET /`, `POST /generate/<student_id>`, `POST /regenerate/<student_id>`, `POST /revoke/<qr_id>`, `POST /batch`, `GET /<qr_id>/image`
- **Subjects & Attendance (`/api/subjects/`, `/api/attendance/`):** `GET /subjects/`, `POST /subjects/`, `GET /attendance/`, `POST /attendance/scan`, `POST /attendance/mark`
- **Marks, Assignments, Announcements:** `/api/marks/`, `/api/assignments/`, `/api/assignments/<id>/records`, `/api/announcements/`
- **Dashboard, Reports, Settings (`/api/admin/`, `/api/reports/`, `/api/settings/`):** `GET /admin/dashboard`, `GET /admin/notifications`, `GET /reports/`, `GET /reports/export` (CSV), `GET/PUT /settings/`

---

## Running Tests

```bash
python -m pytest -v
```

---

## Production Deployment Guide

1. **Database (Hosted PostgreSQL — Neon / Supabase / Render PostgreSQL):**
   - Provision a PostgreSQL instance and copy the connection URI into `DATABASE_URL`.
   - Run migrations against production DB:
     ```bash
     DATABASE_URL="postgresql://..." python -m flask --app wsgi db upgrade
     ADMIN_EMAIL="..." ADMIN_USERNAME="..." ADMIN_PASSWORD="..." DATABASE_URL="postgresql://..." python -m flask --app wsgi seed
     ```
2. **Backend (Render / Railway / Fly.io):**
   - Set environment variables from `.env.example` (`SECRET_KEY`, `DATABASE_URL`, `PUBLIC_APP_URL`, `FRONTEND_ORIGIN`, `SESSION_COOKIE_SECURE=true`, `SESSION_COOKIE_SAMESITE=None`).
   - Start command: `gunicorn wsgi:app --bind 0.0.0.0:$PORT`
   - For persistent student photos & QR PNGs in production, mount a persistent disk at `storage/` or back `save_student_photo` / `generate_qr_png_file` with object storage (S3 / R2 / GCS).
3. **Full-Stack Deployment on Vercel (`wsgi.py` + PostgreSQL):**
   - Vercel automatically detects `wsgi.py` (`app = create_app()`) as a zero-config Flask application serving `/api/*`, `/src/*`, and SPA routes while preserving `PATH_INFO` (`vercel.json` is left empty so edge rewrites do not override request paths).
   - `backend/config.py` detects Vercel serverless (`VERCEL=1`), writes temporary runtime files under `/tmp`, and streams missing QR PNG images cleanly from memory.
   - Add a hosted PostgreSQL database (e.g., **Neon** or **Supabase**) and set these Vercel Project Environment Variables:
     - `DATABASE_URL` = your PostgreSQL connection URI
     - `SECRET_KEY` = strong random secret hex string
     - `ADMIN_EMAIL` / `ADMIN_USERNAME` / `ADMIN_PASSWORD` = initial administrator login credentials
   - *(Optional separate hosting)*: If hosting only the static UI on Vercel with Flask on Render/Railway, add `<meta name="api-base" content="https://your-flask-backend.onrender.com">` to `index.html`.
