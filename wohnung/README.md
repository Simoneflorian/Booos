# Orangerie

Eine begehbare Comic-Wohnung im Stil der 70er, in der deine KI-Anwendungen wohnen. Jeder Gegenstand hat einen **Kassettenschacht**. Steckt darin eine Kassette, wird der Gegenstand zu dieser KI-Anwendung: Der Aktenordner im Arbeitszimmer ist dein Behörden-Assistent, die Pfanne in der Küche baut Rezepte nach festen Regeln, am Spieltisch im Wohnzimmer entstehen Magic-Decks oder D&D-Abenteuer. Ein leerer Schacht ist trotzdem nutzbar, dann antwortet der Gegenstand in seiner Grundrolle.

Alles läuft auf deinem Rechner. Das Spiel schickt deine Nachrichten über eine kleine lokale **Brücke** an dein installiertes **Claude Code**. Login, Skills und Abrechnung kommen also von dort, ein API-Schlüssel ist nicht nötig.

Dazu läuft im Hintergrund ein eigener **Soundtrack** im Stil rätselhafter Abenteuerspiele, und am Spieltisch liegen sechs **Brettspiele** (Schach, Mensch ärgere dich nicht, Dame, Mühle, Vier gewinnt, Backgammon), gegen den Computer oder zu zweit. Beides funktioniert auch ohne Claude Code.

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
| `N` | nächstes Musikstück |
| `P` | Plattenkiste: ein Musikstück auswählen |
| `B` | Brettspiele am Spieltisch öffnen und schließen |
| `L` | Bauecke mit Klemmbausteinen öffnen und schließen |
| `F` | Flipper öffnen und schließen |
| `H` oder `?` | Hilfe |
| `Esc` | Panel, Karte oder Brettspiel schließen, aus dem Bett aufstehen |

Oben rechts liegen dieselben Funktionen als Knöpfe, dazu Musik und Ton an/aus. Unten rechts zeigt das Plattenschild, welches Stück gerade läuft. Aufs Bett kannst du dich legen.

## Die Gegenstände

| Raum | Gegenstand | Kassette ab Werk |
|---|---|---|
| Arbeitszimmer | Aktenordner | **Behörden-Assistent** (dein Skill `behoerden-assistent`) |
| Arbeitszimmer | Schuhkarton voller Kassenbons | **Quittungsscanner**: Belege einlegen, auslesen, als Excel-Datei speichern |
| Arbeitszimmer | Schreibmaschine | **Schreibstube**: Briefe, E-Mails, Texte |
| Wohnzimmer | Spieltisch | **Magic-Werkstatt**, alternativ **D&D-Spielleitung**; mit Würfelbecher W4 bis W100 und sechs Brettspielen |
| Wohnzimmer | Bücherregal & Kugelsessel | **Wissenschafts-Deep-Dive** (dein Skill `wissenschafts-deep-dive`) |
| Wohnzimmer | Plattenspieler | **Plattenkiste**; schaltet auch die Musik der Wohnung und legt Stücke auf |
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

## Musik

Im Hintergrund läuft ein eigener Soundtrack aus sechs Stücken. Vorbild ist die Musik der Professor-Layton-Spiele: Pariser Musette-Akkordeon, Walzer, Pizzicato-Streicher, eine einsame Geige und rätselhaftes Moll. Dazu kommt eine leichte 70er-Färbung mit Vibraphon, E-Piano, String-Machine und etwas Bandsättigung, damit es zur Wohnung passt. Alle Melodien und Sätze sind neu geschrieben, nichts ist aus den Originalen übernommen. Gespielt wird von synthetischen Instrumenten aus Code, es gibt keine Samples und keine Aufnahmen.

