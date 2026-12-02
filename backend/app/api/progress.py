from typing import Dict, Any
from fastapi import APIRouter, Depends, HTTPException
from app.core.security import get_current_user
from app.models.schemas import (
    BookmarkCreateRequest,
    NoteCreateRequest,
    RevisionCreateRequest,
)
from app.repositories.store import data_store

router = APIRouter(prefix="/api/progress", tags=["Learning Progress & Revision"])


@router.get("")
async def get_progress_overview(user: Dict[str, Any] = Depends(get_current_user)):
    """
    Returns per-student learning progress, bookmarks, notes, and revision targets.
    """
    data_store.sync_courses_and_lessons()
    data_store.sync_learning_telemetry()

    student_id = str(user["id"])
    published_courses = [c for c in data_store.courses.values() if c.get("is_published", False)]
    published_lessons = [l for l in data_store.lessons.values() if l.get("is_published", False)]
    total_courses = len(published_courses)
    total_lessons = len(published_lessons)

    completed_ids = data_store.get_student_completed_lesson_ids(student_id)
    published_lesson_ids = {str(l["id"]) for l in published_lessons}
    completed_lessons = len(completed_ids.intersection(published_lesson_ids))
    overall_percentage = round((completed_lessons / max(total_lessons, 1)) * 100) if total_lessons > 0 else 0

    user_quizzes = [
        q for q in data_store.quiz_attempts
        if str(q.get("student_id", "")) == student_id
    ]
    user_revision = [
        r for r in data_store.revision_records
        if str(r.get("student_id", "")) == student_id
    ]
    user_notes = [
        n for n in data_store.notes
        if str(n.get("student_id", "")) == student_id
    ]
    user_bookmarks = [
        b for b in data_store.bookmarks
        if str(b.get("student_id", "")) == student_id
    ]

    recommendations = []
    for c in published_courses:
        c_slug = c.get("slug")
        c_id = str(c.get("id"))
        course_lessons = [
            l for l in published_lessons
            if str(l.get("course_id")) == c_id
        ]
        course_lessons.sort(key=lambda l: l.get("order_index") or 0)
        for l in course_lessons:
            lp = data_store.get_learning_progress(student_id, str(l["id"]))
            if not (lp and lp.get("is_completed")):
                recommendations.append({
                    "id": f"rec-{l.get('id')}",
                    "title": f"Study: {l.get('title')}",
                    "reason": f"Next topic in {c.get('title')}.",
                    "action_route": f"/courses/{c_slug}/lessons/{l.get('slug')}",
                })
                break
        if len(recommendations) >= 2:
            break

    return {
        "overall_mastery_percentage": overall_percentage,
        "completed_lessons_count": completed_lessons,
        "total_lessons_count": total_lessons,
        "active_courses_count": total_courses,
        "quiz_attempts": user_quizzes,
        "revision_records": user_revision,
        "recent_notes": user_notes,
        "bookmarks": user_bookmarks,
        "recommendations": recommendations,
    }


@router.post("/lesson/{lesson_id}/complete")
async def mark_lesson_complete(lesson_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    data_store.sync_courses_and_lessons()
    if lesson_id not in data_store.lessons:
        raise HTTPException(status_code=404, detail="Lesson not found")
    data_store.save_learning_progress(lesson_id=lesson_id, student_id=str(user["id"]))
    return {"status": "COMPLETED", "lesson_id": lesson_id, "is_completed": True}


@router.post("/bookmarks")
async def create_bookmark(req: BookmarkCreateRequest, user: Dict[str, Any] = Depends(get_current_user)):
    data_store.sync_courses_and_lessons()
    lesson = data_store.lessons.get(req.lesson_id)
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    return data_store.save_bookmark(
        student_id=str(user["id"]),
        lesson_id=req.lesson_id,
        lesson_title=req.lesson_title or lesson.get("title"),
        section=req.section,
    )


@router.delete("/bookmarks/{bookmark_id}")
async def remove_bookmark(bookmark_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    removed = data_store.delete_bookmark(student_id=str(user["id"]), bookmark_id=bookmark_id)
    if not removed:
        raise HTTPException(status_code=404, detail="Bookmark not found")
    return {"status": "deleted", "id": bookmark_id}


@router.post("/notes")
async def create_note(req: NoteCreateRequest, user: Dict[str, Any] = Depends(get_current_user)):
    if not req.content.strip():
        raise HTTPException(status_code=400, detail="Note content cannot be empty.")
    data_store.sync_courses_and_lessons()
    lesson = data_store.lessons.get(req.lesson_id)
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    return data_store.save_note(
        student_id=str(user["id"]),
        lesson_id=req.lesson_id,
        content=req.content,
        lesson_title=req.lesson_title or lesson.get("title"),
    )


@router.delete("/notes/{note_id}")
async def remove_note(note_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    removed = data_store.delete_note(student_id=str(user["id"]), note_id=note_id)
    if not removed:
        raise HTTPException(status_code=404, detail="Note not found")
    return {"status": "deleted", "id": note_id}


@router.post("/revision")
async def create_revision_item(req: RevisionCreateRequest, user: Dict[str, Any] = Depends(get_current_user)):
    return data_store.create_revision_item(
        student_id=str(user["id"]),
        course_title=req.course_title,
        topic=req.topic,
        reason=req.reason,
        recommended_action=req.recommended_action,
    )


@router.post("/revision/{item_id}/toggle")
async def toggle_revision_status(item_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    data_store.sync_learning_telemetry()
    updated = data_store.toggle_revision_item(student_id=str(user["id"]), item_id=item_id)
    if not updated:
        raise HTTPException(status_code=404, detail="Revision item not found")
    return updated
