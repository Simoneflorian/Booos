// Bauecke: 112 Klemmbausteine in Orangetönen, frei auf einer Grundplatte zu verbauen.
// Eigenes kleines 3D-Fenster; der Bau bleibt im Browser gespeichert (localStorage „orangerie.lego“)
// und steht auch im Raum auf der Grundplatte in der Ecke.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { el } from './ui.js';
import { P } from './palette.js';
import { toon } from './material.js';
import { Ebene } from './ebene.js';

const SPEICHER = 'orangerie.lego';
export const PLATTE = 20;          // Noppen je Seite
const HOEHE = 1.2;                 // Steinhöhe in Noppen-Einheiten
const MAX_EBENE = 30;

/** Steinformen mit Anzahl in der Kiste (zusammen 112). */
export const FORMEN = [
  { id: '2x4', b: 2, t: 4, n: 18 },
  { id: '2x3', b: 2, t: 3, n: 8 },
  { id: '2x2', b: 2, t: 2, n: 18 },
  { id: '1x4', b: 1, t: 4, n: 14 },
  { id: '1x3', b: 1, t: 3, n: 10 },
  { id: '1x2', b: 1, t: 2, n: 24 },
  { id: '1x1', b: 1, t: 1, n: 20 },
];
export const FARBEN = [P.safran, P.mandarine, P.orange, P.kuerbis, P.rost, P.creme, P.koralle, P.maron];
const FARBNAMEN = ['Safran', 'Mandarine', 'Orange', 'Kürbis', 'Rost', 'Creme', 'Koralle', 'Maron'];

/** Bestand je Form und Farbe: die Steine einer Form reihum auf die Farben verteilt. */
export function bestand() {
  return FORMEN.map((f, fi) => FARBEN.map((_, c) => Math.floor(f.n / FARBEN.length) + (((c + fi) % FARBEN.length) < f.n % FARBEN.length ? 1 : 0)));
}
export const STEINE_GESAMT = FORMEN.reduce((s, f) => s + f.n, 0);

const masse = (stein) => {
  const f = FORMEN[stein.f];
  return stein.r ? [f.t, f.b] : [f.b, f.t];
};

const geoCache = new Map();
/** Geometrie eines Steins mit Noppen: von (0,0,0) bis (B, HOEHE, T). */
function steinGeo(B, T) {
  const k = `${B}x${T}`;
  if (geoCache.has(k)) return geoCache.get(k);
  const teile = [];
  const koerper = new THREE.BoxGeometry(B - 0.04, HOEHE - 0.02, T - 0.04);
  koerper.translate(B / 2, HOEHE / 2, T / 2);
  teile.push(koerper);
  for (let i = 0; i < B; i++) for (let j = 0; j < T; j++) {
    const n = new THREE.CylinderGeometry(0.3, 0.3, 0.2, 14);
    n.translate(i + 0.5, HOEHE + 0.1, j + 0.5);
    teile.push(n);
  }
  const g = mergeGeometries(teile.map((x) => x.toNonIndexed()), false);
  geoCache.set(k, g);
  return g;
}

/**
 * Baut eine Gruppe mit verschmolzenen Steinen (eine Mesh je Farbe), z. B. für die Ecke im Raum.
 * steine: [{f, c, x, y, z, r}] in Noppen-Koordinaten; massstab: Meter pro Noppe.
 */
export function steinGruppe(steine, massstab) {
  const gruppe = new THREE.Group();
  const proFarbe = new Map();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  for (const s of steine) {
    const [B, T] = masse(s);
    const g = steinGeo(B, T).clone();
    m.compose(new THREE.Vector3(s.x, s.y * HOEHE, s.z), q, new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m);
    if (!proFarbe.has(s.c)) proFarbe.set(s.c, []);
    proFarbe.get(s.c).push(g);
  }
  for (const [c, teile] of proFarbe) {
    const mesh = new THREE.Mesh(mergeGeometries(teile, false), toon(FARBEN[c]));
    gruppe.add(mesh);
  }
  gruppe.scale.setScalar(massstab);
  return gruppe;
}

