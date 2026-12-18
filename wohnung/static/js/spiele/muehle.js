// Mühle (Neunermühle) mit Setz-, Zieh- und Springphase und Computergegner.
// Punkte: drei Ringe (außen, mitte, innen) mit je 8 Punkten, im Uhrzeigersinn ab der linken oberen Ecke.
import { zufallsQuelle, jetzt, zobristTabelle, MATT } from './gemeinsam.js';

export const info = {
  id: 'muehle',
  titel: 'Mühle',
  kurz: 'Neun Steine setzen, ziehen, springen – drei in einer Reihe nehmen einen Stein.',
  sitze: [{ name: 'Hell' }, { name: 'Dunkel' }],
  wuerfel: false,
  regeln: [
    'Jede Seite hat neun Steine. Erst werden abwechselnd alle Steine gesetzt, dann zieht man sie entlang der Linien auf ein freies Nachbarfeld. Hell beginnt.',
    'Drei eigene Steine auf einer Linie sind eine Mühle: Dann nimmst du einen gegnerischen Stein vom Brett – aber keinen aus einer geschlossenen Mühle, außer es gibt keinen anderen. Auch wer zwei Mühlen auf einmal schließt, nimmt nur einen Stein.',
    'Wer nur noch drei Steine hat, darf springen: auf jedes freie Feld.',
    'Verloren hat, wer weniger als drei Steine hat oder nicht mehr ziehen kann.',
    'Hausregel für das Remis: dreifache Stellungswiederholung oder 50 Halbzüge ohne Mühle, sobald beide fertig gesetzt haben.',
  ],
};

const NAMEN = ['Hell', 'Dunkel'];
// Koordinaten auf dem 7×7-Raster (x nach rechts, y nach unten)
export const PUNKTE = [];
for (let r = 0; r < 3; r++) {
  const o = r, e = 6 - r;
  PUNKTE.push([o, o], [3, o], [e, o], [e, 3], [e, e], [3, e], [o, e], [o, 3]);
}
export const punktName = (i) => 'abcdefg'[PUNKTE[i][0]] + (7 - PUNKTE[i][1]);
const punktNr = (name) => PUNKTE.findIndex((_, i) => punktName(i) === name);

export const NACHBARN = PUNKTE.map((_, i) => {
  const r = Math.floor(i / 8), k = i % 8;
  const n = [r * 8 + (k + 1) % 8, r * 8 + (k + 7) % 8];
  if (k % 2 === 1) { if (r > 0) n.push(i - 8); if (r < 2) n.push(i + 8); }
  return n;
});

export const MUEHLEN = [];
for (let r = 0; r < 3; r++) {
  for (const k of [0, 2, 4, 6]) MUEHLEN.push([r * 8 + k, r * 8 + k + 1, r * 8 + (k + 2) % 8]);
}
for (const k of [1, 3, 5, 7]) MUEHLEN.push([k, 8 + k, 16 + k]);
const MUEHLEN_VON = PUNKTE.map((_, i) => MUEHLEN.filter((m) => m.includes(i)));

const lesen = (text) => Int8Array.from(text, (c) => (c === 'w' ? 1 : c === 's' ? 2 : 0));
const text = (b) => Array.from(b, (p) => '.ws'[p]).join('');

function inMuehle(b, i) {
  const f = b[i];
  return f !== 0 && MUEHLEN_VON[i].some((m) => b[m[0]] === f && b[m[1]] === f && b[m[2]] === f);
}

function anzahl(b, f) { let n = 0; for (let i = 0; i < 24; i++) if (b[i] === f) n++; return n; }

/** Erlaubte Züge: {art, von, nach, nimm} (von/nimm = -1, wenn nicht zutreffend). */
function erzeuge(b, seite, setzen) {
  const ich = seite + 1, du = 2 - seite;
  const ziele = [];   // [von, nach]
  if (setzen[seite] > 0) {
    for (let i = 0; i < 24; i++) if (!b[i]) ziele.push([-1, i]);
  } else {
    const springen = anzahl(b, ich) === 3;
    for (let i = 0; i < 24; i++) {
      if (b[i] !== ich) continue;
      if (springen) { for (let j = 0; j < 24; j++) if (!b[j]) ziele.push([i, j]); }
      else for (const j of NACHBARN[i]) if (!b[j]) ziele.push([i, j]);
    }
  }
  const zuege = [];
  let opfer = null;
  for (const [von, nach] of ziele) {
    if (von >= 0) b[von] = 0;
    b[nach] = ich;
    const muehle = MUEHLEN_VON[nach].some((m) => b[m[0]] === ich && b[m[1]] === ich && b[m[2]] === ich);
    b[nach] = 0;
    if (von >= 0) b[von] = ich;
    if (!muehle) { zuege.push({ von, nach, nimm: -1 }); continue; }
    if (!opfer) {
      const gegner = [];
      for (let i = 0; i < 24; i++) if (b[i] === du) gegner.push(i);
      const frei = gegner.filter((i) => !inMuehle(b, i));
      opfer = frei.length ? frei : gegner;
    }
    if (!opfer.length) zuege.push({ von, nach, nimm: -1 });
    for (const o of opfer) zuege.push({ von, nach, nimm: o });
  }
  return zuege;
}

