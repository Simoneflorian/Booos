#!/usr/bin/env bash
# Orangerie starten (Linux, auf dem Mac geht auch start.command).
# Beim ersten Start wird hier im Ordner eine eigene Python-Umgebung (.venv) angelegt.
set -u
cd "$(dirname "$0")" || exit 1

# 1. Passendes Python suchen (3.9 oder neuer)
PY=""
for kandidat in python3 python; do
  if command -v "$kandidat" >/dev/null 2>&1 \
     && "$kandidat" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)' >/dev/null 2>&1; then
    PY="$kandidat"
    break
  fi
done
if [ -z "$PY" ]; then
  echo "Python 3.9 oder neuer fehlt."
  echo "Installieren: https://www.python.org/downloads/  (danach dieses Skript erneut starten)"
  exit 1
fi

# 2. Eine kaputte Umgebung (z. B. nach einem Python-Update) beiseitelegen statt löschen
if [ -d .venv ] && ! .venv/bin/python -c 'import sys' >/dev/null 2>&1; then
  mkdir -p _to_delete
  mv .venv "_to_delete/venv-$(date +%Y%m%d-%H%M%S)"
  echo "Alte Python-Umgebung funktionierte nicht mehr und liegt jetzt in _to_delete/."
fi

# 3. Umgebung anlegen (einmalig)
if [ ! -x .venv/bin/python ]; then
  echo "Erster Start: richte die Python-Umgebung ein (einmalig, etwa eine Minute) ..."
  if ! "$PY" -m venv .venv; then
    echo
    echo "Die Python-Umgebung ließ sich nicht anlegen."
    echo "Unter Ubuntu/Debian fehlt oft ein Paket:  sudo apt install python3-venv"
    exit 1
  fi
fi

# 4. Pakete installieren, wenn requirements.txt neu ist oder sich geändert hat
if ! cmp -s requirements.txt .venv/installiert.txt; then
  if ! .venv/bin/python -m pip install --disable-pip-version-check -q -r requirements.txt; then
    echo
    echo "Die Pakete ließen sich nicht installieren (Internetverbindung?)."
    exit 1
  fi
  cp requirements.txt .venv/installiert.txt
fi

# 5. Brücke und Spiel starten (öffnet den Browser von selbst)
exec .venv/bin/python server.py "$@"