function laden() {
  try {
    const d = JSON.parse(localStorage.getItem(SPEICHER));
    if (d && Array.isArray(d.steine)) {
      return d.steine.filter((s) => FORMEN[s.f] && FARBEN[s.c] !== undefined
        && [s.x, s.y, s.z].every(Number.isInteger) && s.y >= 0 && s.y < MAX_EBENE);
    }
  } catch { /* beschädigt: leer anfangen */ }
  return [];
}

export class Bauecke extends Ebene {
  /** ecke: Objekt im Raum mit zeige(steine, rest); weitere Optionen wie Ebene. */
  constructor(opt) {
    super({ ...opt, id: 'bauecke', titel: 'Bauecke' });
    this.ecke = opt.ecke;
    this.overlay = opt.overlay;
    this.steine = laden();
    this.form = 0;
    this.farbe = 0;
    this.dreh = 0;
    this.abbau = false;
    this.verlauf = [];
    this._belegung();
    this.ecke?.zeige?.(this.steine, this.rest());
  }

  // ---------------------------------------------------------------- Bestand
  rest() {
    const r = bestand();
    for (const s of this.steine) r[s.f][s.c]--;
    return r;
  }

  _belegung() {
    this.belegt = new Map();
    for (const s of this.steine) this._markiere(s, s);
  }

  _markiere(s, wert) {
    const [B, T] = masse(s);
    for (let i = 0; i < B; i++) for (let j = 0; j < T; j++) {
      const k = `${s.x + i},${s.y},${s.z + j}`;
      if (wert) this.belegt.set(k, wert); else this.belegt.delete(k);
    }
  }

  /** Prüft einen Platz: frei, auf der Platte und gehalten (auf der Platte, auf oder unter einem Stein). */
  _passt(s) {
    const [B, T] = masse(s);
    if (s.x < 0 || s.z < 0 || s.x + B > PLATTE || s.z + T > PLATTE || s.y < 0 || s.y >= MAX_EBENE) return false;
    let halt = s.y === 0;
    for (let i = 0; i < B; i++) for (let j = 0; j < T; j++) {
      if (this.belegt.has(`${s.x + i},${s.y},${s.z + j}`)) return false;
      if (this.belegt.has(`${s.x + i},${s.y - 1},${s.z + j}`) || this.belegt.has(`${s.x + i},${s.y + 1},${s.z + j}`)) halt = true;
    }
    return halt;
  }

  _speichern() {
    try { localStorage.setItem(SPEICHER, JSON.stringify({ steine: this.steine.map(({ f, c, x, y, z, r }) => ({ f, c, x, y, z, r })) })); } catch { /* voll */ }
  }

  // ---------------------------------------------------------------- Oberfläche
  kopfKnoepfe() {
    return [el('button', { class: 'knopf klein zweit', type: 'button', onclick: () => this._hilfe() }, 'Hilfe')];
  }

