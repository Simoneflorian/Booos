#!/usr/bin/env python3
"""Startet die Orangerie: die lokale Brücke zu Claude Code und das Spiel im Browser.

    python wohnung/server.py                 # öffnet http://127.0.0.1:8770/
    python wohnung/server.py --port 9000
    python wohnung/server.py --kein-browser
"""
from __future__ import annotations

import argparse
import logging
import sys
import threading
import webbrowser
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from bruecke.app import erstelle_app  # noqa: E402
from bruecke.claude_code import ClaudeCode  # noqa: E402
from bruecke.einstellungen import LOKAL_DATEI, Einstellungen  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description="Orangerie – KI-Apps in einer 70er-Comic-Wohnung")
    parser.add_argument("--port", type=int, default=None)
    parser.add_argument("--kein-browser", action="store_true", help="Browser nicht automatisch öffnen")
    args = parser.parse_args()

    einst = Einstellungen.laden()
    port = args.port or einst.port
    claude = ClaudeCode(einst.claude_pfad)
    app = erstelle_app(einst, claude)
    register = app.config["ORANGERIE_REGISTER"]

    url = f"http://127.0.0.1:{port}/"
    print("\n  O R A N G E R I E")
    print("  ─────────────────")
    if claude.bereit:
        print(f"  Claude Code:   {claude.version}  ✔")
    else:
        print("  Claude Code:   nicht gefunden – das Spiel läuft im Demo-Modus.")
        print("                 Installieren: https://code.claude.com  (oder Pfad in lokal.json eintragen)")
    for kid, info in register.verfuegbarkeit().items():
        if info["skill_gefunden"] is False:
            print(f"  Skill fehlt:   {kid} (wird über installierte Plugins versucht)")
    print(f"  Einstellungen: {LOKAL_DATEI if LOKAL_DATEI.exists() else 'Standard (lokal.json optional)'}")
    print(f"  Arbeitsordner: {einst.arbeitsordner}")
    print(f"\n  Spiel:         {url}\n  Beenden:       Strg+C\n")

    if not args.kein_browser:
        threading.Timer(1.2, lambda: webbrowser.open(url)).start()
    # Ruhiges Terminal: keine Flask-Startzeilen und keine rote „development server“-Warnung
    # (die Brücke ist bewusst nur für diesen Rechner gedacht). Fehler erscheinen weiterhin.
    logging.getLogger("werkzeug").setLevel(logging.ERROR)
    try:
        import flask.cli
        flask.cli.show_server_banner = lambda *a, **k: None
    except (ImportError, AttributeError):
        pass
    app.run(host="127.0.0.1", port=port, threaded=True, debug=False)


if __name__ == "__main__":
    main()
