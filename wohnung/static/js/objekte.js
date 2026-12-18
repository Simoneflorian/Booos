// Die interaktiven Gegenstände. Jeder hat einen Kassettenschacht (Slot), einen Standplatz für die Kamera
// und kleine Animationen, die zeigen, was er gerade tut.
import * as THREE from 'three';
import { P } from './palette.js';
import { toon, flach, schild, malflaeche, muster } from './material.js';
import { G, teil, gruppe, verschmelzen } from './bau.js';
import { ohneKontur } from './nachbearbeitung.js';
import { steinGruppe, FORMEN, FARBEN, PLATTE } from './bauecke.js';
import { maleTisch } from './flipper.js';
import { tulpentisch, tulpenstuhl, tulpenfuss, zifferblatt } from './moebel.js';

const PI = Math.PI;
const lerp = (a, b, t) => a + (b - a) * t;
const naeher = (wert, ziel, dt, tempo = 6) => wert + (ziel - wert) * (1 - Math.exp(-dt * tempo));

function zufall(saat) {
  let s = saat >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function beweglich(o) { o.userData.beweglich = true; return o; }

function huelle(g, groesse, pos) {
  const m = new THREE.Mesh(G.box(groesse[0], groesse[1], groesse[2]), new THREE.MeshBasicMaterial());
  m.position.set(pos[0], pos[1], pos[2]);
  m.visible = false;
  m.userData.huelle = true;
  g.add(m);
  return m;
}

// ------------------------------------------------------------------ Kassetten
const etikettCache = new Map();
export function kassettenEtikett(etikett, farbe) {
  const schluessel = etikett + '|' + farbe;
  if (etikettCache.has(schluessel)) return etikettCache.get(schluessel);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 160;
  zeichneKassette(c.getContext('2d'), 0, 0, 256, 160, etikett, farbe);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  etikettCache.set(schluessel, t);
  return t;
}

function rund(ctx, x, y, b, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + b - r, y); ctx.quadraticCurveTo(x + b, y, x + b, y + r);
  ctx.lineTo(x + b, y + h - r); ctx.quadraticCurveTo(x + b, y + h, x + b - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function zeichneKassette(ctx, x, y, b, h, etikett, farbe) {
  const s = b / 256;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, h / 160);
  ctx.fillStyle = farbe; rund(ctx, 0, 0, 256, 160, 16); ctx.fill();
  ctx.lineWidth = 5; ctx.strokeStyle = P.tinte; ctx.stroke();
  ctx.fillStyle = P.papier; rund(ctx, 16, 12, 224, 76, 10); ctx.fill();
  ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = farbe; ctx.fillRect(24, 64, 208, 6); ctx.fillRect(24, 74, 208, 4);
  ctx.fillStyle = P.tinte; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let px = 40;
  ctx.font = `${px}px Bangers, sans-serif`;
  while (ctx.measureText(etikett).width > 200 && px > 14) { px -= 2; ctx.font = `${px}px Bangers, sans-serif`; }
  ctx.fillText(etikett, 128, 40);
  ctx.fillStyle = P.tinte; rund(ctx, 62, 96, 132, 36, 18); ctx.fill();
  for (const cx of [94, 162]) {
    ctx.fillStyle = P.creme; ctx.beginPath(); ctx.arc(cx, 114, 13, 0, PI * 2); ctx.fill();
    ctx.fillStyle = P.tinte;
    for (let i = 0; i < 6; i++) {
      const w = (i / 6) * PI * 2;
      ctx.fillRect(cx + Math.cos(w) * 7 - 2, 114 + Math.sin(w) * 7 - 2, 4, 4);
    }
  }
  ctx.fillStyle = 'rgba(43,19,9,0.25)';
  ctx.beginPath(); ctx.moveTo(40, 160); ctx.lineTo(58, 140); ctx.lineTo(198, 140); ctx.lineTo(216, 160); ctx.fill();
  ctx.restore();
}

export function baueKassette(eintrag) {
  const g = new THREE.Group();
  const farbe = eintrag?.farbe || P.creme;
  const t = kassettenEtikett(eintrag?.etikett || 'LEER', farbe);
  teil(g, G.kiste(0.105, 0.066, 0.013, 0.004), toon(farbe, { eigen: true }));
  teil(g, G.ebene(0.104, 0.065), toon('#FFFFFF', { map: t, eigen: true }), [0, 0, 0.0068]);
  teil(g, G.ebene(0.104, 0.065), toon('#FFFFFF', { map: t, eigen: true }), [0, 0, -0.0068], [0, PI, 0]);
  return g;
}

/** Ein Kassettenschacht: kleines Deck, in das die Kassette von oben gesteckt wird. */
function schacht(g, pos, rotY = 0) {
  const s = gruppe(g, pos, rotY);
  teil(s, G.kiste(0.16, 0.036, 0.055, 0.012), toon(P.maron), [0, 0.018, 0]);
  teil(s, G.box(0.118, 0.003, 0.02), toon(P.tinte), [0, 0.0365, 0]);
  const lampe = teil(s, G.kugel(0.007, 10, 8), toon(P.safran, { emissive: P.safran, leuchten: 0.2, eigen: true }), [0.066, 0.037, 0.014]);
  lampe.material.userData.eigenLeuchten = true;
  beweglich(lampe);
  const halter = beweglich(gruppe(s, [0, 0.036, 0]));
  return { gruppe: s, halter, lampe, kassette: null, wechsel: null };
}

// ------------------------------------------------------------------ Hilfstexturen
function bonTextur() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 192;
  const ctx = c.getContext('2d');
  ctx.fillStyle = P.papier; ctx.fillRect(0, 0, 64, 192);
  ctx.fillStyle = 'rgba(43,19,9,0.55)';
  ctx.fillRect(14, 12, 36, 6);
  for (let i = 0; i < 12; i++) {
    const y = 30 + i * 11;
    ctx.fillRect(8, y, 22 + (i * 7) % 14, 3);
    ctx.fillRect(44, y, 12, 3);
  }
  ctx.fillRect(8, 168, 48, 2);
  ctx.fillRect(36, 176, 20, 5);
  for (let x = 0; x < 64; x += 8) { ctx.beginPath(); ctx.moveTo(x, 192); ctx.lineTo(x + 4, 186); ctx.lineTo(x + 8, 192); ctx.fillStyle = P.creme; ctx.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function spielbrettTextur() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  maleAbenteuerkarte(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Die Abenteuerkarte, die ohne laufendes Brettspiel auf dem Tisch liegt. */
function maleAbenteuerkarte(ctx) {
  ctx.setLineDash([]);
  ctx.fillStyle = P.pfirsich; ctx.fillRect(0, 0, 512, 512);
  const r = zufall(11);
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = r() > 0.5 ? 'rgba(255,184,112,0.6)' : 'rgba(235,201,154,0.6)';
    ctx.beginPath(); ctx.arc(r() * 512, r() * 512, 20 + r() * 50, 0, PI * 2); ctx.fill();
  }
  // Berge
  for (let i = 0; i < 6; i++) {
    const x = 60 + i * 38, y = 110 + (i % 2) * 22;
    ctx.fillStyle = P.terrakotta; ctx.beginPath(); ctx.moveTo(x - 30, y + 30); ctx.lineTo(x, y - 22); ctx.lineTo(x + 30, y + 30); ctx.fill();
    ctx.fillStyle = P.creme; ctx.beginPath(); ctx.moveTo(x - 9, y - 6); ctx.lineTo(x, y - 22); ctx.lineTo(x + 9, y - 6); ctx.fill();
  }
  // See
  ctx.fillStyle = P.koralle; ctx.beginPath(); ctx.ellipse(370, 330, 70, 44, 0.3, 0, PI * 2); ctx.fill();
  // Burg
  ctx.fillStyle = P.rost; ctx.fillRect(380, 80, 70, 60);
  for (let i = 0; i < 4; i++) ctx.fillRect(380 + i * 20, 68, 12, 14);
  ctx.fillStyle = P.tinte; ctx.fillRect(408, 110, 14, 30);
  // Pfad
  ctx.setLineDash([14, 10]); ctx.lineWidth = 7; ctx.strokeStyle = P.kuerbis;
  ctx.beginPath(); ctx.moveTo(40, 470); ctx.bezierCurveTo(180, 420, 120, 260, 260, 240); ctx.bezierCurveTo(380, 220, 330, 150, 410, 145); ctx.stroke();
  ctx.setLineDash([]);
  // Raster
  ctx.strokeStyle = 'rgba(43,19,9,0.25)'; ctx.lineWidth = 2;
  for (let i = 0; i <= 8; i++) {
    ctx.beginPath(); ctx.moveTo(i * 64, 0); ctx.lineTo(i * 64, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * 64); ctx.lineTo(512, i * 64); ctx.stroke();
  }
  // Windrose
  ctx.fillStyle = P.rost; ctx.beginPath(); ctx.moveTo(90, 330); ctx.lineTo(102, 370); ctx.lineTo(90, 410); ctx.lineTo(78, 370); ctx.fill();
  ctx.beginPath(); ctx.moveTo(50, 370); ctx.lineTo(90, 358); ctx.lineTo(130, 370); ctx.lineTo(90, 382); ctx.fill();
  ctx.lineWidth = 12; ctx.strokeStyle = P.rost; ctx.strokeRect(6, 6, 500, 500);
}

function kartenRueckseite() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 90;
  const ctx = c.getContext('2d');
  ctx.fillStyle = P.maron; ctx.fillRect(0, 0, 64, 90);
  ctx.fillStyle = P.rost; ctx.fillRect(5, 5, 54, 80);
  ctx.fillStyle = P.safran; ctx.beginPath(); ctx.ellipse(32, 45, 18, 28, 0, 0, PI * 2); ctx.fill();
  ctx.fillStyle = P.kuerbis; ctx.beginPath(); ctx.ellipse(32, 45, 10, 18, 0, 0, PI * 2); ctx.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

class Spirale extends THREE.Curve {
  constructor(pfad, radius, windungen) {
    super();
    this.pfad = pfad; this.radius = radius; this.windungen = windungen;
  }
  getPoint(t, ziel = new THREE.Vector3()) {
    const p = this.pfad.getPoint(t);
    const tan = this.pfad.getTangent(t);
    const hilfe = Math.abs(tan.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const n = new THREE.Vector3().crossVectors(tan, hilfe).normalize();
    const b = new THREE.Vector3().crossVectors(tan, n).normalize();
    const w = t * this.windungen * PI * 2;
    return ziel.copy(p).addScaledVector(n, Math.cos(w) * this.radius).addScaledVector(b, Math.sin(w) * this.radius);
  }
}

// ------------------------------------------------------------------ Bauanleitungen
// Jede Funktion bekommt (eltern, nav) und liefert {gruppe, schacht, anker, blick, update, ...}.

function aktenordner(eltern, nav) {
  const g = gruppe(eltern, [10.71, 0, -3.0], -PI / 2);
  const holz = toon(P.kupfer);
  for (const x of [-1.2, 1.2]) teil(g, G.kiste(0.04, 1.92, 0.38, 0.01), holz, [x, 0.96, 0]);
  for (const y of [0.02, 0.66, 1.3, 1.9]) teil(g, G.kiste(2.44, 0.035, 0.38, 0.01), holz, [0, y, 0]);
  teil(g, G.box(2.4, 1.9, 0.02), toon(P.zimt), [0, 0.95, -0.18]);
  const farben = [P.mandarine, P.aprikose, P.kuerbis, P.honig, P.koralle, P.safran, P.karamell];
  const etikett = toon(P.papier), ring = toon(P.tinte);
  const r = zufall(5);
  for (const [boden, y0] of [[0, 0.0375], [1, 0.6775]]) {
    let x = -1.16, i = 0;
    while (x < 1.1) {
      const b = 0.074;
      if (boden === 0 && x > -0.12 && x < 0.08) { x = 0.09; continue; }
      if (r() < 0.06 && x < 0.9) {
        teil(g, G.kiste(b, 0.31, 0.28, 0.008), toon(farben[i % farben.length]), [x + 0.1, y0 + 0.15, 0.02], [0, 0, -0.32]);
        x += 0.21; i++; continue;
      }
      const f = toon(farben[(i * 3 + boden * 2) % farben.length]);
      teil(g, G.kiste(b, 0.31, 0.28, 0.008), f, [x + b / 2, y0 + 0.155, 0.03]);
      teil(g, G.box(0.05, 0.1, 0.004), etikett, [x + b / 2, y0 + 0.215, 0.171]);
      teil(g, G.torus(0.012, 0.0035, 6, 14), ring, [x + b / 2, y0 + 0.075, 0.171]);
      x += b + 0.003; i++;
    }
  }
  // Hauptordner (kippt heraus, wenn aktiv)
  const scharnier = beweglich(gruppe(g, [0, 0.0375, 0.17]));
  teil(scharnier, G.kiste(0.085, 0.32, 0.28, 0.008), toon(P.kuerbis), [0, 0.16, -0.14]);
  teil(scharnier, G.ebene(0.06, 0.2), toon('#FFFFFF', { map: schild('ANTRÄGE', { breite: 64, hoehe: 220, drehen: true, grund: P.papier }) }), [0, 0.19, 0.0015]);
  teil(scharnier, G.torus(0.013, 0.004, 6, 14), ring, [0, 0.055, 0.001]);
  // Ablageboxen
  for (let i = 0; i < 3; i++) {
    teil(g, G.kiste(0.3, 0.24, 0.3, 0.02), toon([P.safran, P.aprikose, P.mandarine][i]), [-0.75 + i * 0.36, 1.3175 + 0.12, 0.0]);
    teil(g, G.ebene(0.2, 0.06), toon('#FFFFFF', { map: schild(['FRISTEN', 'BESCHEIDE', 'FORMULARE'][i], { grund: P.papier }) }), [-0.75 + i * 0.36, 1.46, 0.151]);
  }
  // Stempel, Stempelkissen, Papierstapel oben
  const st = gruppe(g, [0.55, 1.918, 0.05]);
  teil(st, G.kiste(0.12, 0.02, 0.08, 0.008), toon(P.maron), [0.12, 0.01, 0]);
  teil(st, G.box(0.1, 0.004, 0.06), toon(P.rost), [0.12, 0.021, 0]);
  teil(st, G.kiste(0.06, 0.025, 0.045, 0.006), toon(P.tinte), [-0.05, 0.012, 0.01]);
  teil(st, G.zyl(0.01, 0.012, 0.08, 10), toon(P.kupfer), [-0.05, 0.065, 0.01]);
  teil(st, G.kugel(0.025, 14, 10), toon(P.kuerbis), [-0.05, 0.115, 0.01]);
  for (let i = 0; i < 6; i++) teil(g, G.box(0.24, 0.008, 0.31), toon(i % 2 ? P.papier : P.creme), [0.15, 1.922 + i * 0.009, 0.02], [0, (i % 3 - 1) * 0.06, 0]);
  const s = schacht(g, [-0.88, 1.918, 0.08]);
  huelle(g, [2.5, 1.98, 0.46], [0, 0.99, 0.02]);
  nav.hindernis({ x0: 10.48, x1: 10.92, z0: -4.25, z1: -1.75 });
  let kipp = 0;
  return {
    gruppe: g, schacht: s, anker: { x: 9.15, z: -3.0 }, blick: new THREE.Vector3(10.6, 1.15, -3.0),
    update(t, dt, z) {
      kipp = naeher(kipp, z.aktiv ? 0.32 : 0, dt, 5);
      scharnier.rotation.x = kipp + (z.denkt ? Math.sin(t * 6) * 0.03 : 0);
    },
  };
}

function schuhkarton(eltern, nav) {
  const g = gruppe(eltern, [8.12, 0.7, -0.33], PI);
  const karton = toon(P.safran), streifen = toon(P.rost);
  teil(g, G.box(0.36, 0.01, 0.22), karton, [0, 0.005, 0]);
  teil(g, G.box(0.36, 0.13, 0.012), karton, [0, 0.065, 0.104]);
  teil(g, G.box(0.36, 0.13, 0.012), karton, [0, 0.065, -0.104]);
  teil(g, G.box(0.012, 0.13, 0.22), karton, [0.174, 0.065, 0]);
  teil(g, G.box(0.012, 0.13, 0.22), karton, [-0.174, 0.065, 0]);
  teil(g, G.box(0.364, 0.026, 0.014), streifen, [0, 0.1, 0.105]);
  teil(g, G.box(0.38, 0.24, 0.03), karton, [0, 0.125, -0.19], [-0.22, 0, 0]);
  teil(g, G.box(0.382, 0.03, 0.032), streifen, [0, 0.2, -0.205], [-0.22, 0, 0]);
  const bon = toon('#FFFFFF', { map: bonTextur(), seite: 'doppelt' });
  const r = zufall(9);
  for (let i = 0; i < 12; i++) {
    const h = 0.12 + r() * 0.07;
    teil(g, G.ebene(0.055, h), bon, [-0.14 + (i % 6) * 0.055, 0.02 + h / 2, -0.06 + Math.floor(i / 6) * 0.09],
      [(r() - 0.5) * 0.5, (r() - 0.5) * 0.6, (r() - 0.5) * 0.5]);
  }
  teil(g, G.zyl(0.025, 0.025, 0.13, 12, true, 0, PI * 1.3), bon, [0.05, 0.16, 0.02], [0, 0, PI / 2]);
  // fliegende Bons
  const flieger = [];
  for (let i = 0; i < 7; i++) {
    const f = beweglich(teil(g, G.ebene(0.05, 0.13), bon, [0, 0.05, 0]));
    f.userData.phase = i / 7;
    f.visible = false;
    flieger.push(f);
  }
  const s = schacht(g, [0.34, 0, 0.02]);
  huelle(g, [0.52, 0.42, 0.4], [0.05, 0.18, 0]);
  let hoehe = 0;
  return {
    gruppe: g, schacht: s, anker: { x: 8.1, z: -1.85 }, blick: new THREE.Vector3(8.1, 0.84, -0.33),
    update(t, dt, z) {
      hoehe = naeher(hoehe, z.aktiv ? 1 : 0, dt, 3);
      flieger.forEach((f, i) => {
        f.visible = hoehe > 0.02;
        if (!f.visible) return;
        const p = (t * (z.denkt ? 0.35 : 0.18) + f.userData.phase) % 1;
        const w = p * PI * 2 + i;
        f.position.set(Math.cos(w) * 0.22 * hoehe, (0.12 + p * 0.55) * hoehe, Math.sin(w) * 0.18 * hoehe);
        f.rotation.set(Math.sin(t * 3 + i) * 0.8, w, Math.cos(t * 2.3 + i) * 0.6);
        f.scale.setScalar(hoehe * Math.sin(p * PI) * 1.1 + 0.001);
      });
    },
  };
}

function schreibmaschine(eltern, nav) {
  const g = gruppe(eltern, [7.85, 0.77, -5.42]);
  const gehaeuse = toon(P.kuerbis), dunkel = toon(P.maron);
  teil(g, G.kiste(0.44, 0.08, 0.36, 0.03), gehaeuse, [0, 0.04, 0]);
  teil(g, G.kiste(0.44, 0.1, 0.15, 0.03), gehaeuse, [0, 0.11, -0.1]);
  teil(g, G.kiste(0.4, 0.03, 0.2, 0.01), dunkel, [0, 0.088, 0.07], [0.2, 0, 0]);
  teil(g, G.ebene(0.16, 0.035), toon('#FFFFFF', { map: schild('ORANGERIE 70', { grund: P.kuerbis, farbe: P.creme }) }), [0, 0.11, -0.0245], [0, 0, 0]);
  // Tasten
  const tastenPos = [];
  for (let reihe = 0; reihe < 4; reihe++) {
    for (let sp = 0; sp < 10; sp++) {
      tastenPos.push(new THREE.Vector3(-0.17 + sp * 0.038 + reihe * 0.008, 0.112 + reihe * 0.0075, 0.14 - reihe * 0.036));
    }
  }
  const tasten = beweglich(new THREE.InstancedMesh(G.zyl(0.0115, 0.0115, 0.014, 12), toon(P.creme), tastenPos.length));
  const m4 = new THREE.Matrix4();
  tastenPos.forEach((p, i) => { m4.makeTranslation(p.x, p.y, p.z); tasten.setMatrixAt(i, m4); });
  g.add(tasten);
  teil(g, G.kiste(0.2, 0.014, 0.024, 0.006), toon(P.creme), [0.01, 0.1, 0.175]);
  // Farbbandspulen
  for (const x of [-0.12, 0.12]) {
    teil(g, G.zyl(0.036, 0.036, 0.012, 20), toon(P.tinte), [x, 0.166, -0.06]);
    teil(g, G.zyl(0.012, 0.012, 0.014, 10), toon(P.creme), [x, 0.168, -0.06]);
  }
  // Wagen mit Walze und Papier
  const wagen = beweglich(gruppe(g, [0, 0.19, -0.13]));
  teil(wagen, G.zyl(0.03, 0.03, 0.5, 20), toon(P.tinte), [0, 0, 0], [0, 0, PI / 2]);
  for (const x of [-0.265, 0.265]) teil(wagen, G.zyl(0.028, 0.028, 0.03, 16), toon(P.creme), [x, 0, 0], [0, 0, PI / 2]);
  teil(wagen, G.torus(0.05, 0.008, 6, 14, PI), toon(P.creme), [-0.29, 0.04, 0.02], [0, PI / 2, 0]);
  const blatt = malflaeche(128, 160);
  blatt.ctx.fillStyle = P.papier; blatt.ctx.fillRect(0, 0, 128, 160);
  const papier = teil(wagen, G.ebene(0.21, 0.26), toon('#FFFFFF', { map: blatt.textur, seite: 'doppelt', eigen: true }), [0, 0.13, -0.015], [-0.18, 0, 0]);
  const s = schacht(g, [0.4, 0, 0.06]);
  huelle(g, [0.62, 0.48, 0.46], [0.04, 0.2, 0]);
  let zeile = 0, spalte = 0, letzterAnschlag = 0, wagenX = 0.1, gedrueckt = -1;
  function anschlag() {
    const ctx = blatt.ctx;
    ctx.fillStyle = 'rgba(43,19,9,0.8)';
    if (Math.random() < 0.18) spalte += 1;
    else ctx.fillRect(12 + spalte * 5, 22 + zeile * 9, 4, 4);
    spalte++;
    if (spalte > 20) {
      spalte = 0; zeile++;
      if (zeile > 14) { zeile = 0; ctx.fillStyle = P.papier; ctx.fillRect(0, 0, 128, 160); }
    }
    blatt.textur.needsUpdate = true;
  }
  return {
    gruppe: g, schacht: s, anker: { x: 7.9, z: -3.95 }, blick: new THREE.Vector3(7.85, 0.9, -5.42),
    update(t, dt, z) {
      if (z.schreibt && t - letzterAnschlag > 0.07) {
        letzterAnschlag = t;
        anschlag();
        if (gedrueckt >= 0) { const p = tastenPos[gedrueckt]; m4.makeTranslation(p.x, p.y, p.z); tasten.setMatrixAt(gedrueckt, m4); }
        gedrueckt = Math.floor(Math.random() * tastenPos.length);
        const p = tastenPos[gedrueckt];
        m4.makeTranslation(p.x, p.y - 0.006, p.z); tasten.setMatrixAt(gedrueckt, m4);
        tasten.instanceMatrix.needsUpdate = true;
      }
      wagenX = 0.1 - (spalte / 20) * 0.2;
      wagen.position.x = naeher(wagen.position.x, wagenX, dt, 12);
    },
    neueSeite() { zeile = 0; spalte = 0; blatt.ctx.fillStyle = P.papier; blatt.ctx.fillRect(0, 0, 128, 160); blatt.textur.needsUpdate = true; },
  };
}

function spieltisch(eltern, nav) {
  const g = gruppe(eltern, [1.6, 0, -1.2]);
  tulpentisch(g, [0, 0, 0], { r: 0.62, platte: P.creme, fuss: P.mandarine, rand: P.kuerbis });
  tulpenstuhl(g, [0, 0, -0.98], 0, { schale: P.mandarine, polster: P.koralle });
  tulpenstuhl(g, [0.98, 0, 0], -PI / 2, { schale: P.mandarine, polster: P.safran });
  tulpenstuhl(g, [-0.98, 0, 0], PI / 2, { schale: P.mandarine, polster: P.koralle });
  const brettTextur = spielbrettTextur();
  teil(g, G.kiste(0.74, 0.018, 0.74, 0.004), toon('#FFFFFF', { map: brettTextur }), [0, 0.765, 0]);
  // Spielfiguren (eigenständig, damit sie während einer Brettspiel-Partie verschwinden können)
  const figurFarben = [P.safran, P.rost, P.koralle, P.creme];
  const deko = [];
  [[-0.2, -0.15], [0.12, 0.05], [0.25, -0.22], [-0.05, 0.2]].forEach(([x, zz], i) => {
    const f = beweglich(gruppe(g, [x, 0.774, zz]));
    deko.push(f);
    teil(f, G.zyl(0.018, 0.022, 0.012, 16), toon(figurFarben[i]), [0, 0.006, 0]);
    teil(f, G.kegel(0.016, 0.05, 16), toon(figurFarben[i]), [0, 0.036, 0]);
    teil(f, G.kugel(0.014, 12, 10), toon(figurFarben[i]), [0, 0.066, 0]);
  });
  // Karten auf der Hand (Fächer) und Stapel
  const ruecken = toon('#FFFFFF', { map: kartenRueckseite() });
  for (let i = 0; i < 5; i++) {
    teil(g, G.box(0.063, 0.0016, 0.088), ruecken, [-0.42 + i * 0.022, 0.776 + i * 0.0018, 0.44], [0, 0.5 - i * 0.22, 0]);
  }
  teil(g, G.kiste(0.065, 0.028, 0.09, 0.003), ruecken, [0.46, 0.79, 0.38], [0, 0.2, 0]);
  // Würfel
  const wuerfel = [
    beweglich(teil(g, G.ikosa(0.028), toon(P.safran), [0.3, 0.8, 0.25])),
    beweglich(teil(g, G.kiste(0.032, 0.032, 0.032, 0.005), toon(P.creme), [0.4, 0.79, 0.16])),
    beweglich(teil(g, G.oktaeder(0.024), toon(P.koralle), [0.22, 0.795, 0.36])),
  ];
  wuerfel.forEach((w) => { w.userData.ruhe = w.position.clone(); w.userData.rot = w.rotation.clone(); });
  const s = schacht(g, [-0.46, 0.756, 0.26], 0.3);
  huelle(g, [2.4, 1.05, 2.4], [0, 0.52, 0]);
  nav.hindernis({ x: 1.6, z: -1.2, r: 0.66 });
  nav.hindernis({ x: 1.6, z: -2.18, r: 0.3 });
  nav.hindernis({ x: 2.58, z: -1.2, r: 0.3 });
  nav.hindernis({ x: 0.62, z: -1.2, r: 0.3 });
  let wurf = null;
  return {
    gruppe: g, schacht: s, anker: { x: 1.6, z: 0.28 }, blick: new THREE.Vector3(1.6, 0.78, -1.2),
    /**
     * Malt ein Brettspiel auf die Tischplatte: malen(ctx, breite, hoehe) zeichnet das Brett,
     * null legt wieder die Abenteuerkarte mit den Figuren hin. Oben im Bild = gegenüberliegende Tischseite.
     */
    spielbrett(malen) {
      const ctx = brettTextur.image.getContext('2d');
      ctx.save();
      if (malen) {
        ctx.fillStyle = P.papier;
        ctx.fillRect(0, 0, 512, 512);
        malen(ctx, 512, 512);
      } else maleAbenteuerkarte(ctx);
      ctx.restore();
      for (const f of deko) f.visible = !malen;
      brettTextur.needsUpdate = true;
    },
    update(t, dt) {
      if (!wurf) return;
      const p = Math.min(1, (t - wurf.start) / 0.9);
      wuerfel.forEach((w, i) => {
        const ruhe = w.userData.ruhe;
        const ziel = wurf.ziele[i];
        w.position.set(lerp(ruhe.x, ziel.x, p), ruhe.y + Math.sin(p * PI) * 0.18 * (1 - p * 0.5) + Math.abs(Math.sin(p * PI * 3)) * 0.03 * (1 - p), lerp(ruhe.z, ziel.z, p));
        w.rotation.set(w.userData.rot.x + p * wurf.dreh[i].x, w.userData.rot.y + p * wurf.dreh[i].y, w.userData.rot.z + p * wurf.dreh[i].z);
      });
      if (p >= 1) {
        wuerfel.forEach((w) => { w.userData.ruhe = w.position.clone(); w.userData.rot = w.rotation.clone(); });
        wurf = null;
      }
    },
    wuerfeln(t) {
      wurf = {
        start: t,
        ziele: wuerfel.map(() => new THREE.Vector3(0.05 + Math.random() * 0.4, 0, -0.25 + Math.random() * 0.55)),
        dreh: wuerfel.map(() => new THREE.Vector3(6 + Math.random() * 8, 4 + Math.random() * 8, 6 + Math.random() * 6)),
      };
      wurf.ziele.forEach((z, i) => { z.y = wuerfel[i].userData.ruhe.y; });
    },
  };
}

function buecherregal(eltern, nav) {
  const g = gruppe(eltern, [4.72, 0, 0], -PI / 2);
  const holz = toon(P.kupfer);
  for (const x of [-1.6, 1.6]) teil(g, G.kiste(0.04, 2.26, 0.36, 0.01), holz, [x, 1.13, 0]);
  const boeden = [0.02, 0.48, 0.94, 1.4, 1.86, 2.25];
  for (const y of boeden) teil(g, G.kiste(3.24, 0.035, 0.36, 0.01), holz, [0, y, 0]);
  teil(g, G.box(3.2, 2.25, 0.02), toon(P.terrakotta), [0, 1.13, -0.17]);
  // Bücher als Instanzen (jedes Buch bekommt trotzdem eine eigene Tuschelinie)
  const farben = [P.kuerbis, P.mandarine, P.safran, P.koralle, P.rost, P.creme, P.aprikose, P.terrakotta, P.honig, P.maron, P.karamell];
  const r = zufall(42);
  const buecher = [];
  const q = new THREE.Quaternion(), e = new THREE.Euler(), sk = new THREE.Vector3(), pos = new THREE.Vector3();
  for (let b = 0; b < 4; b++) {
    const y0 = boeden[b] + 0.0175;
    let x = -1.57;
    while (x < 1.55) {
      if (b === 2 && x > 1.2) break;
      if (b === 1 && x < -1.2) { x = -1.2; continue; }
      if (b === 3 && x < -1.25) { x = -1.25; continue; }
      if (r() < 0.05) { x += 0.08 + r() * 0.1; continue; }
      if (r() < 0.07) {
        for (let k = 0; k < 3; k++) {
          const w = 0.24 + r() * 0.05;
          buecher.push({ p: [x + 0.14, y0 + 0.017 + k * 0.034, 0], r: [0, (r() - 0.5) * 0.3, 0], s: [w, 0.032, 0.2 + r() * 0.05] });
        }
        x += 0.32; continue;
      }
      const w = 0.025 + r() * 0.035, h = 0.24 + r() * 0.15, d = 0.2 + r() * 0.08;
      const kipp = r() < 0.06 ? 0.22 : 0;
      buecher.push({ p: [x + w / 2 + kipp * h * 0.5, y0 + h / 2 - kipp * 0.02, 0.17 - d / 2 - 0.01], r: [0, 0, -kipp], s: [w, h, d] });
      x += w + 0.002 + kipp * h * 0.9;
    }
  }
  const buch = new THREE.InstancedMesh(G.box(1, 1, 1), toon('#FFFFFF'), buecher.length);
  buecher.forEach((bb, i) => {
    pos.set(...bb.p); e.set(...bb.r); q.setFromEuler(e); sk.set(...bb.s);
    buch.setMatrixAt(i, new THREE.Matrix4().compose(pos, q, sk));
    buch.setColorAt(i, new THREE.Color(farben[Math.floor(r() * farben.length)]));
  });
  beweglich(buch);
  g.add(buch);
  // Sanduhr und Globus
  const sanduhr = gruppe(g, [-1.42, 0.4975, 0.02]);
  teil(sanduhr, G.zyl(0.07, 0.07, 0.015, 16), holz, [0, 0.0075, 0]);
  teil(sanduhr, G.zyl(0.07, 0.07, 0.015, 16), holz, [0, 0.235, 0]);
  teil(sanduhr, G.kegel(0.055, 0.1, 16), toon(P.safran), [0, 0.07, 0], [PI, 0, 0]);
  teil(sanduhr, G.kegel(0.055, 0.1, 16), toon(P.safran), [0, 0.175, 0]);
  const globus = gruppe(g, [-1.42, 1.4175, 0.02]);
  teil(globus, G.zyl(0.06, 0.07, 0.02, 16), holz, [0, 0.01, 0]);
  teil(globus, G.zyl(0.008, 0.008, 0.1, 6), holz, [0, 0.06, 0]);
  teil(globus, G.kugel(0.11, 24, 16), toon(P.koralle), [0, 0.2, 0]);
  teil(globus, G.torus(0.122, 0.008, 6, 32), toon(P.kupfer), [0, 0.2, 0], [0, PI / 2, 0.4]);
  teil(globus, G.kugel(0.111, 24, 16, 0.3, 1.4, 0.6, 0.9), toon(P.safran), [0, 0.2, 0]);
  // schmelzende Uhr über der oberen Kante
  const uhrGeo = new THREE.CircleGeometry(0.2, 48, 0, PI * 2);
  const pa = uhrGeo.attributes.position;
  for (let i = 0; i < pa.count; i++) {
    const u = pa.getX(i), v = pa.getY(i);
    let x = u, y = 0, zz = -v;
    if (v < 0) {
      const d = -v;
      const schmelz = 1 + 0.6 * (0.5 + 0.5 * Math.sin(u * 14));
      y = -d * 0.9 - d * d * 4 * schmelz;
      zz = d * 0.25;
    }
    pa.setXYZ(i, x, y, zz);
  }
  uhrGeo.computeVertexNormals();
  const uhr = teil(g, uhrGeo, toon('#FFFFFF', { map: zifferblatt(P.creme, P.tinte, P.kuerbis), seite: 'doppelt' }), [-0.95, 2.272, 0.18]);
  uhr.rotation.y = 0.15;
  // schwebende Bücher
  const schwebend = [];
  for (let i = 0; i < 5; i++) {
    const sb = beweglich(gruppe(g, [-1.1 + i * 0.55, 2.55 + (i % 2) * 0.18, 0.15]));
    const farbe = toon([P.kuerbis, P.koralle, P.safran, P.rost, P.mandarine][i]);
    teil(sb, G.box(0.12, 0.006, 0.17), farbe, [-0.055, 0.02, 0], [0, 0, 0.32]);
    teil(sb, G.box(0.12, 0.006, 0.17), farbe, [0.055, 0.02, 0], [0, 0, -0.32]);
    teil(sb, G.box(0.105, 0.018, 0.16), toon(P.papier), [-0.05, 0.034, 0], [0, 0, 0.24]);
    teil(sb, G.box(0.105, 0.018, 0.16), toon(P.papier), [0.05, 0.034, 0], [0, 0, -0.24]);
    sb.userData.basis = sb.position.clone();
    schwebend.push(sb);
  }
  // Kugelsessel als Leseecke
  const ks = gruppe(g, [1.75, 0, 1.17], -PI / 4);
  teil(ks, G.zyl(0.3, 0.34, 0.05, 32), toon(P.creme), [0, 0.025, 0]);
  teil(ks, G.zyl(0.07, 0.09, 0.2, 16), toon(P.creme), [0, 0.14, 0]);
  const offen = [PI / 2 + 0.95, PI * 2 - 1.9, 0.28, PI - 0.5];
  teil(ks, G.kugel(0.62, 40, 26, ...offen), toon(P.creme), [0, 0.84, 0]);
  teil(ks, G.kugel(0.6, 40, 26, ...offen), toon(P.koralle, { seite: 'hinten' }), [0, 0.84, 0]);
  teil(ks, G.kugel(0.42, 24, 12), toon(P.koralle), [0, 0.54, 0.05], [0, 0, 0], [1, 0.3, 0.95]);
  teil(ks, G.kugel(0.4, 24, 12), toon(P.safran), [0, 0.9, -0.32], [0.3, 0, 0], [1, 0.9, 0.3]);
  const s = schacht(g, [1.38, 0.9575, 0.06]);
  huelle(g, [3.3, 2.32, 0.46], [0, 1.16, 0.02]);
  huelle(g, [1.3, 1.5, 1.3], [1.75, 0.75, 1.17]);
  nav.hindernis({ x0: 4.48, x1: 4.92, z0: -1.65, z1: 1.65 });
  nav.hindernis({ x: 3.55, z: 1.75, r: 0.62 });
  let wirbel = 0;
  return {
    gruppe: g, schacht: s, anker: { x: 3.0, z: 0.0 }, blick: new THREE.Vector3(4.7, 1.35, 0.0),
    update(t, dt, z) {
      wirbel = naeher(wirbel, z.aktiv ? 1 : 0, dt, 2);
      schwebend.forEach((sb, i) => {
        const b = sb.userData.basis;
        const w = t * (0.4 + wirbel * 0.8) + i * 1.3;
        sb.position.set(b.x + Math.sin(w * 0.7) * 0.08 * (1 + wirbel * 2), b.y + Math.sin(w) * 0.06 + wirbel * 0.15, b.z + Math.cos(w * 0.8) * 0.05 + wirbel * 0.35);
        sb.rotation.set(Math.sin(w * 0.9) * 0.2, w * 0.3 * (1 + wirbel), Math.cos(w * 1.1) * 0.15);
        const flatter = 0.32 + Math.sin(t * (3 + wirbel * 6) + i) * (0.08 + wirbel * 0.25);
        sb.children[0].rotation.z = flatter; sb.children[1].rotation.z = -flatter;
      });
    },
  };
}

function plattenspieler(eltern, nav) {
  const g = gruppe(eltern, [-4.64, 0.5, 0.75], PI / 2);
  teil(g, G.kiste(0.46, 0.09, 0.36, 0.015), toon(P.kupfer), [0, 0.045, 0]);
  teil(g, G.box(0.44, 0.004, 0.34), toon(P.sand), [0, 0.0915, 0]);
  const teller = beweglich(gruppe(g, [-0.05, 0.093, 0]));
  teil(teller, G.zyl(0.155, 0.155, 0.016, 48), toon(P.creme), [0, 0.008, 0]);
  teil(teller, G.zyl(0.15, 0.15, 0.004, 48), toon(P.tinte), [0, 0.018, 0]);
  teil(teller, G.zyl(0.05, 0.05, 0.005, 32), toon(P.kuerbis), [0, 0.0185, 0]);
  teil(teller, G.zyl(0.006, 0.006, 0.02, 8), toon(P.creme), [0, 0.024, 0]);
  teil(teller, G.torus(0.1, 0.004, 4, 24, 0.9), toon(P.maron), [0, 0.0205, 0], [PI / 2, 0, 0.3]);
  teil(teller, G.torus(0.126, 0.003, 4, 24, 0.7), toon(P.maron), [0, 0.0205, 0], [PI / 2, 0, 3.6]);
  const armDreh = beweglich(gruppe(g, [0.17, 0.093, -0.12]));
  teil(g, G.zyl(0.025, 0.03, 0.03, 16), toon(P.creme), [0.17, 0.108, -0.12]);
  teil(armDreh, G.zyl(0.006, 0.006, 0.25, 8), toon(P.creme), [0, 0.04, 0.12], [PI / 2, 0, 0]);
  teil(armDreh, G.kiste(0.026, 0.012, 0.045, 0.004), toon(P.tinte), [0, 0.034, 0.25]);
  teil(armDreh, G.zyl(0.018, 0.018, 0.03, 12), toon(P.tinte), [0, 0.04, -0.035], [PI / 2, 0, 0]);
  for (const x of [0.13, 0.19]) teil(g, G.zyl(0.014, 0.014, 0.014, 12), toon(P.creme), [x, 0.06, 0.183], [PI / 2, 0, 0]);
  // Plattenkiste
  const kiste = gruppe(g, [0.66, 0, 0.02]);
  const k = toon(P.zimt);
  teil(kiste, G.box(0.36, 0.02, 0.3), k, [0, 0.01, 0]);
  for (const x of [-0.17, 0.17]) teil(kiste, G.box(0.02, 0.2, 0.3), k, [x, 0.1, 0]);
  for (const zz of [-0.14, 0.14]) teil(kiste, G.box(0.36, 0.12, 0.02), k, [0, 0.06, zz]);
  const huellenFarben = [P.safran, P.koralle, P.kuerbis, P.creme, P.rost, P.aprikose, P.mandarine, P.terrakotta];
  for (let i = 0; i < 8; i++) {
    teil(kiste, G.box(0.006, 0.31, 0.27), toon(huellenFarben[i]), [-0.14 + i * 0.038, 0.17, 0], [0, 0, 0.1 - i * 0.025]);
  }
  // Musiknoten, die aufsteigen, wenn die Platte läuft
  const noten = [];
  for (let i = 0; i < 3; i++) {
    const n = beweglich(gruppe(g, [-0.05, 0.2, 0]));
    teil(n, G.kugel(0.022, 12, 10), toon(P.tinte), [0, 0, 0], [0, 0, 0], [1.25, 0.9, 0.7]);
    teil(n, G.zyl(0.004, 0.004, 0.09, 6), toon(P.tinte), [0.022, 0.045, 0]);
    teil(n, G.box(0.035, 0.012, 0.006), toon(P.tinte), [0.038, 0.085, 0], [0, 0, -0.5]);
    n.userData.phase = i / 3;
    noten.push(n);
  }
  const s = schacht(g, [-0.36, 0, 0.09]);
  huelle(g, [1.12, 0.42, 0.42], [0.3, 0.2, 0]);
  let arm = 0;
  return {
    gruppe: g, schacht: s, anker: { x: -3.15, z: 0.75 }, blick: new THREE.Vector3(-4.6, 0.64, 0.75),
    update(t, dt, z) {
      arm = naeher(arm, z.musik ? 1 : 0, dt, 3);
      armDreh.rotation.y = -0.45 * arm;
      if (z.musik) teller.rotation.y -= dt * 3.49;
      noten.forEach((n, i) => {
        n.visible = arm > 0.5;
        const p = (t * 0.3 + n.userData.phase) % 1;
        n.position.set(-0.05 + Math.sin(p * 6 + i) * 0.1, 0.2 + p * 0.5, Math.cos(p * 5 + i) * 0.08);
        n.scale.setScalar(Math.sin(p * PI) + 0.001);
        n.rotation.y = -PI / 2;
      });
    },
  };
}

function fernseher(eltern, nav) {
  const g = gruppe(eltern, [-4.62, 0.5, -0.85], PI / 2);
  teil(g, G.zyl(0.16, 0.19, 0.03, 32), toon(P.creme), [0, 0.015, 0]);
  teil(g, G.dreh([[0.001, 0], [0.05, 0], [0.035, 0.06], [0.03, 0.14], [0.07, 0.17], [0.001, 0.17]], 24), toon(P.creme), [0, 0.03, 0]);
  teil(g, G.kugel(0.3, 44, 30, 0, PI * 2, 0.62, PI - 0.62), toon(P.mandarine), [0, 0.47, 0], [PI / 2, 0, 0]);
  teil(g, G.torus(0.176, 0.034, 12, 48), toon(P.maron), [0, 0.47, 0.243]);
  const bild = malflaeche(128, 128);
  teil(g, G.scheibe(0.174, 40), flach('#FFFFFF', { map: bild.textur }), [0, 0.47, 0.236]);
  teil(g, G.zyl(0.006, 0.006, 0.3, 6), toon(P.tinte), [0.12, 0.84, -0.05], [0, 0, -0.5]);
  teil(g, G.kugel(0.02, 10, 8), toon(P.safran), [0.192, 0.972, -0.05]);
  teil(g, G.zyl(0.016, 0.016, 0.02, 12), toon(P.creme), [0.2, 0.3, 0.2], [PI / 2, 0, 0]);
  const s = schacht(g, [-0.36, 0, 0.12]);
  huelle(g, [0.72, 1.0, 0.7], [0, 0.5, 0]);

  const ctx = bild.ctx;
  function testbild(t) {
    ctx.fillStyle = P.mandarine; ctx.fillRect(0, 0, 128, 128);
    const balken = [P.creme, P.safran, P.aprikose, P.koralle, P.kuerbis, P.rost, P.maron];
    balken.forEach((f, i) => { ctx.fillStyle = f; ctx.fillRect(14 + i * 14.3, 34, 14.3, 40); });
    ctx.strokeStyle = P.creme; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(64, 64, 46, 0, PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(64, 64, 22, 0, PI * 2); ctx.stroke();
    ctx.fillStyle = P.tinte; ctx.fillRect(30, 84, 68, 16);
    ctx.fillStyle = P.creme; ctx.font = '13px Bangers, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('KANAL 70', 64, 93);
    const y = (t * 40) % 140 - 6;
    ctx.fillStyle = 'rgba(255,248,236,0.25)'; ctx.fillRect(0, y, 128, 6);
  }
  const rauschen = ctx.createImageData(64, 64);
  const zwischen = document.createElement('canvas');
  zwischen.width = zwischen.height = 64;
  const zctx = zwischen.getContext('2d');
  function schnee() {
    const d = rauschen.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.random();
      d[i] = 120 + v * 135; d[i + 1] = 60 + v * 140; d[i + 2] = 30 + v * 90; d[i + 3] = 255;
    }
    zctx.putImageData(rauschen, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(zwischen, 0, 0, 128, 128);
  }
  testbild(0);
  bild.textur.needsUpdate = true;
  let letztes = 0;
  return {
    gruppe: g, schacht: s, anker: { x: -3.1, z: -0.85 }, blick: new THREE.Vector3(-4.6, 0.97, -0.85),
    update(t, dt, z) {
      if (t - letztes < 1 / 15) return;
      letztes = t;
      if (z.denkt) schnee(); else testbild(t);
      bild.textur.needsUpdate = true;
    },
  };
}

function telefon(eltern, nav) {
  const g = gruppe(eltern, [-1.7, 0, 2.55]);
  tulpentisch(g, [0, 0, 0], { r: 0.34, h: 0.55, platte: P.creme, fuss: P.koralle, rand: P.rost });
  const tel = gruppe(g, [0.04, 0.55, -0.04], 0.45);
  const k = toon(P.kuerbis);
  teil(tel, G.kiste(0.22, 0.05, 0.24, 0.02), k, [0, 0.025, 0]);
  teil(tel, G.kiste(0.2, 0.09, 0.19, 0.06), k, [0, 0.085, -0.01], [-0.25, 0, 0]);
  const scheibe = gruppe(tel, [0, 0.118, 0.065]);
  scheibe.rotation.x = 0.62;
  teil(scheibe, G.zyl(0.07, 0.07, 0.012, 32), toon(P.creme), [0, 0, 0]);
  for (let i = 0; i < 10; i++) {
    const w = -0.6 + (i / 10) * PI * 1.65;
    teil(scheibe, G.zyl(0.009, 0.009, 0.014, 10), toon(P.maron), [Math.cos(w) * 0.05, 0.001, Math.sin(w) * 0.05]);
  }
  teil(scheibe, G.zyl(0.026, 0.026, 0.016, 20), toon(P.safran), [0, 0.001, 0]);
  teil(scheibe, G.box(0.006, 0.01, 0.022), toon(P.kupfer), [0.06, 0.008, 0.035]);
  for (const x of [-0.075, 0.075]) teil(tel, G.box(0.02, 0.03, 0.05), k, [x, 0.14, -0.04]);
  const hoerer = beweglich(gruppe(tel, [0, 0.165, -0.035]));
  teil(hoerer, G.zyl(0.018, 0.018, 0.2, 12), k, [0, 0.01, 0], [0, 0, PI / 2]);
  for (const x of [-0.11, 0.11]) teil(hoerer, G.kiste(0.055, 0.04, 0.075, 0.018), k, [x, -0.006, 0.0]);
  // Spiralkabel
  const pfad = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.11, 0.03, 0.02), new THREE.Vector3(-0.2, 0.0, 0.08), new THREE.Vector3(-0.24, -0.02, 0.0),
    new THREE.Vector3(-0.2, 0.06, -0.06), new THREE.Vector3(-0.14, 0.15, -0.04)]);
  teil(tel, new THREE.TubeGeometry(new Spirale(pfad, 0.012, 26), 300, 0.004, 5, false), k);
  const s = schacht(g, [-0.16, 0.55, 0.17], 0.4);
  huelle(g, [0.75, 0.9, 0.75], [0, 0.45, 0]);
  nav.hindernis({ x: -1.7, z: 2.55, r: 0.36 });
  let hoch = 0, klingel = 0;
  return {
    gruppe: g, schacht: s, anker: { x: -0.85, z: 3.35 }, blick: new THREE.Vector3(-1.7, 0.7, 2.55),
    update(t, dt, z) {
      hoch = naeher(hoch, z.aktiv ? 1 : 0, dt, 5);
      hoerer.position.y = 0.165 + hoch * 0.07;
      hoerer.rotation.set(0, 0, hoch * 0.35);
      klingel = Math.max(0, klingel - dt);
      tel.rotation.z = klingel > 0 ? Math.sin(t * 70) * 0.04 : 0;
    },
    klingeln() { klingel = 1.2; },
  };
}

function lavalampe(eltern, nav) {
  const g = gruppe(eltern, [4.25, 0, -5.15]);
  tulpentisch(g, [0, 0, 0], { r: 0.28, h: 0.5, platte: P.creme, fuss: P.kuerbis, rand: P.rost });
  const l = gruppe(g, [0, 0.5, 0]);
  teil(l, G.dreh([[0.001, 0], [0.1, 0], [0.1, 0.02], [0.062, 0.18], [0.07, 0.2], [0.001, 0.2]], 32), toon(P.kupfer));
  const profil = [[0.068, 0], [0.09, 0.16], [0.088, 0.3], [0.056, 0.48], [0.046, 0.5]];
  ohneKontur(teil(l, G.dreh(profil, 32, 'lavaglas'), toon(P.safran, { transparent: true, deckkraft: 0.22 }), [0, 0.2, 0]));
  ohneKontur(teil(l, G.dreh(profil.map(([r, y]) => [r * 0.93, y]), 32, 'lavafluessig'), flach(P.koralle, { transparent: true, deckkraft: 0.3 }), [0, 0.2, 0]));
  teil(l, G.dreh([[0.05, 0], [0.052, 0.01], [0.03, 0.09], [0.001, 0.1]], 24), toon(P.kupfer), [0, 0.7, 0]);
  const blasen = [];
  for (let i = 0; i < 6; i++) {
    const m = toon(i % 2 ? P.mandarine : P.safran, { emissive: P.orange, leuchten: 0.85, eigen: true });
    m.userData.eigenLeuchten = true;
    const b = beweglich(teil(l, G.kugel(0.03 + (i % 3) * 0.008, 20, 14), m, [0, 0.3, 0]));
    b.userData.phase = i * 1.7;
    b.userData.tempo = 0.25 + (i % 3) * 0.08;
    blasen.push(b);
  }
  const licht = new THREE.PointLight(P.orange, 1.2, 3.2, 2);
  licht.position.set(0, 0.95, 0);
  g.add(licht);
  const s = schacht(g, [0.16, 0.5, 0.13], -0.4);
  huelle(g, [0.62, 1.3, 0.62], [0, 0.65, 0]);
  nav.hindernis({ x: 4.25, z: -5.15, r: 0.32 });
  let tempo = 1;
  return {
    gruppe: g, schacht: s, anker: { x: 3.1, z: -3.95 }, blick: new THREE.Vector3(4.25, 0.98, -5.15),
    update(t, dt, z) {
      tempo = naeher(tempo, z.denkt ? 3.5 : z.aktiv ? 1.8 : 1, dt, 2);
      blasen.forEach((b) => {
        b.userData.zeit = (b.userData.zeit || 0) + dt * tempo;
        const w = b.userData.zeit * b.userData.tempo + b.userData.phase;
        const hoehe = 0.24 + (0.5 + 0.5 * Math.sin(w)) * 0.4;
        b.position.set(Math.sin(w * 1.7) * 0.025, hoehe, Math.cos(w * 1.3) * 0.025);
        const v = Math.abs(Math.cos(w));
        b.scale.set(1 - v * 0.15, 1 + v * 0.35, 1 - v * 0.15);
      });
      licht.intensity = 1.0 + Math.sin(t * 1.3) * 0.2 + (tempo - 1) * 0.3;
    },
  };
}

function herd(eltern, nav) {
  const g = gruppe(eltern, [-8.5, 0, -5.56]);
  teil(g, G.kiste(0.76, 0.84, 0.64, 0.03), toon(P.creme), [0, 0.43, 0]);
  teil(g, G.kiste(0.66, 0.5, 0.03, 0.03), toon(P.mandarine), [0, 0.36, 0.325]);
  teil(g, G.kiste(0.44, 0.22, 0.01, 0.03), toon(P.maron), [0, 0.38, 0.342]);
  teil(g, G.zyl(0.012, 0.012, 0.5, 10), toon(P.kupfer), [0, 0.65, 0.375], [0, 0, PI / 2]);
  for (const x of [-0.25, 0.25]) teil(g, G.box(0.02, 0.02, 0.04), toon(P.kupfer), [x, 0.65, 0.35]);
  teil(g, G.kiste(0.76, 0.09, 0.06, 0.02), toon(P.kuerbis), [0, 0.8, 0.3]);
  for (let i = 0; i < 4; i++) {
    teil(g, G.zyl(0.025, 0.025, 0.025, 16), toon(P.creme), [-0.27 + i * 0.13, 0.8, 0.34], [PI / 2, 0, 0]);
    teil(g, G.box(0.006, 0.02, 0.006), toon(P.tinte), [-0.27 + i * 0.13, 0.81, 0.354]);
  }
  teil(g, G.kiste(0.76, 0.02, 0.64, 0.01), toon(P.sand), [0, 0.86, 0]);
  const brennerPos = [[-0.18, 0.12], [0.18, 0.12], [-0.18, -0.15], [0.18, -0.15]];
  brennerPos.forEach(([x, zz]) => {
    teil(g, G.torus(0.075, 0.011, 8, 32), toon(P.tinte), [x, 0.872, zz], [PI / 2, 0, 0]);
    teil(g, G.scheibe(0.064, 24), toon(P.maron), [x, 0.8705, zz], [-PI / 2, 0, 0]);
  });
  const glutMat = toon(P.rost, { emissive: P.orange, leuchten: 0, eigen: true });
  glutMat.userData.eigenLeuchten = true;
  const glut = beweglich(teil(g, G.torus(0.075, 0.013, 8, 32), glutMat, [-0.18, 0.874, 0.12], [PI / 2, 0, 0]));
  // Pfanne mit Spiegeleiern
  const pfanne = beweglich(gruppe(g, [-0.18, 0.885, 0.12], -0.5));
  teil(pfanne, G.dreh([[0.001, 0], [0.13, 0], [0.15, 0.012], [0.165, 0.05], [0.17, 0.056]], 40), toon(P.maron, { seite: 'doppelt' }));
  teil(pfanne, G.zyl(0.014, 0.011, 0.24, 10), toon(P.kupfer), [0.29, 0.07, 0], [0, 0, -PI / 2 + 0.15]);
  for (const [x, zz] of [[-0.05, 0.03], [0.055, -0.04]]) {
    teil(pfanne, G.kugel(0.055, 20, 10), toon(P.papier), [x, 0.012, zz], [0, 0, 0], [1, 0.16, 0.85]);
    teil(pfanne, G.kugel(0.022, 16, 10, 0, PI * 2, 0, PI / 2), toon(P.safran), [x, 0.018, zz]);
  }
  teil(pfanne, G.kiste(0.12, 0.008, 0.03, 0.003), toon(P.rost), [0.02, 0.012, 0.08], [0, 0.4, 0]);
  // Dampfwolken (Comic: deckend, mit Tuschelinie)
  const dampf = [];
  for (let i = 0; i < 6; i++) {
    const d = beweglich(teil(g, G.kugel(0.05, 14, 10), toon(P.papier), [-0.18, 1, 0.12]));
    d.userData.phase = i / 6;
    dampf.push(d);
  }
  const licht = new THREE.PointLight(P.orange, 0, 2.2, 2);
  licht.position.set(-0.18, 1.05, 0.2);
  g.add(licht);
  const s = schacht(g, [0.66, 0.895, 0.12]);
  huelle(g, [0.86, 1.1, 0.72], [0, 0.55, 0]);
  nav.hindernis({ x0: -8.92, x1: -8.08, z0: -5.92, z1: -5.2 });
  let hitze = 0;
  return {
    gruppe: g, schacht: s, anker: { x: -8.5, z: -4.0 }, blick: new THREE.Vector3(-8.5, 0.95, -5.45),
    update(t, dt, z) {
      hitze = naeher(hitze, z.aktiv ? 1 : 0, dt, 2.5);
      glut.material.emissiveIntensity = hitze * (0.9 + Math.sin(t * 7) * 0.1);
      licht.intensity = hitze * 1.4;
      pfanne.position.y = 0.885 + (z.denkt ? Math.abs(Math.sin(t * 14)) * 0.006 : 0);
      dampf.forEach((d, i) => {
        d.visible = hitze > 0.05;
        if (!d.visible) return;
        const p = (t * 0.45 + d.userData.phase) % 1;
        d.position.set(-0.18 + Math.sin(p * 5 + i) * 0.06, 0.95 + p * 0.75, 0.12 + Math.cos(p * 4 + i) * 0.04);
        d.scale.setScalar(Math.sin(p * PI) * (0.8 + i % 3 * 0.3) * hitze + 0.001);
      });
    },
  };
}

function kuehlschrank(eltern, nav) {
  const g = gruppe(eltern, [-10.52, 0, -0.75], PI / 2);
  const k = toon(P.safran);
  const W = 0.74, H = 1.72, D = 0.68, y0 = 0.05;
  teil(g, G.kiste(W, H, 0.05, 0.03), k, [0, y0 + H / 2, -D / 2 + 0.025]);
  for (const x of [-W / 2 + 0.025, W / 2 - 0.025]) teil(g, G.kiste(0.05, H, D, 0.03), k, [x, y0 + H / 2, 0]);
  teil(g, G.kiste(W, 0.06, D, 0.03), k, [0, y0 + 0.03, 0]);
  teil(g, G.kiste(W, 0.46, D, 0.08), k, [0, y0 + H - 0.23, 0]);
  for (const x of [-0.28, 0.28]) teil(g, G.zyl(0.025, 0.02, 0.05, 10), toon(P.maron), [x, 0.025, 0.2]);
  const innen = flach(P.papier);
  teil(g, G.ebene(W - 0.1, H - 0.52), innen, [0, y0 + (H - 0.46) / 2 + 0.03, -D / 2 + 0.051]);
  for (const x of [-W / 2 + 0.051, W / 2 - 0.051]) teil(g, G.ebene(D - 0.06, H - 0.52), innen, [x, y0 + (H - 0.46) / 2 + 0.03, 0], [0, x < 0 ? PI / 2 : -PI / 2, 0]);
  for (const y of [0.45, 0.85]) teil(g, G.box(W - 0.1, 0.012, D - 0.1), toon(P.creme), [0, y, -0.02]);
  // Inhalt
  teil(g, G.kiste(0.09, 0.2, 0.07, 0.01), toon(P.creme), [-0.2, 0.555, -0.05]);
  teil(g, G.ebene(0.07, 0.06), toon('#FFFFFF', { map: schild('MILCH', { grund: P.creme, farbe: P.rost }) }), [-0.2, 0.58, -0.014]);
  for (let i = 0; i < 3; i++) {
    teil(g, G.zyl(0.03, 0.03, 0.2, 14), toon([P.rost, P.kuerbis, P.koralle][i]), [0.02 + i * 0.08, 0.96, -0.08]);
    teil(g, G.zyl(0.012, 0.03, 0.05, 14), toon([P.rost, P.kuerbis, P.koralle][i]), [0.02 + i * 0.08, 1.085, -0.08]);
  }
  teil(g, G.kegel(0.09, 0.06, 3), toon(P.safran), [0.18, 0.49, 0.0], [PI / 2, 0, 0], [1, 1, 0.6]);
  teil(g, G.zyl(0.05, 0.05, 0.09, 16), toon(P.mandarine), [-0.18, 0.91, 0.0]);
  teil(g, G.zyl(0.052, 0.052, 0.02, 16), toon(P.creme), [-0.18, 0.965, 0.0]);
  for (let i = 0; i < 4; i++) teil(g, G.kugel(0.04, 12, 10), toon(P.orange), [-0.22 + i * 0.09, 0.12, 0.03]);
  // Gefrierfachtür
  teil(g, G.kiste(W, 0.44, 0.05, 0.07), k, [0, y0 + H - 0.23, D / 2 + 0.025]);
  teil(g, G.kapsel(0.014, 0.14), toon(P.kupfer), [W / 2 - 0.08, y0 + H - 0.32, D / 2 + 0.065], [0, 0, PI / 2]);
  teil(g, G.ebene(0.2, 0.05), toon('#FFFFFF', { map: schild('ORANGEFROST', { grund: P.safran, farbe: P.rost }) }), [-0.14, y0 + H - 0.08, D / 2 + 0.051]);
  // Haupttür
  const tuer = beweglich(gruppe(g, [-W / 2, 0, D / 2 + 0.025]));
  const th = H - 0.49;
  teil(tuer, G.kiste(W, th, 0.05, 0.07), k, [W / 2, y0 + th / 2 + 0.02, 0]);
  teil(tuer, G.kapsel(0.016, 0.32), toon(P.kupfer), [W - 0.07, y0 + th - 0.25, 0.042]);
  const magnetFarben = [P.rost, P.koralle, P.kuerbis, P.creme];
  for (let i = 0; i < 4; i++) teil(tuer, G.zyl(0.022, 0.022, 0.012, 14), toon(magnetFarben[i]), [0.18 + (i % 2) * 0.16, y0 + 0.75 + Math.floor(i / 2) * 0.18, 0.03], [PI / 2, 0, 0]);
  teil(tuer, G.box(0.1, 0.13, 0.004), toon(P.papier), [0.27, y0 + 0.82, 0.027], [0, 0, 0.1]);
  // Türfächer innen
  for (const y of [0.35, 0.75]) {
    teil(tuer, G.box(W - 0.12, 0.012, 0.08), toon(P.creme), [W / 2, y, -0.065]);
    teil(tuer, G.box(W - 0.12, 0.06, 0.01), toon(P.creme), [W / 2, y + 0.03, -0.105]);
  }
  for (let i = 0; i < 3; i++) teil(tuer, G.zyl(0.022, 0.022, 0.16, 10), toon([P.safran, P.koralle, P.creme][i]), [0.2 + i * 0.16, 0.44, -0.065]);
  const s = schacht(g, [0.12, y0 + H, 0.12]);
  huelle(g, [0.82, 1.85, 0.82], [0, 0.92, 0.05]);
  nav.hindernis({ x0: -10.92, x1: -10.1, z0: -1.15, z1: -0.35 });
  let auf = 0;
  return {
    gruppe: g, schacht: s, anker: { x: -8.85, z: -0.85 }, blick: new THREE.Vector3(-10.35, 1.15, -0.75),
    update(t, dt, z) {
      auf = naeher(auf, z.aktiv ? 1 : 0, dt, 4);
      tuer.rotation.y = -1.85 * auf;
    },
  };
}

function apotheke(eltern, nav) {
  const g = gruppe(eltern, [-7.6, 1.55, 5.8], PI);
  const k = toon(P.creme);
  const W = 0.62, H = 0.72, D = 0.16;
  teil(g, G.box(W, H, 0.02), k, [0, 0, -D / 2 + 0.01]);
  for (const x of [-W / 2 + 0.015, W / 2 - 0.015]) teil(g, G.box(0.03, H, D), k, [x, 0, 0]);
  for (const y of [-H / 2 + 0.015, H / 2 - 0.015, 0.02]) teil(g, G.box(W, 0.03, D), k, [0, y, 0]);
  teil(g, G.ebene(W - 0.06, H - 0.06), flach(P.papier), [0, 0, -D / 2 + 0.021]);
  const flaschen = [P.kuerbis, P.koralle, P.safran, P.rost, P.mandarine];
  for (let i = 0; i < 5; i++) {
    const hh = 0.1 + (i % 3) * 0.03;
    teil(g, G.zyl(0.025, 0.025, hh, 12), toon(flaschen[i]), [-0.22 + i * 0.11, 0.035 + hh / 2, -0.01]);
    teil(g, G.kugel(0.018, 10, 8), toon(P.creme), [-0.22 + i * 0.11, 0.04 + hh, -0.01]);
  }
  teil(g, G.kiste(0.14, 0.08, 0.07, 0.01), toon(P.papier), [-0.15, -0.29, 0]);
  teil(g, G.box(0.06, 0.012, 0.072), toon(P.koralle), [-0.15, -0.29, 0.0]);
  teil(g, G.kiste(0.12, 0.1, 0.06, 0.01), toon(P.aprikose), [0.12, -0.28, 0]);
  teil(g, G.zyl(0.006, 0.006, 0.14, 6), toon(P.rost), [0.03, -0.2, 0.02], [0, 0, 0.3]);
  const tuer = beweglich(gruppe(g, [-W / 2, 0, D / 2]));
  teil(tuer, G.kiste(W, H, 0.03, 0.03), toon(P.koralle), [W / 2, 0, 0.015]);
  teil(tuer, G.kiste(0.27, 0.085, 0.014, 0.008), toon(P.creme), [W / 2, 0.02, 0.035]);
  teil(tuer, G.kiste(0.085, 0.27, 0.014, 0.008), toon(P.creme), [W / 2, 0.02, 0.035]);
  teil(tuer, G.kugel(0.02, 12, 10), toon(P.safran), [W - 0.06, -0.02, 0.04]);
  // Ablage darunter mit Zahnputzbecher
  teil(g, G.kiste(0.52, 0.02, 0.13, 0.008), toon(P.creme), [0, -0.44, 0.03]);
  teil(g, G.zyl(0.032, 0.026, 0.085, 14), toon(P.koralle), [-0.17, -0.388, 0.03]);
  for (const [x, f] of [[-0.18, P.safran], [-0.16, P.creme]]) teil(g, G.box(0.01, 0.15, 0.01), toon(f), [x, -0.34, 0.03], [0, 0, (x + 0.17) * 8]);
  const s = schacht(g, [0.12, -0.43, 0.04]);
  huelle(g, [0.72, 1.0, 0.32], [0, -0.1, 0.06]);
  let auf = 0;
  return {
    gruppe: g, schacht: s, anker: { x: -7.6, z: 4.15 }, blick: new THREE.Vector3(-7.6, 1.42, 5.8),
    update(t, dt, z) {
      auf = naeher(auf, z.aktiv ? 1 : 0, dt, 4);
      tuer.rotation.y = -1.7 * auf;
    },
  };
}

function bett(eltern, nav) {
  const g = gruppe(eltern, [9.35, 0, 3.0], -PI / 2);
  teil(g, G.dreh([[0.001, 0], [1.3, 0], [1.36, 0.04], [1.37, 0.28], [1.33, 0.32], [0.001, 0.32]], 64), toon(P.maron));
  teil(g, G.dreh([[0.001, 0.3], [1.22, 0.3], [1.27, 0.36], [1.27, 0.48], [1.2, 0.53], [0.001, 0.53]], 64), toon(P.creme));
  teil(g, G.zyl(1.45, 1.45, 0.85, 48, true, PI / 2, PI), toon(P.terrakotta, { seite: 'doppelt' }), [0, 0.55, 0]);
  teil(g, G.torus(1.45, 0.07, 10, 48, PI), toon(P.kuerbis), [0, 0.98, 0], [PI / 2, 0, PI]);
  for (const [x, f] of [[-0.33, P.creme], [0.33, P.pfirsich]]) teil(g, G.kapsel(0.13, 0.36, 8), toon(f), [x, 0.64, -0.78], [0, 0, PI / 2]);
  const decke = beweglich(gruppe(g, [0, 0, 0]));
  teil(decke, G.kiste(1.95, 0.1, 1.45, 0.05), toon('#FFFFFF', { map: muster('blumen', [P.koralle, P.safran, P.creme], 0.55) }), [0, 0.57, 0.28]);
  teil(decke, G.kapsel(0.07, 1.8, 6), toon(P.creme), [0, 0.6, -0.42], [0, 0, PI / 2]);
  const s = schacht(g, [0.72, 1.045, -1.27], -0.5);
  huelle(g, [2.85, 1.05, 2.85], [0, 0.52, 0]);
  nav.hindernis({ x: 9.35, z: 3.0, r: 1.42 });
  let ziehen = 0;
  return {
    gruppe: g, schacht: s, anker: { x: 7.3, z: 3.0 }, blick: new THREE.Vector3(9.35, 0.55, 3.0),
    liegen: { pos: new THREE.Vector3(9.65, 0.95, 3.0), yaw: PI / 2, pitch: 1.18 },
    update(t, dt, z) {
      ziehen = naeher(ziehen, z.liegen ? 1 : 0, dt, 3);
      decke.position.z = -0.3 * ziehen;
      decke.position.y = 0.02 * ziehen;
    },
  };
}

function wecker(eltern, nav) {
  const g = gruppe(eltern, [10.45, 0.48, 4.98], -PI / 2);
  const huepf = beweglich(gruppe(g, [0, 0, 0]));
  const k = toon(P.mandarine);
  teil(huepf, G.zyl(0.075, 0.075, 0.05, 32), k, [0, 0.11, 0], [PI / 2, 0, 0]);
  teil(huepf, G.torus(0.072, 0.008, 8, 32), toon(P.kupfer), [0, 0.11, 0.026]);
  teil(huepf, G.scheibe(0.064, 32), toon('#FFFFFF', { map: zifferblatt(P.creme, P.tinte) }), [0, 0.11, 0.0255]);
  const zeiger = beweglich(gruppe(huepf, [0, 0.11, 0.029]));
  const mk = (b, l, f, z) => { const zg = new THREE.Group(); zg.position.z = z; teil(zg, G.box(b, l, 0.003), toon(f), [0, l / 2 - 0.006, 0]); zeiger.add(zg); return zg; };
  const stunde = mk(0.007, 0.036, P.tinte, 0), minute = mk(0.005, 0.052, P.tinte, 0.002), sekunde = mk(0.0018, 0.056, P.rost, 0.004);
  for (const sx of [-1, 1]) {
    teil(huepf, G.kugel(0.042, 20, 10, 0, PI * 2, 0, PI / 2), toon(P.kupfer, { seite: 'doppelt' }), [sx * 0.052, 0.18, 0], [0, 0, -sx * 0.5]);
    teil(huepf, G.zyl(0.005, 0.005, 0.03, 6), toon(P.kupfer), [sx * 0.04, 0.165, 0], [0, 0, -sx * 0.5]);
    teil(huepf, G.zyl(0.006, 0.006, 0.05, 6), toon(P.kupfer), [sx * 0.045, 0.03, 0], [0, 0, sx * 0.4]);
    teil(huepf, G.kugel(0.014, 10, 8), toon(P.kupfer), [sx * 0.056, 0.008, 0]);
  }
  teil(huepf, G.torus(0.04, 0.005, 6, 16, PI), toon(P.kupfer), [0, 0.2, -0.012]);
  teil(huepf, G.zyl(0.004, 0.004, 0.04, 6), toon(P.kupfer), [0, 0.2, 0.0]);
  const s = schacht(g, [-0.25, 0, -0.05]);
  huelle(g, [0.3, 0.3, 0.2], [0, 0.14, 0]);
  let klingel = 0;
  return {
    gruppe: g, schacht: s, anker: { x: 8.95, z: 5.0 }, blick: new THREE.Vector3(10.45, 0.6, 4.98),
    update(t, dt) {
      const d = new Date();
      const sek = d.getSeconds() + d.getMilliseconds() / 1000;
      sekunde.rotation.z = -(Math.floor(sek) / 60) * PI * 2;
      minute.rotation.z = -((d.getMinutes() + sek / 60) / 60) * PI * 2;
      stunde.rotation.z = -(((d.getHours() % 12) + d.getMinutes() / 60) / 12) * PI * 2;
      klingel = Math.max(0, klingel - dt);
      huepf.rotation.z = klingel > 0 ? Math.sin(t * 60) * 0.08 * klingel : 0;
      huepf.position.y = klingel > 0 ? Math.abs(Math.sin(t * 30)) * 0.01 : 0;
    },
    klingeln() { klingel = 1.4; },
  };
}

function kassettenturm(eltern, nav, register) {
  const g = gruppe(eltern, [-4.72, 0, -1.98], PI / 2);
  const holz = toon(P.zimt);
  teil(g, G.kiste(0.46, 0.06, 0.32, 0.02), toon(P.maron), [0, 0.03, 0]);
  for (const x of [-0.215, 0.215]) teil(g, G.kiste(0.03, 1.34, 0.3, 0.01), holz, [x, 0.73, 0]);
  teil(g, G.box(0.42, 1.3, 0.015), toon(P.maron), [0, 0.73, -0.14]);
  teil(g, G.kiste(0.48, 0.05, 0.32, 0.02), toon(P.maron), [0, 1.42, 0]);
  // Kassetten-Atlas: alle Etiketten in einer Textur
  const eintraege = Object.values(register.kassetten).map((k) => ({ etikett: k.etikett, farbe: k.farbe }));
  const leerFarben = [P.creme, P.pfirsich, P.sand, P.aprikose];
  while (eintraege.length < 28) eintraege.push({ etikett: 'FREI', farbe: leerFarben[eintraege.length % leerFarben.length] });
  const atlas = document.createElement('canvas');
  atlas.width = 512; atlas.height = 512;
  const actx = atlas.getContext('2d');
  eintraege.forEach((e, i) => zeichneKassette(actx, (i % 4) * 128, Math.floor(i / 4) * 64, 128, 64, e.etikett, e.farbe));
  const atlasT = new THREE.CanvasTexture(atlas);
  atlasT.colorSpace = THREE.SRGBColorSpace;
  atlasT.anisotropy = 4;
  const front = toon('#FFFFFF', { map: atlasT });
  const koerper = toon(P.tinte);
  eintraege.forEach((e, i) => {
    const spalte = i % 2, reihe = Math.floor(i / 2);
    const x = spalte ? 0.1 : -0.1, y = 0.11 + reihe * 0.088;
    const kipp = (i * 7) % 5 === 0 ? 0.12 : 0;
    teil(g, G.kiste(0.17, 0.075, 0.02, 0.004), koerper, [x, y, 0.06], [-kipp, 0, 0]);
    const geo = new THREE.PlaneGeometry(0.168, 0.074);
    const u0 = (i % 4) / 4, v1 = 1 - Math.floor(i / 4) / 8, v0 = v1 - 1 / 8;
    const uv = geo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) * 0.25, v0 + uv.getY(k) * 0.125);
    teil(g, geo, front, [x, y, 0.0705 + kipp * 0.004], [-kipp, 0, 0]);
  });
  teil(g, G.ebene(0.42, 0.1), toon('#FFFFFF', { map: schild('KASSETTEN', { grund: P.safran, rand: P.tinte }) }), [0, 1.36, 0.161]);
  const stern = beweglich(teil(g, G.oktaeder(0.07), toon(P.safran), [0, 1.56, 0]));
  huelle(g, [0.5, 1.6, 0.4], [0, 0.8, 0]);
  nav.hindernis({ x0: -4.92, x1: -4.55, z0: -2.22, z1: -1.74 });
  return {
    gruppe: g, schacht: null, anker: { x: -3.35, z: -1.98 }, blick: new THREE.Vector3(-4.7, 0.95, -1.98),
    update(t) { stern.rotation.y = t * 0.8; stern.position.y = 1.56 + Math.sin(t * 1.5) * 0.02; },
  };
}