Die Stücke laufen nacheinander in gemischter Reihenfolge, dasselbe Stück kommt nie zweimal direkt hintereinander, dazwischen liegen gut zwei Sekunden Stille. Unten rechts zeigt das **Plattenschild** den Titel, sein Knopf oder die Taste `N` schaltet weiter. `P` oder das Panel des Plattenspielers öffnet die **Plattenkiste**, dort legst du ein Stück direkt auf. Der Musik-Knopf oben rechts schaltet ab und merkt sich die Stelle; beim Einschalten geht es dort weiter.

| Stück | Besetzung | Länge |
|---|---|---|
| Rätselstunde | Akkordeon, Pizzicato, tickende Holzblöcke | 1:42 |
| Walzer der Kürbislaternen | Musette-Walzer mit Tuba, Geige und Glockenspiel | 1:27 |
| Nebel über dem Kanal | langsames Klavier, eine Geige, später das Akkordeon | 1:47 |
| Die Spur führt in den Keller | schleichende Klarinette, Pizzicato, Tango-Akkordeon | 1:35 |
| Café Safran | schneller Musette-Walzer mit Gitarre und Kontrabass | 1:14 |
| Sternwarte 1973 | Vibraphon, E-Piano, String-Machine und Akkordeon | 1:51 |

## Brettspiele am Spieltisch

Die Taste `B` oder der Knopf **♟ Brettspiele** im Panel des Spieltischs öffnet die Spielebene. Du wählst eins von sechs Spielen und legst für jeden Platz fest, wer spielt: **Mensch** oder **Computer** in drei Stärken (leicht, mittel, schwer). Zwei Menschen spielen abwechselnd am selben Gerät. Bei Mensch ärgere dich nicht dürfen Plätze frei bleiben, mindestens zwei müssen besetzt sein. Läuft schon eine Partie, heißt der Knopf im Panel **♟ Partie fortsetzen**.

| Spiel | Plätze | Einstellbar |
|---|---|---|
| Schach | Weiß, Schwarz | – |
| Mensch ärgere dich nicht | Safran, Koralle, Maron, Creme (2 bis 4) | Schlagzwang (aus), Überspringen im Ziel (an) |
| Dame | Hell, Dunkel | einfache Steine schlagen auch rückwärts (aus) |
| Mühle | Hell, Dunkel | – |
| Vier gewinnt | Safran, Rost | – |
| Backgammon | Hell, Dunkel | – |

**Bedienung.** Figur antippen oder anklicken, dann das Zielfeld. Erlaubte Ziele sind markiert, ein zweites Antippen hebt die Auswahl auf. Bei der Bauernumwandlung im Schach fragt ein kleines Fenster nach der Figur, im Backgammon nach dem Würfel, wenn beide Würfel zum selben Ziel passen. Gewürfelt wird mit der Leertaste, mit `Enter`, dem Knopf **Würfeln** oder einem Tipp aufs Brett.

- `U` oder die Rücktaste nimmt den letzten eigenen Zug zurück (Schach, Dame, Mühle, Vier gewinnt). Gegen den Computer verschwindet dessen Antwort mit.
- Im Backgammon nimmt **↶ Runde zurücksetzen** die Züge des laufenden Wurfs zurück, solange noch ein Würfel übrig ist. Bei Mensch ärgere dich nicht gibt es kein Zurück.
- **⟲ Brett drehen** gibt es bei Schach und Dame. Spielst du allein mit Schwarz oder Dunkel gegen den Computer, ist das Brett von Anfang an gedreht.
- **✦ Neue Partie** will einen zweiten Klick („Wirklich neu?“), damit ein Fehlklick nichts löscht.
- `Esc` hebt zuerst eine Auswahl auf und schließt dann die Spielebene, `B` schließt sie auch. Solange sie zu ist, ruht die Partie, auch der Computer denkt nicht weiter.

Die laufende Partie liegt als Comic-Zeichnung auch im Raum auf der Tischplatte; die Deko-Figuren räumen dafür den Tisch. Jede Partie bleibt in diesem Browser gespeichert, pro Spiel die aktuelle Stellung. Nach dem Neuladen geht es dort weiter, der Rückgängig-Verlauf beginnt dann aber neu.

