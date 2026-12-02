from fastapi import APIRouter, HTTPException, Depends, status
from pydantic import BaseModel
from typing import Dict, Any, Optional
from app.repositories.store import data_store
from app.core.security import get_current_user, require_role

router = APIRouter(prefix="/api/assignments", tags=["Assignments"])


class AssignmentSubmissionRequest(BaseModel):
    submission_content: Optional[str] = None
    submission: Optional[str] = None
    content: Optional[str] = None

    def get_content(self) -> str:
        return (self.submission_content or self.submission or self.content or "").strip()


class AssignmentCreateRequest(BaseModel):
    course_id: str
    title: str
    instructions: str
    due_date: Optional[str] = None
    max_score: Optional[int] = 100


class AssignmentUpdateRequest(BaseModel):
    title: Optional[str] = None
    instructions: Optional[str] = None
    due_date: Optional[str] = None
    max_score: Optional[int] = None


class AssignmentGradeRequest(BaseModel):
    score: int
    feedback: str
    student_id: Optional[str] = None


def _assert_assignment_owner(assignment: Dict[str, Any], user: Dict[str, Any]):
    role = (user.get("role") or "").strip().upper()
    if role == "ADMIN":
        return
    owner_id = assignment.get("teacher_id")
    if not owner_id:
        course = data_store.courses.get(str(assignment.get("course_id") or ""))
        owner_id = course.get("teacher_id") if course else None
    if str(owner_id) != str(user["id"]):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not own this assignment.",
        )


def enrich_assignment(asg: Dict[str, Any]) -> Dict[str, Any]:
    item = dict(asg)
    c_id = str(item.get("course_id") or "")
    course = data_store.courses.get(c_id)
    if course:
        item["course_title"] = course.get("title")
        item["course_slug"] = course.get("slug")
        item["category"] = course.get("category")
        t_id = str(item.get("teacher_id") or course.get("teacher_id") or "")
        teacher = data_store.profiles.get(t_id)
        item["instructor_name"] = teacher["full_name"] if teacher else "Faculty Educator"
        item["instructor_email"] = teacher.get("email") if teacher else None
    return item


@router.get("")
async def list_assignments(
    course_id: Optional[str] = None,
    teacher_id: Optional[str] = None,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """
    Returns coursework assignments.
    - Teachers see their own assignments paired per student submission.
    - Students see assignments scoped to their active educator paired strictly with their own submission.
    """
    data_store.sync_courses_and_lessons()
    data_store.sync_profiles()
    data_store.sync_assignments()
    role = (user.get("role") or "").strip().upper()
    user_id = str(user.get("id"))

    if role == "TEACHER":
        teacher_course_ids = {
            str(c["id"]) for c in data_store.courses.values() if str(c.get("teacher_id")) == user_id
        }
        scoped = [
            a for a in data_store.assignments
            if str(a.get("teacher_id")) == user_id or str(a.get("course_id")) in teacher_course_ids
        ]
        if course_id:
            scoped = [a for a in scoped if str(a.get("course_id")) == str(course_id)]
        return [enrich_assignment(p) for p in data_store.project_assignments_for_teacher(scoped)]

    if role == "ADMIN":
        scoped = list(data_store.assignments)
        if course_id:
            scoped = [a for a in scoped if str(a.get("course_id")) == str(course_id)]
        return [enrich_assignment(p) for p in data_store.project_assignments_for_teacher(scoped)]

    current_profile = data_store.profiles.get(user_id, user)
    active_t_id = teacher_id or current_profile.get("selected_teacher_id")
    scoped = list(data_store.assignments)
    if active_t_id and active_t_id != "ALL":
        teacher_course_ids = {
            str(c["id"]) for c in data_store.courses.values() if str(c.get("teacher_id")) == str(active_t_id)
        }
        scoped = [
            a for a in scoped
            if str(a.get("teacher_id")) == str(active_t_id) or str(a.get("course_id")) in teacher_course_ids
        ]
    if course_id:
        scoped = [a for a in scoped if str(a.get("course_id")) == str(course_id)]

    return [
        enrich_assignment(data_store.project_assignment_for_student(a, user_id))
        for a in scoped
    ]


@router.post("")
async def create_assignment(
    req: AssignmentCreateRequest,
    user: Dict[str, Any] = Depends(require_role("TEACHER")),
):
    course = data_store.courses.get(req.course_id)
    if not course:
        for c in data_store.courses.values():
            if str(c.get("id")) == str(req.course_id) or c.get("slug") == req.course_id:
                course = c
                break

    if not course:
        raise HTTPException(status_code=404, detail="Course not found")

    role = (user.get("role") or "").strip().upper()
    teacher_id = str(user["id"])
    if role != "ADMIN" and str(course.get("teacher_id")) != teacher_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not own this course.",
        )

    new_asg = data_store.create_assignment(
        course_id=str(course["id"]),
        title=req.title,
        instructions=req.instructions,
        teacher_id=str(course.get("teacher_id") or teacher_id),
        due_date=req.due_date,
        max_score=req.max_score or 100,
    )
    return enrich_assignment(new_asg)


