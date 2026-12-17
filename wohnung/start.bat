@echo off
rem Orangerie starten (Windows): Doppelklick genuegt.
rem Beim ersten Start wird hier im Ordner eine eigene Python-Umgebung (.venv) angelegt.
setlocal
cd /d "%~dp0"
set PYTHONUTF8=1
set PYTHONIOENCODING=utf-8

rem 1. Passendes Python suchen (3.9 oder neuer)
set "PY="
py -3 -c "import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)" >nul 2>nul && set "PY=py -3"
if not defined PY (
  python -c "import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)" >nul 2>nul && set "PY=python"
)
if not defined PY (
  echo Python 3.9 oder neuer fehlt.
  echo Installieren: https://www.python.org/downloads/
  echo Beim Installieren das Haekchen "Add python.exe to PATH" setzen, dann diese Datei erneut starten.
  goto fehler
)

rem 2. Eine kaputte Umgebung beiseitelegen statt loeschen
if exist ".venv\" (
  ".venv\Scripts\python.exe" -c "import sys" >nul 2>nul
  if errorlevel 1 (
    if not exist "_to_delete\" mkdir "_to_delete"
    move ".venv" "_to_delete\venv-%RANDOM%%RANDOM%" >nul
    echo Alte Python-Umgebung funktionierte nicht mehr und liegt jetzt in _to_delete.
  )
)

rem 3. Umgebung anlegen (einmalig)
if not exist ".venv\Scripts\python.exe" (
  echo Erster Start: richte die Python-Umgebung ein ^(einmalig, etwa eine Minute^) ...
  %PY% -m venv .venv
  if errorlevel 1 goto fehler
)

rem 4. Pakete installieren, wenn requirements.txt neu ist oder sich geaendert hat
fc /b requirements.txt ".venv\installiert.txt" >nul 2>nul
if errorlevel 1 (
  ".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -q -r requirements.txt
  if errorlevel 1 (
    echo Die Pakete liessen sich nicht installieren ^(Internetverbindung?^).
    goto fehler
  )
  copy /y requirements.txt ".venv\installiert.txt" >nul
)

rem 5. Bruecke und Spiel starten (oeffnet den Browser von selbst)
".venv\Scripts\python.exe" server.py %*
if errorlevel 1 goto fehler
exit /b 0

:fehler
echo.
echo Da ist etwas schiefgegangen. Die Meldung steht oben.
pause
exit /b 1
