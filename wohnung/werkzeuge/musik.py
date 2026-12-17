#!/usr/bin/env python3
"""Komponiert und synthetisiert den Soundtrack der Orangerie.

Sechs eigene Stücke im Geist der Professor-Layton-Musik (Pariser Akkordeon,
Walzer, Pizzicato, rätselhaftes Moll), dazu eine Prise 70er-Jahre
(Vibraphon, E-Piano, String-Machine, Bandmaschine), damit es zur Wohnung
passt. Melodien und Sätze sind neu geschrieben, nichts ist abgeschrieben.

Aufruf:   python werkzeuge/musik.py              # alle Stücke -> static/musik/*.mp3
          python werkzeuge/musik.py raetsel      # nur Stücke, deren Kennung passt
          python werkzeuge/musik.py raetsel --wav  # zusätzlich WAV (zum Prüfen)
Benötigt: numpy, scipy und das Programm ffmpeg (für MP3).
"""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np

from musik_instrumente import SR, Stueck, mischen

ZIEL = Path(__file__).resolve().parent.parent / "static" / "musik"
STUECKE = {}


def stueck(kennung, titel, beschreibung, **mischung):
    def deko(fn):
        STUECKE[kennung] = dict(fn=fn, titel=titel, beschreibung=beschreibung, mischung=mischung)
        return fn
    return deko


# ==========================================================================
# 1  Rätselstunde – d-Moll, 4/4, leicht geswingt: das Rätsel-Thema
# ==========================================================================

@stueck("raetselstunde", "Rätselstunde", "Akkordeon, Pizzicato und tickende Holzblöcke – zum Grübeln.",
        hall_rt=1.6)
