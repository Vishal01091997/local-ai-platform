from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "Local AI Platform API"
    app_env: str = "development"
    host: str = "127.0.0.1"
    port: int = 8000

    # Default AI provider
    ai_provider: str = "litellm"
    ai_base_url: str = "http://127.0.0.1:4000/v1"
    ai_api_key: str = ""
    ai_model: str = "local-qwen"

    # Ollama local model
    ollama_model: str = "qwen3:1.7b"

    # LiteLLM gateway model
    litellm_model: str = "local-qwen"

    # OpenAI configuration
    openai_api_key: str = ""
    openai_model: str = "gpt-4.1-mini"
    openai_base_url: str | None = None

    # Gemini configuration
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    gemini_base_url: str = (
        "https://generativelanguage.googleapis.com/v1beta/openai/"
    )

    # Application settings
    ai_timeout_seconds: float = 120.0
    cors_origins: list[str] = []


@lru_cache
def get_settings() -> Settings:
    return Settings()