from fastapi import APIRouter, HTTPException
from openai import APIConnectionError, APIStatusError, APITimeoutError

from app.core.config import get_settings
from app.schemas.chat import ChatRequest, ChatResponse, HealthResponse
from app.services.ai import get_ai_provider

router = APIRouter()


@router.get("/health", response_model=HealthResponse, tags=["operations"])
def health():
    settings = get_settings()
    provider_name = settings.ai_provider.strip().lower()

    provider = get_ai_provider()
    model_name = provider.model_for(provider_name)

    return HealthResponse(
        status="ok",
        app=settings.app_name,
        provider=provider_name,
        model=model_name,
    )


@router.post("/chat", response_model=ChatResponse, tags=["chat"])
def chat(request: ChatRequest):
    settings = get_settings()
    provider = get_ai_provider()

    selected_provider = (
        request.provider or settings.ai_provider
    ).strip().lower()

    try:
        answer = provider.complete(
            message=request.message,
            system_prompt=request.system_prompt,
            temperature=request.temperature,
            max_tokens=request.max_tokens,
            provider_name=selected_provider,
        )

        return ChatResponse(
            model=provider.model_for(selected_provider),
            answer=answer,
            provider=selected_provider,
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=503,
            detail=str(exc),
        ) from exc

    except (APIConnectionError, APITimeoutError) as exc:
        raise HTTPException(
            status_code=502,
            detail=(
                "Could not connect to the selected AI provider. "
                "Check its configuration and service availability."
            ),
        ) from exc

    except APIStatusError as exc:
        raise HTTPException(
            status_code=502,
            detail=(
                f"The AI provider returned HTTP {exc.status_code}. "
                "Check the model name, API credentials, and provider logs."
            ),
        ) from exc
