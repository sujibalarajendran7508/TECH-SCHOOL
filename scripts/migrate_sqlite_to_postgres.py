"""Non-destructive idempotent SQLite -> PostgreSQL data migration tool for QR Smart Student.

Preserves all primary keys, foreign-key relationships, QR tokens, attendance, marks,
assignments, announcements, audit logs, and system settings, and synchronizes PostgreSQL
SERIAL sequences after copying explicit IDs.

Usage:
    set DATABASE_URL=postgresql://user:pass@host:5432/dbname?sslmode=require
    python scripts/migrate_sqlite_to_postgres.py --dry-run
    python scripts/migrate_sqlite_to_postgres.py
"""

from __future__ import annotations

import argparse
import os
import shutil
import sys
from datetime import datetime
from pathlib import Path

from sqlalchemy import create_engine, inspect, select, text
from sqlalchemy.orm import Session

BASE_DIR = Path(__file__).resolve().parent.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from backend.config import _normalize_database_url  # noqa: E402
from backend.models import (  # noqa: E402
    Admin,
    Announcement,
    Assignment,
    Attendance,
    AuditLog,
    Examination,
    Marks,
    QRCode,
    Student,
    StudentAssignmentRecord,
    Subject,
    SystemSetting,
)

# Strict foreign-key topological order across all 12 tables
MIGRATION_ORDER = [
    ("admins", Admin, "id", "email"),
    ("students", Student, "id", "register_number"),
    ("subjects", Subject, "id", "subject_code"),
    ("system_settings", SystemSetting, "key", "key"),
    ("examinations", Examination, "id", "exam_name"),
    ("qr_codes", QRCode, "id", "unique_token"),
    ("assignments", Assignment, "id", None),
    ("attendance", Attendance, "id", None),
    ("marks", Marks, "id", None),
    ("announcements", Announcement, "id", None),
    ("audit_logs", AuditLog, "id", None),
    ("student_assignment_records", StudentAssignmentRecord, "id", None),
]


def backup_sqlite_file(sqlite_path: Path) -> Path:
    """Create a timestamped backup copy of the source SQLite database without modifying it."""
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    backup_path = sqlite_path.with_name(f"{sqlite_path.name}.pre_pg_backup_{ts}")
    shutil.copy2(sqlite_path, backup_path)
    return backup_path


def _ensure_target_schema(target_engine, target_url: str) -> None:
    """Create tables on target using Alembic migrations if schema is not yet initialized."""
    insp = inspect(target_engine)
    existing = set(insp.get_table_names())
    if "admins" not in existing:
        os.environ["AUTO_INIT_DB"] = "false"
        from flask_migrate import upgrade
        from backend.app import create_app
        from backend.config import Config

        class TargetConfig(Config):
            TESTING = True
            SQLALCHEMY_DATABASE_URI = target_url

        app = create_app(TargetConfig)
        with app.app_context():
            upgrade(directory=str(BASE_DIR / "migrations"))


