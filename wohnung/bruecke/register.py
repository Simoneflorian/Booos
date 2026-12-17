"""Register der Kassetten (KI-Apps) und Objekte (Slots) plus Skill-Auflösung.

Der Inhalt deiner Skills wird nur zur Laufzeit von deinem Rechner gelesen und an
dein lokales Claude Code übergeben. Er landet nie im Repo und nie im Browser.
"""
from __future__ import annotations

import json
import re
import time
from pathlib import Path

from .einstellungen import STATIC, Einstellungen, claude_konfig_ordner

ID_MUSTER = re.compile(r"^[a-z0-9][a-z0-9-]{0,47}$")

RAHMEN = """# Orangerie
Du antwortest gerade in der „Orangerie“, einer 3D-Comic-Wohnung, in der KI-Werkzeuge als Kassetten in Alltagsgegenständen stecken. Deine Antwort erscheint in einer Sprechblase am Gegenstand „{objekt}“ ({raum}).
- Antworte auf Deutsch, klar gegliedert in Markdown. Überschriften sparsam, Listen nur wo sie helfen.
- Du bist hier ein Gesprächswerkzeug, kein Programmierassistent: Ändere keine Dateien und führe keine Befehle aus, solange die Kassette es nicht ausdrücklich verlangt.
- Dateien, die die Person einlegt, liegen in deinem Arbeitsordner unter `eingang/`. Lies sie mit dem Read-Werkzeug.
"""

RAUMNAMEN = {
    "wohnzimmer": "Wohnzimmer",
    "arbeitszimmer": "Arbeitszimmer",
    "kueche": "Küche",
    "bad": "Bad",
    "schlafzimmer": "Schlafzimmer",
}


class Register:
    def __init__(self, einst: Einstellungen, register_datei: Path = STATIC / "register.json"):
        self.einst = einst
        daten = json.loads(register_datei.read_text(encoding="utf-8"))
        self.kassetten: dict[str, dict] = daten["kassetten"]
        self.objekte: dict[str, dict] = daten["objekte"]
        self._skill_cache: dict[str, tuple[float, Path | None]] = {}

    # ------------------------------------------------------------------ Skills
    def skill_finden(self, name: str) -> Path | None:
        """Sucht die SKILL.md eines Skills: erst lokal.json, dann ~/.claude/skills, dann Plugins."""
        jetzt = time.time()
        if name in self._skill_cache and jetzt - self._skill_cache[name][0] < 30:
            return self._skill_cache[name][1]
        treffer: Path | None = None
        explizit = self.einst.skills.get(name)
        if explizit:
            p = Path(explizit).expanduser()
            if p.is_dir():
                p = p / "SKILL.md"
            if p.is_file():
                treffer = p
        if treffer is None:
            basis = claude_konfig_ordner()
            kandidaten = [basis / "skills" / name / "SKILL.md"]
            plugins = basis / "plugins"
            if plugins.is_dir():
                kandidaten += list(plugins.glob(f"**/skills/{name}/SKILL.md"))
            vorhanden = [k for k in kandidaten if k.is_file()]
            if vorhanden:
                treffer = max(vorhanden, key=lambda k: k.stat().st_mtime)
        self._skill_cache[name] = (jetzt, treffer)
        return treffer

    # --------------------------------------------------------------- Kassetten
    def kassette(self, kassette_id: str | None, eigene: dict | None = None) -> dict | None:
        if eigene:
            return {
                "titel": str(eigene.get("titel") or "Eigene Kassette")[:80],
                "art": "skill" if eigene.get("skill") else "eigene",
                "skill": (eigene.get("skill") or "").strip() or None,
                "anweisungen": str(eigene.get("anweisungen") or "")[:20000],
                "werkzeuge": ["Read", "Glob", "Grep", "WebSearch", "WebFetch", "Skill"],
                "beschreibung": str(eigene.get("beschreibung") or ""),
            }
        if kassette_id is None:
            return None
        return self.kassetten.get(kassette_id)

    def verfuegbarkeit(self) -> dict[str, dict]:
        """Für /api/status: welche Kassetten bereit sind (ohne Inhalte, ohne volle Pfade)."""
        aus = {}
        for kid, k in self.kassetten.items():
            if k.get("art") == "skill":
                pfad = self.skill_finden(k["skill"])
                aus[kid] = {
                    "bereit": True,
                    "skill_gefunden": pfad is not None,
                    "hinweis": None if pfad else (
                        "SKILL.md nicht gefunden. Claude Code nutzt den Skill trotzdem, falls er dort als Plugin "
                        "installiert ist; sonst den Pfad in lokal.json unter \"skills\" eintragen."),
                }
            else:
                aus[kid] = {"bereit": True, "skill_gefunden": None, "hinweis": None}
        return aus

    # ------------------------------------------------------------ Systemprompt
    def systemprompt(self, objekt_id: str, kassette_id: str | None, eigene: dict | None = None):
        """Baut den Zusatz-Systemprompt. Gibt (text, zusatz_ordner, werkzeuge) zurück."""
        objekt = self.objekte.get(objekt_id, {"titel": objekt_id, "raum": "", "grundverhalten": ""})
        teile = [RAHMEN.format(objekt=objekt.get("titel", objekt_id),
                               raum=RAUMNAMEN.get(objekt.get("raum", ""), objekt.get("raum", "")))]
        zusatz_ordner: list[str] = []
        kassette = self.kassette(kassette_id, eigene)

        if kassette is None:
            teile.append("## Offener Slot\nIn diesem Gegenstand steckt noch keine Kassette. Dein Grundverhalten: "
                         + (objekt.get("grundverhalten") or "hilfsbereit und knapp."))
            return "\n".join(teile), zusatz_ordner, ["Read", "WebSearch"]

        teile.append(f"## Eingelegte Kassette: {kassette['titel']}")
        art = kassette.get("art")
        if art == "skill" and kassette.get("skill"):
            name = kassette["skill"]
            pfad = self.skill_finden(name)
            if pfad is not None:
                inhalt = pfad.read_text(encoding="utf-8", errors="replace")
                zusatz_ordner.append(str(pfad.parent))
                teile.append(
                    f"Folge den Anweisungen des Skills „{name}“. Sein Inhalt steht unten, du musst ihn nicht "
                    f"zusätzlich laden. Weitere Dateien des Skills liegen im Ordner `{pfad.parent}` und dürfen "
                    f"mit dem Read-Werkzeug gelesen werden.\n\n<skill name=\"{name}\">\n{inhalt}\n</skill>")
            else:
                teile.append(
                    f"Nutze den Skill „{name}“ über das Skill-Werkzeug, falls er in dieser Claude-Code-Installation "
                    f"verfügbar ist. Wenn nicht, sag das in einem Satz und hilf im Rahmen dieser Beschreibung: "
                    f"{kassette.get('beschreibung', '')}")
            if kassette.get("anweisungen"):
                teile.append(kassette["anweisungen"])
        elif art == "eingebaut":
            prompt_datei = STATIC / kassette["prompt"]
            teile.append(prompt_datei.read_text(encoding="utf-8"))
        else:  # eigene Kassette aus der Leerkassette
            teile.append(kassette.get("anweisungen") or kassette.get("beschreibung") or "")

        werkzeuge = list(kassette.get("werkzeuge", []))
        return "\n\n".join(teile), zusatz_ordner, werkzeuge
