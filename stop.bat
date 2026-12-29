@echo off
cd /d "%~dp0"
echo Hentikan backend dan frontend dengan Ctrl+C di masing-masing terminal.
docker compose stop
pause
