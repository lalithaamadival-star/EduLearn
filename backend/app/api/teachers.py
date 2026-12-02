import uuid
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from app.core.security import require_role
from app.repositories.store import _ensure_uuid, data_store

router = APIRouter(prefix="/api/teachers", tags=["Teacher Portal Data"])


class ClassCreateRequest(BaseModel):
    title: str
    code: Optional[str] = None
    academic_term: Optional[str] = "Fall 2026"


def get_real_students(teacher_id: Optional[str] = None) -> List[Dict[str, Any]]:
    """Fetches registered students and scopes completion telemetry to the active educator's courses."""
    data_store.sync_profiles()
    data_store.sync_courses_and_lessons()
    data_store.sync_learning_telemetry()

    if teacher_id:
        teacher_course_ids = {
            str(c["id"]) for c in data_store.courses.values()
            if str(c.get("teacher_id")) == str(teacher_id)
        }
        scoped_lesson_ids = {
            str(l["id"]) for l in data_store.lessons.values()
            if str(l.get("course_id")) in teacher_course_ids and l.get("is_published", False)
        }
    else:
        scoped_lesson_ids = {
            str(l["id"]) for l in data_store.lessons.values()
            if l.get("is_published", False)
        }

    total_lessons = len(scoped_lesson_ids)
    students: List[Dict[str, Any]] = []

    for p in data_store.profiles.values():
        if (p.get("role") or "").strip().upper() == "STUDENT":
            s_id = str(p["id"])
            prefs = data_store.accessibility_preferences.get(s_id) or {}

            if prefs.get("high_contrast"):
                mode = "High Contrast (WCAG AAA)"
            elif prefs.get("dyslexia_font"):
                mode = "Dyslexia-Friendly Typography"
            elif prefs.get("auditory_orientation"):
                mode = "Screen-Reader & Auditory Voice"
            elif prefs.get("reduced_motion"):
                mode = "Reduced Motion Clarity"
            else:
                mode = "Standard Multimodal"

            completed_ids = data_store.get_student_completed_lesson_ids(s_id)
            completed_count = len(completed_ids.intersection(scoped_lesson_ids))
            completion_rate = round((completed_count / total_lessons * 100), 1) if total_lessons > 0 else 0.0

            selected_tid = p.get("selected_teacher_id") or p.get("assigned_teacher_id")
            students.append({
                "id": s_id,
                "full_name": p.get("full_name") or "Registered Student",
                "email": p.get("email") or "student@accessed.edu",
                "organization": p.get("organization") or "AccessEd Cohort",
                "preferred_mode": mode,
                "completion_rate": completion_rate,
                "created_at": p.get("created_at"),
                "selected_teacher_id": str(selected_tid) if selected_tid else None,
            })

    return students


def _ensure_default_teacher_class(teacher_id: str, full_name: str) -> List[Dict[str, Any]]:
    """Returns educator cohorts, idempotently initializing a deterministic default cohort when absent."""
    data_store.sync_classes()
    teacher_classes = [c for c in data_store.classes if str(c.get("teacher_id")) == teacher_id]
    if teacher_classes:
        return teacher_classes

    default_id = _ensure_uuid(f"default-cohort:{teacher_id}", "class")
    suffix = teacher_id.replace("-", "")[:6].upper() or "101"
    default_cls = data_store.save_class({
        "id": default_id,
        "teacher_id": teacher_id,
        "title": f"{full_name or 'Educator'}'s Class Cohort",
        "code": f"CS-{suffix}",
        "academic_term": "Fall 2026",
    })
    return [default_cls]


