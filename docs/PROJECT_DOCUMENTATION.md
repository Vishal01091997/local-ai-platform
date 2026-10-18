# Local AI Platform — Technical Documentation

**Version:** 0.1.0
**Status:** Working local prototype
**Environment:** Windows, Python
**Application:** FastAPI
**Gateway:** LiteLLM
**Inference runtime:** Ollama
**Model:** Qwen3 8B (`qwen3:8b`)

## 1. Overview

The Local AI Platform is a locally hosted AI application that exposes a chat API through FastAPI and routes model requests through LiteLLM to a Qwen3 8B model running in Ollama.

The architecture separates the API layer, model gateway, and inference runtime so that model routing can evolve without requiring a complete rewrite of the application.

## 2. Architecture

```text
Client / Browser
       |
       v
FastAPI — 127.0.0.1:8000
       |
       v
OpenAI Python SDK
       |
       v
LiteLLM — 127.0.0.1:4000
       |
       v
Ollama — 127.0.0.1:11434
       |
       v
Qwen3 8B — qwen3:8b
```

### Component responsibilities

- **FastAPI:** Validates requests, invokes the AI provider, and returns JSON responses.
- **OpenAI Python SDK:** Communicates with the OpenAI-compatible gateway.
- **LiteLLM:** Routes requests through the model alias `local-qwen`.
- **Ollama:** Runs the model locally.
- **Qwen3 8B:** Generates the responses.
- **Pydantic schemas:** Define API request and response models.
- **Environment configuration:** Supplies application settings and credentials.

## 3. Project structure

```text
local-ai-platform/
├── app/
│   ├── main.py
│   ├── api/
│   │   └── routes.py
│   ├── core/
│   │   └── config.py
│   ├── schemas/
│   │   └── chat.py
│   └── services/
│       └── ai.py
├── gateway/
│   ├── .venv/
│   └── litellm_config.yaml
├── deploy/
├── scripts/
├── tests/
├── .venv/
├── .env
├── .env.example
├── README.md
└── requirements.txt
```

This is the known structure; deployment and test contents still need a complete audit.

## 4. Technologies

| Technology | Purpose |
|---|---|
| Python | Application runtime |
| FastAPI | HTTP API framework |
| Pydantic | Request validation and settings |
| OpenAI Python SDK | Compatible chat API client |
| LiteLLM | Model gateway |
| Ollama | Local model serving |
| Qwen3 8B | Language model |
| PowerShell | Windows operations |

The reported LiteLLM version during development was 1.105.1.

## 5. Configuration

The application's `.env` was configured with these values:

```dotenv
AI_PROVIDER=litellm
AI_BASE_URL=http://127.0.0.1:4000/v1
AI_API_KEY=<gateway-key>
AI_MODEL=local-qwen
AI_TIMEOUT_SECONDS=120
```

Replace `<gateway-key>` with a placeholder in documentation only; never put the real secret in this file.

### LiteLLM model mapping

The known model configuration in `gateway/litellm_config.yaml` is:

```yaml
model_list:
  - model_name: local-qwen
    litellm_params:
      model: ollama_chat/qwen3:8b
      api_base: http://127.0.0.1:11434
```

If gateway authentication is enabled, configure the master key through the environment rather than hard-coding it in YAML.

## 6. API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/` | Web root |
| GET | `/api/v1/health` | Application health check |
| POST | `/api/v1/chat` | Chat completion |
| GET | `/v1/models` | LiteLLM model list |
| POST | `/v1/chat/completions` | OpenAI-compatible gateway request |

Base URLs:

- FastAPI: `http://127.0.0.1:8000`
- LiteLLM: `http://127.0.0.1:4000`
- Ollama: `http://127.0.0.1:11434`

## 7. Chat API

Example request to `POST /api/v1/chat`:

```json
{
  "message": "Reply with exactly: Hello from my local AI.",
  "system_prompt": "Follow the user's instructions exactly.",
  "temperature": 0.2,
  "max_tokens": 700
}
```

Example response:

```json
{
  "model": "local-qwen",
  "answer": "Hello from my local AI."
}
```

The actual schema defaults and validation constraints should be checked in `app/schemas/chat.py`.

### PowerShell test

```powershell
$body = @{
    message = "Reply with exactly: Local AI works."
    system_prompt = "Follow the user's instructions exactly."
    temperature = 0.2
    max_tokens = 700
} | ConvertTo-Json

Invoke-RestMethod `
    -Uri "http://127.0.0.1:8000/api/v1/chat" `
    -Method Post `
    -ContentType "application/json" `
    -Body $body |
    ConvertTo-Json -Depth 5
```

## 8. Application implementation

### `app/main.py`

Creates the FastAPI application and configures application metadata, lifecycle handling, and CORS where configured.

### `app/api/routes.py`

Handles chat requests, calls the AI provider, returns the response schema, and handles selected upstream connection and timeout errors.

### `app/core/config.py`

Defines application settings and defaults, including the AI base URL, model name, API key, and timeout.

### `app/schemas/chat.py`

Defines request and response data models. Inspect this file to verify the current default `max_tokens` value.

### `app/services/ai.py`

Creates the OpenAI-compatible client, sends the system and user messages, and extracts the first completion's message content.

The current implementation returns an empty string when the model provides no visible content. Improved handling of empty responses and token-limit exhaustion remains recommended.

