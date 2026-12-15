# Import APIRouter to define and group API endpoints in FastAPI.
# Import HTTPException to return meaningful HTTP error responses
# when something goes wrong while processing a request.
from fastapi import APIRouter, HTTPException
import json
import logging
import time

from fastapi.responses import StreamingResponse

logger = logging.getLogger(__name__)
# Import exception classes from the OpenAI Python SDK.
# These are used to handle common errors that can occur when
# communicating with an AI provider through the OpenAI SDK.
from openai import APIConnectionError, APIStatusError, APITimeoutError

# Import get_settings(), which retrieves the application's
# configuration, such as the application name and default AI provider.
from app.core.config import get_settings

# Import the Pydantic schemas used to validate incoming requests
# and structure outgoing API responses.
#
# ChatRequest:
#   Defines the data accepted by the /chat endpoint.
#
# ChatResponse:
#   Defines the data returned after generating an AI response.
#
# HealthResponse:
#   Defines the data returned by the /health endpoint.
from app.schemas.chat import ChatRequest, ChatResponse, HealthResponse

# Import get_ai_provider(), which retrieves the AI service responsible
# for routing requests to the appropriate configured AI provider.
from app.services.ai import get_ai_provider


# Create an API router.
# Endpoints defined on this router can be registered with the main
# FastAPI application using app.include_router(router).
router = APIRouter()


# -------------------------------------------------------------------
# HEALTH CHECK ENDPOINT
# -------------------------------------------------------------------
#
# HTTP method: GET
# Endpoint:    /health
#
# Purpose:
#   Returns information about the application's current configuration,
#   including the application name, default AI provider, and model.
#
# response_model=HealthResponse:
#   FastAPI validates and serializes the returned data according to
#   the HealthResponse schema.
#
# tags=["operations"]:
#   Groups this endpoint under "operations" in the automatically
#   generated FastAPI documentation.
#
@router.get(
    "/health",
    response_model=HealthResponse,
    tags=["operations"],
)
def health():

    # Retrieve the application configuration.
    # This may include settings loaded from environment variables
    # or the configured .env file.
    settings = get_settings()

    # Read the default AI provider from the application settings.
    #
    # strip():
    #   Removes whitespace from the beginning and end of the string.
    #
    # lower():
    #   Converts the provider name to lowercase.
    #
    # Example:
    #   " OpenAI " becomes "openai".
    #
    # This normalization makes provider-name comparisons consistent.
    provider_name = settings.ai_provider.strip().lower()

    # Retrieve the AI provider service.
    # This service is responsible for determining how AI requests
    # are processed by the supported providers.
    provider = get_ai_provider()

    # Determine the configured model associated with the default
    # provider.
    #
    # For example, if the configured provider is "openai",
    # model_for("openai") should return the model configured for OpenAI.
    #
    # This retrieves the model identifier from the service's
    # configuration or provider mapping. It does not necessarily
    # verify that the remote model is reachable.
    model_name = provider.model_for(provider_name)

    # Return the health information using the HealthResponse schema.
    #
    # status:
    #   Indicates that the health endpoint completed successfully.
    #
    # app:
    #   Contains the configured application name.
    #
    # provider:
    #   Identifies the configured default AI provider.
    #
    # model:
    #   Identifies the model configured for that provider.
    #
    # FastAPI converts this response into JSON.
    return HealthResponse(
        status="ok",
        app=settings.app_name,
        provider=provider_name,
        model=model_name,
    )
