"""Die lokale Brücke: liefert das Spiel aus und reicht Anfragen an Claude Code weiter.

Sicherheit (der Server läuft nur auf deinem Rechner, trotzdem):
- lauscht ausschließlich auf 127.0.0.1
- jede API-Anfrage braucht ein Zufalls-Token, das nur die ausgelieferte Spielseite kennt
  (fremde Webseiten können es nicht lesen und damit nichts auslösen)
- Host- und Origin-Prüfung gegen DNS-Rebinding
"""
from __future__ import annotations

import json
import re
import secrets
import sys
import time
import uuid
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse

from flask import Flask, Response, abort, jsonify, request, send_file, send_from_directory
from werkzeug.utils import secure_filename

from .claude_code import ClaudeCode
from .einstellungen import REPO, STATIC, Einstellungen
from .register import ID_MUSTER, Register

ERLAUBTE_ENDUNGEN = {"pdf", "png", "jpg", "jpeg", "webp", "gif", "txt", "md", "csv", "json", "docx", "xlsx"}
LOKALE_HOSTS = {"127.0.0.1", "localhost"}


def _sse(typ: str, daten: dict) -> str:
    return f"event: {typ}\ndata: {json.dumps(daten, ensure_ascii=False)}\n\n"


def erstelle_app(einst: Einstellungen | None = None, claude: ClaudeCode | None = None) -> Flask:
    einst = einst or Einstellungen.laden()
    claude = claude or ClaudeCode(einst.claude_pfad)
    register = Register(einst)
    token = secrets.token_urlsafe(24)
    laufend: dict[str, object] = {}

    app = Flask(__name__, static_folder=None)
    app.config["MAX_CONTENT_LENGTH"] = 30 * 1024 * 1024
    app.config["ORANGERIE_TOKEN"] = token
    app.config["ORANGERIE_REGISTER"] = register
    app.config["ORANGERIE_CLAUDE"] = claude

    # ------------------------------------------------------------- Wächter
    @app.before_request
    def waechter():
        host = (request.host or "").rsplit(":", 1)[0].strip("[]")
        if host not in LOKALE_HOSTS:
            abort(403)
        if request.path.startswith("/api/"):
            if not secrets.compare_digest(request.headers.get("X-Orangerie-Token", ""), token):
                abort(403)
            herkunft = request.headers.get("Origin")
            if herkunft and urlparse(herkunft).hostname not in LOKALE_HOSTS:
                abort(403)

    @app.after_request
    def kein_cache(antwort):
        antwort.headers["Cache-Control"] = "no-store"
        antwort.headers["X-Content-Type-Options"] = "nosniff"
        return antwort

    # ------------------------------------------------------------- Seiten
    @app.get("/")
    def startseite():
        html = (STATIC / "index.html").read_text(encoding="utf-8")
        html = html.replace('<meta name="orangerie-token" content="">',
                            f'<meta name="orangerie-token" content="{token}">', 1)
        return Response(html, mimetype="text/html")

    @app.get("/<path:pfad>")
    def statisch(pfad: str):
        return send_from_directory(STATIC, pfad)

    # ------------------------------------------------------------- Status
    @app.get("/api/status")
    def status():
        return jsonify({
            "modus": "claude-code" if claude.bereit else "ohne-claude",
            "claude": claude.status(),
            "kassetten": register.verfuegbarkeit(),
            "arbeitsordner": str(einst.arbeitsordner),
        })

    # ------------------------------------------------------------- Chat
    @app.post("/api/chat")
    def chat():
        daten = request.get_json(silent=True) or {}
        objekt_id = str(daten.get("objekt") or "")
        kassette_id = daten.get("kassette")
        eigene = daten.get("eigene") if isinstance(daten.get("eigene"), dict) else None
        text = str(daten.get("text") or "").strip()
        dateien = [d for d in (daten.get("dateien") or []) if isinstance(d, str)]
        session_id = daten.get("session_id")

        if objekt_id not in register.objekte:
            return jsonify({"fehler": "Unbekanntes Objekt"}), 400
        if kassette_id is not None and not eigene and kassette_id not in register.kassetten:
            return jsonify({"fehler": "Unbekannte Kassette"}), 400
        if not text and not dateien:
            return jsonify({"fehler": "Leere Nachricht"}), 400
        if not claude.bereit:
            return jsonify({"fehler": "Claude Code wurde nicht gefunden.", "modus": "ohne-claude"}), 503

        fortsetzen = False
        if session_id:
            try:
                session_id = str(uuid.UUID(str(session_id)))
                fortsetzen = True
            except ValueError:
                session_id = None
        if not session_id:
            session_id = str(uuid.uuid4())

        ordner_id = kassette_id if (kassette_id and not eigene) else (
            "eigene-" + re.sub(r"[^a-z0-9-]", "", str(kassette_id or "kassette").lower())[:40] if eigene
            else f"slot-{objekt_id}")
        arbeitsordner = einst.arbeitsordner / ordner_id
        arbeitsordner.mkdir(parents=True, exist_ok=True)

        system_text, zusatz_ordner, werkzeuge = register.systemprompt(objekt_id, kassette_id, eigene)
        systemdatei = arbeitsordner / ".orangerie-systemprompt.md"
        systemdatei.write_text(system_text, encoding="utf-8")

        einstellung = einst.kassette(str(kassette_id)) if kassette_id else {}
        verboten = list(einstellung.get("verboten", einst.verboten))
        freigaben = list(einstellung.get("werkzeuge_extra", []))
        werkzeuge = list(dict.fromkeys(werkzeuge + [w for w in freigaben if not w.startswith("mcp__")]))

        if dateien:
            liste = "\n".join(f"- eingang/{Path(d).name}" for d in dateien)
            text = (text + "\n\n" if text else "") + f"(Ich habe dir neue Dateien in den Arbeitsordner gelegt:\n{liste})"

        cmd = claude.befehl(systemdatei=systemdatei, session_id=session_id, fortsetzen=fortsetzen,
                            werkzeuge=werkzeuge, freigaben=freigaben, verboten=verboten,
                            zusatz_ordner=zusatz_ordner, modell=einstellung.get("modell"),
                            effort=einstellung.get("effort"), berechtigungsmodus=einst.berechtigungsmodus)
        anfrage_id = uuid.uuid4().hex

        def strom():
            yield _sse("anfrage", {"anfrage_id": anfrage_id, "session_id": session_id, "fortsetzen": fortsetzen})
            for typ, inhalt in claude.anfrage(cmd, text, arbeitsordner, einst.max_minuten * 60, laufend, anfrage_id):
                if typ == "start" and not inhalt.get("session_id"):
                    inhalt["session_id"] = session_id
                yield _sse(typ, inhalt)

        return Response(strom(), mimetype="text/event-stream",
                        headers={"X-Accel-Buffering": "no", "Cache-Control": "no-store"})

    @app.post("/api/stopp")
    def stopp():
        anfrage_id = str((request.get_json(silent=True) or {}).get("anfrage_id") or "")
        proc = laufend.get(anfrage_id)
        if proc is not None:
            proc.terminate()
            return jsonify({"gestoppt": True})
        return jsonify({"gestoppt": False})

    # ------------------------------------------------------------- Ablage
    @app.post("/api/ablage")
    def ablage():
        kassette_id = str(request.form.get("kassette") or "")
        objekt_id = str(request.form.get("objekt") or "")
        eigene = request.form.get("eigene") == "1"
        if eigene:
            ordner_id = "eigene-" + re.sub(r"[^a-z0-9-]", "", kassette_id.lower())[:40]
        elif kassette_id:
            if kassette_id not in register.kassetten:
                return jsonify({"fehler": "Unbekannte Kassette"}), 400
            ordner_id = kassette_id
        elif objekt_id in register.objekte:
            ordner_id = f"slot-{objekt_id}"
        else:
            return jsonify({"fehler": "Unbekanntes Ziel"}), 400
        datei = request.files.get("datei")
        if datei is None or not datei.filename:
            return jsonify({"fehler": "Keine Datei"}), 400
        name = secure_filename(datei.filename) or "datei"
        endung = name.rsplit(".", 1)[-1].lower() if "." in name else ""
        if endung not in ERLAUBTE_ENDUNGEN:
            return jsonify({"fehler": f"Dateityp .{endung} wird nicht angenommen."}), 400
        eingang = einst.arbeitsordner / ordner_id / "eingang"
        eingang.mkdir(parents=True, exist_ok=True)
        ziel = eingang / f"{datetime.now():%Y%m%d-%H%M%S}-{name}"
        datei.save(ziel)
        return jsonify({"datei": ziel.name, "groesse": ziel.stat().st_size})

    # ------------------------------------------------------------- Excel
    @app.post("/api/quittungen/excel")
    def quittungen_excel():
        belege = request.get_json(silent=True)
        if not isinstance(belege, list) or not belege or not all(isinstance(b, dict) for b in belege):
            return jsonify({"fehler": "Keine Belege übergeben"}), 400
        if str(REPO) not in sys.path:
            sys.path.insert(0, str(REPO))
        try:
            from excel_export import create_excel  # Excel-Export des Quittungsscanners im Repo
        except ImportError as e:
            return jsonify({"fehler": f"Excel-Export nicht verfügbar: {e}"}), 500
        puffer = create_excel(belege)
        return send_file(puffer, as_attachment=True,
                         download_name=f"quittungen_{datetime.now():%Y%m%d_%H%M%S}.xlsx",
                         mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")

    return app