// ------------------------------------------------------------------ Bauecke (Klemmbausteine)
function bauecke(eltern, nav) {
  const g = gruppe(eltern, [3.5, 0, 4.8]);
  teil(g, G.zyl(0.95, 0.95, 0.012, 40), toon(P.koralle), [0, 0.006, 0]);
  teil(g, G.torus(0.92, 0.02, 8, 48), toon(P.rost), [0, 0.014, 0], [PI / 2, 0, 0]);
  // niedriger Bautisch mit sandfarbener Grundplatte
  const M = 0.032, seite = PLATTE * M;
  teil(g, G.kiste(seite + 0.08, 0.16, seite + 0.08, 0.02), toon(P.kupfer), [0, 0.08, 0]);
  teil(g, G.box(seite, 0.008, seite), toon(P.sand), [0, 0.164, 0]);
  const modell = beweglich(gruppe(g, [-seite / 2, 0.168, -seite / 2]));
  // Kiste mit losen Steinen
  const kiste = gruppe(g, [0.62, 0, -0.42], 0.4);
  teil(kiste, G.kiste(0.42, 0.22, 0.3, 0.02), toon(P.mandarine), [0, 0.11, 0]);
  teil(kiste, G.box(0.38, 0.01, 0.26), toon(P.maron), [0, 0.2, 0]);
  const haufen = beweglich(gruppe(g, [0, 0, 0]));
  let letzteSteine = null;
  // eigene Materialkopien, damit das Hover-Leuchten keine anderen Gegenstände gleicher Farbe trifft
  const eigen = (o) => { o.traverse((m) => { if (m.isMesh) m.material = m.material.clone(); }); return o; };
  function zeige(steine, rest) {
    let x = 11;
    const r = () => ((x = (x * 16807) % 2147483647) / 2147483647);
    const sig = JSON.stringify(steine);
    if (sig !== letzteSteine) {
      letzteSteine = sig;
      modell.clear();
      if (steine.length) modell.add(eigen(steinGruppe(steine, M)));
    }
    haufen.clear();
    // lose Steine: aus der Kiste ragend und auf dem Teppich verstreut
    const lose = [];
    rest.forEach((reihe, f) => reihe.forEach((n, c) => { for (let i = 0; i < n; i++) lose.push({ f, c }); }));
    const sichtbar = lose.slice(0, 60);
    const pos = [];
    sichtbar.forEach(({ f, c }, i) => {
      const inKiste = i < 34;
      const w = r() * Math.PI * 2, d = 0.55 + r() * 0.3;
      pos.push(inKiste
        ? { f, c, x: 0.62 + (r() - 0.5) * 0.3, y: 0.2 + r() * 0.04, z: -0.42 + (r() - 0.5) * 0.2, rot: r() * 3 }
        : { f, c, x: Math.cos(w) * d, y: 0.012, z: Math.sin(w) * d, rot: r() * 3 });
    });
    for (const p of pos) {
      const s = eigen(steinGruppe([{ f: p.f, c: p.c, x: 0, y: 0, z: 0, r: 0 }], M));
      s.position.set(p.x, p.y, p.z);
      s.rotation.y = p.rot;
      haufen.add(s);
    }
  }
  zeige([], FORMEN.map(() => FARBEN.map(() => 0)));
  huelle(g, [1.5, 0.5, 1.4], [0.1, 0.25, -0.1]);
  nav.hindernis({ x: 3.5, z: 4.8, r: 0.5 });
  nav.hindernis({ x: 4.12, z: 4.38, r: 0.28 });
  return { gruppe: g, schacht: null, anker: { x: 3.1, z: 3.4 }, blick: new THREE.Vector3(3.5, 0.3, 4.8), zeige, update() {} };
}

