// Mensch ärgere dich nicht: zwei bis vier Spieler:innen, ein Würfel, Computergegner mit Heuristik.
// Positionen je Figur relativ zur eigenen Startposition: -1 = Haus (B-Feld), 0..39 = Laufbahn, 40..43 = Ziel.
import { zufallsQuelle, waehle } from './gemeinsam.js';

export const info = {
  id: 'mensch',
  titel: 'Mensch ärgere dich nicht',
  kurz: 'Würfeln, rausziehen, schlagen – wer zuerst alle vier Figuren im Ziel hat, gewinnt.',
  sitze: [
    { name: 'Safran', farbe: 'safran', zeichen: '★' },
    { name: 'Koralle', farbe: 'koralle', zeichen: '●' },
    { name: 'Maron', farbe: 'maron', zeichen: '▲' },
    { name: 'Creme', farbe: 'creme', zeichen: '◆' },
  ],
  sitzeFrei: true,        // Plätze dürfen leer bleiben
  minSpieler: 2,
  wuerfel: 1,
  optionen: [
    { id: 'schlagzwang', text: 'Schlagzwang: Wer schlagen kann, muss schlagen', standard: false },
    { id: 'zielSpringen', text: 'Im Ziel dürfen eigene Figuren übersprungen werden', standard: true },
  ],
  regeln: [
    'Jede Person hat vier Figuren im Haus. Nur mit einer 6 kommt eine Figur auf das eigene Startfeld. Wer eine 6 würfelt, würfelt nach dem Zug noch einmal.',
    'Mit einer 6 muss herausgesetzt werden, solange Figuren im Haus warten und das Startfeld frei ist. Steht dort eine eigene Figur, muss sie das Startfeld bei nächster Gelegenheit räumen.',
    'Wer keine Figur bewegen kann, hat drei Versuche, eine 6 zu würfeln.',
    'Gezogen wird im Uhrzeigersinn, genau so weit, wie der Würfel zeigt. Figuren dürfen übersprungen werden, aber auf einer eigenen Figur darf man nicht landen.',
    'Wer auf einer fremden Figur landet, schlägt sie – sie muss zurück ins Haus. Schlagen ist freiwillig, außer die Option „Schlagzwang“ ist an. Herausziehen und Startfeld-Räumen gehen dem Schlagzwang vor.',
    'Nach einer Runde ziehen die Figuren in die eigenen vier Zielfelder ein. Dafür braucht es die passende Augenzahl; über das letzte Zielfeld hinaus geht es nicht.',
    'Wer zuerst alle vier Figuren im Ziel hat, gewinnt.',
  ],
};

const NAMEN = info.sitze.map((s) => s.name);
export const START = [0, 10, 20, 30];

// Spielplan auf einem 11×11-Raster (x nach rechts, y nach unten)
export const GEOMETRIE = {
  bahn: [[0, 4], [1, 4], [2, 4], [3, 4], [4, 4], [4, 3], [4, 2], [4, 1], [4, 0], [5, 0],
    [6, 0], [6, 1], [6, 2], [6, 3], [6, 4], [7, 4], [8, 4], [9, 4], [10, 4], [10, 5],
    [10, 6], [9, 6], [8, 6], [7, 6], [6, 6], [6, 7], [6, 8], [6, 9], [6, 10], [5, 10],
    [4, 10], [4, 9], [4, 8], [4, 7], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6], [0, 5]],
  haus: [
    [[0, 0], [1, 0], [0, 1], [1, 1]],
    [[9, 0], [10, 0], [9, 1], [10, 1]],
    [[9, 9], [10, 9], [9, 10], [10, 10]],
    [[0, 9], [1, 9], [0, 10], [1, 10]],
  ],
  ziel: [
    [[1, 5], [2, 5], [3, 5], [4, 5]],
    [[5, 1], [5, 2], [5, 3], [5, 4]],
    [[9, 5], [8, 5], [7, 5], [6, 5]],
    [[5, 9], [5, 8], [5, 7], [5, 6]],
  ],
  start: START,
};

const absolut = (p, rel) => (START[p] + rel) % 40;

