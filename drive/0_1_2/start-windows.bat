@echo off
setlocal
cd /d "%~dp0"
set "PORT=8787"
start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process 'http://localhost:8787/'"
where node >nul 2>nul
if %errorlevel%==0 (
  node server.cjs
) else (
  where py >nul 2>nul
  if %errorlevel%==0 (
    py -3 -m http.server 8787 --bind 127.0.0.1
  ) else (
    echo Please install Node.js or Python 3 to run the local server.
    pause
  )
)
