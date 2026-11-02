# Instala tudo o que o Constela precisa no Windows: ambiente Python, dependências e build do frontend.
# Uso:  powershell -ExecutionPolicy Bypass -File scripts\setup.ps1

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $root "backend"
$frontend = Join-Path $root "frontend"

function Need($cmd, $hint) {
    if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
        Write-Host "Não encontrei '$cmd'. $hint" -ForegroundColor Red
        exit 1
    }
}

Need python "Instale o Python 3.11+ em https://www.python.org/downloads/ (marque 'Add python.exe to PATH')."
Need node "Instale o Node.js 20+ LTS em https://nodejs.org/"
Need npm "O npm vem junto com o Node.js."

Write-Host "`n[1/4] Ambiente Python" -ForegroundColor Cyan
$venvPython = Join-Path $backend ".venv\Scripts\python.exe"
if (-not (Test-Path $venvPython)) {
    python -m venv (Join-Path $backend ".venv")
}
& $venvPython -m pip install --upgrade pip | Out-Null
& $venvPython -m pip install -r (Join-Path $backend "requirements.txt")

Write-Host "`n[2/4] Configuração" -ForegroundColor Cyan
$envFile = Join-Path $backend ".env"
if (-not (Test-Path $envFile)) {
    Copy-Item (Join-Path $backend ".env.example") $envFile
    Write-Host "Criado backend\.env (edite se precisar)."
} else {
    Write-Host "backend\.env já existe; mantido."
}

Write-Host "`n[3/4] Frontend (dependências e build)" -ForegroundColor Cyan
Push-Location $frontend
try {
    npm install
    npm run build
} finally {
    Pop-Location
}

Write-Host "`n[4/4] IA local (Ollama)" -ForegroundColor Cyan
if (Get-Command ollama -ErrorAction SilentlyContinue) {
    Write-Host "Ollama encontrado. Baixando o modelo (pode demorar na primeira vez)..."
    ollama pull qwen3:4b
} else {
    Write-Host "Ollama não está instalado. Baixe em https://ollama.com/download/windows e depois rode:" -ForegroundColor Yellow
    Write-Host "    ollama pull qwen3:4b" -ForegroundColor Yellow
    Write-Host "O Constela funciona sem a IA; os recursos de IA ficam desativados até o Ollama responder."
}

Write-Host "`nPronto! Para iniciar:  powershell -ExecutionPolicy Bypass -File scripts\start.ps1" -ForegroundColor Green
