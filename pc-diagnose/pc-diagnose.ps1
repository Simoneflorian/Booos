#Requires -Version 5.1
<#
.SYNOPSIS
    PC-Diagnose (nur lesen) fuer Windows 10 und 11.

.DESCRIPTION
    Sammelt Informationen zu Hardware, Auslastung, Autostart, Datentraegern,
    Energieeinstellungen, Sicherheit und Stabilitaet und schreibt daraus einen
    Bericht (Textdatei im Markdown-Format) auf den Desktop. Am Anfang des
    Berichts steht eine Zusammenfassung der auffaelligen Punkte.

    Das Skript AENDERT NICHTS am System. Es liest nur Einstellungen,
    Leistungsindikatoren und Ereignisprotokolle aus. Die einzige Datei, die
    geschrieben wird, ist der Bericht selbst.

    Ohne Administratorrechte funktioniert fast alles. Mit Administratorrechten
    kommen Bootzeiten, SSD-Zustandswerte, TRIM-Status und Temperaturen hinzu.

    Hinweis: Der Quelltext enthaelt absichtlich keine Umlaute, damit er in
    Windows PowerShell 5.1 unabhaengig von der Dateikodierung funktioniert.

.PARAMETER Ausgabe
    Pfad der Berichtsdatei. Standard: Desktop\PC-Diagnose_<Datum>.txt

.PARAMETER NichtAnonymisieren
    Benutzername und Computername NICHT durch Platzhalter ersetzen.

.PARAMETER Schnell
    Ordnergroessen (Temp, Downloads, Papierkorb ...) nicht berechnen.

.PARAMETER NichtOeffnen
    Bericht am Ende nicht automatisch im Editor oeffnen.

.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File .\pc-diagnose.ps1
#>
[CmdletBinding()]
param(
    [string]$Ausgabe,
    [switch]$NichtAnonymisieren,
    [switch]$Schnell,
    [switch]$NichtOeffnen
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$SkriptVersion = '1.0'
$Start = Get-Date

if ($env:OS -ne 'Windows_NT') {
    Write-Error 'Dieses Skript laeuft nur unter Windows.'
    exit 1
}

if (-not $Ausgabe) {
    $desktop = [Environment]::GetFolderPath('Desktop')
    if (-not $desktop -or -not (Test-Path -LiteralPath $desktop)) { $desktop = $env:USERPROFILE }
    $Ausgabe = Join-Path $desktop ('PC-Diagnose_{0:yyyy-MM-dd_HHmm}.txt' -f $Start)
}

$IstAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)

# ---------------------------------------------------------------------------
#  Hilfsfunktionen fuer den Bericht
# ---------------------------------------------------------------------------

$Bericht = New-Object System.Collections.Generic.List[string]
$Befunde = New-Object System.Collections.Generic.List[object]
$Info = @{}
$Schritt = 0
$script:physListe = @()
$script:storeListe = @()
$script:aktiveAV = 0
$script:avGelesen = $false

function Add-Zeile {
    param([string]$Text = '')
    $Bericht.Add($Text)
}

function Add-Unterabschnitt {
    param([string]$Titel)
    $Bericht.Add('')
    $Bericht.Add("### $Titel")
    $Bericht.Add('')
}

function Add-Wert {
    param([string]$Name, $Wert)
    if ($null -eq $Wert -or "$Wert" -eq '') { $Wert = 'n/a' }
    $Bericht.Add("- **${Name}:** $Wert")
}

function Add-Befund {
    param(
        [ValidateSet('Kritisch', 'Warnung', 'Hinweis')][string]$Stufe,
        [string]$Bereich,
        [string]$Text
    )
    $Befunde.Add([pscustomobject]@{ Stufe = $Stufe; Bereich = $Bereich; Befund = $Text })
}

function Add-Tabelle {
    param([object[]]$Zeilen, [string[]]$Spalten)
    $Zeilen = @($Zeilen | Where-Object { $null -ne $_ })
    if ($Bericht.Count -gt 0 -and $Bericht[$Bericht.Count - 1] -ne '') { $Bericht.Add('') }
    if ($Zeilen.Count -eq 0) {
        $Bericht.Add('_(keine Eintraege)_')
        return
    }
    if (-not $Spalten) { $Spalten = @($Zeilen[0].PSObject.Properties | ForEach-Object { $_.Name }) }
    $Bericht.Add('| ' + ($Spalten -join ' | ') + ' |')
    $Bericht.Add('|' + ((@($Spalten) | ForEach-Object { '---' }) -join '|') + '|')
    foreach ($z in $Zeilen) {
        $zellen = foreach ($s in $Spalten) {
            $wert = $z.$s
            if ($null -eq $wert) { '' } else { ([string]$wert -replace '\|', '/' -replace '\r?\n', ' ').Trim() }
        }
        $Bericht.Add('| ' + (@($zellen) -join ' | ') + ' |')
    }
    $Bericht.Add('')
}

# Fuehrt einen Berichtsabschnitt aus. Fehler brechen nur diesen Abschnitt ab.
function Invoke-Abschnitt {
    param([string]$Titel, [scriptblock]$Code)
    $script:Schritt++
    Write-Host ('[{0,2}] {1} ...' -f $script:Schritt, $Titel)
    $Bericht.Add('')
    $Bericht.Add("## $Titel")
    $Bericht.Add('')
    try { & $Code }
    catch { $Bericht.Add("_Fehler beim Auslesen: $($_.Exception.Message)_") }
}

# Fuehrt einen Teil eines Abschnitts aus. Fehler werden vermerkt, der Rest laeuft weiter.
function Invoke-Teil {
    param([string]$Name, [scriptblock]$Code)
    try { & $Code }
    catch { $Bericht.Add("_${Name}: nicht verfuegbar ($($_.Exception.Message))_") }
}

function Format-Groesse {
    param($Bytes)
    if ($null -eq $Bytes) { return 'n/a' }
    $b = [double]$Bytes
    if ($b -ge 1TB) { return '{0:N1} TB' -f ($b / 1TB) }
    if ($b -ge 1GB) { return '{0:N1} GB' -f ($b / 1GB) }
    if ($b -ge 1MB) { return '{0:N0} MB' -f ($b / 1MB) }
    return '{0:N0} KB' -f ($b / 1KB)
}

function Format-Datum {
    param($Datum)
    if ($null -eq $Datum -or $Datum -isnot [datetime]) { return 'n/a' }
    return $Datum.ToString('dd.MM.yyyy')
}

function Get-Gekuerzt {
    param([string]$Text, [int]$Max = 80)
    if ($Text.Length -gt $Max) { return $Text.Substring(0, $Max - 3) + '...' }
    return $Text
}

function Get-RegWert {
    param([string]$Pfad, [string]$Name)
    try { return (Get-ItemProperty -LiteralPath $Pfad -Name $Name -ErrorAction Stop).$Name }
    catch { return $null }
}

function Get-Ordnergroesse {
    param([string]$Pfad)
    if (-not $Pfad -or -not (Test-Path -LiteralPath $Pfad)) { return $null }
    $summe = 0L
    Get-ChildItem -LiteralPath $Pfad -Recurse -Force -File -ErrorAction SilentlyContinue |
        ForEach-Object { $summe += $_.Length }
    return $summe
}

# Anzahl Ereignisse; 0 wenn keine gefunden, $null wenn kein Zugriff.
function Get-EreignisAnzahl {
    param([hashtable]$Filter)
    try { return @(Get-WinEvent -FilterHashtable $Filter -ErrorAction Stop).Count }
    catch {
        if ($_.FullyQualifiedErrorId -like 'NoMatching*') { return 0 }
        return $null
    }
}

function Get-EreignisDaten {
    param($Ereignis)
    $daten = @{}
    $xml = [xml]$Ereignis.ToXml()
    foreach ($d in @($xml.Event.EventData.Data)) {
        if ($d -and $d.Name) { $daten[$d.Name] = $d.'#text' }
    }
    return $daten
}

