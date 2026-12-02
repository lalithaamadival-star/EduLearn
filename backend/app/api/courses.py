import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException, Depends, status
from typing import Dict, Any, Optional
from app.models.schemas import CourseCreate, CourseUpdate, ModuleCreate
from app.repositories.store import data_store
from app.core.security import get_current_user, require_role

router = APIRouter(prefix="/api/courses", tags=["Courses"])


def enrich_course_with_teacher(course: Dict[str, Any]) -> Dict[str, Any]:
    c = dict(course)
    t_id = str(c.get("teacher_id") or "")
    teacher = data_store.profiles.get(t_id)

    if not teacher and t_id:
        data_store.sync_profiles()
        teacher = data_store.profiles.get(t_id)

    c["instructor_name"] = teacher["full_name"] if teacher else "Faculty Educator"
    c["instructor_email"] = teacher.get("email") if teacher else None
    c["instructor_organization"] = teacher.get("organization") if teacher else "Department of Computing"
    return c


@router.get("")
async def list_courses(
    teacher_id: Optional[str] = None,
    user: Dict[str, Any] = Depends(get_current_user)
):
    data_store.sync_courses_and_lessons()
    data_store.sync_profiles()
    role = (user.get("role") or "").strip().upper()
    user_id = str(user["id"])
    effective_tid = teacher_id
    if role == "TEACHER" and not teacher_id:
        effective_tid = user_id

    courses = []
    for c in data_store.courses.values():
        is_owner = str(c.get("teacher_id")) == user_id
        if role not in ("TEACHER", "ADMIN") and not c.get("is_published", False):
            continue
        if role == "TEACHER" and effective_tid and effective_tid != user_id and not is_owner and not c.get("is_published", False):
            continue
        courses.append(enrich_course_with_teacher(c))

    if effective_tid and effective_tid != "ALL":
        courses = [c for c in courses if str(c.get("teacher_id")) == str(effective_tid)]
    return courses


@router.get("/{course_id}")
async def get_course_detail(course_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    data_store.sync_courses_and_lessons()
    course = data_store.courses.get(course_id)
    if not course:
        for c in data_store.courses.values():
            if c.get("slug") == course_id:
                course = c
                break

    if not course:
        raise HTTPException(status_code=404, detail="Course not found")

    role = (user.get("role") or "").strip().upper()
    user_id = str(user["id"])
    is_owner_or_admin = role == "ADMIN" or str(course.get("teacher_id")) == user_id

    if not course.get("is_published", False) and not is_owner_or_admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Course is not published yet.")

    enriched = enrich_course_with_teacher(course)
    c_id = str(course["id"])

    raw_modules = [dict(m) for m in data_store.modules.values() if str(m.get("course_id")) == c_id]
    raw_modules.sort(key=lambda x: x.get("order_index") or 0)

    for mod in raw_modules:
        m_id = str(mod["id"])
        lessons = [
            dict(l) for l in data_store.lessons.values()
            if str(l.get("module_id")) == m_id and (is_owner_or_admin or l.get("is_published", False))
        ]
        lessons.sort(key=lambda x: x.get("order_index") or 0)
        mod["lessons"] = lessons

    return {
        **enriched,
        "modules": raw_modules,
    }


@router.post("")
async def create_course(req: CourseCreate, user: Dict[str, Any] = Depends(require_role("TEACHER"))):
    clean_slug = req.slug.strip()
    if any(c.get("slug") == clean_slug for c in data_store.courses.values()):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Course slug already exists.")

    new_id = str(uuid.uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()
    new_course = {
        "id": new_id,
        "teacher_id": str(user["id"]),
        "title": req.title.strip(),
        "slug": clean_slug,
        "description": req.description,
        "category": req.category,
        "difficulty_level": req.difficulty_level,
        "is_published": bool(req.is_published),
        "enrollment_count": 0,
        "completion_rate": 0,
        "created_at": now_iso,
        "updated_at": now_iso,
    }
    saved_course = data_store.save_course(new_course)

    modules_created = []
    mod_title = (req.default_module_title or "").strip()
    if mod_title:
        default_mod = data_store.save_module({
            "id": str(uuid.uuid4()),
            "course_id": new_id,
            "title": mod_title,
            "description": f"Introductory module for {req.title.strip()}",
            "order_index": 1,
            "created_at": now_iso,
        })
        modules_created.append(default_mod)

    result = dict(saved_course)
    result["modules"] = modules_created
    return result


@router.post("/{course_id}/modules")
async def create_course_module(
    course_id: str,
    req: ModuleCreate,
    user: Dict[str, Any] = Depends(require_role("TEACHER")),
):
    data_store.sync_courses_and_lessons()
    course = data_store.courses.get(course_id)
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")

    role = (user.get("role") or "").strip().upper()
    if role != "ADMIN" and str(course.get("teacher_id")) != str(user["id"]):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not own this course.")

    existing = [m for m in data_store.modules.values() if str(m.get("course_id")) == str(course_id)]
    next_order = req.order_index if req.order_index is not None else (len(existing) + 1)
    now_iso = datetime.now(timezone.utc).isoformat()
    saved_mod = data_store.save_module({
        "id": str(uuid.uuid4()),
        "course_id": str(course_id),
        "title": req.title.strip(),
        "description": (req.description or "").strip(),
        "order_index": next_order,
        "created_at": now_iso,
    })
    return saved_mod


@router.put("/{course_id}")
async def update_course(
    course_id: str,
    update: CourseUpdate,
    user: Dict[str, Any] = Depends(require_role("TEACHER"))
):
    course = data_store.courses.get(course_id)
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")

    role = (user.get("role") or "").strip().upper()
    if role != "ADMIN" and str(course.get("teacher_id")) != str(user["id"]):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not own this course.",
        )

    course_copy = dict(course)
    course_copy.update(update.model_dump(exclude_unset=True))
    course_copy["updated_at"] = datetime.now(timezone.utc).isoformat()
    return data_store.save_course(course_copy)
