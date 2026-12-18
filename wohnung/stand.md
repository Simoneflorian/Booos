# Stand: Orangerie (wohnung/)

Zuletzt aktualisiert: 18.12.2026

## Was steht

- **3D-Wohnung** (three.js, lokal eingebunden): fünf Räume im 70er-Space-Age-Comicstil, alle Farben aus einer Orange-Palette, Konturen, Rasterpunkte und Papierkorn per Nachbearbeitung. 14 Gegenstände mit Kassettenschacht plus Bauecke und Flipper, eigene Animationen (Pfanne mit Dampf, Würfel, Telefon, Fernseher, Lavalampe, Sternendecke über dem Bett).
- **Steuerung**: Ego-Sicht, Klick/Tipp zum Hingleiten mit Wegfindung, Ziehen zum Umschauen, WASD, Grundriss mit Schnellreise, Kassettenturm, Hilfe. Handy-Layout mit Bottom-Sheet.
- **Klang**: 56 synthetisierte Klänge mit Raumklang, Türdämpfung zwischen Räumen und Geräuschkulisse; zu jedem Gegenstand ein eigener Klang, dazu fünf Klänge für die Brettspiele.
- **Musik**: sechs eigene Stücke im Stil der Professor-Layton-Soundtracks mit 70er-Färbung (`werkzeuge/musik.py`, Instrumente in `werkzeuge/musik_instrumente.py`, MP3 über ffmpeg). Läuft im Hintergrund in gemischter Reihenfolge, Plattenschild unten rechts, Plattenkiste zur Auswahl, Tasten N und P.
- **Brettspiele am Spieltisch**: Schach, Mensch ärgere dich nicht, Dame, Mühle, Vier gewinnt, Backgammon. Gegen den Computer (drei Stärken, rechnet im Web Worker) oder zu zweit an einem Gerät. Comic-Zeichnungen im Stil der Wohnung, die laufende Partie liegt auch im 3D-Raum auf der Tischplatte. Partien bleiben im localStorage (`orangerie.spiele`, nur die aktuelle Stellung). Taste B oder Knopf im Panel des Spieltischs.
- **Bauecke** (Taste L): 112 Klemmbausteine (7 Formen, 8 Orangetöne) auf einer 20×20-Platte bauen, eigene 3D-Ansicht; das Modell steht verkleinert im Raum, Reststeine in der Kiste und auf dem Teppich. Speicher `orangerie.lego`. Code: `static/js/bauecke.js`, gemeinsamer Ebenen-Rahmen `static/js/ebene.js`.
- **Flipper** (Taste F): fünf Tische mit eigenem Aufbau und Design (Sonnenaufgang, Kosmos, Rätselbüro, Disco 1974, Vulkan), eigene 2D-Physik, Auftrag pro Tisch, Faktor, Ballrettung, Rekorde in `orangerie.flipper`. Automat im Wohnzimmer vor der Südwand. Code: `static/js/flipper.js`.
- **Kassetten**: 13 Kassetten ab Werk (3 nutzen deine Skills, 10 eingebaute Bauanleitungen), offene Schächte nutzbar, eigene Leerkassetten im Browser.
- **Brücke** (Flask, nur 127.0.0.1, Token): startet Claude Code headless mit eingeschränkten Werkzeugen, streamt Antworten, Dateiablage, Excel-Export für Kassenbons.
- **Startskripte** für Windows, Mac und Linux; Demo-Modus, wenn Claude Code oder die Brücke fehlen.

## Geprüft