  baueInhalt() {
    this.inhalt.className = 'spiel-inhalt spiel-partie bau-ansicht';
    this.canvas = el('canvas', { class: 'brett bau-leinwand', 'aria-label': 'Baufläche' });
    const flaeche = el('div', { class: 'brett-flaeche bau-flaeche' }, this.canvas);
    this.formenEl = el('div', { class: 'bau-formen', role: 'group', 'aria-label': 'Steinform' });
    this.farbenEl = el('div', { class: 'bau-farben', role: 'group', 'aria-label': 'Farbe' });
    this.zaehler = el('div', { class: 'spiel-status' });
    this.abbauKnopf = el('button', { class: 'knopf', type: 'button', onclick: () => this._abbauUmschalten() }, '⛏ Abbauen');
    this.leerKnopf = el('button', { class: 'knopf', type: 'button', onclick: () => this._leerenNachfragen() }, '✦ Alles in die Kiste');
    const seite = el('aside', { class: 'spiel-seite bau-seite' },
      this.zaehler,
      el('h3', { class: 'bau-ueberschrift', text: 'Form' }), this.formenEl,
      el('h3', { class: 'bau-ueberschrift', text: 'Farbe' }), this.farbenEl,
      el('div', { class: 'spiel-knoepfe' },
        el('button', { class: 'knopf', type: 'button', title: 'Drehen (R)', onclick: () => this._drehen() }, '⟲ Drehen'),
        this.abbauKnopf,
        el('button', { class: 'knopf', type: 'button', title: 'Rückgängig (U)', onclick: () => this._zurueck() }, '↶ Zurück'),
        el('button', { class: 'knopf', type: 'button', title: 'Näher', onclick: () => this._zoom(0.85) }, '＋'),
        el('button', { class: 'knopf', type: 'button', title: 'Weiter weg', onclick: () => this._zoom(1.18) }, '－'),
        this.leerKnopf));
    this.inhalt.append(flaeche, seite);
    this._szene();
    this._knoepfe();
    new ResizeObserver(() => this._groesse()).observe(flaeche);
  }

  _knoepfe() {
    const rest = this.rest();
    this.formenEl.replaceChildren(...FORMEN.map((f, i) => {
      const n = rest[i][this.farbe];
      return el('button', {
        class: `bau-form${i === this.form ? ' aktiv' : ''}`, type: 'button', disabled: n <= 0 ? '' : null,
        title: `${f.id}-Stein, noch ${n} in ${FARBNAMEN[this.farbe]}`, onclick: () => { this.form = i; this._knoepfe(); this._geist(); },
      }, this._formBild(f), el('span', { text: `${f.id} · ${n}` }));
    }));
    this.farbenEl.replaceChildren(...FARBEN.map((farbe, c) => el('button', {
      class: `bau-farbe${c === this.farbe ? ' aktiv' : ''}`, type: 'button', style: `--farbe:${farbe}`,
      title: `${FARBNAMEN[c]}: noch ${rest[this.form][c]} ${FORMEN[this.form].id}`, 'aria-label': FARBNAMEN[c],
      onclick: () => { this.farbe = c; this._knoepfe(); this._geist(); },
    })));
    const frei = rest.flat().reduce((a, b) => a + b, 0);
    this.zaehler.replaceChildren(
      el('strong', { text: `${STEINE_GESAMT - frei} von ${STEINE_GESAMT} Steinen verbaut` }),
      el('span', { class: 'hinweis', text: this.abbau ? 'Abbauen: Stein antippen, er wandert zurück in die Kiste.' : 'Tippen setzt den Stein, Ziehen dreht die Ansicht.' }));
    this.abbauKnopf.classList.toggle('aktiv', this.abbau);
  }

