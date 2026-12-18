#!/usr/bin/env python3
"""Synthetisiert alle Geräusche der Orangerie-Wohnung als WAV-Dateien.

Jeder Klang entsteht aus Rauschen, Sinusschwingungen und Filtern. Es gibt
keine fremden Aufnahmen und damit keine Lizenzfragen. Ein gemeinsamer
"Wohnungs-Klangpfad" (warme Höhenblende, leichte Sättigung, immer derselbe
kleine Raumhall) sorgt dafür, dass alles wie aus einem Guss klingt.

Aufruf:   python werkzeuge/klaenge.py            # schreibt nach static/klaenge/
          python werkzeuge/klaenge.py pfanne     # nur Klänge, deren Name passt
Benötigt nur zum Neu-Erzeugen: numpy, scipy (siehe werkzeuge/requirements.txt).
Zum Spielen werden die fertigen WAV-Dateien benutzt.
"""
from __future__ import annotations

import json
import sys
import wave
from pathlib import Path

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

SR = 32000
ZIEL = Path(__file__).resolve().parent.parent / "static" / "klaenge"
TAU = 2 * np.pi

# --------------------------------------------------------------------------
# Grundbausteine
# --------------------------------------------------------------------------


def sek(d: float) -> int:
    return max(1, int(round(d * SR)))


def zeit(d: float) -> np.ndarray:
    return np.arange(sek(d)) / SR


def stille(d: float) -> np.ndarray:
    return np.zeros(sek(d))


def _sos(art, f, ordnung=2):
    nyq = SR / 2 * 0.97
    if isinstance(f, (list, tuple)):
        f = [min(max(20.0, x), nyq) for x in f]
    else:
        f = min(max(20.0, f), nyq)
    return butter(ordnung, f, btype=art, fs=SR, output="sos")


def tp(x, f, ordnung=2):
    """Tiefpass."""
    return sosfilt(_sos("lowpass", f, ordnung), x)


def hp(x, f, ordnung=2):
    """Hochpass."""
    return sosfilt(_sos("highpass", f, ordnung), x)


def bp(x, lo, hi, ordnung=2):
    """Bandpass."""
    return sosfilt(_sos("bandpass", [lo, hi], ordnung), x)


def rauschen(rng, d):
    return rng.uniform(-1, 1, sek(d))


def rosa(rng, d):
    """Rosa Rauschen (1/f) per FFT geformt."""
    n = sek(d)
    spek = np.fft.rfft(rng.normal(size=n))
    fr = np.fft.rfftfreq(n, 1 / SR)
    spek[1:] /= np.sqrt(fr[1:])
    spek[0] = 0
    x = np.fft.irfft(spek, n)
    return x / (np.max(np.abs(x)) + 1e-12)


def glatt_zufall(rng, d, rate=8.0):
    """Weicher Zufallsverlauf zwischen 0 und 1 (für Tonhöhen-Wackeln usw.)."""
    n = sek(d)
    k = max(2, int(d * rate) + 2)
    stuetz = rng.uniform(0, 1, k)
    x = np.interp(np.linspace(0, k - 1, n), np.arange(k), stuetz)
    # Ecken weich machen
    fenster = max(1, int(SR / rate / 2))
    kern = np.hanning(fenster * 2 + 1)
    kern /= kern.sum()
    gepolstert = np.pad(x, fenster, mode="edge")
    return np.clip(np.convolve(gepolstert, kern, mode="valid")[:n], 0, 1)


def mix(*teile):
    """Addiert Signale unterschiedlicher Länge (kürzere werden mit Stille aufgefüllt)."""
    n = max(len(t) for t in teile)
    out = np.zeros(n)
    for t in teile:
        out[: len(t)] += t
    return out


def einsetzen(ziel, quelle, t0, gain=1.0):
    """Mischt quelle ab Sekunde t0 in ziel (verlängert ziel bei Bedarf)."""
    i = sek(t0) if t0 > 0 else 0
    ende = i + len(quelle)
    if ende > len(ziel):
        ziel = np.concatenate([ziel, np.zeros(ende - len(ziel))])
    ziel[i:ende] += quelle * gain
    return ziel


def einsetzen_ring(ziel, quelle, t0, gain=1.0):
    """Wie einsetzen, aber Überhang wird an den Anfang gewickelt (für Schleifen)."""
    i = sek(t0) % len(ziel)
    idx = (i + np.arange(len(quelle))) % len(ziel)
    np.add.at(ziel, idx, quelle * gain)
    return ziel


def ar(d, a=0.005, r=None, kurve=3.0):
    """Anstieg-Abfall-Hüllkurve."""
    tt = zeit(d)
    r = r if r is not None else d - a
    hoch = np.clip(tt / max(a, 1e-4), 0, 1)
    runter = np.clip(1 - (tt - a) / max(r, 1e-4), 0, 1) ** kurve
    return hoch * np.where(tt < a, 1, runter)


def punkte(d, pkt):
    """Hüllkurve aus (zeit, wert)-Punkten."""
    t, v = zip(*pkt)
    return np.interp(zeit(d), t, v)


def abkling(d, tau):
    return np.exp(-zeit(d) / tau)


def sinus_glide(f0, f1, d, tau=None):
    """Sinus, dessen Tonhöhe von f0 nach f1 gleitet (exponentiell oder linear)."""
    tt = zeit(d)
    if tau:
        f = f1 + (f0 - f1) * np.exp(-tt / tau)
    else:
        f = np.linspace(f0, f1, len(tt))
    return np.sin(TAU * np.cumsum(f) / SR)


def ausklang(x, anteil=0.25):
    """Weiches Ausblenden am Pufferende, damit nichts hart abreißt."""
    k = max(1, int(len(x) * anteil))
    x = x.copy()
    x[-k:] *= 0.5 + 0.5 * np.cos(np.linspace(0, np.pi, k))
    return x


def modal(freqs, decays, amps, d, rng=None, verstimmung=0.0):
    """Gedämpfte Eigenschwingungen: Grundlage für Holz, Metall, Glas."""
    tt = zeit(d)
    out = np.zeros_like(tt)
    for f, dc, a in zip(freqs, decays, amps):
        if rng is not None and verstimmung:
            f *= 1 + rng.uniform(-verstimmung, verstimmung)
        out += a * np.sin(TAU * f * tt) * np.exp(-tt / dc)
    return ausklang(out, 0.15)


def klick(rng, d=0.006, lo=1800, hi=9000):
    x = rauschen(rng, d) * abkling(d, d / 4)
    return bp(x, lo, hi)


def wumms(f0=110, f1=45, d=0.25, tau=0.07):
    """Dumpfer Schlag mit fallender Tonhöhe."""
    return sinus_glide(f0, f1, d, tau=0.03) * abkling(d, tau)


def knistern(rng, d, rate, lo=1500, hi=8000, dauer_ms=(0.8, 4.0), huelle=None, laut=2.0):
    """Viele winzige Klicks (Papier, Pfanne, Vinyl, Tabletten)."""
    out = stille(d)
    n = rng.poisson(max(rate * d, 0.0))
    for t0 in rng.uniform(0, d, n):
        cd = rng.uniform(*dauer_ms) / 1000
        c = rauschen(rng, cd) * abkling(cd, cd / 3)
        a = rng.uniform(0.15, 1.0) ** laut
        if huelle is not None:
            a *= huelle(t0)
        out = einsetzen(out, c * a, t0)
    return bp(out[: sek(d)], lo, hi)


