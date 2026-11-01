@echo off
setlocal
title Mental
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start.ps1" -AbrirNavegador %*
if errorlevel 1 (
    echo.
    echo Nao foi possivel iniciar o Mental. Confira a mensagem acima.
    pause
    exit /b 1
)
endlocal
