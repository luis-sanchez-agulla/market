@echo off
title Market Dashboard
cd /d "%~dp0"

echo ========================================
echo   Market Dashboard - Starting...
echo ========================================
echo.

:: Check Python
python --version >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python is not installed or not in PATH.
    echo Please install Python 3.10+ from https://python.org
    pause
    exit /b 1
)

:: Create venv if it doesn't exist
if not exist "venv\" (
    echo [INFO] Creating virtual environment...
    python -m venv venv
    if errorlevel 1 (
        echo [ERROR] Failed to create virtual environment.
        pause
        exit /b 1
    )
    echo [INFO] Virtual environment created.
)

:: Activate venv
call venv\Scripts\activate.bat

:: Install/update dependencies
echo [INFO] Installing dependencies...
pip install -r requirements.txt --quiet
if errorlevel 1 (
    echo [ERROR] Failed to install dependencies.
    pause
    exit /b 1
)
echo [INFO] Dependencies ready.
echo.

:: Start uvicorn in background
echo [INFO] Starting server on http://localhost:8000 ...
start /B python -m uvicorn backend.app:app --host 0.0.0.0 --port 8000 --reload

:: Wait for server to start
echo [INFO] Waiting for server to start...
timeout /t 3 /nobreak >nul

:: Open browser
echo [INFO] Opening browser...
start "" http://localhost:8000

echo.
echo ========================================
echo   Dashboard is running!
echo   URL: http://localhost:8000
echo   Press Ctrl+C to stop the server
echo ========================================
echo.

:: Keep terminal open showing logs
python -m uvicorn backend.app:app --host 0.0.0.0 --port 8000 --reload
