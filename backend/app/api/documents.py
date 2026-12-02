import os
import re
import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, UploadFile, File, Form, Query, Depends, HTTPException, status
from fastapi.responses import FileResponse
from typing import Dict, Any, Optional
import httpx
from app.core.config import settings
from app.models.schemas import DocumentReviewUpdateRequest
from app.services.ocr.gemini_service import gemini_document_service
from app.repositories.store import data_store, _clean_markdown_preview
from app.core.security import require_role, get_current_user
from app.core.logging import logger

router = APIRouter(prefix="/api/documents", tags=["Document Intelligence & OCR"])

UPLOAD_DIR = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    "uploads",
)
os.makedirs(UPLOAD_DIR, exist_ok=True)
UPLOAD_ROOT = os.path.realpath(UPLOAD_DIR)
MAX_UPLOAD_BYTES = settings.MAX_UPLOAD_BYTES
_STORAGE_BUCKET = "documents"


async def _backup_to_supabase_storage(object_name: str, data: bytes, mime_type: str):
    if not settings.SUPABASE_URL or not settings.SUPABASE_SERVICE_ROLE_KEY:
        return
    url = f"{settings.SUPABASE_URL.rstrip('/')}/storage/v1/object/{_STORAGE_BUCKET}/{object_name}"
    headers = {
        "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY}",
        "apikey": settings.SUPABASE_SERVICE_ROLE_KEY,
        "Content-Type": mime_type or "application/octet-stream",
        "x-upsert": "true",
    }
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(url, headers=headers, content=data)
            if resp.status_code not in (200, 201):
                logger.warning(f"Supabase storage backup note ({resp.status_code}): {resp.text[:160]}")
    except Exception as e:
        logger.warning(f"Supabase storage backup skipped: {e}")


async def _restore_from_supabase_storage(object_name: str, dest_path: str) -> bool:
    if not settings.SUPABASE_URL or not settings.SUPABASE_SERVICE_ROLE_KEY:
        return False
    url = f"{settings.SUPABASE_URL.rstrip('/')}/storage/v1/object/{_STORAGE_BUCKET}/{object_name}"
    headers = {
        "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY}",
        "apikey": settings.SUPABASE_SERVICE_ROLE_KEY,
    }
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.get(url, headers=headers)
            if resp.status_code == 200 and resp.content:
                with open(dest_path, "wb") as f_out:
                    f_out.write(resp.content)
                return True
    except Exception as e:
        logger.warning(f"Supabase storage restore failed for {object_name}: {e}")
    return False


async def _delete_from_supabase_storage(object_name: str):
    if not object_name or not settings.SUPABASE_URL or not settings.SUPABASE_SERVICE_ROLE_KEY:
        return
    url = f"{settings.SUPABASE_URL.rstrip('/')}/storage/v1/object/{_STORAGE_BUCKET}/{object_name}"
    headers = {
        "Authorization": f"Bearer {settings.SUPABASE_SERVICE_ROLE_KEY}",
        "apikey": settings.SUPABASE_SERVICE_ROLE_KEY,
    }
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.delete(url, headers=headers)
            if resp.status_code not in (200, 204, 404):
                logger.warning(f"Supabase storage delete note ({resp.status_code}): {resp.text[:160]}")
    except Exception as e:
        logger.warning(f"Supabase storage delete skipped for {object_name}: {e}")


def _safe_filename(raw_name: Optional[str]) -> str:
    base = os.path.basename(raw_name or "document.bin")
    cleaned = re.sub(r"[^a-zA-Z0-9._-]", "_", base).strip("._")
    return cleaned or "document.bin"


def _safe_doc_response(job: Dict[str, Any]) -> Dict[str, Any]:
    """Returns a copy of a document job without exposing internal server filesystem paths."""
    doc_copy = dict(job)
    doc_copy.pop("file_path", None)
    struct = doc_copy.get("extracted_structure")
    if isinstance(struct, dict):
        struct_copy = dict(struct)
        struct_copy.pop("file_path", None)
        doc_copy["extracted_structure"] = struct_copy
    return doc_copy