// ------------------------------------------------------------------ Flipperautomat
function flipper(eltern, nav) {
  const g = gruppe(eltern, [-0.6, 0, 5.25], PI);
  const holz = toon(P.rost), kante = toon(P.tinte), chrom = toon(P.creme);
  for (const [x, z] of [[-0.3, -0.5], [0.3, -0.5], [-0.3, 0.5], [0.3, 0.5]]) teil(g, G.zyl(0.025, 0.03, 0.78, 10), chrom, [x, 0.39, z]);
  // Gehäuse, leicht geneigt
  const kasten = gruppe(g, [0, 0.86, 0], 0);
  kasten.rotation.x = -0.07;
  teil(kasten, G.kiste(0.7, 0.24, 1.25, 0.03), holz, [0, 0, 0]);
  const tisch = malflaeche(256, 461);
  maleTisch(tisch.ctx, 256, 461, 0);
  tisch.textur.needsUpdate = true;
  teil(kasten, G.ebene(0.62, 1.12), toon('#FFFFFF', { map: tisch.textur }), [0, 0.121, 0], [-PI / 2, 0, 0]);
  teil(kasten, G.box(0.66, 0.012, 1.18), new THREE.MeshBasicMaterial({ color: '#FFF4E0', transparent: true, opacity: 0.12 }), [0, 0.135, 0]);
  teil(kasten, G.kiste(0.08, 0.04, 0.04, 0.01), kante, [-0.36, 0.06, 0.5]);
  teil(kasten, G.kiste(0.08, 0.04, 0.04, 0.01), kante, [0.36, 0.06, 0.5]);
  // Kopfteil mit Schild
  const kopf = gruppe(g, [0, 0.98, -0.6]);
  teil(kopf, G.kiste(0.72, 0.62, 0.12, 0.03), holz, [0, 0.31, 0]);
  const schildM = toon('#FFFFFF', { map: schild('FLIPPER', { breite: 512, hoehe: 256, grund: P.safran, farbe: P.tinte, rand: P.tinte }) });
  teil(kopf, G.ebene(0.62, 0.42), schildM, [0, 0.33, 0.062]);
  huelle(g, [0.8, 1.7, 1.4], [0, 0.85, 0]);
  nav.hindernis({ x: -0.6, z: 5.25, r: 0.62 });
  return {
    gruppe: g, schacht: null, anker: { x: -0.6, z: 4.0 }, blick: new THREE.Vector3(-0.6, 0.9, 5.25),
    update() {},
    zeigeTisch(nr) { maleTisch(tisch.ctx, 256, 461, nr); tisch.textur.needsUpdate = true; },
  };
}

