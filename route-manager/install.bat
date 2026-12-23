@echo off
cd /d "%~dp0"
where py >nul 2>&1 || winget install -e --id Python.Python.3.13
py -3 -m venv .venv || (pause & exit /b 1)
.venv\Scripts\python.exe -m pip install -r requirements.txt || (pause & exit /b 1)
powershell -NoProfile -ExecutionPolicy RemoteSigned -File node.ps1 || (pause & exit /b 1)
echo Ready
pause
