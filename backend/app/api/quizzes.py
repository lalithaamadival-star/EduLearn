import uuid
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from typing import Dict, Any, List, Optional
from app.models.schemas import QuizAttemptSubmit, QuizExplanationRequest
from app.repositories.store import data_store
from app.services.ai.orchestrator import ai_orchestrator
from app.core.security import get_current_user, require_role

router = APIRouter(prefix="/api/quizzes", tags=["Accessible Quizzes"])

class CreateQuizRequest(BaseModel):
    lesson_id: Optional[str] = None
    course_id: Optional[str] = None
    title: str
    description: Optional[str] = "Mastery Assessment"
    passing_score: Optional[int] = 70
    questions: List[Dict[str, Any]]

@router.get("")
async def list_quizzes(
    lesson_id: Optional[str] = None,
    course_id: Optional[str] = None,
    user: Dict[str, Any] = Depends(get_current_user)
):
    """
    Returns accessible list of available quizzes.
    """
    data_store.sync_quizzes()
    quizzes_list = list(data_store.quizzes.values())
    if lesson_id:
        quizzes_list = [q for q in quizzes_list if str(q.get("lesson_id")) == str(lesson_id)]
    if course_id:
        quizzes_list = [q for q in quizzes_list if str(q.get("course_id")) == str(course_id)]
    
    return [
        {
            "id": str(q["id"]),
            "course_id": str(q.get("course_id")) if q.get("course_id") else None,
            "lesson_id": str(q.get("lesson_id")) if q.get("lesson_id") else None,
            "title": q.get("title", "Mastery Quiz"),
            "description": q.get("description", ""),
            "passing_score": q.get("passing_score", 70),
            "total_questions": len(q.get("questions", [])),
            "created_at": q.get("created_at")
        }
        for q in quizzes_list
    ]

@router.post("")
async def create_quiz(req: CreateQuizRequest, user: Dict[str, Any] = Depends(require_role("TEACHER"))):
    """
    Persists AI-generated or educator-authored quiz directly into Supabase public.quizzes.
    Attaches only to a lesson or course owned by the authenticated educator.
    """
    if not req.title or not req.title.strip():
        raise HTTPException(status_code=400, detail="Quiz title is required.")

    if not req.questions:
        raise HTTPException(status_code=400, detail="At least one question is required to create a quiz.")

    role = (user.get("role") or "").strip().upper()
    teacher_id = str(user["id"])
    target_course_id = str(req.course_id) if req.course_id else None
    target_lesson_id = str(req.lesson_id) if req.lesson_id else None

    if target_lesson_id:
        les = data_store.lessons.get(target_lesson_id)
        if not les:
            raise HTTPException(status_code=404, detail="Target lesson not found.")
        les_course_id = les.get("course_id") or (data_store.modules.get(str(les.get("module_id") or "")) or {}).get("course_id")
        course = data_store.courses.get(str(les_course_id)) if les_course_id else None
        if role != "ADMIN" and (not course or str(course.get("teacher_id")) != teacher_id):
            raise HTTPException(status_code=403, detail="You do not own this lesson.")
        if not target_course_id and les_course_id:
            target_course_id = str(les_course_id)

    if target_course_id:
        course = data_store.courses.get(target_course_id)
        if not course:
            raise HTTPException(status_code=404, detail="Target course not found.")
        if role != "ADMIN" and str(course.get("teacher_id")) != teacher_id:
            raise HTTPException(status_code=403, detail="You do not own this course.")
        if not target_lesson_id:
            for les in data_store.lessons.values():
                les_cid = les.get("course_id") or (data_store.modules.get(str(les.get("module_id") or "")) or {}).get("course_id")
                if str(les_cid) == target_course_id:
                    target_lesson_id = str(les["id"])
                    break

    if not target_lesson_id:
        owned_courses = {str(c["id"]) for c in data_store.courses.values() if role == "ADMIN" or str(c.get("teacher_id")) == teacher_id}
        for les in data_store.lessons.values():
            les_cid = les.get("course_id") or (data_store.modules.get(str(les.get("module_id") or "")) or {}).get("course_id")
            if str(les_cid) in owned_courses:
                target_lesson_id = str(les["id"])
                target_course_id = target_course_id or str(les_cid)
                break

    if not target_lesson_id:
        raise HTTPException(status_code=400, detail="Create a lesson in one of your courses before creating a quiz.")

    quiz_id = str(uuid.uuid4())
    formatted_questions = []

    for idx, q in enumerate(req.questions):
        q_id = q.get("id") or f"q-{idx + 1}"
        q_text = q.get("question_text") or q.get("question") or f"Question {idx + 1}"
        raw_options = q.get("options") or []

        formatted_options = []
        for o_idx, opt in enumerate(raw_options):
            if isinstance(opt, dict):
                formatted_options.append({
                    "id": str(opt.get("id") or f"opt-{o_idx + 1}"),
                    "text": str(opt.get("text") if opt.get("text") is not None else opt.get("label") or ""),
                })
            else:
                formatted_options.append({
                    "id": f"opt-{o_idx + 1}",
                    "text": str(opt),
                })

        if "correct_answer" in q and q["correct_answer"] is not None:
            raw_correct = q["correct_answer"]
        elif "correct_options" in q and q["correct_options"] is not None:
            raw_correct = q["correct_options"]
        else:
            raw_correct = []

        raw_correct_items = raw_correct if isinstance(raw_correct, list) else [raw_correct]
        opt_ids = {opt["id"] for opt in formatted_options}
        text_to_id = {opt["text"].strip().lower(): opt["id"] for opt in formatted_options if opt["text"].strip()}

        correct_list = []
        for c in raw_correct_items:
            if isinstance(c, bool):
                continue
            if isinstance(c, int):
                if 0 <= c < len(formatted_options):
                    resolved_id = formatted_options[c]["id"]
                    if resolved_id not in correct_list:
                        correct_list.append(resolved_id)
                continue
            c_str = str(c).strip()
            if c_str in opt_ids:
                if c_str not in correct_list:
                    correct_list.append(c_str)
            elif c_str.lower() in text_to_id:
                resolved_id = text_to_id[c_str.lower()]
                if resolved_id not in correct_list:
                    correct_list.append(resolved_id)
            elif c_str.isdigit() and 0 <= int(c_str) < len(formatted_options):
                resolved_id = formatted_options[int(c_str)]["id"]
                if resolved_id not in correct_list:
                    correct_list.append(resolved_id)

        if not correct_list:
            raise HTTPException(
                status_code=400,
                detail=f"Question {idx + 1} must specify a valid correct_answer matching one of its options.",
            )

        formatted_questions.append({
            "id": str(q_id),
            "question_text": q_text,
            "question_type": q.get("question_type", "MULTIPLE_CHOICE"),
            "options": formatted_options,
            "correct_answer": correct_list,
            "explanation": q.get("explanation", "Review the lesson material for this topic."),
        })

    quiz_record = {
        "id": quiz_id,
        "course_id": target_course_id,
        "lesson_id": target_lesson_id,
        "title": req.title.strip(),
        "description": req.description or "AI-Assisted Diagnostic Assessment",
        "passing_score": req.passing_score or 70,
        "questions": formatted_questions
    }

    saved = data_store.save_quiz(quiz_record)
    return saved

