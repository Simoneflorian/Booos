// Deko-Möbel und surreale Details. Alles aus Grundformen, alles in Orangetönen.
import * as THREE from 'three';
import { P } from './palette.js';
import { toon, flach, schild } from './material.js';
import { G, teil, gruppe } from './bau.js';
import { ohneKontur } from './nachbearbeitung.js';

const PI = Math.PI;

// ------------------------------------------------------------------ Bausteine
export function tulpenfuss(eltern, hoehe, farbe, breite = 0.26) {
  const pts = [[0.001, 0], [breite, 0], [breite + 0.01, 0.012], [breite - 0.02, 0.035], [0.1, 0.11], [0.05, 0.28],
    [0.042, hoehe - 0.07], [0.09, hoehe - 0.012], [0.001, hoehe - 0.004]];
  return teil(eltern, G.dreh(pts, 36), toon(farbe));
}

export function tulpentisch(eltern, pos, { r = 0.6, h = 0.74, platte = P.creme, fuss = P.creme, rand = P.kuerbis } = {}) {
  const g = gruppe(eltern, pos);
  tulpenfuss(g, h - 0.03, fuss);
  teil(g, G.zyl(r, r, 0.035, 48), toon(platte), [0, h - 0.0175, 0]);
  teil(g, G.torus(r, 0.018, 8, 64), toon(rand), [0, h - 0.0175, 0], [PI / 2, 0, 0]);
  return g;
}

export function tulpenstuhl(eltern, pos, rotY, { schale = P.creme, polster = P.koralle } = {}) {
  const g = gruppe(eltern, pos, rotY);
  tulpenfuss(g, 0.42, schale, 0.22);
  teil(g, G.zyl(0.25, 0.22, 0.07, 32), toon(polster), [0, 0.46, 0]);
  const schalenGeo = G.kugel(0.3, 28, 14, PI * 0.08, PI * 1.84, PI * 0.28, PI * 0.42);
  teil(g, schalenGeo, toon(schale, { seite: 'doppelt' }), [0, 0.62, 0], [0, PI / 2, 0]);
  return g;
}

export function kugelLautsprecher(eltern, pos, rotY, farbe = P.creme) {
  const g = gruppe(eltern, pos, rotY);
  teil(g, G.zyl(0.06, 0.08, 0.03, 24), toon(P.maron), [0, 0.015, 0]);
  teil(g, G.kugel(0.14), toon(farbe), [0, 0.17, 0]);
  teil(g, G.scheibe(0.085, 28), toon(P.maron), [0, 0.17, 0.139]);
  teil(g, G.torus(0.088, 0.012, 8, 28), toon(P.kupfer), [0, 0.17, 0.136]);
  return g;
}

export function pendelleuchte(eltern, pos, { r = 0.22, kabel = 0.5, farbe = P.creme, band = P.mandarine } = {}) {
  const g = gruppe(eltern, pos);
  teil(g, G.zyl(0.008, 0.008, kabel, 6), toon(P.tinte), [0, r + kabel / 2, 0]);
  teil(g, G.zyl(0.06, 0.04, 0.05, 16), toon(P.kupfer), [0, r + 0.02, 0]);
  teil(g, G.kugel(r, 28, 18), flach(farbe), [0, 0, 0]);
  teil(g, G.torus(r * 1.005, 0.02, 8, 40), toon(band), [0, 0, 0], [PI / 2, 0, 0]);
  return g;
}

export function pflanze(eltern, pos, { topf = P.terrakotta, blaetter = [P.koralle, P.mandarine, P.safran], hoehe = 1.0, s = 1 } = {}) {
  const g = gruppe(eltern, pos);
  g.scale.setScalar(s);
  teil(g, G.dreh([[0.001, 0], [0.16, 0], [0.2, 0.32], [0.21, 0.34], [0.001, 0.34]], 28), toon(topf));
  teil(g, G.zyl(0.19, 0.19, 0.02, 24), toon(P.maron), [0, 0.33, 0]);
  const blatt = G.kugel(0.17, 16, 10);
  for (let i = 0; i < 9; i++) {
    const w = i * 2.4, hh = 0.45 + (i / 9) * (hoehe - 0.4);
    const stiel = new THREE.Group();
    stiel.position.set(0, 0.34, 0);
    stiel.rotation.set(0.5 + (i % 3) * 0.18, w, 0);
    g.add(stiel);
    teil(stiel, G.zyl(0.008, 0.01, hh, 5), toon(P.zimt), [0, hh / 2, 0]);
    teil(stiel, blatt, toon(blaetter[i % blaetter.length]), [0, hh, 0.08], [0.9, 0, 0], [0.75, 0.14, 1.25]);
  }
  return g;
}