def knarzen(rng, d, f_lo, f_hi, puls=28.0, band=(150, 1800), schaerfe=4.0):
    """Reibungsoszillator: Holzknarzen, Scharnierquietschen."""
    tt = zeit(d)
    lauf = glatt_zufall(rng, d, rate=5)
    f = f_lo + (f_hi - f_lo) * lauf
    phase = np.cumsum(f) / SR
    saege = 2 * (phase % 1.0) - 1
    pulsfreq = puls * (0.6 + 0.8 * glatt_zufall(rng, d, rate=7))
    haft = (0.5 + 0.5 * np.sin(TAU * np.cumsum(pulsfreq) / SR)) ** schaerfe
    return bp(saege * haft, *band) * (0.6 + 0.4 * lauf)


def glocke(f0, d, teil=(1, 2.0, 2.76, 3.0, 4.07, 5.4, 6.8),
           decays=(1.4, 0.8, 0.9, 0.5, 0.4, 0.3, 0.2),
           amps=(1, 0.45, 0.6, 0.3, 0.22, 0.18, 0.1), schwebung=2.5):
    tt = zeit(d)
    out = np.zeros_like(tt)
    for r, dc, a in zip(teil, decays, amps):
        f = f0 * r
        out += a * (np.sin(TAU * f * tt) + 0.6 * np.sin(TAU * (f + schwebung) * tt)) * np.exp(-tt / dc)
    return ausklang(out * (1 - np.exp(-tt / 0.0015)), 0.3)


def epiano(f, d, anschlag=1.0):
    """FM-E-Piano im Stil der 70er (Tines + glockiger Anschlag)."""
    tt = zeit(d)
    index = (2.2 * anschlag) * np.exp(-tt / 0.22) + 0.25
    traeger = np.sin(TAU * f * tt + index * np.sin(TAU * f * tt))
    tine = 0.18 * anschlag * np.sin(TAU * f * 14 * tt) * np.exp(-tt / 0.018)
    huelle = (1 - np.exp(-tt / 0.003)) * np.exp(-tt / 1.5)
    return ausklang((traeger + tine) * huelle, 0.25)


def vibraphon(f, d):
    tt = zeit(d)
    x = (np.sin(TAU * f * tt)
         + 0.25 * np.sin(TAU * 4 * f * tt) * np.exp(-tt / 0.15)
         + 0.08 * np.sin(TAU * 10 * f * tt) * np.exp(-tt / 0.05))
    huelle = (1 - np.exp(-tt / 0.002)) * np.exp(-tt / 1.1)
    tremolo = 1 - 0.22 * (0.5 + 0.5 * np.sin(TAU * 5.5 * tt))
    return ausklang(x * huelle * tremolo, 0.3)


def note(name: str) -> float:
    """'A4' -> 440 Hz, 'C#5' usw."""
    stufen = {"C": -9, "D": -7, "E": -5, "F": -4, "G": -2, "A": 0, "B": 2}
    n = stufen[name[0]]
    rest = name[1:]
    if rest.startswith("#"):
        n += 1
        rest = rest[1:]
    elif rest.startswith("b"):
        n -= 1
        rest = rest[1:]
    oktave = int(rest)
    return 440.0 * 2 ** ((n + (oktave - 4) * 12) / 12)


# --------------------------------------------------------------------------
# Der gemeinsame Wohnungs-Klangpfad
# --------------------------------------------------------------------------


def raum_ir(rng, rt=0.42, hell=4800.0):
    """Impulsantwort eines kleinen, möblierten Zimmers (synthetisch)."""
    d = rt * 1.25
    tt = zeit(d)
    ir = rng.normal(size=len(tt)) * np.exp(-6.9 * tt / rt)
    ir = tp(ir, hell)
    for dt, g in [(0.009, 0.55), (0.013, 0.4), (0.019, 0.38), (0.027, 0.3), (0.034, 0.22)]:
        ir[sek(dt)] += g * (1 if rng.random() > 0.5 else -1) * 3
    vor = sek(0.006)
    ir[:vor] *= np.linspace(0, 1, vor)
    return ir / np.sqrt(np.sum(ir ** 2))


IR_WOHNUNG = raum_ir(np.random.default_rng(70))
IR_BAD = raum_ir(np.random.default_rng(71), rt=0.9, hell=7500.0)


def normieren(x, ziel_db=-1.0):
    spitze = np.max(np.abs(x)) + 1e-12
    return x / spitze * 10 ** (ziel_db / 20)


def ausblenden(x, ein=0.002, aus=0.01):
    x = x.copy()
    a, b = sek(ein), sek(aus)
    x[:a] *= np.linspace(0, 1, a)
    x[-b:] *= np.linspace(1, 0, b)
    return x


def stille_kappen(x, schwelle_db=-62.0):
    pegel = np.abs(x)
    grenze = np.max(pegel) * 10 ** (schwelle_db / 20)
    laut = np.nonzero(pegel > grenze)[0]
    if len(laut) == 0:
        return x
    return x[: min(len(x), laut[-1] + sek(0.02))]


def klangpfad(x, *, tief=40.0, hoch=9500.0, treiber=1.35, hall=0.16, ir=None,
              ziel_db=-1.0, schleife=False):
    """Gemeinsamer Abschluss für jeden Klang: Filter, Sättigung, Hall, Pegel."""
    ir = IR_WOHNUNG if ir is None else ir
    if schleife:
        x = zirkulaer(x, lambda s: tp(hp(s, tief), hoch))
    else:
        x = tp(hp(x, tief), hoch)
    x = x / (np.max(np.abs(x)) + 1e-12)
    x = np.tanh(treiber * x) / np.tanh(treiber)
    if schleife:
        if hall > 0:
            # Zirkuläre Faltung: der Hallschwanz wickelt sich an den Anfang.
            n = len(x)
            nass = np.fft.irfft(np.fft.rfft(x) * np.fft.rfft(ir, n), n)
            x = x + hall * nass
        return normieren(x, ziel_db)
    if hall > 0:
        nass = fftconvolve(x, ir)
        x = np.concatenate([x, np.zeros(len(ir) - 1)]) + hall * nass
    x = stille_kappen(x)
    return normieren(ausblenden(x), ziel_db)


def schleife_aus(x, kreuz=0.4):
    """Macht aus einem längeren Stück eine nahtlose Schleife (Überblendung)."""
    k = sek(kreuz)
    n = len(x) - k
    out = x[:n].copy()
    rampe = np.linspace(0, 1, k)
    out[:k] = x[:k] * rampe + x[n:] * (1 - rampe)
    return out


def zirkulaer(x, fn):
    """Wendet ein Filter so an, als liefe das Signal schon ewig im Kreis."""
    y = fn(np.concatenate([x, x]))
    return y[len(x):]


# --------------------------------------------------------------------------
# Register
# --------------------------------------------------------------------------

