// Comic-Zeichnungen der Brettspiele. Spielebene, Auswahlkarten und die Tischplatte im 3D-Raum
// nutzen dieselben Funktionen. Jede Zeichnung kennt:
//   verhaeltnis                     Breite / Höhe
//   zeichne(ctx, w, h, z, a)        Brett, Figuren und Markierungen
//   feldBei(x, y, w, h, z, a)       Feldschlüssel unter einem Punkt (oder null)
//   bewegung(vorher, nachher, zug, w, h, a)  Weg und Aussehen einer Zug-Animation
// a (Ansicht): {zeit, gedreht, auswahl[], ziele:Set, schlagZiele:Set, startbar:Set, hover, verbergen:Set, fliegend, tisch,
//               wuerfel (rollende Würfel), wuerfelDreh}
import { P } from '../palette.js';
import * as schachM from './schach.js';
import * as dameM from './dame.js';
import * as muehleM from './muehle.js';
import * as vierM from './viergewinnt.js';
import * as menschM from './mensch.js';

const TAU = Math.PI * 2;
const LINIEN = 'abcdefgh';
const lw = (w) => Math.max(1.4, w / 210);
const leer = new Set();

// ------------------------------------------------------------------ Grundformen
function kreis(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }

let rasterBild = null;
/** Comic-Rasterpunkte über eine Fläche legen. */
function raster(ctx, x, y, w, h, alpha = 1) {
  if (!rasterBild) {
    rasterBild = document.createElement('canvas');
    rasterBild.width = rasterBild.height = 8;
    const g = rasterBild.getContext('2d');
    g.fillStyle = 'rgba(107, 50, 24, 0.17)';
    g.beginPath(); g.arc(4, 4, 1.25, 0, TAU); g.fill();
  }
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = ctx.createPattern(rasterBild, 'repeat');
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

/** Abgerundeter Kasten mit Tuschelinie und hartem Schatten. */
function rahmen(ctx, x, y, w, h, r, fuell, l, schatten = l * 1.5) {
  if (schatten) {
    ctx.fillStyle = P.tinte;
    ctx.beginPath(); ctx.roundRect(x + schatten, y + schatten, w, h, r); ctx.fill();
  }
  ctx.fillStyle = fuell;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  ctx.lineWidth = l; ctx.strokeStyle = P.tinte; ctx.stroke();
}

function schrift(ctx, text, x, y, groesse, farbe = P.tinte, ausrichtung = 'center') {
  ctx.fillStyle = farbe;
  ctx.font = `${Math.round(groesse)}px Bangers, Impact, sans-serif`;
  ctx.textAlign = ausrichtung;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

const puls = (a, tempo = 4) => 0.5 + 0.5 * Math.sin((a.zeit || 0) * tempo);

/** Mögliches Ziel: Punkt auf leerem Feld, gestrichelter Ring bei einem Schlag. */
function zielMarke(ctx, x, y, r, l, schlag) {
  ctx.save();
  if (schlag) {
    ctx.setLineDash([l * 2.2, l * 1.6]);
    ctx.lineWidth = l * 1.6; ctx.strokeStyle = P.koralle;
    kreis(ctx, x, y, r * 0.92); ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = l * 0.7; ctx.strokeStyle = P.tinte;
    kreis(ctx, x, y, r * 0.92 + l * 1.1); ctx.stroke();
  } else {
    ctx.fillStyle = P.safran; ctx.lineWidth = l * 0.9; ctx.strokeStyle = P.tinte;
    kreis(ctx, x, y, Math.max(3, r * 0.26)); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

function auswahlRing(ctx, x, y, r, l) {
  ctx.lineWidth = l * 2.2; ctx.strokeStyle = P.koralle;
  kreis(ctx, x, y, r); ctx.stroke();
  ctx.lineWidth = l * 0.8; ctx.strokeStyle = P.tinte;
  kreis(ctx, x, y, r + l * 1.3); ctx.stroke();
}

function startRing(ctx, x, y, r, l, a) {
  ctx.save();
  ctx.globalAlpha = 0.45 + 0.55 * puls(a);
  ctx.lineWidth = l * 1.8; ctx.strokeStyle = P.safran;
  kreis(ctx, x, y, r); ctx.stroke();
  ctx.lineWidth = l * 0.6; ctx.strokeStyle = P.tinte;
  kreis(ctx, x, y, r + l * 1.2); ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------------ Steine und Würfel
const STEINE = [
  { fuell: P.creme, seite: P.sand, ring: P.karamell },
  { fuell: P.maron, seite: '#43200E', ring: P.zimt },
];

function krone(ctx, x, y, s, l) {
  ctx.beginPath();
  ctx.moveTo(x - 0.55 * s, y + 0.3 * s);
  ctx.lineTo(x - 0.66 * s, y - 0.32 * s);
  ctx.lineTo(x - 0.3 * s, y - 0.04 * s);
  ctx.lineTo(x, y - 0.46 * s);
  ctx.lineTo(x + 0.3 * s, y - 0.04 * s);
  ctx.lineTo(x + 0.66 * s, y - 0.32 * s);
  ctx.lineTo(x + 0.55 * s, y + 0.3 * s);
  ctx.closePath();
  ctx.fillStyle = P.safran; ctx.fill();
  ctx.lineWidth = l * 0.8; ctx.strokeStyle = P.tinte; ctx.stroke();
}

/** Runder Spielstein (Dame, Mühle, Backgammon). seite: 0 hell, 1 dunkel. */
export function zeichneStein(ctx, x, y, r, seite, l, { dame = false } = {}) {
  const f = STEINE[seite];
  ctx.fillStyle = 'rgba(43, 19, 9, 0.5)';
  kreis(ctx, x + l * 0.9, y + r * 0.14 + l * 1.1, r); ctx.fill();
  ctx.lineWidth = l; ctx.strokeStyle = P.tinte;
  ctx.fillStyle = f.seite; kreis(ctx, x, y + r * 0.14, r); ctx.fill(); ctx.stroke();
  ctx.fillStyle = f.fuell; kreis(ctx, x, y, r); ctx.fill(); ctx.stroke();
  ctx.lineWidth = l * 0.7; ctx.strokeStyle = f.ring;
  kreis(ctx, x, y, r * 0.6); ctx.stroke();
  if (dame) krone(ctx, x, y + r * 0.04, r * 0.95, l);
}

const AUGEN = {
  1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

/** Würfel mit Augen (augen 0 = leer). */
export function zeichneWuerfel(ctx, x, y, s, augen, l, { farbe = P.creme, punkte = P.tinte, alpha = 1, dreh = 0 } = {}) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(dreh);
  ctx.fillStyle = P.tinte;
  ctx.beginPath(); ctx.roundRect(-s / 2 + l * 1.3, -s / 2 + l * 1.3, s, s, s * 0.2); ctx.fill();
  ctx.fillStyle = farbe;
  ctx.beginPath(); ctx.roundRect(-s / 2, -s / 2, s, s, s * 0.2); ctx.fill();
  ctx.lineWidth = l; ctx.strokeStyle = P.tinte; ctx.stroke();
  ctx.fillStyle = punkte;
  for (const [dx, dy] of AUGEN[augen] || []) { kreis(ctx, dx * s * 0.25, dy * s * 0.25, s * 0.09); ctx.fill(); }
  ctx.restore();
}

// ------------------------------------------------------------------ Schachfiguren (eigene Vektorformen)
let FIGUREN = null;
function figuren() {
  if (FIGUREN) return FIGUREN;
  const p = (d) => new Path2D(d);
  const ellipse = (cx, cy, rx, ry) => p(`M${cx - rx} ${cy} A${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`);
  const sockel = p('M24 92 Q18 92 18 87 L18 85 Q18 79 25 79 L75 79 Q82 79 82 85 L82 87 Q82 92 76 92 Z');
  FIGUREN = {
    p: { teile: [p('M36 80 C39 67 43 59 44 53 L56 53 C57 59 61 67 64 80 Z'), sockel, ellipse(50, 53, 13, 4.5), ellipse(50, 36, 13, 13)], striche: [], punkte: [] },
    r: {
      teile: [p('M33 41 L35 80 L65 80 L67 41 Z'), sockel,
        p('M27 19 L37 19 L37 27 L45 27 L45 19 L55 19 L55 27 L63 27 L63 19 L73 19 L73 35 Q73 41 67 41 L33 41 Q27 41 27 35 Z')],
      striche: [p('M37 58 L63 58')], punkte: [],
    },
    b: {
      teile: [p('M38 80 C41 70 44 62 44 56 L56 56 C56 62 59 70 62 80 Z'), sockel, ellipse(50, 56, 13, 4.5), ellipse(50, 12, 5, 5),
        p('M50 15 C61 25 66 36 63 46 C61 52 39 52 37 46 C34 36 39 25 50 15 Z')],
      striche: [p('M56 27 L47 39')], punkte: [],
    },
    n: {
      teile: [p('M30 80 C29 66 34 57 45 50 C40 51 33 55 28 52 C22 49 23 41 29 36 C37 29 41 22 47 17 L50 9 L56 17 C69 20 77 35 75 54 C74 66 70 74 70 80 Z'), sockel],
      striche: [p('M59 21 C66 29 69 41 67 57')], punkte: [ellipse(45, 29, 3, 3)],
    },
    q: {
      teile: [p('M33 66 C36 72 35 76 29 80 L71 80 C65 76 64 72 67 66 Z'), sockel,
        p('M23 31 L34 56 L37 24 L46 53 L50 19 L54 53 L63 24 L66 56 L77 31 L68 66 L32 66 Z'), ellipse(50, 66, 18, 4.5),
        ellipse(23, 31, 4.5, 4.5), ellipse(37, 24, 4.5, 4.5), ellipse(50, 19, 4.5, 4.5), ellipse(63, 24, 4.5, 4.5), ellipse(77, 31, 4.5, 4.5)],
      striche: [], punkte: [],
    },
    k: {
      teile: [p('M35 66 C37 72 36 76 30 80 L70 80 C64 76 63 72 65 66 Z'), sockel,
        p('M30 44 C27 32 43 30 50 39 C57 30 73 32 70 44 C68 53 64 59 64 66 L36 66 C36 59 32 53 30 44 Z'), ellipse(50, 66, 16, 4.5),
        p('M46 9 L54 9 L54 17 L62 17 L62 25 L54 25 L54 35 L46 35 L46 25 L38 25 L38 17 L46 17 Z')],
      striche: [], punkte: [],
    },
  };
  return FIGUREN;
}

/** Schachfigur nach FEN-Zeichen (Großbuchstabe = Weiß), Mittelpunkt x/y, Kantenlänge groesse. */
export function zeichneSchachfigur(ctx, zeichen, x, y, groesse, l) {
  const form = figuren()[zeichen.toLowerCase()];
  if (!form) return;
  const weiss = zeichen !== zeichen.toLowerCase();
  const s = groesse / 100;
  const lu = l / s;
  ctx.save();
  ctx.translate(x - groesse / 2, y - groesse / 2);
  ctx.scale(s, s);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.save();
  ctx.translate(lu * 1.1, lu * 1.1);
  ctx.fillStyle = 'rgba(43, 19, 9, 0.5)';
  for (const t of form.teile) ctx.fill(t);
  ctx.restore();
  ctx.fillStyle = weiss ? P.creme : P.maron;
  ctx.strokeStyle = P.tinte; ctx.lineWidth = lu;
  for (const t of form.teile) { ctx.fill(t); ctx.stroke(t); }
  ctx.strokeStyle = weiss ? P.tinte : P.pfirsich; ctx.lineWidth = lu * 0.8;
  for (const t of form.striche) ctx.stroke(t);
  ctx.fillStyle = weiss ? P.tinte : P.pfirsich;
  for (const t of form.punkte) ctx.fill(t);
  ctx.restore();
}

// ------------------------------------------------------------------ Gemeinsames für 8×8-Bretter
const HELL_FELD = '#FFE4BF', DUNKEL_FELD = P.karamell;

function brett8(gedreht) {
  return {
    geom(w) { const rand = w * 0.058; return { rand, f: (w - 2 * rand) / 8 }; },
    ecke(key, g) {
      const c = key.charCodeAt(0) - 97, r = Number(key.slice(1)) - 1;
      return { x: g.rand + (gedreht ? 7 - c : c) * g.f, y: g.rand + (gedreht ? r : 7 - r) * g.f };
    },
  };
}

function feld8Bei(x, y, w, gedreht) {
  const rand = w * 0.058, f = (w - 2 * rand) / 8;
  const sx = Math.floor((x - rand) / f), sy = Math.floor((y - rand) / f);
  if (sx < 0 || sx > 7 || sy < 0 || sy > 7) return null;
  return LINIEN[gedreht ? 7 - sx : sx] + (gedreht ? sy + 1 : 8 - sy);
}

function zeichneBrett8(ctx, w, a, nurDunkel = false) {
  const geo = brett8(a.gedreht), g = geo.geom(w), l = lw(w);
  rahmen(ctx, l, l, w - l * 3.5, w - l * 3.5, w * 0.03, P.rost, l);
  raster(ctx, l, l, w - l * 3.5, w - l * 3.5, 0.8);
  for (let sy = 0; sy < 8; sy++) {
    for (let sx = 0; sx < 8; sx++) {
      const dunkel = (sx + sy) % 2 === 1;
      ctx.fillStyle = dunkel ? DUNKEL_FELD : (nurDunkel ? '#FFE9CC' : HELL_FELD);
      ctx.fillRect(g.rand + sx * g.f, g.rand + sy * g.f, g.f + 0.5, g.f + 0.5);
    }
  }
  raster(ctx, g.rand, g.rand, g.f * 8, g.f * 8, 0.55);
  ctx.lineWidth = l; ctx.strokeStyle = P.tinte;
  ctx.strokeRect(g.rand, g.rand, g.f * 8, g.f * 8);
  // Koordinaten
  const gr = g.rand * 0.62;
  for (let i = 0; i < 8; i++) {
    const c = a.gedreht ? 7 - i : i;
    schrift(ctx, LINIEN[c], g.rand + (i + 0.5) * g.f, w - g.rand / 2 - l * 0.6, gr, P.creme);
    schrift(ctx, String(a.gedreht ? i + 1 : 8 - i), g.rand / 2 + l * 0.2, g.rand + (i + 0.5) * g.f, gr, P.creme);
  }
  return { geo, g, l };
}

function feldFaerben(ctx, geo, g, key, farbe, alpha) {
  const e = geo.ecke(key, g);
  ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = farbe;
  ctx.fillRect(e.x, e.y, g.f, g.f);
  ctx.restore();
}

function markierungen8(ctx, geo, g, l, a, besetzt) {
  for (const key of a.auswahl || []) {
    const e = geo.ecke(key, g);
    feldFaerben(ctx, geo, g, key, P.koralle, 0.45);
    ctx.lineWidth = l * 1.6; ctx.strokeStyle = P.tinte;
    ctx.strokeRect(e.x + l, e.y + l, g.f - 2 * l, g.f - 2 * l);
  }
  if (a.hover && (a.startbar || leer).has(a.hover) && !(a.auswahl || []).length) feldFaerben(ctx, geo, g, a.hover, P.safran, 0.35);
  return () => {
    for (const key of a.ziele || []) {
      const e = geo.ecke(key, g);
      zielMarke(ctx, e.x + g.f / 2, e.y + g.f / 2, g.f * 0.46, l, (a.schlagZiele || leer).has(key) || besetzt(key));
    }
  };
}

function zug8(geo, g, pfad) {
  return pfad.map((key) => { const e = geo.ecke(key, g); return { x: e.x + g.f / 2, y: e.y + g.f / 2 }; });
}

// ------------------------------------------------------------------ Schach
const schach = {
  verhaeltnis: 1,
  zeichne(ctx, w, h, z, a = {}) {
    const { geo, g, l } = zeichneBrett8(ctx, w, a);
    const b = schachM.brett(z);
    const stueck = (key) => b[8 - Number(key[1])][key.charCodeAt(0) - 97];
    if (z.letzter && a.letzter !== false) for (const key of [z.letzter.von, z.letzter.nach]) feldFaerben(ctx, geo, g, key, P.safran, 0.55);
    if (z.letzter?.schach) {
      const koenig = schachM.amZug(z) === 0 ? 'K' : 'k';
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        if (b[r][c] !== koenig) continue;
        const e = geo.ecke(LINIEN[c] + (8 - r), g);
        const v = ctx.createRadialGradient(e.x + g.f / 2, e.y + g.f / 2, g.f * 0.1, e.x + g.f / 2, e.y + g.f / 2, g.f * 0.62);
        v.addColorStop(0, 'rgba(255, 122, 92, 1)'); v.addColorStop(1, 'rgba(255, 122, 92, 0)');
        ctx.fillStyle = v; ctx.fillRect(e.x, e.y, g.f, g.f);
      }
    }
    const ziele = markierungen8(ctx, geo, g, l, a, (key) => Boolean(stueck(key)));
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const zeichen = b[r][c], key = LINIEN[c] + (8 - r);
        if (!zeichen || (a.verbergen || leer).has(key)) continue;
        const e = geo.ecke(key, g);
        zeichneSchachfigur(ctx, zeichen, e.x + g.f / 2, e.y + g.f / 2, g.f * 0.88, l * 0.85);
      }
    }
    ziele();
    if (a.fliegend) a.fliegend.malen(ctx, a.fliegend.x, a.fliegend.y);
  },
  feldBei: (x, y, w, h, z, a = {}) => feld8Bei(x, y, w, a.gedreht),
  bewegung(vorher, nachher, zug, w, h, a = {}) {
    const geo = brett8(a.gedreht), g = geo.geom(w), l = lw(w);
    const b = schachM.brett(vorher);
    const [von, nach] = zug.pfad;
    const zeichen = b[8 - Number(von[1])][von.charCodeAt(0) - 97];
    return {
      punkte: zug8(geo, g, [von, nach]),
      verbergen: new Set([nach]),
      malen: (ctx, x, y) => zeichneSchachfigur(ctx, zeichen, x, y, g.f * 0.98, l * 0.85),
    };
  },
};

// ------------------------------------------------------------------ Dame
const dame = {
  verhaeltnis: 1,
  zeichne(ctx, w, h, z, a = {}) {
    const { geo, g, l } = zeichneBrett8(ctx, w, a, true);
    const b = dameM.brett(z);
    const name = (i) => LINIEN[i & 7] + (8 - (i >> 3));
    if (z.letzter && a.letzter !== false) for (const key of z.letzter.pfad) feldFaerben(ctx, geo, g, key, P.safran, 0.5);
    if (z.letzter && a.letzter !== false) {
      for (const key of z.letzter.geschlagen) {
        const e = geo.ecke(key, g);
        ctx.save(); ctx.globalAlpha = 0.6; ctx.lineWidth = l * 1.3; ctx.strokeStyle = P.koralle;
        ctx.beginPath(); ctx.moveTo(e.x + g.f * 0.3, e.y + g.f * 0.3); ctx.lineTo(e.x + g.f * 0.7, e.y + g.f * 0.7);
        ctx.moveTo(e.x + g.f * 0.7, e.y + g.f * 0.3); ctx.lineTo(e.x + g.f * 0.3, e.y + g.f * 0.7); ctx.stroke(); ctx.restore();
      }
    }
    const ziele = markierungen8(ctx, geo, g, l, a, () => false);
    // angefangener Schlagweg als gestrichelte Linie
    const weg = a.auswahl || [];
    if (weg.length > 1) {
      const pk = zug8(geo, g, weg);
      ctx.save(); ctx.setLineDash([l * 3, l * 2]); ctx.lineWidth = l * 1.6; ctx.strokeStyle = P.tinte;
      ctx.beginPath(); pk.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke(); ctx.restore();
    }
    for (let i = 0; i < 64; i++) {
      const s = b[i];
      if (s === '.' || (a.verbergen || leer).has(name(i))) continue;
      const e = geo.ecke(name(i), g);
      zeichneStein(ctx, e.x + g.f / 2, e.y + g.f / 2 - g.f * 0.04, g.f * 0.38, s.toLowerCase() === 'w' ? 0 : 1, l * 0.85, { dame: s === 'W' || s === 'S' });
    }
    ziele();
    if (a.fliegend) a.fliegend.malen(ctx, a.fliegend.x, a.fliegend.y);
  },
  feldBei: (x, y, w, h, z, a = {}) => feld8Bei(x, y, w, a.gedreht),
  bewegung(vorher, nachher, zug, w, h, a = {}) {
    const geo = brett8(a.gedreht), g = geo.geom(w), l = lw(w);
    const b = dameM.brett(vorher);
    const von = zug.pfad[0];
    const s = b[(8 - Number(von.slice(1))) * 8 + (von.charCodeAt(0) - 97)];
    return {
      punkte: zug8(geo, g, zug.pfad),
      verbergen: new Set([zug.pfad[zug.pfad.length - 1]]),
      malen: (ctx, x, y) => zeichneStein(ctx, x, y - g.f * 0.04, g.f * 0.42, s.toLowerCase() === 'w' ? 0 : 1, l * 0.85, { dame: s === 'W' || s === 'S' }),
    };
  },
};

// ------------------------------------------------------------------ Mühle
const M_NAMEN = muehleM.PUNKTE.map((_, i) => muehleM.punktName(i));
const M_INDEX = new Map(M_NAMEN.map((n, i) => [n, i]));

const muehle = {
  verhaeltnis: 1,
  geom(w) { const rand = w * 0.1; return { rand, f: (w - 2 * rand) / 6 }; },
  punkt(i, g) { const [x, y] = muehleM.PUNKTE[i]; return { x: g.rand + x * g.f, y: g.rand + y * g.f }; },
  /** k-ter Stein im Vorrat am rechten Rand: Hell stapelt von unten, Dunkel von oben. */
  vorrat(seite, k, g, w) {
    const abstand = g.f * 0.3 * 0.62;
    return { x: w - g.rand * 0.48, y: seite === 0 ? w - g.rand - k * abstand : g.rand + k * abstand };
  },
  zeichne(ctx, w, h, z, a = {}) {
    const g = this.geom(w), l = lw(w);
    rahmen(ctx, l, l, w - l * 3.5, w - l * 3.5, w * 0.04, P.pfirsich, l);
    raster(ctx, l, l, w - l * 3.5, w - l * 3.5, 0.9);
    const b = muehleM.brett(z);
    const pt = (i) => this.punkt(i, g);
    // geschlossene Mühlen leuchten
    ctx.lineCap = 'round';
    for (const m of muehleM.MUEHLEN) {
      if (!b[m[0]] || b[m[0]] !== b[m[1]] || b[m[1]] !== b[m[2]]) continue;
      const p0 = pt(m[0]), p2 = pt(m[2]);
      ctx.lineWidth = l * 6; ctx.strokeStyle = 'rgba(255, 194, 51, 0.85)';
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    }
    // Linien
    ctx.lineWidth = l * 1.5; ctx.strokeStyle = P.tinte; ctx.lineCap = 'butt';
    for (let r = 0; r < 3; r++) {
      const p0 = pt(r * 8), p4 = pt(r * 8 + 4);
      ctx.strokeRect(p0.x, p0.y, p4.x - p0.x, p4.y - p0.y);
    }
    for (const k of [1, 3, 5, 7]) {
      const p0 = pt(k), p2 = pt(16 + k);
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    }
    for (let i = 0; i < 24; i++) { const p = pt(i); ctx.fillStyle = P.tinte; kreis(ctx, p.x, p.y, g.f * 0.075); ctx.fill(); }
    // Koordinaten
    for (let i = 0; i < 7; i++) {
      schrift(ctx, 'abcdefg'[i], g.rand + i * g.f, w - g.rand * 0.42, g.rand * 0.42, P.rost);
      schrift(ctx, String(7 - i), g.rand * 0.42, g.rand + i * g.f, g.rand * 0.42, P.rost);
    }
    const r = g.f * 0.3;
    if (z.letzter && a.letzter !== false) {
      for (const key of [z.letzter.von, z.letzter.nach].filter(Boolean)) {
        const p = pt(M_INDEX.get(key));
        ctx.fillStyle = 'rgba(255, 194, 51, 0.7)'; kreis(ctx, p.x, p.y, r * 1.35); ctx.fill();
      }
    }
    if (a.hover && (a.startbar || leer).has(a.hover) && !(a.auswahl || []).length) {
      const p = pt(M_INDEX.get(a.hover));
      ctx.fillStyle = 'rgba(255, 194, 51, 0.55)'; kreis(ctx, p.x, p.y, r * 1.2); ctx.fill();
    }
    for (let i = 0; i < 24; i++) {
      if (!b[i] || (a.verbergen || leer).has(M_NAMEN[i])) continue;
      const p = pt(i);
      zeichneStein(ctx, p.x, p.y - r * 0.08, r, b[i] - 1, l * 0.85);
    }
    // Auswahl: gewählter Stein bekommt einen Ring; ein Zielfeld zeigt den Stein schon halb durchsichtig
    // (bei einer Mühle wird erst danach genommen)
    for (const key of a.auswahl || []) {
      const i = M_INDEX.get(key), p = pt(i);
      if (!b[i] && a.seite !== undefined) {
        ctx.save(); ctx.globalAlpha = 0.7; zeichneStein(ctx, p.x, p.y - r * 0.08, r, a.seite, l * 0.85); ctx.restore();
      }
      auswahlRing(ctx, p.x, p.y, r * 1.25, l);
    }
    for (const key of a.ziele || []) {
      const p = pt(M_INDEX.get(key));
      zielMarke(ctx, p.x, p.y, r * 1.15, l, Boolean(b[M_INDEX.get(key)]));
    }
    // Vorrat beim Setzen
    if (z.setzen) {
      for (const seite of [0, 1]) {
        const n = z.setzen[seite];
        for (let k = 0; k < n; k++) {
          const p = this.vorrat(seite, k, g, w);
          zeichneStein(ctx, p.x, p.y, r * 0.42, seite, l * 0.55);
        }
      }
    }
    if (a.fliegend) a.fliegend.malen(ctx, a.fliegend.x, a.fliegend.y);
  },
  feldBei(x, y, w) {
    const g = this.geom(w);
    let bester = null, abstand = g.f * 0.42;
    for (let i = 0; i < 24; i++) {
      const p = this.punkt(i, g);
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < abstand) { abstand = d; bester = M_NAMEN[i]; }
    }
    return bester;
  },
  bewegung(vorher, nachher, zug, w) {
    const g = this.geom(w), l = lw(w), r = g.f * 0.3;
    const nach = this.punkt(M_INDEX.get(zug.nach), g);
    const von = zug.von ? this.punkt(M_INDEX.get(zug.von), g)
      : this.vorrat(zug.seite, Math.max(0, (vorher.setzen?.[zug.seite] || 1) - 1), g, w);
    return {
      punkte: [von, nach],
      verbergen: new Set([zug.nach]),
      malen: (ctx, x, y) => zeichneStein(ctx, x, y - r * 0.08, r * 1.08, zug.seite, l * 0.85),
    };
  },
};

// ------------------------------------------------------------------ Vier gewinnt
const CHIPS = [P.safran, P.rost];

function chip(ctx, x, y, r, seite, l, alpha = 1) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = CHIPS[seite]; kreis(ctx, x, y, r); ctx.fill();
  ctx.lineWidth = l; ctx.strokeStyle = P.tinte; ctx.stroke();
  ctx.lineWidth = l * 0.8; ctx.strokeStyle = seite === 0 ? P.honig : P.terrakotta;
  kreis(ctx, x, y, r * 0.66); ctx.stroke();
  ctx.fillStyle = 'rgba(255, 248, 236, 0.55)';
  ctx.beginPath(); ctx.ellipse(x - r * 0.35, y - r * 0.4, r * 0.22, r * 0.12, -0.6, 0, TAU); ctx.fill();
  ctx.restore();
}

