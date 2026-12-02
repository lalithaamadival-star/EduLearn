import json
import os
import re
import threading
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional, Tuple
import psycopg2
from psycopg2 import pool as pg_pool
from psycopg2.extras import RealDictCursor
from app.core.config import settings
from app.core.logging import logger


class DatabasePersistenceError(RuntimeError):
    """Raised when a required PostgreSQL persistence operation fails."""


def _clean_markdown_preview(raw_md: str) -> str:
    """Strips markdown headings and bold stars for clean card preview text."""
    if not raw_md:
        return "Curriculum study notes verified for accessible multi-sensory learning."
    cleaned = re.sub(r'^\s*#{1,6}\s*', '', raw_md, flags=re.MULTILINE)
    cleaned = re.sub(r'\*{1,2}([^*]+)\*{1,2}', r'\1', cleaned)
    cleaned = re.sub(r'\s+', ' ', cleaned).strip()
    return (cleaned[:280] + "...") if len(cleaned) > 280 else cleaned


def _ensure_uuid(raw_id: Any, scope: str) -> str:
    """Returns a valid UUID string, deterministically deriving one when non-UUID tokens appear."""
    if raw_id is not None:
        text = str(raw_id).strip()
        if text:
            try:
                return str(uuid.UUID(text))
            except (ValueError, AttributeError, TypeError):
                return str(uuid.uuid5(uuid.NAMESPACE_URL, f"accessed:{scope}:{text}"))
    return str(uuid.uuid4())


