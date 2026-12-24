@echo off
cd /d "%~dp0"
if not exist .venv\node.exe call install.bat
.venv\Scripts\python.exe -m PyInstaller --noconfirm --onefile --windowed --name SUBTYPE-Route-Manager --add-data "bridge.cjs;." --add-binary ".venv\node.exe;." --hidden-import win32timezone main.py
if not defined CI pause
