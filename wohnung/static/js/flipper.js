// Flipper: fünf Tische mit eigenem Aufbau und eigenem Design, gezeichnet im Comicstil der Wohnung.
// Eigene kleine Ballphysik (Kugel gegen Strecken und Kreise, feste Teilschritte).
// Rekorde bleiben im Browser (localStorage „orangerie.flipper“).
import { el } from './ui.js';
import { P } from './palette.js';
import { Ebene } from './ebene.js';

const SPEICHER = 'orangerie.flipper';
const B = 400, H = 720;            // Tischmaße in Tischeinheiten
const R = 8;                        // Kugelradius
const SCHWERKRAFT = 1150;
const FLIPPER_R = 7, FLIPPER_L = 56, FLIPPER_W = 26;
const SCHRITT = 1 / 600;
const BAELLE = 3;
const RETTUNG = 4;                 // Sekunden Ballrettung nach dem Abschuss

// ------------------------------------------------------------------ Gemeinsamer Rahmen
const RAND = [[20, 705], [20, 95], [75, 32], [330, 32], [396, 98], [396, 705]];
const GRUNDWAENDE = [
  ...RAND.slice(1).map((p, i) => [RAND[i], p]),
  [[366, 705], [366, 175]],              // Abschussbahn
  [[20, 545], [114, 610]], [[366, 545], [272, 610]], // Führungen zu den Flippern
];
const spiegel = ([x, y]) => [386 - x, y];
const SCHLEUDERN = [
  { a: [52, 470], b: [100, 562], hinten: [[52, 470], [52, 535], [100, 562]] },
  { a: spiegel([52, 470]), b: spiegel([100, 562]), hinten: [spiegel([52, 470]), spiegel([52, 535]), spiegel([100, 562])] },
];
const ziel = (x, y, breite = 26, waagrecht = true) => (waagrecht ? [[x - breite / 2, y], [x + breite / 2, y]] : [[x, y - breite / 2], [x, y + breite / 2]]);

