from fastapi import APIRouter, HTTPException, Depends, status
from typing import Dict, Any, Optional
import uuid
from datetime import datetime, timezone
from app.models.schemas import LessonCreate, LessonUpdate
from app.repositories.store import data_store
from app.core.security import get_current_user, require_role

router = APIRouter(prefix="/api/lessons", tags=["Lessons"])


def _resolve_lesson_course_id(lesson: Dict[str, Any]) -> Optional[str]:
    if lesson.get("course_id"):
        return str(lesson["course_id"])
    mod = data_store.modules.get(str(lesson.get("module_id") or ""))
    if mod and mod.get("course_id"):
        return str(mod["course_id"])
    return None


@router.get("/{lesson_id}")
async def get_lesson(lesson_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    data_store.sync_courses_and_lessons()
    data_store.sync_quizzes()
    lesson = data_store.lessons.get(lesson_id)
    if not lesson:
        for l in data_store.lessons.values():
            if l.get("slug") == lesson_id:
                lesson = l
                break

    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")

    course_id = _resolve_lesson_course_id(lesson)
    course = data_store.courses.get(str(course_id)) if course_id else None
    role = (user.get("role") or "").strip().upper()
    user_id = str(user["id"])
    is_owner_or_admin = role == "ADMIN" or (course and str(course.get("teacher_id")) == user_id)

    if not lesson.get("is_published", False) and not is_owner_or_admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Lesson is not published yet.")

    lesson_quizzes = []
    for q in data_store.quizzes.values():
        if str(q.get("lesson_id")) == str(lesson["id"]):
            lesson_quizzes.append({
                "id": q["id"],
                "lesson_id": q["lesson_id"],
                "title": q["title"],
                "description": q["description"],
                "passing_score": q["passing_score"],
                "questions": [
                    {
                        "id": qn["id"],
                        "question_text": qn["question_text"],
                        "question_type": qn["question_type"],
                        "options": qn["options"],
                    }
                    for qn in q.get("questions", [])
                ],
            })

    lesson_quiz = lesson_quizzes[0] if lesson_quizzes else None
    course_title = course["title"] if course else "Python Fundamentals"
    return {
        **lesson,
        "course_id": course_id,
        "course_title": course_title,
        "quiz": lesson_quiz,
        "quizzes": lesson_quizzes,
    }


@router.post("")
async def create_lesson(req: LessonCreate, user: Dict[str, Any] = Depends(require_role("TEACHER"))):
    module = data_store.modules.get(str(req.module_id))
    if not module:
        raise HTTPException(status_code=404, detail="Module not found")

    course = data_store.courses.get(str(module.get("course_id")))
    if not course:
        raise HTTPException(status_code=404, detail="Parent course not found")

    role = (user.get("role") or "").strip().upper()
    if role != "ADMIN" and str(course.get("teacher_id")) != str(user["id"]):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not own the parent course for this module.",
        )

    new_id = str(uuid.uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()
    new_lesson = {
        "id": new_id,
        "module_id": str(module["id"]),
        "course_id": str(course["id"]),
        "title": req.title.strip(),
        "slug": req.slug.strip(),
        "content_raw": req.content_raw,
        "content_simplified": req.content_simplified or req.content_raw,
        "summary": req.summary or "Lesson overview",
        "order_index": len(data_store.lessons) + 1,
        "estimated_minutes": req.estimated_minutes,
        "audio_transcript": req.summary or req.title,
        "audio_url": None,
        "is_published": False,
        "created_at": now_iso,
        "updated_at": now_iso,
    }
    return data_store.save_lesson(new_lesson)


@router.put("/{lesson_id}")
async def update_lesson(
    lesson_id: str,
    update: LessonUpdate,
    user: Dict[str, Any] = Depends(require_role("TEACHER"))
):
    lesson = data_store.lessons.get(lesson_id)
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")

    course_id = _resolve_lesson_course_id(lesson)
    course = data_store.courses.get(str(course_id)) if course_id else None
    role = (user.get("role") or "").strip().upper()
    if role != "ADMIN" and (not course or str(course.get("teacher_id")) != str(user["id"])):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not own this lesson.",
        )

    updates = update.model_dump(exclude_unset=True)
    lesson_copy = dict(lesson)

    if "module_id" in updates and updates["module_id"] is not None:
        target_mod = data_store.modules.get(str(updates["module_id"]))
        if not target_mod:
            raise HTTPException(status_code=404, detail="Target module not found")
        target_course = data_store.courses.get(str(target_mod.get("course_id")))
        if role != "ADMIN" and (not target_course or str(target_course.get("teacher_id")) != str(user["id"])):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not own the target module's course.",
            )
        lesson_copy["course_id"] = str(target_course["id"])

    lesson_copy.update(updates)
    lesson_copy["updated_at"] = datetime.now(timezone.utc).isoformat()
    return data_store.save_lesson(lesson_copy)