def raetselstunde():
    s = Stueck("Rätselstunde", bpm=108, takt=4, swing=0.56, tonleiter=[2, 4, 5, 7, 9, 10, 1, 0], seed=11)
    A = [
        "Dm | Dm/C | Bb6 | A7 | Gm | Dm/A | E7 A7 | Dm",
    ]
    B = "Fmaj7 | Dm7 | Gm7 | C7 | Am7 D7 | Gm7 C7 | Bbmaj7 | A7"
    s.akkorde(1, "Dm | A7")
    s.akkorde(3, A[0])
    s.akkorde(11, A[0])
    s.akkorde(19, B)
    s.akkorde(27, B)
    s.akkorde(35, A[0])
    s.akkorde(43, "Dm | Dm")

    melodie_a = ("r:.5 A4:.5! D5! E5 ^F5:1 E5:.5 D5 | C#5:.5 D5 E5:1 A4:2 | "
                 "r:.5 Bb4:.5 D5 F5 (G#5)A5:1.5 G5:.5 | F5:.5 E5 C#5 E5 A4:2 | "
                 "r:.5 D5:.5! G5! A5 ^Bb5:1 A5:.5 G5 | F5:.5 E5 F5 A5 D5:2 | "
                 "G#4:.5 B4 D5 F5 E5 G5 C#5 Bb4 |")
    schluss_a1 = "D5:1.5 r:.5 A4:.5! r:.5 D4:.5! r:.5"
    schluss_a2 = "D5:2 r:2"

    # Einleitung: Holzblock-Uhr, Bass, Celesta
    s.rhythmus(1, 2, "schlagwerk", [(0, "holz", 0.5), (1, "holz2", 0.35), (2, "holz", 0.45), (3, "holz2", 0.35)])
    s.melodie("celesta", 1, "r:2 A5:.5 D6 F6:1 | r:2 E6:.5 C#6 A5:1", dyn="mp")

    # A: Akkordeon allein mit Pizzicato-Bass
    s.melodie("akkordeon", 3, melodie_a + " " + schluss_a1, dyn="mf")
    s.rhythmus(3, 10, "schlagwerk", [(0, "holz", 0.28), (2, "holz2", 0.22), (1, "besen", 0.25), (3, "besen", 0.25)])

    # A': mit Celesta-Gegenstimme und Pizzicato-Tupfern
    s.melodie("akkordeon", 11, melodie_a.replace("G#4:.5 B4 D5 F5 E5 G5 C#5 Bb4", "G#4:.5 B4 D5 E5 F5 E5 D5 C#5")
              + " " + schluss_a2, dyn="mf")
    s.melodie("celesta", 11, "r:2 D6:.5 F6 A6:1 | r:2 G6:.5 F6 E6:1 | r:2 F6:.5 D6 Bb5:1 | r:2 E6:.5 C#6 A5:1 | "
                             "r:2 Bb5:.5 D6 G6:1 | r:2 A6:.5 F6 D6:1 | r:4 | r:2 A5:.5 D6 F6:1", dyn="mp")
    s.anschlag(11, 18, "pizz", schlaege=(1, 3), lage_=(57, 72), v=0.5, dauer=0.3)
    s.rhythmus(11, 18, "schlagwerk", [(1, "besen", 0.3), (3, "besen", 0.3), (0, "wisch", 0.18), (2, "wisch", 0.18)])

    # B: Vibraphon singt, Streicher legen einen Teppich
    melodie_b = ("A5:1.5 G5:.5 F5:1 E5:1 | D5:1.5 E5:.5 F5:1 A5:1 | Bb5:1.5 A5:.5 G5:1 F5:1 | E5:1.5 F5:.5 G5:1 Bb4:1 | "
                 "A4:1 C5:1 F#5:1 E5:.5 D5:.5 | G5:1.5 F5:.5 E5:1 Bb4:1 | A4:.5 Bb4 D5 F5 A5:1 G5:1 | F5:.5 E5 G5 F5 E5:1 C#5:1")
    s.melodie("vibraphon", 19, melodie_b, dyn="mf")
    s.flaeche(19, 26, "streicher", lage_=(53, 70), v=0.32)
    s.rhythmus(19, 26, "schlagwerk", [(1, "besen", 0.22), (3, "besen", 0.22), (0, "wisch", 0.15), (2, "wisch", 0.15)])

    # B': Akkordeon übernimmt, zweite Stimme in Terzen
    melodie_b2 = ("A5:1.5 G5:.5 F5:1 E5:1 | D5:1.5 E5:.5 F5:1 A5:1 | ^Bb5:1.5 A5:.5 G5:1 F5:1 | E5:1 G5:1 Bb5:1 Db6:1 | "
                  "C6:1 A5:1 F#5:1 E5:.5 D5:.5 | G5:1.5 F5:.5 E5:1 Bb4:1 | A4:.5 Bb4 D5 F5 A5:1 C6:1 | Bb5:.5 A5 G5 F5 E5:1 C#5:1")
    ev = s.melodie("akkordeon", 27, melodie_b2, dyn="mf")
    s.terzen("akkordeon2", ev)
    s.zerlegt(27, 34, "pizz", muster=(0, 1, 2, 1), schritt=1.0, lage_=(57, 74), bass=False, v=0.42, pedal=False)
    s.flaeche(27, 34, "streicher", lage_=(53, 70), v=0.26)
    s.rhythmus(27, 34, "schlagwerk", [(1, "besen", 0.28), (3, "besen", 0.28), (0, "wisch", 0.16), (2, "wisch", 0.16)])

    # A'': Akkordeon in Oktaven, alles zusammen
    s.melodie("akk_oktav", 35, melodie_a + " " + schluss_a2, dyn="f")
    s.anschlag(35, 42, "pizz", schlaege=(1, 3), lage_=(57, 72), v=0.55, dauer=0.3)
    s.melodie("celesta", 35, "r:4 | r:4 | r:2 F6:.5 D6 Bb5:1 | r:2 E6:.5 C#6 A5:1 | r:4 | r:2 A6:.5 F6 D6:1 | r:4 | r:4", dyn="mp")
    s.rhythmus(35, 42, "schlagwerk", [(0, "holz", 0.25), (2, "holz2", 0.2), (1, "besen", 0.32), (3, "besen", 0.32)])

    # Bass durchgehend, Schluss
    s.laufbass(1, 42, "kontrabass", v=0.62)
    s.melodie("akkordeon", 43, "D5:.5! A4! F4! A4! D5:1! r:1 | [D4,A4,D5]:1! r:3", dyn="mf")
    s.melodie("kontrabass", 43, "D3:1! r:1 A2:1! r:1 | D2:1! r:3", dyn="mf")
    s.melodie("celesta", 44, "r:1 D6:.5 A6:2.5", dyn="p")
    s.rhythmus(43, 43, "schlagwerk", [(0, "holz", 0.3), (2, "holz2", 0.25)])
    s.tempo(s.takt_beat(42) + 2, s.takt_beat(44) + 1, 84)
    return s


# ==========================================================================
# 2  Walzer der Kürbislaternen – F-Dur, 3/4: das Stadt-Thema
# ==========================================================================

@stueck("kuerbiswalzer", "Walzer der Kürbislaternen", "Musette-Walzer mit Tuba, Geige und Glockenspiel.",
        hall_rt=1.7)
