// Der Grundriss: fünf Räume, Wände mit ovalen Space-Age-Durchgängen, Rund- und Panoramafenster.
import * as THREE from 'three';
import { P } from './palette.js';
import { toon, flach, muster } from './material.js';
import { G, teil, gruppe } from './bau.js';
import { ohneKontur } from './nachbearbeitung.js';

export const HOEHE = 3.0;
export const DICKE = 0.2;
export const TUER_BREITE = 1.25;
export const TUER_HOEHE = 2.4;

export const RAEUME = {
  wohnzimmer: { name: 'Wohnzimmer', x0: -5, x1: 5, z0: -6, z1: 6, boden: 'teppich' },
  kueche: { name: 'Küche', x0: -11, x1: -5, z0: -6, z1: 0, boden: 'fliese' },
  bad: { name: 'Bad', x0: -11, x1: -5, z0: 0, z1: 6, boden: 'fliese' },
  arbeitszimmer: { name: 'Arbeitszimmer', x0: 5, x1: 11, z0: -6, z1: 0, boden: 'holz' },
  schlafzimmer: { name: 'Schlafzimmer', x0: 5, x1: 11, z0: 0, z1: 6, boden: 'teppich' },
};

export const TUEREN = [
  { x: -5, z: -3, raeume: ['wohnzimmer', 'kueche'] },
  { x: -5, z: 3, raeume: ['wohnzimmer', 'bad'] },
  { x: 5, z: -3, raeume: ['wohnzimmer', 'arbeitszimmer'] },
  { x: 5, z: 3, raeume: ['wohnzimmer', 'schlafzimmer'] },
];

export function raumBei(x, z) {
  for (const [id, r] of Object.entries(RAEUME)) {
    if (x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1) return id;
  }
  return null;
}

function stile() {
  // Jeder Raum hat seinen eigenen Orangeton: Wohnzimmer Kürbis, Küche Safran, Bad Koralle, Büro Karamell, Schlafzimmer Terrakotta.
  const decke = (a, b, c) => toon(a, { map: muster('putz', [a, b, c], 0.6), emissive: a, leuchten: 0.38 });
  return {
    wohnzimmer: {
      wand: toon('#FFFFFF', { map: muster('kreise', [P.pfirsich, P.aprikose, P.honig], 1.1) }),
      boden: toon('#FFFFFF', { map: muster('teppich', [P.kuerbis, P.rost, P.orange], 0.8) }),
      decke: decke(P.creme, P.pfirsich, P.papier),
    },
    kueche: {
      wand: toon('#FFFFFF', { map: muster('wellen', [P.safran, P.aprikose, P.honig], 1.0) }),
      boden: toon('#FFFFFF', { map: muster('karo', [P.creme, P.kuerbis, P.maron], 1.0) }),
      decke: decke(P.papier, P.creme, P.pfirsich),
    },
    bad: {
      wand: toon('#FFFFFF', { map: muster('waben', [P.pfirsich, P.koralle, P.creme], 0.9) }),
      boden: toon('#FFFFFF', { map: muster('karo', [P.pfirsich, P.koralle, P.terrakotta], 0.6) }),
      decke: decke(P.papier, P.pfirsich, P.creme),
    },
    arbeitszimmer: {
      wand: toon('#FFFFFF', { map: muster('streifen', [P.sand, P.honig, P.karamell], 1.2) }),
      boden: toon('#FFFFFF', { map: muster('dielen', [P.kupfer, P.karamell, P.zimt], 1.6) }),
      decke: decke(P.creme, P.sand, P.papier),
    },
    schlafzimmer: {
      wand: toon('#FFFFFF', { map: muster('blumen', [P.koralle, P.pfirsich, P.safran], 1.0) }),
      boden: toon('#FFFFFF', { map: muster('teppich', [P.terrakotta, P.zimt, P.rost], 0.8) }),
      decke: decke(P.pfirsich, P.aprikose, P.creme),
    },
  };
}