function mache(b, m, seite, setzen) {
  if (m.von >= 0) b[m.von] = 0; else setzen[seite]--;
  b[m.nach] = seite + 1;
  if (m.nimm >= 0) b[m.nimm] = 0;
}
function nimmZurueck(b, m, seite, setzen) {
  if (m.nimm >= 0) b[m.nimm] = 2 - seite;
  b[m.nach] = 0;
  if (m.von >= 0) b[m.von] = seite + 1; else setzen[seite]++;
}

function zugObjekt(m, b, seite) {
  const springen = m.von >= 0 && !NACHBARN[m.von].includes(m.nach);
  const pfad = [m.von, m.nach, m.nimm].filter((x) => x >= 0).map(punktName);
  return {
    id: (m.von < 0 ? '+' : '') + pfad.join('-'),
    pfad,
    art: m.von < 0 ? 'setzen' : springen ? 'springen' : 'ziehen',
    von: m.von >= 0 ? punktName(m.von) : null,
    nach: punktName(m.nach),
    nimm: m.nimm >= 0 ? punktName(m.nimm) : null,
    schlag: m.nimm >= 0,
    seite,
  };
}
function notation(o) {
  const teil = o.art === 'setzen' ? o.nach : `${o.von}-${o.nach}`;
  return o.nimm ? `${teil} ×${o.nimm}` : teil;
}

// ------------------------------------------------------------------ Spiel-Schnittstelle
export function neu() {
  const leer = '.'.repeat(24);
  return { brett: leer, amZug: 0, setzen: [9, 9], ohneMuehle: 0, verlauf: [leer + '0'], zuege: [], letzter: null };
}

export const amZug = (z) => z.amZug;

export function zuege(z) {
  const b = lesen(z.brett);
  return erzeuge(b, z.amZug, z.setzen.slice()).map((m) => zugObjekt(m, b, z.amZug));
}

export function ziehe(z, eingabe) {
  const b = lesen(z.brett);
  const setzen = z.setzen.slice();
  const m = erzeuge(b, z.amZug, setzen).find((x) => zugObjekt(x, b, z.amZug).id === eingabe.id);
  if (!m) throw new Error('Unzulässiger Zug');
  const objekt = zugObjekt(m, b, z.amZug);
  mache(b, m, z.amZug, setzen);
  const neuText = text(b);
  const zugphase = setzen[0] === 0 && setzen[1] === 0;
  const amZugNeu = z.amZug ^ 1;
  const schluessel = neuText + amZugNeu;
  return {
    brett: neuText,
    amZug: amZugNeu,
    setzen,
    ohneMuehle: zugphase && m.nimm < 0 ? (z.ohneMuehle || 0) + 1 : 0,
    verlauf: !zugphase || m.nimm >= 0 ? [schluessel] : [...(z.verlauf || []), schluessel],
    zuege: [...(z.zuege || []), notation(objekt)],
    letzter: objekt,
  };
}

export function ergebnis(z) {
  const b = lesen(z.brett);
  const seite = z.amZug, ich = seite + 1;
  if (anzahl(b, ich) + z.setzen[seite] < 3) return { sieger: seite ^ 1, text: `${NAMEN[seite ^ 1]} gewinnt – ${NAMEN[seite]} hat nur noch zwei Steine.` };
  if (!erzeuge(b, seite, z.setzen.slice()).length) return { sieger: seite ^ 1, text: `${NAMEN[seite ^ 1]} gewinnt – ${NAMEN[seite]} ist eingesperrt.` };
  const v = z.verlauf || [];
  const k = v[v.length - 1];
  if (k && v.filter((x) => x === k).length >= 3) return { sieger: null, text: 'Remis durch dreifache Stellungswiederholung.' };
  if ((z.ohneMuehle || 0) >= 50) return { sieger: null, text: 'Remis: 50 Halbzüge ohne Mühle.' };
  return null;
}

export function statusText(z) {
  const seite = z.amZug;
  const b = lesen(z.brett);
  if (z.setzen[seite] > 0) return `${NAMEN[seite]} setzt (noch ${z.setzen[seite]} Steine)`;
  return `${NAMEN[seite]} ${anzahl(b, seite + 1) === 3 ? 'darf springen' : 'zieht'}`;
}

