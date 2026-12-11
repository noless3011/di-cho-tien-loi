@echo off
rem Chỉ chạy backend.
cd /d "%~dp0backend"
if not exist node_modules call npm install
call npm run dev
