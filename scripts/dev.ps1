# Modo desenvolvimento: API com recarga automática (porta 8000) + Vite (porta 5173, com proxy para /api).
# Abra http://localhost:5173 (ou http://IP-DO-PC:5173 no celular).

$root = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $root "backend"
$frontend = Join-Path $root "frontend"
$python = Join-Path $backend ".venv\Scripts\python.exe"

Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$backend'; & '$python' -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$frontend'; npm run dev"
Write-Host "API em http://127.0.0.1:8000 e site em http://localhost:5173"
