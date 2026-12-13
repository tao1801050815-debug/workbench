@echo off
chcp 65001 >nul
title 幸存者工作台 - PC本地与局域网同步服务
cd /d "%~dp0"
echo 正在启动幸存者工作台，3 秒后自动打开浏览器...
echo 关闭本窗口即可停止本地服务。
echo.
start "" cmd /c "timeout /t 3 /nobreak >nul & start http://127.0.0.1:5173"
call npm run dev
pause
