from fastapi import APIRouter, Depends
from pydantic import BaseModel
from typing import Dict, Any, List, Optional
import json
import re
from app.models.schemas import (
    AIChatRequest,
    AISimplifyRequest,
    AISummarizeRequest,
    AITeacherAssistRequest,
    AIResponse
)
from app.services.ai.orchestrator import ai_orchestrator
from app.services.ai.language_utils import infer_language_spec
from app.core.security import get_current_user, require_role

router = APIRouter(prefix="/api/ai", tags=["Contextual AI Engine"])


def _sanitize_history(raw_history: Optional[List[Dict[str, str]]]) -> List[Dict[str, str]]:
    """Allows only user/assistant turns to prevent client-injected system prompts."""
    cleaned: List[Dict[str, str]] = []
    for item in (raw_history or [])[-20:]:
        if not isinstance(item, dict):
            continue
        role = str(item.get("role") or "").strip().lower()
        content = item.get("content")
        if role in ("user", "assistant") and isinstance(content, str) and content.strip():
            cleaned.append({"role": role, "content": content.strip()[:4000]})
    return cleaned


@router.post("/chat", response_model=AIResponse)
async def chat_with_tutor(req: AIChatRequest, user: Dict[str, Any] = Depends(get_current_user)):
    """
    Context-aware AI tutor endpoint.
    Knows the student, current course, active lesson, quiz score, language, and accessibility mode.
    Gracefully falls back between Groq -> OpenRouter -> Pedagogical engine without exposing errors.
    """
    history = _sanitize_history(req.history)
    messages = history + [{"role": "user", "content": (req.message or "").strip()[:4000]}]

    response_data = await ai_orchestrator.get_response(
        messages=messages,
        context=req.context,
        action=req.action or "chat"
    )

    suggested = [
        "Can you give me an everyday real-world example?",
        "How would this appear in an actual coding problem?",
        "Explain this in simplified language."
    ]

    return AIResponse(
        content=response_data["content"],
        simplified_content=None,
        key_points=[],
        suggested_follow_ups=suggested,
        provider_used=response_data["provider"],
        tokens_used=response_data.get("tokens", 0),
        audio_transcript=response_data["content"]
    )


@router.post("/simplify", response_model=AIResponse)
async def simplify_content(req: AISimplifyRequest, user: Dict[str, Any] = Depends(get_current_user)):
    """
    Simplifies educational content into plain language with lower cognitive load.
    """
    reading_level = req.target_reading_level or "middle_school"
    language = req.language or "en"
    system_prompt = (
        "You are an expert cognitive accessibility educator. "
        f"Rewrite the technical lesson text in plain, clear language tailored to a '{reading_level}' reading level "
        f"and respond in language code '{language}'. "
        "Use bullet points, short clear sentences, and everyday metaphors while preserving technical accuracy."
    )
    messages = [{"role": "user", "content": req.content}]
    result = await ai_orchestrator.get_response(
        messages=messages,
        action="simplify",
        system_prompt_override=system_prompt
    )

    return AIResponse(
        content=result["content"],
        simplified_content=result["content"],
        provider_used=result["provider"],
        tokens_used=result.get("tokens", 0)
    )


@router.post("/summarize", response_model=AIResponse)
async def summarize_content(req: AISummarizeRequest, user: Dict[str, Any] = Depends(get_current_user)):
    """
    Extracts key takeaways and structural summary for rapid revision.
    """
    fmt = req.format or "bullet_points"
    max_words = req.max_words or 200
    system_prompt = (
        "You are the AccessEd Curriculum Summarizer. "
        f"Condense the following lesson text into high-impact key takeaways formatted as '{fmt}' "
        f"in approximately {max_words} words or fewer. "
        "Focus on core principles, common pitfalls, and practical heuristics."
    )
    messages = [{"role": "user", "content": req.content}]
    result = await ai_orchestrator.get_response(
        messages=messages,
        action="summarize",
        system_prompt_override=system_prompt
    )

    return AIResponse(
        content=result["content"],
        provider_used=result["provider"],
        tokens_used=result.get("tokens", 0)
    )