const vier = {
  verhaeltnis: 7.5 / 7.4,
  geom(w, h) {
    const f = Math.min(w / 7.5, h / 7.4);
    return { f, x0: (w - 7 * f) / 2, y0: h - 6.3 * f, r: f * 0.39 };
  },
  slot(c, r, g) { return { x: g.x0 + (c + 0.5) * g.f, y: g.y0 + (5 - r + 0.5) * g.f }; },
  zeichne(ctx, w, h, z, a = {}) {
    const g = this.geom(w, h), l = lw(w);
    const x = g.x0 - g.f * 0.14, y = g.y0 - g.f * 0.14, bw = g.f * 7.28, bh = g.f * 6.28;
    // Papiergrund nur hinter dem Gitter (sichtbar durch die Löcher); darüber bleibt Platz für den Einwurf
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x + l, y + l, bw - 2 * l, bh - 2 * l, g.f * 0.2);
    ctx.fillStyle = P.papier; ctx.fill(); ctx.clip();
    raster(ctx, x, y, bw, bh, 0.7);
    ctx.restore();
    const b = vierM.brett(z);
    for (let i = 0; i < 42; i++) {
      if (!b[i]) continue;
      const c = i % 7, r = Math.floor(i / 7);
      if ((a.verbergen || leer).has(`${c}:${r}`)) continue;
      const p = this.slot(c, r, g);
      chip(ctx, p.x, p.y, g.r * 1.06, b[i] - 1, l);
    }
    if (a.fliegend) a.fliegend.malen(ctx, a.fliegend.x, a.fliegend.y);
    // Rahmen mit Löchern
    ctx.fillStyle = P.tinte;
    ctx.beginPath(); ctx.roundRect(x + l * 1.6, y + l * 1.6, bw, bh, g.f * 0.25);
    for (let c = 0; c < 7; c++) for (let r = 0; r < 6; r++) { const p = this.slot(c, r, g); ctx.moveTo(p.x + g.r + l * 1.6, p.y + l * 1.6); ctx.arc(p.x + l * 1.6, p.y + l * 1.6, g.r, 0, TAU); }
    ctx.fill('evenodd');
    ctx.beginPath(); ctx.roundRect(x, y, bw, bh, g.f * 0.25);
    for (let c = 0; c < 7; c++) for (let r = 0; r < 6; r++) { const p = this.slot(c, r, g); ctx.moveTo(p.x + g.r, p.y); ctx.arc(p.x, p.y, g.r, 0, TAU); }
    ctx.fillStyle = P.orange; ctx.fill('evenodd');
    ctx.lineWidth = l; ctx.strokeStyle = P.tinte; ctx.stroke();
    raster(ctx, x, y, bw, bh, 0.35);
    // Vorschau über der Spalte
    const spalte = a.hover && (a.ziele || leer).has(a.hover) ? a.hover : null;
    if (spalte && a.seite !== undefined && !a.fliegend) {
      const c = Number(spalte.slice(1));
      chip(ctx, g.x0 + (c + 0.5) * g.f, g.y0 - g.f * 0.62, g.r, a.seite, l, 0.55 + 0.35 * puls(a, 5));
    }
    if (z.letzter && a.letzter !== false && !a.fliegend) {
      const p = this.slot(z.letzter.spalte, z.letzter.zeile, g);
      ctx.fillStyle = P.tinte; kreis(ctx, p.x, p.y, g.r * 0.16); ctx.fill();
    }
    const e = vierM.ergebnis(z);
    if (e?.linie && !a.fliegend) {
      const p0 = this.slot(e.linie[0].spalte, e.linie[0].zeile, g), p3 = this.slot(e.linie[3].spalte, e.linie[3].zeile, g);
      ctx.lineCap = 'round';
      ctx.lineWidth = g.f * 0.24; ctx.strokeStyle = P.tinte;
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p3.x, p3.y); ctx.stroke();
      ctx.lineWidth = g.f * 0.13; ctx.strokeStyle = P.creme; ctx.stroke();
    }
  },
  feldBei(x, y, w, h) {
    const g = this.geom(w, h);
    const c = Math.floor((x - g.x0) / g.f);
    return c >= 0 && c < 7 && y > 0 && y < h ? `s${c}` : null;
  },
  bewegung(vorher, nachher, zug, w, h) {
    const g = this.geom(w, h), l = lw(w);
    const { spalte, zeile, seite } = nachher.letzter;
    const ziel = this.slot(spalte, zeile, g);
    return {
      punkte: [{ x: ziel.x, y: g.y0 - g.f * 0.62 }, ziel],
      dauerFaktor: 0.6 + (5 - zeile) * 0.12,
      fallen: true,
      verbergen: new Set([`${spalte}:${zeile}`]),
      malen: (ctx, x, y) => chip(ctx, x, y, g.r * 1.06, seite, l),
    };
  },
};