KLAENGE: dict[str, dict] = {}


def klang(name, kategorie="objekt", lautstaerke=0.8, schleife=False):
    def deko(fn):
        KLAENGE[name] = {"fn": fn, "kategorie": kategorie,
                         "lautstaerke": lautstaerke, "schleife": schleife}
        return fn
    return deko


# --------------------------------------------------------------------------
# Wiederkehrende Geräusch-Motive
# --------------------------------------------------------------------------


def papier_rascheln(rng, d=0.5, dichte=180):
    huelle = lambda t: (np.sin(np.pi * min(t / d, 1.0)) ** 0.7)
    krissel = knistern(rng, d, dichte, 1600, 9000, (1.0, 5.0), huelle)
    wisch = bp(rauschen(rng, d), 900, 6000) * punkte(d, [(0, 0), (d * 0.3, 0.5), (d, 0)])
    return krissel + 0.35 * wisch


def holz_aufprall(rng, staerke=1.0, hell=1.0):
    d = 0.18
    teile = modal([520 * hell, 1180 * hell, 2350 * hell, 3900 * hell],
                  [0.035, 0.022, 0.014, 0.008], [1, 0.6, 0.35, 0.2], d, rng, 0.06)
    return staerke * mix(teile * 0.6, 0.5 * wumms(180, 90, d, 0.03), 0.4 * klick(rng, 0.004, 1500, 7000))


def plastik_klick(rng, hell=1.0):
    d = 0.06
    return mix(modal([2500 * hell, 3800 * hell, 5600 * hell], [0.012, 0.008, 0.005], [1, 0.6, 0.4], d, rng, 0.05),
               0.8 * klick(rng, 0.003, 2500, 9000))


def metall_klack(rng, hell=1.0, lang=1.0):
    d = 0.25 * lang
    return mix(modal([1900 * hell, 3150 * hell, 4720 * hell, 6230 * hell],
                     [0.07 * lang, 0.05 * lang, 0.03 * lang, 0.02 * lang], [1, 0.7, 0.5, 0.3], d, rng, 0.03),
               klick(rng, 0.004, 3000, 10000))


def stoff_wisch(rng, d=1.2, hell=4500):
    x = bp(rauschen(rng, d), 250, hell)
    textur = 0.55 + 0.45 * glatt_zufall(rng, d, rate=38)
    return x * textur * punkte(d, [(0, 0), (d * 0.35, 1.0), (d * 0.7, 0.6), (d, 0)])


def luft_wisch(rng, d=0.5, von=500, bis=2500, rueck=None):
    """Luftzug mit gleitendem Bandpass (Filterbank-Näherung)."""
    x = rauschen(rng, d)
    tt = zeit(d)
    bis2 = rueck if rueck else bis
    mitte = np.where(tt < d * 0.6,
                     von + (bis - von) * (tt / (d * 0.6)),
                     bis + (bis2 - bis) * ((tt - d * 0.6) / (d * 0.4)))
    out = np.zeros_like(tt)
    for fc in np.geomspace(250, 7000, 14):
        band = bp(x, fc / 1.25, fc * 1.25)
        gewicht = np.exp(-0.5 * (np.log(fc / mitte) / 0.35) ** 2)
        out += band * gewicht
    return out * punkte(d, [(0, 0), (d * 0.45, 1), (d, 0)])


# --------------------------------------------------------------------------
# Objektklänge
# --------------------------------------------------------------------------


@klang("aktenordner")
def _aktenordner(rng):
    x = stille(1.1)
    x = einsetzen(x, holz_aufprall(rng, 0.6, 0.6), 0.0)          # Deckel klappt auf
    x = einsetzen(x, metall_klack(rng, 1.0), 0.16)               # Ringmechanik
    x = einsetzen(x, metall_klack(rng, 1.07), 0.21, 0.8)
    x = einsetzen(x, papier_rascheln(rng, 0.65, 220), 0.3, 0.7)  # Blätter
    return klangpfad(x)


@klang("quittungen")
def _quittungen(rng):
    x = stille(1.9)
    deckel = bp(rauschen(rng, 0.28), 300, 1400) * (0.5 + 0.5 * glatt_zufall(rng, 0.28, 30))
    x = einsetzen(x, deckel * ar(0.28, 0.05, 0.23, 1.5), 0.0, 0.7)
    x = einsetzen(x, wumms(200, 120, 0.12, 0.03), 0.27, 0.5)
    x = einsetzen(x, papier_rascheln(rng, 0.45, 260), 0.32, 0.6)
    # Registrierkasse: Ka ...
    ka = mix(metall_klack(rng, 0.7, 0.6), wumms(140, 70, 0.15, 0.04) * 0.8)
    x = einsetzen(x, ka, 0.78, 0.8)
    schublade = tp(rauschen(rng, 0.3), 900) * (0.6 + 0.4 * glatt_zufall(rng, 0.3, 40)) * ar(0.3, 0.02, 0.28, 1.0)
    x = einsetzen(x, schublade, 0.8, 0.5)
    # ... ching!
    x = einsetzen(x, glocke(1760, 1.8), 0.86, 0.55)
    return klangpfad(x, hoch=11000)


@klang("schreibmaschine")
def _schreibmaschine(rng):
    x = stille(1.8)
    t = 0.0
    for _ in range(7):
        anschlag = mix(klick(rng, 0.004, 3000, 10000) * 0.9,
                       modal([420, 980, 2500], [0.025, 0.012, 0.03], [0.7, 0.4, 0.25], 0.08, rng, 0.05),
                       wumms(160, 90, 0.06, 0.015) * 0.5)
        x = einsetzen(x, anschlag, t, rng.uniform(0.7, 1.0))
        t += rng.uniform(0.08, 0.16)
    x = einsetzen(x, glocke(2093, 1.5, decays=(0.9, 0.5, 0.6, 0.3, 0.2, 0.15, 0.1)), t + 0.05, 0.45)
    ratsche = stille(0.32)
    for i in range(12):
        ratsche = einsetzen(ratsche, klick(rng, 0.003, 2000, 8000), 0.02 + i * 0.022, 0.4)
    x = einsetzen(x, ratsche, t + 0.12)
    x = einsetzen(x, holz_aufprall(rng, 0.8, 0.8), t + 0.45)
    return klangpfad(x)


@klang("wuerfel")
def _wuerfel(rng):
    x = stille(1.3)
    for w, start in enumerate([0.0, 0.035]):
        t, abstand, staerke = start, 0.16, 1.0
        for _ in range(9):
            x = einsetzen(x, holz_aufprall(rng, staerke, rng.uniform(1.4, 1.9)), t)
            t += abstand * rng.uniform(0.85, 1.15)
            abstand *= 0.74
            staerke *= 0.78
        rollen = knistern(rng, 0.25, 90, 900, 5000, (2, 6))
        x = einsetzen(x, rollen, t, 0.25)
    return klangpfad(x, hall=0.12)


