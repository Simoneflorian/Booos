"""Tests der lokalen Brücke mit einem Schein-Claude (kein echter API-Aufruf)."""
from __future__ import annotations

import io
import json
import os
import stat
import sys
from pathlib import Path

import pytest

WOHNUNG = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(WOHNUNG))

from bruecke.app import erstelle_app  # noqa: E402
from bruecke.claude_code import ClaudeCode, uebersetzen  # noqa: E402
from bruecke.einstellungen import Einstellungen  # noqa: E402

FAKE = WOHNUNG / "tests" / "fake_claude.py"


@pytest.fixture()
def umgebung(tmp_path, monkeypatch):
    FAKE.chmod(FAKE.stat().st_mode | stat.S_IEXEC)
    konfig = tmp_path / "claude-konfig"
    skill = konfig / "plugins" / "synced" / "x" / "behoerden-assistent" / "skills" / "behoerden-assistent"
    skill.mkdir(parents=True)
    (skill / "SKILL.md").write_text("---\nname: behoerden-assistent\n---\nGEHEIMER-SKILL-INHALT", encoding="utf-8")
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(konfig))
    log = tmp_path / "aufrufe.jsonl"
    monkeypatch.setenv("FAKE_CLAUDE_LOG", str(log))
    monkeypatch.delenv("FAKE_CLAUDE_MODUS", raising=False)
    einst = Einstellungen(claude_pfad=str(FAKE), arbeitsordner=tmp_path / "arbeit")
    app = erstelle_app(einst, ClaudeCode(str(FAKE)))
    client = app.test_client()
    token = app.config["ORANGERIE_TOKEN"]
    return client, token, log, einst


def _api(client, token, pfad, **kw):
    kopf = {"X-Orangerie-Token": token}
    kopf.update(kw.pop("headers", {}))
    methode = kw.pop("methode", "post")
    return getattr(client, methode)(pfad, headers=kopf, base_url="http://127.0.0.1:8770", **kw)


def _ereignisse(antwort) -> list[tuple[str, dict]]:
    aus = []
    for block in antwort.get_data(as_text=True).split("\n\n"):
        if not block.strip():
            continue
        zeilen = dict(z.split(": ", 1) for z in block.splitlines() if ": " in z)
        aus.append((zeilen["event"], json.loads(zeilen["data"])))
    return aus


def test_token_und_host_pflicht(umgebung):
    client, token, _, _ = umgebung
    assert client.get("/api/status", base_url="http://127.0.0.1:8770").status_code == 403
    assert client.get("/api/status", headers={"X-Orangerie-Token": token},
                      base_url="http://evil.example:8770").status_code == 403
    fremd = client.get("/api/status", headers={"X-Orangerie-Token": token, "Origin": "https://evil.example"},
                       base_url="http://127.0.0.1:8770")
    assert fremd.status_code == 403
    ok = _api(client, token, "/api/status", methode="get")
    assert ok.status_code == 200
    daten = ok.get_json()
    assert daten["modus"] == "claude-code"
    assert daten["kassetten"]["behoerden-assistent"]["skill_gefunden"] is True
    assert "GEHEIMER" not in ok.get_data(as_text=True)


def test_startseite_enthaelt_token(umgebung):
    client, token, _, _ = umgebung
    html = client.get("/", base_url="http://127.0.0.1:8770").get_data(as_text=True)
    assert f'content="{token}"' in html


def test_chat_streamt_und_nutzt_skill(umgebung):
    client, token, log, einst = umgebung
    antwort = _api(client, token, "/api/chat", json={
        "objekt": "aktenordner", "kassette": "behoerden-assistent", "text": "Wohngeld-Frist?"})
    assert antwort.status_code == 200
    ev = _ereignisse(antwort)
    typen = [t for t, _ in ev]
    assert typen[0] == "anfrage" and "start" in typen and typen[-1] == "fertig"
    text = "".join(d["t"] for t, d in ev if t == "text")
    assert text == "Echo: Wohngeld-Frist?"  # keine Verdopplung durch partials + assistant
    werkzeuge = [d for t, d in ev if t == "werkzeug"]
    assert len(werkzeuge) == 1 and werkzeuge[0]["name"] == "WebSearch"
    aufruf = json.loads(log.read_text(encoding="utf-8").splitlines()[-1])
    assert "GEHEIMER-SKILL-INHALT" in aufruf["system"]
    assert "Orangerie" in aufruf["system"]
    assert "--session-id" in aufruf["argv"] and "--resume" not in aufruf["argv"]
    assert aufruf["argv"][aufruf["argv"].index("--disallowedTools") + 1] == "Bash,Edit,Write,NotebookEdit"
    assert Path(aufruf["cwd"]) == einst.arbeitsordner / "behoerden-assistent"

    sid = dict(ev)["anfrage"]["session_id"]
    zweite = _api(client, token, "/api/chat", json={
        "objekt": "aktenordner", "kassette": "behoerden-assistent", "text": "Und weiter?", "session_id": sid})
    _ereignisse(zweite)
    aufruf2 = json.loads(log.read_text(encoding="utf-8").splitlines()[-1])
    assert aufruf2["argv"][aufruf2["argv"].index("--resume") + 1] == sid


