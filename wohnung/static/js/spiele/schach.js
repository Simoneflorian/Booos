// Schach nach den FIDE-Regeln: Zuggenerator auf einem 0x88-Brett, deutsche Kurznotation,
// Spielende (Matt, Patt, 50-Züge-Regel, dreifache Wiederholung, ungenügendes Material)
// und ein Computergegner mit Alpha-Beta-Suche. Kein DOM: läuft im Browser, im Worker und in Node.
import { zufallsQuelle, jetzt, zobristTabelle, waehle, MATT } from './gemeinsam.js';

export const info = {
  id: 'schach',
  titel: 'Schach',
  kurz: 'Der Klassiker mit allen Regeln: Rochade, en passant, Umwandlung und Remis-Regeln.',
  sitze: [{ name: 'Weiß' }, { name: 'Schwarz' }],
  wuerfel: false,
  regeln: [
    'Weiß beginnt. Gezogen wird nach den FIDE-Regeln, einschließlich Rochade, en passant und Umwandlung (du wählst die Figur).',
    'Wer den gegnerischen König mattsetzt, gewinnt. Patt ist unentschieden.',
    'Remis gibt es außerdem bei dreifacher Stellungswiederholung, nach 50 Zügen ohne Bauernzug und ohne Schlag und wenn niemand mehr mattsetzen kann.',
    'Vereinfachung: Wiederholung und 50-Züge-Regel werden automatisch erklärt; im Turnier muss man sie beantragen.',
  ],
};

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// Figuren: Weiß 1..6, Schwarz 9..14 (8 + Typ)
const B = 1, S = 2, L = 3, T = 4, D = 5, K = 6;
const SCHWARZ = 8;
const FEN_ZEICHEN = '.PNBRQK..pnbrqk';
const BUCHSTABE = ['', '', 'S', 'L', 'T', 'D', 'K'];
const LINIEN = 'abcdefgh';
const PROMO_NAME = { [D]: 'Dame', [T]: 'Turm', [L]: 'Läufer', [S]: 'Springer' };
const PROMOS = [D, T, L, S];
const NAMEN = ['Weiß', 'Schwarz'];

const SPRINGER_SCHRITTE = [33, 31, 18, 14, -33, -31, -18, -14];
const KOENIG_SCHRITTE = [1, -1, 16, -16, 15, 17, -15, -17];
const DIAGONALEN = [15, 17, -15, -17];
const GERADEN = [1, -1, 16, -16];

const F_SCHLAG = 1 << 17, F_DOPPEL = 1 << 18, F_EP = 1 << 19, F_ROCHADE = 1 << 20;
const zug = (von, nach, promo = 0, flags = 0) => von | (nach << 7) | (promo << 14) | flags;

const ROCHADE_MASKE = new Int8Array(128).fill(15);
ROCHADE_MASKE[0] = 13; ROCHADE_MASKE[7] = 14; ROCHADE_MASKE[4] = 12;
ROCHADE_MASKE[112] = 7; ROCHADE_MASKE[119] = 11; ROCHADE_MASKE[116] = 3;

const Z = zobristTabelle(16 * 128 + 1 + 16 + 128, 0x5C4AC4);
const Z_SEITE = 16 * 128, Z_ROCHADE = Z_SEITE + 1, Z_EP = Z_ROCHADE + 16;

export const feldName = (sq) => LINIEN[sq & 7] + ((sq >> 4) + 1);
const feldNr = (name) => (Number(name[1]) - 1) * 16 + LINIEN.indexOf(name[0]);