@klang("karten")
def _karten(rng):
    x = stille(1.4)
    d = 0.75
    flattern = stille(d)
    t = 0.0
    while t < d:
        flattern = einsetzen(flattern, klick(rng, 0.0025, 2200, 9000), t, rng.uniform(0.3, 1.0))
        t += 1 / (55 + 35 * np.sin(np.pi * t / d))
    bett = bp(rauschen(rng, d), 1500, 7000) * np.sin(np.pi * zeit(d) / d) ** 0.5 * 0.25
    x = einsetzen(x, flattern[: sek(d)] + bett, 0.0)
    x = einsetzen(x, luft_wisch(rng, 0.25, 1500, 4000, 1500), 0.8, 0.5)   # Brücke
    x = einsetzen(x, holz_aufprall(rng, 0.5, 0.7), 1.1)                     # Stapel klopfen
    x = einsetzen(x, holz_aufprall(rng, 0.4, 0.7), 1.22)
    return klangpfad(x)


@klang("plattenspieler")
def _plattenspieler(rng):
    x = stille(1.6)
    x = einsetzen(x, plastik_klick(rng, 0.8), 0.0, 0.6)                 # Tonarm-Hebel
    motor = sinus_glide(60, 100, 0.5) * 0.15 * ar(0.5, 0.2, 0.3, 1.0)
    x = einsetzen(x, motor, 0.05)
    x = einsetzen(x, wumms(90, 40, 0.35, 0.09), 0.62, 1.0)               # Nadel setzt auf
    knack = knistern(rng, 0.9, 30, 800, 7000, (1, 3)) + 0.06 * hp(rosa(rng, 0.9), 1500)
    x = einsetzen(x, knack * punkte(0.9, [(0, 1), (0.9, 0.6)]), 0.62, 0.8)
    return klangpfad(x)


@klang("vinyl-knistern", kategorie="ambient", lautstaerke=0.35, schleife=True)
def _vinyl(rng):
    d = 4.0
    x = knistern(rng, d + 0.4, 14, 700, 7000, (0.8, 2.5))
    x += knistern(rng, d + 0.4, 2.2, 400, 5000, (2, 5), laut=1.0) * 1.5
    x += 0.05 * hp(rosa(rng, d + 0.4), 1200)
    rumpeln = 0.04 * np.sin(TAU * 0.55 * zeit(d + 0.4))
    return klangpfad(schleife_aus(x + tp(rumpeln, 80), 0.4), hall=0.05, schleife=True)


@klang("fernseher")
def _fernseher(rng):
    x = stille(1.5)
    x = einsetzen(x, plastik_klick(rng, 0.6), 0.0)
    tt = zeit(0.8)
    brumm = (np.sin(TAU * 50 * tt) + 0.6 * np.sin(TAU * 100 * tt) + 0.4 * np.sin(TAU * 150 * tt))
    brumm *= punkte(0.8, [(0, 0), (0.08, 1), (0.8, 0)]) * (0.7 + 0.3 * np.sin(TAU * 13 * tt))
    x = einsetzen(x, brumm, 0.05, 0.9)
    pfeifen = np.sin(TAU * 7800 * zeit(1.3)) * punkte(1.3, [(0, 0), (0.3, 0.05), (1.3, 0.03)])
    x = einsetzen(x, pfeifen, 0.1)
    statik = bp(rauschen(rng, 1.1), 500, 8000) * punkte(1.1, [(0, 0), (0.05, 0.8), (1.1, 0.15)])
    x = einsetzen(x, statik, 0.25, 0.6)
    return klangpfad(x, hoch=10000)


@klang("fernseher-rauschen", kategorie="ambient", lautstaerke=0.2, schleife=True)
def _fernseher_rauschen(rng):
    d = 3.4
    x = bp(rauschen(rng, d), 400, 7500) * (0.75 + 0.25 * glatt_zufall(rng, d, 9))
    return klangpfad(schleife_aus(x, 0.4), hall=0.04, schleife=True)


@klang("buch")
def _buch(rng):
    x = stille(1.2)
    gleiten = tp(rauschen(rng, 0.32), 1800) * (0.5 + 0.5 * glatt_zufall(rng, 0.32, 35)) * ar(0.32, 0.05, 0.27, 1.2)
    x = einsetzen(x, gleiten, 0.0, 0.6)
    x = einsetzen(x, mix(holz_aufprall(rng, 0.9, 0.45), 0.6 * wumms(150, 80, 0.15, 0.04)), 0.33)
    for t in (0.55, 0.78):
        blatt = bp(rauschen(rng, 0.16), 1000, 6500) * ar(0.16, 0.015, 0.145, 2.0)
        blatt *= 0.6 + 0.4 * np.sin(TAU * 26 * zeit(0.16)) ** 2
        x = einsetzen(x, blatt, t, 0.7)
    return klangpfad(x)


@klang("telefon")
def _telefon(rng):
    x = stille(2.4)
    x = einsetzen(x, mix(plastik_klick(rng, 0.5), 0.7 * wumms(220, 140, 0.1, 0.025)), 0.0)  # Hörer ab
    t = 0.3
    for ziffer in (4, 7, 2):
        for i in range(8):  # Aufziehen
            x = einsetzen(x, klick(rng, 0.002, 2500, 8000), t + i * 0.028, 0.3)
        t += 0.3
        for i in range(ziffer):  # Rücklauf-Impulse
            impuls = mix(klick(rng, 0.003, 1500, 6000), 0.3 * modal([1250], [0.02], [1], 0.04))
            x = einsetzen(x, impuls, t + i * 0.1, 0.55)
        t += ziffer * 0.1 + 0.12
    return klangpfad(x)


@klang("telefon-klingeln", lautstaerke=0.7)
def _telefon_klingeln(rng):
    x = stille(2.6)
    for start in (0.0, 1.4):
        d = 1.0
        tt = zeit(d)
        hammer = (0.5 + 0.5 * np.sign(np.sin(TAU * 20 * tt)))
        g1 = glocke(880, d, decays=(0.6, 0.4, 0.4, 0.3, 0.2, 0.2, 0.1), schwebung=4) * hammer
        g2 = glocke(1046, d, decays=(0.6, 0.4, 0.4, 0.3, 0.2, 0.2, 0.1), schwebung=4) * (1 - hammer)
        x = einsetzen(x, (g1 + g2) * ar(d, 0.005, 0.995, 0.5), start)
    return klangpfad(x, hoch=10000)


@klang("herd")
def _herd(rng):
    x = stille(1.5)
    x = einsetzen(x, knarzen(rng, 0.12, 900, 1300, 60, (700, 3000)) * 0.4, 0.0)   # Drehknopf
    for i in range(3):
        x = einsetzen(x, mix(klick(rng, 0.003, 3500, 11000), 0.3 * metall_klack(rng, 1.6, 0.3)), 0.15 + i * 0.14, 0.8)
    fwumm = mix(tp(rauschen(rng, 0.6), 450) * ar(0.6, 0.02, 0.58, 2.0) * 1.6, 0.8 * wumms(70, 40, 0.4, 0.12))
    x = einsetzen(x, fwumm, 0.58)
    flamme = bp(rauschen(rng, 0.9), 300, 2200) * punkte(0.9, [(0, 0), (0.1, 0.4), (0.9, 0)])
    x = einsetzen(x, flamme, 0.6, 0.5)
    return klangpfad(x)


