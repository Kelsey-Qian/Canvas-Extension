from app.schemas.chat import ChatRequest, ChatResponse
from app.llm.model import get_chat_model
from app.prompts.chat_prompt import build_chat_prompt


async def ask_chat(request: ChatRequest) -> ChatResponse:
    """
    Process chat request and return LLM response.
    """

    model = get_chat_model()

    messages = build_chat_prompt(request.message)

    result = model.invoke(messages)

    answer = result.content

    return ChatResponse(answer=answer)