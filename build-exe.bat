@echo off
setlocal
pushd "%~dp0"

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm was not found. Install Node.js 24 and npm 11 first.
  goto fail
)

where py >nul 2>nul
if errorlevel 1 (
  echo [ERROR] The Windows Python Launcher was not found. Install Python 3.12 first.
  goto fail
)

py -3.12 --version >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Python 3.12 is required to prepare the packaged backend.
  goto fail
)

echo [1/2] Installing the locked Node.js dependency graph...
call npm ci
if errorlevel 1 goto fail

echo [2/2] Building the renderer, locked backend runtime, and Windows installer...
call npm run dist
if errorlevel 1 goto fail

echo.
echo Build complete. Outputs are in release\.
popd
exit /b 0

:fail
echo.
echo Build failed.
popd
exit /b 1
