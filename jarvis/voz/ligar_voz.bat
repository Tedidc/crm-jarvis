@echo off
rem Liga o servidor de voz clonada do Jarvis (porta 3011)
cd /d "%~dp0"
set COQUI_TOS_AGREED=1
set PYTHONIOENCODING=utf-8
title Voz do Jarvis (3011)
.venv\Scripts\python.exe servidor.py
pause
