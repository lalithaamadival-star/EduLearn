import base64
import hashlib
import hmac
import json
import os
import secrets
import tempfile
import time
from typing import Optional, Dict, Any
from fastapi import Header, HTTPException, status, Depends
from app.core.config import settings
from app.core.logging import logger

_PBKDF2_SCHEME = "pbkdf2_sha256"
_PBKDF2_ITERATIONS = 310_000
_EPHEMERAL_DEV_KEY: Optional[bytes] = None
_WARNED_EPHEMERAL_KEY = False
_SUPABASE_HTTP_CLIENT = None


async def close_auth_client():
    global _SUPABASE_HTTP_CLIENT
    if _SUPABASE_HTTP_CLIENT is not None and not _SUPABASE_HTTP_CLIENT.is_closed:
        await _SUPABASE_HTTP_CLIENT.aclose()
        _SUPABASE_HTTP_CLIENT = None


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    padding = "=" * (-len(encoded) % 4)
    return base64.urlsafe_b64decode(encoded + padding)


def _get_signing_key() -> bytes:
    """Returns configured AUTH_SECRET_KEY or a runtime-generated 256-bit CSPRNG signing key."""
    global _EPHEMERAL_DEV_KEY, _WARNED_EPHEMERAL_KEY
    secret = (settings.AUTH_SECRET_KEY or "").strip()
    if secret:
        return secret.encode("utf-8")

    if _EPHEMERAL_DEV_KEY is None:
        key_file = os.path.join(tempfile.gettempdir(), "accessed_runtime_jwt.key")
        try:
            if os.path.isfile(key_file):
                with open(key_file, "rb") as kf:
                    raw = kf.read().strip()
                if len(raw) >= 32:
                    _EPHEMERAL_DEV_KEY = raw
            if _EPHEMERAL_DEV_KEY is None:
                os.makedirs(os.path.dirname(key_file), exist_ok=True)
                generated = secrets.token_hex(32).encode("ascii")
                with open(key_file, "wb") as kf:
                    kf.write(generated)
                try:
                    os.chmod(key_file, 0o600)
                except OSError:
                    pass
                _EPHEMERAL_DEV_KEY = generated
        except OSError:
            _EPHEMERAL_DEV_KEY = secrets.token_bytes(32)

    if not _WARNED_EPHEMERAL_KEY:
        logger.warning(
            "AUTH_SECRET_KEY is not set; using a runtime-generated CSPRNG signing key. "
            "Set AUTH_SECRET_KEY in environment variables for multi-replica deployments."
        )
        _WARNED_EPHEMERAL_KEY = True
    return _EPHEMERAL_DEV_KEY


def hash_password(password: str) -> str:
    """Hashes a plaintext password with a random 16-byte salt using PBKDF2-HMAC-SHA256."""
    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, _PBKDF2_ITERATIONS)
    salt_b64 = base64.b64encode(salt).decode("ascii")
    digest_b64 = base64.b64encode(digest).decode("ascii")
    return f"{_PBKDF2_SCHEME}${_PBKDF2_ITERATIONS}${salt_b64}${digest_b64}"


def needs_password_rehash(stored_hash: Optional[str]) -> bool:
    """Returns True when an existing non-empty hash uses a legacy format that should be upgraded."""
    return bool(stored_hash) and not str(stored_hash).startswith(f"{_PBKDF2_SCHEME}$")


def verify_password(password: str, stored_hash: Optional[str]) -> bool:
    """
    Verifies a password against a salted PBKDF2 hash (or legacy 64-char SHA-256 hex digest).
    Rejects missing or empty hashes to prevent passwordless logins.
    """
    if not password or not stored_hash or not isinstance(stored_hash, str):
        return False

    if stored_hash.startswith(f"{_PBKDF2_SCHEME}$"):
        parts = stored_hash.split("$")
        if len(parts) != 4:
            return False
        _, iter_str, salt_b64, expected_b64 = parts
        try:
            iterations = int(iter_str)
            salt = base64.b64decode(salt_b64.encode("ascii"))
            expected_digest = base64.b64decode(expected_b64.encode("ascii"))
        except Exception:
            return False
        computed = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
        return hmac.compare_digest(computed, expected_digest)

    # Support legacy unsalted SHA-256 hex digests strictly so login can upgrade them on verification.
    if len(stored_hash) == 64 and all(ch in "0123456789abcdefABCDEF" for ch in stored_hash):
        legacy = hashlib.sha256(password.encode("utf-8")).hexdigest()
        return hmac.compare_digest(legacy.lower(), stored_hash.lower())

    return False


def create_access_token(user: Dict[str, Any]) -> str:
    """Mints an HMAC-SHA256 signed JWT containing authoritative subject ID and role."""
    now = int(time.time())
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "sub": str(user["id"]),
        "role": (user.get("role") or "STUDENT").strip().upper(),
        "iat": now,
        "exp": now + int(settings.AUTH_TOKEN_TTL_SECONDS),
    }
    header_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    sig = hmac.new(_get_signing_key(), signing_input, hashlib.sha256).digest()
    return f"{header_b64}.{payload_b64}.{_b64url_encode(sig)}"


