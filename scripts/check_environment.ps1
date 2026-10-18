$ErrorActionPreference = "Continue"

Write-Host "`n--- Python launcher ---"
py --version
python --version

Write-Host "`n--- Python command resolution ---"
where.exe python
where.exe py

Write-Host "`n--- Ollama ---"
ollama --version
ollama list

Write-Host "`n--- API health check (requires app running) ---"
try {
    Invoke-RestMethod -Uri "http://127.0.0.1:8000/api/v1/health" -TimeoutSec 5
} catch {
    Write-Host "API did not respond. Start it with: uvicorn app.main:app --reload"
}
