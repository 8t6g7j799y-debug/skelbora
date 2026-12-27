@echo off
setlocal
chcp 65001 >nul
title SKELBORA
cd /d "%~dp0"

rem Pilname pakete viskas jau yra: nieko diegti ar siustis nereikia.
if exist "node\node.exe" if exist "node_modules\embedded-postgres" goto bundled

where node >nul 2>nul
if not errorlevel 1 goto havenode
if exist "%ProgramFiles%\nodejs\node.exe" goto addpath
echo.
echo  SKELBORAI reikia nemokamos programos Node.js.
echo  Ji bus idiegta is oficialaus Microsoft "winget" katalogo.
echo.
choice /c TN /n /m " Idiegti dabar? [T - taip, N - ne] "
if errorlevel 2 goto manual
winget install --id OpenJS.NodeJS.LTS -e --source winget
if not exist "%ProgramFiles%\nodejs\node.exe" goto manual

:addpath
set "PATH=%ProgramFiles%\nodejs;%PATH%"

:havenode
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>20||(a===20&&b>=12)?0:1)"
if errorlevel 1 goto oldnode

fc /b package-lock.json node_modules\.skelbora-lock >nul 2>nul
if not errorlevel 1 goto run
echo.
echo  Atsiunciamos reikalingos dalys. Pirma karta tai gali uztrukti kelias minutes...
echo.
call npm ci --no-fund --no-audit
if errorlevel 1 goto npmfail
copy /y package-lock.json node_modules\.skelbora-lock >nul

:run
node scripts\local.js
echo.
pause
exit /b

:bundled
node\node.exe scripts\local.js
echo.
pause
exit /b

:oldnode
echo.
echo  Idiegta per sena Node.js versija. Reikia 20.12 arba naujesnes: https://nodejs.org
pause
exit /b 1

:manual
echo.
echo  Idiekite Node.js LTS is https://nodejs.org ir dar karta paleiskite si faila.
pause
exit /b 1

:npmfail
echo.
echo  Nepavyko atsiusti daliu. Patikrinkite interneto rysi ir bandykite dar karta.
pause
exit /b 1