// Wände: achse x = verläuft entlang x (z fest), Seiten nord/sued; achse z = entlang z (x fest), Seiten west/ost.
const WAENDE = [
  { achse: 'x', z: -6, von: -11, bis: -5, sued: 'kueche' },
  { achse: 'x', z: -6, von: -5, bis: 5, sued: 'wohnzimmer',
    oeffnungen: [{ art: 'fenster', mitte: 0, unten: 0.5, breite: 7.4, hoehe: 2.15, radius: 0.95, sprossen: 3 }] },
  { achse: 'x', z: -6, von: 5, bis: 11, sued: 'arbeitszimmer',
    oeffnungen: [{ art: 'fenster', mitte: 8, unten: 1.05, breite: 2.6, hoehe: 1.45, radius: 0.55, sprossen: 1 }] },
  { achse: 'x', z: 6, von: -11, bis: -5, nord: 'bad' },
  { achse: 'x', z: 6, von: -5, bis: 5, nord: 'wohnzimmer',
    oeffnungen: [{ art: 'rund', mitte: 2.6, y: 1.75, radius: 0.55 }] },
  { achse: 'x', z: 6, von: 5, bis: 11, nord: 'schlafzimmer',
    oeffnungen: [{ art: 'rund', mitte: 7.6, y: 1.65, radius: 0.85 }] },
  { achse: 'x', z: 0, von: -11, bis: -5, nord: 'kueche', sued: 'bad' },
  { achse: 'x', z: 0, von: 5, bis: 11, nord: 'arbeitszimmer', sued: 'schlafzimmer' },
  { achse: 'z', x: -11, von: -6, bis: 0, ost: 'kueche', oeffnungen: [{ art: 'rund', mitte: -3.2, y: 1.7, radius: 0.62 }] },
  { achse: 'z', x: -11, von: 0, bis: 6, ost: 'bad', oeffnungen: [{ art: 'rund', mitte: 3.3, y: 1.8, radius: 0.45 }] },
  { achse: 'z', x: 11, von: -6, bis: 0, west: 'arbeitszimmer' },
  { achse: 'z', x: 11, von: 0, bis: 6, west: 'schlafzimmer' },
  { achse: 'z', x: -5, von: -6, bis: 0, west: 'kueche', ost: 'wohnzimmer', oeffnungen: [{ art: 'tuer', mitte: -3 }] },
  { achse: 'z', x: -5, von: 0, bis: 6, west: 'bad', ost: 'wohnzimmer', oeffnungen: [{ art: 'tuer', mitte: 3 }] },
  { achse: 'z', x: 5, von: -6, bis: 0, west: 'wohnzimmer', ost: 'arbeitszimmer', oeffnungen: [{ art: 'tuer', mitte: -3 }] },
  { achse: 'z', x: 5, von: 0, bis: 6, west: 'wohnzimmer', ost: 'schlafzimmer', oeffnungen: [{ art: 'tuer', mitte: 3 }] },
];

function rundRechteck(pfad, x0, y0, x1, y1, r) {
  pfad.moveTo(x0 + r, y0);
  pfad.lineTo(x1 - r, y0);
  pfad.absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0, false);
  pfad.lineTo(x1, y1 - r);
  pfad.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2, false);
  pfad.lineTo(x0 + r, y1);
  pfad.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, false);
  pfad.lineTo(x0, y0 + r);
  pfad.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false);
  return pfad;
}

function wandForm(L, H, oeffnungen) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  const tueren = oeffnungen.filter((o) => o.art === 'tuer').sort((a, b) => a.lx - b.lx);
  for (const t of tueren) {
    const r = TUER_BREITE / 2, x0 = t.lx - r, x1 = t.lx + r, hs = TUER_HOEHE - r;
    s.lineTo(x0, 0);
    s.lineTo(x0, hs);
    s.absarc(t.lx, hs, r, Math.PI, 0, true);
    s.lineTo(x1, 0);
  }
  s.lineTo(L, 0);
  s.lineTo(L, H);
  s.lineTo(0, H);
  s.lineTo(0, 0);
  for (const o of oeffnungen) {
    if (o.art === 'fenster') {
      s.holes.push(rundRechteck(new THREE.Path(), o.lx - o.breite / 2, o.unten, o.lx + o.breite / 2, o.unten + o.hoehe, o.radius));
    } else if (o.art === 'rund') {
      const p = new THREE.Path();
      p.absarc(o.lx, o.y, o.radius, 0, Math.PI * 2, false);
      s.holes.push(p);
    }
  }
  return s;
}

function rahmenForm(o, f) {
  if (o.art === 'tuer') {
    const r = TUER_BREITE / 2, hs = TUER_HOEHE - r, x0 = o.lx - r, x1 = o.lx + r;
    const s = new THREE.Shape();
    s.moveTo(x0 - f, 0);
    s.lineTo(x0 - f, hs);
    s.absarc(o.lx, hs, r + f, Math.PI, 0, true);
    s.lineTo(x1 + f, 0);
    s.lineTo(x1, 0);
    s.lineTo(x1, hs);
    s.absarc(o.lx, hs, r, 0, Math.PI, false);
    s.lineTo(x0, 0);
    s.lineTo(x0 - f, 0);
    return s;
  }
  if (o.art === 'rund') {
    const s = new THREE.Shape();
    s.absarc(o.lx, o.y, o.radius + f, 0, Math.PI * 2, false);
    const loch = new THREE.Path();
    loch.absarc(o.lx, o.y, o.radius, 0, Math.PI * 2, true);
    s.holes.push(loch);
    return s;
  }
  const x0 = o.lx - o.breite / 2, x1 = o.lx + o.breite / 2;
  const s = rundRechteck(new THREE.Shape(), x0 - f, o.unten - f, x1 + f, o.unten + o.hoehe + f, o.radius + f);
  s.holes.push(rundRechteck(new THREE.Path(), x0, o.unten, x1, o.unten + o.hoehe, o.radius));
  return s;
}

