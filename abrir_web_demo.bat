@echo off
title Fotobiorreactor CO2 - UNAJ (Web App Interactiva)
cd /d "%~dp0"
echo ====================================================================
echo  Fotobiorreactor de Columna de Burbujeo - UNAJ Juliaca 2026
echo  Iniciando servidor local en http://127.0.0.1:8080 ...
echo  (Cierra esta ventana cuando termines de usar la aplicacion)
echo ====================================================================
start "" "http://127.0.0.1:8080"
if exist ".venv\Scripts\python.exe" (
    ".venv\Scripts\python.exe" -m scripts.serve_web --port 8080
) else (
    python -m scripts.serve_web --port 8080
)
pause
