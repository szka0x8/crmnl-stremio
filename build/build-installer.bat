@echo off
cd /d "%~dp0"
node deploy_windows.js --installer
pause