@router.get("/dashboard")
async def get_teacher_dashboard(user: Dict[str, Any] = Depends(require_role("TEACHER"))):
    """
    Educator operational dashboard strictly scoped to the authenticated educator's courses,
    students, quizzes, documents, and pending assignment reviews.
    """
    teacher_id = str(user["id"])
    all_students = get_real_students(teacher_id=teacher_id)
    real_students = [s for s in all_students if str(s.get("selected_teacher_id")) == teacher_id]

    data_store.sync_document_jobs()
    data_store.sync_assignments()
    data_store.sync_quizzes()

    courses = [c for c in data_store.courses.values() if str(c.get("teacher_id")) == teacher_id]
    teacher_course_ids = {str(c["id"]) for c in courses}

    pending_documents = [
        d for d in data_store.document_jobs.values()
        if str(d.get("teacher_id")) == teacher_id and d.get("status") in ("QUEUED", "PROCESSING", "NEEDS_REVIEW")
    ]
    scoped_assignments = [
        a for a in data_store.assignments
        if str(a.get("teacher_id")) == teacher_id or str(a.get("course_id")) in teacher_course_ids
    ]
    projected_assignments = data_store.project_assignments_for_teacher(scoped_assignments)
    pending_review_submissions = [a for a in projected_assignments if a.get("status") == "SUBMITTED"]
    recent_submissions = [a for a in projected_assignments if a.get("status") in ("SUBMITTED", "GRADED")]

    teacher_classes = _ensure_default_teacher_class(teacher_id, user.get("full_name", "Educator"))

    teacher_lessons = [
        l for l in data_store.lessons.values()
        if str(l.get("course_id")) in teacher_course_ids and l.get("is_published", False)
    ]
    teacher_lesson_ids = {str(l["id"]) for l in teacher_lessons}
    teacher_quiz_ids = {
        str(q["id"]) for q in data_store.quizzes.values()
        if str(q.get("course_id")) in teacher_course_ids or str(q.get("lesson_id")) in teacher_lesson_ids
    }
    scoped_attempts = [
        a for a in data_store.quiz_attempts
        if str(a.get("quiz_id")) in teacher_quiz_ids
    ]
    if scoped_attempts:
        passed = sum(1 for a in scoped_attempts if a.get("is_passed"))
        pass_rate = round((passed / len(scoped_attempts) * 100), 1)
    else:
        pass_rate = 0.0

    alerts = []
    if pending_documents:
        alerts.append({
            "id": "alt-docs",
            "type": "REVIEW_NEEDED",
            "message": f"{len(pending_documents)} document OCR extraction(s) awaiting educator review before publishing.",
            "link": "/teacher/documents",
        })
    if pending_review_submissions:
        alerts.append({
            "id": "alt-sub",
            "type": "SUBMISSION_READY",
            "message": f"{len(pending_review_submissions)} student assignment submission(s) pending review.",
            "link": "/teacher/assignments",
        })

    class_summaries = []
    for cls in teacher_classes:
        class_summaries.append({
            "id": str(cls["id"]),
            "title": cls.get("title", "Active Class Cohort"),
            "code": cls.get("code", "CS-101"),
            "students_count": len(real_students),
            "avg_mastery": round(sum(s["completion_rate"] for s in real_students) / len(real_students), 1) if real_students else 0.0,
            "active_submissions": len(pending_review_submissions),
        })

    return {
        "teacher": user,
        "classes": class_summaries,
        "courses_summary": courses,
        "pending_document_jobs": pending_documents,
        "recent_submissions": recent_submissions,
        "alerts": alerts,
        "analytics_quick_view": {
            "total_students": len(real_students),
            "lessons_published": len(teacher_lessons),
            "quiz_pass_rate": pass_rate,
            "avg_time_per_lesson_min": 15,
        },
    }


@router.get("/classes")
async def get_classes(user: Dict[str, Any] = Depends(require_role("TEACHER"))):
    """Returns real class cohorts with the actual registered students."""
    teacher_id = str(user["id"])
    all_students = get_real_students(teacher_id=teacher_id)
    real_students = [s for s in all_students if str(s.get("selected_teacher_id")) == teacher_id]
    teacher_classes = _ensure_default_teacher_class(teacher_id, user.get("full_name", "Educator"))

    return [
        {
            "id": str(cls["id"]),
            "title": cls.get("title", "Active Class Cohort"),
            "code": cls.get("code", "CS-101"),
            "academic_term": cls.get("academic_term", "Fall 2026"),
            "enrolled_students": real_students,
        }
        for cls in teacher_classes
    ]


@router.post("/classes")
async def create_class(req: ClassCreateRequest, user: Dict[str, Any] = Depends(require_role("TEACHER"))):
    """Allows educators to create and persist class cohorts."""
    teacher_id = str(user["id"])
    code = (req.code or f"CS-{uuid.uuid4().hex[:6].upper()}").strip()
    new_class = data_store.save_class({
        "id": str(uuid.uuid4()),
        "teacher_id": teacher_id,
        "title": req.title.strip(),
        "code": code,
        "academic_term": req.academic_term or "Fall 2026",
    })
    all_students = get_real_students(teacher_id=teacher_id)
    real_students = [s for s in all_students if str(s.get("selected_teacher_id")) == teacher_id]
    return {
        **new_class,
        "enrolled_students": real_students,
    }


@router.get("/students")
async def get_all_registered_students(user: Dict[str, Any] = Depends(require_role("TEACHER"))):
    """Direct query endpoint for educators to inspect their assigned students."""
    teacher_id = str(user["id"])
    all_students = get_real_students(teacher_id=teacher_id)
    return [s for s in all_students if str(s.get("selected_teacher_id")) == teacher_id]


@router.get("/list")
async def list_available_educators():
    """Returns registered educators for selection and onboarding."""
    data_store.sync_profiles()
    data_store.sync_courses_and_lessons()
    return [
        {
            "id": str(p["id"]),
            "full_name": p["full_name"],
            "organization": p.get("organization") or "Department of Computer Science & Engineering",
            "courses_count": len([
                c for c in data_store.courses.values()
                if str(c.get("teacher_id")) == str(p["id"]) and c.get("is_published", False)
            ]),
        }
        for p in data_store.profiles.values()
        if (p.get("role") or "").strip().upper() == "TEACHER"
    ]
