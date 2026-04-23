from langchain.agents import create_agent
from langchain.agents.middleware import SummarizationMiddleware
from langgraph.checkpoint.memory import InMemorySaver
from app.prompts.chat_prompt import SYSTEM_PROMPT
from app.core.config import settings
from app.tools.policy_tools import (
    get_course_contact_info,
    get_course_list,
    get_course_policy,
    sync_course_policy,
)
from app.tools.assignment_tools import get_course_assignments, sync_course_assignments

_checkpointer = InMemorySaver()

def get_chat_agent():
    """
    Creates a LangChain agent with in-memory conversation history.
    Uses session_id from Spring Boot as thread_id for conversation continuity.

    Note: InMemorySaver means conversation history is lost on FastAPI restart.
    """
    return create_agent(
        model=settings.model_name,
        tools=[
            get_course_list,
            get_course_policy,
            get_course_contact_info,
            sync_course_policy,
            get_course_assignments,
            sync_course_assignments,
        ],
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