/** Feldschlüssel für Klicks und Anzeige. */
export function feldVon(p, k, rel) {
  if (rel < 0) return `h${p}-${k}`;
  if (rel >= 40) return `z${p}-${rel - 40}`;
  return `b${absolut(p, rel)}`;
}

/** Bildschirm-Koordinate (Rasterfeld) eines Feldschlüssels. */
export function feldPunkt(feld) {
  if (feld[0] === 'b') return GEOMETRIE.bahn[Number(feld.slice(1))];
  const [p, k] = feld.slice(1).split('-').map(Number);
  return (feld[0] === 'h' ? GEOMETRIE.haus : GEOMETRIE.ziel)[p][k];
}

function optionenMit(o = {}) {
  const out = {};
  for (const opt of info.optionen) out[opt.id] = o[opt.id] ?? opt.standard;
  return out;
}

// ------------------------------------------------------------------ Spiel-Schnittstelle
export function neu(optionen = {}) {
  const aktiv = Array.isArray(optionen.aktiv) && optionen.aktiv.filter(Boolean).length >= 2
    ? optionen.aktiv.map(Boolean) : [true, true, true, true];
  return {
    aktiv,
    optionen: optionenMit(optionen),
    figuren: [0, 1, 2, 3].map(() => [-1, -1, -1, -1]),
    amZug: aktiv.indexOf(true),
    phase: 'wurf',
    wurf: null,
    versuche: 0,
    anzeige: null,        // letzter Wurf zum Anzeigen: {spieler, augen}
    meldung: '',
    zuege: [],
    letzter: null,
    sieger: null,
  };
}

export const amZug = (z) => z.amZug;
export const brauchtWurf = (z) => z.sieger === null && z.phase === 'wurf';

/** Gegnerische Figur auf einem absoluten Bahnfeld: {spieler, k} oder null. */
function fremdAuf(z, p, a) {
  for (let q = 0; q < 4; q++) {
    if (q === p || !z.aktiv[q]) continue;
    const f = z.figuren[q];
    for (let k = 0; k < 4; k++) if (f[k] >= 0 && f[k] <= 39 && absolut(q, f[k]) === a) return { spieler: q, k };
  }
  return null;
}

/** Ziel einer Figur bei Augenzahl d (ohne Pflichtregeln) oder null. */
function zielVon(z, p, k, d) {
  const f = z.figuren[p];
  const r = f[k];
  if (r < 0) return d === 6 && !f.includes(0) ? 0 : null;
  const t = r + d;
  if (t > 43 || f.includes(t)) return null;
  if (t >= 40 && !z.optionen.zielSpringen) {
    for (let q = Math.max(40, r + 1); q < t; q++) if (f.includes(q)) return null;
  }
  return t;
}

/** Kann die Person überhaupt eine Figur bewegen – mit irgendeiner Augenzahl, Herauskommen ausgenommen? */
function kannZiehen(z, p) {
  const f = z.figuren[p];
  for (let k = 0; k < 4; k++) {
    if (f[k] >= 0 && f[k] <= 39) return true;
    if (f[k] >= 40) for (let d = 1; d <= 43 - f[k]; d++) if (zielVon(z, p, k, d) !== null) return true;
  }
  return false;
}

function zugObjekt(z, p, k, nach) {
  const von = z.figuren[p][k];
  const schlag = nach <= 39 ? fremdAuf(z, p, absolut(p, nach)) : null;
  return {
    id: `f${k}`,
    pfad: [feldVon(p, k, von), feldVon(p, k, nach)],
    figur: k, von, nach, schlag,
    raus: von < 0,
  };
}

function legaleZuege(z) {
  if (z.phase !== 'zug' || z.sieger !== null) return [];
  const p = z.amZug, d = z.wurf, f = z.figuren[p];
  const alle = [];
  for (let k = 0; k < 4; k++) {
    const t = zielVon(z, p, k, d);
    if (t !== null) alle.push(zugObjekt(z, p, k, t));
  }
  if (f.includes(-1)) {
    // Herausziehen ist Pflicht, wenn möglich
    const raus = alle.filter((m) => m.raus);
    if (raus.length) return raus;
    // Startfeld räumen, solange Figuren im Haus warten
    const aufStart = f.indexOf(0);
    if (aufStart >= 0) {
      const raeumen = alle.filter((m) => m.figur === aufStart);
      if (raeumen.length) return raeumen;
    }
  }
  if (z.optionen.schlagzwang) {
    const schlaege = alle.filter((m) => m.schlag);
    if (schlaege.length) return schlaege;
  }
  return alle;
}

