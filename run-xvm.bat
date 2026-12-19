@echo off
cd /d "%~dp0"

if not exist ".env" (
    copy ".env.example" ".env" >nul
    echo Created .env. Set APIKEY and WOWSPATH, then run this file again.
    pause
    exit /b 1
)

if not exist "node_modules" (
    call npm.cmd install
    if errorlevel 1 (
        echo Dependency installation failed.
        pause
        exit /b 1
    )
)

set "AUTO_OPEN_BROWSER=1"
node App.js
pause
