@echo off
REM ---------------------------------------------------------------------
REM run-randomize.bat
REM
REM Usage:
REM   Drop this .bat and randomize-prefix.js directly into the folder full
REM   of cut clips, then double-click it. It will operate on that same
REM   folder.
REM
REM   Or run from anywhere with an explicit folder:
REM     run-randomize.bat "C:\path\to\folder\of\clips"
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

if "%~1"=="" (
    node "%~dp0randomize-prefix.js" "%cd%"
) else (
    node "%~dp0randomize-prefix.js" %*
)

echo.
echo Press any key to close this window...
pause >nul
