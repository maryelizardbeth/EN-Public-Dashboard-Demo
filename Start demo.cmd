@echo off
rem Starts a tiny local web server for the demo and opens it in your browser.
rem Leave this window open while you present; close it to stop the server.
setlocal
cd /d "%~dp0"
set "PORT=8131"
set "PY=C:\Program Files\ArcGIS\Pro\bin\Python\envs\arcgispro-py3\python.exe"
if not exist "%PY%" set "PY=python"
echo.
echo  Raleigh Engagement Network public dashboard demo
echo  Serving http://localhost:%PORT%/   (close this window to stop)
echo.
start "" cmd /c "timeout /t 2 >nul & start http://localhost:%PORT%/"
"%PY%" -m http.server %PORT%
