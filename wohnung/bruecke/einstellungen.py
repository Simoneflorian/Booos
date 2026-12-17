"""Pfade und lokale Einstellungen der Orangerie.

Öffentliches (im Repo): static/register.json, static/kassetten/*.md
Privates (nie im Repo):  wohnung/lokal.json und der Arbeitsordner (Standard: ~/.orangerie)
"""
from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from pathlib import Path

WOHNUNG = Path(__file__).resolve().parent.parent
REPO = WOHNUNG.parent
STATIC = WOHNUNG / "static"
LOKAL_DATEI = WOHNUNG / "lokal.json"


def claude_konfig_ordner() -> Path:
    """Ordner, in dem Claude Code Skills und Plugins ablegt (respektiert CLAUDE_CONFIG_DIR)."""
    env = os.environ.get("CLAUDE_CONFIG_DIR")
    return Path(env).expanduser() if env else Path.home() / ".claude"


@dataclass
class Einstellungen:
    port: int = 8770
    claude_pfad: str | None = None
    arbeitsordner: Path = field(default_factory=lambda: Path.home() / ".orangerie" / "arbeitsordner")
    # Skill-Name -> Pfad zur SKILL.md, falls die automatische Suche ihn nicht findet
    skills: dict[str, str] = field(default_factory=dict)
    # Kassetten-ID -> Zusatzeinstellungen: modell, effort, werkzeuge_extra, verboten
    kassetten: dict[str, dict] = field(default_factory=dict)
    # Wie Claude Code mit Werkzeugen umgeht, die nicht freigegeben sind (dontAsk = still ablehnen)
    berechtigungsmodus: str | None = "dontAsk"
    # Werkzeuge, die im Spiel grundsätzlich gesperrt sind (kann pro Kassette überschrieben werden)
    verboten: list[str] = field(default_factory=lambda: ["Bash", "Edit", "Write", "NotebookEdit"])
    max_minuten: int = 20

    @classmethod
    def laden(cls, pfad: Path = LOKAL_DATEI) -> "Einstellungen":
        einst = cls()
        if pfad.is_file():
            daten = json.loads(pfad.read_text(encoding="utf-8"))
            for schluessel, wert in daten.items():
                if schluessel.startswith("_") or not hasattr(einst, schluessel):
                    continue
                if schluessel == "arbeitsordner" and wert:
                    wert = Path(wert).expanduser()
                setattr(einst, schluessel, wert)
        einst.arbeitsordner = Path(einst.arbeitsordner).expanduser()
        return einst

    def kassette(self, kassette_id: str) -> dict:
        return dict(self.kassetten.get(kassette_id, {}))
