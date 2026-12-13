@echo off
cd /d "%~dp0"
node start-qwen.mjs
if errorlevel 1 pause
