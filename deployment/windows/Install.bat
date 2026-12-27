@echo off
REM =============================================================
REM  Digi Store - Windows one-click launcher
REM  Runs Start-DigiStore.ps1 (checks prerequisites, creates .env,
REM  starts services with Docker Compose, runs health checks).
REM
REM  If PowerShell scripts are blocked, this launcher overrides
REM  the execution policy ONLY for this script file (no system change):
REM    powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Start-DigiStore.ps1"
REM =============================================================

echo.
echo   Digi Store - starting (this can take a few minutes on first run)...
echo   Prerequisite: Docker Desktop must be installed and running.
echo   Full guide: see INSTALL-WINDOWS-FA.md
echo.

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Start-DigiStore.ps1"
set EXITCODE=%ERRORLEVEL%

echo.
if "%EXITCODE%"=="0" (
    echo   Store:  http://localhost:3000
    echo   Admin:  http://localhost:3000/admin
) else (
    echo   Start failed with exit code %EXITCODE%.
    echo   See the messages above, then read TROUBLESHOOTING-FA.md
)
echo.
pause
