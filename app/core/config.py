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

    # "ollama" uses Ollama's OpenAI-compatible endpoint by default.
    # "openai_compatible" supports other compatible hosted/local endpoints.
    ai_provider: str = "ollama"
    ai_base_url: str = "http://127.0.0.1:11434/v1"
    ai_api_key: str = "ollama"
    ai_model: str = "qwen3:8b"
    ai_timeout_seconds: float = 120.0

    cors_origins: list[str] = []


@lru_cache
def get_settings() -> Settings:
    return Settings()