def _bruzzeln(rng, d, dichte=900, grund=0.35):
    tt = zeit(d)
    flackern = 0.6 + 0.4 * glatt_zufall(rng, d, 14)
    grundrauschen = bp(rauschen(rng, d), 2600, 11000) * flackern * grund
    knacken = knistern(rng, d, dichte, 2200, 10000, (0.3, 1.6))
    platzen = knistern(rng, d, 12, 900, 5000, (2, 6), laut=1.0) * 0.8
    return grundrauschen + knacken + platzen


@klang("pfanne-zisch")
def _pfanne_zisch(rng):
    d = 2.0
    x = _bruzzeln(rng, d, 1500, 0.6) * punkte(d, [(0, 0), (0.03, 1.0), (0.4, 0.75), (1.4, 0.35), (2.0, 0.0)])
    x = einsetzen(x, tp(rauschen(rng, 0.12), 600) * ar(0.12, 0.005, 0.11, 2), 0.0, 0.5)  # "Plopp" in die Pfanne
    return klangpfad(x, hoch=12500, hall=0.1)


@klang("pfanne-bruzzeln", kategorie="ambient", lautstaerke=0.35, schleife=True)
def _pfanne_bruzzeln(rng):
    d = 4.0
    x = _bruzzeln(rng, d + 0.5, 700, 0.35)
    return klangpfad(schleife_aus(x, 0.5), hoch=12500, hall=0.08, schleife=True)


@klang("kuehlschrank")
def _kuehlschrank(rng):
    x = stille(1.6)
    sog = mix(wumms(95, 55, 0.25, 0.06), 0.5 * tp(rauschen(rng, 0.12), 700) * abkling(0.12, 0.03))
    x = einsetzen(x, sog, 0.0)
    x = einsetzen(x, plastik_klick(rng, 1.2), 0.08, 0.4)  # Licht-Schalter
    for t, verst in ((0.32, 1.0), (0.39, 1.04)):
        glas = modal([1720 * verst, 4310 * verst, 7900 * verst], [0.45, 0.22, 0.1], [1, 0.5, 0.25], 0.8, rng, 0.01)
        x = einsetzen(x, glas, t, 0.5)
    tt = zeit(1.2)
    brumm = (np.sin(TAU * 50 * tt) * 0.5 + np.sin(TAU * 100 * tt) * 0.6 + np.sin(TAU * 150 * tt) * 0.3)
    x = einsetzen(x, brumm * punkte(1.2, [(0, 0), (0.3, 0.25), (1.2, 0)]), 0.2)
    return klangpfad(x, tief=35, hoch=11000)


@klang("kuehlschrank-brummen", kategorie="ambient", lautstaerke=0.25, schleife=True)
def _kuehlschrank_brummen(rng):
    d = 4.0
    tt = zeit(d)
    x = np.zeros_like(tt)
    for k, a in ((1, 0.5), (2, 0.8), (3, 0.35), (4, 0.25), (5, 0.12)):
        x += a * np.sin(TAU * 50 * k * tt)
    x *= 0.85 + 0.15 * np.sin(TAU * 0.25 * tt)
    surren = bp(rauschen(rng, d), 180, 900) * 0.08 * (0.5 + 0.5 * np.sin(TAU * 100 * tt))
    return klangpfad(x + surren, tief=35, hoch=4000, hall=0.03, schleife=True)


@klang("apotheke")
def _apotheke(rng):
    x = stille(1.7)
    x = einsetzen(x, knarzen(rng, 0.5, 650, 1150, 40, (500, 3200)), 0.0, 0.5)   # Scharnier
    x = einsetzen(x, metall_klack(rng, 1.3, 0.5), 0.48, 0.5)                    # Magnetschnapper
    x = einsetzen(x, modal([5200, 7400], [0.4, 0.25], [0.3, 0.2], 0.6), 0.5, 0.3)  # Spiegelglas
    for i in range(3):                                                           # Tablettendose
        schuetteln = knistern(rng, 0.09, 140, 2000, 8000, (1, 3)) + 0.3 * bp(rauschen(rng, 0.09), 700, 1600)
        x = einsetzen(x, schuetteln * ar(0.09, 0.01, 0.08, 1.0), 0.82 + i * 0.17, 0.9)
    return klangpfad(x)


@klang("bett")
def _bett(rng):
    x = stille(2.4)
    x = einsetzen(x, knarzen(rng, 0.45, 170, 260, 22, (120, 900)), 0.0, 0.55)          # Rahmen knarzt
    plumps = mix(tp(rauschen(rng, 0.3), 320) * ar(0.3, 0.01, 0.29, 2.0), 0.9 * wumms(80, 50, 0.3, 0.08))
    x = einsetzen(x, plumps, 0.25)
    feder = np.sin(TAU * 220 * zeit(0.6) + 0.6 * np.sin(TAU * 6 * zeit(0.6))) * abkling(0.6, 0.15)
    x = einsetzen(x, feder, 0.27, 0.08)
    x = einsetzen(x, stoff_wisch(rng, 1.5, 4200), 0.55, 0.75)                          # Decke drüber
    x = einsetzen(x, stoff_wisch(rng, 0.35, 2500), 1.95, 0.35)                         # Zurechtzupfen
    return klangpfad(x, hall=0.12)


@klang("wecker-ticken", kategorie="ambient", lautstaerke=0.25, schleife=True)
def _ticken(rng):
    d = 2.0
    x = np.zeros(sek(d))
    for i, t in enumerate((0.0, 0.5, 1.0, 1.5)):
        hoehe = 2300 if i % 2 == 0 else 1950
        tick = mix(modal([hoehe, hoehe * 2.3], [0.015, 0.008], [1, 0.4], 0.05, rng), 0.5 * klick(rng, 0.002, 3000, 9000))
        x = einsetzen_ring(x, tick, t, 1.0 if i % 2 == 0 else 0.75)
    return klangpfad(x, hall=0.18, schleife=True)


@klang("lavalampe")
def _lavalampe(rng):
    x = stille(1.2)
    for t in (0.0, 0.22, 0.31, 0.6):
        f0 = rng.uniform(220, 320)
        blubb = sinus_glide(f0, f0 * 2.6, 0.12) * ar(0.12, 0.004, 0.116, 2.0)
        x = einsetzen(x, blubb, t, rng.uniform(0.5, 1.0))
    x = einsetzen(x, wumms(90, 60, 0.3, 0.1) * 0.4, 0.05)
    return klangpfad(x, hoch=5000, hall=0.2)


@klang("tuer")
def _tuer(rng):
    x = stille(1.3)
    x = einsetzen(x, metall_klack(rng, 0.85, 0.6), 0.0, 0.7)                    # Klinke
    x = einsetzen(x, knarzen(rng, 0.5, 300, 520, 26, (200, 1600)), 0.1, 0.35)  # Angel
    x = einsetzen(x, luft_wisch(rng, 0.7, 400, 1400, 500), 0.15, 0.6)          # Luftzug
    return klangpfad(x)


