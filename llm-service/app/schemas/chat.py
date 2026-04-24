from typing import Any, List, Optional

from pydantic import BaseModel, Field

class ChatRequest(BaseModel):
    """
    Request schema for chat messages.

    - threadId: UUID of existing conversation (None = new conversation)
    - userId: User ID from Spring authentication
    - courseId: Canvas course context
    - message: User's message content
    - contextType: Canvas page type (assignment, course, etc.)
    - pageUrl: Canvas page URL for context
    - title: Optional session title (for new conversations)
    - pageContext: Current page DOM content (optional)
    """
    threadId: Optional[str] = None
    userId: int
    courseId: Optional[int] = None
    canvasCourseId: Optional[int] = None
    message: str
    contextType: Optional[str] = None
    pageUrl: Optional[str] = None
    title: Optional[str] = None
    pageContext: Optional[str] = None

class ChatResponse(BaseModel):
    """
    Response schema for chat messages.

    - threadId: UUID of the conversation (for subsequent messages)
    - answer: AI assistant's response
    - citations: Source references
    - uiEffects: Structured client-side UI updates to apply after successful mutations
    """
    threadId: str
    answer: str
    citations: List[str] = Field(default_factory=list)
    assistantPayload: Optional[dict[str, Any]] = None
    uiEffects: List[dict[str, str]] = Field(default_factory=list)
