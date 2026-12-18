// Backgammon ohne Verdopplungswürfel, mit Computergegner (Bewertung aller vollständigen Zugfolgen).
// Brett aus Sicht von Hell: Zungen 1..24, Hell zieht 24 → 1 (Heimfeld 1–6), Dunkel 1 → 24 (Heimfeld 19–24).
// Intern rechnet jede Seite in ihrer eigenen Sicht: s = 1..24 Zungen, 25 = eigene Bar, 0 = abgetragen.
import { zufallsQuelle } from './gemeinsam.js';

export const info = {
  id: 'backgammon',
  titel: 'Backgammon',
  kurz: 'Fünfzehn Steine nach Hause würfeln und abtragen – schneller als die Gegenseite.',
  sitze: [{ name: 'Hell', farbe: 'creme' }, { name: 'Dunkel', farbe: 'maron' }],
  wuerfel: 2,
  regeln: [
    'Jede Seite hat 15 Steine. Hell zieht gegen den Uhrzeigersinn in sein Heimfeld unten rechts, Dunkel im Uhrzeigersinn in sein Heimfeld oben rechts.',
    'Zu Beginn würfelt jede Seite einen Würfel. Wer höher würfelt, beginnt und zieht mit genau diesen beiden Zahlen. Danach wird abwechselnd mit zwei Würfeln gewürfelt.',
    'Jeder Würfel ist ein eigener Zug: Ein Stein zieht so viele Zungen weit, wie der Würfel zeigt. Ein Pasch zählt vierfach.',
    'Auf eine Zunge mit zwei oder mehr gegnerischen Steinen darf man nicht ziehen. Ein einzelner gegnerischer Stein wird geschlagen und kommt auf die Bar.',
    'Wer Steine auf der Bar hat, muss sie zuerst im gegnerischen Heimfeld wieder einsetzen.',
    'Es müssen so viele Würfel wie möglich genutzt werden. Lässt sich nur einer von zwei verschiedenen Würfeln spielen, muss es der höhere sein, wenn das geht.',
    'Stehen alle eigenen Steine im Heimfeld, werden sie abgetragen: mit der passenden Zahl, oder mit einer höheren Zahl vom höchsten besetzten Feld.',
    'Wer zuerst alle Steine abgetragen hat, gewinnt: einfach, doppelt (Gammon), wenn die Gegenseite noch keinen Stein abgetragen hat, dreifach (Backgammon), wenn sie dann zusätzlich noch einen Stein auf der Bar oder im Heimfeld der Siegerseite hat. Ohne Verdopplungswürfel.',
  ],
};

const NAMEN = ['Hell', 'Dunkel'];

export function neu() {
  const punkte = new Array(24).fill(0);
  punkte[23] = 2; punkte[12] = 5; punkte[7] = 3; punkte[5] = 5;        // Hell: 24, 13, 8, 6
  punkte[0] = -2; punkte[11] = -5; punkte[16] = -3; punkte[18] = -5;   // Dunkel: 1, 12, 17, 19
  return {
    punkte, bar: [0, 0], aus: [0, 0],
    amZug: 0, phase: 'eroeffnung', wurf: null, rest: [],
    anzeige: null, meldung: '', zuege: [], teil: [], letzter: null, sieger: null,
  };
}

// ------------------------------------------------------------------ Sicht einer Seite
/** {m, d}: m[s] eigene Steine (25 = Bar, 0 = abgetragen), d[s] gegnerische (0 = deren Bar, 25 = deren abgetragene). */
function sicht(z, p) {
  const m = new Int8Array(26), d = new Int8Array(26);
  for (let n = 1; n <= 24; n++) {
    const v = z.punkte[n - 1];
    if (!v) continue;
    const s = p === 0 ? n : 25 - n;
    if ((v > 0) === (p === 0)) m[s] = Math.abs(v); else d[s] = Math.abs(v);
  }
  m[25] = z.bar[p]; m[0] = z.aus[p];
  d[0] = z.bar[1 - p]; d[25] = z.aus[1 - p];
  return { m, d };
}