export const zuege = legaleZuege;

function naechste(z, p) {
  for (let i = 1; i <= 4; i++) { const q = (p + i) % 4; if (z.aktiv[q]) return q; }
  return p;
}

function weiter(z, meldung) {
  return { ...z, amZug: naechste(z, z.amZug), phase: 'wurf', wurf: null, versuche: 0, meldung };
}

/** Würfelergebnis (1–6) eintragen. Gibt es keinen Zug, geht es automatisch weiter. */
export function wuerfle(z, augen) {
  if (!brauchtWurf(z)) throw new Error('Gerade wird nicht gewürfelt');
  const p = z.amZug;
  const n = { ...z, wurf: augen, phase: 'zug', anzeige: { spieler: p, augen }, meldung: '' };
  if (legaleZuege(n).length) return n;
  if (augen === 6) return { ...n, phase: 'wurf', wurf: null, meldung: `${NAMEN[p]} kann mit der 6 nicht ziehen und würfelt noch einmal.` };
  if (!kannZiehen(z, p) && z.versuche < 2) {
    const rest = 2 - z.versuche;
    return { ...n, phase: 'wurf', wurf: null, versuche: z.versuche + 1, meldung: `Keine 6 – ${NAMEN[p]} hat noch ${rest === 1 ? 'einen Versuch' : 'zwei Versuche'}.` };
  }
  return weiter(n, `${NAMEN[p]} kann mit einer ${augen} nicht ziehen.`);
}

export function ziehe(z, eingabe) {
  const m = legaleZuege(z).find((x) => x.id === eingabe.id);
  if (!m) throw new Error('Unzulässiger Zug');
  const p = z.amZug;
  const figuren = z.figuren.map((f) => f.slice());
  figuren[p][m.figur] = m.nach;
  if (m.schlag) figuren[m.schlag.spieler][m.schlag.k] = -1;
  const ort = (rel) => (rel < 0 ? 'Haus' : rel >= 40 ? `Ziel ${rel - 39}` : `Feld ${absolut(p, rel) + 1}`);
  let text = `${NAMEN[p]} (${z.wurf}): ${m.raus ? 'kommt raus' : `${ort(m.von)} → ${ort(m.nach)}`}`;
  if (m.schlag) text += `, schlägt ${NAMEN[m.schlag.spieler]}`;
  const n = {
    ...z,
    figuren,
    zuege: [...z.zuege, text],
    letzter: { spieler: p, figur: m.figur, pfad: m.pfad, schlag: m.schlag },
  };
  if (figuren[p].every((r) => r >= 40)) {
    return { ...n, phase: 'ende', wurf: null, sieger: p, meldung: `${NAMEN[p]} hat alle Figuren im Ziel!` };
  }
  if (z.wurf === 6) return { ...n, phase: 'wurf', wurf: null, versuche: 0, meldung: `${NAMEN[p]} hat eine 6 und würfelt noch einmal.` };
  return weiter(n, '');
}

export function ergebnis(z) {
  if (z.sieger === null) return null;
  return { sieger: z.sieger, text: `${NAMEN[z.sieger]} hat alle vier Figuren im Ziel und gewinnt!` };
}

export function statusText(z) {
  const name = NAMEN[z.amZug];
  if (z.phase === 'wurf') return z.versuche ? `${name} würfelt (Versuch ${z.versuche + 1} von 3)` : `${name} würfelt`;
  return `${name} zieht mit einer ${z.wurf}`;
}

/** Figuren zum Zeichnen: [{spieler, figur, feld, x, y}]. */
export function brett(z) {
  const out = [];
  for (let p = 0; p < 4; p++) {
    if (!z.aktiv[p]) continue;
    for (let k = 0; k < 4; k++) {
      const feld = feldVon(p, k, z.figuren[p][k]);
      const [x, y] = feldPunkt(feld);
      out.push({ spieler: p, figur: k, feld, x, y });
    }
  }
  return out;
}