@router.post(
    "/chat/stream",
    tags=["chat"],
)
def chat_stream(request: ChatRequest):
    """Stream generated text to the frontend using Server-Sent Events."""

    settings = get_settings()
    provider = get_ai_provider()

    selected_provider = (
        request.provider or settings.ai_provider
    ).strip().lower()

    # Validate the provider before starting the response.
    model_name = provider.model_for(selected_provider)

    def generate():
        started_at = time.perf_counter()
        first_token = True

        try:
            for text_chunk in provider.stream_complete(
                message=request.message,
                system_prompt=request.system_prompt,
                temperature=request.temperature,
                max_tokens=request.max_tokens,
                provider_name=selected_provider,
            ):
                elapsed_ms = round(
                    (time.perf_counter() - started_at) * 1000
                )

                event = {
                    "token": text_chunk,
                    "model": model_name,
                    "provider": selected_provider,
                }

                if first_token:
                    event["first_token_ms"] = elapsed_ms
                    first_token = False

                    logger.info(
                        "AI first token: provider=%s model=%s "
                        "elapsed_ms=%s",
                        selected_provider,
                        model_name,
                        elapsed_ms,
                    )

                yield (
                    "data: "
                    + json.dumps(event, ensure_ascii=False)
                    + "\n\n"
                )

            yield "data: [DONE]\n\n"

            total_ms = round(
                (time.perf_counter() - started_at) * 1000
            )

            logger.info(
                "AI stream completed: provider=%s model=%s "
                "total_ms=%s",
                selected_provider,
                model_name,
                total_ms,
            )

        except Exception as exc:
            logger.exception(
                "AI streaming failed for provider=%s",
                selected_provider,
            )

            # Do not expose API keys or raw upstream exception details.
            error_event = {
                "error": (
                    "The AI response stream failed. "
                    "Check the backend logs for details."
                )
            }

            yield (
                "data: "
                + json.dumps(error_event)
                + "\n\n"
            )

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
        },
    )

