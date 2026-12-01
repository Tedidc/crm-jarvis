@echo off
chcp 65001 >nul
title CRM + Jarvis
set "BUN=bun"
where bun >nul 2>nul || set "BUN=%APPDATA%\npm\bun"
cd /d "%~dp0"

echo [1/5] Ligando o banco (Postgres no Ubuntu)...
rem Mantem o Ubuntu acordado; o Postgres sobe junto com ele.
start "Banco do CRM - nao feche" /min wsl -d Ubuntu -u root -- sleep infinity
timeout /t 6 >nul

echo [2/5] Ligando o CRM (app 3002 + API 3001)...
start "CRM - nao feche" /min cmd /c "%BUN%x turbo run dev --filter=app --filter=api"

echo [3/5] Ligando o cerebro local (Ollama + OpenJarvis)...
rem Opcional: se nao estiver instalado, o Jarvis cai para o Claude sozinho.
set "OLLAMA_EXE=%LOCALAPPDATA%\Programs\Ollama\ollama.exe"
set "OJ_EXE=%USERPROFILE%\.local\bin\jarvis.exe"
set "OLLAMA_KEEP_ALIVE=24h"
curl -s -m 2 http://127.0.0.1:11434/api/version >nul 2>nul || (if exist "%OLLAMA_EXE%" start "Ollama - nao feche" /min "%OLLAMA_EXE%" serve)
curl -s -m 2 http://127.0.0.1:8000/health >nul 2>nul || (if exist "%OJ_EXE%" start "OpenJarvis - nao feche" /min "%OJ_EXE%" serve -e ollama -m qwen2.5:7b-instruct --port 8000)
timeout /t 5 >nul

echo [4/5] Ligando a voz do Jarvis (3011)...
curl -s -m 2 http://127.0.0.1:3011/saude >nul 2>nul || (if exist "%~dp0apps\jarvis\voz\ligar_voz.bat" start "Voz do Jarvis - nao feche" /min cmd /c "%~dp0apps\jarvis\voz\ligar_voz.bat")

echo [5/5] Ligando o Jarvis (3010)...
start "Jarvis - nao feche" /min cmd /c "cd /d %~dp0apps\jarvis && %BUN% server.ts"

timeout /t 15 >nul
start chrome http://localhost:3010
echo.
echo Pronto. Jarvis: http://localhost:3010   CRM: http://localhost:3002
echo Para desligar, feche as janelas minimizadas "nao feche".
timeout /t 8 >nul
