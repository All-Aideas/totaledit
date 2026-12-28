@echo off
title Total Edit
cd /d "%~dp0"
echo Abriendo Total Edit... (deja esta ventana abierta mientras lo usas)
start "" /b cmd /c "timeout /t 7 /nobreak >nul & start http://localhost:3000/video/new"
call npm run dev
pause
