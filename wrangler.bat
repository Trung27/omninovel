@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if not errorlevel 1 goto :RUN_NODE

set "CODE_EXE=%LOCALAPPDATA%\Programs\Microsoft VS Code\Code.exe"
if exist "%CODE_EXE%" goto :RUN_CODE

set "AGY_EXE=%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe"
if exist "%AGY_EXE%" goto :RUN_AGY

echo [LOI] Khong tim thay Node.js tren may. Vui long cai Node.js LTS tai https://nodejs.org
exit /b 1

:RUN_NODE
node "%~dp0scripts\wrangler-runner.cjs" %*
exit /b %ERRORLEVEL%

:RUN_CODE
set ELECTRON_RUN_AS_NODE=1
"%CODE_EXE%" --no-warnings "%~dp0scripts\wrangler-runner.cjs" %*
exit /b %ERRORLEVEL%

:RUN_AGY
set ELECTRON_RUN_AS_NODE=1
"%AGY_EXE%" --no-warnings "%~dp0scripts\wrangler-runner.cjs" %*
exit /b %ERRORLEVEL%
