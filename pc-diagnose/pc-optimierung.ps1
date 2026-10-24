#Requires -Version 5.1
<#
.SYNOPSIS
    PC-Optimierung (Phase B) fuer Windows 10 und 11 - nur mit Bestaetigung.

.DESCRIPTION
    Prueft eine kleine Zahl bewaehrter, risikoarmer Massnahmen und zeigt zuerst
    eine Vorschau, was sich aendern wuerde. Danach wird JEDE Massnahme einzeln
    abgefragt. Ohne "j" passiert nichts.

    Massnahmen:
      1. Energieplan 'Energiesparmodus' -> 'Ausbalanciert'        (umkehrbar)
      2. Ausgewaehlte Autostart-Programme deaktivieren             (umkehrbar)
         - genau wie im Task-Manager; der Autostart-Eintrag selbst bleibt erhalten
      3. TRIM fuer SSDs einschalten, falls deaktiviert             (umkehrbar)
      4. Alte temporaere Dateien loeschen (aelter als 3 Tage)      (nicht umkehrbar)
      5. Papierkorb leeren                                          (nicht umkehrbar)

    Bewusst NICHT enthalten: Registry-"Tuning", Abschalten von Defender,
    Windows Update oder Diensten, "Debloat"-Aktionen.

    Vor der ersten Aenderung wird (mit Administratorrechten) ein
    Wiederherstellungspunkt angelegt. Jede umkehrbare Aenderung wird in einer
    Rueckgaengig-Datei protokolliert:
        Dokumente\PC-Optimierung\Rueckgaengig_<Datum>.json

    Hinweis: Der Quelltext enthaelt absichtlich keine Umlaute, damit er in
    Windows PowerShell 5.1 unabhaengig von der Dateikodierung funktioniert.

.PARAMETER NurVorschau
    Nur anzeigen, was moeglich waere, und danach beenden.

.PARAMETER Rueckgaengig
    Pfad zu einer Rueckgaengig-Datei. Macht die darin protokollierten
    Aenderungen in umgekehrter Reihenfolge rueckgaengig.

.PARAMETER OhneWiederherstellungspunkt
    Keinen Wiederherstellungspunkt anlegen.

.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File .\pc-optimierung.ps1 -NurVorschau

.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File .\pc-optimierung.ps1 -Rueckgaengig "$env:USERPROFILE\Documents\PC-Optimierung\Rueckgaengig_2026-10-24_1530.json"
#>
[CmdletBinding()]
param(
    [switch]$NurVorschau,
    [string]$Rueckgaengig,
    [switch]$OhneWiederherstellungspunkt
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$SkriptVersion = '1.0'

if ($env:OS -ne 'Windows_NT') {
    Write-Error 'Dieses Skript laeuft nur unter Windows.'
    exit 1
}

$IstAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)

$PlanEnergiesparen = 'a1841308-3541-4fab-bc81-f71556f20b4a'
$PlanAusbalanciert = '381b4222-f694-41f0-9685-ff5bb260df2e'
$ApprovedBasis = 'Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved'

# Autostart-Eintraege, die meist fuer Hardware oder Sicherheit gebraucht werden
$BesserAktivMuster = 'SecurityHealth|Defender|Realtek|Synaptics|ELAN|Alps|igfx|Intel|NVIDIA|AMD|Radeon|Audio|Touchpad|Bluetooth|Logitech|Dolby|Waves|Conexant|IAStor|RST|Thunderbolt'

# ---------------------------------------------------------------------------
#  Hilfsfunktionen
# ---------------------------------------------------------------------------

function Write-Titel {
    param([string]$Text)
    Write-Host ''
    Write-Host $Text -ForegroundColor Cyan
    Write-Host ('-' * $Text.Length) -ForegroundColor Cyan
}

function Confirm-Schritt {
    param([string]$Frage)
    while ($true) {
        $antwort = (Read-Host "$Frage (j/n)").Trim().ToLower()
        if ($antwort -in 'j', 'ja', 'y', 'yes') { return $true }
        if ($antwort -in 'n', 'nein', 'no', '') { return $false }
    }
}

function Get-RegWert {
    param([string]$Pfad, [string]$Name)
    try { return (Get-ItemProperty -LiteralPath $Pfad -Name $Name -ErrorAction Stop).$Name }
    catch { return $null }
}

