@echo off
cd /d "%~dp0"
node start.mjs %1
if errorlevel 1 pause
