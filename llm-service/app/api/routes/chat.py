from fastapi import APIRouter
from app.schemas.chat import ChatRequest, ChatResponse
from app.services.chat_service import ChatService

router = APIRouter()
chat_service = ChatService()

@router.post("/send", response_model=ChatResponse)
def send_chat(request: ChatRequest):
    result = chat_service.send_message(
        user_id=request.user_id,
        message=request.message,
        conversation_id=request.conversation_id,
    )
    return ChatResponse(**result)