def verify_access_token(token: str) -> Optional[Dict[str, Any]]:
    """Validates an HS256 JWT signature and expiration timestamp."""
    if not token or token.count(".") != 2:
        return None
    header_b64, payload_b64, sig_b64 = token.split(".")
    try:
        header = json.loads(_b64url_decode(header_b64))
        if header.get("alg") != "HS256":
            return None
        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        expected_sig = hmac.new(_get_signing_key(), signing_input, hashlib.sha256).digest()
        provided_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, provided_sig):
            return None
        payload = json.loads(_b64url_decode(payload_b64))
    except Exception:
        return None

    sub = payload.get("sub")
    exp = payload.get("exp")
    if not sub or not isinstance(exp, (int, float)) or time.time() >= float(exp):
        return None
    return payload


def _extract_bearer_token(authorization: Optional[str]) -> str:
    if not authorization:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authorization header missing. Please sign in.",
        )
    parts = authorization.strip().split(None, 1)
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid bearer authorization header. Please sign in.",
        )
    return parts[1].strip()


async def get_current_user(authorization: Optional[str] = Header(None)) -> Dict[str, Any]:
    """
    Validates a signed HS256 JWT (or verified Supabase Auth JWT) and resolves
    the authoritative user profile by immutable ID rather than email/prefix heuristics.
    """
    global _SUPABASE_HTTP_CLIENT
    token = _extract_bearer_token(authorization)
    from app.repositories.store import data_store
    data_store.ensure_loaded()

    # 1. Validate local HS256 JWT
    claims = verify_access_token(token)
    if claims:
        user_id = str(claims["sub"]).strip()
        cached = data_store.profiles.get(user_id)
        if cached:
            if not cached.get("is_active", True):
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account disabled.")
            return {k: v for k, v in cached.items() if k != "password_hash"}

        if data_store.db_url:
            try:
                with data_store._connection() as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            """
                            SELECT id, email, full_name, role, organization, selected_teacher_id
                            FROM public.profiles
                            WHERE id::text = %s;
                            """,
                            (user_id,),
                        )
                        row = cur.fetchone()
                if row:
                    user_dict = {
                        "id": str(row[0]),
                        "email": row[1],
                        "full_name": row[2],
                        "role": row[3],
                        "organization": row[4] or "AccessEd Learning Community",
                        "selected_teacher_id": str(row[5]) if row[5] else None,
                    }
                    data_store.profiles[user_dict["id"]] = user_dict
                    return user_dict
            except HTTPException:
                raise
            except Exception as e:
                logger.error(f"Error querying profile from database: {e}")
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Authentication service is temporarily unavailable. Please retry.",
                )

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session. Please sign in again.",
        )

    # 2. Verify Supabase Auth JWT if configured (authoritative role resolved from DB, never user_metadata)
    if settings.SUPABASE_URL and settings.SUPABASE_ANON_KEY:
        import httpx
        try:
            if _SUPABASE_HTTP_CLIENT is None or _SUPABASE_HTTP_CLIENT.is_closed:
                _SUPABASE_HTTP_CLIENT = httpx.AsyncClient(timeout=5.0)
            resp = await _SUPABASE_HTTP_CLIENT.get(
                f"{settings.SUPABASE_URL}/auth/v1/user",
                headers={
                    "Authorization": f"Bearer {token}",
                    "apikey": settings.SUPABASE_ANON_KEY,
                },
            )
            if resp.status_code == 200:
                supa_data = resp.json()
                auth_uid = str(supa_data.get("id") or "").strip()
                email_clean = (supa_data.get("email") or "").strip().lower()
                if data_store.db_url and (auth_uid or email_clean):
                    with data_store._connection() as conn:
                        with conn.cursor() as cur:
                            cur.execute(
                                """
                                SELECT id, email, full_name, role, organization, selected_teacher_id
                                FROM public.profiles
                                WHERE id::text = %s OR LOWER(email) = %s
                                LIMIT 1;
                                """,
                                (auth_uid, email_clean),
                            )
                            row = cur.fetchone()
                    if row:
                        profile = {
                            "id": str(row[0]),
                            "email": row[1],
                            "full_name": row[2],
                            "role": row[3],
                            "organization": row[4] or "AccessEd",
                            "selected_teacher_id": str(row[5]) if row[5] else None,
                        }
                        data_store.profiles[profile["id"]] = profile
                        return profile

                if auth_uid:
                    user_metadata = supa_data.get("user_metadata", {})
                    profile = {
                        "id": auth_uid,
                        "email": supa_data.get("email"),
                        "full_name": user_metadata.get("full_name", supa_data.get("email")),
                        "role": "STUDENT",
                        "organization": user_metadata.get("organization", "AccessEd"),
                        "selected_teacher_id": None,
                        "is_active": True,
                    }
                    return profile
        except HTTPException:
            raise
        except Exception as e:
            logger.warning(f"Supabase auth verification failed: {e}")

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired session. Please sign in again.",
    )


def require_role(required_role: str):
    async def role_checker(user: Dict[str, Any] = Depends(get_current_user)):
        role = (user.get("role") or "STUDENT").strip().upper()
        req = required_role.strip().upper()
        if role != req and role != "ADMIN":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied: {req} role required.",
            )
        return user

    return role_checker
