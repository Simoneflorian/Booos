# PC-Diagnose (nur lesen)

Ein PowerShell-Skript für **Windows 10 und 11**. Es misst, wo dein PC Leistung verliert, und schreibt einen Bericht auf den Desktop. Ganz oben im Bericht steht eine Zusammenfassung mit den auffälligen Punkten, sortiert nach *Kritisch*, *Warnung* und *Hinweis*.

**Das Skript verändert nichts.** Es liest nur Einstellungen, Leistungswerte und Ereignisprotokolle aus. Die einzige Datei, die es schreibt, ist der Bericht.

## Ausführen

1. Den Ordner `pc-diagnose` herunterladen, am einfachsten als ZIP:
   GitHub → Branch `claude/eloquent-hamilton-ii9kn1` → **Code → Download ZIP**, danach entpacken.
   *Das Skript nicht per Kopieren und Einfügen in den Editor übernehmen, sondern die Datei selbst verwenden.*
2. **`PC-Diagnose-starten.bat`** doppelklicken.
   - Für vollständige Ergebnisse (Startzeiten, SSD-Zustand, TRIM, Temperaturen) stattdessen **Rechtsklick → „Als Administrator ausführen“**.
   - Wenn Windows wegen des Downloads warnt: Rechtsklick auf die Datei → *Eigenschaften* → Häkchen bei **„Zulassen“** setzen.
3. Nach etwa 1 bis 3 Minuten öffnet sich der Bericht im Editor. Er liegt als `PC-Diagnose_<Datum>.txt` auf dem Desktop.

Alternativ in PowerShell:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\pc-diagnose.ps1
```

`-ExecutionPolicy Bypass` gilt nur für diesen einen Aufruf und ändert keine Systemeinstellung.

| Parameter | Wirkung |
|---|---|
| `-Schnell` | Ordnergrößen (Temp, Downloads, Papierkorb) nicht berechnen |
| `-NichtAnonymisieren` | Benutzer- und Computername im Bericht belassen |
| `-NichtOeffnen` | Bericht am Ende nicht im Editor öffnen |
| `-Ausgabe <Pfad>` | Bericht an einem anderen Ort speichern |

## Was geprüft wird

| Bereich | Inhalt | Typische Befunde |
|---|---|---|
| System | Windows-Version, Supportstatus, letzter Neustart, BIOS | Version ohne Sicherheitsupdates, lange nicht neu gestartet |
| CPU | Modell, Auslastung (5 Proben), Taktdrosselung | hohe Grundlast, gedrosselter Takt |
| RAM | Größe, Belegung, Commit, Module und Steckplätze | zu wenig RAM, Single-Channel |
| Datenträger | SSD/HDD, Zustand, freier Platz, TRIM, SMART-Werte* | Windows auf HDD, Systemlaufwerk voll, SSD abgenutzt |
| Grafik | Treiber und Treiberdatum | fehlender oder sehr alter Treiber |
| Energie | Energieplan, Energiemodus, Schnellstart, Akku, Temperatur* | Energiesparmodus aktiv, Akku verschlissen |
| Autostart | Registry, Autostart-Ordner, Store-Apps, geplante Aufgaben | zu viele Autostart-Programme |
| Prozesse | größte RAM- und CPU-Verbraucher | einzelne Programme mit Dauerlast |
| Dienste | laufende Dienste von Drittanbietern | |
| Sicherheit | Virenscanner, Defender-Status | mehrere Virenscanner gleichzeitig, kein Schutz |
| Updates | letzte Updates, ausstehender Neustart | Updates seit Wochen nicht installiert |
| Stabilität | Abstürze, Bluescreens, Datenträger- und Hardwarefehler (30 Tage) | Plattenfehler, WHEA-Fehler |
| Startzeit* | Dauer der letzten Starts, „Startbremsen“ laut Windows | langsamer Start, Verursacher |
| Speicher | Temp-Dateien, Update-Cache, Papierkorb, Downloads | viele GB aufräumbar |
| Programme | installierte Software | „Optimierungs“-Tools, die selbst bremsen |

\* nur mit Administratorrechten

## Datenschutz

- Benutzer- und Computername werden standardmäßig durch `<BENUTZER>` und `<PC-NAME>` ersetzt.
- Seriennummern, Lizenzschlüssel, WLAN-Daten, Browserverläufe oder Dateiinhalte werden **nicht** ausgelesen.
- Der Bericht enthält aber die Liste der installierten Programme und Autostart-Einträge. **Bitte vor dem Weitergeben kurz durchsehen.**

## Wie es weitergeht

Den Bericht (oder nur die Zusammenfassung) an Claude zurückgeben. Daraus entsteht ein Maßnahmenplan mit Begründung und Rückgängig-Weg für jeden Schritt. Erst danach wird etwas geändert.

---

# Phase B: PC-Optimierung (nur mit Bestätigung)

**`PC-Optimierung-starten.bat`** (am besten mit Rechtsklick → „Als Administrator ausführen“) prüft fünf bewährte, risikoarme Maßnahmen. Es zeigt zuerst nur an, was möglich wäre, und fragt danach **jede Maßnahme einzeln** ab. Ohne `j` ändert sich nichts.

| Nr. | Maßnahme | Wann angeboten | Umkehrbar |
|---|---|---|---|
| 1 | Energieplan „Energiesparmodus“ → „Ausbalanciert“ | nur wenn Energiesparmodus aktiv | ja |
| 2 | Ausgewählte Autostart-Programme deaktivieren (wie im Task-Manager) | du wählst die Nummern selbst | ja |
| 3 | TRIM für SSDs einschalten und einmal ausführen | nur wenn TRIM aus ist und Windows auf einer SSD liegt | ja |
| 4 | Temporäre Dateien löschen, die älter als 3 Tage sind | wenn vorhanden | **nein** |
| 5 | Papierkorb leeren | wenn nicht leer | **nein** |

Absicherung:
- Vor der ersten Änderung wird ein **Wiederherstellungspunkt** angelegt (mit Adminrechten; Windows erlaubt höchstens einen pro 24 Stunden).
- Jede umkehrbare Änderung landet in `Dokumente\PC-Optimierung\Rueckgaengig_<Datum>.json`. Rückgängig machen:
  ```powershell
  powershell -NoProfile -ExecutionPolicy Bypass -File .\pc-optimierung.ps1 -Rueckgaengig "<Pfad zur JSON-Datei>"
  ```
- Autostart-Einträge für Treiber und Sicherheit (Audio, Touchpad, Grafik, Defender …) werden mit *„besser aktiv lassen“* markiert.
- `-NurVorschau` zeigt nur an, was möglich wäre, und beendet sich dann.

**Bewusst nicht enthalten:** Registry-„Tuning“, das Abschalten von Defender, Windows Update oder Diensten und „Debloat“-Aktionen. Diese Eingriffe bringen kaum messbaren Nutzen und machen das System öfter instabil oder unsicher.

Empfohlene Reihenfolge: **Diagnose → Bericht an Claude → Optimierung → Neustart → Diagnose noch einmal** (Vergleich vorher/nachher).