// ------------------------------------------------------------------ Bewertungstabellen
// Nach Tomasz Michniewskis „Simplified Evaluation Function“; Reihenfolge: Reihe 8 oben bis Reihe 1 unten (weiß).
const WERT = [0, 100, 320, 330, 500, 900, 0];
const PHASE = [0, 0, 1, 1, 2, 4, 0];
const PST = [
  null,
  [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
];
const KOENIG_MITTE = [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20];
const KOENIG_ENDE = [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30,
  -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50];
const FREIBAUER = [0, 5, 10, 20, 35, 60, 100, 0];
const BAUERN_MASKE = new Int32Array(16);
const BITS = new Int8Array(256).map((_, i) => { let n = 0; for (let x = i; x; x &= x - 1) n++; return n; });

// ------------------------------------------------------------------ Stellung
class Stellung {
  constructor() {
    this.b = new Int8Array(128);
    this.seite = 0;
    this.rochade = 0;
    this.ep = -1;
    this.halbzug = 0;
    this.zugnr = 1;
    this.koenig = new Int32Array(2);
    this.hA = 0;
    this.hB = 0;
    const N = 768;
    this.uZug = new Int32Array(N); this.uFigur = new Int8Array(N); this.uRochade = new Int8Array(N);
    this.uEp = new Int16Array(N); this.uHalb = new Int16Array(N); this.uHA = new Int32Array(N); this.uHB = new Int32Array(N);
    this.sp = 0;
    this.wA = new Int32Array(N); this.wB = new Int32Array(N); this.wp = 0;   // frühere Stellungen (Wiederholung)
  }

  static ausFen(fen) {
    const s = new Stellung();
    const [brett, seite = 'w', rochade = '-', ep = '-', halb = '0', voll = '1'] = String(fen).trim().split(/\s+/);
    let rang = 7, linie = 0;
    for (const c of brett) {
      if (c === '/') { rang--; linie = 0; continue; }
      if (c >= '1' && c <= '8') { linie += Number(c); continue; }
      const p = FEN_ZEICHEN.indexOf(c);
      if (p <= 0 || rang < 0 || linie > 7) throw new Error('Ungültige FEN: ' + fen);
      const sq = rang * 16 + linie;
      s.b[sq] = p;
      if ((p & 7) === K) s.koenig[p >> 3] = sq;
      linie++;
    }
    s.seite = seite === 'b' ? 1 : 0;
    s.rochade = (rochade.includes('K') ? 1 : 0) | (rochade.includes('Q') ? 2 : 0) | (rochade.includes('k') ? 4 : 0) | (rochade.includes('q') ? 8 : 0);
    s.ep = ep !== '-' ? feldNr(ep) : -1;
    s.halbzug = Number.parseInt(halb, 10) || 0;
    s.zugnr = Number.parseInt(voll, 10) || 1;
    s.hashNeu();
    return s;
  }

  fen() {
    let out = '';
    for (let r = 7; r >= 0; r--) {
      let leer = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.b[r * 16 + f];
        if (!p) { leer++; continue; }
        if (leer) { out += leer; leer = 0; }
        out += FEN_ZEICHEN[p];
      }
      if (leer) out += leer;
      if (r) out += '/';
    }
    const ro = ((this.rochade & 1 ? 'K' : '') + (this.rochade & 2 ? 'Q' : '') + (this.rochade & 4 ? 'k' : '') + (this.rochade & 8 ? 'q' : '')) || '-';
    return `${out} ${this.seite ? 'b' : 'w'} ${ro} ${this.ep >= 0 ? feldName(this.ep) : '-'} ${this.halbzug} ${this.zugnr}`;
  }

  /** Schlüssel für Stellungswiederholungen: en passant zählt nur, wenn es wirklich möglich ist. */
  schluessel() {
    const [a, b, c, d] = this.fen().split(' ');
    const ep = this.ep >= 0 && this.legaleZuege().some((m) => m & F_EP) ? d : '-';
    return `${a} ${b} ${c} ${ep}`;
  }

  hashNeu() {
    let a = 0, h = 0;
    for (let sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = this.b[sq];
      if (p) { a ^= Z.a[p * 128 + sq]; h ^= Z.b[p * 128 + sq]; }
    }
    if (this.seite) { a ^= Z.a[Z_SEITE]; h ^= Z.b[Z_SEITE]; }
    a ^= Z.a[Z_ROCHADE + this.rochade]; h ^= Z.b[Z_ROCHADE + this.rochade];
    if (this.ep >= 0) { a ^= Z.a[Z_EP + this.ep]; h ^= Z.b[Z_EP + this.ep]; }
    this.hA = a; this.hB = h;
  }

  /** Wird Feld sq von der Farbe `farbe` angegriffen? */
  angegriffen(sq, farbe) {
    const b = this.b;
    if (farbe === 0) {
      let q = sq - 15; if (!(q & 0x88) && b[q] === B) return true;
      q = sq - 17; if (!(q & 0x88) && b[q] === B) return true;
    } else {
      let q = sq + 15; if (!(q & 0x88) && b[q] === (SCHWARZ | B)) return true;
      q = sq + 17; if (!(q & 0x88) && b[q] === (SCHWARZ | B)) return true;
    }
    const f8 = farbe << 3;
    const springer = f8 | S, koenig = f8 | K, laeufer = f8 | L, turm = f8 | T, dame = f8 | D;
    for (let i = 0; i < 8; i++) {
      const q = sq + SPRINGER_SCHRITTE[i];
      if (!(q & 0x88) && b[q] === springer) return true;
    }
    for (let i = 0; i < 8; i++) {
      const q = sq + KOENIG_SCHRITTE[i];
      if (!(q & 0x88) && b[q] === koenig) return true;
    }
    for (let i = 0; i < 4; i++) {
      const d = DIAGONALEN[i];
      for (let q = sq + d; !(q & 0x88); q += d) {
        const p = b[q];
        if (p) { if (p === laeufer || p === dame) return true; break; }
      }
    }
    for (let i = 0; i < 4; i++) {
      const d = GERADEN[i];
      for (let q = sq + d; !(q & 0x88); q += d) {
        const p = b[q];
        if (p) { if (p === turm || p === dame) return true; break; }
      }
    }
    return false;
  }

  imSchach() { return this.angegriffen(this.koenig[this.seite], this.seite ^ 1); }

  /** Pseudolegale Züge (König darf danach noch im Schach stehen) in `liste` ab Index n. */
  erzeuge(liste, n, nurSchlaege) {
    const b = this.b, seite = this.seite, gegner = seite ^ 1;
    for (let sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = b[sq];
      if (!p || (p >> 3) !== seite) continue;
      const typ = p & 7;
      if (typ === B) {
        const vor = seite ? -16 : 16;
        const rang = sq >> 4;
        const vorletzte = seite ? 1 : 6;
        const q = sq + vor;
        if (!b[q] && (!nurSchlaege || rang === vorletzte)) {
          if (rang === vorletzte) {
            for (let i = 0; i < 4; i++) liste[n++] = zug(sq, q, PROMOS[i]);
          } else {
            liste[n++] = zug(sq, q);
            if (rang === (seite ? 6 : 1) && !b[q + vor]) liste[n++] = zug(sq, q + vor, 0, F_DOPPEL);
          }
        }
        for (let s = -1; s <= 1; s += 2) {
          const z = q + s;
          if (z & 0x88) continue;
          const ziel = b[z];
          if (ziel && (ziel >> 3) === gegner) {
            if (rang === vorletzte) for (let i = 0; i < 4; i++) liste[n++] = zug(sq, z, PROMOS[i], F_SCHLAG);
            else liste[n++] = zug(sq, z, 0, F_SCHLAG);
          } else if (z === this.ep) {
            liste[n++] = zug(sq, z, 0, F_SCHLAG | F_EP);
          }
        }
      } else if (typ === S || typ === K) {
        const schritte = typ === S ? SPRINGER_SCHRITTE : KOENIG_SCHRITTE;
        for (let i = 0; i < 8; i++) {
          const z = sq + schritte[i];
          if (z & 0x88) continue;
          const ziel = b[z];
          if (!ziel) { if (!nurSchlaege) liste[n++] = zug(sq, z); }
          else if ((ziel >> 3) === gegner) liste[n++] = zug(sq, z, 0, F_SCHLAG);
        }
        if (typ === K && !nurSchlaege) n = this.rochaden(liste, n);
      } else {
        const richtungen = typ === L ? DIAGONALEN : typ === T ? GERADEN : KOENIG_SCHRITTE;
        for (let i = 0; i < richtungen.length; i++) {
          const d = richtungen[i];
          for (let z = sq + d; !(z & 0x88); z += d) {
            const ziel = b[z];
            if (!ziel) { if (!nurSchlaege) liste[n++] = zug(sq, z); continue; }
            if ((ziel >> 3) === gegner) liste[n++] = zug(sq, z, 0, F_SCHLAG);
            break;
          }
        }
      }
    }
    return n;
  }

  rochaden(liste, n) {
    const b = this.b;
    if (this.seite === 0) {
      if (b[4] !== K) return n;
      if ((this.rochade & 1) && !b[5] && !b[6] && b[7] === T
        && !this.angegriffen(4, 1) && !this.angegriffen(5, 1) && !this.angegriffen(6, 1)) liste[n++] = zug(4, 6, 0, F_ROCHADE);
      if ((this.rochade & 2) && !b[3] && !b[2] && !b[1] && b[0] === T
        && !this.angegriffen(4, 1) && !this.angegriffen(3, 1) && !this.angegriffen(2, 1)) liste[n++] = zug(4, 2, 0, F_ROCHADE);
    } else {
      if (b[116] !== (SCHWARZ | K)) return n;
      if ((this.rochade & 4) && !b[117] && !b[118] && b[119] === (SCHWARZ | T)
        && !this.angegriffen(116, 0) && !this.angegriffen(117, 0) && !this.angegriffen(118, 0)) liste[n++] = zug(116, 118, 0, F_ROCHADE);
      if ((this.rochade & 8) && !b[115] && !b[114] && !b[113] && b[112] === (SCHWARZ | T)
        && !this.angegriffen(116, 0) && !this.angegriffen(115, 0) && !this.angegriffen(114, 0)) liste[n++] = zug(116, 114, 0, F_ROCHADE);
    }
    return n;
  }

  mache(m) {
    const b = this.b;
    const von = m & 127, nach = (m >> 7) & 127, promo = (m >> 14) & 7;
    const figur = b[von];
    const seite = this.seite;
    let geschlagen = b[nach];
    const i = this.sp++;
    this.uZug[i] = m; this.uRochade[i] = this.rochade; this.uEp[i] = this.ep; this.uHalb[i] = this.halbzug;
    this.uHA[i] = this.hA; this.uHB[i] = this.hB;
    this.wA[this.wp] = this.hA; this.wB[this.wp] = this.hB; this.wp++;
    let a = this.hA, h = this.hB;
    if (this.ep >= 0) { a ^= Z.a[Z_EP + this.ep]; h ^= Z.b[Z_EP + this.ep]; }
    a ^= Z.a[Z_ROCHADE + this.rochade]; h ^= Z.b[Z_ROCHADE + this.rochade];
    a ^= Z.a[figur * 128 + von]; h ^= Z.b[figur * 128 + von];
    if (m & F_EP) {
      const opfer = seite ? nach + 16 : nach - 16;
      geschlagen = b[opfer];
      b[opfer] = 0;
      a ^= Z.a[geschlagen * 128 + opfer]; h ^= Z.b[geschlagen * 128 + opfer];
    } else if (geschlagen) {
      a ^= Z.a[geschlagen * 128 + nach]; h ^= Z.b[geschlagen * 128 + nach];
    }
    this.uFigur[i] = geschlagen;
    const neu = promo ? ((seite << 3) | promo) : figur;
    b[nach] = neu;
    b[von] = 0;
    a ^= Z.a[neu * 128 + nach]; h ^= Z.b[neu * 128 + nach];
    if ((figur & 7) === K) {
      this.koenig[seite] = nach;
      if (m & F_ROCHADE) {
        const tv = nach > von ? von + 3 : von - 4;
        const tn = nach > von ? von + 1 : von - 1;
        const turm = b[tv];
        b[tn] = turm; b[tv] = 0;
        a ^= Z.a[turm * 128 + tv] ^ Z.a[turm * 128 + tn];
        h ^= Z.b[turm * 128 + tv] ^ Z.b[turm * 128 + tn];
      }
    }
    this.rochade &= ROCHADE_MASKE[von] & ROCHADE_MASKE[nach];
    a ^= Z.a[Z_ROCHADE + this.rochade]; h ^= Z.b[Z_ROCHADE + this.rochade];
    this.ep = (m & F_DOPPEL) ? (von + nach) >> 1 : -1;
    if (this.ep >= 0) { a ^= Z.a[Z_EP + this.ep]; h ^= Z.b[Z_EP + this.ep]; }
    this.halbzug = ((figur & 7) === B || geschlagen) ? 0 : this.halbzug + 1;
    if (seite) this.zugnr++;
    this.seite = seite ^ 1;
    a ^= Z.a[Z_SEITE]; h ^= Z.b[Z_SEITE];
    this.hA = a; this.hB = h;
  }

  nimmZurueck() {
    const i = --this.sp;
    this.wp--;
    const m = this.uZug[i];
    const von = m & 127, nach = (m >> 7) & 127, promo = (m >> 14) & 7;
    const b = this.b;
    this.seite ^= 1;
    const seite = this.seite;
    if (seite) this.zugnr--;
    const figur = promo ? ((seite << 3) | B) : b[nach];
    b[von] = figur;
    const geschlagen = this.uFigur[i];
    if (m & F_EP) {
      b[nach] = 0;
      b[seite ? nach + 16 : nach - 16] = geschlagen;
    } else {
      b[nach] = geschlagen;
    }
    if ((figur & 7) === K) {
      this.koenig[seite] = von;
      if (m & F_ROCHADE) {
        const tv = nach > von ? von + 3 : von - 4;
        const tn = nach > von ? von + 1 : von - 1;
        b[tv] = b[tn]; b[tn] = 0;
      }
    }
    this.rochade = this.uRochade[i];
    this.ep = this.uEp[i];
    this.halbzug = this.uHalb[i];
    this.hA = this.uHA[i];
    this.hB = this.uHB[i];
  }

  macheNull() {
    const i = this.sp++;
    this.uZug[i] = 0; this.uRochade[i] = this.rochade; this.uEp[i] = this.ep; this.uHalb[i] = this.halbzug;
    this.uHA[i] = this.hA; this.uHB[i] = this.hB;
    this.wA[this.wp] = this.hA; this.wB[this.wp] = this.hB; this.wp++;
    if (this.ep >= 0) { this.hA ^= Z.a[Z_EP + this.ep]; this.hB ^= Z.b[Z_EP + this.ep]; this.ep = -1; }
    this.seite ^= 1;
    this.hA ^= Z.a[Z_SEITE]; this.hB ^= Z.b[Z_SEITE];
    this.halbzug = 0;   // Wiederholungen nicht über einen Nullzug hinweg suchen
  }

  nimmNullZurueck() {
    const i = --this.sp;
    this.wp--;
    this.seite ^= 1;
    this.ep = this.uEp[i]; this.halbzug = this.uHalb[i]; this.hA = this.uHA[i]; this.hB = this.uHB[i];
  }

  legaleZuege() {
    const liste = new Int32Array(256);
    const n = this.erzeuge(liste, 0, false);
    const seite = this.seite;
    const out = [];
    for (let i = 0; i < n; i++) {
      this.mache(liste[i]);
      if (!this.angegriffen(this.koenig[seite], seite ^ 1)) out.push(liste[i]);
      this.nimmZurueck();
    }
    return out;
  }

  perft(tiefe) {
    if (tiefe === 0) return 1;
    const liste = new Int32Array(256);
    const n = this.erzeuge(liste, 0, false);
    const seite = this.seite;
    let summe = 0;
    for (let i = 0; i < n; i++) {
      this.mache(liste[i]);
      if (!this.angegriffen(this.koenig[seite], seite ^ 1)) summe += tiefe === 1 ? 1 : this.perft(tiefe - 1);
      this.nimmZurueck();
    }
    return summe;
  }

  /** Ist die aktuelle Stellung seit dem letzten Bauernzug/Schlag schon einmal vorgekommen? */
  wiederholung() {
    const grenze = Math.max(0, this.wp - this.halbzug);
    for (let i = this.wp - 2; i >= grenze; i -= 2) {
      if (this.wA[i] === this.hA && this.wB[i] === this.hB) return true;
    }
    return false;
  }

  /** Tote Stellung: nur Könige, ein einzelner Leichtfigur-Vorteil oder nur gleichfarbige Läufer. */
  materialReichtNicht() {
    let leichte = 0, springer = 0, hellerLaeufer = 0, dunklerLaeufer = 0;
    for (let sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = this.b[sq];
      if (!p) continue;
      const t = p & 7;
      if (t === K) continue;
      if (t !== S && t !== L) return false;
      leichte++;
      if (t === S) springer++;
      else if (((sq >> 4) + (sq & 7)) & 1) hellerLaeufer++;
      else dunklerLaeufer++;
    }
    if (leichte <= 1) return true;
    return springer === 0 && (hellerLaeufer === 0 || dunklerLaeufer === 0);
  }

  hatFiguren(seite) {
    for (let sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = this.b[sq];
      if (p && (p >> 3) === seite) { const t = p & 7; if (t !== B && t !== K) return true; }
    }
    return false;
  }

  /** Bewertung aus Sicht der Seite am Zug, in Hundertstel-Bauern. */
  bewerte() {
    const b = this.b;
    BAUERN_MASKE.fill(0);
    let mat = 0, km = 0, ke = 0, phase = 0, lw = 0, ls = 0, figW = 0, figS = 0;
    for (let sq = 0; sq < 120; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = b[sq];
      if (!p) continue;
      const t = p & 7, schwarz = p >> 3;
      const r = sq >> 4, f = sq & 7;
      const idx = schwarz ? r * 8 + f : (7 - r) * 8 + f;
      if (t === K) {
        if (schwarz) { km -= KOENIG_MITTE[idx]; ke -= KOENIG_ENDE[idx]; } else { km += KOENIG_MITTE[idx]; ke += KOENIG_ENDE[idx]; }
        continue;
      }
      const w = WERT[t] + PST[t][idx];
      if (schwarz) mat -= w; else mat += w;
      if (t === B) BAUERN_MASKE[schwarz * 8 + f] |= 1 << r;
      else {
        phase += PHASE[t];
        if (schwarz) figS += WERT[t]; else figW += WERT[t];
        if (t === L) { if (schwarz) ls++; else lw++; }
      }
    }
    if (lw >= 2) mat += 30;
    if (ls >= 2) mat -= 30;
    let struktur = 0, frei = 0;
    for (let f = 0; f < 8; f++) {
      const w = BAUERN_MASKE[f], s = BAUERN_MASKE[8 + f];
      if (w) {
        const anzahl = BITS[w];
        if (anzahl > 1) struktur -= 12 * (anzahl - 1);
        if (!((f > 0 ? BAUERN_MASKE[f - 1] : 0) | (f < 7 ? BAUERN_MASKE[f + 1] : 0))) struktur -= 10 * anzahl;
        const gegner = s | (f > 0 ? BAUERN_MASKE[7 + f] : 0) | (f < 7 ? BAUERN_MASKE[9 + f] : 0);
        for (let r = 1; r < 7; r++) if ((w & (1 << r)) && !(gegner >> (r + 1))) frei += FREIBAUER[r];
      }
      if (s) {
        const anzahl = BITS[s];
        if (anzahl > 1) struktur += 12 * (anzahl - 1);
        if (!((f > 0 ? BAUERN_MASKE[8 + f - 1] : 0) | (f < 7 ? BAUERN_MASKE[9 + f] : 0))) struktur += 10 * anzahl;
        const gegner = w | (f > 0 ? BAUERN_MASKE[f - 1] : 0) | (f < 7 ? BAUERN_MASKE[f + 1] : 0);
        for (let r = 1; r < 7; r++) if ((s & (1 << r)) && !(gegner & ((1 << r) - 1))) frei -= FREIBAUER[7 - r];
      }
    }
    if (phase > 24) phase = 24;
    let summe = mat + struktur + ((km * phase + ke * (24 - phase)) / 24) + frei * (1 + (24 - phase) / 24);
    // Mattführung im Endspiel: gegnerischen König an den Rand drängen, eigenen König heranführen
    if (phase <= 8) {
      const kw = this.koenig[0], ks = this.koenig[1];
      const abstand = Math.abs((kw >> 4) - (ks >> 4)) + Math.abs((kw & 7) - (ks & 7));
      const rand = (sq) => Math.max(3 - (sq & 7), (sq & 7) - 4) + Math.max(3 - (sq >> 4), (sq >> 4) - 4);
      const bauernS = BAUERN_MASKE.slice(8).some(Boolean), bauernW = BAUERN_MASKE.slice(0, 8).some(Boolean);
      if (figW - figS >= 400 && !bauernS) summe += 10 * rand(ks) + 4 * (14 - abstand);
      else if (figS - figW >= 400 && !bauernW) summe -= 10 * rand(kw) + 4 * (14 - abstand);
    }
    summe = Math.round(summe);
    return this.seite ? -summe : summe;
  }
}