# Storage-Cmdlets liefern je nach Windows-Version Text oder Zahlencodes.
function Get-Klartext {
    param($Wert, [hashtable]$Tabelle)
    if ($null -eq $Wert) { return 'n/a' }
    $s = "$Wert"
    if ($s -match '^\d+$' -and $Tabelle.ContainsKey([int]$s)) { return $Tabelle[[int]$s] }
    return $s
}

$MedienTypen = @{ 0 = 'Unspecified'; 3 = 'HDD'; 4 = 'SSD'; 5 = 'SCM' }
$BusTypen = @{ 1 = 'SCSI'; 3 = 'ATA'; 7 = 'USB'; 8 = 'RAID'; 10 = 'SAS'; 11 = 'SATA'; 12 = 'SD'; 13 = 'MMC'; 17 = 'NVMe' }
$Zustaende = @{ 0 = 'Healthy'; 1 = 'Warning'; 2 = 'Unhealthy'; 5 = 'Unknown' }

# ---------------------------------------------------------------------------
#  Grunddaten, die mehrere Abschnitte brauchen
# ---------------------------------------------------------------------------

Write-Host ''
Write-Host 'PC-Diagnose (nur lesen) - es wird nichts veraendert.' -ForegroundColor Cyan
if (-not $IstAdmin) {
    Write-Host 'Ohne Administratorrechte gestartet: einige Werte (Bootzeiten, SSD-Zustand) fehlen.' -ForegroundColor Yellow
}
Write-Host ''

$Info.OS = Get-CimInstance Win32_OperatingSystem
$Info.CS = Get-CimInstance Win32_ComputerSystem
$Info.CPU = @(Get-CimInstance Win32_Processor)
$Info.LogischeKerne = [int](($Info.CPU | Measure-Object NumberOfLogicalProcessors -Sum).Sum)
if ($Info.LogischeKerne -lt 1) { $Info.LogischeKerne = 1 }
$Info.HatAkku = @(Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue).Count -gt 0
$Info.IstLaptop = ($Info.CS.PCSystemType -eq 2) -or $Info.HatAkku

# ---------------------------------------------------------------------------
#  1. System
# ---------------------------------------------------------------------------

Invoke-Abschnitt 'System' {
    $os = $Info.OS
    $cs = $Info.CS
    $nt = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
    $build = [int]$os.BuildNumber
    $ubr = Get-RegWert $nt 'UBR'
    $anzeigeVersion = Get-RegWert $nt 'DisplayVersion'
    if (-not $anzeigeVersion) { $anzeigeVersion = Get-RegWert $nt 'ReleaseId' }

    # Windows 11 meldet sich in der Caption korrekt, in ProductName aber teils als "Windows 10".
    $istWin11 = $build -ge 22000
    $betriebssystem = $os.Caption
    if ($istWin11) { $betriebssystem = $betriebssystem -replace 'Windows 10', 'Windows 11' }

    Add-Wert 'Betriebssystem' $betriebssystem
    Add-Wert 'Version' ("{0} (Build {1}.{2})" -f $anzeigeVersion, $build, $ubr)
    Add-Wert 'Architektur' $os.OSArchitecture
    Add-Wert 'Hersteller / Modell' ("{0} {1}" -f $cs.Manufacturer, $cs.Model)
    Add-Wert 'Geraetetyp' $(if ($Info.IstLaptop) { 'Laptop / Mobilgeraet' } else { 'Desktop' })
    Invoke-Teil 'BIOS' {
        $bios = Get-CimInstance Win32_BIOS
        Add-Wert 'BIOS/UEFI' ("{0}, Datum {1}" -f $bios.SMBIOSBIOSVersion, (Format-Datum $bios.ReleaseDate))
    }
    Add-Wert 'Installiert am' (Format-Datum $os.InstallDate)
    $laufzeit = (Get-Date) - $os.LastBootUpTime
    Add-Wert 'Letzter Neustart' ("{0:dd.MM.yyyy HH:mm} (vor {1} Tagen, {2} Std.)" -f $os.LastBootUpTime, $laufzeit.Days, $laufzeit.Hours)
    Add-Wert 'PowerShell' $PSVersionTable.PSVersion.ToString()

    if ($laufzeit.TotalDays -ge 7) {
        Add-Befund 'Hinweis' 'System' ("Der PC wurde seit {0} Tagen nicht neu gestartet. Mit aktiviertem Schnellstart setzt 'Herunterfahren' Windows nicht vollstaendig zurueck - nur 'Neu starten' tut das." -f $laufzeit.Days)
    }

    $istHomePro = $os.Caption -notmatch 'Enterprise|Education|LTSC|IoT'
    if (-not $istWin11) {
        Add-Befund 'Warnung' 'System' 'Windows 10: Der regulaere Support endete am 14.10.2025. Sicherheitsupdates gibt es nur noch ueber das ESU-Programm. Pruefen, ob der PC dafuer angemeldet ist, oder ein Upgrade auf Windows 11 erwaegen (falls die Hardware es unterstuetzt).'
    }
    elseif ($build -lt 26200 -and $istHomePro) {
        Add-Befund 'Warnung' 'System' ("Windows 11 Version {0} (Home/Pro) erhaelt keine Sicherheitsupdates mehr (24H2 endete am 13.10.2026). Update auf 25H2 oder neuer ueber Einstellungen > Windows Update." -f $anzeigeVersion)
    }
    elseif ($build -lt 26200) {
        Add-Befund 'Hinweis' 'System' ("Windows 11 Version {0}: Supportende fuer diese Edition pruefen (Microsoft Lifecycle)." -f $anzeigeVersion)
    }
}

# ---------------------------------------------------------------------------
#  2. Prozessor
# ---------------------------------------------------------------------------

