"""Instrumente, Notenleser und Mischpult für den Orangerie-Soundtrack.

Alles ist synthetisch: Akkordeon (Musette mit drei Stimmzungen), Geige,
Streicher, Pizzicato, Kontrabass, Klavier, Celesta, Glockenspiel, Klarinette,
Fagott, Tuba, Gitarre, dazu 70er-Farben (Vibraphon, E-Piano, String-Machine)
und leises Schlagwerk. Ein gemeinsamer Hall und ein gemeinsamer Bandpfad
halten die Stücke zusammen.

Wird von werkzeuge/musik.py benutzt (dort stehen die Noten).
"""
from __future__ import annotations

import re
import zlib
from collections import defaultdict
from dataclasses import dataclass, field
from functools import lru_cache

import numpy as np
from scipy.signal import butter, fftconvolve, lfilter, sosfilt

SR = 44100
TAU = 2 * np.pi
N_TAB = 4096

# --------------------------------------------------------------------------
# Grundbausteine
# --------------------------------------------------------------------------


def sek(d: float) -> int:
    return max(1, int(round(d * SR)))


STUFEN = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def midi(name: str) -> int:
    """'A4' -> 69, 'C#5' -> 73, 'Bb3' -> 58."""
    n = STUFEN[name[0].upper()]
    rest = name[1:]
    while rest and rest[0] in "#b":
        n += 1 if rest[0] == "#" else -1
        rest = rest[1:]
    return n + 12 * (int(rest) + 1)


def hz(m: float) -> float:
    return 440.0 * 2 ** ((m - 69) / 12)


def _sos(art, f, ordnung=2):
    nyq = SR / 2 * 0.98
    if isinstance(f, (list, tuple)):
        f = [min(max(15.0, x), nyq) for x in f]
    else:
        f = min(max(15.0, f), nyq)
    return butter(ordnung, f, btype=art, fs=SR, output="sos")


def tp(x, f, ordnung=2):
    return sosfilt(_sos("lowpass", f, ordnung), x, axis=-1)


def hp(x, f, ordnung=2):
    return sosfilt(_sos("highpass", f, ordnung), x, axis=-1)


def bp(x, lo, hi, ordnung=2):
    return sosfilt(_sos("bandpass", [lo, hi], ordnung), x, axis=-1)


def glocke_eq(x, f, q, db):
    """Glockenfilter (RBJ-Kochbuch): hebt oder senkt ein Band um db."""
    a = 10 ** (db / 40)
    w0 = TAU * f / SR
    alpha = np.sin(w0) / (2 * q)
    b = np.array([1 + alpha * a, -2 * np.cos(w0), 1 - alpha * a])
    aa = np.array([1 + alpha / a, -2 * np.cos(w0), 1 - alpha / a])
    return lfilter(b / aa[0], aa / aa[0], x, axis=-1)


def eq(x, baender):
    for f, q, db in baender:
        x = glocke_eq(x, f, q, db)
    return x


def glatt_zufall(rng, n, rate=4.0):
    """Weicher Zufallsverlauf zwischen etwa -1 und 1 mit `rate` Stützstellen pro Sekunde."""
    punkte = max(2, int(n / SR * rate) + 3)
    werte = rng.uniform(-1, 1, punkte)
    x = np.linspace(0, punkte - 1, n)
    i = np.minimum(x.astype(int), punkte - 2)
    fr = x - i
    fr = fr * fr * (3 - 2 * fr)
    return werte[i] * (1 - fr) + werte[i + 1] * fr


def formant(fk, spitzen):
    """Verstärkung (linear) einer Summe weicher Resonanzbuckel in dB."""
    db = np.zeros_like(fk)
    for f, breite, g in spitzen:
        db += g / (1 + ((fk - f) / breite) ** 2)
    return 10 ** (db / 20)