function zurueck(p, { m, d }) {
  const punkte = new Array(24).fill(0);
  const vz = p === 0 ? 1 : -1;
  for (let s = 1; s <= 24; s++) punkte[(p === 0 ? s : 25 - s) - 1] = (m[s] - d[s]) * vz;
  const bar = [0, 0], aus = [0, 0];
  bar[p] = m[25]; aus[p] = m[0]; bar[1 - p] = d[0]; aus[1 - p] = d[25];
  return { punkte, bar, aus };
}

/** Feldschlüssel aus Sicht von Seite p. */
export function feldVon(p, s) {
  if (s >= 25) return `bar${p}`;
  if (s <= 0) return `aus${p}`;
  return `p${p === 0 ? s : 25 - s}`;
}

function darf({ m, d }, s, w) {
  if (!m[s] || (m[25] && s !== 25)) return false;
  const t = s - w;
  if (t >= 1) return d[t] <= 1;
  for (let i = 7; i <= 25; i++) if (m[i]) return false;     // abtragen nur mit allen Steinen im Heimfeld
  if (t === 0) return true;
  for (let i = s + 1; i <= 6; i++) if (m[i]) return false;  // höhere Zahl nur vom höchsten Feld
  return true;
}

function schritt({ m, d }, s, w) {
  const m2 = m.slice(), d2 = d.slice();
  const t = Math.max(0, s - w);
  m2[s]--; m2[t]++;
  const schlag = t >= 1 && d2[t] === 1;
  if (schlag) { d2[t] = 0; d2[0]++; }
  return { m: m2, d: d2, schlag };
}

const schluessel = ({ m, d }) => String.fromCharCode.apply(null, m) + String.fromCharCode.apply(null, d);
const ohne = (rest, i) => rest.slice(0, i).concat(rest.slice(i + 1));

/** Wie viele der restlichen Würfel lassen sich von hier aus höchstens spielen? */
function maxNutzbar(pos, rest, memo) {
  if (!rest.length) return 0;
  const key = schluessel(pos) + rest.join('');
  const bekannt = memo.get(key);
  if (bekannt !== undefined) return bekannt;
  let best = 0;
  const probiert = new Set();
  aussen:
  for (let i = 0; i < rest.length; i++) {
    const w = rest[i];
    if (probiert.has(w)) continue;
    probiert.add(w);
    for (let s = 25; s >= 1; s--) {
      if (!darf(pos, s, w)) continue;
      best = Math.max(best, 1 + maxNutzbar(schritt(pos, s, w), ohne(rest, i), memo));
      if (best === rest.length) break aussen;
    }
  }
  memo.set(key, best);
  return best;
}

/** Erlaubte Einzelschritte {s, w} unter der Pflicht, möglichst viele (und sonst den höheren) Würfel zu nutzen. */
function ersteSchritte(pos, rest, memo = new Map()) {
  const kandidaten = [];
  const probiert = new Set();
  for (let i = 0; i < rest.length; i++) {
    const w = rest[i];
    if (probiert.has(w)) continue;
    probiert.add(w);
    for (let s = 25; s >= 1; s--) {
      if (darf(pos, s, w)) kandidaten.push({ s, w, laenge: 1 + maxNutzbar(schritt(pos, s, w), ohne(rest, i), memo) });
    }
  }
  if (!kandidaten.length) return [];
  const max = Math.max(...kandidaten.map((k) => k.laenge));
  let out = kandidaten.filter((k) => k.laenge === max);
  if (max === 1 && rest.length === 2 && rest[0] !== rest[1]) {
    const hoch = Math.max(rest[0], rest[1]);
    if (out.some((k) => k.w === hoch)) out = out.filter((k) => k.w === hoch);
  }
  return out;
}

function zugObjekt(p, pos, s, w) {
  const t = Math.max(0, s - w);
  return {
    id: `${feldVon(p, s)}>${feldVon(p, t)}:${w}`,
    pfad: [feldVon(p, s), feldVon(p, t)],
    wahl: `mit der ${w}`,
    wuerfel: w, von: s, nach: t,
    schlag: t >= 1 && pos.d[t] === 1,
  };
}

// ------------------------------------------------------------------ Spiel-Schnittstelle
export const amZug = (z) => z.amZug;
export const brauchtWurf = (z) => !z.sieger && (z.phase === 'eroeffnung' || z.phase === 'wurf');

