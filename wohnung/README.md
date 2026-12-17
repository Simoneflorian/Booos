# Orangerie

Eine begehbare Comic-Wohnung im Stil der 70er, in der deine KI-Anwendungen wohnen. Jeder Gegenstand hat einen **Kassettenschacht**. Steckt darin eine Kassette, wird der Gegenstand zu dieser KI-Anwendung: Der Aktenordner im Arbeitszimmer ist dein Behörden-Assistent, die Pfanne in der Küche baut Rezepte nach festen Regeln, am Spieltisch im Wohnzimmer entstehen Magic-Decks oder D&D-Abenteuer. Ein leerer Schacht ist trotzdem nutzbar, dann antwortet der Gegenstand in seiner Grundrolle.

Alles läuft auf deinem Rechner. Das Spiel schickt deine Nachrichten über eine kleine lokale **Brücke** an dein installiertes **Claude Code**. Login, Skills und Abrechnung kommen also von dort, ein API-Schlüssel ist nicht nötig.

## Was du brauchst

1. **Python 3.9 oder neuer**: <https://www.python.org/downloads/> (unter Windows beim Installieren „Add python.exe to PATH“ anhaken).
2. **Claude Code**, einmal im Terminal mit `claude` gestartet und angemeldet. Ohne Claude Code läuft das Spiel im **Demo-Modus**: Du kannst alles ansehen und ausprobieren, die Antworten sind dann Platzhalter.
3. Einen aktuellen Browser (Chrome, Edge, Firefox oder Safari).

## Starten

**Windows**

1. Öffne den Ordner `wohnung`.
2. Doppelklick auf `start.bat`.
3. Der Browser öffnet sich von selbst. Falls nicht: Die Adresse aus dem schwarzen Fenster öffnen (sie beginnt mit `http://127.0.0.1`).

**Mac**

1. Öffne den Ordner `wohnung`.
2. Doppelklick auf `start.command`. Beim allerersten Mal blockiert macOS das eventuell: dann Rechtsklick auf die Datei, „Öffnen“ wählen und noch einmal „Öffnen“ bestätigen.
3. Der Browser öffnet sich von selbst.

**Linux**

1. Terminal im Ordner `wohnung` öffnen.
2. `bash start.sh` eingeben.

Der erste Start dauert etwa eine Minute, weil im Ordner eine eigene Python-Umgebung (`.venv`) angelegt wird. Beenden: das Fenster schließen oder dort `Strg+C` drücken. Die Adresse funktioniert nur auf demselben Rechner.

## So bewegst du dich

| Eingabe | Wirkung |
|---|---|
| Klick oder Tippen auf einen Gegenstand | hingehen und sein Panel öffnen |
| Klick auf den Boden | dorthin gleiten |
| Ziehen (Maus oder Finger) | umschauen |
| `W` `A` `S` `D`, Pfeiltasten, `Q`/`E` | laufen und drehen |
| Mausrad | kleine Schritte |
| `M` | Grundriss mit Schnellreise |
| `K` | Kassettenturm: alle Schächte auf einen Blick |
| `H` oder `?` | Hilfe |
| `Esc` | Panel oder Karte schließen, aus dem Bett aufstehen |

Oben rechts liegen dieselben Funktionen als Knöpfe, dazu Musik und Ton an/aus. Aufs Bett kannst du dich legen.

## Die Gegenstände

| Raum | Gegenstand | Kassette ab Werk |
|---|---|---|
| Arbeitszimmer | Aktenordner | **Behörden-Assistent** (dein Skill `behoerden-assistent`) |
| Arbeitszimmer | Schuhkarton voller Kassenbons | **Quittungsscanner**: Belege einlegen, auslesen, als Excel-Datei speichern |
| Arbeitszimmer | Schreibmaschine | **Schreibstube**: Briefe, E-Mails, Texte |
| Wohnzimmer | Spieltisch | **Magic-Werkstatt**, alternativ **D&D-Spielleitung**; mit Würfelbecher W4 bis W100 |
| Wohnzimmer | Bücherregal & Kugelsessel | **Wissenschafts-Deep-Dive** (dein Skill `wissenschafts-deep-dive`) |
| Wohnzimmer | Plattenspieler | **Plattenkiste**; schaltet auch die Musik der Wohnung |
| Wohnzimmer | Röhrenfernseher | **Erklärfernsehen** |
| Wohnzimmer | Wählscheibentelefon | **Gesprächspartner** |
| Wohnzimmer | Lavalampe | offener Schacht |
| Küche | Herd mit Pfanne | **Rezept-Regelwerk**: Rezepte nach festen Regeln (Baukasten, Geschmacksgleichgewicht, Saison, Restelogik) |
| Küche | Kühlschrank | **Vorratskammer** |
| Bad | Hausapotheke | **Gesundheitsberater** (dein Skill `gesundheitsberater`) |
| Schlafzimmer | Bett | **Tagesrückblick** |
| Schlafzimmer | Wecker | offener Schacht |

