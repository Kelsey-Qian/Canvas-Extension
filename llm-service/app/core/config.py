from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "chatbot-service"
    app_env: str = "local"

    model_name: str = "gpt-4o-mini"

    openai_api_key: str
    langsmith_api_key: str | None = None
    langsmith_tracing: str | None = None
    langsmith_project: str | None = None

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()