/** Brett als Liste von 24 Werten: 0 leer, 1 hell, 2 dunkel. */
export const brett = (z) => Array.from(lesen(z.brett));

// ------------------------------------------------------------------ Computergegner
const Z = zobristTabelle(2 * 24 + 2 + 2 * 10, 0x1717);

function hashVon(b, seite, setzen) {
  let a = 0, h = 0;
  for (let i = 0; i < 24; i++) if (b[i]) { const k = (b[i] - 1) * 24 + i; a ^= Z.a[k]; h ^= Z.b[k]; }
  a ^= Z.a[48 + seite] ^ Z.a[50 + setzen[0]] ^ Z.a[60 + setzen[1]];
  h ^= Z.b[48 + seite] ^ Z.b[50 + setzen[0]] ^ Z.b[60 + setzen[1]];
  return [a, h];
}

/** Kann Farbe f das freie Feld `leer` der Linie `muehle` im nächsten Zug besetzen? */
function kannSchliessen(b, f, muehle, leer, nochSetzen) {
  if (nochSetzen > 0 || anzahl(b, f) === 3) return true;
  for (const n of NACHBARN[leer]) if (b[n] === f && !muehle.includes(n)) return true;
  return false;
}

/** Bewertung aus Sicht der Seite am Zug. Berücksichtigt, wer gleich eine Mühle schließen kann. */
function bewerte(b, seite, setzen) {
  const ich = seite + 1, du = 2 - seite;
  const meine = anzahl(b, ich) + setzen[seite], deine = anzahl(b, du) + setzen[seite ^ 1];
  let w = (meine - deine) * 100;
  const meineLuecken = new Set(), deineLuecken = new Set();
  for (const m of MUEHLEN) {
    let a = 0, c = 0, leer = -1;
    for (const p of m) { if (b[p] === ich) a++; else if (b[p] === du) c++; else leer = p; }
    if (a === 3) w += 14;
    else if (c === 3) w -= 14;
    else if (a === 2 && c === 0) { w += 6; if (kannSchliessen(b, ich, m, leer, setzen[seite])) meineLuecken.add(leer); }
    else if (c === 2 && a === 0) { w -= 6; if (kannSchliessen(b, du, m, leer, setzen[seite ^ 1])) deineLuecken.add(leer); }
  }
  // Am Zug und eine Mühle schließbar: der Stein ist so gut wie gewonnen
  if (meineLuecken.size && anzahl(b, du) > 0) w += 75;
  // Gegnerische Doppeldrohung lässt sich nur halb abwehren
  if (deineLuecken.size >= 2) w -= 55;
  else if (deineLuecken.size === 1) w -= 12;
  // Beweglichkeit in der Zugphase
  if (!setzen[0] && !setzen[1]) {
    let meineZuege = 0, deineZuege = 0;
    for (let i = 0; i < 24; i++) {
      if (!b[i]) continue;
      let frei = 0;
      for (const j of NACHBARN[i]) if (!b[j]) frei++;
      if (b[i] === ich) meineZuege += frei; else deineZuege += frei;
    }
    if (anzahl(b, ich) > 3) w += 3 * meineZuege;
    if (anzahl(b, du) > 3) w -= 3 * deineZuege;
  }
  return w;
}

class Sucher {
  constructor(zeit, verlauf) {
    this.frist = jetzt() + zeit;
    this.knoten = 0;
    this.abbruch = false;
    this.tt = new Map();
    this.pfad = verlauf.slice();
  }