// ------------------------------------------------------------------ Computergegner
/** Wahrscheinlichkeit (grob), dass eine Figur auf dem Bahnfeld a im nächsten Umlauf geschlagen wird. */
function gefahr(z, p, a, ohne = null) {
  let sicher = 1;
  for (let q = 0; q < 4; q++) {
    if (q === p || !z.aktiv[q]) continue;
    const f = z.figuren[q];
    for (let k = 0; k < 4; k++) {
      const r = f[k];
      if (ohne && ohne.spieler === q && ohne.k === k) continue;
      if (r >= 0 && r <= 39) {
        const abstand = (a - absolut(q, r) + 40) % 40;
        if (abstand === 0 || r + abstand > 39) continue;   // biegt vorher ins Ziel ab
        if (abstand <= 6) sicher *= 1 - (abstand === 6 ? 1 / 6 : 1 / 6 + 1 / 36);
        else if (abstand <= 12) sicher *= 1 - 1 / 36;      // nur über eine 6 und den Zusatzwurf
      }
    }
    // Figuren im Haus kommen mit einer 6 genau auf ihrem Startfeld heraus
    if (a === START[q] && f.includes(-1) && !f.includes(0)) sicher *= kannZiehen(z, q) ? 5 / 6 : 0.58;
  }
  return 1 - sicher;
}

function bewerteZug(z, m, stufe) {
  const p = z.amZug;
  let w = 0;
  const wert = (rel) => 12 + rel;    // was eine Figur auf dem Spiel hat
  if (m.raus) w += 40;
  if (m.schlag) {
    const opfer = z.figuren[m.schlag.spieler][m.schlag.k];
    w += 30 + opfer * (stufe === 'schwer' ? 0.9 : 0.5);
  }
  if (m.nach >= 40 && m.von <= 39) w += 28 + (m.nach - 40) * 2;
  else if (m.nach >= 40) w += 4 + (m.nach - m.von);
  else w += (m.nach - m.von) * 0.6;
  // Gefahr vorher und nachher
  const gewicht = stufe === 'leicht' ? 0.4 : stufe === 'mittel' ? 0.9 : 1.2;
  if (m.von >= 0 && m.von <= 39) w += gefahr(z, p, absolut(p, m.von)) * wert(m.von) * gewicht;
  if (m.nach <= 39) w -= gefahr(z, p, absolut(p, m.nach), m.schlag) * wert(m.nach) * gewicht;
  // Startfeld räumen, wenn noch Figuren warten
  if (m.von === 0 && z.figuren[p].includes(-1)) w += 6;
  // Gute Lauerstellung: fremde Figur 1–6 Felder vor dem Ziel
  if (stufe === 'schwer' && m.nach <= 39) {
    const a = absolut(p, m.nach);
    for (let q = 0; q < 4; q++) {
      if (q === p || !z.aktiv[q]) continue;
      for (const r of z.figuren[q]) {
        if (r < 0 || r > 39) continue;
        const abstand = (absolut(q, r) - a + 40) % 40;
        if (abstand >= 1 && abstand <= 6 && m.nach + abstand <= 39) w += 2 + r * 0.05;
      }
    }
    // Nicht zu früh ins Ziel stopfen: hintere Zielfelder zuerst füllen
    if (m.nach >= 40) w += (m.nach - 40) * 1.5;
  }
  return w;
}

export function kiZug(z, staerke = 'mittel', zufall = zufallsQuelle()) {
  const alle = legaleZuege(z);
  if (!alle.length) return null;
  if (alle.length === 1) return alle[0];
  if (staerke === 'leicht' && zufall() < 0.35) return waehle(alle, zufall);
  const rauschen = staerke === 'leicht' ? 18 : staerke === 'mittel' ? 5 : 0;
  let bester = alle[0], besterWert = -Infinity;
  for (const m of alle) {
    const w = bewerteZug(z, m, staerke) + (zufall() * 2 - 1) * rauschen;
    if (w > besterWert) { besterWert = w; bester = m; }
  }
  return bester;
}

export const _intern = { legaleZuege, gefahr, kannZiehen, absolut };
