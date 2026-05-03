#!/bin/bash

cd "$(dirname "$0")"

echo "========================================"
echo "  Market Dashboard - Starting..."
echo "========================================"
echo ""

# Check Python (try python3 first, then python)
PYTHON=""
if command -v python3 &>/dev/null; then
    PYTHON="python3"
elif command -v python &>/dev/null; then
    PYTHON="python"
else
    echo "[ERROR] Python is not installed or not in PATH."
    echo "Install it with: brew install python"
    exit 1
fi

echo "[INFO] Using $($PYTHON --version)"

# Create venv if it doesn't exist
if [ ! -d "venv" ]; then
    echo "[INFO] Creating virtual environment..."
    $PYTHON -m venv venv
    if [ $? -ne 0 ]; then
        echo "[ERROR] Failed to create virtual environment."
        exit 1
    fi
    echo "[INFO] Virtual environment created."
fi

# Activate venv
source venv/bin/activate

# Install/update dependencies
echo "[INFO] Installing dependencies..."
pip install -r requirements.txt --quiet
if [ $? -ne 0 ]; then
    echo "[ERROR] Failed to install dependencies."
    exit 1
fi
echo "[INFO] Dependencies ready."
echo ""

# Start uvicorn in background
echo "[INFO] Starting server on http://localhost:8000 ..."
python -m uvicorn backend.app:app --host 0.0.0.0 --port 8000 --reload &
SERVER_PID=$!

# Wait for server to start
echo "[INFO] Waiting for server to start..."
sleep 3

# Open browser
echo "[INFO] Opening browser..."
open http://localhost:8000 2>/dev/null || xdg-open http://localhost:8000 2>/dev/null

echo ""
echo "========================================"
echo "  Dashboard is running!"
echo "  URL: http://localhost:8000"
echo "  Press Ctrl+C to stop the server"
echo "========================================"
echo ""

# Trap Ctrl+C to kill the background server
trap "kill $SERVER_PID 2>/dev/null; echo ''; echo 'Server stopped.'; exit 0" INT TERM

# Wait for the server process (keeps terminal open with logs)
wait $SERVER_PID