@klang("kassettenturm")
def _kassettenturm(rng):
    x = stille(0.6)
    x = einsetzen(x, plastik_klick(rng, 1.0), 0.0)
    x = einsetzen(x, plastik_klick(rng, 0.85), 0.09, 0.8)
    x = einsetzen(x, bp(rauschen(rng, 0.15), 1200, 5000) * ar(0.15, 0.02, 0.13, 2), 0.14, 0.3)
    x = einsetzen(x, mix(plastik_klick(rng, 0.7), 0.4 * wumms(260, 160, 0.06, 0.02)), 0.3)
    return klangpfad(x)


@klang("kassette-rein", kategorie="ui", lautstaerke=0.8)
def _kassette_rein(rng):
    x = stille(1.0)
    gleiten = tp(rauschen(rng, 0.15), 2500) * ar(0.15, 0.03, 0.12, 1.5)
    x = einsetzen(x, gleiten, 0.0, 0.4)
    x = einsetzen(x, mix(plastik_klick(rng, 0.75), 0.9 * wumms(170, 90, 0.12, 0.03)), 0.15)   # Einrasten
    tt = zeit(0.55)
    f = 60 + 55 * (1 - np.exp(-tt / 0.12))
    motor = np.sin(TAU * np.cumsum(f) / SR) + 0.4 * np.sin(TAU * np.cumsum(2 * f) / SR)
    motor = motor * 0.25 + 0.15 * bp(rauschen(rng, 0.55), 3000, 9000)
    x = einsetzen(x, motor * punkte(0.55, [(0, 0), (0.1, 1), (0.55, 0)]), 0.3)
    return klangpfad(x, hall=0.1)


@klang("kassette-raus", kategorie="ui", lautstaerke=0.8)
def _kassette_raus(rng):
    x = stille(0.7)
    x = einsetzen(x, mix(metall_klack(rng, 0.6, 0.5), wumms(200, 110, 0.1, 0.025)), 0.0)
    feder = knistern(rng, 0.12, 120, 1500, 6000, (1, 3))
    x = einsetzen(x, feder, 0.03, 0.4)
    x = einsetzen(x, plastik_klick(rng, 0.9), 0.16, 0.6)
    return klangpfad(x, hall=0.1)


@klang("kassette-spult", kategorie="ui", lautstaerke=0.25, schleife=True)
def _kassette_spult(rng):
    d = 2.4
    tt = zeit(d + 0.3)
    wackel = 1 + 0.03 * np.sin(TAU * 3.1 * tt) + 0.015 * (glatt_zufall(rng, d + 0.3, 6) - 0.5)
    f = 118 * wackel
    motor = np.sin(TAU * np.cumsum(f) / SR) * 0.6 + 0.3 * np.sin(TAU * np.cumsum(3 * f) / SR)
    band = bp(rauschen(rng, d + 0.3), 3500, 10000) * 0.25 * (0.8 + 0.2 * np.sin(TAU * 7 * tt))
    return klangpfad(schleife_aus(motor * 0.4 + band, 0.3), hall=0.05, schleife=True)


# --------------------------------------------------------------------------
# Schritte
# --------------------------------------------------------------------------


def _schritt(rng, art):
    d = 0.3
    x = stille(d)
    if art == "holz":
        ferse = mix(wumms(95, 60, 0.18, 0.05), 0.4 * tp(rauschen(rng, 0.08), 700) * abkling(0.08, 0.02),
                    0.25 * modal([310, 720], [0.04, 0.02], [1, 0.5], 0.1, rng, 0.1))
        x = einsetzen(x, ferse, 0.0)
        x = einsetzen(x, klick(rng, 0.005, 500, 2500) * 0.35, rng.uniform(0.07, 0.1))
        if rng.random() < 0.5:
            x = einsetzen(x, knarzen(rng, 0.15, 180, 300, 30, (150, 900)) * 0.15, 0.05)
    elif art == "teppich":
        x = einsetzen(x, mix(tp(rauschen(rng, 0.12), 260) * ar(0.12, 0.01, 0.11, 2), 0.5 * wumms(75, 50, 0.12, 0.04)), 0.0)
        x = einsetzen(x, tp(rauschen(rng, 0.08), 900) * ar(0.08, 0.01, 0.07, 2) * 0.25, 0.08)
    else:  # fliese
        x = einsetzen(x, mix(klick(rng, 0.006, 1500, 8000), 0.5 * modal([1150, 2450], [0.025, 0.012], [1, 0.5], 0.06, rng, 0.08)), 0.0)
        x = einsetzen(x, klick(rng, 0.004, 2500, 9000) * 0.45, rng.uniform(0.06, 0.09))
        x = einsetzen(x, wumms(110, 70, 0.08, 0.02) * 0.3, 0.0)
    return x


for _art in ("holz", "teppich", "fliese"):
    for _i in (1, 2, 3):
        def _mach(rng, art=_art):
            return klangpfad(_schritt(rng, art), hall=0.2 if art == "fliese" else 0.1,
                             ir=IR_BAD if art == "fliese" else None)
        klang(f"schritt-{_art}-{_i}", kategorie="schritt", lautstaerke=0.45)(_mach)


# --------------------------------------------------------------------------
# Atmosphäre
# --------------------------------------------------------------------------


@klang("raumton", kategorie="ambient", lautstaerke=0.18, schleife=True)
def _raumton(rng):
    d = 6.0
    x = tp(rosa(rng, d + 0.6), 900) * 0.5
    tt = zeit(d + 0.6)
    x += 0.12 * np.sin(TAU * 50 * tt) + 0.06 * np.sin(TAU * 100 * tt)
    verkehr = tp(rauschen(rng, d + 0.6), 300) * glatt_zufall(rng, d + 0.6, 0.6) ** 2 * 0.8
    return klangpfad(schleife_aus(x + verkehr, 0.6), tief=30, hoch=3000, hall=0.05, schleife=True)


@klang("tropfen", kategorie="ambient", lautstaerke=0.4)
def _tropfen(rng):
    x = stille(0.9)
    plink = sinus_glide(700, 1500, 0.07) * ar(0.07, 0.002, 0.068, 2.5)
    x = einsetzen(x, plink, 0.0)
    x = einsetzen(x, klick(rng, 0.004, 2500, 9000) * 0.3, 0.0)
    return klangpfad(x, hall=0.4, ir=IR_BAD, hoch=9000)


