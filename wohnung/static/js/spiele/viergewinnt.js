// Vier gewinnt: 7 Spalten × 6 Reihen, mit Computergegner (Negamax mit Alpha-Beta und Hashtabelle).
import { zufallsQuelle, jetzt, zobristTabelle, waehle, MATT } from './gemeinsam.js';

export const info = {
  id: 'viergewinnt',
  titel: 'Vier gewinnt',
  kurz: 'Chips einwerfen – wer zuerst vier in einer Reihe hat, gewinnt.',
  sitze: [{ name: 'Safran' }, { name: 'Rost' }],
  wuerfel: false,
  regeln: [
    'Abwechselnd wirft jede Seite einen Chip in eine der sieben Spalten; er fällt ganz nach unten. Safran beginnt.',
    'Wer zuerst vier eigene Chips waagerecht, senkrecht oder schräg in einer Reihe hat, gewinnt.',
    'Ist das Gitter voll, ohne dass jemand vier in einer Reihe hat, endet das Spiel unentschieden.',
  ],
};

const NAMEN = ['Safran', 'Rost'];
export const SPALTEN = 7, ZEILEN = 6;
const REIHENFOLGE = [3, 2, 4, 1, 5, 0, 6];

// Alle Viererfenster (Indizes: Zeile * 7 + Spalte, Zeile 0 = unten)
export const FENSTER = [];
for (let r = 0; r < ZEILEN; r++) {
  for (let c = 0; c < SPALTEN; c++) {
    const richtungen = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (const [dr, dc] of richtungen) {
      const er = r + 3 * dr, ec = c + 3 * dc;
      if (er < 0 || er >= ZEILEN || ec < 0 || ec >= SPALTEN) continue;
      FENSTER.push([0, 1, 2, 3].map((k) => (r + k * dr) * SPALTEN + c + k * dc));
    }
  }
}
const FENSTER_VON = Array.from({ length: SPALTEN * ZEILEN }, (_, i) => FENSTER.filter((f) => f.includes(i)));

const lesen = (t) => Int8Array.from(t, (c) => (c === 'a' ? 1 : c === 'b' ? 2 : 0));
const schreiben = (b) => Array.from(b, (p) => '.ab'[p]).join('');

function hoehe(b, c) {
  let r = 0;
  while (r < ZEILEN && b[r * SPALTEN + c]) r++;
  return r;
}

function vierBei(b, i) {
  const f = b[i];
  for (const w of FENSTER_VON[i]) if (b[w[0]] === f && b[w[1]] === f && b[w[2]] === f && b[w[3]] === f) return w;
  return null;
}

// ------------------------------------------------------------------ Spiel-Schnittstelle
export function neu() {
  return { brett: '.'.repeat(SPALTEN * ZEILEN), amZug: 0, zuege: [], letzter: null };
}

export const amZug = (z) => z.amZug;

export function zuege(z) {
  const b = lesen(z.brett);
  const out = [];
  for (let c = 0; c < SPALTEN; c++) if (hoehe(b, c) < ZEILEN) out.push({ id: `s${c}`, pfad: [`s${c}`], spalte: c });
  return out;
}

export function ziehe(z, eingabe) {
  const b = lesen(z.brett);
  const c = Number(String(eingabe.id).slice(1));
  const r = hoehe(b, c);
  if (!(c >= 0 && c < SPALTEN) || r >= ZEILEN) throw new Error('Unzulässiger Zug');
  b[r * SPALTEN + c] = z.amZug + 1;
  return {
    brett: schreiben(b),
    amZug: z.amZug ^ 1,
    zuege: [...(z.zuege || []), `${'ABCDEFG'[c]}${r + 1}`],
    letzter: { spalte: c, zeile: r, seite: z.amZug },
  };
}

export function ergebnis(z) {
  const b = lesen(z.brett);
  for (const w of FENSTER) {
    const f = b[w[0]];
    if (f && b[w[1]] === f && b[w[2]] === f && b[w[3]] === f) {
      return { sieger: f - 1, text: `${NAMEN[f - 1]} hat vier in einer Reihe!`, linie: w.map((i) => ({ spalte: i % SPALTEN, zeile: Math.floor(i / SPALTEN) })) };
    }
  }
  if (!b.includes(0)) return { sieger: null, text: 'Das Gitter ist voll – unentschieden.' };
  return null;
}