def kuerbiswalzer():
    s = Stueck("Walzer der Kürbislaternen", bpm=156, takt=3, swing=0.5, tonleiter=[5, 7, 9, 10, 0, 2, 4], seed=22)
    A = "F | F | C7 | C7 | C7 | C7 | F | F | F | F7 | Bb | Bbm6 | F/C | D7 | G7:2 C7:1 | F"
    B = "Dm | A7/C# | Dm/C | G/B | Gm/Bb | A7 | Dm | A7 | Dm | A7/C# | Dm/C | Bb | Gm6 | A7 | Dm:2 A7:1 | Dm:2 C7:1"
    s.akkorde(1, "F | F | C7 | C7")
    s.akkorde(5, A)
    s.akkorde(21, A)
    s.akkorde(37, B)
    s.akkorde(53, A)
    s.akkorde(69, "F | Bb/F | F/C:2 C7:1 | F")

    melodie_a = ("A4:1 C5:.5 F5:.5 A5:1 | G5:.5 A5:.5 F5:2 | E5:1 G5:.5 Bb5:.5 C6:1 | Bb5:.5 A5:.5 ^G5:2 | "
                 "E5:.5 F5:.5 G5:1 Bb5:1 | A5:.5 G5:.5 C5:2 | F5:1 A5:.5 G5:.5 F5:1 | C5:3t | "
                 "A4:1 C5:.5 F5:.5 A5:1 | C6:.5 Bb5:.5 A5:1 Eb5:1 | D5:1 F5:.5 Bb5:.5 D6:1 | Db6:.5 C6:.5 Bb5:1 G5:1 | "
                 "(Bb5)A5:1.5 G5:.5 F5:1 | F#5:.5 A5:.5 D6:1 C6:1 | B5:.5 A5:.5 G5:1 E5:1 | F5:2 r:1")
    geige_a = ("C5:3 | A4:1.5 Bb4:.5 C5:1 | Bb4:3 | G4:1.5 A4:.5 Bb4:1 | C5:3 | Bb4:1.5 A4:.5 G4:1 | A4:3 | "
               "G4:1 A4:1 Bb4:1 | C5:3 | Eb5:3 | D5:3 | Db5:3 | C5:3 | C5:1.5 D5:.5 F#5:1 | F5:2 E5:1 | F5:2 r:1")
    melodie_b = ("D6:2 A5:1 | C#6:.5 D6:.5 E6:1 A5:1 | C6:1.5 Bb5:.5 A5:1 | B5:.5 C6:.5 D6:1 G5:1 | "
                 "Bb5:1.5 A5:.5 G5:1 | G5:.5 F5:.5 E5:1 C#5:1 | D5:1 F5:1 A5:1 | E5:3t | "
                 "D6:2 A5:1 | C#6:.5 D6:.5 E6:1 G6:1 | F6:1.5 E6:.5 D6:1 | D6:.5 C6:.5 Bb5:1 F5:1 | "
                 "E5:1 G5:1 Bb5:1 | A5:1 G5:.5 E5:.5 C#5:1 | D5:1.5 E5:.5 C#5:1 | D5:2 C5:1")

    # Einleitung: Hm-ta-ta und ein Glockenspiel-Ruf
    s.walzer(1, 4, bass="tuba", akk="akk_links", v=0.5)
    s.melodie("glockenspiel", 1, "C6:1 A5 F5 | G5:3 | E6:1 C6 Bb5 | G5:3", dyn="mp")
    s.rhythmus(1, 1, "schlagwerk", [(0, "triangel", 0.35)])

    # A: Akkordeon
    s.melodie("akkordeon", 5, melodie_a, dyn="mf")
    s.walzer(5, 20, bass="tuba", akk="akk_links", v=0.52)
    s.rhythmus(5, 20, "schlagwerk", [(1, "besen", 0.22), (2, "besen", 0.18)])

    # A mit Geigen-Gegenstimme
    s.melodie("akkordeon", 21, melodie_a, dyn="mf")
    s.melodie("geige", 21, geige_a.replace("C5:3 | A4", "C5:3_ | A4"), dyn="mp", legato=1.0)
    s.walzer(21, 36, bass="tuba", akk="akk_links", v=0.52)
    s.rhythmus(21, 36, "schlagwerk", [(1, "besen", 0.22), (2, "besen", 0.18)])
    for t in (21, 29):
        s.rhythmus(t, t, "schlagwerk", [(0, "triangel", 0.3)])

    # B: d-Moll, leiser – Pizzicato und Streicher statt Tuba
    s.melodie("akkordeon", 37, melodie_b, dyn="mp")
    s.walzer(37, 52, bass="kontrabass", akk="pizz", akk_lage=(57, 72), v=0.5)
    s.flaeche(37, 52, "streicher", lage_=(50, 67), v=0.3)
    s.rhythmus(37, 52, "schlagwerk", [(1, "besen", 0.18), (2, "besen", 0.15)])

    # A ganz: Akkordeon in Oktaven, Glockenspiel funkelt mit, Tamburin
    ev = s.melodie("akk_oktav", 53, melodie_a, dyn="f")
    s.oktave("glockenspiel", [e for e in ev if e.beat < s.takt_beat(61)], 12, v_faktor=0.55)
    s.melodie("geige", 53, geige_a, dyn="mf", legato=1.0)
    s.walzer(53, 68, bass="tuba", akk="akk_links", v=0.58)
    s.rhythmus(53, 68, "schlagwerk", [(1, "tamburin", 0.3), (2, "tamburin", 0.25)])

    # Schluss mit Verlangsamen
    s.melodie("akkordeon", 69, "A5:3 | Bb5:1.5 A5:.5 G5:1 | A5:1 G5:1 E5:1 | [A4,C5,F5]:1 r:2", dyn="mf")
    s.walzer(69, 71, bass="tuba", akk="akk_links", v=0.55)
    s.melodie("tuba", 72, "F2:1 r:2", dyn="mf")
    s.melodie("glockenspiel", 72, "r:1 C6:.5 F6:1.5", dyn="mp")
    s.rhythmus(72, 72, "schlagwerk", [(0, "triangel", 0.4)])
    s.tempo(s.takt_beat(70), s.takt_beat(72) + 1, 118)
    return s


