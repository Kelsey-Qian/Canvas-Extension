from langchain.agents import create_agent
from langchain.agents.middleware import SummarizationMiddleware
from langgraph.checkpoint.memory import InMemorySaver
from app.prompts.chat_prompt import SYSTEM_PROMPT
from app.core.config import settings
from app.tools.page_tools import get_current_canvas_page
from app.tools.policy_tools import (
    get_course_contact_info,
    get_course_list,
    get_course_policy,
    sync_course_policy,
)
from app.tools.assignment_tools import get_course_assignments, sync_course_assignments
from app.tools.todo_tools import (
    create_todo,
    delete_todo,
    get_todos,
    mark_todo_complete,
    mark_todo_incomplete,
    update_todo,
)
from app.tools.reminder_tools import (
    dismiss_reminder,
    get_active_reminders,
    get_reminder_rule,
    update_reminder_rule,
)
from app.tools.draft_tools import draft_course_email, draft_piazza_post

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
            get_current_canvas_page,
            get_course_list,
            get_course_policy,
            get_course_contact_info,
            sync_course_policy,
            get_course_assignments,
            sync_course_assignments,
            get_todos,
            create_todo,
            update_todo,
            mark_todo_complete,
            mark_todo_incomplete,
            delete_todo,
            get_active_reminders,
            get_reminder_rule,
            update_reminder_rule,
            dismiss_reminder,
            draft_course_email,
            draft_piazza_post,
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
