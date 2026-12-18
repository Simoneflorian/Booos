// Dame auf dem 8×8-Brett nach den in Deutschland verbreiteten Regeln, mit Computergegner.
// Regelstand (Quellen widersprechen sich, siehe README): Schlagzwang, Schlagfolge frei wählbar,
// begonnene Schlagserie muss zu Ende gezogen werden, fliegende Damen, einfache Steine schlagen
// standardmäßig nur vorwärts (abschaltbar), Umwandlung erst am Ende des Zuges.
import { zufallsQuelle, jetzt, zobristTabelle, MATT } from './gemeinsam.js';

export const info = {
  id: 'dame',
  titel: 'Dame',
  kurz: 'Diagonal ziehen, überspringen, zur Dame werden. Mit Schlagzwang und fliegenden Damen.',
  sitze: [{ name: 'Hell' }, { name: 'Dunkel' }],
  wuerfel: false,
  optionen: [
    { id: 'rueckwaerts', text: 'Einfache Steine dürfen auch rückwärts schlagen', standard: false },
  ],
  regeln: [
    'Gespielt wird auf den dunklen Feldern. Hell beginnt. Einfache Steine ziehen ein Feld schräg vorwärts.',
    'Schlagzwang: Kann man schlagen, muss man. Gibt es mehrere Möglichkeiten, darfst du frei wählen – eine begonnene Schlagserie wird aber zu Ende gezogen.',
    'Endet der Zug eines einfachen Steins auf der gegnerischen Grundreihe, wird er zur Dame. Damen ziehen und schlagen beliebig weit schräg („fliegende Dame“).',
    'Wer keinen Zug mehr hat oder keine Steine mehr, verliert. Hausregel für das Remis: dreifache Stellungswiederholung oder 50 Halbzüge, in denen nur Damen gezogen und nichts geschlagen wurde.',
    'Ob einfache Steine rückwärts schlagen dürfen, regeln Spielesammlungen unterschiedlich – deshalb ist es oben einstellbar.',
  ],
};

const NAMEN = ['Hell', 'Dunkel'];
const LINIEN = 'abcdefgh';
// Richtungen: 0 = hoch-links, 1 = hoch-rechts, 2 = runter-links, 3 = runter-rechts
const DR = [-1, -1, 1, 1], DC = [-1, 1, -1, 1];
const NACHBAR = new Int8Array(64 * 4).fill(-1);
for (let i = 0; i < 64; i++) {
  for (let d = 0; d < 4; d++) {
    const r = (i >> 3) + DR[d], c = (i & 7) + DC[d];
    if (r >= 0 && r < 8 && c >= 0 && c < 8) NACHBAR[i * 4 + d] = r * 8 + c;
  }
}
const ZEICHEN = { '.': 0, w: 1, W: 2, s: -1, S: -2 };
const AUS_WERT = { 0: '.', 1: 'w', 2: 'W', '-1': 's', '-2': 'S' };
export const feldName = (i) => LINIEN[i & 7] + (8 - (i >> 3));
const istDunkel = (i) => (((i >> 3) + (i & 7)) & 1) === 1;

function brettLesen(text) {
  const b = new Int8Array(64);
  for (let i = 0; i < 64; i++) b[i] = ZEICHEN[text[i]] || 0;
  return b;
}
const brettText = (b) => Array.from(b, (p) => AUS_WERT[p]).join('');

/** Alle erlaubten Züge der Seite (0 = hell, zieht nach oben). Schläge haben Vorrang. */
function erzeuge(b, seite, rueckwaerts) {
  const vz = seite === 0 ? 1 : -1;
  const schlaege = [];
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (p * vz <= 0) continue;
    b[i] = 0;
    sammle(b, i, Math.abs(p) === 2, vz, rueckwaerts, [i], [], schlaege);
    b[i] = p;
  }
  const letzte = seite === 0 ? 0 : 7;
  if (schlaege.length) {
    for (const m of schlaege) m.befoerdert = Math.abs(b[m.pfad[0]]) === 1 && (m.pfad[m.pfad.length - 1] >> 3) === letzte;
    return schlaege;
  }
  const zuege = [];
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (p * vz <= 0) continue;
    if (Math.abs(p) === 1) {
      for (let d = seite === 0 ? 0 : 2, e = d + 2; d < e; d++) {
        const n = NACHBAR[i * 4 + d];
        if (n >= 0 && b[n] === 0) zuege.push({ pfad: [i, n], geschlagen: [], befoerdert: (n >> 3) === letzte });
      }
    } else {
      for (let d = 0; d < 4; d++) {
        for (let n = NACHBAR[i * 4 + d]; n >= 0 && b[n] === 0; n = NACHBAR[n * 4 + d]) {
          zuege.push({ pfad: [i, n], geschlagen: [], befoerdert: false });
        }
      }
    }
  }
  return zuege;
}