Kassetten ohne eigenen Skill sind „eingebaute Bauanleitungen“: kurze Anweisungen in `static/kassetten/*.md`, die als Zusatz-Systemprompt mitgeschickt werden.

## Kassetten wechseln und selbst bespielen

Im Panel eines Gegenstands öffnet **Kassette wechseln** die Kassettenkiste. Oben stehen die Kassetten, die thematisch passen, darunter alle anderen. Jede Kassette darf in mehreren Gegenständen stecken.

**Leerkassette bespielen** baut eine eigene Anwendung: Name, Etikett, Farbe, Anweisungen (werden als Zusatz-Systemprompt übergeben) und optional der Ordnername eines lokalen Skills. Eigene Kassetten liegen nur in diesem Browser.

Gut zu wissen: Claude Code friert den Systemprompt eines Gesprächs beim ersten Aufruf ein. Wenn du eine eigene Kassette neu bespielst, beginnt Claude das Gespräch deshalb von vorn (der Verlauf bleibt sichtbar). Änderungen an einer `SKILL.md` wirken entsprechend ab **Neues Gespräch**.

## Wie die Verbindung funktioniert

Die Brücke (`server.py`, Flask) lauscht nur auf `127.0.0.1`, erzeugt bei jedem Start ein neues Zugangstoken für die Seite und prüft Host und Herkunft jeder Anfrage. Für jede Nachricht startet sie Claude Code ohne Oberfläche:

- `claude -p` mit `--output-format stream-json`, die Antwort erscheint Wort für Wort in der Sprechblase.
- Jede Kassette bekommt einen eigenen Arbeitsordner unter `~/.orangerie/arbeitsordner/`. Dort liegt die Datei `.orangerie-systemprompt.md` mit den Anweisungen der Kassette und, bei Skill-Kassetten, dem Inhalt der `SKILL.md`. Der Skill-Ordner wird per `--add-dir` lesbar gemacht, damit Claude auch Zusatzdateien des Skills findet.
- Erlaubt sind nur die Werkzeuge `Read`, `Glob`, `Grep`, `WebSearch`, `WebFetch` und `Skill`. Verboten sind `Bash`, `Edit`, `Write` und `NotebookEdit`. Mit `--permission-mode dontAsk` wird alles, was nicht freigegeben ist, ohne Rückfrage abgelehnt.
- Folgenachrichten setzen das Gespräch mit `--resume` fort.

Skills sucht die Brücke in dieser Reihenfolge: Pfad aus `lokal.json` unter `skills`, dann `~/.claude/skills/<name>/SKILL.md`, dann in installierten Plugins unter `~/.claude/plugins/`. Findet sie nichts, zeigt die Kassette „Skill?“; Claude Code kann einen als Plugin installierten Skill trotzdem über das `Skill`-Werkzeug laden.

**Connectoren (MCP)** sind im Modus `dontAsk` gesperrt, solange du sie nicht freigibst. Das geht pro Kassette in `lokal.json`, zum Beispiel:

```json
{
  "kassetten": {
    "gesundheitsberater": { "werkzeuge_extra": ["mcp__PubMed"] }
  }
}
```

Den genauen Servernamen zeigt Claude Code mit `/mcp`. Unsicher ist, ob mit claude.ai verbundene Connectoren in deiner Installation einen anderen Präfix tragen (etwa `mcp__claude_ai_PubMed`); im Zweifel den Namen aus `/mcp` übernehmen. Freigaben, die du in den Claude-Code-Einstellungen bereits erlaubt hast, gelten ebenfalls.

## Was wo gespeichert wird