# ==========================================================================
# 3  Nebel über dem Kanal – e-Moll, langsam: Erinnerung, Klavier und Geige
# ==========================================================================

@stueck("nebelkanal", "Nebel über dem Kanal", "Langsames Klavier, eine Geige, später das Akkordeon.",
        hall_rt=2.2, wow=0.0008)
def nebelkanal():
    s = Stueck("Nebel über dem Kanal", bpm=69, takt=4, swing=0.5, tonleiter=[4, 6, 7, 9, 11, 0, 2, 3], seed=33)
    A = "Em | Em/D | Cmaj7 | B7 | Am | Em/G | F#m7b5 B7 | Em"
    B = "Cmaj7 | D | Bm7 | Em | Am7 | D7 | Gmaj7 | B7"
    s.akkorde(1, "Em | Cmaj7")
    s.akkorde(3, A)
    s.akkorde(11, B)
    s.akkorde(19, A)
    s.akkorde(27, "Cmaj7 | B7 | Emadd9")

    melodie_a = ("B4:1.5 E5:.5 G5:1 F#5:1 | F#5:1.5 E5:.5 D5:2 | E5:1.5 G5:.5 B5:1 A5:.5 G5:.5 | F#5:2.5 D#5:.5 B4:1 | "
                 "C5:1.5 E5:.5 A5:1 G5:.5 F#5:.5 | G5:1.5 F#5:.5 E5:1 B4:1 | A4:1 C5:1 D#5:1 F#5:1 | E5:4")
    melodie_b = ("E5:1 G5:1 B5:1.5 C6:.5 | A5:3 F#5:1 | D5:1 F#5:1 A5:1.5 B5:.5 | G5:3 E5:1 | "
                 "C5:1 E5:1 G5:1.5 A5:.5 | F#5:2 C6:1 A5:1 | B5:2 F#5:1 D5:1 | F#5:2 D#5:2")
    gegen = "G4:4 | A4:2 B4:2 | C5:2 B4:2 | A4:2 F#4:2 | E4:2 A4:2 | B4:4 | C5:2 B4:2 | G4:4"

    # Klavier zieht durch das ganze Stück
    s.zerlegt(1, 2, "klavier", muster=(0, 1, 2, 3, 2, 1, 2, 1), schritt=0.5, lage_=(52, 74), v=0.38)
    s.zerlegt(3, 10, "klavier", muster=(0, 1, 2, 3, 2, 1, 2, 1), schritt=0.5, lage_=(52, 74), v=0.36)
    s.zerlegt(11, 18, "klavier", muster=(0, 2, 1, 3, 1, 2, 0, 2), schritt=0.5, lage_=(52, 76), v=0.36)
    s.zerlegt(19, 29, "klavier", muster=(0, 1, 2, 3, 2, 1, 2, 1), schritt=0.5, lage_=(52, 74), v=0.34)

    # A: Geige allein
    s.melodie("geige", 3, melodie_a.replace("G5:1 F#5:1 |", "G5:1_ F#5:1_ |").replace("B5:1 A5", "B5:1_ A5"),
              dyn="mf", legato=1.0)
    # B: Geige höher, Streicher legen sich darunter
    s.melodie("geige", 11, melodie_b.replace("A5:3", "A5:3_").replace("C6:1 A5:1", "C6:1_ A5:1_"),
              dyn="mf", legato=1.0)
    s.flaeche(11, 18, "streicher", lage_=(52, 69), v=0.34)
    s.melodie("celesta", 17, "r:2 B6:1 F#6:1 | r:2 D#6:1 B5:1", dyn="p")
    # A': Akkordeon singt, Geige darunter
    s.melodie("akkordeon", 19, melodie_a, dyn="mp")
    s.melodie("geige", 19, gegen, dyn="p", legato=1.0)
    s.flaeche(19, 26, "streicher", lage_=(50, 66), v=0.24)
    # Schluss
    s.melodie("geige", 27, "G5:4_ | F#5:4_ | E5:4", dyn="mp", legato=1.0)
    s.melodie("akkordeon", 27, "[E4,G4]:4 | [D#4,F#4,A4]:4 | [E4,G4,B4]:4", dyn="pp")
    s.melodie("celesta", 29, "r:2 F#6:1 B6:1", dyn="pp")
    s.tempo(s.takt_beat(27), s.takt_beat(29) + 2, 52)
    return s


# ==========================================================================
# 4  Die Spur führt in den Keller – a-Moll, 4/4: Ermittlung, Habanera
# ==========================================================================

@stueck("spurkeller", "Die Spur führt in den Keller", "Schleichende Klarinette, Pizzicato und ein Tango-Akkordeon.",
        hall_rt=1.5)