def _authorize_document_access(job: Dict[str, Any], user: Dict[str, Any]):
    role = (user.get("role") or "").strip().upper()
    user_id = str(user["id"])
    if role == "ADMIN":
        return
    if role == "TEACHER":
        if str(job.get("teacher_id")) != user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to access this educator's document.",
            )
        return

    is_shared = bool(job.get("is_shared_with_students", False))
    doc_status = (job.get("status") or "").strip().upper()
    if not is_shared or doc_status not in ("READY", "PUBLISHED"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This study document has not been published for student access.",
        )


def _resolve_job_disk_path(job: Dict[str, Any], job_id: str) -> str:
    """Resolves a document's physical file path strictly constrained inside UPLOAD_ROOT."""
    struct = job.get("extracted_structure") or {}
    file_name = job.get("file_name") or "document.bin"
    safe_name = _safe_filename(file_name)
    raw_name_underscore = os.path.basename(file_name).replace(" ", "_")

    candidates = [
        struct.get("file_path"),
        job.get("file_path"),
        os.path.join(UPLOAD_ROOT, f"{job_id}_{safe_name}"),
        os.path.join(UPLOAD_ROOT, f"{job_id}_{raw_name_underscore}"),
    ]

    for candidate in candidates:
        if not candidate:
            continue
        real_candidate = os.path.realpath(candidate)
        if os.path.commonpath([UPLOAD_ROOT, real_candidate]) == UPLOAD_ROOT and os.path.isfile(real_candidate):
            return real_candidate

    safe_prefix = os.path.basename(job_id)
    for fname in os.listdir(UPLOAD_ROOT):
        if fname.startswith(safe_prefix):
            real_candidate = os.path.realpath(os.path.join(UPLOAD_ROOT, fname))
            if os.path.commonpath([UPLOAD_ROOT, real_candidate]) == UPLOAD_ROOT and os.path.isfile(real_candidate):
                return real_candidate

    raise HTTPException(status_code=404, detail="Original physical file not found on server")


def _enrich_document_for_view(raw_job: Dict[str, Any]) -> Dict[str, Any]:
    doc_copy = _safe_doc_response(raw_job)
    t_id = str(doc_copy.get("teacher_id") or "")
    teacher = data_store.profiles.get(t_id)
    doc_copy["teacher_name"] = teacher["full_name"] if teacher else "Faculty Educator"
    doc_copy["teacher_email"] = teacher.get("email") if teacher else None
    doc_copy["teacher_organization"] = (
        teacher.get("organization") if teacher else "Department of Computer Science & Engineering"
    )
    struct = doc_copy.get("extracted_structure") or {}
    acc_out = doc_copy.get("accessible_output") or {}
    jid = str(doc_copy.get("job_id") or "")

    doc_copy["file_url"] = f"/api/documents/{jid}/file"
    doc_copy["download_url"] = f"/api/documents/{jid}/download"
    doc_copy["file_size"] = struct.get("file_size") or doc_copy.get("file_size")
    doc_copy["mime_type"] = struct.get("mime_type") or doc_copy.get("mime_type")

    if not doc_copy.get("title"):
        doc_copy["title"] = struct.get("title") or doc_copy.get("file_name", "Study Document")
    if not doc_copy.get("extracted_markdown") and isinstance(acc_out, dict):
        doc_copy["extracted_markdown"] = acc_out.get("markdown_content") or ""

    raw_md = doc_copy.get("extracted_markdown") or ""
    doc_copy["markdown_preview"] = _clean_markdown_preview(raw_md)

    if not doc_copy.get("concepts_detected"):
        raw_c = struct.get("key_concepts") or []
        doc_copy["concepts_detected"] = [
            c.get("term", "") if isinstance(c, dict) else str(c) for c in raw_c if c
        ]
    return doc_copy