@klang("musik-schleife", kategorie="musik", lautstaerke=0.45, schleife=True)
def _musik(rng):
    """Acht Takte 70er-Lounge: E-Piano, Bass, Besen-Schlagzeug, Bandlauf-Wackeln."""
    bpm = 92
    schlag = 60 / bpm
    takte = 8
    laenge = takte * 4 * schlag
    x = np.zeros(sek(laenge))
    akkorde = [
        ("D2", ["F#3", "A3", "C#4", "E4"]),   # Dmaj9
        ("B1", ["D3", "F#3", "A3", "C#4"]),   # Bm9
        ("E2", ["G3", "B3", "D4", "F#4"]),    # Em9
        ("A2", ["G3", "C#4", "F#4", "B4"]),   # A13
        ("D2", ["F#3", "A3", "C#4", "E4"]),
        ("B1", ["D#3", "A3", "D4", "F#4"]),   # B7(#9)
        ("E2", ["G3", "B3", "D4", "F#4"]),
        ("A2", ["G3", "C#4", "E4", "B4"]),    # A9
    ]
    for t_i, (grundton, stimmen) in enumerate(akkorde):
        t0 = t_i * 4 * schlag
        # E-Piano: Akkord auf 1 und angeschoben auf 2+
        for anschlag_t, staerke in ((0.0, 1.0), (1.5 * schlag, 0.6), (3.0 * schlag, 0.45)):
            for k, n in enumerate(stimmen):
                ton = epiano(note(n), 2.0, staerke) * (0.9 - 0.08 * k)
                x = einsetzen_ring(x, ton, t0 + anschlag_t + k * 0.012, 0.22)
        # Bass: Grundton, Quinte, Oktave, Durchgang
        g = note(grundton)
        for bt, faktor, dauer in ((0.0, 1.0, 1.2), (1.5, 1.5, 0.45), (2.0, 2.0, 0.6), (3.0, 1.5, 0.4), (3.5, 1.335, 0.4)):
            tt = zeit(dauer * schlag)
            f = g * faktor
            bass = (np.sin(TAU * f * tt) + 0.5 * np.sin(TAU * 2 * f * tt) + 0.2 * np.sin(TAU * 3 * f * tt))
            bass *= ar(dauer * schlag, 0.006, dauer * schlag - 0.006, 1.6)
            x = einsetzen_ring(x, bass, t0 + bt * schlag, 0.5)
        # Schlagzeug
        for s in range(4):
            ts = t0 + s * schlag
            if s in (0, 2):
                x = einsetzen_ring(x, wumms(110, 48, 0.35, 0.11), ts, 0.55)
            if s in (1, 3):
                besen = bp(rauschen(rng, 0.25), 1800, 7000) * ar(0.25, 0.008, 0.24, 2.2)
                x = einsetzen_ring(x, besen, ts, 0.3)
            for achtel in (0.0, 0.5):
                hihat = hp(rauschen(rng, 0.05), 7000) * abkling(0.05, 0.012)
                x = einsetzen_ring(x, hihat, ts + achtel * schlag + (0.03 if achtel else 0), 0.12)
    # Bandlauf-Wackeln (Wow & Flutter) als zeitliche Verzerrung
    n = len(x)
    f_wow = max(1, round(0.5 * laenge)) / laenge   # ganze Perioden pro Schleife
    idx = np.arange(n) + 0.0018 * SR * np.sin(TAU * f_wow * np.arange(n) / SR) / (TAU * f_wow)
    x = np.interp(idx % n, np.arange(n), x)
    x = zirkulaer(x, lambda s: tp(s, 6500))
    x += 0.5 * knistern(rng, laenge, 6, 800, 6000, (0.8, 2.5))[:n]
    return klangpfad(x, hoch=7000, treiber=1.6, hall=0.1, schleife=True)


@klang("traum-flaeche", kategorie="musik", lautstaerke=0.35, schleife=True)
def _traum(rng):
    """Schwebende Fläche, wenn man im Bett liegt (Dmaj9, langsam atmend)."""
    d = 8.0
    tt = zeit(d)
    x = np.zeros_like(tt)
    for n in ("D3", "A3", "C#4", "E4", "F#4"):
        f = note(n)
        for verst in (-0.25, 0.0, 0.3):
            ff = f + verst
            # Ganzzahlige Schwingungen pro Schleife, damit es nahtlos bleibt
            ff = round(ff * d) / d
            x += np.sin(TAU * ff * tt) * 0.3
    atem = 0.6 + 0.4 * np.sin(TAU * tt / d) ** 2
    x *= atem
    x = zirkulaer(x, lambda s: tp(s, 1800))
    return klangpfad(x, hoch=2500, treiber=1.1, hall=0.25, schleife=True)


# --------------------------------------------------------------------------
# Bedienoberfläche
# --------------------------------------------------------------------------


@klang("panel-auf", kategorie="ui", lautstaerke=0.55)
def _panel_auf(rng):
    x = luft_wisch(rng, 0.28, 600, 3500, 3500)
    x = einsetzen(x, sinus_glide(380, 520, 0.08) * ar(0.08, 0.004, 0.076, 2.5) * 0.5, 0.22)
    x = einsetzen(x, papier_rascheln(rng, 0.2, 160) * 0.4, 0.05)
    return klangpfad(x, hall=0.08)


@klang("panel-zu", kategorie="ui", lautstaerke=0.5)
def _panel_zu(rng):
    x = luft_wisch(rng, 0.25, 3200, 700, 500)
    x = einsetzen(x, wumms(160, 90, 0.1, 0.03) * 0.5, 0.2)
    return klangpfad(x, hall=0.08)


@klang("klick", kategorie="ui", lautstaerke=0.5)
def _klick(rng):
    return klangpfad(mix(plastik_klick(rng, 0.7), 0.3 * wumms(300, 200, 0.04, 0.01)), hall=0.05)


@klang("hover", kategorie="ui", lautstaerke=0.25)
def _hover(rng):
    blubb = sinus_glide(500, 900, 0.05) * ar(0.05, 0.003, 0.047, 2.5)
    return klangpfad(blubb, hall=0.06, hoch=6000)


for _i in (1, 2, 3):
    def _tipp(rng):
        x = mix(klick(rng, 0.003, 2500, 9000) * 0.8, modal([1800 * rng.uniform(0.9, 1.1)], [0.01], [0.4], 0.03))
        return klangpfad(x, hall=0.04)
    klang(f"tipp-{_i}", kategorie="ui", lautstaerke=0.18)(_tipp)


@klang("senden", kategorie="ui", lautstaerke=0.55)
def _senden(rng):
    x = stille(0.8)
    for i in range(8):
        x = einsetzen(x, klick(rng, 0.0025, 2000, 8000), i * 0.02, 0.35)
    x = einsetzen(x, glocke(2637, 1.1, decays=(0.6, 0.35, 0.4, 0.2, 0.15, 0.1, 0.08)), 0.2, 0.35)
    return klangpfad(x, hall=0.1)


@klang("fertig", kategorie="ui", lautstaerke=0.5)
def _fertig(rng):
    x = stille(1.6)
    for i, n in enumerate(("D5", "F#5", "A5", "C#6")):
        x = einsetzen(x, vibraphon(note(n), 1.6), i * 0.085, 0.5)
    return klangpfad(x, hall=0.2, hoch=8000)


@klang("fehler", kategorie="ui", lautstaerke=0.5)
def _fehler(rng):
    x = stille(1.1)
    for i, (n, d) in enumerate((("A3", 0.32), ("G#3", 0.55))):
        tt = zeit(d)
        f = note(n) * (1 + 0.01 * np.sin(TAU * 5 * tt))
        saege = 2 * ((np.cumsum(f) / SR) % 1) - 1
        wah = np.zeros_like(tt)
        for fc in np.geomspace(300, 3000, 8):
            band = bp(saege, fc / 1.3, fc * 1.3)
            ziel = 500 + 1200 * np.sin(np.pi * tt / d)
            wah += band * np.exp(-0.5 * (np.log(fc / ziel) / 0.4) ** 2)
        x = einsetzen(x, wah * ar(d, 0.02, d - 0.02, 1.2), i * 0.36)
    return klangpfad(x, hall=0.12, hoch=5000)