def copy_database_records(
    source_url: str,
    target_url: str,
    *,
    dry_run: bool = False,
    ensure_schema: bool = True,
) -> dict[str, dict[str, int]]:
    """Copy all 12 tables idempotently from source_url to target_url preserving PKs and sequences."""
    src_engine = create_engine(source_url)
    dst_engine = create_engine(target_url)

    if ensure_schema and not dry_run:
        _ensure_target_schema(dst_engine, target_url)

    report: dict[str, dict[str, int]] = {}

    with Session(src_engine) as src_sess, Session(dst_engine) as dst_sess:
        src_inspector = inspect(src_engine)
        for table_name, model_cls, pk_col, unique_col in MIGRATION_ORDER:
            table = model_cls.__table__
            if not src_inspector.has_table(table_name):
                report[table_name] = {"inserted": 0, "skipped": 0, "total_source": 0}
                continue
            src_col_names = {col["name"] for col in src_inspector.get_columns(table_name)}
            selectable_cols = [col for col in table.columns if col.name in src_col_names]
            src_rows = src_sess.execute(select(*selectable_cols)).mappings().all()
            inserted = 0
            skipped = 0

            dst_existing_pks = {
                row[0]
                for row in dst_sess.execute(select(table.c[pk_col])).all()
            } if inspect(dst_engine).has_table(table_name) else set()

            dst_existing_uniques = set()
            if unique_col and unique_col != pk_col and inspect(dst_engine).has_table(table_name):
                dst_existing_uniques = {
                    row[0]
                    for row in dst_sess.execute(select(table.c[unique_col])).all()
                    if row[0] is not None
                }

            for row_map in src_rows:
                row_dict = dict(row_map)
                pk_val = row_dict.get(pk_col)
                uniq_val = row_dict.get(unique_col) if unique_col else None
                if pk_val in dst_existing_pks or (uniq_val is not None and uniq_val in dst_existing_uniques):
                    skipped += 1
                    continue

                if not dry_run:
                    dst_sess.execute(table.insert().values(**row_dict))
                inserted += 1

            if not dry_run:
                dst_sess.commit()

            dst_count = (
                dst_sess.execute(select(table)).mappings().all()
                if inspect(dst_engine).has_table(table_name)
                else []
            )
            report[table_name] = {
                "source": len(src_rows),
                "inserted": inserted,
                "skipped": skipped,
                "target_after": len(dst_count) if not dry_run else len(dst_existing_pks) + inserted,
            }

        # Sync PostgreSQL SERIAL sequences after explicit-ID inserts
        if not dry_run and dst_engine.dialect.name == "postgresql":
            for table_name, _model, pk_col, _uniq in MIGRATION_ORDER:
                if pk_col != "id":
                    continue
                max_id = dst_sess.execute(text(f"SELECT MAX(id) FROM {table_name}")).scalar()
                if max_id is None:
                    dst_sess.execute(text(f"SELECT setval(pg_get_serial_sequence('{table_name}', 'id'), 1, false);"))
                else:
                    dst_sess.execute(text(f"SELECT setval(pg_get_serial_sequence('{table_name}', 'id'), {int(max_id)}, true);"))
            dst_sess.commit()

    return report


def main() -> int:
    parser = argparse.ArgumentParser(description="Migrate QR Smart Student SQLite data safely into PostgreSQL.")
    parser.add_argument(
        "--sqlite",
        default=str(BASE_DIR / "instance" / "smart_student.db"),
        help="Path to source SQLite database file.",
    )
    parser.add_argument(
        "--postgres",
        default=os.environ.get("DATABASE_URL", ""),
        help="Target PostgreSQL connection URI (defaults to DATABASE_URL env var).",
    )
    parser.add_argument("--dry-run", action="store_true", help="Inspect counts without writing to target database.")
    parser.add_argument("--no-backup", action="store_true", help="Skip creating timestamped SQLite backup.")
    args = parser.parse_args()

    sqlite_path = Path(args.sqlite).resolve()
    if not sqlite_path.is_file():
        print(f"ERROR: Source SQLite database not found at {sqlite_path}", file=sys.stderr)
        return 1

    if not args.postgres.strip():
        print("ERROR: Target PostgreSQL URI is required via --postgres or DATABASE_URL env var.", file=sys.stderr)
        return 1

    target_url = _normalize_database_url(args.postgres.strip())
    source_url = f"sqlite:///{sqlite_path.as_posix()}"

    if not args.no_backup and not args.dry_run:
        backup = backup_sqlite_file(sqlite_path)
        print(f"Created SQLite backup: {backup}")

    report = copy_database_records(source_url, target_url, dry_run=args.dry_run, ensure_schema=True)
    mode_label = "DRY RUN" if args.dry_run else "MIGRATION COMPLETE"
    print(f"=== {mode_label} ===")
    for tbl, stats in report.items():
        print(
            f"{tbl:28s} | source={stats['source']:4d} | inserted={stats['inserted']:4d} | "
            f"skipped={stats['skipped']:4d} | target={stats['target_after']:4d}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
