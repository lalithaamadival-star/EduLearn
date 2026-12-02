import uuid
from typing import Dict, Any, Optional
from fastapi import APIRouter, HTTPException, Depends, status
from pydantic import BaseModel
from app.core.config import settings
from app.core.security import (
    get_current_user,
    hash_password,
    verify_password,
    needs_password_rehash,
    create_access_token,
)
from app.core.logging import logger

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


class LoginRequest(BaseModel):
    email: str
    password: str
    role_hint: Optional[str] = "STUDENT"


class SignupRequest(BaseModel):
    email: str
    password: str
    full_name: str
    role: str = "STUDENT"
    organization: Optional[str] = "AccessEd Learning Community"
    teacher_id: Optional[str] = None
    invite_code: Optional[str] = None


@router.post("/login")
async def login(req: LoginRequest):
    from app.repositories.store import data_store

    email_clean = req.email.strip().lower()
    if not email_clean or not req.password:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email and password are required.",
        )

    target_user = None
    stored_hash = None

    if data_store.db_url:
        try:
            with data_store._connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT id, email, full_name, role, organization, password_hash, selected_teacher_id
                        FROM public.profiles
                        WHERE LOWER(email) = %s;
                        """,
                        (email_clean,),
                    )
                    row = cur.fetchone()
            if row:
                target_user = {
                    "id": str(row[0]),
                    "email": row[1],
                    "full_name": row[2],
                    "role": row[3],
                    "organization": row[4] or "AccessEd Learning Community",
                    "selected_teacher_id": str(row[6]) if row[6] else None,
                }
                stored_hash = row[5]
        except Exception as e:
            logger.error(f"Error querying profile during login: {e}")
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Authentication service is temporarily unavailable. Please retry.",
            )

    if not target_user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password. Please check your credentials or create a new account.",
        )

    if not verify_password(req.password, stored_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password. Please check your credentials.",
        )

    # Upgrade legacy unsalted SHA-256 digests cleanly on valid login
    if data_store.db_url and needs_password_rehash(stored_hash):
        try:
            upgraded_hash = hash_password(req.password)
            with data_store._connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        "UPDATE public.profiles SET password_hash = %s, updated_at = NOW() WHERE id = %s;",
                        (upgraded_hash, target_user["id"]),
                    )
        except Exception as e:
            logger.warning(f"Legacy password hash upgrade skipped for {target_user['id']}: {e}")

    if req.role_hint:
        expected_role = req.role_hint.strip().upper()
        actual_role = (target_user.get("role") or "").strip().upper()
        if actual_role != expected_role and actual_role != "ADMIN":
            if actual_role == "TEACHER":
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="This account is registered as an Educator/Teacher. Please select 'Teacher Curriculum Suite' from the dropdown to sign in.",
                )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This account is registered as a Student. Please select 'Student Learning Workspace' from the dropdown to sign in.",
            )

    data_store.profiles[target_user["id"]] = target_user
    token = create_access_token(target_user)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": target_user,
    }


@router.post("/signup")
async def signup(req: SignupRequest):
    from app.repositories.store import data_store

    email_clean = req.email.strip().lower()
    if not email_clean or "@" not in email_clean:
        raise HTTPException(status_code=400, detail="Please provide a valid email address.")

    if not req.password or len(req.password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters.")

    role = (req.role or "STUDENT").strip().upper()
    if role == "ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator accounts cannot be self-assigned during public registration.",
        )
    if role not in ("STUDENT", "TEACHER"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported registration role. Please choose STUDENT or TEACHER.",
        )

    if role == "TEACHER" and settings.TEACHER_INVITE_CODE:
        if (req.invite_code or "").strip() != settings.TEACHER_INVITE_CODE:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Valid educator invite code required for Teacher registration.",
            )

    full_name_clean = req.full_name.strip()
    if not full_name_clean:
        raise HTTPException(status_code=400, detail="Full name is required.")

    selected_teacher_id = None
    if role == "STUDENT" and req.teacher_id:
        try:
            selected_teacher_id = str(uuid.UUID(str(req.teacher_id).strip()))
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid educator selection ID.")

    pw_hash = hash_password(req.password)
    user_id = str(uuid.uuid4())
    org = req.organization or (
        "Department of Computing" if role == "TEACHER" else "AccessEd Learning Cohort"
    )

    user = {
        "id": user_id,
        "email": email_clean,
        "full_name": full_name_clean,
        "role": role,
        "organization": org,
        "selected_teacher_id": selected_teacher_id,
    }

    if data_store.db_url:
        try:
            with data_store._connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        "SELECT id FROM public.profiles WHERE LOWER(email) = %s;",
                        (email_clean,),
                    )
                    if cur.fetchone():
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail="An account with this email already exists. Please sign in instead.",
                        )

                    if selected_teacher_id:
                        cur.execute(
                            "SELECT id FROM public.profiles WHERE id = %s AND role = 'TEACHER';",
                            (selected_teacher_id,),
                        )
                        if not cur.fetchone():
                            raise HTTPException(
                                status_code=status.HTTP_400_BAD_REQUEST,
                                detail="Selected educator account was not found.",
                            )

                    cur.execute(
                        """
                        INSERT INTO public.profiles (
                            id, email, full_name, role, organization, password_hash, selected_teacher_id, created_at, updated_at
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, NOW(), NOW());
                        """,
                        (user_id, email_clean, full_name_clean, role, org, pw_hash, selected_teacher_id),
                    )

                    cur.execute(
                        """
                        INSERT INTO public.accessibility_preferences (user_id, auditory_orientation, updated_at)
                        VALUES (%s, TRUE, NOW())
                        ON CONFLICT (user_id) DO NOTHING;
                        """,
                        (user_id,),
                    )
        except HTTPException:
            raise
        except Exception as e:
            logger.error(f"Failed to persist new profile to Supabase: {e}", exc_info=True)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Database registration failed. Please retry.",
            )

    data_store.profiles[user_id] = user
    token = create_access_token(user)
    logger.info(f"Registered account: {email_clean} ({role}, educator={selected_teacher_id})")
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": user,
    }


@router.get("/me")
async def get_me(current_user: Dict[str, Any] = Depends(get_current_user)):
    return {"user": current_user}
