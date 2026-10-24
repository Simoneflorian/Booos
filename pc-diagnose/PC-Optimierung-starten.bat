@echo off
setlocal
title PC-Optimierung (mit Bestaetigung)
echo.
echo  PC-Optimierung: Zuerst wird nur angezeigt, was moeglich ist.
echo  Jede Aenderung wird einzeln abgefragt - ohne "j" passiert nichts.
echo  Empfohlen: Rechtsklick auf diese Datei ^> "Als Administrator ausfuehren".
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0pc-optimierung.ps1" %*
echo.
pause
