#!/bin/bash
# Orangerie starten (macOS): Doppelklick im Finder öffnet ein Terminalfenster und startet alles.
# Beim allerersten Mal fragt macOS eventuell nach: Rechtsklick auf die Datei > Öffnen > Öffnen.
cd "$(dirname "$0")" || exit 1
bash ./start.sh "$@"
status=$?
if [ "$status" -ne 0 ] && [ "$status" -ne 130 ]; then
  echo
  echo "Da ist etwas schiefgegangen. Die Meldung steht oben."
  read -r -p "Enter drücken zum Schließen ... " _
fi
exit "$status"