**Die Computergegner** rechnen in einem eigenen Hintergrund-Thread (Web Worker), damit die Wohnung flüssig bleibt. Bei Schach, Dame, Mühle und Vier gewinnt sucht eine Alpha-Beta-Suche mit wachsender Tiefe und fester Zeitgrenze (Stufe „schwer“: rund 1,6 bis 2,4 Sekunden pro Zug), im Schach ergänzt um ein kleines Eröffnungsbuch für Abwechslung. Bei Mensch ärgere dich nicht und Backgammon bewertet der Computer jede mögliche Zugfolge nach Faustregeln (Schlagen, Sicherheit, Fortschritt, Startfeld räumen); im Backgammon prüft „schwer“ die sechs besten Kandidaten zusätzlich gegen alle 21 möglichen Antwortwürfe. „Leicht“ rechnet flach und streut absichtlich Ungenauigkeiten ein.

### Welche Regeln gelten

Schach, Vier gewinnt und Backgammon folgen den allgemein bekannten Standardregeln: Schach nach FIDE mit Rochade, en passant, Umwandlung sowie Remis durch Patt, dreifache Wiederholung, 50-Züge-Regel und zu wenig Material (der Zuggenerator ist gegen die bekannten Perft-Referenzzahlen getestet), Backgammon mit Gammon und Backgammon, aber ohne Verdopplungswürfel. Wiederholung und 50-Züge-Regel werden im Schach automatisch erklärt, im Turnier müsste man sie beantragen.

Bei Mensch ärgere dich nicht, Dame und Mühle kursieren mehrere Fassungen. Die offiziellen Anleitungen (etwa die von Schmidt Spiele) und Wikipedia waren aus der Umgebung, in der das Projekt gebaut wurde, nicht erreichbar. Die Regeln stützen sich deshalb auf die Kurzfassungen einer Websuche und auf allgemeines Regelwissen. Strittige Punkte sind einstellbar oder als Hausregel gekennzeichnet:

- **Mensch ärgere dich nicht**: Schlagen ist freiwillig; mehrere Regelseiten führen den Schlagzwang in der Schmidt-Anleitung nur als Variante, deshalb ist er zuschaltbar. Ob man im Ziel eigene Figuren überspringen darf, beschreiben die Quellen widersprüchlich; Standard ist „erlaubt“, abschaltbar. Drei Würfelversuche gibt es nur, wenn gar keine Figur ziehen kann, auch keine im Ziel. Herausziehen mit einer 6 und das Räumen des Startfelds gehen vor, auch vor einem eingeschalteten Schlagzwang (für das Räumen steht das so in den Turnierregeln).
- **Dame**: Schlagzwang, eine begonnene Schlagserie wird zu Ende gezogen, fliegende Damen, Umwandlung erst am Ende des Zugs. Unter mehreren Schlagmöglichkeiten wählst du frei; dazu fand sich keine eindeutige Regel. Ob einfache Steine rückwärts schlagen dürfen, ist uneinheitlich (die meisten deutschen Regelseiten sagen nein, spieldb.de sagt ja), deshalb die Option. Eine Lexikonquelle nennt zusätzlich einen Vorrang für Schläge mit der Dame, der ist nicht eingebaut. Das Remis nach 50 Halbzügen ohne Schlag, in denen nur Damen ziehen, ist eine Hausregel.
- **Mühle**: Steine aus einer geschlossenen Mühle dürfen nur genommen werden, wenn alle gegnerischen Steine in Mühlen stehen (laut einer Quelle die Turnierregel; manche Anleitungen verbieten es ganz). Mit drei Steinen wird gesprungen. Das Remis nach dreifacher Wiederholung oder 50 Halbzügen ohne Mühle ist eine Hausregel.

