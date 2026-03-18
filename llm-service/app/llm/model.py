from langchain.agents import create_agent
from langchain.agents.middleware import SummarizationMiddleware
from langgraph.checkpoint.memory import InMemorySaver
from app.prompts.chat_prompt import SYSTEM_PROMPT

_checkpointer = InMemorySaver()

def get_chat_agent():
    return create_agent(
        model="gpt-5",
        tools=[],
        system_prompt=SYSTEM_PROMPT,
        checkpointer=_checkpointer,
        middleware=[
            SummarizationMiddleware(
                model="gpt-5-mini",      
                trigger=("tokens", 4000),
                keep=("messages", 8),
            )
        ],
    )