from langchain_core.prompts import ChatPromptTemplate

SYSTEM_PROMPT = """
You are a helpful assistant.
Answer the user's question clearly and concisely.
"""

# LangChain prompt template
chat_prompt = ChatPromptTemplate.from_messages([
    ("system", SYSTEM_PROMPT),
    ("user", "{question}")
])


def build_chat_prompt(user_message: str):
    """
    Build prompt messages for the LLM.
    """
    messages = chat_prompt.format_messages(
        question=user_message
    )
    return messages