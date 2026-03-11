from langchain.chat_models import init_chat_model

from app.core.config import settings


def get_chat_model():
    return init_chat_model(
        model=settings.model_name,
        model_provider="openai",
        temperature=0.2,
    )