Fundstellen der Websuche, nur als Kurzfassung gesehen und nicht im Volltext geprüft: [spielregeln.de](https://www.spielregeln.de/mensch-aergere-dich-nicht.html), [spielstrategen.de](https://spielstrategen.de/spiele/mensch-aergere-dich-nicht/regeln/), [spielregeln-spielanleitungen.de](https://www.spielregeln-spielanleitungen.de/spiel/mensch-aergere-dich-nicht/), [MÄDN-Turnierregeln des AStA der Uni Bremen](https://www.asta.uni-bremen.de/spielregelnturnier/), [boardgames.io](https://boardgames.io/de/checkers), [spieldb.de](https://spieldb.de/spiele/dame/), [Luudoo-Damenanleitung](https://luudoo.de/media/downloadable/Dame-Spiel-Spielanleitung.pdf), [brettspielnetz.de: Dame](https://www.brettspielnetz.de/spielregeln/dame.php) und [Mühle](https://www.brettspielnetz.de/spielregeln/muehle.php). Maßgeblich bleibt die Anleitung in deiner eigenen Spieleschachtel, für Mensch ärgere dich nicht die [Schmidt-Anleitung der Standardausgabe](https://www.schmidtspiele.de/files/Produkte/4/49020%20-%20Standardausgabe/49020_49021_Mensch_aergere_Dich_nicht_DE.pdf).

## Bauecke

In der Südost-Ecke des Wohnzimmers liegen auf einem runden Teppich ein Bautisch und eine Kiste mit **112 Klemmbausteinen** in sieben Formen (2×4, 2×3, 2×2, 1×4, 1×3, 1×2, 1×1) und acht Farben aus der Orange-Palette. Taste `L` oder der Knopf **🧱 Bauen** im Panel der Bauecke öffnet die Bauplatte (20 × 20 Noppen).

Tippen oder Klicken setzt den gewählten Stein dort, wo der halbdurchsichtige Geist steht; liegt dort schon etwas, rutscht er nach oben auf den Stapel. Ein Stein braucht Halt: Er muss auf der Platte, auf einem anderen Stein oder unter einem Stein sitzen. Ziehen dreht die Ansicht, das Mausrad zoomt. Rechtsklick, Umschalt-Klick oder der Abbau-Modus (`X`) nimmt einen Stein zurück in die Kiste. `R` dreht den Stein, `U` oder Rücktaste macht den letzten Schritt rückgängig, `1` bis `7` wählt die Form. **Alles in die Kiste** räumt nach einem zweiten Klick die Platte ab. Das Modell bleibt im Browser gespeichert (`orangerie.lego`) und steht verkleinert auf dem Bautisch im Raum; die übrigen Steine liegen in der Kiste und verstreut auf dem Teppich.

## Flipper

Vor der Südwand steht ein Flipperautomat. Taste `F` oder **✦ Flippern** im Panel öffnet die Tischauswahl mit fünf Tischen, jeder mit eigenem Aufbau und eigenem Design: **Sonnenaufgang** (Einstieg, drei Pilze), **Kosmos** (Sternenhimmel, Ziele an den Wänden), **Rätselbüro** (Insel in der Mitte, Ziele an ihren Kanten), **Disco 1974** (fünf Pilze im Kreis, Schachbrettboden) und **Vulkan** (wandernder Pilz, Trichter vor den Flippern).

Leertaste (oder `↓`, `S`, Eingabe) halten spannt die Feder, loslassen schießt ab. Linker Flipper `←`, `A` oder linke Umschalttaste, rechter `→`, `D` oder rechte Umschalttaste. Am Handy die linke oder rechte Tischhälfte antippen oder die Knöpfe unter der Anzeige nutzen. Jeder Tisch hat einen Auftrag: alle Ziele abräumen (5000 Punkte und ein Stern ★). Leuchten alle Lichter oben, steigt der Punktefaktor bis ×5. Drei Kugeln, in den ersten vier Sekunden nach dem Abschuss gibt es eine verlorene Kugel zurück. Rekorde und Sterne bleiben im Browser (`orangerie.flipper`), im Raum zeigt der Automat den zuletzt gewählten Tisch.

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

- **Im Browser** (localStorage dieses Browserprofils): deine Gespräche (bis zu 40 Gespräche mit je 80 Nachrichten), eigene Kassetten, welche Kassette wo steckt, Ton- und Musik-Einstellung, das zuletzt gespielte Musikstück, die Brettspiel-Partien (Schlüssel `orangerie.spiele`, pro Spiel nur die aktuelle Stellung), das Modell der Bauecke (`orangerie.lego`) und die Flipper-Rekorde (`orangerie.flipper`). **Neues Gespräch** löscht den gespeicherten Verlauf dieses Gegenstands mit dieser Kassette. Wer Zugriff auf dein Browserprofil hat, kann die Gespräche lesen.
- **Im Arbeitsordner** `~/.orangerie/arbeitsordner/`: pro Kassette die Systemprompt-Datei (bei Skill-Kassetten mit dem Skill-Inhalt im Klartext) und im Unterordner `eingang/` die Dateien, die du über die Büroklammer ablegst (PDF, Bilder, Text, CSV, JSON, DOCX, XLSX; bis 30 MB).
- **Claude Code** führt wie gewohnt seinen eigenen Gesprächsverlauf unter `~/.claude/`.
- Ins Internet geht nur, was Claude Code ohnehin an Anthropic schickt, wenn du es direkt nutzt. Schriften, three.js, Klänge, Musik und Texturen liegen lokal, die Brettspiele und ihre Computergegner laufen komplett offline.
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

- **Tests der Brücke**: `pip install pytest flask openpyxl`, dann `python -m pytest wohnung/tests`. Sie nutzen einen simulierten Claude (`tests/fake_claude.py`), es entstehen keine Kosten.
- **Tests der Brettspiele** (Regeln und Computergegner, ohne Browser): `node --test wohnung/tests/*.test.mjs`, getestet mit Node.js 22. Die Spielmodule in `static/js/spiele/` kommen ohne DOM aus und laufen deshalb auch in Node.
- **Klänge neu erzeugen**: `pip install -r wohnung/werkzeuge/requirements.txt`, dann `python wohnung/werkzeuge/klaenge.py` (alle) oder `python wohnung/werkzeuge/klaenge.py spiel-` (nur passende). Alle 56 Klänge sind aus Code synthetisiert.
- **Musik neu erzeugen**: dieselben Pakete plus das Programm `ffmpeg` (für MP3), dann `python wohnung/werkzeuge/musik.py` oder zum Beispiel `python wohnung/werkzeuge/musik.py raetsel --wav`. Die Stücke stehen als Notation in `werkzeuge/musik.py`, die Instrumente in `werkzeuge/musik_instrumente.py`.
- **Neues Brettspiel**: ein Modul nach dem Muster der vorhandenen in `static/js/spiele/` (Schnittstelle oben in `katalog.js`), eintragen in `katalog.js`, Zeichnung in `zeichnen.js`, Bedienhinweise in `brettspiele.js`.
- **Neue Gegenstände oder Kassetten**: `static/register.json` (Daten) und `static/js/objekte.js` (Modell, Animation).
- **Feste Kamera für Screenshots**: `?kamera=x,y,z,gier,nick` an die Adresse hängen (überspringt den Titel, ohne Ton).

## Ehrliche Grenzen (Stand 18.12.2026)

1. **Kein echter Claude-Lauf getestet.** Alle Schalter, die die Brücke übergibt, hat der echte Parser von Claude Code 2.1.351 akzeptiert, und der Ablauf ist mit einem simulierten Claude durchgetestet. Ob das Antwortformat eines echten Laufs genau dem entspricht, was die Brücke erwartet, zeigt erst der erste Start bei dir. Einfachster Test: zum Telefon gehen und „Hallo“ schreiben.
2. **Handy nur im Demo-Modus.** Die Oberfläche kann Touch, aber die Brücke ist absichtlich nur vom eigenen Rechner erreichbar. Sie im Heimnetz zu öffnen hieße, dass jedes Gerät im WLAN dein Claude Code mit deinen Skills bedienen könnte.
3. **Leistung**: getestet nur mit Software-Rendering. Die Auflösung passt sich automatisch an; auf alten Laptops oder Handys kann es trotzdem ruckeln.
4. **Klänge sind Comic-Klänge**, aus Code erzeugt, keine echten Aufnahmen.
5. **Connectoren** brauchen eine Freigabe in `lokal.json`, und der genaue Name ist je nach Installation unsicher (siehe oben).
6. Pro Gespräch läuft immer nur eine Antwort gleichzeitig; lange Aufgaben enden nach `max_minuten`.
7. **Die Musik ist nicht mit den Vorbildern verglichen.** Die Referenzalben waren aus der Bauumgebung nicht abrufbar; der Stil ist aus allgemeinem Wissen über die Layton-Soundtracks nachempfunden. Geprüft ist nur die Technik (alle Stücke um −17,5 LUFS, Spitzen unter −5 dBFS, keine Übersteuerung), nicht der Klang mit dem Ohr. Synthetische Instrumente bleiben hörbar künstlicher als echte Aufnahmen, besonders Akkordeon und Geige.
8. **Die Brettspiel-Computer sind solide, aber keine Profis.** Ihre Spielstärke ist nicht gegen Referenzprogramme gemessen. Einschätzung: „schwer“ fordert Gelegenheitsspieler:innen, Vereinsspieler:innen in Schach oder Dame dürften ihn schlagen. Bei Mensch ärgere dich nicht und Backgammon spielt er nach Faustregeln ohne Wahrscheinlichkeitsrechnung über mehrere Würfe; Backgammon ohne Verdopplungswürfel.
9. **Regeln ohne Volltext-Quellen**: Bei Mensch ärgere dich nicht, Dame und Mühle im Zweifel die eigene Anleitung nehmen (siehe „Welche Regeln gelten“).
10. **Brettspiel-Bedienung**: nur mit Maus oder Finger, keine Feldauswahl per Tastatur, kein Screenreader-Text für das Brett. Zurücknehmen reicht nur bis zum letzten Neuladen, bei Mensch ärgere dich nicht gibt es keins, im Backgammon nur innerhalb des laufenden Wurfs. Reine Computerpartien laufen wegen der Denkpausen gemächlich: Mensch ärgere dich nicht mit drei Computern schafft im Test rund 15 Züge pro Minute, eine ganze Partie dauert damit mehrere Minuten. Echte Touch-Geräte und Safari sind nicht getestet, nur ein simuliertes Handyformat in Chromium.
11. **Bauecke**: keine echte Klemmbaustein-Physik, Steine halten schon mit einer Noppe Überlappung, Statik zählt nicht. Pro Form und Farbe gibt es nur zwei bis drei Steine (112 verteilt auf 56 Kombinationen); wer einfarbig bauen will, stößt schnell an Grenzen. Es gibt nur Quader, keine Dachsteine, Platten oder Räder. Die Bedienung ist nur mit Maus oder Finger durchgeklickt, nicht auf echten Touch-Geräten.
12. **Flipper**: eigene, vereinfachte 2D-Physik, kein Nachbau eines echten Automaten. Die Kugel kann in seltenen Fällen durch dünne Wände tunneln oder in einer Ecke kurz hängen; Tilt, Rampen, Multiball und Musik gibt es nicht. Die fünf Tische sind nur kurz per Skript angespielt (Abschuss, Treffer, Punkte), nicht auf Spielspaß oder Schwierigkeit abgestimmt; der Abschuss ist absichtlich immer stark genug, um oben anzukommen.

## Lizenzen

three.js: MIT (`static/vendor/three/LICENSE`). Schriften Shrikhand, Bangers und Comic Neue: SIL Open Font License 1.1 (Lizenztexte in `static/schriften/lizenzen`). Code, Klänge, Musik, Muster und 3D-Modelle sind für dieses Projekt erzeugt.