const BAUPLAENE = {
  aktenordner, schuhkarton, schreibmaschine, spieltisch, buecherregal, plattenspieler,
  fernseher, telefon, lavalampe, herd, kuehlschrank, apotheke, bett, wecker,
  bauecke, flipper,
};

/** Baut alle Gegenstände. Liefert Map id -> Objekt. */
export function baueObjekte(wurzel, nav, register) {
  const objekte = new Map();
  const alle = [...Object.keys(BAUPLAENE), 'kassettenturm'];
  for (const id of alle) {
    const daten = id === 'kassettenturm'
      ? { titel: 'Kassettenturm', raum: 'wohnzimmer', klang: 'kassettenturm', lautmalerei: 'KLAPPER-DI-KLACK!' }
      : register.objekte[id];
    const o = id === 'kassettenturm' ? kassettenturm(wurzel, nav, register) : BAUPLAENE[id](wurzel, nav);
    o.id = id;
    o.daten = daten;
    o.gruppe.userData.objektId = id;
    // eigene Materialkopien, damit Hover-Leuchten nur diesen Gegenstand trifft
    const kopien = new Map();
    o.gruppe.traverse((m) => {
      if (!m.isMesh || m.userData.huelle) return;
      const tausche = (mat) => { if (!kopien.has(mat)) kopien.set(mat, mat.clone()); return kopien.get(mat); };
      m.material = Array.isArray(m.material) ? m.material.map(tausche) : tausche(m.material);
    });
    verschmelzen(o.gruppe);
    o.leuchten = 0;
    objekte.set(id, o);
  }
  return objekte;
}

