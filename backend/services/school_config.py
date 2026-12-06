"""Shared school academic structure, configurable grading rules, and institutional config helpers."""

import json
from typing import Any

from ..extensions import db
from ..models import Examination, SystemSetting

SCHOOL_NAME = "SRI SWAMY INTERNATIONAL SCHOOL"

DEFAULT_SCHOOL_CLASSES = [
    "LKG",
    "UKG",
    "Class 1",
    "Class 2",
    "Class 3",
    "Class 4",
    "Class 5",
    "Class 6",
    "Class 7",
    "Class 8",
    "Class 9",
    "Class 10",
    "Class 11",
    "Class 12",
]

DEFAULT_SCHOOL_SECTIONS = ["Section A", "Section B", "Section C"]
DEFAULT_ACADEMIC_YEARS = ["2025–26", "2026–27", "2027–28"]

DEFAULT_GRADING_RULES = [
    {"min_pct": 90, "grade": "A+", "status": "Pass"},
    {"min_pct": 80, "grade": "A", "status": "Pass"},
    {"min_pct": 70, "grade": "B+", "status": "Pass"},
    {"min_pct": 60, "grade": "B", "status": "Pass"},
    {"min_pct": 50, "grade": "C", "status": "Pass"},
    {"min_pct": 35, "grade": "D", "status": "Pass"},
    {"min_pct": 0, "grade": "F", "status": "Needs Improvement"},
]


def _get_json_setting(key: str, default: Any) -> Any:
    row = db.session.get(SystemSetting, key)
    if not row or not row.value:
        return default
    try:
        parsed = json.loads(row.value)
        return parsed if isinstance(parsed, type(default)) and parsed else default
    except (ValueError, TypeError):
        return default


def get_grading_rules() -> list[dict[str, Any]]:
    rules = _get_json_setting("grading_rules", DEFAULT_GRADING_RULES)
    cleaned = []
    for r in rules:
        if isinstance(r, dict) and "min_pct" in r and "grade" in r:
            cleaned.append({
                "min_pct": float(r["min_pct"]),
                "grade": str(r["grade"]).strip(),
                "status": str(r.get("status") or ("Needs Improvement" if float(r["min_pct"]) < 35 else "Pass")).strip(),
            })
    cleaned.sort(key=lambda x: x["min_pct"], reverse=True)
    return cleaned or DEFAULT_GRADING_RULES


def evaluate_marks(obtained: float, maximum: float) -> tuple[float, str, str]:
    """Calculate (percentage, grade, result_status) from configurable grading rules."""
    pct = round((obtained / maximum) * 100, 1) if maximum > 0 else 0.0
    for rule in get_grading_rules():
        if pct >= rule["min_pct"]:
            return pct, rule["grade"], rule["status"]
    return pct, "F", "Needs Improvement"


def get_school_config_dict() -> dict[str, Any]:
    inst_row = db.session.get(SystemSetting, "institution_name")
    school_name = inst_row.value.strip() if inst_row and inst_row.value.strip() else SCHOOL_NAME
    if school_name.lower() == "northbridge school":
        school_name = SCHOOL_NAME

    exams = Examination.query.filter_by(is_active=True).order_by(Examination.id.asc()).all()
    return {
        "school_name": school_name,
        "tagline": "One Scan. Complete Student Information.",
        "classes": _get_json_setting("school_classes", DEFAULT_SCHOOL_CLASSES),
        "sections": _get_json_setting("school_sections", DEFAULT_SCHOOL_SECTIONS),
        "academic_years": _get_json_setting("academic_years", DEFAULT_ACADEMIC_YEARS),
        "grading_rules": get_grading_rules(),
        "examinations": [e.to_dict() for e in exams],
    }
