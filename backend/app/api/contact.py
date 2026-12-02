import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException
from app.models.schemas import ContactSubmissionRequest
from app.core.logging import logger

router = APIRouter(prefix="/api/contact", tags=["Support & Contact"])


@router.post("")
async def submit_contact_inquiry(req: ContactSubmissionRequest):
    if "@" not in req.email:
        raise HTTPException(status_code=400, detail="Valid email address is required.")
    ticket_id = f"ACC-{uuid.uuid4().hex[:8].upper()}"
    logger.info(
        f"Received accessible contact inquiry {ticket_id} from {req.role} ({req.email}): {req.message[:120]}"
    )
    return {
        "status": "received",
        "ticket_id": ticket_id,
        "submitted_at": datetime.now(timezone.utc).isoformat(),
        "message": "Your message has been logged with the AccessEd Support team.",
    }