export function zuege(z) {
  if (z.phase !== 'zug' || z.sieger) return [];
  const pos = sicht(z, z.amZug);
  return ersteSchritte(pos, z.rest).map(({ s, w }) => zugObjekt(z.amZug, pos, s, w));
}

function rundeEnde(z, meldung) {
  const p = z.amZug;
  const [a, b] = z.wurf;
  const eintrag = `${NAMEN[p]} ${a}-${b}: ${z.teil.length ? z.teil.join(' ') : 'kein Zug'}`;
  return { ...z, amZug: 1 - p, phase: 'wurf', wurf: null, rest: [], teil: [], zuege: [...z.zuege, eintrag], meldung };
}

function weiterOderEnde(z) {
  if (zuege(z).length) return z;
  const nichts = !z.teil.length;
  return rundeEnde(z, nichts ? `${NAMEN[z.amZug]} kann mit ${z.wurf[0]} und ${z.wurf[1]} nicht ziehen.` : z.rest.length ? 'Die übrigen Würfel lassen sich nicht spielen.' : '');
}

/** Würfel eintragen: [a, b]. Beim Eröffnungswurf ist a der Würfel von Hell, b der von Dunkel. */
export function wuerfle(z, augen) {
  if (!brauchtWurf(z)) throw new Error('Gerade wird nicht gewürfelt');
  const [a, b] = augen;
  if (z.phase === 'eroeffnung') {
    if (a === b) {
      return { ...z, anzeige: { spieler: null, augen: [a, b], eroeffnung: true }, meldung: `Eröffnungswurf ${a} gegen ${b} – Gleichstand, noch einmal.` };
    }
    const p = a > b ? 0 : 1;
    return weiterOderEnde({
      ...z, amZug: p, phase: 'zug', wurf: [a, b], rest: [a, b], teil: [],
      anzeige: { spieler: p, augen: [a, b], eroeffnung: true },
      meldung: `${NAMEN[p]} beginnt (${a} gegen ${b}) und zieht mit diesen beiden Zahlen.`,
    });
  }
  return weiterOderEnde({
    ...z, phase: 'zug', wurf: [a, b], rest: a === b ? [a, a, a, a] : [a, b], teil: [],
    anzeige: { spieler: z.amZug, augen: [a, b] }, meldung: '',
  });
}

function notation(p, s, t, schlag) {
  const name = (x) => (x >= 25 ? 'Bar' : x <= 0 ? 'aus' : String(p === 0 ? x : 25 - x));
  return `${name(s)}/${name(t)}${schlag ? '*' : ''}`;
}

export function ziehe(z, eingabe) {
  const m = zuege(z).find((x) => x.id === eingabe.id);
  if (!m) throw new Error('Unzulässiger Zug');
  const p = z.amZug;
  const nachher = schritt(sicht(z, p), m.von, m.wuerfel);
  const rest = z.rest.slice();
  rest.splice(rest.indexOf(m.wuerfel), 1);
  const n = {
    ...z, ...zurueck(p, nachher), rest,
    teil: [...z.teil, notation(p, m.von, m.nach, m.schlag)],
    letzter: { spieler: p, pfad: m.pfad, schlag: m.schlag },
    meldung: '',
  };
  if (n.aus[p] === 15) {
    const q = 1 - p;
    const heim = p === 0 ? n.punkte.slice(0, 6).some((v) => v < 0) : n.punkte.slice(18).some((v) => v > 0);
    const wert = n.aus[q] > 0 ? 1 : n.bar[q] > 0 || heim ? 3 : 2;
    const ende = rundeEnde({ ...n }, '');
    return { ...ende, amZug: p, phase: 'ende', sieger: { spieler: p, wert } };
  }
  return weiterOderEnde(n);
}

export function ergebnis(z) {
  if (!z.sieger) return null;
  const art = ['', 'einfach', 'doppelt – Gammon', 'dreifach – Backgammon'][z.sieger.wert];
  return { sieger: z.sieger.spieler, wert: z.sieger.wert, text: `${NAMEN[z.sieger.spieler]} hat alle Steine abgetragen und gewinnt ${art}!` };
}

export function statusText(z) {
  if (z.phase === 'eroeffnung') return 'Eröffnungswurf: Wer höher würfelt, beginnt';
  const name = NAMEN[z.amZug];
  if (z.phase === 'wurf') return `${name} würfelt`;
  if (z.phase === 'zug') return `${name} zieht – übrig: ${z.rest.join(', ')}`;
  return '';
}

