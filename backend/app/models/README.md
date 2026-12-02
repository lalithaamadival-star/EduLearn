# Data Models & Schemas

## Overview
Shared Pydantic v2 request and response schema definitions for EduLearn (`backend/app/models`). Defines data transfer contracts for accessibility preferences, contextual AI operations, text-to-speech synthesis, document OCR processing jobs, courses, lessons, and quizzes.

## Interface
- `[schemas.py:AccessibilityPreferencesSchema]` — `BaseModel` representing persisted user accessibility settings (`auditory_orientation: bool = True`, `read_ai_responses_aloud: bool = False`, `read_lesson_content_aloud: bool = False`, `navigation_announcements: bool = True`, `verbosity: str = "STANDARD"`, `voice_identifier: Optional[str] = "alloy"`, `speech_rate: float = 1.00`, `font_size_scale: float = 1.00`, `theme: str = "dark"`, `high_contrast: bool = False`, `reduced_motion: bool = False`, `focus_mode: bool = False`, `dyslexia_font: bool = False`, `selected_language: str = "en"`).
- `[schemas.py:AccessibilityPreferencesUpdate]` — `BaseModel` mirroring all 14 `AccessibilityPreferencesSchema` fields as `Optional[...]` defaulting to `None` for partial updates.
- `[schemas.py:AIChatContext]` — `BaseModel` carrying optional student/course/module/lesson metadata, `lesson_content`, `learning_progress_percent`, `last_quiz_score`, `selected_language: str = "en"`, and `accessibility_mode`.
- `[schemas.py:AIChatRequest]` — `BaseModel` with `message: str`, `context: Optional[AIChatContext] = None`, `history: Optional[List[Dict[str, str]]] = []`, and `action: Optional[str] = "chat"`.
- `[schemas.py:AISimplifyRequest]` — `BaseModel` with `content: str`, `target_reading_level: Optional[str] = "middle_school"`, and `language: Optional[str] = "en"`.
- `[schemas.py:AISummarizeRequest]` — `BaseModel` with `content: str`, `format: Optional[str] = "bullet_points"`, and `max_words: Optional[int] = 200`.
- `[schemas.py:AITeacherAssistRequest]` — `BaseModel` with `prompt: str`, `task_type: str`, `lesson_content: Optional[str] = None`, `target_grade_level: Optional[str] = "undergraduate"`, and `language: Optional[str] = "en"`.
- `[schemas.py:AIResponse]` — `BaseModel` with `content: str`, `simplified_content: Optional[str] = None`, `key_points: Optional[List[str]] = []`, `suggested_follow_ups: Optional[List[str]] = []`, `provider_used: str`, `tokens_used: int = 0`, and `audio_transcript: Optional[str] = None`.
- `[schemas.py:TTSRequest]` — `BaseModel` with `text: str`, `voice_id: Optional[str] = None`, `language: Optional[str] = "en"`, and `speed: Optional[float] = 1.0`.
- `[schemas.py:TTSResponse]` — `BaseModel` with `audio_url: Optional[str] = None`, `use_browser_fallback: bool = False`, `transcript: str`, `voice_name: str`, `voice_id: Optional[str] = None`, `duration_estimate_sec: float`, and `error_detail: Optional[str] = None`.
- `[schemas.py:DocumentProcessingJobResponse]` — `BaseModel` with `job_id: str`, `file_name: str`, `status: str`, `error_message: Optional[str] = None`, `extracted_structure: Optional[Dict[str, Any]] = None`, `extracted_markdown: Optional[str] = None`, `teacher_notes: Optional[str] = None`, `uploaded_at: str`, and `updated_at: str`.
- `[schemas.py:DocumentReviewUpdateRequest]` — `BaseModel` with `extracted_markdown: Optional[str] = None`, `teacher_notes: Optional[str] = None`, and `status: Optional[str] = "READY"`.
- `[schemas.py:CourseCreate]` — `BaseModel` with `title: str`, `slug: str`, `description: str`, `category: str = "Computer Science"`, and `difficulty_level: str = "Beginner"`.
- `[schemas.py:LessonCreate]` — `BaseModel` with `module_id: str`, `title: str`, `slug: str`, `content_raw: str`, `content_simplified: Optional[str] = None`, `summary: Optional[str] = None`, and `estimated_minutes: int = 15`.
- `[schemas.py:QuizAnswerSubmit]` — `BaseModel` with `question_id: str` and `selected_options: List[str]`.
- `[schemas.py:QuizAttemptSubmit]` — `BaseModel` with `quiz_id: str` and `answers: List[QuizAnswerSubmit]`.
- `[schemas.py:QuizExplanationRequest]` — `BaseModel` with `question_text: str`, `student_answer: str`, `correct_answer: str`, and `explanation: str`.

## Invariants
- None (no custom Pydantic validators, enums, or `Field` numeric/length constraints are enforced; `Field` and `datetime` are imported in `schemas.py` but unused).

## Side Effects
- None

## Verification
- Run: `<test-command>`
