<#
.SYNOPSIS
    Starts CaseChronicle (FastAPI backend + React/Vite frontend) on Windows PowerShell.

.DESCRIPTION
    1. Verifies Python virtual environment and Node.js dependencies.
    2. Copies .env.example to .env ONLY if .env is missing (never overwrites existing .env).
    3. Runs non-destructive Alembic database migrations (`alembic upgrade head`).
    4. Starts FastAPI on http://127.0.0.1:8000 and Vite on http://127.0.0.1:5173.
#>
param(
    [switch]$CheckOnly
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $RepoRoot "backend"
$FrontendDir = Join-Path $RepoRoot "frontend"

Write-Host "CaseChronicle Startup" -ForegroundColor Cyan
Write-Host "=====================" -ForegroundColor Cyan

# 1. Check backend Python virtual environment
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
$VenvAlembic = Join-Path $BackendDir ".venv\Scripts\alembic.exe"
$VenvUvicorn = Join-Path $BackendDir ".venv\Scripts\uvicorn.exe"

if (-not (Test-Path $VenvPython)) {
    Write-Error "Backend virtual environment not found at '$VenvPython'. Create it with: cd backend; python -m venv .venv; .\.venv\Scripts\pip.exe install -r requirements.txt"
}

# 2. Check Node.js & frontend node_modules
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Error "Node.js is not installed or not on PATH. Install Node.js 22+ and retry."
}
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    Write-Error "npm is not installed or not on PATH."
}
if (-not (Test-Path (Join-Path $FrontendDir "node_modules"))) {
    Write-Error "Frontend dependencies not installed. Run: cd frontend; npm install"
}

# 3. Ensure .env files exist (never overwrite user-configured .env)
$BackendEnv = Join-Path $BackendDir ".env"
$BackendEnvExample = Join-Path $BackendDir ".env.example"
if (-not (Test-Path $BackendEnv) -and (Test-Path $BackendEnvExample)) {
    Copy-Item $BackendEnvExample $BackendEnv
    Write-Host "[setup] Created backend/.env from backend/.env.example" -ForegroundColor Yellow
}

$FrontendEnv = Join-Path $FrontendDir ".env"
$FrontendEnvExample = Join-Path $FrontendDir ".env.example"
if (-not (Test-Path $FrontendEnv) -and (Test-Path $FrontendEnvExample)) {
    Copy-Item $FrontendEnvExample $FrontendEnv
    Write-Host "[setup] Created frontend/.env from frontend/.env.example" -ForegroundColor Yellow
}

# 4. Run non-destructive Alembic migrations
Write-Host "[db] Applying database migrations (alembic upgrade head)..." -ForegroundColor Gray
Push-Location $BackendDir
try {
    & $VenvAlembic upgrade head
    if ($LASTEXITCODE -ne 0) {
        throw "Alembic migration failed with exit code $LASTEXITCODE"
    }
}
finally {
    Pop-Location
}

if ($CheckOnly) {
    Write-Host "[check] All prerequisites, env files, and migrations succeeded." -ForegroundColor Green
    exit 0
}

# 5. Launch backend & frontend processes
Write-Host "[start] Launching FastAPI backend on http://127.0.0.1:8000 ..." -ForegroundColor Green
$BackendProc = Start-Process -FilePath $VenvUvicorn `
    -ArgumentList "app.main:app", "--host", "127.0.0.1", "--port", "8000" `
    -WorkingDirectory $BackendDir `
    -PassThru

Write-Host "[start] Launching Vite frontend on http://127.0.0.1:5173 ..." -ForegroundColor Green
$FrontendProc = Start-Process -FilePath "npm.cmd" `
    -ArgumentList "run", "dev", "--", "--host", "127.0.0.1", "--port", "5173" `
    -WorkingDirectory $FrontendDir `
    -PassThru

Write-Host ""
Write-Host "CaseChronicle is starting:" -ForegroundColor Cyan
Write-Host "  App URL : http://127.0.0.1:5173"
Write-Host "  API Docs: http://127.0.0.1:8000/docs"
Write-Host "Press Ctrl+C to stop both servers." -ForegroundColor Yellow

try {
    while (-not $BackendProc.HasExited -and -not $FrontendProc.HasExited) {
        Start-Sleep -Seconds 1
    }
}
finally {
    if ($BackendProc -and -not $BackendProc.HasExited) {
        Stop-Process -Id $BackendProc.Id -Force -ErrorAction SilentlyContinue
    }
    if ($FrontendProc -and -not $FrontendProc.HasExited) {
        Stop-Process -Id $FrontendProc.Id -Force -ErrorAction SilentlyContinue
    }
    Write-Host "[stop] Stopped CaseChronicle servers." -ForegroundColor Gray
}
