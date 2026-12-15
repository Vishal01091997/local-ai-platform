
from typing import Literal

from pydantic import BaseModel, Field


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=20000)
    system_prompt: str = Field(
        default="You are a helpful assistant.",
        min_length=1,
        max_length=4000,
    )
    temperature: float = Field(default=0.7, ge=0.0, le=2.0)
    max_tokens: int = Field(default=500, ge=1, le=4096)
    provider: Literal[
        "litellm",
        "ollama",
        "openai",
        "gemini",
    ] | None = None


class ChatResponse(BaseModel):
    model: str
    answer: str
    provider: str = "litellm"


class HealthResponse(BaseModel):
    status: str
    app: str
    provider: str
    model: str
