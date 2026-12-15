# app/services/ai.py

from functools import lru_cache
from typing import Iterator

from openai import OpenAI

from app.core.config import get_settings


class AIProvider:
    """Routes requests to local Qwen, OpenAI, or Gemini."""

    def __init__(self) -> None:
        self.settings = get_settings()
        self.clients: dict[str, OpenAI] = {}

    def _get_client(self, provider_name: str) -> OpenAI:
        if provider_name in self.clients:
            return self.clients[provider_name]

        if provider_name == "openai":
            api_key = self.settings.openai_api_key.strip()

            if not api_key:
                raise ValueError(
                    "OpenAI is selected, but OPENAI_API_KEY is not configured."
                )

            options = {
                "api_key": api_key,
                "timeout": self.settings.ai_timeout_seconds,
                "max_retries": 1,
            }

            if self.settings.openai_base_url:
                options["base_url"] = (
                    self.settings.openai_base_url.rstrip("/")
                )

            client = OpenAI(**options)

        elif provider_name == "gemini":
            api_key = self.settings.gemini_api_key.strip()

            if not api_key:
                raise ValueError(
                    "Gemini is selected, but GEMINI_API_KEY is not configured."
                )

            client = OpenAI(
                api_key=api_key,
                base_url=(
                    self.settings.gemini_base_url.rstrip("/") + "/"
                ),
                timeout=self.settings.ai_timeout_seconds,
                max_retries=1,
            )

        elif provider_name == "litellm":
            client = OpenAI(
                base_url=self.settings.ai_base_url.rstrip("/"),
                api_key=self.settings.ai_api_key,
                timeout=self.settings.ai_timeout_seconds,
                max_retries=1,
            )

        elif provider_name == "ollama":
            client = OpenAI(
                base_url="http://127.0.0.1:11434/v1",
                api_key="ollama",
                timeout=self.settings.ai_timeout_seconds,
                max_retries=1,
            )

        else:
            raise ValueError(
                f"Unsupported AI provider: {provider_name}"
            )

        self.clients[provider_name] = client
        return client

    def model_for(self, provider_name: str) -> str:
        if provider_name == "openai":
            return self.settings.openai_model

        if provider_name == "gemini":
            return self.settings.gemini_model

        if provider_name == "litellm":
            return self.settings.litellm_model

        if provider_name == "ollama":
            return self.settings.ollama_model

        raise ValueError("Unsupported AI provider.")

    @staticmethod
    def _build_messages(
        message: str,
        system_prompt: str,
    ) -> list[dict[str, str]]:
        return [
            {
                "role": "system",
                "content": system_prompt,
            },
            {
                "role": "user",
                "content": message,
            },
        ]

    def _request_options(
        self,
        message: str,
        system_prompt: str,
        temperature: float,
        max_tokens: int,
        provider_name: str,
    ) -> dict:
        options = {
            "model": self.model_for(provider_name),
            "messages": self._build_messages(
                message,
                system_prompt,
            ),
            # Previously this was capped at 256 tokens.
            "max_tokens": max(1, min(max_tokens, 4096)),
        }

        # Keep the existing Gemini behavior. Other providers receive
        # the caller's requested temperature.
        if provider_name != "gemini":
            options["temperature"] = temperature

        return options

    def complete(
        self,
        message: str,
        system_prompt: str,
        temperature: float,
        max_tokens: int,
        provider_name: str | None = None,
    ) -> str:
        """Return a complete response using the existing JSON API."""

        selected_provider = (
            provider_name or self.settings.ai_provider
        ).strip().lower()

        client = self._get_client(selected_provider)

        options = self._request_options(
            message=message,
            system_prompt=system_prompt,
            temperature=temperature,
            max_tokens=max_tokens,
            provider_name=selected_provider,
        )

        response = client.chat.completions.create(**options)

        return response.choices[0].message.content or ""

    def stream_complete(
        self,
        message: str,
        system_prompt: str,
        temperature: float,
        max_tokens: int,
        provider_name: str | None = None,
    ) -> Iterator[str]:

        selected_provider = (
            provider_name or self.settings.ai_provider
        ).strip().lower()

        client = self._get_client(selected_provider)

        options = self._request_options(
            message=message,
            system_prompt=system_prompt,
            temperature=temperature,
            max_tokens=max_tokens,
            provider_name=selected_provider,
        )

        stream = client.chat.completions.create(
            **options,
            stream=True,
        )

        try:
            for chunk in stream:

                if not chunk.choices:
                    continue

                delta = chunk.choices[0].delta

                content = delta.content

                if isinstance(content, str) and content:
                    yield content

        finally:
            stream.close()


@lru_cache
def get_ai_provider() -> AIProvider:
    return AIProvider()