let glanzTextur = null;
function glanz() {
  if (glanzTextur) return glanzTextur;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.strokeStyle = 'rgba(255,248,236,0.95)';
  ctx.lineCap = 'round';
  for (const [x, w] of [[70, 18], [118, 8], [180, 5]]) {
    ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(x - 50, 210); ctx.lineTo(x + 40, 60); ctx.stroke();
  }
  glanzTextur = new THREE.CanvasTexture(c);
  glanzTextur.colorSpace = THREE.SRGBColorSpace;
  return glanzTextur;
}

function wand(def, stil, wurzel, waende) {
  const L = def.bis - def.von;
  const oeffnungen = (def.oeffnungen || []).map((o) => ({ ...o, lx: o.mitte - def.von }));
  const form = wandForm(L, HOEHE, oeffnungen);
  const g = gruppe(wurzel);
  if (def.achse === 'x') g.position.set(def.von, 0, def.z);
  else { g.position.set(def.x, 0, def.von); g.rotation.y = -Math.PI / 2; }

  const plusRaum = def.achse === 'x' ? def.sued : def.west;
  const minusRaum = def.achse === 'x' ? def.nord : def.ost;
  const laibung = toon(P.kuerbis);
  const aussen = toon(P.rost);
  const extr = { depth: DICKE / 2, bevelEnabled: false, curveSegments: 32 };
  const geoPlus = new THREE.ExtrudeGeometry(form, extr);
  const geoMinus = geoPlus.clone();
  geoMinus.translate(0, 0, -DICKE / 2);
  const plus = new THREE.Mesh(geoPlus, [plusRaum ? stil[plusRaum].wand : aussen, laibung]);
  const minus = new THREE.Mesh(geoMinus, [minusRaum ? stil[minusRaum].wand : aussen, laibung]);
  g.add(plus, minus);
  waende.push(plus, minus);

  // Rahmen um Öffnungen
  const rahmenMat = toon(P.rost);
  for (const o of oeffnungen) {
    const f = o.art === 'tuer' ? 0.11 : 0.09;
    const tiefe = DICKE + 0.07;
    const rg = new THREE.ExtrudeGeometry(rahmenForm(o, f), { depth: tiefe, bevelEnabled: false, curveSegments: 32 });
    rg.translate(0, 0, -tiefe / 2);
    teil(g, rg, rahmenMat);
    if (o.art !== 'tuer') {
      // Glanzstriche auf dem Glas
      let glasGeo;
      if (o.art === 'rund') glasGeo = new THREE.CircleGeometry(o.radius, 40);
      else glasGeo = new THREE.ShapeGeometry(rundRechteck(new THREE.Shape(), -o.breite / 2, 0, o.breite / 2, o.hoehe, o.radius), 24);
      const uv = glasGeo.attributes.uv;
      const pos = glasGeo.attributes.position;
      glasGeo.computeBoundingBox();
      const bb = glasGeo.boundingBox;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, (pos.getX(i) - bb.min.x) / (bb.max.x - bb.min.x), (pos.getY(i) - bb.min.y) / (bb.max.y - bb.min.y));
      }
      const glas = new THREE.Mesh(glasGeo, flach('#FFFFFF', { map: glanz(), transparent: true, deckkraft: 0.55 }));
      glas.position.set(o.lx, o.art === 'rund' ? o.y : o.unten, 0);
      ohneKontur(glas);
      g.add(glas);
      if (o.art === 'fenster') {
        // Fensterbank innen
        const seite = plusRaum ? 1 : -1;
        teil(g, G.kiste(o.breite - o.radius * 0.6, 0.06, 0.24, 0.02), rahmenMat, [o.lx, o.unten - 0.03, seite * (DICKE / 2 + 0.08)]);
        for (let i = 1; i <= (o.sprossen || 0); i++) {
          const x = o.lx - o.breite / 2 + (o.breite / (o.sprossen + 1)) * i;
          teil(g, G.box(0.06, o.hoehe - 0.02, 0.06), rahmenMat, [x, o.unten + o.hoehe / 2, 0]);
        }
        if (o.sprossen) teil(g, G.box(o.breite - 0.1, 0.05, 0.05), rahmenMat, [o.lx, o.unten + o.hoehe * 0.62, 0]);
      } else {
        // Bullauge: Kreuzsprosse
        teil(g, G.box(o.radius * 2, 0.045, 0.05), rahmenMat, [o.lx, o.y, 0]);
        teil(g, G.box(0.045, o.radius * 2, 0.05), rahmenMat, [o.lx, o.y, 0]);
      }
    }
  }

  // Sockelleisten
  const sockel = toon(P.zimt);
  for (const [raum, seite] of [[plusRaum, 1], [minusRaum, -1]]) {
    if (!raum) continue;
    let x = 0;
    const stuecke = [];
    for (const t of oeffnungen.filter((o) => o.art === 'tuer').sort((a, b) => a.lx - b.lx)) {
      stuecke.push([x, t.lx - TUER_BREITE / 2 - 0.11]);
      x = t.lx + TUER_BREITE / 2 + 0.11;
    }
    stuecke.push([x, L]);
    for (const [a, b] of stuecke) {
      if (b - a < 0.05) continue;
      teil(g, G.box(b - a, 0.13, 0.03), sockel, [(a + b) / 2, 0.065, seite * (DICKE / 2 + 0.015)]);
    }
  }
  return g;
}