function sammle(b, pos, dame, vz, rueckwaerts, pfad, geschlagen, out) {
  let weiter = false;
  for (let d = 0; d < 4; d++) {
    if (!dame) {
      const vorwaerts = vz === 1 ? d < 2 : d >= 2;
      if (!vorwaerts && !rueckwaerts) continue;
      const ueber = NACHBAR[pos * 4 + d];
      if (ueber < 0 || b[ueber] * vz >= 0 || geschlagen.includes(ueber)) continue;
      const land = NACHBAR[ueber * 4 + d];
      if (land < 0 || b[land] !== 0) continue;
      weiter = true;
      pfad.push(land); geschlagen.push(ueber);
      sammle(b, land, false, vz, rueckwaerts, pfad, geschlagen, out);
      pfad.pop(); geschlagen.pop();
    } else {
      let q = NACHBAR[pos * 4 + d];
      while (q >= 0 && b[q] === 0) q = NACHBAR[q * 4 + d];
      if (q < 0 || b[q] * vz > 0 || geschlagen.includes(q)) continue;
      for (let land = NACHBAR[q * 4 + d]; land >= 0 && b[land] === 0; land = NACHBAR[land * 4 + d]) {
        weiter = true;
        pfad.push(land); geschlagen.push(q);
        sammle(b, land, true, vz, rueckwaerts, pfad, geschlagen, out);
        pfad.pop(); geschlagen.pop();
      }
    }
  }
  if (!weiter && geschlagen.length) out.push({ pfad: pfad.slice(), geschlagen: geschlagen.slice(), befoerdert: false });
}

function mache(b, m) {
  const von = m.pfad[0], nach = m.pfad[m.pfad.length - 1];
  const p = b[von];
  m.alt = p;
  m.weg = m.geschlagen.map((g) => b[g]);
  b[von] = 0;
  for (const g of m.geschlagen) b[g] = 0;
  b[nach] = m.befoerdert ? 2 * Math.sign(p) : p;
}

function nimmZurueck(b, m) {
  const von = m.pfad[0], nach = m.pfad[m.pfad.length - 1];
  b[nach] = 0;
  m.geschlagen.forEach((g, k) => { b[g] = m.weg[k]; });
  b[von] = m.alt;
}

const zugId = (m) => m.pfad.map(feldName).join('-');
const notation = (m) => m.pfad.map(feldName).join(m.geschlagen.length ? ':' : '-') + (m.befoerdert ? ' D' : '');

function zugObjekt(m) {
  return {
    id: zugId(m),
    pfad: m.pfad.map(feldName),
    geschlagen: m.geschlagen.map(feldName),
    befoerdert: m.befoerdert,
    schlag: m.geschlagen.length > 0,
  };
}

// ------------------------------------------------------------------ Spiel-Schnittstelle
export function neu(optionen = {}) {
  let text = '';
  for (let i = 0; i < 64; i++) text += !istDunkel(i) ? '.' : (i >> 3) <= 2 ? 's' : (i >> 3) >= 5 ? 'w' : '.';
  return { brett: text, amZug: 0, optionen: { rueckwaerts: Boolean(optionen.rueckwaerts) }, ohneFortschritt: 0, verlauf: [text + 0], zuege: [], letzter: null };
}

export const amZug = (z) => z.amZug;

export function zuege(z) {
  return erzeuge(brettLesen(z.brett), z.amZug, z.optionen?.rueckwaerts).map(zugObjekt);
}

export function ziehe(z, eingabe) {
  const b = brettLesen(z.brett);
  const m = erzeuge(b, z.amZug, z.optionen?.rueckwaerts).find((x) => zugId(x) === eingabe.id);
  if (!m) throw new Error('Unzulässiger Zug');
  const steinZug = Math.abs(b[m.pfad[0]]) === 1;
  mache(b, m);
  const text = brettText(b);
  const fortschritt = steinZug || m.geschlagen.length > 0;
  const amZugNeu = z.amZug ^ 1;
  return {
    brett: text,
    amZug: amZugNeu,
    optionen: z.optionen,
    ohneFortschritt: fortschritt ? 0 : (z.ohneFortschritt || 0) + 1,
    verlauf: fortschritt ? [text + amZugNeu] : [...(z.verlauf || []), text + amZugNeu],
    zuege: [...(z.zuege || []), notation(m)],
    letzter: zugObjekt(m),
  };
}