- 9 Brücken-Tests grün mit Python 3.11, 3.12 und 3.13 (simulierter Claude). Die Brücke ist seitdem unverändert.
- 47 Brettspiel-Tests grün mit Node.js 22 (`node --test tests/*.test.mjs`): Schach 9 (unter anderem Perft-Referenzzahlen, Remisregeln), Dame 9, Mühle 6, Vier gewinnt 4, Mensch ärgere dich nicht 9, Backgammon 10.
- Brettspiele per Playwright in Chromium durchgeklickt, Desktop und simuliertes Handyformat: alle sechs Spiele, Umwandlungsdialog, Zurücknehmen, Runde zurücksetzen, Brett drehen, Siegbanner, Weiterspielen nach Neuladen, Pause bei geschlossener Spielebene, Darstellung auf der 3D-Tischplatte. Keine Seitenfehler.
- Bauecke und Flipper per Playwright angespielt: Steine setzen, Kugel abschießen, Punkte, Tasten, Escape, Raumansicht. Keine Seitenfehler. Keine eigenen Node-Tests für beide.
- Musik technisch gemessen: alle sechs Stücke zwischen −17,4 und −17,8 LUFS, Spitzen zwischen −6,4 und −5,2 dBFS.
- Kompletter Klick-Durchlauf der Wohnung im Browser (Desktop und Handy-Format) ohne Konsolenfehler, Screenshots gesichtet und Darstellungsfehler behoben.
- `start.sh` unter Linux: legt `.venv` an, installiert, startet.
- Alle Schalter der Brücke vom echten Claude Code 2.1.351 akzeptiert (Prüfung ohne Modellaufruf).

## Demo-Fassung auf claude.ai

Privates Artifact (nur für den Besitzer sichtbar), läuft im Demo-Modus ohne Brücke. Stand: vor Musik und Brettspielen, seitdem nicht aktualisiert. Gebaut aus `static/` ohne `vendor/`, `schriften/` und `kassetten/`; im `index.html` zeigt die Import-Map auf jsDelivr (`three@0.187.0`, byte-gleich mit `vendor/three`), die Schriften kommen per Google-Fonts-Stylesheet, `@font-face` in `stil.css` entfällt, `viewport-fit=cover` entfällt.

## Offen

- Erster **echter** Lauf mit Claude Code steht aus (Antwortformat, Skills, Sitzungsfortsetzung). Test: Telefon, „Hallo“.
- **Musik nicht mit dem Ohr geprüft** und nicht mit den Referenzalben verglichen (Spotify war aus der Bauumgebung nicht erreichbar). Rückmeldung nach dem Anhören nötig.
- **Brettspiel-Regeln** für Mensch ärgere dich nicht, Dame und Mühle nur aus Kurzfassungen einer Websuche; strittige Punkte sind Optionen oder als Hausregel markiert (Details in der README).
- Spielstärke der Computergegner nicht gegen Referenzprogramme gemessen.
- Keine Tastaturbedienung der Spielfelder, kein Screenreader-Text für das Brett; Zurücknehmen nicht über ein Neuladen hinweg.
- Keine komplette Partie von Hand bis zum Ende gespielt; die Abläufe sind per Skript geprüft.
- `start.bat` und `start.command` sind nicht auf echtem Windows/Mac getestet; Safari und echte Touch-Geräte ebenfalls nicht.
- Connectoren (MCP) nur nach Freigabe in `lokal.json`; genauer Name je Installation unklar.
- Flipper-Tische nicht auf Spielspaß und Schwierigkeit abgestimmt, Physik vereinfacht; Bauecke ohne Statik, nur Quadersteine.
- Leistung nur mit Software-Rendering geprüft, nicht auf echter Grafikkarte oder echtem Handy.

## Nächste Schritte

1. Branch holen, lokal starten, die sechs Musikstücke anhören (Taste P) und notieren, welche nah am gewünschten Klang sind und welche nicht.
2. Bauecke (L) und Flipper (F) ausprobieren und melden, welcher Tisch zu leicht, zu schwer oder langweilig ist.
3. Je eine Partie Schach und Mensch ärgere dich nicht gegen den Computer spielen (Taste B), auf Regelabweichungen zur eigenen Spieleschachtel achten.
4. Je eine Nachricht an Telefon, Aktenordner und Herd schicken; bei Fehlern die Ausgabe im Startfenster kopieren und hier nachbessern.
5. Danach: Lavalampe und Wecker mit eigenen Kassetten belegen (z. B. Ideen-Generator, Tagesplanung).