Invoke-Abschnitt 'Prozessor (CPU)' {
    foreach ($c in $Info.CPU) {
        Add-Wert 'Modell' ($c.Name -replace '\s+', ' ').Trim()
        Add-Wert 'Kerne / Threads' ("{0} / {1}" -f $c.NumberOfCores, $c.NumberOfLogicalProcessors)
        Add-Wert 'Nenntakt' ("{0} MHz" -f $c.MaxClockSpeed)
    }

    $proben = for ($i = 0; $i -lt 5; $i++) {
        (Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'").PercentProcessorTime
        Start-Sleep -Milliseconds 800
    }
    $mittel = [math]::Round(($proben | Measure-Object -Average).Average, 0)
    Add-Wert 'Auslastung waehrend der Messung (5 Proben)' ("{0} % (Einzelwerte: {1})" -f $mittel, ($proben -join ', '))

    Invoke-Teil 'Taktdrosselung' {
        $pi = Get-CimInstance Win32_PerfFormattedData_Counters_ProcessorInformation -Filter "Name='_Total'"
        Add-Wert 'Aktuelle Leistung (% des Nenntakts, >100 = Turbo)' $pi.PercentProcessorPerformance
        Add-Wert 'Erlaubter Hoechsttakt (% des Maximums)' $pi.PercentofMaximumFrequency
        if ($pi.PercentofMaximumFrequency -and $pi.PercentofMaximumFrequency -lt 70) {
            Add-Befund 'Hinweis' 'CPU' ("Der Prozessor darf gerade nur {0} % seines Hoechsttakts nutzen (Energiesparmodus, Akkubetrieb oder Ueberhitzung)." -f $pi.PercentofMaximumFrequency)
        }
    }

    if ($mittel -ge 50) {
        Add-Befund 'Warnung' 'CPU' ("Hohe Grundlast: Der Prozessor war waehrend der Messung im Schnitt zu {0} % ausgelastet. Siehe Abschnitt 'Prozesse'." -f $mittel)
    }
}

# ---------------------------------------------------------------------------
#  3. Arbeitsspeicher
# ---------------------------------------------------------------------------

Invoke-Abschnitt 'Arbeitsspeicher (RAM)' {
    $gesamt = [double]$Info.CS.TotalPhysicalMemory
    $frei = [double]$Info.OS.FreePhysicalMemory * 1KB
    $belegt = [math]::Round((1 - $frei / $gesamt) * 100, 0)
    Add-Wert 'Nutzbar' (Format-Groesse $gesamt)
    Add-Wert 'Belegt' ("{0} % (frei: {1})" -f $belegt, (Format-Groesse $frei))

    Invoke-Teil 'Speicherzusage' {
        $mem = Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory
        Add-Wert 'Zugesicherter Speicher (Commit)' ("{0} von {1} ({2} %)" -f (Format-Groesse $mem.CommittedBytes), (Format-Groesse $mem.CommitLimit), $mem.PercentCommittedBytesInUse)
        if ($mem.PercentCommittedBytesInUse -ge 80) {
            Add-Befund 'Warnung' 'RAM' ("Der zugesicherte Speicher ist zu {0} % ausgeschoepft - Windows muss viel auslagern." -f $mem.PercentCommittedBytesInUse)
        }
    }

    Invoke-Teil 'Auslagerungsdatei' {
        $pf = @(Get-CimInstance Win32_PageFileUsage)
        foreach ($p in $pf) {
            Add-Wert ("Auslagerungsdatei {0}" -f $p.Name) ("{0} MB zugewiesen, aktuell {1} MB, Spitze {2} MB" -f $p.AllocatedBaseSize, $p.CurrentUsage, $p.PeakUsage)
        }
        if ($pf.Count -eq 0) { Add-Wert 'Auslagerungsdatei' 'keine (deaktiviert)' }
    }

    $module = @(Get-CimInstance Win32_PhysicalMemory)
    $steckplaetze = (Get-CimInstance Win32_PhysicalMemoryArray | Where-Object { $_.Use -eq 3 } | Measure-Object MemoryDevices -Sum).Sum
    Add-Wert 'Module / Steckplaetze' ("{0} / {1}" -f $module.Count, $(if ($steckplaetze) { $steckplaetze } else { 'unbekannt' }))
    Add-Unterabschnitt 'Speichermodule'
    Add-Tabelle ($module | ForEach-Object {
            [pscustomobject]@{
                Steckplatz       = $_.DeviceLocator
                Groesse          = Format-Groesse $_.Capacity
                'Takt MT/s'      = $_.Speed
                'Aktiv MT/s'     = $_.ConfiguredClockSpeed
                Hersteller       = "$($_.Manufacturer)".Trim()
                Teilenummer      = "$($_.PartNumber)".Trim()
            }
        })

    if ($gesamt -lt 7.5GB) {
        Add-Befund 'Warnung' 'RAM' ("Nur {0} Arbeitsspeicher. Fuer Windows 11 mit Browser und Office sind 16 GB empfehlenswert, 8 GB das Minimum." -f (Format-Groesse $gesamt))
    }
    if ($belegt -ge 85) {
        Add-Befund 'Warnung' 'RAM' ("Arbeitsspeicher zu {0} % belegt. Programme schliessen oder RAM aufruesten (freie Steckplaetze: siehe Abschnitt RAM)." -f $belegt)
    }
    if ($module.Count -eq 1 -and $steckplaetze -ge 2) {
        Add-Befund 'Hinweis' 'RAM' 'Nur ein Speichermodul bei mindestens zwei Steckplaetzen: Der Speicher laeuft vermutlich im Single-Channel-Modus. Ein zweites, gleiches Modul kann spuerbar Leistung bringen (besonders bei integrierter Grafik).'
    }
}

# ---------------------------------------------------------------------------
#  4. Datentraeger
# ---------------------------------------------------------------------------

Invoke-Abschnitt 'Datentraeger' {
    Invoke-Teil 'Physische Laufwerke' {
        $script:physListe = @(Get-PhysicalDisk | Sort-Object { [int]"$($_.DeviceId)" })
        Add-Unterabschnitt 'Physische Laufwerke'
        Add-Tabelle ($script:physListe | ForEach-Object {
                [pscustomobject]@{
                    Nr        = $_.DeviceId
                    Name      = $_.FriendlyName
                    Typ       = Get-Klartext $_.MediaType $MedienTypen
                    Anschluss = Get-Klartext $_.BusType $BusTypen
                    Groesse   = Format-Groesse $_.Size
                    Zustand   = Get-Klartext $_.HealthStatus $Zustaende
                }
            })
    }
    $phys = @($script:physListe)

    # Laufwerk, auf dem Windows liegt
    Invoke-Teil 'Systemlaufwerk' {
        $sysBuchstabe = $env:SystemDrive.TrimEnd(':')
        $nr = (Get-Partition -DriveLetter $sysBuchstabe).DiskNumber
        $sysDisk = $phys | Where-Object { "$($_.DeviceId)" -eq "$nr" } | Select-Object -First 1
        if ($sysDisk) {
            $typ = Get-Klartext $sysDisk.MediaType $MedienTypen
            $bus = Get-Klartext $sysDisk.BusType $BusTypen
            if ($typ -eq 'Unspecified' -and $bus -eq 'NVMe') { $typ = 'SSD' }
            Add-Zeile ''
            Add-Wert 'Windows liegt auf' ("{0} ({1}, {2})" -f $sysDisk.FriendlyName, $typ, $bus)
            if ($typ -eq 'HDD') {
                Add-Befund 'Kritisch' 'Datentraeger' 'Windows laeuft auf einer klassischen Festplatte (HDD). Das ist die haeufigste Ursache fuer einen traegen PC. Der Umstieg auf eine SSD bringt mit Abstand den groessten Leistungsgewinn.'
            }
        }
        foreach ($d in $phys) {
            $zustand = Get-Klartext $d.HealthStatus $Zustaende
            if ($zustand -notin 'Healthy', 'n/a', 'Unknown') {
                Add-Befund 'Kritisch' 'Datentraeger' ("Laufwerk '{0}' meldet Zustand '{1}'. Sofort eine Datensicherung machen!" -f $d.FriendlyName, $zustand)
            }
        }
    }

    if ($IstAdmin -and $phys.Count -gt 0) {
        Invoke-Teil 'SSD-/HDD-Zustandswerte' {
            Add-Unterabschnitt 'Zustandswerte (SMART)'
            $zeilen = foreach ($d in $phys) {
                $rc = $d | Get-StorageReliabilityCounter
                if ($rc.Wear -ge 80) {
                    Add-Befund 'Warnung' 'Datentraeger' ("SSD '{0}' ist zu {1} % abgenutzt. Ersatz einplanen und Datensicherung pruefen." -f $d.FriendlyName, $rc.Wear)
                }
                if ($rc.ReadErrorsUncorrected -gt 0) {
                    Add-Befund 'Warnung' 'Datentraeger' ("Laufwerk '{0}' meldet {1} nicht korrigierbare Lesefehler. Datensicherung machen!" -f $d.FriendlyName, $rc.ReadErrorsUncorrected)
                }
                if ($rc.Temperature -ge 70) {
                    Add-Befund 'Hinweis' 'Datentraeger' ("Laufwerk '{0}' ist {1} Grad C warm." -f $d.FriendlyName, $rc.Temperature)
                }
                [pscustomobject]@{
                    Name                   = $d.FriendlyName
                    'Temperatur (Grad C)'  = $rc.Temperature
                    'Abnutzung %'          = $rc.Wear
                    Betriebsstunden        = $rc.PowerOnHours
                    'Lesefehler (unkorr.)' = $rc.ReadErrorsUncorrected
                }
            }
            Add-Tabelle $zeilen
        }
    }

    Add-Unterabschnitt 'Laufwerke und freier Platz'
    $volumes = $null
    try {
        $volumes = @(Get-Volume | Where-Object { $_.DriveLetter -and $_.Size -gt 0 -and "$($_.DriveType)" -in 'Fixed', '3' } |
                ForEach-Object { [pscustomobject]@{ Buchstabe = "$($_.DriveLetter)"; Name = $_.FileSystemLabel; Dateisystem = $_.FileSystem; Groesse = [double]$_.Size; Frei = [double]$_.SizeRemaining } })
    }
    catch {
        $volumes = @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' |
                ForEach-Object { [pscustomobject]@{ Buchstabe = "$($_.DeviceID)".TrimEnd(':'); Name = $_.VolumeName; Dateisystem = $_.FileSystem; Groesse = [double]$_.Size; Frei = [double]$_.FreeSpace } })
    }
    $volumes = @($volumes | Sort-Object Buchstabe)
    Add-Tabelle ($volumes | ForEach-Object {
            [pscustomobject]@{
                Laufwerk    = "$($_.Buchstabe):"
                Name        = $_.Name
                Dateisystem = $_.Dateisystem
                Groesse     = Format-Groesse $_.Groesse
                Frei        = Format-Groesse $_.Frei
                'Frei %'    = [math]::Round($_.Frei / $_.Groesse * 100, 0)
            }
        })
    foreach ($v in $volumes) {
        $prozent = $v.Frei / $v.Groesse * 100
        $istSystem = ("$($v.Buchstabe):" -eq $env:SystemDrive)
        if ($istSystem -and ($prozent -lt 10 -or $v.Frei -lt 10GB)) {
            Add-Befund 'Kritisch' 'Datentraeger' ("Auf dem Systemlaufwerk {0}: sind nur noch {1} frei ({2:N0} %). Windows wird dadurch deutlich langsamer und Updates koennen scheitern." -f $v.Buchstabe, (Format-Groesse $v.Frei), $prozent)
        }
        elseif ($istSystem -and ($prozent -lt 15 -or $v.Frei -lt 25GB)) {
            Add-Befund 'Warnung' 'Datentraeger' ("Auf dem Systemlaufwerk {0}: wird der Platz knapp ({1} frei, {2:N0} %)." -f $v.Buchstabe, (Format-Groesse $v.Frei), $prozent)
        }
        elseif (-not $istSystem -and $prozent -lt 10) {
            Add-Befund 'Hinweis' 'Datentraeger' ("Laufwerk {0}: ist fast voll ({1:N0} % frei)." -f $v.Buchstabe, $prozent)
        }
    }

    Invoke-Teil 'TRIM-Status' {
        $ErrorActionPreference = 'Continue'
        $ausgabe = (& fsutil.exe behavior query DisableDeleteNotify) -join "`n"
        if ($ausgabe -match 'NTFS\s+DisableDeleteNotify\s*=\s*(\d)' -or $ausgabe -match 'DisableDeleteNotify\s*=\s*(\d)') {
            $trimAn = $Matches[1] -eq '0'
            Add-Zeile ''
            Add-Wert 'TRIM fuer SSDs (NTFS)' $(if ($trimAn) { 'aktiv' } else { 'DEAKTIVIERT' })
            if (-not $trimAn) {
                Add-Befund 'Warnung' 'Datentraeger' 'TRIM ist deaktiviert. SSDs werden dadurch mit der Zeit langsamer.'
            }
        }
        else {
            Add-Zeile ''
            Add-Wert 'TRIM fuer SSDs' 'nur mit Administratorrechten lesbar'
        }
    }
}