@router.post("/upload")
async def upload_document(
    file: UploadFile = File(...),
    course_id: Optional[str] = Form(None),
    user: Dict[str, Any] = Depends(require_role("TEACHER")),
):
    """
    Teacher uploads PDF, DOCX, PPTX, or Image.
    Persists physical file safely, runs OCR extraction, enters NEEDS_REVIEW (unshared until approved).
    """
    teacher_id = str(user["id"])
    role = (user.get("role") or "").strip().upper()
    selected_course_title = None
    if course_id:
        data_store.sync_courses_and_lessons()
        course = data_store.courses.get(str(course_id))
        if not course:
            raise HTTPException(status_code=404, detail="Target course not found")
        if role != "ADMIN" and str(course.get("teacher_id")) != teacher_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not own the selected target course.",
            )
        selected_course_title = course.get("title")

    # Stream file upload in bounded 1 MB chunks to reject oversized uploads before buffering in RAM
    chunks = []
    total_size = 0
    chunk_size = 1024 * 1024
    max_bytes = settings.MAX_UPLOAD_BYTES
    while True:
        chunk = await file.read(chunk_size)
        if not chunk:
            break
        total_size += len(chunk)
        if total_size > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"Uploaded file exceeds {max(1, max_bytes // (1024 * 1024))} MB size limit.",
            )
        chunks.append(chunk)
    content_bytes = b"".join(chunks)

    job_id = str(uuid.uuid4())
    display_filename = os.path.basename(file.filename or "document.bin")
    safe_name = _safe_filename(display_filename)
    saved_filename = f"{job_id}_{safe_name}"
    file_path = os.path.realpath(os.path.join(UPLOAD_ROOT, saved_filename))
    if os.path.commonpath([UPLOAD_ROOT, file_path]) != UPLOAD_ROOT:
        raise HTTPException(status_code=400, detail="Invalid upload filename.")

    try:
        with open(file_path, "wb") as f_out:
            f_out.write(content_bytes)
    except Exception as e:
        logger.error(f"Failed to persist physical file: {e}")
        raise HTTPException(status_code=500, detail="Failed to store uploaded file on server.")

    mime_type = file.content_type or "application/octet-stream"
    await _backup_to_supabase_storage(saved_filename, content_bytes, mime_type)

    text_preview = ""
    if mime_type.startswith("text/") or display_filename.lower().endswith((".txt", ".md", ".csv")):
        text_preview = content_bytes[:8000].decode("utf-8", errors="ignore")

    now_iso = datetime.now(timezone.utc).isoformat()
    file_url = f"/api/documents/{job_id}/file"
    download_url = f"/api/documents/{job_id}/download"
    file_size = len(content_bytes)

    job_payload: Dict[str, Any] = {
        "job_id": job_id,
        "document_id": job_id,
        "teacher_id": teacher_id,
        "file_name": display_filename,
        "status": "PROCESSING",
        "error_message": None,
        "uploaded_at": now_iso,
        "updated_at": now_iso,
        "course_id": course_id,
        "file_path": file_path,
        "file_url": file_url,
        "download_url": download_url,
        "file_size": file_size,
        "mime_type": mime_type,
        "extracted_structure": None,
        "extracted_markdown": "",
        "teacher_notes": None,
        "is_shared_with_students": False,
    }

    try:
        extracted = await gemini_document_service.analyze_document_content(
            file_name=display_filename,
            text_content_or_preview=text_preview,
            file_bytes=content_bytes,
            mime_type=mime_type,
            course_title=selected_course_title,
        )
        job_payload["extracted_structure"] = {
            "title": extracted.get("title", display_filename),
            "headings": extracted.get("headings", []),
            "simplified_summary": extracted.get("simplified_summary", ""),
            "accessibility_notes": extracted.get("accessibility_notes", ""),
            "key_concepts": extracted.get("key_concepts", []),
            "suggested_quiz_questions": extracted.get("suggested_quiz_questions", []),
            "file_url": file_url,
            "download_url": download_url,
            "file_size": file_size,
            "mime_type": mime_type,
            "storage_object": saved_filename,
        }
        job_payload["extracted_markdown"] = extracted.get("markdown_content", "")
        job_payload["markdown_preview"] = _clean_markdown_preview(job_payload["extracted_markdown"])
        job_payload["status"] = "NEEDS_REVIEW"
        job_payload["updated_at"] = datetime.now(timezone.utc).isoformat()
    except Exception as e:
        logger.error(f"Document processing failed: {e}")
        job_payload["status"] = "FAILED"
        job_payload["error_message"] = (
            "Document structure extraction encountered an error. Please try uploading again."
        )

    saved_job = data_store.save_document_job(job_payload)
    return _enrich_document_for_view(saved_job)


