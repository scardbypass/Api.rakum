@echo off
cd /d "%~dp0"
docker compose up -d --wait || exit /b 1
start "TravelSlot Backend" cmd /k "cd /d backend && npm start"
start "TravelSlot Frontend" cmd /k "cd /d frontend && npm run dev"
echo Buka http://localhost:5173