### `gateway/litellm_config.yaml`

Maps `local-qwen` to the Ollama model `qwen3:8b`.

## 9. Verified development history

### LiteLLM setup

LiteLLM was installed in `gateway/.venv` and configured to route `local-qwen` to Ollama.

A Windows console encoding issue was addressed during development with:

```powershell
$env:PYTHONUTF8 = "1"
$env:PYTHONIOENCODING = "utf-8"
```

### FastAPI integration

The application was configured to use:

```text
http://127.0.0.1:4000/v1
```

The application model alias was set to `local-qwen`.

### Empty response investigation

With `max_tokens=100`, the direct gateway request exhausted its completion budget before producing visible text. The response showed `finish_reason=length`.

With `max_tokens=500`, the request completed normally and returned:

```text
FastAPI to LiteLLM to Qwen works.
```

The same request then succeeded through FastAPI.

**Verified:** The local Ollama → LiteLLM → FastAPI chat path worked end to end.

## 10. Starting the services

### Ollama

Verify the runtime:

```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags"
```

### LiteLLM

From the project root, ensure its master key is loaded into the environment if authentication is enabled. Then run:

```powershell
.\gateway\.venv\Scripts\litellm.exe `
    --config .\gateway\litellm_config.yaml `
    --host 127.0.0.1 `
    --port 4000
```

### FastAPI

From the project root:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app `
    --reload `
    --host 127.0.0.1 `
    --port 8000
```

The `--reload` flag is intended for development.

## 11. Security

Before exposing the gateway beyond the local machine:

1. Replace any predictable development key with a cryptographically random key.
2. Configure LiteLLM to require the master key.
3. Set `AI_API_KEY` and `LITELLM_MASTER_KEY` to the same value for this single-key setup.
4. Restart LiteLLM with the new key in its environment.
5. Restart FastAPI so it loads the updated `.env`.
6. Verify authenticated requests succeed and unauthenticated requests fail.
7. Keep `.env` out of source control.
8. Keep services bound to `127.0.0.1` until remote access is intentionally secured.
9. Use HTTPS or a trusted reverse proxy, firewall restrictions, and appropriate access controls for remote deployments.

**Status:** Key rotation and authentication verification must be confirmed separately before they are considered complete.

Recommended `.gitignore` entries:

```gitignore
.env
.venv/
**/.venv/
__pycache__/
*.py[cod]
.pytest_cache/
```

Do not commit real keys or credentials.

## 12. Testing

Check the FastAPI health endpoint:

```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:8000/api/v1/health"
```

Run the existing test suite:

```powershell
.\.venv\Scripts\python.exe -m pytest
```

Test coverage and the current automated test results have not been established in this document.

Recommended additional tests include:

- Invalid request payloads.
- Missing authentication.
- Gateway unavailable.
- Model timeout.
- Empty model content.
- Token-limit exhaustion.
- Configuration validation.
- Health endpoint behavior.

## 13. Known limitations

- The application is a local prototype.
- The schema's current default token limit needs verification.
- Empty model responses are currently converted to an empty string.
- Reasoning tokens may consume a substantial portion of the completion budget.
- A successful health check does not necessarily prove model inference works.
- Gateway key rotation has not been confirmed complete.
- Automated tests and deployment files require further review.
- Multi-user authentication, monitoring, quotas, and production deployment are not established features.

## 14. Development roadmap

### Phase 1: Stabilization

- Rotate and verify gateway credentials.
- Verify that unauthenticated requests are rejected.
- Increase the default completion budget appropriately.
- Improve empty-response and token-limit handling.
- Run the automated tests.

### Phase 2: Reliability

- Add structured logging and request IDs.
- Improve error mapping.
- Validate configuration at startup.
- Add integration tests.
- Add bounded retry policies.

### Phase 3: User experience

- Verify and improve the web interface.
- Add loading and error states.
- Add conversation history if needed.
- Add model and generation controls.

### Phase 4: Deployment

- Create repeatable startup and shutdown procedures.
- Review Docker or other deployment options.
- Add health monitoring and log retention.
- Establish backup and recovery procedures.
- Harden remote access.

### Phase 5: Scaling

- Benchmark model performance on target hardware.
- Measure latency, throughput, and memory usage.
- Add additional model aliases as needed.
- Evaluate inference servers and concurrency limits.

## 15. Project status

| Capability | Status |
|---|---|
| Local Ollama inference | Verified |
| LiteLLM gateway | Verified |
| FastAPI startup | Verified |
| End-to-end chat | Verified |
| Model alias configuration | Implemented |
| Environment-based app configuration | Implemented |
| Gateway key rotation | Requires verification |
| Authentication enforcement after rotation | Requires verification |
| Token default adjustment | Requires verification |
| Empty-response handling | Improvement needed |
| Automated test results | Not established |
| Production deployment | Not established |

## 16. Summary

The Local AI Platform has a working local inference path using FastAPI, LiteLLM, Ollama, and Qwen3 8B. The main integration issue identified during development was insufficient completion-token budget for the model's reasoning behavior.

The next priorities are to verify gateway authentication, set an appropriate default completion budget, improve empty-response handling, and run automated tests before expanding the application or exposing it to other machines.

---

*This document describes verified behavior and identified plans from the development session. Features marked as requiring verification should not be treated as completed until tested.*
