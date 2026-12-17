@echo off
rem Запуск Tamagochi.io: start_me_win.bat [порт]   (типово 5173)
rem Адресу можна змінити через HOST, напр.: set HOST=127.0.0.1 ^& start_me_win.bat 3000
chcp 65001 >nul
setlocal EnableExtensions EnableDelayedExpansion

set "PORT=%~1"
if "%PORT%"=="" set "PORT=5173"
if "%HOST%"=="" set "HOST=0.0.0.0"

if /i "%PORT%"=="-h" goto :help
if /i "%PORT%"=="--help" goto :help
if /i "%PORT%"=="/?" goto :help

if not "%~2"=="" goto :badport
echo %PORT%| findstr /r "^[1-9][0-9]*$" >nul || goto :badport
if not "%PORT:~5%"=="" goto :badport
if %PORT% GTR 65535 goto :badport

where npm >nul 2>nul || (
  echo Помилка: npm не знайдено. Встанови Node.js: https://nodejs.org 1>&2
  exit /b 1
)

cd /d "%~dp0"
if not exist node_modules (
  call npm install || exit /b 1
)

call npm run dev -- --host %HOST% --port %PORT% --strictPort --bypass-lock
exit /b %ERRORLEVEL%

:help
echo Використання: start_me_win.bat [порт]
echo   порт  1-65535, типово 5173
echo   HOST  адреса прослуховування, типово 0.0.0.0
exit /b 0

:badport
echo Помилка: порт має бути одним числом від 1 до 65535 1>&2
exit /b 1
