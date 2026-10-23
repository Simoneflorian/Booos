@echo off
setlocal
title PC-Diagnose (nur lesen)
echo.
echo  PC-Diagnose wird gestartet. Es wird nichts am System veraendert.
echo  Fuer vollstaendige Ergebnisse: Rechtsklick auf diese Datei ^> "Als Administrator ausfuehren".
echo  Die Messung dauert je nach PC etwa 1 bis 3 Minuten.
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0pc-diagnose.ps1" %*
echo.
pause
