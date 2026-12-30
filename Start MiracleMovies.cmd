@echo off
setlocal
cd /d "%~dp0"
title MiracleMovies
if not exist "node_modules\express" (
  call npm.cmd ci
  if errorlevel 1 goto failure
)
if not exist "dist\index.html" (
  call npm.cmd run build
  if errorlevel 1 goto failure
)
if not exist ".env" copy ".env.example" ".env" >nul
echo Visit http://localhost:3000 in your browser.
echo Keep this window open. Press Ctrl+C to stop the website.
call npm.cmd run local
if errorlevel 1 goto failure
exit /b
:failure
echo The site did not start. If the port is in use, check http://localhost:3000
pause