export function ergebnis(z) {
  const b = brettLesen(z.brett);
  const vz = z.amZug === 0 ? 1 : -1;
  const hatSteine = b.some((p) => p * vz > 0);
  if (!hatSteine) return { sieger: z.amZug ^ 1, text: `${NAMEN[z.amZug ^ 1]} gewinnt – ${NAMEN[z.amZug]} hat keine Steine mehr.` };
  if (!erzeuge(b, z.amZug, z.optionen?.rueckwaerts).length) {
    return { sieger: z.amZug ^ 1, text: `${NAMEN[z.amZug ^ 1]} gewinnt – ${NAMEN[z.amZug]} kann nicht mehr ziehen.` };
  }
  const v = z.verlauf || [];
  const k = v[v.length - 1];
  if (k && v.filter((x) => x === k).length >= 3) return { sieger: null, text: 'Remis durch dreifache Stellungswiederholung.' };
  if ((z.ohneFortschritt || 0) >= 50) return { sieger: null, text: 'Remis: 50 Halbzüge nur mit Damen und ohne Schlag.' };
  return null;
}

export function statusText(z) {
  const zw = zuege(z);
  return `${NAMEN[z.amZug]} ist am Zug${zw.length && zw[0].schlag ? ' – Schlagzwang!' : ''}`;
}

/** Brett als Liste von 64 Zeichen ('.', 'w', 'W', 's', 'S'), Index 0 = a8. */
export const brett = (z) => z.brett.split('');

// ------------------------------------------------------------------ Computergegner
const Z = zobristTabelle(4 * 64 + 1, 0xDA3E);
const Z_IDX = { 1: 0, 2: 1, '-1': 2, '-2': 3 };
const VORRUECKEN = [0, 3, 6, 10, 15, 22, 30, 0];

function hashVon(b, seite) {
  let a = 0, h = 0;
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (p) { const k = Z_IDX[p] * 64 + i; a ^= Z.a[k]; h ^= Z.b[k]; }
  }
  if (seite) { a ^= Z.a[256]; h ^= Z.b[256]; }
  return [a, h];
}

/** Bewertung aus Sicht von Hell. */
function bewerte(b) {
  let w = 0, hell = 0, dunkel = 0, hellDamen = 0, dunkelDamen = 0;
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (!p) continue;
    const r = i >> 3, c = i & 7;
    const mitte = c >= 2 && c <= 5 && r >= 2 && r <= 5 ? 4 : 0;
    if (p === 1) { w += 100 + VORRUECKEN[7 - r] + mitte + (r === 7 ? 8 : 0); hell++; }
    else if (p === -1) { w -= 100 + VORRUECKEN[r] + mitte + (r === 0 ? 8 : 0); dunkel++; }
    else if (p === 2) { w += 330; hell++; hellDamen++; }
    else { w -= 330; dunkel++; dunkelDamen++; }
  }
  // Wer vorne liegt, tauscht gern ab
  const gesamt = hell + dunkel;
  if (gesamt) w += Math.round((w > 0 ? 1 : -1) * Math.min(Math.abs(w), 300) * (24 - gesamt) / 48);
  return w;
}

const TT_GROESSE = 1 << 18, TT_MASKE = TT_GROESSE - 1;

class Sucher {
  constructor(b, seite, rueckwaerts, verlauf, zeit) {
    this.b = b;
    this.seite = seite;
    this.rueckwaerts = rueckwaerts;
    this.frist = jetzt() + zeit;
    this.knoten = 0;
    this.abbruch = false;
    this.ttA = new Int32Array(TT_GROESSE); this.ttB = new Int32Array(TT_GROESSE);
    this.ttWert = new Int32Array(TT_GROESSE); this.ttTiefe = new Int8Array(TT_GROESSE); this.ttArt = new Int8Array(TT_GROESSE);
    this.ttZug = new Array(TT_GROESSE);
    this.pfad = verlauf.slice();   // Hashes der früheren Stellungen (seit dem letzten Fortschritt)
  }

