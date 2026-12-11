@echo off
rem Chỉ chạy ứng dụng Flutter web (cần backend đang chạy).
cd /d "%~dp0frontend"
call flutter pub get
call flutter run -d chrome