/** Zum Zeichnen: Zungen aus Sicht von Hell (positiv = Hell), Bar und abgetragene Steine je Seite. */
export const brett = (z) => ({ punkte: z.punkte.slice(), bar: z.bar.slice(), aus: z.aus.slice() });

// ------------------------------------------------------------------ Computergegner
/** Alle verschiedenen Endstellungen der erlaubten vollständigen Zugfolgen, jeweils mit erstem Schritt. */
function endstellungen(pos, rest) {
  const memo = new Map();
  const erste = ersteSchritte(pos, rest, memo);
  const out = new Map();
  if (!erste.length) return out;
  const ziel = erste[0].laenge;
  const besucht = new Set();
  const rek = (p, rest, tiefe, erster) => {
    if (tiefe === ziel) {
      const k = schluessel(p);
      if (!out.has(k)) out.set(k, { pos: p, erster });
      return;
    }
    const kb = schluessel(p) + rest.join('');
    if (besucht.has(kb)) return;
    besucht.add(kb);
    const probiert = new Set();
    for (let i = 0; i < rest.length; i++) {
      const w = rest[i];
      if (probiert.has(w)) continue;
      probiert.add(w);
      for (let s = 25; s >= 1; s--) {
        if (!darf(p, s, w)) continue;
        const q = schritt(p, s, w);
        if (tiefe + 1 + maxNutzbar(q, ohne(rest, i), memo) === ziel) rek(q, ohne(rest, i), tiefe + 1, erster);
      }
    }
  };
  for (const e of erste) {
    const i = rest.indexOf(e.w);
    rek(schritt(pos, e.s, e.w), ohne(rest, i), 1, e);
  }
  return out;
}

const PUNKTWERT = [0, 6, 7, 8, 9, 10, 9, 8, 4, 3, 2, 2, 1, 1, 0, 0, 0, 0, 3, 2, 5, 5, 4, 3, 2];

/** Wie viele der 36 Würfe treffen einen einzelnen Stein auf s? quellen: Positionen gegnerischer Steine dahinter. */
function schuesse(m, s, quellen) {
  const gesperrt = (i) => i >= 1 && i <= 24 && m[i] >= 2;
  let treffer = 0;
  for (let a = 1; a <= 6; a++) {
    for (let b = 1; b <= 6; b++) {
      let trifft = false;
      for (const j of quellen) {
        const abstand = s - j;
        if (abstand === a || abstand === b) { trifft = true; break; }
        if (a === b) {
          for (let k = 2; k <= 4 && !trifft; k++) {
            if (abstand !== a * k) continue;
            let frei = true;
            for (let x = 1; x < k; x++) if (gesperrt(j + a * x)) frei = false;
            trifft = frei;
          }
        } else if (abstand === a + b && (!gesperrt(j + a) || !gesperrt(j + b))) trifft = true;
        if (trifft) break;
      }
      if (trifft) treffer++;
    }
  }
  return treffer;
}