def spurkeller():
    s = Stueck("Die Spur führt in den Keller", bpm=120, takt=4, swing=0.5, tonleiter=[9, 11, 0, 2, 4, 5, 7, 8], seed=44)
    A = "Am | Am/G# | Am/G | D/F# | F | E7 | Am | E7"
    B = "Dm | Dm | Am | Am | Bb7 | A7 | Dm | E7"
    s.akkorde(1, "Am | Am/G# | Am/G | D/F#")
    s.akkorde(5, A)
    s.akkorde(13, A)
    s.akkorde(21, B)
    s.akkorde(29, B)
    s.akkorde(37, "Am | Am/G# | Am/G | D/F# | F | E7 | Am | Am")
    s.akkorde(45, "Am | Am")

    melodie_a = ("r:.5 E5:.5! A5! E5! C5! E5! A4:1! | r:.5 E5:.5! G#5! E5! B4! E5! G#4:1! | "
                 "r:.5 E5:.5! G5! E5! C5! E5! A4:1! | r:.5 D5:.5! F#5! D5! A4! D5! F#4:1! | "
                 "F4:.5 A4 C5 F5 E5:1 D5:.5 C5 | B4:.5 D5 G#5 F5 E5:2 | A5:.5! r:.5 E5:.5! r:.5 C5:.5! B4! A4:1! | ")
    schluss_a = "G#4:.5 B4 D5 E5 F5 E5 D5 B4"
    melodie_b = ("D5:1.5 E5:.5 F5:1 A5:1 | G#5:.5 A5 Bb5 A5 F5:2 | E5:1.5 F5:.5 E5:1 C5:1 | B4:.5 C5 D5 C5 A4:2 | "
                 "Ab4:1 D5:1 F5:1 Ab5:1 | G5:.5 F5 E5 C#5 A4:2 | D5:1 F5:.5 A5 D6:1 C6:.5 A5 | B5:.5 G#5 E5 D5 B4:1 E4:1")
    pizz_figur = (0, 2, 1, 2, 0, 2, 1, 2)

    # Einleitung: Pizzicato schleicht, Bass im Habanera-Schritt, Kastagnetten
    s.zerlegt(1, 4, "pizz", muster=pizz_figur, schritt=0.5, lage_=(57, 72), bass=False, v=0.42, pedal=False)
    s.habanera(1, 4, "kontrabass", v=0.6)
    s.rhythmus(1, 4, "schlagwerk", [(0, "kastagnetten", 0.35), (0.75, "kastagnetten", 0.25), (1, "holz", 0.3), (3, "holz2", 0.28)])

    # A: Klarinette, dazu Fagott-Tupfer
    s.melodie("klarinette", 5, melodie_a + schluss_a, dyn="mf")
    s.zerlegt(5, 12, "pizz", muster=pizz_figur, schritt=0.5, lage_=(57, 72), bass=False, v=0.38, pedal=False)
    s.habanera(5, 12, "kontrabass", v=0.58)
    s.bassmuster(5, 12, "fagott", [(0, "grund", 0.4), (2, "quinte", 0.4)], lage_=(43, 58), v=0.45)
    s.rhythmus(5, 12, "schlagwerk", [(1, "besen", 0.3), (3, "besen", 0.3), (0, "kastagnetten", 0.25)])

    # A noch einmal, Akkordeon setzt Akzente, Vibraphon antwortet
    s.melodie("klarinette", 13, melodie_a + schluss_a, dyn="mf")
    s.anschlag(13, 20, "akk_links", schlaege=(0.5, 2.5), lage_=(55, 69), v=0.5, dauer=0.22)
    s.zerlegt(13, 20, "pizz", muster=pizz_figur, schritt=0.5, lage_=(57, 72), bass=False, v=0.36, pedal=False)
    s.habanera(13, 20, "kontrabass", v=0.58)
    s.melodie("vibraphon", 15, "r:2 A5:.5 C6 E6:1 | r:4 | r:4 | r:4 | r:2 E6:.5 B5 G#5:1", dyn="mp")
    s.rhythmus(13, 20, "schlagwerk", [(1, "besen", 0.32), (3, "besen", 0.32), (0, "kastagnetten", 0.25), (3.5, "tamburin", 0.2)])

    # B: Tango-Akkordeon, Geige eine Oktave tiefer beim zweiten Mal
    s.melodie("akk_trocken", 21, melodie_b, dyn="mf")
    ev = s.melodie("akk_trocken", 29, melodie_b, dyn="f")
    s.oktave("geige", ev, -12, v_faktor=0.75)
    s.habanera(21, 36, "kontrabass", v=0.62)
    s.anschlag(21, 36, "pizz", schlaege=(1, 3), lage_=(57, 72), v=0.45, dauer=0.25)
    s.rhythmus(21, 36, "schlagwerk", [(0, "kastagnetten", 0.3), (0.75, "kastagnetten", 0.2), (1, "besen", 0.3), (3, "besen", 0.3)])

    # A'': Klarinette mit Akkordeon eine Oktave höher
    ev = s.melodie("klarinette", 37, melodie_a + "A4:.5! r:.5 E4:.5! r:.5 A4:1! r:1", dyn="f")
    s.oktave("akkordeon", ev, 12, v_faktor=0.6)
    s.zerlegt(37, 44, "pizz", muster=pizz_figur, schritt=0.5, lage_=(57, 72), bass=False, v=0.4, pedal=False)
    s.laufbass(37, 44, "kontrabass", v=0.6)
    s.rhythmus(37, 44, "schlagwerk", [(1, "besen", 0.32), (3, "besen", 0.32), (0, "holz", 0.25), (2, "holz2", 0.22)])

    # Schluss: nur noch Schritte im Dunkeln
    s.melodie("pizz", 45, "A4:.5! r:.5 E4:.5! r:.5 C5:.5! r:.5 A4:.5! r:.5 | [A3,E4,A4]:1! r:3", dyn="mp")
    s.melodie("kontrabass", 45, "A2:1! r:1 E2:1! r:1 | A1:1! r:3", dyn="mf")
    s.melodie("klarinette", 46, "r:1.5 E5:.5! A5:1! r:1", dyn="mp")
    s.rhythmus(45, 45, "schlagwerk", [(0, "holz", 0.3), (2, "holz2", 0.3)])
    s.tempo(s.takt_beat(45) + 2, s.takt_beat(46) + 3, 100)
    return s


