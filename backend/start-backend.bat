@echo off
setlocal
pushd "%~dp0"

if not exist ".venv\Scripts\python.exe" (
  echo [ERROR] The backend environment is missing.
  echo Run the setup commands in README.md from the repository root first.
  popd
  exit /b 1
)

".venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8765 --reload
set "EXIT_CODE=%ERRORLEVEL%"
popd
exit /b %EXIT_CODE%
