@echo off
cd /d "%~dp0"
node start-qwen.mjs --open
if errorlevel 1 pause
