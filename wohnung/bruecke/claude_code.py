"""Startet dein lokales Claude Code im Hintergrund (`claude -p`) und übersetzt
dessen stream-json-Ausgabe in einfache Ereignisse für das Spiel.

Ereignisse (Typ, Daten):
  start     {session_id, modell}
  text      {t}                  Textstück der Antwort
  werkzeug  {name, info}         Claude benutzt gerade ein Werkzeug
  fertig    {session_id, kosten_usd, dauer_ms, runden}
  fehler    {nachricht, hinweis, sitzung_neu}
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Iterator

BEKANNTE_FLAGS = [
    "--include-partial-messages", "--permission-mode", "--tools", "--allowedTools",
    "--disallowedTools", "--add-dir", "--effort", "--session-id", "--resume", "--model",
]


def _kandidaten() -> list[Path]:
    heim = Path.home()
    liste = [
        heim / ".claude" / "local" / "claude",
        heim / ".local" / "bin" / "claude",
        Path("/opt/homebrew/bin/claude"),
        Path("/usr/local/bin/claude"),
    ]
    if sys.platform.startswith("win"):
        appdata = os.environ.get("APPDATA", "")
        lokal = os.environ.get("LOCALAPPDATA", "")
        liste += [
            heim / ".local" / "bin" / "claude.exe",
            Path(appdata) / "npm" / "claude.cmd",
            Path(lokal) / "Programs" / "claude" / "claude.exe",
        ]
    return liste


def kind_umgebung() -> dict[str, str]:
    """Umgebung für den Kindprozess: ohne die Markierung einer laufenden Claude-Code-Sitzung."""
    env = dict(os.environ)
    for weg in ("CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT"):
        env.pop(weg, None)
    return env


class ClaudeCode:
    def __init__(self, pfad: str | None = None):
        self.pfad = self._finden(pfad)
        self.version: str | None = None
        self.flags: set[str] = set()
        self.datei_prompt = False
        self.fehler: str | None = None
        if self.pfad:
            self._pruefen()

    # ------------------------------------------------------------ Erkennung
    @staticmethod
    def _finden(pfad: str | None) -> str | None:
        if pfad:
            p = Path(pfad).expanduser()
            return str(p) if p.exists() else None
        gefunden = shutil.which("claude")
        if gefunden:
            return gefunden
        for k in _kandidaten():
            if k.is_file():
                return str(k)
        return None

    def _lauf(self, argumente: list[str], timeout: float = 30) -> subprocess.CompletedProcess:
        return subprocess.run([self.pfad, *argumente], capture_output=True, text=True, encoding="utf-8",
                              errors="replace", timeout=timeout, stdin=subprocess.DEVNULL, env=kind_umgebung())

    def _pruefen(self):
        try:
            self.version = self._lauf(["--version"]).stdout.strip().splitlines()[0]
            hilfe = self._lauf(["--help"]).stdout
            self.flags = {f for f in BEKANNTE_FLAGS if f in hilfe}
            # --append-system-prompt-file steht nicht in jeder Hilfe; ohne API-Aufruf prüfen:
            probe = self._lauf(["-p", "--append-system-prompt-file", str(Path.home() / ".orangerie-gibt-es-nicht.md")])
            ausgabe = (probe.stdout + probe.stderr).lower()
            self.datei_prompt = "unknown option" not in ausgabe
        except (OSError, subprocess.SubprocessError, IndexError) as e:
            self.fehler = f"Claude Code ließ sich nicht starten: {e}"
            self.pfad = None

    @property
    def bereit(self) -> bool:
        return self.pfad is not None

    def status(self) -> dict:
        return {"gefunden": self.bereit, "version": self.version, "fehler": self.fehler,
                "systemprompt_datei": self.datei_prompt}

    # ------------------------------------------------------------- Befehl
    def befehl(self, *, systemdatei: Path, session_id: str, fortsetzen: bool, werkzeuge: list[str],
               freigaben: list[str], verboten: list[str], zusatz_ordner: list[str], modell: str | None,
               effort: str | None, berechtigungsmodus: str | None) -> list[str]:
        cmd = [self.pfad, "-p", "--output-format", "stream-json", "--verbose"]
        if "--include-partial-messages" in self.flags:
            cmd.append("--include-partial-messages")
        cmd += ["--resume", session_id] if fortsetzen else ["--session-id", session_id]
        if self.datei_prompt:
            cmd += ["--append-system-prompt-file", str(systemdatei)]
        else:
            cmd += ["--append-system-prompt", systemdatei.read_text(encoding="utf-8")]
        eingebaut = [w for w in werkzeuge if not w.startswith("mcp__")]
        if "--tools" in self.flags:
            cmd += ["--tools", ",".join(eingebaut)]
        alle_freigaben = [w for w in werkzeuge if w not in verboten] + list(freigaben)
        if alle_freigaben and "--allowedTools" in self.flags:
            cmd += ["--allowedTools", ",".join(alle_freigaben)]
        if verboten and "--disallowedTools" in self.flags:
            cmd += ["--disallowedTools", ",".join(verboten)]
        if berechtigungsmodus and "--permission-mode" in self.flags:
            cmd += ["--permission-mode", berechtigungsmodus]
        for ordner in zusatz_ordner:
            if "--add-dir" in self.flags:
                cmd += ["--add-dir", ordner]
        if modell:
            cmd += ["--model", modell]
        if effort and "--effort" in self.flags:
            cmd += ["--effort", effort]
        return cmd

    # -------------------------------------------------------------- Anfrage
    def anfrage(self, cmd: list[str], text: str, arbeitsordner: Path, max_sekunden: float,
                prozess_ablage: dict | None = None, anfrage_id: str | None = None) -> Iterator[tuple[str, dict]]:
        """Startet den Prozess und liefert Ereignisse, bis er fertig ist."""
        arbeitsordner.mkdir(parents=True, exist_ok=True)
        try:
            proc = subprocess.Popen(cmd, cwd=str(arbeitsordner), stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                    stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace",
                                    bufsize=1, env=kind_umgebung())
        except OSError as e:
            yield "fehler", {"nachricht": f"Claude Code ließ sich nicht starten: {e}", "hinweis": None,
                             "sitzung_neu": False}
            return
        if prozess_ablage is not None and anfrage_id:
            prozess_ablage[anfrage_id] = proc
        fehlertext: list[str] = []
        leser = threading.Thread(target=lambda: fehlertext.extend(proc.stderr), daemon=True)
        leser.start()
        wecker = threading.Timer(max_sekunden, proc.kill)
        wecker.start()
        try:
            try:
                proc.stdin.write(text)
                proc.stdin.close()
            except (BrokenPipeError, OSError):
                pass
            yield from uebersetzen(proc.stdout, lambda: "".join(fehlertext[-40:]))
            proc.wait(timeout=10)
        finally:
            wecker.cancel()
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    proc.kill()
            if prozess_ablage is not None and anfrage_id:
                prozess_ablage.pop(anfrage_id, None)


# ---------------------------------------------------------------------------
# Übersetzung stream-json -> Spiel-Ereignisse
# ---------------------------------------------------------------------------

def _kurzinfo(name: str, eingabe) -> str:
    if not isinstance(eingabe, dict):
        return ""
    for schluessel in ("query", "url", "skill", "pattern", "file_path", "path", "command"):
        wert = eingabe.get(schluessel)
        if isinstance(wert, str) and wert:
            if schluessel in ("file_path", "path"):
                wert = Path(wert).name
            return wert[:80]
    return ""


def hinweis_zu(text: str) -> tuple[str | None, bool]:
    """Übersetzt bekannte Fehlermeldungen in einen Hinweis. Gibt (hinweis, sitzung_neu) zurück."""
    t = text.lower()
    if "no conversation found" in t or "session" in t and "not found" in t:
        return "Diese Unterhaltung kennt Claude Code nicht mehr. Ich starte eine neue.", True
    if "login" in t or "api key" in t or "authenticat" in t or "unauthorized" in t:
        return ("Claude Code ist nicht angemeldet. Öffne ein Terminal, starte einmal `claude` "
                "und melde dich an. Danach hier erneut versuchen."), False
    if "unknown option" in t:
        return "Deine Claude-Code-Version kennt eine Option nicht. Aktualisiere mit `claude update`.", False
    if "usage limit" in t or "rate limit" in t or "limit reached" in t:
        return "Das Nutzungslimit ist erreicht. Später erneut versuchen.", False
    return None, False


def uebersetzen(zeilen, fehler_quelle=lambda: "") -> Iterator[tuple[str, dict]]:
    gestreamte_nachrichten: set[str] = set()
    gesehene_werkzeuge: set[str] = set()
    aktuelle_nachricht: str | None = None
    schon_text = False
    ergebnis_gesehen = False

    for roh in zeilen:
        roh = roh.strip()
        if not roh:
            continue
        try:
            obj = json.loads(roh)
        except json.JSONDecodeError:
            continue
        if not isinstance(obj, dict) or obj.get("parent_tool_use_id"):
            continue  # Unteragenten nicht in die Sprechblase mischen
        typ = obj.get("type")

        if typ == "system" and obj.get("subtype") == "init":
            yield "start", {"session_id": obj.get("session_id"), "modell": obj.get("model")}

        elif typ == "stream_event":
            ev = obj.get("event") or {}
            et = ev.get("type")
            if et == "message_start":
                aktuelle_nachricht = (ev.get("message") or {}).get("id")
                if schon_text:
                    yield "text", {"t": "\n\n"}
            elif et == "content_block_start":
                block = ev.get("content_block") or {}
                if block.get("type") in ("tool_use", "server_tool_use", "mcp_tool_use"):
                    wid = block.get("id")
                    if wid and wid not in gesehene_werkzeuge:
                        gesehene_werkzeuge.add(wid)
                        yield "werkzeug", {"name": block.get("name", ""), "info": ""}
            elif et == "content_block_delta":
                delta = ev.get("delta") or {}
                if delta.get("type") == "text_delta" and delta.get("text"):
                    if aktuelle_nachricht:
                        gestreamte_nachrichten.add(aktuelle_nachricht)
                    schon_text = True
                    yield "text", {"t": delta["text"]}

        elif typ == "assistant":
            nachricht = obj.get("message") or {}
            nid = nachricht.get("id")
            for block in nachricht.get("content") or []:
                if not isinstance(block, dict):
                    continue
                if block.get("type") == "text" and nid not in gestreamte_nachrichten and block.get("text"):
                    if schon_text:
                        yield "text", {"t": "\n\n"}
                    schon_text = True
                    yield "text", {"t": block["text"]}
                elif block.get("type") in ("tool_use", "server_tool_use", "mcp_tool_use"):
                    wid = block.get("id")
                    info = _kurzinfo(block.get("name", ""), block.get("input"))
                    if wid not in gesehene_werkzeuge:
                        gesehene_werkzeuge.add(wid)
                        yield "werkzeug", {"name": block.get("name", ""), "info": info}
                    elif info:
                        yield "werkzeug_info", {"name": block.get("name", ""), "info": info}

        elif typ == "result":
            ergebnis_gesehen = True
            fehlerhaft = bool(obj.get("is_error")) or str(obj.get("subtype", "")).startswith("error")
            if fehlerhaft:
                text = str(obj.get("result") or obj.get("subtype") or "Unbekannter Fehler")
                hinweis, neu = hinweis_zu(text + " " + fehler_quelle())
                yield "fehler", {"nachricht": text[:500], "hinweis": hinweis, "sitzung_neu": neu}
            else:
                if not schon_text and obj.get("result"):
                    yield "text", {"t": str(obj["result"])}
                yield "fertig", {
                    "session_id": obj.get("session_id"),
                    "kosten_usd": obj.get("total_cost_usd"),
                    "dauer_ms": obj.get("duration_ms"),
                    "runden": obj.get("num_turns"),
                }

    if not ergebnis_gesehen:
        rest = fehler_quelle().strip()
        hinweis, neu = hinweis_zu(rest)
        yield "fehler", {
            "nachricht": (rest[-500:] or "Claude Code hat ohne Ergebnis beendet."),
            "hinweis": hinweis,
            "sitzung_neu": neu,
        }
