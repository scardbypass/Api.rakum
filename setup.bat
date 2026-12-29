@echo off
cd /d "%~dp0"
node setup-local.mjs || goto fail
docker compose up -d --wait || goto fail
call npm --prefix backend install || goto fail
call npm --prefix frontend install || goto fail
echo Setup selesai. Jalankan start.bat.
pause
exit /b 0
:fail
echo Setup gagal. Periksa pesan error.
pause
exit /b 1
