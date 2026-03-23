from langchain.agents import create_agent
from langchain.agents.middleware import SummarizationMiddleware
from langgraph.checkpoint.memory import InMemorySaver
from app.prompts.chat_prompt import SYSTEM_PROMPT
from app.core.config import settings

_checkpointer = InMemorySaver()

def get_chat_agent():
    """
    Creates a LangChain agent with in-memory conversation history.
    Uses session_id from Spring Boot as thread_id for conversation continuity.

    Note: InMemorySaver means conversation history is lost on FastAPI restart.
    """
    return create_agent(
        model=settings.model_name,
        tools=[],
        system_prompt=SYSTEM_PROMPT,
        checkpointer=_checkpointer,
        middleware=[
            SummarizationMiddleware(
                model=settings.model_name,
                trigger=("tokens", 4000),
                keep=("messages", 8),
            )
        ],
    )