@klang("grundriss", kategorie="ui", lautstaerke=0.5)
def _grundriss(rng):
    x = papier_rascheln(rng, 0.45, 250)
    x = einsetzen(x, luft_wisch(rng, 0.35, 800, 3000, 1200) * 0.6, 0.1)
    return klangpfad(x, hall=0.08)


@klang("funkeln", kategorie="ui", lautstaerke=0.45)
def _funkeln(rng):
    x = stille(1.3)
    for i, n in enumerate(("A5", "B5", "D6", "E6", "F#6", "A6")):
        x = einsetzen(x, glocke(note(n), 1.2, decays=(0.5, 0.3, 0.3, 0.2, 0.15, 0.1, 0.08)) * 0.4, i * 0.05)
    return klangpfad(x, hall=0.3, hoch=11000)


# --------------------------------------------------------------------------
# Brettspiele am Spieltisch
# --------------------------------------------------------------------------


@klang("spiel-setzen", kategorie="ui", lautstaerke=0.7)
def _spiel_setzen(rng):
    """Holzfigur mit Filzboden wird aufs Brett gesetzt: kurzes, dumpfes Tock."""
    x = stille(0.32)
    x = einsetzen(x, stoff_wisch(rng, 0.06, 2500) * 0.25, 0.0)
    x = einsetzen(x, holz_aufprall(rng, 0.9, 1.15), 0.045)
    x = einsetzen(x, wumms(150, 85, 0.12, 0.025) * 0.45, 0.045)
    return klangpfad(x, hall=0.07, hoch=7000)


@klang("spiel-schlagen", kategorie="ui", lautstaerke=0.75)
def _spiel_schlagen(rng):
    """Figur wird geschlagen: helles Anstoßen, die Figur kippelt weg, dann setzt der Angreifer auf."""
    x = stille(0.6)
    x = einsetzen(x, holz_aufprall(rng, 0.85, 1.9), 0.0)
    t, staerke = 0.07, 0.45
    for _ in range(4):
        x = einsetzen(x, holz_aufprall(rng, staerke, rng.uniform(1.6, 2.1)), t)
        t += rng.uniform(0.045, 0.065)
        staerke *= 0.62
    x = einsetzen(x, holz_aufprall(rng, 1.0, 1.1), 0.25)
    x = einsetzen(x, wumms(140, 80, 0.14, 0.03) * 0.5, 0.25)
    return klangpfad(x, hall=0.09, hoch=8000)


@klang("spiel-chip", kategorie="ui", lautstaerke=0.6)
def _spiel_chip(rng):
    """Plastikchip fällt ins Gitter und klappert aus."""
    x = stille(0.55)
    x = einsetzen(x, luft_wisch(rng, 0.12, 1500, 3500) * 0.15, 0.0)
    t, staerke, abstand = 0.1, 1.0, 0.07
    for _ in range(6):
        x = einsetzen(x, plastik_klick(rng, rng.uniform(0.75, 0.95)) * staerke, t)
        t += abstand
        abstand *= 0.72
        staerke *= 0.55
    x = einsetzen(x, wumms(220, 140, 0.06, 0.015) * 0.4, 0.1)
    return klangpfad(x, hall=0.08)


@klang("spiel-sieg", kategorie="ui", lautstaerke=0.55)
def _spiel_sieg(rng):
    """Kleine Siegesfanfare: Vibraphon-Arpeggio, Schlussakkord und Glitzern."""
    x = stille(2.4)
    for i, n in enumerate(("G4", "C5", "E5", "G5")):
        x = einsetzen(x, vibraphon(note(n), 0.9), i * 0.11, 0.45)
    for n in ("C5", "E5", "G5", "C6"):
        x = einsetzen(x, vibraphon(note(n), 1.9), 0.5, 0.32)
    for i, n in enumerate(("E6", "G6", "C7")):
        x = einsetzen(x, glocke(note(n), 1.0, decays=(0.45, 0.3, 0.3, 0.2, 0.15, 0.1, 0.08)) * 0.22, 0.56 + i * 0.07)
    return klangpfad(x, hall=0.24, hoch=10000)


@klang("spiel-verloren", kategorie="ui", lautstaerke=0.45)
def _spiel_verloren(rng):
    """Freundliche Wah-wah-Posaune abwärts – ärgerlich, aber nicht gemein."""
    x = stille(2.1)
    folge = (("G3", 0.28), ("F#3", 0.28), ("F3", 0.28), ("E3", 0.9))
    t = 0.0
    for i, (n, d) in enumerate(folge):
        tt = zeit(d)
        vib = 0.012 * np.sin(TAU * 5.5 * tt) * (tt / d if i == len(folge) - 1 else 0)
        f = note(n) * (1 + vib)
        saege = 2 * ((np.cumsum(f) / SR) % 1) - 1
        wah = np.zeros_like(tt)
        ziel = 450 + 900 * np.sin(np.pi * np.minimum(tt / min(d, 0.3), 1.0)) ** 2
        for fc in np.geomspace(250, 2800, 8):
            band = bp(saege, fc / 1.3, fc * 1.3)
            wah += band * np.exp(-0.5 * (np.log(fc / ziel) / 0.4) ** 2)
        x = einsetzen(x, wah * ar(d, 0.025, d - 0.03, 1.4), t)
        t += d + 0.03
    return klangpfad(x, hall=0.14, hoch=4500)


# --------------------------------------------------------------------------
# Ausgabe
# --------------------------------------------------------------------------


def schreibe_wav(pfad: Path, x: np.ndarray):
    daten = np.clip(x, -1, 1)
    daten = (daten * 32767).astype("<i2")
    with wave.open(str(pfad), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(daten.tobytes())


def main(filter_wort: str | None = None):
    ZIEL.mkdir(parents=True, exist_ok=True)
    verzeichnis = {}
    manifest_pfad = ZIEL / "klaenge.json"
    if manifest_pfad.exists():
        verzeichnis = json.loads(manifest_pfad.read_text(encoding="utf-8"))
    for i, (name, info) in enumerate(sorted(KLAENGE.items())):
        if filter_wort and filter_wort not in name:
            continue
        rng = np.random.default_rng(1970 + sum(map(ord, name)))
        x = info["fn"](rng)
        if not np.all(np.isfinite(x)):
            raise RuntimeError(f"{name}: ungültige Werte")
        datei = f"{name}.wav"
        schreibe_wav(ZIEL / datei, x)
        verzeichnis[name] = {
            "datei": datei,
            "kategorie": info["kategorie"],
            "lautstaerke": info["lautstaerke"],
            "schleife": info["schleife"],
            "dauer": round(len(x) / SR, 3),
        }
        print(f"  {name:24s} {len(x) / SR:5.2f} s  {info['kategorie']}")
    manifest_pfad.write_text(json.dumps(dict(sorted(verzeichnis.items())), ensure_ascii=False, indent=1),
                             encoding="utf-8")
    print(f"{len(verzeichnis)} Klänge in {ZIEL}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else None)