@router.post("/teacher-assist", response_model=AIResponse)
async def teacher_assist(
    req: AITeacherAssistRequest,
    user: Dict[str, Any] = Depends(require_role("TEACHER"))
):
    """
    Teacher AI assistance endpoint.
    Assists in lesson outlines, simplification, practice questions, and accessibility audits.
    CRITICAL: Never automatically publishes. Returned for teacher review.
    """
    task_type = req.task_type or "lesson_outline"
    grade_level = req.target_grade_level or "undergraduate"
    language = req.language or "en"
    system_prompt = (
        "You are the AccessEd Teacher AI Co-pilot.\n"
        f"Generate high-quality, inclusive pedagogical draft material for task type '{task_type}', "
        f"audience level '{grade_level}', and language code '{language}'.\n"
        "Strict Structural Requirements:\n"
        "1. Structure drafts with clean markdown headings (e.g. '## 1. Learning Objective', '## 2. Core Mental Model & Analogy', '## 3. Concrete Example').\n"
        "2. Use concise bulleted lists with clear bold labels for scannability.\n"
        "3. Provide code examples in the exact programming language/framework requested by the educator or course (for example java, csharp for .NET, javascript, python, sql) using tagged fenced blocks (```<language> ... ```) where applicable. Never switch to Python when Java, .NET, or another technology is requested.\n"
        "4. Include explicit accessibility adaptations for blind, low-vision, or neurodivergent students.\n"
        "5. Never use raw HTML tags such as <br>, <b>, or <div>, and keep comparison sections as clean bulleted items rather than multi-line HTML inside tables.\n"
        "6. Conclude with a concise Key Takeaway callout block (> **Key Takeaway:** ...)."
    )
    messages = [{"role": "user", "content": req.prompt}]
    if req.lesson_content:
        messages.append({"role": "user", "content": f"Reference Content:\n{req.lesson_content}"})

    result = await ai_orchestrator.get_response(
        messages=messages,
        action="pedagogy",
        system_prompt_override=system_prompt
    )

    return AIResponse(
        content=result["content"],
        provider_used=result["provider"],
        tokens_used=result.get("tokens", 0)
    )

class AIAssignmentGenerateRequest(BaseModel):
    topic: str
    course_title: Optional[str] = None
    difficulty: Optional[str] = "Intermediate"
    additional_notes: Optional[str] = None

@router.post("/generate-assignment")
async def generate_assignment(
    req: AIAssignmentGenerateRequest,
    user: Dict[str, Any] = Depends(require_role("TEACHER"))
):
    """
    Generates a structured, inclusive, pedagogical problem set/assignment for educator review.
    Teacher can directly review, adjust parameters, and publish.
    """
    lang_spec = infer_language_spec(req.course_title, req.topic, req.additional_notes)
    system_instruction = (
        "You are an expert inclusive computer science educator on the AccessEd platform.\n"
        f"Generate a structured, accessible assignment or problem set on the requested topic using {lang_spec['label']} conventions when writing code examples or starter templates (match the exact language requested by the educator/course).\n"
        "Respond ONLY with a valid JSON object without markdown fences, matching this exact schema:\n"
        "{\n"
        '  "title": "Clear, engaging assignment title",\n'
        '  "instructions": "Full detailed instructions formatted with clean markdown, including: 1. Overview, 2. Technical Requirements / Challenge, 3. Code Example / Starter Template, 4. Submission Instructions, 5. Grading Criteria",\n'
        '  "suggested_due_days": 7,\n'
        '  "max_score": 100\n'
        "}"
    )

    user_prompt = f"Topic: {req.topic}\nCourse: {req.course_title or 'Curriculum Course'}\nTarget Language/Stack: {lang_spec['label']}\nDifficulty: {req.difficulty}"
    if req.additional_notes:
        user_prompt += f"\nAdditional Teacher Requirements: {req.additional_notes}"

    messages = [{"role": "user", "content": user_prompt}]
    result = await ai_orchestrator.get_response(messages=messages, system_prompt_override=system_instruction)
    
    parsed = None
    try:
        text = result["content"].strip()
        json_match = re.search(r"\{[\s\S]*\}", text)
        if json_match:
            parsed = json.loads(json_match.group(0))
    except Exception:
        pass

    if not parsed or not parsed.get("title") or not parsed.get("instructions"):
        topic_clean = req.topic.strip()
        starter_code = lang_spec["starter"].format(topic=topic_clean)
        parsed = {
            "title": f"Problem Set: {topic_clean}",
            "instructions": (
                f"## Learning Objectives\n"
                f"- Demonstrate hands-on conceptual mastery of {topic_clean} using {lang_spec['label']}.\n"
                f"- Apply accessible design and robust error-handling in your solution.\n\n"
                f"## Technical Challenge\n"
                f"Implement a well-structured {lang_spec['label']} solution addressing the core requirements of {topic_clean}.\n"
                f"Your solution must include:\n"
                f"1. A clean, modular class or function implementing the logic.\n"
                f"2. Comprehensive edge-case handling.\n"
                f"3. A concise written explanation (1-2 paragraphs) discussing your technical tradeoffs and time/space complexity.\n\n"
                f"## Starter Template\n"
                f"```{lang_spec['tag']}\n"
                f"{starter_code}\n"
                f"```\n\n"
                f"## Evaluation Rubric (100 Points Total)\n"
                f"- **Correctness & Logic (50 pts)**: Solution accurately fulfills all requirements.\n"
                f"- **Code Quality & Readability (30 pts)**: {lang_spec['style_note']}.\n"
                f"- **Analysis & Tradeoffs (20 pts)**: Thorough conceptual explanation."
            ),
            "suggested_due_days": 7,
            "max_score": 100
        }

    return parsed
