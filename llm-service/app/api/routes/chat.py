from fastapi import APIRouter

from app.llm.model import get_chat_model
from app.schemas.chat import ChatRequest, ChatResponse

router = APIRouter(prefix="/chat", tags=["chat"])

llm = get_chat_model()


@router.post("", response_model=ChatResponse)
def chat(req: ChatRequest) -> ChatResponse:
    response = llm.invoke(
        req.message,
        config={
            "run_name": "minimal_chat_test",
            "tags": ["fastapi", "langchain", "setup"],
        },
    )
    return ChatResponse(answer=response.content)