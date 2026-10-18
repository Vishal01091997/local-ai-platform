# Local AI Platform API

A small, portable FastAPI application that calls any OpenAI-compatible chat-completions endpoint. Default configuration targets Ollama running on the same Windows PC.

## Prerequisites

- Windows 10/11
- Python 3.12
- Ollama installed and running
- 32 GB RAM is a comfortable starting point for Qwen3 8B in a typical quantized Ollama build; actual use varies with context and workload.

## Windows setup

Open PowerShell in this project directory.

```powershell
# 1. Confirm Python is available
py --version
python --version

# 2. Create an isolated environment
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1

# If script execution is blocked for this terminal, use:
# Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
# .\.venv\Scripts\Activate.ps1

# 3. Install dependencies
python -m pip install --upgrade pip
python -m pip install -r requirements.txt

# 4. Create local configuration
Copy-Item .env.example .env

# 5. In another terminal, install/run Ollama and download a model
ollama pull qwen3:8b
ollama serve

# If Ollama is already running as a Windows background app, you usually do not need to run `ollama serve`.

# 6. Start the API from the project root
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Open `http://127.0.0.1:8000/docs` to try the API.

## API routes

- `GET /` — service metadata
- `GET /api/v1/health` — configuration-level health check (does not prove model inference is working)
- `POST /api/v1/chat` — sends one prompt to the configured model

Example request:

```powershell
$body = @{
  message = "Explain APIs in simple terms."
  system_prompt = "You are a helpful assistant."
  temperature = 0.7
  max_tokens = 300
} | ConvertTo-Json

Invoke-RestMethod `
  -Uri "http://127.0.0.1:8000/api/v1/chat" `
  -Method Post `
  -ContentType "application/json" `
  -Body $body
```

## Change model or provider

Edit `.env`, then restart the API.

```dotenv
AI_PROVIDER=ollama
AI_BASE_URL=http://127.0.0.1:11434/v1
AI_API_KEY=ollama
AI_MODEL=qwen3:8b
```

For another OpenAI-compatible service, change `AI_BASE_URL`, `AI_API_KEY`, and `AI_MODEL` to that provider's documented values. Keep credentials in `.env` or a cloud secret manager, never in source control. The `AI_PROVIDER` label is descriptive; this initial implementation uses the OpenAI-compatible protocol for all configured endpoints.

## Tests

```powershell
python -m pytest
```

The health test does not require Ollama inference. To test the model endpoint, send the example chat request while Ollama is running.

## Docker (optional)

The included Docker Compose configuration runs the API container while calling Ollama on the Windows host. Ensure Ollama is installed on the host and reachable at port 11434.

From the project root:

```powershell
Copy-Item .env.example .env
docker compose -f deploy/docker-compose.yml up --build
```

The Compose file binds the API port to `127.0.0.1` on the host. For cloud deployment, configure a private network, authentication, TLS, resource limits, logs, and a secrets manager before making the API public.

## Production hardening checklist

Before public deployment, add authentication and authorization, per-user rate limits, request/time/token limits, structured logs, metrics, secret management, TLS termination, abuse controls, and integration tests. Do not expose Ollama's port directly to the public internet. Add a job queue or dedicated inference server if concurrency and latency require it.

## Migration approach

1. Keep the API contract stable (`/api/v1/chat`).
2. Set `AI_BASE_URL`, `AI_API_KEY`, and `AI_MODEL` for the new inference endpoint.
3. Move `.env` values into your cloud provider's secret manager.
4. Deploy the API container to a cloud app/container service.
5. Benchmark latency and concurrency with representative prompts before launch.
