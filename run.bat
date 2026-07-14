@echo off
REM ---------------------------------------------------------------------
REM run.bat
REM
REM Convenience launcher for Windows. Double-click this, or run it from
REM a command prompt, from inside the capcut-clip-exporter folder.
REM
REM Usage:
REM   run.bat
REM       Uses the defaults baked into index.js (DEFAULT_DRAFT_PATH,
REM       DEFAULT_OUTPUT_DIR).
REM
REM   run.bat "C:\path\to\draft_content.json"
REM       Uses this draft file, default output dir.
REM
REM   run.bat "C:\path\to\draft_content.json" "C:\path\to\output"
REM       Uses both a custom draft file and a custom output folder.
REM ---------------------------------------------------------------------

setlocal

where node >nul 2>nul
if errorlevel 1 (
    echo.
    echo [ERROR] Node.js was not found on PATH.
    echo Install it from https://nodejs.org/ and try again.
    echo.
    pause
    exit /b 1
)

pushd "%~dp0"

node index.js %*

set EXITCODE=%ERRORLEVEL%

popd

echo.
echo Press any key to close this window...
pause >nul

exit /b %EXITCODE%