@router.get("/{quiz_id}")
async def get_quiz(quiz_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    data_store.sync_quizzes()
    quiz = data_store.quizzes.get(quiz_id)
    if not quiz:
        raise HTTPException(status_code=404, detail="Quiz not found")

    # Return questions without exposing answers ahead of submission
    safe_questions = [
        {
            "id": q["id"],
            "question_text": q["question_text"],
            "question_type": q["question_type"],
            "options": q["options"],
        }
        for q in quiz.get("questions", [])
    ]
    return {
        "id": quiz["id"],
        "course_id": quiz.get("course_id"),
        "lesson_id": quiz.get("lesson_id"),
        "title": quiz["title"],
        "description": quiz["description"],
        "passing_score": quiz["passing_score"],
        "created_at": quiz.get("created_at"),
        "total_questions": len(safe_questions),
        "questions": safe_questions
    }

@router.post("/{quiz_id}/attempt")
async def submit_quiz_attempt(
    quiz_id: str,
    attempt: QuizAttemptSubmit,
    user: Dict[str, Any] = Depends(get_current_user)
):
    """
    Submits quiz attempt, computes score once per unique question, and returns accessible feedback.
    """
    if attempt.quiz_id and str(attempt.quiz_id) != str(quiz_id):
        raise HTTPException(status_code=400, detail="Mismatched quiz_id in attempt payload.")

    data_store.sync_quizzes()
    quiz = data_store.quizzes.get(quiz_id)
    if not quiz:
        raise HTTPException(status_code=404, detail="Quiz not found")

    questions_map = {str(q["id"]): q for q in quiz.get("questions", [])}
    total_questions = len(questions_map)
    score = 0
    feedback_details = []
    seen_question_ids = set()

    for ans in attempt.answers:
        q_key = str(ans.question_id)
        if q_key in seen_question_ids:
            continue
        q = questions_map.get(q_key)
        if not q:
            continue
        seen_question_ids.add(q_key)

        selected = {str(opt) for opt in ans.selected_options}
        correct = {str(opt) for opt in q.get("correct_answer", []) if opt is not None}
        is_correct = bool(correct) and (selected == correct)

        if is_correct:
            score += 1

        feedback_details.append({
            "question_id": q["id"],
            "question_text": q["question_text"],
            "selected_options": ans.selected_options,
            "correct_options": q["correct_answer"],
            "is_correct": is_correct,
            "explanation": q["explanation"],
        })

    percentage = round((score / max(total_questions, 1)) * 100, 1)
    is_passed = percentage >= quiz["passing_score"]

    attempt_record = {
        "id": str(uuid.uuid4()),
        "quiz_id": quiz_id,
        "student_id": user["id"],
        "score": score,
        "total_questions": total_questions,
        "percentage": percentage,
        "is_passed": is_passed,
        "feedback_details": feedback_details,
        "submitted_announcement": f"Quiz submitted. Your score is {score} out of {total_questions}. {'Mastery achieved.' if is_passed else 'Review suggested mistakes below.'}"
    }

    data_store.save_quiz_attempt(attempt_record)
    return attempt_record

@router.post("/explain-mistake")
async def explain_quiz_mistake(
    req: QuizExplanationRequest,
    user: Dict[str, Any] = Depends(get_current_user)
):
    """
    Pedagogical AI Tutor explanation for a missed quiz question.
    """
    prompt = (
        f"A student took a quiz and answered a question incorrectly.\n"
        f"Question: {req.question_text}\n"
        f"Student's Answer: {req.student_answer}\n"
        f"Correct Answer: {req.correct_answer}\n"
        f"Teacher's Explanation: {req.explanation}\n\n"
        f"Explain kindly and clearly why the student's answer was incorrect, "
        f"why the correct answer is right, and provide a helpful memory anchor to prevent this confusion in future."
    )
    result = await ai_orchestrator.get_response(
        messages=[{"role": "user", "content": prompt}],
        action="quiz_mistake"
    )

    return {
        "explanation": result["content"],
        "provider": result["provider"]
    }
