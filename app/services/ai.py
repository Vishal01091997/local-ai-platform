
from functools import lru_cache

from openai import OpenAI

from app.core.config import get_settings


class AIProvider:
    """Small provider boundary for OpenAI-compatible local AI APIs."""

    def __init__(self) -> None:
        settings = get_settings()
        self.model_name = settings.ai_model
        self.client = OpenAI(
            base_url=settings.ai_base_url.rstrip("/"),
            api_key=settings.ai_api_key,
            timeout=settings.ai_timeout_seconds,
            max_retries=1,
        )

    def complete(
        self,
        message: str,
        system_prompt: str,
        temperature: float,
        max_tokens: int,
    ) -> str:
        concise_prompt = (
            f"{system_prompt}\n\n"
            "Answer directly and concisely. Use plain language. "
            "For simple questions, answer in 1-3 sentences. "
            "Avoid lengthy explanations unless the user asks for detail. "
            "Do not include your internal reasoning."
        )

        response = self.client.chat.completions.create(
            model=self.model_name,
            messages=[
                {"role": "system", "content": concise_prompt},
                {"role": "user", "content": message},
            ],
            temperature=temperature,
            max_tokens=min(max_tokens, 256),
        )

        return response.choices[0].message.content or ""


@lru_cache
def get_ai_provider() -> AIProvider:
    return AIProvider()