// ------------------------------------------------------------------ Notation
function sanVon(st, m, legal) {
  const von = m & 127, nach = (m >> 7) & 127, promo = (m >> 14) & 7;
  const figur = st.b[von], typ = figur & 7;
  let s;
  if (m & F_ROCHADE) s = nach > von ? 'O-O' : 'O-O-O';
  else if (typ === B) {
    s = (m & F_SCHLAG) ? `${LINIEN[von & 7]}x${feldName(nach)}` : feldName(nach);
    if (promo) s += BUCHSTABE[promo];
  } else {
    let zusatz = '';
    const andere = legal.filter((x) => x !== m && ((x >> 7) & 127) === nach && st.b[x & 127] === figur);
    if (andere.length) {
      const gleicheLinie = andere.some((x) => (x & 7) === (von & 7));
      const gleicherRang = andere.some((x) => ((x & 127) >> 4) === (von >> 4));
      zusatz = !gleicheLinie ? LINIEN[von & 7] : !gleicherRang ? String((von >> 4) + 1) : feldName(von);
    }
    s = BUCHSTABE[typ] + zusatz + ((m & F_SCHLAG) ? 'x' : '') + feldName(nach);
  }
  st.mache(m);
  if (st.imSchach()) s += st.legaleZuege().length ? '+' : '#';
  st.nimmZurueck();
  return s;
}