# ==========================================================================
# 5  Café Safran – G-Dur, schneller Musette-Walzer
# ==========================================================================

@stueck("cafesafran", "Café Safran", "Schneller Musette-Walzer mit Gitarre und Kontrabass.", hall_rt=1.4)
def cafesafran():
    s = Stueck("Café Safran", bpm=184, takt=3, swing=0.5, tonleiter=[7, 9, 11, 0, 2, 4, 6], seed=55)
    A = "G | G | D7 | D7 | D7 | D7 | G | G | G | G7 | C | Cm | G/D | E7 | A7:2 D7:1 | G"
    B = "C | C | G7 | G7 | G7 | G7 | C | C | C | C7 | F | Fm | C/G | A7 | D7:2 G7:1 | C:2 D7:1"
    s.akkorde(1, "G | G | D7 | D7")
    s.akkorde(5, A)
    s.akkorde(21, A)
    s.akkorde(37, B)
    s.akkorde(53, A)
    s.akkorde(69, "G | E7 | A7:2 D7:1 | G")

    melodie_a = ("D5:.5 E5 D5 B4 G4:1 | B4:.5 D5 G5:2 | F#5:.5 G5 F#5 E5 D5 C5 | A4:1 C5 F#5 | "
                 "A5:.5 G5 F#5 E5 D5 C5 | B4:.5 C5 A4:2 | B4:.5 D5 G5 B5 D6:1 | D6:2 r:1 | "
                 "D5:.5 E5 D5 B4 G4:1 | F5:.5 E5 D5 B4 G5:1 | E5:.5 F5 E5 C5 G5:1 | Eb5:.5 F5 Eb5 C5 G5:1 | "
                 "D5:1.5 E5:.5 D5:1 | G#4:.5 B4 D5 E5 G#5:1 | A5:.5 G5 E5 C#5 F#5 C5 | G5:2 r:1")
    melodie_b = ("E5:1.5 G5:.5 C6:1 | B5:.5 C6 G5:2 | F5:1.5 G5:.5 B5:1 | A5:.5 B5 F5:2 | "
                 "D5:.5 E5 F5 G5 A5 B5 | C6:.5 B5 G5:2 | E5:.5 G5 C6 E6 D6 C6 | G5:3t | "
                 "E5:1.5 G5:.5 C6:1 | Bb5:.5 C6 G5 E5 Bb4:1 | A4:.5 C5 F5 A5 C6:1 | Ab5:.5 C6 Ab5 F5 C5:1 | "
                 "E5:1.5 D5:.5 C5:1 | C#5:.5 E5 G5 A5 C#6:1 | D6:.5 C6 A5 F#5 F5 B4 | C5:1.5 D5:.5 C5 A4")

    def begleitung(von, bis, v=0.5):
        s.walzer(von, bis, bass="kontrabass", akk="gitarre", akk_lage=(52, 66), v=v, staccato=0.16)
        s.rhythmus(von, bis, "schlagwerk", [(1, "besen", 0.2), (2, "besen", 0.17)])

    # Einleitung: Lauf des Akkordeons über Pompe-Gitarre
    s.melodie("akkordeon", 1, "r:2 D5:.5 E5 | F#5:.5 G5 A5 B5 C6 D6 | C6:1.5 A5:.5 F#5:1 | D5:2 r:1", dyn="mf")
    begleitung(1, 4, 0.48)
    # A
    s.melodie("akkordeon", 5, melodie_a.replace("G5:2 r:1", "^G5:2 r:1"), dyn="mf")
    begleitung(5, 20)
    # A mit Terzen
    ev = s.melodie("akkordeon", 21, melodie_a, dyn="mf")
    s.terzen("akkordeon2", ev)
    begleitung(21, 36)
    # B: C-Dur-Trio, Geige im Pizzicato als Farbtupfer
    s.melodie("akkordeon", 37, melodie_b, dyn="mf")
    begleitung(37, 52, 0.48)
    s.melodie("pizz", 37, "r:3 | r:1 E6:1 G6:1 | r:3 | r:1 B5:1 D6:1 | r:3 | r:1 F6:1 D6:1 | r:3 | r:3 | "
                           "r:3 | r:1 G6:1 E6:1 | r:3 | r:1 Ab6:1 F6:1 | r:3 | r:1 G6:1 E6:1 | r:3 | r:3", dyn="mp")
    # A ganz: Oktaven und Geige
    ev = s.melodie("akk_oktav", 53, melodie_a, dyn="f")
    s.melodie("geige", 53, "B4:3 | G4:3 | A4:3 | C5:3 | C5:3 | F#4:3 | G4:3 | B4:3 | "
                           "B4:3 | B4:3 | C5:3 | C5:3 | B4:3 | B4:3 | C#5:1.5 C5:1.5 | B4:2 r:1", dyn="mp", legato=1.0)
    begleitung(53, 68, 0.55)
    s.rhythmus(53, 68, "schlagwerk", [(1, "tamburin", 0.2), (2, "tamburin", 0.16)])
    # Schluss
    s.melodie("akkordeon", 69, "D6:1 B5:1 G5:1 | G#5:1 B5:1 E6:1 | C#6:.5 A5 E5 G5 F#5 C6 | B5:1 [D5,G5]:1! r:1", dyn="f")
    begleitung(69, 71, 0.55)
    s.melodie("kontrabass", 72, "G2:1 D2:1! r:1", dyn="mf")
    s.melodie("gitarre", 72, "[G3,B3,D4,G4]:1 [G3,B3,D4,G4]:1! r:1", dyn="mf")
    s.tempo(s.takt_beat(71), s.takt_beat(72) + 2, 150)
    return s


