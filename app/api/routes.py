from fastapi import APIRouter, HTTPException
from openai import APIConnectionError, APIStatusError, APITimeoutError

from app.core.config import get_settings
from app.schemas.chat import ChatRequest, ChatResponse, HealthResponse
from app.services.ai import get_ai_provider

router = APIRouter()


@router.get("/health", response_model=HealthResponse, tags=["operations"])
def health():
    settings = get_settings()
    return HealthResponse(
        status="ok",
        app=settings.app_name,
        provider=settings.ai_provider,
        model=settings.ai_model,
    )


@router.post("/chat", response_model=ChatResponse, tags=["chat"])
def chat(request: ChatRequest):
    provider = get_ai_provider()
    try:
        answer = provider.complete(
            message=request.message,
            system_prompt=request.system_prompt,
            temperature=request.temperature,
            max_tokens=request.max_tokens,
        )
        return ChatResponse(model=provider.model_name, answer=answer)
    except (APIConnectionError, APITimeoutError) as exc:
        raise HTTPException(
            status_code=502,
            detail="Could not connect to the configured AI provider. Check its URL and that the service is running.",
        ) from exc
    except APIStatusError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"The AI provider returned HTTP {exc.status_code}. Check the configured model name and provider logs.",
        ) from exc