# ---------------------------------------------------------------------------
#  5. Grafik
# ---------------------------------------------------------------------------

Invoke-Abschnitt 'Grafik' {
    $gpus = @(Get-CimInstance Win32_VideoController | Where-Object { $_.Name -notmatch 'Remote Display|Mirage|Virtual Display' })
    Add-Tabelle ($gpus | ForEach-Object {
            [pscustomobject]@{
                Name         = $_.Name
                Treiber      = $_.DriverVersion
                Treiberdatum = Format-Datum $_.DriverDate
                Aufloesung   = $(if ($_.CurrentHorizontalResolution) { "$($_.CurrentHorizontalResolution) x $($_.CurrentVerticalResolution)" } else { '' })
                Hz           = $_.CurrentRefreshRate
            }
        })
    foreach ($g in $gpus) {
        if ($g.Name -match 'Basic Display|Standard-VGA|Basic Render') {
            Add-Befund 'Warnung' 'Grafik' ("Fuer '{0}' ist kein richtiger Grafiktreiber installiert. Treiber vom PC- oder Grafikkartenhersteller installieren." -f $g.Name)
        }
        elseif ($g.DriverDate -is [datetime] -and $g.DriverDate -lt (Get-Date).AddYears(-3)) {
            Add-Befund 'Hinweis' 'Grafik' ("Der Grafiktreiber fuer '{0}' ist vom {1} (aelter als 3 Jahre)." -f $g.Name, (Format-Datum $g.DriverDate))
        }
    }
    $hags = Get-RegWert 'HKLM:\SYSTEM\CurrentControlSet\Control\GraphicsDrivers' 'HwSchMode'
    Add-Zeile ''
    Add-Wert 'Hardwarebeschleunigte GPU-Planung' $(switch ($hags) { 2 { 'an' } 1 { 'aus' } default { 'Standard / nicht gesetzt' } })
}

# ---------------------------------------------------------------------------
#  6. Energie und Temperatur
# ---------------------------------------------------------------------------

Invoke-Abschnitt 'Energie und Temperatur' {
    Invoke-Teil 'Energieplan' {
        $ErrorActionPreference = 'Continue'
        $text = (& powercfg.exe /getactivescheme) -join ' '
        if ($text -match '([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\s*\(([^)]*)\)') {
            $guid = $Matches[1].ToLower()
            $name = $Matches[2]
            Add-Wert 'Aktiver Energieplan' ("{0} ({1})" -f $name, $guid)
            if ($guid -eq 'a1841308-3541-4fab-bc81-f71556f20b4a') {
                $stufe = if ($Info.IstLaptop) { 'Hinweis' } else { 'Warnung' }
                Add-Befund $stufe 'Energie' "Der Energieplan 'Energiesparmodus' ist aktiv und bremst den Prozessor. Fuer mehr Leistung 'Ausbalanciert' waehlen."
            }
        }
        else {
            Add-Wert 'Aktiver Energieplan' $text
        }
    }

    $modi = @{
        '961cc777-2547-4f9d-8174-7d86181b8a7a' = 'Beste Energieeffizienz'
        '00000000-0000-0000-0000-000000000000' = 'Ausbalanciert'
        '3af9b8d9-7c97-431d-ad78-34a8bfea439f' = 'Bessere Leistung'
        'ded574b5-45a0-4f42-8737-46345c09c238' = 'Beste Leistung'
    }
    $regPfad = 'HKLM:\SYSTEM\CurrentControlSet\Control\Power\User\PowerSchemes'
    $ac = Get-RegWert $regPfad 'ActiveOverlayAcPowerScheme'
    $dc = Get-RegWert $regPfad 'ActiveOverlayDcPowerScheme'
    if ($ac) {
        $acName = if ($modi.ContainsKey("$ac".ToLower())) { $modi["$ac".ToLower()] } else { $ac }
        Add-Wert 'Energiemodus am Netz' $acName
        if ("$ac".ToLower() -eq '961cc777-2547-4f9d-8174-7d86181b8a7a') {
            Add-Befund 'Hinweis' 'Energie' "Der Energiemodus im Netzbetrieb steht auf 'Beste Energieeffizienz'. Unter Einstellungen > System > Energie auf 'Ausbalanciert' oder 'Beste Leistung' stellen."
        }
    }
    if ($dc -and $Info.HatAkku) {
        $dcName = if ($modi.ContainsKey("$dc".ToLower())) { $modi["$dc".ToLower()] } else { $dc }
        Add-Wert 'Energiemodus im Akkubetrieb' $dcName
    }

    $schnellstart = Get-RegWert 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Power' 'HiberbootEnabled'
    Add-Wert 'Schnellstart' $(if ($schnellstart -eq 1) { 'aktiv' } elseif ($schnellstart -eq 0) { 'aus' } else { 'n/a' })

    if ($Info.HatAkku) {
        Invoke-Teil 'Akku' {
            $bat = @(Get-CimInstance Win32_Battery)
            Add-Wert 'Akku-Ladestand' ("{0} %" -f ($bat | Select-Object -First 1).EstimatedChargeRemaining)
            $voll = (Get-CimInstance -Namespace root/wmi -ClassName BatteryFullChargedCapacity | Measure-Object FullChargedCapacity -Sum).Sum
            $neu = (Get-CimInstance -Namespace root/wmi -ClassName BatteryStaticData | Measure-Object DesignedCapacity -Sum).Sum
            if ($voll -and $neu) {
                $kapazitaet = [math]::Round($voll / $neu * 100, 0)
                Add-Wert 'Akku-Kapazitaet (im Vergleich zu neu)' ("{0} %" -f $kapazitaet)
                if ($kapazitaet -lt 60) {
                    Add-Befund 'Hinweis' 'Energie' ("Der Akku hat nur noch {0} % seiner urspruenglichen Kapazitaet." -f $kapazitaet)
                }
            }
        }
    }

    if ($IstAdmin) {
        Invoke-Teil 'Temperatur' {
            $zonen = @(Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature)
            foreach ($z in $zonen) {
                $grad = [math]::Round($z.CurrentTemperature / 10 - 273.15, 0)
                Add-Wert ("Temperaturzone {0}" -f ($z.InstanceName -replace '^.*\\', '')) ("{0} Grad C (ACPI-Wert, nur Richtwert)" -f $grad)
                if ($grad -ge 90 -and $grad -lt 150) {
                    Add-Befund 'Warnung' 'Temperatur' ("Eine Temperaturzone meldet {0} Grad C. Luefter und Lueftungsschlitze auf Staub pruefen." -f $grad)
                }
            }
        }
    }
}

