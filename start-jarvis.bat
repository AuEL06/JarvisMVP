@echo off
setlocal
set "REPOSITORY_ROOT=%~dp0"
set "ELECTRON_EXE=%REPOSITORY_ROOT%node_modules\electron\dist\electron.exe"

if not exist "%ELECTRON_EXE%" (
  echo [ERROR] Electron is not installed. Run npm ci in the repository first.
  exit /b 1
)

pushd "%REPOSITORY_ROOT%"
start "" "%ELECTRON_EXE%" "%REPOSITORY_ROOT%"
popd
exit /b 0