def test_offener_slot_und_eingebaute_kassette(umgebung):
    client, token, log, _ = umgebung
    _ereignisse(_api(client, token, "/api/chat", json={"objekt": "lavalampe", "kassette": None, "text": "Ideen!"}))
    system = json.loads(log.read_text(encoding="utf-8").splitlines()[-1])["system"]
    assert "Offener Slot" in system and "Geistesblitze" in system
    _ereignisse(_api(client, token, "/api/chat", json={"objekt": "herd", "kassette": "rezept-regelwerk", "text": "Reis"}))
    system = json.loads(log.read_text(encoding="utf-8").splitlines()[-1])["system"]
    assert "Regel-Check" in system


def test_fehler_hinweise(umgebung, monkeypatch):
    client, token, _, _ = umgebung
    monkeypatch.setenv("FAKE_CLAUDE_MODUS", "login")
    ev = _ereignisse(_api(client, token, "/api/chat", json={"objekt": "telefon", "kassette": "gespraech", "text": "Hallo"}))
    fehler = [d for t, d in ev if t == "fehler"]
    assert fehler and "angemeldet" in fehler[0]["hinweis"]
    monkeypatch.setenv("FAKE_CLAUDE_MODUS", "unbekannt")
    ev = _ereignisse(_api(client, token, "/api/chat", json={
        "objekt": "telefon", "kassette": "gespraech", "text": "Hallo",
        "session_id": "11111111-2222-3333-4444-555555555555"}))
    fehler = [d for t, d in ev if t == "fehler"]
    assert fehler and fehler[0]["sitzung_neu"] is True


def test_ablage_und_dateihinweis(umgebung):
    client, token, log, einst = umgebung
    r = _api(client, token, "/api/ablage", data={"kassette": "quittungsscanner",
                                                  "datei": (io.BytesIO(b"%PDF-1.4"), "bon.pdf")},
             content_type="multipart/form-data")
    assert r.status_code == 200
    name = r.get_json()["datei"]
    assert (einst.arbeitsordner / "quittungsscanner" / "eingang" / name).is_file()
    schlecht = _api(client, token, "/api/ablage", data={"kassette": "quittungsscanner",
                                                         "datei": (io.BytesIO(b"x"), "boese.exe")},
                    content_type="multipart/form-data")
    assert schlecht.status_code == 400
    _ereignisse(_api(client, token, "/api/chat", json={"objekt": "schuhkarton", "kassette": "quittungsscanner",
                                                        "text": "", "dateien": [name]}))
    stdin = json.loads(log.read_text(encoding="utf-8").splitlines()[-1])["stdin"]
    assert f"eingang/{name}" in stdin


def test_excel_export(umgebung):
    client, token, _, _ = umgebung
    beleg = {"haendler": "Kiosk", "datum": "17.12.2026", "artikel": [
        {"bezeichnung": "Brause", "menge": 2, "einzelpreis": 1.5, "gesamtpreis": 3.0}],
        "gesamtbetrag": 3.0, "waehrung": "EUR"}
    r = _api(client, token, "/api/quittungen/excel", json=[beleg])
    assert r.status_code == 200
    assert r.data[:2] == b"PK"


def test_uebersetzen_ohne_partials():
    zeilen = [
        json.dumps({"type": "system", "subtype": "init", "session_id": "s"}),
        json.dumps({"type": "assistant", "message": {"id": "m1", "content": [{"type": "text", "text": "Teil 1"}]}}),
        json.dumps({"type": "assistant", "message": {"id": "m2", "content": [{"type": "text", "text": "Teil 2"}]}}),
        json.dumps({"type": "result", "subtype": "success", "is_error": False, "result": "Teil 2", "session_id": "s"}),
    ]
    ev = list(uebersetzen(zeilen))
    text = "".join(d["t"] for t, d in ev if t == "text")
    assert text == "Teil 1\n\nTeil 2"
    assert ev[-1][0] == "fertig"


def test_unbekannte_eingaben(umgebung):
    client, token, _, _ = umgebung
    assert _api(client, token, "/api/chat", json={"objekt": "gibtsnicht", "text": "x"}).status_code == 400
    assert _api(client, token, "/api/chat", json={"objekt": "herd", "kassette": "gibtsnicht", "text": "x"}).status_code == 400
    assert _api(client, token, "/api/chat", json={"objekt": "herd", "kassette": "rezept-regelwerk", "text": ""}).status_code == 400