const uciVon = (m) => feldName(m & 127) + feldName((m >> 7) & 127) + ((m >> 14) & 7 ? '.pnbrq'[(m >> 14) & 7] : '');

function zugObjekt(m) {
  const promo = (m >> 14) & 7;
  return {
    id: String(m),
    pfad: [feldName(m & 127), feldName((m >> 7) & 127)],
    wahl: promo ? PROMO_NAME[promo] : null,
    schlag: Boolean(m & F_SCHLAG),
    rochade: Boolean(m & F_ROCHADE),
  };
}

// ------------------------------------------------------------------ Spiel-Schnittstelle
export function neu() {
  const st = Stellung.ausFen(START_FEN);
  return { fen: START_FEN, start: START_FEN, verlauf: [st.schluessel()], zuege: [], uci: [], letzter: null };
}

export function ausFen(fen) {
  const st = Stellung.ausFen(fen);
  return { fen: st.fen(), start: st.fen(), verlauf: [st.schluessel()], zuege: [], uci: [], letzter: null };
}

export const amZug = (z) => (z.fen.split(' ')[1] === 'b' ? 1 : 0);

export function zuege(z) {
  return Stellung.ausFen(z.fen).legaleZuege().map(zugObjekt);
}

export function ziehe(z, zugEingabe) {
  const st = Stellung.ausFen(z.fen);
  const legal = st.legaleZuege();
  const m = legal.find((x) => String(x) === String(zugEingabe.id));
  if (m === undefined) throw new Error('Unzulässiger Zug');
  const san = sanVon(st, m, legal);
  const geschlagenFeld = (m & F_EP) ? feldName(((m >> 7) & 127) + (st.seite ? 16 : -16)) : (m & F_SCHLAG) ? feldName((m >> 7) & 127) : null;
  st.mache(m);
  const schluessel = st.schluessel();
  return {
    fen: st.fen(),
    start: z.start,
    verlauf: st.halbzug === 0 ? [schluessel] : [...(z.verlauf || []), schluessel],
    zuege: [...(z.zuege || []), san],
    uci: [...(z.uci || []), uciVon(m)],
    letzter: {
      von: feldName(m & 127), nach: feldName((m >> 7) & 127), geschlagen: geschlagenFeld,
      rochade: (m & F_ROCHADE) ? { von: feldName(((m >> 7) & 127) > (m & 127) ? (m & 127) + 3 : (m & 127) - 4), nach: feldName(((m >> 7) & 127) > (m & 127) ? (m & 127) + 1 : (m & 127) - 1) } : null,
      schach: st.imSchach(),
    },
  };
}

