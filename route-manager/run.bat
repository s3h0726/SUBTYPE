@echo off
cd /d "%~dp0"
if not exist .venv\node.exe call install.bat
set "PATH=%CD%\.venv;%PATH%"
start "" ".venv\Scripts\pythonw.exe" main.py
