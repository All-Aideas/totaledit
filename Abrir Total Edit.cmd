@echo off
title Total Edit
cd /d "%~dp0"
echo Abriendo Total Edit. Deja esta ventana abierta mientras lo usas.
start "" /b cmd /c "timeout /t 7 /nobreak >nul & start http://localhost:3000/video/new"
:otra
call npm run dev
echo.
echo Se corto. Lo vuelvo a prender en 3 segundos. Si queres cerrarlo, cerra esta ventana.
timeout /t 3 /nobreak >nul
goto otra
