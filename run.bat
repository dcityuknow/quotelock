@echo off
setlocal
cd /d "%~dp0"
title QuoteLock
set "NV=v22.14.0"
where node >nul 2>nul && node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=12)?0:1)" && goto run
set "ND=%~dp0.node\node-%NV%-win-x64"
if exist "%ND%\node.exe" goto local
echo Downloading Node.js %NV% ...
if not exist .node mkdir .node
curl -# -f -L -o .node\node.zip https://nodejs.org/dist/%NV%/node-%NV%-win-x64.zip || goto fail
echo Unpacking...
tar -xf .node\node.zip -C .node || goto fail
del .node\node.zip
:local
set "PATH=%ND%;%PATH%"
:run
if not exist node_modules\.ok node install.mjs || goto fail
if "%~1"=="prove" (node prove.mjs) else (node server.mjs)
if errorlevel 1 goto fail
if "%~1"=="prove" pause
exit /b 0
:fail
echo.
echo Something went wrong. Read the message above.
pause
exit /b 1