  _formBild(f) {
    const c = el('canvas', { width: 52, height: 30, class: 'bau-formbild', 'aria-hidden': 'true' });
    const ctx = c.getContext('2d');
    const s = 6, x0 = (52 - f.t * s * 1.6) / 2, y0 = (30 - f.b * s * 1.6) / 2;
    ctx.fillStyle = FARBEN[this.farbe];
    ctx.strokeStyle = P.tinte;
    ctx.lineWidth = 1.5;
    ctx.fillRect(x0, y0, f.t * s * 1.6, f.b * s * 1.6);
    ctx.strokeRect(x0, y0, f.t * s * 1.6, f.b * s * 1.6);
    for (let i = 0; i < f.t; i++) for (let j = 0; j < f.b; j++) {
      ctx.beginPath();
      ctx.arc(x0 + (i + 0.5) * s * 1.6, y0 + (j + 0.5) * s * 1.6, s * 0.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    return c;
  }

  // ---------------------------------------------------------------- 3D-Szene
  _szene() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    this.renderer.setClearColor(P.creme);
    this.scene = new THREE.Scene();
    this.kamera = new THREE.PerspectiveCamera(40, 1, 0.5, 200);
    this.blick = { gier: 0.75, nick: 0.85, abstand: 34 };
    this.scene.add(new THREE.HemisphereLight('#FFF4E0', '#C9895A', 1.6));
    const sonne = new THREE.DirectionalLight('#FFFFFF', 1.6);
    sonne.position.set(10, 30, 16);
    this.scene.add(sonne);
    // Grundplatte mit Noppen (eine Geometrie)
    const platte = new THREE.Mesh(new THREE.BoxGeometry(PLATTE, 0.4, PLATTE), toon(P.sand));
    platte.position.set(PLATTE / 2, -0.2, PLATTE / 2);
    platte.userData.platte = true;
    const noppen = [];
    for (let i = 0; i < PLATTE; i++) for (let j = 0; j < PLATTE; j++) {
      const n = new THREE.CylinderGeometry(0.3, 0.3, 0.16, 10);
      n.translate(i + 0.5, 0.08, j + 0.5);
      noppen.push(n.toNonIndexed());
    }
    const noppenMesh = new THREE.Mesh(mergeGeometries(noppen, false), toon(P.honig));
    this.welt = new THREE.Group();
    this.welt.position.set(-PLATTE / 2, 0, -PLATTE / 2);
    this.welt.add(platte, noppenMesh);
    this.platte = platte;
    this.steinGruppe = new THREE.Group();
    this.welt.add(this.steinGruppe);
    this.scene.add(this.welt);
    this.kantenMat = new THREE.LineBasicMaterial({ color: P.tinte });
    this.geistMat = new THREE.MeshBasicMaterial({ color: P.safran, transparent: true, opacity: 0.55, depthWrite: false });
    this.geistMesh = new THREE.Mesh(steinGeo(1, 1), this.geistMat);
    this.geistMesh.visible = false;
    this.welt.add(this.geistMesh);
    this.strahl = new THREE.Raycaster();
    this._steineNeu();
    this._eingabe();
  }

  _steinMesh(s) {
    const [B, T] = masse(s);
    const mesh = new THREE.Mesh(steinGeo(B, T), toon(FARBEN[s.c]));
    mesh.position.set(s.x, s.y * HOEHE, s.z);
    const kanten = new THREE.LineSegments(this._kanten(B, T), this.kantenMat);
    mesh.add(kanten);
    mesh.userData.stein = s;
    return mesh;
  }

  _kanten(B, T) {
    const k = `kante${B}x${T}`;
    if (!geoCache.has(k)) {
      const g = new THREE.EdgesGeometry(new THREE.BoxGeometry(B - 0.04, HOEHE - 0.02, T - 0.04));
      g.translate(B / 2, HOEHE / 2, T / 2);
      geoCache.set(k, g);
    }
    return geoCache.get(k);
  }

  _steineNeu() {
    this.steinGruppe.clear();
    for (const s of this.steine) this.steinGruppe.add(this._steinMesh(s));
    this._zeichne();
  }

  _groesse() {
    const r = this.canvas.parentElement.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) return;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.setSize(r.width, r.height, false);
    this.kamera.aspect = r.width / r.height;
    this.kamera.updateProjectionMatrix();
    this._zeichne();
  }

  _zeichne() {
    if (!this.renderer || !this.offen) return;
    const { gier, nick, abstand } = this.blick;
    this.kamera.position.set(Math.sin(gier) * Math.cos(nick) * abstand, Math.sin(nick) * abstand + 2, Math.cos(gier) * Math.cos(nick) * abstand);
    this.kamera.lookAt(0, 2, 0);
    this.renderer.render(this.scene, this.kamera);
  }

  _zoom(f) {
    this.blick.abstand = Math.min(70, Math.max(12, this.blick.abstand * f));
    this._zeichne();
  }

