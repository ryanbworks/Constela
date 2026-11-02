# Inicia o Constela: API + site (build do frontend) na porta 8000.
#
#   scripts\start.ps1            -> acessível no PC e no celular pela rede local (Wi-Fi)
#   scripts\start.ps1 -SoLocal   -> só neste computador
#   scripts\start.ps1 -Remoto    -> só em 127.0.0.1, atrás de um proxy HTTPS (Caddy/Tailscale)
#   scripts\start.ps1 -Porta 8080

param(
    [ValidateRange(1, 65535)]
    [int]$Porta = 8000,
    [switch]$SoLocal,
    [switch]$Remoto,
    [switch]$AbrirNavegador,
    [switch]$Recompilar
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $root "backend"
$frontend = Join-Path $root "frontend"
$python = Join-Path $backend ".venv\Scripts\python.exe"
$url = "http://localhost:$Porta"

if (-not (Test-Path $python)) {
    Write-Host "Ambiente não instalado. Rode primeiro: scripts\setup.ps1" -ForegroundColor Red
    exit 1
}
$index = Join-Path $frontend "dist\index.html"
$frontendInputs = @(
    Get-ChildItem (Join-Path $frontend "src"), (Join-Path $frontend "public") -Recurse -File
    Get-ChildItem (Join-Path $frontend "*") -File | Where-Object { $_.Extension -in ".json", ".ts", ".html" }
)
$latestFrontend = $frontendInputs | Sort-Object LastWriteTime -Descending | Select-Object -First 1
$needsBuild = $Recompilar -or -not (Test-Path $index)
if (-not $needsBuild) {
    $needsBuild = $latestFrontend.LastWriteTime -gt (Get-Item $index).LastWriteTime
}
if ($needsBuild) {
    if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue) -or -not (Test-Path (Join-Path $frontend "node_modules"))) {
        Write-Host "Para preparar o site, instale o Node.js e rode scripts\setup.ps1 uma vez." -ForegroundColor Red
        exit 1
    }
    Write-Host "Preparando o frontend. Na primeira vez pode demorar um pouco..." -ForegroundColor Cyan
    Push-Location $frontend
    try {
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    } finally {
        Pop-Location
    }
}

# Reutiliza somente o servidor deste projeto. Se o código Python mudou,
# reinicia esse servidor para não continuar executando uma versão antiga.
$listener = Get-NetTCPConnection -LocalPort $Porta -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listener) {
    $running = Get-CimInstance Win32_Process -Filter "ProcessId = $($listener.OwningProcess)"
    $isConstela = $running.CommandLine -like ('*"' + $python + '" -m uvicorn app.main:app *')
    if (-not $isConstela) {
        Write-Host "A porta $Porta está ocupada por outro programa. Use iniciar.bat -Porta 8080." -ForegroundColor Red
        exit 1
    }
    $backendInputs = @(
        Get-ChildItem (Join-Path $backend "app"), (Join-Path $backend "alembic") -Recurse -File -Filter "*.py"
        Get-Item (Join-Path $backend ".env") -ErrorAction SilentlyContinue
    )
    $latestBackend = $backendInputs | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    $bindChanged = (($SoLocal -or $Remoto) -and $running.CommandLine -notlike '*--host 127.0.0.1*') -or
        (-not ($SoLocal -or $Remoto) -and $running.CommandLine -notlike '*--host 0.0.0.0*') -or
        ($Remoto -and $running.CommandLine -notlike '*--proxy-headers*') -or
        (-not $Remoto -and $running.CommandLine -like '*--proxy-headers*')
    if ($latestBackend.LastWriteTime -le $running.CreationDate -and -not $bindChanged) {
        try {
            $health = Invoke-RestMethod "$url/api/health" -TimeoutSec 5
            if ($health.status -ne "ok") { throw "Servidor indisponível" }
        } catch {
            Write-Host "O Constela está aberto, mas ainda não responde. Aguarde a inicialização ou feche a janela do servidor e tente de novo." -ForegroundColor Yellow
            exit 1
        }
        Write-Host "Constela já está em execução em $url" -ForegroundColor Green
        if ($AbrirNavegador) { Start-Process $url }
        exit 0
    }
    Write-Host "Atualizando o servidor do Constela..." -ForegroundColor Cyan
    $parent = Get-CimInstance Win32_Process -Filter "ProcessId = $($running.ParentProcessId)" -ErrorAction SilentlyContinue
    Stop-Process -Id $running.ProcessId -ErrorAction SilentlyContinue
    if ($parent -and $parent.CommandLine -like ('*"' + $python + '" -m uvicorn app.main:app *')) {
        Stop-Process -Id $parent.ProcessId -ErrorAction SilentlyContinue
    }
}

$bind = if ($SoLocal -or $Remoto) { "127.0.0.1" } else { "0.0.0.0" }
$uvicornArgs = @("-m", "uvicorn", "app.main:app", "--host", $bind, "--port", "$Porta")
if ($Remoto) {
    # O proxy na mesma máquina informa o IP real do visitante (limite de login e sessões).
    $uvicornArgs += @("--proxy-headers", "--forwarded-allow-ips", "127.0.0.1")
}

Write-Host ""
Write-Host "Constela iniciando..." -ForegroundColor Cyan
Write-Host "  Neste computador:  http://localhost:$Porta"
Write-Host "  Backend e frontend ficam disponíveis no mesmo endereço."
Write-Host "  Deixe esta janela aberta. Use Ctrl+C para encerrar."
if (-not $SoLocal -and -not $Remoto) {
    $ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" -and $_.PrefixOrigin -ne "WellKnown" } |
        Select-Object -ExpandProperty IPAddress
    foreach ($ip in $ips) { Write-Host "  No celular (mesmo Wi-Fi):  http://${ip}:$Porta" -ForegroundColor Green }
    Write-Host "  Se o celular não abrir, libere a porta no Firewall (veja o README)." -ForegroundColor DarkGray
}
Write-Host ""

$browserJob = $null
if ($AbrirNavegador) {
    # Abre a página só quando a API estiver pronta, sem uma aba de erro inicial.
    $browserJob = Start-Job -ArgumentList $url -ScriptBlock {
        param($siteUrl)
        for ($attempt = 0; $attempt -lt 30; $attempt++) {
            try {
                $ready = Invoke-RestMethod "$siteUrl/api/health" -TimeoutSec 1
                if ($ready.status -eq "ok") {
                    Start-Process $siteUrl
                    return
                }
            } catch { }
            Start-Sleep -Seconds 1
        }
    }
}

Push-Location $backend
try {
    & $python @uvicornArgs
    $serverExitCode = $LASTEXITCODE
} finally {
    Pop-Location
    if ($browserJob) {
        Stop-Job $browserJob -ErrorAction SilentlyContinue
        Remove-Job $browserJob -Force -ErrorAction SilentlyContinue
    }
}
exit $serverExitCode
