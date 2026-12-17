@echo off
title Jira Companion DEMO
if not exist "%~dp0plugins\jira-companion-demo\scripts\set-jira-token.mjs" (
  echo Extract the whole ZIP file first, then start this file from the extracted folder.
  echo Najpierw rozpakuj plik ZIP, potem uruchom ten plik z rozpakowanego folderu.
  pause
  exit /b 1
)
where node >nul 2>nul
if errorlevel 1 (
  echo This demo needs Node.js 18 or newer: https://nodejs.org
  echo To demo wymaga Node.js 18 lub nowszego: https://nodejs.org
  pause
  exit /b 1
)
chcp 65001 >nul
node "%~dp0plugins\jira-companion-demo\scripts\set-jira-token.mjs"
pause