/** Setzt sanftes Leuchten (Hover/Aktiv) auf alle Materialien eines Gegenstands. */
export function leuchte(o, staerke, farbe = P.safran) {
  if (Math.abs(o.leuchten - staerke) < 0.004) return;
  o.leuchten = staerke;
  o.gruppe.traverse((m) => {
    if (!m.isMesh || m.userData.huelle) return;
    for (const mat of [].concat(m.material)) {
      if (!mat.emissive || mat.userData.eigenLeuchten) continue;
      mat.emissive.set(farbe);
      mat.emissiveIntensity = staerke;
    }
  });
}

/** Steckt eine Kassette in den Schacht (mit kleiner Animation) oder leert ihn. */
export function steckeKassette(o, eintrag, t, sofort = false) {
  const s = o.schacht;
  if (!s) return;
  const alt = s.kassette;
  const neu = eintrag ? baueKassette(eintrag) : null;
  if (neu) {
    neu.position.set(0, sofort ? 0.012 : 0.12, 0);
    neu.scale.setScalar(sofort ? 1 : 0.001);
    s.halter.add(neu);
  }
  s.kassette = neu;
  s.wechsel = sofort ? null : { start: t, alt, neu };
  if (sofort && alt) s.halter.remove(alt);
}

export function schachtUpdate(o, t) {
  const s = o.schacht;
  if (!s) return;
  if (s.wechsel) {
    const p = Math.min(1, (t - s.wechsel.start) / 0.7);
    if (s.wechsel.alt) {
      const pa = Math.min(1, p * 2);
      s.wechsel.alt.position.y = 0.012 + pa * 0.12;
      s.wechsel.alt.scale.setScalar(Math.max(0.001, 1 - pa));
    }
    if (s.wechsel.neu) {
      const pn = Math.max(0, p * 2 - 1);
      const e = 1 - Math.pow(1 - pn, 3);
      s.wechsel.neu.position.y = 0.12 - e * 0.108;
      s.wechsel.neu.scale.setScalar(Math.max(0.001, Math.min(1, pn * 1.6)));
    }
    if (p >= 1) {
      if (s.wechsel.alt) s.halter.remove(s.wechsel.alt);
      s.wechsel = null;
    }
  }
  const leer = !s.kassette;
  s.lampe.material.emissiveIntensity = leer ? 0.6 + Math.sin(t * 4) * 0.5 : 0.25;
  s.lampe.material.emissive.set(leer ? P.safran : P.mandarine);
}
