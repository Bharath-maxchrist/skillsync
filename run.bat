@echo off
title SkillSync server
cd /d "%~dp0backend"

if not exist ".venv\Scripts\python.exe" (
  echo Creating virtual environment...
  python -m venv .venv
  if errorlevel 1 py -m venv .venv
)
if not exist ".venv\Scripts\python.exe" (
  echo.
  echo Python was not found. Install Python 3.10+ from python.org and tick "Add Python to PATH".
  pause
  exit /b 1
)

echo Installing packages (first run only takes a minute)...
".venv\Scripts\python.exe" -m pip install --quiet fastapi uvicorn python-dotenv
if errorlevel 1 (
  echo.
  echo Package install failed. Check your internet connection and try again.
  pause
  exit /b 1
)

if not exist ".env" if exist ".env.example" copy ".env.example" ".env" >nul

echo.
echo ================================================
echo   SkillSync is starting...
echo   Open  http://localhost:8000  in your browser
echo   Login: student1 / demo123   (press Ctrl+C to stop)
echo ================================================
echo.
".venv\Scripts\python.exe" -m uvicorn app.main:app --reload --port 8000
pause