  // ---------------------------------------------------------------- Eingabe
  _eingabe() {
    const c = this.canvas;
    let druck = null;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => {
      druck = { x: e.clientX, y: e.clientY, gier: this.blick.gier, nick: this.blick.nick, zug: false, taste: e.button, shift: e.shiftKey };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      if (druck) {
        const dx = e.clientX - druck.x, dy = e.clientY - druck.y;
        if (!druck.zug && Math.hypot(dx, dy) > 6) druck.zug = true;
        if (druck.zug) {
          this.blick.gier = druck.gier - dx * 0.008;
          this.blick.nick = Math.min(1.45, Math.max(0.15, druck.nick + dy * 0.006));
          this.geistMesh.visible = false;
          this._zeichne();
        }
        return;
      }
      this._zeiger(e);
      this._geist();
    });
    c.addEventListener('pointerup', (e) => {
      if (!druck) return;
      const d = druck;
      druck = null;
      if (d.zug) return;
      this._zeiger(e);
      if (d.taste === 2 || d.shift || this.abbau) this._entferne();
      else { this._geist(); this._setze(); }
    });
    c.addEventListener('pointerleave', () => { if (!druck) { this.geistMesh.visible = false; this._zeichne(); } });
    c.addEventListener('wheel', (e) => { e.preventDefault(); this._zoom(e.deltaY > 0 ? 1.1 : 0.9); }, { passive: false });
  }

  _zeiger(e) {
    const r = this.canvas.getBoundingClientRect();
    this.maus = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  _treffer() {
    if (!this.maus) return null;
    this.strahl.setFromCamera(this.maus, this.kamera);
    const ziele = [this.platte, ...this.steinGruppe.children];
    return this.strahl.intersectObjects(ziele, false)[0] || null;
  }

  /** Vorschau des nächsten Steins an der Zeigerposition. */
  _geist() {
    this.vorschlag = null;
    const t = this._treffer();
    if (!t || this.abbau) { this.geistMesh.visible = false; this._zeichne(); return; }
    const n = t.face.normal.clone().transformDirection(t.object.matrixWorld);
    const p = this.welt.worldToLocal(t.point.clone()).addScaledVector(n, 0.3);
    const unter = t.object.userData.stein;
    let ebene = 0;
    if (unter) ebene = n.y > 0.5 ? unter.y + 1 : n.y < -0.5 ? unter.y - 1 : unter.y;
    const s = { f: this.form, c: this.farbe, r: this.dreh, y: ebene };
    const [B, T] = masse(s);
    s.x = Math.min(PLATTE - B, Math.max(0, Math.floor(p.x) - Math.floor((B - 1) / 2)));
    s.z = Math.min(PLATTE - T, Math.max(0, Math.floor(p.z) - Math.floor((T - 1) / 2)));
    // Liegt dort schon etwas, wandert der Stein nach oben, bis er frei ist
    while (s.y < MAX_EBENE && !this._frei(s)) s.y++;
    const ok = this.rest()[s.f][s.c] > 0 && this._passt(s);
    this.geistMesh.geometry = steinGeo(B, T);
    this.geistMesh.position.set(s.x, s.y * HOEHE, s.z);
    this.geistMat.color.set(ok ? FARBEN[s.c] : P.tinte);
    this.geistMat.opacity = ok ? 0.6 : 0.3;
    this.geistMesh.visible = true;
    if (ok) this.vorschlag = s;
    this._zeichne();
  }

  _frei(s) {
    const [B, T] = masse(s);
    for (let i = 0; i < B; i++) for (let j = 0; j < T; j++) if (this.belegt.has(`${s.x + i},${s.y},${s.z + j}`)) return false;
    return true;
  }

  _setze() {
    const s = this.vorschlag;
    if (!s) { this.klang?.spiele('klick', { lautstaerke: 0.4 }); return; }
    this.steine.push(s);
    this._markiere(s, s);
    this.verlauf.push({ art: 'gesetzt', s });
    this.steinGruppe.add(this._steinMesh(s));
    this.klang?.spiele('spiel-setzen', { lautstaerke: 0.7 });
    this._nachAenderung();
  }

  _entferne(stein) {
    let s = stein;
    if (!s) {
      const t = this._treffer();
      s = t?.object.userData.stein;
    }
    if (!s) return;
    this.steine = this.steine.filter((x) => x !== s);
    this._markiere(s, null);
    if (!stein) this.verlauf.push({ art: 'entfernt', s });
    const mesh = this.steinGruppe.children.find((m) => m.userData.stein === s);
    if (mesh) this.steinGruppe.remove(mesh);
    this.klang?.spiele('spiel-chip', { lautstaerke: 0.6 });
    this._nachAenderung();
  }

  _nachAenderung() {
    this._speichern();
    this._knoepfe();
    this._geist();
  }

  _drehen() { this.dreh = this.dreh ? 0 : 1; this._geist(); }

  _abbauUmschalten() { this.abbau = !this.abbau; this._knoepfe(); this._geist(); }

  _zurueck() {
    const v = this.verlauf.pop();
    if (!v) return;
    if (v.art === 'gesetzt') this._entferne(v.s);
    else if (this._frei(v.s)) {
      this.steine.push(v.s);
      this._markiere(v.s, v.s);
      this.steinGruppe.add(this._steinMesh(v.s));
      this._nachAenderung();
    }
  }

  _leerenNachfragen() {
    if (!this.steine.length) return;
    if (this.leerKnopf.dataset.frage) {
      this.steine = [];
      this.verlauf = [];
      this._belegung();
      this._steineNeu();
      this._nachAenderung();
      this.klang?.spiele('karten');
    } else {
      this.leerKnopf.dataset.frage = '1';
      this.leerKnopf.textContent = 'Wirklich alles abbauen?';
      this.leerKnopf.classList.add('warnung');
      setTimeout(() => { delete this.leerKnopf.dataset.frage; this.leerKnopf.textContent = '✦ Alles in die Kiste'; this.leerKnopf.classList.remove('warnung'); }, 3000);
      return;
    }
    delete this.leerKnopf.dataset.frage;
    this.leerKnopf.textContent = '✦ Alles in die Kiste';
    this.leerKnopf.classList.remove('warnung');
  }

  _hilfe() {
    const absatz = (t) => el('p', { text: t });
    this.overlay?.oeffnen('Bauecke', el('div', { class: 'regeln' },
      absatz(`In der Kiste liegen ${STEINE_GESAMT} Steine in sieben Formen und acht Farben. Form und Farbe wählen, dann auf die Platte oder auf einen Stein tippen.`),
      absatz('Ein Stein muss auf der Platte, auf oder unter einem anderen Stein sitzen. Liegt am Zielort schon etwas, rutscht der Stein darauf.'),
      absatz('Ziehen dreht die Ansicht, Mausrad oder ＋/－ zoomen. R dreht den Stein, 1 bis 7 wählt die Form, X schaltet Abbauen um, Rechtsklick oder Shift-Klick baut einen Stein ab, U nimmt den letzten Schritt zurück.'),
      el('p', { class: 'hinweis', text: 'Dein Bau bleibt in diesem Browser gespeichert und steht auch auf der Grundplatte in der Ecke des Wohnzimmers.' })));
  }

  /** Tasten, solange die Bauecke offen ist. */
  taste(e) {
    if (e.code === 'KeyR') { this._drehen(); return true; }
    if (e.code === 'KeyX') { this._abbauUmschalten(); return true; }
    if (e.code === 'KeyU' || e.code === 'Backspace') { this._zurueck(); return true; }
    if (/^Digit[1-7]$/.test(e.code)) { this.form = Number(e.code.slice(5)) - 1; this._knoepfe(); this._geist(); return true; }
    return false;
  }

  gezeigt() { this._groesse(); this._knoepfe(); }

  verborgen() { this.ecke?.zeige?.(this.steine, this.rest()); }
}