# ==========================================================================
# 6  Sternwarte 1973 – D-Dur, 4/4: die 70er-Farbe der Wohnung
# ==========================================================================

@stueck("sternwarte", "Sternwarte 1973", "Vibraphon, E-Piano und String-Machine, dazu das Akkordeon.",
        hall_rt=1.9, wow=0.0013)
def sternwarte():
    s = Stueck("Sternwarte 1973", bpm=90, takt=4, swing=0.5, tonleiter=[2, 4, 6, 7, 9, 11, 1], seed=66)
    A = "Dmaj7 | Bm7 | Gmaj7 | Gm6 | F#m7 | B7b9 | Em7 | A7sus4 A7"
    B = "Bm | Bm/A | G#m7b5 | Gmaj7 | Em7 | F#7 | Bm | A7"
    s.akkorde(1, "Dmaj7 | Bm7 | Gmaj7 | A7sus4 A7")
    s.akkorde(5, A)
    s.akkorde(13, B)
    s.akkorde(21, A)
    s.akkorde(29, B)
    s.akkorde(37, "Gmaj7 | Gm6 | Dmaj7 | Dmaj7")

    melodie_a = ("F#5:1.5 A5:.5 C#6:1 A5:1 | B5:1.5 A5:.5 F#5:2 | G5:1.5 B5:.5 D6:1 F#5:1 | E5:1.5 G5:.5 Bb5:1 E5:1 | "
                 "C#5:1.5 E5:.5 A5:1 G#5:.5 F#5:.5 | D#5:1 C5:1 A5:1 F#5:1 | G5:1.5 F#5:.5 E5:1 B4:1 | D5:1 E5:1 G5:.5 E5:.5 C#5:1")
    melodie_b = ("F#5:1 D5:.5 B4:.5 F#5:1.5 G5:.5 | A5:1 G5:.5 F#5:.5 E5:2 | D5:1 F#5:1 B5:1.5 A5:.5 | G5:1 F#5:.5 E5:.5 D5:2 | "
                 "E5:1.5 G5:.5 B5:1 D6:1 | C#6:1 A#5:1 F#5:1 E5:1 | D5:1.5 C#5:.5 D5:1 F#5:1 | E5:2 G5:1 C#5:1")

    def rhythmusgruppe(von, bis, v=0.5):
        s.anschlag(von, bis, "epiano", schlaege=(0, 1.5, 2.5), lage_=(54, 72), v=v, dauer=0.7, stimmen=4)
        s.bassmuster(von, bis, "kontrabass", [(0, "grund", 1.4), (1.5, "quinte", 0.4), (2, "quinte", 1.4), (3.5, "grund", 0.4)],
                     lage_=(33, 50), v=0.58)
        s.rhythmus(von, bis, "schlagwerk", [(0, "pauke", 0.45), (2, "pauke", 0.35), (0, "rand", 0.3), (1.5, "rand", 0.25),
                                             (3, "rand", 0.3), (0.5, "schuettler", 0.2), (1, "schuettler", 0.28),
                                             (1.5, "schuettler", 0.2), (2, "schuettler", 0.3), (2.5, "schuettler", 0.2),
                                             (3, "schuettler", 0.28), (3.5, "schuettler", 0.2)])

    # Einleitung: E-Piano und String-Machine
    s.anschlag(1, 4, "epiano", schlaege=(0, 2.5), lage_=(54, 72), v=0.45, dauer=1.6, stimmen=4)
    s.flaeche(1, 4, "stringmachine", lage_=(57, 76), v=0.45)
    s.bassmuster(1, 4, "kontrabass", [(0, "grund", 2.0), (2.5, "quinte", 1.4)], lage_=(33, 50), v=0.5)
    s.melodie("vibraphon", 3, "r:2 A5:.5 B5 D6:1 | E6:2 C#6:2", dyn="mp")

    # A: Vibraphon
    s.melodie("vibraphon", 5, melodie_a, dyn="mf")
    rhythmusgruppe(5, 12)
    # B: Akkordeon, String-Machine darunter
    s.melodie("akkordeon", 13, melodie_b, dyn="mf")
    s.flaeche(13, 20, "stringmachine", lage_=(55, 72), v=0.35)
    rhythmusgruppe(13, 20)
    # A': Akkordeon mit Vibraphon eine Oktave höher
    ev = s.melodie("akkordeon", 21, melodie_a, dyn="mf")
    s.oktave("vibraphon", ev, 12, v_faktor=0.55)
    rhythmusgruppe(21, 28)
    # B': Flöte wie aus einer Fernsehserie der 70er
    s.melodie("floete", 29, melodie_b, dyn="mf", legato=1.0)
    s.flaeche(29, 36, "stringmachine", lage_=(55, 72), v=0.38)
    s.terzen("akkordeon2", [e for e in s.stimmen["floete"] if e.beat >= s.takt_beat(33)], v_faktor=0.55)
    rhythmusgruppe(29, 36)
    # Schluss
    s.melodie("vibraphon", 37, "B5:4 | Bb5:4 | A5:4 | r:1 F#6:.5 A6:2.5", dyn="mp")
    s.flaeche(37, 40, "stringmachine", lage_=(55, 74), v=0.4)
    s.anschlag(37, 40, "epiano", schlaege=(0,), lage_=(54, 72), v=0.42, dauer=3.6, stimmen=4)
    s.bassmuster(37, 40, "kontrabass", [(0, "grund", 3.6)], lage_=(33, 50), v=0.5)
    s.tempo(s.takt_beat(38), s.takt_beat(40) + 2, 70)
    return s


