from fastapi import APIRouter, Depends, Header
from sqlalchemy.orm import Session
from app.schemas.chat import ChatRequest, ChatResponse
from app.services.chat_service import ChatService
from app.database import get_db

router = APIRouter()
chat_service = ChatService()

@router.post("", response_model=ChatResponse)
def send_chat(
    request: ChatRequest,
    db: Session = Depends(get_db),
    x_canvas_token: str | None = Header(default=None),
):
    """
    Process a chat message and persist conversation to database.

    Request:
        - threadId: Existing conversation ID (None = new conversation)
        - userId: User ID from Spring authentication
        - courseId: Canvas course context
        - message: User's message
        - contextType: Canvas page type
        - pageUrl: Canvas page URL
        - title: Session title (optional)

    Response:
        - threadId: Conversation ID (for subsequent messages)
        - answer: AI assistant's response
        - citations: Source references
    """
    result = chat_service.send_message(
        db=db,
        thread_id=request.threadId,
        user_id=request.userId,
        course_id=request.courseId,
        canvas_course_id=request.canvasCourseId,
        message=request.message,
        context_type=request.contextType,
        page_url=request.pageUrl,
        title=request.title,
        page_context=request.pageContext,
        canvas_token=x_canvas_token,
    )
    return ChatResponse(**result)