/** Bewertung einer Stellung aus Sicht der Seite, die gerade gezogen hat. */
function bewerte({ m, d }, stufe) {
  let meinePips = m[25] * 25, deinePips = d[0] * 25;
  let hinterster = m[25] ? 25 : 0, vorderster = d[0] ? 0 : 25;
  for (let s = 1; s <= 24; s++) {
    if (m[s]) { meinePips += m[s] * s; if (s > hinterster) hinterster = s; }
    if (d[s]) { deinePips += d[s] * (25 - s); if (s < vorderster) vorderster = s; }
  }
  let wert = deinePips - meinePips + (m[0] - d[25]) * 2;
  if (hinterster <= vorderster) {
    // Reines Rennen: nur Pips, dazu etwas Strafe für Türme
    for (let s = 1; s <= 6; s++) if (m[s] > 3) wert -= (m[s] - 3) * 0.5;
    return wert;
  }
  let meinHeim = 0, deinHeim = 0;
  for (let s = 1; s <= 6; s++) if (m[s] >= 2) meinHeim++;
  for (let s = 19; s <= 24; s++) if (d[s] >= 2) deinHeim++;
  // Gemachte Punkte und Blockaden
  let lauf = 0, besterLauf = 0, primeAnfang = 25;
  for (let s = 1; s <= 24; s++) {
    if (m[s] >= 2) {
      wert += PUNKTWERT[s];
      lauf++;
      if (lauf > besterLauf) { besterLauf = lauf; primeAnfang = s - lauf + 1; }
    } else lauf = 0;
    if (m[s] > 3) wert -= (m[s] - 3);
  }
  if (besterLauf >= 3 && vorderster < primeAnfang) wert += (besterLauf - 2) ** 2 * 4;
  // Bar
  wert += d[0] * (3 + 2 * meinHeim);
  wert -= m[25] * (3 + 2 * deinHeim);
  // Einzelne Steine, die getroffen werden können
  const vorsicht = stufe === 'leicht' ? 0.5 : 1;
  for (let s = 1; s <= 24; s++) {
    if (m[s] !== 1) continue;
    const quellen = [];
    for (let j = 0; j < s; j++) if (d[j]) quellen.push(j);
    if (!quellen.length) continue;
    wert -= (schuesse(m, s, quellen) / 36) * (25 - s + 8) * (1 + 0.2 * deinHeim) * vorsicht;
  }
  return wert;
}

// Die 21 verschiedenen Würfe mit ihrem Gewicht (Pasch 1/36, sonst 2/36)
const WUERFE = [];
for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) WUERFE.push([a, b, a === b ? 1 : 2]);

const spiegel = (x) => Int8Array.from({ length: 26 }, (_, i) => x[25 - i]);

/** Erwarteter Wert nach der besten Antwort der Gegenseite, gemittelt über alle 36 Würfe. */
function vorausschau(end, stufe) {
  const gegner = { m: spiegel(end.d), d: spiegel(end.m) };
  let summe = 0;
  for (const [a, b, g] of WUERFE) {
    let bestGegner = -Infinity;
    for (const { pos } of endstellungen(gegner, a === b ? [a, a, a, a] : [a, b]).values()) {
      const w = bewerte(pos, stufe);
      if (w > bestGegner) bestGegner = w;
    }
    if (bestGegner === -Infinity) bestGegner = bewerte(gegner, stufe);
    summe -= g * bestGegner;
  }
  return summe / 36;
}

function streuung(text, saat) {
  let h = (saat ^ 0x9E3779B9) >>> 0;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return ((h >>> 0) / 4294967296) * 2 - 1;
}

/**
 * Wählt den nächsten Einzelschritt. Bewertet werden alle vollständigen Zugfolgen dieses Wurfs;
 * das Rauschen hängt nur von Stellung und Runde ab, damit die Folge innerhalb einer Runde stimmig bleibt.
 */
export function kiZug(z, staerke = 'mittel', zufall = zufallsQuelle()) {
  const alle = zuege(z);
  if (alle.length <= 1) return alle[0] || null;
  const p = z.amZug;
  const pos = sicht(z, p);
  const saat = z.zuege.length * 7919 + (z.wurf ? z.wurf[0] * 6 + z.wurf[1] : 0);
  const [gewicht, rauschen] = staerke === 'leicht' ? [0.6, 14] : staerke === 'mittel' ? [1, 3] : [1, 0];
  const kandidaten = [...endstellungen(pos, z.rest)].map(([k, { pos: end, erster }]) => ({
    end, erster, wert: bewerte(end, staerke) * gewicht + (rauschen ? streuung(k, saat) * rauschen : 0),
  }));
  kandidaten.sort((x, y) => y.wert - x.wert);
  // Schwer: die besten sechs Kandidaten zusätzlich gegen alle Antwortwürfe prüfen
  if (staerke === 'schwer' && kandidaten.length > 1) {
    for (const k of kandidaten.slice(0, 6)) k.voraus = vorausschau(k.end, staerke);
    kandidaten.sort((x, y) => (y.voraus ?? -Infinity) - (x.voraus ?? -Infinity));
  }
  void zufall;
  const bester = kandidaten[0].erster;
  return alle.find((m) => m.von === bester.s && m.wuerfel === bester.w) || alle[0];
}

export const _intern = { sicht, zurueck, ersteSchritte, endstellungen, bewerte, schuesse };