  suche(tiefe, alpha, beta, ply, ohneFortschritt) {
    if ((++this.knoten & 511) === 0 && jetzt() > this.frist) this.abbruch = true;
    if (this.abbruch) return 0;
    const [hA, hB] = hashVon(this.b, this.seite);
    if (ply) {
      if (ohneFortschritt >= 50) return 0;
      for (let i = this.pfad.length - 2; i >= Math.max(0, this.pfad.length - ohneFortschritt); i -= 2) {
        if (this.pfad[i][0] === hA && this.pfad[i][1] === hB) return 0;
      }
    }
    const zuege = erzeuge(this.b, this.seite, this.rueckwaerts);
    if (!zuege.length) return -MATT + ply;
    const schlag = zuege[0].geschlagen.length > 0;
    const vz = this.seite === 0 ? 1 : -1;
    if ((tiefe <= 0 && !schlag) || ply >= 64) return vz * bewerte(this.b);
    const idx = hA & TT_MASKE;
    let ttZug = null;
    if (this.ttArt[idx] && this.ttA[idx] === hA && this.ttB[idx] === hB) {
      ttZug = this.ttZug[idx];
      if (this.ttTiefe[idx] >= tiefe && ply) {
        const w = this.ttWert[idx], art = this.ttArt[idx];
        if (art === 1 || (art === 2 && w >= beta) || (art === 3 && w <= alpha)) return w;
      }
    }
    zuege.sort((x, y) => (zugId(y) === ttZug ? 1000 : 0) - (zugId(x) === ttZug ? 1000 : 0)
      || y.geschlagen.length - x.geschlagen.length || Number(y.befoerdert) - Number(x.befoerdert));
    const alphaAnfang = alpha;
    let beste = -MATT * 2, besterZug = null;
    this.pfad.push([hA, hB]);
    for (const m of zuege) {
      const fortschritt = m.geschlagen.length > 0 || Math.abs(this.b[m.pfad[0]]) === 1;
      mache(this.b, m);
      this.seite ^= 1;
      const w = -this.suche(tiefe - 1, -beta, -alpha, ply + 1, fortschritt ? 0 : ohneFortschritt + 1);
      this.seite ^= 1;
      nimmZurueck(this.b, m);
      if (this.abbruch) { this.pfad.pop(); return 0; }
      if (w > beste) { beste = w; besterZug = m; }
      if (w > alpha) alpha = w;
      if (alpha >= beta) break;
    }
    this.pfad.pop();
    this.ttA[idx] = hA; this.ttB[idx] = hB; this.ttWert[idx] = beste; this.ttTiefe[idx] = Math.max(0, tiefe);
    this.ttArt[idx] = beste >= beta ? 2 : beste > alphaAnfang ? 1 : 3;
    this.ttZug[idx] = besterZug ? zugId(besterZug) : null;
    return beste;
  }
}

const STUFEN = {
  leicht: { tiefe: 2, zeit: 300, rauschen: 45 },
  mittel: { tiefe: 6, zeit: 800, rauschen: 6 },
  schwer: { tiefe: 30, zeit: 2000, rauschen: 0 },
};

export function kiZug(z, staerke = 'mittel', zufall = zufallsQuelle()) {
  const b = brettLesen(z.brett);
  const alle = erzeuge(b, z.amZug, z.optionen?.rueckwaerts);
  if (!alle.length) return null;
  if (alle.length === 1) return zugObjekt(alle[0]);
  return zugObjekt(denke(z, b, alle, STUFEN[staerke] || STUFEN.mittel, zufall).bester);
}

function denke(z, b, alle, stufe, zufall) {
  let erreicht = 0;
  const verlauf = (z.verlauf || []).slice(0, -1).map((k) => hashVon(brettLesen(k.slice(0, 64)), Number(k[64])));
  const s = new Sucher(b, z.amZug, z.optionen?.rueckwaerts, verlauf, stufe.zeit);
  let reihenfolge = alle.slice();
  let bester = alle[0];
  for (let tiefe = 1; tiefe <= stufe.tiefe; tiefe++) {
    const bewertet = [];
    let alpha = -MATT * 2;
    for (const m of reihenfolge) {
      const fortschritt = m.geschlagen.length > 0 || Math.abs(b[m.pfad[0]]) === 1;
      mache(b, m);
      s.seite ^= 1;
      // Mit Zufall braucht jeder Zug einen echten Wert, sonst reicht ein Alpha-Beta-Fenster
      const w = -s.suche(tiefe - 1, -MATT * 2, stufe.rauschen ? MATT * 2 : -alpha, 1, fortschritt ? 0 : (z.ohneFortschritt || 0) + 1);
      if (w > alpha) alpha = w;
      s.seite ^= 1;
      nimmZurueck(b, m);
      if (s.abbruch) break;
      bewertet.push([m, w + (stufe.rauschen ? Math.round((zufall() * 2 - 1) * stufe.rauschen) : 0)]);
    }
    if (bewertet.length === reihenfolge.length) {
      bewertet.sort((x, y) => y[1] - x[1]);
      bester = bewertet[0][0];
      erreicht = tiefe;
      reihenfolge = bewertet.map((x) => x[0]);
      if (Math.abs(bewertet[0][1]) > MATT - 1000) break;
    } else if (bewertet.length) {
      // abgebrochene Runde: nur übernehmen, wenn der bisher beste Zug (zuerst gerechnet) überboten wurde
      const top = bewertet.reduce((x, y) => (y[1] > x[1] ? y : x));
      if (top[0] !== reihenfolge[0] && top[1] > bewertet[0][1]) bester = top[0];
    }
    if (s.abbruch) break;
  }
  return { bester, tiefe: erreicht, knoten: s.knoten };
}

export const _intern = {
  erzeuge, brettLesen, brettText, bewerte,
  denke: (z, stufe) => { const b = brettLesen(z.brett); return denke(z, b, erzeuge(b, z.amZug, z.optionen?.rueckwaerts), stufe, Math.random); },
};