export const statusText = (z) => `${NAMEN[z.amZug]} wirft ein`;

/** Brett als Liste von 42 Werten (0 leer, 1 Safran, 2 Rost), Index = Zeile * 7 + Spalte, Zeile 0 unten. */
export const brett = (z) => Array.from(lesen(z.brett));

// ------------------------------------------------------------------ Computergegner
const Z = zobristTabelle(2 * 42 + 1, 0x4444);
const TT_GROESSE = 1 << 20, TT_MASKE = TT_GROESSE - 1;
const PUNKTE = [0, 1, 6, 40];

/** Bewertung aus Sicht von Spieler `ich` (1 oder 2). */
function bewerte(b, ich) {
  const du = 3 - ich;
  let w = 0;
  for (const f of FENSTER) {
    let a = 0, c = 0;
    for (let k = 0; k < 4; k++) { const p = b[f[k]]; if (p === ich) a++; else if (p === du) c++; }
    if (a && !c) w += PUNKTE[a];
    else if (c && !a) w -= PUNKTE[c];
  }
  for (let r = 0; r < ZEILEN; r++) { const p = b[r * SPALTEN + 3]; if (p === ich) w += 3; else if (p === du) w -= 3; }
  return w;
}

class Sucher {
  constructor(zeit) {
    this.frist = jetzt() + zeit;
    this.knoten = 0;
    this.abbruch = false;
    this.ttA = new Int32Array(TT_GROESSE); this.ttB = new Int32Array(TT_GROESSE);
    this.ttWert = new Int16Array(TT_GROESSE); this.ttTiefe = new Int8Array(TT_GROESSE);
    this.ttArt = new Int8Array(TT_GROESSE); this.ttZug = new Int8Array(TT_GROESSE);
  }

  suche(b, h, ich, hA, hB, tiefe, alpha, beta, ply, belegt) {
    if ((++this.knoten & 4095) === 0 && jetzt() > this.frist) this.abbruch = true;
    if (this.abbruch) return 0;
    if (belegt === SPALTEN * ZEILEN) return 0;
    const du = 3 - ich;
    // Sofortiger Sieg?
    for (let c = 0; c < SPALTEN; c++) {
      if (h[c] >= ZEILEN) continue;
      const i = h[c] * SPALTEN + c;
      b[i] = ich;
      const gewonnen = vierBei(b, i);
      b[i] = 0;
      if (gewonnen) return MATT - ply;
    }
    if (tiefe <= 0) return bewerte(b, ich);
    // Muss eine gegnerische Drohung blockiert werden?
    let zwang = -1, zwangAnzahl = 0;
    for (let c = 0; c < SPALTEN; c++) {
      if (h[c] >= ZEILEN) continue;
      const i = h[c] * SPALTEN + c;
      b[i] = du;
      if (vierBei(b, i)) { zwang = c; zwangAnzahl++; }
      b[i] = 0;
    }
    if (zwangAnzahl > 1) return -MATT + ply + 1;   // zwei Drohungen: verloren
    const idx = hA & TT_MASKE;
    let ttZug = -1;
    if (this.ttArt[idx] && this.ttA[idx] === hA && this.ttB[idx] === hB) {
      ttZug = this.ttZug[idx];
      if (this.ttTiefe[idx] >= tiefe) {
        const w = this.ttWert[idx], art = this.ttArt[idx];
        if (art === 1 || (art === 2 && w >= beta) || (art === 3 && w <= alpha)) return w;
      }
    }
    const alphaAnfang = alpha;
    let beste = -MATT * 2, besterZug = -1;
    const kandidaten = zwang >= 0 ? [zwang] : ttZug >= 0 ? [ttZug, ...REIHENFOLGE.filter((c) => c !== ttZug)] : REIHENFOLGE;
    for (const c of kandidaten) {
      if (h[c] >= ZEILEN) continue;
      const i = h[c] * SPALTEN + c;
      const k = (ich - 1) * 42 + i;
      b[i] = ich; h[c]++;
      // Über dem eigenen Chip darf der Gegner nicht sofort gewinnen – das prüft die nächste Ebene
      const w = -this.suche(b, h, du, hA ^ Z.a[k] ^ Z.a[84], hB ^ Z.b[k] ^ Z.b[84], tiefe - 1, -beta, -alpha, ply + 1, belegt + 1);
      b[i] = 0; h[c]--;
      if (this.abbruch) return 0;
      if (w > beste) { beste = w; besterZug = c; }
      if (w > alpha) alpha = w;
      if (alpha >= beta) break;
    }
    this.ttA[idx] = hA; this.ttB[idx] = hB; this.ttWert[idx] = beste; this.ttTiefe[idx] = tiefe;
    this.ttArt[idx] = beste >= beta ? 2 : beste > alphaAnfang ? 1 : 3;
    this.ttZug[idx] = besterZug;
    return beste;
  }
}

