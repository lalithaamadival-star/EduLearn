from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException
from typing import Dict, Any, Optional
from app.repositories.store import data_store
from app.core.security import get_current_user

router = APIRouter(prefix="/api/students", tags=["Student Portal Data"])

class SelectTeacherRequest(BaseModel):
    teacher_id: str

@router.post("/select-teacher")
async def select_teacher(req: SelectTeacherRequest, user: Dict[str, Any] = Depends(get_current_user)):
    """Allows student to select or switch their primary educator."""
    data_store.sync_profiles()
    teacher = data_store.profiles.get(req.teacher_id)
    if not teacher or (teacher.get("role") or "").strip().upper() != "TEACHER":
        raise HTTPException(status_code=404, detail="Selected educator not found.")

    student_id = str(user["id"])
    data_store.update_student_selected_teacher(student_id, req.teacher_id)
    return {
        "status": "success",
        "selected_teacher": {
            "id": str(teacher["id"]),
            "full_name": teacher["full_name"],
            "email": teacher["email"],
            "organization": teacher.get("organization") or "Department of Computer Science & Engineering"
        }
    }

@router.get("/dashboard")
async def get_student_dashboard(
    teacher_id: Optional[str] = None,
    user: Dict[str, Any] = Depends(get_current_user)
):
    """
    Real student personalized learning workspace telemetry:
    - Scoped strictly to the active selected educator
    - Switching teacher updates courses, continue learning, assignments, and study documents
    - Multi-educator selection telemetry
    """
    student_id = str(user["id"])
    data_store.sync_profiles()
    data_store.sync_courses_and_lessons()
    data_store.sync_document_jobs()
    data_store.sync_assignments()
    data_store.sync_learning_telemetry()

    current_profile = data_store.profiles.get(student_id, user)

    # 1. Look up all real registered teachers
    teachers = [
        p for p in data_store.profiles.values()
        if (p.get("role") or "").strip().upper() == "TEACHER"
    ]

    # Resolve active selected teacher
    target_tid = teacher_id or current_profile.get("selected_teacher_id")
    primary_teacher = None
    if target_tid:
        primary_teacher = data_store.profiles.get(str(target_tid))

    # If teacher_id passed and valid, update student preference in database
    if teacher_id and primary_teacher and (primary_teacher.get("role") or "").strip().upper() == "TEACHER":
        data_store.update_student_selected_teacher(student_id, teacher_id)

    # Fallback to single teacher if only one exists and none was selected
    if not primary_teacher and len(teachers) == 1:
        primary_teacher = teachers[0]

    # 2. Scope published courses and study documents to the selected teacher
    if primary_teacher:
        t_id_str = str(primary_teacher["id"])
        published_courses = [
            c for c in data_store.courses.values()
            if c.get("is_published", False) and str(c.get("teacher_id")) == t_id_str
        ]
        # Study documents uploaded and approved by this teacher
        study_documents = []
        for d in data_store.document_jobs.values():
            doc_status = (d.get("status") or "").strip().upper()
            if (
                str(d.get("teacher_id")) == t_id_str
                and d.get("is_shared_with_students", False)
                and doc_status in ("READY", "PUBLISHED")
            ):
                d_copy = dict(d)
                d_copy.pop("file_path", None)
                struct = d_copy.get("extracted_structure") or {}
                if isinstance(struct, dict):
                    struct_copy = dict(struct)
                    struct_copy.pop("file_path", None)
                    d_copy["extracted_structure"] = struct_copy
                acc_out = d_copy.get("accessible_output") or {}
                if not d_copy.get("title"):
                    d_copy["title"] = struct.get("title") or d_copy.get("file_name", "Study Document")
                if not d_copy.get("extracted_markdown") and isinstance(acc_out, dict):
                    d_copy["extracted_markdown"] = acc_out.get("markdown_content") or ""
                if not d_copy.get("markdown_preview"):
                    md = d_copy.get("extracted_markdown") or ""
                    d_copy["markdown_preview"] = (md[:280] + "...") if len(md) > 280 else md
                if not d_copy.get("concepts_detected"):
                    raw_c = struct.get("key_concepts") or []
                    d_copy["concepts_detected"] = [
                        c.get("term", "") if isinstance(c, dict) else str(c) for c in raw_c if c
                    ]
                study_documents.append(d_copy)
    else:
        published_courses = []
        study_documents = []

    course_ids = {str(c["id"]) for c in published_courses}
    teacher_lessons = [
        l for l in data_store.lessons.values()
        if str(l.get("course_id")) in course_ids and l.get("is_published", False)
    ]
    total_lessons = len(teacher_lessons)

    continue_learning = None
    if published_courses:
        first_course = published_courses[0]
        c_id = str(first_course["id"])
        course_lessons = [
            l for l in data_store.lessons.values()
            if str(l.get("course_id")) == c_id and l.get("is_published", False)
        ]
        course_lessons.sort(key=lambda x: x.get("order_index") or 0)

        if course_lessons:
            target_lesson = next(
                (
                    les for les in course_lessons
                    if not (data_store.get_learning_progress(student_id, str(les["id"])) or {}).get("is_completed")
                ),
                course_lessons[0],
            )
            lp = data_store.get_learning_progress(student_id, str(target_lesson["id"]))
            is_done = bool(lp and lp.get("is_completed"))

            continue_learning = {
                "has_content": True,
                "course_title": first_course["title"],
                "lesson_title": target_lesson["title"],
                "lesson_slug": target_lesson["slug"],
                "course_slug": first_course["slug"],
                "estimated_minutes": target_lesson.get("estimated_minutes", 15),
                "progress_percentage": 100 if is_done else 0
            }

    # 3. Real per-student assignments scoped to this educator's curriculum
    pending_assignments = []
    for a in data_store.assignments:
        c_id_match = str(a.get("course_id")) in course_ids
        t_id_match = primary_teacher and (str(a.get("teacher_id")) == str(primary_teacher["id"]))
        if c_id_match or t_id_match:
            projected = data_store.project_assignment_for_student(a, student_id)
            if projected.get("status") == "ASSIGNED":
                c = data_store.courses.get(str(projected.get("course_id")))
                if c:
                    projected["course_title"] = c.get("title")
                    projected["course_slug"] = c.get("slug")
                pending_assignments.append(projected)

    # 4. Student notes and bookmarks (strictly owned by student_id)
    student_notes = [
        n for n in data_store.notes
        if str(n.get("student_id", "")) == student_id
    ]
    student_bookmarks = [
        b for b in data_store.bookmarks
        if str(b.get("student_id", "")) == student_id
    ]

    # 5. Real per-student progress calculation
    student_completed_ids = data_store.get_student_completed_lesson_ids(student_id)
    teacher_lesson_ids = {str(l["id"]) for l in teacher_lessons}
    completed_lessons = len(student_completed_ids.intersection(teacher_lesson_ids))
    overall_percentage = round((completed_lessons / total_lessons * 100), 1) if total_lessons > 0 else 0

    return {
        "student": user,
        "assigned_teacher": {
            "id": str(primary_teacher["id"]),
            "full_name": primary_teacher["full_name"],
            "email": primary_teacher["email"],
            "organization": primary_teacher.get("organization") or "Department of Computer Science & Engineering"
        } if primary_teacher else None,
        "instructors": [
            {
                "id": str(t["id"]),
                "full_name": t["full_name"],
                "email": t["email"],
                "organization": t.get("organization") or "Department of Computer Science & Engineering",
                "courses_count": len([
                    c for c in data_store.courses.values()
                    if str(c.get("teacher_id")) == str(t["id"]) and c.get("is_published", False)
                ])
            } for t in teachers
        ],
        "continue_learning": continue_learning,
        "upcoming_assignments": pending_assignments,
        "study_documents": study_documents,
        "courses_count": len(published_courses),
        "recent_notes": student_notes[:5],
        "bookmarks": student_bookmarks[:5],
        "overall_progress": {
            "completed_lessons": completed_lessons,
            "total_lessons": total_lessons,
            "percentage": overall_percentage
        }
    }