# ==========================================================================
# Ausgabe
# ==========================================================================


def schreibe_wav(pfad: Path, stereo: np.ndarray):
    daten = (np.clip(stereo.T, -1, 1) * 32767).astype("<i2")
    with wave.open(str(pfad), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(daten.tobytes())


def als_mp3(wav: Path, mp3: Path, titel: str, nr: int):
    if not shutil.which("ffmpeg"):
        raise SystemExit("ffmpeg fehlt: zum Erzeugen der MP3-Dateien bitte ffmpeg installieren.")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-codec:a", "libmp3lame", "-q:a", "4",
                    "-metadata", f"title={titel}", "-metadata", "artist=Orangerie",
                    "-metadata", "album=Orangerie – Musik aus dem Plattenschrank", "-metadata", f"track={nr}",
                    str(mp3)], check=True)


def main(argumente):
    filter_wort = next((a for a in argumente if not a.startswith("--")), None)
    mit_wav = "--wav" in argumente
    ZIEL.mkdir(parents=True, exist_ok=True)
    manifest_pfad = ZIEL / "musik.json"
    verzeichnis = {}
    if manifest_pfad.exists():
        for e in json.loads(manifest_pfad.read_text(encoding="utf-8")).get("stuecke", []):
            verzeichnis[e["id"]] = e
    for nr, (kennung, info) in enumerate(STUECKE.items(), start=1):
        if filter_wort and filter_wort not in kennung:
            continue
        print(f"  {info['titel']} …", flush=True)
        s = info["fn"]()
        stereo = mischen(s, **info["mischung"])
        if not np.all(np.isfinite(stereo)):
            raise RuntimeError(f"{kennung}: ungültige Werte")
        with tempfile.TemporaryDirectory() as tmp:
            wav = Path(tmp) / f"{kennung}.wav"
            schreibe_wav(wav, stereo)
            als_mp3(wav, ZIEL / f"{kennung}.mp3", info["titel"], nr)
            if mit_wav:
                shutil.copy(wav, Path(tempfile.gettempdir()) / f"orangerie-{kennung}.wav")
        dauer = stereo.shape[1] / SR
        verzeichnis[kennung] = {"id": kennung, "titel": info["titel"], "datei": f"{kennung}.mp3",
                                "beschreibung": info["beschreibung"], "dauer": round(dauer, 1)}
        print(f"    {dauer:5.1f} s -> {kennung}.mp3", flush=True)
    reihenfolge = [k for k in STUECKE if k in verzeichnis]
    manifest = {"hinweis": "Eigene Kompositionen, synthetisch erzeugt mit werkzeuge/musik.py.",
                "stuecke": [verzeichnis[k] for k in reihenfolge]}
    manifest_pfad.write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(reihenfolge)} Stücke in {ZIEL}")


if __name__ == "__main__":
    main(sys.argv[1:])
