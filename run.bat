@echo off
setlocal
cd /d "%~dp0"
title QuoteLock
set "MODE=%~1"
if not defined MODE set "MODE=run"
echo.
chcp 65001 >nul
type banner.txt
echo.
if "%MODE%"=="run" title QuoteLock - Web demo
if "%MODE%"=="run" echo   [93mWeb demo: Open the demo in your browser. Keep this window open.[0m
if "%MODE%"=="plain" title QuoteLock - Ordinary seller test
if "%MODE%"=="plain" echo   [93mOrdinary seller test: Pay an ordinary x402 seller through the price guard, on testnet.[0m
if "%MODE%"=="seller" title QuoteLock - Seller for your agent
if "%MODE%"=="seller" echo   [93mSeller for your agent: Start a sample seller and approve it for your agent. Keep this window open.[0m
if "%MODE%"=="prove" title QuoteLock - Testnet proof
if "%MODE%"=="prove" echo   [93mTestnet proof: Run all 10 rules on testnet and rewrite PROOF.md.[0m
echo.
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
if "%~1"=="prove" (node --import ./src/colors.mjs prove.mjs) else if "%~1"=="plain" (node --import ./src/colors.mjs examples/pay-plain-seller.mjs) else if "%~1"=="seller" (node --import ./src/colors.mjs examples/run-plain-seller.mjs) else (node --import ./src/colors.mjs server.mjs)
if errorlevel 1 goto fail
if not "%~1"=="" pause
exit /b 0
:fail
echo.
echo Something went wrong. Read the message above.
pause
exit /b 1
