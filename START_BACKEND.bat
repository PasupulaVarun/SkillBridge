@echo off
cd /d "%~dp0backend" || exit /b 1
python -m pip install -r requirements.txt || exit /b 1
python -m uvicorn main:app --reload
