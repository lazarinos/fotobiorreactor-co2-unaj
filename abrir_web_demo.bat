@echo off
title Fotobiorreactor CO2 - UNAJ (Web App Interactiva)
cd /d "%~dp0web_demo"
echo ====================================================================
echo  Fotobiorreactor de Columna de Burbujeo - UNAJ Juliaca 2026
echo  Iniciando servidor local en http://localhost:8080 ...
echo  (Cierra esta ventana cuando termines de usar la aplicacion)
echo ====================================================================
start "" "http://localhost:8080"
if exist "..\.venv\Scripts\python.exe" (
    "..\.venv\Scripts\python.exe" -m http.server 8080
) else (
    python -m http.server 8080
)
pause