const STUFEN = {
  leicht: { tiefe: 2, zeit: 300, rauschen: 25, zufallsZug: 0.3 },
  mittel: { tiefe: 6, zeit: 700, rauschen: 4, zufallsZug: 0 },
  schwer: { tiefe: 42, zeit: 1600, rauschen: 0, zufallsZug: 0 },
};

function denke(z, stufe, zufall) {
  const b = lesen(z.brett);
  const ich = z.amZug + 1;
  const h = Int8Array.from({ length: SPALTEN }, (_, c) => hoehe(b, c));
  let hA = 0, hB = 0, belegt = 0;
  for (let i = 0; i < 42; i++) if (b[i]) { const k = (b[i] - 1) * 42 + i; hA ^= Z.a[k]; hB ^= Z.b[k]; belegt++; }
  if (ich === 2) { hA ^= Z.a[84]; hB ^= Z.b[84]; }
  const moeglich = REIHENFOLGE.filter((c) => h[c] < ZEILEN);
  const s = new Sucher(stufe.zeit);
  let reihenfolge = moeglich.slice(), bester = moeglich[0], erreicht = 0, werte = [];
  for (let tiefe = 1; tiefe <= stufe.tiefe && tiefe <= 42 - belegt; tiefe++) {
    const bewertet = [];
    let alpha = -MATT * 2;
    for (const c of reihenfolge) {
      const i = h[c] * SPALTEN + c;
      b[i] = ich;
      let w;
      if (vierBei(b, i)) w = MATT;
      else {
        h[c]++;
        const k = (ich - 1) * 42 + i;
        w = -s.suche(b, h, 3 - ich, hA ^ Z.a[k] ^ Z.a[84], hB ^ Z.b[k] ^ Z.b[84], tiefe - 1, -MATT * 2, stufe.rauschen ? MATT * 2 : -alpha, 1, belegt + 1);
        h[c]--;
      }
      b[i] = 0;
      if (s.abbruch) break;
      if (w > alpha) alpha = w;
      bewertet.push([c, w + (stufe.rauschen && Math.abs(w) < MATT - 100 ? Math.round((zufall() * 2 - 1) * stufe.rauschen) : 0)]);
    }
    if (bewertet.length === reihenfolge.length) {
      bewertet.sort((x, y) => y[1] - x[1]);
      bester = bewertet[0][0];
      werte = bewertet;
      erreicht = tiefe;
      reihenfolge = bewertet.map((x) => x[0]);
      if (Math.abs(bewertet[0][1]) > MATT - 100) break;
    }
    if (s.abbruch) break;
  }
  return { bester, tiefe: erreicht, werte, knoten: s.knoten };
}

export function kiZug(z, staerke = 'mittel', zufall = zufallsQuelle()) {
  const alle = zuege(z);
  if (!alle.length) return null;
  const stufe = STUFEN[staerke] || STUFEN.mittel;
  const { bester, werte } = denke(z, stufe, zufall);
  // Die leichte Stufe wirft manchmal einfach irgendwo ein – aber nie an einem sofortigen Sieg vorbei
  if (stufe.zufallsZug && zufall() < stufe.zufallsZug && !(werte[0] && werte[0][1] > MATT - 100)) {
    return waehle(alle, zufall);
  }
  return alle.find((m) => m.spalte === bester);
}

export const _intern = { denke, FENSTER };
