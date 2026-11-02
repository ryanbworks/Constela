@echo off
setlocal
title Constela
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start.ps1" -AbrirNavegador %*
if errorlevel 1 (
    echo.
    echo Nao foi possivel iniciar o Constela. Confira a mensagem acima.
    pause
    exit /b 1
)
endlocal
