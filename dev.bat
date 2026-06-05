@echo off
title Lotus Finance
cd /d "%~dp0"
echo Instalando dependencias...
call npm install
echo.
echo Iniciando servidor de desenvolvimento...
echo Acesse: http://localhost:3000
npm run dev
pause