# -------------------------------------------------------------------
# CHAT ENDPOINT
# -------------------------------------------------------------------
#
# HTTP method: POST
# Endpoint:    /chat
#
# Purpose:
#   Accepts a user's message, sends it to the selected AI provider,
#   and returns the generated answer along with the provider and model.
#
# response_model=ChatResponse:
#   Ensures that the successful response follows the ChatResponse schema.
#
# tags=["chat"]:
#   Groups this endpoint under "chat" in the FastAPI documentation.
#
@router.post(
    "/chat",
    response_model=ChatResponse,
    tags=["chat"],
)
def chat(request: ChatRequest):

    # Retrieve the application configuration.
    # The configured default provider is used when the incoming
    # request does not specify a provider.
    settings = get_settings()

    # Retrieve the AI service that handles completion requests.
    #
    # The service is expected to support the provider selected for
    # the current request.
    provider = get_ai_provider()

    # Determine which AI provider should handle this chat request.
    #
    # request.provider:
    #   The provider explicitly supplied by the frontend.
    #
    # settings.ai_provider:
    #   The application's default provider, used when request.provider
    #   is missing or evaluates to an empty string.
    #
    # The "or" operator selects the first truthy value.
    #
    # strip():
    #   Removes surrounding whitespace.
    #
    # lower():
    #   Normalizes the provider name to lowercase.
    #
    # Examples:
    #
    #   request.provider = "openai"
    #       -> selected_provider = "openai"
    #
    #   request.provider = "ollama"
    #       -> selected_provider = "ollama"
    #
    #   request.provider = None
    #   settings.ai_provider = "openai"
    #       -> selected_provider = "openai"
    #
    # Important:
    #   Selecting a provider name here does not, by itself, guarantee
    #   that the AI service routes the request correctly.
    #   provider.complete() must honor the provider_name argument.
    selected_provider = (
        request.provider or settings.ai_provider
    ).strip().lower()

    # Start the try block because communicating with an AI provider
    # can fail due to invalid configuration, network problems,
    # timeouts, authentication errors, or upstream service errors.
    try:

        # Send the user's message to the AI service and obtain
        # the generated answer.
        #
        # message:
        #   The actual question or instruction submitted by the user.
        #
        # system_prompt:
        #   Optional instructions that guide the model's behavior.
        #
        # temperature:
        #   Controls the variability of the generated response,
        #   subject to the selected provider's supported behavior.
        #
        # max_tokens:
        #   Specifies the requested maximum output-token limit,
        #   subject to the selected provider's implementation.
        #
        # provider_name:
        #   Tells the AI service which provider should process
        #   this request, such as "openai" or "ollama".
        #
        # The return value is assigned to the answer variable.
        answer = provider.complete(
            message=request.message,
            system_prompt=request.system_prompt,
            temperature=request.temperature,
            max_tokens=request.max_tokens,
            provider_name=selected_provider,
        )

        # Build and return the successful chat response.
        #
        # model:
        #   Retrieves the model identifier configured for the
        #   selected provider.
        #
        # answer:
        #   Contains the text generated by the AI service.
        #
        # provider:
        #   Reports the provider selected for this request.
        #
        # ChatResponse validates the response structure, and FastAPI
        # serializes the result into JSON.
        #
        # Example response:
        #
        # {
        #     "model": "configured-model-name",
        #     "answer": "Hello! How can I help you?",
        #     "provider": "openai"
        # }
        #
        # The example values are illustrative; actual values depend
        # on the application's configuration and model output.
        return ChatResponse(
            model=provider.model_for(selected_provider),
            answer=answer,
            provider=selected_provider,
        )

    # ----------------------------------------------------------------
    # ERROR HANDLER 1: VALUE ERROR
    # ----------------------------------------------------------------
    #
    # Handles ValueError exceptions raised by the provider service.
    #
    # Depending on the service implementation, this could indicate
    # an unsupported provider, invalid configuration, or a missing
    # required setting.
    #
    # HTTP 503 means Service Unavailable.
    #
    # detail=str(exc):
    #   Passes the exception's message to the client.
    #
    # "from exc":
    #   Preserves the original exception as the cause for debugging.
    #
    except ValueError as exc:
        raise HTTPException(
            status_code=503,
            detail=str(exc),
        ) from exc

    # ----------------------------------------------------------------
    # ERROR HANDLER 2: CONNECTION FAILURE OR TIMEOUT
    # ----------------------------------------------------------------
    #
    # APIConnectionError:
    #   Indicates that the OpenAI SDK could not establish or maintain
    #   the required connection to the service.
    #
    # APITimeoutError:
    #   Indicates that the request timed out.
    #
    # HTTP 502 means Bad Gateway. It is used here to indicate that
    # the application could not successfully communicate with the
    # upstream AI provider.
    #
    # The client receives a general troubleshooting message rather
    # than detailed low-level connection information.
    #
    # Note:
    #   These are OpenAI SDK exception classes. Other provider SDKs
    #   may raise different exceptions that require separate handling
    #   or translation in the provider service.
    #
    except (APIConnectionError, APITimeoutError) as exc:
        raise HTTPException(
            status_code=502,
            detail=(
                "Could not connect to the selected AI provider. "
                "Check its configuration and service availability."
            ),
        ) from exc

    # ----------------------------------------------------------------
    # ERROR HANDLER 3: UPSTREAM HTTP ERROR
    # ----------------------------------------------------------------
    #
    # APIStatusError:
    #   Represents an HTTP error response returned by a service
    #   through the OpenAI SDK.
    #
    # Examples of possible upstream errors include:
    #   - Authentication failures.
    #   - Invalid model identifiers.
    #   - Rate limits or quota-related failures.
    #   - Other provider-side HTTP errors.
    #
    # The precise cause depends on the upstream HTTP status code
    # and the provider's response.
    #
    # exc.status_code:
    #   Contains the HTTP status code returned by the upstream service.
    #
    # HTTP 502:
    #   Reports that the application received an unsuccessful response
    #   from the upstream AI service.
    #
    # The detail message includes the upstream status code and
    # recommends checking the model name, credentials, and logs.
    #
    except APIStatusError as exc:
        raise HTTPException(
            status_code=502,
            detail=(
                f"The AI provider returned HTTP {exc.status_code}. "
                "Check the model name, API credentials, and provider logs."
            ),
        ) from exc