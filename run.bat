@echo off
rem Chạy backend (cửa sổ riêng) và ứng dụng Flutter web.
cd /d "%~dp0"
start "Backend - Di cho tien loi" cmd /k "cd backend && (if not exist node_modules npm install) && npm run dev"
cd frontend
call flutter pub get
call flutter run -d chrome