function Format-Groesse {
    param($Bytes)
    if ($null -eq $Bytes) { return 'n/a' }
    $b = [double]$Bytes
    if ($b -ge 1GB) { return '{0:N1} GB' -f ($b / 1GB) }
    if ($b -ge 1MB) { return '{0:N0} MB' -f ($b / 1MB) }
    return '{0:N0} KB' -f ($b / 1KB)
}

function Get-Gekuerzt {
    param([string]$Text, [int]$Max = 70)
    if ($Text.Length -gt $Max) { return $Text.Substring(0, $Max - 3) + '...' }
    return $Text
}

function Get-AktiverEnergieplan {
    $ErrorActionPreference = 'Continue'
    $text = (& powercfg.exe /getactivescheme) -join ' '
    if ($text -match '([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\s*\(([^)]*)\)') {
        return [pscustomobject]@{ Guid = $Matches[1].ToLower(); Name = $Matches[2] }
    }
    return $null
}

function Set-Energieplan {
    param([string]$Guid)
    $ErrorActionPreference = 'Continue'
    & powercfg.exe /setactive $Guid
    if ($LASTEXITCODE -ne 0) { throw "powercfg /setactive $Guid ist fehlgeschlagen (Code $LASTEXITCODE)." }
}

# TRIM-Status: $true = an, $false = aus, $null = unbekannt (z.B. ohne Adminrechte)
function Get-TrimAktiv {
    $ErrorActionPreference = 'Continue'
    $ausgabe = (& fsutil.exe behavior query DisableDeleteNotify) -join "`n"
    if ($ausgabe -match 'NTFS\s+DisableDeleteNotify\s*=\s*(\d)' -or $ausgabe -match 'DisableDeleteNotify\s*=\s*(\d)') {
        return ($Matches[1] -eq '0')
    }
    return $null
}

function Set-TrimDeaktiviert {
    param([int]$Wert)
    $ErrorActionPreference = 'Continue'
    & fsutil.exe behavior set DisableDeleteNotify $Wert | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "fsutil behavior set DisableDeleteNotify $Wert ist fehlgeschlagen (Code $LASTEXITCODE)." }
}

function Test-SystemlaufwerkIstSsd {
    try {
        $nr = (Get-Partition -DriveLetter $env:SystemDrive.TrimEnd(':')).DiskNumber
        $disk = Get-PhysicalDisk | Where-Object { "$($_.DeviceId)" -eq "$nr" } | Select-Object -First 1
        return ("$($disk.MediaType)" -in 'SSD', '4') -or ("$($disk.BusType)" -in 'NVMe', '17')
    }
    catch { return $false }
}

# Ein-/Aus-Status wie im Task-Manager: gerades erstes Byte = aktiv, kein Wert = aktiv
function Test-AutostartAktiv {
    param([string]$ApprovedPfad, [string]$Name)
    $v = Get-RegWert $ApprovedPfad $Name
    if ($v -is [byte[]] -and $v.Length -gt 0) { return (($v[0] -band 1) -eq 0) }
    return $true
}