// ------------------------------------------------------------------ Mensch ärgere dich nicht
export const MENSCH_FARBEN = menschM.info.sitze.map((s) => P[s.farbe]);

function symbol(ctx, art, x, y, s, farbe) {
  ctx.fillStyle = farbe;
  ctx.beginPath();
  if (art === 0) {           // Stern
    for (let i = 0; i < 10; i++) {
      const w = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? s * 0.42 : s;
      ctx.lineTo(x + Math.cos(w) * r, y + Math.sin(w) * r);
    }
  } else if (art === 1) {    // Kreis
    ctx.arc(x, y, s * 0.72, 0, TAU);
  } else if (art === 2) {    // Dreieck
    ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.9, y + s * 0.68); ctx.lineTo(x - s * 0.9, y + s * 0.68);
  } else {                   // Raute
    ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.78, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s * 0.78, y);
  }
  ctx.closePath(); ctx.fill();
}

/** Spielfigur („Pöppel“) einer Farbe. r = Feldradius. */
export function zeichnePoeppel(ctx, x, y, r, spieler, l) {
  const farbe = MENSCH_FARBEN[spieler];
  ctx.save();
  ctx.translate(x, y);
  const koerper = new Path2D();
  koerper.moveTo(-0.52 * r, 0.5 * r);
  koerper.bezierCurveTo(-0.44 * r, 0.08 * r, -0.26 * r, -0.06 * r, -0.17 * r, -0.2 * r);
  koerper.lineTo(0.17 * r, -0.2 * r);
  koerper.bezierCurveTo(0.26 * r, -0.06 * r, 0.44 * r, 0.08 * r, 0.52 * r, 0.5 * r);
  koerper.closePath();
  const fuss = new Path2D(); fuss.ellipse(0, 0.52 * r, 0.62 * r, 0.22 * r, 0, 0, TAU);
  const kopf = new Path2D(); kopf.arc(0, -0.44 * r, 0.31 * r, 0, TAU);
  ctx.save(); ctx.translate(l, l * 1.2); ctx.fillStyle = 'rgba(43, 19, 9, 0.5)';
  ctx.fill(koerper); ctx.fill(fuss); ctx.fill(kopf); ctx.restore();
  ctx.lineWidth = l; ctx.strokeStyle = P.tinte; ctx.lineJoin = 'round';
  for (const t of [koerper, fuss, kopf]) { ctx.fillStyle = farbe; ctx.fill(t); ctx.stroke(t); }
  symbol(ctx, spieler, 0, 0.2 * r, 0.17 * r, spieler === 2 ? P.creme : P.tinte);
  ctx.fillStyle = 'rgba(255, 248, 236, 0.6)';
  ctx.beginPath(); ctx.ellipse(-0.12 * r, -0.53 * r, 0.09 * r, 0.05 * r, -0.6, 0, TAU); ctx.fill();
  ctx.restore();
}