export function ergebnis(z) {
  const st = Stellung.ausFen(z.fen);
  const legal = st.legaleZuege();
  if (!legal.length) {
    if (st.imSchach()) return { sieger: st.seite ^ 1, text: `Schachmatt! ${NAMEN[st.seite ^ 1]} gewinnt.` };
    return { sieger: null, text: 'Patt – unentschieden.' };
  }
  if (st.materialReichtNicht()) return { sieger: null, text: 'Remis: Keiner kann mehr mattsetzen.' };
  if (st.halbzug >= 100) return { sieger: null, text: 'Remis nach der 50-Züge-Regel.' };
  const v = z.verlauf || [];
  const jetztSchluessel = v[v.length - 1];
  if (jetztSchluessel && v.filter((x) => x === jetztSchluessel).length >= 3) return { sieger: null, text: 'Remis durch dreifache Stellungswiederholung.' };
  return null;
}

export function imSchach(z) { return Stellung.ausFen(z.fen).imSchach(); }

/** Brett als 8×8-Feld von FEN-Zeichen ('' = leer), Zeile 0 = Reihe 8. */
export function brett(z) {
  const st = Stellung.ausFen(z.fen);
  const zeilen = [];
  for (let r = 7; r >= 0; r--) {
    const zeile = [];
    for (let f = 0; f < 8; f++) { const p = st.b[r * 16 + f]; zeile.push(p ? FEN_ZEICHEN[p] : ''); }
    zeilen.push(zeile);
  }
  return zeilen;
}