function Get-AutostartEintraege {
    $quellen = @(
        @{ Run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'; Approved = "HKCU:\$ApprovedBasis\Run"; Admin = $false; Ort = 'Benutzer' }
        @{ Run = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run'; Approved = "HKLM:\$ApprovedBasis\Run"; Admin = $true; Ort = 'Alle Benutzer' }
        @{ Run = 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run'; Approved = "HKLM:\$ApprovedBasis\Run32"; Admin = $true; Ort = 'Alle Benutzer (32 Bit)' }
    )
    foreach ($q in $quellen) {
        if (-not (Test-Path -LiteralPath $q.Run)) { continue }
        $schluessel = Get-Item -LiteralPath $q.Run
        foreach ($n in $schluessel.GetValueNames()) {
            if (-not $n) { continue }
            [pscustomobject]@{
                Name         = $n
                Befehl       = "$($schluessel.GetValue($n))"
                Ort          = $q.Ort
                ApprovedPfad = $q.Approved
                BrauchtAdmin = $q.Admin
                Aktiv        = Test-AutostartAktiv $q.Approved $n
            }
        }
    }
    $ordner = @(
        @{ Pfad = [Environment]::GetFolderPath('Startup'); Approved = "HKCU:\$ApprovedBasis\StartupFolder"; Admin = $false; Ort = 'Autostart-Ordner (Benutzer)' }
        @{ Pfad = [Environment]::GetFolderPath('CommonStartup'); Approved = "HKLM:\$ApprovedBasis\StartupFolder"; Admin = $true; Ort = 'Autostart-Ordner (alle)' }
    )
    foreach ($o in $ordner) {
        if (-not $o.Pfad -or -not (Test-Path -LiteralPath $o.Pfad)) { continue }
        foreach ($f in @(Get-ChildItem -LiteralPath $o.Pfad -File -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne 'desktop.ini' })) {
            [pscustomobject]@{
                Name         = $f.Name
                Befehl       = $f.FullName
                Ort          = $o.Ort
                ApprovedPfad = $o.Approved
                BrauchtAdmin = $o.Admin
                Aktiv        = Test-AutostartAktiv $o.Approved $f.Name
            }
        }
    }
}

function Get-AlteTempDateien {
    $grenze = (Get-Date).AddDays(-3)
    $ordner = @($env:TEMP)
    if ($IstAdmin) { $ordner += (Join-Path $env:windir 'Temp') }
    foreach ($o in $ordner) {
        if (-not $o -or -not (Test-Path -LiteralPath $o)) { continue }
        Get-ChildItem -LiteralPath $o -Recurse -Force -File -ErrorAction SilentlyContinue |
            Where-Object { $_.LastWriteTime -lt $grenze }
    }
}

function Get-PapierkorbGroesse {
    try {
        $summe = 0.0
        $anzahl = 0
        foreach ($item in @((New-Object -ComObject Shell.Application).NameSpace(10).Items())) {
            $summe += [double]$item.ExtendedProperty('Size')
            $anzahl++
        }
        return [pscustomobject]@{ Anzahl = $anzahl; Groesse = $summe }
    }
    catch { return $null }
}

# ---------------------------------------------------------------------------
#  Rueckgaengig-Protokoll
# ---------------------------------------------------------------------------

$ProtokollOrdner = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'PC-Optimierung'
$ProtokollDatei = Join-Path $ProtokollOrdner ('Rueckgaengig_{0:yyyy-MM-dd_HHmm}.json' -f (Get-Date))
$Protokoll = New-Object System.Collections.Generic.List[object]

function Save-Protokoll {
    if (-not (Test-Path -LiteralPath $ProtokollOrdner)) { New-Item -ItemType Directory -Path $ProtokollOrdner | Out-Null }
    $daten = [pscustomobject]@{
        Version  = $SkriptVersion
        Erstellt = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
        Schritte = $Protokoll.ToArray()
    }
    $daten | ConvertTo-Json -Depth 5 | Out-File -LiteralPath $ProtokollDatei -Encoding UTF8
}

function Add-Protokoll {
    param([hashtable]$Eintrag)
    $Protokoll.Add([pscustomobject]$Eintrag)
    Save-Protokoll
}

# ---------------------------------------------------------------------------
#  Modus: Rueckgaengig machen
# ---------------------------------------------------------------------------

if ($Rueckgaengig) {
    Write-Titel 'PC-Optimierung rueckgaengig machen'
    if (-not (Test-Path -LiteralPath $Rueckgaengig)) {
        Write-Error "Datei nicht gefunden: $Rueckgaengig"
        exit 1
    }
    $daten = Get-Content -LiteralPath $Rueckgaengig -Raw | ConvertFrom-Json
    $schritte = @($daten.Schritte)
    [array]::Reverse($schritte)
    if ($schritte.Count -eq 0) {
        Write-Host 'Die Datei enthaelt keine Aenderungen.'
        exit 0
    }
    Write-Host ("Protokoll vom {0} mit {1} Aenderung(en):" -f $daten.Erstellt, $schritte.Count)
    foreach ($s in $schritte) { Write-Host ("  - {0}" -f $s.Beschreibung) }
    Write-Host ''
    if (-not (Confirm-Schritt 'Alle diese Aenderungen rueckgaengig machen?')) {
        Write-Host 'Abgebrochen, nichts geaendert.'
        exit 0
    }
    $fehler = 0
    foreach ($s in $schritte) {
        try {
            switch ($s.Typ) {
                'Energieplan' { Set-Energieplan $s.Vorher }
                'TRIM' { Set-TrimDeaktiviert ([int]$s.Vorher) }
                'Autostart' {
                    if ($s.Vorher) {
                        Set-ItemProperty -LiteralPath $s.Pfad -Name $s.Name -Value ([Convert]::FromBase64String($s.Vorher)) -Type Binary
                    }
                    else {
                        Remove-ItemProperty -LiteralPath $s.Pfad -Name $s.Name -ErrorAction SilentlyContinue
                    }
                }
                default { throw "Unbekannter Typ '$($s.Typ)'." }
            }
            Write-Host ("  OK:     {0}" -f $s.Beschreibung) -ForegroundColor Green
        }
        catch {
            $fehler++
            Write-Host ("  FEHLER: {0} - {1}" -f $s.Beschreibung, $_.Exception.Message) -ForegroundColor Red
        }
    }
    Write-Host ''
    if ($fehler) { Write-Host "$fehler Schritt(e) fehlgeschlagen. Fuer Aenderungen an 'Alle Benutzer', Energieplan oder TRIM evtl. als Administrator starten." -ForegroundColor Yellow }
    else { Write-Host 'Alle Aenderungen wurden rueckgaengig gemacht.' -ForegroundColor Green }
    exit 0
}

# ---------------------------------------------------------------------------
#  Bestandsaufnahme (liest nur)
# ---------------------------------------------------------------------------

Write-Titel "PC-Optimierung $SkriptVersion - Bestandsaufnahme (es wird noch nichts geaendert)"
if (-not $IstAdmin) {
    Write-Host 'Ohne Administratorrechte: Wiederherstellungspunkt, TRIM, Windows-Temp und Autostart fuer alle Benutzer sind nicht moeglich.' -ForegroundColor Yellow
}

$plan = Get-AktiverEnergieplan
$energieNoetig = $plan -and $plan.Guid -eq $PlanEnergiesparen

$autostart = @(Get-AutostartEintraege | Where-Object { $_.Aktiv })
$autostartMoeglich = @($autostart | Where-Object { $IstAdmin -or -not $_.BrauchtAdmin })

$trimAktiv = if ($IstAdmin) { Get-TrimAktiv } else { $null }
$trimNoetig = ($trimAktiv -eq $false) -and (Test-SystemlaufwerkIstSsd)

$tempDateien = @(Get-AlteTempDateien)
$tempGroesse = [double]($tempDateien | Measure-Object Length -Sum).Sum

$papierkorb = Get-PapierkorbGroesse

Write-Host ''
Write-Host ('1. Energieplan:       ' + $(if (-not $plan) { 'unbekannt' } elseif ($energieNoetig) { "'$($plan.Name)' -> Wechsel auf 'Ausbalanciert' moeglich" } else { "'$($plan.Name)' - keine Aenderung noetig" }))
Write-Host ("2. Autostart:         {0} aktive Eintraege, davon {1} hier aenderbar" -f $autostart.Count, $autostartMoeglich.Count)
Write-Host ('3. TRIM:              ' + $(if ($null -eq $trimAktiv) { 'nur mit Adminrechten pruefbar' } elseif ($trimNoetig) { 'AUS -> Einschalten moeglich' } else { 'an - keine Aenderung noetig' }))
Write-Host ("4. Alte Temp-Dateien: {0} Dateien, {1}" -f $tempDateien.Count, (Format-Groesse $tempGroesse))
Write-Host ('5. Papierkorb:        ' + $(if ($papierkorb) { "{0} Elemente, {1}" -f $papierkorb.Anzahl, (Format-Groesse $papierkorb.Groesse) } else { 'unbekannt' }))

if ($NurVorschau) {
    Write-Host ''
    Write-Host 'Nur Vorschau (-NurVorschau): nichts geaendert.' -ForegroundColor Green
    exit 0
}

Write-Host ''
if (-not (Confirm-Schritt 'Massnahmen jetzt einzeln durchgehen? Jede wird vorher noch einmal abgefragt.')) {
    Write-Host 'Abgebrochen, nichts geaendert.'
    exit 0
}

# ---------------------------------------------------------------------------
#  Wiederherstellungspunkt
# ---------------------------------------------------------------------------

if ($IstAdmin -and -not $OhneWiederherstellungspunkt) {
    Write-Titel 'Wiederherstellungspunkt'
    try {
        $warnungen = $null
        Checkpoint-Computer -Description 'Vor PC-Optimierung (Claude)' -RestorePointType MODIFY_SETTINGS -WarningVariable warnungen -WarningAction SilentlyContinue
        if ($warnungen) { Write-Host "Kein neuer Punkt angelegt: $($warnungen[0]) (Windows erlaubt nur einen pro 24 Stunden.)" -ForegroundColor Yellow }
        else { Write-Host 'Wiederherstellungspunkt angelegt.' -ForegroundColor Green }
    }
    catch {
        Write-Host "Wiederherstellungspunkt nicht moeglich: $($_.Exception.Message)" -ForegroundColor Yellow
        Write-Host 'Meist ist der Computerschutz fuer Laufwerk C: ausgeschaltet. Die umkehrbaren Massnahmen werden trotzdem protokolliert.'
        if (-not (Confirm-Schritt 'Trotzdem fortfahren?')) { exit 0 }
    }
}

$geaendert = 0

# ---------------------------------------------------------------------------
#  1. Energieplan
# ---------------------------------------------------------------------------

if ($energieNoetig) {
    Write-Titel '1. Energieplan'
    Write-Host "Aktiv ist '$($plan.Name)'. Dieser Plan drosselt den Prozessor dauerhaft."
    Write-Host "'Ausbalanciert' gibt volle Leistung bei Bedarf und spart im Leerlauf trotzdem Strom."
    if (Confirm-Schritt "Auf 'Ausbalanciert' umstellen?") {
        try {
            Set-Energieplan $PlanAusbalanciert
            Add-Protokoll @{ Typ = 'Energieplan'; Vorher = $plan.Guid; Beschreibung = "Energieplan zurueck auf '$($plan.Name)'" }
            Write-Host 'Erledigt.' -ForegroundColor Green
            $geaendert++
        }
        catch { Write-Host "Fehler: $($_.Exception.Message)" -ForegroundColor Red }
    }
}

# ---------------------------------------------------------------------------
#  2. Autostart
# ---------------------------------------------------------------------------

if ($autostartMoeglich.Count -gt 0) {
    Write-Titel '2. Autostart-Programme'
    Write-Host 'Deaktivieren wirkt genau wie im Task-Manager: Das Programm bleibt installiert und'
    Write-Host 'startet nur nicht mehr automatisch. Es laesst sich jederzeit wieder einschalten.'
    Write-Host ''
    for ($i = 0; $i -lt $autostartMoeglich.Count; $i++) {
        $e = $autostartMoeglich[$i]
        $markierung = if ("$($e.Name) $($e.Befehl)" -match $BesserAktivMuster) { '  [Treiber/Sicherheit - besser aktiv lassen]' } else { '' }
        Write-Host ('{0,3}. {1}{2}' -f ($i + 1), $e.Name, $markierung)
        Write-Host ('       {0} | {1}' -f $e.Ort, (Get-Gekuerzt $e.Befehl 80)) -ForegroundColor DarkGray
    }
    Write-Host ''
    $auswahl = Read-Host 'Nummern der zu deaktivierenden Programme (z.B. 2,5,7), leer = keine'
    $nummern = @($auswahl -split '[,; ]+' | Where-Object { $_ -match '^\d+$' } | ForEach-Object { [int]$_ } |
            Where-Object { $_ -ge 1 -and $_ -le $autostartMoeglich.Count } | Sort-Object -Unique)
    if ($nummern.Count -gt 0) {
        Write-Host ''
        Write-Host 'Ausgewaehlt:'
        foreach ($n in $nummern) { Write-Host ("  - {0}" -f $autostartMoeglich[$n - 1].Name) }
        if (Confirm-Schritt 'Diese Programme aus dem Autostart nehmen?') {
            foreach ($n in $nummern) {
                $e = $autostartMoeglich[$n - 1]
                try {
                    $vorher = Get-RegWert $e.ApprovedPfad $e.Name
                    if (-not (Test-Path -LiteralPath $e.ApprovedPfad)) { New-Item -Path $e.ApprovedPfad -Force | Out-Null }
                    $wert = [byte[]](@(3, 0, 0, 0) + [BitConverter]::GetBytes((Get-Date).ToFileTime()))
                    Set-ItemProperty -LiteralPath $e.ApprovedPfad -Name $e.Name -Value $wert -Type Binary
                    Add-Protokoll @{
                        Typ          = 'Autostart'
                        Pfad         = $e.ApprovedPfad
                        Name         = $e.Name
                        Vorher       = $(if ($vorher -is [byte[]]) { [Convert]::ToBase64String($vorher) } else { $null })
                        Beschreibung = "Autostart wieder aktivieren: $($e.Name)"
                    }
                    Write-Host ("  Deaktiviert: {0}" -f $e.Name) -ForegroundColor Green
                    $geaendert++
                }
                catch { Write-Host ("  Fehler bei {0}: {1}" -f $e.Name, $_.Exception.Message) -ForegroundColor Red }
            }
        }
    }
}

# ---------------------------------------------------------------------------
#  3. TRIM
# ---------------------------------------------------------------------------

if ($trimNoetig) {
    Write-Titel '3. TRIM fuer SSDs'
    Write-Host 'TRIM ist ausgeschaltet. Ohne TRIM werden SSDs mit der Zeit langsamer.'
    Write-Host 'Windows schaltet es normalerweise selbst ein; hier wird der Standard wiederhergestellt.'
    if (Confirm-Schritt 'TRIM einschalten und einmalig ausfuehren?') {
        try {
            Set-TrimDeaktiviert 0
            Add-Protokoll @{ Typ = 'TRIM'; Vorher = 1; Beschreibung = 'TRIM wieder ausschalten' }
            Write-Host 'TRIM eingeschaltet. Fuehre TRIM auf dem Systemlaufwerk aus ...' -ForegroundColor Green
            Optimize-Volume -DriveLetter $env:SystemDrive.TrimEnd(':') -ReTrim
            Write-Host 'Erledigt.' -ForegroundColor Green
            $geaendert++
        }
        catch { Write-Host "Fehler: $($_.Exception.Message)" -ForegroundColor Red }
    }
}

# ---------------------------------------------------------------------------
#  4. Temporaere Dateien
# ---------------------------------------------------------------------------

if ($tempDateien.Count -gt 0) {
    Write-Titel '4. Alte temporaere Dateien'
    Write-Host ("{0} Dateien ({1}), die seit mehr als 3 Tagen nicht veraendert wurden." -f $tempDateien.Count, (Format-Groesse $tempGroesse))
    Write-Host 'Programme legen dort Zwischendateien ab; alte davon werden nicht mehr gebraucht.'
    Write-Host 'Dateien, die gerade benutzt werden, bleiben automatisch stehen.'
    Write-Host 'ACHTUNG: Loeschen ist NICHT umkehrbar.' -ForegroundColor Yellow
    if (Confirm-Schritt 'Diese Dateien loeschen?') {
        $frei = 0.0
        $geloescht = 0
        foreach ($f in $tempDateien) {
            try {
                $laenge = $f.Length
                Remove-Item -LiteralPath $f.FullName -Force -ErrorAction Stop
                $frei += $laenge
                $geloescht++
            }
            catch { }
        }
        Write-Host ("{0} Dateien geloescht, {1} freigegeben ({2} waren in Benutzung und bleiben)." -f $geloescht, (Format-Groesse $frei), ($tempDateien.Count - $geloescht)) -ForegroundColor Green
        if ($geloescht) { $geaendert++ }
    }
}

# ---------------------------------------------------------------------------
#  5. Papierkorb
# ---------------------------------------------------------------------------

if ($papierkorb -and $papierkorb.Anzahl -gt 0) {
    Write-Titel '5. Papierkorb'
    Write-Host ("Der Papierkorb enthaelt {0} Elemente ({1})." -f $papierkorb.Anzahl, (Format-Groesse $papierkorb.Groesse))
    Write-Host 'ACHTUNG: Danach lassen sich diese Dateien nicht mehr wiederherstellen.' -ForegroundColor Yellow
    if (Confirm-Schritt 'Papierkorb leeren?') {
        try {
            Clear-RecycleBin -Force
            Write-Host 'Papierkorb geleert.' -ForegroundColor Green
            $geaendert++
        }
        catch { Write-Host "Fehler: $($_.Exception.Message)" -ForegroundColor Red }
    }
}

# ---------------------------------------------------------------------------
#  Abschluss
# ---------------------------------------------------------------------------

Write-Titel 'Fertig'
Write-Host ("{0} Massnahme(n) ausgefuehrt." -f $geaendert)
if ($Protokoll.Count -gt 0) {
    Write-Host ''
    Write-Host 'Rueckgaengig-Datei:' -ForegroundColor Green
    Write-Host "  $ProtokollDatei"
    Write-Host 'Zum Rueckgaengigmachen:'
    Write-Host "  powershell -NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Rueckgaengig `"$ProtokollDatei`""
}
if ($geaendert -gt 0) {
    Write-Host ''
    Write-Host 'Empfehlung: PC einmal NEU STARTEN (nicht nur herunterfahren) und danach die'
    Write-Host 'PC-Diagnose erneut laufen lassen, um vorher und nachher zu vergleichen.'
}
