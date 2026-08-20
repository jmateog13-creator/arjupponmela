@echo off
chcp 65001 > nul
setlocal
title arjupponmela - NO TANQUES ESTA FINESTRA

rem  Doble clic en este fitxer i la festa esta muntada.
rem  (Un .html no pot fer aixo: el navegador no pot arrancar un servidor.)
rem
rem  Este es el germa de "1 - ARRANCAR (MAC).command" per a Windows. Fan el
rem  mateix; canvia el sistema, no la festa.

rem  Canvia la clau aci si vols una altra.
set "CLAVE_DJ=arjup2026"
if not defined PORT set "PORT=3000"
set "AQUI=%~dp0"

cd /d "%~dp0"

echo.
echo   ARJUPPONMELA
echo   ===========
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo   x No tens Node instal-lat.
  echo     Instal-la'l des de https://nodejs.org i torna a fer doble clic.
  echo.
  pause
  exit /b 1
)

rem  Si havia quedat un servidor obert d'abans, el tanquem. Es el mateix que
rem  fa el lsof del fitxer de Mac.
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":%PORT%" ^| findstr "LISTENING"') do (
  echo   . Tancant el servidor anterior...
  taskkill /f /pid %%p >nul 2>nul
)

rem  Les pestanyes s'obrin d'aci a uns segons, quan el servidor ja estiga
rem  amunt: si les obrirem ara, eixiria un error de connexio.
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 3; Start-Process 'http://localhost:%PORT%/mur'; Start-Sleep -Seconds 1; Start-Process 'http://localhost:%PORT%/'; Start-Sleep -Seconds 1; Start-Process '%AQUI%3 - SOCIS.html'"

echo   S'obriran tres pestanyes soles:
echo       . PROJECTOR  -^> arrossega-la al projector, doble clic per a pantalla completa
echo       . MOBIL      -^> aixi es com ho voran els socis al seu mobil
echo       . SOCIS      -^> l'enllac i el QR per a passar pel grup
echo.
echo   Clau per a esborrar: %CLAVE_DJ%
echo.
echo   AVIS  NO TANQUES ESTA FINESTRA durant la festa: si la tanques, s'apaga tot.
echo.
echo   AVIS  Windows no te "caffeinate". Posa l'ordinador en "No suspendre mai"
echo         abans de comencar: si s'adorm a mitja festa, s'acaba la festa.
echo         Configuracio ^> Sistema ^> Inici i suspensio.
echo.
echo   AVIS  La primera vegada, Windows preguntara si permets connexions a Node.
echo         Digues que SI i marca "Xarxes privades", o els mobils no entraran.
echo.
echo   --------------------------------------------------------------------
echo.

node server.js

echo.
echo   El servidor s'ha parat. La festa s'ha acabat o alguna cosa ha petat.
echo.
pause
