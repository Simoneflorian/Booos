# Stand: Orangerie (wohnung/)

Zuletzt aktualisiert: 17.12.2026

## Was steht

- **3D-Wohnung** (three.js, lokal eingebunden): fünf Räume im 70er-Space-Age-Comicstil, alle Farben aus einer Orange-Palette, Konturen, Rasterpunkte und Papierkorn per Nachbearbeitung. 14 Gegenstände mit Kassettenschacht, eigene Animationen (Pfanne mit Dampf, Würfel, Telefon, Fernseher, Lavalampe, Sternendecke über dem Bett).
- **Steuerung**: Ego-Sicht, Klick/Tipp zum Hingleiten mit Wegfindung, Ziehen zum Umschauen, WASD, Grundriss mit Schnellreise, Kassettenturm, Hilfe. Handy-Layout mit Bottom-Sheet.
- **Klang**: 51 synthetisierte Klänge mit Raumklang, Türdämpfung zwischen Räumen, Musik und Geräuschkulisse; zu jedem Gegenstand ein eigener Klang.
- **Kassetten**: 13 Kassetten ab Werk (3 nutzen deine Skills, 10 eingebaute Bauanleitungen), offene Schächte nutzbar, eigene Leerkassetten im Browser.
- **Brücke** (Flask, nur 127.0.0.1, Token): startet Claude Code headless mit eingeschränkten Werkzeugen, streamt Antworten, Dateiablage, Excel-Export für Kassenbons.
- **Startskripte** für Windows, Mac und Linux; Demo-Modus, wenn Claude Code oder die Brücke fehlen.

## Geprüft

- 9 Brücken-Tests grün mit Python 3.11, 3.12 und 3.13 (simulierter Claude).
- Kompletter Klick-Durchlauf im Browser (Desktop und Handy-Format) ohne Konsolenfehler, Screenshots gesichtet und Darstellungsfehler behoben.
- `start.sh` unter Linux: legt `.venv` an, installiert, startet.
- Alle Schalter der Brücke vom echten Claude Code 2.1.351 akzeptiert (Prüfung ohne Modellaufruf).

## Demo-Fassung auf claude.ai

Privates Artifact (nur für den Besitzer sichtbar), läuft im Demo-Modus ohne Brücke. Gebaut aus `static/` ohne `vendor/`, `schriften/` und `kassetten/`; im `index.html` zeigt die Import-Map auf jsDelivr (`three@0.187.0`, byte-gleich mit `vendor/three`), die Schriften kommen per Google-Fonts-Stylesheet, `@font-face` in `stil.css` entfällt, `viewport-fit=cover` entfällt.

## Offen

- Erster **echter** Lauf mit Claude Code steht aus (Antwortformat, Skills, Sitzungsfortsetzung). Test: Telefon, „Hallo“.
- `start.bat` und `start.command` sind nicht auf echtem Windows/Mac getestet.
- Connectoren (MCP) nur nach Freigabe in `lokal.json`; genauer Name je Installation unklar.
- Leistung nur mit Software-Rendering geprüft, nicht auf echter Grafikkarte oder echtem Handy.

## Nächste Schritte

1. Lokal starten und je eine Nachricht an Telefon, Aktenordner und Herd schicken.
2. Bei Fehlern: Ausgabe im Startfenster kopieren und hier nachbessern.
3. Danach: Lavalampe und Wecker mit eigenen Kassetten belegen (z. B. Ideen-Generator, Tagesplanung).