# ---------------------------------------------------------------------------
#  7. Autostart
# ---------------------------------------------------------------------------

Invoke-Abschnitt 'Autostart' {
    # Ein-/Aus-Status aus dem Task-Manager (StartupApproved): gerades erstes Byte = aktiv
    $freigabe = @{}
    foreach ($hive in 'HKCU:', 'HKLM:') {
        foreach ($sub in 'Run', 'Run32', 'StartupFolder') {
            $k = "$hive\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\$sub"
            if (Test-Path -LiteralPath $k) {
                $schluessel = Get-Item -LiteralPath $k
                foreach ($n in $schluessel.GetValueNames()) {
                    $v = $schluessel.GetValue($n)
                    if ($v -is [byte[]] -and $v.Length -gt 0) { $freigabe[$n] = (($v[0] -band 1) -eq 0) }
                }
            }
        }
    }

    $eintraege = @(Get-CimInstance Win32_StartupCommand | ForEach-Object {
            $status = 'aktiv'
            foreach ($kandidat in @($_.Name, "$($_.Name).lnk", $_.Command)) {
                if ($kandidat -and $freigabe.ContainsKey($kandidat)) {
                    $status = if ($freigabe[$kandidat]) { 'aktiv' } else { 'deaktiviert' }
                    break
                }
            }
            [pscustomobject]@{
                Name   = $_.Name
                Status = $status
                Ort    = $_.Location
                Befehl = Get-Gekuerzt "$($_.Command)" 90
            }
        } | Sort-Object Status, Name)

    Add-Unterabschnitt 'Programme (Registry und Autostart-Ordner)'
    Add-Tabelle $eintraege

    Invoke-Teil 'Store-Apps im Autostart' {
        $basis = 'HKCU:\Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\SystemAppData'
        $statusText = @{ 0 = 'deaktiviert'; 1 = 'deaktiviert (Benutzer)'; 2 = 'aktiv'; 3 = 'deaktiviert (Richtlinie)'; 4 = 'aktiv (Richtlinie)' }
        if (Test-Path -LiteralPath $basis) {
            $script:storeListe = @(Get-ChildItem -LiteralPath $basis -ErrorAction SilentlyContinue | ForEach-Object {
                    $paket = ($_.PSChildName -split '_')[0]
                    Get-ChildItem -LiteralPath $_.PSPath -ErrorAction SilentlyContinue | ForEach-Object {
                        $st = $_.GetValue('State')
                        if ($null -ne $st) {
                            [pscustomobject]@{
                                App    = $paket
                                Aufgabe = $_.PSChildName
                                Status = $(if ($statusText.ContainsKey([int]$st)) { $statusText[[int]$st] } else { "Code $st" })
                            }
                        }
                    }
                })
            Add-Unterabschnitt 'Store-Apps'
            Add-Tabelle $script:storeListe
        }
    }
    $storeApps = @($script:storeListe)

    Invoke-Teil 'Geplante Aufgaben bei Anmeldung/Start' {
        $aufgaben = @(Get-ScheduledTask | Where-Object {
                $_.TaskPath -notlike '\Microsoft\*' -and "$($_.State)" -ne 'Disabled' -and
                @($_.Triggers | Where-Object { $_ -and $_.CimClass.CimClassName -in 'MSFT_TaskLogonTrigger', 'MSFT_TaskBootTrigger' }).Count -gt 0
            })
        Add-Unterabschnitt 'Geplante Aufgaben (bei Anmeldung oder Systemstart, ohne Microsoft)'
        Add-Tabelle ($aufgaben | ForEach-Object {
                [pscustomobject]@{
                    Aufgabe  = $_.TaskName
                    Ordner   = $_.TaskPath
                    Programm = Get-Gekuerzt ((@($_.Actions) | ForEach-Object { $_.Execute }) -join ', ') 70
                }
            })
    }

    $aktiv = @($eintraege | Where-Object { $_.Status -eq 'aktiv' }).Count + @($storeApps | Where-Object { $_.Status -like 'aktiv*' }).Count
    Add-Zeile ''
    Add-Wert 'Aktive Autostart-Eintraege (Programme + Store-Apps)' $aktiv
    if ($aktiv -ge 12) {
        Add-Befund 'Warnung' 'Autostart' ("{0} Programme starten automatisch mit Windows. Das verlangsamt Start und Betrieb. Im Task-Manager > Autostart nicht benoetigte deaktivieren." -f $aktiv)
    }
    elseif ($aktiv -ge 8) {
        Add-Befund 'Hinweis' 'Autostart' ("{0} Programme starten automatisch mit Windows. Pruefen, ob alle noetig sind." -f $aktiv)
    }
}

# ---------------------------------------------------------------------------
#  8. Prozesse
# ---------------------------------------------------------------------------

Invoke-Abschnitt 'Prozesse' {
    $alle = @(Get-Process)
    Add-Wert 'Laufende Prozesse' $alle.Count

    Add-Unterabschnitt 'Groesste Speicherverbraucher (zusammengefasst nach Programm)'
    Add-Tabelle ($alle | Group-Object ProcessName | ForEach-Object {
            $ws = ($_.Group | Measure-Object WorkingSet64 -Sum).Sum
            [pscustomobject]@{ Programm = $_.Name; Prozesse = $_.Count; Speicher = $ws }
        } | Sort-Object Speicher -Descending | Select-Object -First 15 | ForEach-Object {
            [pscustomobject]@{ Programm = $_.Programm; Prozesse = $_.Prozesse; Arbeitsspeicher = Format-Groesse $_.Speicher }
        })

    Invoke-Teil 'CPU je Programm' {
        $null = Get-CimInstance Win32_PerfFormattedData_PerfProc_Process
        Start-Sleep -Seconds 1
        $perf = @(Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object { $_.Name -notin '_Total', 'Idle' })
        $kerne = $Info.LogischeKerne
        $top = $perf | Group-Object { $_.Name -replace '#\d+$', '' } | ForEach-Object {
            [pscustomobject]@{
                Programm = $_.Name
                Prozesse = $_.Count
                'CPU %'  = [math]::Round(($_.Group | Measure-Object PercentProcessorTime -Sum).Sum / $kerne, 1)
            }
        } | Where-Object { $_.'CPU %' -gt 0 } | Sort-Object 'CPU %' -Descending | Select-Object -First 10
        Add-Unterabschnitt 'Groesste CPU-Verbraucher (Momentaufnahme, % der Gesamtleistung)'
        Add-Tabelle $top
        foreach ($t in @($top)) {
            if ($t.'CPU %' -ge 25 -and $t.Programm -notin 'powershell', 'WmiPrvSE', 'pwsh') {
                Add-Befund 'Hinweis' 'Prozesse' ("'{0}' beansprucht gerade {1} % der gesamten CPU-Leistung." -f $t.Programm, $t.'CPU %')
            }
        }
    }
}