export function zugText(z, i) { return z.zuege[i]; }

export function statusText(z) {
  const seite = amZug(z);
  return `${NAMEN[seite]} ist am Zug${imSchach(z) ? ' – Schach!' : ''}`;
}

// ------------------------------------------------------------------ Computergegner
const UNENDLICH = 32000;
const TT_GROESSE = 1 << 19, TT_MASKE = TT_GROESSE - 1;
const EXAKT = 1, UNTEN = 2, OBEN = 3;

class Sucher {
  constructor() {
    this.ttA = new Int32Array(TT_GROESSE); this.ttB = new Int32Array(TT_GROESSE); this.ttZug = new Int32Array(TT_GROESSE);
    this.ttWert = new Int16Array(TT_GROESSE); this.ttTiefe = new Int8Array(TT_GROESSE); this.ttArt = new Int8Array(TT_GROESSE);
    this.listen = Array.from({ length: 128 }, () => new Int32Array(256));
    this.werte = Array.from({ length: 128 }, () => new Int32Array(256));
    this.killer = new Int32Array(256);
    this.historie = new Int32Array(16 * 128);
  }

  vorbereiten(st, zeit) {
    this.st = st;
    this.ttArt.fill(0);
    this.killer.fill(0);
    this.historie.fill(0);
    this.knoten = 0;
    this.abbruch = false;
    this.frist = jetzt() + zeit;
  }

  zeitPruefen() {
    if ((++this.knoten & 1023) === 0 && jetzt() > this.frist) this.abbruch = true;
    return this.abbruch;
  }

  schlagWert(m) {
    const b = this.st.b;
    const opfer = (m & F_EP) ? B : (b[(m >> 7) & 127] & 7);
    const taeter = b[m & 127] & 7;
    return 100000 + WERT[opfer] * 10 - taeter + ((m >> 14) & 7 ? 5000 : 0);
  }