@router.put("/{assignment_id}")
async def update_assignment(
    assignment_id: str,
    req: AssignmentUpdateRequest,
    user: Dict[str, Any] = Depends(require_role("TEACHER")),
):
    data_store.sync_courses_and_lessons()
    data_store.sync_profiles()
    data_store.sync_assignments()
    target = next((a for a in data_store.assignments if str(a["id"]) == str(assignment_id)), None)
    if not target:
        raise HTTPException(status_code=404, detail="Assignment not found")
    _assert_assignment_owner(target, user)

    updates = req.model_dump(exclude_unset=True)
    updated = data_store.update_assignment(assignment_id, updates)
    if not updated:
        raise HTTPException(status_code=404, detail="Assignment not found")
    return enrich_assignment(updated)


@router.post("/{assignment_id}/grade")
async def grade_assignment(
    assignment_id: str,
    req: AssignmentGradeRequest,
    user: Dict[str, Any] = Depends(require_role("TEACHER")),
):
    data_store.sync_courses_and_lessons()
    data_store.sync_profiles()
    data_store.sync_assignments()
    target = next((a for a in data_store.assignments if str(a["id"]) == str(assignment_id)), None)
    if not target:
        raise HTTPException(status_code=404, detail="Assignment not found")
    _assert_assignment_owner(target, user)

    updated = data_store.grade_assignment(
        assignment_id=assignment_id,
        score=req.score,
        feedback=req.feedback,
        teacher_id=str(user["id"]),
        student_id=req.student_id,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Assignment submission not found")

    return enrich_assignment(updated)


@router.delete("/{assignment_id}")
async def delete_assignment(
    assignment_id: str,
    user: Dict[str, Any] = Depends(require_role("TEACHER")),
):
    data_store.sync_courses_and_lessons()
    data_store.sync_profiles()
    data_store.sync_assignments()
    target = next((a for a in data_store.assignments if str(a["id"]) == str(assignment_id)), None)
    if not target:
        raise HTTPException(status_code=404, detail="Assignment not found")
    _assert_assignment_owner(target, user)

    success = data_store.delete_assignment(assignment_id)
    if not success:
        raise HTTPException(status_code=404, detail="Assignment not found")
    return {"message": "Assignment deleted successfully"}


@router.post("/{assignment_id}/submit")
async def submit_assignment(
    assignment_id: str,
    req: AssignmentSubmissionRequest,
    user: Dict[str, Any] = Depends(get_current_user),
):
    content = req.get_content()
    if not content:
        raise HTTPException(status_code=400, detail="Submission content cannot be empty.")

    data_store.sync_courses_and_lessons()
    data_store.sync_profiles()
    data_store.sync_assignments()
    student_id = str(user["id"])
    student_name = user.get("full_name") or "Student"
    updated_asg = data_store.save_assignment_submission(
        assignment_id=assignment_id,
        submission_content=content,
        student_id=student_id,
        student_name=student_name,
    )
    if updated_asg:
        return enrich_assignment(updated_asg)

    raise HTTPException(status_code=404, detail="Assignment not found")
