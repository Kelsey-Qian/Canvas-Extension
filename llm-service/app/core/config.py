from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import field_validator


class Settings(BaseSettings):
    app_name: str = "chatbot-service"
    app_env: str = "local"

    model_name: str = "gpt-4o-mini"

    openai_api_key: str
    langsmith_api_key: str | None = None
    langsmith_tracing: str | None = None
    langsmith_project: str | None = None

    # PHI De-identification settings
    phi_anonymization_enabled: bool = True

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @field_validator("openai_api_key")
    @classmethod
    def validate_openai_api_key(cls, v: str) -> str:
        """Validate OpenAI API key format and security."""
        if not v or v.strip() == "":
            raise ValueError("OpenAI API key cannot be empty")

        v = v.strip()

        # Check for common placeholder values
        placeholder_patterns = [
            "your-api-key",
            "insert-key-here",
            "xxx",
            "test",
            "dummy",
            "placeholder",
            "your_openai_key",
        ]
        if any(pattern in v.lower() for pattern in placeholder_patterns):
            raise ValueError(
                "OpenAI API key appears to be a placeholder. "
                "Please provide a valid API key."
            )

        # Validate OpenAI key format (should start with sk- or sk-proj-)
        if not v.startswith(("sk-", "sk-proj-")):
            raise ValueError(
                "Invalid OpenAI API key format. "
                "Key should start with 'sk-' or 'sk-proj-'"
            )

        # Check minimum length (OpenAI keys are typically 40+ characters)
        if len(v) < 20:
            raise ValueError(
                "OpenAI API key is too short. "
                "Valid keys are typically 40+ characters."
            )

        return v


settings = Settings()