  ordne(liste, werte, n, ttZug, ply) {
    const k1 = this.killer[ply * 2], k2 = this.killer[ply * 2 + 1];
    for (let i = 0; i < n; i++) {
      const m = liste[i];
      if (m === ttZug) werte[i] = 1000000;
      else if (m & F_SCHLAG) werte[i] = this.schlagWert(m);
      else if ((m >> 14) & 7) werte[i] = 90000 + ((m >> 14) & 7);
      else if (m === k1) werte[i] = 80000;
      else if (m === k2) werte[i] = 79000;
      else werte[i] = Math.min(70000, this.historie[this.st.b[m & 127] * 128 + ((m >> 7) & 127)]);
    }
  }

  static besten(liste, werte, i, n) {
    let b = i;
    for (let j = i + 1; j < n; j++) if (werte[j] > werte[b]) b = j;
    if (b !== i) {
      const m = liste[i]; liste[i] = liste[b]; liste[b] = m;
      const w = werte[i]; werte[i] = werte[b]; werte[b] = w;
    }
    return liste[i];
  }

  ruhe(alpha, beta, ply) {
    if (this.zeitPruefen()) return 0;
    const st = this.st;
    const stand = st.bewerte();
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    if (ply >= 120) return stand;
    const liste = this.listen[ply], werte = this.werte[ply];
    const n = st.erzeuge(liste, 0, true);
    for (let i = 0; i < n; i++) werte[i] = this.schlagWert(liste[i]);
    const seite = st.seite;
    let beste = stand;
    for (let i = 0; i < n; i++) {
      const m = Sucher.besten(liste, werte, i, n);
      st.mache(m);
      if (st.angegriffen(st.koenig[seite], seite ^ 1)) { st.nimmZurueck(); continue; }
      const w = -this.ruhe(-beta, -alpha, ply + 1);
      st.nimmZurueck();
      if (this.abbruch) return 0;
      if (w > beste) {
        beste = w;
        if (w > alpha) { alpha = w; if (w >= beta) break; }
      }
    }
    return beste;
  }

  suche(tiefe, alpha, beta, ply, nullErlaubt) {
    if (this.zeitPruefen()) return 0;
    const st = this.st;
    if (st.halbzug >= 100 || st.wiederholung()) return 0;
    const seite = st.seite;
    const schach = st.angegriffen(st.koenig[seite], seite ^ 1);
    if (schach) tiefe++;
    if (tiefe <= 0) return this.ruhe(alpha, beta, ply);
    if (ply >= 100) return st.bewerte();
    const idx = st.hA & TT_MASKE;
    let ttZug = 0;
    if (this.ttArt[idx] && this.ttA[idx] === st.hA && this.ttB[idx] === st.hB) {
      ttZug = this.ttZug[idx];
      if (this.ttTiefe[idx] >= tiefe) {
        let w = this.ttWert[idx];
        if (w > MATT - 1000) w -= ply; else if (w < -MATT + 1000) w += ply;
        const art = this.ttArt[idx];
        if (art === EXAKT || (art === UNTEN && w >= beta) || (art === OBEN && w <= alpha)) return w;
      }
    }
    if (nullErlaubt && !schach && tiefe >= 3 && beta < MATT - 1000 && st.hatFiguren(seite)) {
      st.macheNull();
      const w = -this.suche(tiefe - 3, -beta, -beta + 1, ply + 1, false);
      st.nimmNullZurueck();
      if (this.abbruch) return 0;
      if (w >= beta) return beta;
    }
    const liste = this.listen[ply], werte = this.werte[ply];
    const n = st.erzeuge(liste, 0, false);
    this.ordne(liste, werte, n, ttZug, ply);
    const alphaAnfang = alpha;
    let beste = -UNENDLICH, besterZug = 0, legal = 0;
    for (let i = 0; i < n; i++) {
      const m = Sucher.besten(liste, werte, i, n);
      st.mache(m);
      if (st.angegriffen(st.koenig[seite], seite ^ 1)) { st.nimmZurueck(); continue; }
      legal++;
      let w;
      if (legal === 1) {
        w = -this.suche(tiefe - 1, -beta, -alpha, ply + 1, true);
      } else {
        const ruhig = !(m & F_SCHLAG) && !((m >> 14) & 7);
        const reduktion = tiefe >= 3 && legal > 4 && ruhig && !schach && !st.angegriffen(st.koenig[st.seite], seite) ? 1 : 0;
        w = -this.suche(tiefe - 1 - reduktion, -alpha - 1, -alpha, ply + 1, true);
        if (w > alpha && reduktion && !this.abbruch) w = -this.suche(tiefe - 1, -alpha - 1, -alpha, ply + 1, true);
        if (w > alpha && w < beta && !this.abbruch) w = -this.suche(tiefe - 1, -beta, -alpha, ply + 1, true);
      }
      st.nimmZurueck();
      if (this.abbruch) return 0;
      if (w > beste) {
        beste = w;
        besterZug = m;
        if (w > alpha) {
          alpha = w;
          if (w >= beta) {
            if (!(m & F_SCHLAG)) {
              if (this.killer[ply * 2] !== m) { this.killer[ply * 2 + 1] = this.killer[ply * 2]; this.killer[ply * 2] = m; }
              this.historie[st.b[m & 127] * 128 + ((m >> 7) & 127)] += tiefe * tiefe;
            }
            break;
          }
        }
      }
    }
    if (!legal) return schach ? -MATT + ply : 0;
    let speicher = beste;
    if (speicher > MATT - 1000) speicher += ply; else if (speicher < -MATT + 1000) speicher -= ply;
    this.ttA[idx] = st.hA; this.ttB[idx] = st.hB; this.ttZug[idx] = besterZug; this.ttWert[idx] = speicher;
    this.ttTiefe[idx] = tiefe;
    this.ttArt[idx] = beste >= beta ? UNTEN : beste > alphaAnfang ? EXAKT : OBEN;
    return beste;
  }