  suche(b, seite, setzen, tiefe, alpha, beta, ply, ohneMuehle) {
    if ((++this.knoten & 255) === 0 && jetzt() > this.frist) this.abbruch = true;
    if (this.abbruch) return 0;
    const ich = seite + 1;
    if (anzahl(b, ich) + setzen[seite] < 3) return -MATT + ply;
    const [hA, hB] = hashVon(b, seite, setzen);
    const zugphase = !setzen[0] && !setzen[1];
    if (ply && zugphase) {
      if (ohneMuehle >= 50) return 0;
      for (let i = this.pfad.length - 2; i >= Math.max(0, this.pfad.length - ohneMuehle); i -= 2) {
        if (this.pfad[i] === hA) return 0;
      }
    }
    const zuege = erzeuge(b, seite, setzen);
    if (!zuege.length) return -MATT + ply;
    if (tiefe <= 0) return bewerte(b, seite, setzen);
    const schluessel = `${hA},${hB}`;
    const eintrag = this.tt.get(schluessel);
    let ttZug = null;
    if (eintrag) {
      ttZug = eintrag.zug;
      if (eintrag.tiefe >= tiefe && ply) {
        if (eintrag.art === 1 || (eintrag.art === 2 && eintrag.wert >= beta) || (eintrag.art === 3 && eintrag.wert <= alpha)) return eintrag.wert;
      }
    }
    const schl = (m) => `${m.von},${m.nach},${m.nimm}`;
    zuege.sort((x, y) => (schl(y) === ttZug) - (schl(x) === ttZug) || (y.nimm >= 0) - (x.nimm >= 0));
    const alphaAnfang = alpha;
    let beste = -MATT * 2, besterZug = null;
    this.pfad.push(hA);
    for (const m of zuege) {
      mache(b, m, seite, setzen);
      const w = -this.suche(b, seite ^ 1, setzen, tiefe - 1, -beta, -alpha, ply + 1, m.nimm >= 0 || !zugphase ? 0 : ohneMuehle + 1);
      nimmZurueck(b, m, seite, setzen);
      if (this.abbruch) { this.pfad.pop(); return 0; }
      if (w > beste) { beste = w; besterZug = m; }
      if (w > alpha) alpha = w;
      if (alpha >= beta) break;
    }
    this.pfad.pop();
    if (this.tt.size > 400000) this.tt.clear();
    this.tt.set(schluessel, { tiefe, wert: beste, art: beste >= beta ? 2 : beste > alphaAnfang ? 1 : 3, zug: besterZug ? schl(besterZug) : null });
    return beste;
  }
}

const STUFEN = {
  leicht: { tiefe: 1, zeit: 300, rauschen: 60 },
  mittel: { tiefe: 3, zeit: 700, rauschen: 8 },
  schwer: { tiefe: 30, zeit: 1800, rauschen: 0 },
};

function denke(z, stufe, zufall) {
  const b = lesen(z.brett);
  const setzen = z.setzen.slice();
  const seite = z.amZug;
  const alle = erzeuge(b, seite, setzen);
  const verlauf = (z.verlauf || []).slice(0, -1).map((k) => hashVon(lesen(k.slice(0, 24)), Number(k[24]), setzen)[0]);
  const s = new Sucher(stufe.zeit, verlauf);
  let reihenfolge = alle.slice(), bester = alle[0], erreicht = 0, werte = [];
  const zugphase = !setzen[0] && !setzen[1];
  for (let tiefe = 1; tiefe <= stufe.tiefe; tiefe++) {
    const bewertet = [];
    let alpha = -MATT * 2;
    for (const m of reihenfolge) {
      mache(b, m, seite, setzen);
      const w = -s.suche(b, seite ^ 1, setzen, tiefe - 1, -MATT * 2, stufe.rauschen ? MATT * 2 : -alpha, 1,
        m.nimm >= 0 || !zugphase ? 0 : (z.ohneMuehle || 0) + 1);
      nimmZurueck(b, m, seite, setzen);
      if (s.abbruch) break;
      if (w > alpha) alpha = w;
      bewertet.push([m, w + (stufe.rauschen ? Math.round((zufall() * 2 - 1) * stufe.rauschen) : 0)]);
    }
    if (bewertet.length === reihenfolge.length) {
      bewertet.sort((x, y) => y[1] - x[1]);
      bester = bewertet[0][0];
      erreicht = tiefe;
      werte = bewertet;
      reihenfolge = bewertet.map((x) => x[0]);
      if (Math.abs(bewertet[0][1]) > MATT - 1000) break;
    }
    if (s.abbruch) break;
  }
  return { bester, tiefe: erreicht, knoten: s.knoten, werte };
}

export function kiZug(z, staerke = 'mittel', zufall = zufallsQuelle()) {
  const b = lesen(z.brett);
  const alle = erzeuge(b, z.amZug, z.setzen.slice());
  if (!alle.length) return null;
  if (alle.length === 1) return zugObjekt(alle[0], b, z.amZug);
  const stufe = STUFEN[staerke] || STUFEN.mittel;
  const { bester, werte } = denke(z, stufe, zufall);
  // Natürlicher spielen: eine schließbare Mühle sofort nehmen, wenn sie kaum schlechter bewertet ist.
  // (Nur bei den Stufen mit Zufall: dort sind alle Werte exakt, nicht nur Schranken.)
  if (stufe.rauschen && bester.nimm < 0 && werte.length) {
    const besterWert = werte[0][1];
    const muehle = werte.find(([m]) => m.nimm >= 0);
    if (muehle && muehle[1] >= besterWert - 45) return zugObjekt(muehle[0], b, z.amZug);
  }
  return zugObjekt(bester, b, z.amZug);
}

export const _intern = { erzeuge, lesen, punktNr, denke, bewerte };