// ------------------------------------------------------------------ Tische
export const TISCHE = [
  {
    name: 'Sonnenaufgang', motto: 'Der freundliche Einstieg: drei Pilze, drei Ziele.',
    farben: { grund: P.aprikose, feld: P.pfirsich, linie: P.tinte, pilz: P.mandarine, kern: P.safran, ziel: P.rost, akzent: P.kuerbis, licht: P.safran, text: P.tinte },
    pilze: [[140, 215, 22], [246, 215, 22], [193, 300, 22]],
    ziele: [ziel(133, 140), ziel(193, 140), ziel(253, 140)],
    bahnen: [[110, 75], [193, 75], [276, 75]],
    waende: [],
    deko(ctx, f) {
      ctx.fillStyle = f.kern;
      ctx.beginPath(); ctx.arc(193, 420, 120, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = f.akzent; ctx.lineWidth = 6;
      for (let i = 0; i < 9; i++) {
        const a = Math.PI + (i + 0.5) * (Math.PI / 9);
        ctx.beginPath(); ctx.moveTo(193 + Math.cos(a) * 132, 420 + Math.sin(a) * 132); ctx.lineTo(193 + Math.cos(a) * 168, 420 + Math.sin(a) * 168); ctx.stroke();
      }
      streifen(ctx, 440, [f.akzent, f.licht, f.akzent]);
    },
  },
  {
    name: 'Kosmos', motto: 'Vier Planeten-Pilze im Rautenflug, Ziele an beiden Wänden.',
    farben: { grund: P.maron, feld: '#3A1A0C', linie: P.creme, pilz: P.safran, kern: P.koralle, ziel: P.koralle, akzent: P.mandarine, licht: P.safran, text: P.creme },
    pilze: [[193, 175, 18], [133, 255, 18], [253, 255, 18], [193, 335, 18]],
    ziele: [ziel(32, 260, 30, false), ziel(32, 310, 30, false), ziel(354, 260, 30, false), ziel(354, 310, 30, false)],
    bahnen: [[150, 72], [236, 72]],
    waende: [],
    deko(ctx, f) {
      ctx.fillStyle = f.licht;
      const r = zufall(7);
      for (let i = 0; i < 70; i++) { ctx.globalAlpha = 0.4 + r() * 0.6; ctx.fillRect(25 + r() * 340, 40 + r() * 600, 2, 2); }
      ctx.globalAlpha = 1;
      ctx.fillStyle = f.akzent;
      ctx.beginPath(); ctx.arc(300, 440, 34, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = f.licht; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.ellipse(300, 440, 58, 14, -0.35, 0, Math.PI * 2); ctx.stroke();
    },
  },
  {
    name: 'Rätselbüro', motto: 'Eine Insel in der Mitte, die Ziele sitzen an ihren Kanten.',
    farben: { grund: P.sand, feld: P.creme, linie: P.maron, pilz: P.karamell, kern: P.creme, ziel: P.zimt, akzent: P.kupfer, licht: P.honig, text: P.maron },
    pilze: [[100, 175, 18], [286, 175, 18]],
    ziele: [[[154, 236], [185, 205]], [[201, 205], [232, 236]], [[154, 264], [185, 295]], [[201, 295], [232, 264]]],
    bahnen: [[110, 75], [193, 75], [276, 75]],
    waende: [[[193, 210], [228, 250]], [[228, 250], [193, 290]], [[193, 290], [158, 250]], [[158, 250], [193, 210]]],
    deko(ctx, f) {
      ctx.strokeStyle = f.akzent; ctx.lineWidth = 10; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(193, 470, 46, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(226, 503); ctx.lineTo(262, 539); ctx.stroke();
      ctx.font = '120px Shrikhand, serif'; ctx.fillStyle = f.licht; ctx.textAlign = 'center';
      ctx.globalAlpha = 0.5; ctx.fillText('?', 193, 400); ctx.globalAlpha = 1;
    },
  },
  {
    name: 'Disco 1974', motto: 'Fünf kleine Pilze im Kreis, fünf Ziele unter der Discokugel.',
    farben: { grund: P.koralle, feld: P.safran, linie: P.tinte, pilz: P.koralle, kern: P.creme, ziel: P.maron, akzent: P.mandarine, licht: P.creme, text: P.tinte },
    pilze: Array.from({ length: 5 }, (_, i) => [193 + Math.cos(-Math.PI / 2 + i * 2 * Math.PI / 5) * 72, 255 + Math.sin(-Math.PI / 2 + i * 2 * Math.PI / 5) * 72, 15]),
    ziele: [ziel(85, 108, 24), ziel(139, 108, 24), ziel(193, 108, 24), ziel(247, 108, 24), ziel(301, 108, 24)],
    bahnen: [[193, 72]],
    waende: [],
    deko(ctx, f) {
      for (let y = 380; y < 640; y += 26) for (let x = 20; x < 366; x += 26) {
        if (((x + y) / 26) % 2 < 1) { ctx.fillStyle = f.akzent; ctx.fillRect(x, y, 26, 26); }
      }
      ctx.fillStyle = f.licht; ctx.beginPath(); ctx.arc(193, 255, 30, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = f.linie; ctx.lineWidth = 1.5;
      for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(163, 255 + i * 11); ctx.lineTo(223, 255 + i * 11); ctx.stroke(); }
    },
  },
  {
    name: 'Vulkan', motto: 'Ein wandernder Pilz über dem Krater, ein Trichter vor den Flippern.',
    farben: { grund: P.rost, feld: P.kuerbis, linie: P.tinte, pilz: P.safran, kern: P.koralle, ziel: P.creme, akzent: P.terrakotta, licht: P.safran, text: P.creme },
    pilze: [[193, 205, 20, 95, 1.3], [118, 305, 16], [268, 305, 16]],
    ziele: [ziel(95, 150, 24), ziel(155, 150, 24), ziel(231, 150, 24), ziel(291, 150, 24)],
    bahnen: [[110, 75], [276, 75]],
    waende: [[[20, 385], [72, 418]], [[366, 385], [314, 418]]],
    deko(ctx, f) {
      ctx.fillStyle = f.akzent;
      ctx.beginPath(); ctx.moveTo(70, 560); ctx.lineTo(160, 400); ctx.lineTo(226, 400); ctx.lineTo(316, 560); ctx.closePath(); ctx.fill();
      ctx.fillStyle = f.licht;
      ctx.beginPath(); ctx.moveTo(160, 400); ctx.lineTo(226, 400); ctx.lineTo(214, 430); ctx.lineTo(193, 418); ctx.lineTo(172, 432); ctx.closePath(); ctx.fill();
      for (const [x, y, r] of [[180, 360, 7], [208, 340, 5], [192, 318, 4]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
    },
  },
];

function zufall(saat) {
  let s = saat >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function streifen(ctx, y, farben) {
  farben.forEach((f, i) => { ctx.fillStyle = f; ctx.fillRect(20, y + i * 12, 346, 7); });
}

// ------------------------------------------------------------------ Geometrie
function naechsterPunkt(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return [ax + t * dx, ay + t * dy];
}

// ------------------------------------------------------------------ Zeichnen
/** Zeichnet einen Tisch (ohne laufendes Spiel auch als Vorschau oder Textur im Raum). */
export function maleTisch(ctx, breite, hoehe, nr, zustand = null) {
  const t = TISCHE[nr], f = t.farben;
  const m = Math.min(breite / B, hoehe / H);
  ctx.save();
  ctx.fillStyle = f.grund;
  ctx.fillRect(0, 0, breite, hoehe);
  ctx.translate((breite - B * m) / 2, (hoehe - H * m) / 2);
  ctx.scale(m, m);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // Spielfeld
  ctx.beginPath();
  RAND.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = f.feld;
  ctx.fill();
  ctx.save(); ctx.clip();
  t.deko(ctx, f);
  ctx.restore();
  // Bahnen oben
  const lichter = zustand?.lichter || [];
  t.bahnen.forEach(([x, y], i) => {
    ctx.fillStyle = lichter[i] ? f.licht : f.feld;
    ctx.strokeStyle = f.linie; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  });
  // Schleudern
  for (const s of SCHLEUDERN) {
    ctx.beginPath(); s.hinten.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
    ctx.fillStyle = (zustand?.blitz?.[`s${SCHLEUDERN.indexOf(s)}`] > 0) ? f.licht : f.akzent;
    ctx.fill(); ctx.strokeStyle = f.linie; ctx.lineWidth = 3; ctx.stroke();
  }
  // Wände
  ctx.strokeStyle = f.linie; ctx.lineWidth = 5;
  for (const [a, b] of [...GRUNDWAENDE, ...t.waende]) { ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); }
  // Ziele
  t.ziele.forEach(([a, b], i) => {
    if (zustand?.unten?.[i]) { ctx.strokeStyle = f.linie; ctx.globalAlpha = 0.25; ctx.lineWidth = 4; } else { ctx.strokeStyle = f.ziel; ctx.lineWidth = 9; }
    ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
    ctx.globalAlpha = 1;
  });
  // Pilze
  t.pilze.forEach((p, i) => {
    const [x, y] = zustand ? zustand.pilzPos[i] : [p[0], p[1]];
    const r = p[2];
    ctx.fillStyle = f.linie; ctx.beginPath(); ctx.arc(x + 3, y + 3, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = (zustand?.blitz?.[`p${i}`] > 0) ? f.licht : f.pilz;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = f.linie; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = f.kern; ctx.beginPath(); ctx.arc(x, y, r * 0.45, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  });
  // Flipper
  const flipper = zustand?.flipper || neueFlipper();
  for (const fl of flipper) {
    const tx = fl.px + Math.cos(fl.w) * FLIPPER_L, ty = fl.py + Math.sin(fl.w) * FLIPPER_L;
    ctx.strokeStyle = f.linie; ctx.lineWidth = FLIPPER_R * 2 + 5;
    ctx.beginPath(); ctx.moveTo(fl.px, fl.py); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.strokeStyle = f.akzent; ctx.lineWidth = FLIPPER_R * 2;
    ctx.beginPath(); ctx.moveTo(fl.px, fl.py); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.fillStyle = f.licht; ctx.beginPath(); ctx.arc(fl.px, fl.py, 4, 0, Math.PI * 2); ctx.fill();
  }
  // Abschussfeder
  const ladung = zustand?.ladung || 0;
  ctx.fillStyle = f.akzent; ctx.strokeStyle = f.linie; ctx.lineWidth = 3;
  ctx.fillRect(370, 678 + ladung * 18, 22, 24 - ladung * 18); ctx.strokeRect(370, 678 + ladung * 18, 22, 24 - ladung * 18);
  // Kugel
  if (zustand?.kugel) {
    const k = zustand.kugel;
    ctx.fillStyle = f.linie; ctx.beginPath(); ctx.arc(k.x + 2, k.y + 2, R, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#E9E2D6'; ctx.beginPath(); ctx.arc(k.x, k.y, R, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(k.x - 2.5, k.y - 2.5, 2.4, 0, Math.PI * 2); ctx.fill();
  }
  // Titel unten
  ctx.fillStyle = f.text; ctx.font = '22px Bangers, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(t.name.toUpperCase(), 193, 690);
  if (zustand?.meldung && zustand.meldungZeit > 0) {
    ctx.font = '44px Bangers, sans-serif';
    ctx.lineWidth = 7; ctx.strokeStyle = P.tinte; ctx.fillStyle = P.safran;
    ctx.strokeText(zustand.meldung, 193, 520); ctx.fillText(zustand.meldung, 193, 520);
  }
  ctx.restore();
}

function neueFlipper() {
  return [
    { px: 124, py: 618, ruhe: 0.45, hoch: -0.5, w: 0.45, om: 0, links: true, an: false },
    { px: 262, py: 618, ruhe: Math.PI - 0.45, hoch: Math.PI + 0.5, w: Math.PI - 0.45, om: 0, links: false, an: false },
  ];
}

function laden() {
  try {
    const d = JSON.parse(localStorage.getItem(SPEICHER));
    if (d && Array.isArray(d.rekorde)) return { rekorde: TISCHE.map((_, i) => Number(d.rekorde[i]) || 0), geschafft: TISCHE.map((_, i) => Boolean(d.geschafft?.[i])) };
  } catch { /* neu */ }
  return { rekorde: TISCHE.map(() => 0), geschafft: TISCHE.map(() => false) };
}

// ------------------------------------------------------------------ Spiel
export class Flipper extends Ebene {
  constructor(opt) {
    super({ ...opt, id: 'flipperebene', titel: 'Flipper' });
    this.overlay = opt.overlay;
    this.hud = opt.hud;
    this.daten = laden();
    this.nr = 0;
    this.spiel = null;
    this.laeuft = false;
  }

  kopfKnoepfe() {
    return [el('button', { class: 'knopf klein zweit', type: 'button', onclick: () => this._hilfe() }, 'Hilfe')];
  }

  baueInhalt() { this._auswahl(); }

  gezeigt() {
    if (this.spiel) this._partieAnsicht(); else this._auswahl();
  }

  verborgen() { this.laeuft = false; for (const f of this.spiel?.flipper || []) f.an = false; }

  _leeren(klasse) {
    this.laeuft = false;
    this.beobachter?.disconnect();
    this.inhalt.replaceChildren();
    this.inhalt.className = `spiel-inhalt ${klasse}`;
  }

  // ---------------------------------------------------------------- Auswahl
  _auswahl() {
    this._leeren('spiel-auswahl');
    const karten = TISCHE.map((t, i) => {
      const c = el('canvas', { width: 200, height: 300, class: 'flipper-vorschau', 'aria-hidden': 'true' });
      maleTisch(c.getContext('2d'), 200, 300, i);
      return el('button', { class: 'spiel-wahl flipper-wahl', type: 'button', onclick: () => this._starte(i) },
        c,
        el('strong', { text: `${i + 1}. ${t.name}${this.daten.geschafft[i] ? ' ★' : ''}` }),
        el('span', { text: t.motto }),
        el('span', { class: 'hinweis', text: this.daten.rekorde[i] ? `Rekord: ${this.daten.rekorde[i].toLocaleString('de-DE')}` : 'Noch kein Rekord' }));
    });
    this.inhalt.append(el('div', { class: 'spiele-raster flipper-raster' }, ...karten));
  }

  // ---------------------------------------------------------------- Partie
  _starte(nr) {
    this.nr = nr;
    const t = TISCHE[nr];
    this.spiel = {
      punkte: 0, baelle: BAELLE, faktor: 1, runden: 0,
      flipper: neueFlipper(),
      kugel: null, ladung: 0, laedt: false,
      unten: t.ziele.map(() => false), lichter: t.bahnen.map(() => false),
      blitz: {}, meldung: '', meldungZeit: 0, zeit: 0, rettungBis: 0,
      pilzPos: t.pilze.map((p) => [p[0], p[1]]), vorbei: false,
    };
    this._neueKugel();
    this.klang?.spiele('kassette-raus', { lautstaerke: 0.5 });
    this._partieAnsicht();
  }

  _neueKugel() {
    this.spiel.kugel = { x: 381, y: 668, vx: 0, vy: 0, aufFeder: true };
  }

  _partieAnsicht() {
    this._leeren('spiel-partie flipper-partie');
    this.canvas = el('canvas', { class: 'brett flipper-leinwand', 'aria-label': `Flippertisch ${TISCHE[this.nr].name}` });
    const flaeche = el('div', { class: 'brett-flaeche flipper-flaeche' }, this.canvas);
    flaeche.style.setProperty('--verhaeltnis', String(B / H));
    this.anzeige = el('div', { class: 'spiel-status flipper-anzeige' });
    const knopf = (text, an, aus, titel) => {
      const k = el('button', { class: 'knopf flipper-taste', type: 'button', title: titel }, text);
      k.addEventListener('pointerdown', (e) => { e.preventDefault(); an(); });
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) k.addEventListener(ev, aus);
      return k;
    };
    const seite = el('aside', { class: 'spiel-seite flipper-seite' },
      this.anzeige,
      el('div', { class: 'flipper-tasten' },
        knopf('◀', () => this._flipper(0, true), () => this._flipper(0, false), 'Linker Flipper (← oder A)'),
        knopf('Abschuss', () => this._feder(true), () => this._feder(false), 'Kugel abschießen (Leertaste halten)'),
        knopf('▶', () => this._flipper(1, true), () => this._flipper(1, false), 'Rechter Flipper (→ oder D)')),
      el('div', { class: 'spiel-knoepfe' },
        el('button', { class: 'knopf', type: 'button', onclick: () => this._starte(this.nr) }, '✦ Neues Spiel'),
        el('button', { class: 'knopf zweit', type: 'button', onclick: () => { this.spiel = null; this._auswahl(); } }, 'Andere Tische')));
    this.inhalt.append(flaeche, seite);
    // Touch: linke Hälfte linker Flipper, rechte Hälfte rechter Flipper (oder Feder, solange die Kugel darauf liegt)
    const finger = new Map();
    this.canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const r = this.canvas.getBoundingClientRect();
      const rechts = e.clientX > r.left + r.width / 2;
      const art = rechts && this.spiel?.kugel?.aufFeder ? 'feder' : rechts ? 1 : 0;
      finger.set(e.pointerId, art);
      this.canvas.setPointerCapture(e.pointerId);
      if (art === 'feder') this._feder(true); else this._flipper(art, true);
    });
    const los = (e) => {
      const art = finger.get(e.pointerId);
      if (art === undefined) return;
      finger.delete(e.pointerId);
      if (art === 'feder') this._feder(false); else this._flipper(art, false);
    };
    this.canvas.addEventListener('pointerup', los);
    this.canvas.addEventListener('pointercancel', los);
    this.beobachter = new ResizeObserver(() => this._groesse());
    this.beobachter.observe(flaeche);
    this._anzeigen();
    this.laeuft = true;
    this.letzte = performance.now();
    requestAnimationFrame((t) => this._schleife(t));
  }

  _groesse() {
    const r = this.canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const m = Math.min(r.width / B, r.height / H);
    this.canvas.width = Math.max(1, Math.round(B * m * dpr));
    this.canvas.height = Math.max(1, Math.round(H * m * dpr));
    this.canvas.style.width = `${B * m}px`;
    this.canvas.style.height = `${H * m}px`;
  }

  _anzeigen() {
    const s = this.spiel, t = TISCHE[this.nr];
    const offen = s.unten.filter((u) => !u).length;
    this.anzeige.replaceChildren(
      el('strong', { class: 'flipper-punkte', text: s.punkte.toLocaleString('de-DE') }),
      el('span', { text: s.vorbei ? 'Spiel vorbei' : `Kugel ${Math.min(BAELLE, BAELLE - s.baelle + 1)} von ${BAELLE} · Faktor ×${s.faktor}` }),
      el('span', { class: 'hinweis', text: `Auftrag: alle ${t.ziele.length} Ziele abräumen (noch ${offen})${s.runden ? ` · ${s.runden}× geschafft` : ''}` }),
      el('span', { class: 'hinweis', text: `Rekord: ${this.daten.rekorde[this.nr].toLocaleString('de-DE')}` }));
  }

  _flipper(i, an) {
    const f = this.spiel?.flipper[i];
    if (!f || f.an === an) return;
    f.an = an;
    if (an && !this.spiel.vorbei) {
      this.klang?.spiele('klick', { lautstaerke: 0.35 });
      // Bahnlichter wandern mit dem Flipper (wie bei echten Automaten)
      const l = this.spiel.lichter;
      if (l.length > 1) { if (i === 0) l.push(l.shift()); else l.unshift(l.pop()); }
    }
  }

  _feder(an) {
    const s = this.spiel;
    if (!s || s.vorbei) { if (an && s?.vorbei) this._starte(this.nr); return; }
    if (an) { if (s.kugel?.aufFeder) s.laedt = true; return; }
    if (s.laedt && s.kugel?.aufFeder) {
      s.kugel.y = 668;
      s.kugel.vy = -(1260 + 640 * s.ladung);
      s.kugel.aufFeder = false;
      s.rettungBis = s.zeit + RETTUNG;
      this.klang?.spiele('spiel-schlagen', { lautstaerke: 0.4 });
    }
    s.laedt = false;
    s.ladung = 0;
  }

  taste(e, runter) {
    const c = e.code;
    if (c === 'ArrowLeft' || c === 'KeyA' || c === 'ShiftLeft') { this._flipper(0, runter); return true; }
    if (c === 'ArrowRight' || c === 'KeyD' || c === 'ShiftRight') { this._flipper(1, runter); return true; }
    if (c === 'Space' || c === 'ArrowDown' || c === 'KeyS' || c === 'Enter') { if (!e.repeat || !runter) this._feder(runter); return true; }
    return false;
  }

  _schleife(jetzt) {
    if (!this.laeuft || !this.offen || !this.canvas) return;
    const dt = Math.min(0.05, (jetzt - this.letzte) / 1000);
    this.letzte = jetzt;
    const s = this.spiel;
    if (!s.vorbei) {
      let rest = dt;
      while (rest > 1e-6) { const h = Math.min(SCHRITT, rest); this._schritt(h); rest -= h; }
    }
    for (const k of Object.keys(s.blitz)) s.blitz[k] -= dt;
    s.meldungZeit -= dt;
    const ctx = this.canvas.getContext('2d');
    maleTisch(ctx, this.canvas.width, this.canvas.height, this.nr, s);
    requestAnimationFrame((t) => this._schleife(t));
  }

  _schritt(h) {
    const s = this.spiel, t = TISCHE[this.nr], k = s.kugel;
    s.zeit += h;
    if (s.laedt) s.ladung = Math.min(1, s.ladung + h * 1.3);
    // Flipper bewegen
    for (const f of s.flipper) {
      const zielW = f.an ? f.hoch : f.ruhe;
      const alt = f.w;
      const richtung = Math.sign(zielW - f.w);
      f.w += richtung * 26 * h;
      if ((richtung > 0 && f.w > zielW) || (richtung < 0 && f.w < zielW)) f.w = zielW;
      f.om = (f.w - alt) / h;
    }
    // Wandernde Pilze
    t.pilze.forEach((p, i) => { if (p[3]) s.pilzPos[i] = [p[0] + Math.sin(s.zeit * p[4]) * p[3], p[1]]; });
    if (!k) return;
    if (k.aufFeder) { k.x = 381; k.y = 668 + s.ladung * 18; k.vx = 0; k.vy = 0; return; }
    k.vy += SCHWERKRAFT * h;
    const v = Math.hypot(k.vx, k.vy);
    if (v > 1900) { k.vx *= 1900 / v; k.vy *= 1900 / v; }
    k.x += k.vx * h;
    k.y += k.vy * h;
    // Feder als Boden der Abschussbahn
    if (k.x > 366 && k.y > 668 && k.vy >= 0) { k.y = 668; k.vy = 0; k.vx = 0; k.aufFeder = true; return; }
    for (const [a, b] of [...GRUNDWAENDE, ...t.waende]) this._strecke(a, b, 0.45);
    SCHLEUDERN.forEach((sl, i) => {
      for (let j = 0; j < 3; j++) this._strecke(sl.hinten[j], sl.hinten[(j + 1) % 3], 0.45);
      if (this._strecke(sl.a, sl.b, 0.5, 320)) this._treffer(`s${i}`, 10, 'spiel-chip');
    });
    t.ziele.forEach((z, i) => {
      if (s.unten[i]) return;
      if (this._strecke(z[0], z[1], 0.35)) {
        s.unten[i] = true;
        this._treffer(`z${i}`, 250, 'spiel-setzen');
        if (s.unten.every(Boolean)) this._geschafft();
      }
    });
    s.pilzPos.forEach(([x, y], i) => {
      const r = t.pilze[i][2];
      const dx = k.x - x, dy = k.y - y, d = Math.hypot(dx, dy);
      if (d < r + R && d > 0) {
        const nx = dx / d, ny = dy / d;
        k.x = x + nx * (r + R); k.y = y + ny * (r + R);
        const vn = k.vx * nx + k.vy * ny;
        if (vn < 0) { k.vx -= 2 * vn * nx; k.vy -= 2 * vn * ny; }
        k.vx += nx * 380; k.vy += ny * 380;
        this._treffer(`p${i}`, 100, 'spiel-chip');
      }
    });
    for (const f of s.flipper) this._flipperStoss(f);
    t.bahnen.forEach(([x, y], i) => {
      if (Math.hypot(k.x - x, k.y - y) < 12 && !s.lichter[i]) {
        s.lichter[i] = true;
        this._treffer(`b${i}`, 50, 'klick');
        if (s.lichter.every(Boolean)) {
          s.faktor = Math.min(5, s.faktor + 1);
          s.lichter = s.lichter.map(() => false);
          this._meldung(`FAKTOR ×${s.faktor}!`);
        }
      }
    });
    if (k.y > H + 20) this._kugelWeg();
  }

  /** Kugel gegen Strecke; gibt true bei Berührung. stoss: zusätzlicher Schwung entlang der Normalen. */
  _strecke(a, b, abprall, stoss = 0) {
    const k = this.spiel.kugel;
    const [cx, cy] = naechsterPunkt(k.x, k.y, a, b);
    const dx = k.x - cx, dy = k.y - cy, d = Math.hypot(dx, dy);
    if (d >= R || d === 0) return false;
    const nx = dx / d, ny = dy / d;
    k.x = cx + nx * R; k.y = cy + ny * R;
    const vn = k.vx * nx + k.vy * ny;
    if (vn < 0) {
      k.vx -= (1 + abprall) * vn * nx; k.vy -= (1 + abprall) * vn * ny;
      if (stoss && vn < -60) { k.vx += nx * stoss; k.vy += ny * stoss; }
      return vn < -30;
    }
    return false;
  }

  _flipperStoss(f) {
    const k = this.spiel.kugel;
    const spitze = [f.px + Math.cos(f.w) * FLIPPER_L, f.py + Math.sin(f.w) * FLIPPER_L];
    const [cx, cy] = naechsterPunkt(k.x, k.y, [f.px, f.py], spitze);
    const dx = k.x - cx, dy = k.y - cy, d = Math.hypot(dx, dy);
    if (d >= R + FLIPPER_R || d === 0) return;
    const nx = dx / d, ny = dy / d;
    k.x = cx + nx * (R + FLIPPER_R); k.y = cy + ny * (R + FLIPPER_R);
    // Geschwindigkeit der Flipperoberfläche am Berührpunkt
    const sx = -f.om * (cy - f.py), sy = f.om * (cx - f.px);
    const rx = k.vx - sx, ry = k.vy - sy;
    const vn = rx * nx + ry * ny;
    if (vn < 0) { k.vx -= 1.35 * vn * nx; k.vy -= 1.35 * vn * ny; }
  }

  _treffer(schluessel, punkte, klang) {
    const s = this.spiel;
    if ((s.blitz[schluessel] || 0) > 0.12) return;
    s.blitz[schluessel] = 0.18;
    s.punkte += punkte * s.faktor;
    this.klang?.spiele(klang, { lautstaerke: 0.45 });
    this._anzeigen();
  }

  _meldung(text) { this.spiel.meldung = text; this.spiel.meldungZeit = 1.6; }

  _geschafft() {
    const s = this.spiel;
    s.runden++;
    s.punkte += 5000 * s.faktor;
    this._meldung('GESCHAFFT!');
    this.klang?.spiele('spiel-sieg', { lautstaerke: 0.5 });
    if (!this.daten.geschafft[this.nr]) { this.daten.geschafft[this.nr] = true; this._speichern(); }
    setTimeout(() => { if (this.spiel === s) { s.unten = s.unten.map(() => false); this._anzeigen(); } }, 1500);
  }

  _kugelWeg() {
    const s = this.spiel;
    if (s.zeit < s.rettungBis) {
      this._meldung('GERETTET!');
      this._neueKugel();
      return;
    }
    s.baelle--;
    s.faktor = 1;
    if (s.baelle > 0) {
      this._meldung('KUGEL WEG!');
      this.klang?.spiele('spiel-verloren', { lautstaerke: 0.35 });
      this._neueKugel();
    } else {
      s.kugel = null;
      s.vorbei = true;
      const rekord = s.punkte > this.daten.rekorde[this.nr];
      if (rekord) { this.daten.rekorde[this.nr] = s.punkte; this._speichern(); }
      this._meldung(rekord ? 'REKORD!' : 'AUS!');
      s.meldungZeit = 999;
      this.klang?.spiele(rekord ? 'spiel-sieg' : 'spiel-verloren', { lautstaerke: 0.5 });
    }
    this._anzeigen();
  }

  _speichern() {
    try { localStorage.setItem(SPEICHER, JSON.stringify(this.daten)); } catch { /* voll */ }
  }

  _hilfe() {
    const absatz = (t) => el('p', { text: t });
    this.overlay?.oeffnen('Flipper', el('div', { class: 'regeln' },
      absatz('Leertaste (oder ↓) halten spannt die Feder, loslassen schießt die Kugel ab. Je länger, desto fester.'),
      absatz('Linker Flipper: ← oder A, rechter Flipper: → oder D. Am Handy die linke oder rechte Hälfte des Tisches antippen.'),
      absatz('Jeder Tisch hat einen Auftrag: alle Ziele abräumen. Das bringt 5000 Punkte und einen Stern. Leuchten alle Lichter oben, steigt der Punktefaktor (bis ×5); die Lichter wandern mit dem Flipper.'),
      absatz(`Drei Kugeln pro Spiel. In den ersten ${RETTUNG} Sekunden nach dem Abschuss gibt es eine verlorene Kugel zurück.`),
      el('p', { class: 'hinweis', text: 'Rekorde und Sterne bleiben in diesem Browser gespeichert.' })));
  }
}
