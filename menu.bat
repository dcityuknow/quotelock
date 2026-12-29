@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
:menu
cls
title QuoteLock - Menu
echo.
type banner.txt
echo.
echo   1. Web demo                  try purchases and attacks in the browser
echo   2. Ordinary seller test      pay an x402 seller through the price guard
echo   3. Seller for your agent     keep a sample seller running for the MCP agent
echo   4. Testnet proof             run all 11 rules, REWRITES PROOF.md
echo   0. Exit
echo.
set "PICK="
set /p "PICK=  Choose 0-4 and press Enter: "
if "%PICK%"=="1" goto web
if "%PICK%"=="2" goto plain
if "%PICK%"=="3" goto seller
if "%PICK%"=="4" goto prove
if "%PICK%"=="0" exit /b 0
goto menu
:web
cls
call run.bat
goto menu
:plain
cls
call run.bat plain
goto menu
:seller
cls
call run.bat seller
goto menu
:prove
set "SURE="
set /p "SURE=  This replaces PROOF.md and its transactions. Type Y to continue: "
if /i not "%SURE%"=="Y" goto menu
cls
call run.bat prove
goto menu