export function rundteppich(eltern, pos, r, farben) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d');
  const n = farben.length * 2;
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = farben[i % farben.length];
    ctx.beginPath(); ctx.arc(256, 256, 256 * (1 - i / n), 0, PI * 2); ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return teil(eltern, G.scheibe(r, 64), toon('#FFFFFF', { map: t }), [pos[0], 0.008, pos[2]], [-PI / 2, 0, 0]);
}

function zifferblatt(grund = P.creme, ziffern = P.tinte, rand = null) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = grund; ctx.beginPath(); ctx.arc(128, 128, 128, 0, PI * 2); ctx.fill();
  if (rand) { ctx.strokeStyle = rand; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(128, 128, 120, 0, PI * 2); ctx.stroke(); }
  ctx.fillStyle = ziffern;
  ctx.font = '38px Bangers, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let i = 1; i <= 12; i++) {
    const w = (i / 12) * PI * 2 - PI / 2;
    ctx.fillText(String(i), 128 + Math.cos(w) * 94, 128 + Math.sin(w) * 94 + 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export { zifferblatt };

// ------------------------------------------------------------------ Räume
export function richteDekoEin(wurzel, nav) {
  const animiert = [];
  const deko = gruppe(wurzel);
  deko.name = 'deko';

  // ================= Wohnzimmer
  // Lowboard an der linken Wand (Medienwand)
  const lb = gruppe(deko, [-4.67, 0, 0], PI / 2);
  teil(lb, G.kiste(3.4, 0.42, 0.45, 0.04), toon(P.zimt), [0, 0.29, 0]);
  for (let i = 0; i < 4; i++) {
    teil(lb, G.kiste(0.8, 0.32, 0.03, 0.012), toon(i % 2 ? P.aprikose : P.mandarine), [-1.25 + i * 0.83, 0.29, 0.225]);
    teil(lb, G.zyl(0.03, 0.03, 0.02, 16), toon(P.creme), [-1.25 + i * 0.83 + (i % 2 ? -0.3 : 0.3), 0.29, 0.245], [PI / 2, 0, 0]);
  }
  for (const x of [-1.6, 1.6]) for (const z of [-0.17, 0.17]) teil(lb, G.zyl(0.025, 0.015, 0.08, 8), toon(P.maron), [x, 0.04, z]);
  nav.hindernis({ x0: -4.92, x1: -4.42, z0: -1.72, z1: 1.72 });
  kugelLautsprecher(deko, [-4.66, 0.5, -1.45], PI / 2, P.creme);
  kugelLautsprecher(deko, [-4.66, 0.5, 1.45], PI / 2, P.creme);

  // Sonnenuhr (Starburst) über dem Lowboard
  const sb = gruppe(deko, [-4.88, 2.05, 0], PI / 2);
  teil(sb, G.zyl(0.13, 0.13, 0.04, 32), toon(P.kupfer), [0, 0, 0.02], [PI / 2, 0, 0]);
  teil(sb, G.scheibe(0.1, 32), toon('#FFFFFF', { map: zifferblatt(P.creme, P.tinte) }), [0, 0, 0.041]);
  for (let i = 0; i < 16; i++) {
    const w = (i / 16) * PI * 2, l = i % 2 ? 0.3 : 0.42;
    const strahl = teil(sb, G.zyl(0.008, 0.008, l, 6), toon(P.kupfer), [Math.cos(w) * (0.13 + l / 2), Math.sin(w) * (0.13 + l / 2), 0.02]);
    strahl.rotation.z = w - PI / 2;
    teil(sb, G.kugel(i % 2 ? 0.022 : 0.03, 10, 8), toon(i % 2 ? P.safran : P.kuerbis), [Math.cos(w) * (0.13 + l), Math.sin(w) * (0.13 + l), 0.02]);
  }
  const zeigerS = gruppe(sb, [0, 0, 0.05]);
  zeigerS.userData.beweglich = true;
  const stundeS = teil(zeigerS, G.box(0.012, 0.055, 0.006), toon(P.tinte), [0, 0.025, 0]);
  const minuteS = teil(zeigerS, G.box(0.008, 0.08, 0.006), toon(P.tinte), [0, 0.035, 0.004]);
  const stundeG = new THREE.Group(); const minuteG = new THREE.Group();
  zeigerS.add(stundeG, minuteG); stundeG.add(stundeS); minuteG.add(minuteS);
  animiert.push(() => {
    const d = new Date();
    minuteG.rotation.z = -(d.getMinutes() / 60) * PI * 2;
    stundeG.rotation.z = -((d.getHours() % 12 + d.getMinutes() / 60) / 12) * PI * 2;
  });

  // Rundes Sofa als Bogen um die Medienwand
  const sofaFarben = [P.kuerbis, P.mandarine, P.kuerbis, P.mandarine];
  for (let i = 0; i < 4; i++) {
    const a = (-38 + i * (76 / 3)) * (PI / 180);
    const x = -4.3 + 2.55 * Math.cos(a), z = 2.55 * Math.sin(a);
    const rot = Math.atan2(-Math.cos(a), -Math.sin(a));
    const s = gruppe(deko, [x, 0, z], rot);
    teil(s, G.kiste(0.86, 0.36, 0.66, 0.08), toon(sofaFarben[i]), [0, 0.2, 0.04]);
    teil(s, G.kiste(0.82, 0.14, 0.56, 0.06), toon(P.safran), [0, 0.43, 0.08]);
    teil(s, G.kiste(0.86, 0.58, 0.24, 0.1), toon(sofaFarben[i]), [0, 0.52, -0.3]);
    teil(s, G.zyl(0.05, 0.05, 0.03, 12), toon(P.maron), [0, 0.015, 0.04]);
    nav.hindernis({ x, z, r: 0.48 });
  }
  teil(deko, G.kapsel(0.11, 0.36), toon(P.koralle), [-1.95, 0.62, -0.4], [0.3, 0.6, PI / 2.3]);
  teil(deko, G.kapsel(0.1, 0.3), toon(P.creme), [-1.9, 0.6, 0.65], [-0.2, -0.4, PI / 2.2]);
  rundteppich(deko, [-3.15, 0, 0], 1.25, [P.safran, P.mandarine, P.creme, P.kuerbis]);

  // Bogenlampe hinter dem Sofa
  const arco = gruppe(deko, [-0.75, 0, -1.55]);
  teil(arco, G.kiste(0.36, 0.26, 0.26, 0.04), toon(P.creme), [0, 0.13, 0]);
  const bogen = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.25, 0), new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(-0.35, 2.4, 0.25),
    new THREE.Vector3(-1.2, 2.55, 0.85), new THREE.Vector3(-1.75, 2.25, 1.25)]);
  teil(arco, new THREE.TubeGeometry(bogen, 48, 0.022, 8, false), toon(P.sand));
  const schirm = gruppe(arco, [-1.78, 2.2, 1.28]);
  teil(schirm, G.kugel(0.26, 28, 12, 0, PI * 2, 0, PI / 2), toon(P.kuerbis, { seite: 'doppelt' }), [0, -0.08, 0]);
  teil(schirm, G.scheibe(0.2, 24), flach(P.creme), [0, -0.075, 0], [PI / 2, 0, 0]);
  nav.hindernis({ x: -0.75, z: -1.55, r: 0.24 });

  // Pendelleuchten
  pendelleuchte(deko, [1.6, 2.35, -1.2], { r: 0.25, kabel: 0.4 });
  pendelleuchte(deko, [-0.4, 2.5, 3.0], { r: 0.2, kabel: 0.3, band: P.kuerbis });

  // Ecke hinten links: große Pflanze, hinten rechts kleine
  pflanze(deko, [-4.35, 0, -5.35], { hoehe: 1.3, s: 1.15 });
  nav.hindernis({ x: -4.35, z: -5.35, r: 0.35 });

  // Bild an der Vorderwand
  const bildC = document.createElement('canvas');
  bildC.width = 256; bildC.height = 192;
  const bctx = bildC.getContext('2d');
  const verlauf = bctx.createLinearGradient(0, 0, 0, 192);
  verlauf.addColorStop(0, P.koralle); verlauf.addColorStop(1, P.safran);
  bctx.fillStyle = verlauf; bctx.fillRect(0, 0, 256, 192);
  bctx.fillStyle = P.creme; bctx.beginPath(); bctx.arc(128, 120, 62, PI, 0); bctx.fill();
  for (let i = 0; i < 4; i++) { bctx.fillStyle = [P.kuerbis, P.rost, P.terrakotta, P.maron][i]; bctx.fillRect(0, 120 + i * 18, 256, 18); }
  const bildT = new THREE.CanvasTexture(bildC); bildT.colorSpace = THREE.SRGBColorSpace;
  const bild = gruppe(deko, [0.6, 1.7, 5.88], PI);
  teil(bild, G.kiste(1.16, 0.88, 0.04, 0.015), toon(P.rost));
  teil(bild, G.ebene(1.04, 0.76), toon('#FFFFFF', { map: bildT }), [0, 0, 0.021]);

  // ================= Arbeitszimmer
  const tisch = gruppe(deko, [8.0, 0, -5.5]);
  teil(tisch, G.kiste(1.8, 0.05, 0.76, 0.02), toon(P.karamell), [0, 0.745, 0]);
  teil(tisch, G.kiste(0.46, 0.7, 0.7, 0.03), toon(P.kuerbis), [0.62, 0.36, 0]);
  for (let i = 0; i < 3; i++) {
    teil(tisch, G.kiste(0.4, 0.18, 0.02, 0.01), toon(P.mandarine), [0.62, 0.15 + i * 0.22, 0.355]);
    teil(tisch, G.zyl(0.018, 0.018, 0.02, 12), toon(P.creme), [0.62, 0.15 + i * 0.22, 0.37], [PI / 2, 0, 0]);
  }
  teil(tisch, G.box(0.05, 0.72, 0.6), toon(P.zimt), [-0.85, 0.36, 0]);
  nav.hindernis({ x0: 7.05, x1: 8.95, z0: -5.92, z1: -5.1 });
  // Schreibtischlampe (Pilz)
  const lampe = gruppe(tisch, [-0.68, 0.77, -0.18]);
  teil(lampe, G.zyl(0.08, 0.09, 0.03, 24), toon(P.creme));
  teil(lampe, G.zyl(0.015, 0.015, 0.3, 8), toon(P.creme), [0, 0.16, 0]);
  teil(lampe, G.kugel(0.13, 24, 10, 0, PI * 2, 0, PI / 2), toon(P.safran, { seite: 'doppelt' }), [0, 0.3, 0]);
  teil(lampe, G.scheibe(0.12, 20), flach(P.papier), [0, 0.302, 0], [PI / 2, 0, 0]);
  // Bürostuhl
  const stuhl = gruppe(deko, [8.0, 0, -4.62], PI);
  for (let i = 0; i < 5; i++) {
    const w = (i / 5) * PI * 2;
    teil(stuhl, G.box(0.04, 0.03, 0.3), toon(P.tinte), [Math.sin(w) * 0.15, 0.04, Math.cos(w) * 0.15], [0, w, 0]);
    teil(stuhl, G.kugel(0.03, 8, 6), toon(P.tinte), [Math.sin(w) * 0.3, 0.03, Math.cos(w) * 0.3]);
  }
  teil(stuhl, G.zyl(0.025, 0.025, 0.4, 8), toon(P.creme), [0, 0.25, 0]);
  teil(stuhl, G.kiste(0.48, 0.1, 0.46, 0.05), toon(P.rost), [0, 0.48, 0]);
  teil(stuhl, G.kiste(0.46, 0.5, 0.09, 0.06), toon(P.rost), [0, 0.8, -0.22], [-0.12, 0, 0]);
  nav.hindernis({ x: 8.0, z: -4.62, r: 0.3 });
  // Sideboard für den Schuhkarton
  const sbd = gruppe(deko, [8.0, 0, -0.34], PI);
  teil(sbd, G.kiste(1.6, 0.6, 0.45, 0.03), toon(P.kupfer), [0, 0.4, 0]);
  for (let i = 0; i < 3; i++) teil(sbd, G.kiste(0.5, 0.5, 0.02, 0.01), toon([P.honig, P.karamell, P.honig][i]), [-0.53 + i * 0.53, 0.4, 0.226]);
  for (const x of [-0.7, 0.7]) teil(sbd, G.zyl(0.02, 0.012, 0.1, 8), toon(P.maron), [x, 0.05, 0]);
  nav.hindernis({ x0: 7.15, x1: 8.85, z0: -0.6, z1: -0.08 });
  // Pinnwand
  const pinn = gruppe(deko, [8.0, 1.62, -0.11], PI);
  teil(pinn, G.kiste(1.3, 0.8, 0.03, 0.01), toon(P.sand));
  const zettelFarben = [P.creme, P.safran, P.pfirsich, P.creme, P.aprikose];
  for (let i = 0; i < 7; i++) {
    const x = -0.5 + (i % 4) * 0.32 + (i > 3 ? 0.15 : 0), y = i > 3 ? -0.2 : 0.17;
    teil(pinn, G.box(0.2, 0.24, 0.004), toon(zettelFarben[i % 5]), [x, y, 0.018], [0, 0, (i % 3 - 1) * 0.12]);
    teil(pinn, G.kugel(0.015, 8, 6), toon(P.rost), [x, y + 0.1, 0.025]);
  }
  pflanze(deko, [5.65, 0, -5.4], { blaetter: [P.safran, P.honig, P.mandarine], hoehe: 0.9 });
  nav.hindernis({ x: 5.65, z: -5.4, r: 0.3 });
  pendelleuchte(deko, [8.0, 2.45, -2.9], { r: 0.2, kabel: 0.35, band: P.rost });
  rundteppich(deko, [8.4, 0, -2.8], 1.0, [P.kuerbis, P.sand, P.rost]);

  // ================= Küche
  const kueche = gruppe(deko);
  const arbeitsplatte = toon(P.creme);
  for (const [x0, x1] of [[-10.86, -8.9], [-8.1, -5.14]]) {
    const b = x1 - x0, mx = (x0 + x1) / 2;
    teil(kueche, G.kiste(b, 0.84, 0.6, 0.02), toon(P.kuerbis), [mx, 0.42, -5.6]);
    teil(kueche, G.kiste(b + 0.02, 0.05, 0.66, 0.015), arbeitsplatte, [mx, 0.87, -5.57]);
    const n = Math.round(b / 0.55);
    for (let i = 0; i < n; i++) {
      const x = x0 + (i + 0.5) * (b / n);
      teil(kueche, G.kiste(b / n - 0.03, 0.7, 0.02, 0.01), toon(i % 2 ? P.safran : P.mandarine), [x, 0.44, -5.29]);
      teil(kueche, G.kiste(0.12, 0.025, 0.025, 0.01), toon(P.creme), [x, 0.72, -5.27]);
    }
    // Oberschränke
    teil(kueche, G.kiste(b - 0.2, 0.62, 0.34, 0.06), toon(P.aprikose), [mx, 1.95, -5.72]);
    for (let i = 0; i < n; i++) {
      const x = x0 + 0.1 + (i + 0.5) * ((b - 0.2) / n);
      teil(kueche, G.zyl(0.025, 0.025, 0.02, 12), toon(P.rost), [x, 1.72, -5.54], [PI / 2, 0, 0]);
    }
  }
  nav.hindernis({ x0: -10.92, x1: -5.1, z0: -5.92, z1: -5.22 });
  // Spüle
  teil(kueche, G.kiste(0.56, 0.02, 0.42, 0.01), toon(P.sand), [-6.45, 0.9, -5.6]);
  teil(kueche, G.dreh([[0.001, 0], [0.04, 0], [0.04, 0.3], [0.03, 0.34], [0.001, 0.34]], 12), toon(P.creme), [-6.45, 0.89, -5.82]);
  teil(kueche, G.torus(0.12, 0.022, 8, 20, PI), toon(P.creme), [-6.45, 1.23, -5.7], [0, PI / 2, 0]);
  // Dunstabzugshaube über dem Herd
  const haube = gruppe(kueche, [-8.5, 2.0, -5.55]);
  teil(haube, G.kugel(0.45, 32, 12, 0, PI * 2, 0, PI / 2), toon(P.rost, { seite: 'doppelt' }), [0, -0.05, 0]);
  teil(haube, G.zyl(0.1, 0.1, 0.75, 16), toon(P.rost), [0, 0.6, 0]);
  teil(haube, G.torus(0.45, 0.025, 8, 40), toon(P.safran), [0, -0.05, 0], [PI / 2, 0, 0]);
  // Küchentisch mit Obstschale
  tulpentisch(deko, [-7.7, 0, -2.5], { r: 0.48, platte: P.creme, fuss: P.kuerbis, rand: P.rost });
  tulpenstuhl(deko, [-7.7, 0, -1.65], PI, { schale: P.kuerbis, polster: P.safran });
  tulpenstuhl(deko, [-6.85, 0, -2.6], -PI / 2, { schale: P.kuerbis, polster: P.safran });
  nav.hindernis({ x: -7.7, z: -2.5, r: 0.5 });
  nav.hindernis({ x: -7.7, z: -1.65, r: 0.3 });
  nav.hindernis({ x: -6.85, z: -2.6, r: 0.3 });
  const schale = gruppe(deko, [-7.7, 0.76, -2.5]);
  teil(schale, G.kugel(0.17, 24, 10, 0, PI * 2, PI / 2, PI / 2), toon(P.creme, { seite: 'doppelt' }), [0, 0.15, 0]);
  for (let i = 0; i < 5; i++) {
    const w = i * 1.3;
    teil(schale, G.kugel(0.065, 16, 12), toon(i === 2 ? P.safran : P.orange), [Math.cos(w) * 0.07, 0.07 + (i === 4 ? 0.06 : 0), Math.sin(w) * 0.07]);
  }
  pendelleuchte(deko, [-7.7, 2.3, -2.5], { r: 0.18, kabel: 0.5 });
  rundteppich(deko, [-7.7, 0, -2.5], 1.05, [P.mandarine, P.creme]);

  // ================= Bad
  const bad = gruppe(deko);
  // runde Wanne
  const wanne = gruppe(bad, [-9.7, 0, 1.35]);
  teil(wanne, G.dreh([[0.001, 0], [0.86, 0], [0.92, 0.1], [0.94, 0.55], [0.9, 0.6], [0.8, 0.58], [0.78, 0.2], [0.001, 0.18]], 48), toon(P.creme));
  teil(wanne, G.zyl(0.79, 0.79, 0.02, 48), toon(P.aprikose), [0, 0.45, 0]);
  teil(wanne, G.torus(0.92, 0.03, 8, 56), toon(P.koralle), [0, 0.57, 0], [PI / 2, 0, 0]);
  const hahn = gruppe(wanne, [-0.82, 0.58, 0.35]);
  teil(hahn, G.zyl(0.025, 0.025, 0.25, 8), toon(P.kupfer), [0, 0.12, 0]);
  teil(hahn, G.torus(0.08, 0.02, 6, 12, PI), toon(P.kupfer), [0.08, 0.25, 0], [0, 0, 0]);
  nav.hindernis({ x: -9.7, z: 1.35, r: 0.95 });
  // Seifenblasen (steigen aus der Wanne)
  const blasen = [];
  for (let i = 0; i < 7; i++) {
    const b = teil(bad, G.kugel(0.05 + (i % 3) * 0.025, 16, 12), toon(P.papier, { transparent: true, deckkraft: 0.45 }), [-9.7, 1, 1.35]);
    b.userData.beweglich = true;
    ohneKontur(b);
    b.userData.phase = i / 7;
    blasen.push(b);
  }
  // Goldfische in der Luft
  const fische = [];
  for (let i = 0; i < 3; i++) {
    const f = gruppe(bad);
    f.userData.beweglich = true;
    const koerper = gruppe(f);
    teil(koerper, G.kugel(0.09, 20, 14), toon(i === 1 ? P.safran : P.orange), [0, 0, 0], [0, 0, 0], [1.3, 0.75, 0.5]);
    const schwanz = teil(koerper, G.kegel(0.07, 0.12, 12), toon(P.koralle), [-0.15, 0, 0], [0, 0, PI / 2], [1, 1, 0.3]);
    teil(koerper, G.kugel(0.016, 8, 6), toon(P.tinte), [0.08, 0.02, 0.035]);
    teil(koerper, G.kugel(0.016, 8, 6), toon(P.tinte), [0.08, 0.02, -0.035]);
    f.userData.schwanz = schwanz;
    f.userData.phase = (i / 3) * PI * 2;
    fische.push(f);
  }
  animiert.push((t) => {
    fische.forEach((f, i) => {
      const w = t * (0.35 + i * 0.07) + f.userData.phase;
      const r = 0.55 + i * 0.18;
      f.position.set(-9.7 + Math.cos(w) * r, 1.45 + i * 0.22 + Math.sin(t * 1.3 + i) * 0.08, 1.35 + Math.sin(w) * r);
      f.rotation.y = -w - PI / 2 * (1);
      f.userData.schwanz.rotation.y = Math.sin(t * 9 + i) * 0.5;
    });
    blasen.forEach((b) => {
      const p = (t * 0.12 + b.userData.phase) % 1;
      b.position.set(-9.7 + Math.sin(p * 9 + b.userData.phase * 20) * 0.35, 0.6 + p * 2.2, 1.35 + Math.cos(p * 7 + b.userData.phase * 11) * 0.35);
      b.scale.setScalar(Math.sin(p * PI) * 1.2 + 0.05);
    });
  });
  // Waschbecken unter der Hausapotheke
  const becken = gruppe(bad, [-7.6, 0, 5.62], PI);
  teil(becken, G.dreh([[0.001, 0.62], [0.26, 0.64], [0.29, 0.86], [0.27, 0.88], [0.24, 0.78], [0.001, 0.76]], 32), toon(P.creme), [0, 0, 0.05]);
  tulpenfuss(becken, 0.64, P.creme, 0.2);
  teil(becken, G.zyl(0.02, 0.02, 0.2, 8), toon(P.kupfer), [0, 0.97, -0.17]);
  teil(becken, G.torus(0.06, 0.016, 6, 12, PI), toon(P.kupfer), [0, 1.07, -0.11], [0, PI / 2, 0]);
  nav.hindernis({ x0: -7.95, x1: -7.25, z0: 5.3, z1: 5.92 });
  // Handtuchhalter
  const tuch = gruppe(bad, [-10.86, 1.15, 4.6], PI / 2);
  teil(tuch, G.zyl(0.015, 0.015, 0.9, 8), toon(P.kupfer), [0, 0, 0.08], [0, 0, PI / 2]);
  teil(tuch, G.kiste(0.4, 0.55, 0.05, 0.02), toon(P.koralle), [-0.2, -0.22, 0.1]);
  teil(tuch, G.kiste(0.34, 0.45, 0.05, 0.02), toon(P.creme), [0.22, -0.18, 0.1]);
  pflanze(deko, [-5.6, 0, 5.4], { blaetter: [P.koralle, P.pfirsich, P.mandarine], hoehe: 0.8, s: 0.9 });
  nav.hindernis({ x: -5.6, z: 5.4, r: 0.3 });
  pendelleuchte(deko, [-8.2, 2.45, 3.0], { r: 0.2, kabel: 0.35, band: P.koralle });
  rundteppich(deko, [-8.1, 0, 3.4], 0.7, [P.koralle, P.creme, P.pfirsich]);

  // ================= Schlafzimmer
  const schrank = gruppe(deko, [6.6, 0, 0.42]);
  teil(schrank, G.kiste(2.0, 2.15, 0.6, 0.12), toon(P.terrakotta), [0, 1.1, 0]);
  for (let i = 0; i < 3; i++) {
    teil(schrank, G.kiste(0.6, 1.9, 0.03, 0.05), toon(i === 1 ? P.koralle : P.rost), [-0.64 + i * 0.64, 1.1, 0.3]);
    teil(schrank, G.torus(0.06, 0.015, 8, 20), toon(P.safran), [-0.64 + i * 0.64 + (i === 2 ? -0.22 : 0.22), 1.1, 0.33]);
  }
  nav.hindernis({ x0: 5.55, x1: 7.65, z0: 0.08, z1: 0.75 });
  // Nachttisch
  const nt = gruppe(deko, [10.5, 0, 4.88], -PI / 2);
  teil(nt, G.kiste(0.48, 0.46, 0.4, 0.06), toon(P.koralle), [0, 0.25, 0]);
  teil(nt, G.kiste(0.4, 0.14, 0.02, 0.02), toon(P.safran), [0, 0.34, 0.2]);
  teil(nt, G.zyl(0.02, 0.02, 0.03, 10), toon(P.creme), [0, 0.34, 0.215], [PI / 2, 0, 0]);
  // zweiter Nachttisch mit Pilzlampe auf der anderen Bettseite
  const nt2 = gruppe(deko, [10.5, 0, 1.12], -PI / 2);
  teil(nt2, G.kiste(0.48, 0.46, 0.4, 0.06), toon(P.koralle), [0, 0.25, 0]);
  teil(nt2, G.kiste(0.4, 0.14, 0.02, 0.02), toon(P.safran), [0, 0.34, 0.2]);
  nav.hindernis({ x0: 10.25, x1: 10.92, z0: 0.85, z1: 1.4 });
  const nl = gruppe(nt2, [0, 0.48, -0.02]);
  teil(nl, G.zyl(0.05, 0.06, 0.03, 16), toon(P.creme));
  teil(nl, G.zyl(0.012, 0.012, 0.2, 6), toon(P.creme), [0, 0.1, 0]);
  teil(nl, G.kugel(0.1, 20, 10, 0, PI * 2, 0, PI / 2), toon(P.mandarine, { seite: 'doppelt' }), [0, 0.2, 0]);
  teil(nl, G.scheibe(0.09, 16), flach(P.papier), [0, 0.2, 0], [PI / 2, 0, 0]);
  nav.hindernis({ x0: 10.25, x1: 10.92, z0: 4.6, z1: 5.15 });
  rundteppich(deko, [7.3, 0, 3.0], 0.95, [P.safran, P.rost, P.koralle]);
  pflanze(deko, [5.6, 0, 5.4], { blaetter: [P.koralle, P.safran, P.terrakotta], hoehe: 1.0 });
  nav.hindernis({ x: 5.6, z: 5.4, r: 0.3 });

  // Planeten-Mobile über dem Bett
  const mobile = gruppe(deko, [9.2, 2.55, 3.0]);
  mobile.userData.beweglich = true;
  teil(mobile, G.zyl(0.006, 0.006, 0.45, 4), toon(P.tinte), [0, 0.22, 0]);
  const arme = [];
  for (let i = 0; i < 3; i++) {
    const arm = gruppe(mobile, [0, -i * 0.18, 0], i * 2.1);
    const l = 0.42 + i * 0.12;
    teil(arm, G.zyl(0.005, 0.005, l * 2, 4), toon(P.tinte), [0, 0, 0], [0, 0, PI / 2]);
    for (const s of [-1, 1]) {
      teil(arm, G.zyl(0.003, 0.003, 0.2, 4), toon(P.tinte), [s * l, -0.1, 0]);
      const r = 0.05 + ((i + (s > 0 ? 1 : 0)) % 3) * 0.025;
      const farbe = [P.safran, P.koralle, P.mandarine, P.aprikose, P.kuerbis, P.creme][(i * 2 + (s > 0 ? 1 : 0)) % 6];
      teil(arm, G.kugel(r, 20, 14), toon(farbe), [s * l, -0.2 - r, 0]);
      if ((i + (s > 0 ? 1 : 0)) % 2 === 0) teil(arm, G.torus(r * 1.6, 0.007, 6, 28), toon(P.creme), [s * l, -0.2 - r, 0], [1.2, 0, 0.3]);
    }
    arme.push(arm);
  }
  animiert.push((t) => arme.forEach((a, i) => { a.rotation.y = i * 2.1 + t * (0.12 + i * 0.05) * (i % 2 ? -1 : 1); }));

  // Sternendecke (wird im Bett eingeblendet)
  const sterneC = document.createElement('canvas');
  sterneC.width = sterneC.height = 1024;
  const sctx = sterneC.getContext('2d');
  sctx.fillStyle = '#3A1206'; sctx.fillRect(0, 0, 1024, 1024);
  const g2 = sctx.createRadialGradient(512, 512, 50, 512, 512, 720);
  g2.addColorStop(0, 'rgba(194,78,28,0.85)'); g2.addColorStop(1, 'rgba(43,19,9,0)');
  sctx.fillStyle = g2; sctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 1024, y = Math.random() * 1024, r = Math.random() < 0.08 ? 3.5 : Math.random() * 1.8 + 0.5;
    sctx.fillStyle = Math.random() < 0.3 ? P.safran : P.creme;
    sctx.beginPath(); sctx.arc(x, y, r, 0, PI * 2); sctx.fill();
  }
  sctx.strokeStyle = P.safran; sctx.lineWidth = 2;
  for (let s = 0; s < 6; s++) {
    sctx.beginPath();
    let x = 150 + Math.random() * 700, y = 150 + Math.random() * 700;
    sctx.moveTo(x, y);
    for (let k = 0; k < 4; k++) { x += (Math.random() - 0.5) * 220; y += (Math.random() - 0.5) * 220; sctx.lineTo(x, y); sctx.fillStyle = P.creme; sctx.fillRect(x - 3, y - 3, 6, 6); }
    sctx.globalAlpha = 0.35; sctx.stroke(); sctx.globalAlpha = 1;
  }
  sctx.fillStyle = P.creme; sctx.beginPath(); sctx.arc(760, 260, 70, 0, PI * 2); sctx.fill();
  sctx.fillStyle = '#3A1206'; sctx.beginPath(); sctx.arc(790, 240, 62, 0, PI * 2); sctx.fill();
  const sterneT = new THREE.CanvasTexture(sterneC); sterneT.colorSpace = THREE.SRGBColorSpace;
  const sternMat = new THREE.MeshBasicMaterial({ map: sterneT, transparent: true, opacity: 0, depthWrite: false });
  const sternDecke = teil(deko, G.ebene(6, 6), sternMat, [8, 2.985, 3], [PI / 2, 0, 0]);
  sternDecke.userData.beweglich = true;
  sternDecke.visible = false;
  ohneKontur(sternDecke);

  return {
    deko,
    update: (t) => { for (const f of animiert) f(t); },
    sternDecke(staerke) {
      sternMat.opacity = staerke;
      sternDecke.visible = staerke > 0.001;
    },
  };
}
