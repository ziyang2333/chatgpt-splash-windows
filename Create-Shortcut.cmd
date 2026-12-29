@echo off
setlocal
cd /d "%~dp0"
if not exist "OrbitDawn.exe" call build.cmd
if not exist "OrbitDawn.exe" exit /b 1
start "" "%~dp0OrbitDawn.exe" --shortcut
