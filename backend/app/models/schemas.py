from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any, Literal

# ------------------------------------------------------------
# Accessibility Preferences Schemas
# ------------------------------------------------------------
class AccessibilityPreferencesSchema(BaseModel):
    auditory_orientation: bool = True
    read_ai_responses_aloud: bool = False
    read_lesson_content_aloud: bool = False
    navigation_announcements: bool = True
    verbosity: Literal["CONCISE", "STANDARD", "DETAILED"] = "STANDARD"
    voice_identifier: Optional[str] = "alloy"
    speech_rate: float = Field(default=1.00, ge=0.5, le=2.5)
    font_size_scale: float = Field(default=1.00, ge=0.75, le=2.5)
    theme: Literal["dark", "light"] = "dark"
    high_contrast: bool = False
    reduced_motion: bool = False
    focus_mode: bool = False
    dyslexia_font: bool = False
    selected_language: Literal["en", "kn", "hi"] = "en"

class AccessibilityPreferencesUpdate(BaseModel):
    auditory_orientation: Optional[bool] = None
    read_ai_responses_aloud: Optional[bool] = None
    read_lesson_content_aloud: Optional[bool] = None
    navigation_announcements: Optional[bool] = None
    verbosity: Optional[Literal["CONCISE", "STANDARD", "DETAILED"]] = None
    voice_identifier: Optional[str] = None
    speech_rate: Optional[float] = Field(default=None, ge=0.5, le=2.5)
    font_size_scale: Optional[float] = Field(default=None, ge=0.75, le=2.5)
    theme: Optional[Literal["dark", "light"]] = None
    high_contrast: Optional[bool] = None
    reduced_motion: Optional[bool] = None
    focus_mode: Optional[bool] = None
    dyslexia_font: Optional[bool] = None
    selected_language: Optional[Literal["en", "kn", "hi"]] = None

# ------------------------------------------------------------
# AI Request & Response Schemas
# ------------------------------------------------------------
class AIChatContext(BaseModel):
    student_id: Optional[str] = None
    course_id: Optional[str] = None
    course_title: Optional[str] = None
    module_id: Optional[str] = None
    module_title: Optional[str] = None
    lesson_id: Optional[str] = None
    lesson_title: Optional[str] = None
    lesson_content: Optional[str] = None
    learning_progress_percent: Optional[int] = None
    last_quiz_score: Optional[str] = None
    selected_language: str = "en"
    accessibility_mode: Optional[str] = None

class AIChatRequest(BaseModel):
    message: str
    context: Optional[AIChatContext] = None
    history: Optional[List[Dict[str, str]]] = []
    action: Optional[str] = "chat" # chat, explain, simplify, expand, quiz_mistake, translate

class AISimplifyRequest(BaseModel):
    content: str
    target_reading_level: Optional[str] = "middle_school"
    language: Optional[str] = "en"

class AISummarizeRequest(BaseModel):
    content: str
    format: Optional[str] = "bullet_points" # bullet_points, narrative, key_takeaways
    max_words: Optional[int] = 200

class AITeacherAssistRequest(BaseModel):
    prompt: str
    task_type: str # lesson_outline, simplify, examples, quiz, assignment, revision_notes, accessibility_audit
    lesson_content: Optional[str] = None
    target_grade_level: Optional[str] = "undergraduate"
    language: Optional[str] = "en"

class AIResponse(BaseModel):
    content: str
    simplified_content: Optional[str] = None
    key_points: Optional[List[str]] = []
    suggested_follow_ups: Optional[List[str]] = []
    provider_used: str
    tokens_used: int = 0
    audio_transcript: Optional[str] = None

# ------------------------------------------------------------
# TTS Schemas
# ------------------------------------------------------------
class TTSRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=5000)
    voice_id: Optional[str] = None
    language: Optional[str] = "en"
    speed: float = Field(default=1.0, ge=0.5, le=2.0)

class TTSResponse(BaseModel):
    audio_url: Optional[str] = None
    use_browser_fallback: bool = False
    transcript: str
    voice_name: str
    voice_id: Optional[str] = None
    duration_estimate_sec: float
    error_detail: Optional[str] = None

# ------------------------------------------------------------
# Document Intelligence & OCR Schemas
# ------------------------------------------------------------
class DocumentProcessingJobResponse(BaseModel):
    job_id: str
    file_name: str
    status: Literal["QUEUED", "PROCESSING", "NEEDS_REVIEW", "READY", "PUBLISHED", "FAILED"]
    error_message: Optional[str] = None
    extracted_structure: Optional[Dict[str, Any]] = None
    extracted_markdown: Optional[str] = None
    teacher_notes: Optional[str] = None
    uploaded_at: str
    updated_at: str

class DocumentReviewUpdateRequest(BaseModel):
    extracted_markdown: Optional[str] = None
    teacher_notes: Optional[str] = None
    status: Optional[Literal["NEEDS_REVIEW", "READY", "PUBLISHED"]] = "READY"

# ------------------------------------------------------------
# Courses & Lessons Schemas
# ------------------------------------------------------------
class CourseCreate(BaseModel):
    title: str
    slug: str
    description: str
    category: str = "Computer Science"
    difficulty_level: str = "Beginner"
    is_published: bool = False
    default_module_title: Optional[str] = "Module 1: Core Foundations"


class ModuleCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = ""
    order_index: Optional[int] = None

class CourseUpdate(BaseModel):
    title: Optional[str] = None
    slug: Optional[str] = None
    description: Optional[str] = None
    cover_image_url: Optional[str] = None
    category: Optional[str] = None
    difficulty_level: Optional[str] = None
    is_published: Optional[bool] = None

class LessonCreate(BaseModel):
    module_id: str
    title: str
    slug: str
    content_raw: str
    content_simplified: Optional[str] = None
    summary: Optional[str] = None
    estimated_minutes: int = 15

class LessonUpdate(BaseModel):
    module_id: Optional[str] = None
    title: Optional[str] = None
    slug: Optional[str] = None
    content_raw: Optional[str] = None
    content_simplified: Optional[str] = None
    summary: Optional[str] = None
    order_index: Optional[int] = None
    estimated_minutes: Optional[int] = None
    audio_url: Optional[str] = None
    audio_transcript: Optional[str] = None
    is_published: Optional[bool] = None

# ------------------------------------------------------------
# Quiz Schemas
# ------------------------------------------------------------
class QuizAnswerSubmit(BaseModel):
    question_id: str
    selected_options: List[str]

class QuizAttemptSubmit(BaseModel):
    quiz_id: str
    answers: List[QuizAnswerSubmit]

class QuizExplanationRequest(BaseModel):
    question_text: str
    student_answer: str
    correct_answer: str
    explanation: str


# ------------------------------------------------------------
# Notes, Bookmarks, Revision & Contact Schemas
# ------------------------------------------------------------
class BookmarkCreateRequest(BaseModel):
    lesson_id: str
    lesson_title: Optional[str] = None
    section: Optional[str] = None


class NoteCreateRequest(BaseModel):
    lesson_id: str
    lesson_title: Optional[str] = None
    content: str = Field(..., min_length=1, max_length=5000)


class RevisionCreateRequest(BaseModel):
    course_title: Optional[str] = None
    topic: str = Field(..., min_length=1, max_length=300)
    reason: str = Field(..., min_length=1, max_length=1000)
    recommended_action: str = Field(..., min_length=1, max_length=1000)


class ContactSubmissionRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    email: str = Field(..., min_length=3, max_length=254)
    role: str = Field(default="Student / Learner", max_length=80)
    message: str = Field(..., min_length=1, max_length=4000)
