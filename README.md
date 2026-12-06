# SRI SWAMY INTERNATIONAL SCHOOL — QR Code-Based Smart Student Management System

**Tagline:** *One Scan. Complete Student Information.*

A full-stack school management platform built around **One Website, Two Separate Portals (Strictly Read-Only Student Portal + Authenticated Admin Portal), and One Central Relational Database**.

---

## Architecture

- **Frontend:** Modular ES6 SPA (`index.html`, `src/`), Tailwind CSS, `jsQR` + `MediaDevices` camera & image-file QR scanner, History API SPA router.
- **Backend:** Python 3.11, Flask REST API (`backend/`), SQLAlchemy ORM, Flask-Migrate (Alembic), Werkzeug password hashing, session cookies, CSRF verification, sliding-window rate limiting, and `qrcode` PNG generation.
- **Database:** SQLite for local development (`instance/smart_student.db`), **Neon PostgreSQL** for production (`DATABASE_URL`).

### Database Tables (`backend/models.py`)
1. `admins` — Admin credentials, roles, preferences, login timestamps
2. `students` — Student profile, school class/section/academic year, class teacher, admission details, guardian info, soft-delete/archive status
3. `qr_codes` — Cryptographically random unique tokens (`unique_token`), `qr_reference`, PNG image path, status (`Active`/`Revoked`), single-active-QR partial unique index
4. `subjects` — School subject catalog, target class, maximum marks
5. `examinations` — School examinations (`Unit Test 1`, `Quarterly Examination`, `Half-Yearly Examination`, `Annual Examination`, etc.)
6. `attendance` — Date/time/status with unique constraint `(student_id, subject_id, attendance_date)` preventing duplicate marks
7. `marks` — Examination marks, percentage, grade, result status with bounds check constraint
8. `assignments` — Homework, classwork, and project tasks with target class & section
9. `student_assignment_records` — Per-student homework submission status & marks
10. `announcements` — Published school circulars & notices targeted by class and section
11. `audit_logs` — Admin action history & dashboard activity feed
12. `system_settings` — Configurable school classes, sections, academic years, grading rules, student PIN gate, and low-attendance threshold

---

## Local Development Setup

1. **Install Python dependencies:**
   ```powershell
   pip install -r requirements.txt
   ```

2. **Configure environment variables (optional for SQLite; copy `.env.example` to `.env` for Neon PostgreSQL):**
   - When `DATABASE_URL` is omitted locally, development defaults to SQLite at `instance/smart_student.db`.
   - For local HTTP (`http://127.0.0.1:5000`) testing against Neon, set `SESSION_COOKIE_SECURE=false` and `SESSION_COOKIE_SAMESITE=Lax` in `.env`.
   - Default initial dev admin (when `admins` is empty; change via env vars before seeding production):
     - Email / Username: set `ADMIN_EMAIL` / `ADMIN_USERNAME`
     - Password: set `ADMIN_PASSWORD` in `.env`

3. **Run Database Migrations & Seed Initial Data:**
   ```powershell
   python -m flask --app wsgi db upgrade
   python -m flask --app wsgi seed
   ```

4. **Start the Application:**
   ```powershell
   python wsgi.py
   ```
   Open `http://127.0.0.1:5000/` in your browser.

---

## Running Tests

```powershell
python -m pytest -v
```

---

## Production Deployment Guide (Vercel + Neon PostgreSQL)

1. **Database (Neon PostgreSQL):**
   - Provision a Neon PostgreSQL project and copy the **pooled** connection string (`?sslmode=require&channel_binding=require`).
   - Run Alembic migrations (use the Neon **Direct** connection URI if PgBouncer blocks DDL locks) and optionally migrate existing SQLite data:
     ```powershell
     python -m flask --app wsgi db upgrade
     python scripts/migrate_sqlite_to_postgres.py --dry-run
     python scripts/migrate_sqlite_to_postgres.py
     ```
2. **Vercel Project Environment Variables (Production & Preview):**
   Configure these variables in **Vercel → Project Settings → Environment Variables**:
   - `DATABASE_URL` = Neon PostgreSQL **pooled** URI (`postgresql://...pooler...?sslmode=require&channel_binding=require`)
   - `SECRET_KEY` = Strong 64-character random hex secret (`python -c "import secrets; print(secrets.token_hex(32))"`) — **required** (production refuses to start with the dev key)
   - `PUBLIC_APP_URL` = `https://tech-school-nine.vercel.app` (your Vercel production URL)
   - `SESSION_COOKIE_SECURE` = `true`
   - `SESSION_COOKIE_SAMESITE` = `Lax` *(use `None` only if frontend and backend are on separate domains)*
   - `ADMIN_EMAIL` / `ADMIN_USERNAME` / `ADMIN_PASSWORD` = Initial admin credentials (used only if `admins` table is empty)
3. **Vercel Serverless Notes:**
   - Vercel automatically detects `wsgi.py` (`app = create_app()`) as a zero-config Flask application serving `/api/*`, `/src/*`, and SPA routes (`vercel.json` stays `{}`).
   - `backend/config.py` automatically enables `NullPool` for PostgreSQL on Vercel and binds `psycopg2-binary` via `postgresql+psycopg2://`.
   - QR PNG images regenerate automatically from memory on serverless cold starts; student photo uploads currently use `/tmp` and require external object storage (e.g., Vercel Blob / R2) or DB storage for persistence across serverless restarts.
4. **Verify Health Endpoint After Deploy:**
   - Open `https://tech-school-nine.vercel.app/api/health` and confirm `{"database_connected": true, "dialect": "postgresql", "status": "ok"}`.
