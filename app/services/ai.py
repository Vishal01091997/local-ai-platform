from functools import lru_cache

from openai import OpenAI

from app.core.config import get_settings


class AIProvider:
    """Routes requests to LiteLLM, Ollama, or OpenAI."""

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
                    "OpenAI is selected, but OPENAI_API_KEY is not configured "
                    "in the server environment."
                )

            client_options = {
                "api_key": api_key,
                "timeout": self.settings.ai_timeout_seconds,
                "max_retries": 1,
            }
            if self.settings.openai_base_url:
                client_options["base_url"] = (
                    self.settings.openai_base_url.rstrip("/")
                )

            client = OpenAI(**client_options)

        elif provider_name == "litellm":
            # Use the existing LiteLLM gateway configuration from .env.
            client = OpenAI(
                base_url=self.settings.ai_base_url.rstrip("/"),
                api_key=self.settings.ai_api_key,
                timeout=self.settings.ai_timeout_seconds,
                max_retries=1,
            )

        elif provider_name == "ollama":
            # Direct Ollama endpoint, independent of the LiteLLM gateway.
            client = OpenAI(
                base_url="http://127.0.0.1:11434/v1",
                api_key="ollama",
                timeout=self.settings.ai_timeout_seconds,
                max_retries=1,
            )

        else:
            raise ValueError("Unsupported AI provider.")

        self.clients[provider_name] = client
        return client

    def model_for(self, provider_name: str) -> str:
        if provider_name == "openai":
            return self.settings.openai_model
        if provider_name == "litellm":
            return self.settings.ai_model
        if provider_name == "ollama":
            return self.settings.ai_model
        raise ValueError("Unsupported AI provider.")

    def complete(
        self,
        message: str,
        system_prompt: str,
        temperature: float,
        max_tokens: int,
        provider_name: str | None = None,
    ) -> str:
        selected_provider = (
            provider_name or self.settings.ai_provider
        ).strip().lower()

        client = self._get_client(selected_provider)
        model_name = self.model_for(selected_provider)

        concise_prompt = (
            f"{system_prompt}\n\n"
            "Answer directly and concisely. Use plain language. "
            "For simple questions, answer in 1-3 sentences. "
            "Avoid lengthy explanations unless the user asks for detail. "
            "Do not include your internal reasoning."
        )

        response = client.chat.completions.create(
            model=model_name,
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