- **Im Browser** (localStorage dieses Browserprofils): deine Gespräche (bis zu 40 Gespräche mit je 80 Nachrichten), eigene Kassetten, welche Kassette wo steckt, Ton- und Musik-Einstellung. **Neues Gespräch** löscht den gespeicherten Verlauf dieses Gegenstands mit dieser Kassette. Wer Zugriff auf dein Browserprofil hat, kann die Gespräche lesen.
- **Im Arbeitsordner** `~/.orangerie/arbeitsordner/`: pro Kassette die Systemprompt-Datei (bei Skill-Kassetten mit dem Skill-Inhalt im Klartext) und im Unterordner `eingang/` die Dateien, die du über die Büroklammer ablegst (PDF, Bilder, Text, CSV, JSON, DOCX, XLSX; bis 30 MB).
- **Claude Code** führt wie gewohnt seinen eigenen Gesprächsverlauf unter `~/.claude/`.
- Ins Internet geht nur, was Claude Code ohnehin an Anthropic schickt, wenn du es direkt nutzt. Schriften, three.js, Klänge und Texturen liegen lokal.
- `lokal.json`, `.venv` und der Arbeitsordner werden nie eingecheckt (`.gitignore`). Persönliche Daten gehören nicht in `register.json` oder `static/kassetten/`, denn diese Dateien liegen im Repository.

## Einstellungen (`lokal.json`, optional)

Kopiere `lokal.beispiel.json` nach `lokal.json` und passe an, was du brauchst:

| Schlüssel | Bedeutung |
|---|---|
| `port` | Port der Brücke (Standard 8770) |
| `claude_pfad` | Pfad zu Claude Code, falls es nicht automatisch gefunden wird |
| `arbeitsordner` | Ort der Arbeitsordner (Standard `~/.orangerie/arbeitsordner`) |
| `skills` | Name → Pfad zum Skill-Ordner oder zur `SKILL.md` |
| `kassetten` | pro Kassette: `modell` (Name oder Kurzname, wie ihn `claude --model` versteht), `effort`, `werkzeuge_extra`, `verboten` |
| `berechtigungsmodus` | Standard `dontAsk` |
| `verboten` | global verbotene Werkzeuge |
| `max_minuten` | Zeitlimit pro Antwort (Standard 20) |

## Für Bastler:innen

- **Tests**: `pip install pytest flask openpyxl`, dann `python -m pytest wohnung/tests`. Sie nutzen einen simulierten Claude (`tests/fake_claude.py`), es entstehen keine Kosten.
- **Klänge neu erzeugen**: `pip install -r wohnung/werkzeuge/requirements.txt`, dann `python wohnung/werkzeuge/klaenge.py`. Alle 51 Klänge sind aus Code synthetisiert.
- **Neue Gegenstände oder Kassetten**: `static/register.json` (Daten) und `static/js/objekte.js` (Modell, Animation).
- **Feste Kamera für Screenshots**: `?kamera=x,y,z,gier,nick` an die Adresse hängen (überspringt den Titel, ohne Ton).

## Ehrliche Grenzen (Stand 17.12.2026)

1. **Kein echter Claude-Lauf getestet.** Alle Schalter, die die Brücke übergibt, hat der echte Parser von Claude Code 2.1.351 akzeptiert, und der Ablauf ist mit einem simulierten Claude durchgetestet. Ob das Antwortformat eines echten Laufs genau dem entspricht, was die Brücke erwartet, zeigt erst der erste Start bei dir. Einfachster Test: zum Telefon gehen und „Hallo“ schreiben.
2. **Handy nur im Demo-Modus.** Die Oberfläche kann Touch, aber die Brücke ist absichtlich nur vom eigenen Rechner erreichbar. Sie im Heimnetz zu öffnen hieße, dass jedes Gerät im WLAN dein Claude Code mit deinen Skills bedienen könnte.
3. **Leistung**: getestet nur mit Software-Rendering. Die Auflösung passt sich automatisch an; auf alten Laptops oder Handys kann es trotzdem ruckeln.
4. **Klänge sind Comic-Klänge**, aus Code erzeugt, keine echten Aufnahmen.
5. **Connectoren** brauchen eine Freigabe in `lokal.json`, und der genaue Name ist je nach Installation unsicher (siehe oben).
6. Pro Gespräch läuft immer nur eine Antwort gleichzeitig; lange Aufgaben enden nach `max_minuten`.

## Lizenzen

three.js: MIT (`static/vendor/three/LICENSE`). Schriften Shrikhand, Bangers und Comic Neue: SIL Open Font License 1.1 (Lizenztexte in `static/schriften/lizenzen`). Code, Klänge, Muster und 3D-Modelle sind für dieses Projekt erzeugt.