const M_FELDER = [];
for (let i = 0; i < 40; i++) M_FELDER.push(`b${i}`);
for (let p = 0; p < 4; p++) for (let k = 0; k < 4; k++) M_FELDER.push(`h${p}-${k}`, `z${p}-${k}`);

const mensch = {
  verhaeltnis: 1,
  geom(w) { const rand = w * 0.035; const f = (w - 2 * rand) / 11; return { rand, f, r: f * 0.4 }; },
  mitte(key, g) { const [gx, gy] = menschM.feldPunkt(key); return { x: g.rand + (gx + 0.5) * g.f, y: g.rand + (gy + 0.5) * g.f }; },
  zeichne(ctx, w, h, z, a = {}) {
    const g = this.geom(w), l = lw(w);
    rahmen(ctx, l, l, w - l * 3.5, w - l * 3.5, w * 0.04, P.papier, l);
    raster(ctx, l, l, w - l * 3.5, w - l * 3.5, 0.8);
    const aktiv = z.aktiv || [true, true, true, true];
    // Hausecken in Spielerfarbe
    for (let p = 0; p < 4; p++) {
      const [hx, hy] = menschM.GEOMETRIE.haus[p][0];
      ctx.save();
      ctx.globalAlpha = aktiv[p] ? 0.55 : 0.25;
      ctx.fillStyle = p === 3 ? P.sand : MENSCH_FARBEN[p];
      ctx.beginPath(); ctx.roundRect(g.rand + (hx - 0.1) * g.f, g.rand + (hy - 0.1) * g.f, g.f * 2.2, g.f * 2.2, g.f * 0.5); ctx.fill();
      ctx.restore();
      ctx.lineWidth = l * 0.8; ctx.strokeStyle = P.tinte; ctx.stroke();
    }
    // Wege
    ctx.lineWidth = l * 1.3; ctx.strokeStyle = P.tinte; ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) { const p = this.mitte(`b${i % 40}`, g); if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }
    ctx.stroke();
    for (let p = 0; p < 4; p++) {
      const s = this.mitte(`b${(menschM.START[p] + 39) % 40}`, g), e = this.mitte(`z${p}-3`, g);
      ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(e.x, e.y); ctx.stroke();
    }
    // Felder
    const feld = (key, fuell, alpha = 1) => {
      const p = this.mitte(key, g);
      ctx.fillStyle = P.creme; kreis(ctx, p.x, p.y, g.r); ctx.fill();
      if (fuell) { ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = fuell; kreis(ctx, p.x, p.y, g.r); ctx.fill(); ctx.restore(); }
      ctx.lineWidth = l; ctx.strokeStyle = P.tinte; kreis(ctx, p.x, p.y, g.r); ctx.stroke();
      return p;
    };
    for (let i = 0; i < 40; i++) {
      const start = menschM.START.indexOf(i);
      const p = feld(`b${i}`, start >= 0 ? (start === 3 ? P.sand : MENSCH_FARBEN[start]) : null, start >= 0 && aktiv[start] ? 0.8 : 0.35);
      if (start >= 0) symbol(ctx, start, p.x, p.y, g.r * 0.42, start === 2 ? P.creme : P.tinte);
    }
    for (let p = 0; p < 4; p++) {
      for (let k = 0; k < 4; k++) {
        const farbe = p === 3 ? P.sand : MENSCH_FARBEN[p];
        feld(`h${p}-${k}`, farbe, aktiv[p] ? 0.75 : 0.25);
        const zp = feld(`z${p}-${k}`, farbe, aktiv[p] ? 0.55 : 0.2);
        ctx.fillStyle = 'rgba(43, 19, 9, 0.35)'; kreis(ctx, zp.x, zp.y, g.r * 0.18); ctx.fill();
      }
    }
    // Würfel in der Mitte
    const mitte = { x: g.rand + 5.5 * g.f, y: g.rand + 5.5 * g.f };
    const anzeige = a.wuerfel || z.anzeige;   // a.wuerfel: rollender Würfel während der Animation
    if (anzeige) {
      const sp = anzeige.spieler;
      zeichneWuerfel(ctx, mitte.x, mitte.y, g.f * 0.78, anzeige.augen, l, {
        farbe: sp === 3 ? P.creme : MENSCH_FARBEN[sp], punkte: sp === 2 ? P.creme : P.tinte, dreh: a.wuerfelDreh || 0,
      });
    } else {
      ctx.fillStyle = P.kuerbis; kreis(ctx, mitte.x, mitte.y, g.r * 0.9); ctx.fill();
      ctx.lineWidth = l; ctx.strokeStyle = P.tinte; ctx.stroke();
    }
    // letzter Zug, Auswahl, mögliche Figuren
    if (z.letzter && a.letzter !== false) {
      for (const key of z.letzter.pfad) {
        const p = this.mitte(key, g);
        ctx.save(); ctx.globalAlpha = 0.6; ctx.lineWidth = l * 2; ctx.strokeStyle = P.safran;
        kreis(ctx, p.x, p.y, g.r * 1.18); ctx.stroke(); ctx.restore();
      }
    }
    const figuren = menschM.brett(z);
    for (const f of figuren) {
      if ((a.verbergen || leer).has(f.feld)) continue;
      const p = this.mitte(f.feld, g);
      zeichnePoeppel(ctx, p.x, p.y - g.r * 0.12, g.r * 1.12, f.spieler, l * 0.85);
    }
    if (!a.tisch) {
      for (const key of a.startbar || []) { const p = this.mitte(key, g); startRing(ctx, p.x, p.y, g.r * 1.2, l, a); }
      if (a.hover && (a.startbar || leer).has(a.hover) && a.hoverZiel) {
        const p = this.mitte(a.hoverZiel, g);
        zielMarke(ctx, p.x, p.y, g.r, l, (a.schlagZiele || leer).has(a.hoverZiel));
      }
    }
    if (a.fliegend) a.fliegend.malen(ctx, a.fliegend.x, a.fliegend.y);
  },
  feldBei(x, y, w) {
    const g = this.geom(w);
    let bester = null, abstand = g.f * 0.55;
    for (const key of M_FELDER) {
      const p = this.mitte(key, g);
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < abstand) { abstand = d; bester = key; }
    }
    return bester;
  },
  bewegung(vorher, nachher, zug, w) {
    const g = this.geom(w), l = lw(w);
    const p = vorher.amZug, k = zug.figur;
    const felder = [];
    if (zug.von < 0) felder.push(zug.pfad[0], zug.pfad[1]);
    else for (let rel = zug.von; rel <= zug.nach; rel++) felder.push(menschM.feldVon(p, k, rel));
    return {
      punkte: felder.map((key) => this.mitte(key, g)),
      huepfen: true,
      verbergen: new Set([zug.pfad[1]]),
      malen: (ctx, x, y) => zeichnePoeppel(ctx, x, y - g.r * 0.12, g.r * 1.18, p, l * 0.85),
    };
  },
};

