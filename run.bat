@echo off
rem Start the EbikeCare web app, then open http://127.0.0.1:5050
cd /d "%~dp0"
if "%EBIKE_DB_PASSWORD%"=="" set /p EBIKE_DB_PASSWORD=Password for axel_admin:
python app.py