class LiveSupabaseDataStore:
    """
    Production Persistence Repository matched 1:1 with the live Supabase PostgreSQL schema.
    Maintains isolated per-student caches and fails loudly on DB write failures.
    """

    def __init__(self):
        self.profiles: Dict[str, Dict[str, Any]] = {}
        self.accessibility_preferences: Dict[str, Dict[str, Any]] = {}
        self.courses: Dict[str, Dict[str, Any]] = {}
        self.modules: Dict[str, Dict[str, Any]] = {}
        self.lessons: Dict[str, Dict[str, Any]] = {}
        self.quizzes: Dict[str, Dict[str, Any]] = {}
        self.quiz_attempts: List[Dict[str, Any]] = []
        self.assignments: List[Dict[str, Any]] = []
        self.assignment_submissions: Dict[Tuple[str, str], Dict[str, Any]] = {}
        self.document_jobs: Dict[str, Dict[str, Any]] = {}
        self.learning_progress: Dict[Tuple[str, str], Dict[str, Any]] = {}
        self.notes: List[Dict[str, Any]] = []
        self.bookmarks: List[Dict[str, Any]] = []
        self.revision_records: List[Dict[str, Any]] = []
        self.classes: List[Dict[str, Any]] = []
        self._has_submissions_table: bool = False
        self._pool: Optional[pg_pool.ThreadedConnectionPool] = None
        self._pool_dsn: str = ""
        self._pool_lock = threading.Lock()
        self._load_lock = threading.Lock()
        self._loaded: bool = False

        self.db_url = settings.DATABASE_URL

    def ensure_loaded(self):
        """Lazily loads initial state from PostgreSQL once when DATABASE_URL is configured."""
        if self._loaded or not self.db_url:
            return
        with self._load_lock:
            if not self._loaded and self.db_url:
                self.load_from_database()
                self._loaded = True

    def _get_pool(self) -> pg_pool.ThreadedConnectionPool:
        if not self.db_url:
            raise ValueError("DATABASE_URL not configured")
        with self._pool_lock:
            if self._pool is None or self._pool_dsn != self.db_url:
                if self._pool is not None:
                    try:
                        self._pool.closeall()
                    except Exception:
                        pass
                self._pool = pg_pool.ThreadedConnectionPool(minconn=1, maxconn=10, dsn=self.db_url)
                self._pool_dsn = self.db_url
            return self._pool

    def close_pool(self):
        """Closes all pooled PostgreSQL connections cleanly on shutdown."""
        with self._pool_lock:
            if self._pool is not None:
                try:
                    self._pool.closeall()
                except Exception:
                    pass
                self._pool = None
                self._pool_dsn = ""

    def check_db_health(self) -> bool:
        """Runs a lightweight SELECT 1 health check against PostgreSQL."""
        if not self.db_url:
            return True
        try:
            with self._connection() as conn:
                with conn.cursor() as cur:
                    cur.execute("SELECT 1;")
                    cur.fetchone()
            return True
        except Exception as e:
            logger.warning(f"Database health probe failed: {e}")
            return False

    def _get_connection(self):
        return self._get_pool().getconn()

    @contextmanager
    def _connection(self, autocommit: bool = False):
        pool = self._get_pool()
        conn = pool.getconn()
        if getattr(conn, "closed", 0):
            pool.putconn(conn, close=True)
            conn = pool.getconn()
        broken = False
        try:
            conn.autocommit = autocommit
            yield conn
            if not autocommit:
                conn.commit()
        except psycopg2.OperationalError:
            broken = True
            raise
        except Exception:
            if not autocommit and not getattr(conn, "closed", 0):
                try:
                    conn.rollback()
                except Exception:
                    broken = True
            raise
        finally:
            try:
                if not getattr(conn, "closed", 0) and not broken:
                    conn.autocommit = False
            except Exception:
                broken = True
            try:
                pool.putconn(conn, close=bool(getattr(conn, "closed", 0) or broken))
            except Exception:
                pass

    def _serialize_row(self, row: Dict[str, Any]) -> Dict[str, Any]:
        """Ensures all UUIDs, datetimes, and JSON structures are JSON-safe."""
        clean = {}
        for k, v in row.items():
            if hasattr(v, "isoformat"):
                clean[k] = v.isoformat()
            elif isinstance(v, (type(None), str, int, float, bool, list, dict)):
                clean[k] = v
            else:
                clean[k] = str(v)
        return clean

    def _hydrate_document_job(self, raw_row: Dict[str, Any]) -> Dict[str, Any]:
        """Normalizes a `public.document_jobs` row into canonical API shape."""
        job = self._serialize_row(raw_row)
        jid = str(job["job_id"])
        struct = job.get("extracted_structure") or {}
        if not isinstance(struct, dict):
            struct = {}
        acc_out = job.get("accessible_output") or {}

        if not job.get("title"):
            job["title"] = struct.get("title") or job.get("file_name", "Study Document")
        if not job.get("extracted_markdown") and isinstance(acc_out, dict):
            job["extracted_markdown"] = acc_out.get("markdown_content") or ""
        if not job.get("course_id") and struct.get("course_id"):
            job["course_id"] = str(struct["course_id"])
        if not job.get("published_to_lesson_id") and struct.get("published_to_lesson_id"):
            job["published_to_lesson_id"] = str(struct["published_to_lesson_id"])
        if not job.get("file_path") and struct.get("file_path"):
            job["file_path"] = struct["file_path"]

        raw_md = job.get("extracted_markdown") or ""
        job["markdown_preview"] = _clean_markdown_preview(raw_md)
        job["file_url"] = f"/api/documents/{jid}/file"
        job["download_url"] = f"/api/documents/{jid}/download"
        job["file_size"] = struct.get("file_size") or job.get("file_size")
        job["mime_type"] = struct.get("mime_type") or job.get("mime_type")

        if not job.get("concepts_detected"):
            raw_concepts = struct.get("key_concepts") or []
            job["concepts_detected"] = [
                c.get("term", "") if isinstance(c, dict) else str(c)
                for c in raw_concepts if c
            ]
        return job

    def _fetch_assignments_and_submissions(
        self, cur
    ) -> Tuple[List[Dict[str, Any]], Dict[Tuple[str, str], Dict[str, Any]], bool]:
        cur.execute("SELECT to_regclass('public.assignment_submissions') AS reg;")
        reg_row = cur.fetchone()
        has_sub_table = bool(reg_row and reg_row.get("reg"))

        cur.execute("SELECT * FROM public.assignments ORDER BY created_at DESC;")
        assignments_list = [self._serialize_row(r) for r in cur.fetchall()]
        submissions_map: Dict[Tuple[str, str], Dict[str, Any]] = {}

        # Load legacy single-row submissions present directly on assignments
        for asg in assignments_list:
            aid = str(asg["id"])
            sid = str(asg.get("student_id") or "").strip()
            st = (asg.get("status") or "ASSIGNED").strip().upper()
            if sid and st in ("SUBMITTED", "GRADED", "RETURNED"):
                student = self.profiles.get(sid)
                submissions_map[(aid, sid)] = {
                    "id": aid,
                    "assignment_id": aid,
                    "student_id": sid,
                    "student_name": asg.get("student_name") or (student.get("full_name") if student else "Enrolled Student"),
                    "submission_content": asg.get("submission_content") or "",
                    "status": st,
                    "score": asg.get("score"),
                    "feedback": asg.get("feedback"),
                    "submitted_at": asg.get("submitted_at"),
                    "graded_at": asg.get("submitted_at") if st == "GRADED" else None,
                }

        # Overlay normalized multi-student assignment_submissions when table exists
        if has_sub_table:
            cur.execute("SELECT * FROM public.assignment_submissions ORDER BY submitted_at DESC;")
            for r in cur.fetchall():
                row = self._serialize_row(r)
                aid = str(row["assignment_id"])
                sid = str(row["student_id"])
                student = self.profiles.get(sid)
                if not row.get("student_name"):
                    row["student_name"] = student.get("full_name") if student else "Enrolled Student"
                submissions_map[(aid, sid)] = row

        return assignments_list, submissions_map, has_sub_table

    def load_from_database(self):
        """Loads all live data directly from the Supabase PostgreSQL database."""
        if not self.db_url:
            logger.warning("No DATABASE_URL configured. Supabase connection bypassed.")
            return

        try:
            with self._connection() as conn:
                with conn.cursor(cursor_factory=RealDictCursor) as cur:
                    # 1. Profiles (explicit safe columns; never cache password_hash)
                    cur.execute("""
                        SELECT id, email, full_name, role, bio, organization, avatar_url,
                               selected_teacher_id, created_at, updated_at
                        FROM public.profiles
                        ORDER BY created_at ASC;
                    """)
                    self.profiles = {str(r["id"]): self._serialize_row(r) for r in cur.fetchall()}

                    # 2. Accessibility Preferences
                    cur.execute("SELECT * FROM public.accessibility_preferences;")
                    self.accessibility_preferences = {
                        str(r["user_id"]): self._serialize_row(r) for r in cur.fetchall()
                    }

                    # 3. Courses
                    cur.execute("SELECT * FROM public.courses ORDER BY created_at ASC;")
                    self.courses = {str(r["id"]): self._serialize_row(r) for r in cur.fetchall()}

                    # 4. Modules
                    cur.execute("SELECT * FROM public.modules ORDER BY order_index ASC;")
                    self.modules = {str(r["id"]): self._serialize_row(r) for r in cur.fetchall()}

                    # 5. Lessons (backfill course_id via owning module if missing)
                    cur.execute("SELECT * FROM public.lessons ORDER BY order_index ASC;")
                    lessons_map: Dict[str, Dict[str, Any]] = {}
                    for r in cur.fetchall():
                        les = self._serialize_row(r)
                        if not les.get("course_id") and les.get("module_id"):
                            mod = self.modules.get(str(les["module_id"]))
                            if mod and mod.get("course_id"):
                                les["course_id"] = str(mod["course_id"])
                        lessons_map[str(les["id"])] = les
                    self.lessons = lessons_map

                    # 6. Quizzes
                    cur.execute("SELECT * FROM public.quizzes ORDER BY created_at DESC;")
                    self.quizzes = {str(r["id"]): self._serialize_row(r) for r in cur.fetchall()}

                    # 7. Quiz Attempts
                    cur.execute("SELECT * FROM public.quiz_attempts ORDER BY submitted_at DESC;")
                    self.quiz_attempts = [self._serialize_row(r) for r in cur.fetchall()]

                    # 8. Assignments + Multi-Student Submissions
                    (
                        self.assignments,
                        self.assignment_submissions,
                        self._has_submissions_table,
                    ) = self._fetch_assignments_and_submissions(cur)

                    # 9. Document Jobs
                    cur.execute("SELECT * FROM public.document_jobs ORDER BY uploaded_at DESC;")
                    self.document_jobs = {
                        job["job_id"]: job
                        for job in (self._hydrate_document_job(r) for r in cur.fetchall())
                    }

                    # 10. Learning Progress (keyed strictly by (student_id, lesson_id))
                    cur.execute("SELECT * FROM public.learning_progress;")
                    progress_map: Dict[Tuple[str, str], Dict[str, Any]] = {}
                    for r in cur.fetchall():
                        rec = self._serialize_row(r)
                        progress_map[(str(rec["student_id"]), str(rec["lesson_id"]))] = rec
                    self.learning_progress = progress_map

                    # 11. Student Notes
                    cur.execute("SELECT * FROM public.student_notes ORDER BY created_at DESC;")
                    self.notes = [self._serialize_row(r) for r in cur.fetchall()]

                    # 12. Student Bookmarks
                    cur.execute("SELECT * FROM public.student_bookmarks ORDER BY created_at DESC;")
                    self.bookmarks = [self._serialize_row(r) for r in cur.fetchall()]

                    # 13. Revision Items
                    cur.execute("SELECT * FROM public.revision_items ORDER BY created_at DESC;")
                    self.revision_records = [self._serialize_row(r) for r in cur.fetchall()]

                    # 14. Classes
                    try:
                        cur.execute("SELECT * FROM public.classes ORDER BY created_at DESC;")
                        self.classes = [self._serialize_row(r) for r in cur.fetchall()]
                    except Exception as ce:
                        logger.warning(f"Could not load classes table: {ce}")
                        self.classes = []

            self._loaded = True
            logger.info(
                f"Loaded live data from Supabase: {len(self.courses)} courses, "
                f"{len(self.lessons)} lessons, {len(self.assignments)} assignments, {len(self.classes)} classes"
            )
        except Exception as e:
            logger.error(f"Error loading from Supabase database: {e}", exc_info=True)

    # --------------------------------------------------------------------------
    # Synchronization Helpers (prune deleted DB records cleanly)
    # --------------------------------------------------------------------------

    def sync_profiles(self):
        if not self.db_url:
            return
        try:
            with self._connection() as conn:
                with conn.cursor(cursor_factory=RealDictCursor) as cur:
                    cur.execute("""
                        SELECT id, email, full_name, role, bio, organization, avatar_url,
                               selected_teacher_id, created_at, updated_at
                        FROM public.profiles
                        ORDER BY created_at ASC;
                    """)
                    self.profiles = {str(r["id"]): self._serialize_row(r) for r in cur.fetchall()}

                    cur.execute("SELECT * FROM public.accessibility_preferences;")
                    self.accessibility_preferences = {
                        str(r["user_id"]): self._serialize_row(r) for r in cur.fetchall()
                    }
        except Exception as e:
            logger.warning(f"Failed to sync profiles from Supabase: {e}")

    def sync_document_jobs(self):
        if not self.db_url:
            return
        try:
            with self._connection() as conn:
                with conn.cursor(cursor_factory=RealDictCursor) as cur:
                    cur.execute("SELECT * FROM public.document_jobs ORDER BY uploaded_at DESC;")
                    self.document_jobs = {
                        job["job_id"]: job
                        for job in (self._hydrate_document_job(r) for r in cur.fetchall())
                    }
        except Exception as e:
            logger.warning(f"Failed to sync document jobs from Supabase: {e}")

    def sync_assignments(self):
        if not self.db_url:
            return
        try:
            with self._connection() as conn:
                with conn.cursor(cursor_factory=RealDictCursor) as cur:
                    (
                        self.assignments,
                        self.assignment_submissions,
                        self._has_submissions_table,
                    ) = self._fetch_assignments_and_submissions(cur)
        except Exception as e:
            logger.warning(f"Failed to sync assignments: {e}")

    def sync_quizzes(self):
        if not self.db_url:
            return
        try:
            with self._connection() as conn:
                with conn.cursor(cursor_factory=RealDictCursor) as cur:
                    cur.execute("SELECT * FROM public.quizzes ORDER BY created_at DESC;")
                    self.quizzes = {str(r["id"]): self._serialize_row(r) for r in cur.fetchall()}
        except Exception as e:
            logger.warning(f"Failed to sync quizzes from Supabase: {e}")

    def sync_courses_and_lessons(self):
        if not self.db_url:
            return
        try:
            with self._connection() as conn:
                with conn.cursor(cursor_factory=RealDictCursor) as cur:
                    cur.execute("SELECT * FROM public.courses ORDER BY created_at ASC;")
                    courses_map = {str(r["id"]): self._serialize_row(r) for r in cur.fetchall()}

                    cur.execute("SELECT * FROM public.modules ORDER BY order_index ASC;")
                    modules_map = {str(r["id"]): self._serialize_row(r) for r in cur.fetchall()}

                    cur.execute("SELECT * FROM public.lessons ORDER BY order_index ASC;")
                    lessons_map: Dict[str, Dict[str, Any]] = {}
                    for r in cur.fetchall():
                        les = self._serialize_row(r)
                        if not les.get("course_id") and les.get("module_id"):
                            mod = modules_map.get(str(les["module_id"]))
                            if mod and mod.get("course_id"):
                                les["course_id"] = str(mod["course_id"])
                        lessons_map[str(les["id"])] = les

                    self.courses = courses_map
                    self.modules = modules_map
                    self.lessons = lessons_map
        except Exception as e:
            logger.warning(f"Failed to sync courses/modules/lessons from Supabase: {e}")

    def sync_learning_telemetry(self):
        if not self.db_url:
            return
        try:
            with self._connection() as conn:
                with conn.cursor(cursor_factory=RealDictCursor) as cur:
                    cur.execute("SELECT * FROM public.learning_progress;")
                    progress_map: Dict[Tuple[str, str], Dict[str, Any]] = {}
                    for r in cur.fetchall():
                        rec = self._serialize_row(r)
                        progress_map[(str(rec["student_id"]), str(rec["lesson_id"]))] = rec

                    cur.execute("SELECT * FROM public.quiz_attempts ORDER BY submitted_at DESC;")
                    attempts_list = [self._serialize_row(r) for r in cur.fetchall()]

                    cur.execute("SELECT * FROM public.student_notes ORDER BY created_at DESC;")
                    notes_list = [self._serialize_row(r) for r in cur.fetchall()]

                    cur.execute("SELECT * FROM public.student_bookmarks ORDER BY created_at DESC;")
                    bookmarks_list = [self._serialize_row(r) for r in cur.fetchall()]

                    cur.execute("SELECT * FROM public.revision_items ORDER BY created_at DESC;")
                    rev_list = [self._serialize_row(r) for r in cur.fetchall()]

                    self.learning_progress = progress_map
                    self.quiz_attempts = attempts_list
                    self.notes = notes_list
                    self.bookmarks = bookmarks_list
                    self.revision_records = rev_list
        except Exception as e:
            logger.warning(f"Failed to sync learning telemetry from Supabase: {e}")

    def sync_classes(self):
        if not self.db_url:
            return
        try:
            with self._connection() as conn:
                with conn.cursor(cursor_factory=RealDictCursor) as cur:
                    cur.execute("SELECT * FROM public.classes ORDER BY created_at DESC;")
                    self.classes = [self._serialize_row(r) for r in cur.fetchall()]
        except Exception as e:
            logger.warning(f"Failed to sync classes from Supabase: {e}")

    # --------------------------------------------------------------------------
    # Multi-Student Projection Helpers (B-08)
    # --------------------------------------------------------------------------

    def get_learning_progress(self, student_id: str, lesson_id: str) -> Optional[Dict[str, Any]]:
        return self.learning_progress.get((str(student_id), str(lesson_id)))

    def get_student_completed_lesson_ids(self, student_id: str) -> set[str]:
        sid = str(student_id)
        return {
            str(lp["lesson_id"])
            for (k_sid, _), lp in self.learning_progress.items()
            if k_sid == sid and lp.get("is_completed")
        }

    def project_assignment_for_student(self, asg: Dict[str, Any], student_id: str) -> Dict[str, Any]:
        """Combines assignment metadata strictly with that student's independent submission."""
        aid = str(asg["id"])
        sid = str(student_id)
        sub = self.assignment_submissions.get((aid, sid))
        projected = dict(asg)
        if sub:
            projected["status"] = sub.get("status", "SUBMITTED")
            projected["submission_id"] = str(sub["id"])
            projected["submission_content"] = sub.get("submission_content")
            projected["submitted_at"] = sub.get("submitted_at")
            projected["score"] = sub.get("score")
            projected["feedback"] = sub.get("feedback")
            projected["graded_at"] = sub.get("graded_at")
            projected["student_id"] = sid
            projected["student_name"] = sub.get("student_name")
        else:
            projected["status"] = "ASSIGNED"
            projected["submission_id"] = None
            projected["submission_content"] = None
            projected["submitted_at"] = None
            projected["score"] = None
            projected["feedback"] = None
            projected["graded_at"] = None
            projected["student_id"] = None
            projected["student_name"] = None
        return projected

    def get_assignment_submissions(self, assignment_id: str) -> List[Dict[str, Any]]:
        aid = str(assignment_id)
        subs = [dict(s) for (k_aid, _), s in self.assignment_submissions.items() if k_aid == aid]
        subs.sort(key=lambda s: s.get("submitted_at") or "", reverse=True)
        return subs

    def project_assignments_for_teacher(self, asg_list: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        result: List[Dict[str, Any]] = []
        for asg in asg_list:
            aid = str(asg["id"])
            subs = self.get_assignment_submissions(aid)
            if not subs:
                item = dict(asg)
                item["status"] = "ASSIGNED"
                item["submission_content"] = None
                item["submitted_at"] = None
                item["score"] = None
                item["feedback"] = None
                item["student_id"] = None
                item["student_name"] = None
                item["submissions"] = []
                result.append(item)
            else:
                for sub in subs:
                    item = dict(asg)
                    item["status"] = sub.get("status", "SUBMITTED")
                    item["submission_id"] = str(sub["id"])
                    item["submission_content"] = sub.get("submission_content")
                    item["submitted_at"] = sub.get("submitted_at")
                    item["score"] = sub.get("score")
                    item["feedback"] = sub.get("feedback")
                    item["graded_at"] = sub.get("graded_at")
                    item["student_id"] = str(sub["student_id"])
                    student = self.profiles.get(str(sub["student_id"]))
                    item["student_name"] = (
                        sub.get("student_name")
                        or (student.get("full_name") if student else None)
                        or "Enrolled Student"
                    )
                    item["submissions"] = subs
                    result.append(item)
        return result

    # --------------------------------------------------------------------------
    # Live Mutation Methods (DB first; fail loudly on DB write errors)
    # --------------------------------------------------------------------------

    def save_accessibility_preferences(self, user_id: str, prefs: Dict[str, Any]):
        uid = str(user_id)
        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute("""
                            INSERT INTO public.accessibility_preferences (
                                user_id, auditory_orientation, read_ai_responses_aloud, read_lesson_content_aloud,
                                navigation_announcements, verbosity, voice_identifier, speech_rate, font_size_scale,
                                theme, high_contrast, reduced_motion, focus_mode, dyslexia_font, selected_language, updated_at
                            ) VALUES (
                                %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, NOW()
                            )
                            ON CONFLICT (user_id) DO UPDATE SET
                                auditory_orientation = EXCLUDED.auditory_orientation,
                                read_ai_responses_aloud = EXCLUDED.read_ai_responses_aloud,
                                read_lesson_content_aloud = EXCLUDED.read_lesson_content_aloud,
                                navigation_announcements = EXCLUDED.navigation_announcements,
                                verbosity = EXCLUDED.verbosity,
                                voice_identifier = EXCLUDED.voice_identifier,
                                speech_rate = EXCLUDED.speech_rate,
                                font_size_scale = EXCLUDED.font_size_scale,
                                theme = EXCLUDED.theme,
                                high_contrast = EXCLUDED.high_contrast,
                                reduced_motion = EXCLUDED.reduced_motion,
                                focus_mode = EXCLUDED.focus_mode,
                                dyslexia_font = EXCLUDED.dyslexia_font,
                                selected_language = EXCLUDED.selected_language,
                                updated_at = NOW();
                        """, (
                            uid,
                            prefs.get("auditory_orientation", True),
                            prefs.get("read_ai_responses_aloud", False),
                            prefs.get("read_lesson_content_aloud", False),
                            prefs.get("navigation_announcements", True),
                            prefs.get("verbosity", "STANDARD"),
                            prefs.get("voice_identifier", "alloy"),
                            prefs.get("speech_rate", 1.0),
                            prefs.get("font_size_scale", 1.0),
                            prefs.get("theme", "dark"),
                            prefs.get("high_contrast", False),
                            prefs.get("reduced_motion", False),
                            prefs.get("focus_mode", False),
                            prefs.get("dyslexia_font", False),
                            prefs.get("selected_language", "en"),
                        ))
            except Exception as e:
                logger.error(f"Failed to persist accessibility preferences to Supabase: {e}")
                raise DatabasePersistenceError("Failed to save accessibility preferences.") from e

        self.accessibility_preferences[uid] = dict(prefs)

    def save_quiz_attempt(self, attempt: Dict[str, Any]):
        attempt_id = _ensure_uuid(attempt.get("id"), "quiz_attempt")
        attempt_copy = dict(attempt)
        attempt_copy["id"] = attempt_id

        if self.db_url:
            try:
                quiz_uuid = _ensure_uuid(attempt_copy["quiz_id"], "quiz")
                student_uuid = _ensure_uuid(attempt_copy["student_id"], "profile")
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute("""
                            INSERT INTO public.quiz_attempts (
                                id, quiz_id, student_id, score, total_questions, percentage, is_passed, answers, submitted_at
                            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, NOW());
                        """, (
                            attempt_id,
                            quiz_uuid,
                            student_uuid,
                            attempt_copy["score"],
                            attempt_copy["total_questions"],
                            attempt_copy["percentage"],
                            attempt_copy["is_passed"],
                            json.dumps(attempt_copy.get("feedback_details", [])),
                        ))
            except Exception as e:
                logger.error(f"Failed to persist quiz attempt to Supabase: {e}")
                raise DatabasePersistenceError("Failed to persist quiz attempt.") from e

        self.quiz_attempts.insert(0, attempt_copy)

    def create_assignment(
        self,
        course_id: str,
        title: str,
        instructions: str,
        teacher_id: Optional[str] = None,
        due_date: Optional[str] = None,
        max_score: int = 100,
    ) -> Dict[str, Any]:
        asg_id = str(uuid.uuid4())
        now_iso = datetime.now(timezone.utc).isoformat()

        course = self.courses.get(str(course_id))
        course_title = course["title"] if course else "Curriculum Course"
        effective_teacher_id = teacher_id or (course.get("teacher_id") if course else None)

        new_asg = {
            "id": asg_id,
            "course_id": str(course_id),
            "course_title": course_title,
            "title": title,
            "instructions": instructions,
            "due_date": due_date,
            "max_score": max_score,
            "status": "ASSIGNED",
            "submission_content": None,
            "submitted_at": None,
            "score": None,
            "feedback": None,
            "created_at": now_iso,
            "student_id": None,
            "student_name": None,
            "teacher_id": str(effective_teacher_id) if effective_teacher_id else None,
        }

        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute("""
                            INSERT INTO public.assignments (
                                id, course_id, course_title, title, instructions,
                                due_date, max_score, status, created_at, teacher_id
                            ) VALUES (%s, %s, %s, %s, %s, %s, %s, 'ASSIGNED', NOW(), %s);
                        """, (
                            asg_id,
                            str(course_id),
                            course_title,
                            title,
                            instructions,
                            due_date,
                            max_score,
                            str(effective_teacher_id) if effective_teacher_id else None,
                        ))
            except Exception as e:
                logger.error(f"Failed to insert assignment into Supabase: {e}")
                raise DatabasePersistenceError("Failed to create assignment.") from e

        self.assignments.insert(0, new_asg)
        return new_asg

    def update_assignment(self, assignment_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        aid = str(assignment_id)
        target = next((a for a in self.assignments if str(a["id"]) == aid), None)
        if not target:
            return None

        updated = dict(target)
        for field in ("title", "instructions", "due_date", "max_score"):
            if field in updates and updates[field] is not None:
                updated[field] = updates[field]

        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute("""
                            UPDATE public.assignments
                            SET title = %s, instructions = %s, due_date = %s, max_score = %s
                            WHERE id = %s;
                        """, (
                            updated["title"],
                            updated["instructions"],
                            updated.get("due_date"),
                            updated["max_score"],
                            aid,
                        ))
                        if cur.rowcount == 0:
                            return None
            except Exception as e:
                logger.error(f"Failed to update assignment in Supabase: {e}")
                raise DatabasePersistenceError("Failed to update assignment.") from e

        target.update(updated)
        return dict(target)

    def save_assignment_submission(
        self,
        assignment_id: str,
        submission_content: str,
        student_id: str,
        student_name: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        aid = str(assignment_id)
        sid = str(student_id)
        base_asg = next((a for a in self.assignments if str(a["id"]) == aid), None)
        if not base_asg:
            return None

        now_iso = datetime.now(timezone.utc).isoformat()
        sub_id = str(uuid.uuid4())

        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        if self._has_submissions_table:
                            cur.execute("""
                                INSERT INTO public.assignment_submissions (
                                    id, assignment_id, student_id, student_name, submission_content, status, submitted_at
                                ) VALUES (%s, %s, %s, %s, %s, 'SUBMITTED', NOW())
                                ON CONFLICT (assignment_id, student_id) DO UPDATE SET
                                    submission_content = EXCLUDED.submission_content,
                                    student_name = COALESCE(EXCLUDED.student_name, public.assignment_submissions.student_name),
                                    status = 'SUBMITTED',
                                    submitted_at = NOW()
                                RETURNING id, submitted_at;
                            """, (sub_id, aid, sid, student_name, submission_content))
                            row = cur.fetchone()
                            if row:
                                sub_id = str(row[0])
                                now_iso = row[1].isoformat() if hasattr(row[1], "isoformat") else str(row[1])
                        else:
                            # Pre-migration guard: only update single-row assignment slot if empty or owned by this student
                            cur.execute("""
                                UPDATE public.assignments
                                SET status = 'SUBMITTED',
                                    submission_content = %s,
                                    submitted_at = NOW(),
                                    student_id = %s,
                                    student_name = COALESCE(%s, student_name)
                                WHERE id = %s AND (student_id IS NULL OR student_id::text = %s);
                            """, (submission_content, sid, student_name, aid, sid))
                            if cur.rowcount == 0:
                                raise DatabasePersistenceError(
                                    "Multi-student assignment_submissions table not yet applied in database."
                                )
            except DatabasePersistenceError:
                raise
            except Exception as e:
                logger.error(f"Failed to persist assignment submission to Supabase: {e}")
                raise DatabasePersistenceError("Failed to save assignment submission.") from e

        sub_rec = {
            "id": sub_id,
            "assignment_id": aid,
            "student_id": sid,
            "student_name": student_name or "Student",
            "submission_content": submission_content,
            "status": "SUBMITTED",
            "score": None,
            "feedback": None,
            "submitted_at": now_iso,
            "graded_at": None,
        }
        self.assignment_submissions[(aid, sid)] = sub_rec
        return self.project_assignment_for_student(base_asg, sid)

    def grade_assignment(
        self,
        assignment_id: str,
        score: int,
        feedback: str,
        student_id: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        aid = str(assignment_id)
        base_asg = next((a for a in self.assignments if str(a["id"]) == aid), None)
        if not base_asg:
            return None

        target_sub = None
        if student_id:
            target_sub = self.assignment_submissions.get((aid, str(student_id)))
        else:
            subs = self.get_assignment_submissions(aid)
            target_sub = next((s for s in subs if s.get("status") == "SUBMITTED"), subs[0] if subs else None)

        if not target_sub:
            return None

        sid = str(target_sub["student_id"])
        now_iso = datetime.now(timezone.utc).isoformat()

        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        if self._has_submissions_table:
                            cur.execute("""
                                UPDATE public.assignment_submissions
                                SET status = 'GRADED', score = %s, feedback = %s, graded_at = NOW()
                                WHERE assignment_id = %s AND student_id = %s;
                            """, (score, feedback, aid, sid))
                            if cur.rowcount == 0:
                                return None
                        else:
                            cur.execute("""
                                UPDATE public.assignments
                                SET status = 'GRADED', score = %s, feedback = %s
                                WHERE id = %s AND (student_id IS NULL OR student_id::text = %s);
                            """, (score, feedback, aid, sid))
                            if cur.rowcount == 0:
                                return None
            except Exception as e:
                logger.error(f"Failed to grade assignment in Supabase: {e}")
                raise DatabasePersistenceError("Failed to grade assignment.") from e

        target_sub["status"] = "GRADED"
        target_sub["score"] = score
        target_sub["feedback"] = feedback
        target_sub["graded_at"] = now_iso
        return self.project_assignment_for_student(base_asg, sid)

    def delete_assignment(self, assignment_id: str) -> bool:
        aid = str(assignment_id)
        exists_mem = any(str(a["id"]) == aid for a in self.assignments)

        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute("DELETE FROM public.assignments WHERE id = %s;", (aid,))
                        if cur.rowcount == 0:
                            return False
            except Exception as e:
                logger.error(f"Failed to delete assignment from Supabase: {e}")
                raise DatabasePersistenceError("Failed to delete assignment.") from e
        elif not exists_mem:
            return False

        self.assignments = [a for a in self.assignments if str(a["id"]) != aid]
        keys_to_drop = [k for k in self.assignment_submissions if k[0] == aid]
        for k in keys_to_drop:
            del self.assignment_submissions[k]
        return True

    def save_learning_progress(self, lesson_id: str, student_id: str, time_spent_seconds: int = 900):
        lid = str(lesson_id)
        sid = str(student_id)
        now_iso = datetime.now(timezone.utc).isoformat()
        existing = self.learning_progress.get((sid, lid))
        accumulated = (existing.get("time_spent_seconds", 0) if existing else 0) + time_spent_seconds

        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute("""
                            INSERT INTO public.learning_progress (
                                lesson_id, student_id, is_completed, time_spent_seconds, completed_at
                            ) VALUES (%s, %s, TRUE, %s, NOW())
                            ON CONFLICT (lesson_id, student_id) DO UPDATE SET
                                is_completed = TRUE,
                                time_spent_seconds = public.learning_progress.time_spent_seconds + EXCLUDED.time_spent_seconds,
                                completed_at = COALESCE(public.learning_progress.completed_at, NOW())
                            RETURNING time_spent_seconds, completed_at;
                        """, (lid, sid, time_spent_seconds))
                        row = cur.fetchone()
                        if row:
                            accumulated = int(row[0])
                            if hasattr(row[1], "isoformat"):
                                now_iso = row[1].isoformat()
            except Exception as e:
                logger.error(f"Failed to persist learning progress to Supabase: {e}")
                raise DatabasePersistenceError("Failed to save learning progress.") from e

        self.learning_progress[(sid, lid)] = {
            "lesson_id": lid,
            "student_id": sid,
            "is_completed": True,
            "time_spent_seconds": accumulated,
            "completed_at": now_iso,
        }

    def save_document_job(self, job_dict: Dict[str, Any]) -> Dict[str, Any]:
        job_id = str(job_dict["job_id"])
        job_copy = dict(job_dict)

        accessible_out = dict(job_copy.get("accessible_output") or {})
        if job_copy.get("extracted_markdown"):
            accessible_out["markdown_content"] = job_copy["extracted_markdown"]
        job_copy["accessible_output"] = accessible_out

        struct = dict(job_copy.get("extracted_structure") or {})
        struct["file_url"] = f"/api/documents/{job_id}/file"
        struct["download_url"] = f"/api/documents/{job_id}/download"
        if job_copy.get("file_size") is not None:
            struct["file_size"] = job_copy["file_size"]
        if job_copy.get("mime_type"):
            struct["mime_type"] = job_copy["mime_type"]
        if job_copy.get("file_path"):
            struct["file_path"] = job_copy["file_path"]
        if job_copy.get("course_id"):
            struct["course_id"] = str(job_copy["course_id"])
        if job_copy.get("published_to_lesson_id"):
            struct["published_to_lesson_id"] = str(job_copy["published_to_lesson_id"])

        job_copy["extracted_structure"] = struct
        job_copy["file_url"] = struct["file_url"]
        job_copy["download_url"] = struct["download_url"]

        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute("""
                            INSERT INTO public.document_jobs (
                                id, job_id, teacher_id, file_name, status, error_message,
                                extracted_structure, accessible_output, is_shared_with_students,
                                teacher_notes, uploaded_at, updated_at
                            ) VALUES (
                                %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, NOW(), NOW()
                            )
                            ON CONFLICT (job_id) DO UPDATE SET
                                file_name = EXCLUDED.file_name,
                                status = EXCLUDED.status,
                                error_message = EXCLUDED.error_message,
                                extracted_structure = EXCLUDED.extracted_structure,
                                accessible_output = EXCLUDED.accessible_output,
                                is_shared_with_students = EXCLUDED.is_shared_with_students,
                                teacher_notes = EXCLUDED.teacher_notes,
                                updated_at = NOW();
                        """, (
                            _ensure_uuid(job_copy.get("id") or job_id, "document_job"),
                            job_id,
                            str(job_copy["teacher_id"]) if job_copy.get("teacher_id") else None,
                            job_copy.get("file_name", "document"),
                            job_copy.get("status", "PROCESSING"),
                            job_copy.get("error_message"),
                            json.dumps(struct),
                            json.dumps(accessible_out),
                            bool(job_copy.get("is_shared_with_students", False)),
                            job_copy.get("teacher_notes"),
                        ))
            except Exception as e:
                logger.error(f"Failed to persist document job to Supabase: {e}")
                raise DatabasePersistenceError("Failed to persist document job.") from e

        self.document_jobs[job_id] = job_copy
        return job_copy

    def delete_document_job(self, job_id: str) -> bool:
        jid = str(job_id)
        exists_mem = jid in self.document_jobs

        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            "DELETE FROM public.document_jobs WHERE job_id = %s OR id::text = %s;",
                            (jid, jid),
                        )
                        if cur.rowcount == 0 and not exists_mem:
                            return False
            except Exception as e:
                logger.error(f"Failed to delete document job from Supabase: {e}")
                raise DatabasePersistenceError("Failed to delete document.") from e
        elif not exists_mem:
            return False

        self.document_jobs.pop(jid, None)
        return True

    def update_student_selected_teacher(self, student_id: str, teacher_id: str):
        sid = str(student_id)
        tid = str(teacher_id)
        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute("""
                            UPDATE public.profiles
                            SET selected_teacher_id = %s, updated_at = NOW()
                            WHERE id = %s;
                        """, (tid, sid))
            except Exception as e:
                logger.error(f"Failed to persist selected teacher to Supabase: {e}")
                raise DatabasePersistenceError("Failed to update selected educator.") from e

        if sid in self.profiles:
            self.profiles[sid]["selected_teacher_id"] = tid

    def save_quiz(self, quiz_dict: Dict[str, Any]) -> Dict[str, Any]:
        qid = str(quiz_dict.get("id") or uuid.uuid4())
        quiz_copy = dict(quiz_dict)
        quiz_copy["id"] = qid

        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute("""
                            INSERT INTO public.quizzes (
                                id, course_id, lesson_id, title, description, passing_score, questions, created_at
                            ) VALUES (
                                %s, %s, %s, %s, %s, %s, %s, NOW()
                            )
                            ON CONFLICT (id) DO UPDATE SET
                                course_id = EXCLUDED.course_id,
                                lesson_id = EXCLUDED.lesson_id,
                                title = EXCLUDED.title,
                                description = EXCLUDED.description,
                                passing_score = EXCLUDED.passing_score,
                                questions = EXCLUDED.questions;
                        """, (
                            qid,
                            quiz_copy.get("course_id"),
                            quiz_copy.get("lesson_id"),
                            quiz_copy.get("title", "Mastery Quiz"),
                            quiz_copy.get("description", "Accessible assessment"),
                            int(quiz_copy.get("passing_score", 70)),
                            json.dumps(quiz_copy.get("questions", [])),
                        ))
            except Exception as e:
                logger.error(f"Failed to persist quiz to Supabase: {e}", exc_info=True)
                raise DatabasePersistenceError("Failed to save quiz.") from e

        self.quizzes[qid] = quiz_copy
        return quiz_copy

    def save_course(self, course_dict: Dict[str, Any]) -> Dict[str, Any]:
        cid = str(course_dict["id"])
        course_copy = dict(course_dict)

        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute("""
                            INSERT INTO public.courses (
                                id, teacher_id, title, slug, description, category, difficulty_level,
                                is_published, enrollment_count, completion_rate, created_at, updated_at
                            ) VALUES (
                                %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, NOW(), NOW()
                            )
                            ON CONFLICT (id) DO UPDATE SET
                                title = EXCLUDED.title,
                                slug = EXCLUDED.slug,
                                description = EXCLUDED.description,
                                category = EXCLUDED.category,
                                difficulty_level = EXCLUDED.difficulty_level,
                                is_published = EXCLUDED.is_published,
                                enrollment_count = EXCLUDED.enrollment_count,
                                completion_rate = EXCLUDED.completion_rate,
                                updated_at = NOW();
                        """, (
                            cid,
                            course_copy.get("teacher_id"),
                            course_copy.get("title"),
                            course_copy.get("slug"),
                            course_copy.get("description", ""),
                            course_copy.get("category", "Computer Science"),
                            course_copy.get("difficulty_level", "Beginner"),
                            bool(course_copy.get("is_published", False)),
                            int(course_copy.get("enrollment_count", 0)),
                            int(course_copy.get("completion_rate", 0)),
                        ))
            except Exception as e:
                logger.error(f"Failed to persist course to Supabase: {e}")
                raise DatabasePersistenceError("Failed to save course.") from e

        self.courses[cid] = course_copy
        return course_copy

    def save_module(self, module_dict: Dict[str, Any]) -> Dict[str, Any]:
        mid = str(module_dict.get("id") or uuid.uuid4())
        mod_copy = dict(module_dict)
        mod_copy["id"] = mid

        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute("""
                            INSERT INTO public.modules (
                                id, course_id, title, description, order_index, created_at
                            ) VALUES (%s, %s, %s, %s, %s, NOW())
                            ON CONFLICT (id) DO UPDATE SET
                                title = EXCLUDED.title,
                                description = EXCLUDED.description,
                                order_index = EXCLUDED.order_index;
                        """, (
                            mid,
                            mod_copy.get("course_id"),
                            mod_copy.get("title", "Module 1"),
                            mod_copy.get("description"),
                            int(mod_copy.get("order_index", 1)),
                        ))
            except Exception as e:
                logger.error(f"Failed to persist module to Supabase: {e}")
                raise DatabasePersistenceError("Failed to save course module.") from e

        self.modules[mid] = mod_copy
        return mod_copy

    def save_lesson(self, lesson_dict: Dict[str, Any]) -> Dict[str, Any]:
        lid = str(lesson_dict["id"])
        lesson_copy = dict(lesson_dict)
        if not lesson_copy.get("course_id") and lesson_copy.get("module_id"):
            mod = self.modules.get(str(lesson_copy["module_id"]))
            if mod and mod.get("course_id"):
                lesson_copy["course_id"] = str(mod["course_id"])

        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute("""
                            INSERT INTO public.lessons (
                                id, module_id, course_id, title, slug, content_raw, content_simplified,
                                summary, order_index, estimated_minutes, audio_url, audio_transcript,
                                is_published, created_at, updated_at
                            ) VALUES (
                                %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, NOW(), NOW()
                            )
                            ON CONFLICT (id) DO UPDATE SET
                                module_id = EXCLUDED.module_id,
                                course_id = EXCLUDED.course_id,
                                title = EXCLUDED.title,
                                slug = EXCLUDED.slug,
                                content_raw = EXCLUDED.content_raw,
                                content_simplified = EXCLUDED.content_simplified,
                                summary = EXCLUDED.summary,
                                order_index = EXCLUDED.order_index,
                                estimated_minutes = EXCLUDED.estimated_minutes,
                                audio_url = EXCLUDED.audio_url,
                                audio_transcript = EXCLUDED.audio_transcript,
                                is_published = EXCLUDED.is_published,
                                updated_at = NOW();
                        """, (
                            lid,
                            lesson_copy.get("module_id"),
                            lesson_copy.get("course_id"),
                            lesson_copy.get("title"),
                            lesson_copy.get("slug"),
                            lesson_copy.get("content_raw", ""),
                            lesson_copy.get("content_simplified"),
                            lesson_copy.get("summary"),
                            int(lesson_copy.get("order_index", 1)),
                            int(lesson_copy.get("estimated_minutes", 15)),
                            lesson_copy.get("audio_url"),
                            lesson_copy.get("audio_transcript"),
                            bool(lesson_copy.get("is_published", False)),
                        ))
            except Exception as e:
                logger.error(f"Failed to persist lesson to Supabase: {e}")
                raise DatabasePersistenceError("Failed to save lesson.") from e

        self.lessons[lid] = lesson_copy
        return lesson_copy

    def save_class(self, class_dict: Dict[str, Any]) -> Dict[str, Any]:
        cls_id = _ensure_uuid(class_dict.get("id"), "class")
        cls_copy = dict(class_dict)
        cls_copy["id"] = cls_id

        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute("""
                            INSERT INTO public.classes (
                                id, teacher_id, title, code, academic_term, created_at, updated_at
                            ) VALUES (%s, %s, %s, %s, %s, NOW(), NOW())
                            ON CONFLICT (id) DO UPDATE SET
                                title = EXCLUDED.title,
                                code = EXCLUDED.code,
                                academic_term = EXCLUDED.academic_term,
                                updated_at = NOW();
                        """, (
                            cls_id,
                            cls_copy.get("teacher_id"),
                            cls_copy.get("title", "Active Class Cohort"),
                            cls_copy.get("code", "CS-101"),
                            cls_copy.get("academic_term", "Fall 2026"),
                        ))
            except Exception as e:
                logger.error(f"Failed to persist class to Supabase: {e}")
                raise DatabasePersistenceError("Failed to save class cohort.") from e

        existing_idx = next((i for i, c in enumerate(self.classes) if str(c["id"]) == cls_id), None)
        if existing_idx is not None:
            self.classes[existing_idx] = cls_copy
        else:
            self.classes.insert(0, cls_copy)
        return cls_copy

    # --------------------------------------------------------------------------
    # Student Bookmarks, Learning Notes & Revision Records (M-12)
    # --------------------------------------------------------------------------

    def save_bookmark(
        self,
        student_id: str,
        lesson_id: str,
        lesson_title: Optional[str] = None,
        section: Optional[str] = None,
    ) -> Dict[str, Any]:
        sid = str(student_id)
        lid = str(lesson_id)
        existing = next(
            (b for b in self.bookmarks if str(b.get("student_id")) == sid and str(b.get("lesson_id")) == lid),
            None,
        )
        if existing:
            return existing

        bid = str(uuid.uuid4())
        now_iso = datetime.now(timezone.utc).isoformat()
        bookmark = {
            "id": bid,
            "lesson_id": lid,
            "student_id": sid,
            "lesson_title": lesson_title or "Bookmarked Lesson",
            "section": section,
            "created_at": now_iso,
        }
        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            """
                            INSERT INTO public.student_bookmarks (id, lesson_id, student_id, lesson_title, section, created_at)
                            VALUES (%s, %s, %s, %s, %s, NOW());
                            """,
                            (bid, lid, sid, bookmark["lesson_title"], section),
                        )
            except Exception as e:
                logger.error(f"Failed to save student bookmark: {e}")
                raise DatabasePersistenceError("Failed to save bookmark.") from e

        self.bookmarks.insert(0, bookmark)
        return bookmark

    def delete_bookmark(self, student_id: str, bookmark_id: str) -> bool:
        sid = str(student_id)
        bid = str(bookmark_id)
        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            "DELETE FROM public.student_bookmarks WHERE (id::text = %s OR lesson_id::text = %s) AND student_id::text = %s;",
                            (bid, bid, sid),
                        )
                        if cur.rowcount == 0:
                            return False
            except Exception as e:
                logger.error(f"Failed to delete student bookmark: {e}")
                raise DatabasePersistenceError("Failed to delete bookmark.") from e
        else:
            if not any((str(b.get("id")) == bid or str(b.get("lesson_id")) == bid) and str(b.get("student_id")) == sid for b in self.bookmarks):
                return False

        self.bookmarks = [
            b for b in self.bookmarks
            if not (str(b.get("student_id")) == sid and (str(b.get("id")) == bid or str(b.get("lesson_id")) == bid))
        ]
        return True

    def save_note(
        self,
        student_id: str,
        lesson_id: str,
        content: str,
        lesson_title: Optional[str] = None,
    ) -> Dict[str, Any]:
        sid = str(student_id)
        lid = str(lesson_id)
        nid = str(uuid.uuid4())
        now_iso = datetime.now(timezone.utc).isoformat()
        note = {
            "id": nid,
            "lesson_id": lid,
            "student_id": sid,
            "lesson_title": lesson_title or "Lesson Study Note",
            "content": content.strip(),
            "created_at": now_iso,
        }
        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            """
                            INSERT INTO public.student_notes (id, lesson_id, student_id, lesson_title, content, created_at)
                            VALUES (%s, %s, %s, %s, %s, NOW());
                            """,
                            (nid, lid, sid, note["lesson_title"], note["content"]),
                        )
            except Exception as e:
                logger.error(f"Failed to save student note: {e}")
                raise DatabasePersistenceError("Failed to save learning note.") from e

        self.notes.insert(0, note)
        return note

    def delete_note(self, student_id: str, note_id: str) -> bool:
        sid = str(student_id)
        nid = str(note_id)
        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            "DELETE FROM public.student_notes WHERE id::text = %s AND student_id::text = %s;",
                            (nid, sid),
                        )
                        if cur.rowcount == 0:
                            return False
            except Exception as e:
                logger.error(f"Failed to delete student note: {e}")
                raise DatabasePersistenceError("Failed to delete learning note.") from e
        else:
            if not any(str(n.get("id")) == nid and str(n.get("student_id")) == sid for n in self.notes):
                return False

        self.notes = [
            n for n in self.notes
            if not (str(n.get("id")) == nid and str(n.get("student_id")) == sid)
        ]
        return True

    def create_revision_item(
        self,
        student_id: str,
        topic: str,
        reason: str,
        recommended_action: str,
        course_title: Optional[str] = None,
    ) -> Dict[str, Any]:
        sid = str(student_id)
        rid = str(uuid.uuid4())
        now_iso = datetime.now(timezone.utc).isoformat()
        item = {
            "id": rid,
            "student_id": sid,
            "course_title": course_title or "Curriculum Mastery",
            "topic": topic.strip(),
            "reason": reason.strip(),
            "recommended_action": recommended_action.strip(),
            "is_reviewed": False,
            "created_at": now_iso,
        }
        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            """
                            INSERT INTO public.revision_items (
                                id, student_id, course_title, topic, reason, recommended_action, is_reviewed, created_at
                            ) VALUES (%s, %s, %s, %s, %s, %s, FALSE, NOW());
                            """,
                            (rid, sid, item["course_title"], item["topic"], item["reason"], item["recommended_action"]),
                        )
            except Exception as e:
                logger.error(f"Failed to create revision item: {e}")
                raise DatabasePersistenceError("Failed to save revision item.") from e

        self.revision_records.insert(0, item)
        return item

    def toggle_revision_item(self, student_id: str, item_id: str) -> Optional[Dict[str, Any]]:
        sid = str(student_id)
        rid = str(item_id)
        target = next(
            (r for r in self.revision_records if str(r.get("id")) == rid and str(r.get("student_id")) == sid),
            None,
        )
        if not target:
            return None
        next_val = not bool(target.get("is_reviewed", False))
        if self.db_url:
            try:
                with self._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            "UPDATE public.revision_items SET is_reviewed = %s WHERE id::text = %s AND student_id::text = %s;",
                            (next_val, rid, sid),
                        )
                        if cur.rowcount == 0:
                            return None
            except Exception as e:
                logger.error(f"Failed to update revision item: {e}")
                raise DatabasePersistenceError("Failed to update revision status.") from e

        target["is_reviewed"] = next_val
        return dict(target)


data_store = LiveSupabaseDataStore()