// ------------------------------------------------------------------ Backgammon
const backgammon = {
  verhaeltnis: 1.32,
  geom(w, h) {
    const m = w * 0.028, ablage = w * 0.075, bar = w * 0.062, spalt = m * 0.7;
    const haelfte = (w - 2 * m - ablage - spalt - bar) / 2;
    const pw = haelfte / 6;
    const x0 = m, barX = x0 + haelfte, x1 = barX + bar, ablX = x1 + haelfte + spalt;
    const y0 = m, y1 = h - m, zh = (y1 - y0) * 0.41;
    const r = Math.min(pw * 0.46, zh / 10.2);
    return { m, ablage, bar, haelfte, pw, x0, barX, x1, ablX, y0, y1, zh, r, mitteY: (y0 + y1) / 2 };
  },
  zungeX(n, g) {
    if (n >= 13) return n <= 18 ? g.x0 + (n - 13 + 0.5) * g.pw : g.x1 + (n - 19 + 0.5) * g.pw;
    return n >= 7 ? g.x0 + (12 - n + 0.5) * g.pw : g.x1 + (6 - n + 0.5) * g.pw;
  },
  /** Mittelpunkt des k-ten Steins (0 = am Rand) einer Zunge mit anzahl Steinen. */
  steinPos(n, k, anzahl, g) {
    const abstand = Math.min(2 * g.r, (g.zh - 2 * g.r) / Math.max(1, anzahl - 1));
    const x = this.zungeX(n, g);
    return n >= 13 ? { x, y: g.y0 + g.r + k * abstand } : { x, y: g.y1 - g.r - k * abstand };
  },
  barPos(seite, k, g) {
    const x = g.barX + g.bar / 2;
    return seite === 0 ? { x, y: g.mitteY - g.r * 1.5 - k * g.r * 1.5 } : { x, y: g.mitteY + g.r * 1.5 + k * g.r * 1.5 };
  },
  ablagePos(seite, k, g) {
    const dicke = g.zh / 15.5;
    return seite === 0 ? { x: g.ablX + g.ablage / 2, y: g.y1 - dicke * (k + 0.5) } : { x: g.ablX + g.ablage / 2, y: g.y0 + dicke * (k + 0.5) };
  },
  /** Position, an der ein Stein auf/von einem Feld liegt: oben auf dem Stapel (danach = nächster freier Platz). */
  stapelPos(key, d, g, danach = false) {
    const zusatz = danach ? 0 : -1;
    if (key.startsWith('bar')) { const s = Number(key[3]); return this.barPos(s, Math.max(0, d.bar[s] + zusatz), g); }
    if (key.startsWith('aus')) { const s = Number(key[3]); return this.ablagePos(s, Math.max(0, d.aus[s] + zusatz), g); }
    const n = Number(key.slice(1));
    const anzahl = Math.abs(d.punkte[n - 1]);
    return this.steinPos(n, Math.max(0, anzahl + zusatz), Math.max(1, anzahl + (danach ? 1 : 0)), g);
  },
  zeichne(ctx, w, h, z, a = {}) {
    const g = this.geom(w, h), l = lw(w);
    rahmen(ctx, l, l, w - l * 3.5, h - l * 3.5, w * 0.025, P.zimt, l);
    raster(ctx, l, l, w - l * 3.5, h - l * 3.5, 0.6);
    // Spielflächen
    for (const x of [g.x0, g.x1]) {
      ctx.fillStyle = P.creme; ctx.fillRect(x, g.y0, g.haelfte, g.y1 - g.y0);
      raster(ctx, x, g.y0, g.haelfte, g.y1 - g.y0, 0.5);
      ctx.lineWidth = l; ctx.strokeStyle = P.tinte; ctx.strokeRect(x, g.y0, g.haelfte, g.y1 - g.y0);
    }
    rahmen(ctx, g.ablX, g.y0, g.ablage, g.y1 - g.y0, g.ablage * 0.2, P.maron, l, 0);
    const d = { punkte: z.punkte, bar: z.bar, aus: z.aus };
    const zielSet = a.ziele || leer, startSet = a.startbar || leer;
    // Zungen
    for (let n = 1; n <= 24; n++) {
      const x = this.zungeX(n, g), oben = n >= 13;
      const basis = oben ? g.y0 : g.y1, spitze = oben ? g.y0 + g.zh : g.y1 - g.zh;
      ctx.beginPath(); ctx.moveTo(x - g.pw / 2, basis); ctx.lineTo(x, spitze); ctx.lineTo(x + g.pw / 2, basis); ctx.closePath();
      ctx.fillStyle = n % 2 ? P.rost : P.honig; ctx.fill();
      const key = `p${n}`;
      if ((a.auswahl || []).includes(key)) { ctx.save(); ctx.globalAlpha = 0.55; ctx.fillStyle = P.koralle; ctx.fill(); ctx.restore(); }
      if (zielSet.has(key)) { ctx.save(); ctx.globalAlpha = 0.5 + 0.4 * puls(a); ctx.fillStyle = P.safran; ctx.fill(); ctx.restore(); }
      ctx.lineWidth = l * 0.8; ctx.strokeStyle = P.tinte; ctx.stroke();
    }
    // Bar
    rahmen(ctx, g.barX + l, g.y0 - l * 0.5, g.bar - l * 2, g.y1 - g.y0 + l, g.bar * 0.25, P.maron, l, 0);
    if ((a.auswahl || []).some((k) => k.startsWith('bar'))) {
      ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = P.koralle; ctx.fillRect(g.barX + l, g.y0, g.bar - 2 * l, g.y1 - g.y0); ctx.restore();
    }
    if ([...zielSet].some((k) => k.startsWith('aus'))) {
      ctx.save(); ctx.globalAlpha = 0.5 + 0.4 * puls(a); ctx.fillStyle = P.safran;
      ctx.beginPath(); ctx.roundRect(g.ablX, g.y0, g.ablage, g.y1 - g.y0, g.ablage * 0.2); ctx.fill(); ctx.restore();
    }
    // letzter Zug
    if (z.letzter && a.letzter !== false) {
      for (const key of z.letzter.pfad) {
        if (!key.startsWith('p')) continue;
        const n = Number(key.slice(1));
        const x = this.zungeX(n, g), y = n >= 13 ? g.y0 + g.zh + g.r * 0.7 : g.y1 - g.zh - g.r * 0.7;
        ctx.fillStyle = P.safran; kreis(ctx, x, y, g.r * 0.32); ctx.fill(); ctx.lineWidth = l * 0.7; ctx.strokeStyle = P.tinte; ctx.stroke();
      }
    }
    // Steine
    const verbergen = a.verbergen || leer;
    for (let n = 1; n <= 24; n++) {
      const v = z.punkte[n - 1];
      if (!v) continue;
      const seite = v > 0 ? 0 : 1, anzahl = Math.abs(v) - (verbergen.has(`p${n}`) ? 1 : 0);
      for (let k = 0; k < anzahl; k++) {
        const p = this.steinPos(n, k, Math.abs(v), g);
        zeichneStein(ctx, p.x, p.y, g.r, seite, l * 0.8);
      }
      if (Math.abs(v) > 5 && anzahl > 0) {
        const p = this.steinPos(n, anzahl - 1, Math.abs(v), g);
        schrift(ctx, String(Math.abs(v)), p.x, p.y + l * 0.3, g.r * 1.05, seite ? P.creme : P.tinte);
      }
      if (startSet.has(`p${n}`) && !(a.auswahl || []).length && !a.tisch) {
        const p = this.steinPos(n, Math.abs(v) - 1, Math.abs(v), g);
        startRing(ctx, p.x, p.y, g.r * 1.08, l, a);
      }
    }
    for (const seite of [0, 1]) {
      const anzahl = z.bar[seite] - (verbergen.has(`bar${seite}`) ? 1 : 0);
      for (let k = 0; k < anzahl; k++) { const p = this.barPos(seite, k, g); zeichneStein(ctx, p.x, p.y, g.r, seite, l * 0.8); }
      if (startSet.has(`bar${seite}`) && !(a.auswahl || []).length && anzahl > 0 && !a.tisch) {
        const p = this.barPos(seite, anzahl - 1, g); startRing(ctx, p.x, p.y, g.r * 1.08, l, a);
      }
      const ab = z.aus[seite] - (verbergen.has(`aus${seite}`) ? 1 : 0);
      for (let k = 0; k < ab; k++) {
        const p = this.ablagePos(seite, k, g), dicke = g.zh / 15.5;
        ctx.fillStyle = STEINE[seite].fuell; ctx.lineWidth = l * 0.6; ctx.strokeStyle = P.tinte;
        ctx.beginPath(); ctx.roundRect(p.x - g.ablage * 0.38, p.y - dicke * 0.45, g.ablage * 0.76, dicke * 0.9, dicke * 0.3); ctx.fill(); ctx.stroke();
      }
    }
    // Ausgewählter Stein und mögliche Ziele (wie bei Schach: Punkt mit Tuschelinie, gestrichelter Ring beim Schlagen)
    if (!a.tisch) {
      const sel = (a.auswahl || [])[0];
      if (sel) {
        let p;
        if (sel.startsWith('bar')) { const s = Number(sel[3]); p = this.barPos(s, Math.max(0, z.bar[s] - 1), g); }
        else { const n = Number(sel.slice(1)), anzahl = Math.abs(z.punkte[n - 1]); p = this.steinPos(n, Math.max(0, anzahl - 1), anzahl, g); }
        auswahlRing(ctx, p.x, p.y, g.r * 1.12, l);
      }
      for (const key of zielSet) {
        if (key.startsWith('aus')) {
          const s = Number(key[3]), p = this.ablagePos(s, z.aus[s], g);
          zielMarke(ctx, p.x, p.y, g.r * 1.6, l, false);
          continue;
        }
        const n = Number(key.slice(1)), anzahl = Math.abs(z.punkte[n - 1]);
        const schlag = (a.schlagZiele || leer).has(key);
        const p = schlag ? this.steinPos(n, 0, 1, g) : this.steinPos(n, anzahl, anzahl + 1, g);
        zielMarke(ctx, p.x, p.y, schlag ? g.r * 1.1 : g.r * 1.6, l, schlag);
      }
    }
    // Würfel auf der rechten Hälfte: aktueller Wurf, sonst blass der letzte
    // (a.wuerfel: rollende Würfel während der Animation)
    const rollt = Boolean(a.wuerfel);
    const wurf = a.wuerfel || z.wurf || z.anzeige?.augen;
    if (wurf) {
      const s = g.pw * 0.78, cx = g.x1 + g.haelfte / 2;
      const werte = !rollt && z.wurf && wurf[0] === wurf[1] ? [wurf[0], wurf[0], wurf[0], wurf[0]] : wurf;
      const rest = [...(z.rest || [])];
      werte.forEach((augen, i) => {
        const x = cx + (i - (werte.length - 1) / 2) * s * 1.3;
        let blass = !z.wurf && !rollt;
        if (z.wurf && !rollt) {
          const j = rest.indexOf(augen);
          if (j < 0) blass = true; else rest.splice(j, 1);
        }
        const seite = z.phase === 'eroeffnung' ? i : z.wurf || rollt ? z.amZug : (z.anzeige.spieler ?? i);
        const farbe = STEINE[seite].fuell;
        zeichneWuerfel(ctx, x, g.mitteY, s, augen, l * 0.8, {
          farbe, punkte: seite ? P.creme : P.tinte, alpha: blass ? 0.35 : 1, dreh: rollt ? (a.wuerfelDreh || 0) * (i % 2 ? -1 : 1) : 0,
        });
      });
    }
    if (a.fliegend) a.fliegend.malen(ctx, a.fliegend.x, a.fliegend.y);
  },
  feldBei(x, y, w, h, z) {
    const g = this.geom(w, h);
    if (x >= g.ablX && x <= g.ablX + g.ablage) return `aus${z.amZug}`;
    if (x >= g.barX && x <= g.barX + g.bar) return `bar${z.amZug}`;
    const oben = y < g.mitteY;
    let i;
    if (x >= g.x0 && x < g.barX) i = Math.floor((x - g.x0) / g.pw);
    else if (x >= g.x1 && x < g.x1 + g.haelfte) i = 6 + Math.floor((x - g.x1) / g.pw);
    else return null;
    i = Math.min(11, Math.max(0, i));
    return `p${oben ? 13 + i : 12 - i}`;
  },
  bewegung(vorher, nachher, zug, w, h) {
    const g = this.geom(w, h), l = lw(w);
    const seite = vorher.amZug;
    return {
      punkte: [this.stapelPos(zug.pfad[0], vorher, g), this.stapelPos(zug.pfad[1], nachher, g)],
      verbergen: new Set([zug.pfad[1]]),
      malen: (ctx, x, y) => zeichneStein(ctx, x, y, g.r * 1.1, seite, l * 0.8),
    };
  },
};

export const ZEICHNUNGEN = { schach, dame, muehle, viergewinnt: vier, mensch, backgammon };

/**
 * Zeichnet ein Spiel mittig in eine beliebige Fläche (Tischplatte, Vorschaukarten).
 * Das Brett wird dabei auf das eigene Seitenverhältnis eingepasst.
 */
export function zeichneEingepasst(ctx, w, h, spielId, z, a = {}) {
  const zeichnung = ZEICHNUNGEN[spielId];
  const v = zeichnung.verhaeltnis;
  const bw = Math.min(w, h * v), bh = bw / v;
  ctx.save();
  ctx.translate((w - bw) / 2, (h - bh) / 2);
  zeichnung.zeichne(ctx, bw, bh, z, a);
  ctx.restore();
}
