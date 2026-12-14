@echo off
cd /d "%~dp0"
node app\start-qwen.mjs --open
if errorlevel 1 pause