# ---------------------------------------------------------------------------
#  9. Dienste
# ---------------------------------------------------------------------------

Invoke-Abschnitt 'Dienste' {
    $win = [regex]::Escape($env:windir)
    $fremd = @(Get-CimInstance Win32_Service -Filter "State='Running'" |
            Where-Object { $_.PathName -and $_.PathName -notmatch $win } | Sort-Object DisplayName)
    Add-Wert 'Laufende Dienste ausserhalb des Windows-Ordners' $fremd.Count
    Add-Unterabschnitt 'Laufende Dienste von Drittanbietern'
    Add-Tabelle ($fremd | ForEach-Object {
            [pscustomobject]@{
                Dienst   = $_.DisplayName
                Starttyp = $_.StartMode
                Programm = Get-Gekuerzt ("$($_.PathName)" -replace '"', '') 80
            }
        })

    Add-Unterabschnitt 'Ausgewaehlte Windows-Dienste'
    foreach ($n in 'SysMain', 'WSearch', 'DiagTrack') {
        $s = Get-CimInstance Win32_Service -Filter "Name='$n'"
        if ($s) { Add-Wert ("{0} ({1})" -f $s.DisplayName, $n) ("{0}, Starttyp {1}" -f $s.State, $s.StartMode) }
    }
}

# ---------------------------------------------------------------------------
#  10. Sicherheit
# ---------------------------------------------------------------------------

Invoke-Abschnitt 'Sicherheit' {
    Invoke-Teil 'Virenschutz' {
        $produkte = @(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct)
        $script:avGelesen = $true
        $zeilen = foreach ($p in $produkte) {
            $hex = '{0:X6}' -f [int]$p.productState
            $an = $hex.Substring(2, 2) -in '10', '11'
            $aktuell = $hex.Substring(4, 2) -eq '00'
            if ($an) { $script:aktiveAV++ }
            [pscustomobject]@{
                Produkt     = $p.displayName
                Echtzeit    = $(if ($an) { 'aktiv' } else { 'aus / passiv' })
                Signaturen  = $(if ($aktuell) { 'aktuell' } else { 'VERALTET' })
            }
        }
        Add-Unterabschnitt 'Registrierte Virenschutzprogramme'
        Add-Tabelle $zeilen
    }
    $aktiveScanner = $script:aktiveAV

    Invoke-Teil 'Microsoft Defender' {
        $mp = Get-MpComputerStatus
        Add-Zeile ''
        Add-Wert 'Defender-Modus' $mp.AMRunningMode
        Add-Wert 'Defender-Echtzeitschutz' $(if ($mp.RealTimeProtectionEnabled) { 'an' } else { 'aus' })
        Add-Wert 'Defender-Signaturen vom' (Format-Datum $mp.AntivirusSignatureLastUpdated)
        Add-Wert 'Letzte Schnellueberpruefung' (Format-Datum $mp.QuickScanEndTime)
    }

    if ($aktiveScanner -gt 1) {
        Add-Befund 'Warnung' 'Sicherheit' ("{0} Virenscanner sind gleichzeitig aktiv. Sie bremsen sich gegenseitig aus - einer genuegt (Microsoft Defender ist ausreichend)." -f $aktiveScanner)
    }
    elseif ($aktiveScanner -eq 0 -and $script:avGelesen) {
        Add-Befund 'Kritisch' 'Sicherheit' 'Es ist kein aktiver Virenschutz gemeldet. Microsoft Defender einschalten (Windows-Sicherheit > Viren- und Bedrohungsschutz).'
    }
}

# ---------------------------------------------------------------------------
#  11. Updates
# ---------------------------------------------------------------------------