@router.get("")
async def list_documents(
    teacher_id: Optional[str] = None,
    user: Dict[str, Any] = Depends(get_current_user),
):
    """
    Returns study documents and OCR materials.
    - Teachers see only their own uploaded materials.
    - Students see only READY/PUBLISHED shared documents uploaded by their selected educator.
    """
    data_store.sync_profiles()
    data_store.sync_document_jobs()
    role = (user.get("role") or "").strip().upper()
    enriched_docs = [_enrich_document_for_view(d) for d in data_store.document_jobs.values()]

    if role == "TEACHER":
        return [d for d in enriched_docs if str(d.get("teacher_id")) == str(user["id"])]
    if role == "ADMIN":
        return enriched_docs

    current_profile = data_store.profiles.get(str(user["id"]), user)
    active_t_id = teacher_id or current_profile.get("selected_teacher_id")
    ready_shared = [
        d for d in enriched_docs
        if d.get("is_shared_with_students", False) and (d.get("status") or "").upper() in ("READY", "PUBLISHED")
    ]
    if active_t_id and active_t_id != "ALL":
        return [d for d in ready_shared if str(d.get("teacher_id")) == str(active_t_id)]
    return ready_shared


@router.get("/{job_id}/file")
async def view_document_file(job_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    """Serves the uploaded physical file inline for authorized users only."""
    if job_id not in data_store.document_jobs:
        data_store.sync_document_jobs()
    if job_id not in data_store.document_jobs:
        raise HTTPException(status_code=404, detail="Document not found")

    job = data_store.document_jobs[job_id]
    _authorize_document_access(job, user)
    try:
        file_path = _resolve_job_disk_path(job, job_id)
    except HTTPException:
        storage_obj = (job.get("extracted_structure") or {}).get("storage_object") or f"{job_id}_{_safe_filename(job.get('file_name'))}"
        restore_dest = os.path.realpath(os.path.join(UPLOAD_ROOT, _safe_filename(storage_obj)))
        if os.path.commonpath([UPLOAD_ROOT, restore_dest]) == UPLOAD_ROOT and await _restore_from_supabase_storage(storage_obj, restore_dest):
            file_path = restore_dest
        else:
            raise

    struct = job.get("extracted_structure") or {}
    file_name = job.get("file_name", "document.pdf")
    lower_name = file_name.lower()
    media_type = struct.get("mime_type") or job.get("mime_type") or "application/pdf"
    if lower_name.endswith(".pdf"):
        media_type = "application/pdf"
    elif lower_name.endswith((".jpg", ".jpeg")):
        media_type = "image/jpeg"
    elif lower_name.endswith(".png"):
        media_type = "image/png"
    elif lower_name.endswith(".webp"):
        media_type = "image/webp"
    elif lower_name.endswith((".txt", ".md")):
        media_type = "text/plain"

    return FileResponse(
        file_path,
        media_type=media_type,
        filename=file_name,
        content_disposition_type="inline",
    )


@router.get("/{job_id}/download")
async def download_document_file(job_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    """Downloads the uploaded physical document for authorized users only."""
    if job_id not in data_store.document_jobs:
        data_store.sync_document_jobs()
    if job_id not in data_store.document_jobs:
        raise HTTPException(status_code=404, detail="Document not found")

    job = data_store.document_jobs[job_id]
    _authorize_document_access(job, user)
    try:
        file_path = _resolve_job_disk_path(job, job_id)
    except HTTPException:
        storage_obj = (job.get("extracted_structure") or {}).get("storage_object") or f"{job_id}_{_safe_filename(job.get('file_name'))}"
        restore_dest = os.path.realpath(os.path.join(UPLOAD_ROOT, _safe_filename(storage_obj)))
        if os.path.commonpath([UPLOAD_ROOT, restore_dest]) == UPLOAD_ROOT and await _restore_from_supabase_storage(storage_obj, restore_dest):
            file_path = restore_dest
        else:
            raise
    file_name = job.get("file_name", "document.pdf")

    return FileResponse(
        file_path,
        media_type="application/octet-stream",
        filename=file_name,
        content_disposition_type="attachment",
    )


@router.get("/{job_id}")
async def get_document_job(job_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    if job_id not in data_store.document_jobs:
        data_store.sync_document_jobs()
    if job_id not in data_store.document_jobs:
        raise HTTPException(status_code=404, detail="Document processing job not found")

    job = data_store.document_jobs[job_id]
    _authorize_document_access(job, user)
    return _enrich_document_for_view(job)


@router.get("/{job_id}/status")
async def get_job_status(job_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    if job_id not in data_store.document_jobs:
        data_store.sync_document_jobs()
    if job_id not in data_store.document_jobs:
        raise HTTPException(status_code=404, detail="Document processing job not found")

    job = data_store.document_jobs[job_id]
    _authorize_document_access(job, user)
    return {
        "job_id": job["job_id"],
        "status": job["status"],
        "error_message": job.get("error_message"),
        "updated_at": job["updated_at"],
    }


@router.put("/{job_id}/review")
async def review_document(
    job_id: str,
    update: DocumentReviewUpdateRequest,
    user: Dict[str, Any] = Depends(require_role("TEACHER")),
):
    data_store.sync_document_jobs()
    if job_id not in data_store.document_jobs:
        raise HTTPException(status_code=404, detail="Document processing job not found")

    data_store.sync_courses_and_lessons()
    job = dict(data_store.document_jobs[job_id])
    role = (user.get("role") or "").strip().upper()
    if role != "ADMIN" and str(job.get("teacher_id")) != str(user["id"]):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not own this document job.",
        )

    if update.extracted_markdown is not None:
        job["extracted_markdown"] = update.extracted_markdown
        job["markdown_preview"] = _clean_markdown_preview(update.extracted_markdown)
    if update.teacher_notes is not None:
        job["teacher_notes"] = update.teacher_notes
    if update.status:
        next_status = update.status.strip().upper()
        if next_status not in ("NEEDS_REVIEW", "READY", "PUBLISHED"):
            raise HTTPException(status_code=400, detail="Unsupported document review status.")
        job["status"] = next_status
        if next_status in ("READY", "PUBLISHED"):
            job["is_shared_with_students"] = True

    job["updated_at"] = datetime.now(timezone.utc).isoformat()
    saved = data_store.save_document_job(job)
    return _enrich_document_for_view(saved)


@router.post("/{job_id}/publish")
async def publish_document_as_lesson(
    job_id: str,
    course_id: Optional[str] = Query(None),
    user: Dict[str, Any] = Depends(require_role("TEACHER")),
):
    """
    Teacher final approval: converts a reviewed document into a published lesson inside the teacher's course.
    """
    data_store.sync_document_jobs()
    if job_id not in data_store.document_jobs:
        raise HTTPException(status_code=404, detail="Document processing job not found")

    data_store.sync_courses_and_lessons()
    job = dict(data_store.document_jobs[job_id])
    role = (user.get("role") or "").strip().upper()
    teacher_id = str(user["id"])

    if role != "ADMIN" and str(job.get("teacher_id")) != teacher_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not own this document job.",
        )

    doc_status = (job.get("status") or "").strip().upper()
    if doc_status in ("QUEUED", "PROCESSING", "FAILED"):
        raise HTTPException(
            status_code=400,
            detail=f"Cannot publish document with status '{doc_status}'. Wait for extraction or review first.",
        )

    # Resolve target course owned by this document's teacher (never borrow another educator's course)
    job_owner_id = str(job.get("teacher_id") or teacher_id)
    effective_course_id = course_id or job.get("course_id")
    target_course = None
    if effective_course_id:
        candidate_c = data_store.courses.get(str(effective_course_id))
        if course_id and not candidate_c:
            raise HTTPException(status_code=404, detail="Target course not found")
        if candidate_c and (role == "ADMIN" or str(candidate_c.get("teacher_id")) == job_owner_id):
            target_course = candidate_c
        elif course_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not own the selected target course.",
            )

    if not target_course:
        for c in data_store.courses.values():
            if str(c.get("teacher_id")) == job_owner_id:
                target_course = c
                break

    if not target_course:
        raise HTTPException(
            status_code=400,
            detail="Create a course in your Teacher workspace before publishing a document as a lesson.",
        )

    target_course_id = str(target_course["id"])
    target_module = next(
        (m for m in data_store.modules.values() if str(m.get("course_id")) == target_course_id),
        None,
    )
    if not target_module:
        target_module = data_store.save_module({
            "id": str(uuid.uuid4()),
            "course_id": target_course_id,
            "title": "Module 1: Imported Documents",
            "description": "Lessons published from educator document uploads.",
            "order_index": 1,
        })
    target_module_id = str(target_module["id"])

    struct = job.get("extracted_structure") or {}
    title = struct.get("title", job["file_name"]) if isinstance(struct, dict) else job["file_name"]
    clean_slug = re.sub(r"[^a-z0-9]+", "-", str(title).lower()).strip("-")[:30] or "lesson"
    lesson_id = str(uuid.uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()

    new_lesson = {
        "id": lesson_id,
        "module_id": target_module_id,
        "course_id": target_course_id,
        "title": title,
        "slug": f"doc-{uuid.uuid4().hex[:6]}-{clean_slug}",
        "content_raw": job.get("extracted_markdown") or "# New Lesson",
        "content_simplified": f"# {title} (Simplified)\n\nThis lesson was converted from reviewed document {job['file_name']}.",
        "summary": f"Imported curriculum material based on {job['file_name']}.",
        "order_index": len(data_store.lessons) + 1,
        "estimated_minutes": 20,
        "audio_transcript": f"Welcome to {title}. This lesson covers material extracted from the course document.",
        "audio_url": None,
        "is_published": True,
        "created_at": now_iso,
        "updated_at": now_iso,
    }

    saved_lesson = data_store.save_lesson(new_lesson)
    job["status"] = "PUBLISHED"
    job["is_shared_with_students"] = True
    job["published_to_lesson_id"] = saved_lesson["id"]
    job["course_id"] = target_course_id
    job["updated_at"] = datetime.now(timezone.utc).isoformat()
    data_store.save_document_job(job)

    return {
        "status": "PUBLISHED",
        "lesson": saved_lesson,
    }


@router.delete("/{job_id}")
async def delete_document_job(
    job_id: str,
    user: Dict[str, Any] = Depends(require_role("TEACHER")),
):
    """Deletes an educator's uploaded document record and cleans up stored files."""
    data_store.sync_document_jobs()
    if job_id not in data_store.document_jobs:
        raise HTTPException(status_code=404, detail="Document not found")

    job = dict(data_store.document_jobs[job_id])
    role = (user.get("role") or "").strip().upper()
    if role != "ADMIN" and str(job.get("teacher_id")) != str(user["id"]):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to delete this document.",
        )

    deleted = data_store.delete_document_job(job_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Document not found")

    # Remove physical file(s) strictly inside UPLOAD_ROOT if present
    try:
        disk_path = _resolve_job_disk_path(job, job_id)
        if os.path.isfile(disk_path):
            os.remove(disk_path)
    except HTTPException:
        pass
    except Exception as e:
        logger.warning(f"Local document file cleanup note for {job_id}: {e}")

    storage_obj = (job.get("extracted_structure") or {}).get("storage_object") or f"{job_id}_{_safe_filename(job.get('file_name'))}"
    await _delete_from_supabase_storage(storage_obj)

    return {
        "status": "DELETED",
        "job_id": job_id,
        "message": f"Document '{job.get('file_name', job_id)}' deleted.",
    }
