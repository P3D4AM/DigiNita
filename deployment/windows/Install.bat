@echo off
REM =============================================================
REM  Digi Store - Native Windows installer (NO Docker needed)
REM  Runs Install.ps1: checks/installs Bun, installs dependencies,
REM  applies versioned migrations, builds the app and starts
REM  Store + Realtime as managed background services.
REM
REM  If PowerShell scripts are blocked, the execution policy is
REM  overridden ONLY for this script file (no system change).
REM
REM  Docker alternative (optional): see docker-mode\ folder.
REM =============================================================

echo.
echo   Digi Store - Native installer (Bun + SQLite, no Docker)
echo   This can take a few minutes on first run.
echo   Full guide: docs-fa\INSTALL-WINDOWS-FA.md
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$p = Start-Process powershell -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File \"%~dp0Install.ps1\"' -Verb RunAs -PassThru -WorkingDirectory '%~dp0'; if ($p) { $p.WaitForExit(); exit $p.ExitCode } else { exit 1 }"
set EXITCODE=%ERRORLEVEL%

echo.
if "%EXITCODE%"=="0" (
    echo   Install finished. Check the messages above for your store URL.
    echo   Default: http://localhost:3000  ^(local only^)
) else if "%EXITCODE%"=="1223" (
    echo   Elevation was cancelled - retry, or run without admin:
    echo     powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Install.ps1"
) else (
    echo   Install failed with exit code %EXITCODE%.
    echo   See the messages above, then read docs-fa\TROUBLESHOOTING-FA.md
)
echo.
pause