Invoke-Abschnitt 'Windows Update' {
    Invoke-Teil 'Installierte Updates' {
        $updates = @(Get-HotFix | Where-Object { $_.InstalledOn -is [datetime] } | Sort-Object InstalledOn -Descending)
        Add-Unterabschnitt 'Zuletzt installierte Updates'
        Add-Tabelle ($updates | Select-Object -First 5 | ForEach-Object {
                [pscustomobject]@{ Update = $_.HotFixID; Art = $_.Description; Datum = Format-Datum $_.InstalledOn }
            })
        if ($updates.Count -gt 0 -and $updates[0].InstalledOn -lt (Get-Date).AddDays(-60)) {
            Add-Befund 'Warnung' 'Updates' ("Das letzte Windows-Update wurde am {0} installiert. Unter Einstellungen > Windows Update nach Updates suchen." -f (Format-Datum $updates[0].InstalledOn))
        }
    }

    $neustart = @()
    if (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending') { $neustart += 'Komponentenwartung' }
    if (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired') { $neustart += 'Windows Update' }
    if (Get-RegWert 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager' 'PendingFileRenameOperations') { $neustart += 'Dateioperationen' }
    Add-Zeile ''
    Add-Wert 'Neustart ausstehend' $(if ($neustart.Count) { 'ja (' + ($neustart -join ', ') + ')' } else { 'nein' })
    if ($neustart -contains 'Windows Update' -or $neustart -contains 'Komponentenwartung') {
        Add-Befund 'Hinweis' 'Updates' 'Ein Neustart ist ausstehend, damit Updates fertig installiert werden.'
    }
}

# ---------------------------------------------------------------------------
#  12. Stabilitaet (Ereignisprotokolle der letzten 30 Tage)
# ---------------------------------------------------------------------------

Invoke-Abschnitt 'Stabilitaet (letzte 30 Tage)' {
    $seit = (Get-Date).AddDays(-30)
    $pruefungen = @(
        @{ Name = 'Unerwartete Abschaltungen (Kernel-Power 41)'; Filter = @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-Kernel-Power'; Id = 41; StartTime = $seit } }
        @{ Name = 'Bluescreens (BugCheck)'; Filter = @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-WER-SystemErrorReporting'; Id = 1001; StartTime = $seit } }
        @{ Name = 'Datentraegerfehler (disk 7/11/51/153)'; Filter = @{ LogName = 'System'; ProviderName = 'disk'; Id = 7, 11, 51, 153; StartTime = $seit } }
        @{ Name = 'Dateisystemfehler (NTFS 55)'; Filter = @{ LogName = 'System'; ProviderName = 'Ntfs', 'Microsoft-Windows-Ntfs'; Id = 55; StartTime = $seit } }
        @{ Name = 'Hardwarefehler (WHEA)'; Filter = @{ LogName = 'System'; ProviderName = 'Microsoft-Windows-WHEA-Logger'; Level = 1, 2, 3; StartTime = $seit } }
        @{ Name = 'Programmabstuerze'; Filter = @{ LogName = 'Application'; ProviderName = 'Application Error'; Id = 1000; StartTime = $seit } }
        @{ Name = 'Programme haengen'; Filter = @{ LogName = 'Application'; ProviderName = 'Application Hang'; Id = 1002; StartTime = $seit } }
    )
    $ergebnis = @{}
    $zeilen = foreach ($p in $pruefungen) {
        $anzahl = Get-EreignisAnzahl $p.Filter
        $ergebnis[$p.Name] = $anzahl
        [pscustomobject]@{ Pruefung = $p.Name; Anzahl = $(if ($null -eq $anzahl) { 'kein Zugriff' } else { $anzahl }) }
    }
    Add-Tabelle $zeilen

    $absturz = [int]$ergebnis['Unerwartete Abschaltungen (Kernel-Power 41)'] + [int]$ergebnis['Bluescreens (BugCheck)']
    if ($absturz -gt 0) {
        Add-Befund 'Warnung' 'Stabilitaet' ("{0} Abstuerze oder unerwartete Abschaltungen in 30 Tagen. Moegliche Ursachen: Treiber, Ueberhitzung, Netzteil oder Strom weg." -f $absturz)
    }
    $platte = [int]$ergebnis['Datentraegerfehler (disk 7/11/51/153)'] + [int]$ergebnis['Dateisystemfehler (NTFS 55)']
    if ($platte -gt 0) {
        Add-Befund 'Kritisch' 'Stabilitaet' ("{0} Datentraeger- oder Dateisystemfehler im Ereignisprotokoll. Sofort eine Datensicherung machen und das Laufwerk pruefen!" -f $platte)
    }
    if ([int]$ergebnis['Hardwarefehler (WHEA)'] -gt 0) {
        Add-Befund 'Warnung' 'Stabilitaet' ("{0} Hardwarefehler (WHEA) gemeldet. Das kann auf Probleme mit CPU, RAM, PCIe-Geraeten oder Uebertaktung hinweisen." -f $ergebnis['Hardwarefehler (WHEA)'])
    }

    Invoke-Teil 'Haeufigste Absturzprogramme' {
        $abst = @(Get-WinEvent -FilterHashtable @{ LogName = 'Application'; ProviderName = 'Application Error'; Id = 1000; StartTime = $seit } -ErrorAction SilentlyContinue)
        if ($abst.Count -gt 0) {
            Add-Unterabschnitt 'Programme mit den meisten Abstuerzen'
            Add-Tabelle ($abst | Group-Object { $_.Properties[0].Value } | Sort-Object Count -Descending | Select-Object -First 8 |
                    ForEach-Object { [pscustomobject]@{ Programm = $_.Name; Abstuerze = $_.Count } })
        }
    }
}

# ---------------------------------------------------------------------------
#  13. Startzeit (benoetigt Administratorrechte)
# ---------------------------------------------------------------------------

Invoke-Abschnitt 'Startzeit' {
    if (-not $IstAdmin) {
        Add-Zeile '_Nur mit Administratorrechten lesbar (Skript per Rechtsklick > "Als Administrator ausfuehren" starten)._'
        return
    }
    $log = 'Microsoft-Windows-Diagnostics-Performance/Operational'
    $boots = @(Get-WinEvent -FilterHashtable @{ LogName = $log; Id = 100 } -MaxEvents 10 -ErrorAction SilentlyContinue)
    if ($boots.Count -eq 0) {
        Add-Zeile '_Keine Startmessungen vorhanden._'
        return
    }
    $zeilen = foreach ($e in $boots) {
        $d = Get-EreignisDaten $e
        [pscustomobject]@{
            Datum                     = $e.TimeCreated.ToString('dd.MM.yyyy HH:mm')
            'Gesamt (s)'              = [math]::Round([double]$d['BootTime'] / 1000, 0)
            'Bis Desktop (s)'         = [math]::Round([double]$d['MainPathBootTime'] / 1000, 0)
            'Nach Anmeldung (s)'      = [math]::Round([double]$d['BootPostBootTime'] / 1000, 0)
        }
    }
    Add-Unterabschnitt 'Letzte Systemstarts (Kaltstarts und Neustarts)'
    Add-Tabelle $zeilen
    $mittel = [math]::Round((@($zeilen) | Measure-Object 'Bis Desktop (s)' -Average).Average, 0)
    Add-Zeile ''
    Add-Wert 'Durchschnitt bis Desktop' ("{0} s" -f $mittel)
    if ($mittel -ge 60) {
        Add-Befund 'Warnung' 'Startzeit' ("Windows braucht im Schnitt {0} Sekunden bis zum Desktop. Siehe 'Startbremsen' im Abschnitt Startzeit." -f $mittel)
    }

    Invoke-Teil 'Startbremsen' {
        $typen = @{ 101 = 'Programm'; 102 = 'Treiber'; 103 = 'Dienst'; 106 = 'Hintergrundoptimierung'; 109 = 'Geraet' }
        $bremsen = @(Get-WinEvent -FilterHashtable @{ LogName = $log; Id = 101, 102, 103, 106, 109; StartTime = (Get-Date).AddDays(-90) } -ErrorAction SilentlyContinue)
        if ($bremsen.Count -gt 0) {
            $liste = foreach ($e in $bremsen) {
                $d = Get-EreignisDaten $e
                $name = if ($d['FriendlyName']) { $d['FriendlyName'] } else { $d['Name'] }
                [pscustomobject]@{ Typ = $typen[$e.Id]; Name = $name; Verzoegerung = [double]$d['DegradationTime'] }
            }
            Add-Unterabschnitt 'Startbremsen laut Windows (90 Tage)'
            Add-Tabelle ($liste | Group-Object Typ, Name | ForEach-Object {
                    [pscustomobject]@{
                        Typ                      = $_.Group[0].Typ
                        Name                     = $_.Group[0].Name
                        Vorkommen                = $_.Count
                        'Verzoegerung im Schnitt (s)' = [math]::Round(($_.Group | Measure-Object Verzoegerung -Average).Average / 1000, 1)
                    }
                } | Sort-Object Vorkommen -Descending | Select-Object -First 10)
        }
    }
}

# ---------------------------------------------------------------------------
#  14. Einstellungen
# ---------------------------------------------------------------------------

Invoke-Abschnitt 'Einstellungen' {
    $vfx = Get-RegWert 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\VisualEffects' 'VisualFXSetting'
    Add-Wert 'Visuelle Effekte' $(switch ($vfx) { 0 { 'automatisch' } 1 { 'beste Darstellung' } 2 { 'beste Leistung' } 3 { 'benutzerdefiniert' } default { 'Standard' } })
    $transparenz = Get-RegWert 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' 'EnableTransparency'
    Add-Wert 'Transparenzeffekte' $(if ($transparenz -eq 0) { 'aus' } else { 'an' })
    $spielmodus = Get-RegWert 'HKCU:\Software\Microsoft\GameBar' 'AutoGameModeEnabled'
    Add-Wert 'Spielmodus' $(if ($spielmodus -eq 0) { 'aus' } else { 'an (Standard)' })
}

# ---------------------------------------------------------------------------
#  15. Speicherbelegung
# ---------------------------------------------------------------------------

Invoke-Abschnitt 'Speicherbelegung (aufraeumbar)' {
    if ($Schnell) {
        Add-Zeile '_Uebersprungen (Parameter -Schnell)._'
        return
    }
    $downloads = $null
    try { $downloads = (New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path } catch { }
    if (-not $downloads) { $downloads = Join-Path $env:USERPROFILE 'Downloads' }

    $ziele = @(
        @{ Ort = 'Temporaere Dateien (Benutzer)'; Pfad = $env:TEMP; Aufraeumbar = $true }
        @{ Ort = 'Temporaere Dateien (Windows)'; Pfad = (Join-Path $env:windir 'Temp'); Aufraeumbar = $true }
        @{ Ort = 'Windows-Update-Cache'; Pfad = (Join-Path $env:windir 'SoftwareDistribution\Download'); Aufraeumbar = $true }
        @{ Ort = 'Downloads-Ordner'; Pfad = $downloads; Aufraeumbar = $false }
    )
    $summeAufraeumbar = 0.0
    $zeilen = foreach ($z in $ziele) {
        $g = Get-Ordnergroesse $z.Pfad
        if ($z.Aufraeumbar -and $g) { $summeAufraeumbar += $g }
        [pscustomobject]@{ Ort = $z.Ort; Groesse = Format-Groesse $g }
    }
    $zeilen = @($zeilen)

    try {
        $papierkorb = (New-Object -ComObject Shell.Application).NameSpace(10)
        $pkGroesse = 0.0
        foreach ($item in @($papierkorb.Items())) { $pkGroesse += [double]$item.ExtendedProperty('Size') }
        $zeilen += [pscustomobject]@{ Ort = 'Papierkorb'; Groesse = Format-Groesse $pkGroesse }
        $summeAufraeumbar += $pkGroesse
    }
    catch { }

    foreach ($datei in 'hiberfil.sys', 'pagefile.sys', 'swapfile.sys') {
        try {
            $f = Get-Item -LiteralPath (Join-Path "$env:SystemDrive\" $datei) -Force -ErrorAction Stop
            $zeilen += [pscustomobject]@{ Ort = "$datei (Systemdatei)"; Groesse = Format-Groesse $f.Length }
        }
        catch { }
    }
    Add-Tabelle $zeilen
    Add-Zeile ''
    Add-Wert 'Davon gefahrlos aufraeumbar (Temp, Update-Cache, Papierkorb)' (Format-Groesse $summeAufraeumbar)
    if ($summeAufraeumbar -ge 5GB) {
        Add-Befund 'Hinweis' 'Speicher' ("Rund {0} lassen sich ueber Einstellungen > System > Speicher > Temporaere Dateien freigeben." -f (Format-Groesse $summeAufraeumbar))
    }
}

# ---------------------------------------------------------------------------
#  16. Netzwerk
# ---------------------------------------------------------------------------

Invoke-Abschnitt 'Netzwerk' {
    Add-Tabelle (@(Get-NetAdapter -Physical | Where-Object { "$($_.Status)" -eq 'Up' }) | ForEach-Object {
            [pscustomobject]@{ Adapter = $_.Name; Beschreibung = $_.InterfaceDescription; Geschwindigkeit = $_.LinkSpeed }
        })
}

# ---------------------------------------------------------------------------
#  17. Installierte Programme
# ---------------------------------------------------------------------------

Invoke-Abschnitt 'Installierte Programme' {
    $pfade = @(
        'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
        'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
        'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
    )
    $programme = @(Get-ItemProperty -Path $pfade -ErrorAction SilentlyContinue | Where-Object {
            $_.PSObject.Properties['DisplayName'] -and $_.DisplayName -and
            -not ($_.PSObject.Properties['SystemComponent'] -and $_.SystemComponent -eq 1) -and
            -not $_.PSObject.Properties['ParentKeyName']
        } | Sort-Object DisplayName -Unique)

    Add-Wert 'Anzahl' $programme.Count

    $optimierer = 'CCleaner|Driver ?Booster|Advanced ?SystemCare|IObit|Reimage|Restoro|PC ?Optimizer|Cleanup|Wise Care|SpeedUp|Driver ?Easy|MyCleanPC|Glary|Auslogics|Tune ?Up|PC ?Booster|System ?Mechanic|Registry'
    $gefunden = @($programme | Where-Object { $_.DisplayName -match $optimierer } | ForEach-Object { $_.DisplayName })
    if ($gefunden.Count -gt 0) {
        Add-Befund 'Hinweis' 'Programme' ("Installierte 'Optimierungs'-/Reinigungsprogramme: {0}. Solche Tools laufen oft im Hintergrund und bringen meist keinen messbaren Nutzen; Registry-Reiniger koennen sogar schaden." -f ($gefunden -join ', '))
    }

    Add-Unterabschnitt 'Liste'
    Add-Tabelle ($programme | ForEach-Object {
            $datum = ''
            if ($_.PSObject.Properties['InstallDate'] -and "$($_.InstallDate)" -match '^(\d{4})(\d{2})(\d{2})$') {
                $datum = '{0}.{1}.{2}' -f $Matches[3], $Matches[2], $Matches[1]
            }
            [pscustomobject]@{
                Programm      = $_.DisplayName
                Version       = $(if ($_.PSObject.Properties['DisplayVersion']) { $_.DisplayVersion } else { '' })
                Hersteller    = $(if ($_.PSObject.Properties['Publisher']) { $_.Publisher } else { '' })
                Installiert   = $datum
            }
        })
}

# ---------------------------------------------------------------------------
#  Bericht zusammensetzen und speichern
# ---------------------------------------------------------------------------

$dauer = [math]::Round(((Get-Date) - $Start).TotalSeconds, 0)
$kopf = New-Object System.Collections.Generic.List[string]
$kopf.Add('# PC-Diagnose-Bericht')
$kopf.Add('')
$kopf.Add(('- **Erstellt:** {0:dd.MM.yyyy HH:mm} (Dauer {1} s)' -f $Start, $dauer))
$kopf.Add("- **Skriptversion:** $SkriptVersion")
$kopf.Add('- **Mit Administratorrechten:** ' + $(if ($IstAdmin) { 'ja' } else { 'nein' }))
$kopf.Add('- **Anonymisiert:** ' + $(if ($NichtAnonymisieren) { 'nein' } else { 'ja (Benutzer- und Computername ersetzt)' }))
$kopf.Add('')
$kopf.Add('> Dieses Skript hat ausschliesslich gelesen und nichts am System veraendert.')
$kopf.Add('')
$kopf.Add('## Zusammenfassung: auffaellige Punkte')
$kopf.Add('')

$reihenfolge = @{ 'Kritisch' = 0; 'Warnung' = 1; 'Hinweis' = 2 }
$sortiert = @($Befunde | Sort-Object { $reihenfolge[$_.Stufe] }, Bereich)
if ($sortiert.Count -eq 0) {
    $kopf.Add('Keine auffaelligen Punkte gefunden.')
}
else {
    $kopf.Add('| Stufe | Bereich | Befund |')
    $kopf.Add('|---|---|---|')
    foreach ($b in $sortiert) {
        $kopf.Add(('| {0} | {1} | {2} |' -f $b.Stufe, $b.Bereich, ($b.Befund -replace '\|', '/')))
    }
}

$alles = @($kopf) + @($Bericht)

if (-not $NichtAnonymisieren) {
    $ersetzungen = @(
        @{ Wert = $env:USERNAME; Platzhalter = '<BENUTZER>' }
        @{ Wert = $env:COMPUTERNAME; Platzhalter = '<PC-NAME>' }
    )
    foreach ($e in $ersetzungen) {
        if ($e.Wert -and $e.Wert.Length -ge 3) {
            $muster = '(?i)' + [regex]::Escape($e.Wert)
            $alles = @($alles | ForEach-Object { $_ -replace $muster, $e.Platzhalter })
        }
    }
}

$alles | Out-File -LiteralPath $Ausgabe -Encoding UTF8

Write-Host ''
Write-Host ('Fertig nach {0} Sekunden.' -f $dauer) -ForegroundColor Green
$k = @($sortiert | Where-Object { $_.Stufe -eq 'Kritisch' }).Count
$w = @($sortiert | Where-Object { $_.Stufe -eq 'Warnung' }).Count
$h = @($sortiert | Where-Object { $_.Stufe -eq 'Hinweis' }).Count
Write-Host ("Befunde: {0} kritisch, {1} Warnungen, {2} Hinweise" -f $k, $w, $h)
Write-Host "Bericht gespeichert unter: $Ausgabe" -ForegroundColor Green
Write-Host 'Bitte den Bericht vor dem Weitergeben kurz durchsehen.'

if (-not $NichtOeffnen) {
    try { Start-Process -FilePath notepad.exe -ArgumentList "`"$Ausgabe`"" } catch { }
}