  /** Iterative Vertiefung an der Wurzel. Liefert {zug, wert, tiefe}. */
  denke(maxTiefe, zufall, rauschen) {
    const st = this.st;
    let zuege = st.legaleZuege();
    let bester = zuege[0], besterWert = -UNENDLICH, erreicht = 0;
    for (let tiefe = 1; tiefe <= maxTiefe; tiefe++) {
      let alpha = -UNENDLICH;
      let besterHier = 0, wertHier = -UNENDLICH;
      const bewertet = [];
      for (let i = 0; i < zuege.length; i++) {
        const m = zuege[i];
        st.mache(m);
        let w;
        if (rauschen) {
          // Schwache Stufe: jeden Zug mit vollem Fenster bewerten und etwas Zufall dazugeben
          w = -this.suche(tiefe - 1, -UNENDLICH, UNENDLICH, 1, true) + Math.round((zufall() * 2 - 1) * rauschen);
        } else if (i === 0) {
          w = -this.suche(tiefe - 1, -UNENDLICH, -alpha, 1, true);
        } else {
          w = -this.suche(tiefe - 1, -alpha - 1, -alpha, 1, true);
          if (w > alpha && !this.abbruch) w = -this.suche(tiefe - 1, -UNENDLICH, -alpha, 1, true);
        }
        st.nimmZurueck();
        if (this.abbruch) break;
        bewertet.push([m, w]);
        if (w > wertHier) { wertHier = w; besterHier = m; if (w > alpha) alpha = w; }
      }
      if (besterHier) { bester = besterHier; besterWert = wertHier; erreicht = tiefe; }
      if (this.abbruch) break;
      bewertet.sort((x, y) => y[1] - x[1]);
      zuege = bewertet.map((x) => x[0]);
      if (!rauschen && Math.abs(besterWert) > MATT - 1000) break;
    }
    return { zug: bester, wert: besterWert, tiefe: erreicht };
  }
}

let sucher = null;

// Kleines Eröffnungsbuch für Abwechslung in den ersten Zügen (Folgen in UCI-Schreibweise)
const BUCH = {
  '': ['e2e4', 'd2d4', 'c2c4', 'g1f3'],
  'e2e4': ['e7e5', 'c7c5', 'e7e6', 'c7c6'],
  'd2d4': ['d7d5', 'g8f6'],
  'c2c4': ['e7e5', 'g8f6', 'c7c5'],
  'g1f3': ['d7d5', 'g8f6'],
  'e2e4 e7e5': ['g1f3'],
  'e2e4 e7e5 g1f3': ['b8c6'],
  'e2e4 e7e5 g1f3 b8c6': ['f1b5', 'f1c4', 'd2d4'],
  'e2e4 c7c5': ['g1f3', 'b1c3'],
  'e2e4 c7c5 g1f3': ['d7d6', 'b8c6', 'e7e6'],
  'e2e4 e7e6': ['d2d4'],
  'e2e4 e7e6 d2d4': ['d7d5'],
  'e2e4 c7c6': ['d2d4'],
  'e2e4 c7c6 d2d4': ['d7d5'],
  'd2d4 d7d5': ['c2c4', 'g1f3'],
  'd2d4 d7d5 c2c4': ['e7e6', 'c7c6'],
  'd2d4 g8f6': ['c2c4', 'g1f3'],
  'd2d4 g8f6 c2c4': ['e7e6', 'g7g6'],
  'c2c4 e7e5': ['b1c3'],
  'g1f3 d7d5': ['d2d4', 'g2g3'],
};

const STUFEN = {
  leicht: { tiefe: 2, zeit: 400, rauschen: 90 },
  mittel: { tiefe: 4, zeit: 900, rauschen: 0 },
  schwer: { tiefe: 40, zeit: 2400, rauschen: 0 },
};

export function kiZug(z, staerke = 'mittel', zufall = zufallsQuelle()) {
  const st = Stellung.ausFen(z.fen);
  const legal = st.legaleZuege();
  if (!legal.length) return null;
  // Buch
  const uci = z.uci || [];
  if (staerke !== 'leicht' && uci.length < 6 && z.start === START_FEN) {
    const kandidaten = (BUCH[uci.join(' ')] || []).map((u) => legal.find((m) => uciVon(m) === u)).filter((m) => m !== undefined);
    if (kandidaten.length) return zugObjekt(waehle(kandidaten, zufall));
  }
  // Frühere Stellungen für die Wiederholungserkennung laden
  for (const k of (z.verlauf || []).slice(0, -1)) {
    const s = Stellung.ausFen(`${k} 0 1`);
    st.wA[st.wp] = s.hA; st.wB[st.wp] = s.hB; st.wp++;
  }
  if (!sucher) sucher = new Sucher();
  const stufe = STUFEN[staerke] || STUFEN.mittel;
  sucher.vorbereiten(st, stufe.zeit);
  const { zug: m } = sucher.denke(stufe.tiefe, zufall, stufe.rauschen);
  sucher.st = null;
  return zugObjekt(m || legal[0]);
}

// Für Tests
export const _intern = { Stellung, Sucher, perft: (fen, tiefe) => Stellung.ausFen(fen).perft(tiefe), uciVon };
