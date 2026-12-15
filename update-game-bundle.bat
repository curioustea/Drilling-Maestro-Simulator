@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\update-game-bundle.ps1" -NoPause
set "task_exit_code=%errorlevel%"
pause
exit /b %task_exit_code%