export function baueWohnung(szene) {
  const stil = stile();
  const wurzel = new THREE.Group();
  wurzel.name = 'architektur';
  szene.add(wurzel);
  const boeden = [];
  const waende = [];

  for (const [id, r] of Object.entries(RAEUME)) {
    const b = r.x1 - r.x0, t = r.z1 - r.z0;
    const geo = new THREE.PlaneGeometry(b, t);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * b, uv.getY(i) * t);
    const boden = teil(wurzel, geo, stil[id].boden, [(r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2], [-Math.PI / 2, 0, 0]);
    boden.userData.boden = id;
    boeden.push(boden);
    const dGeo = new THREE.PlaneGeometry(b, t);
    const dUv = dGeo.attributes.uv;
    for (let i = 0; i < dUv.count; i++) dUv.setXY(i, dUv.getX(i) * b, dUv.getY(i) * t);
    const decke = teil(wurzel, dGeo, stil[id].decke, [(r.x0 + r.x1) / 2, HOEHE, (r.z0 + r.z1) / 2], [Math.PI / 2, 0, 0]);
    decke.userData.decke = id;
  }
  for (const def of WAENDE) wand(def, stil, wurzel, waende);

  // Eingangstür (geschlossen, Deko) an der Vorderwand des Wohnzimmers
  const tuer = gruppe(wurzel, [-2.4, 0, 6 - DICKE / 2 - 0.035], Math.PI);
  const tuerForm = new THREE.Shape();
  tuerForm.moveTo(-0.55, 0); tuerForm.lineTo(-0.55, 1.75); tuerForm.absarc(0, 1.75, 0.55, Math.PI, 0, true);
  tuerForm.lineTo(0.55, 0); tuerForm.lineTo(-0.55, 0);
  const tuerGeo = new THREE.ExtrudeGeometry(tuerForm, { depth: 0.06, bevelEnabled: false, curveSegments: 28 });
  tuerGeo.translate(0, 0, -0.03);
  teil(tuer, tuerGeo, toon(P.kuerbis));
  teil(tuer, G.torus(0.17, 0.035, 10, 32), toon(P.rost), [0, 1.72, 0.04]);
  teil(tuer, G.scheibe(0.17), toon(P.safran), [0, 1.72, 0.035]);
  teil(tuer, G.kugel(0.05), toon(P.safran), [0.4, 1.0, 0.07]);
  for (let i = 0; i < 3; i++) teil(tuer, G.box(0.8, 0.04, 0.02), toon(P.rost), [0, 0.45 + i * 0.22, 0.035]);
  tuer.userData.eingang = true;

  return { wurzel, boeden, waende, eingangstuer: tuer };
}

/** Begehbare Flächen (Rauminneres + Durchgänge) für die Navigation. */
export function begehbareFlaechen(radius) {
  const flaechen = [];
  const rand = DICKE / 2 + radius;
  for (const r of Object.values(RAEUME)) {
    flaechen.push({ x0: r.x0 + rand, x1: r.x1 - rand, z0: r.z0 + rand, z1: r.z1 - rand });
  }
  for (const t of TUEREN) {
    const halb = TUER_BREITE / 2 - radius;
    flaechen.push({ x0: t.x - rand - 0.05, x1: t.x + rand + 0.05, z0: t.z - halb, z1: t.z + halb });
  }
  return flaechen;
}