def tabelle(amps, phasen):
    """Einzyklus-Wellenform aus Teiltonamplituden (Sinus-Phasen)."""
    k = np.arange(1, len(amps) + 1)
    spek = np.zeros(N_TAB // 2 + 1, complex)
    spek[k] = amps * np.exp(1j * (phasen - np.pi / 2)) * (N_TAB / 2)
    return np.fft.irfft(spek, N_TAB)


def oszillator(tab, f, n, phase0=0.0):
    """Liest eine Wellentabelle mit fester (Skalar) oder gleitender (Array) Frequenz."""
    if np.isscalar(f):
        ph = phase0 + f * np.arange(n) / SR
    else:
        ph = phase0 + np.cumsum(f) / SR
    idx = (ph - np.floor(ph)) * N_TAB
    i0 = idx.astype(np.int64) % N_TAB
    fr = idx - np.floor(idx)
    i1 = (i0 + 1) % N_TAB
    return tab[i0] + (tab[i1] - tab[i0]) * fr


def huelle(n, einschwingen, dauer, ausklingen, weich=True):
    t = np.arange(n) / SR
    if weich:
        an = 1 - np.exp(-t / max(1e-4, einschwingen / 3))
    else:
        an = np.minimum(1, t / max(1e-4, einschwingen))
    aus = np.where(t < dauer, 1.0, np.exp(-(t - dauer) / max(1e-4, ausklingen / 3.5)))
    return an * aus


def rausch(rng, n):
    return rng.standard_normal(n)


# --------------------------------------------------------------------------
# Instrumente: jede Funktion liefert einen Mono-Klang (oder Stereo, wo vermerkt)
# --------------------------------------------------------------------------

ZUNGEN = {
    # Schwebung in Hertz (bei 440 Hz) und Lautstärke je Stimmzunge. Musette: eine Zunge höher, eine tiefer
    # gestimmt -> das typische Schweben. Wie beim echten Instrument bleibt die Schwebung über die Tastatur
    # ungefähr gleich schnell (in Cent also unten mehr als oben).
    "musette": [(0.0, 1.0), (3.4, 0.75), (-3.0, 0.7)],
    "trocken": [(0.0, 1.0), (0.9, 0.55)],
    "bandoneon": [(0.0, 1.0), (0.4, 0.8)],
}


def _schwebung_cent(hertz, f):
    b = hertz * (f / 440) ** 0.35
    return 1200 * np.log2(1 + b / f)


@lru_cache(maxsize=None)
def _akk_tab(m, hell_q, dunkel):
    f = hz(m)
    k_max = int(min(350, 15000 / f))
    k = np.arange(1, k_max + 1)
    fk = k * f
    hell = hell_q / 10
    rng = np.random.default_rng(1000 + m)
    a = k ** -0.62
    a = a / (1 + (fk / (1300 + 3200 * hell)) ** 2)
    a *= formant(fk, [(1250, 380, 5.5 - 2 * dunkel), (2750, 800, 3.0 - 2 * dunkel), (520, 220, 2.5 + dunkel)])
    a *= 1 + 0.32 * np.cos(TAU * k * 0.205)          # näselnder Kamm der Stimmzunge
    a *= np.clip(1 + 0.18 * rng.standard_normal(k_max), 0.3, 2)
    return tabelle(a, rng.uniform(0, TAU, k_max))


def akkordeon(m, dauer, v, rng, zungen="musette", register=(0,), hell=None, dunkel=0, ausklingen=0.07):
    """Akkordeon. register: Oktavlagen in Halbtönen (0 = 8', -12 = 16', 12 = 4')."""
    hell = (0.2 + 0.65 * v) if hell is None else hell
    hq = int(round(np.clip(hell, 0, 1) * 10))
    n = sek(dauer + ausklingen)
    out = np.zeros(n)
    for okt in register:
        mm = m + okt
        if hz(mm) > 5000:
            continue
        tab = _akk_tab(mm, hq, dunkel)
        g_reg = 1.0 if okt == 0 else (0.75 if okt < 0 else 0.4)
        for schweb, g in ZUNGEN[zungen]:
            cents = _schwebung_cent(schweb, hz(mm)) if schweb else 0.0
            f = hz(mm) * 2 ** ((cents + rng.normal(0, 0.6)) / 1200)
            out += g * g_reg * oszillator(tab, f, n, rng.random())
    out /= 2.2
    einschwingen = 0.012 + 0.028 * (1 - v)
    env = huelle(n, einschwingen, dauer, ausklingen)
    luft = bp(rausch(rng, n), 1800, 7000) * 0.025
    return (out + luft) * env * (0.3 + 0.7 * v ** 1.15)


@lru_cache(maxsize=None)
def _saege_tab(m, hell_q, seed):
    f = hz(m) * 1.03
    k_max = int(min(500, 16500 / f))
    k = np.arange(1, k_max + 1)
    rng = np.random.default_rng(seed * 1000 + m)
    hell = hell_q / 10
    a = (1 / k) * np.clip(1 + 0.28 * rng.standard_normal(k_max), 0.25, 2)
    a = a / (1 + (k * f / (2500 + 6500 * hell)) ** 2)
    return tabelle(a, rng.uniform(0, TAU, k_max))


def geige(m, dauer, v, rng, von=None, vib=1.0, hell=None, einschwingen=None, ausklingen=0.2, seed=1):
    """Gestrichene Saite mit verzögertem Vibrato, Bogenrauschen und Lagenwechsel-Glissando."""
    hell = (0.35 + 0.5 * v) if hell is None else hell
    n = sek(dauer + ausklingen)
    t = np.arange(n) / SR
    cent = np.zeros(n)
    if von is not None and von != m:
        cent += (von - m) * 100 * np.exp(-t / 0.032)
    rate = 5.6 + 0.35 * rng.standard_normal()
    tiefe = 16 * vib * (0.8 + 0.4 * rng.random())
    einsatz = np.clip((t - 0.14) / 0.4, 0, 1) ** 1.5
    cent += tiefe * einsatz * np.sin(TAU * rate * t + rng.uniform(0, TAU))
    cent += 2.5 * glatt_zufall(rng, n, 3)
    f = hz(m) * 2 ** (cent / 1200)
    x = oszillator(_saege_tab(m, int(round(hell * 10)), seed), f, n, rng.random())
    if einschwingen is None:
        einschwingen = 0.11 - 0.07 * v
    env = huelle(n, einschwingen, dauer, ausklingen)
    env *= 1 + 0.07 * glatt_zufall(rng, n, 6)
    bogen = hp(rausch(rng, n), 2600) * 0.018 * (0.4 + env)
    return (x * env + bogen * env) * (0.25 + 0.75 * v)


def streicher(m, dauer, v, rng, stimmen=4, einschwingen=0.32, ausklingen=0.55, vib=1.0, hell=0.45, seed=2):
    """Streichergruppe (Stereo): mehrere leicht verstimmte Geigen mit eigenem Vibrato."""
    n = sek(dauer + ausklingen)
    t = np.arange(n) / SR
    out = np.zeros((2, n))
    for i in range(stimmen):
        cent = rng.uniform(-7, 7) + 9 * vib * np.clip((t - 0.1) / 0.5, 0, 1) * np.sin(TAU * rng.uniform(4.6, 6.2) * t + rng.uniform(0, TAU))
        cent += 2 * glatt_zufall(rng, n, 2)
        x = oszillator(_saege_tab(m, int(hell * 10), seed + i), hz(m) * 2 ** (cent / 1200), n, rng.random())
        p = (i / max(1, stimmen - 1)) * 1.4 - 0.7
        out[0] += x * np.cos((p + 1) * np.pi / 4)
        out[1] += x * np.sin((p + 1) * np.pi / 4)
    env = huelle(n, einschwingen, dauer, ausklingen)
    return out * env * (0.2 + 0.8 * v) / np.sqrt(stimmen)


def stringmachine(m, dauer, v, rng, einschwingen=0.25, ausklingen=0.7):
    """70er-String-Machine: gerade Sägezähne, die Chorus-Wärme kommt später im Mischpult."""
    n = sek(dauer + ausklingen)
    x = oszillator(_saege_tab(m, 4, 9), hz(m), n, rng.random())
    x += 0.6 * oszillator(_saege_tab(m + 12, 3, 9), hz(m + 12) * 1.002, n, rng.random())
    return x * huelle(n, einschwingen, dauer, ausklingen) * (0.25 + 0.75 * v)


ZUPF = {
    # T1: Abklingzeit des Grundtons bei 220 Hz, pos: Zupfstelle, hell: Teiltonbreite
    "geige": dict(t1=0.42, pos=0.17, hell=8.0),
    "cello": dict(t1=0.8, pos=0.18, hell=7.0),
    "kontrabass": dict(t1=1.15, pos=0.22, hell=5.5),
    "gitarre": dict(t1=1.3, pos=0.13, hell=12.0),
    "harfe": dict(t1=1.9, pos=0.3, hell=6.0),
    "cembalo": dict(t1=1.4, pos=0.08, hell=26.0),
}


def zupfen(m, v, rng, art="geige", daempfen=None, max_dauer=4.0):
    """Gezupfte Saite (Pizzicato, Kontrabass, Gitarre, Harfe, Cembalo) aus abklingenden Teiltönen."""
    p = ZUPF[art]
    f0 = hz(m)
    t1 = p["t1"] * (220 / f0) ** 0.35
    dauer = min(max_dauer, t1 * 5.5)
    if daempfen is not None:
        dauer = min(dauer, daempfen + 0.12)
    n = sek(dauer)
    t = np.arange(n) / SR
    k_max = int(min(48, 13000 / f0))
    out = np.zeros(n)
    breite = p["hell"] * (0.55 + 0.7 * v)
    for k in range(1, k_max + 1):
        fk = k * f0 * np.sqrt(1 + 0.00006 * k * k)
        a = (abs(np.sin(np.pi * k * p["pos"])) + 0.04) / k * np.exp(-k / breite)
        tk = t1 / (1 + 0.32 * (k - 1))
        out += a * np.sin(TAU * fk * t + rng.uniform(0, TAU)) * np.exp(-t / tk)
    out *= 1 - np.exp(-t / 0.0012)
    if art == "cembalo":
        out += 0.08 * hp(rausch(rng, n), 3000) * np.exp(-t / 0.006)
    else:
        out += 0.05 * bp(rausch(rng, n), 300, 3000) * np.exp(-t / 0.004)
    if daempfen is not None:
        out *= np.where(t < daempfen, 1.0, np.exp(-(t - daempfen) / 0.025))
    return out * (0.25 + 0.75 * v ** 1.2)


def klavier(m, dauer, v, rng, pedal=False, max_dauer=6.0):
    """Klavier: leicht unharmonische Teiltöne, zweistufiges Abklingen, Saitenschwebung, Hammer."""
    f0 = hz(m)
    b_inh = 2.2e-4 * 2 ** ((m - 60) / 20)
    t0 = 9.0 * (130 / f0) ** 0.62
    ende = dauer if not pedal else dauer + 1.6
    laenge = min(max_dauer, ende + 0.5, t0 * 3)
    n = sek(laenge)
    t = np.arange(n) / SR
    kc = (3.5 + 9 * v) * (261 / f0) ** 0.32
    out = np.zeros(n)
    k = 1
    while True:
        fk = k * f0 * np.sqrt(1 + b_inh * k * k)
        if fk > 11000 or k > 48:
            break
        a = (1 / k) * np.exp(-(k / kc) ** 1.4) * (abs(np.sin(np.pi * k / 8.4)) + 0.12)
        tk = t0 / (1 + 0.22 * (k - 1) * (f0 / 261) ** 0.3)
        schweb = 1 + 0.07 * np.cos(TAU * rng.uniform(0.15, 0.7) * np.sqrt(k) * t) if m > 40 and k > 1 else 1.0
        out += a * np.sin(TAU * fk * t + rng.uniform(0, TAU)) * (0.62 * np.exp(-t / (tk * 0.17)) + 0.38 * np.exp(-t / tk)) * schweb
        k += 1
    out *= 1 - np.exp(-t / 0.0007)
    out += 0.06 * v * tp(rausch(rng, n), 1400) * np.exp(-t / 0.005)
    out *= np.where(t < ende, 1.0, np.exp(-(t - ende) / 0.085))
    return out * (0.15 + 0.85 * v ** 1.35)


def celesta(m, dauer, v, rng):
    f0 = hz(m)
    laenge = min(3.5, 1.6 * (523 / f0) ** 0.3 + 0.6)
    n = sek(laenge)
    t = np.arange(n) / SR
    x = (np.sin(TAU * f0 * t) * np.exp(-t / (1.3 * (523 / f0) ** 0.4))
         + 0.22 * np.sin(TAU * 2 * f0 * t) * np.exp(-t / 0.35)
         + 0.1 * np.sin(TAU * 3.01 * f0 * t) * np.exp(-t / 0.12)
         + 0.14 * np.sin(TAU * 4.16 * f0 * t) * np.exp(-t / 0.05))
    x *= 1 - np.exp(-t / 0.0008)
    x += 0.03 * hp(rausch(rng, n), 4000) * np.exp(-t / 0.003)
    return x * (0.3 + 0.7 * v)


def glockenspiel(m, dauer, v, rng):
    f0 = hz(m)
    n = sek(2.6)
    t = np.arange(n) / SR
    x = np.zeros(n)
    for r, d, a in [(1, 1.7, 1), (2.76, 0.55, 0.45), (5.40, 0.22, 0.25), (8.93, 0.1, 0.12)]:
        if f0 * r < 18000:
            x += a * np.sin(TAU * f0 * r * t + rng.uniform(0, TAU)) * np.exp(-t / d)
    x *= 1 - np.exp(-t / 0.0005)
    x += 0.05 * hp(rausch(rng, n), 5000) * np.exp(-t / 0.002)
    return x * (0.3 + 0.7 * v)


def vibraphon(m, dauer, v, rng, motor=5.2, tiefe=0.35, pedal=True):
    f0 = hz(m)
    ende = dauer + (1.2 if pedal else 0.0)
    laenge = min(4.5, ende + 0.4)
    n = sek(laenge)
    t = np.arange(n) / SR
    x = (np.sin(TAU * f0 * t) * np.exp(-t / 2.6)
         + 0.26 * np.sin(TAU * 4 * f0 * t) * np.exp(-t / 0.55)
         + 0.06 * np.sin(TAU * 10 * f0 * t) * np.exp(-t / 0.12))
    x *= 1 - np.exp(-t / 0.0009)
    x += 0.04 * bp(rausch(rng, n), 1500, 6000) * np.exp(-t / 0.003)
    if motor:
        x *= 1 - tiefe * (0.5 + 0.5 * np.sin(TAU * motor * t + rng.uniform(0, TAU)))
    x *= np.where(t < ende, 1.0, np.exp(-(t - ende) / 0.12))
    return x * (0.3 + 0.7 * v)


def epiano(m, dauer, v, rng, pedal=False):
    """FM-E-Piano der 70er: weicher Ton, bei starkem Anschlag ein leichtes Bellen."""
    f0 = hz(m)
    ende = dauer + (0.8 if pedal else 0.0)
    laenge = min(4.0, ende + 0.35)
    n = sek(laenge)
    t = np.arange(n) / SR
    index = (0.6 + 2.4 * v ** 1.6) * np.exp(-t / 0.25) + 0.2
    x = np.sin(TAU * f0 * t + index * np.sin(TAU * f0 * t))
    x += 0.14 * v * np.sin(TAU * f0 * 14.1 * t) * np.exp(-t / 0.015)
    x *= (1 - np.exp(-t / 0.002)) * np.exp(-t / (2.2 * (261 / f0) ** 0.4))
    x *= np.where(t < ende, 1.0, np.exp(-(t - ende) / 0.1))
    return x * (0.25 + 0.75 * v)


@lru_cache(maxsize=None)
def _blas_tab(m, art, hell_q):
    f = hz(m)
    k_max = int(min(160, 14000 / f))
    k = np.arange(1, k_max + 1)
    fk = k * f
    hell = hell_q / 10
    rng = np.random.default_rng(77 + m)
    if art == "klarinette":
        a = np.where(k % 2 == 1, 1 / k, 0.13 / k)
        a = np.where(k > 9, 0.45 / k, a)
        a *= formant(fk, [(1500, 400, 4), (2900, 700, 3)])
        a /= 1 + (fk / (2400 + 3500 * hell)) ** 2
    elif art == "fagott":
        a = k ** -0.75
        a *= formant(fk, [(480, 130, 11), (1150, 260, 5), (2500, 600, 3)])
        a /= 1 + (fk / (1800 + 2500 * hell)) ** 2
    elif art == "tuba":
        a = k ** -1.4
        a /= 1 + (fk / (500 + 1100 * hell)) ** 2
        a *= formant(fk, [(290, 120, 4)])
    elif art == "floete":
        a = np.where(k == 1, 1.0, 0.25 / k ** 1.5)
    else:
        raise ValueError(art)
    a *= np.clip(1 + 0.12 * rng.standard_normal(k_max), 0.4, 2)
    return tabelle(a, rng.uniform(0, TAU, k_max))


def blaeser(m, dauer, v, rng, art="klarinette", von=None, vib=0.0):
    hell = 0.25 + 0.6 * v
    ausklingen = {"klarinette": 0.09, "fagott": 0.07, "tuba": 0.09, "floete": 0.12}[art]
    n = sek(dauer + ausklingen)
    t = np.arange(n) / SR
    cent = 2.0 * glatt_zufall(rng, n, 2.5)
    if art == "tuba":
        cent += -35 * np.exp(-t / 0.035)
    if von is not None and von != m:
        cent += (von - m) * 100 * np.exp(-t / 0.025)
    if vib:
        cent += vib * 12 * np.clip((t - 0.2) / 0.4, 0, 1) * np.sin(TAU * 5.0 * t)
    x = oszillator(_blas_tab(m, art, int(hell * 10)), hz(m) * 2 ** (cent / 1200), n, rng.random())
    einschwingen = {"klarinette": 0.035, "fagott": 0.03, "tuba": 0.045, "floete": 0.06}[art]
    env = huelle(n, einschwingen, dauer, ausklingen)
    atem = bp(rausch(rng, n), 1200, 6000) * (0.02 if art != "floete" else 0.06)
    return (x + atem) * env * (0.25 + 0.75 * v)


# ------------------------------------------------------------------ Schlagwerk


def besen(v, rng, art="tupf"):
    if art == "tupf":
        n = sek(0.25)
        t = np.arange(n) / SR
        x = bp(rausch(rng, n), 1500, 7500) * np.exp(-t / 0.055) + 0.35 * np.sin(TAU * 185 * t) * np.exp(-t / 0.03)
    else:  # wisch über einen Schlag
        n = sek(0.5)
        t = np.arange(n) / SR
        x = bp(rausch(rng, n), 2200, 7000) * np.sin(np.pi * np.minimum(t / 0.5, 1)) ** 1.5 * 0.5
    return x * v


def pauke_weich(v, rng):
    n = sek(0.4)
    t = np.arange(n) / SR
    f = 46 + 30 * np.exp(-t / 0.03)
    return np.sin(TAU * np.cumsum(f) / SR) * np.exp(-t / 0.13) * (1 - np.exp(-t / 0.002)) * v


def rand_klick(v, rng):
    n = sek(0.12)
    t = np.arange(n) / SR
    x = (np.sin(TAU * 1750 * t) * np.exp(-t / 0.016) + 0.6 * np.sin(TAU * 2650 * t) * np.exp(-t / 0.011)
         + 0.5 * bp(rausch(rng, n), 2000, 8000) * np.exp(-t / 0.004))
    return x * v


def holzblock(v, rng, hoch=True):
    n = sek(0.15)
    t = np.arange(n) / SR
    f = 1050 if hoch else 760
    x = np.sin(TAU * f * t) * np.exp(-t / 0.045) + 0.4 * np.sin(TAU * f * 2.17 * t) * np.exp(-t / 0.02)
    x += 0.3 * bp(rausch(rng, n), 1500, 6000) * np.exp(-t / 0.002)
    return x * v


def tamburin(v, rng, lang=False):
    n = sek(0.5 if lang else 0.25)
    t = np.arange(n) / SR
    x = np.zeros(n)
    for _ in range(9):
        f = rng.uniform(5200, 11500)
        x += np.sin(TAU * f * t + rng.uniform(0, TAU)) * np.exp(-t / rng.uniform(0.05, 0.16 if not lang else 0.3))
    x = x / 3 + 0.5 * hp(rausch(rng, n), 6000) * np.exp(-t / 0.02)
    return x * (1 - np.exp(-t / 0.001)) * v


def triangel(v, rng):
    n = sek(2.2)
    t = np.arange(n) / SR
    x = np.zeros(n)
    for r, d, a in [(1, 1.8, 1), (2.71, 1.2, 0.6), (5.12, 0.7, 0.4), (7.3, 0.5, 0.3), (9.6, 0.3, 0.2)]:
        x += a * np.sin(TAU * 1180 * r * t + rng.uniform(0, TAU)) * np.exp(-t / d)
    return x * (1 - np.exp(-t / 0.0006)) * v * 0.5


def kastagnetten(v, rng):
    n = sek(0.12)
    x = np.zeros(n)
    for versatz in (0.0, 0.011):
        k = sek(0.05)
        t = np.arange(k) / SR
        klapp = (np.sin(TAU * 2450 * t) * np.exp(-t / 0.008) + 0.5 * np.sin(TAU * 4100 * t) * np.exp(-t / 0.005)
                 + 0.4 * bp(rausch(rng, k), 2500, 9000) * np.exp(-t / 0.002))
        i = sek(versatz)
        x[i:i + k] += klapp[: n - i]
    return x * v


def schuettler(v, rng):
    n = sek(0.12)
    t = np.arange(n) / SR
    x = hp(rausch(rng, n), 4500) * (np.sin(np.pi * np.minimum(t / 0.1, 1)) ** 2)
    return x * v * 0.6


SCHLAGWERK = {
    "besen": lambda v, rng: besen(v, rng, "tupf"),
    "wisch": lambda v, rng: besen(v, rng, "wisch"),
    "pauke": pauke_weich,
    "rand": rand_klick,
    "holz": lambda v, rng: holzblock(v, rng, True),
    "holz2": lambda v, rng: holzblock(v, rng, False),
    "tamburin": tamburin,
    "tamburin_lang": lambda v, rng: tamburin(v, rng, True),
    "triangel": triangel,
    "kastagnetten": kastagnetten,
    "schuettler": schuettler,
}

# --------------------------------------------------------------------------
# Akkorde
# --------------------------------------------------------------------------

QUALITAETEN = {
    "": (0, 4, 7), "m": (0, 3, 7), "7": (0, 4, 7, 10), "m7": (0, 3, 7, 10), "maj7": (0, 4, 7, 11),
    "6": (0, 4, 7, 9), "m6": (0, 3, 7, 9), "dim": (0, 3, 6), "dim7": (0, 3, 6, 9), "aug": (0, 4, 8),
    "+": (0, 4, 8), "m7b5": (0, 3, 6, 10), "9": (0, 4, 7, 10, 14), "m9": (0, 3, 7, 10, 14),
    "maj9": (0, 4, 7, 11, 14), "7b9": (0, 4, 7, 10, 13), "sus4": (0, 5, 7), "7sus4": (0, 5, 7, 10),
    "add9": (0, 4, 7, 14), "madd9": (0, 3, 7, 14), "mmaj7": (0, 3, 7, 11), "7#5": (0, 4, 8, 10),
    "13": (0, 4, 10, 21), "6/9": (0, 4, 9, 14), "7#9": (0, 4, 7, 10, 15), "m11": (0, 3, 10, 14, 17),
}


@dataclass
class Akkord:
    symbol: str
    grund: int            # Tonklasse 0..11
    intervalle: tuple
    bass: int             # Tonklasse des Basstons

    @property
    def klassen(self):
        return [(self.grund + i) % 12 for i in self.intervalle]

    def quinte(self):
        for i in self.intervalle:
            if i % 12 in (7, 6, 8):
                return (self.grund + i) % 12
        return self.grund


def akkord(symbol: str) -> Akkord:
    m = re.fullmatch(r"([A-G][#b]?)(.*?)(?:/([A-G][#b]?))?", symbol)
    if not m:
        raise ValueError(f"Akkord nicht lesbar: {symbol}")
    grund = midi(m.group(1) + "0") % 12
    qual = m.group(2)
    if qual not in QUALITAETEN:
        raise ValueError(f"Akkordart unbekannt: {symbol}")
    bass = midi(m.group(3) + "0") % 12 if m.group(3) else grund
    return Akkord(symbol, grund, QUALITAETEN[qual], bass)


def lage(klasse, unten, oben, naehe=None):
    """Höchster bzw. zur `naehe` nächster Ton der Tonklasse im Bereich [unten, oben]."""
    kandidaten = [m for m in range(unten, oben + 1) if m % 12 == klasse]
    if not kandidaten:
        return unten + ((klasse - unten) % 12)
    if naehe is None:
        return kandidaten[0]
    return min(kandidaten, key=lambda m: abs(m - naehe))


def voicing(ak: Akkord, unten, oben, vorher=None, stimmen=3):
    """Akkordtöne im Bereich, möglichst nah am vorigen Griff (Stimmführung)."""
    klassen = ak.klassen
    # Bei mehr Tönen als Stimmen: Quinte zuerst weglassen, Grundton behalten
    if len(klassen) > stimmen:
        wichtig = [klassen[1], klassen[-1] if len(klassen) > 3 else klassen[2], klassen[0]]
        rest = [k for k in klassen if k not in wichtig]
        klassen = (wichtig + rest)[:stimmen]
    beste, beste_kosten = None, 1e9
    optionen = [[m for m in range(unten, oben + 1) if m % 12 == k] for k in klassen]
    from itertools import product
    for griff in product(*optionen):
        griff = sorted(griff)
        if len(set(griff)) < len(griff) or griff[-1] - griff[0] > 14:
            continue
        if vorher:
            kosten = sum(min(abs(g - p) for p in vorher) for g in griff)
        else:
            kosten = abs(np.mean(griff) - (unten + oben) / 2) * 0.5
        kosten += 0.3 * (griff[-1] - griff[0])
        if kosten < beste_kosten:
            beste, beste_kosten = griff, kosten
    return list(beste) if beste else [lage(k, unten, oben) for k in klassen]


# --------------------------------------------------------------------------
# Das Stück: Noten sammeln, Zeit berechnen, mischen
# --------------------------------------------------------------------------


@dataclass
class Ereignis:
    beat: float
    dauer: float               # in Schlägen
    tonhoehe: int | None       # None bei Schlagwerk
    v: float
    art: dict = field(default_factory=dict)


DYNAMIK = {"ppp": 0.15, "pp": 0.25, "p": 0.38, "mp": 0.5, "mf": 0.62, "f": 0.76, "ff": 0.9}

TOKEN = re.compile(
    r"^(?:\((?P<vorschlag>[^)]+)\))?(?P<orn>\^{0,2})(?P<ton>r|=|\[[^\]]+\]|[A-G][#b]?-?\d)"
    r"(?::(?P<dauer>[\d./]+))?(?P<post>[!>_tT]*)$"
)


def _dauer(text):
    if "/" in text:
        z, n = text.split("/")
        return float(z) / float(n)
    return float(text)


class Stueck:
    def __init__(self, titel, bpm, takt=4, swing=0.5, tonleiter=None, seed=1):
        self.titel = titel
        self.bpm = bpm
        self.takt = takt
        self.swing = swing
        self.tonleiter = tonleiter          # Tonklassen für Terzen/Sexten unter der Melodie
        self.rampen = []                    # (beat_von, beat_bis, bpm_bis)
        self.stimmen = defaultdict(list)    # Instrumentname -> Ereignisse
        self.harmonie = []                  # (beat, dauer, Akkord)
        self.rng = np.random.default_rng(seed)
        self.ende_beat = 0.0

    # ---------------------------------------------------------------- Zeit
    def tempo(self, beat_von, beat_bis, bpm_bis):
        """Lineares Tempo-Ändern (ritardando/accelerando) zwischen zwei Schlägen."""
        self.rampen.append((beat_von, beat_bis, bpm_bis))

    def _bpm(self, b):
        bpm = np.full_like(b, float(self.bpm))
        for von, bis, ziel in self.rampen:
            start = bpm.copy()
            innen = (b >= von) & (b < bis)
            p = (b[innen] - von) / (bis - von)
            bpm[innen] = start[innen] + (ziel - start[innen]) * p
            bpm[b >= bis] = ziel
        return bpm

    def _zeitachse(self):
        if hasattr(self, "_achse"):
            return self._achse
        ende = self.ende_beat + 16
        b = np.arange(0, ende, 1 / 96)
        dt = 60 / self._bpm(b) / 96
        s = np.concatenate([[0], np.cumsum(dt)[:-1]])
        self._achse = (b, s)
        return self._achse

    def schwing(self, beat):
        if self.swing == 0.5:
            return beat
        ganz = np.floor(beat)
        f = beat - ganz
        if f < 0.5:
            return ganz + f * (self.swing / 0.5)
        return ganz + self.swing + (f - 0.5) * ((1 - self.swing) / 0.5)

    def sekunde(self, beat):
        b, s = self._zeitachse()
        return float(np.interp(self.schwing(beat), b, s))

    def takt_beat(self, takt_nr):
        """Takt 1 beginnt bei Schlag 0."""
        return (takt_nr - 1) * self.takt

    # ---------------------------------------------------------------- Noten
    def _merke(self, instr, ev):
        self.stimmen[instr].append(ev)
        self.ende_beat = max(self.ende_beat, ev.beat + ev.dauer)

    def melodie(self, instr, takt_nr, text, dyn="mf", legato=0.92, **art):
        """Notenzeile lesen, z. B. 'r:.5 A4:.5 D5 E5 F5:1 | ...'. Gibt die Ereignisse zurück."""
        start = self.takt_beat(takt_nr)
        pos = start
        dauer = 1.0
        v = DYNAMIK[dyn]
        neue = []
        for tok in text.split():
            if tok == "|":
                rest = (pos - start) % self.takt
                if min(rest, self.takt - rest) > 1e-6:
                    raise ValueError(f"{self.titel}/{instr} Takt {takt_nr}: Taktstrich bei {pos - start} Schlägen")
                continue
            if tok in DYNAMIK:
                v = DYNAMIK[tok]
                continue
            m = TOKEN.match(tok)
            if not m:
                raise ValueError(f"{self.titel}/{instr}: Zeichen nicht lesbar: {tok}")
            if m.group("dauer"):
                dauer = _dauer(m.group("dauer"))
            ton = m.group("ton")
            post = m.group("post") or ""
            if ton == "r":
                pos += dauer
                continue
            if ton == "=":
                if neue:
                    neue[-1].dauer += dauer
                pos += dauer
                continue
            if ton.startswith("["):
                toene = [midi(x.strip()) for x in ton[1:-1].split(",")]
            else:
                toene = [midi(ton)]
            vv = v + (0.14 if ">" in post else 0) + (0.04 if abs(pos % self.takt) < 1e-6 else 0)
            vv = float(np.clip(vv + self.rng.normal(0, 0.025), 0.05, 1))
            klingt = dauer * legato
            if "!" in post:
                klingt = min(dauer * 0.5, 0.45)
            if "_" in post:
                klingt = dauer * 1.04
            for i, tonh in enumerate(toene):
                ev = Ereignis(pos, klingt, tonh, vv * (1 if i == 0 else 0.85), dict(art))
                if m.group("vorschlag"):
                    ev.art["vorschlag"] = [midi(x.strip()) for x in m.group("vorschlag").split(",")]
                if m.group("orn"):
                    ev.art["mordent"] = 1 if m.group("orn") == "^^" else 2
                if "t" in post or "T" in post:
                    ev.art["triller"] = 1 if "T" in post else 2
                if "_" in post:
                    ev.art["gebunden"] = True
                if "!" in post:
                    ev.art["staccato"] = True
                self._merke(instr, ev)
                neue.append(ev)
            pos += dauer
        return neue

    def note(self, instr, beat, tonh, dauer, v, **art):
        ev = Ereignis(beat, dauer, tonh, float(np.clip(v + self.rng.normal(0, 0.02), 0.05, 1)), dict(art))
        self._merke(instr, ev)
        return ev

    def schlag(self, instr, beat, art, v=0.6):
        ev = Ereignis(beat, 0.25, None, float(np.clip(v + self.rng.normal(0, 0.04), 0.05, 1)), {"klang": art})
        self._merke(instr, ev)

    def akkorde(self, takt_nr, text):
        """'Dm | Dm/C | Gm6 A7 | ...' – mehrere Akkorde pro Takt teilen ihn gleichmäßig (oder 'Gm6:2 A7:1')."""
        takte = [t.strip() for t in text.split("|") if t.strip()]
        for i, inhalt in enumerate(takte):
            beat0 = self.takt_beat(takt_nr + i)
            teile = inhalt.split()
            angaben = []
            for t in teile:
                if ":" in t:
                    s, d = t.split(":")
                    angaben.append((s, _dauer(d)))
                else:
                    angaben.append((t, None))
            frei = [a for a in angaben if a[1] is None]
            belegt = sum(a[1] for a in angaben if a[1] is not None)
            je = (self.takt - belegt) / len(frei) if frei else 0
            pos = beat0
            for s, d in angaben:
                d = je if d is None else d
                self.harmonie.append((pos, d, akkord(s)))
                pos += d
        self.harmonie.sort(key=lambda x: x[0])
        return takt_nr + len(takte)

    def akkord_bei(self, beat):
        for b, d, ak in self.harmonie:
            if b - 1e-6 <= beat < b + d - 1e-6:
                return ak
        return None

    def akkord_folge(self, takt_von, takt_bis):
        b0, b1 = self.takt_beat(takt_von), self.takt_beat(takt_bis + 1)
        return [(b, d, ak) for b, d, ak in self.harmonie if b0 - 1e-6 <= b < b1 - 1e-6]

    # ------------------------------------------------------ Mehrstimmigkeit
    def terzen(self, instr, ereignisse, unten=True, v_faktor=0.75, **art):
        """Zweite Stimme in Terzen (notfalls Sexten) unter der Melodie – wie beim Akkordeon."""
        for ev in ereignisse:
            ak = self.akkord_bei(ev.beat)
            ziel = self._terz_unter(ev.tonhoehe, ak) if unten else ev.tonhoehe + 4
            if ziel is None:
                continue
            neu = Ereignis(ev.beat, ev.dauer, ziel, ev.v * v_faktor, {**ev.art, **art})
            neu.art.pop("mordent", None)
            neu.art.pop("triller", None)
            neu.art.pop("vorschlag", None)
            self._merke(instr, neu)

    def _terz_unter(self, tonh, ak):
        leiter = self.tonleiter
        if ak is not None:
            akk = ak.klassen
            for abstand in (3, 4):
                if (tonh - abstand) % 12 in akk:
                    return tonh - abstand
            for abstand in (8, 9, 5):
                if (tonh - abstand) % 12 in akk:
                    return tonh - abstand
        if leiter:
            unter = [tonh - a for a in (3, 4) if (tonh - a) % 12 in leiter]
            if unter:
                return unter[0]
        return tonh - 3

    def oktave(self, instr, ereignisse, versatz=12, v_faktor=0.7, **art):
        for ev in ereignisse:
            neu = Ereignis(ev.beat, ev.dauer, ev.tonhoehe + versatz, ev.v * v_faktor, {**ev.art, **art})
            self._merke(instr, neu)

    # ------------------------------------------------------ Begleitmuster
    def walzer(self, takt_von, takt_bis, bass="tuba", akk="akk_links", bass_lage=(36, 50),
               akk_lage=(52, 67), v=0.55, staccato=0.32, nur_bass=False):
        vorher = None
        letzter = None
        wechsel = False
        for b, d, ak in self.akkord_folge(takt_von, takt_bis):
            for schlag in np.arange(0, d - 1e-6, 1.0):
                pos = b + schlag
                taktpos = pos % self.takt
                if taktpos < 1e-6:
                    if letzter is not None and ak.symbol == letzter:
                        wechsel = not wechsel
                    else:
                        wechsel = False
                    klasse = ak.quinte() if wechsel else ak.bass
                    tonh = lage(klasse, *bass_lage, naehe=np.mean(bass_lage) - 2)
                    self.note(bass, pos, tonh, 0.85, v + 0.08)
                    letzter = ak.symbol
                elif not nur_bass:
                    griff = voicing(ak, *akk_lage, vorher=vorher)
                    vorher = griff
                    for tonh in griff:
                        self.note(akk, pos, tonh, staccato, v * 0.75)

    def laufbass(self, takt_von, takt_bis, instr="kontrabass", lage_=(28, 50), v=0.6, achtel_auftakt=False):
        """Gehender Bass in Vierteln mit chromatischer Annäherung an den nächsten Grundton."""
        folge = self.akkord_folge(takt_von, takt_bis + 1)
        ton = None
        for i, (b, d, ak) in enumerate(folge):
            if b >= self.takt_beat(takt_bis + 1) - 1e-6:
                break
            naechster = folge[i + 1][2] if i + 1 < len(folge) else ak
            schlaege = int(round(d))
            grund = lage(ak.bass, *lage_, naehe=ton if ton else np.mean(lage_))
            for s in range(schlaege):
                pos = b + s
                if s == 0:
                    ton = grund
                elif s == schlaege - 1:
                    ziel = lage(naechster.bass, *lage_, naehe=ton)
                    ton = ziel + (1 if ziel < ton or ton <= lage_[0] + 1 else -1)
                else:
                    kandidaten = [lage(k, *lage_, naehe=ton) for k in ak.klassen[1:3]]
                    ton = min(kandidaten, key=lambda x: abs(x - ton) + (0 if x != ton else 5))
                self.note(instr, pos, ton, 0.9, v + (0.06 if s == 0 else 0))

    def habanera(self, takt_von, takt_bis, instr="kontrabass", lage_=(31, 50), v=0.6):
        for b, d, ak in self.akkord_folge(takt_von, takt_bis):
            for halb in np.arange(0, d - 1e-6, 2.0):
                grund = lage(ak.bass, *lage_, naehe=np.mean(lage_) - 3)
                quinte = lage(ak.quinte(), grund, grund + 12)
                terz = lage(ak.klassen[1], grund, grund + 12)
                for off, tonh, dd in [(0, grund, 0.7), (0.75, grund, 0.22), (1.0, terz, 0.45), (1.5, quinte, 0.45)]:
                    self.note(instr, b + halb + off, tonh, dd, v + (0.08 if off == 0 else 0))

    def bassmuster(self, takt_von, takt_bis, instr, muster, lage_=(31, 50), v=0.6):
        """Bassfigur pro Takt: muster = [(taktposition, 'grund'|'quinte'|'terz'|'oktave'|'quinte_unten', dauer), …]."""
        for b, d, ak in self.akkord_folge(takt_von, takt_bis):
            grund = lage(ak.bass, *lage_, naehe=np.mean(lage_) - 2)
            toene = {
                "grund": grund,
                "quinte": lage(ak.quinte(), grund, grund + 12),
                "terz": lage(ak.klassen[1], grund, grund + 12),
                "oktave": grund + 12,
                "quinte_unten": lage(ak.quinte(), grund - 12, grund),
            }
            taktanfang = b - (b % self.takt)
            for pos, welcher, dauer in muster:
                ziel = taktanfang + pos
                if b - 1e-6 <= ziel < b + d - 1e-6:
                    self.note(instr, ziel, toene[welcher], dauer, v + (0.06 if pos == 0 else 0))

    def zerlegt(self, takt_von, takt_bis, instr="klavier", muster=(0, 1, 2, 3, 2, 1, 0, 1), schritt=0.5,
                lage_=(55, 79), bass=True, bass_lage=(36, 52), v=0.45, pedal=True, oben=False):
        """Gebrochene Akkorde (Klavier, Harfe, Gitarre). muster: Indizes in den Griff (aufsteigend)."""
        vorher = None
        for b, d, ak in self.akkord_folge(takt_von, takt_bis):
            griff = voicing(ak, *lage_, vorher=vorher, stimmen=4)
            vorher = griff
            if bass:
                self.note(instr, b, lage(ak.bass, *bass_lage, naehe=np.mean(bass_lage)), d * 0.98, v + 0.1, pedal=pedal)
            i = 0
            for pos in np.arange(0, d - 1e-6, schritt):
                if bass and pos == 0 and not oben:
                    i += 1
                    continue
                tonh = griff[muster[i % len(muster)] % len(griff)]
                self.note(instr, b + pos, tonh, schritt * 1.8 if pedal else schritt * 0.9, v * (1.0 if pos % 1 == 0 else 0.85), pedal=pedal)
                i += 1

    def flaeche(self, takt_von, takt_bis, instr="streicher", lage_=(55, 74), v=0.4, stimmen=4):
        vorher = None
        for b, d, ak in self.akkord_folge(takt_von, takt_bis):
            griff = voicing(ak, *lage_, vorher=vorher, stimmen=stimmen)
            vorher = griff
            for tonh in griff:
                self.note(instr, b, tonh, d * 1.0, v)

    def anschlag(self, takt_von, takt_bis, instr, schlaege, lage_=(52, 70), v=0.5, dauer=0.3, stimmen=3):
        """Akkordtupfer auf bestimmten Taktpositionen (z. B. Gitarren-Pompe, E-Piano-Comping)."""
        vorher = None
        for b, d, ak in self.akkord_folge(takt_von, takt_bis):
            griff = voicing(ak, *lage_, vorher=vorher, stimmen=stimmen)
            vorher = griff
            for s in schlaege:
                ziel = (b - b % self.takt) + s
                if b - 1e-6 <= ziel < b + d - 1e-6:
                    for j, tonh in enumerate(griff):
                        self.note(instr, ziel, tonh, dauer, v * (0.9 if j else 1.0), strum=j)

    def rhythmus(self, takt_von, takt_bis, instr, muster):
        """muster: Liste (taktposition, klang, lautstärke) – wird in jedem Takt gespielt."""
        for t in range(takt_von, takt_bis + 1):
            b0 = self.takt_beat(t)
            for pos, klang, v in muster:
                self.schlag(instr, b0 + pos, klang, v)


# --------------------------------------------------------------------------
# Instrumentenkasten: wie aus Ereignissen Klang wird
# --------------------------------------------------------------------------

def _ton_mit_verzierung(fn, ev, sekunde, dauer_s, rng, ziel, start_s, **kw):
    """Spielt Vorschläge, Mordente und Triller als schnelle Einzeltöne."""
    teile = []
    if "vorschlag" in ev.art:
        tv = 0.055
        for j, tonh in enumerate(ev.art["vorschlag"]):
            teile.append((start_s - tv * (len(ev.art["vorschlag"]) - j), tv * 1.1, tonh, ev.v * 0.8))
    if "mordent" in ev.art:
        tv = 0.06
        teile.append((start_s, tv, ev.tonhoehe, ev.v))
        teile.append((start_s + tv, tv, ev.tonhoehe + ev.art["mordent"], ev.v * 0.9))
        teile.append((start_s + 2 * tv, max(0.05, dauer_s - 2 * tv), ev.tonhoehe, ev.v))
    elif "triller" in ev.art:
        tv = 1 / 13
        anzahl = max(2, int(dauer_s / tv))
        for j in range(anzahl):
            tonh = ev.tonhoehe + (ev.art["triller"] if j % 2 else 0)
            dd = tv * 1.05 if j < anzahl - 1 else max(tv, dauer_s - j * tv)
            teile.append((start_s + j * tv, dd, tonh, ev.v * (1 if j % 2 == 0 else 0.92)))
    else:
        teile.append((start_s, dauer_s, ev.tonhoehe, ev.v))
    for s0, d, tonh, v in teile:
        klang = _weiches_ende(fn(tonh, d, v, rng, **kw))
        _einsetzen(ziel, klang, s0)


def _weiches_ende(klang, dauer=0.015):
    """Jeder Ton endet mit einer kurzen Blende, damit abgeschnittene Ausklänge nicht knacken."""
    k = min(sek(dauer), klang.shape[-1])
    klang = klang.copy()
    klang[..., -k:] *= np.linspace(1, 0, k)
    return klang


def _einsetzen(ziel, klang, start_s):
    i = int(round(start_s * SR))
    if klang.ndim == 1:
        if i < 0:
            klang = klang[-i:]
            i = 0
        n = min(len(klang), ziel.shape[-1] - i)
        if n > 0:
            if ziel.ndim == 1:
                ziel[i:i + n] += klang[:n]
            else:
                ziel[:, i:i + n] += klang[:n]
    else:
        if i < 0:
            klang = klang[:, -i:]
            i = 0
        n = min(klang.shape[1], ziel.shape[-1] - i)
        if n > 0:
            ziel[:, i:i + n] += klang[:, :n]


def _pan(mono, p):
    """p von -1 (links) bis 1 (rechts), gleichlaut."""
    w = (p + 1) * np.pi / 4
    return np.vstack([mono * np.cos(w), mono * np.sin(w)])


def chorus(stereo, tiefe=0.0025, basis=0.009, raten=(0.53, 0.83, 5.7), mix=0.65):
    """Ensemble-Chorus wie in String-Machines der 70er (drei modulierte Verzögerungen)."""
    n = stereo.shape[1]
    t = np.arange(n) / SR
    idx = np.arange(n)
    out = np.zeros_like(stereo)
    for kanal in range(2):
        x = stereo[kanal]
        summe = np.zeros(n)
        for j, r in enumerate(raten):
            tf = tiefe if r < 2 else tiefe * 0.15
            verz = (basis + tf * np.sin(TAU * r * t + kanal * np.pi / 2 + j * 2.1)) * SR
            summe += np.interp(idx - verz, idx, x, left=0)
        out[kanal] = x * (1 - mix) + summe / len(raten) * mix * 1.3
    return out


def autopan(stereo, rate=4.2, tiefe=0.6):
    t = np.arange(stereo.shape[1]) / SR
    p = tiefe * np.sin(TAU * rate * t)
    mono = stereo.mean(axis=0)
    w = (p + 1) * np.pi / 4
    return np.vstack([mono * np.cos(w), mono * np.sin(w)]) * 1.2


KOERPER_GEIGE = [(280, 3.0, 6.0), (460, 3.0, 3.5), (570, 4.0, 2.5), (1050, 2.0, -2.0), (2900, 1.1, 5.5), (4700, 1.6, -4.0)]
KOERPER_CELLO = [(110, 2.5, 4.0), (220, 3.0, 3.0), (600, 2.0, 2.0), (2200, 1.2, 3.0)]
KOERPER_BASS = [(70, 2.0, 4.0), (140, 2.5, 2.5), (1200, 1.0, -3.0)]


def _nachbearbeiten(name, x):
    if name in ("geige", "geige2", "pizz", "streicher"):
        x = eq(hp(x, 170), KOERPER_GEIGE)
        x = tp(x, 9000)
    elif name in ("cello", "pizz_cello"):
        x = eq(hp(x, 60), KOERPER_CELLO)
    elif name == "kontrabass":
        x = eq(hp(x, 32), KOERPER_BASS)
        x = tp(x, 4500)
    elif name.startswith("akk"):
        x = hp(x, 70 if name != "akk_bass" else 38)
        x = tp(x, 11000)
    elif name == "gitarre":
        x = eq(hp(x, 90), [(220, 2.0, 3.0), (2500, 1.5, 2.0)])
    elif name in ("klarinette", "fagott", "tuba", "floete"):
        x = hp(x, 45)
    elif name == "stringmachine":
        x = tp(hp(x, 120), 4200, 2)
    return x


@dataclass
class Spur:
    """Mischpult-Kanal eines Instruments."""
    fn: object
    pan: float = 0.0
    hall: float = 0.25
    pegel: float = 1.0
    kw: dict = field(default_factory=dict)
    stereo: bool = False
    nach: object = None
    breite: float = 0.0        # Klavier: Tonhöhe -> Stereoposition


def _instrumente():
    return {
        "akkordeon": Spur(akkordeon, pan=0.22, hall=0.22, pegel=1.0, kw=dict(zungen="musette")),
        "akkordeon2": Spur(akkordeon, pan=0.3, hall=0.24, pegel=0.8, kw=dict(zungen="musette")),
        "akk_oktav": Spur(akkordeon, pan=0.22, hall=0.22, pegel=0.95, kw=dict(zungen="musette", register=(0, 12))),
        "akk_trocken": Spur(akkordeon, pan=0.2, hall=0.22, pegel=1.0, kw=dict(zungen="trocken", register=(0, -12))),
        "akk_links": Spur(akkordeon, pan=0.12, hall=0.18, pegel=0.78, kw=dict(zungen="trocken", register=(0, 12), hell=0.3, dunkel=1)),
        "akk_bass": Spur(akkordeon, pan=0.08, hall=0.15, pegel=0.8, kw=dict(zungen="trocken", register=(0, -12), hell=0.25, dunkel=1)),
        "geige": Spur(geige, pan=-0.28, hall=0.34, pegel=0.45),
        "geige2": Spur(geige, pan=0.35, hall=0.36, pegel=0.38, kw=dict(seed=5)),
        "streicher": Spur(streicher, hall=0.42, pegel=0.24, stereo=True),
        "stringmachine": Spur(stringmachine, hall=0.35, pegel=0.4, nach="chorus"),
        "pizz": Spur(lambda m, d, v, rng: zupfen(m, v, rng, "geige"), pan=-0.38, hall=0.3, pegel=1.3),
        "pizz_cello": Spur(lambda m, d, v, rng: zupfen(m, v, rng, "cello"), pan=0.3, hall=0.28, pegel=0.8),
        "kontrabass": Spur(lambda m, d, v, rng: zupfen(m, v, rng, "kontrabass", daempfen=max(0.15, d)), pan=0.02, hall=0.14, pegel=1.25),
        "gitarre": Spur(lambda m, d, v, rng: zupfen(m, v, rng, "gitarre", daempfen=max(0.06, d)), pan=-0.42, hall=0.2, pegel=1.7),
        "harfe": Spur(lambda m, d, v, rng: zupfen(m, v, rng, "harfe"), pan=-0.3, hall=0.4, pegel=0.7),
        "cembalo": Spur(lambda m, d, v, rng: zupfen(m, v, rng, "cembalo", daempfen=max(0.1, d) + 0.05), pan=0.35, hall=0.3, pegel=0.55),
        "klavier": Spur(klavier, hall=0.3, pegel=1.35, breite=0.55),
        "celesta": Spur(celesta, pan=0.42, hall=0.4, pegel=0.8),
        "glockenspiel": Spur(glockenspiel, pan=0.45, hall=0.38, pegel=0.42),
        "vibraphon": Spur(vibraphon, pan=-0.22, hall=0.36, pegel=1.4),
        "epiano": Spur(epiano, hall=0.25, pegel=0.6, nach="autopan"),
        "klarinette": Spur(lambda m, d, v, rng, **k: blaeser(m, d, v, rng, "klarinette", **k), pan=-0.15, hall=0.3, pegel=1.35),
        "fagott": Spur(lambda m, d, v, rng, **k: blaeser(m, d, v, rng, "fagott", **k), pan=0.18, hall=0.24, pegel=0.55),
        "tuba": Spur(lambda m, d, v, rng, **k: blaeser(m, d, v, rng, "tuba", **k), pan=0.0, hall=0.2, pegel=0.95),
        "floete": Spur(lambda m, d, v, rng, **k: blaeser(m, d, v, rng, "floete", vib=0.6, **k), pan=-0.25, hall=0.36, pegel=1.1),
        "schlagwerk": Spur(None, hall=0.18, pegel=2.6),
    }


SCHLAG_PAN = {"besen": 0.1, "wisch": -0.1, "pauke": 0.0, "rand": 0.15, "holz": -0.3, "holz2": -0.25,
              "tamburin": 0.35, "tamburin_lang": 0.35, "triangel": 0.45, "kastagnetten": -0.35, "schuettler": 0.3}


def hall_ir(rng, rt=1.7, vorverz=0.018):
    """Stereo-Raumantwort: Bässe klingen länger, Höhen kürzer; ein paar frühe Reflexionen."""
    n = sek(rt * 1.5)
    t = np.arange(n) / SR
    ir = np.zeros((2, n))
    for k in range(2):
        r = rng.standard_normal(n)
        tief = tp(r, 700) * np.exp(-6.9 * t / (rt * 1.15))
        mitte = bp(r, 700, 4000) * np.exp(-6.9 * t / rt)
        hoch = hp(r, 4000) * np.exp(-6.9 * t / (rt * 0.5)) * 0.6
        x = tief * 1.2 + mitte + hoch
        anlauf = sek(0.025)
        x[:anlauf] *= np.linspace(0, 1, anlauf) ** 2
        for _ in range(7):
            i = sek(rng.uniform(0.004, 0.045))
            x[i] += rng.choice([-1, 1]) * rng.uniform(2, 5)
        ir[k] = x / np.sqrt(np.sum(x ** 2))
    v = sek(vorverz)
    return np.concatenate([np.zeros((2, v)), ir], axis=1)


def band(x, rng, wow=0.0006, flattern=0.00008):
    """Bandmaschine: leichtes Leiern, Sättigung, ein Hauch Rauschen."""
    n = x.shape[1]
    t = np.arange(n) / SR
    idx = np.arange(n)
    verz = (wow * np.sin(TAU * 0.47 * t) + 0.5 * wow * np.sin(TAU * 0.29 * t + 1.3) + flattern * np.sin(TAU * 6.3 * t)) * SR
    out = np.vstack([np.interp(idx - verz - 0.0003 * SR * k, idx, x[k]) for k in range(2)])
    out = np.tanh(1.15 * out) / np.tanh(1.15)
    out += 10 ** (-66 / 20) * tp(rng.standard_normal((2, n)), 9000)
    return out


def mischen(stueck: Stueck, pegel=None, hall_rt=1.7, hall_anteil=1.0, wow=0.0006, ausklang=3.5, nur=None, roh=False):
    """Rendert alle Stimmen eines Stücks zu einem Stereo-Signal (float, -1..1)."""
    instrumente = _instrumente()
    if pegel:
        for k, g in pegel.items():
            instrumente[k].pegel *= g
    rng = np.random.default_rng(zlib.crc32(stueck.titel.encode()))
    ende_s = stueck.sekunde(stueck.ende_beat) + ausklang
    n = sek(ende_s)
    trocken = np.zeros((2, n))
    nass = np.zeros((2, n))
    for name, ereignisse in stueck.stimmen.items():
        if nur and name not in nur:
            continue
        spur = instrumente[name]
        if name == "schlagwerk":
            for ev in ereignisse:
                klang = _weiches_ende(SCHLAGWERK[ev.art["klang"]](ev.v, rng), 0.005)
                s0 = stueck.sekunde(ev.beat) + rng.normal(0, 0.003)
                stereo = _pan(klang, SCHLAG_PAN.get(ev.art["klang"], 0)) * spur.pegel
                _einsetzen(trocken, stereo, s0)
                _einsetzen(nass, stereo * spur.hall, s0)
            continue
        puffer = np.zeros((2, n)) if spur.stereo else np.zeros(n)
        if spur.breite:
            puffer = np.zeros((2, n))
        ereignisse = sorted(ereignisse, key=lambda e: e.beat)
        vorher = None
        for ev in ereignisse:
            s0 = stueck.sekunde(ev.beat) + rng.normal(0, 0.006)
            s1 = stueck.sekunde(ev.beat + ev.dauer)
            dauer_s = max(0.04, s1 - s0)
            kw = dict(spur.kw)
            if name in ("geige", "geige2", "floete", "klarinette", "fagott") and ev.art.get("gebunden") and vorher is not None:
                if abs(vorher.tonhoehe - ev.tonhoehe) <= 7 and stueck.sekunde(vorher.beat + vorher.dauer) >= s0 - 0.05:
                    kw["von"] = vorher.tonhoehe
            if "pedal" in ev.art and name in ("klavier", "vibraphon", "epiano"):
                kw["pedal"] = ev.art["pedal"]
            if "strum" in ev.art:
                s0 += ev.art["strum"] * 0.011
            if spur.breite and name == "klavier":
                klang = _weiches_ende(spur.fn(ev.tonhoehe, dauer_s, ev.v, rng, **kw))
                p = np.clip((ev.tonhoehe - 64) / 30, -1, 1) * spur.breite
                _einsetzen(puffer, _pan(klang, p), s0)
            else:
                _ton_mit_verzierung(spur.fn, ev, None, dauer_s, rng, puffer, s0, **kw)
            vorher = ev
        puffer = _nachbearbeiten(name, puffer)
        if spur.nach == "chorus":
            puffer = chorus(_pan(puffer, 0) if puffer.ndim == 1 else puffer)
        elif spur.nach == "autopan":
            puffer = autopan(_pan(puffer, 0) if puffer.ndim == 1 else puffer)
        if puffer.ndim == 1:
            puffer = _pan(puffer, spur.pan)
        trocken += puffer * spur.pegel
        nass += puffer * spur.pegel * spur.hall
    ir = hall_ir(np.random.default_rng(1973), rt=hall_rt)
    hall = np.vstack([fftconvolve(nass[k], ir[k])[:n] for k in range(2)])
    mix = trocken + hall * 0.55 * hall_anteil
    if roh:
        return mix
    mix = hp(mix, 28)

    def gewichteter_pegel(x):
        g = hp(eq(x, [(3000, 0.8, 3.0)]), 120)
        return np.sqrt(np.mean(g ** 2)) + 1e-9

    # erst auf Arbeitspegel bringen, dann über das Band (leichte Sättigung der Spitzen)
    mix *= 10 ** (-19 / 20) / gewichteter_pegel(mix)
    mix = band(mix, rng, wow=wow)
    # Lautheit aller Stücke angleichen, dann weich begrenzen
    mix *= 10 ** (-20.5 / 20) / gewichteter_pegel(mix)
    grenze = 10 ** (-1.2 / 20)
    spitze = np.abs(mix)
    ueber = spitze > grenze * 0.7
    mix[ueber] = np.sign(mix[ueber]) * (grenze * 0.7 + (grenze * 0.3) * np.tanh((spitze[ueber] - grenze * 0.7) / (grenze * 0.3)))
    # sanft aus- und einblenden
    ein = sek(0.01)
    mix[:, :ein] *= np.linspace(0, 1, ein)
    aus = sek(1.2)
    mix[:, -aus:] *= np.linspace(1, 0, aus) ** 2
    return mix
